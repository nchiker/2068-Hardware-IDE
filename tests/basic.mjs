// New BASIC commands on the UNCHANGED stock ROM, through ON ERR (needs sjasmplus). Each case is a tape that the
// ROM itself loads and runs.      node tests/basic.mjs
import { readFileSync } from 'node:fs';
import { PRESETS, machineFor } from '../core/config.js';
import { assemble, basicTape, START, HANDLER } from '../demos/basic-tape.mjs';
import { homeRom, exRom, screenText, checker } from './lib.mjs';

const { check, done } = checker();
const roms = { home: homeRom, ex: exRom };
const stock = PRESETS[0].slots, with128 = { ...stock, memory: 'plus-128k' };
const code = assemble();
const MARK = 40000;                                       // programs POKE here to say how far they got

function load(bytes, slots) {
  const m = machineFor(slots, roms);
  for (let i = 0; i < 200; i++) m.runFrame();
  const error = m.tape.insert(bytes);
  if (error) throw new Error(error);
  const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); for (let i = 0; i < 6; i++) m.runFrame(); m.keyboard.matrix.fill(0x1F); for (let i = 0; i < 6; i++) m.runFrame(); };
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);   // LOAD "" ENTER
  return m;
}
// Run until the screen says the program stopped (or the limit), then a little longer to see that it stays so.
function finish(m, want, limit = 6000) {
  let text = '';
  for (let i = 0; i < limit; i++) {
    m.runFrame();
    if (i % 25 === 0) { text = screenText(m).filter(Boolean).join(' | '); if (text.includes(want)) break; }
  }
  for (let i = 0; i < 100; i++) m.runFrame();
  return screenText(m).filter(Boolean).join(' | ');
}
const program = (name, lines, slots = with128) => {
  const m = load(basicTape(name, [START, [20, 'ON ERR GO TO 900'], ...lines, ...HANDLER], code), slots);
  return { m, marks: (n) => Array.from({ length: n }, (_, i) => m.bus.peek(MARK + i)) };
};

