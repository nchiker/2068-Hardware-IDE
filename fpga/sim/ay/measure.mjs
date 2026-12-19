// The AY measurements of F4_BRIEF.md part 6 test 3: ts_ay alone (ay_bench, JT49) against the datasheet's arithmetic and core/tsrun/ay.js (the JS machine's AY) run with the same writes.
// A sample is one tick of ay.js (16 T-states = 8 AY clocks = 128 master ticks). ay.js: on/off of channel A is `out[0] > 0`, the envelope level is `env.level` (0-15).
"use strict";
import { spawnSync } from 'node:child_process';
import { createAy, ayWriteReg, ayRunSilent } from '../../../core/tsrun/ay.js';
import { ayBench } from './build.mjs';

// `patched: false` runs the bench built without the F-40 patch (out/fpga/ay-unpatched/): only the planted check uses it.
export const hdlSamples = (n, writes, patched = true) => {
  const r = spawnSync(ayBench(patched), [String(n), ...writes.map(([r, v]) => r.toString(16) + '=' + v.toString(16))], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ay_bench: ' + r.stdout + r.stderr);
  return r.stdout.trim().split(/\s+/).map(Number);
};
export const jsSamples = (n, writes) => {
  const ay = createAy(16, 1e9);
  for (let i = 0; i < 16; i++) ayWriteReg(ay, i, 0);
  for (const [r, v] of writes) ayWriteReg(ay, r, v);
  const out = [], env = [];
  for (let k = 1; k <= n; k++) { ayRunSilent(ay, 16 * k); out.push(ay.out[0] > 0 ? 1 : 0); env.push(ay.env.level); }
  return { on: out, env };
};
const edges = (on) => { const e = []; for (let i = 1; i < on.length; i++) if (on[i] && !on[i - 1]) e.push(i); return e; };
// the mean distance between rising edges, or null when there are fewer than 3
export const periodOf = (on) => { const e = edges(on); return e.length < 3 ? null : (e[e.length - 1] - e[0]) / (e.length - 1); };
// runs of equal values: [value, length] pairs
export const runs = (a) => { const r = []; for (const v of a) { if (r.length && r[r.length - 1][0] === v) r[r.length - 1][1]++; else r.push([v, 1]); } return r; };

export function tone(tp) {
  const ticks = Math.max(12, 6 * 2 * Math.max(tp, 1)) + 8, w = [[7, 0x3E], [0, tp & 255], [1, tp >> 8], [8, 15]];
  const h = hdlSamples(ticks, w).map((v) => (v > 0 ? 1 : 0)), j = jsSamples(ticks, w).on;
  return { tp, hdl: periodOf(h), js: periodOf(j), arithmetic: 2 * Math.max(tp, 1) };     // in ticks of 8 AY clocks: a full period is 16 x TP AY clocks = 2 x TP ticks
}
// The noise: JT49's output (a 17-bit shift register, feedback bit 0 xor bit 3 as ay.js, but seeded from zero and its output inverted) against ay.js's: the HDL's noise bits, one per 16 x NP AY clocks (2 x NP ticks), are
// looked for in ay.js's whole sequence (the shift register from its reset state, 131,071 steps), complemented; found: the offset, and how many of the next bits agree.
export function noise(np) {
  const step = 2 * np, ticks = step * 700 + 40, w = [[7, 0x37], [6, np], [8, 15]];
  const h = hdlSamples(ticks, w).map((v) => (v > 0 ? 1 : 0));
  let p = 0; while (p + 1 < h.length && h[p + 1] === h[p]) p++; p = (p + 1) % step;               // the tick where a step shows (the first change)
  const bits = []; for (let i = p + step; i < ticks; i += step) bits.push(h[i]);
  const seq = new Uint8Array(131071 + 1000); let l = 1; for (let i = 0; i < seq.length; i++) { seq[i] = l & 1; l = (l >> 1) | (((l ^ (l >> 3)) & 1) << 16); }
  const win = 48; let found = -1;
  for (let o = 0; o + win < seq.length && found < 0; o++) { let ok = true; for (let k = 0; k < win; k++) if (seq[o + k] === bits[k]) { ok = false; break; } if (ok) found = o; }          // complemented: seq != bits
  let agree = 0, total = 0; if (found >= 0) for (let k = 0; k < bits.length && found + k < seq.length; k++) { total++; if (seq[found + k] !== bits[k]) agree++; }
  return { np, found, agree, total, bits: bits.length };
}
// the envelope with channel A on it: the run-length list of the levels over (at least) 2 periods; steps per period; the period in ticks
export function envelope(ep, shape, ticks = 70 * ep + 40, patched = true) {
  const w = [[7, 0x3F], [0xB, ep & 255], [0xC, ep >> 8], [8, 0x10], [0xD, shape]];
  const h = hdlSamples(ticks, w, patched), j = jsSamples(ticks, w).env;
  return { ep, shape, hdl: h, js: j };
}

// the volume curves: channel A at volume 0-15 with tone and noise off, as a fraction of the loudest: JT49's sound (0-255) and ay.js's output (0-1)
export function volumes() {
  const h = [], j = [];
  for (let v = 0; v < 16; v++) { h.push(hdlSamples(2, [[7, 0x3F], [8, v]])[1] / 255); j.push(jsSamples(2, [[7, 0x3F], [8, v]]).on.length ? (() => { const ay = createAy(16, 1e9); for (let i = 0; i < 16; i++) ayWriteReg(ay, i, 0); ayWriteReg(ay, 7, 0x3F); ayWriteReg(ay, 8, v); ayRunSilent(ay, 32); return ay.out[0]; })() : 0); }
  return { hdl: h, js: j };
}
// The envelope: the length in ticks of one step (the median run among the high levels, where JT49's table has distinct values), the steps in a period, and the period (the restart of shape 8, a repeating decay)
export function stepInfo(ep, patched = true) {
  const p = 32 * ep, e = envelope(ep, 8, 6 * p + 40, patched);
  const hr = runs(e.hdl.slice(2 * p, 4 * p)).filter((r) => r[0] >= 20).map((r) => r[1]).sort((x, y) => x - y), jr = runs(e.js.slice(2 * p, 4 * p)).slice(1, -1).map((r) => r[1]).sort((x, y) => x - y);
  const hStep = hr[Math.floor(hr.length / 2)], jStep = jr[Math.floor(jr.length / 2)];
  let restarts = []; for (let i = 2 * p; i < 5 * p; i++) if (e.hdl[i] === 255 && e.hdl[i - 1] < 255) restarts.push(i);
  return { ep, hdlStepTicks: hStep, jsStepTicks: jStep, hdlSteps: p / hStep, jsSteps: p / jStep, hdlPeriodTicks: restarts.length > 1 ? restarts[1] - restarts[0] : null, expectedPeriodTicks: p };
}
// the direction pattern of a level sequence: + and - in order, runs merged, holds dropped, the partial first and last runs cut off
const signature = (a) => { let s = ''; for (let i = 1; i < a.length; i++) { const c = a[i] > a[i - 1] ? '+' : a[i] < a[i - 1] ? '-' : ''; if (c && s[s.length - 1] !== c) s += c; } return s; };
export function shapes() {
  const res = [];
  for (let s = 0; s < 16; s++) { const e = envelope(1, s); res.push({ shape: s, hdl: signature(e.hdl.slice(3, 140)), js: signature(e.js.slice(3, 140)) }); }
  return res;
}

// The exact check of F-40: JT49's sound for the envelope against ay.js's level through JT49's volume table at COMP 0 (jt49_exp, index {L, L[3]}), sample for sample over two periods from the second step on,
// at one fixed lag of 0 to 7 ticks (JT49's envelope divider is not reset by a register 13 write, ay.js's counter is: the first step's length is not the chip's, U). The shape, EP 4: a step is 8 ticks.
export const LEVEL_SOUND = [0, 1, 2, 3, 4, 6, 9, 13, 22, 31, 45, 63, 90, 127, 180, 255];
export function exact(shape, ep = 4, patched = true) {
  const step = 2 * ep, period = 32 * ep, e = envelope(ep, shape, 6 * period + 40, patched), want = e.js.map((l) => LEVEL_SOUND[l]);
  const lags = [];
  for (let lag = 0; lag < step; lag++) {
    let ok = true; for (let i = step; i < step + 2 * period && ok; i++) if (e.hdl[i + lag] !== want[i]) ok = false;
    if (ok) lags.push(lag);
  }
  return { shape, ep, lags, lag: lags.length ? lags[0] : null };
}
