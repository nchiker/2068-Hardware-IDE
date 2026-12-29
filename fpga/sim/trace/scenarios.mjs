// The three scenarios (F3_BRIEF.md 6): how the JS machine is set up before it is traced. Stock machine only: speed 1, contention
// 'measured', irqHold 32, no extra devices.
"use strict";
import { readFileSync, existsSync } from 'node:fs';
import { createMachine } from '../../../core/machine.js';
import { homeRom, exRom } from '../../../tests/lib.mjs';
import { PROGRAMS } from '../../../tests/programs/manifest.mjs';
import { loadProgram } from '../../../tests/programs/files.mjs';
import { MATRIX_KEY } from '../../../app/pc-keyboard.js';
import { machine as f8Fit, commandRom as f8CommandRom } from '../../../tests/fpga-f8-fit.mjs';
import { keysFor } from '../../../tests/rom-compare/keymap.mjs';
import { machine as f9Fit } from '../../../tests/fpga-f9-fit.mjs';
import { f9Setup } from './scenarios-f9.mjs';
import { f10Setup, f10TapeBoundary } from './scenarios-f10.mjs';
import { storeMixSetup, storeRegsSetup, storeLoadSetup, storeSaveSetup, storeRamSetup, netSceneSetup } from './scenarios-store.mjs';
import { sc4Setup, spaceAt, DEMO_KEYS, R4_EVENTS } from './scenarios-scld2.mjs';
import { cartSetup } from './scenarios-cart.mjs';

export const SCENARIO_NAMES = ['boot', 'int-mix', 'dd13', 'bitk1', 'bitk5', 'paging', 'modes', 'raster', 'contend', 'intoff', 'keys', 'ay', 'boot-leap', 'gw-regs', 'gw-mouse', 'gw-mouse-stock', 'gw-limit', 'gw-store', 'gw-store-w', 'gw-io', 'gw-im2', 'gw-im2-off', 'gw-ret', 'gw-ret3', 'gw-home', 'gw-leave', 'gw-leave31', 'gw-ret6', 'gw-ret-f4', 'gw-tape', 'gw-tape-b', 'gw-tape-f4', 'gw-tape-ff', 'gw-store-f4', 'gw-boot-fill'];

// A board with command banks has the storage registers even with no storage program loaded (STORAGE_BRIEF.md 4): through the pair $C1 reads $02 ("error") and $C3 reads 1, on purpose. The lab's fit has no storage
// part and answers 0, so the fit of every scene here answers as the board does (STORAGE_REDESIGN.md 3.1).
const absentStorage = (m) => {
  const cb = m.bus.cpuBus, out = cb.out, read = cb.in; let sel = 0;
  cb.out = (port, v) => { if ((port & 255) === 0x27) sel = v; return out(port, v); };
  cb.in = (port) => { const v = read(port); return (port & 255) !== 0x2F ? v : sel === 0xC1 ? 0x02 : sel === 0xC3 ? 0x01 : v; };
  return m;
};
const f8Machine = (...a) => absentStorage(f8Fit(...a)), f9Machine = (...a) => absentStorage(f9Fit(...a));

const FIELDS = ['a', 'f', 'b', 'c', 'd', 'e', 'h', 'l', 'af_', 'bc_', 'de_', 'hl_', 'ix', 'iy', 'sp', 'pc', 'wz', 'i', 'r', 'iff1', 'iff2', 'im', 'halted', 'ei', 'p', 'q', 'prefix'];
// every register 0, then the ones given
function setState(m, given) {
  const s = m.cpu.state;
  for (const f of FIELDS) s[f] = 0;
  Object.assign(s, given);
}
const poke = (m, at, bytes) => { m.memory.ram.set(bytes, at); };
const hex = (text) => text.trim().split(/\s+/).map((x) => parseInt(x, 16));

export const INT_MIX_LOOP = hex('FB 00 7E 34 21 00 80 E5 E3 E1 DD 34 05 DB FE E6 07 D3 FE 21 00 40 32 00 80 ED 5B 00 80 3A 20 80 3C 32 20 80 E6 07 47 04 10 FE 3A 10 80 E6 03 20 01 76 C3 01 60');
export const INT_MIX_ISR = hex('F5 3A 10 80 3C 32 10 80 F1 FB ED 4D');
export const DD13_CODE = hex('11 34 12 01 78 56 DD 13 00 18 FD');
// bitk1: LD HL,(07FF) sets WZ to 0800 on the JS core (T80 differs: K1), then BIT 0,(HL) copies bits 3 and 5 of WZ high into F: the stop of K1.
export const BITK1_CODE = hex('2A FF 07 CB 46 18 FE');
// bitk5: LD A,(8000) leaves WZ 8001; EI; HALT; the interrupt (IM 2, vector A800) enters a handler that starts with BIT 0,(HL) while the JS WZ is A800 (K5 carry, then the stop of K5).
export const BITK5_CODE = hex('3A 00 80 FB 76 18 FD');
export const BITK5_ISR = hex('CB 46 FB ED 4D');

// What the writer needs besides the machine (F4 brief 6.2): fresh = the scenario starts from createMachine (the HDL starts from reset, no INT in frame 0);
// inputs(frame, m) = the key and stick events to apply right after the step that ended frame number `frame` (0 = before the first step), as [{ kind: 'keys' | 'sticks', data }].
export const scenarioInfo = (name) => ({ fresh: true, inputs: null, ...(INFO[name.split('@')[0]] ?? {}) });      // 'name@N': the scenario with the CPU ceiling at Nx (F10: 2 or 4)
const INFO = {};
export const registerScenario = (name, info) => { INFO[name] = info; };
registerScenario('f10-tape', { boundary: f10TapeBoundary() });
registerScenario('sc4-r4-basic', { fresh: false, irq: false, inputs: (frame) => (R4_EVENTS.has(frame) ? [{ kind: 'keys', data: R4_EVENTS.get(frame) }] : []) });
for (const d of Object.keys(DEMO_KEYS)) registerScenario('sc4-demo-' + d, { fresh: false, irq: false, inputs: (frame) => { const data = spaceAt(d, frame); return data ? [{ kind: 'keys', data }] : []; } });
for (const k of [0, 1, 2, 3]) registerScenario('f10-tape-lo' + k, { boundary: f10TapeBoundary(k * 1500, true) });      // I2 (end review)

// The machine counts what the trace header needs and the core keeps private (taken from outside core/): the frames since creation (FLASH phase), the AY register select.
function counted(m) {
  const counts = { frames: 0, aySel: 0 };
  const nextFrame = m.video.nextFrame, portWrite = m.sound.portWrite;
  m.video.nextFrame = (tick) => { counts.frames++; return nextFrame(tick); };
  m.sound.portWrite = (port, value, tick) => { if ((port & 255) === 0xF5) counts.aySel = value; return portWrite(port, value, tick); };
  m.counts = counts;
  return m;
}

// Returns a fresh machine, set up. The ROM bytes are the stock ROMs of tests/lib.mjs.
export function createScenario(name) {
  const [base, at] = name.split('@');
  const m = setUp(base);
  if (at !== undefined) m.setSpeed(+at);      // F10: the same program, the CPU ceiling (and $08) at Nx from the first instruction
  return m.counts ? m : counted(m);
}
function setUp(name) {
  // contend: the interrupt request stays up for 60,000 T (not 32) so that an EI late in a frame is acknowledged inside the lines where the contention is (the HDL replays the INT rows, F-29 is for part 4)
  const m = createMachine({ homeRom, exRom, ...(name === 'contend' ? { irqHold: CONTEND_IRQ_HOLD } : {}) });
  if (name === 'gw-mouse-stock') return gwMouseProgram(m);      // the stock machine: the ports read $FF
  if (name === 'gw-regs-stock') return gwRegsProgram(m);      // the same program on the stock machine (no banks fitted: nothing of F8 answers)
  if (name.startsWith('f9-door:')) return gwDoorSetup(name.slice(8), true);      // F9 end review: the typed words on the F9 fit (F10 part 1)
  if (name.startsWith('f9-tap:')) return f9TapSetup(name.slice(7));
  if (name.startsWith('cart-')) return cartSetup(name, m, { Z, cat, poke, setState });      // F-223: a cartridge inserted (scenarios-cart.mjs)
  if (name.startsWith('sc4-')) return sc4Setup(name, { f9Machine, setState, counted });
  if (name.startsWith('f10-')) return f10Setup(name, { f9Machine, Z, assemble, poke, setState, counted });
  if (name.startsWith('f9-')) return f9Setup(name, { f9Machine, Z, assemble, poke, setState, counted, gwIoForms });
  if (name.startsWith('gw-')) return gwSetup(name);      // F8 (fpga/F8_BRIEF.md 2.1): the machine is the F8 fit, not the stock machine
  if (name === 'boot') return m;
  if (name === 'boot-leap') {            // F7: the lab's leap-v2 ROM choice (roms/leap-0.rom, leap-1.rom: what the app loads for 'leap-v2'), boot from reset
    const rom = (n) => new Uint8Array(readFileSync(new URL('../../../roms/' + n, import.meta.url)));
    return createMachine({ homeRom: rom('leap-0.rom'), exRom: rom('leap-1.rom') });
  }
  if (name === 'int-mix') {
    poke(m, 0x6000, INT_MIX_LOOP);
    poke(m, 0x90FF, [0x00]); poke(m, 0x9100, [0x92]);                // the IM 2 vector for the bus value FF
    poke(m, 0x9200, INT_MIX_ISR);
    setState(m, { pc: 0x6000, sp: 0xFF00, im: 2, i: 0x90, ix: 0x8000, iy: 0x5C3A, h: 0x40 });
    return m;
  }
  if (name === 'dd13') {
    poke(m, 0x8000, DD13_CODE);
    setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
    return m;
  }
  if (name === 'bitk1') {
    poke(m, 0x8000, BITK1_CODE);
    setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
    return m;
  }
  if (name === 'bitk5') {
    poke(m, 0x8000, BITK5_CODE);
    poke(m, 0x90FF, [0x00]); poke(m, 0x9100, [0xA8]);
    poke(m, 0xA800, BITK5_ISR);
    setState(m, { pc: 0x8000, sp: 0xFF00, im: 2, i: 0x90 });
    return m;
  }
  if (name === 'store-mix') return storeMixSetup({ f9Machine, poke, setState, counted });
  if (name === 'store-regs') return storeRegsSetup({ f9Machine, poke, setState, counted });
  if (name === 'store-load') return storeLoadSetup({ f9Machine, poke, setState, counted, assemble, Z });
  if (name === 'store-save') return storeSaveSetup({ f9Machine, poke, setState, counted, assemble, Z });
  if (name === 'store-ram') return storeRamSetup({ f9Machine, poke, setState, counted, assemble, Z });
  if (name === 'net-scene') return netSceneSetup({ f9Machine, poke, setState, counted, assemble, Z });
  if (name === 'paging') return pagingSetup(m);
  if (name === 'modes') return modesSetup(m);
  if (name === 'raster') return rasterSetup(m);
  if (name === 'contend') return contendSetup(m);
  if (name === 'intoff') return intoffSetup(m);
  if (name === 'keys') return keysSetup(m);
  if (name === 'ay') return aySetup(m);
  if (name.startsWith('prog:')) return progSetup(name.slice(5));
  throw new Error('unknown scenario ' + name + ' (' + SCENARIO_NAMES.join(', ') + ')');
}

