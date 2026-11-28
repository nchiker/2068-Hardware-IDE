// The stock machine's parts, one at a time.      node tests/machine.mjs
import { createMachine } from '../core/machine.js';
import { TICKS_PER_VT, TICKS_PER_FRAME } from '../core/clock.js';
import { PALETTE_RGBA } from '../core/scld.js';
import { createContention, waitTicks, DEFAULT_FIRST_VT } from '../core/contention.js';
import { homeRom, exRom, bootedMachine, screenText, checker } from './lib.mjs';

const { check, done } = checker();

// Run a few bytes of code at $8000 with interrupts off; returns the machine when it reaches its final jr $.
function program(bytes, options = {}) {
  const m = createMachine({ homeRom, exRom, contention: 'none', ...options });
  m.memory.ram.set([0xF3, ...bytes, 0x18, 0xFE], 0x8000);
  Object.assign(m.cpu.state, { pc: 0x8000, sp: 0xFF00 });
  m.runFrame();
  return m;
}
const OUT = (port, value) => [0x3E, value, 0xD3, port];            // ld a,value : out (port),a
const colourAt = (m, x, y) => PALETTE_RGBA.indexOf(m.video.frame().rgba[y * 640 + x]);

check('stock ROM reaches the copyright screen', screenText(bootedMachine()).some((l) => l.includes('Timex Computer')));
for (const speed of [2, 4, 8]) {
  check(`and with the CPU at ${speed} times (${(3.528 * speed).toFixed(3)} MHz)`,
    screenText(bootedMachine({ speed })).some((l) => l.includes('Timex Computer')));
}

