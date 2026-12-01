// "New hardware is off after NEW" (INVENTED; docs/FOUNDATIONS.md, section 5). Fitted with any new part: an
// instruction fetch at $0D31, stock's start-up (NEW, reset, USR 0), while stock's own HOME ROM is there, resets
// every new part. RAM keeps its contents through a part's reset.
//
// How it could be built in an FPGA: one address comparison during instruction fetches, and a reset line to the new
// parts. NOT designed or measured in an FPGA. Not tried on a Pi 400.
"use strict";

import { STOCK } from './mapper.js';

export const STARTUP = 0x0D31;

// parts(): the parts to reset. mapper: the added-memory part, or null on a machine without one.
export function createStartupReset({ parts, mapper = null }) {
  let bus, stock;
  const seen = { startups: 0 };                              // for tests
  return {
    name: 'start-up reset',
    seen,
    attach(b) {
      bus = b;
      stock = b.devices.find((d) => d.name === 'memory');
      b.watchFetches([STARTUP], () => {
        if ((mapper !== null && mapper.slots[0] !== STOCK) || (stock.f4 & 1) !== 0 || stock.homeCart[0]) return;
        seen.startups++;
        for (const part of parts()) part.reset?.();
        bus.remap();
      });
    },
  };
}
