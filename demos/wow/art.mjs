// AFTERGLOW: everything that is made at build time (font, logo, captions, sprite shapes, tables, palettes). All original.
"use strict";

// ---- the stroke font: x 0..4, y 0..6, polylines. Rounded by distance-field rendering.
const arc = (cx, cy, rx, ry, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180;
  return [cx + rx * Math.cos(a), cy - ry * Math.sin(a)];
});
const L = (...p) => p;
const O = [L(...arc(2, 2, 2, 2, 180, 0), ...arc(2, 4, 2, 2, 0, -180), [0, 2])];
export const STROKES = {
  A: [L([0, 6], [2, 0], [4, 6]), L([0.8, 4], [3.2, 4])],
  B: [L([0, 0], [0, 6]), L([0, 0], ...arc(2.4, 1.5, 1.4, 1.5, 90, -90), [0, 3]), L([0, 3], ...arc(2.4, 4.5, 1.6, 1.5, 90, -90), [0, 6])],
  C: [L(...arc(2.1, 2.1, 2.1, 2.1, 25, 180), ...arc(2.1, 3.9, 2.1, 2.1, 180, 335))],
  D: [L([0, 0], [0, 6], [1.6, 6], ...arc(1.6, 3.6, 2.4, 2.4, -90, 0), ...arc(1.6, 2.4, 2.4, 2.4, 0, 90), [0, 0])],
  E: [L([4, 0], [0, 0], [0, 6], [4, 6]), L([0, 3], [3, 3])],
  F: [L([4, 0], [0, 0], [0, 6]), L([0, 3], [3, 3])],
  G: [L(...arc(2.1, 2.1, 2.1, 2.1, 30, 180), ...arc(2.1, 3.9, 2.1, 2.1, 180, 360), [4.2, 3.3], [2.3, 3.3])],
  H: [L([0, 0], [0, 6]), L([4, 0], [4, 6]), L([0, 3], [4, 3])],
  I: [L([2, 0], [2, 6]), L([0.8, 0], [3.2, 0]), L([0.8, 6], [3.2, 6])],
  J: [L([3.6, 0], [3.6, 4.2], ...arc(1.8, 4.2, 1.8, 1.8, 0, -180))],
  K: [L([0, 0], [0, 6]), L([4, 0], [0, 3.6]), L([1.5, 2.5], [4, 6])],
  L: [L([0, 0], [0, 6], [4, 6])],
  M: [L([0, 6], [0, 0], [2, 3.2], [4, 0], [4, 6])],
  N: [L([0, 6], [0, 0], [4, 6], [4, 0])],
  O,
  P: [L([0, 6], [0, 0], [2.2, 0], ...arc(2.2, 1.7, 1.8, 1.7, 90, -90), [0, 3.4])],
  Q: [...O, L([2.5, 4.3], [4.2, 6.2])],
  R: [L([0, 6], [0, 0], [2.2, 0], ...arc(2.2, 1.6, 1.8, 1.6, 90, -90), [0, 3.2]), L([2, 3.2], [4, 6])],
  S: [L(...arc(2.1, 1.5, 1.9, 1.5, 20, 270), ...arc(2.1, 4.5, 2, 1.5, 90, -160))],
  T: [L([0, 0], [4, 0]), L([2, 0], [2, 6])],
  U: [L([0, 0], [0, 4], ...arc(2, 4, 2, 2, 180, 360), [4, 0])],
  V: [L([0, 0], [2, 6], [4, 0])],
  W: [L([0, 0], [1, 6], [2, 2.6], [3, 6], [4, 0])],
  X: [L([0, 0], [4, 6]), L([4, 0], [0, 6])],
  Y: [L([0, 0], [2, 3], [4, 0]), L([2, 3], [2, 6])],
  Z: [L([0, 0], [4, 0], [0, 6], [4, 6])],
  0: [...O, L([3, 1.7], [1, 4.3])],
  1: [L([0.8, 1.4], [2.2, 0], [2.2, 6]), L([0.8, 6], [3.6, 6])],
  2: [L(...arc(2, 1.7, 1.9, 1.7, 165, -35), [0, 6], [4, 6])],
  3: [L(...arc(1.9, 1.5, 1.8, 1.5, 150, -90), [1.4, 3]), L([1.4, 3], ...arc(1.9, 4.5, 2, 1.5, 90, -150))],
  4: [L([3, 6], [3, 0], [0, 4.2], [4.2, 4.2])],
  5: [L([3.8, 0], [0.3, 0], [0.2, 2.8], ...arc(1.9, 4, 2.1, 2, 130, -145))],
  6: [L([3.3, 0.2], ...arc(2.6, 2.8, 2.6, 2.8, 100, 180), [0, 4]), L(...arc(2, 4, 2, 2, 180, -180, 24))],
  7: [L([0, 0], [4, 0], [1.4, 6])],
  8: [L(...arc(2, 1.5, 1.7, 1.5, 0, 360, 20)), L(...arc(2, 4.5, 2, 1.5, 0, 360, 20))],
  9: [L(...arc(2, 2, 2, 2, 0, 360, 24)), L([4, 2], [4, 3.2], ...arc(1.4, 3.2, 2.6, 2.8, 0, -80))],
  ' ': [],
  '.': [L([1, 5.8], [1.05, 5.85])],
  ',': [L([1.2, 5.6], [0.6, 6.6])],
  '!': [L([1, 0], [1, 3.9]), L([1, 5.8], [1.05, 5.85])],
  '?': [L(...arc(2, 1.6, 1.8, 1.6, 170, -90), [2, 4]), L([2, 5.8], [2.05, 5.85])],
  ':': [L([1, 2], [1.05, 2.05]), L([1, 5], [1.05, 5.05])],
  '-': [L([0.5, 3], [3, 3])],
  '*': [L([2, 2.95], [2, 3.05])],
  "'": [L([1.2, 0], [0.8, 1.4])],
  '+': [L([2, 1.4], [2, 4.6]), L([0.4, 3], [3.6, 3])],
  '/': [L([0, 6], [4, 0])],
};
export const CHARS = Object.keys(STROKES);
// digits come first in an object's key order; fix a stable order of our own
CHARS.sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0));
export const NARROW = { I: 0.62, 1: 0.8, ' ': 0.5, '.': 0.45, ',': 0.45, '!': 0.45, ':': 0.45, "'": 0.45, '-': 0.75, '*': 0.85, '+': 0.85, J: 0.9 };

