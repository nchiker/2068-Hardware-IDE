// Step J (docs/STEP_J_PLAN.md): the "@name" functions, through the function door, typed with real keys.   node tests/functions.mjs
// J1: @speed and @hit(n,m); what is refused, and that it is refused as stock does; errors, BREAK, ON ERR, interrupts.
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { DOOR, FN_ENTRY } from '../core/command-hw.js';
import { machine, enter, type, chord, run, text } from './commands-lib.mjs';
import { ENTER, BREAK } from './rom-compare/keymap.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const SLOTS = { speed: 8, memory: 'plus-128k', video: 'scld2' };
const fitted = (slots = SLOTS, rom = built.rom) => machine(rom, slots);
// Lines typed one after the other on one machine; the last screen is returned.
function session(lines, m = fitted(), frames = 100) {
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

// ---- a value, in the places a value can stand ----------------------------------------------------------------------------------
{
  const m = shows('PRINT @speed (panel at 8x)', ['{PRINT} @speed'], '8');
  check('  and it came through the function door', entries(m) > 0, `${entries(m)} entries`);
}
shows('PRINT @speed under *speed 2', ['*speed 2', '{PRINT} @speed'], '2');
shows('PRINT @SPEED in capitals', ['{PRINT} @SPEED'], '8');
shows('PRINT @speed()', ['{PRINT} @speed()'], '8');
shows('PRINT @speed ( ) with spaces', ['{PRINT} @speed ( )'], '8');
shows('PRINT @speed*2', ['{PRINT} @speed*2'], '16');
shows('PRINT -@speed;" ";2+@speed*3', ['{PRINT} -@speed;" ";2+@speed*3'], '-8 26');
shows('PRINT INT @speed;" ";(@speed)', ['{PRINT} {INT} @speed;" ";(@speed)'], '8 8');
shows('LET a=@speed', ['{LET} a=@speed: {PRINT} a'], '8');
shows('IF @speed=8 THEN', ['{IF} @speed=8 {THEN} {PRINT} "yes"'], 'yes');
shows('FOR i=1 TO @speed', ['{LET} t=0: {FOR} i=1 {TO} @speed: {LET} t=t+i: {NEXT} i: {PRINT} t'], '36');
shows('DEF FN body', ['10 {DEF FN} f(x)=x*@speed', '20 {PRINT} {FN} f(3)', '{RUN}'], '24');
shows('DATA and READ', ['10 {DATA} @speed,@speed+1', '20 {READ} a,b: {PRINT} a;" ";b', '{RUN}'], '8 9');
shows('VAL "@speed"', ['{PRINT} {VAL} "@speed"'], '8');
shows('1+VAL "@speed" (nothing is stacked while the string is checked)', ['{PRINT} 1+{VAL} "@speed"'], '9');
shows('10-VAL "@speed"', ['{PRINT} 10-{VAL} "@speed"'], '2');
shows('a VAL string is checked in a copy: a$ stays as typed', ['{LET} a$="@speed": {PRINT} {VAL} a$;" ";a$'], '8 @speed');
{
  const m = fitted();
  enter(m, '10 {INPUT} a: {PRINT} a*2');
  type(m, '{RUN}'); chord(m, ENTER); run(m, 40);
  const out = enter(m, '@speed', 100);
  check('INPUT answered "@speed": 16', out.startsWith('16 | ') && out.includes('0 OK'), out);
}

// ---- stored, listed, run ----------------------------------------------------------------------------------------------------------
{
  const m = fitted();
  enter(m, '10 {PRINT} @speed;" ";@hit(1,2)+@speed()');
  const listed = enter(m, '{LIST}');
  check('a stored line lists with the names in capitals', listed.replace(' | ', '').includes('10 PRINT  @SPEED;" ";@HIT(1,2)+@SPEED()'), listed);
  const bytes = program(m), five = (n) => [0x0E, 0, 0, n, 0, 0];
  const has = (seq) => bytes.some((_, i) => seq.every((v, j) => bytes[i + j] === v));
  check('  the stored line holds the hidden number copies after 1 and 2', has([0x31, ...five(1)]) && has([0x32, ...five(2)]), bytes.join(','));
  enter(m, '*mode 1');
  const out = enter(m, '{RUN}', 150);
  check('  and runs (mode 1, no sprite shown): 8 8', out.startsWith('8 8 | ') && out.includes('0 OK'), out);
}

// ---- @hit -----------------------------------------------------------------------------------------------------------------------
{
  const m = fitted();
  session(['*mode 1', '{PLOT} 0,0: {DRAW} 15,15', '*shape 0,0,0', '*sprite 1,100,100,0', '*sprite 2,100,100,0', '{CLS}'], m);
  shows('@hit(1,2): two sprites in one place', ['{PRINT} @hit(1,2)'], '1', '0 OK', m);
  shows('@hit(2,1)', ['{CLS}', '{PRINT} @hit(2,1)'], '1', '0 OK', m);
  shows('*hit says the same', ['{CLS}', '*hit 40000,1,2: {PRINT} {PEEK} 40000'], '1', '0 OK', m);
  shows('@hit(1,3): 3 is not shown', ['{CLS}', '{PRINT} @hit(1,3)'], '0', '0 OK', m);
  shows('a function in a function\'s argument: @hit(@hit(1,2),2)', ['{CLS}', '{PRINT} @hit(@hit(1,2),2)'], '1', '0 OK', m);
  shows('@hit(@speed-7,@hit(1,2)+1)', ['{CLS}', '{PRINT} @hit(@speed-7,@hit(1,2)+1)'], '1', '0 OK', m);
  shows('numbers from variables and a sum', ['{CLS}', '{LET} n=1: {PRINT} @hit(n,n+1)*5'], '5', '0 OK', m);
  shows('moved apart: 0', ['*sprite 2,200,100,0', '{CLS}', '{PRINT} @hit(1,2)'], '0', '0 OK', m);
  for (const bad of ['@hit(64,1)', '@hit(1,64)', '@hit(-1,1)']) {
    const { out } = session(['{CLS}', `{PRINT} ${bad}`], m);
    check(`${bad}: B Integer out of range`, out.includes('B Integer out of range'), out);
  }
}
for (const [name, slots, lines] of [['mode 0', SLOTS, []], ['no SCLD 2', { speed: 8 }, []]]) {
  const a = session([...lines, '{PRINT} @hit(1,2)'], fitted(slots)).out;
  const b = session([...lines, '*hit 40000,1,2'], fitted(slots)).out;
  check(`@hit in ${name}: J, as *hit`, a.includes('J Invalid I/O device') && b.includes('J Invalid I/O device'), `${a} / ${b}`);
}

// ---- inside "*" commands and the plain words -----------------------------------------------------------------------------------
{
  const m = fitted();
  const { out } = session(['*fill @speed*7'], m);
  check('*fill @speed*7 (a function inside a "*" command\'s number): the colours are 56', m.memory.ram[0x5800] === 56 && out.includes('0 OK'), out);
  enter(m, '10 *fill @speed+@speed');
  enter(m, '{RUN}');
  check('  stored and run: 16', m.memory.ram[0x5800] === 16, `${m.memory.ram[0x5800]}`);
  enter(m, '*speed 2');
  const kept = enter(m, '*speed @speed');
  check('*speed @speed', kept.includes('0 OK') && m.bus.base === 2, kept);
}
{
  const save = ['10 {REM}', '{SAVE} "c:t8"', '{NEW}'];
  const after = (lines) => session([...save, ...lines], fitted(), 200).out;     // NEW takes more than the usual frames
  const plain = after(['{ERASE} "c:t8"', '{CAT}']);
  const fn = after(['{ERASE} "c:t"+{STR$} @speed', '{CAT}']);
  const kept = after(['{CAT}']);
  check('ERASE "c:t"+STR$ @speed does what ERASE "c:t8" does', kept.includes('T8.TAP') && !plain.includes('T8.TAP') && fn === plain, `${fn} / ${plain} / ${kept}`);
  const arg = after(['{ERASE} "c:t"+{STR$} (@hit(1,2)+8)']);      // mode 0: @hit refuses, and with its own report
  check('a function with arguments inside ERASE reports its own error', arg.includes('J Invalid I/O device'), arg);
  const { m, out: saved } = session([...save, '*mode 1', '{CAT}'], fitted(), 200);
  const gone = session(['{ERASE} "c:t"+{STR$} (@hit(1,2)+8)', '{CLS}', '{CAT}'], m, 200).out;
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
  check('port $27 holds the program\'s register number after a function', out.startsWith('5 8 | '), out);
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
  session(['*mode 1', '10 {LET} t=0: {FOR} i=1 {TO} 1000: {LET} t=t+@speed+@hit(1,@hit(1,2)): {NEXT} i: {PRINT} t'], m);
  const frames = word(m, 23672);
  acks = inBank = sps.length = 0;
  type(m, '{RUN}'); chord(m, ENTER);
  for (let i = 0; i < 2000 && !text(m).includes('0 OK'); i += 10) run(m, 10);
  const out = text(m);
  check('1,000 turns with three functions each: 8000', out.startsWith('8000 | ') && out.includes('0 OK'), out);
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
  check('  port $27 is the program\'s, and the next function works', after.startsWith('5 8 | '), after);
}
done();
