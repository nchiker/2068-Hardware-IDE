// The one port pair all new hardware shares (docs/HARDWARE_CONTROL.md): $27 chooses a register, $2F is that
// register. A "part" adds registers. The port numbers are PROVISIONAL until probes/ports.asm has run on real
// machines. Timing is the "Successor" mode: the video chip never delays these ports. "Add-on" is not built.
// CPU speed: $09 reads the ceiling (the speed chosen in the app) and $08 the speed in effect; write $08 to go slower
// and back up (0 = 1x, 1 = 2x, 2 = 4x, 3 = 8x; a higher value counts as the ceiling). Reset and NEW put $08 back to the
// ceiling. A write takes effect at the next instruction. The register is the bus's speed setting (core/bus.js).
"use strict";

export const SELECT_PORT = 0x27, DATA_PORT = 0x2F;
export const SIGNATURE = 0x4C, INTERFACE_VERSION = 1;
export const REG = { signature: 0x00, version: 0x01, scratch: 0x02, inverted: 0x03, parts: 0x04, speed: 0x08, ceiling: 0x09, menu: 0x0A };
// $0A: back to the board's menu, as S1 held does. Write the two values one after the other, with no other write to
// the pair between. A read gives the version: a machine without it reads 0. The lab has no menu: the host resets.
export const MENU_KEYS = [0x42, 0xBD], MENU_VERSION = 1;
const SPEEDS = [1, 2, 4, 8];

// The register map of the whole machine (docs/MACHINE_PLAN.md, section 3), by part bit: where each kind of part
// may put its registers. $00-$0F belong to this part (identity, scratch, parts, and later speed).
export const REGISTER_MAP = {
  0: { name: 'memory', ranges: [[0x10, 0x1F], [0x38, 0x3F]] },
  1: { name: 'video', ranges: [[0x40, 0x7F]] },
  2: { name: 'sound', ranges: [[0x80, 0x9F]] },
  3: { name: 'keyboard', ranges: [[0x20, 0x2F]] },
  4: { name: 'dma', ranges: [[0xF0, 0xFF]] },
  5: { name: 'pins, clock, temperature', ranges: [[0xA0, 0xBF]] },
  6: { name: 'commands and doors', ranges: [[0x30, 0x37]] },
  7: { name: 'storage', ranges: [[0xC0, 0xCF]] },
  8: { name: 'network', ranges: [[0xD0, 0xDF]] },
  9: { name: 'I2C, SPI, serial', ranges: [[0xE0, 0xEF]] },
};

// part: { name, bit (in $04-$07), registers: [first, last], moreRegisters: [[first, last]...] if any,
//         read(register), write(register, value), reset() }
export function createHardwarePorts(parts = []) {
  const owner = new Array(256).fill(null);
  let fitted = 0;
  for (const part of parts) {
    fitted = (fitted | (1 << part.bit)) >>> 0;
    const allowed = REGISTER_MAP[part.bit]?.ranges ?? [];
    for (const [first, last] of [part.registers, ...(part.moreRegisters ?? [])]) {
      if (!allowed.some(([a, b]) => first >= a && last <= b)) {
        throw new Error(`${part.name}: registers $${first.toString(16)}-$${last.toString(16)} are outside its place in the register map`);
      }
      for (let r = first; r <= last; r++) {
        if (owner[r]) throw new Error(`register $${r.toString(16)} is wanted by ${owner[r].name} and ${part.name}`);
        owner[r] = part;
      }
    }
  }
  let selected = 0, scratch = 0, bus = null;
  let menuArmed = false, menuAsked = false;
  const speedCode = (multiple) => SPEEDS.indexOf(multiple);

  function readRegister(r, tick) {
    if (r === REG.signature) return SIGNATURE;
    if (r === REG.version) return INTERFACE_VERSION;
    if (r === REG.scratch) return scratch;
    if (r === REG.inverted) return scratch ^ 0xFF;
    if (r === REG.speed) return speedCode(bus.base);            // 0 while a tape plays
    if (r === REG.ceiling) return speedCode(bus.speed);
    if (r === REG.menu) return MENU_VERSION;
    if (r >= REG.parts && r < REG.parts + 4) return (fitted >>> ((r - REG.parts) * 8)) & 0xFF;
    if (owner[r]) return owner[r].read(r, tick);
    return r >= 0x10 && r <= 0x17 ? 0xFF : 0;                // memory slots read "stock" with no memory fitted
  }

  // A part may need the chosen register number itself (the command hardware puts it back for its caller).
  const pair = { get selected() { return selected; }, set selected(v) { selected = v; } };
  for (const part of parts) part.connect?.(pair);

  const claim = (value) => ({ mask: 0xFF, value, read: true, write: true, undelayed: true });
  return {
    name: 'hardware registers',
    parts,
    ports: [claim(SELECT_PORT), claim(DATA_PORT)],
    attach(b) { bus = b; },
    takeMenuAsked() { const asked = menuAsked; menuAsked = false; return asked; },   // the host looks once a frame
    reset() { selected = 0; scratch = 0; menuArmed = menuAsked = false; bus?.setSetting(bus.speed); for (const part of parts) part.reset?.(); },
    onFrame(now) { for (const part of parts) part.tick?.(now); },          // once a frame: a part with work for a slow host asks again
    portRead: (port, tick) => ((port & 0xFF) === SELECT_PORT ? selected : readRegister(selected, tick)),
    portWrite(port, value, tick) {
      const armed = menuArmed;
      menuArmed = false;
      if ((port & 0xFF) === SELECT_PORT) selected = value;
      else if (selected === REG.menu) {
        if (value === MENU_KEYS[0]) menuArmed = true;
        else if (armed && value === MENU_KEYS[1]) menuAsked = true;
      }
      else if (selected === REG.scratch) scratch = value;
      else if (selected === REG.speed) bus.setSetting(SPEEDS[Math.min(value, SPEEDS.length - 1)]);
      else owner[selected]?.write(selected, value, tick);
    },
  };
}
