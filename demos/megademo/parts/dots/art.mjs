// DOTS (plan scene 6): the data. 512 dots in 3D: the shapes, the perspective table, the moving background's colours and,
// for every frame of the scene, the turn, the swell, the morph and the scatter, so the Z80 does no trigonometry.
"use strict";
import { events, beats } from '../../music/score.mjs';
import { mix, rnd, smooth } from '../../film/screen.mjs';

const BEAT = 24, { kicks, snares } = beats(events('DOTS'));
// frames since the last of a list of beats
const since = (list, f) => { let at = -1e9; for (const x of list) { if (x > f) break; at = x; } return f - at; };
const N = 512, LEN = 1152, SEG = 192, BANK = 8192;
export const CY = 80, CX = 128;
const byte = (v) => { const b = Math.round(v); if (b < -128 || b > 127) throw new Error('dots: ' + v + ' is not a signed byte'); return b & 255; };
const s8 = (b) => (b << 24) >> 24;

// ---- shapes: 0 ball, 1 ring, 2 cube, 3 shell, 4 wave, 5 word, 6 line, 7 far cloud, 8 scatter
const make = (f) => Array.from({ length: N }, (_, i) => f(i, i / N));
const R = 50;
const ball = make((i) => { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r * R, y * R, Math.sin(a) * r * R]; });
const ring = make((i) => { const a = (i >> 3) / 64 * 6.2832, b = (i & 7) / 8 * 6.2832, q = 46 + Math.cos(b) * 12; return [Math.cos(a) * q, Math.sin(b) * 12, Math.sin(a) * q]; });
const cube = make((i) => { const x = i % 8, y = (i >> 3) % 8, z = i >> 6; return [(x - 3.5) * 8.4, (y - 3.5) * 8.4, (z - 3.5) * 8.4]; });
const shell = make((i, k) => { const a = k * 37.7, r = 5 + k * 54; return [Math.cos(a) * r, (k - 0.5) * 64 * (1.2 - k * 0.5), Math.sin(a) * r]; });
const waveAt = (i) => [(i % 32 - 15.5) * 3.3, ((i >> 5) - 7.5) * 4.6];
const waveR = make((i) => Math.round(Math.hypot(...waveAt(i)) * 0.14 / 6.2832 * 256) & 255);
const waveY = (r, f) => Math.round(Math.sin((r - f * 4.4) / 256 * 6.2832) * 15);
const wave = make((i) => { const [x, z] = waveAt(i); return [x, waveY(waveR[i], 5 * SEG), z]; });

const LETTERS = { 2: '01110100010000100010001000100011111', 0: '01110100011001110101110011000101110', 6: '00110010001000011110100011000101110', 8: '01110100011000101110100011000101110' };
const word = (() => {
  const on = [];
  [...'2068'].forEach((ch, c) => { for (let v = 0; v < 7; v++) for (let u = 0; u < 5; u++) if (LETTERS[ch][v * 5 + u] === '1') on.push([c * 6 + u, v]); });
  // every lit cell: 2 x 2 dots in front, the same again behind (and any spare dots in the middle)
  return make((i) => {
    const [x, y] = on[i % on.length], l = Math.floor(i / on.length) % 8;
    return [(x - 11) * 7 + ((l & 1) ? 1.7 : -1.7), (y - 3) * 9 + ((l & 2) ? 2.2 : -2.2), (l & 4) ? 5 : -5];
  });
})();
const line = make((i) => [0, (i - N / 2) * 0.2, 0]);
const noise = (k, r, wide = 1) => make((i) => { const y = 2 * rnd(i + k) - 1, q = Math.sqrt(1 - y * y), a = rnd(i * 3 + k + 7) * 6.2832, l = r * (0.35 + 0.65 * rnd(i * 5 + k)); return [Math.cos(a) * q * l * wide, y * l * (wide > 1 ? 0.75 : 1), Math.sin(a) * q * l * wide]; });
const SIGNED = [ball, ring, cube, shell, wave, word, line, noise(11, 40), noise(99, 42, 1.4)];
const SHAPES = SIGNED.map((s) => s.map((p) => p.map(byte)));

