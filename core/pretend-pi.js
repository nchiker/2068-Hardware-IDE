// A Pi that is not there. Pins behave as simply as possible: an output reads what it drives. An input is only
// read if it has a pull (as through the bridge, which leaves other pins alone): it reads what the outside is
// "wired" to (drive()), else its pull. Any other pin reads 0.
"use strict";

const NO_PINS = { out: 0, level: 0, up: 0, down: 0 };

// clock and temperature can be given, so tests give the same answers every time.
export function createPretendPi({ clock, temperature = () => 40 } = {}) {
  let state = NO_PINS, drivenMask = 0, drivenLevel = 0;
  return {
    status: () => ({ connected: true, real: false }),
    pins(next) { state = { ...next }; },
    get state() { return state; },
    levels() {
      const outside = ((drivenLevel & drivenMask) | (state.up & ~drivenMask)) & (state.up | state.down);
      return ((state.level & state.out) | (outside & ~state.out)) >>> 0;
    },
    // level: 0 or 1 to wire an input low or high, null to leave it unconnected.
    drive(pin, level) {
      const bit = 1 << pin;
      drivenMask = level === null ? drivenMask & ~bit : drivenMask | bit;
      drivenLevel = level ? drivenLevel | bit : drivenLevel & ~bit;
    },
    driven: (pin) => (drivenMask & (1 << pin) ? (drivenLevel >>> pin) & 1 : null),
    clock: clock ?? (() => { const now = new Date(); return { hours: now.getHours(), minutes: now.getMinutes(), seconds: now.getSeconds() }; }),
    temperature,
  };
}
