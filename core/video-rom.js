// The video ROM and its screen bank (INVENTED; docs/MACHINE_PLAN.md, section 2.2). The video ROM is stock HOME
// with the screen and printer code moved into an 8K screen bank (rom-video/build.mjs). While it is ON, it is seen
// where stock HOME would be, in both chunks or neither: only when no $F4 paging, cartridge or memory slot covers
// chunks 0-1. The screen bank is seen over slot 1 only while its own code runs: a fetch at an "in" door shows it,
// at an "out" door hides it, and an error hides it at $0055, after the error's number has been read from it. No
// count is kept: every way out of the bank goes through a door.
// Who turns it on: SCLD 2's *mode (step B). Turned off by reset and NEW (the start-up door).
//
// Step D2: three screen bank images, one a text size: 32x24 (modes 0-2), 64x24 (modes 3, 4), 64x48 (modes 5, 6), all
// made from one source (rom-video/build.mjs) and starting with the same jump table at $2000 + 3n, so the call-in
// stubs in the ROM have fixed targets. The mode picks the image that the doors show.
//
// How it could be built in an FPGA: a second 16K ROM image and three 8K bank images (block RAM or the outside RAM
// chip; 16K more than before), a 2-bit image select that is a function of the SCLD 2's mode register (0-2: 0, 3-4: 1,
// 5-6: 2), one bit "video ROM on", one bit "bank shown", and the door addresses as comparators or tag bits
// (core/doors.js). NOT designed or measured in an FPGA. Not tried on a Pi 400.
"use strict";

import { STARTUP } from './doors.js';
import { tagsFor, chunkTags, bankTags, VIDEO_RANGES } from './slow-door.js';

const CHUNK = 0x2000, BOTH = 0b11, SLOT1 = 1;

// image: the 16K video ROM; bank: the 8K screen bank (32x24 text); bigBanks: [64x24, 64x48] banks, or null (then the
// 32x24 bank is shown in every mode); table: { in: [...], out: [...], error: [...] } (doors.json).
// doors: the door part. mapper: the added-memory part, or null. keepOn: stays on through reset and NEW (tests
// that prove the video ROM behaves as stock use it). The SCLD 2 part sets part.modeOf (core/config.js).
export const BANK_FOR_MODE = [0, 0, 0, 1, 1, 2, 2];          // text size of each mode: 0 32x24, 1 64x24, 2 64x48
export function createVideoRom({ image, bank, bigBanks = null, table, doors, mapper = null, keepOn = false }) {
  if (image.length !== 2 * CHUNK || bank.length !== CHUNK) throw new Error('a video ROM is 16K and its screen bank 8K');
  if (bigBanks && (bigBanks.length !== 2 || bigBanks.some((b) => b.length !== CHUNK))) throw new Error('two more screen banks of 8K, for 64 columns');
  const views = [Uint8Array.from(image.subarray(0, CHUNK)), Uint8Array.from(image.subarray(CHUNK))];
  const bankViews = [bank, ...(bigBanks ?? [])].map((b) => Uint8Array.from(b));
  // The slow door's tags (core/slow-door.js): the same bytes as stock in chunk 0, and each bank's copy of the pause loop.
  const slowViews = chunkTags(tagsFor(2 * CHUNK, VIDEO_RANGES)), bankSlow = bankViews.map((b) => bankTags(b).tags);
  let bus = null, on = keepOn, shown = false, mapped = false;
  const seen = { shows: 0, errors: 0 };                       // for tests

  const set = (next) => { if (shown !== next) { shown = next; part.onShown?.(next); bus.remap(); } };
  const part = {
    name: 'video ROM',
    seen,
    get on() { return on; },
    set on(value) { on = Boolean(value) || keepOn; if (!on && shown) { shown = false; part.onShown?.(false); } bus?.remap(); },
    get shown() { return shown; },
    onShown: null,                                            // told when the bank opens and closes (SCLD 2)
    modeOf: () => 0,                                          // the SCLD 2's mode: it picks the image (FPGA: 2 select bits)
    get image() { return bankViews.length === 1 ? 0 : BANK_FOR_MODE[part.modeOf()] ?? 0; },
    get mapped() { return mapped; },
    attach(b) {
      bus = b;
      // A door in chunk 1 ($263E, PLOTBC's copy) acts only when slot 1 shows the ROM: a command bank there has its own
      // code at that address.
      const low = table.in.filter((a) => a < CHUNK), high = table.in.filter((a) => a >= CHUNK);
      doors.add({ at: low, home: 0, fn: () => { if (mapped) { seen.shows++; set(true); } } });
      if (high.length) doors.add({ at: high, home: 0, fn: () => { if (mapped && (mapper === null || mapper.command === null)) { seen.shows++; set(true); } } });
      doors.add({ at: table.out, home: 0, fn: () => { if (mapped) set(false); } });
      doors.add({ at: table.error, home: 0, fn: () => { if (shown) { seen.errors++; set(false); } } });
      doors.add({ at: [STARTUP], home: 0b01, fn: () => { part.on = false; } });
    },
    reset() { on = keepOn; if (shown) part.onShown?.(false); shown = false; },
    mapMemory(map) {
      mapped = on && doors.homeIn(BOTH, false);
      if (!mapped) { if (shown) { shown = false; part.onShown?.(false); } return; }
      map.read[0] = views[0]; map.slow[0] = slowViews[0];
      if (shown) { map.read[SLOT1] = bankViews[part.image]; map.slow[SLOT1] = bankSlow[part.image]; }
      else if (mapper === null || mapper.command === null) { map.read[SLOT1] = views[1]; map.slow[SLOT1] = slowViews[1]; }
    },
  };
  return part;
}
