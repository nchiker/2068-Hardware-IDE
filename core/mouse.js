// The mouse (docs/MOUSE_BORDER_SPRITES_PLAN.md, section 2): three read-only ports with the low byte $DF, the Kempston
// layout used elsewhere, on a machine with the added parts. A8 = 0 is the buttons; A8 = 1 is x (A10 = 0) or y (A10 = 1).
//   $FBDF x (wraps)   $FFDF y (grows as the mouse moves up)   $FADF buttons, active low: bit 1 left, bit 0 right
// No mouse: all three read $FF. With one, x = y = $FF with no button is never given, so a program can tell the two apart.
// In the FPGA three bytes are held; a Pico sends them (fpga/pico/pico_bridge/bridge_logic.h). Here the PC's mouse does.
// Runs in Node: no DOM.
"use strict";

export const MOUSE_PORTS = { x: 0xFBDF, y: 0xFFDF, buttons: 0xFADF };
export const MOUSE_LOW = 0xDF;
export const BUTTON_RIGHT = 0x01, BUTTON_LEFT = 0x02;       // as the port has them: 0 = held
export const NONE = 0xFF;
export const HOME_POSITION = 0xFE;                          // x and y when a mouse is plugged in
export const FRAME_CAP = 100;                               // counts an axis may move in one 2068 frame: a program reads the change as a signed byte
export const RECENT_FRAMES = 50;                            // "the program has read the ports lately": within this many frames

export function createMouse() {
  let present = false, x = HOME_POSITION, y = HOME_POSITION, held = 0;      // held: BUTTON_ bits that are down
  let budgetX = FRAME_CAP, budgetY = FRAME_CAP, frame = 0, readAt = null;

  // The three bytes as the ports give them.
  function bytes() {
    if (!present) return { x: NONE, y: NONE, buttons: NONE };
    const buttons = NONE ^ held;
    let shownX = x;
    if (shownX === NONE && y === NONE && buttons === NONE) shownX = HOME_POSITION;   // that answer means "no mouse"
    return { x: shownX, y, buttons };
  }
  const take = (d, budget) => Math.max(-budget, Math.min(budget, Math.trunc(d)));

  return {
    name: 'mouse',
    ports: [{ mask: 0xFF, value: MOUSE_LOW, read: true }],           // delayed like any stock port
    portRead(port) {
      readAt = frame;
      const now = bytes();
      return !(port & 0x100) ? now.buttons : port & 0x400 ? now.y : now.x;
    },
    onFrame() { frame++; budgetX = budgetY = FRAME_CAP; },
    reset() { readAt = null; },                                      // the position is kept over a machine reset
    bytes,
    get present() { return present; },
    get readLately() { return readAt !== null && frame - readAt <= RECENT_FRAMES; },
    plug() { if (!present) { present = true; x = y = HOME_POSITION; held = 0; } },
    unplug() { present = false; held = 0; },
    // dx: right is positive. dy: DOWN is positive, as a mouse and a browser report it; the port's y goes the other way.
    // Counts beyond the frame's cap are dropped.
    move(dx, dy) {
      if (!present) return;
      const stepX = take(dx, budgetX), stepY = take(dy, budgetY);
      budgetX -= Math.abs(stepX); budgetY -= Math.abs(stepY);
      x = (x + stepX) & 0xFF;
      y = (y - stepY) & 0xFF;
    },
    buttons(left, right) { if (present) held = (left ? BUTTON_LEFT : 0) | (right ? BUTTON_RIGHT : 0); },
  };
}
