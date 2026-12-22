// Connected stage C4 (fpga/SCLD2_CONNECT_BRIEF.md 7), ours, MIT. Z80 programs for the machine bench with the SCLD 2 joined: each is a table of register accesses run by a small interpreter at $8000 (table at $C000,
// results at $F000, $FFF0 = $A5 when done). The JS machine of the trace writer is the F9 fit (no SCLD 2: its trace only gives the bench the start state and the run length; nothing is compared with it). The
// reference for the results is scld2Machine below: the F9 fit with core/scld2.js added. tests/fpga-scld2m.mjs runs both and compares RAM results, video memory and palette.
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMachine } from '../../../core/machine.js';
import { createMapper } from '../../../core/mapper.js';
import { createDoors } from '../../../core/doors.js';
import { createCommandHardware } from '../../../core/command-hw.js';
import { createHardwarePorts } from '../../../core/hwregs.js';
import { createDmaPart } from '../../../core/dma.js';
import { createScld2, VID } from '../../../core/scld2.js';
import { builder, REG, QCODE } from '../scld2/engine-seq.mjs';
import { c2Script } from '../scld2/c2-script.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const ORG = 0x8000, TABLE = 0xC000, RESULTS = 0xF000, DONE = 0xFFF0, DMA_SRC = 0xA000, DMA_DST = 0xB000, DMA_LEN = 1000, DMA_GOES = 12;

// op codes of the table
const W = 1, R = 2, WAIT = 3, DELAY = 4, JUMP = 5, POKE = 6, PEEK = 7, DROP = 8, GOREAD = 9, END = 0;
const SOURCE = `
        org ${ORG}
        di
        ld hl,${TABLE}
        ld de,${RESULTS}
next:   ld a,(hl)
        inc hl
        or a
        jp z,done
        dec a
        jr z,opw
        dec a
        jr z,opr
        dec a
        jr z,opwait
        dec a
        jr z,opdelay
        dec a
        jr z,opjump
        dec a
        jr z,oppoke
        dec a
        jr z,oppeek
        dec a
        jr z,opdrop
opgo:   ld c,(hl)               ; start the DMA (\$F1 = 1) and read (addr) with the very next instruction
        inc hl
        ld b,(hl)
        inc hl
        ld a,\$F1
        out (\$27),a
        ld a,1
        out (\$2F),a
        ld a,(bc)
        ld (de),a
        inc de
        jr next
opdrop: ld a,(hl)
        inc hl
        out (\$27),a
        in a,(\$2F)
        jr next
opw:    ld a,(hl)
        inc hl
        out (\$27),a
        ld a,(hl)
        inc hl
        out (\$2F),a
        jr next
opr:    ld a,(hl)
        inc hl
        out (\$27),a
        in a,(\$2F)
        ld (de),a
        inc de
        jr next
opwait: ld a,\$52
        out (\$27),a
busy:   in a,(\$2F)
        and \$80
        jr nz,busy
        jr next
opdelay: ld b,(hl)
        inc hl
dl:     djnz dl
        jr next
opjump: ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a
        jp (hl)
oppoke: ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        inc hl
        ld (bc),a
        jr next
oppeek: ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(bc)
        ld (de),a
        inc de
        jr next
done:   ld a,\$A5
        ld (${DONE}),a
stop:   jr stop
`.replaceAll('\\$', '$');
let interp = null;
function interpreter() {
  if (interp) return interp;
  const dir = ROOT + 'out/fpga/scld2m/'; mkdirSync(dir, { recursive: true });
  const base = dir + 'interp-' + process.pid;
  writeFileSync(base + '.asm', SOURCE);
  execFileSync('sjasmplus', ['--nologo', '--msg=war', '--raw=' + base + '.bin', base + '.asm']);
  return (interp = new Uint8Array(readFileSync(base + '.bin')));
}

