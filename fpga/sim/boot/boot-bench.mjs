// Ours (F7 part 2), MIT. The JS boot bench of F7_BRIEF.md part 2: the JS Z80 (core/z80.js, used from outside) runs out/fpga/boot/boot.bin against the port model of 2.2 at byte level and a JS SD card at byte level.
// It shares no code with the C++ card model (fpga/sim/spi/sd_card_model.h) or the RTL, and imports nothing under fpga/rtl.
// runBoot(opts) -> { ok, fail, T, handover: { T, regs }, bank2, counter, ports: [...], mem, frames, menuFrame0, keyT, ... }
// o.serial (send from the PC, fpga/SEND.md): ts_send's ports $D1-$D7 with the FIFO and the line's time, the SPI CRC and auto-read, RAM up to $FFFF; runBoot then returns { R, run(cond), serial } and the caller drives it.
// Rules the run fails on: a write to $C1 or $C3 while BUSY, a write to $8000-$FFFF or below $4000, a write to $F4 or $FF, an unknown port, an opcode fetched outside $0000-$17FF.
"use strict";
import { readFileSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { createZ80 } from '../../../core/z80.js';
import { createDecoder, answer, OP, WIRE_VERSION } from '../store/net-wire.mjs';

const FRAME_T = 58688;
const ROM_SIZE = 12288;
const romAt = (a) => (a < 0x2000 ? a : 0x2000 | (a & 0xFFF));      // ts_bootrom: $3000 mirrors $2000

// ---------------------------------------------------------------- the SD card at byte level (SPI mode)
export function makeCard(o = {}) {
  const fd = o.image ? openSync(o.image, 'r') : null; const size = o.image ? statSync(o.image).size : 0;
  const c = { ncr: o.ncr ?? 1, tokenDelay: o.tokenDelay ?? 1, busyCount: o.busyCount ?? 3, v1: !!o.v1, neverReady: !!o.neverReady, noCard: !!o.noCard,
    errSector: o.errSector ?? -1, errFrom: o.errFrom ?? null, serveNextOnce: o.serveNextOnce ?? -1, sel: false, spi: false, ready: false, acmd: false, lowClocks: 0, cmd: [], out: [], stream: false, nextSector: 0, busyLeft: -1, log: [], reads: [], firstFast: false };
  // o.patch: [[sector, offset, [bytes]]...] served in place of the image's bytes (the bench's side only; the image file is never written)
  // Writes (storage S1): kept in memory (c.written), never in the image file. Busy time: o.writeBusy (T-states, or a function of (write number, sector)),
  // measured with c.now() when the bench sets it, else in bytes exchanged. Faults: o.writeResp {n: data response byte}, o.tornWrite n, o.deadAfterWrite n.
  // CRC (CMD59): on, every command's CRC7 and every data block's CRC16 are checked (wrong data: answer $0B, nothing stored). o.noCmd59: the card refuses CMD59; o.crcIgnored: it takes CMD59 and checks no
  // data; o.deafBusy: it takes no command while it is busy. A write whose data is not complete goes on over CS high, as the real card does: it waits for the rest of its bytes.
  c.written = new Map(); c.writes = []; c.exchanges = 0; c.busyEnd = 0; c.dead = false; c.rx = null; c.crcOn = false;
  c.busyBytes = 0;
  const busy = () => (c.now ? c.busyEnd > c.now() : c.busyBytes > 0);
  const cid = Uint8Array.from(o.cid ?? [0x03, 0x53, 0x44, 0x54, 0x45, 0x53, 0x54, 0x31, 0x80, 0x12, 0x34, 0x56, 0x78, 0x01, 0x6A, 0x01]);
  const csd = Uint8Array.from(o.csd ?? (o.v1 ? [0x00, 0x26, 0x00, 0x32, 0x5F, 0x59, 0x83, 0xC8, 0x3F, 0xFF, 0x7F, 0x80, 0x0A, 0x40, 0x00, 0x01] : [0x40, 0x0E, 0x00, 0x32, 0x5B, 0x59, 0x00, 0x00, 0x1D, 0xFF, 0x7F, 0x80, 0x0A, 0x40, 0x00, 0x01]));
  const finishWrite = () => {
    const n = c.writes.length + 1, s = c.rx.sector, data = Buffer.from(c.rx.data.slice(0, 512));
    const resp = o.writeResp?.[n] ?? 0xE5;
    const sent = c.rx.data[512] * 256 + c.rx.data[513], wrong = c.crcOn && !o.crcIgnored && sent !== crc16(data);
    c.rx = null;
    if (wrong) { c.badCrc++; c.out.push(0xEB); return; }
    c.writes.push(s);
    c.out.push(resp);
    if ((resp & 0x1F) !== 0x05) return;
    if (o.tornWrite === n) { const old = sector(s); old.copy(data, 256, 256); }
    c.written.set(s, data);
    const t = typeof o.writeBusy === 'function' ? o.writeBusy(n, s) : (o.writeBusy ?? 0);
    if (c.now) c.busyEnd = c.now() + t; else c.busyBytes = t;
    if (o.deadAfterWrite === n) c.dead = true;
  };
  const sector = (n) => { if (c.written?.has(n)) return Buffer.from(c.written.get(n)); const b = Buffer.alloc(512); if (fd !== null && n * 512 < size) readSync(fd, b, 0, 512, n * 512); for (const [ps, po, pb] of (o.patch ?? [])) if (ps === n) b.set(pb, po); return b; };
  const crc16 = (b) => { let crc = 0; for (const x of b) { crc ^= x << 8; for (let i = 0; i < 8; i++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF; } return crc; };
  const crc7 = (a) => { let crc = 0; for (const x of a) for (let i = 7; i >= 0; i--) { const bit = (x >> i) & 1, top = (crc >> 6) & 1; crc = (crc << 1) & 0x7F; if (bit ^ top) crc ^= 9; } return crc; };
  const r1 = () => (c.ready ? 0 : 1);
  const respond = (...b) => { for (let i = 0; i < c.ncr; i++) c.out.push(0xFF); c.out.push(...b); };
  const pushBlock = (s) => {
    for (let i = 0; i < c.tokenDelay; i++) c.out.push(0xFF);
    const hit = c.errFrom && s === c.errFrom.sector && (c.errFrom.once ? ++c.errFrom.seen === c.errFrom.read : ++c.errFrom.seen >= c.errFrom.read);
    if (hit && !c.errFrom.change) { c.out.push(0x08); c.stream = false; return; }
    if (s === c.errSector) { c.out.push(0x08); c.stream = false; return; }
    let n = s; if (c.serveNextOnce === s) { n = s + 1; c.serveNextOnce = -1; c.planted = true; }
    const d = sector(n); if (hit) d[c.errFrom.change[0]] = c.errFrom.change[1];      // errFrom.change [offset, byte]: that read gives other data, with a CRC that fits
    c.reads.push(s); c.out.push(0xFE, ...d); const k = crc16(d); c.out.push(k >> 8, k & 255);
  };
  const exec = () => {
    const [b0, a3, a2, a1, a0, cr] = c.cmd; c.cmd = []; const idx = b0 & 63, arg = ((a3 << 24) | (a2 << 16) | (a1 << 8) | a0) >>> 0;
    const crcOk = cr === ((crc7([b0, a3, a2, a1, a0]) << 1) | 1); c.log.push({ idx: c.acmd ? 100 + idx : idx, arg });
    const wasA = c.acmd; c.acmd = false;
    if (!c.spi) { if (idx === 0 && c.lowClocks >= 74 / 8 && crcOk) { c.spi = true; c.ready = false; respond(1); } return; }
    if ((idx === 0 || idx === 8 || c.crcOn) && !crcOk) { respond(0x08 | r1()); return; }
    if (wasA && idx === 41) { if (c.neverReady) { respond(1); return; } if (c.busyLeft < 0) c.busyLeft = c.busyCount; if (c.busyLeft > 0) { c.busyLeft--; respond(1); } else { c.ready = true; respond(0); } return; }
    if (idx === 0 && busy()) c.cmd0Busy++;
    switch (idx) {
      case 0: c.ready = false; c.busyLeft = -1; c.stream = false; respond(1); break;
      case 8: if (c.v1) respond(5); else respond(1, 0, 0, (arg >> 8) & 15, arg & 255); break;
      case 55: c.acmd = true; respond(r1()); break;
      case 58: respond(r1(), c.ready ? (c.v1 ? 0x80 : 0xC0) : 0, 0xFF, 0x80, 0); break;
      case 16: respond(r1()); break;
      case 9: case 10: { if (!c.ready) { respond(4 | r1()); break; } const d = idx === 9 ? csd : cid; const k = crc16(d); respond(0); c.out.push(0xFF, 0xFE, ...d, k >> 8, k & 255); break; }
      case 13: respond(r1(), o.status ?? 0); break;
      case 59: if (o.noCmd59) { respond(4 | r1()); break; } c.crcOn = !!(arg & 1); respond(r1()); break;
      case 24: { if (!c.ready) { respond(4 | r1()); break; } if (o.refuseCmd24) { respond(o.refuseCmd24); break; } respond(0); c.rx = { sector: c.v1 ? arg >>> 9 : arg, data: null }; break; }
      case 17: case 18: { if (!c.ready) { respond(4 | r1()); break; } const s = c.v1 ? arg >>> 9 : arg; respond(0); pushBlock(s); c.stream = idx === 18 && s !== c.errSector; c.nextSector = s + 1; break; }
      case 12: c.out = [0xFF, 0]; c.stream = false; break;
      default: respond(4 | r1());
    }
  };
  c.badCrc = 0; c.cmd0Busy = 0;      // CMD0 while a write is being programmed: what a start-up must never send
  c.select = (v) => { if (v !== c.sel) { c.cmd = []; c.out = []; c.stream = false; } c.sel = v; };      // a transfer cut off by CS is dropped; a write in progress goes on
  // the card loses power (pulled out, or swapped): it is idle again when it comes back
  c.powerCycle = () => { c.spi = false; c.ready = false; c.acmd = false; c.lowClocks = 0; c.busyLeft = -1; c.busyEnd = 0; c.busyBytes = 0; c.cmd = []; c.out = []; c.stream = false; c.rx = null; c.dead = false; c.crcOn = false; };
  c.exchange = (b) => {
    c.exchanges++;
    if (c.noCard || c.dead) return 0xFF;
    if (!c.sel) { if (b === 0xFF) c.lowClocks++; return 0xFF; }
    let ret = 0xFF;
    if (c.rx && !c.out.length) {                       // CMD24: the token, 512 bytes, 2 of CRC
      if (c.rx.data) { c.rx.data.push(b); if (c.rx.data.length === 514) finishWrite(); }
      else if (b === 0xFE) c.rx.data = [];
      return 0xFF;
    }
    if (c.out.length) ret = c.out.shift(); else if (busy()) { ret = 0x00; if (!c.now) c.busyBytes--; } else if (c.stream) { pushBlock(c.nextSector++); ret = c.out.shift(); }
    if (o.deafBusy && ret === 0x00 && busy()) return ret;
    if (c.cmd.length === 0) { if ((b & 0xC0) === 0x40) c.cmd.push(b); } else c.cmd.push(b);
    if (c.cmd.length === 6) exec();
    return ret;
  };
  return c;
}

// ---------------------------------------------------------------- keys
const ROWS = [['CS', 'Z', 'X', 'C', 'V'], ['A', 'S', 'D', 'F', 'G'], ['Q', 'W', 'E', 'R', 'T'], ['1', '2', '3', '4', '5'], ['0', '9', '8', '7', '6'], ['P', 'O', 'I', 'U', 'Y'], ['ENTER', 'L', 'K', 'J', 'H'], ['SPACE', 'SYM', 'M', 'N', 'B']];
const keyBits = (down, high) => { let v = 0xFF; for (let r = 0; r < 8; r++) if (!((high >> r) & 1)) for (let k = 0; k < 5; k++) if (down.has(ROWS[r][k])) v &= ~(1 << k); return v; };

// ---------------------------------------------------------------- the run
// opts: boot (path to boot.bin), card (makeCard options, or null for no card), keys [[fromFrame, toFrame|null, ['5']]...] (frames from the menu's first display; -1 = from reset), menuAsked, fit1, fit2,
//       maxFrames (from the menu's first display; or whole-run T limit maxT), stopAtHandover (default true), plantDropCF (drop the nth $CF write), bootSize (default 12288),
//       tapeIn (the length of a tape already in memory: $C7 bit 1; R.tape, R.tapeLen and R.tapeWrites are what the program wrote to tape space, RS),
//       kept (the name ts_romctl keeps of the loaded tape or cartridge; R.kept at the end),
//       cartOn, cartWr (the flags of a cartridge already in memory: $C7 bit 2; R.cartOn, R.cartWr are what they are at the end, its bytes are in R.bank2 from page 236, F-223),
//       net (ts_net's boot ports $E3 and $E5: undefined, a machine without them; 'silent', nothing wired; { on: 0 | 1, wait: T-states before the answer (0) }, a helper that answers HELLO; R.netAsked counts its questions),
//       rom ('bram', the default: fit2 has bit 7, the block RAM ROM is there; 'card': the card build, no block ROM)
export function runBoot(o) {
  const rom = readFileSync(o.boot ?? 'out/fpga/boot/boot.bin'); const romSize = o.bootSize ?? ROM_SIZE;
  const mem = new Uint8Array(65536); let card = o.cardObj ?? (o.card ? makeCard(o.card) : makeCard({ noCard: true })), late = o.lateCard ?? null;       // lateCard {frame, card}: a card put into the slot at that frame of the menu; cardObj: a card from an earlier run (a reset)
  const R = { ok: true, fail: [], ports: [], cf: 0, tape: new Uint8Array(1 << 20), tapeLen: o.tapeIn ?? 0, tapeWrites: 0, cartOn: o.cartOn ?? 0, cartWr: o.cartWr ?? 0, kept: o.kept ?? ' '.repeat(8), counter: { len: 0, sum: 0 }, bank2: new Uint8Array(1 << 21), wa: 0, map: 0, stor: false, banks: 0, name: '', handover: null, T: 0, frames: 0, menuFrame0: null, menuT0: null, mem, card, maxBusyGap: 0 };
  const fit2 = (o.fit2 ?? 0) | (o.rom === 'card' ? 0 : 0x80); let f4 = 0, ff = 0, T = 0, busyUntil = 0, fast = false, rx = 0xFF, csSel = false, lastC3 = 0, nextInt = FRAME_T, frameN = 0, wa = 0, name = [], done = false, planted = false;
  const down = new Set();
  // ---- the helper board on ts_net's two boot ports
  const NET = o.net ? { fifo: [], at: 0, decode: createDecoder() } : null;
  R.netAsked = 0; R.netBytes = 0;
  // ---- ts_send: the PC's bytes arrive at their times; the board's bytes leave at the line's speed
  const SER = o.serial ? { rx: [], fifo: [], tx: [], pend: false, lost: false, div: 245, pcDiv: 245, txBusy: 0, crc: 0xFFFFFFFF, ci: 0, lineFree: 0, latency: 3528, got: 0, noFast: !!o.serial.noFast, corrupt: o.serial.corrupt ?? null, dropTx: o.serial.dropTx ?? null, sent: 0, replies: 0, keys: new Set() } : null;
  const byteT = (div) => (10 * div) / 8;                                // T-states at 3.528 MHz: the line's clock is 28.224 MHz
  const good = (a, b) => Math.abs(a - b) / b < 0.04 && !(SER.noFast && a < 200);
  const serPump = () => { while (SER.rx.length && SER.rx[0].at <= T) { const e = SER.rx.shift(); if (SER.fifo.length >= 2048) SER.lost = true; else SER.fifo.push(good(e.div, SER.div) ? e.b : 0xA7); } };
  const serPop = () => { if (SER && SER.pend) { SER.fifo.shift(); SER.pend = false; } };
  const crcStep = (b) => { let c = SER.crc ^ b; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; SER.crc = c >>> 0; };
  const crc16b = (c, v) => { c ^= v << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; return c; };
  let spiCtl = 0, spiCrc = 0;
  const fail = (m) => { if (R.ok) R.fail.push(m + ' (T ' + T + ')'); R.ok = false; };
  const keyAt = () => {
    down.clear(); const f = R.menuFrame0 === null ? -1 : frameN - R.menuFrame0;
    for (const [a, b, ks] of (o.keys ?? [])) if (f >= a && (b === null || f < b)) for (const k of ks) down.add(k);
    if (SER) for (const k of SER.keys) down.add(k);
  };
  const bus = {
    fetch(a) { T += 4; if (SER && a >= 0x8000) return mem[a]; if (a >= romSize) fail('opcode fetched at ' + a.toString(16)); return rom[a] ?? 0xFF; },
    read(a) { T += 3; if (a < 0x4000) { if (a >= 0x2000 && (f4 & 2) && (ff & 0x80)) return R.map & 2 ? R.bank2[0x4000 + (a & 0x1FFF)] : (fail('the EXROM read before $C7 put it in bank 2'), 0xFF); return rom[romAt(a)]; } return mem[a]; },
    write(a, b) {
      T += 3;
      if (a < 0x4000 || (a >= 0x8000 && !SER)) { fail('write to ' + a.toString(16)); return; }
      mem[a] = b;
      if (a === 0x5821 && b === 0x39 && R.menuFrame0 === null) { R.menuFrame0 = frameN; R.menuT0 = T; }
    },
    idle(a, n) { T += n; },
    ack() { T += 7; return 0xFF; },
    in(p) {
      T += 4; const lo = p & 255;
      if (SER) {
        serPop(); serPump();
        if (lo === 0xD1) { if (!SER.fifo.length) return 0; SER.pend = true; crcStep(SER.fifo[0]); return SER.fifo[0]; }
        if (lo === 0xD3) return (SER.fifo.length ? 1 : 0) | (T < SER.txBusy ? 2 : 0) | (SER.lost ? 4 : 0);
        if (lo === 0xD5) { const v = (~SER.crc >>> (8 * SER.ci)) & 255; SER.ci = (SER.ci + 1) & 3; return v; }
        if (lo === 0xC1) { if (T < busyUntil) T = busyUntil; const v = rx; if (spiCtl & 8) { rx = card.exchange(0xFF); busyUntil = T + (fast ? 4 : 72); } return v; }
      }
      if (NET && lo === 0xE5) return NET.fifo.length && T >= NET.at ? 1 : 0;
      if (NET && lo === 0xE3) return T >= NET.at ? NET.fifo.shift() ?? 0 : 0;
      switch (lo) {
        case 0xC1: return rx;
        case 0xC3: return (T < busyUntil ? 0x80 : 0) | (fast ? 2 : 0) | (csSel ? 1 : 0);
        case 0xC5: return o.fit1 ?? 0;
        case 0xC7: return (o.menuAsked ? 1 : 0) | (R.tapeLen ? 2 : 0) | (R.cartOn ? 4 : 0);
        case 0xC9: return fit2;
        case 0xCB: return R.kept.charCodeAt(0);
        case 0xFE: keyAt(); return keyBits(down, p >> 8);
        default: if (lo & 1) return 0xFF; fail('IN from unexpected port ' + p.toString(16)); return 0xFF;
      }
    },
    out(p, b) {
      T += 4; const lo = p & 255; if (!SER) R.ports.push([lo, b, T]);
      if (SER) {
        serPop(); serPump();
        if (lo === 0xD1) { if (T >= SER.txBusy) { SER.txBusy = T + byteT(SER.div); crcStep(b); let v = good(SER.div, SER.pcDiv) ? b : 0xA7; SER.sent++; if (SER.corrupt) v = SER.corrupt.tx ? SER.corrupt.tx(SER.sent, v) : v; if (!(SER.dropTx && SER.dropTx(SER.sent))) SER.tx.push({ at: SER.txBusy + SER.latency, b: v }); } return; }
        if (lo === 0xD3) { if (b & 1) { SER.crc = 0xFFFFFFFF; SER.ci = 0; } if (b & 2) { SER.fifo.length = 0; SER.pend = false; SER.lost = false; } return; }
        if (lo === 0xD5) { SER.div = b; return; }
        if (lo === 0xD7) { crcStep(b); return; }
        if (lo === 0xC3) { if (T < busyUntil) T = busyUntil; spiCtl = b; if (b & 0x10) spiCrc = 0; }
        if (lo === 0xC1) { if (T < busyUntil) T = busyUntil; if (spiCtl & 0x20) { b = (spiCrc >> 8) ^ (spiCtl & 0x40 ? 0xFF : 0); spiCrc = (spiCrc << 8) & 0xFFFF; } else spiCrc = crc16b(spiCrc, b); }
      }
      if (NET && lo === 0xE5) { NET.fifo.length = 0; return; }
      if (NET && lo === 0xE3) {
        R.netBytes++;
        const q = NET.decode(b, T / 3528);
        if (q) { R.netAsked++; if (o.net !== 'silent' && q.op === OP.hello) { NET.fifo.push(...answer(q.seq, q.op, 0, 0, [WIRE_VERSION, o.net.on, 1])); NET.at = T + (o.net.wait ?? 0); } }
        return;
      }
      switch (lo) {
        case 0xC1: if (T < busyUntil) fail('write to $C1 while BUSY'); if (!SER) { if (spiCtl & 0x20) { b = (spiCrc >> 8) ^ (spiCtl & 0x40 ? 0xFF : 0); spiCrc = (spiCrc << 8) & 0xFFFF; } else spiCrc = crc16b(spiCrc, b); } rx = card.exchange(b); busyUntil = T + (fast ? 4 : 72); break;
        case 0xC3: if (T < busyUntil) fail('write to $C3 while BUSY'); if (!SER) { spiCtl = b; if (b & 0x10) spiCrc = 0; } csSel = !!(b & 1); fast = !!(b & 2); card.select(csSel); card.fastSeen = card.fastSeen || (fast && !card.ready); break;
        case 0xC5:
          if (b >= 0xB0 && b <= 0xB3) { const c = b & 3; R.ceil = o.plantSpd8 ? c : Math.min(c, o.top ?? 1); R.ceilWrites = (R.ceilWrites ?? 0) + 1; }      // F10: ts_romctl's ceiling, clamped to the board's top (TOP 1 on the board, F-160); the plant stores it unclamped
          else if ((b & 0xE0) === 0x40) { const bit = 1 << (b & 15); R.cartOn |= bit; R.cartWr = b & 16 ? R.cartWr | bit : R.cartWr & ~bit; }
          else if (b === 0x60) { R.cartOn = 0; R.cartWr = 0; }
          else if (b === 0x61) R.kept = String.fromCharCode(...name).padStart(8, ' ');      // the name of the loaded tape or cartridge, kept through a menu visit
          else if (b === 0x62) R.kept = R.kept.slice(1) + R.kept[0];
          else if (b === 0xC2) R.tapeLen = Math.min(wa & 0x3FFFFF, 1 << 20);      // RS: the tape player's length
          else if (b === 0xC0) { R.counter = { len: 0, sum: 0 }; R.cf = 0; }
          else if (b === 0xA5) {
            if (f4 || ff) fail('hand-over with $F4 ' + f4 + ', $FF ' + ff + ' left paged');
            const s = cpu.state;
            R.handover = { T, regs: { bc: (s.b << 8) | s.c, de: (s.d << 8) | s.e, hl: (s.h << 8) | s.l, ix: s.ix, iy: s.iy, bc_: s.bc_, de_: s.de_, hl_: s.hl_, af_: s.af_, a: s.a }, frames: frameN, mapped: R.map, bannks: R.banks };
            done = true;
          }
          break;
        case 0xC7: R.map = b & 3; R.exstd = !!(b & 4); R.stor = !!(b & 16); break;       // bit 4: the storage program is loaded
        case 0xC9: R.banks = b; break;
        case 0xCB: name.push(b); if (name.length > 8) name.shift(); R.name = String.fromCharCode(...name); break;
        case 0xCD: wa = ((wa << 8) | b) & 0xFFFFFF; break;
        case 0xCF: {
          if (wa & 0x800000) { R.tape[wa & 0xFFFFF] = b; R.tapeWrites++; wa = (wa + 1) & 0xFFFFFF; break; }      // RS: tape space, not counted
          R.cf++; if (o.plantDropCF === R.cf) { R.droppedAt = wa & 0x1FFFFF; wa++; break; }
          R.bank2[wa & 0x1FFFFF] = b; R.counter.len++; R.counter.sum = (R.counter.sum + b) & 0xFFFF; wa++; break;
        }
        case 0xFE: break;
        case 0xF4: f4 = b; break;                   // the EXROM check (both builds): paged, then restored before the hand-over (checked there)
        case 0xFF: ff = b; break;
        default: fail('OUT to unexpected port ' + p.toString(16));
      }
    },
  };
  const cpu = createZ80(bus);
  R.cpu = cpu; const maxT = o.maxT ?? 400e6;
  let stopFrame = o.maxFrames ?? Infinity;
  const go = (cond, limit) => {
  while (!done && R.ok && T < limit) {
    if (T >= nextInt) { if (cpu.irq()) { frameN++; nextInt += FRAME_T; } else nextInt = T + 8; }
    cpu.step();
    if (late && R.menuFrame0 !== null && frameN - R.menuFrame0 >= late.frame) { card = makeCard(late.card); R.card = card; late = null; }
    if (R.menuFrame0 !== null && frameN - R.menuFrame0 >= stopFrame) break;
    if (cond && cond()) break;
    if (o.until && o.until(R, T, mem, frameN)) break;
  }
  };
  if (SER) {
    // the PC's end of the line: the tool's link, its time the machine's time
    const link = {
      sleep: async (ms) => { go(null, T + ms * 3528); },
      write: async (bytes) => { let t = Math.max(T + SER.latency, SER.lineFree); for (let i = 0; i < bytes.length; i++) { t += byteT(SER.pcDiv); let b = bytes[i]; if (SER.corrupt?.rx) b = SER.corrupt.rx(++SER.got, b); SER.rx.push({ at: t, b, div: SER.pcDiv }); } SER.lineFree = t; },
      read: async (n, ms) => { const limit = T + ms * 3528; const have = () => SER.tx.length >= n && SER.tx[n - 1].at <= T; if (!have()) go(have, limit); if (!have()) return null; return Buffer.from(SER.tx.splice(0, n).map((e) => e.b)); },
      setBaud: async (b) => { SER.pcDiv = Math.round(28224000 / b); },
      drop: async () => { while (SER.tx.length && SER.tx[0].at <= T) SER.tx.shift(); },
    };
    return { R, serial: SER, link, mem, get T() { return T; }, get card() { return card; }, run: (cond, t) => go(cond, t === undefined ? maxT : T + t) };
  }
  go(null, maxT);
  R.T = T; R.frames = frameN; R.name8 = R.name; R.wa = wa;
  return R;
}

export const FRAME = FRAME_T;
