// Step J (docs/STEP_J_PLAN.md): the "@name" functions, through the function door, typed with real keys.   node tests/functions.mjs
// J1: @speed and @hit(n,m); what is refused, and that it is refused as stock does; errors, BREAK, ON ERR, interrupts.
// J2: @max, @banks, @frames (also across a carry), @touch and the touches kept for the other sprites.
// Machines are 1x (quick to run) unless the speed is what is checked: 2x where @speed's value is used in a sum, so that it differs from 1; 8x in
// the owner's test. No picture is painted except for the screen saved.
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { DOOR, FN_ENTRY } from '../core/command-hw.js';
import { machine, type, chord, run, text, paintLastOnly } from './commands-lib.mjs';
import { ENTER, BREAK } from './rom-compare/keymap.mjs';
import { MATRIX_KEY } from '../app/pc-keyboard.js';
import { homeRom, checker, screenText } from './lib.mjs';
import { save } from './motion-lib.mjs';

const { check, done } = checker();
paintLastOnly();
const built = buildCommands(homeRom);
const SLOTS = { speed: 1, memory: 'plus-128k', video: 'scld2' };
const TWICE = { ...SLOTS, speed: 2 }, FASTEST = { ...SLOTS, speed: 8 };
const fitted = (slots = SLOTS, rom = built.rom, draw = false) => machine(rom, slots, draw);
const twice = () => fitted(TWICE);
// A typed line, then ENTER: runs until a report is on the bottom line (typing had cleared the one before), or for `frames`.
const REPORT = /^[0-9A-Z] .*, \d+:\d+$/;
function enter(m, line, frames = 300) {
  type(m, line);
  chord(m, ENTER);
  for (let i = 0; i < frames && !REPORT.test(screenText(m)[23].trimEnd()); i += 5) run(m, 5);
  run(m, 5);
  return text(m);
}
// Lines typed one after the other on one machine; the last screen is returned.
function session(lines, m = fitted(), frames = 300) {
  let out = '';
  for (const l of lines) out = enter(m, l, frames);
  return { m, out };
}
const entries = (m) => m.added.commands.seen.entries[DOOR.function];
const word = (m, a) => m.memory.ram[a] | (m.memory.ram[a + 1] << 8);
const program = (m) => [...m.memory.ram.subarray(word(m, 0x5C53), word(m, 0x5C4B))];
// The screen starts with this (the lines of the screen joined by " | "), and ends with a report.
const shows = (name, lines, expected, report = '0 OK', m = fitted()) => {
  const { out } = session(lines, m);
  check(`${name}: ${expected}`, out.startsWith(`${expected} | `) && out.includes(report), out);
  return m;
};

// ---- the owner's typed test first (docs/STEP_J_PLAN.md section 5): "Classic + * commands", 8x, 48K + 128K ----------------------
{
  const m = fitted({ speed: 8, memory: 'plus-128k' }, built.rom, true);      // the owner's machine: no added video
  const lines = (s) => session([s], m).out.split(' | ').slice(0, -1);
  const one = lines('{PRINT} @speed;" ";@max;" ";@banks');
  check('1. PRINT @speed;" ";@max;" ";@banks shows 8 8 16', one.at(-1) === '8 8 16', text(m));
  const two = lines('*speed 2: {PRINT} @speed;" ";@max');
  check('2. *speed 2: PRINT @speed;" ";@max shows 2 8', two.at(-1) === '2 8', text(m));
  const three = Number(lines('{LET} a=@frames: {PAUSE} 60: {PRINT} @frames-a').at(-1));
  check('3. LET a=@frames: PAUSE 60: PRINT @frames-a shows about 60', three >= 58 && three <= 63, text(m));
  const four = lines('{PRINT} 1+{VAL} "@max"');
  check('4. PRINT 1+VAL "@max" shows 9', four.at(-1) === '9', text(m));
  save(m, 'functions', 'owner-test');
}

