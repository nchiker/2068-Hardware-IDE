// Time is counted in ticks of the 14.112 MHz master oscillator. A frame is 262 lines of 896 ticks.
// A stock CPU T-state is 4 ticks; the video chip keeps its own rate whatever the CPU does.
"use strict";

export const MASTER_HZ = 14112000;
export const TICKS_PER_VT = 4;                         // one stock T-state: the video chip's unit
export const VT_PER_LINE = 224;
export const LINES = 262;
export const VT_PER_FRAME = VT_PER_LINE * LINES;       // 58688
export const TICKS_PER_FRAME = VT_PER_FRAME * TICKS_PER_VT;
export const FRAME_HZ = MASTER_HZ / TICKS_PER_FRAME;   // 60.1145
export const CPU_DIVIDERS = [4, 2, 1];                 // 3.528, 7.056, 14.112 MHz
