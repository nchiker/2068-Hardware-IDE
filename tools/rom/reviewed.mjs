// Data ranges (stock addresses) read by hand: no ROM address in them is left as a number.
// The two-byte values the static check finds here are text, character codes, small constants, offsets or
// RAM addresses that happen to read like a moved address. Addresses stored in these ranges (jump tables,
// channel records, the syntax and service tables) are labels in the movable source, so they do change.
// The static check lists anything outside these ranges.
"use strict";

const r = (from, to, why) => ({ from, to, why });

export const REVIEWED = {
  home: [
    r(0x0098, 0x0227, 'keyword names'),
    r(0x0227, 0x02B0, 'key code tables'),
    r(0x0436, 0x04AC, 'calculator program in BEEP'),
    r(0x04AC, 0x04E8, 'tone constants'),
    r(0x0528, 0x053A, 'control code offset table (offsets checked)'),
    r(0x0833, 0x083B, 'message text'),
    r(0x0F67, 0x1150, 'report and start-up messages'),
    r(0x11AA, 0x11CF, 'channel names and stream offsets'),
    r(0x1293, 0x129A, 'channel letters and offsets (offsets checked)'),
    r(0x1407, 0x140D, 'channel letters and offsets (offsets checked)'),
    r(0x143F, 0x1441, 'calculator program in OPEN'),
    r(0x14C7, 0x14CE, 'channel letters and offsets (offsets checked)'),
    r(0x1945, 0x1A27, 'syntax table: offsets, class numbers and characters'),
    r(0x1B64, 0x1B70, 'class offset table (offsets checked)'),
    r(0x1C56, 0x1CAE, 'calculator programs: STOP defaults, IF and FOR'),
    r(0x1D64, 0x1D95, 'calculator programs of NEXT'),
    r(0x20DB, 0x20DE, 'calculator program in DELETE'),
    r(0x28F2, 0x28F5, 'calculator program'),
    r(0x2679, 0x2860, 'calculator programs of CIRCLE and DRAW'),
    r(0x294C, 0x2969, 'expression characters and offsets (offsets checked)'),
    r(0x29C3, 0x29D5, 'calculator program of RND'),
    r(0x29EA, 0x29ED, 'calculator program of PI'),
    r(0x2B14, 0x2B17, 'calculator program, operator'),
    r(0x2B53, 0x2B7B, 'operator codes and priorities'),
    r(0x2EBD, 0x3200, 'calculator programs: LET, number input and printing'),
    r(0x3200, 0x3696, 'calculator programs and the constant table'),
    r(0x3808, 0x3829, 'calculator program of the series generator'),
    r(0x39A0, 0x3C89, 'calculator programs and series constants of the functions'),
    r(0x3C89, 0x3CDC, 'tape messages'),
    r(0x3D00, 0x4000, 'character set'),
  ],
  ex: [
    r(0x138E, 0x13D0, 'empty bank switch stack'),
    r(0x1ED0, 0x2000, 'service table (two-byte windows across neighbouring entries)'),
    r(0x1D00, 0x1D7C, 'list of RAM addresses to relocate (RAM block offsets)'),
  ],
};
