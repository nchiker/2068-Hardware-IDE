// TWIST's data, after film/scenes/twist.mjs: the column's rows (6 widths x 4 colour sets x 32 turns of a quarter), the
// tables, B1's sampled drums with each different frame once, and one 32-byte record a frame.
"use strict";
import { cues, mixCues, smooth, rgbOf } from '../road/cues.mjs';
import { twistBars, BAR_BYTES, LINES_A_FRAME } from '../../music/samples.mjs';
import { volumeTables } from '../../lib/ay.mjs';
import { ball } from '../../film/screen.mjs';

const FRAMES = 12 * 96, BEAT = 24, TURN = 128, RADII = [14, 32, 50, 55, 72, 91];
const SETS = [[0xE87828, 0x20C8B8, 0xFFB060, 0x108878], [0xA8F020, 0x9040F0, 0xE0FF80, 0x5828B0]];
const mix = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return rgbOf(a).map((v, i) => Math.floor(v * (1 - t) + rgbOf(b)[i] * t)); };
const toInt = (c) => (c[0] << 16) | (c[1] << 8) | c[2];
const units = (rad) => rad * TURN / (2 * Math.PI);       // angles of the column: 128 to a turn
const u256 = (rad) => rad * 256 / (2 * Math.PI);         // phases of the tables: 256 to a turn
const wave = (i) => Math.sin(i * 2 * Math.PI / 256);

export function rows() {                                 // [width][set * 32 + turn] x 128 dots
  const out = new Uint8Array(RADII.length * 4 * 32 * 128);
  RADII.forEach((R, w) => { for (let s = 0; s < 4; s++) for (let t = 0; t < 32; t++) {
    const row = out.subarray((w * 128 + s * 32 + t) * 128, (w * 128 + s * 32 + t + 1) * 128), back = 16 + 5 * s;
    const span = (x0, x1, c) => { x0 = Math.max(0, Math.round(x0 + 64)); x1 = Math.min(128, Math.round(x1 + 64)); if (x1 > x0) row.fill(c, x0, x1); };
    row.fill(back);
    const xs = [0, 1, 2, 3].map((i) => Math.max(-64, Math.min(64, Math.cos(t / TURN * 2 * Math.PI + i * Math.PI / 2) * R)));
    for (let i = 0; i < 4; i++) {
      const x0 = xs[i], x1 = xs[(i + 1) % 4];
      if (x1 >= x0) continue;
      const d = x0 - x1;
      span(x1, x0, back + 1 + i);
      for (let k = 0; k < 4; k++) span(x1 + d * (k / 4 + 0.08), x1 + d * (k / 4 + 0.17), back + 1 + ((i + 2) & 3));
      span(x1, x1 + 1, back);
    }
  } });
  return out;
}
export const shapes = () => { const out = new Uint8Array(768); [ball(3.5, 1, 4), ball(5, 5, 4), ball(6.5, 5, 4)].forEach((s, i) => out.set(s, i * 256)); return out; };

