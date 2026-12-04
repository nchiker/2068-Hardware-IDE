// Step E5 speed: 2,000 characters by PRINT #4 to a file against PRINT to the screen, and MOVE of a 48K file c: to c:, in frames (the program's
// own run, counted here). A measurement, not a pass/fail test (it fails only if something does not finish).      node tests/open-speed.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, text } from './commands-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const RESULT = 60000;
function frames(m, limit) {
  m.memory.ram[RESULT] = 0;
  let n = 0;
  while (m.memory.ram[RESULT] !== 1 && n < limit) { run(m, 1); n++; }
  return m.memory.ram[RESULT] === 1 ? n : -1;
}
const m = machine(rom, { memory: 'plus-128k' });
enter(m, '{OPEN #}4,"c:s"');
enter(m, `10 {FOR} i=1 {TO} 100: {PRINT} #4;"ABCDEFGHIJKLMNOPQRS": {NEXT} i: {POKE} ${RESULT},1`);
enter(m, '{GO TO} 10', 2);
const toFile = frames(m, 20000);
run(m, 50); enter(m, '{CLOSE #}4');
enter(m, `10 {FOR} i=1 {TO} 100: {POKE} 23692,255: {PRINT} "ABCDEFGHIJKLMNOPQRS": {NEXT} i: {POKE} ${RESULT},1`);
enter(m, '{GO TO} 10', 2);
const toScreen = frames(m, 20000); run(m, 50);
if (toScreen < 0) console.log(text(m));
check('2,000 characters finish both ways', toFile > 0 && toScreen > 0, `${toFile} ${toScreen}`);
console.log(`  2,000 characters (100 x PRINT of 19 + ENTER): PRINT #4 to a file ${toFile} frames, PRINT to the screen ${toScreen} frames`);
run(m, 50);
enter(m, '{SAVE} "c:big" {CODE} 16384,16384');           // 16K of bytes (a 48K file is three times this)
enter(m, `10 {POKE} ${RESULT},0: {MOVE} "c:big" {TO} "c:big2": {POKE} ${RESULT},1`);
enter(m, '{GO TO} 10', 2);
const mv = frames(m, 60000);
if (mv < 0) console.log(text(m));
check('MOVE of the 16K file finishes', mv > 0, String(mv));
console.log(`  MOVE "c:big" TO "c:big2" (16K, c: to c:): ${mv} frames (about ${(mv * 3).toFixed(0)} for 48K)`);
done();
