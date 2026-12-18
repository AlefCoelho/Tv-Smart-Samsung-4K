/*
 * QR codes in byte mode at error correction level M, versions 1 to 10 (up to 213 bytes): enough for a link.
 * After Project Nayuki's QR Code generator library (MIT License, Copyright (c) Project Nayuki,
 * https://www.nayuki.io/page/qr-code-generator-library), cut down to what the TV needs and written in ES5.
 * One fixed mask (0): every mask is valid, and phones read a TV screen easily.
 */
(function () {
  'use strict';

  var ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];   // level M, codewords per block, versions 1 to 10
  var BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

  function rawModules(ver) {
    var r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }

  function dataCodewords(ver) { return Math.floor(rawModules(ver) / 8) - ECC[ver - 1] * BLOCKS[ver - 1]; }

  function mul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  function divisor(degree) {
    var r = [], root = 1, i, j;
    for (i = 0; i < degree - 1; i++) r.push(0);
    r.push(1);
    for (i = 0; i < degree; i++) {
      for (j = 0; j < r.length; j++) {
        r[j] = mul(r[j], root);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      root = mul(root, 0x02);
    }
    return r;
  }

  function remainder(data, div) {
    var r = [], i, k;
    for (i = 0; i < div.length; i++) r.push(0);
    for (k = 0; k < data.length; k++) {
      var factor = data[k] ^ r.shift();
      r.push(0);
      for (i = 0; i < div.length; i++) r[i] ^= mul(div[i], factor);
    }
    return r;
  }

  function utf8(text) {
    var s = unescape(encodeURIComponent(text)), out = [];
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  /** The QR code for this text: {size, dark(x, y)}, or null when it's too long. */
  function make(text) {
    var bytes = utf8(text), ver, i, j;
    for (ver = 1; ver <= 10; ver++) if (4 + (ver <= 9 ? 8 : 16) + bytes.length * 8 <= dataCodewords(ver) * 8) break;
    if (ver > 10) return null;

    // The data bits, padded.
    var bits = [];
    function put(v, n) { for (var b = n - 1; b >= 0; b--) bits.push((v >>> b) & 1); }
    put(4, 4);
    put(bytes.length, ver <= 9 ? 8 : 16);
    for (i = 0; i < bytes.length; i++) put(bytes[i], 8);
    var capacity = dataCodewords(ver) * 8;
    put(0, Math.min(4, capacity - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < capacity; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = [];
    for (i = 0; i < bits.length; i += 8) {
      var v = 0;
      for (j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      data.push(v);
    }

    // Split into blocks, add each one's error correction, interleave.
    var numBlocks = BLOCKS[ver - 1], eccLen = ECC[ver - 1], raw = Math.floor(rawModules(ver) / 8);
    var numShort = numBlocks - raw % numBlocks, shortLen = Math.floor(raw / numBlocks), div = divisor(eccLen);
    var blocks = [], k = 0;
    for (i = 0; i < numBlocks; i++) {
      var dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      var ecc = remainder(dat, div);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var words = [];
    for (i = 0; i < blocks[0].length; i++) {
      for (j = 0; j < blocks.length; j++) if (i !== shortLen - eccLen || j >= numShort) words.push(blocks[j][i]);
    }

    // The matrix: function patterns first, then the data, the mask and the format bits.
    var size = ver * 4 + 17, mods = [], fn = [];
    for (i = 0; i < size; i++) { mods.push([]); fn.push([]); for (j = 0; j < size; j++) { mods[i].push(false); fn[i].push(false); } }
    function set(x, y, dark) { mods[y][x] = dark; fn[y][x] = true; }

    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    function finder(x, y) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) set(xx, yy, d !== 2 && d !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    if (ver > 1) {
      var n = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, pos = [6];
      for (var p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
        for (var ay = -2; ay <= 2; ay++) for (var ax = -2; ax <= 2; ax++) set(pos[i] + ax, pos[j] + ay, Math.max(Math.abs(ax), Math.abs(ay)) !== 1);
      }
    }
    function format(mask) {
      var d = mask, rem = d, b;   // level M is 00
      for (b = 0; b < 10; b++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var f = ((d << 10) | rem) ^ 0x5412;
      function bit(q) { return ((f >>> q) & 1) !== 0; }
      for (b = 0; b <= 5; b++) set(8, b, bit(b));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (b = 9; b < 15; b++) set(14 - b, 8, bit(b));
      for (b = 0; b < 8; b++) set(size - 1 - b, 8, bit(b));
      for (b = 8; b < 15; b++) set(8, size - 15 + b, bit(b));
      set(8, size - 8, true);
    }
    format(0);
    if (ver >= 7) {
      var rem = ver;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = (ver << 12) | rem;
      for (i = 0; i < 18; i++) {
        var on = ((vb >>> i) & 1) !== 0, a = size - 11 + i % 3, c = Math.floor(i / 3);
        set(a, c, on); set(c, a, on);
      }
    }

    var bit = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (j = 0; j < 2; j++) {
        var x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!fn[y][x] && bit < words.length * 8) {
          mods[y][x] = ((words[bit >>> 3] >>> (7 - (bit & 7))) & 1) !== 0;
          bit++;
        }
      }
    }
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (!fn[y][x] && (x + y) % 2 === 0) mods[y][x] = !mods[y][x];
    format(0);

    return {size: size, dark: function (px, py) { return px >= 0 && px < size && py >= 0 && py < size && mods[py][px]; }};
  }

  /** Draws the code on a canvas, dark on white with a 4-module quiet zone, as big as fits in px. */
  function draw(canvas, text, px) {
    var q = make(text);
    if (!q) return false;
    var cell = Math.max(1, Math.floor(px / (q.size + 8))), full = cell * (q.size + 8);
    canvas.width = full;
    canvas.height = full;
    var g = canvas.getContext('2d');
    g.fillStyle = '#FFF';
    g.fillRect(0, 0, full, full);
    g.fillStyle = '#000';
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.dark(x, y)) g.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
    return true;
  }

  window.QR = {make: make, draw: draw};
})();
