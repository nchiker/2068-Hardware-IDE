// The music's form (frame.asm, "the clock, the music, the keys"): for each video frame a count, then that many
// (register, value) pairs. Registers 0-13 are the first AY, $80-$8D the second.
"use strict";
import { BANK_SIZE } from '../layout.mjs';

export const PAD_FRAMES = 600;               // empty frames after the end: a part that runs long reads nothing bad

// parts: one array of frames a part, each frame a list of [register, value]. Returns the banks' bytes and, for each
// part, where its first frame is: { bank (counted from the first music bank), at (address in slot 2), frame }.
export function pack(parts) {
  const bytes = [], starts = [];
  let frame = 0;
  for (const frames of parts) {
    starts.push({ bank: Math.floor(bytes.length / BANK_SIZE), at: 0x4000 + (bytes.length % BANK_SIZE), frame });
    for (const regs of frames) { bytes.push(regs.length, ...regs.flat()); frame++; }
  }
  const end = frame;
  for (let i = 0; i < PAD_FRAMES; i++) bytes.push(0);
  return { bytes: Uint8Array.from(bytes), starts, end };
}