// ---- a value, in the places a value can stand ----------------------------------------------------------------------------------
const value = (name, lines, expected) => shows(name, lines, expected, '0 OK', twice());
{
  const m = value('PRINT @speed (panel at 2x)', ['{PRINT} @speed'], '2');
  check('  and it came through the function door', entries(m) > 0, `${entries(m)} entries`);
}
value('PRINT @speed under *speed 1', ['*speed 1', '{PRINT} @speed'], '1');
value('PRINT @SPEED in capitals', ['{PRINT} @SPEED'], '2');
value('PRINT @speed()', ['{PRINT} @speed()'], '2');
value('PRINT @speed ( ) with spaces', ['{PRINT} @speed ( )'], '2');
value('PRINT @speed*2', ['{PRINT} @speed*2'], '4');
value('PRINT -@speed;" ";3+@speed*5', ['{PRINT} -@speed;" ";3+@speed*5'], '-2 13');
value('PRINT INT @speed;" ";(@speed)', ['{PRINT} {INT} @speed;" ";(@speed)'], '2 2');
value('LET a=@speed', ['{LET} a=@speed: {PRINT} a'], '2');
value('IF @speed=2 THEN', ['{IF} @speed=2 {THEN} {PRINT} "yes"'], 'yes');
value('FOR i=1 TO @speed', ['{LET} t=0: {FOR} i=1 {TO} @speed: {LET} t=t+i: {NEXT} i: {PRINT} t'], '3');
value('DEF FN body', ['10 {DEF FN} f(x)=x*@speed', '20 {PRINT} {FN} f(3)', '{RUN}'], '6');
value('DATA and READ', ['10 {DATA} @speed,@speed+1', '20 {READ} a,b: {PRINT} a;" ";b', '{RUN}'], '2 3');
value('VAL "@speed"', ['{PRINT} {VAL} "@speed"'], '2');
value('1+VAL "@speed" (nothing is stacked while the string is checked)', ['{PRINT} 1+{VAL} "@speed"'], '3');
value('10-VAL "@speed"', ['{PRINT} 10-{VAL} "@speed"'], '8');
value('a VAL string is checked in a copy: a$ stays as typed', ['{LET} a$="@speed": {PRINT} {VAL} a$;" ";a$'], '2 @speed');
{
  const m = twice();
  enter(m, '10 {INPUT} a: {PRINT} a*3');
  type(m, '{RUN}'); chord(m, ENTER); run(m, 40);
  const out = enter(m, '@speed');
  check('INPUT answered "@speed": 6', out.startsWith('6 | ') && out.includes('0 OK'), out);
}

// ---- stored, listed, run ----------------------------------------------------------------------------------------------------------
{
  const m = twice();
  enter(m, '10 {PRINT} @speed;" ";@hit(1,2)+@speed()');
  const listed = enter(m, '{LIST}');
  check('a stored line lists with the names in capitals', listed.replace(' | ', '').includes('10 PRINT  @SPEED;" ";@HIT(1,2)+@SPEED()'), listed);
  const bytes = program(m), five = (n) => [0x0E, 0, 0, n, 0, 0];
  const has = (seq) => bytes.some((_, i) => seq.every((v, j) => bytes[i + j] === v));
  check('  the stored line holds the hidden number copies after 1 and 2', has([0x31, ...five(1)]) && has([0x32, ...five(2)]), bytes.join(','));
  enter(m, '*mode 1');
  const out = enter(m, '{RUN}');
  check('  and runs (mode 1, no sprite shown): 2 2', out.startsWith('2 2 | ') && out.includes('0 OK'), out);
}

