// The test pattern's modes: one table, the single source (F1b). Our choices where marked (I); the standard timings are
// VESA 640x480 60 Hz and CEA-861 720x480 59.94 Hz (C: from the usual published values, not checked against the standards here).
// Mode 0 is the plan's 896 x 524 raster with 640 active. The clock the PLL makes is 27 MHz x FBDIV / IDIV (Gowin's rPLL);
// 28.224 MHz (141.12 serial) is not reachable with one rPLL from 27 MHz (141.0 is the nearest, so 28.2 MHz and 60.06 Hz); mode 4 reaches it
// with both rPLLs in a row (decision F-7, F-9): 27 x 14 / 5 = 75.6 MHz, then x 28 / 15 = 141.12 MHz. pll2 is that second stage (its input is
// the first stage's output; fclk2 is the FCLKIN string tp_top.v carries, which the test checks).
"use strict";

export const MODES = [
  { id: 0, ha: 640, hf: 56, hs: 96, hb: 104, va: 480, vf: 10, vs: 2, vb: 32, hneg: 1, vneg: 1, pll: { idiv: 9, fbdiv: 47, odiv: 4 }, what: '896X524, 640 ACTIVE' },
  { id: 1, ha: 720, hf: 16, hs: 62, hb: 98, va: 480, vf: 10, vs: 2, vb: 32, hneg: 1, vneg: 1, pll: { idiv: 9, fbdiv: 47, odiv: 4 }, what: '896X524, 720 ACTIVE' },
  { id: 2, ha: 640, hf: 16, hs: 96, hb: 48, va: 480, vf: 10, vs: 2, vb: 33, hneg: 1, vneg: 1, pll: { idiv: 3, fbdiv: 14, odiv: 4 }, what: 'STANDARD 640X480' },
  { id: 3, ha: 720, hf: 16, hs: 62, hb: 60, va: 480, vf: 9, vs: 6, vb: 30, hneg: 1, vneg: 1, pll: { idiv: 1, fbdiv: 5, odiv: 4 }, what: 'STANDARD 720X480' },
  { id: 4, ha: 640, hf: 56, hs: 96, hb: 104, va: 480, vf: 10, vs: 2, vb: 32, hneg: 1, vneg: 1, pll: { idiv: 5, fbdiv: 14, odiv: 8 }, pll2: { idiv: 15, fbdiv: 28, odiv: 4, fclk2: '75.6' }, what: '896X524, 640 ACT, 2 PLLS' },
];

export function derive(m) {
  const ht = m.ha + m.hf + m.hs + m.hb, vt = m.va + m.vf + m.vs + m.vb;
  const midMHz = 27 * m.pll.fbdiv / m.pll.idiv, serialMHz = m.pll2 ? midMHz * m.pll2.fbdiv / m.pll2.idiv : midMHz, pixMHz = serialMHz / 5;
  const lineKHz = pixMHz * 1000 / ht, frameHz = pixMHz * 1e6 / (ht * vt);
  const f3 = (v) => v.toFixed(3);
  const lines = [
    'TS2068 HARDWARE LAB',
    'TEST PATTERN  MODE ' + m.id,
    m.what,
    'PIXEL CLOCK ' + f3(pixMHz) + ' MHZ',
    'SERIAL CLOCK ' + f3(serialMHz) + ' MHZ',
    'LINE ' + f3(lineKHz) + ' KHZ  FRAME ' + frameHz.toFixed(2) + ' HZ',
    'H ' + m.ha + '+' + m.hf + '+' + m.hs + '+' + m.hb + '=' + ht,
    'V ' + m.va + '+' + m.vf + '+' + m.vs + '+' + m.vb + '=' + vt,
    'SYNC ' + (m.hneg ? 'NEG' : 'POS') + ' ' + (m.vneg ? 'NEG' : 'POS') + '  DVI, NO SOUND',
  ];
  return { ht, vt, midMHz, serialMHz, pixMHz, lineKHz, frameHz, lines };
}
