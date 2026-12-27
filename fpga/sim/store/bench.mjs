// Ours (storage S0), MIT. The JS bench (fpga/STORAGE_BRIEF.md 13 S0): the real storage program on core/z80.js, in the hidden map of section 7, against a model
// of the ports of section 9 (the bits are fpga/store/ports.inc's). It imports nothing under fpga/rtl. A visit is the hardware's: the replaced fetch is a
// JP to the entry, the program runs in the hidden map, writes EXIT and jumps to 0, where the hardware puts the replaced address.
// s.io is the 2068 program's side (section 4): read(r) and write(r, v) of $C0-$CF, with the visits the hardware would make after them.
"use strict";
import { createZ80 } from '../../../core/z80.js';
import { createNetHw, FRAME_T } from './net-hw.mjs';

export const CAUSE = { cmd: 1, used: 2, look: 8, bad: 16, reg: 32, cold: 64, fresh: 128 };
export const STATE = { open: 1, write: 2, last: 4, err: 8, fill: 16, cnt8: 32, xorClr: 128 };
export const P = { spiData: 0xC1, spiCtl: 0xC3, cause: 0xD1, byte: 0xD3, count: 0xD5, state: 0xD7, buf: 0xD9, ptrLo: 0xDB, ptrHi: 0xDD, frame: 0xDF, sel: 0xE1 };

