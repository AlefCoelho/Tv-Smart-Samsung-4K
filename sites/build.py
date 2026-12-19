#!/usr/bin/env python3
"""Builds each site as its own Samsung TV app (a Tizen .wgt): its own name and icon in the TV's Apps list.

    python3 sites/build.py            # → out/sites/<Name>.wgt for every site below, not signed

The app opens its site full screen inside itself (not in the TV's browser). Sign each .wgt like the home screen's.
"""
import os
import zipfile

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'out', 'sites')

# package (10 letters or digits), name on the TV, address, icon colors (top, bottom), icon symbol
SITES = [
    ('LucroTurbo', 'LucroTurbo', 'https://www.lucroturbopro.com.br/', ('#2BE07A', '#0A6B4A'), 'chart'),
    ('ViceGameTV', 'ViceGame', 'https://vicegame.store/', ('#FF3CAC', '#6A3FA0'), 'gamepad'),
    ('ClaudeAITV', 'Claude', 'https://claude.ai/', ('#F0A07E', '#B5532F'), 'spark'),
    ('ChatGPTApp', 'ChatGPT', 'https://chatgpt.com/', ('#3A3D46', '#0D0D0F'), 'bubble'),
]

CONFIG = '''<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="{url}" version="1.0.1" viewmodes="maximized">
    <tizen:application id="{pkg}.App" package="{pkg}" required_version="2.3"/>
    <name>{name}</name>
    <content src="index.html"/>
    <icon src="icon.png"/>
    <feature name="http://tizen.org/feature/screen.size.all"/>
    <access origin="*" subdomains="true"/>
    <tizen:privilege name="http://tizen.org/privilege/internet"/>
    <tizen:profile name="tv-samsung"/>
    <tizen:setting screen-orientation="landscape" context-menu="enable" background-support="disable" encryption="disable" install-location="auto" hwkey-event="enable" pointing-device-support="enable"/>
</widget>
'''

# A moment of the site's colors while it loads, then the site itself, in this app's own window.
INDEX = '''<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>{name}</title>
<style>html,body{{margin:0;height:100%;background:{bottom};color:#fff;font:600 48px sans-serif}}
div{{position:absolute;top:50%;width:100%;margin-top:-30px;text-align:center}}</style></head>
<body><div>{name}</div>
<script>
document.addEventListener('keydown', function (e) {{
  if (e.keyCode === 10009) {{ try {{ tizen.application.getCurrentApplication().exit(); }} catch (x) {{}} }}
}});
location.replace('{url}');
</script></body></html>
'''


def icon(colors, glyph):
    """A glass app icon: the site's colors, a water-drop highlight on top and a white symbol (no brand logos)."""
    k = 4                      # drawn 4x, then scaled down, for smooth edges
    size = 512 * k
    top, bottom = [tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in colors]
    grad = Image.new('RGBA', (size, size))
    d = ImageDraw.Draw(grad)
    for y in range(size):
        t = y / (size - 1.0)
        d.line([(0, y), (size, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,))
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=118 * k, fill=255)
    img = Image.new('RGBA', (size, size))
    img.paste(grad, (0, 0), mask)

    # Water-drop highlight across the top, kept inside the shape.
    shine = Image.new('RGBA', (size, size))
    ImageDraw.Draw(shine).ellipse([-60 * k, -250 * k, 572 * k, 230 * k], fill=(255, 255, 255, 70))
    shine = shine.filter(ImageFilter.GaussianBlur(14 * k))
    img = Image.alpha_composite(img, Image.composite(shine, Image.new('RGBA', (size, size)), mask))

    g = Image.new('RGBA', (size, size))
    d = ImageDraw.Draw(g)
    w = (255, 255, 255, 255)
    s = lambda *v: [x * k for x in v]
    if glyph == 'chart':       # rising trend with an arrow, over three bars
        for i, h in enumerate((90, 150, 210)):
            x = 130 + i * 95
            d.rounded_rectangle(s(x, 400 - h, x + 60, 400), radius=12 * k, fill=(255, 255, 255, 150))
        d.line(s(110, 330, 210, 250, 280, 290, 390, 160), fill=w, width=34 * k, joint='curve')
        d.polygon(s(405, 120, 410, 215, 330, 150), fill=w)
    elif glyph == 'gamepad':   # a controller: body, d-pad, two buttons
        d.rounded_rectangle(s(76, 170, 436, 360), radius=95 * k, fill=w)
        c = bottom + (255,)
        d.rectangle(s(150, 248, 230, 282), fill=c)
        d.rectangle(s(173, 225, 207, 305), fill=c)
        d.ellipse(s(300, 225, 340, 265), fill=c)
        d.ellipse(s(345, 268, 385, 308), fill=c)
    elif glyph == 'spark':     # a four-point sparkle and a small one
        def star(cx, cy, r, inner):
            pts = []
            import math
            for i in range(8):
                a = math.pi / 4 * i - math.pi / 2
                rr = r if i % 2 == 0 else inner
                pts.append((cx + rr * math.cos(a)) * k)
                pts.append((cy + rr * math.sin(a)) * k)
            d.polygon(pts, fill=w)
        star(240, 275, 165, 42)
        star(380, 140, 60, 16)
    elif glyph == 'bubble':    # a speech bubble with three dots
        d.rounded_rectangle(s(96, 120, 416, 350), radius=80 * k, fill=w)
        d.polygon(s(150, 330, 140, 420, 240, 345), fill=w)
        c = bottom + (255,)
        for x in (180, 256, 332):
            d.ellipse(s(x - 24, 211, x + 24, 259), fill=c)
    img = Image.alpha_composite(img, g)

    # A thin bright rim, brighter at the top.
    rim = Image.new('RGBA', (size, size))
    ImageDraw.Draw(rim).rounded_rectangle([3 * k, 3 * k, size - 3 * k, size - 3 * k], radius=115 * k,
                                          outline=(255, 255, 255, 120), width=5 * k)
    img = Image.alpha_composite(img, rim)
    img = img.resize((512, 512), Image.LANCZOS)
    path = os.path.join(OUT, 'icon.png')
    img.save(path)
    return path


def main():
    os.makedirs(OUT, exist_ok=True)
    for pkg, name, url, colors, text in SITES:
        wgt = os.path.join(OUT, name + '.wgt')
        with zipfile.ZipFile(wgt, 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('config.xml', CONFIG.format(pkg=pkg, name=name, url=url))
            z.writestr('index.html', INDEX.format(name=name, url=url, bottom=colors[1]))
            z.write(icon(colors, text), 'icon.png')
        print('Built ' + wgt)


if __name__ == '__main__':
    main()
