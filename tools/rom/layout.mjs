// What must stay where it is, and what must stay together. Stock addresses.
"use strict";

// movable: first and last stock address before which bytes may be inserted.
export const FIXED = {
  home: { movable: [0x0074, 0x3CDB] },      // $0000-$0073: restarts, interrupt, NMI. $3D00 up: the font.
  ex: { movable: [0x0068, 0x0FA7] },        // $0000-$0067: restarts, interrupt, NMI, start-up code.
};

// No padding strictly inside these.
export const RIGID = {
  home: [
    { from: 0x0227, to: 0x02B0, why: 'key tables, reached from bases outside each table' },
    { from: 0x040F, to: 0x0436, why: 'beeper loop entered by a computed jump' },
    { from: 0x11AA, to: 0x11CF, why: 'channel and stream defaults, copied and indexed as one' },
    { from: 0x19E0, to: 0x19F2, why: 'class bytes whose positions give token codes' },
    { from: 0x1AB9, to: 0x1AC0, why: 'ON ERR returns 7 bytes after the usual place' },
    { from: 0x3C89, to: 0x3CDC, why: 'tape messages, indexed from the first' },
  ],
  ex: [],
};
