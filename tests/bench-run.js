// The whole speed table at once, for Node (bench.mjs) and the headless page (bench.html).
"use strict";
import { speedSteps } from '../core/speed.js';

export function runBench(homeRom, exRom, options) {
  return Array.from(speedSteps(homeRom, exRom, options)).filter((s) => s.row).map((s) => s.row);
}
