// Added memory (docs/HARDWARE_CONTROL.md, "Memory"): registers $10-$17 say what each 8K slot shows. $FF is the
// stock machine; any other value shows a bank ABOVE stock paging and cartridges. Banks $00-$DF are new RAM;
// banks from $E0 are the SCLD 2's video RAM (docs/SCLD2.md). The picture still comes from stock display RAM,
// or from video RAM in an SCLD 2 mode. Never delayed by the video chip ("Successor" timing, invented).
//
// One object is both a bus device (it maps memory) and a register part. It must come after stock memory.
"use strict";

export const MEMORY_PART_BIT = 0, MEMORY_VERSION = 1;
export const MEM = { slot: 0x10, banks: 0x18, protect: 0x19, version: 0x1A, extension: 0x1B, catch: 0x1C };
export const STOCK = 0xFF, VIDEO_BANK = 0xE0, BANK_SIZE = 0x2000, MOST_BANKS = VIDEO_BANK;
// What register $1B reads when an extension ROM is fitted: extension ROM, version 1.
export const EXTENSION_BANK = 0xF0, EXTENSION_ID = 0xE1;

// banks: how many 8K banks of new RAM (0-224). video: { ram, beforeWrite(tick) } or null.
// extension: the 8K extension ROM (docs/EXTENSION_ROM.md), shown read only as bank $F0, or null.
export function createMapper({ banks = 0, video = null, extension = null } = {}) {
  if (banks < 0 || banks > MOST_BANKS) throw new Error(`new RAM must be 0 to ${MOST_BANKS} banks, got ${banks}`);
  if (extension && extension.length !== BANK_SIZE) throw new Error(`an extension ROM must be ${BANK_SIZE} bytes, got ${extension.length}`);
  const extensionRom = extension ? Uint8Array.from(extension) : null;
  const ram = new Uint8Array(banks * BANK_SIZE);            // cleared at power-on, kept through Reset
  const views = (buffer) => Array.from({ length: buffer.length / BANK_SIZE }, (_, i) => buffer.subarray(i * BANK_SIZE, (i + 1) * BANK_SIZE));
  const ramViews = views(ram), videoViews = video ? views(video.ram) : [];
  const watcher = video ? { beforeWrite: (addr, tick) => video.beforeWrite(tick) } : null;
  const slots = new Uint8Array(8).fill(STOCK);
  // Register $1C, for core/star-hook.js only: 1 = "bring the bank in at the next fetch at $0008". Without that
  // hardware it only holds the bit.
  let protect = 0, bus;
  const latch = { catchNext: 0 };
  const isRom = (bank) => bank === EXTENSION_BANK && extensionRom !== null;
  const viewOf = (bank) => (isRom(bank) ? extensionRom : bank < VIDEO_BANK ? ramViews[bank] : videoViews[bank - VIDEO_BANK]);

  return {
    name: 'added memory', bit: MEMORY_PART_BIT, registers: [0x10, 0x1F],
    ram, slots, latch, bankCount: banks, videoBanks: videoViews.length,
    attach(b) { bus = b; },
    mapMemory(map) {
      for (let c = 0; c < 8; c++) {
        if (slots[c] === STOCK) continue;
        const view = viewOf(slots[c]);                        // a bank that is not there reads $FF
        map.read[c] = view ?? bus.open;
        map.write[c] = view && !isRom(slots[c]) && !(protect & (1 << c)) ? view : bus.sink;
        map.watch[c] = view && slots[c] >= VIDEO_BANK && !isRom(slots[c]) ? watcher : null;
        map.fast[c] = 1;
      }
    },
    // What a slot shows, for the memory map; null when it is the stock machine's.
    describe(c) {
      const bank = slots[c];
      if (bank === STOCK) return null;
      const hex = bank.toString(16).toUpperCase().padStart(2, '0');
      if (!viewOf(bank)) return { kind: `no memory (bank $${hex})`, writable: false };
      if (isRom(bank)) return { kind: 'Extension ROM', writable: false };
      return { kind: bank < VIDEO_BANK ? `New RAM bank ${bank}` : `Video RAM bank $${hex}`, writable: !(protect & (1 << c)) };
    },
    reset() { slots.fill(STOCK); protect = 0; latch.catchNext = 0; },
    read(r) {
      if (r < MEM.slot + 8) return slots[r - MEM.slot];
      if (r === MEM.extension) return extensionRom ? EXTENSION_ID : 0;
      if (r === MEM.catch) return latch.catchNext;
      return r === MEM.banks ? banks : r === MEM.protect ? protect : r === MEM.version ? MEMORY_VERSION : 0;
    },
    write(r, value) {
      if (r < MEM.slot + 8) slots[r - MEM.slot] = value;
      else if (r === MEM.protect) protect = value;
      else { if (r === MEM.catch) latch.catchNext = value & 1; return; }
      bus.remap();
    },
  };
}
