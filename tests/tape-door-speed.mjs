// Step E3 speed test: stock SAVE and LOAD of 48K of CODE and of the screen (SCREEN$) to c:, in frames, against tape.
// A frame is 1/60.1145 s of the 2068 (docs/STORAGE.md). A SAVE to c: skips stock's "Start tape" prompt, its key wait and its 50-frame wait between
// header and data (the two extra doors of core/command-hw.js); a tape SAVE still has all three.
// The tape row is stock's own tape SAVE of 2,000 bytes by this machine, scaled to the size (marked). All busy times are INVENTED (docs/STORAGE.md).
//   node tests/tape-door-speed.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine, enter, run, chord, hold, release, text, type } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';
import { FRAME_HZ, TICKS_PER_FRAME } from '../core/clock.js';

const { check, done } = checker();
const built = buildCommands(homeRom);
const SLOTS = { memory: 'plus-128k', video: 'scld2' };
const last = (m) => text(m).split(' | ').at(-1);
const fresh = () => machine(built.rom, SLOTS);
const secs = (frames) => (frames / FRAME_HZ).toFixed(1);

// SAVE a line (no key: the door skips stock's prompt and its 1 s wait): the frames (to a tenth) from the Enter key to the end of the data block.
function saveFrames(m, line) {
  type(m, line);
  hold(m, ['ENTER']);
  const start = m.bus.ticks, scratch = m.added.commands.scratch;
  let pending = false, count = 0;
  while (count++ < 40000000) {
    m.stepInstruction();
    if (count === 300000) release(m);
    if (scratch[0] === 1) pending = true;
    if (pending && scratch[0] === 0) break;
  }
  release(m);
  return Math.round((m.bus.ticks - start) / TICKS_PER_FRAME * 10) / 10;
}
// LOAD a line: the frames (to a tenth) from the Enter key to the file closing, by the machine's own clock.
function loadTimes(m, line) {
  const host = m.added.storage.host;
  type(m, line);
  hold(m, ['ENTER']);
  const start = m.bus.ticks;
  let opened = false, count = 0;
  while (count++ < 40000000) {
    m.stepInstruction();
    if (count === 300000) release(m);
    if (host.openFiles > 0) opened = true;
    if (opened && host.openFiles === 0) break;
  }
  release(m);
  return Math.round((m.bus.ticks - start) / TICKS_PER_FRAME * 10) / 10;
}

const rows = [];
{
  const m = fresh();
  for (let i = 0; i < 49152; i++) if (i < 6144 || i >= 16384) m.memory.ram[16384 + i] = (i * 7 + (i >> 8)) & 255;
  const t = saveFrames(m, '{SAVE} "c:big48" {CODE} 16384,49152');
  rows.push(['SAVE 48K CODE to c:', t, '', 'Enter to the end of the data', '']);
  check('48K SAVE finished and the file is on the disk', m.added.storage.host.get('BIG48.TAP')?.length === 21 + 2 + 49154, `${t}`);
  check('it takes less than 3 seconds (180 frames)', t > 0 && t < 180, `${t}`);
  const q = fresh();
  q.added.storage.host.put('BIG48.TAP', m.added.storage.host.get('BIG48.TAP'));
  enter(q, '{CLEAR} 29999', 30);
  const f = loadTimes(q, '{LOAD} "c:big48" {CODE} 30000');
  rows.push(['LOAD 35K CODE from c: (48K file, over a lowered RAMTOP)', f, f, 'Enter to the file closing', '']);
  check('the LOAD finished', f > 0 && f < 3000, `${f}`);
}
{
  const m = fresh();
  for (let i = 0; i < 6144; i++) m.memory.ram[16384 + i] = (i * 7 + (i >> 8)) & 255;
  const t = saveFrames(m, '{SAVE} "c:scr" {SCREEN$}');
  rows.push(['SAVE the screen (SCREEN$, 6,912 bytes) to c:', t, '', 'Enter to the end of the data', '']);
  const q = fresh();
  q.added.storage.host.put('SCR.TAP', m.added.storage.host.get('SCR.TAP'));
  const f = loadTimes(q, '{LOAD} "c:scr" {SCREEN$}');
  rows.push(['LOAD the screen from c:', f, f, 'Enter to the file closing', '']);
  check('the screen file is 21 + 2 + 6,914 bytes', m.added.storage.host.get('SCR.TAP').length === 21 + 2 + 6914, `${m.added.storage.host.get('SCR.TAP').length}`);
}
{
  // the tape: stock's own tape SAVE (no prefix) of 500 and of 2,500 bytes: frames = a fixed part (two pilot tones) + a part for each byte
  const frames = [];
  for (const size of [500, 2500]) {
    const m = fresh();
    for (let i = 0; i < size; i++) m.memory.ram[40000 + i] = (i * 7 + (i >> 8)) & 255;
    enter(m, `{SAVE} "tp" {CODE} 40000,${size}`, 30);
    chord(m, ['A']);
    let f = 0;
    for (; f < 6000 && !/0 OK/.test(last(m)); f++) run(m, 1);
    frames.push(f);
    check(`the tape SAVE of ${size} bytes finished`, /0 OK/.test(last(m)), `${f}`);
  }
  const slope = (frames[1] - frames[0]) / 2000, fixed = frames[0] - slope * 500;
  rows.push([`SAVE to tape, 48K (from ${frames[0]} and ${frames[1]} frames for 500 and 2,500 bytes: scaled)`, Math.round(fixed + slope * 49154), '', 'tape time scaled', '']);
  rows.push(['SAVE to tape, the screen (scaled the same way)', Math.round(fixed + slope * 6914), '', 'tape time scaled', '']);
}
console.log('\n' + 'what'.padEnd(66) + 'frames'.padStart(8) + 'seconds'.padStart(9) + '   note');
for (const [name, frames, own, note1, note2] of rows) {
  console.log(name.padEnd(66) + String(frames).padStart(8) + secs(frames).padStart(9) + '   ' + note1 + (own !== '' && own !== frames ? `; ${note2}: ${own} frames (${secs(own)} s)` : ''));
}
done();