// ---- the programs: a list of table entries
function list() {
  const t = [];
  const L = {
    t,
    w: (r, v) => { t.push(W, r, v & 255); },
    r: (r) => { t.push(R, r); },
    drop: (r) => { t.push(DROP, r); },
    wait: () => { t.push(WAIT); },
    delay: (n) => { t.push(DELAY, n & 255); },
    jump: (a) => { t.push(JUMP, a & 255, a >> 8); },
    poke: (a, v) => { t.push(POKE, a & 255, a >> 8, v & 255); },
    peek: (a) => { t.push(PEEK, a & 255, a >> 8); },
    goRead: (a) => { t.push(GOREAD, a & 255, a >> 8); },
    // the builder's accesses (engine-seq.mjs): a command waits until the engine is free (unless noWait), a mode write waits for the record clear (SC5); reads of $52 are not kept (they hold the busy bit: SC4)
    items: (items, { noWait = false } = {}) => {
      for (const it of items) {
        if (it.op === 'W') { L.w(it.reg, it.val); if (it.reg === VID.mode) L.delay(60); if (it.reg === VID.command && !noWait) L.wait(); }
        else if (it.reg === VID.command) L.drop(it.reg); else L.r(it.reg);
      }
    },
  };
  return L;
}
const boxParams = (x, y, w, h, p15 = 0) => { const p = new Array(16).fill(0), w16 = (at, v) => { p[at] = v & 255; p[at + 1] = v >> 8; }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); p[15] = p15; return p; };
const box = (L, ...a) => { L.w(VID.pindex, 0); for (const v of boxParams(...a)) L.w(VID.pdata, v); L.w(VID.command, 4); };

