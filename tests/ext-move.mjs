// Extension ROM commands done by the ROM bank (MOVE, FORMAT "mode" and "colour", ERASE "screen"), and the pieces
// the lab loads. The way
// in, the ROM calls and the way out are tested by tests/extension.mjs. Needs sjasmplus.      node tests/ext-move.mjs
import { readFileSync } from 'node:fs';
import { PRESETS, machineFor, bootsStockRom, memoryMap } from '../core/config.js';
import { EXTENSION_BANK } from '../core/mapper.js';
import { withExtension, WAYIN } from '../core/extension-rom.js';
import { build } from '../rom-ext/build.mjs';
import { basicTape, tokenize, EXTENSION_DEMO, VIDEO_DEMO } from '../demos/basic-tape.mjs';
import { homeRom, exRom, screenText, checker } from './lib.mjs';

const { check, done } = checker();
const stock = PRESETS[0].slots, with128 = { ...stock, rom: 'stock-ext', memory: 'plus-128k' };
const file = (name) => new Uint8Array(readFileSync(new URL(`../roms/${name}`, import.meta.url)));
const built = build(homeRom);
const roms = await withExtension({ home: homeRom, ex: exRom }, file('extension-stub.bin'), file('extension.bin'));

// ---- the pieces the lab loads ---------------------------------------------------------------------------------------
check('the saved pieces are the ones the source builds today',
  Buffer.from(file('extension-stub.bin')).equals(Buffer.from(built.stub)) && Buffer.from(file('extension.bin')).equals(Buffer.from(built.extension)));
check('the lab makes the same changed ROM, and leaves the stock one alone', Buffer.from(roms.home).equals(Buffer.from(built.home)) && roms.home[WAYIN] !== homeRom[WAYIN] && homeRom[WAYIN] === 0xC3);
{
  const other = Uint8Array.from(homeRom); other[0x100] ^= 1;
  const refused = await withExtension({ home: other, ex: exRom }, built.stub, built.extension).then(() => '', (error) => error.message);
  check('a HOME ROM that differs anywhere is refused', refused.includes('stock HOME ROM only'), refused);
}
check('it starts, in the lab\'s own start-up check, at 1x and 8x', bootsStockRom(with128, roms).boots && bootsStockRom({ ...with128, speed: 8 }, roms).boots);

// ---- BASIC programs, loaded by the ROM from tape ----------------------------------------------------------------------
const run = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const text = (m) => screenText(m).filter(Boolean).join(' | ');
function load(bytes, slots = with128) {
  const m = machineFor(slots, roms);
  run(m, 200);
  const error = m.tape.insert(bytes);
  if (error) throw new Error(error);
  const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(m, 6); m.keyboard.matrix.fill(0x1F); run(m, 6); };
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);       // LOAD "" ENTER
  return m;
}
const ENDED = /, \d+:\d+$/;
function finish(m, limit = 8000) {
  for (let i = 0; i < limit; i++) { m.runFrame(); if (i % 50 === 0 && ENDED.test(text(m))) break; }
  run(m, 50);
  return text(m);
}
const program = (lines, slots) => load(basicTape('move', lines, null), slots);
const bank = (m, n, from = 0, to = 6912) => Buffer.from(m.added.memory.ram.subarray(n * 8192 + from, n * 8192 + to));
const TWO = 'CLS: PRINT : PRINT : PRINT "FIRST": MOVE "PUT",0: CLS: PRINT : PRINT : PRINT "SECOND": MOVE "PUT",15';

