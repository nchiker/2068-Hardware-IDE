// Extension ROM, build steps 1 and 2 (docs/EXTENSION_ROM.md): BASIC goes into a ROM bank and comes back, and the
// bank calls stock ROM routines to read a number. On a copy of the stock ROM changed in memory only. Needs sjasmplus.      node tests/extension.mjs
import { readFileSync } from 'node:fs';
import { PRESETS, machineFor } from '../core/config.js';
import { EXTENSION_BANK, STOCK } from '../core/mapper.js';
import { SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { build, PATCHFROM, WAYIN, PATCHEND } from '../rom-ext/build.mjs';
import { basicTape } from '../demos/basic-tape.mjs';
import { homeRom, exRom, screenText, checker } from './lib.mjs';

const { check, done } = checker();
const stock = PRESETS[0].slots, with128 = { ...stock, memory: 'plus-128k' };
const romFile = new URL('../roms/ts2068-0.rom', import.meta.url);
const before = readFileSync(romFile);
const ext = build(homeRom, { probe: true });          // the way in, ROM calls and way out; MOVE itself: ext-move.mjs
const patched = { home: ext.home, ex: exRom }, plain = { home: homeRom, ex: exRom };
const fitted = (slots = stock) => machineFor(slots, patched, { extensionRom: ext.extension });
const MARK = 40000, SLOT1 = 1;
const run = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const text = (m) => screenText(m).filter(Boolean).join(' | ');

// ---- what is changed ---------------------------------------------------------------------------------------------
{
  const changed = [...ext.home.keys()].filter((i) => ext.home[i] !== homeRom[i]);
  check('the change fits the space', ext.stub.length <= PATCHEND - PATCHFROM, `${ext.stub.length} of ${PATCHEND - PATCHFROM} bytes`);
  check('no byte outside the stub is changed, and the ROM file is untouched',
    changed.every((i) => i >= PATCHFROM && i < PATCHFROM + ext.stub.length) && readFileSync(romFile).equals(before), `${changed.length} bytes differ`);
  check('the bank holds the same stub at the same place', ext.stub.subarray(WAYIN - PATCHFROM, ext.stubEnd - PATCHFROM).every((v, i) => ext.extension[WAYIN - 0x2000 + i] === v));
  check('the way out ends where the stock ROM has a RET', homeRom[ext.leaveAt] === 0xC9, `$${ext.leaveAt.toString(16)}`);
  const other = Uint8Array.from(homeRom); other[WAYIN + 5] ^= 1;
  let refused = '';
  try { build(other); } catch (error) { refused = error.message; }
  check('any other ROM is refused', refused.includes('not the stock one'), refused);
}

// ---- start-up is the same ------------------------------------------------------------------------------------------
{
  const snapshot = (m) => { run(m, 300); return Buffer.concat([Buffer.from(m.memory.ram.subarray(0x4000)), Buffer.from(JSON.stringify(m.cpu.state))]); };
  const want = snapshot(machineFor(stock, plain));
  for (const [label, m] of [['nothing fitted', machineFor(stock, patched)], ['added memory, no extension bank', machineFor(with128, patched)],
    ['the extension bank', fitted()], ['the extension bank and added memory', fitted(with128)]]) {
    check(`changed ROM, ${label}: RAM and processor after start-up as with the stock ROM`, snapshot(m).equals(want));
  }
}

// ---- BASIC programs ---------------------------------------------------------------------------------------------------
function load(m, lines) {
  run(m, 200);
  const error = m.tape.insert(basicTape('ext', lines, Uint8Array.from([0])));
  if (error) throw new Error(error);
  const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(m, 6); m.keyboard.matrix.fill(0x1F); run(m, 6); };
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);       // LOAD "" ENTER
  return m;
}
function finish(m, limit = 8000) {
  for (let i = 0; i < limit; i++) {
    m.runFrame();
    if (i % 50 === 0 && /\d:\d+$/.test(text(m))) break;                            // a report ends "line:statement"
  }
  run(m, 50);
  return text(m);
}
// Count the bank going into slot 1: arrivals from BASIC (the ROM's end of statement is on top of the stack, and B
// holds the token) apart from returns out of ROM routines; and count it going out.
function watch(m) {
  const seen = { in: 0, back: 0, out: 0, tokens: new Set() }, mapper = m.added.memory, write = mapper.write;
  mapper.write = (r, value, tick) => {
    if (r === 0x11 && value === EXTENSION_BANK) {
      const sp = m.cpu.state.sp;
      if ((m.bus.peek(sp) | (m.bus.peek(sp + 1) << 8)) === 0x1AB9) { seen.in++; seen.tokens.add(m.cpu.state.b); } else seen.back++;
    }
    if (r === 0x11 && value === STOCK) seen.out++;
    write(r, value, tick);
  };
  return seen;
}
const marks = (m, n) => Array.from({ length: n }, (_, i) => m.bus.peek(MARK + i)).join();

