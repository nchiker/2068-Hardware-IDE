// The Raspberry Pi as a part: its GPIO pins, clock and temperature, in registers $A0-$BF. What is behind it is a
// "host" object, so this file has no DOM, no network and no hardware (docs/PI_HARDWARE.md).
//
//   host.status()      -> { connected, real }     real: true only when actual pins are being driven
//   host.pins(state)      state = { out, level, up, down }, each a 32-bit mask by GPIO number
//   host.levels()      -> 32-bit mask of what the pins read
//   host.clock()       -> { hours, minutes, seconds }
//   host.temperature() -> whole degrees C, 0 if unknown
//
// None of these may wait: a register access takes no real time. A real host answers with what it last heard.
"use strict";

export const PI_PART_BIT = 5, PI_VERSION = 1;
export const PI = {
  version: 0xA0, status: 0xA1, control: 0xA2,
  direction: 0xA4, output: 0xA8, input: 0xAC, pullUp: 0xB0, pullDown: 0xB4,   // four registers each, GPIO 0-7 first
  latch: 0xB8, hours: 0xB9, minutes: 0xBA, seconds: 0xBB, temperature: 0xBC,
};
export const STATUS_CONNECTED = 1, STATUS_REAL = 2, CONTROL_PINS_ON = 1;
// GPIO 2-27 are on the 40-pin header for general use. 0 and 1 are kept for add-on board identification.
export const USABLE_PINS = 0x0FFFFFFC;

const BANKS = [PI.direction, PI.output, PI.pullUp, PI.pullDown];

export function createPiPart(host) {
  const masks = new Map(BANKS.map((first) => [first, 0]));
  let control = 0, time = { hours: 0, minutes: 0, seconds: 0 };

  // Until software turns the pins on, every pin is left alone, whatever the other registers say.
  function apply() {
    const on = control & CONTROL_PINS_ON ? USABLE_PINS : 0;
    const [direction, output, up, down] = BANKS.map((first) => (masks.get(first) & on) >>> 0);
    // A pin pulled both ways is pulled up.
    host.pins({ out: direction, level: (output & direction) >>> 0, up: (up & ~direction) >>> 0, down: (down & ~direction & ~up) >>> 0 });
  }
  const bankOf = (r) => BANKS.find((first) => r >= first && r < first + 4);
  const byteOf = (mask, n) => (mask >>> (n * 8)) & 0xFF;

  return {
    name: 'Raspberry Pi', bit: PI_PART_BIT, registers: [0xA0, 0xBF], host,
    reset() {
      control = 0;
      for (const first of BANKS) masks.set(first, 0);
      time = { hours: 0, minutes: 0, seconds: 0 };
      apply();
    },
    read(r) {
      if (r === PI.version) return PI_VERSION;
      if (r === PI.status) { const s = host.status(); return (s.connected ? STATUS_CONNECTED : 0) | (s.real ? STATUS_REAL : 0); }
      if (r === PI.control) return control;
      if (r >= PI.input && r < PI.input + 4) return control & CONTROL_PINS_ON ? byteOf(host.levels() & USABLE_PINS, r - PI.input) : 0;
      if (r === PI.hours) return time.hours;
      if (r === PI.minutes) return time.minutes;
      if (r === PI.seconds) return time.seconds;
      if (r === PI.temperature) return Math.max(0, Math.min(255, Math.round(host.temperature())));
      const first = bankOf(r);
      return first === undefined ? 0 : byteOf(masks.get(first), r - first);
    },
    write(r, value) {
      if (r === PI.control) { control = value & CONTROL_PINS_ON; apply(); return; }
      // Writing anything takes one reading of the clock, so the three parts of a time belong together.
      if (r === PI.latch) { time = { ...host.clock() }; return; }
      const first = bankOf(r);
      if (first === undefined) return;
      const shift = (r - first) * 8, usable = byteOf(USABLE_PINS, r - first);
      masks.set(first, ((masks.get(first) & ~(0xFF << shift)) | ((value & usable) << shift)) >>> 0);
      apply();
    },
  };
}