const segDist = (px, py, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
// Distance in pixels from (px, py) to the glyph placed with its grid origin at (ox, oy), units (sx, sy).
export function glyphDist(ch, px, py, ox, oy, sx, sy) {
  let d = 1e9;
  for (const line of STROKES[ch]) for (let i = 0; i + 1 < line.length; i++) {
    d = Math.min(d, segDist(px, py, [ox + line[i][0] * sx, oy + line[i][1] * sy], [ox + line[i + 1][0] * sx, oy + line[i + 1][1] * sy]));
  }
  return d;
}

// ---- the big scroller font: levels 0 none, 1 dark outline, 2 soft edge, 3 solid; 32 x 32
export const widthOf = (ch) => ch === ' ' ? 16 : Math.round(32 * (NARROW[ch] ?? 1));
export function bigGlyph(ch) {
  const w = widthOf(ch), out = new Uint8Array(1024), r = ch === '*' ? 4.2 : 3.1;
  const sx = (w - 2 * (r + 2.6)) / 4, sy = (32 - 2 * (r + 1.7)) / 6, ox = r + 2.1, oy = r + 1.4;
  const narrow = ch in NARROW && NARROW[ch] < 0.6 && ch !== ' ';
  for (let y = 0; y < 32; y++) for (let x = 0; x < w; x++) {
    const d = narrow ? glyphDist(ch, x + 0.5, y + 0.5, w / 2 - 1.05 * sy, oy, sy, sy) : glyphDist(ch, x + 0.5, y + 0.5, ox, oy, sx, sy);
    const cover = r + 0.5 - d;
    out[y * 32 + x] = cover >= 0.75 ? 3 : cover >= 0.2 ? 2 : d < r + 1.9 ? 1 : 0;
  }
  return out;
}

// ---- the logo: a beveled word, 256 x 64. Classes: 0 none, 1-8 lit face, 16-23 glow (near to far), 24 outline
export function logo(word) {
  const W = 256, H = 64, r = 4.4, cell = 27.6, out = new Uint8Array(W * H), height = new Float64Array(W * H), dist = new Float64Array(W * H).fill(1e9);
  const x0 = (W - cell * word.length) / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let d = 1e9;
    for (let i = 0; i < word.length; i++) {
      const left = x0 + i * cell;
      if (x < left - 14 || x > left + cell + 14) continue;
      const wide = word[i] === 'W' ? 1.04 : 0.98;
      d = Math.min(d, glyphDist(word[i], x + 0.5, y + 0.5, left + (cell - 4 * 4.3 * wide) / 2, 9.5, 4.3 * wide, 7.4));
    }
    dist[y * W + x] = d;
    height[y * W + x] = Math.sqrt(Math.max(0, r * r - Math.min(d, r) ** 2)) + Math.max(0, r - d) * 0.35;
  }
  const h = (x, y) => height[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = dist[y * W + x];
    if (d <= r) {
      const gx = (h(x + 1, y) - h(x - 1, y)) / 2, gy = (h(x, y + 1) - h(x, y - 1)) / 2;
      const n = Math.hypot(gx, gy, 1), diffuse = Math.max(0, (gx * 0.45 + gy * 0.7 + 0.55) / n);
      const sheen = y < 33 ? (33 - y) / 70 : (y - 33) / 45 - 0.12;                        // a chrome horizon
      out[y * W + x] = 1 + Math.max(0, Math.min(7, Math.round((diffuse * 0.78 + sheen) * 7.4)));
    } else if (d <= r + 1.3) out[y * W + x] = 24;
    else if (d < r + 9.3) out[y * W + x] = 16 + Math.min(7, Math.floor(d - r - 1.3));
  }
  return out;
}