const COMMANDS = [[10, 'CLEAR 32767'], [20, 'POKE 40000,0: POKE 40001,0: POKE 40002,0'],
  [30, 'MOVE "PUT",1: POKE 40000,1: FORMAT "x",2: CAT "y",3: ERASE "z",4: POKE 40001,2'],
  [40, 'FOR i=1 TO 100: MOVE "a",i: NEXT i'],
  [50, 'IF 1 THEN MOVE "b:c",1: PRINT "THEN OK"'],
  [60, 'CAT "last on its line",1'],
  [70, 'FORMAT "x:y",VAL "3+4": POKE 40002,3: PRINT "REACHED": STOP']];
// The tape's LOAD "" CODE line is not needed here.
const program = (m) => load(m, [[10, 'CLEAR 32767: LOAD ""CODE'], ...COMMANDS.slice(1)]);

for (const [label, slots] of [['at 1x', stock], ['at 8x with added memory', { ...with128, speed: 8 }]]) {
  const m = program(fitted(slots)), seen = watch(m), screen = finish(m);
  check(`${label}: every command comes back, with no ON ERR`, marks(m, 3) === '1,2,3' && screen.includes('THEN OK') && screen.includes('REACHED') && screen.includes('STOP statement, 70:'), `${marks(m, 3)} ${screen}`);
  check(`${label}: 107 arrivals, two ROM calls each, every one back, slot 1 given back`, seen.in === 107 && seen.back === 214 && seen.out === 321 && m.added.memory.slots[SLOT1] === STOCK, `${seen.in} arrivals, ${seen.back} returns, ${seen.out} exits`);
  check(`${label}: B holds each command's token on the way in`, [...seen.tokens].sort((a, b) => a - b).join() === [0xCF, 0xD0, 0xD1, 0xD2].join(), [...seen.tokens].map((t) => t.toString(16)).join());
}

// ---- without the extension bank the changed ROM is the stock ROM -------------------------------------------------------
for (const word of ['CAT', 'FORMAT', 'MOVE', 'ERASE']) {
  const lines = [[10, 'CLEAR 32767: LOAD ""CODE'], [30, `${word} "x",2: PRINT "NOT HERE"`], [40, 'STOP']];
  const want = finish(load(machineFor(stock, plain), lines));
  const got = [machineFor(stock, patched), machineFor(with128, patched)].map((m) => finish(load(m, lines)));
  check(`no extension bank: ${word} reports what the stock ROM reports`, want.includes('Invalid I/O device, 30:1') && got.every((t) => t === want), `${want} / ${got.join(' / ')}`);
}
{
  // The stock ROM with the bank fitted but no stub must not use it.
  const m = load(machineFor(stock, plain, { extensionRom: ext.extension }), [[10, 'CLEAR 32767: LOAD ""CODE'], [30, 'MOVE "x",2'], [40, 'STOP']]);
  const seen = watch(m), screen = finish(m);
  check('control: without the stub the bank is never entered', seen.in === 0 && screen.includes('Invalid I/O device, 30:1'), screen);
}