// ---- @hit -----------------------------------------------------------------------------------------------------------------------
{
  const m = twice();
  session(['*mode 1', '{PLOT} 0,0: {DRAW} 15,15', '*shape 0,0,0', '*sprite 1,100,100,0', '*sprite 2,100,100,0', '{CLS}'], m);
  shows('@hit(1,2): two sprites in one place', ['{PRINT} @hit(1,2)'], '1', '0 OK', m);
  shows('@hit(2,1)', ['{CLS}', '{PRINT} @hit(2,1)'], '1', '0 OK', m);
  shows('*hit says the same', ['{CLS}', '*hit 40000,1,2: {PRINT} {PEEK} 40000'], '1', '0 OK', m);
  shows('@hit(1,3): 3 is not shown', ['{CLS}', '{PRINT} @hit(1,3)'], '0', '0 OK', m);
  shows('a function in a function\'s argument: @hit(@hit(1,2),2)', ['{CLS}', '{PRINT} @hit(@hit(1,2),2)'], '1', '0 OK', m);
  shows('@hit(@speed-1,@hit(1,2)+1)', ['{CLS}', '{PRINT} @hit(@speed-1,@hit(1,2)+1)'], '1', '0 OK', m);
  shows('numbers from variables and a sum', ['{CLS}', '{LET} n=1: {PRINT} @hit(n,n+1)*5'], '5', '0 OK', m);
  shows('moved apart: 0', ['*sprite 2,200,100,0', '{CLS}', '{PRINT} @hit(1,2)'], '0', '0 OK', m);
  for (const bad of ['@hit(64,1)', '@hit(1,64)', '@hit(-1,1)']) {
    const { out } = session(['{CLS}', `{PRINT} ${bad}`], m);
    check(`${bad}: B Integer out of range`, out.includes('B Integer out of range'), out);
  }
}
for (const [name, slots, lines] of [['mode 0', SLOTS, []], ['no SCLD 2', { speed: 1 }, []]]) {
  const a = session([...lines, '{PRINT} @hit(1,2)'], fitted(slots)).out;
  const b = session([...lines, '*hit 40000,1,2'], fitted(slots)).out;
  check(`@hit in ${name}: J, as *hit`, a.includes('J Invalid I/O device') && b.includes('J Invalid I/O device'), `${a} / ${b}`);
}

// ---- inside "*" commands and the plain words -----------------------------------------------------------------------------------
{
  const m = twice();
  const { out } = session(['*fill @speed*7'], m);
  check('*fill @speed*7 (a function inside a "*" command\'s number): the colours are 14', m.memory.ram[0x5800] === 14 && out.includes('0 OK'), out);
  enter(m, '10 *fill @speed+@speed+@speed');
  enter(m, '{RUN}');
  check('  stored and run: 6', m.memory.ram[0x5800] === 6, `${m.memory.ram[0x5800]}`);
  enter(m, '*speed 2');
  const kept = enter(m, '*speed @speed');
  check('*speed @speed', kept.includes('0 OK') && m.bus.base === 2, kept);
}
{
  const save = ['10 {REM}', '{SAVE} "c:t8"', '{NEW}'];
  const after = (lines) => session([...save, ...lines], fitted(FASTEST)).out;   // 8x: STR$ @speed is the "8" of the name
  const plain = after(['{ERASE} "c:t8"', '{CAT}']);
  const fn = after(['{ERASE} "c:t"+{STR$} @speed', '{CAT}']);
  const kept = after(['{CAT}']);
  check('ERASE "c:t"+STR$ @speed does what ERASE "c:t8" does', kept.includes('T8.TAP') && !plain.includes('T8.TAP') && fn === plain, `${fn} / ${plain} / ${kept}`);
  const arg = after(['{ERASE} "c:t"+{STR$} (@hit(1,2)+8)']);      // mode 0: @hit refuses, and with its own report
  check('a function with arguments inside ERASE reports its own error', arg.includes('J Invalid I/O device'), arg);
  const { m, out: saved } = session([...save, '*mode 1', '{CAT}']);
  const gone = session(['{ERASE} "c:t"+{STR$} (@hit(1,2)+8)', '{CLS}', '{CAT}'], m).out;
  check('and with arguments read through stock it still reaches ERASE', saved.includes('T8.TAP') && gone.includes('bytes free') && !gone.includes('T8.TAP'), `${saved} / ${gone}`);
}