{
  const m = program([[10, TWO], [20, 'MOVE "GET",0: STOP']]), screen = finish(m);
  check('PUT and GET move the screen, with no setup lines at all', screen.includes('FIRST') && !screen.includes('SECOND') && screen.includes('STOP statement, 20:'), screen);
  check('PUT fills the bank asked for with 6,912 bytes and no more', bank(m, 0, 0, 6144).some(Boolean) && bank(m, 15, 0, 6144).some(Boolean) && !bank(m, 0).equals(bank(m, 15)) && bank(m, 0, 6912, 6916).toString() === 'SCR1' && bank(m, 0, 6916, 8192).every((v) => v === 0) && bank(m, 1, 0, 8192).every((v) => v === 0));
}
{
  const m = program([[10, TWO], [20, 'LET a$="get": LET n=5: MOVE a$,n*3'], [30, 'MOVE "P"+"UT",VAL "n+2": MOVE "g"+"ET",0'], [40, 'STOP']]), screen = finish(m);
  check('the word can be a string variable or a sum, in either case; the number any expression', screen.includes('FIRST') && screen.includes('STOP statement, 40:') && bank(m, 7).subarray(0, 6144).equals(bank(m, 15).subarray(0, 6144)), screen);
}
for (const [label, line, slots] of [
  ['a bank that is not fitted', 'MOVE "PUT",16'],
  ['bank 300', 'MOVE "PUT",300'],
  ['bank 256, whose low byte is 0', 'MOVE "PUT",256'],
  ['a negative bank', 'LET n=0: MOVE "PUT",n-1'],
  ['a word we do not know', 'MOVE "ZAP",0'],
  ['two letters', 'MOVE "PU",0'],
  ['four letters', 'MOVE "PUTS",0'],
  ['an empty word', 'MOVE "",0'],
  ['no added memory', 'MOVE "PUT",0', { ...with128, memory: 'stock-48k' }],
  ['CAT', 'CAT "PUT",0'], ['FORMAT', 'FORMAT "PUT",0'], ['ERASE', 'ERASE "PUT",0'],
  ['one number too many', 'MOVE "PUT",0,0'],
]) {
  const m = program([[10, `${line}: PRINT "CARRIED ON"`], [20, 'STOP']], slots), screen = finish(m);
  const untouched = !m.added.memory.ram.some(Boolean);
  check(`stops with the stock report, nothing moved: ${label}`, /J Invalid I\/O device, 10:\d$/.test(screen) && !screen.includes('CARRIED ON') && untouched && m.added.memory.slots.every((s) => s === 0xFF), screen);
}

