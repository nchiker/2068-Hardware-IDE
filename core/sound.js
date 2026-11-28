// Sound: the AY-3-8912 (and through its port A, the joysticks), the speaker bit and the tape signal, mixed to
// samples. The chip itself is TSRun's (core/tsrun/ay.js). The mixing and sample timing are adapted from
// TSRun's machine.js (renderAudioTo, ulaRunTo, setUlaLevel), used with permission: see CREDITS.md.
// Not covered by this project's MIT licence.
//
// Sound keeps its own time in video T-states (4 master ticks, 3.528 MHz), so a faster CPU does not change
// its pitch.
"use strict";

import { createAy, resetAy, aySeek, ayWriteReg, ayReadReg, ayRunTo, ayRunSilent, ayTakeSample } from './tsrun/ay.js';
import { TICKS_PER_VT, VT_PER_FRAME, MASTER_HZ } from './clock.js';

const SELECT = 0xF5, DATA = 0xF6;
const SOUND_HZ = MASTER_HZ / TICKS_PER_VT;                // 3,528,000
const AY_HZ = SOUND_HZ / 2;
const AY_TICK_T = SOUND_HZ / (AY_HZ / 8);                  // tone counters step every 16 T
const AMPLIFIER_TAU_T = SOUND_HZ * 680000 * 20e-12;        // the amplifier's 680k with 20 pF
const TAPE_MIX = 0.25, CAPACITY = 8192;

export function createSound() {
  const ay = createAy(AY_TICK_T, AMPLIFIER_TAU_T);
  const channels = { ula: new Float32Array(CAPACITY), a: new Float32Array(CAPACITY), b: new Float32Array(CAPACITY), c: new Float32Array(CAPACITY) };
  let selected = 0, speakerBits = 0, tapeBit = 0;
  let rate = 0;                                            // samples per second; 0 = nobody is listening
  let level = 0, filtered = 0, ulaT = 0, area = 0, sampleStart = 0, sampleEnd = 0, remainder = 0, filled = 0;
  const now = (tick) => Math.floor(tick / TICKS_PER_VT);

  // The speaker bit and the tape output share one pin: they combine as exclusive-or.
  const setLevel = () => { level = (((speakerBits >> 3) ^ (speakerBits >> 4)) & 1) + (tapeBit ? TAPE_MIX : 0); };

  function ulaRunTo(t) {
    if (t <= ulaT) return;
    const duration = t - ulaT, decay = Math.exp(-duration / AMPLIFIER_TAU_T), delta = filtered - level;
    if (rate) area += level * duration + delta * AMPLIFIER_TAU_T * (1 - decay);
    filtered = level + delta * decay;
    ulaT = t;
  }
  function nextWindow() {
    sampleStart = sampleEnd;
    remainder += SOUND_HZ;
    const step = Math.floor(remainder / rate);
    remainder -= step * rate;
    sampleEnd = sampleStart + step;
  }
  // Bring the output up to time t: every change flushes through here first, so it lands where it happened.
  function runTo(t) {
    if (rate) {
      const most = Math.ceil(rate * VT_PER_FRAME / SOUND_HZ) + 8;
      while (sampleEnd <= t) {
        if (filled >= most) {                              // nobody is taking samples: skip ahead
          ayRunSilent(ay, t); ulaRunTo(t); area = 0; remainder = 0; sampleEnd = t; nextWindow();
          return;
        }
        ayRunTo(ay, sampleEnd); ulaRunTo(sampleEnd);
        const period = sampleEnd - sampleStart, at = Math.min(filled, CAPACITY - 1);
        if (filled < CAPACITY) filled++;
        channels.ula[at] = area / period;
        ayTakeSample(ay, period, channels.a, channels.b, channels.c, at);
        area = 0;
        nextWindow();
      }
      ayRunTo(ay, t);
    } else {
      ayRunSilent(ay, t);                                  // the chip keeps running with nobody listening
    }
    ulaRunTo(t);
  }
  function resync(t) {
    ulaT = t; area = 0; aySeek(ay, t); remainder = 0; sampleEnd = t; filled = 0;
    if (rate) nextWindow();
  }

  let bus;
  const device = {
    name: 'sound',
    get regs() { return ay.regs; },
    joystick: Uint8Array.of(0xFF, 0xFF),                   // active low; address bits A8 and A9 pick the stick
    onRegisterWrite: null,                                 // (register, value, tick) for debuggers and tests
    ports: [{ mask: 0xFF, value: SELECT, write: true }, { mask: 0xFF, value: DATA, read: true, write: true }],
    attach(b) { bus = b; bus.signals.speaker = device.speaker; },
    reset() {
      const t = now(bus.ticks);
      resetAy(ay, t);
      ay.regs.fill(0);                                     // as the AY datasheet is understood; not measured
      selected = 0; speakerBits = 0; tapeBit = 0; filtered = 0; setLevel(); resync(t);
    },
    portRead(port) {
      let sticks = 0xFF;
      if (port & 0x100) sticks &= device.joystick[0];
      if (port & 0x200) sticks &= device.joystick[1];
      return ayReadReg(ay, selected, sticks);
    },
    portWrite(port, value, tick) {
      runTo(now(tick));
      if ((port & 0xFF) === SELECT) { selected = value; return; }
      ayWriteReg(ay, selected, value);
      device.onRegisterWrite?.(selected, value, tick);
    },
    // The video chip's port carries the speaker (bit 4) and tape output (bit 3).
    speaker(value, tick) { runTo(now(tick)); speakerBits = value & 0x18; setLevel(); },
    // A playing tape is heard quietly. `on` is false while it is in a pause or stopped.
    tape(on, tick) { runTo(now(tick)); tapeBit = on ? 1 : 0; setLevel(); },
    runTo: (tick) => runTo(now(tick)),
    // Start (or with 0 stop) producing samples.
    listen(samplesPerSecond) { rate = samplesPerSecond; resync(now(bus.ticks)); },
    // The samples since the last call: n of each channel, valid until the next frame runs.
    take() { const n = filled; filled = 0; return { n, ...channels }; },
  };
  return device;
}
