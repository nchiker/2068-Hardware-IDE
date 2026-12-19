// Ours (F6 part 0), MIT. The JS reference for the HDMI data-island output (fpga/F6_BRIEF.md, F-52): packets, ECC by polynomial division, TERC4, the expected
// word stream of whole lines (section 4.1), the choice of each slot's packet (4.2), a decoder and the checks that read only the decode. Written from the brief and the
// HDMI 1.4 facts of its section 3; it imports nothing from fpga/rtl or fpga/sim and shares no table with the RTL. The words are the 10-bit characters of one TMDS channel,
// written as q[9:0] (the string of section 4.6 read as a binary number), one per pixel clock at the encoder-input stage (the word of hc is what the encoders put out one clock later).
"use strict";

// ---- TERC4 (HDMI 5.4.3, brief 4.6). Two typed copies: the encoder's and the decoder's, so a fault planted in one is found by the other.
const TERC4_TEXT = ['1010011100', '1001100011', '1011100100', '1011100010', '0101110001', '0100011110', '0110001110', '0100111100', '1011001100', '0100111001',
  '0110011100', '1011000110', '1010001110', '1001110001', '0101100011', '1011000011'];
export const TERC4_ENC = TERC4_TEXT.map((s) => parseInt(s, 2));
const TERC4_DEC_TEXT = ['1010011100', '1001100011', '1011100100', '1011100010', '0101110001', '0100011110', '0110001110', '0100111100', '1011001100', '0100111001',
  '0110011100', '1011000110', '1010001110', '1001110001', '0101100011', '1011000011'];
const TERC4_DEC = new Map(TERC4_DEC_TEXT.map((s, i) => [parseInt(s, 2), i]));
export const terc4 = (nibble, table = TERC4_ENC) => table[nibble & 15];
export const terc4Decode = (word) => (TERC4_DEC.has(word) ? TERC4_DEC.get(word) : -1);

// ---- DVI control tokens, guard bands, video data (DVI 1.0 TMDS algorithm; HDMI 5.2.2, 5.2.3.3)
export const CTL = [0b1101010100, 0b0010101011, 0b0101010100, 0b1010101011];       // index {c1, c0}
const CTL_IDX = new Map(CTL.map((w, i) => [w, i]));
export const GB_VIDEO = [0b1011001100, 0b0100110011, 0b1011001100];                 // video leading guard band, channels 0, 1, 2
export const GB_ISLAND = 0b0100110011;                                              // data-island guard band, channels 1 and 2 (channel 0 is TERC4 C to F)
export function tmdsData(d, cnt) {
  const bit = (v, i) => (v >> i) & 1;
  let n1d = 0; for (let i = 0; i < 8; i++) n1d += bit(d, i);
  const xnor = n1d > 4 || (n1d === 4 && bit(d, 0) === 0);
  const qm = [bit(d, 0)];
  for (let i = 1; i < 8; i++) qm.push(xnor ? 1 - (qm[i - 1] ^ bit(d, i)) : (qm[i - 1] ^ bit(d, i)));
  const qm8 = xnor ? 0 : 1;
  let n1 = 0; for (let i = 0; i < 8; i++) n1 += qm[i];
  const n0 = 8 - n1; let low = 0; for (let i = 0; i < 8; i++) low |= qm[i] << i;
  let q9, q8, lo, c;
  if (cnt === 0 || n1 === n0) { q9 = 1 - qm8; q8 = qm8; lo = qm8 ? low : (~low & 255); c = qm8 ? cnt + n1 - n0 : cnt + n0 - n1; }
  else if ((cnt > 0 && n1 > n0) || (cnt < 0 && n0 > n1)) { q9 = 1; q8 = qm8; lo = ~low & 255; c = cnt + 2 * qm8 + n0 - n1; }
  else { q9 = 0; q8 = qm8; lo = low; c = cnt - 2 * (1 - qm8) + n1 - n0; }
  return [(q9 << 9) | (q8 << 8) | lo, c];
}
export function tmdsDecodeData(q) {
  const inv = (q >> 9) & 1; let lo = q & 255; if (inv) lo = ~lo & 255;
  const q8 = (q >> 8) & 1; let d = lo & 1;
  for (let i = 1; i < 8; i++) { const a = (lo >> i) & 1, b = (lo >> (i - 1)) & 1; d |= (q8 ? a ^ b : 1 - (a ^ b)) << i; }
  return d;
}

