// The lab's "Classic + extension" ROM, made when the app loads: the stock HOME ROM with a short change held in
// memory (docs/EXTENSION_ROM.md). The two pieces are our own and hold no Timex code; rom-ext/ makes them.
"use strict";

import { sha256 } from './config.js';

export const PATCHFROM = 0x25DB, WAYIN = 0x25E1, MOST_STUB_BYTES = 0x2601 - PATCHFROM;
// The pieces rely on addresses all over the stock HOME ROM, so only that exact ROM is changed.
export const STOCK_HOME_SHA256 = '6338f94b2ee5000b81a64a4f055b8f1d2db6e669e52cafc11233ff63896fae13';

// -> { home, ex, extension }: a ROM set for machineFor(). stock: { home, ex }, left as it is.
export async function withExtension(stock, stub, extension) {
  if (await sha256(stock.home) !== STOCK_HOME_SHA256) throw new Error('the extension is made for the stock HOME ROM only');
  if (stub.length > MOST_STUB_BYTES) throw new Error(`the stub is too long: ${stub.length} bytes`);
  const home = Uint8Array.from(stock.home);
  home.set(stub, PATCHFROM);
  return { home, ex: stock.ex, extension };
}
