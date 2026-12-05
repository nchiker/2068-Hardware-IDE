// The RAM slot counter (core/slot-count.js; docs/FPGA_ARCHITECTURE.md 2.8): a measurement of the slots each user of the one
// outside RAM would take on the FPGA machine, per 2068 line. Known cases with counts worked out by hand from the study's figures
// (2.4-2.5), and the proof that counting changes nothing: the same typed program with and without it leaves the same RAM,
// registers, ticks and frame.
//   node tests/slot-count.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { createScld2, VID, COMMAND, SPRITE } from '../core/scld2.js';
import { createSlotCounter, FIRST_PICTURE_LINE, TICKS_PER_LINE } from '../core/slot-count.js';
import { createMachine } from '../core/machine.js';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { FRAME_W, SCREEN_X } from '../core/raster.js';
import { machine, enter, run } from './commands-lib.mjs';
import { checker, homeRom, exRom } from './lib.mjs';

const { check, done } = checker();
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const PICTURE = Array.from({ length: 192 }, (_, i) => FIRST_PICTURE_LINE + i);        // the 2068 lines that show the picture

// ---- the chip alone: display, sprites, engine, counted exactly (the stub is scld2-sprites's) --------------------------------------------
function chip() {
  const bus = { frameStart: 0, ticks: 0, stall() {} };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub), counter = createSlotCounter({ video: c }).attach();
  const k = { c, bus, stub, counter, w: (r, v) => c.write(r, v, bus.frameStart + 100) };
  k.frame = () => {                                                  // the beam paints the 192 picture lines, and the frame ends
    const px = new Uint32Array(FRAME_W);
    if (stub.picture) for (let sy = 0; sy < 192; sy++) stub.picture(px, 0, sy, SCREEN_X, SCREEN_X + 512);
    counter.frameEnd(bus.frameStart + TICKS_PER_FRAME);
    bus.frameStart += TICKS_PER_FRAME; bus.ticks = bus.frameStart; c.tick(bus.frameStart);
    return counter.last;
  };
  k.sprite = (n, x, y) => {
    k.w(SPRITE.select, n);
    for (const b of [x & 255, x >> 8, y & 255, y >> 8, 0, 1, 0, 0]) k.w(SPRITE.data, b);
  };
  k.params = (...values) => { k.w(VID.pindex, 0); for (const v of values) k.w(VID.pdata, v); };
  k.command = (n) => { bus.ticks = bus.frameStart + 100; k.w(VID.command, n); };
  return k;
}
const sum = (a) => a.reduce((s, v) => s + v, 0);

