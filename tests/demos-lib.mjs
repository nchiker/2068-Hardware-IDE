// Shared by the demo tests (docs/DEMOS_PLAN.md section 5): a BASIC demo is loaded the way the lab loads it (its `needs` fitted, its tape
// put on c: and LOAD "c:name" typed), then watched: captions waited for, colours counted, frames saved as PNG for looking at.
"use strict";
import { readFileSync } from 'node:fs';
import { machine, run, text, enter, chord, hold, release, videoRom } from './commands-lib.mjs';
import { machineFor } from '../core/config.js';
import { homeRom, exRom } from './lib.mjs';
import { rom, save, count, shows, colourOf } from './motion-lib.mjs';
import { stockConfig } from '../core/config.js';
import { DEMOS } from '../app/lab.js';

export { rom, save, count, shows, colourOf, run, text, chord, hold, release };
export const tapeOf = (file) => new Uint8Array(readFileSync(new URL(`../demos/${file}.tap`, import.meta.url)));
export const demoOf = (id) => DEMOS.find((d) => d.id === id);

// The slots a demo asks for, applied to a stock machine as the lab's runDemo does.
export function slotsFor(demo) {
  const stock = { ...stockConfig().slots };
  return { ...stock, rom: 'stock', ...demo.needs(stock) };
}

// The lab's way for a demo with `onC`: fit what it needs, put its tape on c: as NAME.TAP, type LOAD "c:name". Returns the machine.
// `file` is a demo's tape name (demos/<file>.tap); `name` the name on c: (8.3 capitals, from the DEMOS entry).
export function startDemo(id, { frames = 40, memory, host, speed } = {}) {
  const demo = demoOf(id);
  if (!demo?.onC) throw new Error(`demo ${id} does not load from c:`);
  const slots = { ...slotsFor(demo), ...(memory ? { memory } : {}), ...(speed ? { speed } : {}) };
  const given = { memory: slots.memory, video: slots.video, extras: slots.extras, ...(speed ? { speed } : {}) };
  let m;
  if (host) {                                                      // another machine on the same disk (the card stays when the 2068 is switched off)
    m = machineFor({ ...stockConfig().slots, ...given }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: host });
    run(m, 200); chord(m, ['ENTER']); run(m, 20);
  } else m = machine(slots.rom === 'stock-commands' ? rom : null, given);
  m.added.storage.host.put(`${demo.onC.toUpperCase()}.TAP`, tapeOf(demo.file));
  enter(m, `{LOAD} "c:${demo.onC}"`, frames);
  return m;
}

// Frames until `done(m)` holds (checked every `step` frames), or null.
export function until(m, done, limit = 3000, step = 5) {
  for (let f = 0; f < limit; f += step) { if (done(m)) return f; run(m, step); }
  return done(m) ? limit : null;
}
export const said = (re) => (m) => re.test(text(m).replace(/ \| /g, ' '));
