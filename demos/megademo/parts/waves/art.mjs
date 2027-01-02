// WAVES' data, after film/scenes/waves.mjs: for each of the four colour sets two fields of 10 colours a line (80 lines
// round, so a field slides by starting further in), the static picture that says which of the 20 colours each dot is,
// the letters, and 8 bytes a frame.
"use strict";
import { writeFileSync } from 'node:fs';
import { cues, rgbOf } from '../road/cues.mjs';
import { hsv, glyph, tiles } from '../../film/screen.mjs';
import { CREDIT } from '../../layout.mjs';

const FRAMES = 16 * 96, BEAT = 24, ROUND = 80, FIELD = ROUND + 192, TAU = 2 * Math.PI;

const colourOf = (set, y, i) => {                        // line y of a field; i 0-9 left, 10-19 right
  const half = i < 10 ? 1 : -1, k = i % 10, w = y * TAU / ROUND;
  const hue = set * 0.23 + 0.16 * Math.sin(w * half) + k * 0.035 * half + (half < 0 ? 0.33 : 0);
  const v = 0.28 + 0.72 * Math.max(0, Math.sin(k / 10 * TAU + w * half)) ** 1.5;
  return hsv(Math.round(hue * 180) / 180, 0.85 - 0.3 * (v > 0.9), v);
};
export function field() {                                // bank set * 2 + side: FIELD lines of 10 colours
  const out = new Uint8Array(8 * 8192);
  for (let set = 0; set < 4; set++) for (let side = 0; side < 2; side++) for (let y = 0; y < FIELD; y++)
    for (let k = 0; k < 10; k++) out.set(rgbOf(colourOf(set, y % ROUND, side * 10 + k)), (set * 2 + side) * 8192 + y * 30 + k * 3);
  return out;
}
export const COLOURS = (() => { const seen = new Set(); for (let y = 0; y < 192; y++) for (let i = 0; i < 20; i++) seen.add(colourOf(0, (y + (i < 10 ? 0 : 37)) % ROUND, i)); return seen.size; })();
const TEXT = ' HELLO!   ' + COLOURS + ' COLOURS   ' + CREDIT.toUpperCase() + '   THANKS FOR WATCHING';
const CHARS = [...new Set(TEXT.replaceAll(' ', ''))];