export function shapes() {
  const out = new Uint8Array(3 * BANK);
  SHAPES.forEach((s, n) => s.forEach(([x, y, z], i) => out.set([x, y, z, 0], n * 2048 + i * 4)));
  out.set(waveR, 2 * BANK + 2048);                                   // after shape 8
  for (let i = 0; i < 256; i++) out[2 * BANK + 2560 + i] = byte(Math.sin(i / 256 * 6.2832) * 15);
  return out;
}

// ---- perspective: 32 depths (z from -128 up in steps of 8) of 256 values
const kAt = (level) => 320 / (320 + Math.max(-70, Math.min(70, level * 8 - 128 + 4)));
export function persp() {
  const out = new Uint8Array(BANK);
  for (let l = 0; l < 32; l++) for (let v = 0; v < 256; v++) out[l * 256 + v] = Math.max(-128, Math.min(127, Math.round(s8(v) * kAt(l)))) & 255;
  return out;
}

// ---- the moving background: a ring of 256 colours, twice over (192 are shown, from any start)
export function grad() {
  const out = new Uint8Array(BANK);
  for (let i = 0; i < 512; i++) {
    const a = Math.sin(i / 256 * 6.2832 * 3), b = Math.sin(i / 256 * 6.2832);
    const c = mix(mix(0x08001C, 0x38106A, a * a * a), 0x5A1840, Math.max(0, b) ** 2);
    if (i * 3 + 2 < 1536) out.set([c >> 16, (c >> 8) & 255, c & 255], i * 3);
  }
  // dot colours 208-215, far to near
  const dots = [0x7048C0, 0x9860E0, 0xD070C8, 0xFF8850, 0xFFA820, 0xFFD040, 0xFFF0A0, 0xFFFFFF];
  dots.forEach((c, i) => out.set([c >> 16, (c >> 8) & 255, c & 255], 1536 + i * 3));
  // the border on the kick, 24 steps
  for (let i = 0; i < 24; i++) { const c = mix(0x10042C, 0x8048B8, Math.max(0, 1 - i / 12) ** 2); out.set([c >> 16, (c >> 8) & 255, c & 255], 1600 + i * 3); }
  // by depth (z signed): the perspective table's page in slot 7, and the dot's colour
  for (let z = 0; z < 256; z++) {
    out[0x1000 + z] = 0xE0 + ((z + 128 & 255) >> 3);
    out[0x1100 + z] = 208 + Math.max(0, Math.min(7, Math.floor(4 - s8(z) / 13)));
  }
  return out;
}

