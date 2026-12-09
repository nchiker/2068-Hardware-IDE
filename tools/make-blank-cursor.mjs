// Makes a mouse-cursor theme whose pointer is one transparent pixel, so the Pi's kiosk shows no pointer at all
// (the mouse itself still works). Writes pi/cursors/blank/.   node tools/make-blank-cursor.mjs
"use strict";
import { mkdirSync, writeFileSync } from 'node:fs';

const DIR = new URL('../pi/cursors/blank/', import.meta.url);
// Every name a toolkit might ask for. One real file each (the card's FAT partition has no links).
const NAMES = ['left_ptr', 'default', 'arrow', 'top_left_arrow', 'text', 'xterm', 'ibeam', 'pointer', 'hand', 'hand1', 'hand2', 'grab',
  'grabbing', 'crosshair', 'cross', 'wait', 'watch', 'progress', 'left_ptr_watch', 'help', 'question_arrow', 'not-allowed', 'no-drop',
  'crossed_circle', 'move', 'fleur', 'all-scroll', 'n-resize', 's-resize', 'e-resize', 'w-resize', 'ne-resize', 'nw-resize',
  'se-resize', 'sw-resize', 'ew-resize', 'ns-resize', 'nesw-resize', 'nwse-resize', 'col-resize', 'row-resize', 'sb_h_double_arrow',
  'sb_v_double_arrow', 'copy', 'alias', 'context-menu', 'zoom-in', 'zoom-out', 'cell', 'vertical-text', 'dnd-move', 'dnd-copy',
  'dnd-none', 'right_ptr', 'center_ptr', 'X_cursor', 'top_side', 'bottom_side', 'left_side', 'right_side', 'top_left_corner',
  'top_right_corner', 'bottom_left_corner', 'bottom_right_corner'];

// The Xcursor file format: a header, one table entry, and one 1 x 1 image whose only pixel is fully transparent.
const SIZE = 24;
const file = Buffer.alloc(16 + 12 + 36 + 4);
file.write('Xcur', 0, 'latin1');
file.writeUInt32LE(16, 4);            // header size
file.writeUInt32LE(0x10000, 8);       // version
file.writeUInt32LE(1, 12);            // one table entry
file.writeUInt32LE(0xfffd0002, 16);   // an image
file.writeUInt32LE(SIZE, 20);         // its nominal size
file.writeUInt32LE(28, 24);           // where the chunk starts
const at = 28;
file.writeUInt32LE(36, at);           // chunk header size
file.writeUInt32LE(0xfffd0002, at + 4);
file.writeUInt32LE(SIZE, at + 8);
file.writeUInt32LE(1, at + 12);       // version
file.writeUInt32LE(1, at + 16);       // width
file.writeUInt32LE(1, at + 20);       // height
file.writeUInt32LE(0, at + 24);       // hot spot x
file.writeUInt32LE(0, at + 28);       // hot spot y
file.writeUInt32LE(0, at + 32);       // delay
file.writeUInt32LE(0x00000000, at + 36);   // the pixel: transparent

mkdirSync(new URL('cursors/', DIR), { recursive: true });
writeFileSync(new URL('index.theme', DIR), '[Icon Theme]\nName=blank\nComment=No pointer\n');
for (const name of NAMES) writeFileSync(new URL(`cursors/${name}`, DIR), file);
console.log('wrote', NAMES.length, 'cursors in', DIR.pathname);
