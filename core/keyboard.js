// The keyboard matrix and the tape input. As TSRun, any even port reads it (not measured on hardware).
//
// The keys a 2068 does not have (INVENTED; docs/STEP_Q_PLAN.md): arrows, F1-F5, EDIT, DELETE and the rest of the keyboard design.
// Each normally presses stock keys, kept apart in `added` and joined to the matrix at the port read. The register part below
// ($20-$2F, part bit 3, fitted only with the command hardware) shows each new key by itself, and its $24 bit 0 stops those presses.
//
// How it could be built in an FPGA: the keyboard controller keeps 31 flip-flops, one a new key, read as four registers; while
// bit 0 is clear it also holds down the key's fixed stock combination (guess: under 100 LUTs, not synthesised). The page's richer
// rules (Shift changing the press, the two-step [ ] \, F1-F4 typing commands) would need a sequencer, NOT designed. A USB keyboard
// needs its host part first. Nothing measured. Not tried on a Pi 400.
"use strict";

export const KEYS_PART_BIT = 3, KEYS_VERSION = 1;
export const KEY_REG = { first: 0x20, last: 0x23, control: 0x24, version: 0x25 };
export const NEW_KEYS = 31;                 // 0-27 mapped; 28-30 spares
// n -> what the key is, in the design's order.
export const NEW_KEY_NAMES = ['LEFT', 'RIGHT', 'UP', 'DOWN', 'F1', 'F2', 'F3', 'F4', 'F5', 'EDIT', 'DELETE', 'CAPS LOCK', 'TRUE VIDEO',
  'INV VIDEO', 'GRAPH', 'EXTEND left', 'EXTEND right', 'SYMBOL SHIFT right', '-', '=', '[', ']', '\\', ';', '"', ',', '.', '/'];

export function createKeyboard() {
  const matrix = new Uint8Array(8).fill(0x1F);          // 0 bit = key down
  const device = {
    name: 'keyboard',
    matrix,
    added: new Uint8Array(8).fill(0x1F),                // the new keys' stock presses, 0 bit = down
    newKeys: new Uint8Array(4),                         // $20-$23: 1 bit = held
    quiet: false,                                       // $24 bit 0: the new keys press no stock key
    quietShift: false,                                  // while quiet, press CAPS SHIFT: a Shift held back only by a new key's character
    ear: null,                                          // (port, tick, idle) => 0 | 1, set to the tape player
    earIdle: 1,                                         // level with no tape: as TSRun; not measured
    ports: [{ mask: 0x01, value: 0x00, read: true }],
    portRead(port, tick) {
      let bits = 0x1F;
      for (let row = 0; row < 8; row++) {
        if (port & (0x100 << row)) continue;
        bits &= matrix[row];
        if (!device.quiet) bits &= device.added[row];
        else if (row === 0 && device.quietShift) bits &= 0x1E;
      }
      const level = device.ear === null ? device.earIdle : device.ear(port, tick, device.earIdle);
      return 0xA0 | (level ? 0x40 : 0) | bits;
    },
  };
  return device;
}

// The registers over a keyboard device.
export function createKeysPart(keyboard) {
  return {
    name: 'new keys', bit: KEYS_PART_BIT, registers: [0x20, 0x2F],
    read(r) {
      if (r <= KEY_REG.last) return keyboard.newKeys[r - KEY_REG.first];
      if (r === KEY_REG.control) return keyboard.quiet ? 1 : 0;
      return r === KEY_REG.version ? KEYS_VERSION : 0;
    },
    write(r, value) { if (r === KEY_REG.control) keyboard.quiet = (value & 1) !== 0; },
    // NEW, reset and every report. The keys held stay held: they are the keyboard's, not a setting.
    reset() { keyboard.quiet = false; },
  };
}
