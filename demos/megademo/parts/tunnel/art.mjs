// TUNNEL (plan scene 5): the data. For every dot of a 160 x 120 field (the picture is a 128-wide window of it that
// sways) where it reads the wall's texture and how bright it is; the texture; the mine's turning shapes; the palettes;
// and each picture's window, travel, spin and mine.
"use strict";
import { events, beats } from '../../music/score.mjs';
import { mix, turn, tiles, smooth } from '../../film/screen.mjs';

const BANK = 8192, LEN = 1152, PICS = LEN / 2, W = 160, H = 120;
export const ROWS = Number(process.env.LEAP_ROWS ?? 86);
const { kicks } = beats(events('TUNNEL'));
const since = (f) => { let at = -1e9; for (const x of kicks) { if (x > f) break; at = x; } return f - at; };
// the kicks that flash (the running band and the border): at most three a second
const flashes = kicks.reduce((kept, k) => (kept.length && k - kept.at(-1) < 21 ? kept : [...kept, k]), []);
const sinceFlash = (f) => { let at = -1e9; for (const x of flashes) { if (x > f) break; at = x; } return f - at; };
const w16 = (v) => [v & 255, (v >> 8) & 255];
const rgb = (c) => [c >> 16, (c >> 8) & 255, c & 255];
export const MINE_FRAMES = 8;

// 4 bytes a dot (u, $A0 + v, -, brightness), 12 rows of 640 bytes a bank
export function field() {
  const out = new Uint8Array(Math.ceil(H / 12) * BANK);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x - W / 2 + 0.5, dy = y - H / 2 + 0.5;
    const z = Math.min(100, 900 / (Math.hypot(dx, dy) + 2));
    const u = Math.round((Math.atan2(dy, dx) / 6.2832 + 0.5) * 256 + Math.sin(z * 0.09) * 24) & 255;
    const v = Math.floor(z * 8 / 5) & 31;
    const d = Math.max(0, Math.min(23, Math.round(z / 3.4)));
    out.set([u, 0xA0 + v, 0, d], Math.floor(y / 12) * BANK + (y % 12) * 640 + x * 4);
  }
  return out;
}

// the wall: 32 rows of 256, twice; the value is the material's first palette entry: 32, 64, 96, 128
export function texture() {
  const out = new Uint8Array(2 * BANK);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) {
    const u = x & 15, v = y & 7, rib = (y & 31) < 3 || ((y & 31) >= 16 && (y & 31) < 18);
    let m = rib ? 3 : (((x >> 4) + (y >> 3)) & 1) ? 1 : 0;
    if (!rib && (u < 2 || (u === 8 && v === 4))) m = 2;
    out[y * 256 + x] = 32 + m * 32;
  }
  return out;
}

// palettes: 4 materials x 24 brightnesses. Sets 0-23: steel, n = frames since the kick; 24-47: lava; 48-71: to white
export function palettes() {
  const out = new Uint8Array(3 * BANK);
  for (let n = 0; n < 72; n++) {
    const kind = Math.floor(n / 24), f = n % 24, lava = kind > 0;
    const base = lava ? [0x501008, 0xD84808, 0x802000, 0xFFC830] : [0x203848, 0x5898B8, 0x102028, 0xA8F0FF];
    for (let m = 0; m < 4; m++) for (let d = 0; d < 24; d++) {
      let c = mix(base[m], 0x000000, Math.max(0, (8 - d) / 11));
      c = mix(c, lava ? 0xFFF0B0 : 0xF0FFFF, Math.max(0, (d - 15) / 9));
      // a flash that runs towards us on the beat
      const z = d * 3.4;
      if (kind < 2 && Math.abs(z - (80 - f / 24 * 85)) < 7) c = mix(c, lava ? 0xFFD860 : 0xC0F8FF, 0.6);
      if (kind === 2) c = mix(c, 0xFFFFFF, f / 18);
      out.set(rgb(c), Math.floor(n / 28) * BANK + (n % 28) * 288 + (m * 24 + d) * 3);
    }
  }
  return out;
}

