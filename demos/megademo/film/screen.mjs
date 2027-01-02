// What the mock-up may draw: the board's picture as the plan gives it, and no more. 256 x 192 or 512 x 384 dots of 256
// palette entries (24-bit colours), the border from entries 0-7, 64 sprites of 16 x 16 with at most 16 on a line, and,
// for the scenes that repaint the palette line by line, up to 20 entries (16 up) of their own on each picture line.
"use strict";
import { fontBank } from '../lib/font.mjs';

export const SPRITES = 64, PER_LINE = 16, LINE_COLOURS = 20;

export function screen() {
  const s = {
    w: 256, h: 192, pix: new Uint8Array(512 * 384), pal: new Uint32Array(256), border: 0, borderLines: null, lines: null,
    sprites: [], stats: {},
    mode(wide) { s.w = wide ? 512 : 256; s.h = wide ? 384 : 192; },
    clear(c) { s.pix.fill(c, 0, s.w * s.h); },
    // a count the plan puts a ceiling on; the film prints the highest of each
    note(name, v) { if (!(s.stats[name] >= v)) s.stats[name] = v; },
    sprite(x, y, shape, flags = 0) { s.sprites.push({ x: Math.round(x), y: Math.round(y), shape, flags }); },   // earlier ones are on top; dot 0 of a shape is see-through
    begin() { s.sprites = []; s.lines = null; s.border = 0; s.borderLines = null; s.mode(false); s.pal.fill(0); s.pal[15] = 0xFFF4D6; },
    // out: 640 x 480 RGB
    compose(out) {
      const put = (at, c) => { out[at] = c >> 16; out[at + 1] = c >> 8; out[at + 2] = c; };
      for (let y = 0; y < 480; y++) {
        const c = s.pal[(s.borderLines ? s.borderLines[y >> 1] : s.border) & 7];
        for (let x = 0; x < 640; x++) if (y < 48 || y >= 432 || x < 64 || x >= 576) put(3 * (640 * y + x), c);
      }
      const k = s.w === 256 ? 2 : 1, lut = new Uint32Array(256);
      for (let y = 0; y < s.h; y++) {
        lut.set(s.pal);
        if (s.lines) { if (s.lines[y].length > LINE_COLOURS) throw new Error('more than ' + LINE_COLOURS + ' colours on a line'); lut.set(s.lines[y], 16); }
        for (let x = 0; x < s.w; x++) {
          const c = lut[s.pix[y * s.w + x]];
          for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) put(3 * (640 * (48 + y * k + v) + 64 + x * k + u), c);
        }
      }
      // sprites: 16 a line, the lowest numbers, drawn highest first so that the lowest ends on top
      if (s.sprites.length > SPRITES) throw new Error(s.sprites.length + ' sprites');
      s.note('sprites', s.sprites.length);
      const on = Array.from({ length: 192 }, () => []);
      let dropped = 0;
      for (const sp of s.sprites) {
        if (sp.x <= -16 || sp.x >= 256) continue;
        for (let y = Math.max(sp.y, 0); y < Math.min(sp.y + 16, 192); y++) if (on[y].length < PER_LINE) on[y].push(sp); else dropped++;
      }
      s.note('sprite rows dropped (16 a line)', dropped);
      for (let y = 0; y < 192; y++) for (let i = on[y].length - 1; i >= 0; i--) {
        const sp = on[y][i], row = sp.flags & 2 ? 15 - (y - sp.y) : y - sp.y;
        for (let dx = 0; dx < 16; dx++) {
          const x = sp.x + dx, n = sp.shape[row * 16 + (sp.flags & 1 ? 15 - dx : dx)];
          if (!n || x < 0 || x >= 256) continue;
          if (n === (s.border & 7)) s.note('sprite dots in the border colour', 1);
          if (s.lines && n >= 16) throw new Error('a sprite colour above 15 where the palette changes by line');
          for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) put(3 * (640 * (48 + y * 2 + v) + 64 + x * 2 + u), s.pal[n]);
        }
      }
    },
  };
  return s;
}

// ---- colours
export const rgb = (r, g, b) => (Math.max(0, Math.min(255, r | 0)) << 16) | (Math.max(0, Math.min(255, g | 0)) << 8) | Math.max(0, Math.min(255, b | 0));
export const mix = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return rgb(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t, ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t, (a & 255) * (1 - t) + (b & 255) * t); };
export function hsv(h, s, v) {
  h = ((h % 1) + 1) % 1;
  const f = (n) => { const k = (n + h * 6) % 6; return v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; };
  return rgb(f(5), f(3), f(1));
}
// dark to the colour to near white, t from 0 to 1
export const shade = (colour, t) => t < 0.75 ? mix(0x000000, colour, 0.18 + 0.82 * t / 0.75) : mix(colour, 0xFFFFFF, (t - 0.75) * 3);
export const ramp = (pal, at, n, colour) => { for (let i = 0; i < n; i++) pal[at + i] = shade(colour, i / (n - 1)); };