// ---- ECC: BCH(64,56) and BCH(32,24), G(x) = x^8 + x^7 + x^6 + 1, the first data bit sent is the highest power; by long division
const G = [1, 1, 1, 0, 0, 0, 0, 0, 1];
export function bch(bits) {                                                          // the 8 parity bits in sending order (highest power first)
  const d = bits.concat([0, 0, 0, 0, 0, 0, 0, 0]);
  for (let i = 0; i < bits.length; i++) if (d[i]) for (let j = 0; j < 9; j++) d[i + j] ^= G[j];
  return d.slice(bits.length);
}
export function syndrome(block) {                                                    // a whole block (data then parity): the remainder, 0 when the block is good
  const d = block.slice();
  for (let i = 0; i < d.length - 8; i++) if (d[i]) for (let j = 0; j < 9; j++) d[i + j] ^= G[j];
  return d.slice(d.length - 8).reduce((a, b) => a * 2 + b, 0);
}
export const byteBits = (bytes) => { const o = []; for (const b of bytes) for (let i = 0; i < 8; i++) o.push((b >> i) & 1); return o; };   // bit 0 of each byte first
export const bitsByte = (bits, at) => { let v = 0; for (let i = 0; i < 8; i++) v |= bits[at + i] << i; return v; };

// ---- the packets (brief 4.3, 4.4): 31 bytes = HB0..HB2 then the four subpackets of 7 bytes
export const N_FS = 6272;
export function channelStatusBit(f, right) { return (f === 2 || f === 33 || f === (right ? 21 : 20)) ? 1 : 0; }   // bit f of the 192-bit block, brief 4.4
const parity16 = (v) => { let p = 0; for (let i = 0; i < 16; i++) p ^= (v >> i) & 1; return p; };
export function infoChecksum(bytes) { let s = 0; for (const b of bytes) s += b; return (256 - (s & 255)) & 255; }
export function packetBytes(kind, a = {}) {
  const out = new Array(31).fill(0);
  if (kind === 'null') return out;
  if (kind === 'acr') {
    out[0] = 0x01;
    for (let i = 0; i < 4; i++) { const o = 3 + 7 * i; out[o + 1] = (a.CTS >> 16) & 15; out[o + 2] = (a.CTS >> 8) & 255; out[o + 3] = a.CTS & 255; out[o + 4] = (a.N >> 16) & 15; out[o + 5] = (a.N >> 8) & 255; out[o + 6] = a.N & 255; }
    return out;
  }
  if (kind === 'audio') {                                                            // a: {samples: [{l, r}] (1 to 4), f: the frame number of the first one (0..191)}
    const k = a.samples.length; let present = 0, bb = 0;
    for (let i = 0; i < k; i++) {
      const fi = (a.f + i) % 192, s = a.samples[i], o = 3 + 7 * i;
      present |= 1 << i; if (fi === 0) bb |= 1 << i;
      const cl = channelStatusBit(fi, false), cr = channelStatusBit(fi, true);
      out[o + 1] = s.l & 255; out[o + 2] = (s.l >> 8) & 255; out[o + 4] = s.r & 255; out[o + 5] = (s.r >> 8) & 255;
      const pl = parity16(s.l) ^ cl, pr = parity16(s.r) ^ cr;
      out[o + 6] = (pr << 7) | (cr << 6) | (pl << 3) | (cl << 2);
    }
    out[0] = 0x02; out[1] = present; out[2] = bb << 4;
    return out;
  }
  if (kind === 'avi') {
    out[0] = 0x82; out[1] = 0x02; out[2] = 0x0D; out[3 + 1] = 0x02; out[3 + 2] = 0x18; out[3 + 3] = 0x80; out[3 + 4] = a.vic;
    out[3] = infoChecksum(out) ; if (a.badChecksum) out[3] = (out[3] + 1) & 255;
    return out;
  }
  if (kind === 'aif') { out[0] = 0x84; out[1] = 0x01; out[2] = 0x0A; out[3 + 1] = 0x01; out[3] = infoChecksum(out); return out; }
  throw new Error('packetBytes: unknown kind ' + kind);
}
export function packetBlocks(bytes) {                                                // the five 32- or 64-bit BCH blocks: block 4 = header, blocks 0..3 = subpackets
  const hdr = byteBits(bytes.slice(0, 3)), blocks = [];
  for (let i = 0; i < 4; i++) { const d = byteBits(bytes.slice(3 + 7 * i, 10 + 7 * i)); blocks.push(d.concat(bch(d))); }
  return { hdr: hdr.concat(bch(hdr)), sub: blocks };
}
export function packetNibbles(bytes) {                                               // per character k: [header bit, ch1 nibble, ch2 nibble]
  const b = packetBlocks(bytes), out = [];
  for (let k = 0; k < 32; k++) {
    let n1 = 0, n2 = 0;
    for (let i = 0; i < 4; i++) { n1 |= b.sub[i][2 * k] << i; n2 |= b.sub[i][2 * k + 1] << i; }
    out.push([b.hdr[k], n1, n2]);
  }
  return out;
}

