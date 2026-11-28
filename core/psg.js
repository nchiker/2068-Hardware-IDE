// The AY-3-8912's registers only: the stock ROM writes and reads them during boot. It makes no sound yet
// (phase 3). Port $F5 selects a register, port $F6 reads or writes it; register 14 is the joystick port.
"use strict";

const SELECT = 0xF5, DATA = 0xF6, MIXER = 7, IO_A = 14, PORT_A_OUTPUT = 0x40;
const MASKS = [0xFF, 0x0F, 0xFF, 0x0F, 0xFF, 0x0F, 0x1F, 0xFF, 0x1F, 0x1F, 0x1F, 0xFF, 0xFF, 0x0F, 0xFF, 0x00];

export function createPsg() {
  const regs = new Uint8Array(16);
  let selected = 0;
  const device = {
    name: 'psg', regs,
    joystick: Uint8Array.of(0xFF, 0xFF),                  // active low; address bits A8 and A9 pick the stick
    ports: [{ mask: 0xFF, value: SELECT, write: true }, { mask: 0xFF, value: DATA, read: true, write: true }],
    reset() { regs.fill(0); selected = 0; },              // as the AY datasheet is understood; not measured
    portRead(port) {
      if (selected > 14) return 0xFF;                     // nothing selected: nothing drives the bus
      if (selected !== IO_A || (regs[MIXER] & PORT_A_OUTPUT)) return regs[selected];
      let bits = 0xFF;
      if (port & 0x100) bits &= device.joystick[0];
      if (port & 0x200) bits &= device.joystick[1];
      return bits;
    },
    portWrite(port, value) {
      if ((port & 0xFF) === SELECT) selected = value;     // the high four bits must be 0 to select
      else if (selected < 16) regs[selected] = value & MASKS[selected];
    },
  };
  return device;
}