// ---- ON ERR is the program's own again ------------------------------------------------------------------------------------
{
  const m = load(fitted(), [[10, 'CLEAR 32767: LOAD ""CODE'], [20, 'POKE 40000,0: ON ERR GO TO 900'],
    [30, 'MOVE "a",1: CAT "b",2: POKE 40000,PEEK 40000+1: PRINT 1/0'],
    [900, 'ON ERR RESET: PRINT "MY OWN HANDLER ";PEEK 23739: STOP']]);
  const screen = finish(m);
  check("a program's own ON ERR sees only its own errors; STOP is normal", marks(m, 1) === '1' && screen.includes('MY OWN HANDLER 6') && screen.includes('STOP statement, 900:'), screen);
}

// ---- entering a line is unchanged -------------------------------------------------------------------------------------------
{
  const entered = (rom, line) => {
    const m = load(machineFor(with128, rom, rom === patched ? { extensionRom: ext.extension } : {}), [[10, 'STOP'], [30, line]]);
    finish(m);
    const word = (at) => m.bus.peek(at) | (m.bus.peek(at + 1) << 8);
    const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(m, 8); m.keyboard.matrix.fill(0x1F); run(m, 40); };
    m.memory.ram[0x5C49] = 30; m.memory.ram[0x5C4A] = 0;
    press([0, 0], [3, 0]);                                                          // EDIT
    press([6, 0]);                                                                  // ENTER
    return m.bus.peek(word(0x5C59)) === 0x0D;
  };
  // The one difference: after the comma the changed ROM wants numbers, where the stock ROM takes anything.
  const after = ['MOVE "PUT",x$', 'MOVE "PUT",1,2,x$', 'MOVE "PUT",1,', 'MOVE "PUT",1;2'].map((line) => [entered(plain, line), entered(patched, line)]);
  check('entering lines: what follows the comma must now be numbers with commas between', after.every(([a, b]) => a && !b), JSON.stringify(after));
  const several = ['FORMAT "colour",1,2,3,4', 'FORMAT "colour",1+1,2*(3),4 : STOP'].map((line) => [entered(plain, line), entered(patched, line)]);
  check('entering lines: several numbers are accepted, and more of the line may follow', several.every(([a, b]) => a && b), JSON.stringify(several));
  const results = ['MOVE "PUT",1', 'MOVE "PUT"'].map((line) => [entered(plain, line), entered(patched, line)]);
  check('entering lines: the same ones are accepted and refused as with the stock ROM', JSON.stringify(results) === '[[true,true],[false,false]]', JSON.stringify(results));
}

// ---- interrupts at every step of the way in, in the bank and on the way out ----------------------------------------------------
{
  const m = program(fitted()), s = m.cpu.state;
  const inStub = () => s.pc >= WAYIN && s.pc < PATCHFROM + ext.stub.length + 3;
  const inBank = () => m.added.memory.slots[SLOT1] === EXTENSION_BANK;
  const places = new Set();
  let taken = 0, screen = '';
  const frames = () => m.bus.peek(0x5C78);
  const startFrames = frames();
  for (let step = 0; step < 30000000; step++) {
    // Interrupt at each address of interest the first two times it is reached.
    if (s.iff1 && (inStub() || inBank() || s.pc === ext.leaveAt)) {
      const key = `${inBank() ? 'bank' : 'rom'}:${s.pc}`;
      if (!places.has(`${key}:2`) && m.cpu.irq()) { places.add(places.has(`${key}:1`) ? `${key}:2` : `${key}:1`); taken++; }
    }
    m.stepInstruction();
    if (step % 100000 === 0) { screen = text(m); if (screen.includes('STOP statement, 70:')) break; }
  }
  const spots = [...places].filter((p) => p.endsWith(':1'));
  check('forced interrupts at every instruction of the way in, the bank and the way out: all comes back',
    marks(m, 3) === '1,2,3' && screen.includes('STOP statement, 70:') && taken > 40 && spots.some((p) => p.startsWith(`bank:${ext.leaveStart}`)) && spots.some((p) => p.startsWith(`rom:${ext.leaveAt}:`)) && spots.some((p) => p.startsWith(`rom:${ext.wayBack}:`)) && Object.values(ext.labels).filter((at) => at !== ext.labels.refuse).every((at) => spots.some((p) => p.startsWith(`bank:${at}:`))) && frames() !== startFrames,
    `${taken} interrupts at ${spots.length} places`);
}

