// Spike code (throwaway). The stock TS2068 as three devices: memory, SCLD video, keyboard.
"use strict";

import { TICKS_PER_FRAME } from './bus.js';

const TICKS_PER_LINE = 896, TICKS_PER_COL = 16;
const FIRST_ACTIVE_LINE = 40, ACTIVE_START_TICK = 128;     // as TSRun: line 40, T-state 32
export const FRAME_W = 640, FRAME_H = 240;
const SCR_X = 64, SCR_Y = 24, SCR_W = 512, SCR_H = 192;

export const PALETTE = (() => {
  const p = [];
  for (let i = 0; i < 16; i++) {
    const v = i & 8 ? 255 : 205;
    p.push([i & 2 ? v : 0, i & 4 ? v : 0, i & 1 ? v : 0]);
  }
  return p;
})();

// HOME ROM + 48K RAM, EXROM, empty DOCK; paging by ports $F4 and bit 7 of $FF.
export function createMemory(homeRom, exRom) {
  const ram = new Uint8Array(0x10000);
  const views = (buf) => Array.from({ length: buf.length >> 13 }, (_, i) => buf.subarray(i << 13, (i + 1) << 13));
  const home = views(homeRom), ex = views(exRom)[0], ramV = views(ram);
  let bus, scld;
  const dev = {
    name: 'memory', ram,
    ports: [{ mask: 0xFF, value: 0xF4, read: true, write: true }],
    attach(b) { bus = b; scld = b.devices.find((d) => d.isVideo); },
    reset() { dev.f4 = 0; },
    f4: 0,
    portRead: () => dev.f4,
    portWrite(port, v) { dev.f4 = v; bus.remap(); },
    mapMemory(map) {
      for (let c = 0; c < 8; c++) {
        if (dev.f4 & (1 << c)) {
          if (scld.portFF & 0x80) map.read[c] = ex;        // else DOCK: empty, stays open bus
        } else if (c < 2) {
          map.read[c] = home[c];
        } else {
          map.read[c] = map.write[c] = ramV[c];
          if (c === 2 || c === 3) { map.contended[c] = 1; map.watch[c] = scld; }
        }
      }
    },
  };
  return dev;
}

// The video chip: modes 0 and 1 only. Paints lazily up to the beam.
export function createScld(ramSource) {
  const pixels = new Uint8Array(FRAME_W * FRAME_H);
  let bus, ram, beam = 0, frameStart = 0, frames = 0;
  const dev = {
    name: 'scld', isVideo: true, portFF: 0, border: 0, videoOn: true,
    ports: [
      { mask: 0xFF, value: 0xFF, read: true, write: true },
      { mask: 0x01, value: 0x00, write: true },           // the ULA decodes A0 alone
    ],
    attach(b) { bus = b; ram = ramSource().ram; },
    reset() { dev.portFF = 0; dev.border = 0; },
    portRead: () => dev.portFF,
    portWrite(port, v, tick) {
      dev.runTo(tick);
      if ((port & 0xFF) === 0xFF) { dev.portFF = v; bus.remap(); } else dev.border = v & 7;
    },
    beforeWrite(addr, tick) { if (addr < 0x5B00 || (dev.portFF & 1)) dev.runTo(tick); },
    runTo(tick) {
      const to = Math.min(tick, frameStart + TICKS_PER_FRAME);
      if (to <= beam) return;
      if (dev.videoOn) {
        let from = beam;
        while (from < to) {
          const line = Math.floor((from - frameStart) / TICKS_PER_LINE);
          const lineStart = frameStart + line * TICKS_PER_LINE;
          const end = Math.min(lineStart + TICKS_PER_LINE, to);
          drawSpan(line, from - lineStart, end - lineStart);
          from = end;
        }
      }
      beam = to;
    },
    nextFrame() { frameStart += TICKS_PER_FRAME; beam = frameStart; frames++; },
    irqEnabled: () => (dev.portFF & 0x40) === 0,
    frame: () => ({ width: FRAME_W, height: FRAME_H, pixels, palette: PALETTE }),
  };

  function drawSpan(line, t0, t1) {
    const y = line - (FIRST_ACTIVE_LINE - SCR_Y);
    if (y < 0 || y >= FRAME_H) return;
    const winStart = ACTIVE_START_TICK - (SCR_X / 16) * TICKS_PER_COL;
    const x0 = Math.max((t0 - winStart), 0), x1 = Math.min((t1 - winStart), FRAME_W);   // 1 tick = 1 pixel of 640
    if (x1 <= x0) return;
    const row = y * FRAME_W, sy = line - FIRST_ACTIVE_LINE;
    if (sy < 0 || sy >= SCR_H) { pixels.fill(dev.border, row + x0, row + x1); return; }
    if (x0 < SCR_X) pixels.fill(dev.border, row + x0, row + Math.min(SCR_X, x1));
    if (x1 > SCR_X + SCR_W) pixels.fill(dev.border, row + Math.max(SCR_X + SCR_W, x0), row + x1);
    const a = Math.max(x0, SCR_X), b = Math.min(x1, SCR_X + SCR_W);
    if (b <= a) return;
    const base = dev.portFF & 1 ? 0x6000 : 0x4000;
    const pix = base + (((sy & 0xC0) << 5) | ((sy & 7) << 8) | ((sy & 0x38) << 2));
    const att = base + 0x1800 + ((sy >> 3) << 5);
    const flash = (frames & 16) !== 0;
    for (let col = (a - SCR_X) >> 4; col < (b - SCR_X + 15) >> 4; col++) {
      const at = ram[att + col];
      let ink = (at & 7) | ((at & 0x40) >> 3), paper = ((at >> 3) & 7) | ((at & 0x40) >> 3);
      if (flash && at & 0x80) { const s = ink; ink = paper; paper = s; }
      const bits = ram[pix + col];
      let p = SCR_X + col * 16;
      for (let m = 0x80; m !== 0; m >>= 1, p += 2) {
        const c = bits & m ? ink : paper;
        if (p >= a && p < b) pixels[row + p] = pixels[row + p + 1] = c;
      }
    }
  }
  return dev;
}

export function createKeyboard() {
  const matrix = new Uint8Array(8).fill(0x1F);
  const dev = {
    name: 'keyboard', matrix,
    ear: null,                                             // (tick) => 0 | 1
    ports: [{ mask: 0x01, value: 0x00, read: true }],
    portRead(port, tick) {
      let bits = 0x1F;
      for (let r = 0; r < 8; r++) if (!(port & (0x100 << r))) bits &= matrix[r];
      return 0xA0 | (dev.ear !== null && dev.ear(tick) ? 0x40 : 0) | bits;
    },
  };
  return dev;
}