const bars = twistBars();
// The part maps the samples anew every frame, from that frame's record: so each different 262-byte frame is kept once.
const AT = new Map(), kept = [], MIXBAR = 96;
function chunk(bar, frame) {                             // where the samples of a frame of bar `bar` of bars.bytes are
  const a = bar * BAR_BYTES + frame * LINES_A_FRAME, c = bars.bytes.subarray(a, a + LINES_A_FRAME), key = Buffer.from(c).toString('latin1');
  if (!AT.has(key)) { AT.set(key, kept.length * LINES_A_FRAME); kept.push(c); }
  return AT.get(key);
}
const OFFSETS = [...Array.from({ length: FRAMES }, (_, f) => chunk(bars.order[Math.floor(f / 96)], f % 96)), ...Array.from({ length: MIXBAR }, (_, f) => chunk(bars.mix, f))];
export function samples() {                              // the different frames one after another, and a bank to spare
  const out = new Uint8Array(kept.length * LINES_A_FRAME + 8192).fill(128);
  kept.forEach((k, i) => out.set(k, i * LINES_A_FRAME));
  return out;
}
// the second bank of tables starts where the first ends: slots 6 and 7, pages $C0-$FF
export function tables(bank) {
  const out = new Uint8Array(16384), page = (p) => out.subarray((p - 0xC0) * 256, (p - 0xC0 + 1) * 256);
  out.set(volumeTables(), 0);                                          // C0-C2
  for (let i = 0; i < 256; i++) {
    const a = Math.sin(i * 2 * Math.PI / 128) ** 2, b = Math.max(0, wave(i + 40)) ** 2;
    const back = rgbOf(toInt(mix(toInt(mix(0x100404, 0x582008, a)), 0x063830, b)));
    for (let c = 0; c < 3; c++) page(0xC3 + c)[i] = back[c];           // C3-C5: the colour behind, by line
    page(0xC6)[i] = (Math.floor(i / 14) & 1) * 64;                     // C6: the dim bands
    page(0xC7)[i] = Math.floor(u256(i * 0.052)) & 255;                 // C7: a line's place round the ribbon
    const s = wave(i), z = Math.cos(i * 2 * Math.PI / 256);
    page(0xC8)[i] = z < 0 && Math.abs(s) * 76 < 54 ? 0 : (z < -0.3 ? 1 : z < 0.5 ? 2 : 3);   // C8: a ball's size, 0 hidden
    for (let l = 0; l < 5; l++) page(0xC9 + l)[i] = Math.round(s * units(0.7) * l / 4) & 255;        // C9-CD: the wave
    for (let l = 0; l < 9; l++) page(0xCE + l)[i] = Math.round(s * 34 * l / 8) & 255;                // CE-D6: the sway
    for (let l = 0; l < 9; l++) page(0xD7 + l)[i] = Math.round(s * 30 * l / 8) & 255;                // D7-DF: the rubber
    for (let l = 0; l < 6; l++) page(0xE0 + l)[i] = Math.round(s * (62 + 28 * l / 5)) & 255;         // E0-E5: the ribbon's x
  }
  RADII.forEach((_, w) => { for (let n = 0; n < 128; n++) {            // E6-F7: where each row is: 3 pages a width
    const at = bank.ROWS * 8192 + (w * 128 + n) * 128;
    for (let c = 0; c < 3; c++) page(0xE6 + 3 * w + c)[n] = (at >> (8 * c)) & 255;
  } });
  for (let b = 0; b < 16; b++) {                                       // F8: the faces' colours, 16 bytes a block
    const q = b & 3, band = (b >> 2) & 1, set = b >> 3;
    for (let j = 0; j < 4; j++) page(0xF8).set(mix(SETS[set][(j - q) & 3], 0x000000, band * 0.42), b * 16 + j * 3);
  }
  for (let i = 0; i < 256; i++) [1.262, 0.489, 2.445].forEach((k, p) => { page(0xF9 + p)[i] = Math.floor(i * k) & 255; });   // F9-FB
  return out;
}
// what a frame of the scene is: the numbers of the column, and what the build checks
function state(c, f) {
  const t = f / 60, o = f - (FRAMES - BEAT), kick = c.kick(f), snares = c.snares(f);
  const face = o > 0 ? smooth(o / (BEAT - 6)) : 0, still = o > 0 ? smooth(o / 18) : 0, grown = o > 16 ? smooth((o - 16) / 6) : 0;
  const rubber = f >= 6 * 96 ? smooth((f - 6 * 96) / 48) : 0;
  const R = 50 * (f < 20 ? smooth(f / 20) : 1) * (1 + (o > 0 ? 0 : kick * 0.1)) + grown * 41;      // no kick on the way out: a narrower column covers more
  let level = 0;
  RADII.forEach((r, i) => { if (Math.abs(r - R) < Math.abs(RADII[level] - R)) level = i; });
  const turn = 2 * Math.PI;
  const angle = (((t * 2.6 + Math.sin(t * 1.7) * 2) % turn + turn) % turn) * (1 - face) + 0.785 * face;
  return {
    t, o, kick, face, still, rubber, level, set: Math.floor(snares / 2) % 2, flip: snares % 2, angle,
    step: 0.018 * Math.sin(t * 2.3) * (1 - face), wavePhase: -3 * t, wave: Math.round(4 * (1 - face)),
    sway1: Math.round(8 * (1 - still)), sway2: Math.round(8 * rubber * (1 - still)), phase1: 3.1 * t, phase2: 5 * t,
  };
}
const xOf = (s, y) => (y % 4 < 2 || y >= 188 ? xAt(s, Math.min(188, y & ~3)) : (xAt(s, y & ~3) + xAt(s, (y & ~3) + 4)) >> 1);
const xAt = (s, y) => 64 + Math.round(wave(u256(s.phase1) + y * 0.489) * 34 * s.sway1 / 8) + Math.round(wave(u256(s.phase2) + y * 2.445) * 30 * s.sway2 / 8);

