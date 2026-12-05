// The slow door (docs/STEP_H_PLAN.md): stock code timed by T-states runs at 1x at every CPU speed.   node tests/slow-door.mjs
import { readFileSync } from 'node:fs';
import { createMachine } from '../core/machine.js';
import { machineFor, PRESETS } from '../core/config.js';
import { TICKS_PER_VT } from '../core/clock.js';
import { HOME_RANGES, EX_RANGES, VIDEO_RANGES, bankTags } from '../core/slow-door.js';
import { TRAP, CLOSE_DOOR, OPEN_DOOR, CAT_WORD, ERASE_WORD, W_TAPE, R_TAPE, SLVM, NAME_COPY, NAME_DONE, SAVE_MESSAGE, SAVE_PAUSE } from '../core/command-hw.js';
import { homeRom, exRom, checker } from './lib.mjs';
import { machine, type, chord, run, text, videoRom } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';

const { check, done } = checker();
const room = (name) => new Uint8Array(readFileSync(new URL(`../roms/${name}`, import.meta.url)));

// ---- the tags are on the bytes the plan lists (docs/STEP_H_PLAN.md, section 2) ---------------------------------------
{
  const home = room('ts2068-0.rom'), ex = room('ts2068-1.rom'), video = room('ts2068-0-video.rom');
  const loop = [0x0B, 0x79, 0xB0, 0x20, 0xFB];                    // DEC BC; LD A,C; OR B; JR NZ,-5
  const same = (image, [a, b], bytes) => bytes.every((v, i) => image[a + i] === v) && b - a + 1 === bytes.length;
  check('HOME $03F3-$0435 is PARP: DI first, RET last', home[0x3F3] === 0xF3 && home[0x435] === 0xC9);
  check('HOME $0354-$0358 and $09ED-$09F1 are DEC BC loops', same(home, HOME_RANGES[1], loop) && same(home, HOME_RANGES[2], loop));
  check('the loops are counted down from $4E20 and $9C40', home[0x351] === 0x01 && home[0x352] === 0x20 && home[0x353] === 0x4E && home[0x9EB] === 0x40 && home[0x9EC] === 0x9C);
  check('EXROM $08B0-$08B4 is a DEC BC loop', same(ex, EX_RANGES[1], loop));
  check('EXROM $0068-$01AA: tape code, a RET last', ex[0x1AA] === 0xC9 && ex[0x68] === 0x21);
  check('the video ROM has the same bytes in both HOME ranges', VIDEO_RANGES.every(([a, b]) => Buffer.compare(home.subarray(a, b + 1), video.subarray(a, b + 1)) === 0));
  check('and its S0 has no pause loop at $09ED (stubs)', !same(video, HOME_RANGES[2], loop));
  const banks = [room('screen-bank.bin'), room('screen-bank-64x24.bin'), room('screen-bank-64x48.bin')];
  const found = banks.map((b) => bankTags(b));
  check('each screen bank holds the pause loop once, tagged', found.every((f, i) => loop.every((v, k) => banks[i][f.at + k] === v) && f.tags.reduce((a, t) => a + t, 0) === 5));
  check('and before it LD BC,$9C40', found.every((f, i) => banks[i][f.at - 3] === 0x01 && banks[i][f.at - 2] === 0x40 && banks[i][f.at - 1] === 0x9C));
}

// ---- the command hardware's JP patches copy a ROM chunk and keep its tags (core/command-hw.js mapMemory) ---------------
{
  const hits = (at, ranges) => ranges.some(([a, b]) => at <= b && at + 2 >= a);          // a patch is 3 bytes
  const home = [TRAP, CLOSE_DOOR, OPEN_DOOR, CAT_WORD, ERASE_WORD], ex = [SLVM, NAME_COPY, NAME_DONE, SAVE_MESSAGE, SAVE_PAUSE];
  check('no HOME patch touches a tagged HOME or video ROM range', !home.some((at) => hits(at, HOME_RANGES) || hits(at, VIDEO_RANGES)));
  check('no EXROM patch (the SAVE arming points) touches a tagged EXROM range', !ex.some((at) => hits(at, EX_RANGES)));
  check('the tape doors patch W_TAPE and R_TAPE, inside the range by design: their JP runs at 1x, then the bank runs fast',
    [W_TAPE, R_TAPE].every((at) => hits(at, EX_RANGES)));
}