// ---- a tiny assembler for the scenario programs written below (only the instructions they use) ----
const lo = (n) => n & 255, hi = (n) => (n >> 8) & 255;
export const Z = {
  di: [0xF3], ei: [0xFB], halt: [0x76], nop: [0x00], xorA: [0xAF], ldir: [0xED, 0xB0],
  ldA: (n) => [0x3E, n], ldHL: (nn) => [0x21, lo(nn), hi(nn)], ldDE: (nn) => [0x11, lo(nn), hi(nn)], ldBC: (nn) => [0x01, lo(nn), hi(nn)], ldSP: (nn) => [0x31, lo(nn), hi(nn)],
  ldBn: (n) => [0x06, n], ldCn: (n) => [0x0E, n],
  outNA: (n) => [0xD3, n], inAN: (n) => [0xDB, n], ldNNA: (nn) => [0x32, lo(nn), hi(nn)], ldANN: (nn) => [0x3A, lo(nn), hi(nn)],
  jp: (nn) => [0xC3, lo(nn), hi(nn)], call: (nn) => [0xCD, lo(nn), hi(nn)], jrSelf: [0x18, 0xFE],
  ldAC: [0x79], ldAH: [0x7C], ldAL: [0x7D], ldHA: [0x67], ldLA: [0x6F], ldAmHL: [0x7E], ldmHLA: [0x77], incHL: [0x23], incL: [0x2C], incH: [0x24], incC: [0x0C], incA: [0x3C],
  andN: (n) => [0xE6, n], orN: (n) => [0xF6, n], xorN: (n) => [0xEE, n], cpN: (n) => [0xFE, n], addAN: (n) => [0xC6, n], subN: (n) => [0xD6, n], ldHn: (n) => [0x26, n], ldLn: (n) => [0x2E, n],
  ldIA: [0xED, 0x47], im2: [0xED, 0x5E], im1: [0xED, 0x56], reti: [0xED, 0x4D], addHLDE: [0x19],
};
const cat = (...parts) => parts.flat();
// A program with labels: items are byte arrays, 'name:' strings (a label) and { jr: 'cc', to: 'name' } / { djnz: 'name' } / { jp: 'name' } / { jpcc: 'cc', to } / { word: 'name' } (relative or absolute jumps). cc: '', 'z', 'nz', 'c', 'nc'.
const JR_OP = { '': 0x18, nz: 0x20, z: 0x28, nc: 0x30, c: 0x38 }, JP_OP = { nz: 0xC2, z: 0xCA, nc: 0xD2, c: 0xDA };
export function assemble(base, items) {
  const size = (it) => (typeof it === 'string' ? 0 : Array.isArray(it) ? it.length : it.jp !== undefined || it.jpcc !== undefined || it.word !== undefined ? (it.word !== undefined ? 2 : 3) : 2);
  const labels = {}; let at = base;
  for (const it of items) { if (typeof it === 'string') labels[it.replace(/:$/, '')] = at; else at += size(it); }
  const out = []; at = base;
  for (const it of items) {
    if (typeof it === 'string') continue;
    if (Array.isArray(it)) out.push(...it);
    else if (it.jr !== undefined || it.djnz !== undefined) {
      const to = labels[it.to ?? it.djnz]; if (to === undefined) throw new Error('no label ' + (it.to ?? it.djnz));
      const d = to - (at + 2); if (d < -128 || d > 127) throw new Error('jump too far to ' + (it.to ?? it.djnz));
      out.push(it.djnz !== undefined ? 0x10 : JR_OP[it.jr], d & 255);
    } else if (it.jp !== undefined) { const to = labels[it.jp]; out.push(0xC3, lo(to), hi(to)); }
    else if (it.jpcc !== undefined) { const to = labels[it.to]; out.push(JP_OP[it.jpcc], lo(to), hi(to)); }
    else if (it.word !== undefined) { const to = labels[it.word]; out.push(lo(to), hi(to)); }
    at += size(it);
  }
  return { bytes: out, labels };
}

// ---- paging (F4_BRIEF.md 6.5): every chunk 0-7 paged to the EXROM and to the DOCK, a read of 8 bytes and a write attempt, IN of $F4 and $FF after each change ----
// 16 tests (chunk c = 0..7, EXROM then DOCK). Each runs from a block of code that is not in the chunk it pages: chunk 7 ($E000 up) normally, chunk 6 ($C000 up) for
// chunk 7. Its results (16 bytes) are stored outside that chunk too: $9000 up (chunk 4), or $A000 up (chunk 5) while chunk 4 is paged. Interrupts are off, no stack.
//   LD A,mode<<7 ; OUT ($FF),A          the EXROM bit (screen mode 0, interrupts enabled but the CPU has DI)
//   LD A,1<<c ; OUT ($F4),A             chunk c shows the EXROM or the DOCK
//   IN A,($F4) ; LD (res),A ; IN A,($FF) ; LD (res+1),A
//   LD HL,base ; LD DE,res+2 ; LD BC,8 ; LDIR          the first 8 bytes of the chunk, read through the page
//   LD A,$5A ; LD (base),A ; LD A,(base) ; LD (res+10),A   a write attempt, read back while paged
//   XOR A ; OUT ($F4),A ; LD A,(base) ; LD (res+11),A       paged out again: what is really under the page (RAM keeps its own byte, nothing got the $5A)
//   IN A,($F4) ; LD (res+12),A ; IN A,($FF) ; LD (res+13),A
export const PAGING = { tests: 16, resBytes: 16, resAt: (i) => (i >> 1 === 4 ? 0xA100 : 0x9100) + 16 * i, codeAt: (i) => (i >> 1 === 7 ? 0xC100 : 0xE100) + 0x50 * i, under: (c) => 0xC0 | c, base: (c) => c * 0x2000 };
function pagingSetup(m) {
  const blocks = [], BLOCK = 0x50;
  for (let i = 0; i < PAGING.tests; i++) {
    const c = i >> 1, mode = (i & 1) === 0 ? 1 : 0, base = PAGING.base(c), res = PAGING.resAt(i);
    const at = PAGING.codeAt(i), next = PAGING.codeAt(i + 1);
    const code = cat(Z.ldA(mode << 7), Z.outNA(0xFF), Z.ldA(1 << c), Z.outNA(0xF4), Z.inAN(0xF4), Z.ldNNA(res), Z.inAN(0xFF), Z.ldNNA(res + 1),
      Z.ldHL(base), Z.ldDE(res + 2), Z.ldBC(8), Z.ldir, Z.ldA(0x5A), Z.ldNNA(base), Z.ldANN(base), Z.ldNNA(res + 10),
      Z.xorA, Z.outNA(0xF4), Z.ldANN(base), Z.ldNNA(res + 11), Z.inAN(0xF4), Z.ldNNA(res + 12), Z.inAN(0xFF), Z.ldNNA(res + 13), Z.xorA, Z.outNA(0xFF),
      i + 1 < PAGING.tests ? Z.jp(next) : Z.jrSelf);
    if (code.length > BLOCK) throw new Error('paging block ' + i + ' is ' + code.length + ' bytes');
    blocks.push([at, code]);
  }
  for (const [at, code] of blocks) poke(m, at, code);
  for (let c = 2; c < 8; c++) poke(m, PAGING.base(c), [PAGING.under(c)]);        // what is under a paged RAM chunk, to see that no write reached it
  setState(m, { pc: PAGING.codeAt(0), sp: 0xFF00, im: 1 });
  return m;
}
// The results of the paging program in the RAM the JS machine left: [] when all is as expected, else what is not (the scenario checks itself).
export function pagingProblems(ram) {            // ram: the 64K as the CPU sees it (bytes \$4000 up are used), e.g. m.memory.ram or a .ramend body at offset \$4000
  const bad = [];
  for (let i = 0; i < PAGING.tests; i++) {
    const c = i >> 1, exrom = (i & 1) === 0, r = Array.from(ram.subarray(PAGING.resAt(i), PAGING.resAt(i) + 16)), name = 'chunk ' + c + (exrom ? ' EXROM' : ' DOCK');
    const first = exrom ? Array.from(exRom.subarray(0, 8)) : new Array(8).fill(0xFF);
    if (exrom && first.slice(0, 4).join() !== [0xF3, 0x18, 0x46, 0xFF].join()) bad.push('the EXROM image does not start F3 18 46 FF');
    if (r[0] !== (1 << c) || r[12] !== 0) bad.push(name + ': IN $F4 gave ' + r[0] + ' paged and ' + r[12] + ' after');
    if (r[1] !== (exrom ? 0x80 : 0) || r[13] !== r[1]) bad.push(name + ': IN $FF gave ' + r[1] + ' paged and ' + r[13] + ' after (it keeps its value)');
    if (r.slice(2, 10).join() !== first.join()) bad.push(name + ': the 8 bytes read were ' + r.slice(2, 10).map((v) => v.toString(16)).join(' '));
    if (r[10] !== first[0]) bad.push(name + ': the write attempt changed the page (read back ' + r[10].toString(16) + ')');
    const under = c < 2 ? Array.from(homeRom.subarray(c * 0x2000, c * 0x2000 + 1))[0] : PAGING.under(c);
    if (r[11] !== under) bad.push(name + ': under the page ' + r[11].toString(16) + ', expected ' + under.toString(16) + ' (a write reached it)');
  }
  return bad;
}

