// Run core/z80.js and TSRun's Z80 side by side on the stock ROM, comparing registers and T-states after every
// instruction. Both get the same plain TS2068 memory map, the same port values, key presses and interrupts.
// TSRun has no MEMPTR or Q, so differences in F's bits 3 and 5 are expected: they are counted by opcode,
// copied across, and anything else stops the run.        node tests/z80-vs-tsrun.mjs [instructions]
import { readFileSync } from 'node:fs';
import { createZ80 } from '../core/z80.js';

const TSRUN = new URL('../../Leap-IDE/tsrun/', import.meta.url);
const lib = await import(new URL('z80.js', TSRUN));
const home = readFileSync(new URL('roms/ts2068-0.rom', TSRUN)), ex = readFileSync(new URL('roms/ts2068-1.rom', TSRUN));
const LIMIT = Number(process.argv[2] ?? 10_000_000), IRQ_EVERY = 6000;

const keys = new Uint8Array(8).fill(0x1F);
function machine() {
  const ram = new Uint8Array(0x10000), writes = [];
  let f4 = 0, ff = 0;
  return {
    ram, writes,
    read(a) {
      const c = a >> 13;
      if (f4 & (1 << c)) return ff & 0x80 ? ex[a & 0x1FFF] : 0xFF;
      return a < 0x4000 ? home[a] : ram[a];
    },
    write(a, v) {
      writes.push(`${a}=${v}`);
      if (a >= 0x4000 && !(f4 & (1 << (a >> 13)))) ram[a] = v;
    },
    in(port) {
      const p = port & 0xFF;
      if (p === 0xF4) return f4;
      if (p === 0xFF) return ff;
      if (p & 1) return 0xFF;
      let bits = 0x1F;
      for (let r = 0; r < 8; r++) if (!(port & (0x100 << r))) bits &= keys[r];
      return 0xA0 | bits;
    },
    out(port, v) {
      writes.push(`out ${port}=${v}`);
      if ((port & 0xFF) === 0xF4) f4 = v;
      if ((port & 0xFF) === 0xFF) ff = v;
    },
  };
}

const A = machine(), B = machine();
let t = 0;
const ours = createZ80({
  fetch: (a) => { t += 4; return A.read(a); }, read: (a) => { t += 3; return A.read(a); },
  write: (a, v) => { t += 3; A.write(a, v); }, idle: (a, n) => { t += n; },
  in: (p) => { t += 4; return A.in(p); }, out: (p, v) => { t += 4; A.out(p, v); }, ack: () => { t += 7; return 0xFF; },
});
const theirs = lib.createZ80(), clock = { tstates: 0, stepAdded: 0 };
const theirBus = { read: (a) => B.read(a), write: (a, v) => B.write(a, v), ioRead: (p) => B.in(p), ioWrite: (p, v) => B.out(p, v) };
const s = ours.state;
Object.assign(s, { pc: 0, sp: theirs.sp, a: theirs.a, f: theirs.f });

// Type a short calculation so the ROM's editor, tokenizer and floating point code all run.
// [row, bit] pairs held together; one chord every 120,000 instructions from the 2,000,000th.
const SHIFT = [7, 1];
const CHORDS = [[[5, 0]], [[3, 0]], [SHIFT, [0, 4]], [[3, 2]], [SHIFT, [6, 2]], [[4, 4]], [SHIFT, [7, 4]], [[3, 1]], [[6, 0]]];
//               PRINT     1          / (SS+V)         3         + (SS+K)        6        * (SS+B)         2        ENTER
const COMMON = ['a', 'b', 'c', 'd', 'e', 'h', 'l', 'sp', 'pc', 'i', 'r', 'im'];
const expected = new Map();
const recent = [];
let n = 0, irqs = 0, why = '';

for (; n < LIMIT && !why; n++) {
  if (n >= 2_000_000) {
    const k = Math.floor((n - 2_000_000) / 60_000);
    keys.fill(0x1F);
    if (k % 2 === 0 && CHORDS[k / 2]) for (const [r, b] of CHORDS[k / 2]) keys[r] &= ~(1 << b);
  }
  A.writes.length = 0; B.writes.length = 0;
  const pc = s.pc;
  const code = [0, 1, 2, 3].map((i) => A.read((pc + i) & 0xFFFF).toString(16).padStart(2, '0')).join(' ');
  recent.push(`${pc.toString(16).padStart(4, '0')}: ${code}`);
  if (recent.length > 8) recent.shift();
  const t0 = t, u0 = clock.tstates;
  if (n % IRQ_EVERY === IRQ_EVERY - 1) {
    const taken = ours.irq();
    const cycles = lib.irqZ80(theirs, theirBus);
    clock.tstates += cycles;
    if (taken !== cycles > 0) why = 'one core took the interrupt and the other did not';
    if (taken) irqs++;
  } else {
    ours.step();
    lib.runZ80(theirs, theirBus, theirs.halted ? 4 : 1, clock);
  }
  why ||= COMMON.filter((k) => s[k] !== theirs[k]).map((k) => `${k}: ours ${s[k]} TSRun ${theirs[k]}`).join(', ');
  if (!why && (s.ix !== ((theirs.xh << 8) | theirs.xl) || s.iy !== ((theirs.yh << 8) | theirs.yl))) why = 'ix or iy';
  if (!why && t - t0 !== clock.tstates - u0) why = `T-states: ours ${t - t0}, TSRun ${clock.tstates - u0}`;
  // Which bytes, not in what order: TSRun writes the two bytes of EX (SP),HL the other way round from the
  // hardware order that the vectors check.
  if (!why && A.writes.sort().join() !== B.writes.sort().join()) why = `writes: ours ${A.writes} TSRun ${B.writes}`;
  if (!why && s.f !== theirs.f) {
    if ((s.f ^ theirs.f) & ~0x28) why = `F: ours ${s.f.toString(16)} TSRun ${theirs.f.toString(16)}`;
    else {
      const key = code.slice(0, code.startsWith('cb') || code.startsWith('ed') ? 5 : 2);
      expected.set(key, (expected.get(key) ?? 0) + 1);
      theirs.f = s.f;
    }
  }
}

if (why) console.log(`DIFFER at instruction ${n}: ${why}\n  last instructions:\n    ${recent.join('\n    ')}`);
else console.log(`same registers, T-states and writes for ${n} instructions (${irqs} interrupts, ${t} T)`);
console.log('bits 3/5-only differences, by opcode:', Object.fromEntries(expected));
// Prove the typed calculation really ran: read the screen back through the ROM's own font.
const font = ((A.ram[0x5C36] | (A.ram[0x5C37] << 8)) + 256) & 0xFFFF;
const glyphs = new Map();
for (let c = 32; c < 128; c++) glyphs.set(home.subarray(font + (c - 32) * 8, font + (c - 31) * 8).join(), String.fromCharCode(c));
const text = Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
  const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
  return glyphs.get(Array.from({ length: 8 }, (_, y) => A.ram[at + y * 256]).join()) ?? '?';
}).join('').trimEnd()).filter(Boolean);
console.log('screen at the end:', text);
const answered = LIMIT < 4_000_000 || text.some((line) => line.includes('12.333333'));
if (!answered) console.log('FAIL: PRINT 1/3+6*2 did not show 12.333333');
process.exit(why || !answered ? 1 : 0);
