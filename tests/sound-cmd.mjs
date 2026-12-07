// *sound (docs/STEP_I_PLAN.md, I3), typed with real keys.   node tests/sound-cmd.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { homeRom, checker } from './lib.mjs';
import { machine, type, chord, run, text, enter } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { hear, pitch, loud, still } from './sound-lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const two = (m) => m.added.sound2.regs;
// A line that stays running, so that what *sound set is not yet silenced by the report.
const running = (m, line, frames = 40) => { type(m, `${line}: {PAUSE} 0`); chord(m, ENTER); run(m, frames); };
const stop = (m) => { chord(m, ENTER); run(m, 40); };            // a key ends PAUSE 0

for (const speed of [1, 8]) { // the owner's typed test (plan section 4)
  const m = machine(built.rom, { speed });
  const first = [];
  m.sound.onRegisterWrite = (r, v) => first.push(`${r}=${v}`);
  type(m, '{SOUND} 0,170;1,0;7,62;8,15: *sound 2,0,254;1,0;7,62;8,15: {PAUSE} 180');
  chord(m, ENTER);
  run(m, 20);
  const heard = hear(m, 60);
  check(`${speed}x: while the line runs, the first chip sounds about 650 Hz`, loud(heard.a) && Math.abs(pitch(heard.a) - 650) < 5, `${pitch(heard.a).toFixed(1)} Hz`);
  check(`${speed}x: and the second chip about 434 Hz`, loud(heard.a2) && Math.abs(pitch(heard.a2) - 434) < 5, `${pitch(heard.a2).toFixed(1)} Hz`);
  check(`${speed}x: both for most of three seconds`, heard.a.filter((v) => v > 0.5).length > 15000 && heard.a2.filter((v) => v > 0.5).length > 15000);
  run(m, 150);
  hear(m, 5);                                                   // the amplifier's filter settles
  const after = hear(m, 20);
  check(`${speed}x: then "0 OK"`, text(m).includes('0 OK'), text(m));
  check(`${speed}x: and quiet`, still(after.a) && still(after.a2));
  check(`${speed}x: *sound wrote nothing to the first chip`, first.join() === '0=170,1=0,7=62,8=15,7=255', first.join());
}
{ // the forms
  const m = machine(built.rom);
  running(m, '*sound 1,8,9');
  check('chip 1: the stock AY gets the value', m.sound.regs[8] === 9 && two(m)[8] === 0);
  stop(m);
  running(m, '*sound 2,8,11');
  check('chip 2: the second AY gets it, the first does not', two(m)[8] === 11 && m.sound.regs[8] === 9);
  stop(m);
  running(m, '*sound 2,0,255;1,15;2,3;3,1;6,31;11,200;12,100;13,14');
  check('several pairs, in order', [0, 1, 2, 3, 6, 11, 12, 13].map((r) => two(m)[r]).join() === '255,15,3,1,31,200,100,14', two(m).join());
  stop(m);
  enter(m, '{LET} c=2: {LET} r=9: {LET} v=7');
  running(m, '*sound c,r,v*2;r+1,v-1');
  check('variables and expressions work', two(m)[9] === 14 && two(m)[10] === 6, `${two(m)[9]} ${two(m)[10]}`);
  stop(m);
  running(m, '*sound 2.0,8,3.4; 9 , 5');
  check('a rounded number and spaces', two(m)[8] === 3 && two(m)[9] === 5, `${two(m)[8]} ${two(m)[9]}`);
  stop(m);
  const ok = enter(m, '*sound 2,15,255');
  check('register 15 and value 255 are the last allowed', ok.includes('0 OK'), ok);
}
{ // errors
  const m = machine(built.rom);
  for (const bad of ['*sound 0,8,1', '*sound 3,8,1', '*sound 2,16,1', '*sound 2,8,256', '*sound 2,8,-1', '*sound -1,8,1', '*sound 1,16,1', '*sound 2,8,1;16,0']) {
    const shown = enter(m, bad);
    check(`${bad}: B Integer out of range`, shown.includes('B Integer out of range'), shown);
  }
  check('and nothing was written by the refused ones (register 0 untouched)', two(m)[0] === 0 && m.sound.regs[0] === 0);
}
for (const bad of ['*sound', '*sound 2', '*sound 2,8', '*sound 2,8,', '*sound 2,8,1;', '*sound 2,8,1;9', '*sound 2,8,1,9,2', '*sound "2",8,1']) {
  const m = machine(built.rom);
  type(m, `10 ${bad}`);
  chord(m, ENTER); run(m, 60);
  // A line the checker refuses is not stored: the program stays empty.
  const prog = m.memory.ram[23635] | (m.memory.ram[23636] << 8), vars = m.memory.ram[23627] | (m.memory.ram[23628] << 8);
  check(`${bad}: refused when the line is entered`, prog === vars, text(m));
}
{ // stored and listed, then run
  const m = machine(built.rom);
  enter(m, '10 *sound 2,0,254;1,0;7,62;8,15');
  enter(m, '20 {PAUSE} 0');
  const listed = enter(m, '{LIST}');
  check('a stored line lists as typed', /10 \*sound 2,0,254;1,0;7,62;8,15/i.test(listed.replace(/ \| (?=5)/, '')), listed);
  type(m, '{RUN}'); chord(m, ENTER); run(m, 20);
  const heard = hear(m, 30);
  check('and plays when run', Math.abs(pitch(heard.a2) - 434) < 5, `${pitch(heard.a2).toFixed(1)}`);
  stop(m);
  check('quiet at the end of the program', two(m)[7] === 0xFF && text(m).includes('0 OK'), text(m));
}
{ // the chosen register of $27 is left as the program had it
  const m = machine(built.rom);
  const shown = enter(m, '{OUT} 39,2: *sound 2,8,5: {PRINT} {IN} 39');
  check('*sound puts back the chosen hardware register', /(^|\| )2 \|/.test(shown), shown);
}
done();
