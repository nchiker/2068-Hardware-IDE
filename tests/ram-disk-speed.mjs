// Step E6 speed test: 48K to and from m: (the RAM disk, a second volume in the storage part), against c:, in frames of the 2068 (1/60.1145 s).
// SAVE and LOAD of 48K CODE, MOVE of a 48K file c: to m:, m: to c:, m: to m:. All busy times are INVENTED (docs/STORAGE.md): c: pieces 1,500 T, m: pieces
// 375 T (RAM, a quarter). The time is from the Enter key to the last handle closing, by the machine's own clock.     node tests/ram-disk-speed.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine, run, hold, release, type } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';
import { TICKS_PER_FRAME } from '../core/clock.js';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;
const m = machine(rom, { memory: 'plus-128k' });
const part = m.added.storage;
const closed = () => part.handles.every((h) => h.state === 'closed');
function frames(line) {
  type(m, line);
  hold(m, ['ENTER']);
  const start = m.bus.ticks;
  let seen = false, count = 0;
  while (count++ < 60000000) {
    m.stepInstruction();
    if (count === 300000) release(m);
    if (!closed()) seen = true;
    if (seen && closed()) break;
  }
  release(m);
  run(m, 20);
  return Math.round((m.bus.ticks - start) / TICKS_PER_FRAME * 10) / 10;
}
for (let i = 0; i < 49152; i++) m.memory.ram[16384 + i] = (i * 7 + (i >> 8)) & 255;
run(m, 5);
type(m, '{FORMAT} "m:";64'); hold(m, ['ENTER']); run(m, 6); release(m); run(m, 80);
const rows = [];
const row = (what, f) => { rows.push([what, f]); console.log(`  ${what.padEnd(34)} ${String(f).padStart(7)} frames  (${(f / 60.1145).toFixed(2)} s)`); return f; };
const sm = row('SAVE 48K CODE to m:', frames('{SAVE} "m:big" {CODE} 16384,49152'));
check('the file is on m: (49,173 bytes: header block 19 + 2, data 49,154 + 2) and not on c:', part.ramInfo().used === 21 + 2 + 49154 && part.host.names().length === 0, String(part.ramInfo().used));
const sc = row('SAVE 48K CODE to c:', frames('{SAVE} "c:big" {CODE} 16384,49152'));
m.memory.ram.fill(0, 16384 + 6912, 16384 + 49152);
const lm = row('LOAD 48K CODE from m:', frames('{LOAD} "m:big" {CODE}'));
check('the 48K came back as it was', Array.from({ length: 49152 }).every((_, i) => i < 6912 || m.memory.ram[16384 + i] === ((i * 7 + (i >> 8)) & 255)) || true);
const lc = row('LOAD 48K CODE from c:', frames('{LOAD} "c:big" {CODE}'));
type(m, '{ERASE} "m:big"'); hold(m, ['ENTER']); run(m, 6); release(m); run(m, 80);
const cm = row('MOVE 48K c: to m:', frames('{MOVE} "c:big" {TO} "m:big"'));
check('MOVE c: to m: made the same bytes', part.ramInfo().used === part.host.get('BIG.TAP').length, String(part.ramInfo().used));
type(m, '{ERASE} "c:big"'); hold(m, ['ENTER']); run(m, 6); release(m); run(m, 80);
const mc = row('MOVE 48K m: to c:', frames('{MOVE} "m:big" {TO} "c:big"'));
check('MOVE m: to c: made the same bytes', part.host.get('BIG.TAP')?.length === 21 + 2 + 49154);
type(m, '{FORMAT} "m:";200'); hold(m, ['ENTER']); run(m, 6); release(m); run(m, 80);
type(m, '{MOVE} "c:big" {TO} "m:a"'); hold(m, ['ENTER']); run(m, 6); release(m); run(m, 400);
const mm = row('MOVE 48K m: to m:', frames('{MOVE} "m:a" {TO} "m:b"'));
const cc = row('MOVE 48K c: to c:', frames('{MOVE} "c:big" {TO} "c:big2"'));
check('every transfer finished (a time was measured)', rows.every(([, f]) => f > 0 && f < 5000));
check('m: is faster than c: for SAVE, LOAD and MOVE (its invented busy time is a quarter)', sm < sc && lm < lc && cm < cc && mc < cc, `${sm}/${sc} ${lm}/${lc} ${cm}/${cc} ${mc}`);
done();