// ---- FORMAT and ERASE: the SCLD 2 from BASIC ----------------------------------------------------------------------------
const video = { ...with128, video: 'scld2' };
const vram = (m) => m.added.video.ram;
const palette = (v) => Array.from({ length: 256 }, (_, n) => v.colour(n).join()).join(' ');
const resetPalette = palette(machineFor({ ...with128, video: 'scld2' }, roms).added.video);
const all = (bytes, from, to, value) => bytes.subarray(from, to).every((v) => v === value);
{
  const m = program([[10, 'FORMAT "mode",2: POKE 40000,PEEK 40000'], [20, 'ERASE "screen",200: STOP']], video), screen = finish(m);
  check('mode 2, then ERASE fills all 48K of the picture with the colour', screen.includes('STOP statement, 20:') && m.added.video.mode === 2 && all(vram(m), 0, 49152, 200) && m.added.memory.slots.every((n) => n === 0xFF), screen);
}
{
  const m = program([[10, 'FORMAT "Mode",2: ERASE "Screen",255'], [20, 'FORMAT "MODE",1: ERASE "SCREEN",5: STOP']], video), screen = finish(m);
  check('in mode 1 ERASE puts the colour in both halves of 24K, and leaves the rest', screen.includes('STOP statement, 20:') && m.added.video.mode === 1 && all(vram(m), 0, 24576, 0x55) && all(vram(m), 24576, 49152, 255), screen);
}
{
  const m = program([[10, 'FORMAT "mode",1: ERASE "screen",15: ERASE "screen",0: FORMAT "mode",0: STOP']], video), screen = finish(m);
  check('colour 0 erases, mode 0 brings the stock picture back, and BASIC can be read again', screen.includes('STOP statement, 10:') && m.added.video.mode === 0 && all(vram(m), 0, 49152, 0), screen);
}
{
  const m = program([[10, 'LET e=7: LET w$="colour": FORMAT w$,e,10,20,30: FORMAT "col"+"or"+"",0,0,0,0'], [20, 'STOP']], video), screen = finish(m);
  check('"color" is not a word: only the spelling agreed', screen.endsWith('J Invalid I/O device, 10:4') && m.added.video.colour(7).join() === '10,20,30', screen);
}
{
  const m = program([[10, 'FORMAT "colour",0,1,2,3: FORMAT "colour",255,250,128,VAL "2+2": FOR i=16 TO 20: FORMAT "colour",i,i,i*2,i*3: NEXT i: STOP']], video), screen = finish(m);
  const c = (n) => m.added.video.colour(n).join();
  check('FORMAT "colour" sets the entry asked for to red, green, blue, in that order', screen.includes('STOP statement, 10:') && c(0) === '1,2,3' && c(255) === '250,128,4' && [16, 17, 18, 19, 20].every((i) => c(i) === `${i},${i * 2},${i * 3}`), `${c(0)} / ${c(255)} / ${c(20)} ${screen}`);
}
{
  const m = program([[10, 'OUT 39,21: OUT 47,2: OUT 39,25: OUT 47,112: FORMAT "mode",2: ERASE "screen",9'], [20, 'STOP']], video), screen = finish(m);
  check("ERASE gives back the program's own slot and write protection, and works through them", screen.includes('STOP statement, 20:') && m.added.memory.slots[5] === 2 && m.added.memory.read(0x19) === 112 && all(vram(m), 0, 49152, 9) && bank(m, 2, 0, 8192).every((v) => v === 0), `${m.added.memory.slots} ${screen}`);
}
{
  const m = program([[10, 'CLEAR 32767: POKE 33000,11: POKE 41000,22: POKE 50000,33'], [20, 'FORMAT "mode",2: ERASE "screen",77: FORMAT "mode",0: PRINT PEEK 33000;" ";PEEK 41000;" ";PEEK 50000: STOP']], video), screen = finish(m);
  check('ordinary RAM under the window is not touched by ERASE', screen.includes('11 22 33'), screen);
}
{
  const m = program([[10, 'FORMAT "mode",2: ERASE "screen",33: STOP']], { ...video, memory: 'stock-48k' }), screen = finish(m);
  check('FORMAT and ERASE need no added memory', screen.includes('STOP statement, 10:') && all(vram(m), 0, 49152, 33), screen);
}
for (const [label, line, slots = video] of [
  ['mode 3', 'FORMAT "mode",3'], ['mode 256', 'FORMAT "mode",256'], ['a negative mode', 'LET n=0: FORMAT "mode",n-1'],
  ['mode with two numbers', 'FORMAT "mode",1,1'],
  ['colour with one number', 'FORMAT "colour",1'], ['colour with three', 'FORMAT "colour",1,2,3'], ['colour with five', 'FORMAT "colour",1,2,3,4,5'],
  ['entry 256', 'FORMAT "colour",256,0,0,0'], ['red 256', 'FORMAT "colour",1,256,0,0'], ['blue 300', 'FORMAT "colour",1,0,0,300'],
  ['a huge green', 'LET n=1000: FORMAT "colour",1,0,n*n*n,0'], ['a negative blue', 'LET n=0: FORMAT "colour",1,0,0,n-1'],
  ['ERASE with the stock picture', 'ERASE "screen",0'],
  ['FORMAT word with MOVE', 'MOVE "mode",1'], ['MOVE word with FORMAT', 'FORMAT "put",0'], ['ERASE word with FORMAT', 'FORMAT "screen",0'],
  ['mode with CAT', 'CAT "mode",1'], ['modes', 'FORMAT "modes",1'],
  ['mode with no SCLD 2', 'FORMAT "mode",0', with128], ['colour with no SCLD 2', 'FORMAT "colour",1,2,3,4', with128], ['ERASE with no SCLD 2', 'ERASE "screen",0', with128],
]) {
  const m = program([[10, `${line}: PRINT "CARRIED ON"`], [20, 'STOP']], slots), screen = finish(m);
  const v = m.added.video;
  const untouched = !v || (v.mode === 0 && !v.ram.some(Boolean) && palette(v) === resetPalette);
  check(`stops with the stock report, nothing changed: ${label}`, /J Invalid I\/O device, 10:\d$/.test(screen) && !screen.includes('CARRIED ON') && untouched && m.added.memory.slots.every((s) => s === 0xFF), screen);
}
for (const [label, line] of [['ERASE colour 16 in mode 1', 'FORMAT "mode",1: ERASE "screen",16'], ['ERASE colour 256', 'FORMAT "mode",2: ERASE "screen",256']]) {
  const m = program([[10, line], [20, 'STOP']], video), screen = finish(m);
  check(`stops with the stock report, picture untouched: ${label}`, screen.endsWith('J Invalid I/O device, 10:2') && !vram(m).some(Boolean) && m.added.memory.slots.every((s) => s === 0xFF), screen);
}
{
  const m = program([[10, 'FORMAT "colour",1,2'], [20, 'STOP']], video);
  finish(m);
  const missing = program([[10, 'FORMAT "colour",1,2,q,4']], video), screen = finish(missing);
  check("an unknown variable among the numbers gets the ROM's own report", screen.endsWith('2 Variable not found, 10:1'), screen);
}
{
  // Interrupts forced all through each command, with the fill cut every 500 bytes.
  const m = program([[10, 'FORMAT "mode",2: FORMAT "colour",9,8,7,6: ERASE "screen",123: FORMAT "mode",1: ERASE "screen",3: STOP']], video);
  const s = m.cpu.state, mapper = m.added.memory, places = new Map(), cut = new Set();
  let taken = 0;
  for (let step = 0; step < 60000000; step++) {
    const inBank = mapper.slots[1] === EXTENSION_BANK;
    if (s.iff1 && (inBank || (s.pc >= WAYIN && s.pc < built.stubEnd + 3) || s.pc === built.leaveAt)) {
      const key = `${inBank}:${s.pc}`, count = places.get(key) ?? 0, left = (s.b << 8) | s.c;
      const midFill = inBank && s.pc === built.labels.fill && left % 500 === 250 && !cut.has(left);
      if ((count < 2 || midFill) && m.cpu.irq()) { places.set(key, count + 1); taken++; if (midFill) cut.add(left); }
    }
    m.stepInstruction();
    if (step % 200000 === 0 && ENDED.test(text(m))) break;
  }
  run(m, 20);
  const reached = ['setmode', 'setcolour', 'erase', 'fill', 'filled'].every((name) => places.has(`true:${built.labels[name]}`));
  check('forced interrupts all through FORMAT and ERASE, including part-way through the fills', text(m).includes('STOP statement, 10:') && reached && taken > 150 && cut.size >= 16 && all(vram(m), 0, 24576, 0x33) && all(vram(m), 24576, 49152, 123) && m.added.video.colour(9).join() === '8,7,6', `${taken} interrupts, at ${cut.size} points of a fill | ${text(m)}`);
}
{
  const m = program([[10, 'FORMAT "mode",2: PAUSE 2: ERASE "screen",1: STOP']], { ...video, speed: 8 }), screen = finish(m);
  check('at 8x', screen.includes('STOP statement, 10:') && all(vram(m), 0, 49152, 1), screen);
}
{
  const m = program([[10, 'FORMAT "mode",2: PAUSE 2: ERASE "screen",1: STOP']], video), s = m.cpu.state, mapper = m.added.memory;
  let from = 0, spent = 0, arrivals = 0;
  for (let step = 0; step < 20000000 && !spent; step++) {
    const was = mapper.slots[1] === EXTENSION_BANK;
    if (s.pc === WAYIN && step && !from && ++arrivals === 2) from = m.bus.ticks;
    m.stepInstruction();
    if (from && s.pc === 0x1AB9 && !was) spent = (m.bus.ticks - from) / m.bus.clockDiv;
  }
  check('speed: one whole ERASE in 256 colours', spent > 1000000 && spent < 1500000, `${Math.round(spent)} T-states, ${(spent / 3528000 * 1000).toFixed(0)} ms at 1x`);
}

