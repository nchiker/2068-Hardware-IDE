// Network E1: core/net-part.js's part made of the board's Z80 program on the JS bench, so that the lab's machine tests (web.mjs, link.mjs) run the ROM's words against it.
// Only core/config.js is given this one in its place (net-z80-hook.mjs); everything else is the lab's.
"use strict";
import { createOffNet, NET_PART_BIT, NET_HANDLES } from '../core/net-part.js';
import { buildStore } from '../fpga/build/store.mjs';
import { createStoreBench } from '../fpga/sim/store/bench.mjs';
import { createPretendHelper } from '../fpga/sim/store/net-helper.mjs';

const { bin } = buildStore({ name: 'NET', defines: ['NET'] });
const RECORDS = 0xA000;                        // net.inc's NREC

export function createNetPart(host = createOffNet()) {
  const helper = createPretendHelper(host);
  const bench = createStoreBench({ prog: bin, helper, byteT: 1 });        // no serial time: fpga-net.mjs has it, and these tests are long
  return {
    name: 'network', bit: NET_PART_BIT, registers: [0xD0, 0xDF], host, bench,
    get handles() { return Array.from({ length: NET_HANDLES }, (_, h) => ({ state: bench.hidden[RECORDS + 16 * h] ? 'open' : 'closed', tx: [0, 'send', 'close'][bench.hidden[RECORDS + 16 * h + 3]], link: helper.handles[h]?.it })); },
    tick() {},                                 // the board is visited only when the program looks
    failed() { bench.netio.report(); },
    reset() { bench.netio.renew(); bench.netio.read(0); },
    read: (r) => bench.netio.read(r - 0xD0),
    write: (r, v) => bench.netio.write(r - 0xD0, v),
  };
}
