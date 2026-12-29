// The mouse in the lab (docs/MOUSE_BORDER_SPRITES_PLAN.md, section 2): the three ports, wrap, y's direction, the cap,
// "no mouse", a stock machine unchanged, and the page's pointer capture (with a stand-in document).
//   node tests/mouse.mjs
"use strict";
import { createMouse, MOUSE_PORTS, FRAME_CAP, RECENT_FRAMES } from '../core/mouse.js';
import { createMouseCapture, LAB_DIVISOR } from '../app/mouse-capture.js';
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const SLOTS = { speed: 1, contention: 'measured', memory: 'plus-128k', video: 'scld2' };
const read = (m) => [MOUSE_PORTS.x, MOUSE_PORTS.y, MOUSE_PORTS.buttons].map((p) => m.bus.cpuBus.in(p));
const hex = (a) => a.map((v) => v.toString(16).padStart(2, '0')).join(' ');
const is = (m, want, name) => { const got = hex(read(m)); check(name, got === want, `${got}, want ${want}`); };

// ---- the ports on a machine with the added parts ---------------------------------------------------------------------
{
  const m = machine(built.rom, SLOTS, false), mouse = m.added.mouse;
  const frame = () => mouse.onFrame();
  check('fitted with the command hardware', !!mouse && m.bus.devices.includes(mouse));
  is(m, 'ff ff ff', 'no mouse: all three read $FF');
  mouse.move(5, 5); mouse.buttons(true, true);
  is(m, 'ff ff ff', 'no mouse: movement and buttons do nothing');
  mouse.plug();
  is(m, 'fe fe ff', 'plugged in: x and y $FE, no button');
  mouse.move(3, 0); frame();
  is(m, '01 fe ff', 'x grows to the right and wraps past $FF');
  mouse.move(-4, 0); frame();
  is(m, 'fd fe ff', 'x falls to the left and wraps below 0');
  mouse.move(0, -5); frame();
  is(m, 'fd 03 ff', 'the mouse up: y grows and wraps');
  mouse.move(0, 4); frame();
  is(m, 'fd fe ff', 'the mouse down: y falls (to $FF, given as $FE)');
  mouse.buttons(true, false);
  is(m, 'fd fe fd', 'left is bit 1, active low');
  mouse.buttons(false, true);
  is(m, 'fd fe fe', 'right is bit 0, active low');
  mouse.buttons(true, true);
  is(m, 'fd fe fc', 'both');
  mouse.buttons(false, false); mouse.move(2, 0); frame();
  is(m, 'ff fe ff', 'y = $FF is given as $FE, so $FF $FF $FF is never given (x may be $FF)');
  mouse.move(0, -1); frame();
  is(m, 'ff 00 ff', 'and the true position is kept: one more count up wraps to 0');
  mouse.move(0, 1); frame(); mouse.buttons(true, false);
  is(m, 'ff fe fd', 'the same with a button held');
  mouse.buttons(false, false);
  m.reset();
  is(m, 'ff fe ff', 'a machine reset keeps the position');

  // Every address the decode names: the low byte $DF; A8 then A10. The other bits are not looked at.
  mouse.unplug(); mouse.plug(); mouse.move(10, -20); mouse.buttons(true, false); frame();
  const want = (p) => !(p & 0x100) ? 0xFD : p & 0x400 ? (0xFE + 20) & 0xFF : (0xFE + 10) & 0xFF;
  const bad = [];
  for (let high = 0; high < 256; high++) { const p = (high << 8) | 0xDF; if (m.bus.cpuBus.in(p) !== want(p)) bad.push(p.toString(16)); }
  check('all 256 high bytes: A8 = 0 buttons, else A10 = 0 x, A10 = 1 y', bad.length === 0, bad.slice(0, 5).join(' '));
  m.bus.cpuBus.out(MOUSE_PORTS.x, 0);
  check('a write is not taken', m.bus.cpuBus.in(MOUSE_PORTS.x) === 0x08);

  // The cap: at most FRAME_CAP counts an axis between two frames, so a signed byte always tells the direction.
  mouse.unplug(); mouse.plug(); frame();
  for (let i = 0; i < 20; i++) mouse.move(30, -30);
  is(m, `${hex([(0xFE + FRAME_CAP) & 0xFF])} ${hex([(0xFE + FRAME_CAP) & 0xFF])} ff`, `one frame takes ${FRAME_CAP} counts an axis, the rest is dropped`);
  frame(); mouse.move(-500, 500);
  is(m, 'fe fe ff', 'the next frame takes as much the other way');

  frame(); mouse.unplug();
  is(m, 'ff ff ff', 'unplugged: $FF again');

  // "read lately": what lets a click on the picture take the pointer.
  mouse.reset();
  check('not read lately after a reset', !mouse.readLately);
  m.bus.cpuBus.in(MOUSE_PORTS.x);
  check('read lately just after a read', mouse.readLately);
  for (let i = 0; i <= RECENT_FRAMES; i++) frame();
  check(`not read lately ${RECENT_FRAMES} frames later`, !mouse.readLately);
}