// ---- GET from a bank with nothing saved in it (the owner got a black screen and no clue why) -----------------------------
for (const [label, lines] of [
  ['nothing saved anywhere', [[10, 'PRINT "STAY": MOVE "GET",0: PRINT "CARRIED ON"']]],
  ['saved in bank 0, fetched from bank 1', [[10, 'PRINT "STAY": MOVE "PUT",0: MOVE "GET",1: PRINT "CARRIED ON"']]],
]) {
  const m = program([...lines, [20, 'STOP']]), screen = finish(m);
  const attributes = m.memory.ram.subarray(0x5800, 0x5AC0);
  check(`stops with "End of file" and leaves the screen alone: ${label}`, /8 End of file, 10:\d$/.test(screen) && screen.includes('STAY') && !screen.includes('CARRIED ON') && attributes.every((v) => v === 0x38) && m.added.memory.slots.every((n) => n === 0xFF), screen);
}
{
  // A saved screen may really be all black: the marker, not the picture, says whether a bank is filled.
  const m = program([[10, 'OUT 39,21: OUT 47,2: OUT 39,25: OUT 47,112'], [20, 'MOVE "GET",3'], [30, 'STOP']]), screen = finish(m);
  check("a refused GET also gives back the program's own slot and write protection", screen.endsWith('8 End of file, 20:1') && m.added.memory.slots[5] === 2 && m.added.memory.read(0x19) === 112, `${m.added.memory.slots} ${screen}`);
  const black = program([[10, 'FOR i=22528 TO 23231: POKE i,0: NEXT i: MOVE "PUT",4'], [20, 'CLS: MOVE "GET",4: POKE 40000,PEEK 22528'], [30, 'STOP']]);
  const after = finish(black, 20000);
  check('a screen that really is black is saved and fetched like any other', after.includes('STOP statement, 30:') && black.bus.peek(40000) === 0, after);
}
{
  // A bank full of something else (here, filled by a program) is not a saved screen.
  const m = program([[10, 'OUT 39,21: OUT 47,6: POKE 40960,1: POKE 47875,49: OUT 47,255'], [20, 'MOVE "GET",6'], [30, 'STOP']]), screen = finish(m);
  check('other data in a bank, with a marker only partly right, is not taken for a screen', screen.endsWith('8 End of file, 20:1'), screen);
}
{
  const m = program([[10, 'PRINT "KEPT": MOVE "PUT",2: STOP']]);
  finish(m);
  m.reset();
  check('added memory, and so a saved screen, is kept through Reset', bank(m, 2, 6912, 6916).toString() === 'SCR1' && bank(m, 2, 0, 6144).some(Boolean));
}

