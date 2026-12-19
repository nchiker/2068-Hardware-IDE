// The three scenarios (F3_BRIEF.md 6): how the JS machine is set up before it is traced. Stock machine only: speed 1, contention
// 'measured', irqHold 32, no extra devices.
"use strict";
import { createMachine } from '../../../core/machine.js';
import { homeRom, exRom } from '../../../tests/lib.mjs';

export const SCENARIO_NAMES = ['boot', 'int-mix', 'dd13'];

const FIELDS = ['a', 'f', 'b', 'c', 'd', 'e', 'h', 'l', 'af_', 'bc_', 'de_', 'hl_', 'ix', 'iy', 'sp', 'pc', 'wz', 'i', 'r', 'iff1', 'iff2', 'im', 'halted', 'ei', 'p', 'q', 'prefix'];
// every register 0, then the ones given
function setState(m, given) {
  const s = m.cpu.state;
  for (const f of FIELDS) s[f] = 0;
  Object.assign(s, given);
}
const poke = (m, at, bytes) => { m.memory.ram.set(bytes, at); };
const hex = (text) => text.trim().split(/\s+/).map((x) => parseInt(x, 16));

export const INT_MIX_LOOP = hex('FB 00 7E 34 21 00 80 E5 E3 E1 DD 34 05 DB FE E6 07 D3 FE 21 00 40 32 00 80 ED 5B 00 80 3A 20 80 3C 32 20 80 E6 07 47 04 10 FE 3A 10 80 E6 03 20 01 76 C3 01 60');
export const INT_MIX_ISR = hex('F5 3A 10 80 3C 32 10 80 F1 FB ED 4D');
export const DD13_CODE = hex('11 34 12 01 78 56 DD 13 00 18 FD');

// Returns a fresh machine, set up. The ROM bytes are the stock ROMs of tests/lib.mjs.
export function createScenario(name) {
  const m = createMachine({ homeRom, exRom });
  if (name === 'boot') return m;
  if (name === 'int-mix') {
    poke(m, 0x6000, INT_MIX_LOOP);
    poke(m, 0x90FF, [0x00]); poke(m, 0x9100, [0x92]);                // the IM 2 vector for the bus value FF
    poke(m, 0x9200, INT_MIX_ISR);
    setState(m, { pc: 0x6000, sp: 0xFF00, im: 2, i: 0x90, ix: 0x8000, iy: 0x5C3A, h: 0x40 });
    return m;
  }
  if (name === 'dd13') {
    poke(m, 0x8000, DD13_CODE);
    setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
    return m;
  }
  throw new Error('unknown scenario ' + name + ' (boot, int-mix, dd13)');
}
