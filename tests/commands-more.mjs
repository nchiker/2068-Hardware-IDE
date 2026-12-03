// The "*" commands for the screen, added memory and the SCLD 2, and the gate's and the hardware's safety rules.
// Every line is typed with real key presses. Needs sjasmplus.      node tests/commands-more.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { MEM } from '../core/mapper.js';
import { SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { CMD } from '../core/command-hw.js';
import { buildCommands, SOURCES } from '../rom-ext/commands-build.mjs';
import { run, hold, release, text, machine, type, enter, loadTape } from './commands-lib.mjs';
import { readFileSync } from 'node:fs';
import { memoryMap, bootsStockRom, PRESETS, configFromText, configToText, makeConfig } from '../core/config.js';
import { basicTape, SCREENS_DEMO, VIDEO_DEMO } from '../demos/basic-tape.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { homeRom, exRom, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const both = { memory: 'plus-128k', video: 'scld2' };
const fitted = (slots = both, rom = built.rom) => machine(rom, slots);
const allStock = (m) => m.added.memory.slots.every((s) => s === 0xFF) && m.added.memory.command === null;
const screenBytes = (m) => Buffer.from(m.memory.ram.slice(0x4000, 0x5B00));
const bank = (m, n, from = 0, to = 6912) => Buffer.from(m.added.memory.ram.subarray(n * 8192 + from, n * 8192 + to));
// A direct command starts from a cleared screen, so put something recognisable in a saved screen's pixels.
const PATTERN = Buffer.from(Uint8Array.from({ length: 2048 }, (_, i) => (i * 7 + 3) & 255));
const markBank = (m, n) => m.added.memory.ram.set(PATTERN, n * 8192);
const showsPattern = (m) => screenBytes(m).subarray(0, 2048).equals(PATTERN);
const registers = (m) => m.bus.devices.find((d) => d.name === 'hardware registers');
const set = (m, r, v) => { registers(m).portWrite(SELECT_PORT, r, m.bus.ticks); registers(m).portWrite(DATA_PORT, v, m.bus.ticks); };
const get = (m, r) => { registers(m).portWrite(SELECT_PORT, r, m.bus.ticks); return registers(m).portRead(DATA_PORT, m.bus.ticks); };
const chosen = (m) => registers(m).portRead(SELECT_PORT, m.bus.ticks);
// Lines of a program, then RUN.
function program(lines, m = fitted(), frames = 200) {
  for (const line of lines) enter(m, line, 40);
  return { m, screen: enter(m, '{RUN}', frames) };
}

// ---- *put and *get ----------------------------------------------------------------------------------------------
{
  const m = fitted();
  enter(m, '10 {CLS}: {PRINT} "FIRST": *put 0: {CLS}: {PRINT} "SECOND": *put 15', 40);
  enter(m, '20 {CLS}: *get 0: {STOP}', 40);
  const screen = enter(m, '{RUN}', 200);
  check('*put and *get move the screen, with nothing to set up', screen.includes('FIRST') && !screen.includes('SECOND') && screen.includes('STOP statement, 20:') && allStock(m), screen);
  check('*put fills the bank asked for with 6,912 bytes and a mark, and no more', bank(m, 0, 0, 6144).some(Boolean) && !bank(m, 0).equals(bank(m, 15)) && bank(m, 0, 6912, 6916).toString() === 'SCR1' && bank(m, 0, 6916, 8192).every((v) => v === 0) && bank(m, 1, 0, 8192).every((v) => v === 0));
}
{
  const m = fitted();
  enter(m, '*put 3', 100);
  const marked = bank(m, 3, 6912, 6916).toString() === 'SCR1' && bank(m, 3, 6144, 6912).every((v) => v === 0x38);
  markBank(m, 3);
  const control = showsPattern(m);
  const screen = enter(m, '*get 1+2', 100);
  check('typed as direct commands, with a sum for the bank', marked && !control && showsPattern(m) && screen.includes('0 OK, 0:1') && allStock(m), screen);
}
for (const [label, line, report, slots] of [
  ['a bank that is not fitted', '*put 16', /J Invalid I\/O device, 10:1/],
  ['bank 300', '*put 300', /B Integer out of range, 10:1/],
  ['a negative bank', '*put -1', /B Integer out of range, 10:1/],
  ['no added memory', '*put 0', /J Invalid I\/O device, 10:1/, { video: 'scld2' }],
  ['*get from a bank nothing was put in', '*get 1', /8 End of file, 10:1/],
]) {
  const { m, screen } = program([`10 ${line}`], fitted(slots));
  check(`stops with a stock report, nothing changed: ${label}`, report.test(screen) && !m.added.memory.ram.some(Boolean) && allStock(m), screen);
}
for (const [label, line] of [['two numbers', '*put 1,2'], ['a string', '*put "a"'], ['no number', '*get'], ['three numbers for palette', '*palette 1,2,3'], ['five', '*palette 1,2,3,4,5'], ['no commas', '*palette 1 2']]) {
  const m = fitted();
  const screen = enter(m, `10 ${line}`);
  check(`refused when typed: ${label}`, screen.includes('?') && allStock(m), screen);
}
{
  const m = fitted();
  set(m, MEM.slot + 5, 2); set(m, MEM.protect, 0x70);
  const { screen } = program(['10 {PRINT} "X": *put 9: *get 9: {STOP}'], m);
  check("a program's own slot and write protection come back, and *put works through them", screen.includes('STOP statement, 10:') && m.added.memory.slots[5] === 2 && get(m, MEM.protect) === 0x70 && bank(m, 9, 0, 6144).some(Boolean) && bank(m, 2, 0, 8192).every((v) => v === 0), `${m.added.memory.slots} ${screen}`);
}
{
  const m = fitted();
  set(m, MEM.high + 5, 1); set(m, MEM.slot + 5, 2);        // a two-byte bank number, $0102
  const { screen } = program(['10 {PRINT} "X": *put 4: *get 4: {STOP}'], m);
  check('a slot showing a two-byte bank comes back with both bytes', screen.includes('STOP statement, 10:') && m.added.memory.slots[5] === 0x0102 && bank(m, 4, 0, 6144).some(Boolean), `${m.added.memory.slots} ${screen}`);
}
{
  const m = fitted();
  set(m, MEM.high + 5, 3);                                 // a high byte written and never used
  const { screen } = program(['10 {PRINT} "X": *put 4: {STOP}'], m);
  check('a high byte a program left waiting does not send *put to another bank', screen.includes('STOP statement, 10:') && bank(m, 4, 0, 6144).some(Boolean) && allStock(m), screen);
}

// A high byte waiting for slot 1 used to join the gate's write and reset the machine. The gate now has its own switch.
{
  const m = fitted();
  enter(m, '10 {REM} KEEP', 40);
  set(m, MEM.high + 1, 1);                                 // a high byte for slot 1, written and never used
  const screen = enter(m, '*fill 40', 100);
  const listed = enter(m, '{LIST}', 80);
  check('a high byte a program left waiting for slot 1 does not touch the command banks', m.memory.ram[0x5800 + 100] === 40 && listed.includes('KEEP') && allStock(m), `${screen} | ${listed}`);
}
// Register $31 written by a program, outside any command, must not put back a number saved by an earlier command.
{
  const m = fitted();
  enter(m, '*fill 56', 80);
  registers(m).portWrite(SELECT_PORT, CMD.leave, m.bus.ticks);
  registers(m).portWrite(DATA_PORT, 0, m.bus.ticks);
  check('outside a command, register $31 leaves the chosen register alone', chosen(m) === CMD.leave && allStock(m), `$${chosen(m).toString(16)}`);
}

// ---- the picture -------------------------------------------------------------------------------------------------
const vram = (m) => m.added.video.ram;
const all = (bytes, from, to, value) => bytes.subarray(from, to).every((v) => v === value);
// (What *mode shows is tested pixel by pixel in tests/scld2-watch.mjs.)
{
  const { m, screen } = program(['10 {LET} e=7: *palette e,10,20,30: *Palette 255,250,128,{VAL} "2+2": {STOP}']);
  const c = (n) => m.added.video.colour(n).join();
  check('*palette sets the entry asked for to red, green, blue, in that order', screen.includes('STOP statement, 10:') && c(7) === '10,20,30' && c(255) === '250,128,4', `${c(7)} ${c(255)} ${screen}`);
}
for (const [label, line, report, slots] of [
  ['mode 7 (modes run 0-6)', '*mode 7', /B Integer out of range, 10:1/],
  ['no SCLD 2: *mode', '*mode 1', /J Invalid I\/O device, 10:1/, { memory: 'plus-128k' }],
  ['no SCLD 2: *palette', '*palette 1,2,3,4', /J Invalid I\/O device, 10:1/, { memory: 'plus-128k' }],
]) {
  const { m, screen } = program([`10 ${line}`], fitted(slots));
  check(`stops with a stock report: ${label}`, report.test(screen) && allStock(m) && (!m.added.video || !vram(m).some(Boolean)), screen);
}

// ---- NEW and reset turn new parts off ------------------------------------------------------------------------------
{
  const m = fitted();
  enter(m, '*put 6', 60);
  markBank(m, 6);
  enter(m, '*mode 2', 60);
  const saved = bank(m, 6);
  const shownBefore = showsPattern(m);
  set(m, MEM.slot + 5, 3); set(m, CMD.index, 7); set(m, CMD.data, 99);
  check('the control: before NEW the picture and a slot are changed', m.added.video.mode === 2 && m.added.memory.slots[5] === 3 && m.added.commands.scratch[7] === 99);
  const before = m.added.startup.seen.startups;
  enter(m, '{NEW}', 200);
  check('NEW: stock picture, every slot stock, the small store cleared; added RAM keeps its contents',
    m.added.startup.seen.startups === before + 1 && m.added.video.mode === 0 && allStock(m) && m.added.commands.scratch[7] === 0 && bank(m, 6).equals(saved) && saved.subarray(0, 2048).equals(PATTERN),
    `mode ${m.added.video.mode}, slots ${m.added.memory.slots}`);
  chordEnter(m);                                           // past the start-up screen
  const screen = enter(m, '*get 6', 100);
  check('the commands work after it: *get brings the screen saved before NEW back', !shownBefore && showsPattern(m), screen);
}
function chordEnter(m) { hold(m, ENTER); run(m, 6); release(m); run(m, 20); }

// ---- the chosen register is the program's ---------------------------------------------------------------------------
for (const line of ['*fill 9', '*put 1', '*mode 1', '*nothing', '*fill 300']) {
  const m = fitted();
  type(m, line);
  const before = 0x12;
  registers(m).portWrite(SELECT_PORT, before, m.bus.ticks);
  chordEnterLong(m);
  check(`port $27 is left as it was: ${line}`, chosen(m) === before, `$${chosen(m).toString(16)}`);
}
function chordEnterLong(m) { hold(m, ENTER); run(m, 6); release(m); run(m, 80); }

// ---- machine code that catches errors, inside a command's number ------------------------------------------------------
// It points ERR_SP at its own handler, does RST 8 (which comes back to that handler), puts everything back and
// returns 5. An earlier design asked for the way back at $0008, and this would have used the request up.
{
  const ERRSP = 0x5C3D, AT = 0xF100;
  const word = (v) => [v & 255, v >> 8];
  const code = [0xED, 0x5B, ...word(ERRSP), 0xD5,                 // ld de,(ERRSP) : push de
    0x21, ...word(AT + 15), 0xE5,                                 // ld hl,trap : push hl
    0xED, 0x73, ...word(ERRSP),                                   // ld (ERRSP),sp
    0xCF, 0x00,                                                   // rst 8 : db 0
    0xD1, 0xED, 0x53, ...word(ERRSP),                             // trap: pop de : ld (ERRSP),de
    0xFD, 0x36, 0x00, 0xFF,                                       // ld (iy+0),$FF : no error
    0x01, 0x05, 0x00, 0xC9];                                      // ld bc,5 : ret
  {
    const m = fitted();
    m.memory.ram.set(code, AT);
    const control = enter(m, `{PRINT} {USR} ${AT}`, 80);
    check('the control: the machine code traps its own error and returns 5', /5 \| .*0 OK|5 \| 0 OK/.test(control), control);
    const screen = enter(m, `*fill {USR} ${AT}`, 80);
    check('inside a command\'s number it still works, and so does the command', m.memory.ram[0x5800 + 100] === 5 && screen.includes('0 OK') && allStock(m), `${m.memory.ram[0x5800 + 100]} ${screen}`);
  }
}

// ---- the gate: registers through stock and other banks; which bank wins a name ------------------------------------------
{
  // The probe that is called (commands-probe-f3) must be bank 3, just after the three standard banks: the other
  // probe calls bank 3.
  const probe = buildCommands(homeRom, [...SOURCES, fileURLToPath(new URL('commands-probe-f3.asm', import.meta.url)), fileURLToPath(new URL('commands-probe-f2.asm', import.meta.url))]);
  const m = fitted(both, probe.rom);
  const screen = enter(m, '*probe', 100);
  const noted = (at) => Buffer.from(m.memory.ram.subarray(at, at + 8)).toString('hex');
  check('a stock call takes and gives back A, the flags, BC, DE and HL', noted(0xF000) === 'c35a34127856bc9a', noted(0xF000));
  check('a call to another bank takes them there', noted(0xF010) === 'c35a34127856bc9a', noted(0xF010));
  check('and brings back what that bank (which called stock itself) left', noted(0xF008) === '3ca521436587a9cb' && screen.includes('0 OK') && allStock(m), `${noted(0xF008)} ${screen}`);
  const later = enter(m, '*put 2', 100);
  check('of two banks with one name, the lower bank wins', bank(m, 2, 6912, 6916).toString() === 'SCR1' && later.includes('0 OK'), later);
  const mode = enter(m, '*mode 1', 100);
  check('a name in the second bank is found past the first, with four banks fitted', m.added.video.mode === 1, mode);
}

// ---- more than eight command banks -----------------------------------------------------------------------------------
{
  const f3 = fileURLToPath(new URL('commands-probe-f3.asm', import.meta.url));
  const many = buildCommands(homeRom, [...SOURCES, f3, f3, ...Array(8).fill(f3), fileURLToPath(new URL('commands-probe-f2.asm', import.meta.url))]);
  const m = fitted(both, many.rom);
  const screen = enter(m, '*probe', 100);
  check('fourteen command banks: a name in the last one is found and calls another bank', m.added.memory.romBanks === 14 && screen.includes('0 OK') && Buffer.from(m.memory.ram.subarray(0xF000, 0xF008)).toString('hex') === 'c35a34127856bc9a' && allStock(m), `${m.added.memory.romBanks} ${screen}`);
}

// ---- NEW turns new parts off without the * commands too ---------------------------------------------------------------
{
  const m = machine(null, both);
  set(m, MEM.slot + 5, 3); set(m, 0x41, 2);
  const control = m.added.video.mode === 2 && m.added.memory.slots[5] === 3 && m.added.commands === null;
  enter(m, '{NEW}', 200);
  check('NEW with added memory and the SCLD 2 but the classic ROM: both go back to stock', control && m.added.video.mode === 0 && allStock(m), `${m.added.video.mode} ${m.added.memory.slots}`);
}

// ---- interrupts through the commands that borrow a slot ---------------------------------------------------------------
{
  const result = (interrupt) => {
    const m = fitted();
    set(m, MEM.slot + 5, 2); set(m, MEM.protect, 0x70);
    enter(m, '10 *mode 2: *palette 1,2,3,4: *put 7: *get 7: *mode 0: {STOP}', 40);
    type(m, '{RUN}');
    hold(m, ENTER);
    const s = m.cpu.state, places = new Set();
    for (let step = 0; step < 900000; step++) {
      if (interrupt && s.iff1 && s.pc >= 0x2000 && s.pc < 0x4000 && m.added.memory.command !== null) {
        const key = `${m.added.memory.command}:${s.pc}`;
        if (!places.has(key) && m.cpu.irq()) places.add(key);
      }
      m.stepInstruction();
      if (step === 100000) release(m);
    }
    run(m, 20);
    return { places: places.size, screen: text(m), vram: Buffer.from(vram(m)), saved: bank(m, 7, 0, 8192), colour: m.added.video.colour(1).join(), slot: m.added.memory.slots[5], protect: get(m, MEM.protect), m };
  };
  const plain = result(false), cut = result(true);
  check('an interrupt at each instruction of four commands: same picture, same bank, same slot, same report',
    cut.places > 200 && plain.screen.includes('STOP statement, 10:6') && cut.screen === plain.screen && cut.vram.equals(plain.vram) && cut.saved.equals(plain.saved) && cut.colour === '2,3,4' && cut.slot === 2 && cut.protect === 0x70,
    `${cut.places} places, ${cut.screen}`);
}
// ---- the stack where the window would go ---------------------------------------------------------------------------
// Move the processor stack into a slot the window might use, for the length of each command. The window must go
// elsewhere, and the command must still work.
// The slot chosen must hold nothing within 128 bytes of the stack; slots are tried in the order 5, 4, 6.
for (const [where, expected] of [[0x8100, 5], [0xA040, 6], [0xBFC0, 4], [0xC040, 4]]) {
  const m = fitted();
  enter(m, '10 {PRINT} "MOVED": *put 3: {CLS}: *get 3: {STOP}', 40);
  type(m, '{RUN}');
  hold(m, ENTER);
  const s = m.cpu.state, mapper = m.added.memory, ram = m.memory.ram;
  const symbols = built.symbols[0];
  let home = 0, moved = 0, window = null;
  for (let step = 0; step < 600000; step++) {
    const inBank = mapper.command !== null;
    // On the way into the routine only "end of statement" is wanted from the stack: take that word along.
    if (inBank && !home && (s.pc === symbols.put || s.pc === symbols.get)) {
      ram.copyWithin(where, s.sp, s.sp + 2);
      home = s.sp; s.sp = where; moved++;
    }
    if (inBank && home) window ??= [4, 5, 6].find((n) => mapper.slots[n] !== 0xFF) ?? null;
    m.stepInstruction();
    // Back in stock at "end of statement", which has just come off the stack: put the stack where it was.
    if (home && s.pc === 0x1AB9 && mapper.command === null) { s.sp = home + 2; home = 0; }
    if (step === 100000) release(m);
  }
  run(m, 20);
  const screen = text(m);
  check(`stack forced to $${where.toString(16)}: the window is slot ${expected}, clear of it`, moved === 2 && window === expected && screen.includes('MOVED') && screen.includes('STOP statement, 10:') && allStock(m), `moved ${moved}, window ${window} | ${screen}`);
}

// ---- the lab's choice ------------------------------------------------------------------------------------------------
{
  const roms = { home: homeRom, ex: exRom, commands: built.rom };
  const slots = { ...PRESETS[0].slots, rom: 'stock-commands', memory: 'plus-128k', video: 'scld2' };
  check("it starts, in the lab's own start-up check, at 1x and 8x", bootsStockRom(slots, roms).boots && bootsStockRom({ ...slots, speed: 8 }, roms).boots);
  const old = configToText(makeConfig('saved before', { ...slots, rom: 'stock-ext' }));
  check('a machine file saved with "Classic + extension" opens with the * commands', configFromText(old).config?.slots.rom === 'stock-commands');
  const m = fitted();
  m.added.memory.showCommand(1);
  const name = memoryMap(m)[1].kind;
  m.added.memory.showCommand(null);
  check('the memory map names a command bank', name === 'Command ROM bank 1', name);
}

// ---- tapes the lab ships: the demos and their speed tests ---------------------------------------------------------
// The tape builder must store a line as the ROM stores the same line typed.
{
  const PROG = 0x5C53, VARS = 0x5C4B;
  const stored = (m) => { const w = (at) => m.memory.ram[at] | (m.memory.ram[at + 1] << 8); return Buffer.from(m.memory.ram.subarray(w(PROG), w(VARS))); };
  const typed = fitted();
  enter(typed, '10*palette 16,5,0,250:*Mode 2:*put 7', 60);   // no spare spaces: the builder drops those
  const made = Buffer.from(basicTape('same', [[10, '*PALETTE 16,5,0,250:*MODE 2:*PUT 7']], null));
  const body = made.subarray(21 + 3, made.length - 1);              // after the 21-byte header block and the length and flag
  check('the tape builder stores a * line as typing it does', stored(typed).equals(body), `${stored(typed).toString('hex')} / ${body.toString('hex')}`);
}
for (const [name, lines, slots, end, words, low, high] of [
  ['commands-screens', SCREENS_DEMO, { memory: 'plus-128k' }, 'STOP statement, 50:', '60 SCREENS FROM ADDED MEMORY', 1, 10],
  ['commands-video', VIDEO_DEMO, both, 'STOP statement, 80:', '5 SCREENS OF TEXT', 1, 60],
]) {
  const shipped = readFileSync(new URL(`../demos/${name}.tap`, import.meta.url));
  check(`${name}: the shipped tape is the one the source makes`, shipped.equals(Buffer.from(basicTape(name === 'commands-video' ? 'video' : 'screens', lines, null))));
  const m = loadTape(built.rom, new Uint8Array(shipped), slots), modes = new Set();
  for (let i = 0; i < 12000 && !text(m).includes(end); i++) { m.runFrame(); modes.add(m.added.video?.mode ?? 0); }
  run(m, 20);
  const screen = text(m), seconds = Number(/IN (\d+(\.\d+)?) SECONDS/.exec(screen.replace(/ \| /g, ' '))?.[1]);
  check(`${name}: runs to its end and times itself`, screen.includes(words) && screen.includes(end) && seconds > low && seconds < high && allStock(m) && (name !== 'commands-video' || [0, 1, 2].every((n) => modes.has(n))), `${seconds} s at 1x, ${screen}`);
}
done();
