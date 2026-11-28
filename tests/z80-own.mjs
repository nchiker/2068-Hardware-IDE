// What the public vectors do not cover: the last step of block instructions (their random counters almost
// never reach it), interrupts, NMI, HALT, EI delay and chains of prefixes.   node tests/z80-own.mjs
import { createZ80 } from '../core/z80.js';

let failed = 0, total = 0;
const check = (name, got, want) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`);
};

function machine(program, at = 0x8000) {
  const ram = new Uint8Array(0x10000), log = [];
  ram.set(program, at);
  let t = 0, ackByte = 0xFF;
  const bus = {
    fetch: (a) => { t += 4; return ram[a]; }, read: (a) => { t += 3; return ram[a]; },
    write: (a, v) => { t += 3; ram[a] = v; }, idle: (a, n) => { t += n; },
    in: (p) => { t += 4; log.push(['in', p]); return 0x5A; }, out: (p, v) => { t += 4; log.push(['out', p, v]); },
    ack: () => { t += 7; return ackByte; },
  };
  const cpu = createZ80(bus), s = cpu.state;
  Object.assign(s, { pc: at, sp: 0xF000, a: 0, f: 0 });
  const timed = (fn) => { const t0 = t; fn(); return t - t0; };
  return { cpu, s, ram, log, step: () => timed(cpu.step), irq: () => { let taken; const n = timed(() => { taken = cpu.irq(); }); return { taken, t: n }; }, nmi: () => timed(cpu.nmi) };
}

// ---- last step of each repeating block instruction: 16 T and PC moves on --------------------------
for (const [name, op, setup] of [
  ['LDIR', 0xB0, { b: 0, c: 1 }], ['LDDR', 0xB8, { b: 0, c: 1 }], ['CPIR (count ends)', 0xB1, { b: 0, c: 1, a: 7 }],
  ['CPDR (count ends)', 0xB9, { b: 0, c: 1, a: 7 }], ['INIR', 0xB2, { b: 1, c: 0x10 }], ['INDR', 0xBA, { b: 1, c: 0x10 }],
  ['OTIR', 0xB3, { b: 1, c: 0x10 }], ['OTDR', 0xBB, { b: 1, c: 0x10 }],
]) {
  const m = machine([0xED, op]);
  Object.assign(m.s, { h: 0xA0, l: 0x00, d: 0x90, e: 0x00 }, setup);
  const t = m.step();
  check(`${name}: last step`, [t, m.s.pc], [16, 0x8002]);
}
{
  const m = machine([0xED, 0xB1]);               // CPIR stops early on a match
  m.ram[0xA000] = 7;
  Object.assign(m.s, { h: 0xA0, l: 0, b: 0x12, c: 0x34, a: 7 });
  check('CPIR: stops on a match', [m.step(), m.s.pc, (m.s.f >> 6) & 1, (m.s.f >> 2) & 1], [16, 0x8002, 1, 1]);
}

// ---- interrupts ------------------------------------------------------------------------------------
{
  const m = machine([0x00]);
  check('IRQ refused while disabled', m.irq(), { taken: false, t: 0 });
  Object.assign(m.s, { iff1: 1, iff2: 1, im: 1 });
  check('IM 1: 13 T', m.irq(), { taken: true, t: 13 });
  check('IM 1: to $0038, return address pushed, IFFs cleared', [m.s.pc, m.ram[0xEFFE] | (m.ram[0xEFFF] << 8), m.s.iff1, m.s.iff2, m.s.wz], [0x38, 0x8000, 0, 0, 0x38]);
}
{
  const m = machine([0x00]);
  Object.assign(m.s, { iff1: 1, im: 2, i: 0x90 });
  m.ram[0x90FF] = 0x91; m.ram[0x9100] = 0x91;
  check('IM 2: 19 T through I:$FF', [m.irq().t, m.s.pc], [19, 0x9191]);
}
{
  const m = machine([0xFB, 0x00, 0x00]);         // EI, NOP, NOP
  m.step();
  check('no IRQ straight after EI', m.irq().taken, false);
  m.step();
  check('IRQ after the instruction following EI', m.irq().taken, true);
}
{
  const m = machine([0x76, 0x3C]);               // HALT, INC A
  Object.assign(m.s, { iff1: 1, im: 1 });
  m.step();
  const r = m.s.r;
  check('HALT waits: 4 T a cycle, PC stays, R counts', [m.step(), m.step(), m.s.pc, m.s.r - r], [4, 4, 0x8001, 2]);
  m.irq();
  check('IRQ wakes HALT and returns after it', [m.s.halted, m.ram[0xEFFE] | (m.ram[0xEFFF] << 8)], [0, 0x8001]);
}
{
  const m = machine([0x00]);
  Object.assign(m.s, { iff1: 1, iff2: 1 });
  check('NMI: 11 T', m.nmi(), 11);
  check('NMI: to $0066, IFF1 cleared, IFF2 kept', [m.s.pc, m.s.iff1, m.s.iff2], [0x66, 0, 1]);
}
{
  const m = machine([0xED, 0x57]);               // LD A,I then interrupt: P/V reads 0 on NMOS
  Object.assign(m.s, { iff1: 1, iff2: 1, im: 1 });
  m.step();
  const before = (m.s.f >> 2) & 1;
  m.irq();
  check('LD A,I then IRQ clears P/V', [before, (m.s.f >> 2) & 1], [1, 0]);
}

// ---- prefix chains ----------------------------------------------------------------------------------
{
  const m = machine([0xDD, 0xFD, 0x21, 0x34, 0x12]);   // DD FD LD IY,$1234: the last prefix wins
  Object.assign(m.s, { iff1: 1, im: 1 });
  const first = m.step();
  check('no IRQ between a prefix and its opcode', m.irq().taken, false);
  const second = m.step();
  check('DD FD 21: last prefix wins, 18 T in all', [m.s.iy, m.s.ix, first + second, m.s.pc], [0x1234, 0, 18, 0x8005]);
}
{
  const m = machine(new Uint8Array(0x100).fill(0xDD));
  let t = 0;
  for (let i = 0; i < 10; i++) t += m.step();
  check('a run of DD bytes cannot hang a step', [t <= 88, m.s.pc <= 0x800B], [true, true]);
}

console.log(`\n${total} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
