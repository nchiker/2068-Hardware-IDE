// A machine as data: the choices that make one, the file it is saved in, presets, whether the stock ROM still
// boots on it, and what its memory map is showing.
"use strict";

import { createMachine } from './machine.js';
import { CPU_SPEEDS, cpuHz } from './clock.js';
import { createHardwarePorts } from './hwregs.js';
import { createPiPart } from './pi-part.js';
import { createPretendPi } from './pretend-pi.js';
import { createStoragePart, createMemoryDisk } from './storage-part.js';
import { createNetPart } from './net-part.js';
import { createMapper, BANK_SIZE } from './mapper.js';
import { createScld2 } from './scld2.js';
import { createDmaPart } from './dma.js';
import { createKeysPart } from './keyboard.js';
import { createMouse } from './mouse.js';
import { createCommandHardware } from './command-hw.js';
import { createDoors } from './doors.js';
import { createVideoRom } from './video-rom.js';
import { REPORT_PATH } from './sound.js';

export const FORMAT = 'ts2068-lab-machine', VERSION = 1;

// Each slot lists what can be fitted. Slots with one choice are where later devices go.
export const SLOTS = {
  rom: ['stock', 'stock-commands', 'leap-v2', 'leapnext', 'leapnextc'],
  speed: CPU_SPEEDS,
  contention: ['measured', 'fuse', 'none'],
  memory: ['stock-48k', 'plus-128k', 'plus-512k', 'plus-1792k'],
  video: ['scld', 'scld2'],
  sound: ['ay-8912'],
  extras: ['none', 'pi'],
};
export const ADDED_KB = { 'stock-48k': 0, 'plus-128k': 128, 'plus-512k': 512, 'plus-1792k': 1792 };
export const MEMORY_LABELS = { 'stock-48k': '48K (stock)', 'plus-128k': '48K + 128K', 'plus-512k': '48K + 512K', 'plus-1792k': '48K + 1,792K' };
export const VIDEO_LABELS = { scld: 'Stock SCLD', scld2: 'SCLD 2 (invented)' };
export const EXTRAS_LABELS = { none: 'None', pi: 'Raspberry Pi hardware' };
export const ROM_LABELS = { stock: 'Classic TS2068', 'stock-commands': 'Classic + * commands', 'leap-v2': 'Leap V2 (type in full)', leapnext: 'LeapNext (new Leap V2)', leapnextc: 'LeapNext-C (C editor)' };
export const CONTENTION_LABELS = { measured: 'Measured on 2068s', fuse: "Fuse's rule", none: 'None' };
export const speedLabel = (speed) => `${speed}× · ${(cpuHz(speed) / 1e6).toFixed(3)} MHz${speed === 8 ? ' (experimental)' : ''}`;

const choices = (speed, contention) => ({ rom: 'stock', speed, contention, memory: 'stock-48k', video: 'scld', sound: 'ay-8912', extras: 'none' });
export const PRESETS = [
  { name: 'Stock TS2068', slots: choices(1, 'measured') },
  { name: 'Twice as fast', slots: choices(2, 'measured') },
  { name: 'Four times as fast', slots: choices(4, 'measured') },
  { name: 'Eight times as fast', slots: choices(8, 'measured') },
  { name: 'Stock, no video delays', slots: choices(1, 'none') },
];

export const stockConfig = () => makeConfig(PRESETS[0].name, PRESETS[0].slots);
export function makeConfig(name, slots, roms = { home: null, exrom: null }) {
  return { format: FORMAT, version: VERSION, name, slots: { ...slots }, roms: { ...roms } };
}
// A preset is about speed and delays: it leaves the ROM and the added parts alone.
const KEPT_BY_PRESETS = ['rom', 'memory', 'video', 'extras'];
export const HARDWARE_SLOTS = Object.keys(SLOTS).filter((k) => !KEPT_BY_PRESETS.includes(k));
// The preset these slots are, or null.
export const presetFor = (slots) => PRESETS.find((p) => HARDWARE_SLOTS.every((k) => p.slots[k] === slots[k])) ?? null;

export const configToText = (config) => JSON.stringify(config, null, 2) + '\n';

// "Classic + extension" (a changed ROM) became "Classic + * commands" (the stock ROM and the command hardware).
// LeapNext (dev ROM, LeapNext PLAN 8 H1) runs only on the SCLD 2 with at least 512K added: [owner ruling 2026-12-11].
// Returns the slots with that fitted, and what was added (words for a note). Other ROMs: unchanged.
// LeapNext-C (LeapNext's platform with a C editor) has the same need: it refuses to start with less than 512K added.
export const LEAPNEXT_MIN_KB = 512;
export const LEAPNEXT_NAMES = { leapnext: 'LeapNext', leapnextc: 'LeapNext-C' };     // the ROMs with that need, by their names in notes
export function leapNextNeeds(slots) {
  if (!Object.hasOwn(LEAPNEXT_NAMES, slots.rom)) return { slots, added: [] };
  const added = [];
  if ((ADDED_KB[slots.memory] ?? 0) < LEAPNEXT_MIN_KB) { slots = { ...slots, memory: 'plus-512k' }; added.push('512K of memory'); }
  if (slots.video !== 'scld2') { slots = { ...slots, video: 'scld2' }; added.push('the SCLD 2'); }
  return { slots, added };
}
export const currentRom = (rom) => (rom === 'stock-ext' ? 'stock-commands' : rom);