// An idle screen: the display reads every byte of the picture once, two bytes a slot. Study 2.4: bytes a 2068 line 128, 256, 256, 512, 512, 1,024.
{
  const WORDS = { 1: 64, 2: 128, 3: 128, 4: 256, 5: 256, 6: 512 };
  for (const mode of [1, 2, 3, 4, 5, 6]) {
    const k = chip(); k.w(VID.mode, mode);
    const f = k.frame(), words = WORDS[mode];
    check(`mode ${mode} idle: display ${words} slots on each of the 192 picture lines, none elsewhere; frame ${192 * words}; no sprites, no engine`,
      PICTURE.every((l) => f.line.display[l] === words) && sum(f.line.display) === 192 * words && f.worst.display === words
      && f.sum.sprites === 0 && f.sum.engine === 0, `${f.line.display[FIRST_PICTURE_LINE]} ${f.sum.display}`);
  }
  const k = chip(); k.w(VID.mode, 0);
  check('mode 0 (the stock picture, in block RAM): no display slots', k.frame().sum.display === 0);
}
// Mode 6 with 16 sprites on a line: 16 shape rows of 16 bytes for each of the two picture lines = 256 slots (study 2.4). 16 sprites at y = 100
// cover picture lines 100-115 = 2068 lines 50-57, eight of them; display 512 as before: the worst line is 768.
{
  const k = chip(); k.w(VID.mode, 6);
  for (let n = 0; n < 16; n++) k.sprite(n, 20 * n, 100);
  k.w(SPRITE.control, 3); k.frame();
  const f = k.frame();
  check('mode 6, 16 sprites at y 100: sprites 256 slots on 2068 lines 50-57 (picture lines 100-115) only; frame 2,048',
    f.line.sprites.every((v, l) => v === (l >= FIRST_PICTURE_LINE + 50 && l < FIRST_PICTURE_LINE + 58 ? 256 : 0)) && f.sum.sprites === 2048, `${f.sum.sprites}`);
  check('... the worst line is display 512 + sprites 256 = 768 of 1,792 slots', f.worst.all === 768 && f.worst.display === 512 && f.worst.sprites === 256 && f.line.display[FIRST_PICTURE_LINE + 50] === 512);
  // a 17th sprite on the line does not take more: 16 a line at most
  k.sprite(16, 400, 100); k.w(SPRITE.control, 3); k.frame();
  check('a 17th sprite on those lines takes no more: 16 a line at most', k.frame().worst.sprites === 256);
}
{
  const k = chip(); k.w(VID.mode, 2);
  for (let n = 0; n < 16; n++) k.sprite(n, 10 * n, 100);
  k.w(SPRITE.control, 3); k.frame();
  const f = k.frame();
  check('mode 2, 16 sprites at y 100: 16 x 8 = 128 slots on each of 16 lines; frame 2,048', f.worst.sprites === 128 && f.sum.sprites === 2048 && f.line.sprites[FIRST_PICTURE_LINE + 100] === 128);
}
// Engine: a full-screen *box. Mode 2: 192 lines of 256 bytes = 128 words written a line = 24,576 slots. The simulator keeps the engine busy for
// 49,152 pixels at 14 million a second (a fill goes at the copy rate: FILL_RATE is not used) = 99,091 ticks, so the slots come at 1,792 x 24,576 / 99,091 = 444 a line.
{
  const k = chip(); k.w(VID.mode, 2);
  k.params(0, 0, 0, 0, 0, 1, 192, 0); k.command(COMMAND.box);
  const f = k.frame(), ticks = Math.ceil(49152 / 14e6 * 28224000);
  const per = TICKS_PER_LINE * 24576 / ticks;
  check('mode 2 full-screen *box: 24,576 engine slots in all', near(f.sum.engine, 24576, 0.01), `${f.sum.engine}`);
  check(`... spread over the ${ticks} ticks the engine is busy: ${per.toFixed(1)} a line (lines 1 to 54), 0 after`,
    near(f.line.engine[1], per, 0.01) && near(f.line.engine[54], per, 0.01) && f.line.engine[56] === 0, `${f.line.engine[1]}`);
  const k1 = chip(); k1.w(VID.mode, 1); k1.params(0, 0, 0, 0, 0, 1, 192, 0); k1.command(COMMAND.box);
  check('mode 1 (16 colours): the same *box writes half the words, 12,288', near(k1.frame().sum.engine, 12288, 0.01));
  const k5 = chip(); k5.w(VID.mode, 5); k5.params(0, 0, 0, 0, 0, 2, 128, 1); k5.command(COMMAND.box);
  check('mode 5 full-screen *box: 384 lines of 256 bytes = 128 words: 49,152 slots', near(k5.frame().sum.engine, 49152, 0.01));
}
// A 256-colour copy at the invented rate: reads one word and writes one word for each two pixels: 889 pixels a line of time = 889 slots a line (study 2.5: 889).
{
  const k = chip(); k.w(VID.mode, 2);
  k.params(0, 0, 0, 0, 0, 1, 96, 0, 0, 0, 96, 0); k.command(COMMAND.copy);      // 256 x 96 from (0,0) to (0,96)
  const f = k.frame(), ticks = Math.ceil(24576 / 14e6 * 28224000);
  check('mode 2 copy of 256 x 96: 96 lines x (128 read + 128 written) = 24,576 slots', near(f.sum.engine, 24576, 0.01), `${f.sum.engine}`);
  check(`... ${(TICKS_PER_LINE * 24576 / ticks).toFixed(1)} a line while it runs: the study's 889`, near(f.line.engine[1], 889, 1), `${f.line.engine[1]}`);
  // a letter: 8 rows of 4 words written; a letter with OVER reads them too
  const kl = chip(); kl.w(VID.mode, 2);
  kl.params(...new Array(16).fill(0), 255, 0, 255, 0, 255, 0, 255, 0, 0, 0, 1, 7, 0, 0, 0, 0);
  kl.command(COMMAND.letter);
  check('mode 2 letter: 8 rows x 4 words = 32 slots', near(kl.frame().sum.engine, 32, 0.01));
  const ko = chip(); ko.w(VID.mode, 2);
  ko.params(...new Array(16).fill(0), 255, 0, 255, 0, 255, 0, 255, 0, 0, 0, 1, 7, 0, 0, 0, 0); ko.w(VID.pindex, 28); ko.w(VID.pdata, 2);
  ko.command(COMMAND.letter);
  check('mode 2 letter with OVER: 32 words read + 32 written = 64 slots', near(ko.frame().sum.engine, 64, 0.01));
}
// The watch redraw is counted apart (the simulator charges it no time): a stock screen redrawn whole into mode 2 is 768 cells x 8 rows x 4 words.
{
  const k = chip(); k.w(VID.mode, 2); k.stub.ram[0x5800] = 7;
  k.counter.reset(); k.w(VID.link, 1);                               // watch on: the whole stock view drawn
  const f = k.frame();
  check('watch on in mode 2: the whole stock view drawn = 768 x 32 = 24,576 slots, counted as watch and not as engine', f.sum.watch === 24576 && f.sum.engine === 0, `${f.sum.watch}`);
}