// the mine: 96 x 96 as 36 sprites, turned a quarter turn in MINE_FRAMES steps (it looks the same a quarter turn on)
const SPIKES = [];
for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) { const n = Math.abs(a) + Math.abs(b) + Math.abs(c); if (n === 1 || n === 3) { const l = Math.hypot(a, b, c); SPIKES.push([a / l, b / l, c / l]); } }
function mineImage(q) {
  const img = new Uint8Array(96 * 96);
  const dirs = SPIKES.map((v) => turn(turn(v, 0, q, 0), 0.62, 0, 0.35)).sort((a, b) => b[2] - a[2]);
  const spike = (d) => { for (let r = 14; r < 46; r += 0.7) { const w = (46 - r) / 6, x = 48 + d[0] * r, y = 48 + d[1] * r;
    for (let v = -Math.ceil(w); v <= w; v++) for (let u = -Math.ceil(w); u <= w; u++) if (u * u + v * v <= w * w + 0.3) { const X = Math.round(x + u), Y = Math.round(y + v); if (X >= 0 && X < 96 && Y >= 0 && Y < 96) img[Y * 96 + X] = r > 41 ? 15 : 2 + Math.max(0, Math.min(4, Math.round(2 - d[2] * 2 - (u + v) * 0.5))); } } };
  dirs.filter((d) => d[2] >= 0).forEach(spike);
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    const dx = (x - 47.5) / 23, dy = (y - 47.5) / 23, d = dx * dx + dy * dy;
    if (d < 1) { const l = Math.max(0, -dx * 0.5 - dy * 0.6 + Math.sqrt(1 - d) * 0.65); img[y * 96 + x] = 7 + Math.min(6, Math.floor(l * 7)); }
  }
  dirs.filter((d) => d[2] < 0).forEach(spike);
  return img;
}
export function mine() {
  const out = new Uint8Array(MINE_FRAMES * 9216);
  for (let n = 0; n < MINE_FRAMES; n++) {
    const img = mineImage(n / MINE_FRAMES * Math.PI / 2);
    tiles(6, 6, (x, y) => img[y * 96 + x]).forEach((t, i) => out.set(t.shape, n * 9216 + i * 256));
  }
  return out;
}
// the mine's and the words' colours, entries 2-15
export function fixed() {
  const out = [];
  for (let i = 0; i < 5; i++) out.push(...rgb(mix(0x181820, 0x9098A8, i / 4)));
  for (let i = 0; i < 7; i++) out.push(...rgb(mix(0x180000, 0xFF3020, i / 6)));
  out.push(...rgb(0xFFC040), ...rgb(0xFFFFFF));
  return Uint8Array.from(out);
}

// a picture, 16 bytes: window x (times 4) and row, spin, travel, palette set, mine's frame, mine's left, top (16 bits),
// hidden, border (3 bytes)
export function picture(p) {
  const f = p * 2, t = f / 60, fast = f >= 8 * 96, lava = f >= 4 * 96;
  const out = f - (LEN - 24), n = Math.min(23, sinceFlash(f));
  const spin = fast ? -(t - 12.8) * 0.5 + 1.28 : t * 0.1;
  const travel = fast ? 12.8 * 14 + (t - 12.8) * 28 : t * 14;
  const ox = Math.round(16 + Math.sin(t * 2.1) * 16), oy = Math.round((H - ROWS) / 2 + Math.cos(t * 1.7) * (H - ROWS) / 2);
  const kick = Math.max(0, 1 - since(f) / 10) ** 2;
  const set = out >= 0 ? 48 + Math.min(23, out) : (lava ? 24 : 0) + n;
  const mx = 128 + Math.sin(t * 2.9) * 60 + Math.sin(t * 5.3) * 16 - 48;
  const my = 88 + Math.cos(t * 3.7) * 36 - kick * 14 - 48 + Math.max(0, 40 - f) * 4;
  const border = out >= 0 ? mix(0x000000, 0xFFFFFF, out / 18) : mix(0x081018, lava ? 0xC04000 : 0x3080A0, Math.max(0, 1 - sinceFlash(f) / 10) ** 2);
  return { bytes: [(ox * 4) & 255, oy, Math.round(spin * 256) & 255, Math.round(travel * 8) & 31, set, Math.floor(t * 12) % MINE_FRAMES,
    ...w16(Math.round(mx)), ...w16(Math.round(my)), f <= 12 || out > 18 ? 1 : 0, ...rgb(border)] };
}
export function path() {
  const out = new Uint8Array(2 * BANK);
  for (let p = 0; p < 1024; p++) out.set(picture(Math.min(p, PICS - 1)).bytes, p * 16);
  return out;
}
