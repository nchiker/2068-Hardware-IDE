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
  { id: 2, ha: 640, hf: 16, hs: 96, hb: 48, va: 480, vf: 10, vs: 2, vb: 33, hneg: 1, vneg: 1, pll: { idiv: 3, fbdiv: 14, odiv: 4 }, what: 'STANDARD 640X480', hdmi: { num: 7, den: 4000, vic: 1, cts: 28000 } },
  { id: 3, ha: 720, hf: 16, hs: 62, hb: 60, va: 480, vf: 9, vs: 6, vb: 30, hneg: 1, vneg: 1, pll: { idiv: 1, fbdiv: 5, odiv: 4 }, what: 'STANDARD 720X480', hdmi: { num: 49, den: 30000, vic: 2, cts: 30000 } },
  { id: 4, ha: 640, hf: 56, hs: 96, hb: 104, va: 480, vf: 10, vs: 2, vb: 32, hneg: 1, vneg: 1, pll: { idiv: 5, fbdiv: 14, odiv: 8 }, pll2: { idiv: 15, fbdiv: 28, odiv: 4, fclk2: '75.6' }, what: '896X524, 640 ACT, 2 PLLS' },
  // The two clock tests (decision F-37, tpc_top.v: mode 0's picture, the clock numbers measured against the 27 MHz crystal and sent on the serial port).
  // Mode 5: the MS5351's CLK0 (pin 10, ref 28.224 MHz) feeds both rPLLs side by side: plla (x4 = 112.896 MHz, CLKOUTD / 4 = 28.224 MHz, the machine clock) and pll (x5 = 141.12 MHz, the DVI bit clock).
  // Mode 6: NextNano's tree from the crystal: plla = 27 x 25 / 6 = 112.5 MHz, CLKOUTD / 4 = 28.125 MHz; pll takes that (pllin 'a') x 5 = 140.625 MHz.
  { id: 5, ha: 640, hf: 56, hs: 96, hb: 104, va: 480, vf: 10, vs: 2, vb: 32, hneg: 1, vneg: 1, ref: 28.224, pll: { idiv: 1, fbdiv: 5, odiv: 4 }, plla: { idiv: 1, fbdiv: 4, odiv: 8, sdiv: 4 }, pllin: 'ref', what: 'CLOCK TEST, PIN 10', hdmi: { num: 1, den: 640, vic: 0, cts: 31360 },
    texts: (d) => ['TS2068 HARDWARE LAB', 'CLOCK TEST  MODE 5', 'MS5351 PIN 10 TO BOTH PLLS', 'WANT ' + d.pixMHz.toFixed(6) + ' MHZ PIXEL'] },
  { id: 6, ha: 640, hf: 56, hs: 96, hb: 104, va: 480, vf: 10, vs: 2, vb: 32, hneg: 1, vneg: 1, pll: { idiv: 1, fbdiv: 5, odiv: 4 }, plla: { idiv: 6, fbdiv: 25, odiv: 8, sdiv: 4 }, pllin: 'a', what: 'CLOCK TEST, NEXTNANO',
    texts: (d) => ['TS2068 HARDWARE LAB', 'CLOCK TEST  MODE 6', 'NEXTNANO TREE 112.5 / 28.125', 'WANT ' + d.pixMHz.toFixed(6) + ' MHZ PIXEL'] },
];

// F6 (fpga/F6_BRIEF.md part 3): modes 2, 3 and 5 can be built with HDMI sound (hdmi: the tone's strobe NUM / DEN of the pixel clock = 44,100 a second, the AVI VIC, the ACR CTS; N is 6272 in all).
// The text of an HDMI build differs in the last line of the list (the sync line says HDMI, not DVI) and gets one more row, the tone line (hdmiLine; 32 characters at most).
export const HDMI_LINE = 'HDMI SOUND LOW=LEFT HIGH=RIGHT';
export function derive(m) {
  const ht = m.ha + m.hf + m.hs + m.hb, vt = m.va + m.vf + m.vs + m.vb;
  // modes 5 and 6: ref is the clock into the rPLLs (default the 27 MHz crystal); plla is the extra rPLL, whose divided output (sdiv) is the machine clock; pllin 'a' puts that machine clock into pll
  const ref = m.ref || 27, aMHz = m.plla ? ref * m.plla.fbdiv / m.plla.idiv : 0, machMHz = m.plla ? aMHz / m.plla.sdiv : 0, vref = m.pllin === 'a' ? machMHz : ref;
  const midMHz = vref * m.pll.fbdiv / m.pll.idiv, serialMHz = m.pll2 ? midMHz * m.pll2.fbdiv / m.pll2.idiv : midMHz, pixMHz = serialMHz / 5;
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
  const hlines = lines.slice(); hlines[8] = 'SYNC ' + (m.hneg ? 'NEG' : 'POS') + ' ' + (m.vneg ? 'NEG' : 'POS') + '  HDMI, SOUND';
  return { ht, vt, hlines, midMHz, serialMHz, pixMHz, lineKHz, frameHz, aMHz, machMHz, lines: m.texts ? m.texts({ pixMHz }) : lines };
}