// ---- the processor, with code worked out by hand ---------------------------------------------------------------------------------------
// LD HL,($8000) is 16 T and 5 accesses (the fetch, 2 operand reads, 2 data reads); LD ($8002),HL the same; JP $9001 is 10 T and 3: 13 accesses in 42 T.
// A line is 224 T at 1x: 5.33 passes. DI first, so no interrupt.
{
  const loop = [0xF3, 0x2A, 0x00, 0x80, 0x22, 0x02, 0x80, 0xC3, 0x01, 0x90];
  for (const speed of [1, 2, 4, 8]) {
    const m = createMachine({ homeRom, exRom, speed });
    m.memory.ram.set(loop, 0x9000); m.cpu.state.pc = 0x9000;
    const counter = createSlotCounter({ bus: m.bus, memory: m.memory }).attach();
    m.runFrame(); counter.reset();
    for (let i = 0; i < 10; i++) m.runFrame();
    const want = 13 * 58688 * speed / 42, s = counter.stats;                // a frame is 58,688 T at 1x
    check(`machine-code loop at ${speed}x: 13 accesses in each 42 T: ${want.toFixed(0)} CPU slots a frame, all in the outside RAM`,
      near(s.perFrame.cpu, want, 40) && s.perFrame.cpuAll === s.perFrame.cpu, `${s.perFrame.cpu.toFixed(1)} want ${want.toFixed(1)}`);
    check(`... no line over the study's bound of ${[75, 150, 299, 598][Math.log2(speed)]} (1,792 x speed / 8 / 3)`, s.worst.cpu <= [75, 150, 299, 598][Math.log2(speed)], `${s.worst.cpu}`);
  }
  // stock display RAM: the same loop at $5800 reads block RAM, not the outside RAM
  const m = createMachine({ homeRom, exRom, speed: 1 });
  m.memory.ram.set([0xF3, 0x3A, 0x00, 0x58, 0xC3, 0x01, 0x90], 0x9000); m.cpu.state.pc = 0x9000;     // LD A,($5800); JP
  const counter = createSlotCounter({ bus: m.bus, memory: m.memory }).attach();
  m.runFrame(); counter.reset(); for (let i = 0; i < 5; i++) m.runFrame();
  const s = counter.stats;
  // The contention model delays $5800 reads, so the passes are fewer than 7 in 23 T; what is checked is the split: of the 4 accesses of
  // LD A,(nn) and 3 of JP, only the data read is in block RAM.
  check('a read of $5800 (stock display RAM, block RAM in the FPGA) takes no outside slot: 1 of each 7 accesses', near(s.perFrame.cpu / s.perFrame.cpuAll, 6 / 7, 0.001), `${s.perFrame.cpu} of ${s.perFrame.cpuAll}`);
}
// Off, nothing is wrapped; detach puts the bus back.
{
  const m = createMachine({ homeRom, exRom }), before = m.bus.cpuBus.fetch;
  const c = createSlotCounter({ bus: m.bus, memory: m.memory }).attach();
  check('attached: the bus is wrapped', m.bus.cpuBus.fetch !== before && m.bus.devices.length > 4);
  c.detach();
  check('detached: the bus is as it was', m.bus.cpuBus.fetch === before && !m.bus.devices.some((d) => d.name === 'slot counter'));
}

