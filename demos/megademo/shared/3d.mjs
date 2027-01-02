// 2068 Leap, shared 3D: the tables shared/3d.inc reads, and solids as the bytes its routines draw.
// Screen space: x right, y down, z away from the viewer, who is at z = -EYE.
"use strict";

export const EYE = 420, UNIT = 64;                     // model coordinates: 64 = one size (no corner past size x 127)
const s8 = (v) => Math.max(-127, Math.min(127, Math.round(v))) & 255;

// 2K, at a page boundary: +0 quarter squares lo (512), +512 hi (512), +1024 sine, +1280 65536/dy lo, +1536 hi,
// +1792 the perspective gain ((EYE / (EYE + z) - 1) x 128), by z as a signed byte
export function maths() {
  const out = new Uint8Array(2048);
  for (let s = 0; s < 512; s++) { const q = Math.floor((s - 256) ** 2 / 4); out[s] = q & 255; out[512 + s] = q >> 8; }
  for (let i = 0; i < 256; i++) {
    out[1024 + i] = s8(127 * Math.sin((i / 256) * 2 * Math.PI));
    const r = Math.min(65535, Math.round(65536 / (i || 1)));
    out[1280 + i] = r & 255; out[1536 + i] = r >> 8;
    const z = i < 128 ? i : i - 256;
    out[1792 + i] = s8((EYE / (EYE + z) - 1) * 128);
  }
  return out;
}

const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

// the faces of a convex solid from its corners, each { at: corners in turn, n: the way out }
export function hull(pts) {
  const faces = [], seen = new Set();
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) for (let k = j + 1; k < pts.length; k++) {
    const n = norm(cross(sub(pts[j], pts[i]), sub(pts[k], pts[i])));
    const side = pts.map((p) => dot(n, sub(p, pts[i])));
    if (side.some((d) => d > 1e-6) && side.some((d) => d < -1e-6)) continue;
    const on = side.map((d, a) => (Math.abs(d) < 1e-6 ? a : -1)).filter((a) => a >= 0), key = on.join();
    if (on.length < 3 || seen.has(key)) continue;
    seen.add(key);
    faces.push(face(pts, on, side.some((d) => d > 1e-6) ? n.map((x) => -x) : n));
  }
  return faces;
}
// corners put in the order that is clockwise on the screen when the face looks at the viewer
export function face(pts, on, n) {
  const mid = [0, 1, 2].map((c) => on.reduce((a, p) => a + pts[p][c], 0) / on.length);
  const e0 = norm(sub(pts[on[0]], mid)), e1 = cross(n, e0);                   // turning from e0 to e1: against the clock, seen from outside
  const angle = (p) => Math.atan2(dot(e1, sub(pts[p], mid)), dot(e0, sub(pts[p], mid)));
  return { at: [...on].sort((a, b) => angle(b) - angle(a)), n };
}

// The bytes of a model (3d.inc: m3model):
//   db vectors ; each: axis (0-2), length (UNIT = 1): the few the corners are made of
//   db corners ; 3 bytes a corner, one a coordinate: 0 nothing, 2k+1 the k-th vector, 2k+2 its negative
//   db groups  ; a group: db key corner, faces ; a face: db corners, colour entry of shade 0, nx, ny, nz (127 = 1), corners
// groups: [{ key, faces: [{ at, n, colour }] }]
export function model(pts, groups) {
  const vectors = [], terms = [];
  for (const p of pts) terms.push(p.map((v, axis) => {
    const q = Math.round(v * UNIT);
    if (!q) return 0;
    let k = vectors.findIndex(([a, l]) => a === axis && l === Math.abs(q));
    if (k < 0) k = vectors.push([axis, Math.abs(q)]) - 1;
    return 2 * k + (q > 0 ? 1 : 2);
  }));
  const out = [vectors.length, ...vectors.flat(), pts.length, ...terms.flat()];
  out.push(groups.length);
  for (const g of groups) {
    out.push(g.key ?? 0, g.faces.length);
    for (const f of g.faces) out.push(f.at.length, f.colour, ...f.n.map((v) => s8(v * 127)), ...f.at);
  }
  return Uint8Array.from(out);
}
export const convex = (pts, colourOf) => model(pts, [{ faces: hull(pts).map((f, i) => ({ ...f, colour: colourOf(i, f) })) }]);
