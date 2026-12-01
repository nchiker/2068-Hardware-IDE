// SPIKE (throwaway). For the stock comparison: the candidate machine gets the spike chip, the hooked second HOME
// (or --mark's), and the screen bank. After boot, at the first interrupt that did not stop inside changed bytes, it
// turns on mode 2, watch and the second HOME. $0D31 turns them off (as the chip's reset would); they come back on
// at the next safe interrupt, so the second HOME runs nearly all the time.
//   node tests/rom-compare.mjs --home roms/ts2068-0.rom --ex roms/ts2068-1.rom --fit spike/scld2-b/fit.mjs
// SCLD2B_VARIANT=mark picks the marked stock copy instead.
"use strict";
import { createMapper } from '../../core/mapper.js';
import { createHardwarePorts } from '../../core/hwregs.js';
import { readFileSync } from 'node:fs';
import { diffMap, stockHome } from './build.mjs';
import { createScld2b } from './scld2b.js';
import { createSecondHome } from './machine.mjs';

const variant = process.env.SCLD2B_VARIANT ?? 'hooks';
// Built beforehand by node spike/scld2-b/build.mjs (workers must not all assemble at once).
const built = { home: Uint8Array.from(readFileSync(new URL(`out/${variant}/home.rom`, import.meta.url))) };
const rom = Uint8Array.from(readFileSync(new URL(`out/${variant}/commands.bin`, import.meta.url)));
const runs = diffMap(stockHome, built.home);
const inside = (pc) => runs.some(([a, b]) => pc > a && pc <= b);
const BOOTED = 120;                                         // frames: the start-up screen is done
export const counts = { on: 0, unsafe: 0, resets: 0 };

export default function fit() {
  const chip = createScld2b();
  const mapper = createMapper({ commandRom: rom });
  const second = createSecondHome(built.home, chip);
  let machine = null, frames = 0;
  const fetched = (addr) => {
    if (addr === 0x0D31) { if (chip.link & 4) { counts.resets++; chip.reset(); } return; }
    if (frames < BOOTED || chip.link & 4 || mapper.slots[1] !== 0xFF) return;
    const s = machine.cpu.state, pc = machine.memory.ram[s.sp] | (machine.memory.ram[(s.sp + 1) & 0xFFFF] << 8);
    if (inside(pc)) { counts.unsafe++; return; }
    chip.setMode(2);
    chip.setLink(5);
    counts.on++;
  };
  return {
    extra: [second, mapper, createHardwarePorts([mapper, chip])],
    attach(m) {
      machine = m;
      chip.bind(m.video, m.bus);
      m.bus.watchFetches([0x0038, 0x0D31], fetched);
      const runFrame = m.runFrame;
      m.runFrame = () => { frames++; runFrame(); };
      // SCLD2B_FREE=1: the hooks take no time (to tell a timing difference from a wrong result). Instructions run
      // while the screen bank is in slot 1, or from the second HOME's own bytes, are given back their time.
      if (process.env.SCLD2B_FREE) {
        const cpu = m.bus.cpu, step = cpu.step.bind(cpu), own = (pc) => (pc >= 0x3CDC && pc < 0x3D00) || (pc >= 0x13 && pc < 0x18) || (pc >= 0x5F && pc < 0x66);
        cpu.step = () => {
          const before = m.bus.ticks, pc = cpu.state.pc, hook = (chip.link & 4) && (mapper.slots[1] === 0xF2 || own(pc));
          step();
          if (hook) m.bus.ticks = before;
        };
      }
      m.added = { memory: mapper, video: chip, commands: null };
    },
  };
}
