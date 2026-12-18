-- TV Smart social: accounts, friends and notifications (stage 1).
--
-- The phone signs up with Supabase Auth (social/docs page) and claims the code the TV shows. The TV never holds a
-- Supabase session: it gets its own device token (only its SHA-256 is stored), and every TV call is an RPC below that
-- takes that token. Tables have RLS on and no policies for anon, so the API reaches them only through these functions.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- MARK: - Tables

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  avatar smallint not null default 0 check (avatar between 0 and 15),
  friend_code text not null unique,
  services text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.friend_requests (
  id bigint generated always as identity primary key,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (from_id, to_id),
  check (from_id <> to_id)
);
create index friend_requests_to on public.friend_requests (to_id, status);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('friend_request', 'friend_accepted')),
  actor_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user on public.notifications (user_id, read_at);

create table public.devices (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table public.pairings (
  code text primary key,
  secret_hash text not null,
  user_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes'
);

alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.devices enable row level security;
alter table public.pairings enable row level security;

-- The phone page reads its own profile (to show the friend code after signing in). Nothing else is reachable directly.
create policy "own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);

-- MARK: - Helpers (private: not exposed by the API)

create function private.sha(p text) returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p, 'sha256'), 'hex')
$$;

create function private.random_code(n int) returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(n);
  out text := '';
begin
  for i in 0 .. n - 1 loop
    out := out || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return out;
end $$;

create function private.new_friend_code() returns text language plpgsql volatile set search_path = '' as $$
declare c text;
begin
  loop
    c := private.random_code(6);
    exit when not exists (select 1 from public.profiles where friend_code = c);
  end loop;
  return c;
end $$;

-- The account behind a TV's token, or an error the TV understands ('signed_out': the TV forgets its token).
create function private.device_user(p_token text) returns uuid language plpgsql volatile security definer
set search_path = '' as $$
declare uid uuid; seen timestamptz;
begin
  select user_id, last_seen into uid, seen from public.devices where token_hash = private.sha(coalesce(p_token, ''));
  if uid is null then raise exception 'signed_out'; end if;
  if seen < now() - interval '1 hour' then
    update public.devices set last_seen = now() where token_hash = private.sha(p_token);
  end if;
  return uid;
end $$;

create function private.card(p uuid) returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('id', id, 'name', display_name, 'avatar', avatar, 'code', friend_code, 'services', services)
  from public.profiles where id = p
$$;

create function private.are_friends(a uuid, b uuid) returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from public.friend_requests
                 where status = 'accepted' and ((from_id = a and to_id = b) or (from_id = b and to_id = a)))
$$;

-- A new account gets a profile and a friend code. The name comes from the sign-up form (display_name).
create function private.new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, friend_code)
  values (new.id,
          left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)), 30),
          private.new_friend_code());
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users for each row execute function private.new_user();

-- MARK: - Pairing a TV (anon: the TV; authenticated: the phone)

create function public.tv_pair_start() returns json language plpgsql volatile security definer
set search_path = '' as $$
declare c text; s text;
begin
  delete from public.pairings where expires_at < now();
  if (select count(*) from public.pairings) > 500 then raise exception 'busy'; end if;
  loop
    c := private.random_code(6);
    exit when not exists (select 1 from public.pairings where code = c);
  end loop;
  s := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.pairings (code, secret_hash) values (c, private.sha(s));
  return json_build_object('code', c, 'secret', s, 'seconds', 600);
end $$;

-- The phone, signed in, claims the code the TV shows (and may set the name it typed).
create function public.claim_pairing(p_code text, p_name text default null) returns json language plpgsql volatile
security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'signed_out'; end if;
  update public.pairings set user_id = uid
   where code = upper(replace(trim(p_code), '-', '')) and user_id is null and expires_at > now();
  get diagnostics n = row_count;
  if n = 0 then raise exception 'bad_code'; end if;
  if nullif(trim(p_name), '') is not null then
    update public.profiles set display_name = left(trim(p_name), 30) where id = uid;
  end if;
  return private.card(uid);
end $$;

-- The TV asks every few seconds; once claimed it gets its device token (once: the pairing is gone after this).
create function public.tv_pair_poll(p_code text, p_secret text) returns json language plpgsql volatile security definer
set search_path = '' as $$
declare p public.pairings; t text;
begin
  select * into p from public.pairings where code = p_code and secret_hash = private.sha(coalesce(p_secret, ''));
  if p.code is null or p.expires_at < now() then return json_build_object('state', 'expired'); end if;
  if p.user_id is null then return json_build_object('state', 'waiting'); end if;
  t := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.devices (user_id, token_hash) values (p.user_id, private.sha(t));
  delete from public.pairings where code = p.code;
  return json_build_object('state', 'ok', 'token', t, 'me', private.card(p.user_id));
end $$;

create function public.tv_sign_out(p_token text) returns void language sql volatile security definer
set search_path = '' as $$
  delete from public.devices where token_hash = private.sha(coalesce(p_token, ''))
$$;

-- MARK: - The TV's calls

-- Profile and what's new, in one call (the TV asks once a minute).
create function public.tv_me(p_token text) returns json language plpgsql volatile security definer
set search_path = '' as $$
declare uid uuid := private.device_user(p_token);
begin
  return json_build_object(
    'me', private.card(uid),
    'requests', (select count(*) from public.friend_requests where to_id = uid and status = 'pending'),
    'unread', (select count(*) from public.notifications where user_id = uid and read_at is null));