// ---- the raster: HA, HF, HS, HB (front porch, sync, back porch) and the vertical ones, syncs as the doubler makes them (vsync changes at the start of a line's hsync), wire level
export function rasterOf({ HA, HF, HS, HB, VA, VF, VS, VB, hsNeg = true, vsNeg = true }, rgb = defaultRgb) {
  const HT = HA + HF + HS + HB, VT = VA + VF + VS + VB;
  const vsIn = (v) => v >= VA + VF && v < VA + VF + VS;
  return {
    HA, HT, VA, VT,
    hs: (vc, hc) => ((hc >= HA + HF && hc < HA + HF + HS) ? (hsNeg ? 0 : 1) : (hsNeg ? 1 : 0)),
    vs: (vc, hc) => { const on = (hc >= HA + HF) ? vsIn(vc) : vsIn((vc + VT - 1) % VT); return on ? (vsNeg ? 0 : 1) : (vsNeg ? 1 : 0); },
    rgb,
  };
}
export const defaultRgb = (vc, hc) => ((((hc * 7 + vc) & 255) << 16) | (((hc + vc * 5) & 255) << 8) | ((hc ^ vc) & 255));
export const MACHINE_RASTER = { HA: 640, HF: 56, HS: 96, HB: 104, VA: 480, VF: 10, VS: 2, VB: 32 };

// ---- one line of words (brief 4.1). slots = [packet, packet, packet] (31 bytes each); o.terc4 replaces the encoder's TERC4 table (a planted fault)
export function expectedLine(P, vc, slots, o = {}) {
  const { HA, HT, VA, VT } = P, table = o.terc4 || TERC4_ENC;
  const w = [new Array(HT), new Array(HT), new Array(HT)];
  const nact = vc < VA - 1 || vc === VT - 1;
  const nib = slots.map(packetNibbles);
  let cnt = [0, 0, 0];
  for (let hc = 0; hc < HT; hc++) {
    const hs = P.hs(vc, hc), vs = P.vs(vc, hc), c0 = CTL[(vs << 1) | hs];
    let a, b, c;
    if (hc < HA) {
      if (vc < VA) {
        const px = P.rgb(vc, hc), ch = [px & 255, (px >> 8) & 255, (px >> 16) & 255];     // blue, green, red
        const t = [0, 1, 2].map((i) => tmdsData(ch[i], cnt[i])); cnt = t.map((x) => x[1]);
        a = t[0][0]; b = t[1][0]; c = t[2][0];
      } else { a = c0; b = CTL[0]; c = CTL[0]; cnt = [0, 0, 0]; }
    } else if (hc < HA + 4) { a = c0; b = CTL[0]; c = CTL[0]; }
    else if (hc < HA + 12) { a = c0; b = CTL[1]; c = CTL[1]; }
    else if (hc < HA + 14 || (hc >= HA + 110 && hc < HA + 112)) { a = terc4(12 | (vs << 1) | hs, table); b = GB_ISLAND; c = GB_ISLAND; }
    else if (hc < HA + 110) {
      const s = (hc - HA - 14) >> 5, k = (hc - HA - 14) & 31, [hb, n1, n2] = nib[s][k];
      const d3 = (s === 0 && k === 0) ? 0 : 1;
      a = terc4((d3 << 3) | (hb << 2) | (vs << 1) | hs, table); b = terc4(n1, table); c = terc4(n2, table);
    }
    else if (hc < HT - 10 || !nact) { a = c0; b = CTL[0]; c = CTL[0]; }
    else if (hc < HT - 2) { a = c0; b = CTL[1]; c = CTL[0]; }
    else { a = GB_VIDEO[0]; b = GB_VIDEO[1]; c = GB_VIDEO[2]; }
    w[0][hc] = a; w[1][hc] = b; w[2][hc] = c;
  }
  return w;
}