{
  const m = program(OUT(0xFE, 2));
  m.runFrame();
  check('an even port sets the border', m.video.border === 2 && colourAt(m, 0, 0) === 2);
}
{
  // Regression: $F6 is even too, but it is the sound chip's data port, not the border.
  const m = program([...OUT(0xFE, 2), ...OUT(0xF5, 8), ...OUT(0xF6, 5), ...OUT(0xF4, 0)]);
  check('writes to $F4, $F5 and $F6 leave the border alone', m.video.border === 2, `border ${m.video.border}`);
  check('the sound chip got its write', m.sound.regs[8] === 5);
}
{
  const m = createMachine({ homeRom, exRom, contention: 'none' });
  const peek = (a) => m.bus.peek(a);
  m.bus.cpu.state.pc = 0;
  m.memory.portWrite(0xF4, 0x04); m.bus.remap();
  check('chunk 2 paged to an empty DOCK reads $FF', peek(0x4000) === 0xFF);
  m.memory.dock[2] = { data: new Uint8Array(0x2000).fill(0x42), writable: false };
  m.bus.remap();
  check('a DOCK page shows when paged in', peek(0x4000) === 0x42);
  m.video.portWrite(0xFF, 0x80, 0);
  check('$FF bit 7 switches the paged chunk to the EXROM', peek(0x4000) === exRom[0] && peek(0x4001) === exRom[1]);
  m.memory.portWrite(0xF4, 0x40);
  check('the EXROM shows in chunk 6 as well', peek(0xC000) === exRom[0] && peek(0x4000) === 0);
  m.memory.portWrite(0xF4, 0x00);
}
{
  const m = program([...OUT(0xF4, 0x04), 0x3E, 0x99, 0x32, 0x00, 0x40, ...OUT(0xF4, 0)]);   // write while paged out
  check('a write to a paged-out chunk does not reach HOME RAM', m.memory.ram[0x4000] !== 0x99);
}
{
  const m = program([0xDB, 0xF4, 0x32, 0x00, 0x90, ...OUT(0xFF, 0x46), 0xDB, 0xFF, 0x32, 0x01, 0x90]);
  check('$F4 and $FF read back', m.memory.ram[0x9000] === 0 && m.memory.ram[0x9001] === 0x46);
  check('$FF bit 6 turns the frame interrupt off', !m.video.irqEnabled());
}
{
  // Screen modes, pixel by pixel. File 0 bitmap $F0, its attribute ink 1 paper 2; file 1 bitmap $0F, ink 3 paper 4.
  const setUp = (mode) => {
    const m = program(OUT(0xFF, mode));
    const ram = m.memory.ram;
    ram[0x4000] = 0xF0; ram[0x5800] = (2 << 3) | 1; ram[0x6000] = 0x0F; ram[0x7800] = (4 << 3) | 3;
    m.runFrame();
    return (x) => colourAt(m, 64 + x, 24);
  };
  let at = setUp(0);
  check('mode 0 shows the first display file, doubled', at(0) === 1 && at(7) === 1 && at(8) === 2);
  at = setUp(1);
  check('mode 1 shows the second display file', at(0) === 4 && at(8) === 3);
  at = setUp(2);
  // The colour byte for the top line is file 1's byte at $6000 ($0F here: ink 7, paper 1).
  check('mode 2 takes a colour byte per pixel line from file 1', at(0) === 7 && at(8) === 1, `${at(0)} ${at(8)}`);
  at = setUp(6);
  // Ink 0, paper 7: eight single-width pixels from file 0 ($F0), then eight from file 1 ($0F).
  check('mode 6 is 512 wide, taking alternate columns from the two files', [0, 4, 8, 12].map(at).join() === '0,7,7,0',
    `${[0, 4, 8, 12].map(at)}`);
}
{
  const model = createContention('measured');
  const V = TICKS_PER_VT, first = DEFAULT_FIRST_VT * V;
  check('delay pattern 6,5,4,3,2,1,0,0 from the first delayed T-state',
    [0, 1, 2, 3, 4, 5, 6, 7].map((i) => waitTicks(model.table, first + i * V, 0) / V).join() === '6,5,4,3,2,1,0,0');
  check('no delay outside the picture', waitTicks(model.table, 0, 0) === 0 && waitTicks(model.table, first + 128 * V, 0) === 0);
  check('a faster CPU waits for the same free slot (our assumption)', waitTicks(model.table, first + 1, 0) === 6 * V - 1);
}
{
  // Changing the CPU speed must leave the frame alone: the interrupt count per simulated second is the same.
  const frames = (speed) => { const m = bootedMachine({ speed }); const t0 = m.bus.ticks; for (let i = 0; i < 60; i++) m.runFrame(); return Math.round((m.bus.ticks - t0) / TICKS_PER_FRAME); };
  check('frame length does not depend on the CPU speed', [1, 2, 4, 8].every((speed) => frames(speed) === 60));
}
{
  const m = bootedMachine();
  m.setSpeed(8); for (let i = 0; i < 30; i++) m.runFrame();
  m.setContention('none'); for (let i = 0; i < 30; i++) m.runFrame();
  check('speed and delays can change while it runs', m.bus.clockDiv === TICKS_PER_VT / 8 && m.bus.contention === null && screenText(m).some((l) => l.includes('Timex')));
  let refused = false;
  try { m.setSpeed(3); } catch { refused = true; }
  check('an unsupported speed is refused and changes nothing', refused && m.bus.speed === 8);
}
{
  const m = bootedMachine();
  const kinds = () => [0, 2, 6].map((c) => m.memory.describe(c).kind).join();
  const before = kinds();
  m.memory.portWrite(0xF4, 0x45); m.video.portWrite(0xFF, 0x80, m.bus.ticks);
  check('the memory map follows paging', before === 'HOME ROM,RAM,RAM' && kinds() === 'EXROM,EXROM,EXROM', `${before} -> ${kinds()}`);
}
{
  const hash = () => { const m = bootedMachine(); return m.memory.ram.reduce((h, v) => (h * 31 + v) >>> 0, 0); };
  check('two runs give the same memory (deterministic)', hash() === hash());
}
done();
