// The slow door (docs/STEP_H_PLAN.md, section 2): stock code that is timed by T-states runs at 1x whatever the CPU
// speed, so BEEP, the key click and the tape routines sound and write the same at every speed. Each ROM image carries a
// tag per byte; the CPU runs at 1x for an instruction whose opcode byte is tagged. The tag follows the byte, not the
// address, so a range applies only while that ROM is the one showing. A program's own timing loops are not tagged:
// they run fast (a stated limit).
//
// How it could be built in an FPGA: ROMs held in block RAM are 9 bits wide, so the tag is the ninth bit of each ROM
// byte, read with the opcode: no comparators. NOT designed or measured. Not tried on a Pi 400.
"use strict";

// First and last byte of each range, as in the plan's table (V: out/rom-disasm/original, byte-checked in tests/slow-door.mjs).
export const HOME_RANGES = [
  [0x03F3, 0x0435],     // PARP: BEEP and the key click
  [0x0354, 0x0358],     // DELETE's repeat delay: DEC BC loop of $4E20
  [0x09ED, 0x09F1],     // "wait for a key" pause: DEC BC loop of $9C40 (HOME only: the video ROM's stubs hold none)
];
export const VIDEO_RANGES = [HOME_RANGES[0], HOME_RANGES[1]];   // the video ROM's copy of the same bytes
export const EX_RANGES = [
  [0x0068, 0x01AA],     // W_TAPE, W_BORD, R_TAPE, RD_BIT, R_EDGE: SAVE, LOAD, VERIFY, MERGE
  [0x08B0, 0x08B4],     // AKEY's pause before "press any key": DEC BC loop
];
// The pause loop as the screen banks hold it (the bank's code moved; the bytes are the same): LD BC,$9C40 / DEC BC;
// LD A,C; OR B; JR NZ,-5. Found by its bytes so that a rebuild of the banks does not move the tag out of place.
const PAUSE_LOOP = [0x01, 0x40, 0x9C, 0x0B, 0x79, 0xB0, 0x20, 0xFB];

// A tag array of `size` bytes: 1 where the CPU runs at 1x.
export function tagsFor(size, ranges) {
  const tags = new Uint8Array(size);
  for (const [first, last] of ranges) tags.fill(1, first, last + 1);
  return tags;
}

// One 8K view of tags per 8K chunk of an image, or null for a chunk with no tag in it.
export function chunkTags(tags) {
  return Array.from({ length: tags.length >> 13 || 1 }, (_, i) => {
    const view = tags.subarray(i << 13, (i + 1) << 13);
    return view.some((t) => t === 1) ? view : null;
  });
}

// The tags of a screen bank (8K): the pause loop's five bytes. Throws if the loop is not found exactly once.
export function bankTags(bank) {
  const at = [];
  for (let i = 0; i + PAUSE_LOOP.length <= bank.length; i++) if (PAUSE_LOOP.every((b, k) => bank[i + k] === b)) at.push(i);
  if (at.length !== 1) throw new Error(`the screen bank's pause loop must be found once, found ${at.length} times`);
  const tags = new Uint8Array(bank.length);
  tags.fill(1, at[0] + 3, at[0] + PAUSE_LOOP.length);
  return { tags, at: at[0] + 3 };
}