end $$;

create function public.tv_set_profile(p_token text, p_name text default null, p_avatar int default null,
                                      p_services text[] default null) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := private.device_user(p_token);
begin
  update public.profiles set
    display_name = coalesce(left(nullif(trim(p_name), ''), 30), display_name),
    avatar = coalesce(greatest(0, least(15, p_avatar)), avatar),
    services = coalesce((select array_agg(distinct s) from unnest(p_services) s
                         where s ~ '^[a-z0-9]{2,20}$'), case when p_services is null then services else '{}' end)
  where id = uid;
  return private.card(uid);
end $$;

-- Friends, invites received and invites sent.
create function public.tv_friends(p_token text) returns json language plpgsql volatile security definer
set search_path = '' as $$
declare uid uuid := private.device_user(p_token);
begin
  return json_build_object(
    'friends', coalesce((select json_agg(private.card(case when from_id = uid then to_id else from_id end)
                                         order by responded_at desc)
                         from public.friend_requests
                         where status = 'accepted' and (from_id = uid or to_id = uid)), '[]'),
    'incoming', coalesce((select json_agg(json_build_object('id', r.id, 'at', r.created_at, 'from', private.card(r.from_id))
                                          order by r.created_at desc)
                          from public.friend_requests r where r.to_id = uid and r.status = 'pending'), '[]'),
    'outgoing', coalesce((select json_agg(json_build_object('id', r.id, 'at', r.created_at, 'to', private.card(r.to_id))
                                          order by r.created_at desc)
                          from public.friend_requests r where r.from_id = uid and r.status = 'pending'), '[]'));
end $$;

-- An invite by friend code. If that person already invited you, it's accepted instead.
create function public.tv_add_friend(p_token text, p_code text) returns json language plpgsql volatile
security definer set search_path = '' as $$
declare uid uuid := private.device_user(p_token); other uuid; back bigint;
begin
  select id into other from public.profiles where friend_code = upper(replace(trim(p_code), '-', ''));
  if other is null then raise exception 'no_such_code'; end if;
  if other = uid then raise exception 'own_code'; end if;
  if private.are_friends(uid, other) then raise exception 'already_friends'; end if;
  select id into back from public.friend_requests where from_id = other and to_id = uid and status = 'pending';
  if back is not null then
    update public.friend_requests set status = 'accepted', responded_at = now() where id = back;
    insert into public.notifications (user_id, kind, actor_id) values (other, 'friend_accepted', uid);
    return json_build_object('state', 'friends', 'who', private.card(other));
  end if;
  if exists (select 1 from public.friend_requests where from_id = uid and to_id = other) then
    return json_build_object('state', 'sent', 'who', private.card(other));
  end if;
  if (select count(*) from public.friend_requests where from_id = uid and status = 'pending') >= 20 then
    raise exception 'too_many';
  end if;
  insert into public.friend_requests (from_id, to_id) values (uid, other);
  insert into public.notifications (user_id, kind, actor_id) values (other, 'friend_request', uid);
  return json_build_object('state', 'sent', 'who', private.card(other));
end $$;

create function public.tv_answer(p_token text, p_request bigint, p_accept boolean) returns json language plpgsql
volatile security definer set search_path = '' as $$
declare uid uuid := private.device_user(p_token); r public.friend_requests;
begin
  select * into r from public.friend_requests where id = p_request and to_id = uid and status = 'pending';
  if r.id is null then raise exception 'no_such_request'; end if;
  delete from public.notifications where user_id = uid and kind = 'friend_request' and actor_id = r.from_id;
  if p_accept then
    update public.friend_requests set status = 'accepted', responded_at = now() where id = r.id;
    insert into public.notifications (user_id, kind, actor_id) values (r.from_id, 'friend_accepted', uid);
  else
    delete from public.friend_requests where id = r.id;
  end if;
  return private.card(r.from_id);
end $$;

-- Takes back an invite you sent, or ends a friendship.
create function public.tv_remove_friend(p_token text, p_friend uuid) returns void language plpgsql volatile
security definer set search_path = '' as $$
declare uid uuid := private.device_user(p_token);
begin
  delete from public.friend_requests
   where (from_id = uid and to_id = p_friend) or (from_id = p_friend and to_id = uid and status = 'accepted');
  delete from public.notifications where user_id = p_friend and actor_id = uid and kind = 'friend_request';
end $$;

-- The newest notifications; p_mark marks them read.
create function public.tv_notifications(p_token text, p_mark boolean default false) returns json language plpgsql
volatile security definer set search_path = '' as $$
declare uid uuid := private.device_user(p_token); list json;
begin
  select coalesce(json_agg(x order by x.at desc), '[]') into list from (
    select n.id, n.kind, n.created_at as at, n.read_at is not null as read, private.card(n.actor_id) as who
    from public.notifications n where n.user_id = uid order by n.created_at desc limit 30) x;
  if p_mark then update public.notifications set read_at = now() where user_id = uid and read_at is null; end if;
  return list;
end $$;

-- MARK: - Who may call what

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function public.tv_pair_start(), public.tv_pair_poll(text, text), public.tv_sign_out(text),
  public.tv_me(text), public.tv_set_profile(text, text, int, text[]), public.tv_friends(text),
  public.tv_add_friend(text, text), public.tv_answer(text, bigint, boolean), public.tv_remove_friend(text, uuid),
  public.tv_notifications(text, boolean) to anon, authenticated;
grant execute on function public.claim_pairing(text, text) to authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
