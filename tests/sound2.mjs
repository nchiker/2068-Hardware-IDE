// The second AY (docs/STEP_I_PLAN.md, I1 and I2).   node tests/sound2.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { SELECT_PORT, DATA_PORT, REG } from '../core/hwregs.js';
import { checker } from './lib.mjs';
import { machine, type, chord, run, enter } from './commands-lib.mjs';
import { ENTER, BREAK } from './rom-compare/keymap.mjs';
import { RATE, hear, pitch, loud, still } from './sound-lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const out = (m, port, value) => m.bus.cpuBus.out(port, value);
const set = (m, r, v) => { out(m, SELECT_PORT, r); out(m, DATA_PORT, v); };
const get = (m, r) => { out(m, SELECT_PORT, r); return m.bus.cpuBus.in(DATA_PORT); };
const two = (m) => m.added.sound2.regs;
const SECOND = 0x80, MASKS = [0xFF, 0x0F, 0xFF, 0x0F, 0xFF, 0x0F, 0x1F, 0xFF, 0x1F, 0x1F, 0x1F, 0xFF, 0xFF, 0x0F, 0xFF, 0xFF];
const tone = (m) => { for (const [r, v] of [[0, 254], [1, 0], [7, 0x3E], [8, 15]]) set(m, SECOND + r, v); };

{ // fitted with the command hardware, and not without it
  const stock = machine(null);
  check('a stock machine has no second AY', stock.added.sound2 === null);
  stock.sound.listen(RATE);
  check('and its samples carry no a2 b2 c2', stock.sound.take().a2 === undefined);
  const m = machine(rom);
  check('$04 bit 2 says there is more sound', (get(m, REG.parts) & 0x04) !== 0, get(m, REG.parts).toString(16));
}
{ // each register written and read through $27/$2F
  const m = machine(rom);
  set(m, SECOND + 7, 0x3F);                                    // port A an input
  check('register 14 as an input reads $FF (nothing is connected)', get(m, SECOND + 14) === 0xFF);
  let wrong = [];
  for (const value of [0xFF, 0x55, 0xAA, 0x00, 0x01]) {
    for (let r = 0; r < 16; r++) set(m, SECOND + r, r === 7 ? 0xC0 : value);   // R7 bit 6: port A an output, so 14 reads back
    for (let r = 0; r < 16; r++) {
      const want = r === 7 ? 0xC0 : r === 15 ? 0xFF : value & MASKS[r];         // 15: an 8912 has no port B
      if (get(m, SECOND + r) !== want) wrong.push(`R${r}: ${get(m, SECOND + r)} not ${want}`);
    }
  }
  check('registers 0-15 read back with the AY-3-8912 masks (15 reads $FF)', wrong.length === 0, wrong.slice(0, 4).join(', '));
  const before = [m.sound.regs.join(), two(m).join()];
  for (let r = 0; r < 16; r++) set(m, SECOND + r, r === 7 ? 0xC0 : 0x33);
  check('writing the second chip changes none of the first chip\'s registers', m.sound.regs.join() === before[0], `${m.sound.regs.join()} / ${before[0]}`);
  const both = [m.sound.regs.join(), two(m).join()];
  for (let r = 0x90; r <= 0x9F; r++) set(m, r, 0x5A);
  check('$90-$9F are kept: they read 0 and writing them changes no register of either chip', [...Array(16).keys()].every((i) => get(m, 0x90 + i) === 0) && m.sound.regs.join() === both[0] && two(m).join() === both[1]);
  check('$27 reads back the chosen register (a player can save and put it back)', (out(m, SELECT_PORT, SECOND + 3), m.bus.cpuBus.in(SELECT_PORT) === SECOND + 3));
}
// NEW, with the first chip set as given: what both chips hold after it, and what NEW wrote to the first chip's ports.
function newWith(commandRom, regs) {
  const m = machine(commandRom);
  for (const [r, v] of regs) { out(m, 0xF5, r); out(m, 0xF6, v); }
  if (commandRom) tone(m);
  const writes = [];
  m.sound.onRegisterWrite = (r, v) => writes.push(`${r}=${v}`);
  enter(m, '{NEW}', 250);
  return { m, writes: writes.join() };
}
{ // NEW during a tone silences both
  const playing = [[0, 170], [7, 0x3E], [8, 15]];
  const stock = newWith(null, playing), fitted = newWith(rom, playing);
  check('NEW during a tone: both chips have their tones and noise off', (two(fitted.m)[7] & 0x3F) === 0x3F && (fitted.m.sound.regs[7] & 0x3F) === 0x3F, `${two(fitted.m)[7]} ${fitted.m.sound.regs[7]}`);
  const heard = hear(fitted.m, 10);
  check('and nothing is heard from either', ['a', 'b', 'c', 'a2', 'b2', 'c2'].every((n) => still(heard[n])), ['a', 'b', 'c', 'a2', 'b2', 'c2'].filter((n) => !still(heard[n])).join());
  check('the control: stock NEW leaves the first chip playing', (stock.m.sound.regs[7] & 0x3F) === 0x3E && pitch(hear(stock.m, 10).a) > 0);
  const noise = newWith(rom, [[7, 0x1F], [10, 0x10]]);          // channel C: noise only, at the envelope's level
  check('noise at the envelope level counts as sounding', (noise.m.sound.regs[7] & 0x3F) === 0x3F, `${noise.m.sound.regs[7]}`);
}
{ // an envelope wave (tone and noise off, a repeating shape: the "buzzer") does not survive NEW on either chip
  const wave = [[7, 0xBF], [8, 0x10], [11, 8], [12, 0], [13, 0x0A]];
  const m = machine(rom);
  for (const [r, v] of wave) { out(m, 0xF5, r); out(m, 0xF6, v); set(m, SECOND + r, v); }
  const before = hear(m, 10);
  check('the control: an envelope wave sounds on both chips', !still(before.a) && !still(before.a2));
  enter(m, '{PRINT} 1');
  const reported = hear(m, 10);
  check('a report leaves it playing on both, as stock does on its chip (register 7 only)', !still(reported.a) && !still(reported.a2));
  enter(m, '{NEW}', 250);
  const after = hear(m, 10);
  check('NEW stops it on the second chip', still(after.a2) && two(m)[8] === 0 && two(m)[9] === 0 && two(m)[10] === 0);
  check('NEW stops it on the first chip too (that channel\'s volume 0)', still(after.a) && m.sound.regs[8] === 0, `${m.sound.regs[7]} ${m.sound.regs[8]}`);
  const mixed = newWith(rom, [[0, 170], [7, 0x3A], [8, 15], [9, 7], [10, 0x10]]);
  check('only the envelope channel loses its volume, and port A stays an input', mixed.m.sound.regs[8] === 15 && mixed.m.sound.regs[9] === 7 && mixed.m.sound.regs[10] === 0 && (mixed.m.sound.regs[7] & 0x40) === 0, mixed.m.sound.regs.join());
}
{ // boot and an idle NEW leave the first chip as stock
  const bootLog = (commandRom) => {
    const m = machine(commandRom);
    const writes = [];
    m.sound.onRegisterWrite = (r, v) => writes.push(`${r}=${v}`);
    m.reset();
    run(m, 200);
    return { m, writes: writes.join() };
  };
  const stock = bootLog(null), fitted = bootLog(rom);
  check('boot: the first chip gets the same writes as stock, and holds the same', stock.writes === fitted.writes && stock.writes.length > 0 && stock.m.sound.regs.join() === fitted.m.sound.regs.join(), `${stock.writes.slice(0, 40)} / ${fitted.writes.slice(0, 40)}`);
  for (const [name, regs] of [['idle', []], ['after a report silenced it', [[8, 15], [7, 0xFF]]], ['with volume 0', [[7, 0x3E]]]]) {
    const s = newWith(null, regs), f = newWith(rom, regs);
    check(`NEW ${name}: the same writes to the first chip as stock, and it holds the same`, s.writes === f.writes && s.m.sound.regs.join() === f.m.sound.regs.join(), `${s.m.sound.regs[7]} ${f.m.sound.regs[7]}`);
  }
}
{ // the machine's reset clears the second chip
  const m = machine(rom);
  tone(m);
  m.reset();
  check('reset clears the second chip', two(m)[0] === 0 && two(m)[8] === 0);
}
// Reports: the second chip goes quiet at each, as the first does.
function atReport(name, { program = null, command, slots = {}, breakIt = false }) {
  const m = machine(rom, slots);
  if (slots.video) enter(m, '*mode 1', 200);
  if (program) enter(m, program);
  type(m, command);
  tone(m);
  const before = two(m)[7];
  chord(m, ENTER);
  if (breakIt) {
    run(m, 20);
    check(`${name}: while the program runs the second chip plays on`, two(m)[7] === 0x3E);
    chord(m, BREAK);
  }
  run(m, 100);
  check(`${name}: the second chip is quiet`, before === 0x3E && two(m)[7] === 0xFF, `R7 ${before} -> ${two(m)[7]}`);
}
atReport('"0 OK"', { command: '{PRINT} 1' });
atReport('an error', { command: '{PRINT} q' });
atReport('STOP', { program: '10 {STOP}', command: '{RUN}' });
atReport('BREAK', { program: '10 {GO TO} 10', command: '{RUN}', breakIt: true });
atReport('"0 OK" in *mode 1 (the video ROM)', { command: '{PRINT} 1', slots: { memory: 'plus-128k', video: 'scld2' } });

