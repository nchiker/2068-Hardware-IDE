// The keyboard matrix and the tape input. As TSRun, any even port reads it (not measured on hardware).
"use strict";

export function createKeyboard() {
  const matrix = new Uint8Array(8).fill(0x1F);          // 0 bit = key down
  const device = {
    name: 'keyboard',
    matrix,
    ear: null,                                          // (port, tick, idle) => 0 | 1, set to the tape player
    earIdle: 1,                                         // level with no tape: as TSRun; not measured
    ports: [{ mask: 0x01, value: 0x00, read: true }],
    portRead(port, tick) {
      let bits = 0x1F;
      for (let row = 0; row < 8; row++) if (!(port & (0x100 << row))) bits &= matrix[row];
      const level = device.ear === null ? device.earIdle : device.ear(port, tick, device.earIdle);
      return 0xA0 | (level ? 0x40 : 0) | bits;
    },
  };
  return device;
}
