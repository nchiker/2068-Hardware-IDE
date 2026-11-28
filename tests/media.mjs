// Sound, joysticks, cartridges and tape.      node tests/media.mjs
// Cartridges: three of the owner's Leap Arcade games (from ../Leap-IDE/arcade/build) against TSRun.
import { readFileSync, existsSync } from 'node:fs';
import { createMachine } from '../core/machine.js';
import { homeRom, exRom, bootedMachine, screenText, checker } from './lib.mjs';
import { createPair, M } from './tsrun-pair.mjs';

const { check, done } = checker();
const RATE = 44100;

// ---- cartridges against TSRun -----------------------------------------------------------------------
const FRAMES = 700;
for (const name of ['play-shooter', 'play-vaults', 'play-breakout']) {
  const path = new URL(`../../Leap-IDE/arcade/build/${name}.dck`, import.meta.url);
  if (!existsSync(path)) { check(`${name}: cartridge file present`, false, path.pathname); continue; }
  const bytes = new Uint8Array(readFileSync(path));
  const pair = createPair();
  const { ours, theirs, keys, sticks } = pair;
  for (const e of [ours.insertCartridge(bytes), M.insertDock(theirs, bytes)]) if (e) throw new Error(e);

  const ourWrites = [], theirWrites = [];
  ours.sound.onRegisterWrite = (register, value) => ourWrites.push(`${register}=${value}`);
  const ioWrite = theirs.bus.ioWrite;
  theirs.bus.ioWrite = (port, value) => { if ((port & 0xFF) === 0xF6) theirWrites.push(`${theirs.ayLatch}=${value}`); ioWrite(port, value); };
  ours.sound.listen(RATE);
  M.setSoundRate(theirs, RATE); M.enableSound(theirs, true);

  let why = '', writes = 0, screens = 0;
  const seen = new Set(), mine = [], reference = [];
  for (let frame = 0; frame < FRAMES && !why; frame++) {
    // Press SPACE and fire now and then, and sweep the stick left and right.
    keys.fill(0x1F); ours.keyboard.matrix.fill(0x1F);
    if (frame > 100 && frame % 50 < 8) { keys[7] &= ~1; ours.keyboard.matrix[7] &= ~1; }
    let stick = 0xFF;
    if (frame > 150) stick &= frame % 120 < 60 ? ~0x04 : ~0x08;
    if (frame > 150 && frame % 30 < 6) stick &= ~0x80;
    sticks[0] = stick; ours.sound.joystick[0] = stick;
    why = pair.runFrame();
    if (!why && ourWrites.join() !== theirWrites.join()) why = `sound writes differ: ours ${ourWrites.slice(0, 8)} TSRun ${theirWrites.slice(0, 8)}`;
    writes += ourWrites.length; ourWrites.length = 0; theirWrites.length = 0;
    const a = ours.sound.take(), b = M.takeAudio(theirs);
    // Collect each machine's whole stream: a frame can end one sample earlier on one than on the other.
    for (let i = 0; i < a.n; i++) mine.push([a.ula[i], a.a[i], a.b[i], a.c[i]]);
    for (let i = 0; i < b.n; i++) reference.push([b.ula[i], b.a[i], b.b[i], b.c[i]]);
    if (frame % 50 === 49) {                                   // the displayed file at scripted frames
      const base = (ours.video.portFF & 1) ? 0x6000 : 0x4000;
      const file = ours.memory.ram.subarray(base, base + 6912);
      if (file.join() !== theirs.ram.subarray(base, base + 6912).join()) why = 'display file differs';
      seen.add(file.join()); screens++;
    }
    if (why) why = `frame ${frame}: ${why}`;
  }
  check(`${name}: registers, T-states, RAM, display files and sound writes equal for ${FRAMES} frames`, !why,
    why || `${screens} display files compared (${seen.size} different), ${writes} sound register writes`);
  check(`${name}: the game was running`, seen.size >= 3, `${seen.size} different screens`);
  let error = 0, energy = 0;
  const samples = Math.min(mine.length, reference.length);
  for (let i = 0; i < samples; i++) for (let c = 0; c < 4; c++) { error += Math.abs(mine[i][c] - reference[i][c]); energy += Math.abs(reference[i][c]); }
  const relative = energy ? error / energy : 1;
  check(`${name}: audio samples match TSRun's closely`,
    samples > FRAMES * 700 && Math.abs(mine.length - reference.length) <= 1 && relative < 0.005,
    `${samples} samples, mean difference ${(relative * 100).toFixed(3)}% of the signal`);
}