export function picture() {                              // dot = its line's set of 20 (y mod 12), and which of the 20
  const out = new Uint8Array(256 * 192);
  for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) {
    const left = x < 128 + Math.sin(y * 0.065) * 22;
    const q = (x + Math.sin(y * 0.09) * 14 + Math.sin(x * 0.05 + y * 0.03) * 10) / 13;
    out[y * 256 + x] = 16 + 20 * (y % 12) + (left ? 0 : 10) + ((Math.floor(q) % 10) + 10) % 10;
  }
  return out;
}
function letter(ch, body) {                              // film: pour.mjs letter(), edge 14
  const on = (x, y) => x >= 0 && y >= 0 && x < 32 && y < 32 && glyph(ch, x >> 2, y >> 1);
  return tiles(2, 2, (x, y) => {
    const X = x - 2, Y = y + 1;
    if (on(X, Y)) return on(X - 1, Y - 1) && on(X + 1, Y + 1) ? body(y) : 15;
    return on(X - 2, Y) || on(X + 2, Y) || on(X, Y - 2) || on(X, Y + 2) ? 14 : 0;
  });
}
export function shapes() {                               // letter n: shapes 4n..4n+3, its mirror image 128 + 4n
  if (CHARS.length > 32) throw new Error(CHARS.length + ' different letters, 32 fit');
  const out = new Uint8Array(65536);
  CHARS.forEach((ch, n) => {
    letter(ch, (y) => (y < 14 ? 15 : y < 20 ? 13 : 12)).forEach((p, k) => out.set(p.shape, (4 * n + k) * 256));
    letter(ch, (y) => (y < 12 ? 11 : y < 22 ? 10 : 9)).forEach((p, k) => out.set(p.shape, (128 + 4 * n + k) * 256));
  });
  return out;
}
// where each of the 64 sprites has got to, f frames into the blow (1-23): x and y to add, 16-bit
export function blow() {
  const out = new Uint8Array(23 * 256), view = new DataView(out.buffer);
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  for (let f = 1; f <= 23; f++) for (let k = 0; k < 128; k++) view.setInt16((f - 1) * 256 + k * 2, Math.round((rnd(k) - 0.5) * 30) * f, true);
  return out;
}
export function path() {
  const c = cues('WAVES'), out = new Uint8Array(FRAMES * 8);
  let most = 0, line = 0;
  for (let f = 0; f < FRAMES; f++) {
    const set = Math.floor(f / 384) % 4, dir = set % 2 ? -1 : 1, o = f - (FRAMES - BEAT);
    const scroll = Math.floor(f * 1.6) - 220;
    const first = Math.floor((scroll - 32) / 36) + 1, x0 = first * 36 - scroll;      // -32 < x0 <= 4
    const slide = Math.floor(f * 1.5) * dir;
    out.set([first + 16, x0 + 32, Math.floor(f * 2.24) & 255, Math.round(c.kick(f) * 6),
      ((slide % ROUND) + ROUND) % ROUND, (((37 - slide) % ROUND) + ROUND) % ROUND, set | (dir < 0 ? 4 : 0), Math.max(0, o)], f * 8);
    // what the sprites come to: 64 in all, 16 on a line
    let columns = 0;
    for (let n = 0; n < 9; n++) { const i = first + n; if (i < 0 || i >= TEXT.length || TEXT[i] === ' ') continue; for (const dx of [0, 16]) { const x = x0 + 36 * n + dx; if (x > -16 && x < 256) columns++; } }
    most = Math.max(most, columns * 4); line = Math.max(line, columns);
  }
  console.log('waves: at most ' + most + ' sprites, ' + line + ' on a line; ' + COLOURS + ' colours');
  if (most > 64 || line > 16) throw new Error('too many sprites');
  return out;
}
export function include(dir) {
  const db = (name, list) => name + ':\n' + Array.from({ length: Math.ceil(list.length / 24) }, (_, i) => '        db ' + list.slice(24 * i, 24 * i + 24).join(',')).join('\n') + '\n';
  const chars = [...TEXT].map((ch) => (ch === ' ' ? 255 : 4 * CHARS.indexOf(ch)));
  const wave = Array.from({ length: 256 }, (_, i) => Math.round(Math.sin(i / 256 * TAU) * 22) & 255);
  // the border's stripes, going down and going up, and their colours: 7 a set
  const stripes = (dir) => Array.from({ length: 296 }, (_, i) => 1 + ((((i * dir) >> 3) % 7) + 7) % 7);
  const border = [0, 1, 2, 3].flatMap((set) => Array.from({ length: 7 }, (_, n) => rgbOf(hsv(set * 0.23 + (n + 1) * 0.04, 0.9, 0.25 + 0.6 * Math.max(0, Math.sin((n + 1) * 0.9))))).flat());
  // entries 8-15: 8 black, 9-11 the mirrored letters, 12-14 the letters and their edge, 15 white
  const fixed = [0, 0, 0, 0x30, 0x30, 0x40, 0x50, 0x50, 0x68, 0x70, 0x70, 0x90, 0x60, 0xA0, 0xFF, 0xB0, 0xD8, 0xFF, 0x08, 0x00, 0x08, 255, 255, 255];
  writeFileSync(dir + 'text.inc', 'TEXTLEN equ ' + TEXT.length + '\n' + db('text', chars));
  writeFileSync(dir + 'tables.inc', db('wave', wave) + db('stripes_down', stripes(1)) + db('stripes_up', stripes(-1)) + db('bordercol', border) + db('fixed', fixed));
}