// ---- which packet each slot carries (brief 4.2), from the list of strobes. strobes: [{f, vc, hc}] in time order (the clock each smp_stb was high, in the counters of the
// encoder-input stage); a strobe at clock t counts for packets chosen at t+1 or later. The packet of slot s is chosen at hc = HA + 13 + 32 s. FIFO of 4; a strobe that
// finds it full (the count before that clock's own pop) is dropped and counted in ov.
export function makeStream(P, strobes, nFrames, o = {}) {
  const { HA, HT, VA, VT } = P, N = o.N ?? N_FS, CTS = o.CTS ?? 31360, vic = o.vic ?? 0;
  const sampleOf = o.sampleOf || ((n) => (strobes[n].l !== undefined ? { l: strobes[n].l, r: strobes[n].r } : { l: n & 0xFFFF, r: (0x8000 ^ n) & 0xFFFF }));
  const at = (f, vc, hc) => (f * VT + vc) * HT + hc;
  const st = strobes.map((s, n) => ({ t: at(s.f, s.vc, s.hc), n }));
  let si = 0; const fifo = []; let fr = 0, nsmp = 0, nacr = 0, ur = 0, ov = 0; const lines = [], sent = [];
  const acrP = packetBytes('acr', { N, CTS }), aviP = packetBytes('avi', { vic, badChecksum: o.badAvi }), aifP = packetBytes('aif');
  for (let f = 0; f < nFrames; f++) for (let vc = 0; vc < VT; vc++) {
    const L = f * VT + vc, slots = [];
    const tc = at(f, vc, HA + 13);
    while (si < st.length && st[si].t < tc) { if (fifo.length < 4) fifo.push(st[si]); else ov++; si++; }
    const k = Math.min(fifo.length, 4), had = fifo.length;
    if (k === 0) { ur++; slots.push(packetBytes('null')); }
    else {
      const taken = fifo.splice(0, k); taken.forEach((x) => sent.push(x.n));
      slots.push(packetBytes('audio', { samples: taken.map((x) => sampleOf(x.n)), f: fr })); fr = (fr + k) % 192; nsmp += k;
    }
    while (si < st.length && st[si].t === tc) { if (had >= 4) ov++; else fifo.push(st[si]); si++; }
    if (L % 35 === 0) { slots.push(acrP); nacr++; } else slots.push(packetBytes('null'));
    slots.push(vc === VA ? aviP : vc === VA + 1 ? aifP : packetBytes('null'));
    lines.push({ L, f, vc, slots });
  }
  return { lines, totals: { n_smp: nsmp, n_acr: nacr, n_ur: ur, n_ov: ov }, sent, N, CTS, vic };
}
export function streamWords(P, stream, o = {}) {                                   // all lines as three Uint16Arrays
  const n = stream.lines.length * P.HT, w = [new Uint16Array(n), new Uint16Array(n), new Uint16Array(n)];
  for (const ln of stream.lines) { const e = expectedLine(P, ln.vc, ln.slots, o); for (let c = 0; c < 3; c++) w[c].set(e[c], ln.L * P.HT); }
  return w;
}