// ---- step 2: the bank reads a number with the ROM's own routines ------------------------------------------------------------
// Run a program and note BC and the saved token each time the bank reaches "got".
function numbers(lines, { limit = 40000000 } = {}) {
  const m = load(fitted(), [[10, 'CLEAR 32767: LOAD ""CODE'], ...lines]), s = m.cpu.state, values = [], tokens = [];
  let screen = '';
  for (let step = 0; step < limit; step++) {
    if (s.pc === ext.labels.got && m.added.memory.slots[SLOT1] === EXTENSION_BANK) { values.push((s.b << 8) | s.c); tokens.push(m.bus.peek(s.sp + 1)); }
    m.stepInstruction();
    if (step % 100000 === 0 && /\d:\d+$/.test(text(m))) break;
  }
  run(m, 50);
  screen = text(m);
  return { m, values, tokens, screen };
}
{
  const r = numbers([[20, 'LET a=5: LET b=300'],
    [30, 'MOVE "x",0: MOVE "x",7: MOVE "x",a: MOVE "x",a+b: MOVE "x",(a+1)*b/2'],
    [40, 'CAT "x",VAL "a*a": FORMAT "x",PEEK 23606+256*PEEK 23607: ERASE "x",32767'],
    [50, 'MOVE "x",24/10: MOVE "x",26/10: FOR i=1 TO 3: MOVE "x",i*1000: NEXT i'],
    [60, 'STOP']]);
  const want = [0, 7, 5, 305, 900, 25, 15360, 32767, 2, 3, 1000, 2000, 3000];
  check('numbers, variables, sums, brackets, VAL, PEEK and a loop all arrive in BC; fractions go to the nearest', r.values.join() === want.join() && r.screen.includes('STOP statement, 60:'), `${r.values.join()} | ${r.screen}`);
  check('the token is still known after the ROM calls', r.tokens.join() === [0xD1, 0xD1, 0xD1, 0xD1, 0xD1, 0xCF, 0xD0, 0xD2, 0xD1, 0xD1, 0xD1, 0xD1, 0xD1].join(), r.tokens.map((t) => t.toString(16)).join());
}
{
  const r = numbers([[20, 'LET z=1: MOVE "x",z: FOR i=1 TO 1: NEXT i: LET a=0: LET b=0: MOVE "x",z+z: LET a=PEEK 23653+256*PEEK 23654'],
    [30, 'FOR i=1 TO 150: MOVE "x",z+z*2: NEXT i'], [40, 'LET b=PEEK 23653+256*PEEK 23654: IF a=b THEN PRINT "SAME"'], [50, 'STOP']]);
  check("150 more readings leave the ROM's number stack where it was", r.values.length === 152 && r.screen.includes('SAME'), `${r.values.length} | ${r.screen}`);
}
// Refused by the bank, and refused by the ROM's own routines: both name the command's line and statement, with no
// help from BASIC, and the stock ROM is back in slot 1.
for (const [label, line, report] of [
  ['a negative number', 'LET n=0: MOVE "x",n-1', 'J Invalid I/O device, 30:2'],
  ['32768', 'MOVE "x",32768', 'J Invalid I/O device, 30:1'],
  ['40000', 'MOVE "x",40000', 'J Invalid I/O device, 30:1'],
  ['65535', 'MOVE "x",65535', 'J Invalid I/O device, 30:1'],
  ['32767.6, which rounds up to 32768', 'MOVE "x",32767+6/10', 'J Invalid I/O device, 30:1'],
  ['65535+1, which would wrap to 0', 'MOVE "x",65535+1', 'J Invalid I/O device, 30:1'],
  ['a very large number', 'LET n=1000*100: MOVE "x",n*n*n', 'J Invalid I/O device, 30:2'],
  ['something after the number', 'MOVE "x",1,2', 'J Invalid I/O device, 30:1'],
  ['an unknown variable', 'PRINT : MOVE "x",q', '2 Variable not found, 30:2'],
  ['a string where a number belongs', 'MOVE "x","y"', 'C Nonsense in BASIC, 30:1'],
  ['dividing by zero', 'MOVE "x",1/0', '6 Number too big, 30:1'],
]) {
  const r = numbers([[30, `${line}: PRINT "CARRIED ON"`], [40, 'STOP']]);
  check(`stops with the ROM's report: ${label}`, r.screen.endsWith(report) && !r.screen.includes('CARRIED ON') && r.values.length === 0 && r.m.added.memory.slots[SLOT1] === STOCK, r.screen + (r.values.length ? ' | the bank got ' + r.values : ''));
}
{
  const r = numbers([[20, 'ON ERR GO TO 900'], [30, 'MOVE "x",q'], [40, 'STOP'],
    [900, 'ON ERR RESET: PRINT "CAUGHT ";PEEK 23739;" AT ";PEEK 23736: MOVE "x",42: STOP']]);
  check("a program's ON ERR gets the right line, and a command still works afterwards", r.screen.includes('CAUGHT 2 AT 30') && r.values.join() === '42', `${r.values} | ${r.screen}`);
}

