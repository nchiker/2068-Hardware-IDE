// Ours (network E1), MIT. A model of what ts_net is to do (fpga/NET_WIRE.md; the RTL is fpga/rtl/board/ts_net.v): the registers $D0-$DF as a 2068 program sees them, the ports
// the storage program (built with -DNET) sees, and the serial line to a helper at 1 Mbaud. Used by the JS bench (bench.mjs, option net).
"use strict";

export const NC = { wrote: 1, used: 2, tx: 4, look: 8, badRead: 16, badWrite: 32, report: 64 };
export const NS = { read: 1, write: 2, link: 4, err: 8, cnt8: 32, xorClr: 128 };
const REG = { stat: 0x440, err: 0x441, num: 0x442, cmd: 0x443, tx: 0x480, rx: 0x500 };
export const BYTE_T = 282;                      // one byte at 1 Mbaud, in T-states at 28.224 MHz
export const FRAME_T = 469504;                  // a 60 Hz frame there

// buf: the block RAM (the bench's). helper: { byte(value, ms) -> Uint8Array | null }. now(): the bench's T-states.
export function createNetHw({ buf, helper, now, byteT = BYTE_T }) {
  const fresh = () => ({ count: 0, state: 0, xor: 0 });
  const h = {
    handles: Array.from({ length: 4 }, fresh), sel: 0, psel: 0, ptr: 0, txn: 0, last: 0, reg: 0, cause: 0, busy: false,
    rx: [], txUntil: 0, faults: 0,
  };
  // Status ERROR and code 1 (off) until the storage program writes them: with a STORAGE.BIN without NET a command reports J.
  function blank() { buf.set([0x02, 0x01, 0, 0], REG.stat); }
  const rx = (hn, count) => REG.rx + hn * 128 + (count & 127);
  h.reset = () => { h.handles.forEach((x) => Object.assign(x, fresh())); h.sel = 0; h.txn = 0; h.cause = 0; h.busy = false; h.rx = []; blank(); };
  blank();

  // ---- the storage program's ports
  h.in = (port) => {
    const p = h.handles[h.psel];
    switch (port) {
      case 0xE3: return h.rx.length && h.rx[0].at <= now() ? h.rx.shift().v : 0;
      case 0xE5: return (h.rx.length && h.rx[0].at <= now() ? 1 : 0) | (now() < h.txUntil ? 2 : 0);
      case 0xE7: { const v = h.cause; h.cause = 0; return v; }
      case 0xE9: return h.sel;
      case 0xEB: return p.count & 255;
      case 0xED: return (p.state & 0x0F) | (p.count >> 8 ? NS.cnt8 : 0);
      case 0xEF: { const v = buf[h.ptr]; h.ptr = (h.ptr + 1) & 0x7FF; return v; }
      case 0xF1: return h.last;
      case 0xF3: return h.reg;
      case 0xF7: return h.txn;
      default: return undefined;
    }
  };
  h.out = (port, v) => {
    const p = h.handles[h.psel];
    switch (port) {
      case 0xE3: {
        if (now() < h.txUntil) h.faults++;                                   // a byte lost: the program did not wait
        h.txUntil = now() + byteT;
        const reply = helper.byte(v, Math.floor(now() / 28224));
        if (reply) reply.forEach((b, i) => h.rx.push({ v: b, at: h.txUntil + (i + 1) * byteT }));
        break;
      }
      case 0xE5: h.rx = []; break;
      case 0xE7: h.busy = !!(v & 1); break;
      case 0xE9: h.psel = v & 3; break;
      case 0xEB: p.count = (p.count & 0x100) | v; break;
      case 0xED: p.state = v & 0x0F; p.count = (p.count & 0xFF) | (v & NS.cnt8 ? 0x100 : 0); if (v & NS.xorClr) p.xor = 0; break;
      case 0xEF: buf[h.ptr] = v; h.ptr = (h.ptr + 1) & 0x7FF; break;
      case 0xF1: h.ptr = (h.ptr & 0x700) | v; break;
      case 0xF3: h.ptr = (h.ptr & 0xFF) | ((v & 7) << 8); break;
      case 0xF7: h.txn = v; break;
      default: return false;
    }
    return true;
  };

  // ---- the program's side: r = 0-15 of $Dx. read returns { v, causes }, write the causes.
  h.read = (r) => {
    const x = h.sel < 4 ? h.handles[h.sel] : null;
    const readable = x && (x.state & NS.read) && !(x.state & NS.err);
    let v = 0, causes = 0;
    if (r === 0) v = 1;
    else if (r === 1) v = buf[REG.stat];
    else if (r === 2) v = buf[REG.cmd];
    else if (r === 3) v = buf[REG.err];
    else if (r === 4) v = h.sel;
    else if (r === 5) v = readable ? (256 - x.count) & 255 : 0;
    else if (r === 6) v = readable ? (256 - x.count) >> 8 : 0;
    else if (r === 7) {
      if (readable && x.count < 256) { v = buf[rx(h.sel, x.count)]; x.count++; x.xor ^= v; if (x.count === 256) causes |= NC.used; }
      else if (x) causes |= NC.badRead;
    } else if (r === 8) { v = buf[REG.num]; causes |= NC.look; }
    else if (r === 9) v = x ? x.xor : 0;
    if (h.busy && r >= 1 && r <= 8) causes |= NC.look;
    return { v, causes };
  };
  h.write = (r, v) => {
    const x = h.sel < 4 ? h.handles[h.sel] : null;
    h.last = v;
    let causes = 0;
    if (r === 2 || r === 4 || r === 8) {
      if (r === 2) buf[REG.cmd] = v;
      if (r === 4) h.sel = v;
      h.reg = r;
      causes = NC.wrote;
    } else if (r === 7 && x) {
      if (x.state & NS.link) x.xor ^= v;
      if ((x.state & NS.write) && h.txn < 128) { buf[REG.tx + h.txn] = v; h.txn++; if (h.txn === 128 || v === 13 || h.busy) causes = NC.tx; }      // busy: the write ends a RECEIVE that waits
      else causes = NC.badWrite;
    } else if (r === 9 && x) x.xor = 0;
    return causes;
  };
  h.report = () => { h.cause |= NC.report; };
  return h;
}
