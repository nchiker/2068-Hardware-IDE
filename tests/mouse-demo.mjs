// The demo demos/mouse.asm (docs/MOUSE_BORDER_SPRITES_PLAN.md 6) on the lab machine: "no mouse", the pointer following
// the mouse over the whole picture, the two buttons and the border, unplugging, the speed test and the end.
// Pictures to out/demos/mouse-*.png, for looking at.
//   node tests/mouse-demo.mjs
"use strict";
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine } from './commands-lib.mjs';
import { homeRom, tapCode, screenText, checker } from './lib.mjs';
import { writePng } from '../spike/png.mjs';

const { check, done } = checker();
const OUT = fileURLToPath(new URL('../out/demos/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const m = machine(buildCommands(homeRom).rom, { speed: 1, contention: 'measured', memory: 'plus-128k', video: 'scld2' });
const mouse = m.added.mouse, video = m.added.video;
const { org, bytes } = tapCode(new URL('../demos/mouse.tap', import.meta.url));
m.memory.ram.set(bytes, org);
m.memory.ram.set([0x18, 0xFE], 0xFE00); m.memory.ram.set([0x00, 0xFE], 0x7FF0);
Object.assign(m.cpu.state, { pc: org, sp: 0x7FF0, halted: 0, iff1: 1, iff2: 1 });
const run = (n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const space = () => { m.keyboard.matrix[7] = 0x1E; run(4); m.keyboard.matrix[7] = 0x1F; run(2); };
const move = (dx, dy, times = 1) => { for (let i = 0; i < times; i++) { mouse.move(dx, dy); run(1); } run(2); };
const pointer = () => { const r = video.sprite(0, true); return { x: r[0] | (r[1] << 8), y: r[2] | (r[3] << 8), shown: r[5] & 1 }; };
const where = () => { const p = pointer(); return `${p.x},${p.y}${p.shown ? '' : ' hidden'}`; };
const rgbaOf = (n) => { const [r, g, b] = video.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
const edge = () => m.video.frame().rgba[0];
// the frame's colour at picture dot x, y (mode 2: two columns a dot; the picture starts at column 64, row 24)
const dot = (x, y) => m.video.frame().rgba[(24 + y) * 640 + 64 + 2 * x];
function shot(name) {
  const { width, height, rgba } = m.video.frame(), palette = [], seen = new Map();
  const pixels = Array.from(rgba, (v) => { if (!seen.has(v)) { seen.set(v, palette.length); palette.push([v & 255, (v >>> 8) & 255, (v >>> 16) & 255]); } return seen.get(v); });
  writePng(OUT + 'mouse-' + name + '.png', { width, height, pixels, palette });
}

run(30);
check('with no mouse: the pointer is hidden, the border is palette entry 1', !pointer().shown && edge() === rgbaOf(1), where());
shot('none');
mouse.plug(); run(5);
check('a mouse plugged in: the pointer shows in the middle and has not jumped', where() === '128,96' && dot(128, 96) === rgbaOf(10), where());
move(20, 0); move(0, -16);
check('right 20 and up 16', where() === '148,80', where());
move(0, 60, 3);
check('down to the bottom: it stops at line 191', where() === '148,191', where());
check('... and it shows there, in the lower screen ($64 bit 3)', dot(148, 191) === rgbaOf(10));
move(90, 0, 3);
check('right edge: 255', where() === '255,191', where());
move(-90, -90, 4);
check('top left corner: 0,0', where() === '0,0', where());
move(60, 80);
shot('pointer');
mouse.buttons(true, false); run(10);
check('a LEFT press gives the next border colour, once however long it is held', edge() === rgbaOf(2));
mouse.buttons(false, false); run(3); mouse.buttons(true, false); run(3); mouse.buttons(false, false); run(3);
check('a second press: entry 3', edge() === rgbaOf(3));
const before = edge();
mouse.buttons(false, true); run(20);
check('RIGHT held turns that entry\'s colour: the border changes and is still entry 3', edge() !== before && edge() === rgbaOf(3));
shot('buttons');
mouse.buttons(false, false);
mouse.unplug(); run(5);
check('unplugged: hidden', !pointer().shown);
const at = where();
mouse.plug(); run(5);
check('plugged in again: where it was, no jump', where() === at.replace(' hidden', ''), where());
space(); run(120);
shot('speed');
space(); run(30);
check('SPACE twice ends: the stock screen, mode 0, sprites off', video.mode === 0 && /MOUSE DEMO DONE/.test(screenText(m).join('\n')));
done();