{ // each of the second chip's channels lands in its own samples
  const m = machine(rom);
  const periods = [254, 170, 100];
  for (const [ch, p] of periods.entries()) { set(m, SECOND + 2 * ch, p); set(m, SECOND + 2 * ch + 1, 0); set(m, SECOND + 8 + ch, 15); }
  set(m, SECOND + 7, 0x38);
  const heard = hear(m, 30);
  const got = ['a2', 'b2', 'c2'].map((n) => pitch(heard[n]));
  check('channels A, B and C of the second chip are a2, b2 and c2', got.every((hz, ch) => Math.abs(hz - 110250 / periods[ch]) < 8), got.map((v) => v.toFixed(0)).join(' '));
}
{ // a tone on the second chip reaches only its own channels
  const m = machine(rom);
  tone(m);
  const heard = hear(m, 30);
  check('a tone on the second chip is in a2', loud(heard.a2), `${Math.max(...heard.a2)}`);
  check('at about 434 Hz (period 254)', Math.abs(pitch(heard.a2) - 434) < 5, `${pitch(heard.a2).toFixed(1)}`);
  check('and nowhere else', ['a', 'b', 'c', 'b2', 'c2'].every((n) => !loud(heard[n])) && pitch(heard.ula) === 0);   // ula holds a level
}
{ // the second chip changes nothing in what reaches the first chip
  const log = (commandRom) => {
    const m = machine(commandRom);
    const writes = [];
    m.sound.onRegisterWrite = (r, v) => writes.push(`${r}=${v}`);
    enter(m, '10 {SOUND} 0,170;1,0;7,62;8,15: {PAUSE} 20: {SOUND} 8,0');
    enter(m, '{RUN}', 120);
    return writes.join();
  };
  const stock = log(null), fitted = log(rom);
  check('the first chip\'s write log is the same with the second chip fitted', stock === fitted && stock.includes('0=170') && stock.includes('7=255'), `${stock} / ${fitted}`);
}
done();