// ---- drawing into the picture
export function span(s, y, x0, x1, c) {
  if (y < 0 || y >= s.h) return;
  x0 = Math.max(0, Math.round(x0)); x1 = Math.min(s.w, Math.round(x1));
  if (x1 > x0) s.pix.fill(c, y * s.w + x0, y * s.w + x1);
}
// a convex polygon, [[x, y] ...]: for each line it covers, cb(y, left, right)
export function rows(pts, h, cb) {
  let top = Infinity, bot = -Infinity;
  for (const p of pts) { top = Math.min(top, p[1]); bot = Math.max(bot, p[1]); }
  for (let y = Math.max(0, Math.ceil(top - 0.5)); y < Math.min(h, bot - 0.5); y++) {
    let l = Infinity, r = -Infinity;
    const at = y + 0.5;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= at) !== (b[1] <= at)) { const x = a[0] + (b[0] - a[0]) * (at - a[1]) / (b[1] - a[1]); l = Math.min(l, x); r = Math.max(r, x); }
    }
    if (r > l) cb(y, l, r);
  }
}
export const poly = (s, pts, c) => rows(pts, s.h, (y, l, r) => span(s, y, l, r, c));
export const disc = (s, cx, cy, r, c) => { for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(s.h - 1, cy + r); y++) { const w = Math.sqrt(Math.max(0, r * r - (y - cy) ** 2)); span(s, y, cx - w, cx + w, c); } };
export function line(s, x0, y0, x1, y1, c) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) { const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n); if (x >= 0 && x < s.w && y >= 0 && y < s.h) s.pix[y * s.w + x] = c; }
  return n;
}
export const dot = (s, x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < s.w && y >= 0 && y < s.h) s.pix[y * s.w + x] = c; };

// ---- letters
const FONT = fontBank();
export const glyph = (ch, x, y) => !!(FONT[(ch.charCodeAt(0) - 32) * 16 + y] & (0x80 >> x));
export function caption(s, text, y = s.h - 16, ink = 15, paper = 0) {
  if (text.length * 8 > s.w) throw new Error('caption too long: ' + text);
  const x0 = (s.w - text.length * 8) >> 1;
  for (let v = 0; v < 16; v++) { span(s, y + v, 0, s.w, paper); for (let i = 0; i < text.length; i++) for (let u = 0; u < 8; u++) if (glyph(text[i], u, v)) s.pix[(y + v) * s.w + x0 + i * 8 + u] = ink; }
}

// ---- sprite shapes (256 bytes, 0 see-through)
export const shape = (f) => { const out = new Uint8Array(256); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) out[y * 16 + x] = f(x, y) | 0; return out; };
// a lit ball of radius r in the middle, from n entries at `first`
export const ball = (r, first, n) => shape((x, y) => {
  const dx = (x - 7.5) / r, dy = (y - 7.5) / r, d = dx * dx + dy * dy;
  if (d > 1) return 0;
  const light = Math.max(0, (-dx * 0.45 - dy * 0.55 + Math.sqrt(1 - d) * 0.7));
  return first + Math.min(n - 1, Math.floor(light * n));
});
// a picture of w x h sprites: f(x, y) in dots; each shape comes with its place
export function tiles(w, h, f) {
  const out = [];
  for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) out.push({ dx: tx * 16, dy: ty * 16, shape: shape((x, y) => f(tx * 16 + x, ty * 16 + y)) });
  return out;
}

// ---- 3D
export function turn(v, a, b, c = 0) {                      // about x, then y, then z
  let [x, y, z] = v, t;
  t = y * Math.cos(a) - z * Math.sin(a); z = y * Math.sin(a) + z * Math.cos(a); y = t;
  t = x * Math.cos(b) + z * Math.sin(b); z = -x * Math.sin(b) + z * Math.cos(b); x = t;
  t = x * Math.cos(c) - y * Math.sin(c); y = x * Math.sin(c) + y * Math.cos(c); x = t;
  return [x, y, z];
}
export const eye = (v, cx, cy, d = 420) => { const k = d / (d + v[2]); return [cx + v[0] * k, cy + v[1] * k, v[2], k]; };
// repeatable noise
export const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