// ---- refused ----------------------------------------------------------------------------------------------------------------------
// What is not ours must look exactly as on a machine without the new hardware: the same screen, the "?" in the same place.
const stockSame = (lines, name = lines.join(' / ')) => {
  const m = fitted(), a = session(lines, m).out, b = session(lines, fitted(SLOTS, null)).out;
  check(`${name}: as stock`, a === b && !a.includes('0 OK'), `${a} / ${b}`);
  return m;
};
for (const line of ['{PRINT} @', '{PRINT} @nope', '{PRINT} @speeds', '{PRINT} @spee', '{PRINT} @ speed', '{PRINT} @2', '{LET} a=@nope+1', '@speed', '*nope @speed']) stockSame([line]);
// No "@": the function door is never taken.
for (const line of ['{PRINT} 1+', '{PRINT} #', '{LET} a=*5']) check(`  ${line}: the function door stayed shut`, entries(stockSame([line])) === 0);
{
  const m = fitted();
  enter(m, '{PRINT} @speed');
  const before = entries(m), out = session(['{CLS}', '{CAT}'], m).out;
  check('CAT after a function line lists, and does not take the function door', out.includes('bytes free') && out.includes('0 OK') && entries(m) === before, out);
}
// A stray "@" inside CAT or ERASE: the function door, back to $0008, the words door, then stock.
for (const line of ['{ERASE} "c:t"+@nope', '{CAT} @nope', '{ERASE} @']) {
  const m = stockSame([line]);
  check(`  ${line}: through the function door and then the words door`, entries(m) > 0 && m.added.commands.seen.entries[DOOR.words] > 0, `${entries(m)}, ${m.added.commands.seen.entries[DOOR.words]}`);
}
stockSame(['{PRINT} {VAL} "@nope"']);
stockSame(['10 {INPUT} a', '{RUN}', '@nope'], 'INPUT answered "@nope"');
{
  const out = session(['{PRINT} @speed', '{PRINT} @hit(1,2)'], fitted(SLOTS, null)).out;
  check('without the command hardware "@" is refused', !out.includes('0 OK') && out.includes('?'), out);
}
for (const bad of ['@speed(1)', '"a"+@speed', '@speed+"a"', '@hit', '@hit()', '@hit(1)', '@hit(1,2,3)', '@hit 1,2', '@hit(1,2', '@hit("a",2)']) {
  const { out } = session([`{PRINT} ${bad}`]);
  check(`PRINT ${bad}: not accepted`, !out.includes('0 OK') && out.includes('?'), out);
}
{
  const { out } = session(['{PRINT} @speed(1)']);
  check('PRINT @speed(1): the "?" is at the "("', out.includes('@SPEED?(1)'), out);
  const inner = session(['{PRINT} @hit(1+,2)']).out;
  check('PRINT @hit(1+,2): the "?" is after "1+"', inner.includes('1+?,2'), inner);
}

