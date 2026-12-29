// The PC's mouse as the 2068's (core/mouse.js). A click on the picture already means "keys to the 2068", so it takes the
// pointer as well only when the program on screen has read the mouse ports lately. The browser gives it back on Esc; F9
// (the lab) gives it back too. No DOM of its own: the page hands in the document and the element (tests/mouse.mjs).
"use strict";

export const LAB_DIVISOR = 2;               // screen pixels to one mouse count, the remainder carried

// mouse(): the machine's mouse, or null. say(words): the status line. allowed(): the click is for the 2068.
export function createMouseCapture({ doc, element, mouse, say = () => {}, allowed = () => true }) {
  let remX = 0, remY = 0;
  const captured = () => doc.pointerLockElement === element;
  const release = () => { if (captured()) doc.exitPointerLock(); };

  function buttons(e) { if (captured()) mouse()?.buttons((e.buttons & 1) !== 0, (e.buttons & 2) !== 0); }
  doc.addEventListener('mousemove', (e) => {
    if (!captured()) return;
    remX += e.movementX; remY += e.movementY;
    const dx = Math.trunc(remX / LAB_DIVISOR), dy = Math.trunc(remY / LAB_DIVISOR);
    remX -= dx * LAB_DIVISOR; remY -= dy * LAB_DIVISOR;
    if (dx || dy) mouse()?.move(dx, dy);
  });
  doc.addEventListener('mousedown', buttons);
  doc.addEventListener('mouseup', buttons);
  doc.addEventListener('contextmenu', (e) => { if (captured()) e.preventDefault(); });
  doc.addEventListener('pointerlockchange', () => {
    remX = remY = 0;
    if (captured()) say('The 2068 has the mouse. Esc gives it back.');
    else mouse()?.buttons(false, false);
  });

  return {
    release,
    // A click on the picture.
    click() {
      const m = mouse();
      if (captured() || !m?.present || !m.readLately || !allowed()) return false;
      // Newer browsers answer with a promise, which refuses straight after Esc: a second click then does it.
      element.requestPointerLock()?.catch?.((error) => say(`The mouse could not be taken: ${error.message}`));
      return true;
    },
    get captured() { return captured(); },
  };
}
