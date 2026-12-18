#!/usr/bin/env python3
"""Builds each site as its own Samsung TV app (a Tizen .wgt): its own name and icon in the TV's Apps list.

    python3 sites/build.py            # → out/sites/<Name>.wgt for every site below, not signed

The app opens its site full screen inside itself (not in the TV's browser). Sign each .wgt like the home screen's.
"""
import os
import zipfile

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'out', 'sites')

# package (10 letters or digits), name on the TV, address, icon colors (top, bottom), icon text
SITES = [
    ('LucroTurbo', 'LucroTurbo', 'https://www.lucroturbopro.com.br/', ('#18C964', '#0A6B4A'), 'LT'),
    ('ViceGameTV', 'ViceGame', 'https://vicegame.store/', ('#FF3CAC', '#784BA0'), 'VG'),
    ('ClaudeAITV', 'Claude', 'https://claude.ai/', ('#E0896A', '#B5532F'), 'C'),
    ('ChatGPTApp', 'ChatGPT', 'https://chatgpt.com/', ('#2E2E33', '#0D0D0F'), 'G'),
]

CONFIG = '''<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="{url}" version="1.0.0" viewmodes="maximized">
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


def icon(colors, text):
    size = 512
    top, bottom = [tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in colors]
    img = Image.new('RGBA', (size, size))
    grad = Image.new('RGBA', (size, size))
    d = ImageDraw.Draw(grad)
    for y in range(size):
        t = y / (size - 1.0)
        d.line([(0, y), (size, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,))
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=120, fill=255)
    img.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([6, 6, size - 7, size - 7], radius=114, outline=(255, 255, 255, 110), width=6)
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 220)
    w, h = d.textbbox((0, 0), text, font=font)[2:]
    d.text(((size - w) / 2, (size - h) / 2 - 20), text, font=font, fill='#FFFFFF')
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