// IM 2 as int-mix has it: the vector for the bus value $FF is at $90FF (I = $90), the handler at $9200 is EI, RETI.
function im2Setup(m) {
  poke(m, 0x90FF, [0x00]); poke(m, 0x9100, [0x92]); poke(m, 0x9200, [0xFB, 0xED, 0x4D]);
}
// ---- modes (F4_BRIEF.md 6.5): both display files patterned (every attribute value, FLASH and BRIGHT included; the bitmaps differ between files), then OUT ($FF) with mode
// 0 to 7 for 2 frames each (ink, bits 5-3, 0 to 7 over the 64-column modes), then mode 0 for frames 16 and 17, where FLASH has swapped (frame count bit 4). The
// display RAM is filled here before the first row (the program is only the loop). The table at $9300 holds the value for frame f+1 at entry f.
//   LD HL,$9300 ; EI
//   loop: HALT ; LD A,(HL) ; OUT ($FF),A ; INC HL ; JR loop     (after the frame's interrupt: the write is a few T into the top border)
export const modeOfFrame = (f) => (f < 16 ? f >> 1 : 0);
export const ffOfFrame = (f) => modeOfFrame(f) | ((f & 7) << 3);
function modesSetup(m) {
  const ram = m.memory.ram;
  for (let i = 0; i < 0x1800; i++) { ram[0x4000 + i] = (i * 7 + (i >> 8) * 13 + 5) & 255; ram[0x6000 + i] = ((i * 5 + (i >> 5) * 3) ^ 0xA5) & 255; }
  for (let i = 0; i < 0x300; i++) { ram[0x5800 + i] = (i * 3) & 255; ram[0x7800 + i] = ((i * 5) ^ 0x81) & 255; }          // 3 and 5 are odd: every value occurs
  for (let i = 0x1B00; i < 0x2000; i++) { ram[0x4000 + i - 0x2000 + 0x2000] = i & 255; }
  const table = []; for (let f = 1; f < 30; f++) table.push(ffOfFrame(f));
  poke(m, 0x9300, table); im2Setup(m);
  const { bytes } = assemble(0x8000, [Z.ldHL(0x9300), Z.ei, 'loop:', Z.halt, Z.ldAmHL, Z.outNA(0xFF), Z.incHL, { jr: '', to: 'loop' }]);
  poke(m, 0x8000, bytes);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 2, i: 0x90 });
  return m;
}
// ---- raster (F4_BRIEF.md 6.5): after an interrupt-synchronised start (EI, HALT), a loop of about one line (224 T) plus one T. Each pass: OUT ($FE) with the border colour counting
// up (and the MIC and speaker bits), the display cell under HL inverted (a read and a write of display RAM, HL going down one pixel line a pass, so the writes follow the beam),
// OUT ($FF) switching mode 0/1 (and 6 on every fourth pass). The pass's length drifts against the beam, and with the contention it varies: the writes land at every phase.
export const RASTER_LOOP_T = 225;
function rasterSetup(m) {
  im2Setup(m);
  const pass = [
    Z.ldAC, Z.outNA(0xFE),
    Z.ldAmHL, Z.xorN(0xFF), Z.ldmHLA,
    Z.ldAC, Z.andN(4), { jr: 'z', to: 'm01' }, Z.ldA(6), { jr: '', to: 'mo' }, 'm01:', Z.ldAC, Z.andN(1), 'mo:', Z.outNA(0xFF),
    Z.incC,
    Z.incH, Z.ldAH, Z.andN(7), { jr: 'nz', to: 'ok' }, Z.ldAL, Z.addAN(32), Z.ldLA, { jr: 'c', to: 'ok' }, Z.ldAH, Z.subN(8), Z.ldHA, 'ok:',
    Z.ldAH, Z.cpN(0x58), { jr: 'c', to: 'nw' }, Z.ldHn(0x40), 'nw:',
    Z.ldBn(RASTER_B), 'dl:', { djnz: 'dl' },
    ...Array.from({ length: RASTER_NOPS }, () => Z.nop),
    { jp: 'loop' },
  ];
  const { bytes } = assemble(0x8000, [Z.ei, Z.halt, Z.ldHL(0x4000), Z.ldBn(0), Z.ldCn(0), 'loop:', ...pass]);
  poke(m, 0x8000, bytes);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 2, i: 0x90 });
  return m;
}
const RASTER_B = 6, RASTER_NOPS = 0;

// ---- contend (F4_BRIEF.md 6.5): a loop of about 400 T that is free-running (no synchronising: the pass length drifts against the beam, so every access meets every phase of the
// pattern). Code is at $8000 (not delayed); SP = $6200 and I = $40 (the pushes, the pops and the vector read are in the delayed area). A pass has: a read and a write, INC (HL),
// PUSH/POP, EX (SP),HL, LDIR, a CALL into a copy at $6000 with NOP, LD B,n, DJNZ and JR run from the delayed area, IN and OUT with high bytes $40, $7F and $80 ($FE), an odd
// port, LD SP,HL and INC SP / DEC SP (I = $40: the IR idle cycles). The frame interrupts: frame 1 is IM 2 (vector at $40FF: the handler at $9000 switches to IM 1), frame 2 is
// IM 1 (the ROM's routine at $0038, IY = $5C3A), both taken with SP = $6200 and I = $40.
const CONTEND_IRQ_HOLD = 52000, CONTEND_EI = [7, 12];
registerScenario('contend', { irqHold: CONTEND_IRQ_HOLD });
function contendSetup(m) {
  poke(m, 0x40FF, [0x00, 0x90]);                   // the IM 2 vector (the bus value is $FF)
  poke(m, 0x9000, [0xED, 0x56, 0xED, 0x4D]);       // IM 1; RETI (no EI: the next one is IM 1)
  poke(m, 0x6040, [0xC9]);                          // RET (the CALL section: the push and the pop in the area)
  poke(m, 0x6100, [1, 2, 3, 4, 5, 6, 7, 8]);
  const sections = [
    [Z.ldANN(0x6100)], [Z.ldNNA(0x6101)], [Z.ldHL(0x6100), [0x34]],                       // LD A,($6100); LD ($6101),A; INC (HL)
    [Z.ldBC(0x1234), [0xC5, 0xC1]], [Z.ldHL(0x1234), [0xE3, 0xE3]],                            // PUSH BC; POP BC; EX (SP),HL twice (SP in the area)
    [Z.ldHL(0x6100), Z.ldDE(0x6110), Z.ldBC(3), Z.ldir],                                       // LDIR inside the area
    [[0xCD, 0x40, 0x60]],                                                                      // CALL $6040: the push and the pop in the area
    { pre: [[0x21], { word: 'back' }, [0xE5]], body: [[0xC3, 0x00, 0x60], 'back:'] },                                                             // JP $6000: the block there runs from the area (fetch right after an uncontended stretch, DJNZ, JR) and jumps back
    [Z.ldA(0x40), Z.inAN(0xFE)], [Z.ldA(0x7F), Z.inAN(0xFE)], [Z.ldA(0x80), Z.inAN(0xFE)],     // IN A,(n), high bytes $40, $7F, $80
    [Z.ldBC(0x40FE), [0xED, 0x78]], [Z.ldBC(0x7FFE), [0xED, 0x79]], [Z.ldBC(0x80FE), [0xED, 0x79]],   // IN A,(C); OUT (C),A with B = $40, $7F, $80
    [Z.ldBC(0x40FD), [0xED, 0x78]], [Z.ldBC(0x7FF5), [0xED, 0x78]], [Z.ldBC(0x80FD), [0xED, 0x78]],   // an odd port, high byte delayed and not
    [Z.ldA(0x41), Z.outNA(0xFE)], [Z.ldA(0x80), Z.outNA(0xFE)], [Z.ldA(0xC1), Z.outNA(0xFE)], [Z.ldBC(0xFFFE), [0xED, 0x79]], [Z.ldBC(0x00FE), [0xED, 0x79]],   // the ULA wait alone (the high byte outside the area)                                // OUT (n),A, high bytes $41 and $80
    [Z.ldHL(0x6200), [0xF9]], [[0x33, 0x3B]],                                                  // LD SP,HL; INC SP; DEC SP (I = $40: the IR idle cycles)
  ];
  const pass = [Z.ldSP(0x6200)];
  // each section is repeated 8 times with 0 to 7 LD A,0 (7 T each) before it: the arrival phase moves by one step each time, whatever the aligned state the last stop left
  let uniq = 0;
  const fix = (x) => (x === 'back:' ? 'back' + (uniq++) + ':' : x && x.word === 'back' ? { word: 'back' + uniq } : x);
  for (const s of sections) for (let j = 0; j < 8; j++) {
    const pre = Array.isArray(s) ? [] : s.pre, body = Array.isArray(s) ? s : s.body;       // pre: before the pad (the PUSH of the return address, which a pad after it would not move)
    pass.push(...pre.map(fix), ...Array.from({ length: j }, () => Z.ldA(0)), ...body.map(fix), Z.ldSP(0x6200));
  }
  // the end of a pass: the interrupts are off all the time, except at the end of pass CONTEND_EI[0] (frame 1, IM 2) and CONTEND_EI[1] (frame 2, IM 1), where EI; NOP lets the request
  // (up from the start of the frame) be taken at that moment, in the lines where the stops are, with SP = $6200 and I = $40: the pushes and the IM 2 vector read are in the delayed area
  const tail = [Z.ldANN(0xA000), Z.incA, Z.ldNNA(0xA000), Z.cpN(CONTEND_EI[0]), { jr: 'z', to: 'mark' }, Z.cpN(CONTEND_EI[1]), { jr: 'nz', to: 'skip' }, 'mark:', Z.ldBn(10), 'wait:', { djnz: 'wait' }, Z.ei, Z.nop, Z.di, 'skip:'];
  const { bytes } = assemble(0x8000, ['loop:', ...pass, ...tail, { jp: 'loop' }]);
  poke(m, 0x8000, bytes);
  poke(m, 0x6000, [0x00, 0x06, 0x03, 0x10, 0xFE, 0x18, 0x00, 0xC9]);   // NOP; LD B,3; DJNZ $; JR +0; RET (to the address pushed before the JP)
  setState(m, { pc: 0x8000, sp: 0x6200, im: 2, i: 0x40, iy: 0x5C3A });
  return m;
}