// ---- lines as a person TYPES them -------------------------------------------------------------------------------------
// A typed line has no hidden number copies until the ROM's syntax check adds them. The tape builder adds them itself,
// so it cannot stand in for typing (a first version passed every test and failed the owner's first typed command).
// Here each line is loaded WITHOUT the copies, brought down with EDIT and entered, so the ROM does the work.
{
  const raw = (line) => {                                    // the line's text with keywords as tokens, numbers bare
    const full = tokenize(line), bare = [];
    for (let i = 0; i < full.length; i++) { if (full[i] === 0x0E) i += 5; else bare.push(full[i]); }
    return bare;
  };
  const saved = (m) => m.added.memory.ram.some(Boolean);
  for (const [line, done, slots] of [['MOVE "PUT",0', saved], ['MOVE "PUT",7+8', saved], ['LET b=2: MOVE "PUT",b*3+1', saved],
    ['FORMAT "colour",200,11,22,33', (m) => m.added.video.colour(200).join() === '11,22,33', video],
    ['FORMAT "mode",2: ERASE "screen",100+1', (m) => m.added.video.mode === 2 && all(vram(m), 0, 49152, 101), video]]) {
    const marked = [10, 'x'.repeat(raw(line).length)];       // a placeholder of the same length, then overwritten
    const bytes = basicTape('typed', [[5, 'STOP'], marked], null), at = bytes.findIndex((v, i) => v === 0x78 && bytes[i + 1] === 0x78);
    bytes.set(raw(line), at);
    for (let i = 0; i < bytes.length;) { const n = bytes[i] | (bytes[i + 1] << 8), start = i + 2; bytes[start + n - 1] = bytes.subarray(start, start + n - 1).reduce((a, v) => a ^ v, 0); i = start + n; }
    const m = load(bytes, slots);
    finish(m);
    const word = (a) => m.bus.peek(a) | (m.bus.peek(a + 1) << 8);
    const stored = () => { let a = word(0x5C53); a += 4 + word(a + 2); const n = word(a + 2); return Array.from({ length: n - 1 }, (_, i) => m.bus.peek(a + 4 + i)); };
    const hold = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(m, 8); m.keyboard.matrix.fill(0x1F); run(m, 40); };
    const wasBare = stored().join() === raw(line).join();
    m.memory.ram[0x5C49] = 10; m.memory.ram[0x5C4A] = 0;
    hold([0, 0], [3, 0]);                                    // EDIT
    hold([6, 0]);                                            // ENTER
    const entered = stored().join() === tokenize(line).join();
    hold([2, 3]); hold([3, 0]); hold([4, 0]); hold([6, 0]);  // RUN 10 (line 5 only stops the load)
    const screen = finish(m, 1500);
    check(`entered through the ROM, then run: ${line}`, wasBare && entered && screen.includes('0 OK, 10:') && done(m), `bare ${wasBare}, ROM stored it as the builder does ${entered} | ${screen}`);
  }
}

