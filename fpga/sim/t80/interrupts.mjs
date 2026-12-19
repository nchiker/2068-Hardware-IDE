// Interrupt timing, the one kind of difference the per-instruction vectors cannot show. A few scenarios are run on our JS Z80 (core/z80.js,
// with a bus that counts T-states) and on T80 (the bench's "int" mode); the results are compared field by field.
// Each scenario raises its interrupt from the first T-state and says where the handler is; "ticks" is the T-states before the
// handler's first M1. The JS core takes an interrupt at an instruction boundary, T80 at the end of the last T-state of one: the same.
"use strict";
import { createZ80 } from '../../../core/z80.js';

const P = 0x8000;
// regs: pc sp im iff1 iff2 i r a f; ram: [addr, bytes...]
export const SCENARIOS = [
  { name: 'im1_after_ei', note: 'EI then INT: the instruction after EI must run first', regs: { pc: P, sp: 0xF000, im: 1, iff1: 0, iff2: 0, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0xFB, 0, 0, 0]], kind: 0, handler: 0x38 },
  { name: 'im1_enabled', note: 'INT with interrupts already on: taken before the first instruction', regs: { pc: P, sp: 0xF000, im: 1, iff1: 1, iff2: 1, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0, 0, 0]], kind: 0, handler: 0x38 },
  { name: 'im2', note: 'IM 2: vector from I and the byte on the bus (0xFF here)', regs: { pc: P, sp: 0xF000, im: 2, iff1: 1, iff2: 1, i: 0x90, r: 0, a: 0, f: 0 }, ram: [[P, 0, 0], [0x90FF, 0x34, 0x12]], kind: 0, handler: 0x1234 },
  { name: 'im0_rst38', note: 'IM 0: the byte on the bus (0xFF, RST 38) is executed', regs: { pc: P, sp: 0xF000, im: 0, iff1: 1, iff2: 1, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0, 0], [0x38, 0]], kind: 0, handler: 0x38 },
  { name: 'nmi', note: 'NMI: 11 T, to 0x66, IFF1 cleared and IFF2 kept', regs: { pc: P, sp: 0xF000, im: 1, iff1: 1, iff2: 1, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0, 0, 0]], kind: 1, handler: 0x66 },
  { name: 'nmi_iff_off', note: 'NMI with interrupts off: IFF2 stays off', regs: { pc: P, sp: 0xF000, im: 1, iff1: 0, iff2: 0, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0, 0, 0]], kind: 1, handler: 0x66 },
  { name: 'halt_int', note: 'INT while halted: the return address is the byte after HALT', regs: { pc: P, sp: 0xF000, im: 1, iff1: 1, iff2: 1, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0x76, 0, 0]], kind: 0, handler: 0x38, raise: 10 },
  { name: 'halt_nmi', note: 'NMI while halted', regs: { pc: P, sp: 0xF000, im: 1, iff1: 1, iff2: 1, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0x76, 0, 0]], kind: 1, handler: 0x66, raise: 10 },
  { name: 'ldir_int', note: 'INT inside LDIR: after one pass, the return address is the LDIR itself', regs: { pc: P, sp: 0xF000, im: 1, iff1: 1, iff2: 1, i: 0, r: 0, a: 0, f: 0, bc: 3, de: 0x9000, hl: 0xA000 }, ram: [[P, 0xED, 0xB0, 0]], kind: 0, handler: 0x38, raise: 5 },
  { name: 'ei_ei', note: 'EI, EI, NOP: still blocked after the second EI', regs: { pc: P, sp: 0xF000, im: 1, iff1: 0, iff2: 0, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0xFB, 0xFB, 0, 0]], kind: 0, handler: 0x38 },
  { name: 'dd_prefix', note: 'INT right after a DD prefix is not taken until the instruction ends', regs: { pc: P, sp: 0xF000, im: 1, iff1: 1, iff2: 1, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0xDD, 0x21, 0x34, 0x12, 0]], kind: 0, handler: 0x38, raise: 2 },
  { name: 'int_off', note: 'INT with interrupts off is never taken (no handler fetch)', regs: { pc: P, sp: 0xF000, im: 1, iff1: 0, iff2: 0, i: 0, r: 0, a: 0, f: 0 }, ram: [[P, 0, 0, 0, 0, 0, 0, 0, 0]], kind: 0, handler: 0x38, compare: ['ticks', 'iff1', 'iff2', 'sp'] },
  { name: 'ld_a_i_int', note: 'INT right after LD A,I: NMOS clears P/V in F when taken', regs: { pc: P, sp: 0xF000, im: 1, iff1: 1, iff2: 1, i: 0x80, r: 0, a: 0, f: 0 }, ram: [[P, 0xED, 0x57, 0, 0]], kind: 0, handler: 0x38, raise: 4 },
];

