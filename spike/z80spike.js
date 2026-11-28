// Spike B (throwaway): 23 opcodes of a Z80 that tells the bus about every machine cycle as it happens.
//   bus.fetch(addr, ir) 4T   bus.read(addr) 3T   bus.write(addr, v) 3T
//   bus.idle(addr, n)   nT   bus.in(port) 4T     bus.out(port, v) 4T
// The idle address matters: contention applies to internal cycles too.
"use strict";

const CF = 1, NF = 2, PF = 4, XF = 8, HF = 16, YF = 32, ZF = 64, SF = 128;

const sz = (v) => (v & (SF | YF | XF)) | (v === 0 ? ZF : 0);

export function step(r, bus) {
  const pair = (h, l) => (r[h] << 8) | r[l];
  const setPair = (h, l, v) => { r[h] = (v >> 8) & 255; r[l] = v & 255; };
  const m1 = () => {
    const op = bus.fetch(r.pc, (r.i << 8) | r.r);
    r.pc = (r.pc + 1) & 0xFFFF;
    r.r = (r.r & 0x80) | ((r.r + 1) & 0x7F);
    return op;
  };
  const imm = () => { const v = bus.read(r.pc); r.pc = (r.pc + 1) & 0xFFFF; return v; };
  const imm16 = () => { const lo = imm(); return lo | (imm() << 8); };
  const ir = () => (r.i << 8) | ((r.r & 0x80) | ((r.r - 1) & 0x7F));   // refresh address of the last M1
  const push = (v) => {
    r.sp = (r.sp - 1) & 0xFFFF; bus.write(r.sp, v >> 8);
    r.sp = (r.sp - 1) & 0xFFFF; bus.write(r.sp, v & 255);
  };
  const pop = () => {
    const lo = bus.read(r.sp); r.sp = (r.sp + 1) & 0xFFFF;
    const hi = bus.read(r.sp); r.sp = (r.sp + 1) & 0xFFFF;
    return lo | (hi << 8);
  };
  const jumpRel = (taken) => {
    const at = r.pc, d = (imm() << 24) >> 24;
    if (!taken) return;
    bus.idle(at, 5);
    r.pc = r.wz = (r.pc + d) & 0xFFFF;
  };

  const op = m1();
  const hl = pair('h', 'l');
  switch (op) {
  case 0x00: return;
  case 0x09: {                                            // ADD HL,BC
    const bc = pair('b', 'c'), sum = hl + bc;
    bus.idle(ir(), 7);
    r.wz = (hl + 1) & 0xFFFF;
    r.f = (r.f & (SF | ZF | PF)) | ((sum >> 8) & (XF | YF)) | (((hl ^ bc ^ sum) >> 8) & HF) | (sum > 0xFFFF ? CF : 0);
    setPair('h', 'l', sum);
    return;
  }
  case 0x10: bus.idle(ir(), 1); r.b = (r.b - 1) & 255; jumpRel(r.b !== 0); return;   // DJNZ
  case 0x18: jumpRel(true); return;
  case 0x20: jumpRel((r.f & ZF) === 0); return;
  case 0x34: {                                            // INC (HL)
    const v = (bus.read(hl) + 1) & 255;
    bus.idle(hl, 1);
    r.f = (r.f & CF) | sz(v) | ((v & 15) === 0 ? HF : 0) | (v === 0x80 ? PF : 0);
    bus.write(hl, v);
    return;
  }
  case 0x36: { const n = imm(); bus.write(hl, n); return; }
  case 0x3E: r.a = imm(); return;
  case 0x77: bus.write(hl, r.a); return;
  case 0x7E: r.a = bus.read(hl); return;
  case 0x80: {                                            // ADD A,B
    const a = r.a, v = r.b, s = a + v, res = s & 255;
    r.f = sz(res) | ((a ^ v ^ s) & HF) | ((~(a ^ v) & (a ^ s) & 0x80) >> 5) | (s >> 8);
    r.a = res;
    return;
  }
  case 0xC1: setPair('b', 'c', pop()); return;
  case 0xC3: r.pc = r.wz = imm16(); return;
  case 0xC5: bus.idle(ir(), 1); push(pair('b', 'c')); return;
  case 0xF5: bus.idle(ir(), 1); push((r.a << 8) | r.f); return;
  case 0xC9: r.pc = r.wz = pop(); return;
  case 0xCD: {
    const lo = imm(), at = r.pc, to = lo | (imm() << 8);
    bus.idle(at, 1); push(r.pc); r.pc = r.wz = to;
    return;
  }
  case 0xD3: {                                            // OUT (n),A
    const n = imm();
    bus.out((r.a << 8) | n, r.a);
    r.wz = (r.a << 8) | ((n + 1) & 255);
    return;
  }
  case 0xDB: {                                            // IN A,(n)
    const port = (r.a << 8) | imm();
    r.a = bus.in(port);
    r.wz = (port + 1) & 0xFFFF;
    return;
  }
  case 0xE3: {                                            // EX (SP),HL
    const lo = bus.read(r.sp), up = (r.sp + 1) & 0xFFFF, hi = bus.read(up);
    bus.idle(up, 1);
    bus.write(up, r.h); bus.write(r.sp, r.l);
    bus.idle(r.sp, 2);
    r.h = hi; r.l = lo; r.wz = (hi << 8) | lo;
    return;
  }
  case 0xCB: {
    const sub = m1();
    if (sub !== 0x46) throw new Error('not in the spike: CB ' + sub.toString(16));
    const v = bus.read(hl);                                // BIT 0,(HL): bits 3 and 5 come from MEMPTR
    bus.idle(hl, 1);
    r.f = (r.f & CF) | HF | ((r.wz >> 8) & (XF | YF)) | ((v & 1) ? 0 : ZF | PF);
    return;
  }
  case 0xDD: {
    const sub = m1();
    if (sub !== 0x7E) throw new Error('not in the spike: DD ' + sub.toString(16));
    const at = r.pc, d = (imm() << 24) >> 24;              // LD A,(IX+d)
    bus.idle(at, 5);
    r.wz = (r.ix + d) & 0xFFFF;
    r.a = bus.read(r.wz);
    return;
  }
  case 0xED: {
    const sub = m1();
    if (sub !== 0xB0) throw new Error('not in the spike: ED ' + sub.toString(16));
    const de = pair('d', 'e'), v = bus.read(hl);           // LDIR
    bus.write(de, v);
    bus.idle(de, 2);
    const bc = (pair('b', 'c') - 1) & 0xFFFF, n = (r.a + v) & 255;
    setPair('h', 'l', (hl + 1) & 0xFFFF); setPair('d', 'e', (de + 1) & 0xFFFF); setPair('b', 'c', bc);
    r.f = (r.f & (SF | ZF | CF)) | (bc ? PF : 0) | (n & XF) | ((n << 4) & YF);
    if (bc !== 0) {
      bus.idle(de, 5);
      r.pc = (r.pc - 2) & 0xFFFF;
      r.wz = (r.pc + 1) & 0xFFFF;
      r.f = (r.f & ~(XF | YF)) | ((r.pc >> 8) & (XF | YF));
    }
    return;
  }
  default: throw new Error('not in the spike: ' + op.toString(16));
  }
}
