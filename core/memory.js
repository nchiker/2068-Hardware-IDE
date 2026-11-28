// The stock memory: 16K HOME ROM, 48K RAM, 8K EXROM and the DOCK, paged in 8K chunks.
// Port $F4 bit n moves chunk n out of HOME; port $FF bit 7 (the "exrom" signal) picks EXROM or DOCK.
"use strict";

const HOME_SIZE = 0x4000, EXROM_SIZE = 0x2000, CHUNK = 0x2000;

export function createMemory({ homeRom, exRom, videoWatcher }) {
  if (homeRom.length !== HOME_SIZE) throw new Error(`HOME ROM must be ${HOME_SIZE} bytes, got ${homeRom.length}`);
  if (exRom.length !== EXROM_SIZE) throw new Error(`EXROM must be ${EXROM_SIZE} bytes, got ${exRom.length}`);
  const home = Uint8Array.from(homeRom), ex = Uint8Array.from(exRom), ram = new Uint8Array(0x10000);
  const views = (buffer) => Array.from({ length: buffer.length / CHUNK }, (_, i) => buffer.subarray(i * CHUNK, (i + 1) * CHUNK));
  const homeViews = views(home), ramViews = views(ram);
  let bus, f4 = 0;

  const device = {
    name: 'memory',
    ram,                                         // indexed by CPU address; $0000-$3FFF unused
    // Cartridge pages by chunk: { data: Uint8Array(8192), writable } or null. An empty DOCK reads $FF here;
    // real machines gave other values ($B6, $F7: docs/ACCURACY.md), which are not understood.
    dock: new Array(8).fill(null),
    get f4() { return f4; },
    ports: [{ mask: 0xFF, value: 0xF4, read: true, write: true }],
    attach(b) { bus = b; },
    reset() { f4 = 0; },
    portRead: () => f4,
    portWrite(port, value) { f4 = value; bus.remap(); },
    mapMemory(map) {
      for (let c = 0; c < 8; c++) {
        if (f4 & (1 << c)) {
          if (bus.signals.exrom) map.read[c] = ex;      // the 8K EXROM shows in every chunk
          else if (device.dock[c] !== null) {
            map.read[c] = device.dock[c].data;
            if (device.dock[c].writable) map.write[c] = device.dock[c].data;
          }
        } else if (c < 2) {
          map.read[c] = homeViews[c];
        } else {
          map.read[c] = map.write[c] = ramViews[c];
          if (c === 2 || c === 3) map.watch[c] = videoWatcher;   // display RAM: let the beam catch up first
        }
      }
    },
  };
  return device;
}
