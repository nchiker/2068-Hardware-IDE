// Added memory (docs/HARDWARE_CONTROL.md, "Memory"): registers $10-$17 say what each 8K slot shows. $FF is the
// stock machine; any other value shows a bank ABOVE stock paging and cartridges. Banks $00-$DF are new RAM;
// $E0-$E5 are the window into the SCLD 2's video RAM (docs/SCLD2.md): six of its 64 banks, from the one its register
// $48 names; $E6-$FE are kept and read $FF. The picture still comes from stock display RAM, or from video RAM in an
// SCLD 2 mode. Never delayed by the video chip ("Successor" timing, invented).
//
// A BANK NUMBER IS TWO BYTES (docs/FOUNDATIONS.md). Registers $38-$3F hold the high byte for slots 0-7:
//   - write the high byte first. The slot changes when the LOW byte is written to $10-$17;
//   - the high byte is used ONCE: that write puts it back to 0, so software that knows only one byte is safe;
//   - reading $38+n gives the high byte of what slot n SHOWS (to save a slot and put it back);
//   - low byte $FF is "stock" whatever the high byte;
//   - high byte 0 is the map above. With $01-$FE, low bytes $00-$FE are all new RAM.
//   - high byte $FF is SYSTEM RAM ($FF00 up), for drivers in command banks, never programs (docs/MACHINE_PLAN.md
//     section 2.11). At most 16 banks (128K). Kept through Reset and NEW, like new RAM.
//
// One object is both a bus device (it maps memory) and a register part. It must come after stock memory.
"use strict";

export const MEMORY_PART_BIT = 0, MEMORY_VERSION = 1;
export const MEM = { slot: 0x10, banks: 0x18, protect: 0x19, version: 0x1A, commandRom: 0x1B, total: 0x1D, totalHigh: 0x1E, high: 0x38 };
export const STOCK = 0xFF, VIDEO_BANK = 0xE0, BANK_SIZE = 0x2000;
// New RAM: 224 banks with high byte 0, then 255 with each high byte from $01 to $FE.
export const FIRST_BANKS = VIDEO_BANK, BANKS_PER_HIGH = 255, MOST_BANKS = FIRST_BANKS + 254 * BANKS_PER_HIGH;
export const VIDEO_WINDOW = 6, SYSTEM_BANK = 0xFF00, MOST_SYSTEM_BANKS = 16;
// The bank number (high * 256 + low) of new RAM bank n, counting from 0.
export const ramBank = (n) => (n < FIRST_BANKS ? n : ((1 + Math.floor((n - FIRST_BANKS) / BANKS_PER_HIGH)) << 8) | ((n - FIRST_BANKS) % BANKS_PER_HIGH));
// What register $1B reads when a command ROM is fitted. Command banks are not bank numbers: only the command
// hardware's own switch (showCommand) shows them, 0 up.
export const COMMAND_ROM_ID = 0xE1, MOST_ROM_BANKS = 255;

