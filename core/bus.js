// The Z80 bus. Devices map memory and decode ports; the bus keeps time in master ticks and applies the
// contention model. Interface: docs/DEVICE_INTERFACE.md.
"use strict";

import { createZ80 } from './z80.js';
import { waitTicks } from './contention.js';
import { ticksPerT, TICKS_PER_VT } from './clock.js';

const CHUNKS = 8, CHUNK_SIZE = 0x2000;

// speed: the CPU as a multiple of stock (1, 2, 4, 8).
// slowDoor: false turns the slow door off (for the comparison suite, to show that it sees the door's work: tests only).
export function createBus(devices, { speed = 1, contention = null, slowDoor = true } = {}) {
  const open = new Uint8Array(CHUNK_SIZE).fill(0xFF);        // nothing drives the data bus
  const sink = new Uint8Array(CHUNK_SIZE);                   // writes that go nowhere
  // fast[c] = 1: invented memory is mapped there, which the video chip does not delay.
  // slow[c]: the slow door's tags beside read[c] (a Uint8Array of 8K, 1 = run at 1x), or null when nothing there is tagged.
  const map = { read: new Array(CHUNKS), write: new Array(CHUNKS), watch: new Array(CHUNKS), fast: new Uint8Array(CHUNKS), slow: new Array(CHUNKS).fill(null) };
  const readPort = new Array(256).fill(null), writePort = new Array(256).fill(null);
  const undelayed = new Uint8Array(256);                     // ports of invented hardware the video chip leaves alone

  // delayed[c] = 1: memory cycles in chunk c wait for the video chip. Worked out when the mapping or the delay
  // model changes, so that a memory cycle only has to look it up.
  const delayed = new Uint8Array(CHUNKS);
  const tagged = new Uint8Array(CHUNKS);                     // tagged[c] = 1: chunk c has slow tags
  const refreshDelays = () => {
    for (let c = 0; c < CHUNKS; c++) tagged[c] = map.slow[c] !== null ? 1 : 0;
    for (let c = 0; c < CHUNKS; c++) delayed[c] = bus.contention !== null && bus.contention.chunks[c] === 1 && map.fast[c] === 0 ? 1 : 0;
  };

  const bus = {
    devices, map, open, sink,
    ticks: 0,
    frameStart: 0,                                           // tick at which the current frame began
    speed,                                                   // the ceiling: as chosen in the app
    setting: speed,                                          // the speed register's value as a multiple ($08), at most the ceiling
    tapePlaying: false,                                      // a tape plays: 1x (set by the tape deck)
    base: speed,                                             // the speed in effect outside the slow door
    clockDiv: ticksPerT(speed),                              // ticks per CPU T-state now
    contention,                                              // change it with setContention
    setContention(next) { bus.contention = next; refreshDelays(); },
    // The ceiling, from the app's panel; the register's value goes with it.
    setSpeed(multiple) { ticksPerT(multiple); bus.speed = multiple; bus.setting = multiple; applyClock(); },
    // The speed register: a multiple, at most the ceiling.
    setSetting(multiple) { bus.setting = Math.min(multiple, bus.speed); applyClock(); },
    setTapePlaying(playing) { if (bus.tapePlaying !== playing) { bus.tapePlaying = playing; applyClock(); } },
    // The one place that works out the speed in effect: 1x while a tape plays or an instruction from a tagged byte
    // runs, else the register's value up to the ceiling.
    effective() { return slowNow ? 1 : bus.base; },
    signals: { exrom: false },                               // port $FF bit 7: which bank a paged chunk shows
    remap() {
      for (let c = 0; c < CHUNKS; c++) { map.read[c] = open; map.write[c] = sink; map.watch[c] = null; map.fast[c] = 0; map.slow[c] = null; }
      for (const d of devices) d.mapMemory?.(map, bus);      // slot order: a later device wins
      refreshDelays();
    },
    // fn(addr) before each instruction fetch from one of these addresses. Several parts may watch; at one address
    // they are called in the order they asked.
    watchFetches(addresses, fn) {
      watched ??= new Uint8Array(0x10000);
      for (const a of addresses) {
        watched[a] = 1;
        watchers.set(a, [...(watchers.get(a) ?? []), fn]);
      }
    },
    // fn(addr) before each memory READ (not a fetch) from one of these addresses: the data read is the stock ROM's, the
    // call comes before the byte is read. Several parts may watch. watchedReads is null on a machine with none.
    watchReads(addresses, fn) {
      watchedReads ??= new Uint8Array(0x10000);
      for (const a of addresses) {
        watchedReads[a] = 1;
        readWatchers.set(a, [...(readWatchers.get(a) ?? []), fn]);
      }
    },
    // Invented hardware makes the processor wait until tick `until` (SCLD 2's busy engine). The machine lengthens a
    // frame interrupt request by any part of the wait after the frame's end, so a wait cannot lose it (agreed).
    stallFrom: 0, stallTo: 0,
    stall(until) {
      if (until <= bus.ticks) return;
      bus.stallFrom = bus.ticks; bus.stallTo = until; bus.ticks = until;
    },
    // The byte a read would return, taking no time (for debuggers and tests).
    peek: (addr) => map.read[addr >>> 13][addr & 0x1FFF],
  };

  // The clock. slowNow: the instruction running comes from a tagged byte. A change down to 1x waits for the next video
  // T-state edge (ticks rounded up to a multiple of 8), so stock code meets the video chip on the same grid as on a
  // real 2068; a change up waits for nothing. gate: the CPU could run above 1x, so a fetch must look at the tag.
  let slowNow = false, gate = slowDoor && speed > 1;
  const setDiv = (div) => {
    if (div === TICKS_PER_VT && bus.clockDiv !== div) bus.ticks = Math.ceil(bus.ticks / TICKS_PER_VT) * TICKS_PER_VT;
    bus.clockDiv = div;
  };
  function applyClock() {
    bus.base = bus.tapePlaying ? 1 : Math.min(bus.setting, bus.speed);
    gate = slowDoor && bus.base > 1;
    if (!gate) slowNow = false;
    setDiv(ticksPerT(slowNow ? 1 : bus.base));
  }
  // The tag of the opcode at addr, when the last one was tagged or this chunk has tags (kept out of fetch(), for speed).
  function retag(addr) {
    const tags = map.slow[addr >>> 13], slow = tags !== null && tags[addr & 0x1FFF] === 1;
    if (slow !== slowNow) { slowNow = slow; setDiv(ticksPerT(slow ? 1 : bus.base)); }
  }

  const isContended = (addr) => bus.contention !== null && bus.contention.chunks[addr >>> 13] === 1;
  // Memory cycles are delayed by address, unless invented memory is mapped there. Ports go by address alone.
  const isDelayed = (addr) => delayed[addr >>> 13] === 1;
  const wait = () => { bus.ticks += waitTicks(bus.contention.table, bus.ticks, bus.frameStart); };
  const pass = (t) => { bus.ticks += t * bus.clockDiv; };

  // A port cycle is 4 T. The device sees the access after the first T and any delay.
  function portCycle(port) {
    if (bus.contention === null || undelayed[port & 0xFF] === 1) { pass(1); return 3; }
    const high = isContended(port), ula = bus.contention.ulaPort[port & 0xFF] === 1;
    if (high) wait();
    pass(1);
    if (ula) { wait(); return 3; }
    if (!high) return 3;
    wait(); pass(1); wait(); pass(1); wait();
    return 1;
  }

  // Invented hardware may watch the addresses of instruction fetches. watched is null on a machine with none, so
  // such a machine pays one test a fetch. The call comes before the byte is read: it may change what is mapped.
  let watched = null;
  const watchers = new Map();                                // address -> the functions watching it
  const tell = (addr) => { for (const fn of watchers.get(addr)) fn(addr); };   // kept out of fetch(), for speed

  let watchedReads = null;
  const readWatchers = new Map();
  const tellRead = (addr) => { for (const fn of readWatchers.get(addr)) fn(addr); };
  // The helpers above (isDelayed, wait, pass, retag) are written out in fetch, read and write: on a slow computer the browser stops
  // inlining a deep chain of calls, and these three run for every memory cycle (measured on a Pi 400, 2026-12-09).
  const cpuBus = {
    fetch(addr) {
      if (watched !== null && watched[addr] === 1) tell(addr);
      const c = addr >>> 13;
      if (gate && (slowNow || tagged[c] === 1)) {               // the slow door: this opcode's tag sets the speed
        const tags = map.slow[c], slow = tags !== null && tags[addr & 0x1FFF] === 1;
        if (slow !== slowNow) { slowNow = slow; setDiv(ticksPerT(slow ? 1 : bus.base)); }
      }
      if (delayed[c] === 1) bus.ticks += waitTicks(bus.contention.table, bus.ticks, bus.frameStart);
      const value = map.read[c][addr & 0x1FFF];
      bus.ticks += 4 * bus.clockDiv;
      return value;
    },
    read(addr) {
      if (watchedReads !== null && watchedReads[addr] === 1) tellRead(addr);
      const c = addr >>> 13;
      if (delayed[c] === 1) bus.ticks += waitTicks(bus.contention.table, bus.ticks, bus.frameStart);
      const value = map.read[c][addr & 0x1FFF];
      bus.ticks += 3 * bus.clockDiv;
      return value;
    },
    write(addr, value) {
      const c = addr >>> 13;
      if (delayed[c] === 1) bus.ticks += waitTicks(bus.contention.table, bus.ticks, bus.frameStart);
      const watcher = map.watch[c];
      if (watcher !== null) watcher.beforeWrite(addr, bus.ticks, value);
      map.write[c][addr & 0x1FFF] = value;
      bus.ticks += 3 * bus.clockDiv;
    },
    // Internal cycles with an address on the bus are delayed one by one, like memory accesses.
    idle(addr, n) {
      if (!isDelayed(addr)) { pass(n); return; }
      for (let i = 0; i < n; i++) { wait(); pass(1); }
    },
    in(port) {
      const rest = portCycle(port);
      const device = readPort[port & 0xFF];
      const value = device === null ? 0xFF : device.portRead(port, bus.ticks);
      pass(rest);
      return value;
    },
    out(port, value) {
      const rest = portCycle(port);
      const device = writePort[port & 0xFF];
      if (device !== null) device.portWrite(port, value, bus.ticks);
      pass(rest);
    },
    ack() { pass(7); return 0xFF; },                        // nothing drives the bus: IM 2 reads vector $FF
  };

  // Ports are decoded by the low address byte; the first device in slot order to claim one answers.
  for (const d of devices) {
    for (const claim of d.ports ?? []) {
      for (let low = 0; low < 256; low++) {
        if ((low & claim.mask) !== claim.value) continue;
        if (claim.undelayed) undelayed[low] = 1;
        if (claim.read && readPort[low] === null) readPort[low] = d;
        if (claim.write && writePort[low] === null) writePort[low] = d;
      }
    }
  }
  // The CPU looks each of these up as it calls them, so a test may wrap one.
  bus.cpuBus = cpuBus;
  bus.cpu = createZ80(cpuBus);
  for (const d of devices) d.attach?.(bus);
  bus.reset = () => {
    bus.cpu.reset();
    bus.signals.exrom = false;
    bus.setting = bus.speed;                                 // reset puts the speed register back to the ceiling
    applyClock();
    for (const d of devices) d.reset?.();
    bus.remap();
  };
  bus.reset();
  return bus;
}