export function path(bank) {
  const c = cues('TWIST'), out = new Uint8Array((FRAMES + MIXBAR) * 32), left = [];
  // after the section's records, one bar more for MEGAMIX: the rubber column, on that bar's own beats, samples and colour
  const m = mixCues('TWIST');
  const states = [...Array.from({ length: FRAMES }, (_, f) => state(c, f)),
    ...Array.from({ length: MIXBAR }, (_, i) => state({ kick: (f) => m.kick(f - 8 * 96), snares: (f) => m.snares(f - 8 * 96) + 2 }, 8 * 96 + i))];
  states.forEach((s, f) => {
    const w = (v) => [v & 255, (v >> 8) & 255];
    const smp = OFFSETS[f];
    const colour = mix(0x180804, s.flip ? 0x20A090 : 0xC06018, s.kick);
    const radius = 76 + Math.sin(s.t * 1.3) * 14;
    out.set([
      ...w(Math.round(units(s.angle) * 256)), ...w(Math.round(units(s.step) * 1024)),
      Math.floor(u256(s.wavePhase)) & 255, 0xC9 + s.wave,
      0xCE + s.sway1, Math.floor(u256(s.phase1)) & 255, 0xD7 + s.sway2, Math.floor(u256(s.phase2)) & 255,
      0xE6 + 3 * s.level, (f * 2) % 28, s.set * 128 + s.flip * 64, Math.floor(f * 1.4) & 255,
      Math.floor(f * 0.9) % 192, Math.floor(u256(s.t * 3.4)) & 255, 0xE0 + Math.max(0, Math.min(5, Math.round((radius - 62) / 28 * 5))),
      (f < 20 || s.o > 0 ? 1 : 0) | (f >= 192 ? 2 : 0), ...colour, bank.SMP + (smp >> 13), ...w(0x8000 + (smp & 8191))], f * 32);
  });
  // a row is drawn over the picture of two frames before: it has to cover what that one left
  let bare = 0, worst = 0;
  for (let f = 2; f < states.length; f++) if (f !== FRAMES && f !== FRAMES + 1) for (let y = 0; y < 192; y += 2) {
    const a = states[f - 2], half = Math.min(64, RADII[a.level]), was = xOf(a, y) + 64, now = xOf(states[f], y);
    const over = Math.max(now - (was - half), (was + half) - (now + 128));
    if (over > 0) { bare++; worst = Math.max(worst, over); if (process.env.LEAP_WHERE) console.log(f, y, over, a.level, states[f].level, was, now); }
  }
  left.push(bare, worst);
  console.log('twist: rows that may leave dots of an older picture: ' + bare + ' (worst ' + worst + ' dots)');
  return out;
}