// ---- the decoder: a state machine driven by the 8-character preamble. A word is never sorted on its own (TERC4 0x8 equals the video guard word on channels 0 and 2, and the island guard
// word equals the video guard word on channel 1): what a non-control character means is what the preamble before it announced.
// kind per character: 0 control, 1 video guard, 2 video data, 3 island guard, 4 island data. opts.start: 'video' when the stream begins inside a video data period.
export function decode(w, opts = {}) {
  const n = w[0].length, kind = new Uint8Array(n), rgb = new Uint32Array(n);
  const periods = [], packets = [], errors = [];
  const err = (i, m) => { if (errors.length < 50) errors.push('char ' + i + ': ' + m); };
  const isCtl = (i) => CTL_IDX.has(w[0][i]) && CTL_IDX.has(w[1][i]) && CTL_IDX.has(w[2][i]);
  const anyCtl = (i) => CTL_IDX.has(w[0][i]) || CTL_IDX.has(w[1][i]) || CTL_IDX.has(w[2][i]);
  const guardIsland = (i) => w[1][i] === GB_ISLAND && w[2][i] === GB_ISLAND && terc4Decode(w[0][i]) >= 12;
  const guardVideo = (i) => w[0][i] === GB_VIDEO[0] && w[1][i] === GB_VIDEO[1] && w[2][i] === GB_VIDEO[2];
  let i = 0, ps = 0;
  const videoRun = (from) => { let j = from; while (j < n && !anyCtl(j)) { kind[j] = 2; rgb[j] = (tmdsDecodeData(w[2][j]) << 16) | (tmdsDecodeData(w[1][j]) << 8) | tmdsDecodeData(w[0][j]); j++; } return j; };
  if (opts.start === 'video') { i = videoRun(0); periods.push({ kind: 'video', start: 0, len: i }); }
  ps = i;
  while (i < n) {
    // control period: runs of control tokens; the preamble is the last 8 characters before a guard band
    let ir = 0, vr = 0;
    const idx = (c, j) => CTL_IDX.get(w[c][j]);
    while (i < n && isCtl(i)) { const c1 = idx(1, i), c2 = idx(2, i); ir = (c1 === 1 && c2 === 1) ? ir + 1 : 0; vr = (c1 === 1 && c2 === 0) ? vr + 1 : 0; i++; }
    const pre = ir > 0 ? 'island' : vr > 0 ? 'video' : 'none', preLen = Math.max(ir, vr);
    const per = { kind: 'control', start: ps, len: i - ps, pre, preLen };
    periods.push(per);
    for (let j = ps; j < i - preLen; j++) if (idx(1, j) !== 0 || idx(2, j) !== 0) { err(j, 'channel 1 or 2 control token outside a preamble'); break; }
    if (i >= n) break;
    if (pre === 'none') { err(i, 'a data character with no preamble before it'); break; }
    if (preLen !== 8) err(i, 'preamble of ' + preLen + ' characters');
    if (pre === 'island') {
      if (!(guardIsland(i) && guardIsland(i + 1))) { err(i, 'no island leading guard band after the preamble'); break; }
      kind[i] = 3; kind[i + 1] = 3; const is = i; i += 2; let np = 0; const d3 = [];
      for (;;) {
        if (i + 2 <= n && guardIsland(i) && guardIsland(i + 1)) { kind[i] = 3; kind[i + 1] = 3; i += 2; break; }
        if (i + 32 > n) { err(i, 'island cut short'); i = n; break; }
        const hb = [], bl = [[], [], [], []], bad = [];
        for (let k = 0; k < 32; k++) {
          const a = terc4Decode(w[0][i + k]), b = terc4Decode(w[1][i + k]), c = terc4Decode(w[2][i + k]);
          if (a < 0 || b < 0 || c < 0) { bad.push(k); continue; }
          kind[i + k] = 4; hb.push((a >> 2) & 1); d3.push((a >> 3) & 1);
          for (let q = 0; q < 4; q++) { bl[q].push((b >> q) & 1); bl[q].push((c >> q) & 1); }
        }
        if (bad.length) { err(i, 'not a TERC4 word at character ' + bad[0] + ' of a packet'); i += 32; continue; }
        const bytes = [bitsByte(hb, 0), bitsByte(hb, 8), bitsByte(hb, 16)];
        for (let q = 0; q < 4; q++) for (let by = 0; by < 7; by++) bytes.push(bitsByte(bl[q], 8 * by));
        packets.push({ start: i, bytes, synd: [syndrome(bl[0]), syndrome(bl[1]), syndrome(bl[2]), syndrome(bl[3]), syndrome(hb)], d3: d3.slice(-32), island: periods.length });
        np++; i += 32;
      }
      periods.push({ kind: 'island', start: is, len: i - is, packets: np });
    } else {
      if (!(guardVideo(i) && guardVideo(i + 1))) { err(i, 'no video leading guard band after the preamble'); break; }
      kind[i] = 1; kind[i + 1] = 1; const vs = i; i = videoRun(i + 2);
      periods.push({ kind: 'video', start: vs, len: i - vs - 2 });
    }
    ps = i;
  }
  return { kind, rgb, periods, packets, errors };
}