// ---- where does BASIC carry on? ---------------------------------------------------------------------------------
{
  const p = program('next', [[30, 'POKE 40000,1: MOVE "PUT",0: POKE 40001,2'], [40, 'POKE 40002,3: PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'REACHED');
  check('a command in the middle of a line: the rest of the line runs', p.marks(3).join() === '1,2,3' && !text.includes('ERROR '), `${p.marks(3)} ${text}`);
}
{
  const p = program('last', [[30, 'POKE 40000,1: MOVE "PUT",0'], [40, 'POKE 40001,2: PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'REACHED');
  check('a command that ends its line: the next line runs', p.marks(2).join() === '1,2' && !text.includes('ERROR '), `${p.marks(2)} ${text}`);
}
{
  const p = program('then', [[30, 'IF 1 THEN MOVE "PUT",0: POKE 40000,1'], [35, 'IF 0 THEN MOVE "PUT",1: POKE 40001,9'],
    [40, 'PRINT "a:b THEN": MOVE "PUT",2: POKE 40002,3: PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'REACHED');
  check('after THEN, and after a string holding ":" and THEN', p.marks(3).join() === '1,0,3' && !text.includes('ERROR '), `${p.marks(3)} ${text}`);
}

// ---- the number can be any expression ---------------------------------------------------------------------------
{
  const p = program('loop', [[30, 'FOR i=0 TO 15: CLS: PRINT : PRINT : PRINT "SCREEN ";i: MOVE "PUT",i: NEXT i'], [40, 'LET k=3: CLS: MOVE "GET",k*4+1: POKE 40000,i'], [50, 'PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'REACHED');
  check('a loop variable fills 16 banks; a sum picks the right one back', text.includes('SCREEN 13') && p.marks(1)[0] === 16 && !text.includes('ERROR '), `${p.marks(1)} ${text}`);
}
{
  const p = program('forms', [[30, 'CLS: PRINT : PRINT : PRINT "KEPT": LET n=7: MOVE "PUT",VAL "n+1"'], [40, 'CLS: MOVE "GET",(n+1)*2/2: POKE 40000,n+2*3'], [50, 'PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'REACHED');
  check('brackets, VAL and division; and BASIC reads its own numbers correctly afterwards', text.includes('KEPT') && p.marks(1)[0] === 13 && !text.includes('ERROR '), `${p.marks(1)} ${text}`);
}
{
  // The ROM's own rule: the nearest whole number.
  const p = program('round', [[30, 'CLS: PRINT : PRINT : PRINT "TWO": MOVE "PUT",2'], [40, 'CLS: MOVE "GET",24/10'], [50, 'PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'REACHED');
  check('a fraction goes to the nearest whole number (2.4 is bank 2)', text.includes('TWO') && !text.includes('ERROR '), text);
}
{
  // Many readings must not leave anything behind on the ROM's number stack.
  const p = program('leak', [[30, 'LET a=0: LET b=0: LET z=1: FOR i=1 TO 1: NEXT i: MOVE "PUT",z: LET a=PEEK 23653+256*PEEK 23654'], [40, 'FOR i=1 TO 200: MOVE "PUT",z+z: NEXT i'],
    [50, 'LET b=PEEK 23653+256*PEEK 23654: PRINT a;" ";b: IF a=b THEN POKE 40000,1'], [60, 'PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'REACHED', 20000);
  check('200 readings leave the ROM\'s number stack where it was', p.marks(1)[0] === 1, text);
}
{
  const p = program('repeat', [[30, 'FOR i=1 TO 40: MOVE "PUT",3: NEXT i'], [40, 'PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'REACHED');
  check('forty times in a loop', text.includes('REACHED') && !text.includes('ERROR '), text);
}

// ---- it moves the screen ----------------------------------------------------------------------------------------
{
  const p = program('screens', [[30, 'CLS: PRINT "PICTURE ONE": MOVE "PUT",0'], [40, 'CLS: PRINT "PICTURE TWO": MOVE "PUT",15'],
    [50, 'MOVE "get",0'], [60, 'ON ERR RESET: STOP']]);
  const text = finish(p.m, 'STOP statement');
  const ram = p.m.added.memory.ram;
  check('PUT fills the bank asked for, 6,912 bytes', ram.subarray(0, 6912).some((v, i) => i < 6144 && v) && ram.subarray(15 * 8192, 15 * 8192 + 6144).some(Boolean) && ram.subarray(6912, 8192).every((v) => v === 0));
  check('GET brings the first picture back (lower-case word too)', text.includes('PICTURE ONE') && !text.includes('PICTURE TWO'), text);
  check('slot 5 is left as it was', p.m.added.memory.slots[5] === 0xFF);
}

// ---- everything else must be reported, never retried for ever ----------------------------------------------------
for (const [label, line, slots] of [
  ['a bank that is not fitted', 'MOVE "PUT",16'],
  ['a word we do not know', 'MOVE "ZAP",0'],
  ['something after the number', 'MOVE "PUT",1,2'],
  ['a negative number', 'LET n=0: MOVE "PUT",n-1'],
  ['256', 'MOVE "PUT",256'],
  ['32768', 'MOVE "PUT",32768'],
  ['65536, which would wrap to 0', 'MOVE "PUT",65535+1'],
  ['a very large number', 'LET n=1000*100: MOVE "PUT",n*n*n'],
  ['no added memory', 'MOVE "PUT",0', stock],
]) {
  const p = program('bad', [[30, line], [40, 'POKE 40000,1: PRINT "REACHED": ON ERR RESET: STOP']], slots ?? with128);
  const text = finish(p.m, 'ERROR ');
  check(`reported, not carried on: ${label}`, text.includes('ERROR 19 IN LINE 30') && p.marks(1)[0] === 0, text);
}
for (const [label, line, error] of [
  ['an unknown variable', 'MOVE "PUT",q', 2],
  ['a string where a number belongs', 'MOVE "PUT","x"', 12],
  ['dividing by zero', 'MOVE "PUT",1/0', 6],
]) {
  const p = program('unread', [[30, line], [40, 'POKE 40000,1: PRINT "REACHED": ON ERR RESET: STOP']]);
  const text = finish(p.m, 'ERROR ');
  check(`the ROM's own error, naming the command's line: ${label}`, text.includes(`ERROR ${error} IN LINE 30`) && p.marks(1)[0] === 0, text);
}
{
  const p = program('other', [[30, 'PRINT 1/0'], [40, 'ON ERR RESET: STOP']]);
  const text = finish(p.m, 'ERROR ');
  check('an ordinary BASIC error is still reported', /ERROR \d+ IN LINE 30/.test(text) && !text.includes('ERROR 19'), text);
}

{
  const p = program('stops', [[30, 'POKE 40000,1: STOP']]);
  const text = finish(p.m, 'ERROR ');
  check('STOP is trapped too, so a program must say ON ERR RESET first', text.includes('ERROR 9 IN LINE 30'), text);
}

// ---- does the ROM accept the line when it is entered? -------------------------------------------------------------
// A tape load does not check syntax, entering a line does. So: load, stop, bring line 30 down with EDIT, press ENTER.
// An accepted line leaves the editing area (system variable E_LINE, $5C59) empty; a refused one stays there.
{
  const entered = (line) => {
    const m = load(basicTape('enter', [[10, 'STOP'], [30, line]], code), with128);
    finish(m, 'STOP statement');
    const word = (at) => m.bus.peek(at) | (m.bus.peek(at + 1) << 8);
    const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); for (let i = 0; i < 8; i++) m.runFrame(); m.keyboard.matrix.fill(0x1F); for (let i = 0; i < 40; i++) m.runFrame(); };
    m.memory.ram[0x5C49] = 30; m.memory.ram[0x5C4A] = 0;     // E_PPC: the line EDIT brings down
    press([0, 0], [3, 0]);                                   // CAPS SHIFT + 1 = EDIT
    const brought = m.bus.peek(word(0x5C59)) !== 0x0D;
    press([6, 0]);                                           // ENTER
    return { brought, accepted: m.bus.peek(word(0x5C59)) === 0x0D };
  };
  for (const line of ['MOVE "PUT",0', 'MOVE "GET",15: PRINT 1', 'MOVE "PUT",a*2+1']) {
    const r = entered(line);
    check(`the stock ROM accepts when entered: ${line}`, r.brought && r.accepted, JSON.stringify(r));
  }
  const control = entered('MOVE "PUT"');
  check('control: it refuses the same line without ",n"', control.brought && !control.accepted, JSON.stringify(control));
}

// ---- the demo tape as shipped -------------------------------------------------------------------------------------
{
  const m = load(new Uint8Array(readFileSync(new URL('../demos/basic-move.tap', import.meta.url))), with128);
  const text = finish(m, 'ADDED MEMORY');
  check('the demo runs to its end', text.includes('PICTURE TWO') && text.includes('BOTH CAME FROM ADDED MEMORY') && !text.includes('ERROR '), text);
}
done();