// The SD data CRC16 (x^16 + x^12 + x^5 + 1), one byte: what ts_spi keeps of the bytes written to $C1
export function crc16Byte(crc, v) { let c = crc ^ (v << 8); for (let i = 0; i < 8; i++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; return c; }

// card: the byte-level card of fpga/sim/boot/boot-bench.mjs (select, exchange), or none. spiT: T-states a byte takes at 7.056 MHz with the CPU at 8x, where visits run (32 machine clocks, a T-state a
// clock). A read or write of $C1 while a transfer runs waits for its end, as the hardware holds the CPU (ts_spi hold).
// helper: what answers the network's serial line (net-helper.mjs); with it s.net is the network's hardware and s.netio its registers $D0-$DF (net-hw.mjs).
// ramWindow false: a bitstream without m:'s window (a write to $DF does nothing). bank0: SDRAM bank 0 (2 MB), for a bench that keeps m: over a new one.
export function createStoreBench({ prog, card = null, spiT = 32, helper = null, byteT, maxT = helper ? 2e8 : 1e6, ramWindow = true, bank0 = new Uint8Array(0x200000) } = {}) {
  const hidden = new Uint8Array(0x10000);
  hidden.set(prog, 0);
  const s = {
    hidden, buf: new Uint8Array(0x800), ptr: 0, cause: 0, flags: 0, handle: 0, sel: 0, window: 0, frames: 0,
    handles: Array.from({ length: 8 }, () => ({ count: 0, state: 0, xor: 0 })), byte: 0,
    T: 0, spiBusyUntil: 0, spiCtl: 0, crc: 0, rx: 0xFF, exited: false, ret: 0, maxVisitT: 0, visits: 0,
    pages: new Set(),                                        // every page the program has put in the window's register
  };
  if (helper) s.net = createNetHw({ buf: s.buf, helper, now: () => s.T, byteT });
  const work = new Uint8Array(0x2000);                       // $E000 with the window off: bank 3 page $FF
  const win = () => (s.window >= 8 ? bank0.subarray(s.window * 0x2000, s.window * 0x2000 + 0x2000) : work);
  s.bank0 = bank0;
  const spiStart = (b) => { s.rx = card ? card.exchange(b) : 0xFF; s.spiBusyUntil = s.T + spiT * ((s.spiCtl & 2) ? 1 : 18) / ((s.spiCtl & 4) ? 2 : 1); };
  const bus = {
    fetch(a) { s.T += 4; return hidden[a]; },
    read(a) { s.T += 3; return a >= 0xE000 ? win()[a - 0xE000] : hidden[a]; },
    write(a, v) {
      s.T += 3;
      if (a < 0x8000) throw new Error('the storage program wrote its own code at ' + a.toString(16));
      if (a >= 0xE000) win()[a - 0xE000] = v; else hidden[a] = v;
    },
    idle(a, n) { s.T += n; },
    ack() { throw new Error('an interrupt in a visit'); },
    in(port) {
      s.T += 4; const lo = port & 255, h = s.handles[s.handle];
      const n = s.net?.in(lo);
      if (n !== undefined) return n;
      switch (lo) {
        case P.spiData: { if (s.T < s.spiBusyUntil) s.T = s.spiBusyUntil; const v = s.rx; if (s.spiCtl & 8) spiStart(0xFF); return v; }
        case P.spiCtl: return (s.T < s.spiBusyUntil ? 0x80 : 0) | (s.spiCtl & 0x0F);
        case P.cause: { const v = s.cause; s.cause = 0; return v; }
        case P.byte: return s.byte;
        case P.count: return h.count & 255;
        case P.state: return (h.state & 0x1F) | ((h.count >> 8) ? STATE.cnt8 : 0);
        case P.buf: { const v = s.buf[s.ptr]; s.ptr = (s.ptr + 1) & 0x7FF; return v; }
        case P.frame: return (s.frames + (s.net ? Math.floor(s.T / FRAME_T) : 0)) & 255;     // with the network, frames pass during a visit too
        case P.sel: return s.sel;
        case 0xE5: return 0xFF;                                       // P_NSST with no ts_net: net.inc does nothing
        default: throw new Error('IN from port ' + port.toString(16) + ' in a visit');
      }
    },
    out(port, v) {
      s.T += 4; const lo = port & 255, h = s.handles[s.handle];
      if (s.net?.out(lo, v)) return;
      switch (lo) {
        case P.spiData:
          if (s.T < s.spiBusyUntil) s.T = s.spiBusyUntil;
          if (s.spiCtl & 0x20) { v = (s.crc >> 8) ^ (s.spiCtl & 0x40 ? 0xFF : 0); s.crc = (s.crc << 8) & 0xFFFF; } else s.crc = crc16Byte(s.crc, v);
          spiStart(v); break;
        case P.spiCtl: if (card && (v & 1) !== (s.spiCtl & 1)) card.select(!!(v & 1)); if (v & 0x10) s.crc = 0; s.spiCtl = v; break;
        case P.cause: s.flags = v; break;
        case P.byte: s.handle = v & 7; break;
        case P.count: h.count = (h.count & 0x100) | v; break;
        case P.state: h.state = v & 0x1F; h.count = (h.count & 0xFF) | ((v & STATE.cnt8) ? 0x100 : 0); if (v & STATE.xorClr) h.xor = 0; break;
        case P.buf: s.buf[s.ptr] = v; s.ptr = (s.ptr + 1) & 0x7FF; break;
        case P.ptrLo: s.ptr = (s.ptr & 0x700) | v; break;
        case P.ptrHi: s.ptr = (s.ptr & 0xFF) | ((v & 7) << 8); break;
        case P.frame: s.pages.add(v); if (ramWindow) s.window = v; break;
        case P.sel: s.exited = true; break;
        default: throw new Error('OUT to port ' + port.toString(16) + ' in a visit');
      }
    },
  };
  const cpu = createZ80(bus);
  s.cpu = cpu;

  // One visit on the program's registers ('regs', fields of cpu.state); regs.pc is the replaced instruction. causes: CAUSE bits added. Returns its T-states.
  s.visit = (regs, causes = 0) => {
    const st = cpu.state;
    Object.assign(st, regs);
    s.ret = st.pc; s.cause |= causes; s.exited = false; s.visits++; s.window = 0;
    st.r = (st.r & 0x80) | ((st.r + 1) & 0x7F);                  // the replaced fetch (a JP)
    st.pc = 0x0010;
    const t0 = s.T;
    for (;;) {
      if (s.T - t0 > maxT) throw new Error('the visit did not end in ' + maxT + ' T');
      if (s.exited && hidden[st.pc] === 0xC3) {                  // the return: JP with the replaced address in place of its operand
        st.r = (st.r & 0x80) | ((st.r + 1) & 0x7F); s.T += 10; st.pc = s.ret; break;
      }
      cpu.step();
    }
    s.maxVisitT = Math.max(s.maxVisitT, s.T - t0);
    Object.assign(regs, st);
    return s.T - t0;
  };
  // ---- the 2068 program's side of $C0-$CF, as ts_store.v answers it (r = 0..15). A visit follows where the hardware's trap would.
  const F = { run: 1, error: 4, media: 8, rdonly: 16, c4vis: 32, vol: 64, mram: 128 };
  const regs2068 = { pc: 0x6000, sp: 0x7F00, r: 0 };
  let cold = true;
  const after = (causes) => { if (cold && causes !== null) { causes |= CAUSE.cold; cold = false; } if (causes) s.visit(regs2068, causes); };
  const chosen = () => (s.sel < 4 ? s.handles[s.sel] : null);
  const sb = (h) => s.sel * 256 + (h.count & 255);
  s.io = {
    read(r) {
      const h = chosen(), open = h && (h.state & STATE.open), full = h && h.count >= 256;
      let v = 0, causes = 0;
      if (r === 0) v = 1;
      else if (r === 1) {
        const busy = (s.flags & F.run) || (open && (h.state & STATE.fill) && !(h.state & (STATE.err | STATE.last)) && full);
        v = (busy ? 1 : 0) | (((s.flags & F.error) || (h && (h.state & STATE.err))) ? 2 : 0) | (h && (h.state & STATE.last) ? 4 : 0) | ((s.flags & F.media) ? 8 : 0) | ((s.flags & F.rdonly) ? 16 : 0) | (open ? 32 : 0);
        if (busy) causes = CAUSE.look;
      } else if (r === 3) v = s.buf[0x401];
      else if (r === 13) v = ((s.flags & F.mram) ? 2 : 0) | ((s.flags & F.vol) ? 1 : 0);
      else if (r === 4) v = s.sel;
      else if (r === 5 || r === 6) { const n = open ? 256 - h.count : 0; v = r === 5 ? n & 255 : n >> 8; }
      else if (r === 7) {
        if (open && !(h.state & (STATE.write | STATE.err)) && !full) { v = s.buf[sb(h)]; h.count++; h.xor ^= v; if (h.count === 256) causes = CAUSE.used; }
        else causes = CAUSE.bad;
      } else if (r >= 8 && r <= 11) v = s.buf[0x40C + r - 8];
      else if (r === 12) v = h ? h.xor : 0;
      after(causes); return v;
    },
    write(r, v) {
      const h = chosen(), open = h && (h.state & STATE.open);
      let causes = 0;
      s.byte = v;                                                             // ts_store keeps the last byte written: P_BYTE
      if (r === 13) causes = CAUSE.look | CAUSE.reg;
      else if (r === 2) { if (!(s.flags & F.run) || v === 9) { s.buf[0x400] = v; causes = CAUSE.cmd; } }
      else if (r === 4) { s.sel = v; if (s.flags & F.c4vis) causes = CAUSE.reg; }
      else if (r === 7) {
        if (h && !open) { if (h.count < 256) { s.buf[sb(h)] = v; h.count++; } }
        else if (open && (h.state & STATE.write) && !(h.state & STATE.err) && h.count < 256) { s.buf[sb(h)] = v; h.count++; h.xor ^= v; if (h.count === 256) causes = CAUSE.used; }
        else causes = CAUSE.bad | CAUSE.reg;
      } else if (r >= 8 && r <= 11) s.buf[0x408 + r - 8] = v;
      else if (r === 12) { if (h) h.xor = 0; }
      after(causes);
    },
    tick() { s.frames++; },                       // a frame passes: the count moves, no visit
  };
  // ---- the same for $D0-$DF (r = 0..15). The first access after a reset or NEW is a visit, as for $Cx.
  if (s.net) {
    const visit = (causes) => {
      let storage = 0;
      if (cold) { storage = CAUSE.cold; cold = false; }
      else if (s.fresh) storage = CAUSE.fresh;
      s.fresh = false;
      s.net.cause |= causes;
      if (causes || storage) s.visit(regs2068, storage);
    };
    s.netio = {
      read(r) { const { v, causes } = s.net.read(r); visit(causes); return v; },
      write(r, v) { visit(s.net.write(r, v)); },
      report() { visit(64); },
      reset() { s.net.reset(); cold = true; },           // the button
      renew() { s.net.reset(); s.fresh = true; },        // NEW
    };
  }
  return s;
}