// `raise`: the T-state at which the line goes active (0: from the start); scenarios that need an interrupt in the middle of an instruction
// (a prefix, a repeating block instruction, LD A,I, HALT) raise it well inside that instruction, so the exact sampling point does not matter.

export function bench_text() {
  const out = [];
  for (const s of SCENARIOS) {
    const r = s.regs;
    out.push('N ' + s.name);
    out.push('R ' + [r.pc, r.sp, r.im, r.iff1, r.iff2, r.i, r.r, r.a, r.f, r.bc ?? 0, r.de ?? 0, r.hl ?? 0].join(' '));
    const cells = []; for (const [a, ...bytes] of s.ram) bytes.forEach((b, i) => cells.push(a + i, b));
    out.push('M ' + (cells.length / 2) + ' ' + cells.join(' '));
    out.push('K ' + s.kind + ' ' + s.handler + ' ' + (s.raise ?? 0));
    out.push('E');
  }
  return out.join('\n') + '\n';
}

export function reference(s) {
  const ram = new Uint8Array(0x10000);
  for (const [a, ...bytes] of s.ram) bytes.forEach((b, i) => { ram[a + i] = b; });
  let t = 0;
  const cpu = createZ80({
    fetch: (a) => { t += 4; return ram[a]; }, read: (a) => { t += 3; return ram[a]; }, write: (a, v) => { t += 3; ram[a] = v; },
    idle: (a, n) => { t += n; }, in: () => { t += 4; return 0xFF; }, out: () => { t += 4; }, ack: () => { t += 7; return 0xFF; },
  });
  const st = cpu.state, r = s.regs;
  Object.assign(st, { pc: r.pc, sp: r.sp, im: r.im, iff1: r.iff1, iff2: r.iff2, i: r.i, r: r.r, a: r.a, f: r.f });
  const bc = r.bc ?? 0, de = r.de ?? 0, hl = r.hl ?? 0;
  Object.assign(st, { b: bc >> 8, c: bc & 255, d: de >> 8, e: de & 255, h: hl >> 8, l: hl & 255 });
  const raise = s.raise ?? 0;
  let ticks = -1;
  for (let guard = 0; guard < 60; guard++) {
    if (raise < t) {          // the line was active before this instruction boundary (never before the first instruction has run: the chip samples at the end of one)
      const took = s.kind === 1 ? (cpu.nmi(), true) : cpu.irq();
      if (took !== false) { ticks = t; break; }
    }
    cpu.step();
  }
  if (ticks >= 0 && st.pc !== s.handler) ticks = -1;
  return { name: s.name, ticks, sp: st.sp, iff1: st.iff1, iff2: st.iff2, r: st.r, f: st.f, ret: ram[st.sp] | (ram[(st.sp + 1) & 0xFFFF] << 8) };
}

export function parseBench(text) {
  return text.split('\n').filter((l) => l.startsWith('Z ')).map((l) => {
    const p = l.split(' ').slice(1);
    return { name: p[0], ticks: +p[1], sp: +p[2], iff1: +p[3], iff2: +p[4], r: +p[5], f: +p[6], ret: +p[7] | (+p[8] << 8) };
  });
}
export const FIELDS_ALL = ['ticks', 'sp', 'iff1', 'iff2', 'r', 'f', 'ret'];

export const compareFields = (s) => s.compare ?? FIELDS_ALL;
