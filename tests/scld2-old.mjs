// Modes 1 and 2 against the chip as it was before step D1: the same random register traffic into both, and the same
// picture memory, cell records, window records, answers, status and display must come out.   node tests/scld2-old.mjs
// The old chip is read from git (commit e926891), not kept as a second copy in the project, where it could be taken
// for the real one or drift. So this test needs git and the project's history. It is written, with its imports
// pointed at today's core/, to out/tests/ref/.
// Differences allowed, both meant:
//   1. command 10 now applies BRIGHT (colours 0-7 as given become 8-15): the old chip is given them already shaded;
//   2. every $4D write now sets the ROM's parameter 31, the permanent BRIGHT and FLASH: that one byte is not compared;
//   4. question $82's last byte, the pictures, is 2 now (step F; not compared).
//   3. a mode write now also ends a letter or pixel coming and colour fill, and sends $5B back to the first record:
//      after each mode write the old chip is told the same ($4C 0, $4F 0, $5B).
// Not compared: $40, which reads 3 now (the drawing commands).
// Not sent, because the old chip had none (step F: also command 6, $46, $47, $65): modes 3-6, $48, $49, $5D, commands 7 and 8, $4F operations 7 and 8.
// Window records keep their left column within 0-32 and top row within 0-24: beyond that, command 3 now refuses a
// window that lies wholly off the screen, where the old chip moved its cursor and drew nothing.
"use strict";
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createScld2, VID, COMMAND, QUESTION, STATUS } from '../core/scld2.js';
import { FRAME_W, SCREEN_X } from '../core/raster.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const OLD_COMMIT = 'e926891', RUNS = 600, STEPS = 400;
const ROOT = fileURLToPath(new URL('..', import.meta.url));

