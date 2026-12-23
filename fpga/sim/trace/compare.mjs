// The compare (F3_BRIEF.md 5): reads a JS trace and an HDL trace and prints the first difference the way PLAN.md section 2 rule 1 says,
// with the 20 rows before it and the registers of both sides, so that nobody reruns anything to find out what went wrong.
//   node fpga/sim/trace/compare.mjs <js-prefix> <hdl-prefix> [--json FILE]
// Exit codes: 0 equal to the end apart from known differences; 1 an unknown difference; 3 a known "stop" (the machines' states now differ);
// 2 unreadable input or headers that disagree.
// F4 (F4_BRIEF.md 6.3): a header with "stops":"after" lifts mask M4 (stop rows are compared); when the HDL header's `driven` says the HDL drove din, STOP or
// INT, those are compared as kinds din, stop and int (not as inputs); and when <hdl>.ramend exists the two RAM images are compared at the end (kind ram).
"use strict";
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as F from './format.mjs';
import { MASKS, KNOWN, isK1Step, isK3Step, isBitHlStep, isLdAIRStep } from './known.mjs';

const H = F.HEADER_BYTES;
const hex = (v, n = 4) => v.toString(16).padStart(n, '0');
const ROW_KINDS = ['input', 'din', 'stop', 'int', 'bus_addr', 'pins', 'bus_data'];
const PATTERN = [6, 5, 4, 3, 2, 1, 0, 0];

