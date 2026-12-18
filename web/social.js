/*
 * Friends: an account, a profile, friends and their invites, shared between TVs (TV Smart's social network, stage 1).
 *
 * The server is a Supabase project (social/supabase): the TV calls its functions (rpc) with its own device token,
 * which it gets by pairing with a phone. The TV shows a QR code, the phone signs up or in on social/index.html and
 * claims the code, and the TV's next poll receives the token (kept in localStorage). No Supabase session lives here.
 * The publishable key below is public by design: what it may do is the functions' grants in the SQL.
 *
 * Its sheet has its own focus: while it's open, home.js hands it every key (Social.key).
 */
var Social = (function () {
  'use strict';

  var API = 'https://osnipkeghfuztmbnnscf.supabase.co/rest/v1/rpc/';
  var KEY = 'sb_publishable_mdieHabEI8S10vjHIWopTg_N6dxSsHF';
  var PAGE = CONFIG.socialPage || 'https://alefcoelho.github.io/Tv-Smart-Samsung-4K/social/';
  var STORE = 'fmtv.social';
  var keys = TV.keys;

  // The streaming services a profile can list, by the keys the server keeps.
  var SERVICES = [['netflix', 'Netflix'], ['prime', 'Prime Video'], ['disney', 'Disney+'], ['max', 'Max'],
    ['globoplay', 'Globoplay'], ['appletv', 'Apple TV'], ['paramount', 'Paramount+'], ['youtube', 'YouTube'],
    ['crunchyroll', 'Crunchyroll'], ['spotify', 'Spotify']];
  // An avatar is one of these colors with the name's first letter.
  var AVATARS = [['#FF6B8A', '#C2185B'], ['#FF9F43', '#E65100'], ['#FFD86B', '#F9A825'], ['#7BE495', '#2E7D32'],
    ['#4FD1C5', '#00796B'], ['#5AC8FA', '#0277BD'], ['#7F9CF5', '#3949AB'], ['#B794F4', '#6A1B9A'],
    ['#F687B3', '#AD1457'], ['#FC8181', '#C62828'], ['#A0AEC0', '#455A64'], ['#2D3748', '#111827'],
    ['#F6AD55', '#8D6E63'], ['#68D391', '#00695C'], ['#63B3ED', '#283593'], ['#E9D8FD', '#7E57C2']];

  var token = '';
  try { token = localStorage.getItem(STORE) || ''; } catch (e) {}

  var me = null, counts = {requests: 0, unread: 0}, lists = null, news = [];
  var open = false, view = 'main', rows = [], focus = 0, btn = 0, status = '', warn = false;
  var pairing = null, pairTimer = 0, pollTimer = 0, statusTimer = 0, confirmTimer = 0, confirming = '';
  var listeners = [], box = null;

  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  function setClass(e, c, on) {
    var has = (' ' + e.className + ' ').indexOf(' ' + c + ' ') >= 0;
    if (on && !has) e.className = (e.className + ' ' + c).replace(/^ /, '');
    else if (!on && has) e.className = (' ' + e.className + ' ').replace(' ' + c + ' ', ' ').replace(/^ | $/g, '');
  }

  // MARK: - Text
  // Its own small catalogue (English keys, Portuguese below), apart from app/assets/i18n: this sheet is TV Smart's,
  // and the upstream catalogues stay as they are. Other languages read the English.
  var PT = {
    '1. Point your phone camera at the code.': '1. Aponte a câmera do celular para o código.',
    '2. Create your account or sign in.': '2. Crie sua conta ou entre nela.',
    '3. This TV signs in by itself.': '3. A TV entra sozinha.',
    'A friend code has 6 letters and numbers.': 'O código de amigo tem 6 letras e números.',
    'Accept': 'Aceitar',
    'Account': 'Conta',
    'Add a friend by their code': 'Adicionar amigo pelo código',
    'Avatar': 'Avatar',
    'Back returns.': 'Voltar retorna.',
    'Cancel': 'Cancelar',
    "Couldn't reach the server. Check the internet connection.": 'Não deu para falar com o servidor. Confira a internet.',
    'Decline': 'Recusar',
    'Friends': 'Amigos',
    'Friends ({n})': 'Amigos ({n})',
    'Getting a code…': 'Gerando um código…',
    'Hi, {name}! This TV is signed in.': 'Oi, {name}! Esta TV entrou na sua conta.',
    'Invite canceled.': 'Convite cancelado.',
    'Invite declined.': 'Convite recusado.',
    'Invite sent to {name}.': 'Convite enviado para {name}.',
    'Invites': 'Convites',
    'Invites sent': 'Convites enviados',
    'Loading…': 'Carregando…',
    'My profile': 'Meu perfil',
    'My streaming services': 'Meus streamings',
    'Name': 'Nome',
    'Name saved.': 'Nome salvo.',
    'No': 'Não',
    'No camera? Open {page} and type the code.': 'Sem câmera? Abra {page} e digite o código.',
    'No friends yet. Give them your code: {code}': 'Nenhum amigo ainda. Passe seu código: {code}',
    'No one has that friend code.': 'Ninguém tem esse código de amigo.',
    'OK chooses, ← → pick a button, Back closes.': 'OK escolhe, ← → trocam o botão, Voltar fecha.',
    'OK gets a new code. Back closes.': 'OK gera um novo código. Voltar fecha.',
    'Remove': 'Remover',
    'Remove? OK again': 'Remover? OK de novo',
    'Share what you watch with your friends, TV to TV.': 'Compartilhe o que você assiste com seus amigos, de TV para TV.',
    'Sign out of this TV': 'Sair da conta nesta TV',
    'Sign out? OK again': 'Sair? OK de novo',
    'Someone': 'Alguém',
    'Something went wrong ({error}).': 'Algo deu errado ({error}).',
    'That invite is gone.': 'Esse convite não existe mais.',
    "That's your own friend code.": 'Esse é o seu próprio código.',
    'The server is busy. Try again in a moment.': 'O servidor está ocupado. Tente de novo daqui a pouco.',
    'Too many invites waiting. Wait for answers first.': 'Muitos convites esperando resposta. Aguarde primeiro.',
    'Type a name.': 'Digite um nome.',
    'Yes': 'Sim',
    'You and {name} are friends now.': 'Agora você e {name} são amigos.',
    "You're friends already.": 'Vocês já são amigos.',
    'Your friend code: {code}': 'Seu código de amigo: {code}',
    "Your friend's code, e.g. K7Q-2MX": 'Código do amigo, ex.: K7Q-2MX',
    'Your name': 'Seu nome',
    'waiting for an answer': 'aguardando resposta',
    'wants to be your friend': 'quer ser seu amigo',
    '{name} accepted your invite.': '{name} aceitou seu convite.',
    '{name} is no longer your friend.': '{name} não é mais seu amigo.',
    '{name} wants to be your friend.': '{name} quer ser seu amigo.'
  };

  function T(english) { return I18N.locale().indexOf('pt') === 0 && PT[english] || english; }

  function Tf(english, values) {
    return T(english).replace(/\{(\w+)\}/g, function (m, k) { return values[k] === undefined ? m : String(values[k]); });
  }

  // MARK: - Server

  /** Calls a function on the server: done(error, value), error a code ('offline', 'signed_out', 'bad_code'…). */
  function rpc(name, args, done) {
    var x = new XMLHttpRequest();
    x.open('POST', API + name, true);
    x.setRequestHeader('apikey', KEY);
    x.setRequestHeader('Content-Type', 'application/json');
    x.timeout = 15000;
    x.onload = function () {
      var value = null;
      try { value = x.responseText ? JSON.parse(x.responseText) : null; } catch (e) {}
      if (x.status >= 200 && x.status < 300) { done(null, value); return; }
      var code = value && value.message || 'error';
      if (code === 'signed_out' && name !== 'tv_pair_poll') forget();
      done(code);
    };
    x.onerror = x.ontimeout = function () { done('offline'); };
    x.send(JSON.stringify(args || {}));
  }

  function saveToken(t) {
    token = t;
    try { if (t) localStorage.setItem(STORE, t); else localStorage.removeItem(STORE); } catch (e) {}
  }

  /** Signed out on the server (or here): back to the QR code. */
  function forget() {
    saveToken('');
    me = null; lists = null; news = [];
    counts = {requests: 0, unread: 0};
    changed();
    if (open) { view = 'signin'; startPairing(); }
  }

  function changed() { for (var i = 0; i < listeners.length; i++) listeners[i]('badge'); }

  function announce(text) { for (var i = 0; i < listeners.length; i++) listeners[i]('news', text); }

  function errorText(code) {
    var t = {
      offline: T("Couldn't reach the server. Check the internet connection."),
      no_such_code: T('No one has that friend code.'),
      own_code: T("That's your own friend code."),
      already_friends: T("You're friends already."),
      too_many: T('Too many invites waiting. Wait for answers first.'),
      no_such_request: T('That invite is gone.'),
      busy: T('The server is busy. Try again in a moment.')
    }[code];
    return t || Tf('Something went wrong ({error}).', {error: code});
  }

  /** Profile and counts; announces what's new since the last time (a toast on the home screen). */
  function refresh(done) {
    if (!token) { if (done) done(); return; }
    rpc('tv_me', {p_token: token}, function (err, v) {
      if (!err && v) {
        var before = counts.requests + counts.unread, first = !me;
        me = v.me;
        counts = {requests: v.requests || 0, unread: v.unread || 0};
        if (!first && counts.unread > before && !open) {
          rpc('tv_notifications', {p_token: token, p_mark: false}, function (e2, list) {
            if (!e2 && list && list[0] && !list[0].read) announce(noticeText(list[0]));
          });
        }
        changed();
      }
      if (done) done(err);
    });
  }

  function noticeText(n) {
    var who = n.who && n.who.name || T('Someone');
    return n.kind === 'friend_request' ? Tf('{name} wants to be your friend.', {name: who})
      : Tf('{name} accepted your invite.', {name: who});
  }

  function loadLists(done) {
    rpc('tv_friends', {p_token: token}, function (err, v) {
      if (!err && v) lists = v;
      rpc('tv_notifications', {p_token: token, p_mark: true}, function (e2, list) {
        if (!e2 && list) news = list.filter(function (n) { return !n.read && n.kind === 'friend_accepted'; });
        refresh(function () { if (done) done(err); });
      });
    });
  }

  // MARK: - Pairing: the QR code

  function pairUrl(code) { return PAGE + '?c=' + code; }

  function pretty(code) { return code ? code.slice(0, 3) + '-' + code.slice(3) : ''; }

  function startPairing() {
    clearTimeout(pairTimer);
    pairing = null;
    status = T('Getting a code…'); warn = false;
    render();
    rpc('tv_pair_start', {}, function (err, v) {
      if (!open || view !== 'signin') return;
      if (err || !v) { status = errorText(err || 'error'); warn = true; render(); pairTimer = setTimeout(startPairing, 15000); return; }
      pairing = {code: v.code, secret: v.secret, until: new Date().getTime() + (v.seconds || 600) * 1000};
      status = ''; warn = false;
      render();
      pairTimer = setTimeout(pollPairing, 3000);
    });
  }

  function pollPairing() {
    if (!open || view !== 'signin' || !pairing) return;
    if (new Date().getTime() > pairing.until) { startPairing(); return; }
    rpc('tv_pair_poll', {p_code: pairing.code, p_secret: pairing.secret}, function (err, v) {
      if (!open || view !== 'signin') return;
      if (!err && v && v.state === 'ok') {
        saveToken(v.token);
        me = v.me;
        pairing = null;
        view = 'main'; focus = 0; btn = 0;
        flash(Tf('Hi, {name}! This TV is signed in.', {name: me && me.name || ''}));
        render();
        loadLists(render);
        return;
      }
      if (!err && v && v.state === 'expired') { startPairing(); return; }
      pairTimer = setTimeout(pollPairing, 3000);
    });
  }

  // MARK: - Rows

  function avatar(parent, who, size) {
    var a = el('div', 'avatar', parent), c = AVATARS[(who && who.avatar || 0) % AVATARS.length];
    a.style.background = '-webkit-linear-gradient(top left, ' + c[0] + ', ' + c[1] + ')';
    a.style.background = 'linear-gradient(to bottom right, ' + c[0] + ', ' + c[1] + ')';
    if (size) { a.style.width = a.style.height = size + 'px'; a.style.lineHeight = size + 'px'; a.style.fontSize = Math.round(size * 0.46) + 'px'; }
    a.textContent = ((who && who.name || '?').charAt(0) || '?').toUpperCase();
    return a;
  }

  /** The rows of the current view: {label, sub, who, value, buttons: [{label, run}], run, step, field, section}. */
  function build() {
    var r = [];
    if (view === 'main') {
      var l = lists || {friends: [], incoming: [], outgoing: []}, i;
      for (i = 0; i < news.length; i++) r.push({section: true, label: noticeText(news[i]), note: true});
      if (l.incoming.length) {
        r.push({section: true, label: T('Invites')});
        for (i = 0; i < l.incoming.length; i++) (function (q) {
          r.push({who: q.from, label: q.from.name, sub: T('wants to be your friend'), buttons: [
            {label: T('Accept'), run: function () { answer(q, true); }},
            {label: T('Decline'), run: function () { answer(q, false); }}]});
        })(l.incoming[i]);
      }
      r.push({field: 'code', label: T('Add a friend by their code'), placeholder: T("Your friend's code, e.g. K7Q-2MX")});
      r.push({section: true, label: l.friends.length ? Tf('Friends ({n})', {n: l.friends.length}) : T('Friends')});
      if (!lists) r.push({section: true, label: T('Loading…'), note: true});
      else if (!l.friends.length) r.push({section: true, note: true, label: Tf('No friends yet. Give them your code: {code}', {code: pretty(me && me.code)})});
      for (i = 0; i < l.friends.length; i++) (function (f) {
        var id = 'remove:' + f.id;
        r.push({who: f, label: f.name, sub: services(f), buttons: [
          {label: confirming === id ? T('Remove? OK again') : T('Remove'), warn: confirming === id, run: function () {
            if (confirm(id)) remove(f.id, Tf('{name} is no longer your friend.', {name: f.name}));
          }}]});
      })(l.friends[i]);
      if (l.outgoing.length) {
        r.push({section: true, label: T('Invites sent')});
        for (i = 0; i < l.outgoing.length; i++) (function (q) {
          r.push({who: q.to, label: q.to.name, sub: T('waiting for an answer'), buttons: [
            {label: T('Cancel'), run: function () { remove(q.to.id, T('Invite canceled.')); }}]});
        })(l.outgoing[i]);
      }
      r.push({section: true, label: T('Account')});
      r.push({label: T('My profile'), value: '›', run: function () { go('profile'); }});
      r.push({label: confirming === 'signout' ? T('Sign out? OK again') : T('Sign out of this TV'), warn: confirming === 'signout',
        run: function () { if (confirm('signout')) signOut(); }});
    } else if (view === 'profile') {
      r.push({label: T('Avatar'), avatarValue: true, step: function (d) { setAvatar(d); }, run: function () { setAvatar(1); }});
      r.push({field: 'name', label: T('Name'), placeholder: T('Your name'), value: me && me.name || ''});
      r.push({label: T('My streaming services'), value: '›', run: function () { go('services'); }});
    } else if (view === 'services') {
      var mine = me && me.services || [];
      for (var s = 0; s < SERVICES.length; s++) (function (key, name) {
        r.push({label: name, value: mine.indexOf(key) >= 0 ? T('Yes') : T('No'), run: function () { toggleService(key); }, step: function () { toggleService(key); }});
      })(SERVICES[s][0], SERVICES[s][1]);
    }
    return r;
  }

  function services(who) {
    var names = [];
    for (var i = 0; i < SERVICES.length; i++) if ((who.services || []).indexOf(SERVICES[i][0]) >= 0) names.push(SERVICES[i][1]);
    return names.join(' · ');
  }

  function focusable(row) { return row && !row.section; }

  /** A second OK within 5 s confirms (removing a friend, signing out). */
  function confirm(id) {
    if (confirming === id) { confirming = ''; clearTimeout(confirmTimer); return true; }
    confirming = id;
    clearTimeout(confirmTimer);
    confirmTimer = setTimeout(function () { confirming = ''; if (open) render(); }, 5000);
    render();
    return false;
  }

  // MARK: - Actions

  function flash(text, isWarn) {
    status = text; warn = !!isWarn;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () { status = ''; if (open) render(); }, 6000);
  }

  function done(okText) {
    return function (err) {
      if (err) flash(errorText(err), true);
      else if (okText) flash(typeof okText === 'function' ? okText() : okText);
      loadLists(function () { if (open) render(); });
      render();
    };
  }

  function answer(q, accept) {
    rpc('tv_answer', {p_token: token, p_request: q.id, p_accept: accept},
      done(accept ? Tf("You and {name} are friends now.", {name: q.from.name}) : T('Invite declined.')));
  }

  function remove(id, text) { rpc('tv_remove_friend', {p_token: token, p_friend: id}, done(text)); }

  function addFriend(code) {
    code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) { flash(T('A friend code has 6 letters and numbers.'), true); render(); return; }
    rpc('tv_add_friend', {p_token: token, p_code: code}, function (err, v) {
      if (err) { flash(errorText(err), true); render(); return; }
      var input = box && box.querySelector('input');
      if (input) input.value = '';
      flash(v.state === 'friends' ? Tf("You and {name} are friends now.", {name: v.who.name})
        : Tf('Invite sent to {name}.', {name: v.who.name}));
      loadLists(function () { if (open) render(); });
      render();
    });
  }

  var avatarTimer = 0;
  function setAvatar(d) {
    if (!me) return;
    me.avatar = (me.avatar + (d || 1) + AVATARS.length) % AVATARS.length;
    render();
    clearTimeout(avatarTimer);
    avatarTimer = setTimeout(function () { saveProfile({p_avatar: me.avatar}); }, 700);
  }

  function setName(name) {
    name = (name || '').replace(/^\s+|\s+$/g, '');
    if (!name) { flash(T('Type a name.'), true); render(); return; }
    saveProfile({p_name: name}, T('Name saved.'));
  }

  function toggleService(key) {
    if (!me) return;
    var list = (me.services || []).slice(), at = list.indexOf(key);
    if (at >= 0) list.splice(at, 1); else list.push(key);
    me.services = list;
    render();
    saveProfile({p_services: list});
  }

  function saveProfile(args, okText) {
    args.p_token = token;
    rpc('tv_set_profile', args, function (err, v) {
      if (err) flash(errorText(err), true);
      else { me = v; if (okText) flash(okText); }
      if (open) render();
    });
  }

  function signOut() {
    var t = token;
    rpc('tv_sign_out', {p_token: t}, function () {});
    forget();
  }

  function go(to) {
    view = to; focus = 0; btn = 0; confirming = '';
    render();
  }

  // MARK: - Drawing

  function render() {
    if (!open || !box) return;
    var typing = typingField();
    box.innerHTML = '';
    var head = el('div', 'head', box);
    if (view === 'signin') {
      el('div', 'title', head, T('Friends'));
      var pair = el('div', 'pair', box), qr = el('div', 'qr', pair);
      if (pairing) {
        var c = el('canvas', '', qr);
        QR.draw(c, pairUrl(pairing.code), 330);
      }
      var steps = el('div', 'steps', pair);
      el('div', 'lead', steps, T('Share what you watch with your friends, TV to TV.'));
      el('div', 'step', steps, T('1. Point your phone camera at the code.'));
      el('div', 'step', steps, T('2. Create your account or sign in.'));
      el('div', 'step', steps, T('3. This TV signs in by itself.'));
      if (pairing) {
        el('div', 'code', steps, pretty(pairing.code));
        el('div', 'small', steps, Tf('No camera? Open {page} and type the code.', {page: PAGE.replace(/^https:\/\//, '')}));
      }
      if (status) el('div', 'hint' + (warn ? ' warn' : ''), box, status);
      el('div', 'hint', box, T('OK gets a new code. Back closes.'));
      rows = [];
      return;
    }
    if (view === 'main') {
      if (me) avatar(head, me, 84);
      var who = el('div', 'who', head);
      el('div', 'title', who, me ? me.name : T('Friends'));
      if (me) el('div', 'sub', who, Tf('Your friend code: {code}', {code: pretty(me.code)}));
    } else {
      el('div', 'title', head, view === 'profile' ? T('My profile') : T('My streaming services'));
    }

    rows = build();
    if (focus >= rows.length) focus = rows.length - 1;
    while (focus > 0 && !focusable(rows[focus])) focus--;
    while (focus < rows.length - 1 && !focusable(rows[focus])) focus++;

    var list = el('div', 'list', box), holder = el('div', 'rows', list);
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], on = i === focus, row;
      if (r.section) { el('div', 'section' + (r.note ? ' note' : ''), holder, r.label); continue; }
      row = el('div', 'row' + (on ? ' focus' : '') + (r.field ? ' field' : '') + (r.warn ? ' warn' : ''), holder);
      if (r.field) {
        var input = el('input', '', row);
        input.type = 'text';
        input.placeholder = r.placeholder;
        input.value = r.field === 'name' ? (typing && typing.kind === 'name' ? typing.value : r.value) : (typing && typing.kind === 'code' ? typing.value : '');
        input.setAttribute('autocomplete', 'off');
        input.setAttribute('spellcheck', 'false');
        input.setAttribute('aria-label', r.label);
        input.setAttribute('data-kind', r.field);
        if (r.field === 'code') input.maxLength = 7;
        continue;
      }
      if (r.who) avatar(row, r.who, 50);
      var text = el('div', 'text', row);
      el('div', 'label', text, r.label);
      if (r.sub) el('div', 'sub', text, r.sub);
      if (r.avatarValue) avatar(el('div', 'value', row), me, 50);
      else if (r.value) el('div', 'value', row, r.value);
      if (r.buttons) {
        var bs = el('div', 'buttons', row);
        for (var b = 0; b < r.buttons.length; b++) {
          el('div', 'btn' + (on && b === btn ? ' focus' : '') + (r.buttons[b].warn ? ' warn' : ''), bs, r.buttons[b].label);
        }
      }
    }
    // Keeps the focused row in view: the list scrolls by whole rows (78 px each, sections included).
    var visible = 8, first = Math.max(0, Math.min(rows.length - visible, focus - 3));
    holder.style.webkitTransform = holder.style.transform = 'translateY(' + (-first * 78) + 'px)';

    if (status) el('div', 'hint' + (warn ? ' warn' : ''), box, status);
    el('div', 'hint', box, view === 'main' ? T('OK chooses, ← → pick a button, Back closes.') : T('Back returns.'));
    if (typing) {
      var again = box.querySelector('input[data-kind="' + typing.kind + '"]');
      if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) {} }
    }
  }

  /** The field being typed in, if any, so a new render keeps it (and the TV's keyboard). */
  function typingField() {
    var a = document.activeElement;
    if (!box || !a || a.tagName !== 'INPUT' || !box.contains(a)) return null;
    return {kind: a.getAttribute('data-kind'), value: a.value};
  }

  // MARK: - Keys

  function moveFocus(d) {
    var i = focus + d;
    while (i >= 0 && i < rows.length && !focusable(rows[i])) i += d;
    if (i >= 0 && i < rows.length) { focus = i; btn = 0; render(); }
  }

  function activate() {
    var r = rows[focus];
    if (!r) return;
    if (r.field) {
      var input = box.querySelector('input[data-kind="' + r.field + '"]');
      if (input) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {} }
      return;
    }
    if (r.buttons) r.buttons[Math.min(btn, r.buttons.length - 1)].run();
    else if (r.run) r.run();
  }

  /** A key while the sheet is open. True: handled (the page does nothing more with it). */
  function key(k) {
    var a = document.activeElement;
    if (a && a.tagName === 'INPUT' && box.contains(a)) {
      var kind = a.getAttribute('data-kind');
      if (k === keys.ok || k === 65376) {
        a.blur();
        if (kind === 'code') addFriend(a.value); else setName(a.value);
        return true;
      }
      if (k === keys.back || k === 27 || k === 65385) { a.blur(); return true; }
      if (k === keys.up || k === keys.down) { a.blur(); moveFocus(k === keys.up ? -1 : 1); return true; }
      return false;   // it types into the field
    }
    if (view === 'signin' && k === keys.ok) { startPairing(); return true; }
    if (k === keys.up) moveFocus(-1);
    else if (k === keys.down) moveFocus(1);
    else if (k === keys.left || k === keys.right) {
      var r = rows[focus], d = k === keys.left ? -1 : 1;
      if (I18N.rtl) d = -d;
      if (r && r.buttons) { btn = Math.max(0, Math.min(r.buttons.length - 1, btn + d)); render(); }
      else if (r && r.step) r.step(d);
    } else if (k === keys.ok) activate();
    else if (k === keys.back || k === 27 || k === 8) back();
    else return false;
    return true;
  }

  function back() {
    if (view === 'services') { go('profile'); focus = 2; render(); return; }
    if (view === 'profile') { go('main'); return; }
    close();
  }

  // MARK: - Open and close

  function show() {
    box = box || document.querySelector('#social .box');
    open = true;
    confirming = ''; status = ''; btn = 0; focus = 0;
    setClass(document.getElementById('social'), 'open', true);
    if (!token) { view = 'signin'; startPairing(); return; }
    view = 'main';
    render();
    loadLists(function () { if (open) render(); });
  }

  function close() {
    open = false;
    clearTimeout(pairTimer);
    pairing = null;
    var a = document.activeElement;
    if (a && a.tagName === 'INPUT' && box && box.contains(a)) a.blur();
    setClass(document.getElementById('social'), 'open', false);
    for (var i = 0; i < listeners.length; i++) listeners[i]('closed');
  }

  /** Once at start: the profile and the counts now, then once a minute while the page is in front. */
  function start() {
    refresh();
    clearInterval(pollTimer);
    pollTimer = setInterval(function () {
      if (document.hidden || !token) return;
      if (open && view === 'main') loadLists(function () { if (open) render(); });
      else refresh();
    }, 60000);
  }

  return {
    start: start,
    open: show,
    close: close,
    isOpen: function () { return open; },
    key: key,
    signedIn: function () { return !!token; },
    /** Invites waiting plus unread notifications: the number on the Friends button. */
    badge: function () { return counts.requests + counts.unread; },
    /** listener(event, text): 'badge' (the count changed), 'news' (a toast's text), 'closed'. */
    listen: function (f) { listeners.push(f); },
    text: T
  };
})();