const source = execFileSync('git', ['show', `${OLD_COMMIT}:core/scld2.js`], { cwd: ROOT, encoding: 'utf8' });
const folder = new URL('../out/tests/ref/', import.meta.url);
mkdirSync(folder, { recursive: true });
const file = new URL(`scld2-${OLD_COMMIT}.mjs`, folder);
writeFileSync(file, source.replace(/from '\.\//g, `from '${new URL('../core/', import.meta.url).href}`));
const old = await import(file.href);

const stock = new Uint8Array(0x10000);                      // one stock screen for both
function chipOf(create) {
  const stub = { ram: stock, bus: null, flashing: false, runTo() {} };
  const chip = create(stub);
  return { chip, stub, set: (r, v) => chip.write(r, v & 255, 0), get: (r) => chip.read(r, 0) };
}

let seed = 1;
const random = (n) => { seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF; return (seed >> 8) % n; };
const pick = (list) => list[random(list.length)];
const lineAddress = (y) => 0x4000 | ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2);
const used = { letters: 0, pixels: 0, filled: 0, copies: 0, redraws: 0, repainted: 0, brightened: 0, commands: 0, answers: 0 };
const REGISTERS_READ = [VID.mode, VID.banks, VID.link, VID.regset, VID.pindex, VID.command, VID.window, VID.rindex, VID.aindex, VID.viewLeft, VID.viewTop, VID.viewScale];

function runOne(run, allow) {
  seed = run * 7919 + 17;
  stock.fill(0);
  for (let a = 0x4000; a < 0x5B00; a++) stock[a] = random(256);
  const before = chipOf(old.createScld2), now = chipOf(createScld2), both = [before, now];
  const set = (r, v) => { for (const c of both) c.set(r, v); };
  // The busy bit is left out: the chip of e926891 charged the engine's time in pixels and the watch nothing; the time is 8.1 and 8.2's.
  const get = (r) => { const [a, b] = both.map((c) => c.get(r) & (r === VID.command ? ~STATUS.busy : -1)); if (a !== b) throw new Error(`register $${r.toString(16)} reads ${a} and ${b}`); return a; };
  const poke = (addr, value) => { for (const c of both) c.stub.follower?.write(addr, value); stock[addr] = value; };
  const bank = (shown) => { for (const c of both) c.chip.bankShown(shown); };
  const setMode = (next) => { set(VID.mode, next); before.set(VID.pixel, 0); before.set(VID.colourOp, 0); before.set(VID.recordIndex, 0); };
  let mode = 1 + random(2), lastQuestion = 0;
  setMode(mode);
  set(VID.link, 1);

  const size = before.chip.ram.length;                       // the old chip's 48K; the new one's 512K
  const was = Buffer.from(before.chip.ram.buffer), is = Buffer.from(now.chip.ram.buffer);
  const blank = Buffer.alloc(is.length - size);
  const sameRam = () => was.equals(is.subarray(0, size));
  const nothingBeyond = () => blank.equals(is.subarray(size));
  const sameRecords = () => {
    for (let n = 0; n < 768; n++) { const a = before.chip.record(n), b = now.chip.record(n); if (a.ink !== b.ink || a.paper !== b.paper || a.flags !== b.flags) return false; }
    for (let n = 0; n < 8; n++) if (before.chip.windowRecord(n).join() !== now.chip.windowRecord(n).join()) return false;
    return true;
  };
  const sameColours = () => { const a = before.chip.colours(), b = now.chip.colours(); return ['tempInk', 'tempPaper', 'permInk', 'permPaper'].every((k) => a[k] === b[k]); };
  // One line of the display, as the beam asks for it, with FLASH in either phase.
  const sameLine = () => {
    if (!mode) return true;
    const sy = random(192), flashing = random(2) === 1;
    const [a, b] = both.map((c) => { const pixels = new Uint32Array(FRAME_W); c.stub.flashing = flashing; c.stub.picture(pixels, 0, sy, SCREEN_X, SCREEN_X + 512); c.stub.flashing = false; return pixels; });
    return a.every((v, i) => v === b[i]);
  };

  // Command n into both, the old chip given command 10's colours as the new one shades them.
  const command = (n) => {
    used.commands++;
    if (n !== COMMAND.letter || !mode || !allow) { set(VID.command, n); return; }
    const index = before.get(VID.pindex);
    before.set(VID.pindex, 26);
    const [ink, paper, flags] = [0, 1, 2].map(() => before.get(VID.pdata));
    const mask = mode === 2 ? 255 : 15, shade = (c) => (c < 8 ? c | 8 : c) & mask;
    const changed = (flags & 4) !== 0 && (ink < 8 || paper < 8);
    if (changed) { before.set(VID.pindex, 26); before.set(VID.pdata, shade(ink)); before.set(VID.pdata, shade(paper)); used.brightened++; }
    before.set(VID.pindex, index);
    before.set(VID.command, n);
    if (changed) { before.set(VID.pindex, 26); before.set(VID.pdata, ink); before.set(VID.pdata, paper); before.set(VID.pindex, index); }
    now.set(VID.command, n);
  };
  const params = (at, bytes) => { set(VID.pindex, at); for (const b of bytes) set(VID.pdata, b); };
  const signed = (v) => [v & 255, (v >> 8) & 255];
  const near = (n) => (random(4) === 0 ? 8 * random(n >> 3) : random(n));
  const colour = () => (random(2) ? random(8) : random(256));

  const actions = [
    () => { if (random(6) === 0) { mode = pick([0, 1, 2, 1, 2]); setMode(mode); } },
    () => set(VID.link, pick([1, 1, 1, 1, 0, 5, 9, 13])),
    () => bank(random(2) === 1),
    () => set(VID.regset, random(2)),
    () => { set(VID.window, pick([0, 0, 1, 2, 3, 7])); set(VID.rindex, 0); const bytes = [random(33), random(25), random(36), random(28), random(34), random(26), colour(), colour(), random(32)];
      const from = random(3) === 0 ? random(9) : 0; set(VID.rindex, from); for (const b of bytes.slice(from)) set(VID.rdata, b); },
    () => { set(VID.window, pick([0, 0, 0, 1, 2, 3, 7])); },
    () => { set(VID.window, 2 + random(6)); set(VID.rindex, 2); set(VID.rdata, 0); set(VID.window, 0); },          // close one
    () => { if (random(3) === 0) set(pick([VID.viewLeft, VID.viewTop, VID.viewScale]), random(3) === 0 ? random(30) : random(2)); },
    () => { for (let i = random(12); i >= 0; i--) poke(0x4000 + random(0x1B00), random(256)); },
    () => { for (const c of both) c.stub.follower?.frame(); },
    // A letter coming, now and then broken off by a write elsewhere.
    () => {
      if (random(3)) { bank(true); }
      set(VID.coming, random(2));
      const cell = random(768), rows = random(8) === 0 ? random(8) : 8;
      for (let y = 0; y < rows; y++) poke(lineAddress((cell >> 5) * 8 + y) + (cell & 31), random(256));
      poke(0x5800 + (random(10) === 0 ? random(768) : cell), random(256));
    },
    // A pixel coming.
    () => {
      if (random(3)) { bank(true); }
      set(VID.pixel, random(8) === 0 ? 0 : 0x80 >> random(8));
      const cell = random(768);
      poke(lineAddress((cell >> 5) * 8 + random(8)) + (cell & 31), random(256));
      poke(0x5800 + (random(10) === 0 ? random(768) : cell), random(256));
    },
    // The colour registers.
    () => set(pick([VID.tempFromPerm, VID.tempFromByte]), random(256)),
    () => set(VID.colourOp, random(7)),
    () => { for (let i = random(20); i >= 0; i--) poke(0x5800 + random(768), random(256)); },
    () => params(26, [colour(), colour(), random(32), colour(), colour()]),
    () => { const at = random(32); params(at === 13 || at === 14 ? 20 : at, [random(256), random(256)]); },      // not parameter 14: bit 7 is "copy from" now (step F)
    // Commands: a box or copy, a letter told in full, the cursor letter, clears, scrolls, questions.
    () => { const x = near(300) - 30, y = near(220) - 20; params(0, [...signed(x), ...signed(y), ...signed(near(280)), ...signed(near(200)), ...signed(random(2) ? x + random(41) - 20 : near(300) - 30), ...signed(random(2) ? y + random(31) - 15 : near(220) - 20)]);
      params(15, [random(2)]); command(pick([COMMAND.box, COMMAND.copy, COMMAND.copy])); },
    () => { params(16, [...Array.from({ length: 8 }, () => random(256)), random(34), random(26), colour(), colour(), random(16)]); command(COMMAND.letter); },
    () => { params(16, Array.from({ length: 8 }, () => random(256))); for (let i = random(6); i >= 0; i--) command(COMMAND.cursorLetter); },
    () => { params(13, [random(4) === 0 ? random(256) : random(4)]); command(pick([COMMAND.scroll, COMMAND.scroll, COMMAND.clear, COMMAND.stop, 15, 9, 16])); },     // numbers both chips refuse (12-14 are FILL, the string and CIRCLE now)
    () => { params(0, [...signed(random(270) - 5), ...signed(random(200) - 5)]); const q = pick([QUESTION.point, QUESTION.cell, QUESTION.screen]); command(q); if (mode) lastQuestion = q; set(VID.aindex, 0);
      for (let i = 0; i < 11; i++) { if (lastQuestion === QUESTION.screen && i === 8) for (const c of both) c.get(VID.adata); else get(VID.adata); }   // screen's byte 8, pictures: 1 then, 2 now (step F)
      used.answers++; },
    // The records read and written.
    () => { set(VID.recordIndex, 0); for (let i = random(60); i >= 0; i--) { if (random(2)) get(VID.recordData); else set(VID.recordData, random(256)); } },
  ];

  for (let step = 0; step < STEPS; step++) {
    const action = random(actions.length);
    actions[action]();
    for (const r of REGISTERS_READ) get(r);
    const wrong = !sameRam() ? 'picture memory' : !sameColours() ? 'current colours' : (step % 10 === 9 || step === STEPS - 1) && !sameRecords() ? 'cell or window records'
      : step % 25 === 24 && !sameLine() ? 'the display' : step === STEPS - 1 && !nothingBeyond() ? 'video memory beyond the old chip\'s 48K' : '';
    if (wrong) throw new Error(`${wrong} differ at step ${step}, action ${action}, mode ${mode}`);
  }
  // Both parameter sets, all but the ROM's byte 31.
  bank(false);
  for (const which of [0, 1]) {
    set(VID.regset, which); set(VID.pindex, 0);
    for (let i = 0; i < 32; i++) {
      const [a, b] = both.map((c) => c.get(VID.pdata));
      if (a !== b && !(allow && which === 1 && i === 31)) throw new Error(`parameter ${i} of set ${which} differs`);
    }
  }
  for (const key of Object.keys(used)) if (key in now.chip.seen) used[key] += now.chip.seen[key];
}

let failed = '', run = 0;
try { for (; run < RUNS; run++) runOne(run, true); } catch (error) { failed = `run ${run}: ${error.message}`; }
check(`modes 1 and 2: the same picture memory, records, windows, answers, registers and display as the chip of ${OLD_COMMIT}, in ${RUNS} runs of ${STEPS} random steps`,
  !failed, failed);
check('... the traffic reaches letters, pixels, colour fill, copies, redraws, held writes, questions and a BRIGHT command 10',
  Object.values(used).every((n) => n > 50), Object.entries(used).map(([k, v]) => `${k} ${v}`).join(', '));
// The comparison does see a difference: without the allowance for command 10, it must find one.
let seenWithout = '';
try { for (let i = 0; i < 20; i++) runOne(i, false); } catch (error) { seenWithout = error.message; }
check('... and it does find a difference: without the allowance for command 10\'s BRIGHT, within 20 runs', seenWithout !== '', seenWithout);

done();