// ---- tagged and untagged loops: the time of a DEC BC loop ----------------------------------------------------------
// Runs the loop with BC = count from `pc` until it falls out at `end`, in ticks, with the machine's time on a T-state edge.
function loopTicks(m, pc, end, count, setup = () => {}) {
  const s = m.cpu.state;
  setup();
  Object.assign(s, { pc, b: count >> 8, c: count & 255, halted: 0, iff1: 0, iff2: 0 });
  m.bus.ticks = Math.ceil(m.bus.ticks / TICKS_PER_VT) * TICKS_PER_VT;
  const start = m.bus.ticks;
  while (s.pc !== end) m.stepInstruction();
  return m.bus.ticks - start;
}
const bare = (speed) => createMachine({ homeRom, exRom, speed, contention: 'none' });
const exromIn = (m) => () => { m.memory.portWrite(0xF4, 0x01); m.video.portWrite(0xFF, 0x80, 0); };   // EXROM over chunk 0
const times = {};
for (const speed of [1, 2, 4, 8]) {
  const m = bare(speed);
  times[speed] = {
    delete: loopTicks(m, 0x0354, 0x0359, 300),
    wait: loopTicks(m, 0x09ED, 0x09F2, 300),
    akey: loopTicks(m, 0x08B0, 0x08B5, 300, exromIn(m)),
  };
}
check('the DELETE delay loop takes the same ticks at 1x, 2x, 4x, 8x', [2, 4, 8].every((v) => times[v].delete === times[1].delete), JSON.stringify(times));
check('the "wait for a key" loop does too', [2, 4, 8].every((v) => times[v].wait === times[1].wait));
check('and the EXROM pause before "press any key"', [2, 4, 8].every((v) => times[v].akey === times[1].akey));
check('the loop is 300 passes of 26 T at 1x', times[1].wait === (300 * 26 - 5) * TICKS_PER_VT, `${times[1].wait / TICKS_PER_VT} T`);

{ // the same loop in RAM (a program's own) runs at the CPU's speed; so does a ROM copy in a cartridge in chunk 0
  const ramLoop = (speed) => {
    const m = bare(speed);
    m.memory.ram.set([0x0B, 0x79, 0xB0, 0x20, 0xFB, 0x18, 0xFE], 0x8000);
    return loopTicks(m, 0x8000, 0x8005, 300);
  };
  const t1 = ramLoop(1);
  check('the same loop in RAM is not slowed: 2x, 4x, 8x take 1/2, 1/4, 1/8', ramLoop(2) === t1 / 2 && ramLoop(4) === t1 / 4 && ramLoop(8) === t1 / 8, `${t1} ${ramLoop(8)}`);
  const m = bare(8);
  m.memory.homeCart[0] = { data: Uint8Array.from(homeRom.subarray(0, 0x2000)), writable: false };
  m.bus.remap();
  check('a copy of HOME in a cartridge in chunk 0 is not slowed', loopTicks(m, 0x0354, 0x0359, 300) === times[1].delete / 8);
}

// ---- the 1x alignment: ticks land on a video T-state edge when the door shuts -------------------------------------
{
  const m = bare(8), s = m.cpu.state;
  m.memory.ram.set([0x00, 0xC3, 0xED, 0x09], 0x8000);              // NOP; JP $09ED
  Object.assign(s, { pc: 0x8000, b: 0, c: 1, halted: 0, iff1: 0, iff2: 0 });
  m.bus.ticks = Math.ceil(m.bus.ticks / TICKS_PER_VT) * TICKS_PER_VT;
  m.stepInstruction();
  const odd = m.bus.ticks % TICKS_PER_VT;
  m.stepInstruction();                                             // JP
  m.stepInstruction();                                             // DEC BC: the first tagged opcode
  check('at 8x a NOP leaves ticks off the T-state grid', odd !== 0, `ticks mod 8 = ${odd}`);
  check('and the first tagged instruction lines it up and runs at 1x', m.bus.ticks % TICKS_PER_VT === 0 && m.bus.clockDiv === TICKS_PER_VT);
  while (s.pc !== 0x09F2) m.stepInstruction();
  m.stepInstruction();
  check('the first untagged instruction after it is at 8x again, no wait', m.bus.clockDiv === 1);
}