// ---- a stock machine is unchanged -----------------------------------------------------------------------------------
{
  const m = machine(null, {}, false);
  check('stock: no mouse', m.added.mouse === null && !m.bus.devices.some((d) => d.name === 'mouse'));
  is(m, 'ff ff ff', 'stock: the ports read $FF, as before');
}

// ---- the port is delayed like a stock port: the same ticks as an unclaimed odd port ----------------------------------
{
  const m = machine(built.rom, SLOTS, false);
  const ticks = (port) => { m.bus.ticks = m.bus.frameStart + 30000; m.bus.cpuBus.in(port); return m.bus.ticks - m.bus.frameStart - 30000; };
  check('same time as port $DB, which nothing claims', ticks(0x40DF) === ticks(0x40DB), `${ticks(0x40DF)} ${ticks(0x40DB)}`);
}

// ---- the page's pointer capture --------------------------------------------------------------------------------------
{
  const listeners = {}, said = [];
  const doc = { pointerLockElement: null, addEventListener: (name, fn) => { listeners[name] = fn; },
    exitPointerLock() { this.pointerLockElement = null; listeners.pointerlockchange(); } };
  const element = { requestPointerLock() { doc.pointerLockElement = element; listeners.pointerlockchange(); } };
  const mouse = createMouse();
  let allow = true;
  const capture = createMouseCapture({ doc, element, mouse: () => mouse, say: (w) => said.push(w), allowed: () => allow });
  const move = (movementX, movementY) => listeners.mousemove({ movementX, movementY });
  const button = (buttons) => listeners.mousedown({ buttons });
  mouse.plug();
  check('a click takes nothing while the ports are not read', !capture.click() && !capture.captured);
  mouse.portRead(MOUSE_PORTS.x);
  allow = false;
  check('nor with the lab open', !capture.click());
  allow = true;
  move(10, 10); button(1);
  check('before the capture the pointer moves nothing', mouse.bytes().x === 0xFE && mouse.bytes().buttons === 0xFF);
  check('a click takes the pointer once the program reads the ports', capture.click() && capture.captured && /Esc/.test(said.at(-1)));
  mouse.onFrame();
  for (let i = 0; i < 2 * LAB_DIVISOR; i++) move(1, -1);
  check(`${LAB_DIVISOR} screen pixels are one count, the remainder carried`, mouse.bytes().x === 0 && mouse.bytes().y === 0, hex([mouse.bytes().x, mouse.bytes().y]));
  button(1);
  check('the browser\'s left button is the port\'s bit 1', mouse.bytes().buttons === 0xFD);
  button(2);
  check('and its right button bit 0', mouse.bytes().buttons === 0xFE);
  let stopped = false; listeners.contextmenu({ preventDefault: () => { stopped = true; } });
  check('no context menu while captured', stopped);
  capture.release();
  check('release (F9) gives it back and lets the buttons go', !capture.captured && mouse.bytes().buttons === 0xFF);
  const none = createMouse(); none.portRead(MOUSE_PORTS.x);
  const other = createMouseCapture({ doc, element, mouse: () => none });
  check('no mouse plugged: nothing to take', !other.click());
  const stock = createMouseCapture({ doc, element, mouse: () => null });
  check('no ports at all: nothing to take', !stock.click());
}
done();