// ---- errors, BREAK, ON ERR, interrupts, the stack and port $27 ---------------------------------------------------------------------
{
  const { out } = session(['10 {ON ERR} {GO TO} 100', '20 {PRINT} @hit(99,1)', '30 {STOP}', '100 {PRINT} "caught"', '{RUN}']);
  check('ON ERR catches B from a function', out.startsWith('caught | ') && out.includes('0 OK'), out);
}
{
  const { out } = session(['{OUT} 39,5: {LET} a=@speed: {PRINT} {IN} 39;" ";a']);
  check('port $27 holds the program\'s register number after a function', out.startsWith('5 1 | '), out);
  const b = session(['*mode 1', '{OUT} 39,5: {LET} a=@hit(1,2): {PRINT} {IN} 39;" ";a']).out;
  check('  and after one with arguments that asks the video chip', b.startsWith('5 0 | '), b);
}
{
  const m = fitted();
  const sps = [];
  let acks = 0, inBank = 0;
  m.bus.watchFetches([FN_ENTRY], () => { if (m.added.memory.command === 0) sps.push(m.cpu.state.sp); });
  const ack = m.bus.cpuBus.ack;
  m.bus.cpuBus.ack = () => { acks++; if (m.added.memory.command !== null) inBank++; return ack(); };
  session(['*mode 1', '10 {LET} t=0: {FOR} i=1 {TO} 1000: {LET} t=t+@speed+@hit(1,@hit(1,2)): {NEXT} i: {PRINT} t'], m);   // 1x: each turn adds 1
  const frames = word(m, 23672);
  acks = inBank = sps.length = 0;
  type(m, '{RUN}'); chord(m, ENTER);
  for (let i = 0; i < 8000 && !text(m).includes('0 OK'); i += 10) run(m, 10);
  const out = text(m);
  check('1,000 turns with three functions each: 1000', out.startsWith('1000 | ') && out.includes('0 OK'), out);
  check('  the stack is as deep on the last call as on the first', sps.length === 3000 && new Set(sps).size === 2, `${sps.length} calls, SP ${[...new Set(sps)].map((v) => v.toString(16))}`);
  check('  interrupts stayed on, some of them with the command bank in, and FRAMES counted', acks > 20 && inBank > 0 && word(m, 23672) > frames, `${acks} interrupts, ${inBank} in a bank`);
  check('  afterwards: no command bank shown', m.added.memory.command === null);
}
{
  const m = session(['*mode 1', '10 {OUT} 39,5', '20 {LET} a=@hit(@speed,@hit(1,2)): {GO TO} 20']).m;
  type(m, '{RUN}'); chord(m, ENTER); run(m, 50);
  const before = entries(m);
  run(m, 20);
  check('a loop of functions runs', entries(m) > before);
  chord(m, BREAK); run(m, 60);
  const out = text(m), stopped = entries(m);
  run(m, 30);
  check('BREAK stops it: L BREAK into program (or D), and no more calls', /[LD] BREAK/.test(out) && entries(m) === stopped, out);
  check('  no command bank shown', m.added.memory.command === null);
  const after = enter(m, '{CLS}: {PRINT} {IN} 39;" ";@speed');
  check('  port $27 is the program\'s, and the next function works', after.startsWith('5 1 | '), after);
}
{ // BREAK held while an argument is being worked out: stock finishes the statement, then reports
  const m = fitted({ speed: 1, video: 'scld2' });          // 1x on purpose: the argument must take many frames
  const slow = Array(12).fill('2^.5').join('+');
  session(['*mode 1', `10 {PRINT} @hit(1,1+0*(${slow})): {GO TO} 10`], m);
  type(m, '{RUN}'); chord(m, ENTER);
  const back = () => m.added.commands.seen.entries[DOOR.stock];
  let calls = entries(m);
  for (let i = 0; i < 100000 && entries(m) < calls + 2; i++) m.stepInstruction();     // just inside a second call
  calls = entries(m);
  const returns = back();
  for (const key of BREAK) { const { row, bit } = MATRIX_KEY[key]; m.keyboard.matrix[row] &= ~(1 << bit); }
  run(m, 5);
  check('BREAK held for 5 frames while the argument is still being worked out', back() === returns && entries(m) === calls, `${back() - returns} returns`);
  for (let i = 0; i < 300 && !text(m).includes('BREAK'); i++) run(m, 1);      // held until the report; longer would count as a key after it
  m.keyboard.matrix.fill(0x1F); run(m, 30);
  const out = text(m);
  check('  the statement ends first, then BREAK is reported, and no more calls', /[LD] BREAK/.test(out) && entries(m) === calls && out.startsWith('0 | '), out);
  check('  no command bank shown, and the next function works', m.added.memory.command === null && enter(m, '{CLS}: {PRINT} @speed').startsWith('1 | '), text(m));
}

// ==== J2 =================================================================================================================
// (@speed, @max, @banks together, *speed leaving @max, 1+VAL "@max" and @frames over PAUSE 60 are in the owner's test above.)
for (const [memory, speed, banks] of [['stock-48k', 1, 0], ['plus-512k', 2, 64], ['plus-1792k', 4, 224]]) {
  shows(`${memory} at ${speed}x`, ['{PRINT} @max;" ";@banks()'], `${speed} ${banks}`, '0 OK', fitted({ speed, memory }));
}
shows('@banks*8 in a sum', ['{PRINT} @banks*8+@max'], '130', '0 OK', twice());

