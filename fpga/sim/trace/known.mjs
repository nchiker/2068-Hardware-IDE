// The approved known differences and the masks of the compare (F3_BRIEF.md 5.2 and 5.3), as data. These are limits of the JS side (the masks) and
// differences between T80 and our Z80 that fpga/figures/t80-differences.md measured and Opus approved (the K ids). Nothing else is known.
"use strict";

export const MASKS = [
  'M1 MREQ is ignored on any row where the JS row has RFSH',
  'M2 the M1, RFSH and HALT pins are recorded, not compared',
  'M3 acknowledge rows: address and pins are not compared (the next record must still fall on the same row)',
  'M4 stop rows: outputs are not compared',
  'M5 Q: HDL set and JS clear is not compared when F is 0 on both sides (an equivalence, F-21: after an instruction that wrote F = 0 the real Q is 0, as after one that wrote nothing, so no later SCF or CCF can differ; T80\'s Q is a yes/no; F2\'s vector bench has the same exception)',
  'M6 a DMA stall\'s stop rows are drawn after TW: JS models no pins during a stall (F9, F-83: the writer draws the H stop rows where the HDL holds the CPU; no time changes, every record and tick stays JS\'s; checked by tests/fpga-dma-stall.mjs)',
];

// K1: the steps after which WZ (MEMPTR) is not compared until it is equal again. A leading DD or FD (the prefixed forms) is stripped first.
export const K1_ONE_BYTE = [0x22, 0x2A, 0xC0, 0xC8, 0xC9, 0xD0, 0xD8, 0xE0, 0xE8, 0xF0, 0xF8, 0xD3];
export const K1_ED = [0x43, 0x4B, 0x53, 0x5B, 0x63, 0x6B, 0x73, 0x7B, 0x67, 0x6F, 0xA1, 0xA9, 0xB1];
export const BIT_HL = [0x46, 0x4E, 0x56, 0x5E, 0x66, 0x6E, 0x76, 0x7E];       // CB 46 ... : BIT n,(HL)
export const isPrefix = (b) => b === 0xDD || b === 0xFD;

export function isK1Step(bytes) {
  let i = 0;
  while (i < bytes.length && isPrefix(bytes[i])) i++;
  if (i >= bytes.length) return false;
  if (bytes[i] === 0xED) return i + 1 < bytes.length && K1_ED.includes(bytes[i + 1]);
  return K1_ONE_BYTE.includes(bytes[i]);
}
export const isBitHlStep = (bytes) => bytes.length >= 2 && bytes[0] === 0xCB && BIT_HL.includes(bytes[1]);
// K3: DD 13, DD 1B, FD 13, FD 1B (INC DE and DEC DE behind an index prefix change BC instead of DE)
export const isK3Step = (bytes) => bytes.length >= 2 && isPrefix(bytes[0]) && (bytes[1] === 0x13 || bytes[1] === 0x1B);
// K4: LD A,I and LD A,R (the P/V latch when an interrupt arrives)
export const isLdAIRStep = (bytes) => bytes.length >= 2 && bytes[0] === 0xED && (bytes[1] === 0x57 || bytes[1] === 0x5F);

export const KNOWN = {
  K1: { name: 'MEMPTR (WZ) after the steps of figures/t80-differences.md', stop: false },
  K2: { name: 'IORQ (with RD or WR) in the second T-state of an IN or OUT as well as the third; which matches the real Z80 is unknown (U)', stop: false },
  K3: { name: 'INC DE / DEC DE behind DD or FD change BC', stop: true },
  K4: { name: 'LD A,I / LD A,R: P/V after an interrupt right behind it', stop: true },
  K5: { name: 'MEMPTR (WZ) at the record after an IM 2 interrupt acknowledge: JS sets it to the handler address, T80 does not; carried until equal again, like K1', stop: false },
};
