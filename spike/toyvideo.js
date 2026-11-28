// Spike C (throwaway). "Toy256": SCLD-compatible at reset, plus a 256x192 picture, one byte per
// pixel (RRRGGGBB), held in its own 48K of video RAM and seen through an 8K window.
//
// Port $E3, write only (odd, so the stock A0-only ULA decode never sees it):
//   bit 7  show the 256-colour picture
//   bit 6  map the video RAM window at $C000-$DFFF
//   bits 0-2  which 8K page the window shows (0-5)
"use strict";

import { TICKS_PER_FRAME } from './bus.js';
import { FRAME_W, FRAME_H, PALETTE } from './devices.js';

const PORT = 0xE3, SHOW = 0x80, WINDOW = 0x40, WINDOW_CHUNK = 6;
const RGB332 = Uint32Array.from({ length: 256 }, (_, v) => rgba((v >> 5) * 255 / 7, ((v >> 2) & 7) * 255 / 7, (v & 3) * 85));
const SCLD_RGBA = Uint32Array.from(PALETTE, ([r, g, b]) => rgba(r, g, b));
function rgba(r, g, b) { return (0xFF000000 | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0; }

export function createToy256(scld) {
  const vram = new Uint8Array(0xC000);
  const pages = Array.from({ length: 8 }, (_, i) => (i < 6 ? vram.subarray(i << 13, (i + 1) << 13) : new Uint8Array(0x2000)));
  const own = new Uint32Array(FRAME_W * FRAME_H), shown = new Uint32Array(FRAME_W * FRAME_H);
  let bus, ctrl = 0, beam = 0, frameStart = 0;

  // Paint the new picture up to the beam: 224 lines/T-states as the SCLD, 2 ticks per pixel.
  function paint(tick) {
    const to = Math.min(tick, frameStart + TICKS_PER_FRAME);
    for (; beam < to; ) {
      const line = Math.floor((beam - frameStart) / 896), lineStart = frameStart + line * 896;
      const end = Math.min(lineStart + 896, to), y = line - 16, sy = line - 40;
      if ((ctrl & SHOW) && y >= 0 && y < FRAME_H) {
        for (let x = Math.max(beam - lineStart - 64, 0); x < Math.min(end - lineStart - 64, FRAME_W); x++) {
          const inside = sy >= 0 && sy < 192 && x >= 64 && x < 576;
          own[y * FRAME_W + x] = inside ? RGB332[vram[sy * 256 + ((x - 64) >> 1)]] : SCLD_RGBA[scld.border];
        }
      }
      beam = end;
    }
  }

  const dev = {
    name: 'toy256', isVideo: true, vram,
    get portFF() { return scld.portFF; },            // the memory device reads bit 7 from the video chip
    get border() { return scld.border; },
    set videoOn(v) { scld.videoOn = v; },
    ports: [{ mask: 0xFF, value: PORT, write: true }, ...scld.ports],
    attach(b) { bus = b; scld.attach(b); },
    reset() { ctrl = 0; scld.reset(); },
    portRead: (port, tick) => scld.portRead(port, tick),
    portWrite(port, v, tick) {
      if ((port & 0xFF) !== PORT) { paint(tick); scld.portWrite(port, v, tick); return; }
      paint(tick); ctrl = v; bus.remap();
    },
    mapMemory(map) {
      if (!(ctrl & WINDOW)) return;
      map.read[WINDOW_CHUNK] = map.write[WINDOW_CHUNK] = pages[ctrl & 7];
      map.watch[WINDOW_CHUNK] = dev;
      map.contended[WINDOW_CHUNK] = 0;
    },
    beforeWrite(addr, tick) { if ((ctrl & WINDOW) && (addr >> 13) === WINDOW_CHUNK) paint(tick); else scld.beforeWrite(addr, tick); },
    runTo(tick) { paint(tick); scld.runTo(tick); },
    nextFrame() { frameStart += TICKS_PER_FRAME; beam = frameStart; scld.nextFrame(); },
    irqEnabled: () => scld.irqEnabled(),
    // RGBA, so a device is free to have any number of colours.
    frame() {
      if (ctrl & SHOW) return { width: FRAME_W, height: FRAME_H, rgba: own };
      const f = scld.frame();
      for (let i = 0; i < shown.length; i++) shown[i] = SCLD_RGBA[f.pixels[i]];
      return { width: FRAME_W, height: FRAME_H, rgba: shown };
    },
  };
  return dev;
}