export function compare(jsPrefix, hdlPrefix, { context = 20 } = {}) {
  const J = F.readTrace(jsPrefix), D = F.readTrace(hdlPrefix);
  for (const key of ['scenario', 'frames', 'startTick', 'firstFrameStart', 'ticksPerRow', 'frameTicks']) {
    if (J.rows.header[key] !== D.rows.header[key] || J.rows.header[key] !== J.ins.header[key] || D.rows.header[key] !== D.ins.header[key]) throw new Error('the headers disagree on ' + key + ': ' + JSON.stringify([J.rows.header[key], D.rows.header[key]]));
  }
  if (JSON.stringify(J.rows.header.roms) !== JSON.stringify(D.rows.header.roms)) throw new Error('the headers disagree on roms');
  for (const x of [J, D]) if ((x.rows.header.stops ?? 'before') !== (x.ins.header.stops ?? 'before')) throw new Error('a trace\'s two files disagree on stops');
  if ((J.rows.header.stops ?? 'before') !== (D.rows.header.stops ?? 'before')) throw new Error('the headers disagree on stops: ' + (J.rows.header.stops ?? 'before') + ' and ' + (D.rows.header.stops ?? 'before'));
  const after = J.rows.header.stops === 'after';
  const drv = { din: 'js', stop: 'js', int: 'js', ...(D.rows.header.driven ?? {}) };
  if (J.rows.header.side !== 'js' || D.rows.header.side !== 'hdl') throw new Error('expected a JS trace first and an HDL trace second');
  const hdr = J.rows.header, TPR = F.rowTicks(hdr), v2 = hdr.version === F.VERSION_TICKS;      // F10: version 2 rows are ticks (one row a tick, flag CE); the row-level rules below are the same per tick
  if (D.rows.header.version !== hdr.version) throw new Error('the headers disagree on the trace version');
  const jr = J.rows.data, hr = D.rows.data, ji = J.ins.data, hi = D.ins.data;
  const nJ = J.rows.count, nH = D.rows.count, nRJ = J.ins.count, nRH = D.ins.count, n = Math.min(nJ, nH);
  const known = { K1: 0, K1carry: 0, K2: 0, K3: 0, K4: 0, K5: 0, K5carry: 0, restarts: 0, M5: 0 };

  const rowAt = (data, k) => F.unpackRow(data, H + k * F.ROW_BYTES);
  const recRowJ = (i) => F.getRecRow(ji, H + i * F.REC_BYTES), recRowH = (i) => F.getRecRow(hi, H + i * F.REC_BYTES);
  // the last record at or before a row (binary search); -1 if none
  const recAtOrBefore = (rowOf, count, k) => { let lo = 0, hi2 = count - 1, r = -1; while (lo <= hi2) { const mid = (lo + hi2) >> 1; if (rowOf(mid) <= k) { r = mid; lo = mid + 1; } else hi2 = mid - 1; } return r; };
  // the opcode bytes of a JS step: the bytes of its first fetches (din at row 3 of each fetch), at most 3
  const stepBytes = (i) => {
    if (i < 0 || i >= nRJ) return [];
    const r0 = recRowJ(i), end = Math.min(i + 1 < nRJ ? recRowJ(i + 1) : nJ, r0 + (v2 ? 1200 : 80)), out = [];
    if (F.unpackRecord(ji, H + i * F.REC_BYTES).type === F.T_ACK) return out;
    for (let k = r0; k < end && out.length < 3; k++) { const o = H + k * F.ROW_BYTES; if (jr[o + 6] === F.C_FETCH && jr[o + 7] === 3 && (!v2 || (k > 0 && (jr[o - 3] & (F.CE >> 8)) !== 0))) out.push(jr[o + 3]); }      // version 2: the first tick of the T-state, the one after the CE tick
    return out;
  };
  const isK2 = (jf, hf, cycle, pos) => (cycle === F.C_IN || cycle === F.C_OUT) && pos === 2 && (jf & F.PIN_MASK) === 0 &&
    (hf & F.PIN_MASK) === (cycle === F.C_IN ? (F.RD | F.IORQ) : (F.WR | F.IORQ));

  let carry = false, carryFrom = null, ri = 0, rj = 0, lastPos = 0;

  // ---- the report ----
  const fmtFlags = (f) => F.pinsOf(f) + (f & F.M1 ? ' M1' : '   ') + (f & F.RFSH ? ' RFSH' : '     ') + (f & F.INT ? ' INT' : '    ') + (f & F.STOP ? ' STOP' : '     ');
  const fmtRow = (r) => 'addr ' + hex(r.addr) + ' din ' + hex(r.din, 2) + ' dout ' + (r.flags & F.WR ? hex(r.dout, 2) : '--') + ' ' + fmtFlags(r.flags);
  const regsOf = (rec) => rec === null ? null : Object.fromEntries([...F.REG_NAMES.map((nm, i) => [nm, rec.regs[i]]), ['I', rec.i], ['R', rec.r], ['IFF1', rec.state & 1], ['IFF2', (rec.state >> 1) & 1], ['IM', F.imOf(rec.state)], ['EI', (rec.state >> 4) & 1], ['Q', (rec.state >> 5) & 1], ['HALTED', (rec.state >> 6) & 1]]);
  const stepInfo = (rowOf, count, data, k, back = 0) => {
    const i = recAtOrBefore(rowOf, count, k) - back;
    if (i < 0) return null;
    const rec = F.unpackRecord(data, H + i * F.REC_BYTES);
    return { index: i, ...rec, noRegs: (rec.state & F.S_NOREGS) !== 0 };
  };
  const regLine = (a, b) => {
    if (a === null) return '(none)';
    if (a.noRegs) return '(registers not read: ' + (F.TYPE_NAMES[a.type] ?? a.type) + ')';
    const ra = regsOf(a), rb = b && !b.noRegs ? regsOf(b) : null;
    return Object.keys(ra).map((k) => (rb && rb[k] !== ra[k] ? '*' : '') + k + ' ' + (k.length <= 2 && ['I', 'R'].includes(k) ? hex(ra[k], 2) : ['IFF1', 'IFF2', 'IM', 'EI', 'Q', 'HALTED'].includes(k) ? ra[k] : hex(ra[k]))).join(' ');
  };

  function report(result, kind, k, known_id, extra = []) {
    const tick = hdr.startTick + k * TPR, since = tick - hdr.firstFrameStart, frame = Math.floor(since / hdr.frameTicks);
    const tInFrame = (since - frame * hdr.frameTicks) / TPR;
    const ctxFrom = Math.max(0, k - context), ctx = [];
    for (let q = ctxFrom; q < k && q < n; q++) {
      const a = rowAt(jr, q), b = rowAt(hr, q);
      ctx.push({ row: q, tick: hdr.startTick + q * TPR, js: a, hdl: b, known: isK2(a.flags, b.flags, a.cycle, a.pos) ? 'K2' : null });
    }
    const at = { js: k < nJ ? rowAt(jr, k) : null, hdl: k < nH ? rowAt(hr, k) : null };
    const sj = stepInfo(recRowJ, nRJ, ji, k), sh = stepInfo(recRowH, nRH, hi, k), pj = stepInfo(recRowJ, nRJ, ji, k, 1), ph = stepInfo(recRowH, nRH, hi, k, 1);
    const bytes = sj ? stepBytes(sj.index) : [];
    const out = {
      result, kind, known: known_id ?? null, row: k, tick, frame, tInFrame, line: Math.floor(tInFrame / 224), tInLine: tInFrame % 224,
      knownCounts: { ...known }, masks: MASKS, scenario: hdr.scenario, rows: { js: nJ, hdl: nH }, records: { js: nRJ, hdl: nRH },
      at, context: ctx,
      step: sj ? { record: sj.index, row: sj.row, type: F.TYPE_NAMES[sj.type], bytes } : null,
      registers: { js: regsOf(sj), hdl: regsOf(sh && !sh.noRegs ? sh : null), before: { js: regsOf(pj), hdl: regsOf(ph && !ph.noRegs ? ph : null) } },
    };
    const L = [];
    L.push((result === 'known-stop' ? 'KNOWN STOP ' + known_id + '\n' : '') + 'FIRST DIFFERENCE  kind ' + kind + '  row ' + k + '  tick ' + tick + '  frame ' + frame + '  T ' + tInFrame + ' in the frame (line ' + out.line + ', T ' + out.tInLine + ' in the line)');
    L.push('  JS : ' + (at.js ? fmtRow(at.js) + '  (' + F.CYCLE_NAMES[at.js.cycle] + ', pos ' + at.js.pos + ')' : '(no such row)'));
    L.push('  HDL: ' + (at.hdl ? fmtRow(at.hdl) : '(no such row)'));
    L.push('  step: ' + (sj ? 'record ' + sj.index + ' at row ' + sj.row + ', type ' + F.TYPE_NAMES[sj.type] + ', bytes ' + bytes.map((b) => hex(b, 2)).join(' ') + ' (PC ' + hex(sj.regs[0]) + ')' : '(none)'));
    L.push('  registers at that step      JS: ' + regLine(sj, sh && !sh.noRegs ? sh : null));
    L.push('                              HDL: ' + regLine(sh, sj));
    L.push('  registers at the step before  JS: ' + regLine(pj, ph && !ph.noRegs ? ph : null));
    L.push('                               HDL: ' + regLine(ph, pj));
    L.push('  the ' + ctx.length + ' rows before (row, tick, JS | HDL; K = a known difference):');
    for (const c of ctx) L.push('    ' + String(c.row).padStart(8) + ' ' + String(c.tick).padStart(9) + '  ' + fmtRow(c.js) + '  |  ' + fmtRow(c.hdl) + (c.known ? '  ' + c.known : ''));
    L.push('  known so far: K1 ' + known.K1 + ' (carry ' + known.K1carry + '), K2 ' + known.K2 + ', K3 ' + known.K3 + ', K4 ' + known.K4 + ', K5 ' + known.K5 + ' (carry ' + known.K5carry + '), carry restarts ' + known.restarts + '     masks: ' + MASKS.map((m) => m.split(' ')[0]).join('-') + ' (M5 ' + known.M5 + ' records)');
    for (const x of extra) L.push('  ' + x);
    if (kind === 'length') L.push('  length: JS ' + nJ + ' rows, HDL ' + nH + ' rows; the shorter ends at row ' + (n - 1) + ', row ' + n + ' missing');
    out.text = L.join('\n');
    return out;
  }
  const diff = (kind, k, extra) => report('difference', kind, k, null, extra);
  const stop = (id, kind, k) => report('known-stop', kind, k, id);

  // ---- the extra lines of the F4 kinds (F4_BRIEF.md 6.3) ----
  const rowFlags = (data, q) => data[H + q * 8 + 4] | (data[H + q * 8 + 5] << 8);
  // $F4 and $FF as the JS rows last wrote them (an out row: JS pos 3 with WR and IORQ) before row k
  function pagingAt(k) {
    let f4 = null, ff = null;
    for (let q = Math.min(k, nJ - 1); q >= 0 && (f4 === null || ff === null); q--) {
      const o = H + q * 8;
      if (jr[o + 6] === F.C_OUT && jr[o + 7] === 3) { const low = jr[o]; if (low === 0xF4 && f4 === null) f4 = jr[o + 2]; if (low === 0xFF && ff === null) ff = jr[o + 2]; }
    }
    return '$F4 ' + (f4 === null ? 'not written yet (0)' : hex(f4, 2)) + ', $FF ' + (ff === null ? 'not written yet (0)' : hex(ff, 2));
  }
  const videoT = (k) => { const since = hdr.startTick + k * TPR - hdr.firstFrameStart, fr = Math.floor(since / hdr.frameTicks); return { frame: fr, t: (since - fr * hdr.frameTicks) / 8 }; };      // video T (a fraction at speed)
  function dinExtra(k) {
    const p = rowAt(jr, k - 1);
    return ['the read: address ' + hex(p.addr) + ' (JS row ' + (k - 1) + ', ' + F.CYCLE_NAMES[p.cycle] + '), paging: ' + pagingAt(k) + ', JS byte ' + hex(jr[H + k * 8 + 3], 2) + ', HDL byte ' + hex(hr[H + k * 8 + 3], 2)];
  }
  function stopExtra(k) {
    let p = k; while (p > 0 && (rowFlags(jr, p) & F.STOP) !== 0 && (rowFlags(hr, p) & F.STOP) !== 0) p--;
    if ((rowFlags(jr, p) & F.STOP) !== 0) while (p > 0 && (rowFlags(jr, p) & F.STOP) !== 0) p--;
    else if ((rowFlags(hr, p) & F.STOP) !== 0) while (p > 0 && (rowFlags(hr, p) & F.STOP) !== 0) p--;
    const count = (data, from, n) => { let c = 0; for (let q = from + 1; q < n && (rowFlags(data, q) & F.STOP) !== 0; q++) c++; return c; };
    const pr = rowAt(jr, p), v = videoT(p), line = Math.floor(v.t / 224), lt = v.t % 224;
    return ['the point row ' + p + ': address ' + hex(pr.addr) + ', pins ' + F.pinsOf(pr.flags) + (pr.flags & F.M1 ? ' M1' : '') + (pr.flags & F.RFSH ? ' RFSH' : '') + ', a ' + F.CYCLE_NAMES[pr.cycle] + ' call at its position ' + pr.pos + ', frame ' + v.frame + ' line ' + line + ' T ' + lt + ', pattern value ' + (line >= 40 && line <= 231 && lt >= 31 && lt <= 158 ? PATTERN[(lt + 1) & 7] : 0) + ' ((lt + 1) & 7 = ' + ((lt + 1) & 7) + ')',
      'stop rows after it: JS ' + count(jr, p, nJ) + ', HDL ' + count(hr, p, nH)];
  }
  function intExtra(k) {
    const v = videoT(k);
    let ff = null; for (let q = k; q >= 0 && ff === null; q--) { const o = H + q * 8; if (jr[o + 6] === F.C_OUT && jr[o + 7] === 3 && jr[o] === 0xFF) ff = jr[o + 2]; }
    let ack = -1; for (let q = k; q >= 0 && ack < 0; q--) if (jr[H + q * 8 + 6] === F.C_ACK && (q === 0 || jr[H + (q - 1) * 8 + 6] !== F.C_ACK)) ack = q;
    return ['frame ' + v.frame + ', video T ' + v.t + ' (line ' + Math.floor(v.t / 224) + ', T ' + (v.t % 224) + '), $FF last written ' + (ff === null ? 'never (0)' : hex(ff, 2)) + ', the last acknowledge started at row ' + (ack < 0 ? 'none' : ack)];
  }
  const ramCompare = () => {
    const a = jsPrefix + '.ramend', b = hdlPrefix + '.ramend';
    if (!existsSync(b)) { if (D.rows.header.driven) throw new Error('the HDL trace says it drove the machine (header.driven) but ' + b + ' is missing: the RAM check cannot be skipped'); return null; }
    const A = F.readFileKind(a, 'ramend'), B = F.readFileKind(b, 'ramend');
    if (A.length !== F.RAM_BYTES || B.length !== F.RAM_BYTES) throw new Error('a .ramend file is not ' + F.RAM_BYTES + ' bytes of RAM');
    for (let i = 0; i < F.RAM_BYTES; i++) if (A[i] !== B[i]) {
      const addr = 0x4000 + i; let last = -1;
      for (let q = nJ - 1; q >= 0; q--) { const o = H + q * 8; if (jr[o + 6] === F.C_WRITE && (jr[o + 4] & F.WR) && (jr[o] | (jr[o + 1] << 8)) === addr) { last = q; break; } }
      return diff('ram', nJ - 1, ['RAM differs at ' + hex(addr) + ': JS ' + hex(A[i], 2) + ', HDL ' + hex(B[i], 2) + '; the last JS write to it is at row ' + last]);
    }
    return null;
  };

  // a record at row k on both sides: null, or the report of the first difference in it
  function compareRecords(i, j, k) {
    const a = F.unpackRecord(ji, H + i * F.REC_BYTES), b = F.unpackRecord(hi, H + j * F.REC_BYTES);
    if (a.type !== b.type) return diff('boundary', k);
    if ((a.state & F.S_NOREGS) || (b.state & F.S_NOREGS)) return null;
    const names = [];
    for (let q = 0; q < 12; q++) if (a.regs[q] !== b.regs[q]) names.push(F.REG_NAMES[q]);
    if (a.i !== b.i) names.push('I'); if (a.r !== b.r) names.push('R');
    const prev = i > 0 ? stepBytes(i - 1) : [];
    if (names.length) {
      const only = (set) => names.every((x) => set.includes(x));
      if (only(['BC', 'DE']) && isK3Step(prev)) { known.K3++; return stop('K3', 'regs', k); }
      if (names.length === 1 && names[0] === 'AF') {
        const x = a.regs[2] ^ b.regs[2];
        if (x === 0x0004 && i >= 2 && F.unpackRecord(ji, H + (i - 1) * F.REC_BYTES).type === F.T_ACK && isLdAIRStep(stepBytes(i - 2))) { known.K4++; return stop('K4', 'regs', k); }
        if (carry && (x & ~0x28) === 0 && isBitHlStep(prev)) { known[carryFrom]++; return stop(carryFrom, 'regs', k); }
      }
      return diff('regs', k);
    }
    if (a.regs[12] !== b.regs[12]) {
      // a running carry holds only while WZ is what it was at the last record that has both sides' registers (for the record after an
      // acknowledge: the record before the acknowledge). If WZ has changed on either side since then and still differs, the carry ends
      // and the difference must be explained afresh (F-20: nothing else is carried).
      let holds = false;
      if (carry) {
        let p = i - 1;
        while (p >= 0 && ((ji[H + p * F.REC_BYTES + 5] | hi[H + p * F.REC_BYTES + 5]) & F.S_NOREGS) !== 0) p--;
        if (p >= 0) {
          const pa = F.unpackRecord(ji, H + p * F.REC_BYTES), pb = F.unpackRecord(hi, H + p * F.REC_BYTES);
          holds = a.regs[12] === pa.regs[12] && b.regs[12] === pb.regs[12];
        }
      }
      if (holds) known[carryFrom + 'carry']++;
      else {
        const pj = i > 0 ? F.unpackRecord(ji, H + (i - 1) * F.REC_BYTES) : null;
        let from = null;
        if (isK1Step(prev)) from = 'K1';
        else if (pj !== null && pj.type === F.T_ACK && F.imOf(pj.state) === 2 && a.regs[12] === a.regs[0]) from = 'K5';   // F-20: JS WZ = the handler address = its PC
        if (from === null) return diff('memptr', k);
        if (carry) known.restarts++;
        known[from]++; carry = true; carryFrom = from;
      }
    } else carry = false;
    if (((a.state ^ b.state) & (F.S_IFF1 | F.S_IFF2 | 12 | F.S_HALTED)) !== 0) return diff('iff_im', k);
    if (((a.state ^ b.state) & F.S_EI) !== 0) return diff('ei', k);
    if (((a.state ^ b.state) & F.S_Q) !== 0) {
      if ((b.state & F.S_Q) !== 0 && (a.regs[2] & 255) === 0) known.M5++;      // mask M5
      else return diff('q', k);
    }
    return null;
  }

  for (let k = 0; k < n; k++) {
    const o = H + k * F.ROW_BYTES;
    const jf = jr[o + 4] | (jr[o + 5] << 8), hf = hr[o + 4] | (hr[o + 5] << 8);
    const isStopRow = ((jf | hf) & F.STOP) !== 0;
    if (!isStopRow && jr[o + 7] !== 0) lastPos = jr[o + 7];
    // inputs the JS side drove: NMI always; din, STOP and INT unless the HDL drove them (header.driven)
    if ((drv.din === 'js' && jr[o + 3] !== hr[o + 3]) || ((jf ^ hf) & (F.NMI | (drv.stop === 'js' ? F.STOP : 0) | (drv.int === 'js' ? F.INT : 0))) !== 0) return diff('input', k);
    // din: only where the CPU takes it (F-28): the row after a non-stop JS row with RD, and every acknowledge row. Version 2: the tick whose edge ends the RD T-state (CE) of a JS row that is not a stop, and the acknowledge's CE ticks
    if (drv.din === 'hdl' && jr[o + 3] !== hr[o + 3]) {
      if (v2) { if (((jf & F.RD) !== 0 && ((jf & F.STOP) === 0 || (jf & F.MREQ) !== 0) && (jf & F.CE) !== 0) ||      // W1: a read that waited for the memory is taken at the end of its wait (a stop tick with MREQ and RD)
           (jr[o + 6] === F.C_ACK && (jf & F.CE) !== 0)) return diff('din', k, dinExtra(k)); }
      else if (k > 0) {
        const po = o - 8, pf = jr[po + 4] | (jr[po + 5] << 8);
        if (((pf & F.RD) !== 0 && (pf & F.STOP) === 0) || jr[o + 6] === F.C_ACK) return diff('din', k, dinExtra(k));
      }
    }
    if (v2 && ((jf ^ hf) & F.CE) !== 0) return diff('stop', k, stopExtra(k));      // the CPU's clock enable fired on a different tick (a stop or hold of another length, or a T-state of another length)
    if (drv.stop === 'hdl' && ((jf ^ hf) & F.STOP) !== 0) return diff('stop', k, stopExtra(k));
    if (drv.int === 'hdl' && ((jf ^ hf) & F.INT) !== 0) return diff('int', k, intExtra(k));
    if ((!isStopRow || after) && jr[o + 6] !== F.C_ACK) {
      if (jr[o] !== hr[o] || jr[o + 1] !== hr[o + 1]) return diff('bus_addr', k);
      let mask = F.PIN_MASK; if (jf & F.RFSH) mask &= ~F.MREQ;
      if (((jf ^ hf) & mask) !== 0) {
        if (isK2(jf, hf, jr[o + 6], isStopRow ? lastPos : jr[o + 7])) { if (!isStopRow) known.K2++; }   // a stop row after a K2 row shows it again: not counted twice
        else return diff('pins', k);
      }
      if ((jf & hf & F.WR) !== 0 && jr[o + 2] !== hr[o + 2]) return diff('bus_data', k);
    }
    for (;;) {
      const a = ri < nRJ ? recRowJ(ri) : Infinity, b = rj < nRH ? recRowH(rj) : Infinity;
      if (Math.min(a, b) !== k) break;
      if (a !== b) return diff('boundary', k);
      const r = compareRecords(ri, rj, k);
      if (r) return r;
      ri++; rj++;
    }
  }
  if (nJ !== nH) return diff('length', n - 1);
  const ramDiff = ramCompare();
  if (ramDiff) return ramDiff;
  return { result: 'match', rows: nJ, records: nRJ, knownCounts: { ...known }, masks: MASKS, scenario: hdr.scenario,
    text: 'MATCH  ' + hdr.scenario + ': ' + nJ + ' rows, ' + nRJ + ' records; known: K1 ' + known.K1 + ' (carry ' + known.K1carry + '), K2 ' + known.K2 + ', K3 ' + known.K3 + ', K4 ' + known.K4 + ', K5 ' + known.K5 + ' (carry ' + known.K5carry + '), carry restarts ' + known.restarts + '     masks: ' + MASKS.map((m) => m.split(' ')[0]).join('-') + ' (M5 ' + known.M5 + ' records)' };
}

export const exitCodeOf = (r) => (r.result === 'match' ? 0 : r.result === 'known-stop' ? 3 : 1);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), jsonAt = args.indexOf('--json');
  const jsonFile = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null;
  if (args.length !== 2) { console.error('usage: node fpga/sim/trace/compare.mjs <js-prefix> <hdl-prefix> [--json FILE]'); process.exit(2); }
  let r;
  try { r = compare(args[0], args[1]); } catch (e) { console.error('compare: ' + e.message); process.exit(2); }
  console.log('masks: ' + MASKS.join('; '));
  console.log(r.text);
  if (jsonFile) { const { text, ...rest } = r; writeFileSync(jsonFile, JSON.stringify(rest)); }
  process.exit(exitCodeOf(r));
}