// join: the C2 script (every kind of command, mode changes, palette), then the CPU's own access to video memory through slot 5 ($48 = 2), register reads at the gateway, and a window record read right after a command (the wait)
function joinProgram() {
  const L = list();
  L.items(c2Script().items);
  for (const r of [VID.version, VID.mode, 0x7F, VID.banks, VID.ramBanks, VID.windowBase]) L.r(r);
  L.r(0x04);
  L.w(VID.mode, 4); L.delay(60);
  // video memory through slot 5: register $15 = $E0 shows bank $48; bytes written and read back
  L.w(VID.windowBase, 2); L.w(0x15, 0xE0);
  for (const [a, v] of [[0xA000, 0x12], [0xA001, 0x34], [0xB234, 0x56], [0xBFFF, 0x78]]) L.poke(a, v);
  for (const a of [0xA000, 0xA001, 0xB234, 0xBFFF, 0xA002]) L.peek(a);
  L.w(VID.windowBase, 0); L.peek(0xA000); L.peek(0xB234);
  L.w(0x15, 0xFF); L.peek(0xA000);
  // the wait (F-153): window record byte 0 written, a long box started, $55 read at once (the CPU is held until the engine is free; a byte taken early is the version read before)
  L.w(VID.window, 0); L.w(VID.rindex, 0); L.w(VID.rdata, 0x5A); L.w(VID.rindex, 0);
  L.r(VID.version); box(L, 0, 0, 512, 192); L.r(VID.rdata); L.wait();
  return L.t;
}
// door: a palette entry set, then the start-up door (JP $0D31, NEW): the palette is the reset one again
function doorProgram() {
  const L = list();
  L.w(VID.entry, 5); for (const v of [1, 2, 3]) L.w(VID.colour, v);
  L.w(VID.windowBase, 3); L.jump(0x0D31);
  return L.t;
}
// DMA (F-154): mode M; DMA_GOES times (a box over the whole picture started, when the engine works, then a DMA of DMA_LEN bytes from $A000 to added memory), then DMAs back to $B000 (stock RAM above $8000, in the SDRAM: below it the target is display RAM, whose paced bytes never give up a read)
const le3 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
function dmaProgram({ mode, engine }) {
  const L = list();
  L.w(VID.mode, mode); L.delay(60);
  const go = (sp, src, tp, tgt, len) => { L.w(0xF2, 0); for (const b of [sp, ...le3(src), tp, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b); L.w(0xF1, 1); L.r(0xF1); };
  for (let k = 0; k < DMA_GOES; k++) {
    if (engine) { L.wait(); box(L, 0, 0, mode >= 3 ? 512 : 256, 192, k & 1); }
    go(0, DMA_SRC + k, 1, 1100 * k, DMA_LEN);
  }
  for (let k = 0; k < 3; k++) go(1, 1100 * k * 4, 0, DMA_DST + DMA_LEN * k, DMA_LEN);
  L.wait();
  return L.t;
}
// short goes (mid review finding 1): mode M (1-4), goes of 16, 40 and 128 bytes from $A000 to stock RAM at $D000, at places swept over the picture (a delay before each), the last target byte read by the instruction
// after the go. A CPU that runs on before the movers have finished reads the byte the target held before (another source offset's).
export const SHORT_SIZES = [16, 40, 128], SHORT_GOES = 24;
function shortProgram(mode) {
  const L = list();
  L.w(VID.mode, mode); L.delay(60);
  let k = 0;
  for (const len of SHORT_SIZES) for (let i = 0; i < SHORT_GOES; i++, k++) {
    const tgt = 0xD000 + (k % 16) * 256, src = DMA_SRC + ((k * 7) % 64);
    L.w(0xF2, 0); for (const b of [0, ...le3(src), 0, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b);
    L.delay((k * 37) % 251 + 1);
    L.goRead(tgt + len - 1);
  }
  L.wait();
  return L.t;
}
// mid review finding 2: mode 4, goes of 4,096 bytes from SDRAM ($A000) into display RAM at $6000: the movers' reads give way to the display, so no line is late
function lateProgram() {
  const L = list();
  L.w(VID.mode, 4); L.delay(60);
  for (let k = 0; k < 12; k++) { L.w(0xF2, 0); for (const b of [0, ...le3(DMA_SRC + k), 0, ...le3(0x6000), ...le3(4096), 0]) L.w(0xF3, b); L.delay((k * 61) % 251 + 1); L.goRead(0x6000 + 4095); L.peek(0x6000 + (k * 341)); }
  L.wait();
  return L.t;
}
// speed (F-155): the same commands (boxes, a copy, letters, the two asks), one at a time, the CPU polling $52; $08 = setting (2 = 4x, 1 = 2x, 0 = 1x); mode 1 or 0
function speedProgram({ mode, setting }) {
  const L = list();
  const b = builder();
  L.w(0x08, setting);
  if (mode) { b.setMode(mode); }
  b.selWin(0);
  const pats = (i) => Array.from({ length: 8 }, (_, j) => (i * 29 + j * 71 + 3) & 255);
  for (let i = 0; i < 4; i++) { b.params(16, [...pats(i), 2 + i, 2, 5, 2, i & 2]); b.command(10, {}); }
  const boxB = (x, y, w, h, p15) => { b.params(0, boxParams(x, y, w, h, p15)); b.command(4, {}); };
  boxB(0, 8, 96, 40, 1); boxB(40, 20, 100, 30, 0); boxB(0, 0, 256, 192, 0);
  { const p = boxParams(0, 8, 100, 24); p[8] = 100; p[10] = 60; b.params(0, p); b.command(5, {}); }
  for (const [c, x, y] of [[13, 3, 2], [12, 9, 9]]) { b.params(0, [x, 0, y, 0]); b.command(QCODE[c], {}); b.W(REG.aindex, 0); for (let i = 0; i < 8; i++) b.R(REG.adata); }
  // in mode 0 the status after each command is kept too (refused, never busy: the same in JS), so the results show what became of it
  if (mode) L.items(b.items);
  else for (const it of b.items) { L.items([it]); if (it.op === 'W' && it.reg === VID.command) L.r(VID.command); }
  return L.t;
}

export const SC4_PROGRAMS = {
  join: joinProgram, door: doorProgram,
  'dma-a': () => dmaProgram({ mode: 4, engine: true }), 'dma-b': () => dmaProgram({ mode: 2, engine: true }), 'dma-b0': () => dmaProgram({ mode: 2, engine: false }),
  'dma-c': () => dmaProgram({ mode: 0, engine: true }), 'dma-c0': () => dmaProgram({ mode: 0, engine: false }),
  'short-1': () => shortProgram(1), 'short-2': () => shortProgram(2), 'short-3': () => shortProgram(3), 'short-4': () => shortProgram(4), 'late-4': lateProgram,
  'speed-1': () => speedProgram({ mode: 1, setting: 0 }), 'speed-2': () => speedProgram({ mode: 0, setting: 1 }), 'speed-4': () => speedProgram({ mode: 0, setting: 2 }), 'speed-m1': () => speedProgram({ mode: 1, setting: 2 }),
};
export const pattern = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11 + (i >> 8) * 5) & 255);