// banks: how many 8K banks of new RAM. systemBanks: how many of system RAM. video: { ram, beforeWrite(tick),
// windowBase, onWindow } or null (the SCLD 2: windowBase is its first bank in the window, and it calls onWindow when
// that changes). FPGA: the window base is added to the bank's number within the window. commandRom: read-only ROM of 1 to 255 banks of 8K (docs/COMMANDS.md), or null.
export function createMapper({ banks = 0, systemBanks = 0, video = null, commandRom = null } = {}) {
  if (banks < 0 || banks > MOST_BANKS) throw new Error(`new RAM must be 0 to ${MOST_BANKS} banks, got ${banks}`);
  if (systemBanks < 0 || systemBanks > MOST_SYSTEM_BANKS) throw new Error(`system RAM must be 0 to ${MOST_SYSTEM_BANKS} banks, got ${systemBanks}`);
  if (commandRom && (!commandRom.length || commandRom.length % BANK_SIZE || commandRom.length > MOST_ROM_BANKS * BANK_SIZE)) {
    throw new Error(`a command ROM must be 1 to ${MOST_ROM_BANKS} banks of ${BANK_SIZE} bytes, got ${commandRom.length} bytes`);
  }
  const rom = commandRom ? Uint8Array.from(commandRom) : null;
  const ram = new Uint8Array(banks * BANK_SIZE);            // cleared at power-on, kept through Reset
  const system = new Uint8Array(systemBanks * BANK_SIZE);
  const views = (buffer) => Array.from({ length: buffer.length / BANK_SIZE }, (_, i) => buffer.subarray(i * BANK_SIZE, (i + 1) * BANK_SIZE));
  const romViews = rom ? views(rom) : [];
  const ramViews = views(ram), systemViews = views(system), videoViews = video ? views(video.ram) : [];
  const windowBase = () => video?.windowBase ?? 0;
  const watcher = video ? { beforeWrite: (addr, tick) => video.beforeWrite(tick) } : null;
  const slots = new Uint16Array(8).fill(STOCK);              // what each slot shows: a two-byte bank number
  const high = new Uint8Array(8);                             // the high bytes waiting for the next low byte
  let protect = 0, bus;
  // The command hardware's switch: the command bank over slot 1, or null. What slot 1 itself is set to stays
  // underneath, and no slot register, waiting high byte included, reaches this. hidden: the door part looks under
  // it for an IM 2 vector.
  let command = null, hidden = false;
  // Which new RAM bank a bank number is, counting from 0, or -1.
  const ramIndex = (bank) => (bank < FIRST_BANKS ? bank
    : bank > 0xFF && bank < SYSTEM_BANK && (bank & 0xFF) !== STOCK ? FIRST_BANKS + ((bank >> 8) - 1) * BANKS_PER_HIGH + (bank & 0xFF) : -1);
  const isVideo = (bank) => bank >= VIDEO_BANK && bank < VIDEO_BANK + VIDEO_WINDOW;
  const isSystem = (bank) => bank >= SYSTEM_BANK && bank < SYSTEM_BANK + MOST_SYSTEM_BANKS;
  const viewOf = (bank) => (ramIndex(bank) >= 0 ? ramViews[ramIndex(bank)] : isVideo(bank) ? videoViews[windowBase() + bank - VIDEO_BANK]
    : isSystem(bank) ? systemViews[bank - SYSTEM_BANK] : undefined);

  return {
    name: 'added memory', bit: MEMORY_PART_BIT, registers: [0x10, 0x1F], moreRegisters: [[0x38, 0x3F]],
    ram, system, slots, romBanks: romViews.length, bankCount: banks, systemBanks, videoBanks: Math.min(videoViews.length, VIDEO_WINDOW),
    attach(b) { bus = b; if (video) video.onWindow = () => bus.remap(); },
    // For other invented hardware: show a bank in a slot, leaving any waiting high byte alone.
    show(slot, bank) { slots[slot] = bank; bus.remap(); },
    // For the command hardware: show command ROM bank n over slot 1, or null to take it away.
    showCommand(n) { command = n; bus.remap(); },
    get command() { return command; },
    hideCommand(h) { hidden = h; bus.remap(); },
    mapMemory(map) {
      for (let c = 0; c < 8; c++) {
        if (slots[c] === STOCK) continue;
        const view = viewOf(slots[c]);                        // a bank that is not there reads $FF
        map.read[c] = view ?? bus.open;
        map.write[c] = view && !(protect & (1 << c)) ? view : bus.sink;
        map.watch[c] = view && isVideo(slots[c]) ? watcher : null;
        map.fast[c] = 1;
        map.slow[c] = null;
      }
      if (command !== null && !hidden) {
        map.read[1] = romViews[command] ?? bus.open;
        map.write[1] = bus.sink;
        map.watch[1] = null;
        map.fast[1] = 1;
        map.slow[1] = null;
      }
    },
    // What a slot shows, for the memory map; null when it is the stock machine's.
    describe(c) {
      if (c === 1 && command !== null) return { kind: `Command ROM bank ${command}`, writable: false };
      const bank = slots[c];
      if (bank === STOCK) return null;
      const hex = bank.toString(16).toUpperCase().padStart(bank > 0xFF ? 4 : 2, '0');
      if (!viewOf(bank)) return { kind: `no memory (bank $${hex})`, writable: false };
      const kind = isVideo(bank) ? `Video RAM bank $${hex}${windowBase() ? ` (video memory bank ${windowBase() + bank - VIDEO_BANK})` : ''}` : isSystem(bank) ? `System RAM bank ${bank - SYSTEM_BANK}` : `New RAM bank ${ramIndex(bank)}`;
      return { kind, writable: !(protect & (1 << c)) };
    },
    reset() { slots.fill(STOCK); high.fill(0); protect = 0; command = null; },
    read(r) {
      if (r >= MEM.high) return slots[r - MEM.high] >> 8;
      if (r < MEM.slot + 8) return slots[r - MEM.slot] & 0xFF;
      if (r === MEM.total) return banks & 0xFF;
      if (r === MEM.totalHigh) return banks >> 8;
      if (r === MEM.commandRom) return rom ? COMMAND_ROM_ID : 0;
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
