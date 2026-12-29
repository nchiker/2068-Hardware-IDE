// SCLD 2 step D1 (docs/STEP_D_RUNBOOK.md): modes 3-6 in the chip, 512K of video memory with $48/$49 and the mapper
// following $48, the two-line display, commands 7 (stock DRAW's pixels) and 8, BRIGHT in command 10, BASIC's clearing
// colours, the coordinates' high bits ($5D), block copies, and the machine-code demo. From machine code and
// JavaScript: BASIC still refuses *mode 3-6 (step D2). Needs sjasmplus and the movable stock source.
//   node tests/scld2-modes.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { createScld2, MODES, VID, COMMAND, QUESTION, LINK, STATUS, COLOUR_OP, defaultColour, testPicture } from '../core/scld2.js';
import { PRESETS, machineFor } from '../core/config.js';
import { SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { MEM, BANK_SIZE } from '../core/mapper.js';
import { createZ80 } from '../core/z80.js';
import { FRAME_W, FRAME_H, TALL_FRAME_H, SCREEN_X, SCREEN_Y } from '../core/raster.js';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { build } from '../rom-video/build.mjs';
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { homeRom, exRom, tapCode, screenText, checker } from './lib.mjs';

const { check, done } = checker();
const NEW_MODES = [3, 4, 5, 6];
const WANT = {                                              // docs/SCLD2_REGISTERS.md, the mode table
  1: [256, 192, 16, 128, 32, 24], 2: [256, 192, 256, 256, 32, 24],
  3: [512, 192, 16, 256, 64, 24], 4: [512, 192, 256, 512, 64, 24],
  5: [512, 384, 16, 256, 64, 48], 6: [512, 384, 256, 512, 64, 48],
};

// ---- a chip on its own: the stock chip is a stub, the registers are written directly ---------------------------------
function bare() {
  const stock = new Uint8Array(0x10000);
  const stub = { ram: stock, bus: null, flashing: false, runTo() {} };
  const chip = createScld2(stub);
  const set = (r, v) => chip.write(r, v & 255, 0), get = (r) => chip.read(r, 0);
  const params = (at, bytes) => { set(VID.pindex, at); for (const b of bytes) set(VID.pdata, b); };
  const word = (v) => [v & 255, (v >> 8) & 255];
  return {
    chip, stock, stub, set, get, params,
    record(n, bytes) { set(VID.rindex, n); for (const b of bytes) set(VID.rdata, b); },
    at(x, y) { params(0, [...word(x), ...word(y)]); },
    box(x, y, w, h) { params(0, [...word(x), ...word(y), ...word(w), ...word(h)]); },
    to(x, y) { params(8, [...word(x), ...word(y)]); },
    run(n) { set(VID.command, n); return get(VID.command); },
    // A write to the stock screen, as the stock chip passes it on.
    poke(addr, value) { stub.follower?.write(addr, value); stock[addr] = value; },
    ask(n) { set(VID.command, n); set(VID.aindex, 0); return Array.from({ length: 11 }, () => get(VID.adata)); },
  };
}
const pixelOf = (chip, mode, x, y) => {
  const { lineBytes, colours } = MODES[mode];
  return colours === 256 ? chip.ram[y * lineBytes + x] : (chip.ram[y * lineBytes + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
};
const cellRecord = (chip, mode, col, row) => chip.record(row * MODES[mode].cols + col);
const countLit = (chip) => { let n = 0; for (let i = 0; i < chip.ram.length; i++) if (chip.ram[i]) n++; return n; };

// ---- the modes ----------------------------------------------------------------------------------------------------
for (const mode of NEW_MODES) {
  const c = bare();
  c.set(VID.mode, mode);
  const [width, height, colours, lineBytes, cols, rows] = WANT[mode];
  const m = MODES[mode];
  const screen = c.ask(QUESTION.screen);
  check(`mode ${mode}: ${width} x ${height}, ${colours} colours, ${lineBytes} bytes a line, ${cols} x ${rows} cells, as question $82 answers`,
    c.get(VID.mode) === mode && m.width === width && m.height === height && m.colours === colours && m.lineBytes === lineBytes && m.cols === cols && m.rows === rows
      && screen.slice(0, 9).join() === [width & 255, width >> 8, height & 255, height >> 8, cols, rows, colours & 255, colours >> 8, 2].join(), screen.slice(0, 9).join());
  const w0 = c.chip.windowRecord(0), w2 = c.chip.windowRecord(2);
  c.set(VID.window, 0); c.box(0, 0, width, height); c.record(6, [colours === 16 ? 5 : 205, 0]); c.run(COMMAND.box);
  check(`mode ${mode}: window 0 is the whole screen (record ${cols} x ${rows}); a box fills every byte of the picture and no more`,
    w0[2] === cols && w0[3] === rows && w2[2] === 0 && countLit(c.chip) === lineBytes * height
      && c.chip.ram[lineBytes * height - 1] === (colours === 16 ? 0x55 : 205) && c.chip.ram[lineBytes * height] === 0, `${countLit(c.chip)} bytes`);
  check(`mode ${mode}: the stock view's scale fills the screen (decision 3): $5A reads ${rows === 48 ? 3 : 1}`, c.get(VID.viewScale) === (rows === 48 ? 3 : 1) && c.get(VID.viewLeft) === 0 && c.get(VID.viewTop) === 0);
}
{
  const c = bare();
  check('$44 reads 6, $48 reads 0 at reset, $49 reads 64 (512K)', c.get(VID.banks) === 6 && c.get(VID.windowBase) === 0 && c.get(VID.ramBanks) === 64 && c.chip.ram.length === 64 * BANK_SIZE);
  c.set(VID.windowBase, 58); const top = c.get(VID.windowBase);
  c.set(VID.windowBase, 59); const over = c.get(VID.windowBase);
  c.set(VID.mode, 6); const kept = c.get(VID.windowBase);
  c.chip.reset();
  check('$48 takes 0-58, ignores more, is left alone by a mode write and is 0 after reset', top === 58 && over === 58 && kept === 58 && c.get(VID.windowBase) === 0);
  for (const mode of [1, 2]) {
    c.set(VID.mode, mode);
    check(`mode ${mode}: as before: window 0 is 32 x 24, the view's scale 0`, c.chip.windowRecord(0)[2] === 32 && c.chip.windowRecord(0)[3] === 24 && c.get(VID.viewScale) === 0);
  }
}

// ---- the coordinates' high bits, $5D (decision 5) -------------------------------------------------------------------
{
  const c = bare();
  c.set(VID.mode, 6);
  c.set(VID.regset, 1); c.set(VID.coordHigh, 0xFF); const rom = c.get(VID.coordHigh);
  c.set(VID.regset, 0); const program = c.get(VID.coordHigh);
  c.set(VID.coordHigh, 2); c.set(VID.regset, 1); const romStill = c.get(VID.coordHigh);
  c.chip.bankShown(true); c.set(VID.regset, 0); const inBank = c.get(VID.coordHigh); c.chip.bankShown(false); const out = c.get(VID.coordHigh);
  c.set(VID.regset, 1); c.set(VID.mode, 5); const cleared = c.get(VID.coordHigh);
  check('$5D keeps two bits (x bit 8, y bit 8), one copy in each register set; the bank sees the ROM\'s; a mode write clears it',
    rom === 3 && program === 0 && romStill === 3 && inBank === 3 && out === 2 && cleared === 0, [rom, program, romStill, inBank, out, cleared].join());
}

// ---- command 7 against stock DRAWLN -----------------------------------------------------------------------------------
// Stock DRAWLN ($2813-$2852), copied from the disassembly instruction by instruction with 8-bit registers: B = |dy|,
// C = |dx|, D = y's sign, E = x's sign (1 or -1). -> the points it plots, as [x, y, x, y ...].
function stockDrawln(x, y, ady, adx, sy, sx) {
  const out = [];
  let a, h, l, b, diag, straight;
  if (adx >= ady) {                                           // $2814: CP B / JR NC
    if (adx === 0) return out;                                // $281D: OR C / RET Z
    l = ady; b = adx; diag = [sx, sy]; straight = [sx, 0];    // PUSH DE; LD D,0
  } else {
    l = adx; b = ady; diag = [sx, sy]; straight = [0, sy];    // PUSH DE; XOR A; LD E,A
  }
  h = b; a = b >> 1;                                          // $2824: LD H,B / LD A,B / RRA (carry is 0)
  for (let i = 0; i < b; i++) {
    const sum = a + l, carry = sum > 255;                     // ADD A,L
    a = sum & 255;
    let step;
    if (carry || a >= h) { a = (a - h) & 255; step = diag; }  // JR C / CP H / JR C; SUB H
    else step = straight;
    x += step[0]; y += step[1];
    out.push(x, y);
  }
  return out;
}
// The copy above against the real routine in the real ROM: CALL $2813 and note B, C at each PLOTBC ($263E).
{
  const m = machineFor(PRESETS[0].slots, { home: homeRom, ex: exRom });
  for (let i = 0; i < 200; i++) m.runFrame();
  const s = m.cpu.state, ram = m.memory.ram;
  const realDrawln = (x0, y0, dx, dy) => {
    ram[0x5C7D] = x0; ram[0x5C7E] = y0;                        // COORDS
    ram[0xFE00] = 0x18; ram[0xFE01] = 0xFE; ram[0xFDF0] = 0x00; ram[0xFDF1] = 0xFE;
    Object.assign(s, { pc: 0x2813, sp: 0xFDF0, b: Math.abs(dy), c: Math.abs(dx), d: dy < 0 ? 0xFF : 1, e: dx < 0 ? 0xFF : 1, iy: 0x5C3A, halted: 0, iff1: 0, iff2: 0 });
    const points = [];
    for (let i = 0; i < 200000 && s.pc !== 0xFE00; i++) {
      if (s.pc === 0x263E) points.push(s.c, s.b);
      m.stepInstruction();
    }
    if (s.pc !== 0xFE00) throw new Error(`stock DRAWLN did not return for ${dx},${dy}`);
    return points;
  };
  let seed = 7, wrong = 0, lines = 0;
  const random = (n) => { seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF; return (seed >> 16) % n; };
  const cases = [[0, 0], [1, 0], [0, 1], [1, 1], [-1, -1], [255, 175], [-255, -175], [255, 1], [1, 175], [175, 175], [254, 175], [3, -2], [-2, 3]];
  while (cases.length < 700) cases.push([random(511) - 255, random(351) - 175]);
  for (const [dx, dy] of cases) {
    const x0 = dx < 0 ? 255 : 0, y0 = dy < 0 ? 175 : 0;
    const real = realDrawln(x0, y0, dx, dy), copy = stockDrawln(x0, y0, Math.abs(dy), Math.abs(dx), Math.sign(dy) || 1, Math.sign(dx) || 1);
    lines++;
    if (real.join() !== copy.join()) wrong++;
  }
  check(`the JavaScript copy of stock DRAWLN gives the real routine's pixels, in order (${lines} lines run in the stock ROM)`, wrong === 0, `${wrong} differ`);
}
// The chip against the copy: every (dx, dy), -255 to 255 both ways, from a start that keeps the line on a mode 6
// screen. Each line must plot as many points as stock does and light each of stock's points; they are then cleared,
// and at the end the whole of video memory must be blank, so no other pixel was ever written.
{
  const c = bare(), chip = c.chip;
  c.set(VID.mode, 6);
  c.set(VID.window, 0); c.record(6, [255, 0]);
  const started = performance.now();
  let lines = 0, wrongCount = 0, missing = 0, example = '';
  for (let dy = -255; dy <= 255; dy++) {
    for (let dx = -255; dx <= 255; dx++) {
      const x0 = dx < 0 ? 256 : 3, y0 = dy < 0 ? 300 : 40;
      const want = stockDrawln(x0, y0, Math.abs(dy), Math.abs(dx), Math.sign(dy) || 1, Math.sign(dx) || 1);
      const before = chip.seen.points;
      c.at(x0, y0); c.to(x0 + dx, y0 + dy); c.set(VID.command, COMMAND.line);
      lines++;
      if (chip.seen.points - before !== want.length / 2) { wrongCount++; example ||= `${dx},${dy}`; }
      for (let i = 0; i < want.length; i += 2) {
        const at = want[i + 1] * 512 + want[i];
        if (chip.ram[at] !== 255) { missing++; example ||= `${dx},${dy}`; } else chip.ram[at] = 0;
      }
    }
  }
  check(`command 7: stock DRAWLN's pixels and no others, for every 8-bit line (${lines.toLocaleString('en-US')} lines)`,
    lines === 511 * 511 && wrongCount === 0 && missing === 0 && countLit(chip) === 0,
    `${wrongCount} wrong counts, ${missing} missing, ${countLit(chip)} strays ${example}; ${((performance.now() - started) / 1000).toFixed(1)} s`);
  // Above 8 bits: the same rule with wider sums.
  const wide = (x0, y0, x1, y1) => {
    const dx = x1 - x0, dy = y1 - y0, long = Math.max(Math.abs(dx), Math.abs(dy)), short = Math.min(Math.abs(dx), Math.abs(dy));
    const out = [];
    let acc = Math.floor(long / 2), x = x0, y = y0;
    for (let i = 0; i < long; i++) {
      acc += short;
      const diag = acc >= long;
      if (diag) acc -= long;
      if (diag || Math.abs(dx) >= Math.abs(dy)) x += Math.sign(dx);
      if (diag || Math.abs(dx) < Math.abs(dy)) y += Math.sign(dy);
      out.push([x, y]);
    }
    return out;
  };
  let bad = 0;
  for (const [x0, y0, x1, y1] of [[0, 0, 511, 383], [511, 383, 0, 0], [0, 383, 511, 0], [5, 7, 506, 9], [400, 0, 399, 383], [-100, -50, 700, 500], [-32768, 100, 32767, 200], [100, -32768, 130, 32767], [-32768, -32768, 32767, 32767]]) {
    chip.ram.fill(0);
    c.at(x0, y0); c.to(x1, y1); c.set(VID.command, COMMAND.line);
    const want = wide(x0, y0, x1, y1).filter(([x, y]) => x >= 0 && y >= 0 && x < 512 && y < 384);
    if (want.some(([x, y]) => chip.ram[y * 512 + x] !== 255) || countLit(chip) !== want.length) bad++;
  }
  check('command 7 beyond 8 bits and clipped at the edges, up to the whole signed 16-bit range (17-bit sums)', bad === 0, `${bad} lines wrong`);
}

// ---- command 8, and the record and OVER rules of a drawn pixel -------------------------------------------------------
{
  const c = bare(), chip = c.chip;
  c.set(VID.mode, 5);
  // The ROM's set, window 0: temporary ink from parameter 26, flags from 28.
  c.set(VID.regset, 1); c.set(VID.window, 0);
  c.params(26, [3, 7, 0, 0, 2]);                              // temp ink 3, paper 7; flags 0; permanent ink 0, paper 2
  c.run(COMMAND.clear);
  const point = (flags, x = 100, y = 300) => { c.params(28, [flags]); c.at(x, y); c.run(COMMAND.point); return pixelOf(chip, 5, x, y); };
  const rec = () => cellRecord(chip, 5, 12, 37);
  const set = point(0), recSet = rec();
  const inverse = point(1), recInverse = rec();
  const toggled = point(2), toggledBack = point(2);
  point(0); const keptOn = point(3);                          // OVER with INVERSE leaves a set pixel set
  point(1); const keptOff = point(3);
  check('command 8: plot, INVERSE (the cell\'s paper), OVER (toggles), OVER INVERSE (leaves it), as stock PLOT',
    set === 3 && inverse === 2 && toggled === 3 && toggledBack === 2 && keptOn === 3 && keptOff === 2, [set, inverse, toggled, toggledBack, keptOn, keptOff].join());
  check('... a set pixel makes the cell\'s ink its ink; a cleared one leaves the ink; the paper never changes', recSet.ink === 3 && recSet.paper === 2 && recInverse.ink === 3 && recInverse.paper === 2);
  const bright = point(4 | 8), recBright = rec();
  c.params(26, [12]); const above = point(4);
  check('command 8: BRIGHT picks 8-15 for colours 0-7 only, and BRIGHT and FLASH go to the record', bright === 11 && recBright.flags === 12 && above === 12, `${bright} ${recBright.flags} ${above}`);
  const lit = countLit(chip);
  for (const [x, y] of [[-1, 0], [512, 0], [0, 384], [0, -1]]) point(0, x, y);
  check('command 8 outside the screen draws nothing', countLit(chip) === lit);
  // The programs' set: the window record's colours.
  c.set(VID.regset, 0); c.set(VID.window, 0); c.record(6, [5, 1, 0]); c.at(200, 10); c.run(COMMAND.point);
  check('command 8 in the programs\' register set uses the window\'s ink and flags', pixelOf(chip, 5, 200, 10) === 5 && cellRecord(chip, 5, 25, 1).ink === 5);
}

// ---- command 10 applies BRIGHT; commands 1-5 in a 64 x 48 mode -------------------------------------------------------
for (const mode of [5, 6, 2, 1]) {
  const c = bare(), chip = c.chip, big = mode > 2, mask = MODES[mode].colours === 16 ? 15 : 255;
  const col = big ? 63 : 31, row = big ? 47 : 23;
  c.set(VID.mode, mode); c.set(VID.window, 0);
  const letter = (ink, paper, flags, x = col, y = row) => { c.params(16, [0x80, 0, 0, 0, 0, 0, 0, 1, x, y, ink, paper, flags]); c.run(COMMAND.letter); };
  const seen = () => { const r = cellRecord(chip, mode, col, row); return [pixelOf(chip, mode, col * 8, row * 8), pixelOf(chip, mode, col * 8 + 1, row * 8), pixelOf(chip, mode, col * 8 + 7, row * 8 + 7), r.ink, r.paper, r.flags].join(); };
  letter(2, 5, 4); const bright = seen();
  letter(10, 7, 4); const mixed = seen();
  letter(2, 5, 0); const plain = seen();
  const high = mode === 2 || mode === 6 ? 200 : 9;
  letter(high, 1, 4); const kept = seen();
  check(`mode ${mode}: command 10 in the last cell (${col}, ${row}); BRIGHT turns colours 0-7 into 8-15 and leaves others`,
    bright === '10,13,10,10,13,4' && mixed === '10,15,10,10,15,4' && plain === '2,5,2,2,5,0' && kept === `${high & mask},9,${high & mask},${high & mask},9,4`, `${bright} / ${mixed} / ${plain} / ${kept}`);
  const lit = countLit(chip);
  letter(3, 3, 0, big ? 64 : 32, 0); letter(3, 3, 0, 0, big ? 48 : 24);
  check(`mode ${mode}: a letter outside the screen draws nothing`, countLit(chip) === lit);
}
// Command 10, parameter 28 bits 4 and 5: BRIGHT and FLASH "as it was" take the flag from the cell's own record.
for (const mode of [5, 6, 2, 1]) {
  const c = bare(), chip = c.chip;
  c.set(VID.mode, mode); c.set(VID.window, 0);
  const letter = (flags, x = 3, y = 4) => { c.params(16, [0x80, 0, 0, 0, 0, 0, 0, 1, x, y, 2, 5, flags]); c.run(COMMAND.letter); return cellRecord(chip, mode, x, y); };
  letter(4 | 8);                                                // the cell: BRIGHT and FLASH on
  const keep = letter(0x30), keepBright = letter(0x10 | 8), keepFlash = letter(0x20 | 4);
  check(`mode ${mode}: command 10 with bits 4, 5 keeps the cell's BRIGHT and FLASH (bits 2, 3 ignored)`, keep.flags === 12 && keepBright.flags === 12 && keepFlash.flags === 12,
    `${keep.flags} ${keepBright.flags} ${keepFlash.flags}`);
  letter(0);                                                    // the cell: plain
  const plainKept = letter(0x30 | 4 | 8), onlyBright = letter(0x10 | 8), onlyFlash = letter(0x20 | 4);
  check(`mode ${mode}: command 10 with bits 4, 5 keeps a plain cell plain; one keep bit leaves the other flag as told`,
    plainKept.flags === 0 && onlyBright.flags === 8 && onlyFlash.flags === 12, `${plainKept.flags} ${onlyBright.flags} ${onlyFlash.flags}`);
  check(`mode ${mode}: a kept BRIGHT shades the colours as BRIGHT does (ink 2 -> 10, paper 5 -> 13)`, (letter(4), letter(0x10), cellRecord(chip, mode, 3, 4).ink) === 10 && cellRecord(chip, mode, 3, 4).paper === 13);
}
{
  const c = bare(), chip = c.chip, at = (x, y) => pixelOf(chip, 5, x, y);
  c.set(VID.mode, 5); c.set(VID.window, 0);
  c.record(6, [1, 6, 8]);                                      // ink 1, paper 6, FLASH
  c.run(COMMAND.clear);
  const cleared = at(0, 0) === 6 && at(511, 383) === 6 && cellRecord(chip, 5, 63, 47).paper === 6 && cellRecord(chip, 5, 63, 47).flags === 8;
  c.box(-20, -20, 40, 40); c.run(COMMAND.box);
  const clipped = at(0, 0) === 1 && at(19, 19) === 1 && at(20, 19) === 6 && at(19, 20) === 6;
  c.box(500, 370, 100, 100); c.run(COMMAND.box);
  check('mode 5: command 1 clears every cell and its record; command 4 clips at all edges', cleared && clipped && at(511, 383) === 1 && at(499, 383) === 6 && at(511, 369) === 6);
  // 3: the cursor letter in window 2, at the bottom right of the 64 x 48 cells, scrolling by itself.
  c.set(VID.window, 2); c.record(0, [60, 46, 10, 10, 0, 0, 15, 0, 0x10]);
  const w2 = c.chip.windowRecord(2);
  c.params(16, [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]);
  for (let i = 0; i < 8; i++) c.run(COMMAND.cursorLetter);     // two rows of 4: the window is cut to 4 x 2
  const full = at(480, 368) === 15 && at(511, 383) === 15 && at(479, 383) === 6;
  c.params(16, [0, 0, 0, 0, 0, 0, 0, 0]); c.run(COMMAND.cursorLetter);
  check('mode 5: command 3: a window cut to the screen\'s edge (4 x 2 cells); the ninth letter scrolls it first', w2[2] === 10 && full && at(480, 368) === 15 && at(480, 376) === 0 && at(488, 376) === 0);
  // Window 0 is clipped around the open window.
  c.set(VID.window, 0); c.record(6, [2, 2, 0]); c.run(COMMAND.clear);
  check('mode 5: window 0 draws nothing in an open window\'s cells (clear, point, line)', at(480, 368) === 15 && at(479, 368) === 2
    && (() => { c.record(6, [9, 2, 0]); c.at(485, 370); c.run(COMMAND.point); c.at(470, 370); c.to(500, 370); c.run(COMMAND.line); return at(485, 370) === 15 && at(479, 370) === 9; })());
  c.set(VID.window, 2); c.record(2, [0, 0]);                    // closed
  c.set(VID.window, 0);
  c.record(6, [3, 4, 0]); c.run(COMMAND.clear);
  c.params(16, [0xFF, 0, 0, 0, 0, 0, 0, 0, 10, 47, 12, 13, 0]); c.run(COMMAND.letter);
  c.params(13, [3]); c.run(COMMAND.scroll);
  const rec = cellRecord(chip, 5, 10, 44), bottom = cellRecord(chip, 5, 10, 47);
  check('mode 5: command 2 scrolls the whole screen up 3 cells, records with the letters; the bottom takes the paper',
    at(80, 352) === 12 && at(80, 376) === 4 && rec.ink === 12 && rec.paper === 13 && bottom.ink === 3 && bottom.paper === 4);
  c.box(80, 352, 8, 8); c.to(8, 8); c.run(COMMAND.copy);
  check('mode 5: command 5 copies a whole cell with its record', at(8, 8) === 12 && cellRecord(chip, 5, 1, 1).ink === 12 && cellRecord(chip, 5, 1, 1).paper === 13);
  c.box(0, 0, 8, 8); c.params(1, [1]); c.run(COMMAND.stop); c.set(VID.mode, 0);
  check('mode 0 refuses commands 7 and 8', c.run(COMMAND.line) === STATUS.refused && c.run(COMMAND.point) === STATUS.refused);
}

// ---- BASIC's clearing colours: the ROM's register set, window 0, modes 3-6 take commands 1, 2, 4 from parameters 29, 30
for (const mode of NEW_MODES) {
  const c = bare(), chip = c.chip, at = (x, y) => pixelOf(chip, mode, x, y), { height, rows } = MODES[mode];
  const wide = MODES[mode].colours === 256, paper = wide ? 100 : 6, ink = wide ? 200 : 9;
  c.set(VID.mode, mode);
  c.set(VID.regset, 1); c.set(VID.window, 0);
  c.record(6, [1, 2, 0]);                                       // the window's own colours, not to be used
  c.params(26, [3, 4, 0, ink, paper]);
  c.run(COMMAND.clear);
  const cleared = at(0, 0) === paper && at(511, height - 1) === paper && cellRecord(chip, mode, 0, 0).ink === ink && cellRecord(chip, mode, 63, rows - 1).paper === paper;
  c.box(8, 8, 8, 8); c.run(COMMAND.box);
  const boxInk = at(8, 8) === ink;
  c.params(15, [1]); c.run(COMMAND.box); const boxPaper = at(8, 8) === paper; c.params(15, [0]);
  c.params(30, [5]); c.params(13, [1]); c.run(COMMAND.scroll);
  const scrolled = at(0, height - 1) === 5 && at(0, 0) === paper && cellRecord(chip, mode, 0, rows - 1).paper === 5;
  c.params(29, [1, 2, 4 | 8]); c.params(28, [0]); c.run(COMMAND.clear);
  const bright = at(0, 0) === 10 && cellRecord(chip, mode, 0, 0).ink === 9 && cellRecord(chip, mode, 0, 0).flags === 12;
  c.set(VID.regset, 0); c.set(VID.window, 0); c.run(COMMAND.clear);
  check(`mode ${mode}, the ROM's set: clear, scroll and box take the permanent colours (parameters 29, 30; BRIGHT, FLASH from 31); the programs' set takes the window's`,
    cleared && boxInk && boxPaper && scrolled && bright && at(0, 0) === 2, [cleared, boxInk, boxPaper, scrolled, bright, at(0, 0)].join());
}
// The permanent BRIGHT and FLASH are the chip's own (parameter 31, from every $4D write): letters and points write
// parameter 28, which clears do not read. $4F 7 and 8 save and restore parameters 29-31 around a clear in other colours.
for (const mode of NEW_MODES) {
  const c = bare(), chip = c.chip, { height, rows } = MODES[mode];
  c.set(VID.mode, mode); c.set(VID.regset, 1); c.set(VID.window, 0);
  const flagsAt = (row) => cellRecord(chip, mode, 0, row).flags;
  c.params(29, [0, 7, 0]); c.set(VID.tempFromPerm, 0x38);                 // ATTR_P: ink 0, paper 7, no flags
  c.params(16, [0xFF, 0, 0, 0, 0, 0, 0, 0, 3, 3, 1, 2, 4 | 8]); c.run(COMMAND.letter);   // a BRIGHT FLASH letter leaves 28 so
  c.run(COMMAND.clear); const afterLetter = [chip.colours().permFlags, flagsAt(0), pixelOf(chip, mode, 0, 0)].join();
  c.params(16, [0xFF, 0, 0, 0, 0, 0, 0, 0, 3, 3, 1, 2, 4 | 8]); c.run(COMMAND.letter);
  c.params(13, [1]); c.run(COMMAND.scroll); const scrolled = flagsAt(rows - 1);
  c.box(0, 0, 8, 8); c.run(COMMAND.box); const boxed = flagsAt(0);
  check(`mode ${mode}: after a BRIGHT FLASH letter, BASIC's clear, scroll and box are still plain (the permanent flags, not parameter 28)`,
    afterLetter === '0,0,7' && scrolled === 0 && boxed === 0, `${afterLetter} ${scrolled} ${boxed}`);
  const bytes = [[0x38, 0], [0x78, 4], [0xB8, 8], [0xF8, 12]].map(([byte, want]) => {
    c.params(28, [12 - want]); c.set(VID.tempFromPerm, byte); c.run(COMMAND.clear);
    return chip.colours().permFlags === want && flagsAt(0) === want && pixelOf(chip, mode, 0, height - 1) === (want & 4 ? 15 : 7);
  });
  check(`mode ${mode}: each $4D write keeps bits 6 and 7 of its byte, and clears take BRIGHT and FLASH from them`, bytes.every(Boolean), bytes.join());
  // The lower lines' clear in BORDCR's colours (D2): save, set, clear, restore. The temporary colours are not touched.
  const wide = MODES[mode].colours === 256, ink = wide ? 200 : 9, paper = wide ? 100 : 12;
  c.params(26, [5, 6]); c.params(29, [ink, paper, 8]);
  c.set(VID.colourOp, COLOUR_OP.saveClear); c.params(29, [0, 1, 4]); c.run(COMMAND.clear);
  const border = [pixelOf(chip, mode, 0, 0), flagsAt(0)].join();
  c.set(VID.colourOp, COLOUR_OP.restoreClear); c.run(COMMAND.clear);
  const back = chip.colours();
  check(`mode ${mode}: $4F 7 and 8 save and restore the clearing colours and flags around a clear in others`,
    border === '9,4' && [back.tempInk, back.tempPaper, back.permInk, back.permPaper, back.permFlags].join() === [5, 6, ink, paper, 8].join()
      && pixelOf(chip, mode, 0, 0) === paper && flagsAt(0) === 8, `${border} ${Object.values(back).join()}`);
  c.chip.reset(); c.set(VID.regset, 1); c.set(VID.colourOp, COLOUR_OP.restoreClear);
  check(`mode ${mode}: reset: clearing colours 0 on 7, no flags, in the save too`, [chip.colours().permInk, chip.colours().permPaper, chip.colours().permFlags].join() === '0,7,0');
}
{
  const c = bare(), chip = c.chip;
  c.set(VID.mode, 2); c.set(VID.regset, 1); c.set(VID.window, 0);
  c.record(6, [1, 2, 0]); c.params(26, [3, 4, 0, 5, 6]); c.run(COMMAND.clear);
  check('mode 2, the ROM\'s set: clear still takes the window\'s paper, as before (*box in modes 1 and 2 writes window 0\'s record)', pixelOf(chip, 2, 0, 0) === 2);
}

// ---- the stock view in modes 3-6, and $4B, $4C and fill only in modes 1 and 2 -----------------------------------------
const lineAddress = (y) => 0x4000 | ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2);
for (const mode of NEW_MODES) {
  const c = bare(), chip = c.chip, at = (x, y) => pixelOf(chip, mode, x, y), tall = MODES[mode].rows === 48 ? 2 : 1;
  c.stock[0x5800] = 0x0A; c.stock[0x5AFF] = 0x56; c.stock[lineAddress(0)] = 0x80; c.stock[lineAddress(191) + 31] = 0x01;
  c.set(VID.mode, mode); c.set(VID.link, LINK.watch);
  const turnedOn = at(0, 0) === 2 && at(1, tall - 1) === 2 && at(2, 0) === 1 && at(511, 192 * tall - 1) === 14 && at(509, 192 * tall - 1) === 10 && at(0, tall) === 1;
  const records = [cellRecord(chip, mode, 1, tall - 1), cellRecord(chip, mode, 63, 24 * tall - 1)];
  check(`mode ${mode}: the stock view is watched and doubled to fill the screen, with the records of all the cells it covers`,
    turnedOn && records[0].ink === 2 && records[0].paper === 1 && records[1].ink === 14 && records[1].paper === 10 && records[1].flags === 4, records.map((r) => `${r.ink},${r.paper},${r.flags}`).join(' '));
  // "Latest drawing wins", also while the screen bank is in: nothing is held back until the bank closes.
  c.chip.bankShown(true);
  c.set(VID.window, 0);
  c.poke(0x5800, 0x1B);                                       // a stock write: ink 3, paper 3
  c.stub.follower.frame();                                    // the next frame draws it, the bank still in
  const written = at(0, 0) === 3;
  c.poke(0x5800, 0x24);                                       // another, then a command over it (the bank's: the ROM's set)
  c.params(29, [5, 5]); c.params(28, [0]); c.box(0, 0, 8, 8); c.run(COMMAND.box);
  c.chip.bankShown(false);
  c.stub.follower.frame();
  check(`mode ${mode}: latest drawing wins: a stock write shows, and a later command over it stays after the bank closes`, written && at(0, 0) === 5, `${written} ${at(0, 0)}`);
  // $4B, $4C and fill do nothing here: stock writes are only watched.
  c.chip.bankShown(true);
  c.set(VID.regset, 1); c.params(26, [6, 6, 0, 6, 6]);
  c.set(VID.coming, 0);
  for (let y = 0; y < 8; y++) c.poke(lineAddress(y) + 5, 0xFF);
  c.poke(0x5800 + 5, 0x01);
  c.set(VID.pixel, 0x80); c.poke(lineAddress(0) + 6, 0x80); c.poke(0x5800 + 6, 0x02);
  c.set(VID.colourOp, 6); c.poke(0x5800 + 7, 0x03);
  c.chip.bankShown(false);
  c.stub.follower.frame();
  check(`mode ${mode}: "a letter is coming", "a pixel is coming" and colour fill act only in modes 1 and 2 (here: plain watch)`,
    at(80, 0) === 1 && at(96, 0) === 2 && at(98, 0) === 0 && at(112, 0) === 0 && at(113, 0) === 0 && cellRecord(chip, mode, 14, 0).ink === 3 && chip.seen.pixels === 0 && chip.seen.filled === 0,
    [at(80, 0), at(96, 0), at(98, 0), at(112, 0)].join());
}

// ---- block copies give the same picture as the pixel-by-pixel path, and both what a plain reference gives -----------
// The reference knows nothing of the chip's clipping sums or its order of copying: it takes a copy of the picture as it
// was, and then goes through EVERY pixel (and cell) asked for, testing each on its own: inside the window where it is
// read and where it lands, and, for window 0, in no open window at either place. So a wrong clip in the chip, which
// both of its paths share, shows here.
function referenceOf(mode) {
  const { width, height, colours, cols, rows } = MODES[mode];
  const read = (chip) => {
    const pixels = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels[y * width + x] = pixelOf(chip, mode, x, y);
    return { pixels, records: Array.from({ length: cols * rows }, (_, n) => chip.record(n)), beyond: Buffer.from(chip.ram.slice(MODES[mode].lineBytes * height)) };
  };
  // windows: the records of 2 and 3 as [left, top, width, height] in cells. n: the window drawn in, 0 or 3.
  function apply(state, { op, n, box: [x, y, w, h], to: [tx, ty], scroll, windows, inks }) {
    const areas = [windows[2], windows[3]].map(([l, t, wide, high]) => ({ l: l * 8, t: t * 8, r: Math.min(width, (l + wide) * 8), b: Math.min(height, (t + high) * 8) }));
    const area = n === 0 ? { l: 0, t: 0, r: width, b: height } : areas[1];
    const wide = area.r - area.l, high = area.b - area.t;
    const open = (px, py) => n === 0 && areas.some((a) => a.r > a.l && a.b > a.t && px >= a.l && px < a.r && py >= a.t && py < a.b);
    // (px, py) counted from the window's corner: may it be read or written?
    const usable = (px, py) => px >= 0 && py >= 0 && px < wide && py < high && !open(area.l + px, area.t + py);
    const cellIndex = (px, py) => ((area.t + py) >> 3) * cols + ((area.l + px) >> 3);
    const shaded = (c, flags) => (flags & 4 && c < 8 ? c | 8 : c) & (colours - 1);
    const move = (x, y, w, h, tx, ty) => {
      const old = state.pixels.slice(), records = state.records.slice();
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
        if (usable(x + dx, y + dy) && usable(tx + dx, ty + dy)) state.pixels[(area.t + ty + dy) * width + area.l + tx + dx] = old[(area.t + y + dy) * width + area.l + x + dx];
      }
      if ([x, y, w, h, tx, ty].some((v) => v % 8)) return;
      for (let dy = 0; dy < h; dy += 8) for (let dx = 0; dx < w; dx += 8) {
        if (usable(x + dx, y + dy) && usable(tx + dx, ty + dy)) state.records[cellIndex(tx + dx, ty + dy)] = records[cellIndex(x + dx, y + dy)];
      }
    };
    const fill = (x, y, w, h, colour) => {
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) if (usable(x + dx, y + dy)) state.pixels[(area.t + y + dy) * width + area.l + x + dx] = shaded(colour, inks.flags);
      if ([x, y, w, h].some((v) => v % 8)) return;
      for (let dy = 0; dy < h; dy += 8) for (let dx = 0; dx < w; dx += 8) {
        if (usable(x + dx, y + dy)) state.records[cellIndex(x + dx, y + dy)] = { ink: shaded(inks.ink, inks.flags), paper: shaded(inks.paper, inks.flags), flags: inks.flags & 0x0C };
      }
    };
    if (op === COMMAND.copy) move(x, y, w, h, tx, ty);
    else if (op === COMMAND.box) fill(x, y, w, h, inks.ink);
    else {
      const by = Math.min(scroll, high >> 3) * 8;
      move(0, by, wide, high - by, 0, 0);
      fill(0, high - by, wide, by, inks.paper);
    }
  }
  // null, or what of the chip differs from the reference's state.
  function differs(chip, state) {
    const now = read(chip);
    const at = now.pixels.findIndex((v, i) => v !== state.pixels[i]);
    if (at >= 0) return `pixel ${at % width},${(at / width) | 0}: ${now.pixels[at]} for ${state.pixels[at]}`;
    const cell = now.records.findIndex((a, i) => { const b = state.records[i]; return a.ink !== b.ink || a.paper !== b.paper || a.flags !== b.flags; });
    if (cell >= 0) return `record of cell ${cell % cols},${(cell / cols) | 0}`;
    return now.beyond.equals(state.beyond) ? null : 'video memory beyond the picture';
  }
  return { read, apply, differs };
}
for (const mode of [1, 2, 3, 4, 5, 6]) {
  const fast = bare(), slow = bare();
  slow.chip.perPixel = true;
  const { width, height, cols, rows } = MODES[mode];
  const reference = referenceOf(mode);
  let seed = mode * 99, wrong = 0, copyCountsDiffer = 0, boxes = 0, example = '';
  const random = (n) => { seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF; return (seed >> 16) % n; };
  for (const c of [fast, slow]) c.set(VID.mode, mode);
  for (let i = 0; i < fast.chip.ram.length; i++) fast.chip.ram[i] = slow.chip.ram[i] = (i * 31 + (i >> 8) * 7 + mode) & 255;
  const same = () => {
    if (Buffer.compare(Buffer.from(fast.chip.ram.buffer), Buffer.from(slow.chip.ram.buffer)) !== 0) return false;
    for (let n = 0; n < cols * rows; n++) { const a = fast.chip.record(n), b = slow.chip.record(n); if (a.ink !== b.ink || a.paper !== b.paper || a.flags !== b.flags) return false; }
    return true;
  };
  const state = reference.read(fast.chip);
  for (let i = 0; i < 400; i++) {
    // Alignments in turn: any pixel, even pixels (whole bytes in 16 colours), whole cells. Windows open in half.
    const unit = [1, 2, 8][i % 3], round = (v) => Math.floor(v / unit) * unit;
    const x = round(random(width + 80) - 40), y = round(random(height + 40) - 20), w = round(random(i % 7 === 0 ? width + 40 : 150)), h = round(random(100));
    // Near moves make the overlaps, in all directions; some stay on the same lines.
    const tx = i % 2 ? round(random(width + 80) - 40) : x + round(random(41) - 20), ty = i % 5 === 0 ? y : i % 2 ? round(random(height + 40) - 20) : y + round(random(31) - 15);
    const open = i % 4 >= 2;
    const covering = [random(cols - 4), random(rows - 4), 1 + random(12), 1 + random(8)];
    const set = random(2), window = i % 11 === 0 ? 3 : 0, op = i % 6 === 5 ? COMMAND.box : i % 13 === 12 ? COMMAND.scroll : COMMAND.copy;
    const windows = { 2: open ? covering : [0, 0, 0, 0], 3: [3, 2, cols - 6, rows - 4] };
    const inks = window ? { ink: i % 16, paper: 9, flags: set ? 4 : 0 } : { ink: i % 16, paper: 9, flags: 8 };
    const results = [fast, slow].map((c) => {
      c.set(VID.window, 2); c.record(0, windows[2]);
      c.set(VID.window, 3); c.record(0, [...windows[3], 0, 0, i % 16, 9, set ? 4 : 0]);
      c.set(VID.window, window);
      if (!window) c.record(6, [i % 16, 9, 8]);
      c.box(x, y, w, h); c.to(tx, ty); c.params(13, [1 + (i % 5)]);
      const before = c.chip.seen.copies;
      c.run(op);
      return c.chip.seen.copies - before;
    });
    boxes++;
    reference.apply(state, { op, n: window, box: [x, y, w, h], to: [tx, ty], scroll: 1 + (i % 5), windows, inks });
    if (results[0] !== results[1]) copyCountsDiffer++;                 // both took the command as a copy, or neither
    const against = reference.differs(fast.chip, state);
    if (!same() || against) { wrong++; example ||= `#${i}: ${op} ${x},${y} ${w}x${h} to ${tx},${ty} window ${window} open ${open}: ${against ?? 'the two paths differ'}`; break; }
  }
  check(`mode ${mode}: block copies, fills and scrolls give the same picture and records as the pixel-by-pixel path and as the plain reference (${boxes} random boxes, overlaps both ways, with windows)`,
    wrong === 0 && copyCountsDiffer === 0 && boxes === 400, example);
}
{
  // The two paths are really two: told by which one ran (the chip counts the lines it moves and fills by blocks),
  // not by timing it, which a slow or busy computer would upset.
  const c = bare();
  c.set(VID.mode, 6); c.set(VID.window, 0);
  const blocks = () => { const before = c.chip.seen.blockLines; c.box(0, 8, 512, 376); c.to(0, 0); c.run(COMMAND.copy); const copied = c.chip.seen.blockLines - before; c.run(COMMAND.box); return [copied, c.chip.seen.blockLines - before - copied].join(); };
  const block = blocks(); c.chip.perPixel = true; const pixels = blocks();
  check('and the block path is the one in use: a mode 6 copy of 376 lines moves them as 376 blocks, a box fills by blocks; pixel by pixel uses none', block === '376,376' && pixels === '0,0', `${block} / ${pixels}`);
}

