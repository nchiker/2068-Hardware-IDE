// F6 (fpga/F6_BRIEF.md): sound over the HDMI cable. One file, one part a unit: node tests/fpga-hdmi.mjs <ref | unit>   (a part is added here when it is built).
// ref (Node only, a few seconds): fpga/hdmi-ref.mjs against the brief's hand vectors (the eight ECC values of 4.5, the four checksums of 4.3), the TERC4 table (distinct, no control token,
// at most 5 transitions), the round trip of 1,002 random packets through expectedLine and decode, a whole 2-frame stream of the machine raster (the packets chosen by 4.2 from a strobe list,
// decoded, every check of checkDecoded passing, the decoded picture equal to the pattern), the FIFO rule (a strobe at the choosing clock does not count; overflow; underrun).
// Planted, each found (a check that cannot fail would pass nothing): one flipped bit in a packet (syndrome failure at that packet and block), 4 and 5 swapped in the encoder's TERC4 copy only
// (round trip fails), an AVI checksum off by one (checksum check), a dropped sample (the sample-order check).
"use strict";
import * as H from '../fpga/hdmi-ref.mjs';

const part = process.argv[2];
if (part === 'unit') await import('./fpga-hdmi-unit.mjs');          // exits by itself
if (part === 'tp') await import('./fpga-tp-hdmi.mjs');            // F6 part 3, exits by itself
if (part !== 'ref') { console.error('usage: node tests/fpga-hdmi.mjs <ref | unit>   (the other parts of the brief are not built yet)'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const ok = (m) => console.log('ok: ' + m);
const t0 = Date.now();

// the hand vectors of 4.5: the parity bits in sending order, the first sent as bit 0 of the value
const val = (bytes) => H.bch(H.byteBits(bytes)).reduce((a, b, i) => a | (b << i), 0);
const vec = [['ACR header', [1, 0, 0], 0x4A], ['AVI header', [0x82, 2, 0x0D], 0xE4], ['Audio InfoFrame header', [0x84, 1, 0x0A], 0x4A], ['audio sample header', [2, 1, 0], 0x65], ['null header', [0, 0, 0], 0],
  ['ACR subpacket', [0, 0, 0x7A, 0x80, 0, 0x18, 0x80], 0x83], ['AVI VIC 0 subpacket 0', [0xD5, 2, 0x18, 0x80, 0, 0, 0], 0x52], ['Audio InfoFrame subpacket 0', [0x70, 1, 0, 0, 0, 0, 0], 0x7D]];
for (const [name, b, want] of vec) { const g = val(b); if (g !== want) fail(name + ' ECC ' + g.toString(16) + ', want ' + want.toString(16)); }
if (!failed) ok('the eight hand vectors of 4.5');
const sums = [['AVI VIC 0', H.packetBytes('avi', { vic: 0 })[3], 0xD5], ['AVI VIC 1', H.packetBytes('avi', { vic: 1 })[3], 0xD4], ['AVI VIC 2', H.packetBytes('avi', { vic: 2 })[3], 0xD3], ['Audio InfoFrame', H.packetBytes('aif')[3], 0x70]];
let f0 = failed; for (const [n, g, w] of sums) if (g !== w) fail(n + ' checksum ' + g.toString(16) + ', want ' + w.toString(16));
if (failed === f0) ok('the four checksums of 4.3');
// the machine's ACR subpacket bytes
{ const a = H.packetBytes('acr', { N: 6272, CTS: 31360 }); if (a.slice(3, 10).map((x) => x.toString(16)).join(' ') !== '0 0 7a 80 0 18 80') fail('ACR subpacket bytes ' + a.slice(3, 10)); }

// TERC4
{
  const f1 = failed, tr = (w) => { let t = 0; for (let i = 0; i < 9; i++) if (((w >> i) & 1) !== ((w >> (i + 1)) & 1)) t++; return t; };
  if (new Set(H.TERC4_ENC).size !== 16) fail('TERC4 codes not distinct');
  for (const w of H.TERC4_ENC) { if (H.CTL.includes(w)) fail('a TERC4 code equals a control token'); if (tr(w) > 5) fail('a TERC4 code with ' + tr(w) + ' transitions'); }
  for (let n = 0; n < 16; n++) if (H.terc4Decode(H.terc4(n)) !== n) fail('TERC4 round trip of ' + n);
  if (failed === f1) ok('TERC4: 16 distinct codes, no control token, at most 5 transitions, decode inverts encode');
}

// the round trip: random packets in the slots of blank lines (not followed by an active line)
const P = H.rasterOf(H.MACHINE_RASTER);
let seed = 12345; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed >>> 16; };
const randPkt = () => Array.from({ length: 31 }, () => rnd() & 255);
function roundTrip(opts = {}, mutate = null) {
  const lines = 334, hs = [[], [], []], sl = [];
  const w = [new Uint16Array(lines * P.HT), new Uint16Array(lines * P.HT), new Uint16Array(lines * P.HT)];
  for (let i = 0; i < lines; i++) { const s = [randPkt(), randPkt(), randPkt()]; sl.push(s); const e = H.expectedLine(P, P.VA + 3 + (i % 10), s, opts); for (let c = 0; c < 3; c++) w[c].set(e[c], i * P.HT); }
  if (mutate) mutate(w);
  const d = H.decode(w, { start: 'control' }), want = sl.flat(), bad = [];
  if (d.packets.length !== want.length) bad.push('decoded ' + d.packets.length + ' packets, sent ' + want.length);
  for (let i = 0; i < Math.min(want.length, d.packets.length); i++) { if (d.packets[i].bytes.join() !== want[i].join()) { bad.push('packet ' + i + ' differs'); break; } if (d.packets[i].synd.some((x) => x)) { bad.push('packet ' + i + ' syndrome ' + d.packets[i].synd); break; } }
  return { bad: bad.concat(d.errors), d, w };
}
{ const r = roundTrip(); if (r.bad.length) fail('round trip of 1,002 random packets: ' + r.bad.slice(0, 3).join(' | ')); else ok('1,002 random packets encoded and decoded back, syndromes 0'); }

// a whole stream: the machine raster, a strobe every 640 clocks from clock 639, samples left = n, right = 0x8000 ^ n
const NF = 2, strobes = []; for (let t = 639; t < NF * P.HT * P.VT; t += 640) { const l = Math.floor(t / P.HT); strobes.push({ f: Math.floor(l / P.VT), vc: l % P.VT, hc: t % P.HT }); }
const sampleOf = (n) => ({ l: n & 0xFFFF, r: (0x8000 ^ n) & 0xFFFF });
const stream = H.makeStream(P, strobes, NF, { vic: 0 }), words = H.streamWords(P, stream);
const dec = H.decode(words, { start: 'video' });
const sent = stream.sent.map(sampleOf);
{
  const chk = H.checkDecoded(P, dec, { vic: 0, N: 6272, CTS: 31360, nFrames: NF, expect: sent });
  if (chk.errors.length) fail('whole stream: ' + chk.errors.slice(0, 4).join(' | ')); else ok('2 frames of the machine raster: ' + dec.packets.length + ' packets, ' + chk.samples.length + ' samples in order, every check of checkDecoded passes');
  const t = stream.totals; if (t.n_ur || t.n_ov) fail('totals ' + JSON.stringify(t)); if (t.n_acr !== Math.ceil(NF * P.VT / 35)) fail('n_acr ' + t.n_acr);
  let pic = 0; for (let L = 0; L < NF * P.VT; L++) if (L % P.VT < P.VA) for (let hc = 0; hc < P.HA; hc++) if (dec.rgb[L * P.HT + hc] !== P.rgb(L % P.VT, hc) || dec.kind[L * P.HT + hc] !== 2) pic++;
  if (pic) fail('decoded picture differs from the pattern at ' + pic + ' pixels'); else ok('the decoded picture equals the pattern');
}
// the FIFO rule
{
  const at = (hc) => [{ f: 0, vc: 0, hc }], run = (s) => H.makeStream(P, s, 1).totals;
  const c = run([...[1, 2, 3, 4, 5].map((x) => ({ f: 0, vc: 0, hc: x }))]), d = run([]);
  const f2 = failed;
  const s1 = H.makeStream(P, at(P.HA + 13), 1), s0 = H.makeStream(P, at(P.HA + 12), 1);
  if (s0.lines[0].slots[0][1] !== 1) fail('a strobe at HA+12 is not in line 0 packet');
  if (s1.lines[0].slots[0][0] !== 0 || s1.totals.n_ur < 1) fail('a strobe at HA+13 was counted in the packet chosen at HA+13');
  if (s1.lines[1].slots[0][1] !== 1) fail('a strobe at HA+13 is not in the next line packet');
  if (c.n_ov !== 1 || c.n_smp !== 4) fail('five strobes before a packet: ' + JSON.stringify(c));
  if (d.n_ur !== P.VT) fail('no strobes: underruns ' + d.n_ur);
  if (failed === f2) ok('FIFO rule: a strobe at the choosing clock waits for the next packet; 5 strobes before a packet give 4 samples and 1 overflow; no strobe gives an underrun a line');
}

// planted
{
  // 1. one flipped bit in a packet (channel 1, a character of the first packet, block 2): syndrome of block 2 fails at that packet only
  const w = words.map((x) => x.slice()), p = dec.packets.find((q) => q.bytes[0] === 0x02), pos = p.start + 7, nib = H.terc4Decode(w[1][pos]);
  w[1][pos] = H.terc4(nib ^ 4);
  const d2 = H.decode(w, { start: 'video' }), badp = d2.packets.filter((q) => q.synd.some((x) => x));
  if (badp.length === 1 && badp[0].start === p.start && badp[0].synd.map((x) => x !== 0).join() === 'false,false,true,false,false') ok('planted: a flipped bit is found at that packet and block 2 only (the unit expects it)');
  else fail('planted flipped bit: not found as expected (' + badp.length + ' bad packets)');
  const chk = H.checkDecoded(P, d2, { vic: 0, N: 6272, CTS: 31360, nFrames: NF, expect: sent });
  if (!chk.errors.some((m) => /syndrome/.test(m))) fail('checkDecoded did not report the flipped bit');
  // 2. 4 and 5 swapped in the encoder's copy only
  const sw = H.TERC4_ENC.slice(); [sw[4], sw[5]] = [sw[5], sw[4]];
  const r = roundTrip({ terc4: sw });
  if (r.bad.length) ok('planted: 4 and 5 swapped in the encoder copy make the round trip fail (the unit expects it)'); else fail('planted TERC4 swap not found');
  // 3. AVI checksum off by one
  const bs = H.makeStream(P, strobes, NF, { vic: 0, badAvi: true }), bd = H.decode(H.streamWords(P, bs), { start: 'video' });
  const c3 = H.checkDecoded(P, bd, { vic: 0, N: 6272, CTS: 31360, nFrames: NF, expect: sent });
  if (c3.errors.some((m) => /AVI checksum/.test(m))) ok('planted: an AVI checksum off by one is reported (the unit expects it)'); else fail('planted AVI checksum not found');
  // 4. one strobe dropped: the sample-order check finds the gap
  const ds = strobes.slice(0, 100).concat(strobes.slice(101)), dstream = H.makeStream(P, ds, NF, { vic: 0, sampleOf: (n) => sampleOf(n < 100 ? n : n + 1) });
  const dd = H.decode(H.streamWords(P, dstream), { start: 'video' }), c4 = H.checkDecoded(P, dd, { vic: 0, N: 6272, CTS: 31360, nFrames: NF, expect: sent });
  if (c4.errors.some((m) => /sample 100 /.test(m))) ok('planted: a dropped sample is found at sample 100 (the unit expects it)'); else fail('planted dropped sample not found: ' + c4.errors.slice(0, 2));
}
console.log((failed ? 'FAILED: ' + failed : 'PASSED') + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
process.exit(failed ? 1 : 0);
