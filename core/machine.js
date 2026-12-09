// A whole machine: devices on a bus, run a frame at a time. The CPU drives; devices catch up when touched.
"use strict";

import { createBus } from './bus.js';
import { createMemory } from './memory.js';
import { createScld } from './scld.js';
import { createKeyboard } from './keyboard.js';
import { createSound } from './sound.js';
import { createTapeDeck } from './tape-deck.js';
import { parseDck } from './tsrun/dock.js';
import { createContention } from './contention.js';
import { TICKS_PER_FRAME, TICKS_PER_VT } from './clock.js';

// How long the interrupt request stays up, in video T-states. 32 is Fuse's figure; real hardware unknown.
// 0 means "only at the instant the frame ends", which is what TSRun does.
export const DEFAULT_IRQ_HOLD = 32;

// options: homeRom, exRom, speed (CPU, 1 2 4 or 8 times stock), contention ('measured' | 'fuse' | 'none' or a
// model object), slowDoor (false: the slow door off, tests only), irqHold, video(scld, sound, keyboard) to wrap or replace the video device, extra: more devices.
export function createMachine(options) {
  const { homeRom, exRom, speed = 1, contention = 'measured', irqHold = DEFAULT_IRQ_HOLD, video, extra = [], slowDoor = true } = options;
  const model = (choice) => (typeof choice === 'string' ? createContention(choice) : choice);
  let memory, screen;
  const scld = createScld({ ramOf: () => memory.ram });
  const sound = createSound();
  const keyboard = createKeyboard();
  screen = video ? video(scld, sound, keyboard) : scld;
  memory = createMemory({ homeRom, exRom, videoWatcher: screen });
  const tape = createTapeDeck({ sound });
  keyboard.ear = tape.ear;
  // Slot order. Memory first, so a later device can map over it. Ports are first come: devices that decode a
  // whole low byte (memory $F4, sound $F5 $F6) must precede the video chip, whose border takes ANY even port.
  const bus = createBus([memory, sound, screen, keyboard, tape, ...extra], {
    speed, contention: model(contention), slowDoor,
  });
  const cpu = bus.cpu, state = cpu.state;
  let requestUntil = 0;                       // the interrupt request is up while ticks < this

  // A halted CPU repeats 4 T no-op fetches. When nothing can delay or interrupt them, skip to the frame end.
  function skipHalt(end) {
    if (bus.contention !== null && bus.contention.chunks[state.pc >>> 13]) return false;
    const cycle = 4 * bus.clockDiv, count = Math.ceil((end - bus.ticks) / cycle);
    bus.ticks += count * cycle;
    state.r = (state.r & 0x80) | ((state.r + count) & 0x7F);
    return true;
  }

  // One CPU step, taking a pending interrupt first.
  function step() {
    if (requestUntil > bus.ticks && cpu.irq()) { requestUntil = 0; return; }
    cpu.step();
  }

  function endFrame() {
    const end = bus.frameStart + TICKS_PER_FRAME;
    screen.runTo(end);
    tape.runTo(end);
    sound.runTo(end);
    bus.frameStart = end;
    screen.nextFrame(end);
    for (const d of bus.devices) d.onFrame?.(end);
    if (!screen.irqEnabled()) return;
    // A wait for invented hardware that ran past the frame's end does not use up the request (bus.stall).
    const waited = bus.stallTo > end ? bus.stallTo - Math.max(end, bus.stallFrom) : 0;
    if (irqHold === 0) cpu.irq();
    else requestUntil = end + irqHold * TICKS_PER_VT + waited;
  }

  return {
    bus, cpu, memory, video: screen, keyboard, sound, tape,
    // Both can be changed while the machine runs.
    setSpeed(multiple) { bus.setSpeed(multiple); },
    setContention(choice) { bus.setContention(model(choice)); },
    // A .dck file. Returns null, or why it could not be read. The ROM looks for a cartridge at reset.
    insertCartridge(bytes) {
      const parsed = parseDck(bytes);
      if (parsed.err === null) memory.insertCartridge(parsed.blocks);
      return parsed.err;
    },
    runFrame() {
      const end = bus.frameStart + TICKS_PER_FRAME;
      while (bus.ticks < end) {
        step();
        if (state.halted && requestUntil <= bus.ticks && bus.ticks < end && skipHalt(end)) break;
      }
      endFrame();
    },
    // One instruction, ending the frame when it crosses the boundary (for debuggers and trace tests).
    stepInstruction() {
      step();
      if (bus.ticks >= bus.frameStart + TICKS_PER_FRAME) endFrame();
    },
    reset() { requestUntil = 0; bus.reset(); },
  };
}