// ---- cell records by the mode: $5B, $5C ------------------------------------------------------------------------------
for (const mode of [2, 4, 6]) {
  const c = bare(), { cols, rows } = MODES[mode], bytes = cols * rows * 3;
  c.set(VID.mode, mode); c.set(VID.recordIndex, 0);
  for (let i = 0; i < bytes; i++) c.set(VID.recordData, i % 3 === 2 ? 4 : (i * 7) & 255);
  c.set(VID.recordData, 111);                                  // wraps to cell 0's ink
  c.set(VID.recordIndex, 0);
  const back = Array.from({ length: bytes }, () => c.get(VID.recordData));
  check(`mode ${mode}: $5C reads and writes the records of ${cols * rows} cells (${bytes} bytes), then goes round`,
    back[0] === 111 && back.slice(1).every((v, i) => v === ((i + 1) % 3 === 2 ? 4 : ((i + 1) * 7) & 255)) && c.chip.record(cols * rows - 1).flags === 4);
}

// ---- in a machine: the window at $E0 follows $48, and what the display shows -------------------------------------------
const slots = { ...PRESETS[0].slots, memory: 'plus-128k', video: 'scld2' };
function rig() {
  const m = machineFor(slots, { home: homeRom, ex: exRom });
  for (let i = 0; i < 200; i++) m.runFrame();
  const dev = m.bus.devices.find((d) => d.name === 'hardware registers');
  const out = (port, value) => dev.portWrite(port, value, m.bus.ticks);
  return {
    m,
    set(r, v) { out(SELECT_PORT, r); out(DATA_PORT, v); },
    get(r) { out(SELECT_PORT, r); return dev.portRead(DATA_PORT, m.bus.ticks); },
    poke(addr, value) { const c = addr >>> 13; m.bus.map.watch[c]?.beforeWrite(addr, m.bus.ticks, value); m.bus.map.write[c][addr & 0x1FFF] = value; },
    run(n) { for (let i = 0; i < n; i++) m.runFrame(); },
  };
}
{
  const p = rig(), m = p.m, video = m.added.video;
  for (let s = 0; s < 6; s++) p.set(MEM.slot + 2 + s, 0xE0 + s);            // $4000-$FFFF: the whole window
  let right = 0;
  for (let base = 0; base <= 58; base++) {
    p.set(VID.windowBase, base);
    for (let s = 0; s < 6; s++) p.poke(0x4000 + s * BANK_SIZE + base, base * 6 + s);
    if ([0, 1, 2, 3, 4, 5].every((s) => video.ram[(base + s) * BANK_SIZE + base] === ((base * 6 + s) & 255) && m.bus.peek(0x4000 + s * BANK_SIZE + base) === ((base * 6 + s) & 255))) right++;
  }
  check('$E0-$E5 show video memory banks $48 to $48+5, for every $48 from 0 to 58; each write of $48 remaps at once', right === 59, `${right} of 59`);
  p.set(VID.windowBase, 20);
  const described = m.added.memory.describe(2).kind;
  p.set(VID.windowBase, 0);
  check('the memory map names the bank behind the window', described === 'Video RAM bank $E0 (video memory bank 20)' && m.added.memory.describe(2).kind === 'Video RAM bank $E0', described);
  p.set(VID.windowBase, 30); m.reset(); p.run(5);
  for (let s = 0; s < 1; s++) p.set(MEM.slot + 5, 0xE0);
  check('Reset puts $48 back to 0 and keeps video memory', p.get(VID.windowBase) === 0 && m.bus.peek(0xA000) === video.ram[0] && video.ram[58 * BANK_SIZE + 5 * BANK_SIZE + 58] === ((58 * 6 + 5) & 255));
}

