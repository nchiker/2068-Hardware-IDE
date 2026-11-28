// Spike code (throwaway). The Z80 bus with swappable devices, timed in master-oscillator ticks.
"use strict";

export const MASTER_HZ = 14112000;
export const TICKS_PER_FRAME = 262 * 896;          // 234752 = 58688 stock T-states
const CHUNKS = 8;

// A memory access is 3 T-states and a port access 4. The spike CPU only times whole
// instructions, so the n-th access of an instruction is placed n memory cycles into it.
// That costs the same as true per-cycle timing, which is what this spike measures.
const MEM_T = 3;

export function createBus(devices, { clockDiv = 4, contention = null } = {}) {
  const open = new Uint8Array(0x2000).fill(0xFF);
  const sink = new Uint8Array(0x2000);
  const map = {
    read: new Array(CHUNKS).fill(open),            // 8K view per chunk
    write: new Array(CHUNKS).fill(sink),
    watch: new Array(CHUNKS).fill(null),           // device told before a write lands
    contended: new Uint8Array(CHUNKS),
  };
  const readPort = new Array(256).fill(null);      // decoded by the low address byte
  const writePort = new Array(256).fill(null);

  const bus = {
    devices, map, clockDiv, contention,
    clock: { tstates: 0, stepAdded: 0 },           // CPU T-states (shape the spike CPU expects)
    baseTick: 0, baseT: 0,                         // tick = baseTick + (t - baseT) * clockDiv
    sub: 0, lastT: -1,
    now() { return this.baseTick + (this.clock.tstates - this.baseT + this.sub) * this.clockDiv; },
    setClockDiv(div) {
      this.baseTick = this.now(); this.baseT = this.clock.tstates + this.sub; this.clockDiv = div;
    },
    // Devices call this whenever their paging state changes. Later slots win.
    remap() {
      for (let c = 0; c < CHUNKS; c++) {
        map.read[c] = open; map.write[c] = sink; map.watch[c] = null; map.contended[c] = 0;
      }
      for (const d of devices) d.mapMemory?.(map);
    },
  };

  function step() {
    const t = bus.clock.tstates;
    if (t !== bus.lastT) { bus.lastT = t; bus.sub = 0; } else bus.sub += MEM_T;
  }

  bus.cpuBus = {
    read(addr) {
      step();
      const c = addr >>> 13;
      if (bus.contention !== null && map.contended[c]) bus.clock.tstates += bus.contention(bus.now());
      return map.read[c][addr & 0x1FFF];
    },
    write(addr, value) {
      step();
      const c = addr >>> 13;
      if (bus.contention !== null && map.contended[c]) bus.clock.tstates += bus.contention(bus.now());
      const w = map.watch[c];
      if (w !== null) w.beforeWrite(addr, bus.now());
      map.write[c][addr & 0x1FFF] = value;
    },
    ioRead(port) {
      step();
      const h = readPort[port & 0xFF];
      return h === null ? 0xFF : h.portRead(port, bus.now());
    },
    ioWrite(port, value) {
      step();
      const h = writePort[port & 0xFF];
      if (h !== null) h.portWrite(port, value, bus.now());
    },
  };

  // Each device lists what it decodes; the first slot to claim a low byte answers.
  for (const d of devices) {
    for (const p of d.ports ?? []) {
      for (let low = 0; low < 256; low++) {
        if ((low & p.mask) !== p.value) continue;
        if (p.read && readPort[low] === null) readPort[low] = d;
        if (p.write && writePort[low] === null) writePort[low] = d;
      }
    }
  }
  for (const d of devices) d.attach?.(bus);
  for (const d of devices) d.reset?.();
  bus.remap();
  return bus;
}