// ---- captions: small anti-aliased text, width x 12, values 0-3
export function caption(text, width) {
  const H = 12, out = new Uint8Array(width * H), k = width / 256, sx = 1.18 * k, sy = 1.32, adv = 6.6 * k;
  const total = adv * text.length, x0 = (width - total) / 2;
  if (total > width) throw new Error('caption too long: ' + text);
  for (let i = 0; i < text.length; i++) {
    if (!STROKES[text[i]]) throw new Error('no glyph ' + text[i]);
    for (let y = 0; y < H; y++) for (let x = Math.floor(x0 + i * adv); x < Math.min(width, x0 + (i + 1) * adv); x++) {
      const d = glyphDist(text[i], (x + 0.5) / k, y + 0.5, (x0 + i * adv) / k + 0.9, 2, sx / k, sy);
      const c = 1.15 - d;
      const v = c > 0.55 ? 3 : c > 0.25 ? 2 : c > 0 ? 1 : 0;
      if (v > out[y * width + x]) out[y * width + x] = v;
    }
  }
  return out;
}

// ---- sprite balls: 16 x 16, shaded, values base .. base+shades-1, 0 = see-through
export function ball(radius, base, shades, dim = 1, sy = 1) {
  const out = new Uint8Array(256), h = 16 * sy;
  for (let y = 0; y < h; y++) for (let x = 0; x < 16; x++) {
    let cover = 0, light = 0;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const u = (x + (i + 0.5) / 3 - 8) / radius, v = (y + (j + 0.5) / 3 - h / 2) / (radius * sy), q = u * u + v * v;
      if (q > 1) continue;
      const z = Math.sqrt(1 - q), dot = Math.max(0, -0.45 * u - 0.6 * v + 0.66 * z);
      cover++; light += 0.16 + 0.62 * dot + 0.5 * dot ** 14;
    }
    if (cover < 4) continue;
    out[y * 16 + x] = base + Math.max(0, Math.min(shades - 1, Math.round(light / cover * dim * (shades - 1))));
  }
  return out;
}

// ---- the bouncing ball: a checkered sphere, 80 x 80. A pixel is BALL_BASE + light level * 16 + its place (0-15) in two
// checks of longitude; the machine turns the ball by rotating each level's 16 colours, red for places 0-7 and white for 8-15.
export const BALL_SIZE = 80, BALL_LEVELS = 14, BALL_BASE = 32;
export function boingBall() {
  const N = BALL_SIZE, R = N / 2 - 0.25, check = Math.PI / 8, tilt = 17 * Math.PI / 180, out = new Uint8Array(N * N);
  const light = [-0.5, -0.62, 0.6], ll = Math.hypot(...light), l = light.map((v) => v / ll);
  const half = [l[0], l[1], l[2] + 1], hl = Math.hypot(...half), h = half.map((v) => v / hl);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5 - N / 2) / R, v = (y + 0.5 - N / 2) / R, q = u * u + v * v;
    if (q > 1) continue;
    const z = Math.sqrt(1 - q);
    const a = u * Math.cos(tilt) + v * Math.sin(tilt), b = -u * Math.sin(tilt) + v * Math.cos(tilt);
    const lat = Math.asin(Math.max(-1, Math.min(1, b))), lon = Math.atan2(a, z);
    const place = Math.floor((lon / check + (Math.floor(lat / check) & 1)) * 8) & 15;
    const diffuse = Math.max(0, u * l[0] + v * l[1] + z * l[2]), spec = Math.max(0, u * h[0] + v * h[1] + z * h[2]) ** 26;
    const bright = Math.min(1, 0.14 + 0.66 * diffuse + 0.34 * spec);
    out[y * N + x] = BALL_BASE + Math.round(bright * (BALL_LEVELS - 1)) * 16 + place;
  }
  return out;
}
// each level's strip: 32 colours (red 8, white 8, twice), so that any turn is 48 bytes in a row
export function boingStrips() {
  const red = ramp([[0, [34, 0, 8]], [0.45, [150, 6, 20]], [0.72, [235, 24, 32]], [0.87, [255, 90, 80]], [1, [255, 215, 200]]], BALL_LEVELS);
  const white = ramp([[0, [52, 50, 74]], [0.45, [142, 142, 166]], [0.72, [222, 222, 232]], [0.87, [246, 246, 250]], [1, [255, 255, 255]]], BALL_LEVELS);
  return red.flatMap((r, i) => Array.from({ length: 32 }, (_, p) => (p & 8 ? white[i] : r)).flat());
}
// 80 x 80 cut into 25 shapes of 16 x 16
export const tiles = (image, n = BALL_SIZE) => Array.from({ length: (n / 16) ** 2 }, (_, t) => Uint8Array.from({ length: 256 },
  (_, k) => image[(Math.floor(t * 16 / n) * 16 + (k >> 4)) * n + (t % (n / 16)) * 16 + (k & 15)]));