// The border goes through the palette in the picture modes: entry 0-7, the colour number the stock border would have.
{
  const p = rig(), m = p.m, video = m.added.video;
  const out = (port, v) => m.video.portWrite(port, v, m.bus.ticks);
  const rgbaAt = (n) => { const [r, g, b] = video.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
  const corners = () => { p.run(2); const f = m.video.frame(); return [f.rgba[0], f.rgba[f.rgba.length - 1]]; };
  const all = (want) => corners().every((v) => v === want);
  const entry = (n, r, g, b) => { p.set(VID.entry, n); for (const v of [r, g, b]) p.set(VID.colour, v); };
  p.run(1); out(0xFE, 2); const stockRed = corners()[0];
  entry(2, 10, 200, 90);
  check('border, mode 0: the stock colour, whatever the palette holds', all(stockRed));
  p.set(VID.mode, 1); entry(2, 10, 200, 90);
  check('border, a picture mode: palette entry 2 for port $FE value 2', all(rgbaAt(2)) && rgbaAt(2) !== stockRed);
  p.set(VID.mode, 6); entry(5, 1, 2, 3); out(0xFE, 5);
  check('border, a 384-line mode: both rows, entry 5', all(rgbaAt(5)));
  out(0xFF, 4 | (1 << 3)); entry(6, 77, 66, 55);
  check('border with port $FF bit 2: the ink\'s complement (6), not the port $FE value', all(rgbaAt(6)));
  out(0xFF, 0); p.set(VID.mode, 0); out(0xFE, 2);
  check('border back in mode 0: stock again', all(stockRed));
}

// What the beam shows. The frame is 640 x 240, a row for each of the 2068's lines; in modes 5 and 6 it is 640 x 480,
// two rows for each. A picture pixel 512 across is one column of the frame; 256 across, two.
const rgbaOf = (video, n) => { const [r, g, b] = video.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
function shownWrong(m, mode) {
  const { rgba, width, height } = m.video.frame(), video = m.added.video, pic = MODES[mode];
  const lineRows = pic.height === 384 ? 2 : 1, across = pic.width === 512 ? 1 : 2;
  if (width !== FRAME_W || height !== FRAME_H * lineRows || rgba.length !== width * height) return -1;
  let wrong = 0;
  for (let y = 0; y < pic.height; y++) for (let x = 0; x < pic.width; x++) {
    const want = rgbaOf(video, pixelOf(video, mode, x, y));
    for (let dx = 0; dx < across; dx++) if (rgba[(SCREEN_Y * lineRows + y) * width + SCREEN_X + x * across + dx] !== want) wrong++;
  }
  return wrong;
}
// The border in a frame of two rows a line: both rows of every line alike outside the picture, and one colour.
function borderRight(m) {
  const { rgba } = m.video.frame(), edge = rgba[0];
  for (let row = 0; row < TALL_FRAME_H; row++) {
    const picture = row >= 2 * SCREEN_Y && row < 2 * (SCREEN_Y + 192);
    for (let x = 0; x < FRAME_W; x++) {
      if (picture && x >= SCREEN_X && x < SCREEN_X + 512) continue;
      if (rgba[row * FRAME_W + x] !== edge) return false;
    }
  }
  return true;
}
check(`the frame's two shapes: ${FRAME_W} x ${FRAME_H}, and ${FRAME_W} x ${TALL_FRAME_H} with two rows for each 2068 line`, FRAME_H === 240 && TALL_FRAME_H === 480);
{
  const p = rig(), m = p.m;
  const stockFrame = Uint32Array.from(m.video.frame().rgba);
  check('mode 0 (the stock picture): the frame is 640 x 240, as before', m.video.frame().height === FRAME_H && stockFrame.length === FRAME_W * FRAME_H && new Set(stockFrame).size > 1);
  for (const mode of NEW_MODES) {
    testPicture(m.added.video, mode);
    p.run(2);
    const { width, height } = MODES[mode];
    const colours = new Set();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) colours.add(pixelOf(m.added.video, mode, x, y));
    const wrong = shownWrong(m, mode);
    check(`mode ${mode}: the display shows the test picture pixel for pixel (${width} x ${height}, ${colours.size} colours, frame 640 x ${m.video.frame().height})`,
      wrong === 0 && colours.size === MODES[mode].colours && (height === 192 || borderRight(m)), `${wrong} wrong`);
    // Single pixels at the corners and one apart: each is shown on its own.
    const c = m.added.video;
    const set = (x, y, v) => { c.write(VID.window, 0); c.write(VID.rindex, 6); c.write(VID.rdata, v); c.write(VID.pindex, 0); for (const b of [x & 255, x >> 8, y & 255, y >> 8]) c.write(VID.pdata, b); c.write(VID.command, COMMAND.point, m.bus.ticks); };
    for (const [x, y] of [[0, 0], [1, 1], [width - 1, height - 1], [width - 2, height - 2], [301, 101]]) set(x, y, 15);
    for (const [x, y] of [[1, 0], [0, 1], [width - 2, height - 1], [width - 1, height - 2], [301, 102]]) set(x, y, 0);
    p.run(2);
    check(`mode ${mode}: ... and neighbouring pixels and lines are told apart`, shownWrong(m, mode) === 0);
  }
  // FLASH by the display, in a cell far right and low down.
  const c = m.added.video;
  c.setMode(6); c.write(VID.window, 0); for (const [i, v] of [7, 1, 8].entries()) { c.write(VID.rindex, 6 + i); c.write(VID.rdata, v); }
  c.write(VID.pindex, 16); for (const b of [0xF0, 0xF0, 0xF0, 0xF0, 0x0F, 0x0F, 0x0F, 0x0F, 63, 47, 7, 1, 8]) c.write(VID.pdata, b);
  c.write(VID.command, COMMAND.letter, m.bus.ticks);
  const phases = new Set();
  for (let i = 0; i < 40; i++) {
    p.run(1);
    const { rgba } = m.video.frame(), at = (x, y) => rgba[(2 * SCREEN_Y + y) * FRAME_W + SCREEN_X + x];
    phases.add([at(504, 376), at(511, 376), at(504, 383)].map((v) => (v === rgbaOf(c, 7) ? 7 : v === rgbaOf(c, 1) ? 1 : -1)).join());
  }
  check('mode 6: FLASH is done by the display: the last cell\'s ink and paper change places, the bytes stay', phases.size === 2 && phases.has('7,1,1') && phases.has('1,7,7') && pixelOf(c, 6, 504, 376) === 7, [...phases].join(' / '));
  c.setMode(0); p.run(20);
  const back = m.video.frame();
  check('back in mode 0 the frame is 640 x 240 again, with the stock picture', back.height === FRAME_H && back.rgba.length === FRAME_W * FRAME_H && back.rgba.every((v, i) => v === stockFrame[i]));
}

// ---- the frame in which mode 5 or 6 is entered, the beam part way down it ------------------------------------------
// The second row of each line above the beam was never painted by the new mode: it must be the line's own first row
// (the old picture, doubled), not see-through and not left over from an earlier frame of two rows a line.
{
  const p = rig(), m = p.m, video = m.added.video;
  const enterAtHalf = (mode) => {
    p.run(2);
    while (m.bus.ticks - m.bus.frameStart < TICKS_PER_FRAME / 2) m.stepInstruction();
    p.set(VID.mode, mode);
    m.runFrame();                                              // the rest of this frame
    const { rgba, height } = m.video.frame();
    let clear = 0, unlike = 0;
    for (const v of rgba) if (v >>> 24 !== 0xFF) clear++;
    // The picture's lines above the beam (the top 60 of 192): both rows of each alike.
    if (height === TALL_FRAME_H) {
      for (let y = SCREEN_Y; y < SCREEN_Y + 60; y++) for (let x = 0; x < FRAME_W; x++) if (rgba[2 * y * FRAME_W + x] !== rgba[(2 * y + 1) * FRAME_W + x]) unlike++;
    }
    return { height, clear, unlike };
  };
  const good = (r) => r.height === TALL_FRAME_H && r.clear === 0 && r.unlike === 0;
  for (const mode of [5, 6]) {
    const fresh = rig(), first = (() => {
      fresh.run(2);
      while (fresh.m.bus.ticks - fresh.m.bus.frameStart < TICKS_PER_FRAME / 2) fresh.m.stepInstruction();
      fresh.set(VID.mode, mode);
      fresh.m.runFrame();
      const { rgba, height } = fresh.m.video.frame();
      return { height, clear: rgba.reduce((n, v) => n + (v >>> 24 !== 0xFF ? 1 : 0), 0) };
    })();
    check(`mode ${mode} entered half way down the first frame of two rows a line: no see-through pixel`, first.height === TALL_FRAME_H && first.clear === 0, `${first.clear} see-through`);
  }
  // An earlier tall frame with a picture in it, then the stock picture, video memory blanked, and mode 6 again.
  testPicture(video, 6);
  p.run(3);
  m.video.frame();
  p.set(VID.mode, 0);
  p.run(3);
  video.ram.fill(0);
  const again = enterAtHalf(6);
  check('mode 6 entered again part way down: no rows left from the earlier mode 6 frame', good(again), JSON.stringify(again));
  p.set(VID.mode, 0); p.run(2);
  const five = enterAtHalf(5);
  check('... and mode 5 the same', good(five), JSON.stringify(five));
}

// ---- BASIC still refuses modes 3-6 (step D2), and the 16-or-256-colour tests read the mode's colour count ----------
// Modes 3-6 cannot be reached from BASIC yet, so the two Z80 routines are run on their own, with a stand-in chip that
// answers the mode register. tv_col (rom-video/tell.asm): INK 200. colourok (bank-f2.asm): INK 200 in a window.
function runRoutine(image, org, start, registers, mode, stops) {
  const ram = new Uint8Array(0x10000);
  ram.set(image, org);
  let selected = 0;
  const bus = {
    fetch: (a) => ram[a], read: (a) => ram[a], write: (a, v) => { ram[a] = v; }, idle() {}, ack: () => 0xFF,
    in: (port) => ((port & 0xFF) === SELECT_PORT ? selected : (port & 0xFF) === DATA_PORT && selected === VID.mode ? mode : 0),
    out: (port, v) => { if ((port & 0xFF) === SELECT_PORT) selected = v; },
  };
  const cpu = createZ80(bus), s = cpu.state, STACK = 0x7F00, RETURN = 0x0123;
  ram[STACK] = RETURN & 255; ram[STACK + 1] = RETURN >> 8;
  Object.assign(s, { pc: start, sp: STACK, halted: 0, iff1: 0, iff2: 0, ...registers });
  for (let i = 0; i < 2000; i++) {
    for (const [name, at] of Object.entries(stops)) if (s.pc === at) return name;
    if (s.pc === RETURN) return 'returned';
    cpu.step();
  }
  return 'ran on';
}
{
  const video = build({ save: false });
  const symbols = Object.fromEntries([...readFileSync(new URL('../out/rom-video/build/bank.sym', import.meta.url), 'utf8').matchAll(/^([\w.]+):\s+EQU\s+0x([0-9A-F]+)/gmi)].map(([, k, v]) => [k, parseInt(v, 16)]));
  const answers = [1, 2, 3, 4, 5, 6].map((mode) => runRoutine(video.bank, 0x2000, symbols['b.tv_col'], { a: 0x10, d: 200 }, mode, { refused: 0x0008, taken: symbols['b.tv_col.any'] }));
  check('tv_col: INK 200 is refused in the 16-colour modes 1, 3 and 5 and taken in the 256-colour modes 2, 4 and 6',
    answers.join() === 'refused,taken,refused,taken,refused,taken', answers.join());
  check('roms/screen-bank.bin is what rom-video/tell.asm builds', Buffer.from(video.bank).equals(readFileSync(new URL('../roms/screen-bank.bin', import.meta.url))));
  const commands = buildCommands(homeRom);
  const f2 = commands.symbols[2];
  const asked = (ink) => [0, 1, 2, 3, 4, 5, 6].map((mode) => runRoutine(commands.banks[2], 0x2000, f2.colourok, { e: ink }, mode, { refused: f2.colourerror }));
  const results = asked(200);
  check('colourok (windows): INK 200 is refused in modes 0, 1, 3 and 5 and taken in modes 2, 4 and 6',
    results.join() === 'refused,refused,returned,refused,returned,refused,returned', results.join());
  const edge = [asked(15)[0], asked(16)[0]];
  check('colourok in mode 0: 0-15, as before step D1', edge.join() === 'returned,refused', edge.join());
  check('roms/commands.bin is what rom-ext/commands builds', Buffer.from(commands.rom).equals(readFileSync(new URL('../roms/commands.bin', import.meta.url))));
}

// ---- the demo: demos/scld2-modes.tap on the stock ROM ------------------------------------------------------------------
{
  const { org, bytes } = tapCode(new URL('../demos/scld2-modes.tap', import.meta.url));
  const run = (machineSlots) => {
    const m = machineFor(machineSlots, { home: homeRom, ex: exRom });
    for (let i = 0; i < 200; i++) m.runFrame();
    m.memory.ram.set(bytes, org);
    m.memory.ram.set([0x18, 0xFE], 0xFE00); m.memory.ram.set([0x00, 0xFE], 0xFDF0);
    Object.assign(m.cpu.state, { pc: org, sp: 0xFDF0, halted: 0, iff1: 1, iff2: 1 });
    return m;
  };
  const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
  const press = (m) => { m.keyboard.matrix[7] = 0x1E; frames(m, 5); m.keyboard.matrix[7] = 0x1F; frames(m, 5); };
  const m = run(slots), video = m.added.video;
  const shownModes = [];
  for (const mode of NEW_MODES) {
    frames(m, mode === 3 ? 150 : 150);
    const colours = new Set(m.video.frame().rgba).size, wrong = shownWrong(m, mode);
    shownModes.push(video.mode);
    check(`demo, mode ${mode}: its picture is on the screen, as drawn (${colours} colours shown), with its three lines of words (row 0, the 64-letter sentence, the last row) and the fan`,
      video.mode === mode && wrong === 0 && colours >= Math.min(MODES[mode].colours, 200) - 7 && video.seen.letters > 100 && video.seen.points > 1000,
      `mode ${video.mode}, ${wrong} wrong, ${video.seen.letters} letters, ${video.seen.points} points`);
    press(m);
  }
  frames(m, 60);
  const text = screenText(m).filter(Boolean).join(' | ');
  const dev = m.bus.devices.find((d) => d.name === 'hardware registers');
  const get = (r) => { dev.portWrite(SELECT_PORT, r, m.bus.ticks); return dev.portRead(DATA_PORT, m.bus.ticks); };
  check('demo: then the stock picture, slot 5 given back, $48 at 0 and the palette as Reset would', video.mode === 0 && get(MEM.slot + 5) === 0xFF && get(VID.windowBase) === 0
    && Array.from({ length: 256 }, (_, n) => n).every((n) => video.colour(n).join() === defaultColour(n).join()) && text.includes('DEMO DONE'), text);
  const none = run({ ...PRESETS[0].slots, memory: 'plus-128k' }); frames(none, 50);
  check('demo: says when there is no SCLD 2', screenText(none).join().includes('NO SCLD 2'));
}

done();