// ---- typed on a fitted machine: a BASIC loop at 1x and 8x, and a full-screen *box --------------------------------------------------------
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
{
  const m = machine(null);                                           // stock machine
  const counter = createSlotCounter({ bus: m.bus, memory: m.memory }).attach();
  enter(m, '10 {LET} a=a+1', 5); enter(m, '20 {GO TO} 10', 5); enter(m, '{RUN}', 5);
  run(m, 5); counter.reset(); run(m, 20);
  const one = counter.stats;
  check('BASIC loop at 1x: no line over the study\'s bound of 75 outside slots, and the ROM and RAM it reads do take slots (average above 20 a line)',
    one.worst.cpu <= 75 && one.perLine.cpu > 20, `worst ${one.worst.cpu}, average ${one.perLine.cpu.toFixed(1)} a line`);
  check('... the BASIC program and its variables are in $4000-$7FFF: some of the accesses are block RAM, so the outside slots are fewer than all (the study counted all)',
    one.perLine.cpuAll > one.perLine.cpu * 1.05, `${one.perLine.cpuAll.toFixed(1)} all, ${one.perLine.cpu.toFixed(1)} outside`);
  m.setSpeed(8); run(m, 5); counter.reset(); run(m, 20);
  const eight = counter.stats;
  // Less than 8 times, because the video chip still delays accesses to $4000-$7FFF by the same time in ticks, which is more T-states at 8x.
  check('BASIC loop at 8x: between 5 and 8 times the accesses of 1x (the contention at $4000-$7FFF costs the same ticks, more T-states), no line over 598',
    eight.perFrame.cpu / one.perFrame.cpu > 5 && eight.perFrame.cpu / one.perFrame.cpu <= 8.05 && eight.worst.cpu <= 598, `ratio ${(eight.perFrame.cpu / one.perFrame.cpu).toFixed(2)}, worst ${eight.worst.cpu}`);
  m.setSpeed(1);
  counter.detach();
}
{
  // Mode 6, where BASIC's *box is the engine's alone (in modes 1 and 2 the ROM also writes stock memory, and the chip follows it: that is the watch's work).
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
  enter(m, '*mode 6', 80);
  const counter = createSlotCounter({ bus: m.bus, memory: m.memory, video: m.added.video }).attach();
  counter.reset();
  enter(m, '*box 0,0,512,384', 100);
  const s = counter.stats, engine = s.perFrame.engine * s.frames;
  // The box: 384 lines of 512 bytes = 256 words a line = 98,304 slots. The report's letters and the scroll that makes room for it are told letters and copies: some thousands.
  check('typed *box 0,0,512,384 in mode 6: at least the 98,304 engine slots of the box, and under 25,000 more for the report\'s letters and scrolls',
    engine >= 98304 && engine < 98304 + 25000, `${engine.toFixed(0)} in ${s.frames} frames`);
  check('... the display took 98,304 slots a frame (512 a line)', near(s.perFrame.display, 98304, 0.5) && s.worst.display === 512, `${s.perFrame.display}`);
  check('... the engine never asked for more than the study\'s 889 a line (it is held to the copy rate), and the worst line stayed inside 1,792',
    s.worst.engine <= 890 && s.worst.all < 1792, `engine ${s.worst.engine.toFixed(0)}, line ${s.worst.all.toFixed(0)}`);
  check('... the box made the processor wait for the engine (the register writes that follow it): it was busy', m.added.video.seen.waits > 0);
  counter.detach();
}

// ---- counting changes nothing ---------------------------------------------------------------------------------------------------------
// The same typed program on two machines, one counting: the RAM (stock, added, video), the registers, the ticks and the frame must be the same.
{
  const program = ['*mode 2', '{INK} 200: {PAPER} 100: {CLS}', '*box 10,20,60,40', '*copy 0,0,80,60,100,90', '{PRINT} "HELLO"; {AT} 5,5; "WORLD"', '{CIRCLE} 128,88,50', '*box 0,0,256,192'];
  const outcome = (counting, speed) => {
    const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
    if (speed !== 1) m.setSpeed(speed);
    let counter = null;
    if (counting) counter = createSlotCounter({ bus: m.bus, memory: m.memory, video: m.added.video }).attach();
    for (const line of program) enter(m, line, 60);
    if (counter) check(`the counting run counted something (${counter.stats.frames} frames, ${counter.stats.perFrame.cpu.toFixed(0)} CPU slots a frame)`, counter.stats.frames > 100 && counter.stats.perFrame.cpu > 0);
    const s = m.cpu.state;
    return { ram: m.memory.ram, video: m.added.video.ram, system: m.added.memory.system, state: JSON.stringify(s), ticks: m.bus.ticks, frameStart: m.bus.frameStart,
      frame: m.video.frame().rgba, frames: m.added.video.frames, mode: m.added.video.mode, log: m.added.video.log.join('|'), seen: JSON.stringify(m.added.video.seen) };
  };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (const speed of [1, 8]) {
    const off = outcome(false, speed), on = outcome(true, speed);
    check(`typed program at ${speed}x, counting on and off: the same stock RAM, video RAM, system RAM, frame`, same(off.ram, on.ram) && same(off.video, on.video) && same(off.system, on.system) && same(off.frame, on.frame));
    check(`... and the same CPU registers, ticks, frame count, chip log and chip statistics`, off.state === on.state && off.ticks === on.ticks && off.frameStart === on.frameStart
      && off.frames === on.frames && off.mode === on.mode && off.log === on.log && off.seen === on.seen, `${off.ticks} ${on.ticks}`);
  }
}
done();