// the shadow on the wall: every other pixel, so that the grid shows through
export const shadowImage = (colour) => Uint8Array.from({ length: BALL_SIZE * BALL_SIZE }, (_, k) => {
  const x = k % BALL_SIZE, y = Math.floor(k / BALL_SIZE), r = BALL_SIZE / 2;
  return Math.hypot(x + 0.5 - r, y + 0.5 - r) <= r - 0.25 && (x + y) % 2 === 0 ? colour : 0;
});

// ---- the room behind it, 256 x 192: a squared wall and a floor in perspective. 1 is the ground, 2-5 more and more of the line.
export function grid() {
  const W = 256, H = 192, out = new Uint8Array(W * H).fill(1);
  const left = 24, right = 232, top = 8, foot = 152, front = 176, spread = 1.12;
  const lines = [];
  for (let x = left; x <= right; x += 16) {
    lines.push([[x + 0.5, top + 0.5], [x + 0.5, foot + 0.5]]);
    lines.push([[x + 0.5, foot + 0.5], [128 + (x + 0.5 - 128) * spread, front + 0.5]]);
  }
  for (let y = top; y <= foot; y += 16) lines.push([[left + 0.5, y + 0.5], [right + 0.5, y + 0.5]]);
  for (const y of [156, 161, 168, front]) {
    const s = 1 + (spread - 1) * (y - foot) / (front - foot);
    lines.push([[128 - 104 * s, y + 0.5], [129 + 104 * s, y + 0.5]]);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let dist = 1e9;
    for (const [a, b] of lines) dist = Math.min(dist, segDist(x + 0.5, y + 0.5, a, b));
    out[y * W + x] = 1 + Math.round(Math.max(0, Math.min(1, 1.1 - dist)) * 4);
  }
  return out;
}

// ---- packing: 0 end; 1-127 that many bytes as they are; 128-255: copy ctrl-125 bytes from "distance" (2 bytes) back in the output
export function pack(data) {
  const out = [];
  let lit = [];
  const flush = () => { while (lit.length) { const part = lit.splice(0, 127); out.push(part.length, ...part); } };
  for (let i = 0; i < data.length;) {
    let best = 0, dist = 0;
    for (let j = i - 1; j >= 0 && j > i - 4096; j--) {
      let n = 0;
      while (n < 130 && i + n < data.length && data[j + n] === data[i + n]) n++;
      if (n > best) { best = n; dist = i - j; if (n === 130) break; }
    }
    if (best >= 4) { flush(); out.push(125 + best, dist & 255, dist >> 8); i += best; }
    else { lit.push(data[i]); i++; }
  }
  flush();
  out.push(0);
  return out;
}

// ---- colour helpers
export const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
export function ramp(stops, n) {                   // stops: [[pos 0..1, [r,g,b]], ...]
  return Array.from({ length: n }, (_, i) => {
    const p = n === 1 ? 0 : i / (n - 1);
    let k = 0;
    while (k < stops.length - 2 && p > stops[k + 1][0]) k++;
    const [a, ca] = stops[k], [b, cb] = stops[k + 1];
    return mix(ca, cb, Math.max(0, Math.min(1, (p - a) / (b - a))));
  });
}