// -> { config, error: null } or { config: null, error: 'why' }
export function configFromText(text) {
  const bad = (error) => ({ config: null, error });
  let data;
  try { data = JSON.parse(text); } catch { return bad('not a machine file (it is not JSON)'); }
  if (data?.format !== FORMAT) return bad('not a TS2068 Lab machine file');
  if (data.version !== VERSION) return bad(`machine file version ${data.version}: this app reads version ${VERSION}`);
  if (typeof data.name !== 'string' || typeof data.slots !== 'object' || data.slots === null) return bad('the machine file is incomplete');
  data.slots.rom ??= 'stock';                    // files saved before there was a ROM choice mean the stock ROM
  data.slots.rom = currentRom(data.slots.rom);
  data.slots.extras ??= 'none';
  for (const [slot, allowed] of Object.entries(SLOTS)) {
    if (!allowed.includes(data.slots[slot])) return bad(`${slot}: ${JSON.stringify(data.slots[slot])} is not something this app can fit`);
  }
  const rom = (r) => (r && typeof r.name === 'string' && /^[0-9a-f]{64}$/.test(r.sha256) ? { name: r.name, sha256: r.sha256 } : null);
  const slots = Object.fromEntries(Object.keys(SLOTS).map((k) => [k, data.slots[k]]));
  return { config: makeConfig(data.name.slice(0, 80), slots, { home: rom(data.roms?.home), exrom: rom(data.roms?.exrom) }), error: null };
}

