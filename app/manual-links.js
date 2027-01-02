"use strict";
// Which manual the two "Manual" links open, by the ROM in use: own is true when the person's own ROM files are in.
// manual/leapnext.html and manual/leap-v2.html are made by tools/manual-build.mjs.
const LAB = { href: 'manual/index.html', top: 'Manual', link: 'Lab manual (* commands)' };
const MANUALS = {
  stock: { ...LAB, title: 'The Classic ROM has the stock TS2068 BASIC (see the Timex manual). This page covers the lab and the * commands, which need the “Classic + * commands” ROM.' },
  'stock-commands': { href: 'manual/index.html', top: '* manual', link: '* commands manual', title: 'Every * command and changed BASIC word, with examples' },
  'leap-v2': { href: 'manual/leap-v2.html', top: 'Leap manual', link: 'Leap V2 manual', title: 'The 2068-Leap V2 user manual' },
  leapnext: { href: 'manual/leapnext.html', top: 'LeapNext manual', link: 'LeapNext manual', title: 'The LeapNext user manual (a draft)' },
  leapnextc: { ...LAB, title: 'There is no LeapNext-C manual here yet. This page covers the lab and the * commands ROM, not LeapNext-C.' },
};
const OWN = { ...LAB, title: 'There is no manual for your own ROM files. This page covers the lab and the * commands ROM.' };

export function manualFor(rom, own = false) {
  const manual = own ? OWN : MANUALS[rom] ?? MANUALS.stock;
  return { ...manual, title: `${manual.title} (opens beside the lab)` };
}