// ---- intoff (F4_BRIEF.md 6.5, F-29): the frame interrupt's window and its enable, from a chain of timed EIs and one frame with $FF bit 6 set. ----
// IM 2, the handler at $9200 counts at $9000 (PUSH AF; LD A,($9000); INC A; LD ($9000),A; POP AF; RETI). Frame 0 has no interrupt (the machine starts from reset): the program waits for the
// first one with a spin loop (no HALT). Then, for each case, a timed delay (DJNZ blocks and padding, uncontended code at $8000) ends with EI at video T x of the next frame, and the
// instruction after it (a NOP, or a HALT) is where the request is looked at, 8 T (a NOP) after the EI: the window is T 0-31, so the request is taken for x = 4, 16 and 23 and not
// for x = 24, 28 and 36 (the HALT of the x = 36 case then waits for the next frame's request); the x = 16 case also has a HALT, which is taken at once. Then the enable: $FF bit 6 is set
// in a frame, so the next frame starts without a request; the bit is cleared at T 10 of that frame (inside the window: no interrupt that frame); a HALT waits for the one after.
// INTOFF_ADJ fixes each delay (found by the calibration below: node fpga/sim/trace/scenarios.mjs --calibrate-intoff) so that each EI starts exactly at its T.
export const INTOFF_CASES = [{ x: 4, halt: false }, { x: 16, halt: true }, { x: 23, halt: false }, { x: 24, halt: false }, { x: 28, halt: false }, { x: 36, halt: true }];
export const INTOFF_BIT6_T = 10, INTOFF_FRAME_T = 58688;
export const INTOFF_ADJ = [-15, 0, -8, -19, 64, 60, -6];     // the last is the bit-6 case's clear at T 10
function repr(r) {                                          // r T-states as NOP (4), LD A,0 (7) and JR +0 (12): null when it cannot be done
  for (let c = 0; c * 12 <= r; c++) for (let b = 0; b * 7 + c * 12 <= r; b++) if ((r - b * 7 - c * 12) % 4 === 0) return [...Array((r - b * 7 - c * 12) / 4).fill(Z.nop), ...Array(b).fill(Z.ldA(0)), ...Array(c).fill([0x18, 0x00])];
  return null;
}
function delayItems(n) {                                    // exactly n T-states (n >= 4)
  const out = [];
  while (n > 3330 + 30) { out.push([0x06, 0x00, 0x10, 0xFE]); n -= 3330; }              // LD B,0; DJNZ $: 7 + 255 x 13 + 8
  for (let k = Math.min(255, Math.floor((n - 2) / 13)); k >= 1; k--) { const r = repr(n - (13 * k + 2)); if (r) return [...out, [0x06, k, 0x10, 0xFE], ...r]; }
  const r = repr(n); if (!r) throw new Error('no delay of ' + n + ' T'); return [...out, ...r];
}
export function intoffProgram(adj = INTOFF_ADJ) {
  const items = [Z.ei, 'spin:', Z.ldANN(0x9000), Z.cpN(1), { jr: 'nz', to: 'spin' }];
  // the first case starts right after the first interrupt (about T 3 of frame 1) and its EI is at T x of frame 2; a later one starts where the one before left (the same frame, or the next)
  const base = (i, x) => INTOFF_FRAME_T - 100 + x;                                       // a first guess; the calibration finds the rest
  INTOFF_CASES.forEach((c, i) => {
    items.push(...delayItems(Math.max(8, base(i, c.x) + adj[i])), 'ei' + i + ':', Z.ei, c.halt ? Z.halt : [...Z.nop, ...Z.di]);       // DI: a request not taken leaves interrupts enabled, and the next frame's would hit the next delay
  });
  // the enable case: after the last HALT (frame start, the handler has run): set bit 6 (the next frame starts without a request), enable, delay to T 10 of that frame, clear bit 6, wait
  items.push(Z.ldA(0x40), Z.outNA(0xFF), Z.ei, ...delayItems(Math.max(8, INTOFF_FRAME_T - 100 + INTOFF_BIT6_T + adj[6])), 'clr:', Z.xorA, Z.outNA(0xFF), 'wait:', Z.halt, { jr: '', to: 'wait' });
  return assemble(0x8000, items);
}
function intoffSetup(m) {
  poke(m, 0x9200, [0xF5, 0x3A, 0x00, 0x90, 0x3C, 0x32, 0x00, 0x90, 0xF1, 0xED, 0x4D]); poke(m, 0x90FF, [0x00]); poke(m, 0x9100, [0x92]);
  poke(m, 0x9000, [0]);
  poke(m, 0x8000, intoffProgram().bytes);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 2, i: 0x90 });
  return m;
}

