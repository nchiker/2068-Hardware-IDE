// F10 scenarios (fpga/F10_BRIEF.md): programs for the JS machine (the F9 fit at the ceiling given by the name: f10-regs1 at 1x) and the HDL benches. Same conventions as scenarios-f9.mjs: the program runs from RAM at $8000 with the
// interrupts off, from the reset state of the HDL; results go to $9000 on.
//   f10-regs1   $08 and $09 read through the pair with the ceiling at 1x: both read 0; writes of 0, 1, 2, 3 and 200 to $08 change nothing ($08 still 0, $09 still 0); the pair's other registers are unharmed ($02 scratch)
"use strict";

export const F10_SCENARIOS = ['f10-regs1'];

export function f10Setup(name, H) {
  const { f9Machine, Z, assemble, poke, setState, counted } = H;
  if (name !== 'f10-regs1') throw new Error('unknown F10 scenario ' + name);
  const m = counted(f9Machine('classic-f9', {}));
  const sel = (r) => [Z.ldA(r), Z.outNA(0x27)], wr = (v) => [Z.ldA(v), Z.outNA(0x2F)], rd = () => [Z.inAN(0x2F)];
  const setReg = (r, v) => [...sel(r), ...wr(v)], getReg = (r, res) => [...sel(r), ...rd(), res()];
  let n = 0; const res = () => Z.ldNNA(0x9000 + (n++));
  const items = ['loop:', ...getReg(0x08, res), ...getReg(0x09, res)];
  for (const v of [0, 1, 2, 3, 200, 255]) items.push(...setReg(0x08, v), ...getReg(0x08, res), ...getReg(0x09, res));
  items.push(...setReg(0x09, 2), ...getReg(0x09, res), ...getReg(0x08, res), ...setReg(0x02, 0x5A), ...getReg(0x02, res), { jp: 'loop' });
  const { bytes } = assemble(0x8000, items);
  poke(m, 0x8000, bytes);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