// ---- checks that read the decode alone (brief part 1 item 2). P the raster, o: {vic, N, CTS, nFrames, expect: [{l, r}] the samples sent in order (a prefix may still be in the FIFO), start}
export function checkDecoded(P, dec, o) {
  const e = [], { HA, HT, VA, VT } = P, nFrames = o.nFrames, nL = nFrames * VT, p0 = o.pos0 || 0;       // pos0: the stream starts p0 characters after a frame's first character (a load at hc 4)
  for (const m of dec.errors) e.push(m);
  const ctl = dec.periods.filter((p) => p.kind === 'control');
  for (const p of ctl) if (p.len < 12 && p.start > 0) { e.push('control period of ' + p.len + ' characters at char ' + p.start); break; }
  const ecp = new Uint8Array(nL);
  for (const p of ctl) if (p.len >= 32) for (let L = Math.floor((p.start + p0) / HT); L <= Math.floor((p.start + p0 + p.len - 1) / HT) && L < nL; L++) ecp[L] = 1;
  if (o.ecpAny) {                                                                                  // HDMI 5.2.1.2: one every 50 ms, not one a line (mode 3's 138-character blanking has 26 after the island, its blank lines one each)
    const fr = new Uint8Array(nFrames), lines = []; let last = -1;
    for (let L = 0; L < nL; L++) if (ecp[L]) { fr[Math.floor(L / VT)] = 1; lines.push(L); }
    const miss = fr.indexOf(0); if (miss >= 0) e.push('frame ' + miss + ' has no extended control period (one every 50 ms is the rule, one a frame is asked)');
    for (const L of lines) { if (last >= 0 && (L - last) * HT / (o.pixelHz || 28224000) > 0.05) { e.push('extended control periods ' + (L - last) + ' lines apart at line ' + L + ' (over 50 ms)'); break; } last = L; }
  }
  else for (let L = 0; L < nL; L++) if (!ecp[L]) { e.push('line ' + L + ' has no extended control period'); break; }
  for (const p of dec.periods.filter((q) => q.kind === 'island')) if (p.packets !== 3) { e.push('island at char ' + p.start + ' with ' + p.packets + ' packets'); break; }
  for (const p of dec.packets) if (p.synd.some((s) => s !== 0)) { e.push('syndrome ' + p.synd.map((s) => s.toString(16)) + ' at char ' + p.start + ' (line ' + Math.floor(p.start / HT) + ')'); break; }
  for (const p of dec.packets) { const s = Math.floor(((p.start + p0) - Math.floor((p.start + p0) / HT) * HT - HA - 14) / 32); if (p.d3.some((d, k) => d !== ((s === 0 && k === 0) ? 0 : 1))) { e.push('D3 wrong in the packet at char ' + p.start); break; } }
  const lineOf = (p) => Math.floor((p.start + p0) / HT);
  const avi = dec.packets.filter((p) => p.bytes[0] === 0x82), aif = dec.packets.filter((p) => p.bytes[0] === 0x84), acr = dec.packets.filter((p) => p.bytes[0] === 0x01);
  if (avi.length !== nFrames) e.push('AVI packets: ' + avi.length + ' for ' + nFrames + ' frames');
  avi.forEach((p) => { if (lineOf(p) % VT !== VA) e.push('AVI on line ' + lineOf(p) % VT); if (p.bytes.slice(0, 3).concat(p.bytes.slice(3, 31)).reduce((a, b) => a + b, 0) % 256 !== 0) e.push('AVI checksum'); if (p.bytes[3 + 4] !== o.vic) e.push('AVI VIC ' + p.bytes[7]); });
  if (aif.length !== nFrames) e.push('Audio InfoFrame packets: ' + aif.length + ' for ' + nFrames + ' frames');
  aif.forEach((p) => { if (lineOf(p) % VT !== VA + 1) e.push('Audio InfoFrame on line ' + lineOf(p) % VT); if (p.bytes.reduce((a, b) => a + b, 0) % 256 !== 0) e.push('Audio InfoFrame checksum'); });
  const acr0 = o.acr0 || 0, wantAcr = Math.ceil((nL - acr0) / 35);               // acr0: the line of the first ACR packet in a slice that does not start at a cadence of 35 lines (mode 5's frame is 524 lines)
  if (acr.length !== wantAcr) e.push('ACR packets: ' + acr.length + ' for ' + nL + ' lines (want ' + wantAcr + ')');
  acr.forEach((p, j) => {
    if (lineOf(p) !== acr0 + 35 * j) e.push('ACR ' + j + ' on line ' + lineOf(p));
    for (let q = 0; q < 4; q++) { const b = p.bytes.slice(3 + 7 * q, 10 + 7 * q), cts = (b[1] << 16) | (b[2] << 8) | b[3], nn = (b[4] << 16) | (b[5] << 8) | b[6]; if (b[0] || cts !== o.CTS || nn !== o.N) e.push('ACR subpacket ' + q + ' of packet ' + j + ' is not N ' + o.N + ' CTS ' + o.CTS); }
  });
  // the samples
  let j = o.smp0 || 0; const got = [];                                                            // smp0: the number of samples sent before this stream began (a slice of a longer one)
  for (const p of dec.packets.filter((q) => q.bytes[0] === 0x02)) {
    const present = p.bytes[1] & 15, bb = p.bytes[2] >> 4;
    if ((p.bytes[1] >> 4) !== 0 || (p.bytes[2] & 15) !== 0) e.push('audio packet header reserved bits set at char ' + p.start);
    let seen = false;
    for (let i = 0; i < 4; i++) {
      const b = p.bytes.slice(3 + 7 * i, 10 + 7 * i);
      if (!((present >> i) & 1)) { if (b.some((x) => x) || ((bb >> i) & 1)) e.push('empty subpacket not zero at char ' + p.start); seen = true; continue; }
      if (seen) e.push('present bits not contiguous at char ' + p.start);
      const fi = j % 192, l = b[1] | (b[2] << 8), r = b[4] | (b[5] << 8), cl = channelStatusBit(fi, false), cr = channelStatusBit(fi, true);
      if (b[0] || b[3]) e.push('sample bytes SB0 or SB3 not 0 at sample ' + j);
      if (((bb >> i) & 1) !== (fi === 0 ? 1 : 0)) e.push('B bit wrong at sample ' + j);
      if (((b[6] >> 2) & 1) !== cl || ((b[6] >> 6) & 1) !== cr) e.push('channel status bit wrong at sample ' + j);
      if (((b[6] >> 3) & 1) !== (parity16(l) ^ cl) || ((b[6] >> 7) & 1) !== (parity16(r) ^ cr)) e.push('parity wrong at sample ' + j);
      if ((b[6] & 0x33) !== 0) e.push('V or U bit set at sample ' + j);
      got.push({ l, r }); j++;
    }
  }
  if (o.expect) {
    if (got.length > o.expect.length) e.push('more samples decoded (' + got.length + ') than were sent (' + o.expect.length + ')');
    for (let q = 0; q < got.length && q < o.expect.length; q++) if (got[q].l !== o.expect[q].l || got[q].r !== o.expect[q].r) { e.push('sample ' + q + ' is ' + got[q].l + ',' + got[q].r + ', expected ' + o.expect[q].l + ',' + o.expect[q].r + ' (lost, repeated or changed)'); break; }
    if (o.expect.length - got.length > 4 && !o.allowShort) e.push('only ' + got.length + ' of ' + o.expect.length + ' samples reached packets');
  }
  return { errors: e, samples: got };
}