// ---- sound pitch and joystick -------------------------------------------------------------------------
function program(bytes, options = {}) {
  const m = createMachine({ homeRom, exRom, contention: 'none', ...options });
  m.memory.ram.set([0xF3, ...bytes, 0x18, 0xFE], 0x8000);
  Object.assign(m.cpu.state, { pc: 0x8000, sp: 0xFF00 });
  m.runFrame();
  return m;
}
const psg = (register, value) => [0x3E, register, 0xD3, 0xF5, 0x3E, value, 0xD3, 0xF6];
function toneHz(speed) {
  const m = program([...psg(0, 100), ...psg(1, 0), ...psg(7, 0x3E), ...psg(8, 15)], { speed });
  m.sound.listen(RATE);
  const samples = [];
  for (let i = 0; i < 60; i++) { m.runFrame(); const out = m.sound.take(); samples.push(...out.a.subarray(0, out.n)); }
  const mean = samples.reduce((s, v) => s + v, 0) / samples.length;
  let rising = 0;
  for (let i = 1; i < samples.length; i++) if (samples[i - 1] < mean && samples[i] >= mean) rising++;
  return rising / (samples.length / RATE);
}
for (const [speed, label] of [[1, '3.528'], [4, '14.112'], [8, '28.224']]) {
  const hz = toneHz(speed), want = 1764000 / (16 * 100);
  check(`sound chip pitch with the CPU at ${label} MHz`, Math.abs(hz - want) < 3, `${hz.toFixed(1)} Hz, expected ${want}`);
}
{
  const m = createMachine({ homeRom, exRom, contention: 'none' });
  m.sound.joystick[0] = 0xFE; m.sound.joystick[1] = 0xF7;
  // select register 14; read it with A8 (stick 1), then A9 (stick 2)
  m.memory.ram.set([0xF3, 0x3E, 14, 0xD3, 0xF5, 0x01, 0xF6, 0x01, 0xED, 0x78, 0x32, 0x00, 0x90,
    0x01, 0xF6, 0x02, 0xED, 0x78, 0x32, 0x01, 0x90, 0x18, 0xFE], 0x8000);
  Object.assign(m.cpu.state, { pc: 0x8000 });
  m.runFrame();
  check('both joysticks read through sound register 14', m.memory.ram[0x9000] === 0xFE && m.memory.ram[0x9001] === 0xF7,
    `${m.memory.ram[0x9000]} ${m.memory.ram[0x9001]}`);
}

// ---- cartridge handling -------------------------------------------------------------------------------
{
  const m = bootedMachine();
  m.memory.ram[0x9000] = 7;
  const home = new Uint8Array(9 + 8192); home[0] = 255; home[1 + 4] = 2; home.fill(0x42, 9);   // a HOME page at $8000
  check('a HOME cartridge page loads into RAM', m.insertCartridge(home) === null && m.memory.ram[0x9000] === 0x42);
  m.memory.ejectCartridge();
  check('ejecting puts the RAM back', m.memory.ram[0x9000] === 7 && !m.memory.hasCartridge);
  check('a damaged .dck is refused with a reason', typeof m.insertCartridge(new Uint8Array([0, 2])) === 'string');
}

// ---- tape through the stock ROM -----------------------------------------------------------------------
function load(file, options, frames) {
  const m = bootedMachine(options);
  const error = m.tape.insert(new Uint8Array(readFileSync(new URL('../tapes/' + file, import.meta.url))));
  if (error) throw new Error(error);
  const run = (n) => { for (let i = 0; i < n; i++) m.runFrame(); };
  const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(6); m.keyboard.matrix.fill(0x1F); run(6); };
  const before = m.tape.state;
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);   // LOAD "" ENTER
  let slowed = false;
  for (let i = 0; i < frames; i++) { m.runFrame(); slowed ||= m.tape.slowedClock; }
  return { m, before, slowed, text: screenText(m) };
}
{
  const { m, before, text } = load('labtest.tap', {}, 900);
  check('inserting a tape does not start it', before === 'ready');
  check('labtest.tap loads through the stock ROM and runs', text.some((l) => l.includes('HARDWARE LAB TAPE OK')), JSON.stringify(text.filter(Boolean)));
  check('the tape is no longer playing', m.tape.state !== 'playing', m.tape.state);
}
{
  const { m, slowed, text } = load('labtest.tap', { speed: 8 }, 900);
  check('it loads with the CPU at 8 times: slowed while the tape plays', slowed && text.some((l) => l.includes('HARDWARE LAB TAPE OK')));
  check('and the CPU goes back to full speed', m.bus.clockDiv === 1 && m.bus.speed === 8 && !m.tape.slowedClock, `ticks per T ${m.bus.clockDiv}, tape ${m.tape.state}`);
}
{
  const { text } = load('paging.tap', {}, 3200);
  check('paging.tap (4 blocks, machine code) loads, runs and gives the expected verdict',
    text[18].endsWith('SWITCHED') && text[19].includes('LIKE 4000'), `${text[18]} / ${text[19].trim()}`);
}
done();
