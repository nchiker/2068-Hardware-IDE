// Time is counted in ticks of 28.224 MHz: twice the TS2068's 14.112 MHz crystal, so that a CPU at 8x the
// stock speed still has a whole number of ticks per T-state. A frame is 262 lines. The video chip keeps its own
// rate whatever the CPU does; its unit is the stock T-state.
"use strict";

export const MASTER_HZ = 28224000;
export const TICKS_PER_VT = 8;                         // one stock T-state (3.528 MHz)
export const VT_PER_LINE = 224;
export const LINES = 262;
export const VT_PER_FRAME = VT_PER_LINE * LINES;       // 58688
export const TICKS_PER_FRAME = VT_PER_FRAME * TICKS_PER_VT;
export const TICKS_PER_PIXEL = TICKS_PER_VT / 4;       // one column of the 640-wide picture
export const FRAME_HZ = MASTER_HZ / TICKS_PER_FRAME;   // 60.1145
export const CPU_SPEEDS = [1, 2, 4, 8];                // multiples of the stock CPU
export const cpuHz = (speed) => (MASTER_HZ / TICKS_PER_VT) * speed;
export function ticksPerT(speed) {
  if (!CPU_SPEEDS.includes(speed)) throw new Error('CPU speed must be one of ' + CPU_SPEEDS.join(', '));
  return TICKS_PER_VT / speed;
}
