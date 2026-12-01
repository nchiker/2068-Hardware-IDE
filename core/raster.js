// Beam timing shared by video devices: an RGBA frame painted lazily, line span by line span, up to where
// the beam is now. The picture window is 640 x 240; four pixels pass per video T-state.
"use strict";

import { TICKS_PER_VT, VT_PER_LINE, TICKS_PER_FRAME, TICKS_PER_PIXEL } from './clock.js';

// FRAME_H counts the 2068's lines shown, one row each. A picture 384 lines high (SCLD 2 modes 5 and 6) needs two
// output lines for each of them (docs/FEASIBILITY_REVIEW.md 4): the frame is then TALL_FRAME_H rows (core/scld.js).
export const FRAME_W = 640, FRAME_H = 240, TALL_FRAME_H = 2 * FRAME_H;
export const SCREEN_X = 64, SCREEN_Y = 24, SCREEN_W = 512, SCREEN_H = 192;
const TICKS_PER_LINE = VT_PER_LINE * TICKS_PER_VT;
const FIRST_SCREEN_LINE = 40, SCREEN_START_PIXEL = 32 * (TICKS_PER_VT / TICKS_PER_PIXEL);   // geometry as TSRun
const FIRST_WINDOW_LINE = FIRST_SCREEN_LINE - SCREEN_Y, WINDOW_START_PIXEL = SCREEN_START_PIXEL - SCREEN_X;

// paintSpan(y, x0, x1) paints window row y from column x0 up to x1.
export function createRaster(paintSpan) {
  const rgba = new Uint32Array(FRAME_W * FRAME_H);
  let beam = 0, frameStart = 0;
  const raster = {
    rgba,
    enabled: true,                                 // false skips painting (the beam still moves)
    runTo(tick) {
      const to = Math.min(tick, frameStart + TICKS_PER_FRAME);
      if (to <= beam) return;
      if (raster.enabled) {
        for (let from = beam; from < to;) {
          const line = ((from - frameStart) / TICKS_PER_LINE) | 0, lineStart = frameStart + line * TICKS_PER_LINE;
          const end = Math.min(lineStart + TICKS_PER_LINE, to), y = line - FIRST_WINDOW_LINE;
          if (y >= 0 && y < FRAME_H) {
            const x0 = Math.max((((from - lineStart) / TICKS_PER_PIXEL) | 0) - WINDOW_START_PIXEL, 0);
            const x1 = Math.min((((end - lineStart) / TICKS_PER_PIXEL) | 0) - WINDOW_START_PIXEL, FRAME_W);
            if (x1 > x0) paintSpan(y, x0, x1);
          }
          from = end;
        }
      }
      beam = to;
    },
    startFrame(tick) { frameStart = tick; beam = tick; },
  };
  return raster;
}
