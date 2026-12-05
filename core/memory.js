// The stock memory: 16K HOME ROM, 48K RAM, 8K EXROM and the DOCK, paged in 8K chunks.
// Port $F4 bit n moves chunk n out of HOME; port $FF bit 7 (the "exrom" signal) picks EXROM or DOCK.
"use strict";

import { tagsFor, chunkTags, HOME_RANGES, EX_RANGES } from './slow-door.js';

const HOME_SIZE = 0x4000, EXROM_SIZE = 0x2000, CHUNK = 0x2000;

export function createMemory({ homeRom, exRom, videoWatcher }) {
  if (homeRom.length !== HOME_SIZE) throw new Error(`HOME ROM must be ${HOME_SIZE} bytes, got ${homeRom.length}`);
  if (exRom.length !== EXROM_SIZE) throw new Error(`EXROM must be ${EXROM_SIZE} bytes, got ${exRom.length}`);
  const home = Uint8Array.from(homeRom), ex = Uint8Array.from(exRom), ram = new Uint8Array(0x10000);
  const views = (buffer) => Array.from({ length: buffer.length / CHUNK }, (_, i) => buffer.subarray(i * CHUNK, (i + 1) * CHUNK));
  const homeViews = views(home), ramViews = views(ram);
  // The slow door's tags for the stock images (docs/STEP_H_PLAN.md, section 2).
  const homeSlow = chunkTags(tagsFor(HOME_SIZE, HOME_RANGES)), [exSlow] = chunkTags(tagsFor(EXROM_SIZE, EX_RANGES));
  let bus, f4 = 0;
  const noPages = () => new Array(8).fill(null);
  let savedRam = noPages();                      // RAM that a cartridge's HOME chunks were copied over

  const device = {
    name: 'memory',
    ram,                                         // indexed by CPU address; $0000-$3FFF unused
    // Cartridge pages by chunk: { data: Uint8Array(8192), writable } or null. An empty DOCK reads $FF here;
    // real machines gave other values ($B6, $F7: docs/ACCURACY.md), which are not understood.
    dock: noPages(),
    exCart: noPages(),                           // cartridge pages that replace the EXROM
    homeCart: noPages(),                         // cartridge pages that replace HOME ROM (chunks 0 and 1)
    get hasCartridge() { return [device.dock, device.exCart, device.homeCart, savedRam].some((pages) => pages.some(Boolean)); },
    // blocks: what parseDck() returns. Bank 0 is the DOCK, 254 the EXROM, 255 HOME. Page types: 0 absent,
    // 1 blank RAM, 2 ROM, 3 RAM with contents.
    insertCartridge(blocks) {
      device.ejectCartridge();
      for (const { bank, chunks } of blocks) {
        chunks.forEach(({ kind, data }, c) => {
          if (kind === 0) return;
          const page = { data, writable: kind === 1 || kind === 3 };
          if (bank === 0) device.dock[c] = page;
          else if (bank === 254) device.exCart[c] = page;
          else if (c < 2) device.homeCart[c] = page;
          else {                                  // a HOME chunk over RAM is loaded into the RAM
            savedRam[c] ??= ramViews[c].slice();
            ramViews[c].set(data);
          }
        });
      }
      bus.remap();
    },
    ejectCartridge() {
      savedRam.forEach((saved, c) => { if (saved !== null) ramViews[c].set(saved); });
      savedRam = noPages();
      device.dock.fill(null); device.exCart.fill(null); device.homeCart.fill(null);
      bus.remap();
    },
    get f4() { return f4; },
    // What the CPU sees in 8K chunk c right now, for the memory map: { kind, writable }. Follows mapMemory.
    describe(c) {
      const exrom = bus.signals.exrom, paged = (f4 & (1 << c)) !== 0;
      const page = paged ? (exrom ? device.exCart[c] : device.dock[c]) : c < 2 ? device.homeCart[c] : null;
      if (page !== null) return { kind: paged ? (exrom ? 'cartridge (EXROM bank)' : 'cartridge (DOCK)') : 'cartridge (HOME)', writable: page.writable };
      if (paged) return { kind: exrom ? 'EXROM' : 'empty DOCK', writable: false };
      return c < 2 ? { kind: 'HOME ROM', writable: false } : { kind: 'RAM', writable: true };
    },
    ports: [{ mask: 0xFF, value: 0xF4, read: true, write: true }],
    attach(b) { bus = b; },
    reset() { f4 = 0; },
    portRead: () => f4,
    portWrite(port, value) { f4 = value; bus.remap(); },
    mapMemory(map) {
      const show = (c, page) => {
        map.read[c] = page.data;
        if (page.writable) map.write[c] = page.data;
      };
      for (let c = 0; c < 8; c++) {
        if (f4 & (1 << c)) {
          const page = bus.signals.exrom ? device.exCart[c] : device.dock[c];
          if (page !== null) show(c, page);
          else if (bus.signals.exrom) { map.read[c] = ex; map.slow[c] = exSlow; }  // the 8K EXROM shows in every chunk
        } else if (c < 2) {
          if (device.homeCart[c] !== null) show(c, device.homeCart[c]);
          else { map.read[c] = homeViews[c]; map.slow[c] = homeSlow[c]; }
        } else {
          map.read[c] = map.write[c] = ramViews[c];
          if (c === 2 || c === 3) map.watch[c] = videoWatcher;   // display RAM: let the beam catch up first
        }
      }
    },
  };
  return device;
}
