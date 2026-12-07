// Shared by the machine tests: ROMs, TAP blocks, reading the screen as text, running injected code.
import { readFileSync } from 'node:fs';
import { createMachine } from '../core/machine.js';

export const TSRUN = new URL('../../Leap-IDE/tsrun/', import.meta.url);
export const homeRom = new Uint8Array(readFileSync(new URL('../roms/ts2068-0.rom', import.meta.url)));
export const exRom = new Uint8Array(readFileSync(new URL('../roms/ts2068-1.rom', import.meta.url)));

export function bootedMachine(options = {}, frames = 300) {
  const m = createMachine({ homeRom, exRom, ...options });
  for (let i = 0; i < frames; i++) m.runFrame();
  return m;
}

// The CODE block of a .tap: the data block that follows a type 3 header.
export function tapCode(path) {
  const tap = readFileSync(path), blocks = [];
  for (let i = 0; i < tap.length;) { const n = tap[i] | (tap[i + 1] << 8); blocks.push(tap.subarray(i + 2, i + 2 + n)); i += 2 + n; }
  const at = blocks.findIndex((b) => b[0] === 0 && b[1] === 3);
  const header = blocks[at], data = blocks[at + 1];
  return { org: header[14] | (header[15] << 8), bytes: data.subarray(1, data.length - 1) };
}

// Call machine code in a booted machine and run until it returns. Returns the frames it took.
export function callCode(m, { org, bytes }, limit = 4000) {
  const ram = m.memory.ram, s = m.cpu.state, STUB = 0xFE00, STACK = 0xFDF0;
  ram.set(bytes, org);
  ram[STUB] = 0x18; ram[STUB + 1] = 0xFE;                 // jr $
  ram[STACK] = STUB & 255; ram[STACK + 1] = STUB >> 8;
  s.sp = STACK; s.pc = org; s.halted = 0;
  for (let frame = 1; frame <= limit; frame++) {
    m.runFrame();
    if (s.pc >= STUB && s.pc <= STUB + 2) return frame;
  }
  throw new Error(`the code did not return in ${limit} frames (PC $${s.pc.toString(16)})`);
}

export function screenText(m, { inverse = false } = {}) {      // inverse: characters printed INVERSE 1 are read too
  const ram = m.memory.ram, font = ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF;
  const glyphs = new Map();
  for (let c = 32; c < 128; c++) glyphs.set(homeRom.subarray(font + (c - 32) * 8, font + (c - 31) * 8).join(), String.fromCharCode(c));
  if (inverse) for (const [shape, c] of [...glyphs]) {
    const turned = shape.split(',').map((row) => row ^ 255).join();
    if (!glyphs.has(turned)) glyphs.set(turned, c);
  }
  return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
    const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    return glyphs.get(Array.from({ length: 8 }, (_, y) => ram[at + y * 256]).join()) ?? '?';
  }).join('').trimEnd());
}

// The Leap V2 ROM has its own characters (its kernel/graphics FONT_TABLE, at $08F6 of the v2.1.2-emu.1 HOME
// ROM): space, 0-9, "A" to "`", "a" to "~", then the punctuation in the order below. It shows keywords in bold,
// which is each row OR'd with itself shifted right.
export const LEAP_FONT = 0x8F6;
const run = (from, to) => Array.from({ length: to.charCodeAt(0) - from.charCodeAt(0) + 1 }, (_, i) => String.fromCharCode(from.charCodeAt(0) + i)).join('');
export const LEAP_ORDER = ' ' + run('0', '9') + run('A', '`') + run('a', '~') + '"!@#$%&\'():.,=+-;/*<>?';
export function leapText(m, leapHome) {
  const glyphs = new Map();
  for (const [index, c] of [...LEAP_ORDER].entries()) {
    const g = Array.from(leapHome.subarray(LEAP_FONT + index * 8, LEAP_FONT + (index + 1) * 8));
    for (const shape of [g.map((row) => row | (row >> 1)), g]) if (!glyphs.has(shape.join())) glyphs.set(shape.join(), c);
  }
  const ram = m.memory.ram;
  return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
    const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    const cell = Array.from({ length: 8 }, (_, y) => ram[at + y * 256]);
    // The status line and the cursor are drawn inverted.
    return glyphs.get(cell.join()) ?? glyphs.get(cell.map((b) => b ^ 255).join()) ?? '?';
  }).join('').trimEnd());
}

export function checker() {
  let failed = 0, total = 0;
  return {
    check(name, ok, detail = '') { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); },
    done() { console.log(`\n${total} checks, ${failed} failed`); process.exit(failed ? 1 : 0); },
  };
}