// ---- @frames --------------------------------------------------------------------------------------------------------------------
const peeked = '({PEEK} 23672+256*{PEEK} 23673+65536*{PEEK} 23674)';
const number = (m) => Number(text(m).split(' | ')[0]);
{
  const m = fitted(FASTEST);                          // 8x: the tolerances below are a few frames
  enter(m, `{CLS}: {PRINT} ${peeked}-@frames`);
  check('@frames is the counter PEEK reads', number(m) >= -2 && number(m) <= 2, text(m));
  enter(m, '{CLS}: {POKE} 23674,0: {POKE} 23673,255: {POKE} 23672,240: {PAUSE} 60: {PRINT} @frames');
  check('across a carry into the third byte (from $00FFF0, PAUSE 60)', number(m) >= 65578 && number(m) <= 65584, text(m));
  enter(m, '{CLS}: {POKE} 23674,1: {POKE} 23673,0: {POKE} 23672,0: {LET} a=@frames: {PRINT} a;" ";a-65536<3;" ";a={INT} a');
  check('just above 65535 (a floating point number)', /^6553[6-8] 1 1 /.test(text(m)), text(m));
  enter(m, '{CLS}: {POKE} 23674,255: {POKE} 23673,255: {POKE} 23672,0: {PRINT} @frames');
  check('near the top of 24 bits', number(m) >= 16776960 && number(m) <= 16776964, text(m));
  enter(m, `{CLS}: {PRINT} ${peeked}-@frames`);
  check('  and still what PEEK reads', Math.abs(number(m)) <= 2, text(m));
}
{ // a carry that lands between the reads: the third byte is read again
  const m = fitted(FASTEST);
  let torn = 0;
  m.bus.watchReads([0x5C78], () => {
    if (m.added.memory.command !== 0 || torn) return;
    torn++;
    m.memory.ram.set([0, 0, 1], 0x5C78);
  });
  enter(m, '{POKE} 23674,0: {POKE} 23673,255: {POKE} 23672,255: {PRINT} @frames');
  check('a carry between the two reads is not torn: 65536, not 0 or 131071', torn === 1 && number(m) >= 65536 && number(m) <= 65540, `${torn} ${text(m)}`);
}

