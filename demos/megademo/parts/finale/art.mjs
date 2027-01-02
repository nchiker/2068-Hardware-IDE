// FINALE's data: the sprite letters, the dot rings, the words and, for every frame, four bytes of what happens.
"use strict";
import { writeFileSync } from 'node:fs';
import { events, beats } from '../../music/score.mjs';
import { fontBank } from '../../lib/font.mjs';
import { CREDIT } from '../../layout.mjs';
import { mix, rgbBytes } from '../../lib/art.mjs';
import { bank as solidsBank } from '../solids/art.mjs';

const FRAMES = 12 * 96, PHRASE = 3 * 96;
const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// ---- the words: a line above the solid and one below it
const FOR = CREDIT.toUpperCase().replace(/^MADE FOR THE /, '');       // "TS2068 FPGA"
const PHRASES = [['THAT WAS', '2068 LEAP'], ['THANK YOU', 'FOR WATCHING'], ['MADE FOR THE', FOR], ['SEE YOU AGAIN', '2068 LEAP']];
const CHARS = [...new Set(PHRASES.flat().join('').replace(/ /g, ''))].sort();

// shape 0 a ball, then the letters: 10 x 14 dots of our font, coloured by line, with a dark shadow
export function shapes() {
  const out = new Uint8Array((1 + CHARS.length) * 256), font = fontBank();
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5), lit = Math.hypot(x - 5, y - 5);
    if (d < 5.2) out[y * 16 + x] = lit < 1.8 ? 15 : lit < 4.5 ? 14 : 9;
  }
  CHARS.forEach((c, n) => {
    const shape = out.subarray((1 + n) * 256, (2 + n) * 256);
    const dot = (x, y) => { const col = (x - 2) >> 1, row = y - 1; return x >= 2 && col < 5 && row >= 0 && row < 14 && (font[(c.charCodeAt(0) - 32) * 16 + row] >> (6 - col)) & 1; };
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      // white, with a dark edge all round
      if (dot(x, y)) shape[y * 16 + x] = 15;
      else if ([-1, 0, 1].some((v) => [-1, 0, 1].some((u) => dot(x + u, y + v)))) shape[y * 16 + x] = 8;
    }
  });
  if (out.length > 8192) throw new Error('finale: too many letters');
  return out;
}

// for each phrase 64 x (x / 2, y, shape): the sprites that are letters first; shape 0: stays on the ring. The fifth
// "phrase" takes every sprite to the middle.
function targets() {
  const out = new Uint8Array(5 * 192);
  PHRASES.forEach((lines, p) => {
    let n = 0;
    lines.forEach((text, row) => {
      if (text.length > 16) throw new Error('finale: a line of ' + text.length + ' letters, 16 fit');
      const x0 = 128 - text.length * 8;
      [...text].forEach((c, i) => { if (c !== ' ') out.set([(x0 + i * 16) >> 1, row ? 162 : 20, 1 + CHARS.indexOf(c)], p * 192 + 3 * n++); });
    });
  });
  for (let n = 0; n < 64; n++) out.set([60, 88, 0], 4 * 192 + 3 * n);
  return out;
}

// the bars' four colour sets, as SOLIDS' gold: 4 bars of 13 bands each, 39 bytes in 64
function bars() {
  const out = new Uint8Array(4 * 256), BASE = hex(0x101868);
  [0xD89018, 0x10B8A8, 0xD02088, 0x8858F0].forEach((colour, p) => {
    for (let k = 0; k < 4; k++) out.set(rgbBytes(Array.from({ length: 13 }, (_, i) => {
      const d = Math.abs(i - 6), c = mix(mix(hex(colour), [0, 0, 0], k * 0.14), hex(0xFFF0C0), d < 1.5 ? 0.6 : 0);
      return mix(c, BASE, (d / 7) ** 2);
    })), p * 256 + k * 64);
  });
  return out;
}

// bank 0: 4 bytes a frame: w (0-64, how far the sprites are into their words), the kick (0-15), the solid's size,
// phrase (bits 0-2) and solid (bits 3-5: 0 gem, 1 cube, 2 star). Then the words and the bars' colours.
export const AT_WORDS = 0x1200, AT_BARS = 0x1600, AT_FLASH = 0x1A00, AT_BODY = 0x1B00;
export function path() {
  const out = new Uint8Array(8192), kicks = beats(events('FINALE')).kicks;
  let since = 99;
  for (let f = 0; f < FRAMES; f++) {
    since = kicks.includes(f) ? 0 : since + 1;
    const p = Math.floor(f / PHRASE), t = f - p * PHRASE, kick = Math.round(15 * Math.exp(-since / 7));
    let w, phrase = p, solid = [0, 1, 2, 2][p];
    if (p < 3) w = smooth((t - 20) / 44) * (1 - smooth((t - 246) / 36));
    else if (t < 192) w = smooth((t - 12) / 44) * (1 - smooth((t - 156) / 32));
    else { w = smooth((t - 194) / 70); phrase = 4; }                  // the last bar: everything into the middle
    const base = [44, 40, 38, 40][p], grown = smooth(f / 40), fall = smooth((f - (FRAMES - 100)) / 84);
    const size = Math.max(3, Math.round((base * (0.35 + 0.65 * grown) + kick * 0.45) * (1 - fall)));
    out.set([Math.round(w * 64), kick, size, phrase | (solid << 3)], f * 4);
  }
  out.set(targets(), AT_WORDS);
  out.set(bars(), AT_BARS);
  // the border on the kick, as the film's but held well down: navy toward the gold, 16 steps, the last the brightest
  out.set(rgbBytes(Array.from({ length: 16 }, (_, i) => mix(hex(0x0C1250), hex(0x8A5C18), Math.exp(-(15 - i) / 7)))), AT_FLASH);
  // the solid's 72 colours, SOLIDS' own turned a new way for each of the four phrases
  const body = solidsBank().subarray(0x1200, 0x1200 + 216);
  [[0, 1, 2], [2, 0, 1], [1, 2, 0], [2, 1, 0]].forEach((turn, p) => out.set(Uint8Array.from(body, (_, i) => body[i - (i % 3) + turn[i % 3]]), AT_BODY + p * 216));
  return out;
}

// the rings, by angle: the dots' x, the two tilts' y, a wave; the sprites' ring
export function include(dir) {
  const turn = (i) => (i / 256) * 2 * Math.PI;
  const page = (name, f) => name + ':\n' + Array.from({ length: 16 }, (_, r) => '        db ' + Array.from({ length: 16 }, (_, c) => Math.round(f(r * 16 + c)) & 255).join(',') + '\n').join('');
  writeFileSync(dir + 'rings.inc',
    page('ringx', (i) => 128 + Math.cos(turn(i)) * 116)
    + page('ringya', (i) => 95 + Math.sin(turn(i)) * 24 + Math.cos(turn(i)) * 30)
    + page('ringyb', (i) => 95 + Math.sin(turn(i)) * 24 - Math.cos(turn(i)) * 30)
    + page('ringw', (i) => Math.sin(turn(i * 3)) * 7)
    + page('sprx', (i) => 120 + Math.cos(turn(i)) * 112)
    + page('spry', (i) => 88 + Math.sin(turn(i)) * 46));
  writeFileSync(dir + 'at.inc', 'AT_WORDS equ ' + AT_WORDS + '\nAT_BARS equ ' + AT_BARS + '\nAT_FLASH equ ' + AT_FLASH + '\nAT_BODY equ ' + AT_BODY + '\nSHAPES equ ' + (1 + CHARS.length) + '\n');
}
