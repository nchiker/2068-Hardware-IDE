// Build step 2 of docs/MACHINE_PLAN.md: the lab's "Classic + * commands" machine with the video ROM and its screen
// bank turned on and kept on, even through reset and NEW. The video ROM only MOVES the screen code, so every case
// must come out as on stock. Built by node rom-video/build.mjs (roms/).
//   node tests/rom-compare.mjs --home roms/ts2068-0.rom --ex roms/ts2068-1.rom --fit tests/video-rom-fit.mjs
//   node tests/programs.mjs --home roms/ts2068-0.rom --ex roms/ts2068-1.rom --fit tests/video-rom-fit.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { BANK_SIZE } from '../core/mapper.js';
import { fitNewParts } from '../core/config.js';

const file = (name) => new URL(`../roms/${name}`, import.meta.url);
export const videoRom = {
  image: new Uint8Array(readFileSync(file('ts2068-0-video.rom'))),
  bank: new Uint8Array(readFileSync(file('screen-bank.bin'))),
  bigBanks: [new Uint8Array(readFileSync(file('screen-bank-64x24.bin'))), new Uint8Array(readFileSync(file('screen-bank-64x48.bin')))],
  table: JSON.parse(readFileSync(file('video-doors.json'), 'utf8')),
};
const commandRom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
export const fitted = [];
// Every command bank any machine of this fit was shown (the stock comparisons' cache clears and reads it).
export const shownBanks = new Set();
function watchBanks({ memory }) {
  const show = memory.showCommand;
  memory.showCommand = (n) => { if (n !== null) shownBanks.add(n); show(n); };
}

export default function fit() {
  let added = null;
  return {
    extra: [],
    video(scld, sound, keyboard) {
      const parts = fitNewParts({ scld, sound, keyboard, banks: 128 * 1024 / BANK_SIZE, scld2: true, commandRom, videoRom: { ...videoRom, keepOn: true } });
      added = parts.added;
      watchBanks(added);
      return parts.devices;
    },
    attach(machine) {
      machine.added = added; fitted.push(added);
      if (process.env.VIDEO_ROM_FREE) giveStubTimeBack(machine, added.videoRom, videoRom.table);
    },
  };
}

// VIDEO_ROM_FREE=1: the stubs take no time, so a comparison tells a wrong result from a slower one. Every instruction
// fetched from the video ROM's stub region is given its time and its step of the R register back, except the stock
// bytes kept there. The bank turns
// each RST $10 into CALL co_rst10 (17 T, not 11): that RST's stub gives back 6 T more.
const S0 = [0x0500, 0x0A81], KEPT = [[0x0A00, 0x0A01], [0x08A6, 0x08A8]];
function giveStubTimeBack(machine, videoRom, table) {
  const { bus } = machine, cpu = bus.cpu, step = cpu.step.bind(cpu);
  const free = table.free ?? { bank: [], calls: [] };                 // the bank's telling code (steps B, C1)
  const ranges = typeof free.bank[0] === 'number' ? [free.bank] : free.bank, paid = free.paid ?? [], patches = free.patches ?? [];
  cpu.step = () => {
    const pc = cpu.state.pc;
    const told = videoRom.shown && ((ranges.some(([a, b]) => pc >= a && pc <= b) && !paid.includes(pc)) || free.calls.includes(pc));
    const stub = told || (videoRom.mapped && ((pc >= S0[0] && pc <= S0[1] && !KEPT.some(([a, b]) => pc >= a && pc <= b)) || (patches.includes(pc) && !videoRom.shown)));   // a patch site is HOME code; $2254 and $225B are bank addresses too
    if (!stub) return step();
    const before = bus.ticks, r = cpu.state.r, rst = (bus.peek(pc) & 0xC7) === 0xC7;
    const result = step();
    bus.ticks = before - (rst ? 6 * bus.clockDiv : 0);
    cpu.state.r = r;                                           // programs use R as a random number
    return result;
  };
}