// ---- does the interrupt routine READ anything in $2000-$3FFF? --------------------------------------------------------------
// Run it with each key down, once with the stock ROM there and once with a bank full of other bytes. Same result in
// RAM means it did not depend on what is there.
{
  const other = new Uint8Array(0x2000).fill(0x55);
  const afterInterrupts = (hide, row, bit, shift) => {
    const m = machineFor(stock, plain, { extensionRom: other }), s = m.cpu.state;
    run(m, 200);
    m.memory.ram.set([0xFB, 0x18, 0xFE], 0x9000);                                   // ei : jr $
    Object.assign(s, { pc: 0x9000, sp: 0x9F00, halted: 0 });
    m.stepInstruction(); m.stepInstruction();
    const dev = m.bus.devices.find((d) => d.name === 'hardware registers');
    if (hide) { dev.portWrite(SELECT_PORT, 0x11, m.bus.ticks); dev.portWrite(DATA_PORT, EXTENSION_BANK, m.bus.ticks); }
    m.keyboard.matrix[row] &= ~(1 << bit);
    if (shift) m.keyboard.matrix[shift[0]] &= ~(1 << shift[1]);
    // 60 frames with the key held: long enough for it to repeat.
    run(m, 60);
    return Buffer.from(m.memory.ram.subarray(0x4000, 0x9000)).toString('base64') + s.pc;
  };
  const differing = [], noKey = afterInterrupts(false, 0, 0, null).length && (() => {
    const m = machineFor(stock, plain, { extensionRom: other });
    run(m, 200);
    m.memory.ram.set([0xFB, 0x18, 0xFE], 0x9000);
    Object.assign(m.cpu.state, { pc: 0x9000, sp: 0x9F00, halted: 0 });
    run(m, 60);
    return Buffer.from(m.memory.ram.subarray(0x4000, 0x9000)).toString('base64') + m.cpu.state.pc;
  })();
  let tried = 0, noticed = 0;
  for (let row = 0; row < 8; row++) {
    for (let bit = 0; bit < 5; bit++) {
      for (const shift of [null, [0, 0], [7, 1]]) {                                 // alone, CAPS SHIFT, SYMBOL SHIFT
        tried++;
        const seenByRom = afterInterrupts(false, row, bit, shift);
        if (seenByRom !== noKey) noticed++;
        if (seenByRom !== afterInterrupts(true, row, bit, shift)) differing.push(`${row}.${bit}${shift ? '+' + shift.join('.') : ''}`);
      }
    }
  }
  check('control: the interrupt routine does notice the keys in this set-up', noticed > 100, `${noticed} of ${tried} cases leave RAM different from no key`);
  check('keys under interrupt give the same result with slot 1 filled with other bytes', differing.length === 0, `${tried} key cases, differing: ${differing.join(' ') || 'none'}`);
}
done();