// Puts a program into a machine: the interpreter, its table, the DMA's source, and the start state (the CPU at $8000, interrupts off).
export function loadProgram(m, name, setState) {
  const table = SC4_PROGRAMS[name]();
  if (table.length >= RESULTS - TABLE) throw new Error('sc4-' + name + ': the table is ' + table.length + ' bytes, over ' + (RESULTS - TABLE));
  m.memory.ram.set(interpreter(), ORG); m.memory.ram.set(table, TABLE); m.memory.ram[TABLE + table.length] = END;
  m.memory.ram.set(pattern(DMA_LEN + 64), DMA_SRC);
  setState(m, { pc: ORG, sp: 0xFF00, im: 1 });
  return m;
}
// ---- C5: the demos themselves. Their code blocks are taken from their tapes and put where the tape would (LOAD "" CODE: $8000), with CHARS set and a return address into a stop; the SPACE presses of the
// program's pauses are the scenario's inputs, the same frames on the bench and in the reference.
export const DEMO_KEYS = { connect: [45], colours: [100, 160, 220] };           // the frames at which SPACE goes down (held 4 frames)
export const DEMO_FRAMES = { connect: 200, colours: 240 };
export function demoCode(name) {
  const tap = new Uint8Array(readFileSync(ROOT + 'demos/scld2-' + name + '.tap'));
  const blocks = []; for (let i = 0; i < tap.length;) { const n = tap[i] | (tap[i + 1] << 8); blocks.push(tap.subarray(i + 2, i + 2 + n)); i += 2 + n; }
  return blocks[3].subarray(1, blocks[3].length - 1);                            // header, BASIC, header, code: without the flag and the checksum
}
export const spaceAt = (name, frame) => {
  for (const at of DEMO_KEYS[name]) { if (frame === at) return [0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x1E]; if (frame === at + 4) return new Array(8).fill(0x1F); }
  return null;
};
export function loadDemo(m, name, setState) {
  const STOP = 0xFE00, SP = 0xFEFE;
  m.memory.ram.set(demoCode(name), 0x8000);
  m.memory.ram.set([0x18, 0xFE], STOP); m.memory.ram.set([STOP & 255, STOP >> 8], SP);
  m.memory.ram.set([0x00, 0x3C], 0x5C36);                                        // CHARS
  setState(m, { pc: 0x8000, sp: SP, im: 1, iy: 0x5C3A, iff1: 1, iff2: 1 });                   // interrupts on, as USR finds them (the colours demo HALTs)
  return m;
}
export function sc4Setup(name, H) {
  const { f9Machine, setState, counted } = H, m = counted(f9Machine('classic-f9', {}));
  return name.startsWith('sc4-demo-') ? loadDemo(m, name.slice(9), setState) : loadProgram(m, name.slice(4), setState);
}

// The JS reference: the F9 fit's register parts with the SCLD 2 among them, in fitNewParts' order.
export function scld2Machine() {
  const rom = (n) => new Uint8Array(readFileSync(ROOT + 'roms/' + n)), banks = rom('commands.bin');
  let added = null;
  const video = (scld) => {
    let ports = null;
    const v = createScld2(scld);
    const mapper = createMapper({ banks: 224, video: v, systemBanks: 1, commandRom: banks });
    const doors = createDoors({ mapper, startup: () => ports.reset() });
    const commands = createCommandHardware({ mapper, doors });
    const dma = createDmaPart({ scld, mapper, video: null });
    ports = createHardwarePorts([mapper, v, commands, dma]);
    added = { memory: mapper, video: v, commands, doors, ports, dma };
    extra.push(mapper, commands, ports, doors);
    return scld;
  };
  const extra = [];
  const m = createMachine({ homeRom: rom('ts2068-0.rom'), exRom: rom('ts2068-1.rom'), extra, video });
  m.added = added;
  return m;
}
