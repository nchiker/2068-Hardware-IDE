// Walks the calculator programs in the HOME ROM. Their jumps are relative offsets that can reach across
// machine code, so each offset byte must become a label expression. Nothing is listed by hand: the walk
// starts at every way into the calculator and follows its jumps.
"use strict";

const END = 0x38;
const JUMPS = new Set([0x00, 0x33, 0x35]);        // jump if true, jump, count down and jump
const STACK_DATA = 0x34;                          // a packed number follows
const SERIES = [0x80, 0x9F];                      // series: low five bits = how many packed numbers follow

// Bytes taken by one packed number starting at `at`.
function packedLength(bytes, at) {
  const first = bytes[at];
  return 1 + ((first & 0x3F) === 0 ? 1 : 0) + ((first >> 6) + 1);
}

export const signed = (byte) => (byte < 0x80 ? byte : byte - 0x100);

// entries: addresses of the first calculator byte. Returns { offsets: [address of an offset byte], used: Set }.
export function walkCalculator(bytes, entries) {
  const offsets = new Set(), used = new Set(), seen = new Set(), queue = [...entries];
  while (queue.length) {
    let at = queue.pop();
    while (!seen.has(at)) {
      if (at < 0 || at >= bytes.length) throw new Error(`calculator walk left the ROM at ${at}`);
      seen.add(at);
      const op = bytes[at];
      let next = at + 1;
      if (JUMPS.has(op)) {
        offsets.add(at + 1);
        queue.push(at + 1 + signed(bytes[at + 1]));
        next = at + 2;
      } else if (op === STACK_DATA) next = at + 1 + packedLength(bytes, at + 1);
      else if (op >= SERIES[0] && op <= SERIES[1]) for (let i = 0; i < (op & 0x1F); i++) next += packedLength(bytes, next);
      for (let i = at; i < next; i++) used.add(i);
      // After an unconditional jump nothing follows. After END, machine code follows.
      if (op === END || op === 0x33) break;
      at = next;
    }
  }
  return { offsets: [...offsets].sort((a, b) => a - b), used };
}