// ---- what the command must leave as it found it ------------------------------------------------------------------------
{
  // The program shows its own bank 2 in slot 5, and write-protects slots 4, 5 and 6.
  const m = program([[10, 'OUT 39,21: OUT 47,2: OUT 39,25: OUT 47,112'], [20, 'PRINT : PRINT "KEPT": MOVE "PUT",9'], [30, 'STOP']]), screen = finish(m);
  check("a program's own slot and write protection come back, and PUT works through them", m.added.memory.slots[5] === 2 && m.added.memory.read(0x19) === 112 && bank(m, 9, 0, 6144).some(Boolean) && bank(m, 2, 0, 8192).every((v) => v === 0), `${m.added.memory.slots} protect ${m.added.memory.read(0x19)} ${screen}`);
}
{
  const m = program([[10, 'CLEAR 32767: POKE 33000,11: POKE 41000,22: POKE 50000,33'], [20, `${TWO}: MOVE "GET",0`], [30, 'PRINT PEEK 33000;" ";PEEK 41000;" ";PEEK 50000: STOP']]), screen = finish(m);
  check('ordinary RAM under the windows is not touched', screen.includes('11 22 33'), screen);
}

// ---- the stack wherever CLEAR puts it ------------------------------------------------------------------------------------
// Watch each copy: the window's slot must not hold the stack, and what lands must be what was there.
function watched(m, forceInterrupts = false) {
  const s = m.cpu.state, mapper = m.added.memory, seen = { copies: 0, windows: new Set(), stacks: new Set(), taken: 0, places: new Map(), cut: new Set(), midCopy: 0 };
  let slotsBefore = null;
  for (let step = 0; step < 60000000; step++) {
    const inBank = mapper.slots[1] === EXTENSION_BANK;
    if (inBank && s.pc === built.labels.copy) slotsBefore = true;
    if (inBank && s.pc === built.labels.copied && slotsBefore) {
      slotsBefore = null;
      seen.copies++;
      const window = [4, 5, 6].find((n) => mapper.slots[n] !== 0xFF);
      seen.windows.add(window);
      seen.stacks.add(s.sp >>> 13);
    }
    if (forceInterrupts && s.iff1 && (inBank || (s.pc >= WAYIN && s.pc < 0x25DB + built.stub.length + 3) || s.pc === built.leaveAt)) {
      // every address twice; and the long copy again every 500 bytes, once at each point (the handler comes back
      // to the same one)
      const key = `${inBank}:${s.pc}`, count = seen.places.get(key) ?? 0;
      const left = (s.b << 8) | s.c, midCopy = s.pc === built.labels.copied - 2 && left % 500 === 250 && !seen.cut.has(left);
      if ((count < 2 || midCopy) && m.cpu.irq()) { seen.places.set(key, count + 1); seen.taken++; if (midCopy) { seen.cut.add(left); seen.midCopy++; } }
    }
    m.stepInstruction();
    if (step % 200000 === 0 && ENDED.test(text(m))) break;
  }
  run(m, 20);
  return { ...seen, screen: text(m) };
}
const THERE_AND_BACK = [[20, TWO], [30, 'FOR i=1 TO 3: MOVE "GET",0: MOVE "GET",15: NEXT i: MOVE "GET",0'], [40, 'STOP']];
{
  const m = program([[10, 'CLEAR 47999'], ...THERE_AND_BACK]), r = watched(m);
  check("BASIC's stack stays in slot 3 even after CLEAR 47999, and the window is slot 5", r.copies === 9 && [...r.stacks].join() === '3' && [...r.windows].join() === '5' && r.screen.includes('FIRST'), `stack in slot ${[...r.stacks]}, window ${[...r.windows]}`);
}
// So put the stack in harm's way by force. Once the ROM calls are done, the command needs only two words of it:
// move them (as machine code with a stack of its own might have), run the command, and put the stack back.
for (const [where, expected] of [[0x9000, 5], [0xB000, 4], [0xD000, 5], [0x9FF0, 6], [0xA030, 6],          // within the margin of the slot 4 / 5 edge: both are ruled out
  [0xBFF0, 4], [0xC040, 4]]) {
  const m = program([[10, 'PRINT : PRINT "MOVED": MOVE "PUT",3: CLS: MOVE "GET",3'], [20, 'STOP']]), s = m.cpu.state, mapper = m.added.memory;
  let home = 0, window = null, moved = 0;
  for (let step = 0; step < 40000000; step++) {
    const inBank = mapper.slots[1] === EXTENSION_BANK;
    if (inBank && s.pc === built.labels.got) {
      home = s.sp;
      for (let i = 0; i < 4; i++) m.memory.ram[where + i] = m.bus.peek(home + i);
      s.sp = where; moved++;
    }
    if (inBank && s.pc === built.labels.copied) window = [4, 5, 6].find((n) => mapper.slots[n] !== 0xFF);
    m.stepInstruction();
    if (home && s.pc === 0x1AB9 && mapper.slots[1] !== EXTENSION_BANK) { s.sp = home + 4; home = 0; }
    if (step % 200000 === 0 && ENDED.test(text(m))) break;
  }
  run(m, 20);
  const screen = text(m);
  check(`stack forced to $${where.toString(16)}: the window is slot ${expected}, clear of it`, moved === 2 && window === expected && screen.includes('MOVED') && screen.includes('STOP statement, 20:') && mapper.slots.every((n) => n === 0xFF), `window ${window} | ${screen}`);
}
{
  const m = program(THERE_AND_BACK), r = watched(m, true);
  const clean = program(THERE_AND_BACK);
  finish(clean);
  check('forced interrupts all through the command, including part-way through the copies',
    r.screen.includes('STOP statement, 40:') && r.screen.includes('FIRST') && r.taken > 150 && r.midCopy >= 13 && bank(m, 0).equals(bank(clean, 0)) && bank(m, 15).equals(bank(clean, 15)),
    `${r.taken} interrupts, ${r.midCopy} part-way through a copy; both banks as without them`);
}
{
  const m = program([...THERE_AND_BACK], { ...with128, speed: 8, video: 'scld2' }), screen = finish(m);
  check('at 8x with the SCLD 2 fitted', screen.includes('FIRST') && screen.includes('STOP statement, 40:'), screen);
  check('the memory map calls the bank by its name', (() => { m.added.memory.write(0x11, EXTENSION_BANK); const name = memoryMap(m)[1].kind; m.added.memory.write(0x11, 0xFF); return name === 'Extension ROM'; })());
}