// ---- @touch ---------------------------------------------------------------------------------------------------------------------
// Mode 2, background colour 0. Sprites 1 and 2 touch each other, 3 touches a green box, 4 and 5 touch each other on another. Then all are
// hidden, so nothing new is touched while the answers are asked for.
const touchScene = ['{PAPER} 0: {INK} 6: {CLS}', '*box 20,20,16,16: *shape 0,20,20', '{CLS}: *touch 60000,0', '{INK} 4: *box 150,80,16,16: *box 200,80,16,16'];
const touchAgain = ['*sprite 1,100,80,0: *sprite 2,100,80,0: *sprite 3,150,80,0: *sprite 4,200,80,0: *sprite 5,200,80,0', '{PAUSE} 3: *hide 1: *hide 2: *hide 3: *hide 5: *hide 4: {PAUSE} 3'];   // 5 first: never shown without 4
const touching = () => { const m = fitted(); session(['*mode 2', ...touchScene, ...touchAgain], m); return m; };
const ask = (m, what) => { enter(m, `{CLS}: {PRINT} ${what}`); return text(m).split(' | ')[0]; };
const asked = (name, m, what, expected) => { const got = ask(m, what); check(`${name}: ${what} -> ${expected}`, got === expected, text(m)); };
{
  const m = touching();
  asked('sprite 1 touched a sprite', m, '@touch(1)', '1');
  asked('sprite 2\'s answer was kept', m, '@touch(2)', '1');
  asked('sprite 1 has been told', m, '@touch(1)', '0');
  asked('sprite 3 touched the picture', m, '@touch(3)', '2');
  // Of two sprites in one place only the lower number's pixels show, and only those touch the picture (the chip's rule).
  asked('4 touched both, 5 under it only the sprite; each told once', m, '@touch(4);" ";@touch(5);" ";@touch(4)', '3 1 0');
  asked('a sprite that was never shown', m, '@touch(0);" ";@touch(63)', '0 0');
}
{
  const m = touching();
  asked('first one', m, '@touch(1)', '1');
  enter(m, '*touch 60000');
  const got = [0, 1, 2, 3, 4, 5].map((n) => m.memory.ram[60000 + n]).join();
  check('*touch after @touch gives the kept ones, not the one told', got === '0,0,1,2,3,1', got);
  asked('and *touch told them all', m, '@touch(2);" ";@touch(3);" ";@touch(4)', '0 0 0');
}
{
  const m = touching();
  enter(m, '10 {PRINT} @touch(1)');
  asked('a line with @touch that was only typed took nothing; VAL checks its string without asking', m, '{VAL} "@touch(1)"', '1');
  asked('a function in the argument', m, '@touch(@touch(2)+2)', '2');
  enter(m, '*sprite 2,60,60,0');
  asked('@hit(@touch(2),2) with touches kept', m, '@hit(@touch(2),2)', '0');
}
{
  const m = touching();
  asked('before a mode change', m, '@touch(1)', '1');
  enter(m, '*mode 1');
  asked('*mode forgets the kept ones', m, '@touch(2);" ";@touch(3)', '0 0');
}
{
  const m = touching();
  asked('before *mode with the same number', m, '@touch(1)', '1');
  enter(m, '*mode 2');
  asked('*mode with the same number forgets them too', m, '@touch(2)', '0');
}
{
  const m = touching();
  asked('before an OUT of another mode', m, '@touch(1)', '1');
  enter(m, '{OUT} 39,65: {OUT} 47,1');
  asked('a mode written by OUT: the next ask sees it and forgets them', m, '@touch(2)', '0');
}
{
  const m = touching();
  asked('before an OUT of the same mode', m, '@touch(1)', '1');
  enter(m, '{OUT} 39,65: {OUT} 47,2');
  asked('the SAME mode written by OUT keeps them (a stated limit)', m, '@touch(2)', '1');
  enter(m, '{NEW}', 300);
  enter(m, '*mode 2');
  asked('after NEW nothing is kept', m, '@touch(3)', '0');
}
{ // the index into the command hardware's 256 bytes (register $33) stays where the program put it, also inside a statement
  const m = fitted();
  enter(m, '*mode 2');
  asked('register $33 after @touch', m, '0: {OUT} 39,51: {OUT} 47,100: {LET} a=@touch(1): {PRINT} {AT} 0,0;{IN} 47', '100');
  enter(m, '{OUT} 39,51: {OUT} 47,100: {OUT} 39,52: {OUT} 47,7: {OUT} 47,@touch(1)+9');
  asked('and bytes written around a function are side by side', m, '0: {OUT} 39,51: {OUT} 47,100: {OUT} 39,52: {PRINT} {AT} 0,0;{IN} 47;" ";{IN} 47', '7 9');
}
for (const bad of ['@touch(64)', '@touch(-1)']) {
  const m = fitted();
  const { out } = session(['*mode 2', `{PRINT} ${bad}`], m);
  check(`${bad}: B Integer out of range`, out.includes('B Integer out of range'), out);
}
for (const [name, slots] of [['mode 0', SLOTS], ['no SCLD 2', { speed: 1 }]]) {
  const { out } = session(['{PRINT} @touch(1)'], fitted(slots));
  check(`@touch in ${name}: J`, out.includes('J Invalid I/O device'), out);
}
{ // all six in a loop: the stack stays, the answers stay
  const m = fitted();
  const sps = [];
  m.bus.watchFetches([FN_ENTRY], () => { if (m.added.memory.command === 0) sps.push(m.cpu.state.sp); });
  session(['*mode 2', '10 {LET} t=0: {FOR} i=1 {TO} 200: {LET} t=t+@speed+@max+@banks+@touch(1)+@hit(1,2)+(@frames>0): {NEXT} i: {PRINT} t'], m);
  sps.length = 0;
  type(m, '{RUN}'); chord(m, ENTER);
  for (let i = 0; i < 8000 && !text(m).includes('0 OK'); i += 10) run(m, 10);
  check('200 turns with all six: 3800', text(m).startsWith('3800 | '), text(m));
  check('  1,200 calls, each as deep on the machine stack as on the first turn', sps.length === 1200 && sps.every((v, i) => v === sps[i % 6]), `${sps.length}, ${[...new Set(sps)]}`);
}
done();
