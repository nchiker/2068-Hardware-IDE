// The three scenarios (F3_BRIEF.md 6): how the JS machine is set up before it is traced. Stock machine only: speed 1, contention
// 'measured', irqHold 32, no extra devices.
"use strict";
import { createMachine } from '../../../core/machine.js';
import { homeRom, exRom } from '../../../tests/lib.mjs';

export const SCENARIO_NAMES = ['boot', 'int-mix', 'dd13', 'bitk1', 'bitk5'];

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
// bitk1: LD HL,(07FF) sets WZ to 0800 on the JS core (T80 differs: K1), then BIT 0,(HL) copies bits 3 and 5 of WZ high into F: the stop of K1.
export const BITK1_CODE = hex('2A FF 07 CB 46 18 FE');
// bitk5: LD A,(8000) leaves WZ 8001; EI; HALT; the interrupt (IM 2, vector A800) enters a handler that starts with BIT 0,(HL) while the JS WZ is A800 (K5 carry, then the stop of K5).
export const BITK5_CODE = hex('3A 00 80 FB 76 18 FD');
export const BITK5_ISR = hex('CB 46 FB ED 4D');

// What the writer needs besides the machine (F4 brief 6.2): fresh = the scenario starts from createMachine (the HDL starts from reset, no INT in frame 0);
// inputs(frame, m) = the key and stick events to apply right after the step that ended frame number `frame` (0 = before the first step), as [{ kind: 'keys' | 'sticks', data }].
export const scenarioInfo = (name) => ({ fresh: true, inputs: null, ...(INFO[name] ?? {}) });
const INFO = {};
export const registerScenario = (name, info) => { INFO[name] = info; };

// The machine counts what the trace header needs and the core keeps private (taken from outside core/): the frames since creation (FLASH phase), the AY register select.
function counted(m) {
  const counts = { frames: 0, aySel: 0 };
  const nextFrame = m.video.nextFrame, portWrite = m.sound.portWrite;
  m.video.nextFrame = (tick) => { counts.frames++; return nextFrame(tick); };
  m.sound.portWrite = (port, value, tick) => { if ((port & 255) === 0xF5) counts.aySel = value; return portWrite(port, value, tick); };
  m.counts = counts;
  return m;
}

// Returns a fresh machine, set up. The ROM bytes are the stock ROMs of tests/lib.mjs.
export function createScenario(name) {
  return counted(setUp(name));
}
function setUp(name) {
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
  if (name === 'bitk1') {
    poke(m, 0x8000, BITK1_CODE);
    setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
    return m;
  }
  if (name === 'bitk5') {
    poke(m, 0x8000, BITK5_CODE);
    poke(m, 0x90FF, [0x00]); poke(m, 0x9100, [0xA8]);
    poke(m, 0xA800, BITK5_ISR);
    setState(m, { pc: 0x8000, sp: 0xFF00, im: 2, i: 0x90 });
    return m;
  }
  throw new Error('unknown scenario ' + name + ' (' + SCENARIO_NAMES.join(', ') + ')');
}
