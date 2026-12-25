// Ours (storage S3), MIT. The card layer in steps (fpga/store/card-steps.inc) on the JS bench against the byte-level card: start-up, sector read and write, at 7.056 and 14 MHz; no visit over the limit
// (1 ms, 28,224 T at 8x: STORAGE_BRIEF.md 5.1), a look at a busy card at least 3,000 T (5.4), and the failures end in error 6.
"use strict";
import { buildStore } from '../fpga/build/store.mjs';
import { createStoreBench, CAUSE } from '../fpga/sim/store/bench.mjs';
import { makeCard } from '../fpga/sim/boot/boot-bench.mjs';

const LIMIT = 112896, LOOK_MIN = 3000, FRAME_T = 58688 * 8;      // 4 ms (STORAGE_REDESIGN.md 5) and a frame in T-states at 8x, where visits run
const SBUF = 0x8200, F_RUN = 1, F_ERROR = 4, REGS = 0x400;
let failed = 0, longest = 0;
const fail = (m) => { failed++; console.log('FAIL ' + m); };
const images = { plain: buildStore({ source: new URL('../fpga/store/card-test.asm', import.meta.url).pathname, name: 'card-test' }).bin,
  x2: buildStore({ source: new URL('../fpga/store/card-test.asm', import.meta.url).pathname, name: 'card-test-x2', defines: ['CARD_X2'] }).bin };
for (const plant of ['PLANT_NOFLUSH', 'PLANT_NOCRC']) images[plant] = buildStore({ source: new URL('../fpga/store/card-test.asm', import.meta.url).pathname, name: 'card-test-' + plant.toLowerCase(), defines: [plant] }).bin;

// card: the card of an earlier machine (the reset button, or the FPGA loaded again: the card keeps its power and its state); base: its time
function machine(cardOptions = {}, image = 'plain', card = makeCard(cardOptions), base = 0) {
  const bench = createStoreBench({ prog: images[image], card });
  card.now = () => base + bench.T;
  const regs = { a: 0x12, f: 0x34, pc: 0x6000, sp: 0x7F00, r: 5 };
  let cold = CAUSE.cold, clock = 0;
  // a command: visits one after another (a program that looks at BUSY), the frame count moving with the time
  const run = (cmd, sector = 0) => {
    bench.buf[REGS] = cmd; for (let i = 0; i < 4; i++) bench.buf[REGS + 8 + i] = (sector >>> (8 * i)) & 255;
    const out = { visits: 0, looks: [] };
    let causes = CAUSE.cmd | cold; cold = 0;
    for (;;) {
      const t = bench.visit(regs, causes); causes = CAUSE.look; out.visits++; clock += t + 200; bench.frames = Math.floor(clock / FRAME_T);
      longest = Math.max(longest, t); out.looks.push(t);
      if (t > LIMIT) fail('command ' + cmd + ', visit ' + out.visits + ': ' + t + ' T');
      if (!(bench.flags & F_RUN)) break;
      if (out.visits > 100000) { fail('command ' + cmd + ' did not end'); break; }
    }
    out.err = bench.buf[REGS + 1]; out.frames = bench.frames;
    return out;
  };
  return { card, bench, run, base: () => base + bench.T };
}
const pattern = (s) => Uint8Array.from({ length: 512 }, (_, i) => (i * 7 + s + (i >> 8)) & 255);