// ---- BEEP and SAVE through the stock ROM, typed with real keys ------------------------------------------------------
function record(m) {                                               // every OUT to $FE: [ticks, value]
  const edges = [], original = m.bus.cpuBus.out;
  m.bus.cpuBus.out = (port, value) => { if ((port & 0xFF) === 0xFE) edges.push([m.bus.ticks, value]); original(port, value); };
  return { edges, stop: () => { m.bus.cpuBus.out = original; } };
}
// The ENTER key's click (2 edges) is left out: the time from it to the first edge is the interpreter's work, which runs fast.
const relative = (edges) => edges.slice(2).map(([t, v]) => [(t - edges[2][0]) / TICKS_PER_VT, v].join(':'));
// With no video delays the times are exact; with them (the lab's measured model) an OUT to $FE may wait up to 6 T, more than once in a loop, for the
// video chip, according to where in the frame it falls, which the speed changes (the interpreter's work before it
// runs fast): so each gap between edges is within one such wait of its stock length. A gap of a frame or more is a wait
// for frames (SAVE's second between the header and the data): it ends on a frame, so within one frame.
const DELAY = 24, FRAME_T = 58688;
const same = (a, b, slack) => a.length === b.length && a.every((e, i) => {
  if (i === 0) return e.v === b[i].v;
  const gap = e.t - a[i - 1].t, stock = b[i].t - b[i - 1].t;
  return e.v === b[i].v && Math.abs(gap - stock) <= (stock >= FRAME_T ? FRAME_T : slack);
});
const edgesOf = (rel) => rel.map((e) => { const [t, v] = e.split(':').map(Number); return { t, v }; });
for (const contention of ['none', 'measured']) {
  const slack = contention === 'none' ? 0 : DELAY, beep = {};
  for (const speed of [1, 2, 4, 8]) {
    const m = machine(null, { speed, contention });
    type(m, '{BEEP} 0.1,0');
    const rec = record(m);
    chord(m, ENTER); run(m, 60);
    rec.stop();
    beep[speed] = edgesOf(relative(rec.edges));
  }
  check(`BEEP 0.1,0 gives edges (${contention}: the test sees the beeper)`, beep[1].length > 40, `${beep[1].length} edges`);
  for (const speed of [2, 4, 8]) {
    check(`BEEP edges at ${speed}x match 1x, ${contention} (gaps in T-states, within ${slack})`, same(beep[speed], beep[1], slack),
      `${beep[speed].length} edges, last ${beep[speed].at(-1).t} against ${beep[1].at(-1).t}`);
  }
  const save = {};
  for (const speed of [1, 8]) {
    const m = machine(null, { speed, contention });
    type(m, '10 {REM} X'); chord(m, ENTER);
    type(m, '{SAVE} "X"'); chord(m, ENTER); run(m, 40);
    const rec = record(m);
    chord(m, ENTER);                                               // any key: "Start tape, then press any key"
    run(m, 700);
    rec.stop();
    save[speed] = edgesOf(relative(rec.edges));
  }
  check(`SAVE writes pulses (${contention})`, save[1].length > 1000, `${save[1].length} pulses`);
  check(`SAVE at 8x: the same pulses with the same gaps, ${contention} (within ${slack})`, same(save[8], save[1], slack),
    `${save[8].length} pulses against ${save[1].length}, last ${save[8].at(-1).t} against ${save[1].at(-1).t}`);
}

// ---- interrupts above 1x -------------------------------------------------------------------------------------------
{
  const m = bare(8), ram = m.memory.ram;
  ram.fill(0x82, 0x8000, 0x8101);                                  // IM 2: every vector points at $8282
  ram.set([0x21, 0x00, 0x90, 0x34, 0xFB, 0xC9], 0x8282);          // LD HL,$9000; INC (HL); EI; RET
  ram.set([0xFB, 0x18, 0xFE], 0x8300);                             // EI; JR $
  Object.assign(m.cpu.state, { pc: 0x8300, sp: 0xFF00, i: 0x80, im: 2, iff1: 0, iff2: 0 });
  m.video.portWrite(0xFF, 0x00, 0);
  for (let i = 0; i < 20; i++) m.runFrame();
  check('at 8x an interrupt handler of EI: RET runs once a frame', ram[0x9000] >= 18 && ram[0x9000] <= 20, `${ram[0x9000]} runs in 20 frames`);
}
done();