// ---- the demo, and the speed test in it ---------------------------------------------------------------------------------
{
  const shipped = new Uint8Array(readFileSync(new URL('../demos/ext-move.tap', import.meta.url)));
  check('the shipped demo tape is the one the source makes', Buffer.from(shipped).equals(Buffer.from(basicTape('ext-move', EXTENSION_DEMO, null))));
  const screen = finish(load(shipped), 12000);
  const seconds = Number(/IN (\d+(\.\d+)?) SECONDS/.exec(screen.replace(/ \| /g, ' '))?.[1]);
  check('the demo runs to its end and times 60 screens', screen.includes('60 SCREENS FROM ADDED MEMORY') && screen.includes('STOP statement, 50:') && seconds > 1 && seconds < 10, `${seconds} s at 1x`);
}
{
  const m = program([[10, 'MOVE "PUT",0: PAUSE 2: MOVE "GET",0: STOP']]), s = m.cpu.state, mapper = m.added.memory;
  let from = 0, spent = 0, arrivals = 0;
  for (let step = 0; step < 20000000 && !spent; step++) {
    const was = mapper.slots[1] === EXTENSION_BANK;
    if (s.pc === WAYIN && step && !from && ++arrivals === 2) from = m.bus.ticks;      // the second command: GET
    m.stepInstruction();
    if (from && s.pc === 0x1AB9 && !was) spent = (m.bus.ticks - from) / m.bus.clockDiv;
  }
  check('speed: one whole command, ROM calls and copy', spent > 140000 && spent < 400000, `${Math.round(spent)} T-states, ${(spent / 3528000 * 1000).toFixed(0)} ms at 1x`);
}
{
  const shipped = new Uint8Array(readFileSync(new URL('../demos/ext-video.tap', import.meta.url)));
  check('the shipped video demo tape is the one the source makes', Buffer.from(shipped).equals(Buffer.from(basicTape('ext-video', VIDEO_DEMO, null))));
  const m = load(shipped, video), modes = new Set();
  for (let i = 0; i < 6000 && !text(m).includes('STOP statement, 60:'); i++) { m.runFrame(); modes.add(m.added.video.mode); }
  const screen = text(m), seconds = Number(/IN (\d+(\.\d+)?) SECONDS/.exec(screen.replace(/ \| /g, ' '))?.[1]);
  check('the video demo shows both modes and ends on the stock picture with its speed', modes.has(1) && modes.has(2) && m.added.video.mode === 0 && screen.includes('10 FILLS OF 48K') && screen.includes('STOP statement, 60:') && seconds > 2 && seconds < 5, `${seconds} s at 1x`);
}
done();
