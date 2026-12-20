// The cross-check of trace version 2 against version 1 (fpga/F10_BRIEF.md 2.6, F-99): at 1x, the tick rows of a writer grouped by 8 equal the T-state rows of the same writer's version 1. Written for TS2068 Hardware Lab (MIT).
//   groupCheck(v1Prefix, v2Prefix) -> { ok, kind, row, text }   (row = the version 1 row of the first difference)
// A v1 row k is the 8 ticks 8k .. 8k+7: address, data out, data in and the output flags (RD WR MREQ IORQ M1 RFSH HALT), STOP and NMI equal on every one of the 8 ticks; CE on the last tick of a row, but a row followed by STOP rows gives its CE to the last tick of the stop (the CPU's clock enable is withheld until the stop ends);
// INT as the line presented at the edge that starts the row, which is the edge that ended tick 8k - 1 (version 2 INT is the value at the edge ending its own tick); cycle and pos equal on every tick; every record equal with
// its row number times 8. Reads both sides' .rows and .ins.
"use strict";
import * as F from './format.mjs';

export function groupCheck(v1, v2, { hdl = false } = {}) {       // hdl: the bench's din is what is presented at each tick's edge, so byte 3 is compared only where the CPU takes it: v1 row k against the CE tick before it, after an RD row that is not a stop
  const A = F.readTraceFile(v1 + '.rows', 'rows'), B = F.readTraceFile(v2 + '.rows', 'rows'), H = F.HEADER_BYTES;
  if (A.header.ticksPerRow !== 8 || B.header.ticksPerRow !== 1) return { ok: false, kind: 'header', row: 0, text: 'ticksPerRow ' + A.header.ticksPerRow + ' and ' + B.header.ticksPerRow };
  if (B.count !== A.count * 8) return { ok: false, kind: 'length', row: 0, text: 'v1 ' + A.count + ' rows, v2 ' + B.count + ' ticks (wanted ' + A.count * 8 + ')' };
  const a = A.data, b = B.data;
  const fail = (kind, k, t, why) => ({ ok: false, kind, row: k, text: 'row ' + k + ' (ticks ' + 8 * k + '-' + (8 * k + 7) + '): ' + why + (t !== null ? ' at tick ' + t : '') });
  for (let k = 0; k < A.count; k++) {
    const oa = H + k * 8, fa = a[oa + 4] | (a[oa + 5] << 8), stop = (fa & F.STOP) !== 0;
    for (let t = 0; t < 8; t++) {
      const ob = H + (8 * k + t) * 8, fb = b[ob + 4] | (b[ob + 5] << 8);
      if (((fa ^ fb) & F.STOP) !== 0) return fail('stop', k, t, 'STOP ' + ((fa & F.STOP) !== 0) + ' (v1) and ' + ((fb & F.STOP) !== 0) + ' (v2)');
      for (const i of hdl ? [0, 1, 2, 6, 7] : [0, 1, 2, 3, 6, 7]) if (a[oa + i] !== b[ob + i]) return fail(i === 3 ? 'din' : 'bus', k, t, 'byte ' + i + ' differs (' + a[oa + i] + ' and ' + b[ob + i] + ')');
      if (((fa ^ fb) & (F.OUT_FLAGS | F.NMI)) !== 0) return fail('pins', k, t, 'flags ' + fa.toString(16) + ' and ' + fb.toString(16));
      const nextStop = k + 1 < A.count && ((a[oa + 8 + 4] | (a[oa + 8 + 5] << 8)) & F.STOP) !== 0;
      const ce = (fb & F.CE) !== 0, wantCe = t === 7 && !nextStop;       // the CE a stop withholds fires at the end of the stop's last tick
      if (ce !== wantCe) return fail('stop', k, t, 'CE ' + ce + ', wanted ' + wantCe);
    }
    if (hdl && k > 0) { const pa = H + (k - 1) * 8, pf = a[pa + 4] | (a[pa + 5] << 8), ob = H + (8 * k - 1) * 8; if ((pf & F.RD) !== 0 && (pf & F.STOP) === 0 && a[oa + 3] !== b[ob + 3]) return fail('din', k, 7, 'din ' + a[oa + 3] + ' (v1) and ' + b[ob + 3] + ' (v2, the CE tick before)'); }
    if (k > 0) { const ob = H + (8 * k - 1) * 8, fb = b[ob + 4] | (b[ob + 5] << 8); if (((fa & F.INT) !== 0) !== ((fb & F.INT) !== 0)) return fail('int', k, 7, 'INT ' + ((fa & F.INT) !== 0) + ' (v1) against ' + ((fb & F.INT) !== 0) + ' (v2, the tick before)'); }
  }
  const IA = F.readTraceFile(v1 + '.ins', 'ins'), IB = F.readTraceFile(v2 + '.ins', 'ins');
  if (IA.count !== IB.count) return { ok: false, kind: 'records', row: 0, text: 'v1 ' + IA.count + ' records, v2 ' + IB.count };
  for (let i = 0; i < IA.count; i++) {
    const x = H + i * F.REC_BYTES, ra = F.getRecRow(IA.data, x), rb = F.getRecRow(IB.data, x);
    if (ra * 8 !== rb) return { ok: false, kind: 'records', row: ra, text: 'record ' + i + ' at row ' + ra + ' (v1) and tick ' + rb + ' (v2)' };
    for (let q = 4; q < F.REC_BYTES; q++) if (IA.data[x + q] !== IB.data[x + q]) return { ok: false, kind: 'records', row: ra, text: 'record ' + i + ' byte ' + q + ' differs' };
  }
  return { ok: true, kind: 'match', row: -1, text: 'v2 grouped by 8 equals v1: ' + A.count + ' rows, ' + IA.count + ' records' };
}