for (const image of ['plain', 'x2']) for (const kind of [{}, { v1: true }]) {
  const label = image + (kind.v1 ? ' v1' : ''), m = machine({ ...kind, busyCount: 20, writeBusy: 3 * FRAME_T, tokenDelay: 1 }, image);
  if (m.run(1).err) { fail(label + ': the card did not start'); continue; }
  for (const s of [5, 4097]) {
    m.bench.hidden.set(pattern(s), SBUF);
    const w = m.run(3, s);
    if (w.err) fail(label + ': write ' + s + ' error ' + w.err);
    const got = m.card.written.get(s);
    if (!got || !Buffer.from(pattern(s)).equals(got)) fail(label + ': sector ' + s + ' on the card is not what was written');
    const busyLooks = w.looks.slice(2, -1);
    if (busyLooks.length < 10) fail(label + ': a write busy for 3 frames took ' + w.visits + ' visits');
    for (const t of busyLooks) if (t < LOOK_MIN) { fail(label + ': a look at a busy card of ' + t + ' T'); break; }
    m.bench.hidden.fill(0, SBUF, SBUF + 512);
    const r = m.run(2, s);
    if (r.err) fail(label + ': read ' + s + ' error ' + r.err);
    if (!Buffer.from(m.bench.hidden.subarray(SBUF, SBUF + 512)).equals(Buffer.from(pattern(s)))) fail(label + ': sector ' + s + ' read back differs');
  }
}
// a slow token: the data moves in a visit of its own, after looks
{ const m = machine({ tokenDelay: 2000 }); m.run(1); const r = m.run(2, 3); if (r.err || r.visits < 3) fail('slow read: error ' + r.err + ', ' + r.visits + ' visits'); }
// failures: error 6, and the next command still works
{ const m = machine({ noCard: true }); if (m.run(1).err !== 6) fail('no card: no error'); }
{ const m = machine({ neverReady: true }); const r = m.run(1); if (r.err !== 6) fail('a card that never becomes ready: no error'); else if (r.frames < 55 || r.frames > 70) fail('start-up gave up after ' + r.frames + ' frames'); }
{ const m = machine({ writeBusy: 1000 * FRAME_T }); m.run(1); const r = m.run(3, 9); if (r.err !== 6) fail('a write that stays busy: no error'); if (!(m.bench.flags & F_ERROR)) fail('the ERROR flag is not set'); }
{ const m = machine({ writeResp: { 1: 0x0B } }); m.run(1); if (m.run(3, 9).err !== 6) fail('refused data: no error'); const r = m.run(3, 9); if (r.err) fail('the write after refused data: ' + r.err); }
{ const m = machine({ errSector: 7 }); m.run(1); if (m.run(2, 7).err !== 6) fail('an error token: no error'); if (m.run(2, 8).err) fail('the read after an error token failed'); }
{ const m = machine({ status: 4 }); m.run(1); if (m.run(3, 9).err !== 6) fail('a bad card status after a write: no error'); }
// The reset button in the middle of a write: the card keeps waiting for the rest of its block (STORAGE_BRIEF.md 6.4). The next start-up must end the block so that it is refused (CRC), leave the old sector,
// and then work. cuts: after that many of the block's bytes; 'token': after the command's answer, before the data token; 'busy': while the card writes, a card that takes no command then.
const RESET = {};
function resetTest(cut, image = 'plain') {
  const busy = cut === 'busy', m = machine({ writeBusy: busy ? 30 * FRAME_T : 100, deafBusy: busy }, image), s = 11;
  if (m.run(1).err) return 'the card did not start';
  m.bench.hidden.set(pattern(1), SBUF); if (m.run(3, s).err) return 'the first write failed';
  const card = m.card, ex = card.exchange, hit = () => (busy ? card.busyEnd > card.now() && card.rx === null : cut === 'token' ? card.rx && !card.rx.data && !card.out.length : card.rx?.data?.length === cut);
  card.exchange = (b) => { const r = ex(b); if (hit()) { card.exchange = ex; throw RESET; } return r; };
  m.bench.hidden.set(pattern(2), SBUF);
  try { m.run(3, s); return 'never cut'; } catch (e) { if (e !== RESET) throw e; }
  card.select(false);                                    // the reset lifts CS
  const n = machine({}, image, card, m.base());
  if (n.run(1).err) return 'the card did not start after the reset';
  const want = pattern(busy ? 2 : 1);
  if (n.run(2, s).err) return 'the sector could not be read';
  if (!Buffer.from(n.bench.hidden.subarray(SBUF, SBUF + 512)).equals(Buffer.from(want))) return 'the sector is not ' + (busy ? 'the new one' : 'the old one');
  n.bench.hidden.set(pattern(3), SBUF); if (n.run(3, s).err) return 'the write after it failed';
  if (!Buffer.from(card.written.get(s)).equals(Buffer.from(pattern(3)))) return 'the write after it is not on the card';
  return '';
}
const CUTS = [0, 10, 300, 344, 345, 400, 500, 513, 'token', 'busy'];
for (const cut of CUTS) { const bad = resetTest(cut); if (bad) fail('reset at ' + cut + ': ' + bad); }
// a card that cannot be told to check, or does not: nothing but the proof's right data is ever written
{ const m = machine({ noCmd59: true }); if (m.run(1).err) fail('no CMD59: the card did not start'); if (m.run(3, 9).err !== 6 || m.card.written.size) fail('no CMD59: it was written to'); if (m.run(2, 9).err) fail('no CMD59: it cannot be read'); }
{ const m = machine({ crcIgnored: true }); m.run(1); m.bench.hidden.set(pattern(9), SBUF);
  if (m.run(3, 9).err !== 6) fail('CRC ignored: no error'); if (m.run(3, 10).err !== 6 || m.card.written.has(10)) fail('CRC ignored: written again'); if (!Buffer.from(m.card.written.get(9) ?? []).equals(Buffer.from(pattern(9)))) fail('CRC ignored: the proof wrote wrong data'); }
// planted faults: each must be found
{ const found = CUTS.filter((c) => resetTest(c, 'PLANT_NOFLUSH') !== ''); if (!found.length) fail('planted: no flush was not found'); else console.log('planted no flush: found at ' + found.join(' ')); }
{ const bad = resetTest(300, 'PLANT_NOCRC'); if (!bad) fail('planted: CRC off was not found'); else console.log('planted CRC off: found (' + bad + ')'); }
console.log((failed ? 'FAILED' : 'ok') + ': longest visit ' + longest + ' T');
process.exit(failed ? 1 : 0);