// ---- a frame of the scene, 16 bytes: cos b, sin b, cos a, sin a (8.8), from, to, weight of `to` (0-256), x centre,
// what moves (bit 0 morph, bit 1 wave), the beat's frame, out (all dots white)
export function frameRec(f) {
  const t = f / 60, n = Math.min(5, Math.floor(f / SEG)), t1 = f % SEG, beat = Math.min(23, since(kicks, f));
  const kick = Math.max(0, 1 - beat / 10) ** 2, sn = since(snares, f);
  const out = f - (LEN - BEAT), word_ = n === 5;
  let from = n ? n - 1 : 7, to = n, w = 256, moves = 0;
  if (t1 < 48) { w = Math.round(256 * smooth(t1 / 40)); moves = 1; }
  else if (!word_ && n !== 4 && f > BEAT && sn < 22) {          // scatter on the snare, and snap back
    from = n; to = 8; moves = 1; w = sn < 18 ? Math.round(256 * Math.sin(sn / 18 * Math.PI)) : 0;
  }
  if (n === 4 && t1 >= 48) moves = 2;
  const spin = t * 2.2 + Math.sin(t * 0.9);
  const yaw = word_ ? Math.sin(spin * 0.8) * 1.0 : spin;
  // how far each shape tips towards us (the wide ones less, or they leave the picture), eased into over the morph
  const tips = (m) => (m === 4 ? [0.42, 0.22] : m === 1 || m === 3 ? [0.32, 0.28] : [0.5, 0.8]);
  const eased = smooth(t1 / 40), tip = tips(n).map((v, i) => tips(Math.max(0, n - 1))[i] * (1 - eased) + v * eased);
  const tilt = word_ ? Math.sin(t * 2.5) * 0.16 : tip[0] + Math.sin(t * 1.4) * tip[1];
  let amp = word_ ? 1.22 + kick * 0.09 : 1.29 + kick * 0.13;
  let sway = Math.round(Math.sin(t * 1.8) * (word_ ? 4 : 36)), yawNow = yaw, tiltNow = tilt;
  if (out >= 0) {                                              // the dots fall into one upright line
    from = 5; to = 6; moves = 1; const q = smooth(out / 11); w = Math.round(256 * q); sway = Math.round(sway * (1 - q)); yawNow = yaw * (1 - q); tiltNow = tilt * (1 - q); amp = 1.22 * (1 - q) + 1.3 * q;
  }
  const c88 = (v, k = 1) => { const x = Math.round(v * k * 256) & 0xFFFF; return [x & 255, x >> 8]; };
  return { amp, yaw: yawNow, tilt: tiltNow, from, to, w, moves, sway, beat, out: out >= 0 ? 1 : 0,
    bytes: [...c88(Math.cos(yawNow)), ...c88(Math.sin(yawNow)), ...c88(Math.cos(tiltNow), amp), ...c88(Math.sin(tiltNow), amp), from, to, w & 255, w >> 8, (CX + sway) & 255, moves, beat | (out >= 0 ? 128 : 0), Math.round(amp * 256) - 256] };
}
export function path() {
  const out = new Uint8Array(3 * BANK);
  for (let f = 0; f < 1536; f++) out.set(frameRec(Math.min(f, LEN - 1)).bytes, f * 16);
  check();
  return out;
}

// the Z80's own arithmetic, over every frame: no dot may leave lines 0-157 or columns 0-253
export function check() {
  const bad = new Set();
  let cur = SHAPES[7].map((p) => p.map(s8)), lo = [999, 999], hi = [-999, -999];
  for (let f = 0; f < LEN; f++) {
    const r = frameRec(f);
    if (r.moves === 1) cur = SHAPES[r.from].map((a, i) => a.map((v, c) => ((s8(v) * (256 - r.w) + 128) >> 8) + ((s8(SHAPES[r.to][i][c]) * r.w + 128) >> 8)));
    if (r.moves === 2) cur = cur.map((p, i) => [p[0], waveY(waveR[i], f), p[2]]);
    const co = [0, 2, 4, 6].map((k) => ((r.bytes[k] | (r.bytes[k + 1] << 8)) << 16) >> 16);
    const tab = (c, v) => (v * c + 128) >> 8;
    const [cb, sb, ca, sa] = co;
    for (let i = 0; i < N; i += 1) {
      const [x, y, z] = cur[i];
      const x0 = tab(cb, x) + tab(sb, z), x1 = tab(256 + r.bytes[15], x0), z1 = tab(cb, z) - tab(sb, x), y2 = tab(ca, y) - tab(sa, z1), z2 = tab(sa, y) + tab(ca, z1);
      for (const v of [x1, z1, y2, z2]) if (v < -128 || v > 127) throw new Error('dots: overflow at frame ' + f + ': ' + v);
      const k = kAt((z2 + 128) >> 3), sx = Math.round(x1 * k) + CX + r.sway, sy = Math.round(y2 * k) + CY;
      lo = [Math.min(lo[0], sx), Math.min(lo[1], sy)]; hi = [Math.max(hi[0], sx), Math.max(hi[1], sy)];
      if (process.env.DOTSBAD && (sy < 0 || sy > 157)) { if (!bad.size) console.log(f, i, cur[i], x1, y2, z2, sy, r); bad.add(f); }
    }
  }
  if (bad.size) console.log([...bad].filter((_, i) => i % 7 === 0).join(' '));
  if (lo[0] < 0 || lo[1] < 0 || hi[0] > 253 || hi[1] > 157) throw new Error('dots leave the picture: ' + lo + ' to ' + hi);
  return { lo, hi };
}