export async function sha256(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// piHost: what the Pi part talks to. Only the machine a person is using should be given a real one: left out,
// the part gets a pretend Pi, so boot checks and benchmarks can never move a real pin.
// netHost: what the network part talks to, on the same rule: left out, the switch is off, so only the machine a person
// is using can reach anything. null leaves the part out.
// The machine returned has added = { memory, video }: the invented parts, or null.
// roms: { home, ex }, and commands for the "*" command banks, which come with the command hardware and leave the ROM
// as it is.
export function machineFor(slots, roms, { piHost, storageHost, netHost, commandRom = roms.commands ?? null, ...options } = {}) {
  const extra = [];
  let added = null;
  const machine = createMachine({
    homeRom: roms.home, exRom: roms.ex, speed: slots.speed, contention: slots.contention,
    video: (scld, sound, keyboard) => {
      const fitted = fitNewParts({
        scld, sound, keyboard, banks: (ADDED_KB[slots.memory] ?? 0) * 1024 / BANK_SIZE, scld2: slots.video === 'scld2', commandRom,
        videoRom: slots.video === 'scld2' && commandRom && roms.video ? roms.video : null,   // *mode turns it on
        pi: slots.extras === 'pi' ? createPiPart(piHost ?? createPretendPi()) : null,
        storage: storageHost,
        net: netHost,
      });
      extra.push(...fitted.devices);
      added = fitted.added;
      return scld;
    },
    extra, ...options,
  });
  machine.added = added;
  return machine;
}

// The new parts of a machine, fitted one way for the lab and the tests alike (docs/MACHINE_PLAN.md, section 3).
// scld: the stock video chip, which the SCLD 2 wraps. Returns the bus devices, in slot order (a later one wins
// memory), and added = { memory, video, commands, doors, storage, net, sound2, dma, keys, mouse }, each null when not fitted. Every part fitted is a
// register part, so the door part's start-up reset (NEW) resets all of them.
// videoRom: { image, bank, bigBanks, table, keepOn } (rom-video/build.mjs), or null.
export function fitNewParts({ scld, sound = null, keyboard = null, banks = 0, scld2 = false, commandRom = null, pi = null, videoRom = null, storage, net }) {
  const video = scld2 ? createScld2(scld) : null;
  // Command banks live in the mapper; with them comes one 8K bank of system RAM for their drivers (MACHINE_PLAN 2.11;
  // *save/*load "name" screen keep a tape header and a picture's colours there).
  const memory = banks || video || commandRom ? createMapper({ banks, video, commandRom, systemBanks: commandRom ? 1 : 0 }) : null;
  const parts = [memory, video, pi].filter(Boolean);
  if (!parts.length && !commandRom && !videoRom) return { devices: [], added: { memory: null, video: null, commands: null, doors: null, storage: null, net: null, videoRom: null, sound2: null, dma: null, keys: null, mouse: null } };
  let ports = null;
  // The second AY comes with the command hardware too: quiet at every report and at start-up (core/sound.js).
  const second = commandRom && sound ? sound.secondChip() : null;
  const doors = createDoors({ mapper: memory, startup: () => { ports.reset(); if (second) sound.startupSilence(); } });
  if (second) doors.add({ at: [REPORT_PATH], home: 0b01, fn: () => sound.reportSilence() });
  const home2 = videoRom ? createVideoRom({ ...videoRom, doors, mapper: memory }) : null;
  if (home2 && video) {                                    // SCLD 2's $45 bit 2 is the video ROM's switch
    video.onRom = (on) => { home2.on = on; };
    home2.onShown = (shown) => video.bankShown(shown);
    home2.modeOf = () => video.mode;
  }
  const commands = commandRom ? createCommandHardware({ mapper: memory, doors }) : null;
  if (commands) parts.push(commands);
  // Storage comes with the command hardware (decision 13); storage: null leaves it out, a host replaces the memory disk.
  const files = commandRom && storage !== null ? createStoragePart(storage ?? createMemoryDisk()) : null;
  if (files) parts.push(files);
  // The network too (core/net-part.js).
  const network = commandRom && net !== null ? createNetPart(net) : null;
  if (network) parts.push(network);
  if (network) commands.onError = () => network.failed();
  if (second) parts.push(second);
  // The DMA comes with the command hardware too (core/dma.js).
  const dma = commandRom ? createDmaPart({ scld, mapper: memory, video }) : null;
  if (dma) parts.push(dma);
  // So do the new keys' registers (core/keyboard.js): every report puts their stock presses back.
  const keys = commandRom && keyboard ? createKeysPart(keyboard) : null;
  if (keys) { parts.push(keys); doors.add({ at: [REPORT_PATH], home: 0b01, fn: () => keys.reset() }); }
  // The mouse's ports come with the added parts too (core/mouse.js). Not a register part: a reset keeps its position.
  const mouse = commandRom ? createMouse() : null;
  ports = createHardwarePorts(parts);
  // Memory: the mapper, then the video ROM over chunks 0-1, then the command hardware (its door patch goes over
  // whichever HOME is there). The door part last (it wraps the bus).
  const devices = [memory, home2, commands, ports, mouse, doors].filter(Boolean);
  return { devices, added: { memory, video, commands, doors, storage: files, net: network, startup: doors, videoRom: home2, sound2: second, dma, keys, mouse, hwregs: ports } };
}

// Does the stock ROM still reach the same screen on this machine? Found out by booting it. It is written as a
// generator that stops every few frames, so a page can stay alive (and keep its sound going) while it runs.
const BOOT_FRAMES = 250, SLICE_FRAMES = 4;
const remembered = new WeakMap();                       // per set of ROMs: what each machine showed
export function* bootCheck(slots, stockRoms) {
  if (!remembered.has(stockRoms)) remembered.set(stockRoms, new Map());
  const booted = remembered.get(stockRoms);
  function* screenAfterBoot(s) {
    const key = `${s.speed},${s.contention},${s.memory},${s.video},${s.extras}`;
    if (!booted.has(key)) {
      const m = machineFor(s, stockRoms);
      m.video.videoOn = false;                            // only memory is compared
      for (let i = 1; i <= BOOT_FRAMES; i++) { m.runFrame(); if (i % SLICE_FRAMES === 0) yield; }
      booted.set(key, m.memory.ram.slice(0x4000, 0x5B00));
    }
    return booted.get(key);
  }
  const want = yield* screenAfterBoot(PRESETS[0].slots);
  const blank = !want.some((v, i) => i < 0x1800 && v !== 0);
  const got = yield* screenAfterBoot(slots);
  if (!blank && got.every((v, i) => v === want[i])) return { boots: true, why: '' };
  return { boots: false, why: 'it does not reach the stock start-up screen' };
}

export function bootsStockRom(slots, stockRoms) {
  const steps = bootCheck(slots, stockRoms);
  for (;;) { const step = steps.next(); if (step.done) return step.value; }
}

// What the CPU sees now, one entry per 8K chunk.
export function memoryMap(machine) {
  const mode = machine.video.portFF & 7;
  return Array.from({ length: 8 }, (_, c) => {
    const added = machine.added?.memory?.describe(c);
    const { kind, writable } = added ?? machine.memory.describe(c);
    const files = [];                               // display files the video chip is reading, if in HOME RAM
    const stockPicture = !machine.added?.video?.mode;
    if (!added && stockPicture && c === 2 && mode !== 1) files.push('screen');
    if (!added && stockPicture && c === 3 && mode !== 0) files.push('screen');
    return {
      start: c * 0x2000, end: c * 0x2000 + 0x1FFF, kind, writable,
      delayed: !added && machine.bus.contention !== null && machine.bus.contention.chunks[c] === 1,
      note: files.join(' '),
    };
  });
}