// ---- keys (F4_BRIEF.md 6.5, part 5): key events at frames 1-9, and a loop that reads the keyboard all the time. Interrupts are off. A pass: IN A,(C) for every B in KEYS_B (the eight one-zero
// row bytes, the eight two-zero bytes, $00) at each low byte C in KEYS_C ($FE, $FC, $00), each result stored at $9000 + a running low byte; then OUT ($FE),A with a counter in A (border
// bits 2-0, MIC bit 3, speaker bit 4 count up, so both toggle) and OUT (C),A at $00. Frame f (1-8) presses all five keys of row f - 1 and a pattern in another row (several rows at once);
// frame 9 presses a pattern in every row. Each of the 40 keys is down in one of the frames 1-8. The matrix is 0 = down; the keyboard device ANDs the rows whose address line is low.
export const KEYS_B = [0xFE, 0xFD, 0xFB, 0xF7, 0xEF, 0xDF, 0xBF, 0x7F, 0xFC, 0xF9, 0xF3, 0xE7, 0xCF, 0x9F, 0x3F, 0x7E, 0x00], KEYS_C = [0xFE, 0xFC, 0x00];
const KEYS_PATTERN = [0x15, 0x0A, 0x1B, 0x06, 0x1D, 0x0E, 0x17, 0x11];
registerScenario('keys', { inputs: (frame) => {
  if (frame < 1 || frame > 9) return [];
  const data = new Array(8).fill(0x1F);
  if (frame <= 8) { data[frame - 1] = 0x00; data[(frame + 2) % 8] &= KEYS_PATTERN[frame - 1]; }      // a row all down, another row partly
  else for (let r = 0; r < 8; r++) data[r] = KEYS_PATTERN[r];
  return [{ kind: 'keys', data }];
} });
function keysSetup(m) {
  const pass = [];
  for (const c of KEYS_C) for (const b of KEYS_B) pass.push(Z.ldBC((b << 8) | c), [0xED, 0x78], Z.ldmHLA, [0x2C]);        // IN A,(C); LD (HL),A; INC L
  pass.push([0x14], [0x7A], Z.outNA(0xFE), Z.ldBC(0x40FC), [0xED, 0x79], Z.ldBC(0x0000), [0xED, 0x79]);                  // INC D; LD A,D; OUT ($FE),A; OUT (C),A at $40FC and $0000
  const { bytes } = assemble(0x8000, [Z.ldHL(0x9000), Z.ldDE(0), 'loop:', ...pass, { jp: 'loop' }]);
  poke(m, 0x8000, bytes);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// ---- ay (F4_BRIEF.md 6.5, part 6): the AY port pair. Interrupts off, a loop. A pass: for each value in AY_VALUES ($00, $FF, $55, $AA): for each select 0-15: OUT ($F5),sel; OUT ($F6),value; IN A,($F6) (stored
// at $9000 + a running low byte); then for each select 0-15 a read-back, then register 14 read at the ports B = $FF, $FE, $FD, $FC (A8 and A9 both high, A9 only, A8 only, neither) and register 15;
// the deselected selects $10, $1E, $80, $F0 with a write and a read ($FF), a read of $F5 ($FF), and the select back to 0. Register 7 takes each value, so port A is an input (bit 6 = 0: $00,
// $AA) and an output ($FF, $55) in turn. Stick events (kind 1) change both sticks at frames 1 and 2 (active low).
export const AY_VALUES = [0x00, 0xFF, 0x55, 0xAA];
registerScenario('ay', { inputs: (frame) => (frame === 1 ? [{ kind: 'sticks', data: [0xEF, 0xF7] }] : frame === 2 ? [{ kind: 'sticks', data: [0x5A, 0xC3] }] : []) });
function aySetup(m) {
  const stick = [Z.ldBC(0x00F6), [0xED, 0x78], Z.ldmHLA, [0x2C]];
  const items = [Z.ldHL(0x9000), 'loop:'];
  for (const v of AY_VALUES) {
    for (let sel = 0; sel < 16; sel++) items.push(Z.ldA(sel), Z.outNA(0xF5), Z.ldA(v), Z.outNA(0xF6), Z.inAN(0xF6), Z.ldmHLA, [0x2C]);
    for (let sel = 0; sel < 16; sel++) items.push(Z.ldA(sel), Z.outNA(0xF5), Z.inAN(0xF6), Z.ldmHLA, [0x2C]);
    items.push(Z.ldA(14), Z.outNA(0xF5));
    for (const b of [0xFF, 0xFE, 0xFD, 0xFC]) items.push(Z.ldBC((b << 8) | 0xF6), [0xED, 0x78], Z.ldmHLA, [0x2C]);
    for (const sel of [0x10, 0x1E, 0x80, 0xF0]) items.push(Z.ldA(sel), Z.outNA(0xF5), Z.ldA(v), Z.outNA(0xF6), Z.inAN(0xF6), Z.ldmHLA, [0x2C]);
    items.push(Z.ldA(0xE), Z.outNA(0xF5), Z.ldBC(0xFFF6), Z.ldA(v), [0xED, 0x79], [0xED, 0x78], Z.ldmHLA, [0x2C]);      // write register 14 through B = $FF, read it back
    items.push(Z.inAN(0xF5), Z.ldmHLA, [0x2C], Z.xorA, Z.outNA(0xF5));
  }
  items.push({ jp: 'loop' });
  const { bytes } = assemble(0x8000, items);
  poke(m, 0x8000, bytes);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// ---- prog:<id> (F4_BRIEF.md 6.6): a program from tests/programs, loaded as tests/programs/runner.mjs loads it, then 50 more frames; the trace starts at the first instruction boundary after the
// last frame's end (the interrupt request of that frame is up and untaken: info.irq). The counting wraps are installed from the machine's creation, so the state at row 0 is complete.
// 300 frames of boot, then the tape in the deck and the keys J, SYMBOL SHIFT + P twice, ENTER (LOAD ""), frames until the tape has played and been quiet, the tape ejected (EAR then reads its idle level).
const PROG_BOOT = 300, PROG_KEYS_LEAD = 15, PROG_DOWN = 6, PROG_UP = 6, PROG_EXTRA = 50, PROG_START_T = 48, PROG_LOAD_CAP = 60000, PROG_NEVER = 600, PROG_QUIET_BETWEEN = 300, PROG_QUIET_AFTER_END = 100;
function progSetup(id, f8 = false) {
  const entry = PROGRAMS.find((p) => p.id === id); if (!entry) throw new Error('no program ' + id + ' in tests/programs/manifest.mjs');
  const bytes = loadProgram(entry);
  const m = counted(f8 ? f8Machine('classic-f8') : createMachine({ homeRom, exRom }));
  for (let i = 0; i < PROG_BOOT; i++) m.runFrame();
  const why = m.tape.insert(bytes); if (why) throw new Error('tape: ' + why);
  const chord = (names) => { m.keyboard.matrix.fill(0x1F); for (const n of names) { const { row, bit } = MATRIX_KEY[n]; m.keyboard.matrix[row] &= ~(1 << bit); } };
  for (let i = 0; i < PROG_KEYS_LEAD; i++) m.runFrame();
  for (const c of [['J'], ['SS', 'P'], ['SS', 'P'], ['ENTER']]) { chord(c); for (let i = 0; i < PROG_DOWN; i++) m.runFrame(); chord([]); for (let i = 0; i < PROG_UP; i++) m.runFrame(); }
  let started = false, quiet = 0, done = false;
  for (let n = 0; n < PROG_LOAD_CAP && !done; n++) {
    m.runFrame();
    if (m.tape.state === 'playing') { started = true; quiet = 0; } else quiet++;
    if (started && (quiet > PROG_QUIET_BETWEEN || (m.tape.state === 'done' && quiet > PROG_QUIET_AFTER_END))) done = true;
    if (!started && quiet > PROG_NEVER) throw new Error('prog:' + id + ': the tape never started');
  }
  if (!done) throw new Error('prog:' + id + ': the load did not end');
  m.tape.eject();
  for (let i = 0; i < PROG_EXTRA; i++) m.runFrame();
  // the trace starts after the frame's request has been taken or has expired (T 48 of the frame), with the CPU not halted: T80 does not take an interrupt that is already up at its first row (its
  // sampling happens at the end of the instruction before, which the register load replaces), and the bench's load does not set T80's halt state. info.irq stays 0.
  for (let n = 0; ((m.bus.ticks - m.bus.frameStart) / 8 < PROG_START_T || m.cpu.state.halted) && m.bus.ticks < m.bus.frameStart + 200 * 8; n++) m.stepInstruction();
  if (m.cpu.state.halted) throw new Error('prog:' + id + ': the CPU is halted at the start of the trace');
  registerScenario((f8 ? 'gw-prog:' : 'prog:') + id, { fresh: false, irq: false, inputs: null });
  return m;
}

// ---- F8 scenarios (the machine is tests/fpga-f8-fit.mjs's: the stock ROMs plus the command banks, the register pair and the door part; every program runs from RAM at $8000 with the interrupts off) ----
// gw-regs (F8 part 1): the register pair and the command hardware's registers, with the accesses in the contended window (lines 40-231) because the pass repeats for 4 frames and each section has 0-3 padding
// instructions before it (the arrival phase moves). Results go to $A000 up, one byte a read.
function gwSetup(name) {
  if (name.startsWith('gw-prog:')) return progSetup(name.slice(8), true);
  if (name.startsWith('gw-door:')) return gwDoorSetup(name.slice(8));
  if (name === 'gw-limit') return gwLimitProgram(f8Machine('classic-f8', { banks: gwLimitBanks() }));
  const lnUrl = new URL('../../../roms/' + 'leapnext-banks.bin', import.meta.url), ln = existsSync(lnUrl) ? new Uint8Array(readFileSync(lnUrl)) : null;      // joined, so that tests/run.mjs does not count it for every unit that imports this file: only fpga-gw-regs uses it, and names it
  const m = f8Machine('classic-f8', name === 'gw-regs-ln' ? { banks: ln } : {});      // gw-regs-ln: LeapNext's command banks (7) instead of commands.bin's (5): the bank file is not in git when absent
  if (name === 'gw-regs' || name === 'gw-regs-ln') return gwRegsProgram(m);
  if (name === 'gw-mouse') {      // a mouse plugged and moved: the bytes are GW_MOUSE, which the bench holds (--mouse)
    const mouse = m.added.mouse;
    mouse.plug(); mouse.move((GW_MOUSE.x - 0xFE) & 0xFF, 0xFE - GW_MOUSE.y);      // x wraps: 20 to the right
    mouse.buttons(true, false);
    return gwMouseProgram(m);
  }
  if (name === 'gw-leave' || name === 'gw-leave31') return gwLeaveProgram(m, name === 'gw-leave');
  if (['gw-ret', 'gw-ret3', 'gw-ret6', 'gw-ret-f4', 'gw-home'].includes(name)) return gwRetProgram(m, name);
  if (name.startsWith('gw-tape')) return gwTapeProgram(m, name);
  if (name === 'gw-store-f4') return gwStoreProgram(m, true, true);
  if (name === 'gw-im2' || name === 'gw-im2-off') return gwIm2Program(m, name === 'gw-im2');
  if (name === 'gw-io') return gwIoProgram(m);
  if (name === 'gw-boot-fill') return gwBootFill(m);
  if (name === 'gw-store' || name === 'gw-store-w') return gwStoreProgram(m, name === 'gw-store');
  throw new Error('unknown scenario ' + name);
}
// gw-store (F8 part 2): 256 writes through $34 from index 0 (byte 0 is the register s0, 1-255 the block RAM), scratch and sel set; then (gw-store) the start-up door's fetch at $0D31 with HOME in chunk 0
// (the stock start-up's memory test is told, by A and DE, to look at $F000 only, which leaves the program where it is), after which the machine runs the ROM's start-up; gw-store-w just waits. The bench dumps the
// store at the end of the run (--store-dump): every byte 0 after the door, the pattern before.
function gwStoreProgram(m, jump, f4 = false) {
  const items = [Z.ldA(0x33), Z.outNA(0x27), Z.xorA, Z.outNA(0x2F), Z.ldA(0x34), Z.outNA(0x27), Z.ldBn(0), Z.ldHL(0x0001),
    'wl:', [0x7D], [0xC6, 0x07], [0x6F], Z.outNA(0x2F), { djnz: 'wl' },
    Z.ldA(2), Z.outNA(0x27), Z.ldA(0x5A), Z.outNA(0x2F), Z.ldA(0x34), Z.outNA(0x27),
    ...(jump ? [...(f4 ? [Z.ldA(1), Z.outNA(0xF4)] : []), Z.ldA(0xEF), Z.ldDE(0xF000), Z.jp(0x0D31)] : ['idle:', { jp: 'idle' }])];
  const { bytes } = assemble(0x8000, items);
  poke(m, 0x8000, bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
function gwRegsProgram(m) {
  const { bytes } = assemble(0x8000, gwRegsItems());
  if (bytes.length > 0x1F00) throw new Error('gw-regs: the program is ' + bytes.length + ' bytes, over the 7,936 before the results');
  poke(m, 0x8000, bytes);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
// gw-limit (F-223): the most command banks there can be, 228; $32 = 227 shows the last, 228 to 243 (bank-2 pages 236-251, the cartridge's) show nothing. Each choice: the register, then three reads of slot 1, from $A000 up.
export const GW_LIMIT = 228, GW_LIMIT_PICKS = [0, 227, 228, 235, 243], GW_LIMIT_AT = [0x2000, 0x2123, 0x3FFF];
export const gwLimitByte = (bank, o) => (bank * 31 + o * 7 + (o >> 8)) & 255;
export function gwLimitBanks(n = GW_LIMIT) { const b = new Uint8Array(n * 0x2000); for (let i = 0; i < b.length; i++) b[i] = gwLimitByte(i >> 13, i & 0x1FFF); return b; }
function gwLimitProgram(m) {
  const items = ['loop:']; let n = 0;
  const res = () => Z.ldNNA(0xA000 + (n++));
  for (const bank of GW_LIMIT_PICKS) {
    items.push(Z.ldA(0x32), Z.outNA(0x27), Z.ldA(bank), Z.outNA(0x2F), Z.inAN(0x2F), res());
    for (const at of GW_LIMIT_AT) items.push(Z.ldANN(at), res());
  }
  items.push({ jp: 'loop' });
  const { bytes } = assemble(0x8000, items);
  poke(m, 0x8000, bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
// gw-mouse (docs/MOUSE_BORDER_SPRITES_PLAN.md 2.4): the three mouse ports through IN A,(n) and IN r,(C), with high bytes inside and outside the contended range, every combination of A8 and A10, and writes (not taken).
export const GW_MOUSE = { x: 0x12, y: 0xC0, buttons: 0xFD };                                   // left held
export const GW_MOUSE_BENCH = ((GW_MOUSE.y << 10) | (GW_MOUSE.x << 2) | (GW_MOUSE.buttons & 3)).toString(16);   // --mouse
export const GW_MOUSE_HIGHS = [0xFB, 0xFF, 0xFA, 0xFE, 0xF9, 0x00, 0x01, 0x04, 0x05, 0x40, 0x41, 0x44, 0x45, 0x7F];
function gwMouseProgram(m) {
  const items = ['loop:']; let n = 0;
  const res = () => Z.ldNNA(0xA000 + (n++));
  const pad = (j) => Array.from({ length: j }, () => Z.ldA(0));
  GW_MOUSE_HIGHS.forEach((hi, i) => items.push(pad(i & 3), Z.ldA(hi), Z.inAN(0xDF), res(), Z.ldBC((hi << 8) | 0xDF), [0xED, 0x78], res(), Z.ldA(0x55), Z.outNA(0xDF), [0xED, 0x79]));
  items.push(Z.ldA(0xFB), Z.inAN(0xDB), res(), { jp: 'loop' });                               // a port nothing claims
  const { bytes } = assemble(0x8000, items.flatMap((x) => (Array.isArray(x) && Array.isArray(x[0]) ? x : [x])));
  poke(m, 0x8000, bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
export function gwRegsItems() {
  const items = ['loop:'];
  let n = 0;
  const res = () => Z.ldNNA(0xA000 + (n++));
  const pad = (j) => Array.from({ length: j }, () => Z.ldA(0));
  const sel = (r) => [Z.ldA(r), Z.outNA(0x27)];
  const rd = () => [Z.inAN(0x2F), res()];                                   // IN A,($2F); LD (res),A
  const wr = (v) => [Z.ldA(v), Z.outNA(0x2F)];
  for (const j of [0, 3]) {
    items.push(pad(j), Z.inAN(0x27), res());                                // $27 reads the chosen register
    for (let r = 0; r < 0x40; r++) { items.push(pad(j), ...sel(r), ...rd()); }
    items.push(...sel(0xFE), ...rd(), ...sel(0x00));
  }
  // the scratch and its inverse (the value $5A has A in $40-$7F: the I/O-T1 snoop's case)
  for (const v of [0x00, 0xA5, 0xFF, 0x5A, 0x3C]) { items.push(...sel(2), ...wr(v), ...rd(), ...sel(3), ...rd()); }
  // $32: command bank 0-4, 5 (not there), $FE (not there), $FF (stock), slot 1 read at several places each time, the register read back, a write to $2000 (dropped)
  for (const b of [0, 1, 2, 3, 4, 5, 0xFE, 0xFF]) {
    items.push(...sel(0x32), ...wr(b), ...rd());
    for (const at of [0x2000, 0x2001, 0x2123, 0x27FF, 0x3000, 0x3D00, 0x3FFE, 0x3FFF]) items.push(Z.ldANN(at), res());
    items.push(Z.ldA(0x55), Z.ldNNA(0x2000), Z.ldANN(0x2000), res(), Z.ldANN(0x2001), res());
  }
  // $31 leave (outside a command it only turns the switch off), then $32 reads $FF
  items.push(...sel(0x32), ...wr(2), ...sel(0x31), ...wr(0), ...sel(0x32), ...rd(), Z.ldANN(0x2000), res());
  // $33/$34: index 0, 300 writes of a pattern, index 0, 300 reads into $B000 up (the index wraps at 256; reads at index 0, 1, 254, 255 are among them), then the index itself
  items.push(...sel(0x33), ...wr(0), ...sel(0x34), Z.ldBn(0), Z.ldHL(0xC000), 'wloop:', [0x7D], [0xC6, 0x07], [0x6F], Z.outNA(0x2F), { djnz: 'wloop' }, Z.ldBn(44), 'wloop2:', [0x7D], [0xC6, 0x07], [0x6F], Z.outNA(0x2F), { djnz: 'wloop2' });
  items.push(...sel(0x33), ...rd(), ...wr(0), ...sel(0x34), Z.ldHL(0xB000), Z.ldBn(0), 'rloop:', Z.inAN(0x2F), Z.ldmHLA, Z.incHL, { djnz: 'rloop' }, Z.ldBn(44), 'rloop2:', Z.inAN(0x2F), Z.ldmHLA, Z.incHL, { djnz: 'rloop2' });
  items.push(...sel(0x33), ...rd());
  // a $2F read with sel = $34 while $F4 = $02 (chunk 1 paged to the EXROM or DOCK), also with command bank 1 shown (the bank wins over $F4)
  items.push(...sel(0x33), ...wr(5), ...sel(0x34), Z.ldA(2), Z.outNA(0xF4), ...rd(), Z.ldANN(0x2000), res(), ...sel(0x32), ...wr(1), Z.ldANN(0x2000), res(), ...sel(0x34), ...rd(), Z.xorA, Z.outNA(0xF4), ...sel(0x32), ...wr(0xFF));
  // $35, $36, the parts, the speed registers
  for (const r of [0x04, 0x05, 0x08, 0x09, 0x35, 0x36, 0x37, 0x30, 0x31]) items.push(...sel(r), ...rd());
  items.push(...sel(0), { jp: 'loop' });
  return items;
}

// gw-io (F8 part 2, F8_BRIEF.md 2.2): every I/O instruction form on the pair ($27 and $2F, with high bytes both in $40-$7F, where the address bus's A14 is set and the stock chip would wait, and outside it), on
// $FE (a ULA port: it keeps its wait either way) and the forms that are not I/O (CB D3, ED D3), with 0-3 padding instructions before each so that the arrival phase moves; and a routine at $4020 whose D3 is at
// $4026 (its operand read at $4027 is a contended memory read: it keeps its wait). Results to $A000 up.
// gwIoForms(res): the list of I/O forms (each a list of instructions; the caller adds the padding). F9 reuses it with chunks 2 and 3 mapped (F9_BRIEF.md 2.2: port cycles by address alone).
export function gwIoForms(res) {
  const forms = [];
  for (const port of [0x2F, 0x27, 0xFE]) {
    for (const hiB of [0x41, 0x7F, 0x40, 0x80, 0x00]) {
      forms.push([Z.ldA(hiB), [0xD3, port]], [Z.ldA(hiB), [0xDB, port], res()],                                    // OUT (n),A ; IN A,(n)
        [Z.ldBC((hiB << 8) | port), Z.ldA(0x33), [0xED, 0x79]], [Z.ldBC((hiB << 8) | port), [0xED, 0x78], res()],     // OUT (C),A ; IN A,(C)
        [Z.ldBC((hiB << 8) | port), [0xED, 0x59]], [Z.ldBC((hiB << 8) | port), [0xED, 0x58], [0x7B], res()],         // OUT (C),E ; IN E,(C)
        [Z.ldBC((hiB << 8) | port), [0xED, 0x70]], [Z.ldBC((hiB << 8) | port), [0xED, 0x71]],                        // IN (C) ; OUT (C),0
        [Z.ldHL(0x9000), Z.ldBC(((hiB || 1) << 8) | port), [0xED, 0xA2]], [Z.ldHL(0x9010), Z.ldBC((hiB << 8) | port), [0xED, 0xAA]],   // INI ; IND
        [Z.ldHL(0x9020), Z.ldBC((hiB << 8) | port), [0xED, 0xA3]], [Z.ldHL(0x9030), Z.ldBC((hiB << 8) | port), [0xED, 0xAB]]);      // OUTI ; OUTD
    }
    for (const hiB of [0x41, 0x7F]) forms.push([Z.ldHL(0x9100), Z.ldBC(((hiB === 0x41 ? 0x42 : 0x7F) << 8) | port), [0xED, 0xB2]]);   // INIR (a run of B = $42 / $7F steps, the first in the range)
  }
  // OTIR and OTDR on the pair with B small ($41 would run 65 steps: kept to the first: B = $42 down to 0 is 66 steps of which two are in the range; fine)
  forms.push([Z.ldHL(0x9200), Z.ldBC(0x422F), [0xED, 0xB3]], [Z.ldHL(0x92FF), Z.ldBC(0x4227), [0xED, 0xBB]], [Z.ldHL(0x9100), Z.ldBC(0x4A2F), [0xED, 0xBA]]);
  // I1 (F8 mid review): the instruction after DD CB d op / FD CB d op is an ordinary one (T80 reads d and op without M1)
  for (let rep = 0; rep < 8; rep++) forms.push([Z.ldA(0x5A), [0xDD, 0xCB, 0x05, 0xC6], [0xD3, 0x2F]], [Z.ldA(0x41), [0xFD, 0xCB, 0x01, 0x46], [0xDB, 0x2F], res()], [Z.ldBC(0x7F2F), Z.ldA(0x33), [0xDD, 0xCB, 0x05, 0xC6], [0xED, 0x79]],
    [Z.ldA(0x5A), [0xDD, 0xCB, 0x05, 0xC6], [0xCB, 0xD3]], [Z.ldBC(0x412F), [0xFD, 0xCB, 0x01, 0x46], [0xED, 0x78], res()]);
  forms.push([Z.ldA(0x44), [0xDD, 0xD3, 0x2F]], [Z.ldA(0x44), [0xFD, 0xDB, 0x2F], res()], [Z.ldA(0x44), [0xDD, 0xD3, 0x27]],  // prefixed D3 / DB (DD, FD ignored)
    [[0xCB, 0xD3]], [[0xED, 0xD3]], [[0xCB, 0xDB]], [[0xED, 0xDB]],                                                        // not I/O
    [Z.ldA(0x55), { call: 'low' }], [Z.ldA(0x00), { call: 'low' }]);                                                     // D3 at $4026
  return forms;
}
function gwIoProgram(m) {
  const items = ['loop:']; let n = 0;
  const res = () => Z.ldNNA(0xA000 + (n++));
  const pad = (j) => Array.from({ length: j }, () => Z.ldA(0));
  const sel = (r) => [Z.ldA(r), Z.outNA(0x27)];
  items.push(...sel(0x35));                                           // reads at $2F give 5 (no side effect); writes at $2F with sel $02 reach scratch
  const forms = gwIoForms(res);
  let j = 0;
  for (const f of forms) { items.push(pad(j++ & 3), ...f.map((x) => (Array.isArray(x) || x.call ? x : x))); }
  items.push(...sel(0x00), { jp: 'loop' });
  // the routine at $4020: six NOPs, then OUT ($2F),A at $4026 (its operand at $4027), RET
  const low = [0, 0, 0, 0, 0, 0, 0xD3, 0x2F, 0xC9];
  const { bytes } = assemble(0x8000, items.map((x) => (x && x.call ? Z.call(0x4020) : x)));
  if (bytes.length > 0x0F00) throw new Error('gw-io: the program is ' + bytes.length + ' bytes, over the 3,840 before $9000');
  poke(m, 0x8000, bytes); poke(m, 0x4020, low);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// gw-door:<id> (F8 part 3): the doors on the real ROM. The JS machine (the F8 fit, with `banks` command banks) boots, the program's lines are typed in offline (JS only: the lines are in RAM when the
// trace starts, the editor idle, the F8 parts reset as the start-up door does), and the trace starts there with the keys that run it (RUN, ENTER; more keys in `then`) given as input events. The HDL
// side starts from the same RAM and registers (a warm start, like prog:). `pre` runs a JS function on the machine before the typing (a port write to set up F4/FF).
const GWD_BOOT = 220, GWD_DOWN = 6, GWD_UP = 6;
export const GW_DOORS = {
  // TRAP through NOT_A_WORD (noted, door 1) and the return door ($3D00, door 2): a '*' word, twice, then a plain statement
  fill: { lines: ['10 *FILL 40', '20 *FILL 41', '30 {PRINT} 7'], frames: 70 },
  // without the conditions: chunk 1 not HOME (F4 = $02, H16 false); only 3 command banks (R3 false, but door 1 does not need R3)
  'fill-f4': { lines: ['10 {OUT} 244,2', '20 *FILL 40', '30 {OUT} 244,0', '40 {PRINT} 7'], frames: 70 },
  // a command bank already shown ($32 = 1: cmd_on, H16 false): the word is not taken and the stock ROM gives its error; then the bank is switched off again ($32 = $FF)
  'fill-shown': { lines: ['10 {OUT} 39,50', '20 {OUT} 47,1', '30 *FILL 40', '40 {OUT} 39,50', '50 {OUT} 47,255', '60 {PRINT} 7'], frames: 70 },
  'fill-b3': { lines: ['10 *FILL 40', '20 {PRINT} 7'], frames: 70, banks: 3 },
  // an error inside a bank (ERROR_READ with a door open: leave_err), a plain BASIC error outside
  'fill-err': { lines: ['10 *FILL 999'], frames: 70 },
  // the word doors: CAT and ERASE in the editor (accepted by the door at their word), with and without an argument; with 3 banks (R3 false) they are the stock errors
  cat: { edit: '{CAT} "a"', frames: 60 },
  erase: { edit: '{ERASE} "a"', frames: 60 },
  'cat-0': { edit: '{CAT}', frames: 60 },
  cat2: { edit: '{CAT} "a",1', frames: 60 },
  era2: { edit: '{ERASE} "a",1', frames: 60 },
  put: { lines: ['10 *PUT 1'], frames: 60 },
  open0: { lines: ['10 {OPEN #}4,""'], frames: 60 },
  'tape-w': { lines: ['10 {SAVE} "w:a"'], frames: 80 },
  'tape-n': { lines: ['10 {SAVE} "n:a"'], frames: 80 },
  'cat-b3': { edit: '{CAT} "a"', frames: 60, banks: 3 },
  // the @ function door (door 8: FN_NOTE with atSign from the first data read after the fetch at $001B/$007B)
  fn: { edit: '{PRINT} @frames', frames: 60 },
  // OPEN (door 7: OPEN_NOTE, then OPEN_DOOR), CLOSE (door 4), with names of 1 and 2 letters
  open1: { lines: ['10 {OPEN #}4,"x"'], frames: 60 },
  open2: { lines: ['10 {OPEN #}4,"ab"'], frames: 60 },
  close: { edit: '{CLOSE #}2', frames: 60 },
  // the tape doors: the name copy arms on c: t: m: w: n: (door 5 at SAVE_MESSAGE), x: and a one-letter name do not arm
  'tape-c': { lines: ['10 {SAVE} "c:a"'], frames: 80 },
  'tape-t': { lines: ['10 {LOAD} "t:a"'], frames: 80 },
  'tape-m': { lines: ['10 {SAVE} "m:a"'], frames: 80 },
  'tape-C': { lines: ['10 {SAVE} "C:A"'], frames: 80 },
  'tape-x': { lines: ['10 {SAVE} "x:a"'], frames: 80 },
  'tape-1': { lines: ['10 {SAVE} "c"'], frames: 80 },
  // F-162: the same words with the bytes the doors capture above $8000 (SDRAM, the late 4x byte): the empty program area is moved up (`shiftProg`, $17B0 bytes) before anything is typed, so the edit line and the program text are above $8000; fn-hi's edit line, tape-C-hi's program line (program line)
  'fn-hi': { shift: 0x17B0, edit: '{PRINT} 7;@frames', frames: 60 },
  // W2 (the read buffer): the doors take the late 4x byte only at a miss. Here the name is a string variable and the PEEK empties the line its first letter is in (the same buffer line, another address), so
  // the name copy reads 'C' with a miss while the SDRAM port still holds another byte: PLANT_SPD_DCAP then does not arm the c: door. DIM's size and the PEEK's address place the letter; a change of the
  // program's length moves them (the plant is then NOT FOUND and they are set again from the addresses).
  'tape-C-var-hi': { shift: 0x17B0, lines: ['10 {DIM} z$(205)', '20 {LET} a$="C:A"', '25 {RANDOMIZE} {PEEK} 33184', '30 {SAVE} a$'], frames: 30 },
  'tape-C-hi': { shift: 0x17B0, lines: ['10 {SAVE} "C:A"'], frames: 90 },
};
// F10 part 1 (F9 end review): the words of F9 typed on the F9 fit, each run to idle. The banks are the full set (5). Strings: *store sends a$'s bytes to a bank and *fetch fills b$ from it.
export const F9_DOORS = {
  put: { lines: ['10 *PUT 0'], frames: 70 },
  get: { lines: ['10 *PUT 0', '20 {CLS}', '30 *GET 0'], frames: 90 },
  store: { lines: ['10 {LET} a$="HELLO FROM THE F9 STORE"', '20 *STORE 0,40,a$'], frames: 70 },
  // a copy that overlaps upwards (the target above the source) must run from the top down: the plant NODOWN runs it from the bottom and smears the first byte
  dmaovl: { lines: ['10 {FOR} i=40000 {TO} 40019: {POKE} i,i-39990: {NEXT} i', '20 *DMA 255,40000,255,40001,20'], frames: 90 },
  fetch: { lines: ['10 {LET} a$="HELLO FROM THE F9 STORE"', '20 *STORE 0,40,a$', '30 {LET} b$="....................."', '40 *FETCH 0,40,b$', '50 {PRINT} b$'], frames: 100 },
  // F10 part 5 (the slow door's loops, run at 2x and 4x against the JS tick trace): BEEP (PARP, tagged bytes), PAUSE (the key-wait loop), a held DELETE (the $0354 loop), SAVE (the MIC edges at 1x times)
  beep: { lines: ['10 {BEEP} .01,0'], frames: 70 },
  pause: { lines: ['10 {PAUSE} 3'], frames: 70 },
  delete: { edit: '{PRINT} "ABCDEFGHIJKLMNOP"', frames: 60, hold: { keys: ['CS', '0'], from: 4, frames: 24 } },
  newdoor: { lines: ['10 {OUT} 39,8: {OUT} 47,0', '20 {NEW}'], frames: 70 },
  tapec: { lines: ['10 {SAVE} "c:a"'], frames: 80 },
  // F10 end review I1: the two lines of board checks 6 and 7 with the setting at 1x under a ceiling of 2x (the program's first line is *SPEED 1): the board read 102 and 31, JS 101 and 32
  dma1x: { lines: ['10 *SPEED 1', '20 *DMA 255,16384,0,0,6912', '30 {PAUSE} 1: {LET} f=@frames: {FOR} i=1 {TO} 40: *DMA 0,0,255,16384,6912: {NEXT} i: {PRINT} "DMAF ";@frames-f'], frames: 100 },
  loop1x: { lines: ['10 *SPEED 1', '20 {PAUSE} 1: {LET} f=@frames: {FOR} i=1 {TO} 300: {NEXT} i: {PRINT} "LOOP ";@frames-f'], frames: 150 },
  save: { lines: ['10 {SAVE} "x"'], frames: 90, after: [{ keys: ['ENTER'], at: 20 }] },
};
// F-162: the empty program area (PROG to STKEND, nothing typed yet) moved up by delta bytes, the system variables that point into it moved with it: the lines typed next, and the name a SAVE reads from its line, then sit above $8000 (SDRAM)
function shiftProg(m, delta) {
  const r = m.memory.ram, w = (a) => r[a] | (r[a + 1] << 8), sw = (a, v) => { r[a] = v & 255; r[a + 1] = (v >> 8) & 255; };
  const lo = w(23635), hi = w(23653);
  r.copyWithin(lo + delta, lo, hi);
  for (const a of [23635, 23627, 23641, 23643, 23645, 23647, 23649, 23651, 23653, 23637, 23639]) if (w(a) !== 0) sw(a, w(a) + delta);
}
function gwDoorSetup(id, f9 = false) {
  const d = (f9 ? F9_DOORS : GW_DOORS)[id]; if (!d) throw new Error('no door scenario ' + id);
  const banks = d.banks ? f8CommandRom.subarray(0, d.banks * 8192) : undefined;
  const m = counted(f9 ? f9Machine('classic-f9', {}) : f8Machine('classic-f8', banks ? { banks } : {}));
  const chord = (names) => { m.keyboard.matrix.fill(0x1F); for (const n of names) { const { row, bit } = MATRIX_KEY[n]; m.keyboard.matrix[row] &= ~(1 << bit); } };
  const press = (names, down = GWD_DOWN, up = GWD_UP) => { chord(names); for (let i = 0; i < down; i++) m.runFrame(); chord([]); for (let i = 0; i < up; i++) m.runFrame(); };
  for (let i = 0; i < GWD_BOOT; i++) m.runFrame();
  press(['ENTER'], 6, 20);                                            // past the copyright screen
  if (d.pre) d.pre(m);
  if (d.shift) shiftProg(m, d.shift);
  for (const line of d.lines ?? []) { for (const keys of keysFor(line)) press(keys); press(['ENTER'], 6, 8); }
  if (d.edit) for (const keys of keysFor(d.edit)) press(keys);          // typed, not entered: the trace presses ENTER
  for (let i = 0; i < 20; i++) m.runFrame();
  for (const dev of m.bus.devices) if (typeof dev.reset === 'function' && (dev.name === 'hardware registers' || dev.name === 'added memory')) dev.reset();     // the start-up door's effect, so that both sides start from zero
  // the trace starts at the first instruction boundary after T 48 of a frame, the CPU not halted (as prog:)
  for (let n = 0; ((m.bus.ticks - m.bus.frameStart) / 8 < PROG_START_T || m.cpu.state.halted) && m.bus.ticks < m.bus.frameStart + 200 * 8; n++) m.stepInstruction();
  if (m.cpu.state.halted) throw new Error('gw-door:' + id + ': the CPU is halted at the start of the trace');
  const run = d.edit ? [['ENTER']] : [['R'], ['ENTER']];                    // ENTER (the typed command), or RUN and ENTER
  const events = new Map(); let f = 2;
  if (d.hold) { const data = new Array(8).fill(0x1F); for (const n of d.hold.keys) { const { row, bit } = MATRIX_KEY[n]; data[row] &= ~(1 << bit); } for (let i = 0; i < d.hold.frames; i++) events.set(d.hold.from + i, data); events.set(d.hold.from + d.hold.frames, new Array(8).fill(0x1F)); }
  for (const a of d.after ?? []) { const data = new Array(8).fill(0x1F); for (const n of a.keys) { const { row, bit } = MATRIX_KEY[n]; data[row] &= ~(1 << bit); } events.set(a.at, data); events.set(a.at + GWD_DOWN, new Array(8).fill(0x1F)); }
  for (const keys of d.hold ? [] : run) { const data = new Array(8).fill(0x1F); for (const n of keys) { const { row, bit } = MATRIX_KEY[n]; data[row] &= ~(1 << bit); } events.set(f, data); events.set(f + GWD_DOWN, new Array(8).fill(0x1F)); f += GWD_DOWN + GWD_UP + 2; }
  registerScenario((f9 ? 'f9-door:' : 'gw-door:') + id, { fresh: false, irq: false, inputs: (frame) => (events.has(frame) ? [{ kind: 'keys', data: events.get(frame) }] : []) });
  return m;
}

// f9-tap:<name> (F10 part 1, the F9 end review): demos/<name>.tap loaded by LOAD "" on the F9 fit (the F8 fit's prog: way), the trace starting a few frames after the tape ends, while the program is still before its first
// use of a slot or the DMA (memory.tap's first screens; dma.tap's intro): the F9 parts are reset at the start as the start-up door does, so both sides start from zero.
function f9TapSetup(name, probe = true) {
  const bytes = new Uint8Array(readFileSync(new URL('../../../demos/' + name + '.tap', import.meta.url)));
  const m = counted(f9Machine('classic-f9', {}));
  for (let i = 0; i < PROG_BOOT; i++) m.runFrame();
  const why = m.tape.insert(bytes); if (why) throw new Error('tape: ' + why);
  const chord = (names) => { m.keyboard.matrix.fill(0x1F); for (const n of names) { const { row, bit } = MATRIX_KEY[n]; m.keyboard.matrix[row] &= ~(1 << bit); } };
  for (let i = 0; i < PROG_KEYS_LEAD; i++) m.runFrame();
  for (const c of [['J'], ['SS', 'P'], ['SS', 'P'], ['ENTER']]) { chord(c); for (let i = 0; i < PROG_DOWN; i++) m.runFrame(); chord([]); for (let i = 0; i < PROG_UP; i++) m.runFrame(); }
  let started = false, quiet = 0, done = false;
  for (let n = 0; n < PROG_LOAD_CAP && !done; n++) {
    m.runFrame();
    if (m.tape.state === 'playing') { started = true; quiet = 0; } else quiet++;
    if (started && m.tape.state === 'done' && quiet > 2) done = true;
    if (!started && quiet > PROG_NEVER) throw new Error('f9-tap:' + name + ': the tape never started');
  }
  if (!done) throw new Error('f9-tap:' + name + ': the load did not end');
  m.tape.eject();
  // the first use of a slot register ($10-$17, $38-$3F) or of the DMA's go ($F1) by the program: a first pass counts the frames to it; the trace starts F9TAP_LEAD frames before it
  let extra = +(process.env.F9TAP_EXTRA ?? 6);
  if (probe && process.env.F9TAP_EXTRA === undefined) {
    const p = f9TapSetup(name, false), cb = p.bus.cpuBus, o = cb.out; let sel = 0, f = 0, first = null;
    cb.out = (port, v) => { if ((port & 255) === 0x27) sel = v; if ((port & 255) === 0x2F && first === null && ((sel === 0xF1 && v) || (sel >= 0x10 && sel <= 0x17) || (sel >= 0x38 && sel <= 0x3F))) first = f; return o(port, v); };
    for (; f < 3000 && first === null; f++) p.runFrame();
    if (first === null) throw new Error('f9-tap:' + name + ': the program never uses a slot or the DMA in 3,000 frames');
    extra = Math.max(6, first - 4);
  }
  for (let i = 0; i < extra; i++) m.runFrame();
  for (const dev of m.bus.devices) if (typeof dev.reset === 'function' && (dev.name === 'hardware registers' || dev.name === 'added memory')) dev.reset();
  for (let n = 0; ((m.bus.ticks - m.bus.frameStart) / 8 < PROG_START_T || m.cpu.state.halted) && m.bus.ticks < m.bus.frameStart + 200 * 8; n++) m.stepInstruction();
  if (m.cpu.state.halted) throw new Error('f9-tap:' + name + ': the CPU is halted at the start of the trace');
  registerScenario('f9-tap:' + name, { fresh: false, irq: false, inputs: null });
  return m;
}

// gw-im2 (F8 part 3): IM 2 with I = $3B while command bank 1 is shown over slot 1 ($32 = 1): the two vector reads at $3BFF and $3C00 come from HOME, not from the bank (the IM 2 vector rule, doors.js),
// then the handler (whatever the HOME bytes there point at) runs; gw-im2-off the same with no bank shown. 2 frames: the first request comes at the start of frame 1.
function gwIm2Program(m, shown) {
  const { bytes } = assemble(0x8000, [...(shown ? [Z.ldA(0x32), Z.outNA(0x27), Z.ldA(1), Z.outNA(0x2F)] : []), Z.ldA(0x3B), Z.ldIA, Z.im2, Z.ei, [0x76], 'x:', { jp: 'x' }]);
  poke(m, 0x8000, bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// gw-ret / gw-ret3 / gw-home (F8 part 3): a jump straight to the return door ($3D00) or a channel door ($3D03) with HOME in chunk 1: the fetch itself reads command bank 0 (the same-fetch rule), whatever the
// bytes there then do; gw-home the same with command bank 1 already shown ($32 = 1): no door (H16 is false), the fetch reads bank 1's byte. 2 frames.
function gwRetProgram(m, name) {
  const { bytes } = assemble(0x8000, [...(name === 'gw-home' ? [Z.ldA(0x32), Z.outNA(0x27), Z.ldA(1), Z.outNA(0x2F)] : name === 'gw-ret-f4' ? [Z.ldA(1), Z.outNA(0xF4)] : []), Z.jp(name === 'gw-ret3' ? 0x3D03 : name === 'gw-ret6' ? 0x3D06 : 0x3D00)]);
  poke(m, 0x8000, bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// gw-leave / gw-leave31 (F8 mid review I2): the two ways out of a door that is still open (inside). sel = $55, SP set so that bank 0's tobank (the return door, $3D00 -> $2F00) shows bank 1 and returns to RAM
// at $8100 with the door still open (saved = $55, sel now $32). gw-leave: sel = $77, ERR_SP at a word holding $8200, RST 8 with report byte $0B: TRAP opens nothing, the fetch at $0055 (ERROR_READ) leaves the
// door (leave_err: bank off, sel back to $55), the stock handler returns through ERR_SP to $8200, where $27 (want $55) and $30 (the door number: 0) are read to $A000. gw-leave31: the same up to $8100, then
// OUT ($27),$31; OUT ($2F),0 (the leave command with inside: sel back to $55); the same two reads.
function gwLeaveProgram(m, viaError) {
  const main = assemble(0x8000, [Z.di, Z.ldA(0x55), Z.outNA(0x27), Z.ldSP(0x9000), Z.jp(0x3D00)]).bytes;
  const cont = viaError
    ? assemble(0x8100, [Z.ldA(0x77), Z.outNA(0x27), Z.ldHL(0x9100), [0x22, 0x3D, 0x5C], Z.ldSP(0x9500), [0xCF, 0x0B]]).bytes
    : assemble(0x8100, [Z.ldA(0x31), Z.outNA(0x27), Z.xorA, Z.outNA(0x2F), Z.jp(0x8200)]).bytes;
  const after = assemble(0x8200, [Z.inAN(0x27), Z.ldNNA(0xA000), Z.ldA(0x30), Z.outNA(0x27), Z.inAN(0x2F), Z.ldNNA(0xA001), Z.ldA(0x32), Z.outNA(0x27), Z.inAN(0x2F), Z.ldNNA(0xA002), 'z:', { jp: 'z' }]).bytes;
  poke(m, 0x8000, main); poke(m, 0x8100, cont); poke(m, 0x8200, after); poke(m, 0x9000, [0x01, 0x00, 0x00, 0x81]); poke(m, 0x9100, [0x00, 0x82]);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// gw-tape* (F8 mid review I3): the tape door at W_TAPE ($0068) with its conditions: store byte 0 (s0) = 1, the EXROM selected ($FF bit 7) and chunk 0 on the EXROM ($F4 = 1), then JP $0068: door 5 opens (gw-tape);
// -b: command bank 1 shown first (exrom_ok false by cmd_on); -f4: $F4 = 3 (not exactly 1); -ff: $FF bit 7 clear (no EXROM signal). 2 frames.
function gwTapeProgram(m, name) {
  const v = name.slice(8);
  const { bytes } = assemble(0x8000, [Z.ldA(0x33), Z.outNA(0x27), Z.xorA, Z.outNA(0x2F), Z.ldA(0x34), Z.outNA(0x27), Z.ldA(1), Z.outNA(0x2F),
    ...(v === 'b' ? [Z.ldA(0x32), Z.outNA(0x27), Z.ldA(1), Z.outNA(0x2F)] : []),
    Z.ldA(v === 'ff' ? 0x00 : 0x80), Z.outNA(0xFF), Z.ldA(v === 'f4' ? 3 : 1), Z.outNA(0xF4), Z.jp(0x0068)]);
  poke(m, 0x8000, bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// gw-boot-fill (F8 part 4(b), the mid review's I5): the F8 fit from power-on with the command banks (the bench's bs_banks = 5): the start-up door clears the store, nothing answers until a command runs; at frame 205
// ENTER (past the copyright screen), then `*FILL 40` typed (6 frames down, 6 up a key) and ENTER, then the statement runs. The keys are the trace's input events.
function gwBootFill(m) {
  const events = new Map(); let f = 205;
  const press = (names) => { const data = new Array(8).fill(0x1F); for (const n of names) { const { row, bit } = MATRIX_KEY[n]; data[row] &= ~(1 << bit); } events.set(f, data); events.set(f + 6, new Array(8).fill(0x1F)); f += 12; };
  press(['ENTER']); f += 20;
  for (const keys of keysFor('*FILL 40')) press(keys);
  press(['ENTER']);
  registerScenario('gw-boot-fill', { inputs: (frame) => (events.has(frame) ? [{ kind: 'keys', data: events.get(frame) }] : []) });
  return m;
}
