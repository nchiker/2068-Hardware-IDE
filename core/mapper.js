// Added memory (docs/HARDWARE_CONTROL.md, "Memory"): registers $10-$17 say what each 8K slot shows. $FF is the
// stock machine; any other value shows a bank ABOVE stock paging and cartridges. Banks $00-$DF are new RAM;
// banks from $E0 are the SCLD 2's video RAM (docs/SCLD2.md). The picture still comes from stock display RAM,
// or from video RAM in an SCLD 2 mode. Never delayed by the video chip ("Successor" timing, invented).
//
// A BANK NUMBER IS TWO BYTES (docs/FOUNDATIONS.md). Registers $38-$3F hold the high byte for slots 0-7:
//   - write the high byte first. The slot changes when the LOW byte is written to $10-$17;
//   - the high byte is used ONCE: that write puts it back to 0, so software that knows only one byte is safe;
//   - reading $38+n gives the high byte of what slot n SHOWS (to save a slot and put it back);
//   - low byte $FF is "stock" whatever the high byte;
//   - high byte 0 is the map above. With any other, low bytes $00-$FE are all new RAM.
//
// One object is both a bus device (it maps memory) and a register part. It must come after stock memory.
"use strict";

export const MEMORY_PART_BIT = 0, MEMORY_VERSION = 1;
export const MEM = { slot: 0x10, banks: 0x18, protect: 0x19, version: 0x1A, extension: 0x1B, total: 0x1D, totalHigh: 0x1E, high: 0x38 };
export const STOCK = 0xFF, VIDEO_BANK = 0xE0, BANK_SIZE = 0x2000;
// New RAM: 224 banks with high byte 0, then 255 with each other high byte.
export const FIRST_BANKS = VIDEO_BANK, BANKS_PER_HIGH = 255, MOST_BANKS = FIRST_BANKS + 255 * BANKS_PER_HIGH;
// The bank number (high * 256 + low) of new RAM bank n, counting from 0.
export const ramBank = (n) => (n < FIRST_BANKS ? n : ((1 + Math.floor((n - FIRST_BANKS) / BANKS_PER_HIGH)) << 8) | ((n - FIRST_BANKS) % BANKS_PER_HIGH));
// What register $1B reads when an extension ROM is fitted: extension ROM, version 1.
export const EXTENSION_BANK = 0xF0, EXTENSION_ID = 0xE1, MOST_ROM_BANKS = 8;

// banks: how many 8K banks of new RAM. video: { ram, beforeWrite(tick) } or null.
// extension: read-only ROM of 1 to 8 banks of 8K, shown as banks $F0 up (docs/FOUNDATIONS.md), or null.
export function createMapper({ banks = 0, video = null, extension = null } = {}) {
  if (banks < 0 || banks > MOST_BANKS) throw new Error(`new RAM must be 0 to ${MOST_BANKS} banks, got ${banks}`);
  if (extension && (!extension.length || extension.length % BANK_SIZE || extension.length > MOST_ROM_BANKS * BANK_SIZE)) {
    throw new Error(`an extension ROM must be 1 to ${MOST_ROM_BANKS} banks of ${BANK_SIZE} bytes, got ${extension.length} bytes`);
  }
  const extensionRom = extension ? Uint8Array.from(extension) : null;
  const ram = new Uint8Array(banks * BANK_SIZE);            // cleared at power-on, kept through Reset
  const views = (buffer) => Array.from({ length: buffer.length / BANK_SIZE }, (_, i) => buffer.subarray(i * BANK_SIZE, (i + 1) * BANK_SIZE));
  const romViews = extensionRom ? views(extensionRom) : [];
  const ramViews = views(ram), videoViews = video ? views(video.ram) : [];
  const watcher = video ? { beforeWrite: (addr, tick) => video.beforeWrite(tick) } : null;
  const slots = new Uint16Array(8).fill(STOCK);              // what each slot shows: a two-byte bank number
  const high = new Uint8Array(8);                             // the high bytes waiting for the next low byte
  let protect = 0, bus;
  const isRom = (bank) => bank >= EXTENSION_BANK && bank < EXTENSION_BANK + romViews.length;
  // Which new RAM bank a bank number is, counting from 0, or -1.
  const ramIndex = (bank) => (bank < FIRST_BANKS ? bank : bank > 0xFF && (bank & 0xFF) !== STOCK ? FIRST_BANKS + ((bank >> 8) - 1) * BANKS_PER_HIGH + (bank & 0xFF) : -1);
  const isVideo = (bank) => bank >= VIDEO_BANK && bank <= 0xFF && !isRom(bank);
  const viewOf = (bank) => (isRom(bank) ? romViews[bank - EXTENSION_BANK] : ramIndex(bank) >= 0 ? ramViews[ramIndex(bank)] : videoViews[bank - VIDEO_BANK]);

  return {
    name: 'added memory', bit: MEMORY_PART_BIT, registers: [0x10, 0x1F], moreRegisters: [[0x38, 0x3F]],
    ram, slots, romBanks: romViews.length, bankCount: banks, videoBanks: videoViews.length,
    attach(b) { bus = b; },
    // For other invented hardware: show a bank in a slot, leaving any waiting high byte alone.
    show(slot, bank) { slots[slot] = bank; bus.remap(); },
    mapMemory(map) {
      for (let c = 0; c < 8; c++) {
        if (slots[c] === STOCK) continue;
        const view = viewOf(slots[c]);                        // a bank that is not there reads $FF
        map.read[c] = view ?? bus.open;
        map.write[c] = view && !isRom(slots[c]) && !(protect & (1 << c)) ? view : bus.sink;
        map.watch[c] = view && isVideo(slots[c]) ? watcher : null;
        map.fast[c] = 1;
      }
    },
    // What a slot shows, for the memory map; null when it is the stock machine's.
    describe(c) {
      const bank = slots[c];
      if (bank === STOCK) return null;
      const hex = bank.toString(16).toUpperCase().padStart(bank > 0xFF ? 4 : 2, '0');
      if (!viewOf(bank)) return { kind: `no memory (bank $${hex})`, writable: false };
      if (isRom(bank)) return { kind: 'Extension ROM', writable: false };
      return { kind: isVideo(bank) ? `Video RAM bank $${hex}` : `New RAM bank ${ramIndex(bank)}`, writable: !(protect & (1 << c)) };
    },
    reset() { slots.fill(STOCK); high.fill(0); protect = 0; },
    read(r) {
      if (r >= MEM.high) return slots[r - MEM.high] >> 8;
      if (r < MEM.slot + 8) return slots[r - MEM.slot] & 0xFF;
      if (r === MEM.total) return banks & 0xFF;
      if (r === MEM.totalHigh) return banks >> 8;
      if (r === MEM.extension) return extensionRom ? EXTENSION_ID : 0;
      return r === MEM.banks ? Math.min(banks, FIRST_BANKS) : r === MEM.protect ? protect : r === MEM.version ? MEMORY_VERSION : 0;
    },
    write(r, value) {
      if (r >= MEM.high) { high[r - MEM.high] = value; return; }
      if (r < MEM.slot + 8) {
        const n = r - MEM.slot;
        slots[n] = value === STOCK ? STOCK : (high[n] << 8) | value;
        high[n] = 0;
      }
      else if (r === MEM.protect) protect = value;
      else return;
      bus.remap();
    },
  };
}
