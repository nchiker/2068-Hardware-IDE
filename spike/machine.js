// Spike code (throwaway). Runs frames: CPU drives, devices catch up lazily.
"use strict";

import { createBus, TICKS_PER_FRAME } from './bus.js';
import { createMemory, createScld, createKeyboard } from './devices.js';

// cpuLib is TSRun's z80.js, imported by the caller from a local checkout (not copied here).
export function createMachine(cpuLib, homeRom, exRom, { video, extra = [], clockDiv = 4, contention = null } = {}) {
  let memory;
  const scld = createScld(() => memory);
  const screen = video ? video(scld) : scld;              // a replacement video device wraps or replaces the SCLD
  memory = createMemory(homeRom, exRom);
  const keyboard = createKeyboard();
  // Later slots map over earlier ones, so the video device (which may overlay memory) comes after memory.
  // Port claims go to the first slot, so SCLD ports are listed before the keyboard.
  const bus = createBus([memory, screen, keyboard, ...extra], { clockDiv, contention });
  const cpu = cpuLib.createZ80();
  let frameEnd = TICKS_PER_FRAME;
  return {
    bus, cpu, memory, video: screen, keyboard,
    runFrame() {
      const remaining = () => Math.ceil((frameEnd - bus.now()) / bus.clockDiv);
      bus.sub = 0; bus.lastT = -1;
      if (bus.contention === null) cpuLib.runZ80(cpu, bus.cpuBus, remaining(), bus.clock);
      else {
        // TSRun's budget counts instruction T-states only, not contention delays, so a long run would
        // overshoot the frame by all the delays in it. Step one instruction at a time and watch the clock.
        while (bus.now() < frameEnd && !cpu.halted) cpuLib.runZ80(cpu, bus.cpuBus, 1, bus.clock);
      }
      bus.sub = 0;
      if (bus.now() < frameEnd) bus.clock.tstates += remaining();
      screen.runTo(frameEnd);
      screen.nextFrame();
      if (screen.irqEnabled()) { bus.lastT = -1; bus.clock.tstates += cpuLib.irqZ80(cpu, bus.cpuBus); }
      frameEnd += TICKS_PER_FRAME;
    },
  };
}
