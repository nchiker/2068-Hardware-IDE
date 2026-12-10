// The Z80 of TS2068 Hardware Lab (MIT). NMOS behaviour, including the undocumented opcodes, flag bits 3 and 5,
// MEMPTR (WZ) and Q. It keeps no clock: it tells the bus about every machine cycle as it happens, and the bus
// keeps time and adds any delays.
//
//   bus.fetch(addr, ir) -> byte   opcode fetch, 4 T (ir is the refresh address)
//   bus.read(addr) -> byte        3 T
//   bus.write(addr, byte)         3 T
//   bus.idle(addr, n)             n internal T with addr on the address bus (delays can apply to these)
//   bus.in(port) -> byte          4 T
//   bus.out(port, byte)           4 T
//   bus.ack() -> byte             interrupt acknowledge, 7 T; returns what is on the data bus
//
// Verified against test-data/z80 with tests/z80-vectors.mjs.
"use strict";

const CF = 0x01, NF = 0x02, PF = 0x04, XF = 0x08, HF = 0x10, YF = 0x20, ZF = 0x40, SF = 0x80;
const XY = XF | YF;

const SZ = new Uint8Array(256), SZP = new Uint8Array(256), EVEN = new Uint8Array(256);
for (let v = 0; v < 256; v++) {
  let bits = v;
  bits ^= bits >> 4; bits ^= bits >> 2; bits ^= bits >> 1;
  EVEN[v] = (bits & 1) ^ 1;
  SZ[v] = (v & (SF | XY)) | (v === 0 ? ZF : 0);
  SZP[v] = SZ[v] | (EVEN[v] ? PF : 0);
}

const IM_FOR_Y = [0, 0, 1, 2, 0, 0, 1, 2];

export function createZ80(bus) {
  const s = {
    a: 0, f: 0, b: 0, c: 0, d: 0, e: 0, h: 0, l: 0,
    af_: 0, bc_: 0, de_: 0, hl_: 0,
    ix: 0, iy: 0, sp: 0, pc: 0, wz: 0, i: 0, r: 0,
    iff1: 0, iff2: 0, im: 0,
    halted: 0,
    ei: 0,        // the last instruction was EI: no maskable interrupt before the next one ends
    p: 0,         // the last instruction was LD A,I or LD A,R
    q: 0,         // F as the last instruction left it if it computed flags, else 0 (SCF and CCF see this)
    prefix: 0,     // a DD or FD already fetched that applies to the next step; no interrupt until it has
  };
  let lastQ = 0;

  function reset() {
    s.pc = 0; s.i = 0; s.r = 0; s.iff1 = 0; s.iff2 = 0; s.im = 0; s.wz = 0;
    s.sp = 0xFFFF; s.a = 0xFF; s.f = 0xFF;
    s.halted = 0; s.ei = 0; s.p = 0; s.q = 0; s.prefix = 0;
  }

  // ---- small helpers -----------------------------------------------------

  const flags = (v) => { s.f = v; s.q = v; };
  const ir = () => (s.i << 8) | s.r;
  const bumpR = () => { s.r = (s.r & 0x80) | ((s.r + 1) & 0x7F); };
  // The refresh address of the M1 that has just ended (R was incremented after it went out).
  const lastIr = () => (s.i << 8) | (s.r & 0x80) | ((s.r - 1) & 0x7F);

  function m1() {
    const refresh = ir();
    const op = bus.fetch(s.pc, refresh);
    s.pc = (s.pc + 1) & 0xFFFF;
    bumpR();
    return op;
  }
  function imm() {
    const v = bus.read(s.pc);
    s.pc = (s.pc + 1) & 0xFFFF;
    return v;
  }
  function imm16() {
    const lo = imm();
    return lo | (imm() << 8);
  }
  // SP is kept up to date between the two bus cycles, as the hardware does (a bus device may look at it).
  function push(v) {
    const hi = (s.sp - 1) & 0xFFFF;
    s.sp = hi; bus.write(hi, v >> 8);
    const lo = (hi - 1) & 0xFFFF;
    s.sp = lo; bus.write(lo, v & 0xFF);
  }
  function pop() {
    const at = s.sp, lo = bus.read(at), up = (at + 1) & 0xFFFF;
    s.sp = up;
    const hi = bus.read(up);
    s.sp = (up + 1) & 0xFFFF;
    return lo | (hi << 8);
  }
  function read16(addr) {
    const lo = bus.read(addr);
    return lo | (bus.read((addr + 1) & 0xFFFF) << 8);
  }
  function write16(addr, v) {
    bus.write(addr, v & 0xFF);
    bus.write((addr + 1) & 0xFFFF, v >> 8);
  }

  const bc = () => (s.b << 8) | s.c;
  const de = () => (s.d << 8) | s.e;
  const hl = () => (s.h << 8) | s.l;
  const setBC = (v) => { s.b = (v >> 8) & 0xFF; s.c = v & 0xFF; };
  const setDE = (v) => { s.d = (v >> 8) & 0xFF; s.e = v & 0xFF; };
  const setHL = (v) => { s.h = (v >> 8) & 0xFF; s.l = v & 0xFF; };

  // 8-bit register by opcode field (6 is memory and is handled by the caller). With a DD or FD prefix
  // (x is 'ix' or 'iy'), H and L mean the halves of that register.
  function get8(n, x) {
    switch (n) {
    case 0: return s.b;
    case 1: return s.c;
    case 2: return s.d;
    case 3: return s.e;
    case 4: return x === null ? s.h : s[x] >> 8;
    case 5: return x === null ? s.l : s[x] & 0xFF;
    default: return s.a;
    }
  }
  function set8(n, v, x) {
    switch (n) {
    case 0: s.b = v; break;
    case 1: s.c = v; break;
    case 2: s.d = v; break;
    case 3: s.e = v; break;
    case 4: if (x === null) s.h = v; else s[x] = (s[x] & 0x00FF) | (v << 8); break;
    case 5: if (x === null) s.l = v; else s[x] = (s[x] & 0xFF00) | v; break;
    default: s.a = v;
    }
  }
  // Register pairs: BC DE HL/IX/IY SP.
  const getRP = (p, x) => (p === 0 ? bc() : p === 1 ? de() : p === 2 ? (x === null ? hl() : s[x]) : s.sp);
  function setRP(p, v, x) {
    v &= 0xFFFF;
    if (p === 0) setBC(v);
    else if (p === 1) setDE(v);
    else if (p === 3) s.sp = v;
    else if (x === null) setHL(v);
    else s[x] = v;
  }

  // The address of (HL), or of (IX+d) / (IY+d) with its displacement byte and 5 internal T.
  function operandAddress(x) {
    if (x === null) return hl();
    const at = s.pc, d = (imm() << 24) >> 24;
    bus.idle(at, 5);
    s.wz = (s[x] + d) & 0xFFFF;
    return s.wz;
  }

  function condition(y) {
    const bit = y < 2 ? ZF : y < 4 ? CF : y < 6 ? PF : SF;
    return ((s.f & bit) !== 0) === ((y & 1) === 1);
  }

  function relative(taken) {
    const at = s.pc, d = (imm() << 24) >> 24;
    if (!taken) return;
    bus.idle(at, 5);
    s.pc = s.wz = (s.pc + d) & 0xFFFF;
  }

  // ---- arithmetic ----------------------------------------------------------

  function alu(op, v) {
    const a = s.a;
    let r;
    switch (op) {
    case 0: case 1:                                               // ADD, ADC
      r = a + v + (op === 1 ? s.f & CF : 0);
      s.a = r & 0xFF;
      flags(SZ[s.a] | ((a ^ v ^ r) & HF) | (((a ^ v ^ 0x80) & (a ^ r) & 0x80) >> 5) | (r >> 8));
      break;
    case 2: case 3: case 7: {                                     // SUB, SBC, CP
      r = a - v - (op === 3 ? s.f & CF : 0);
      const res = r & 0xFF;
      let f = SZ[res] | NF | ((a ^ v ^ r) & HF) | (((a ^ v) & (a ^ r) & 0x80) >> 5) | ((r >> 8) & CF);
      if (op === 7) f = (f & ~XY) | (v & XY);                     // CP shows bits 3 and 5 of the operand
      else s.a = res;
      flags(f);
      break;
    }
    case 4: s.a = a & v; flags(SZP[s.a] | HF); break;
    case 5: s.a = a ^ v; flags(SZP[s.a]); break;
    default: s.a = a | v; flags(SZP[s.a]);
    }
  }

  function inc8(v) {
    const r = (v + 1) & 0xFF;
    flags((s.f & CF) | SZ[r] | ((r & 0x0F) === 0 ? HF : 0) | (r === 0x80 ? PF : 0));
    return r;
  }
  function dec8(v) {
    const r = (v - 1) & 0xFF;
    flags((s.f & CF) | NF | SZ[r] | ((r & 0x0F) === 0x0F ? HF : 0) | (r === 0x7F ? PF : 0));
    return r;
  }

  function add16(a, b) {
    const r = a + b;
    s.wz = (a + 1) & 0xFFFF;
    flags((s.f & (SF | ZF | PF)) | ((r >> 8) & XY) | (((a ^ b ^ r) >> 8) & HF) | (r >> 16));
    return r & 0xFFFF;
  }
  function adcSbc16(v, subtract) {
    const a = hl(), carry = s.f & CF;
    const r = subtract ? a - v - carry : a + v + carry;
    const res = r & 0xFFFF;
    const overflow = (subtract ? (a ^ v) & (a ^ r) : (a ^ v ^ 0x8000) & (a ^ r)) & 0x8000;
    s.wz = (a + 1) & 0xFFFF;
    flags(((res >> 8) & (SF | XY)) | (res === 0 ? ZF : 0) | (((a ^ v ^ r) >> 8) & HF) | (overflow >> 13) |
      (subtract ? NF : 0) | ((r >> 16) & CF));
    setHL(res);
  }

  // RLC RRC RL RR SLA SRA SLL SRL
  function rotate(op, v) {
    let r, c;
    switch (op) {
    case 0: c = v >> 7; r = (v << 1) | c; break;
    case 1: c = v & 1; r = (v >> 1) | (c << 7); break;
    case 2: c = v >> 7; r = (v << 1) | (s.f & CF); break;
    case 3: c = v & 1; r = (v >> 1) | ((s.f & CF) << 7); break;
    case 4: c = v >> 7; r = v << 1; break;
    case 5: c = v & 1; r = (v >> 1) | (v & 0x80); break;
    case 6: c = v >> 7; r = (v << 1) | 1; break;
    default: c = v & 1; r = v >> 1;
    }
    r &= 0xFF;
    flags(SZP[r] | c);
    return r;
  }

  function bitTest(bit, v, xySource) {
    const t = v & (1 << bit);
    flags((s.f & CF) | HF | (t === 0 ? ZF | PF : 0) | (t & SF) | (xySource & XY));
  }

  // RLCA RRCA RLA RRA DAA CPL SCF CCF
  function accumulatorOp(y) {
    const a = s.a, keep = s.f & (SF | ZF | PF);
    let c;
    switch (y) {
    case 0: c = a >> 7; s.a = ((a << 1) | c) & 0xFF; flags(keep | (s.a & XY) | c); break;
    case 1: c = a & 1; s.a = (a >> 1) | (c << 7); flags(keep | (s.a & XY) | c); break;
    case 2: c = a >> 7; s.a = ((a << 1) | (s.f & CF)) & 0xFF; flags(keep | (s.a & XY) | c); break;
    case 3: c = a & 1; s.a = (a >> 1) | ((s.f & CF) << 7); flags(keep | (s.a & XY) | c); break;
    case 4: {                                                     // DAA
      let adjust = 0;
      c = s.f & CF;
      if ((s.f & HF) !== 0 || (a & 0x0F) > 9) adjust = 6;
      if (c !== 0 || a > 0x99) { adjust |= 0x60; c = CF; }
      s.a = ((s.f & NF) !== 0 ? a - adjust : a + adjust) & 0xFF;
      flags(SZP[s.a] | (s.f & NF) | c | ((a ^ s.a) & HF));
      break;
    }
    case 5: s.a = a ^ 0xFF; flags((s.f & (SF | ZF | PF | CF)) | HF | NF | (s.a & XY)); break;
    case 6: flags(keep | CF | (((lastQ ^ s.f) | a) & XY)); break;
    default: flags(keep | ((s.f & CF) !== 0 ? HF : CF) | (((lastQ ^ s.f) | a) & XY));
    }
  }

  // ---- the main opcode table ------------------------------------------------

  function execute(op, x) {
    const y = (op >> 3) & 7, z = op & 7, p = y >> 1, q = y & 1;
    switch (op >> 6) {
    case 0: block0(y, z, p, q, x); return;
    case 1:                                                       // LD r,r' and HALT
      if (op === 0x76) { s.halted = 1; return; }
      if (z === 6) set8(y, bus.read(operandAddress(x)), null);    // LD H,(IX+d) loads the real H
      else if (y === 6) bus.write(operandAddress(x), get8(z, null));
      else set8(y, get8(z, x), x);
      return;
    case 2:                                                       // ALU A,r
      alu(y, z === 6 ? bus.read(operandAddress(x)) : get8(z, x));
      return;
    default: block3(y, z, p, q, x);
    }
  }

  function block0(y, z, p, q, x) {
    switch (z) {
    case 0:
      if (y === 0) return;                                        // NOP
      if (y === 1) {                                              // EX AF,AF'
        const af = (s.a << 8) | s.f;
        s.a = s.af_ >> 8; s.f = s.af_ & 0xFF; s.af_ = af;
        return;
      }
      if (y === 2) { bus.idle(lastIr(), 1); s.b = (s.b - 1) & 0xFF; relative(s.b !== 0); return; }
      relative(y === 3 || condition(y - 4));
      return;
    case 1:
      if (q === 0) { setRP(p, imm16(), x); return; }
      bus.idle(lastIr(), 7);
      setRP(2, add16(getRP(2, x), getRP(p, x)), x);
      return;
    case 2:
      if (p < 2) {                                                // LD (BC/DE),A and LD A,(BC/DE)
        const addr = p === 0 ? bc() : de();
        if (q === 0) { bus.write(addr, s.a); s.wz = ((addr + 1) & 0xFF) | (s.a << 8); }
        else { s.a = bus.read(addr); s.wz = (addr + 1) & 0xFFFF; }
        return;
      }
      {
        const nn = imm16();
        if (p === 2) {
          if (q === 0) write16(nn, getRP(2, x)); else setRP(2, read16(nn), x);
          s.wz = (nn + 1) & 0xFFFF;
        } else if (q === 0) {
          bus.write(nn, s.a); s.wz = ((nn + 1) & 0xFF) | (s.a << 8);
        } else {
          s.a = bus.read(nn); s.wz = (nn + 1) & 0xFFFF;
        }
      }
      return;
    case 3:                                                       // INC rp, DEC rp
      bus.idle(lastIr(), 2);
      setRP(p, getRP(p, x) + (q === 0 ? 1 : -1), x);
      return;
    case 4: case 5: {                                             // INC r, DEC r
      const change = z === 4 ? inc8 : dec8;
      if (y !== 6) { set8(y, change(get8(y, x)), x); return; }
      const addr = operandAddress(x), v = bus.read(addr);
      bus.idle(addr, 1);
      bus.write(addr, change(v));
      return;
    }
    case 6:                                                       // LD r,n
      if (y !== 6) { set8(y, imm(), x); return; }
      if (x === null) { bus.write(hl(), imm()); return; }
      {                                                           // LD (IX+d),n: only 2 internal T
        const d = (imm() << 24) >> 24, at = s.pc, n = imm();
        bus.idle(at, 2);
        s.wz = (s[x] + d) & 0xFFFF;
        bus.write(s.wz, n);
      }
      return;
    default: accumulatorOp(y);
    }
  }

  function block3(y, z, p, q, x) {
    switch (z) {
    case 0:                                                       // RET cc
      bus.idle(lastIr(), 1);
      if (condition(y)) s.pc = s.wz = pop();
      return;
    case 1:
      if (q === 0) {                                              // POP
        const v = pop();
        if (p === 3) { s.a = v >> 8; s.f = v & 0xFF; } else setRP(p, v, x);
        return;
      }
      if (p === 0) { s.pc = s.wz = pop(); return; }               // RET
      if (p === 1) {                                              // EXX
        const b = bc(), d = de(), h = hl();
        setBC(s.bc_); setDE(s.de_); setHL(s.hl_);
        s.bc_ = b; s.de_ = d; s.hl_ = h;
        return;
      }
      if (p === 2) { s.pc = getRP(2, x); return; }                // JP (HL)
      bus.idle(lastIr(), 2); s.sp = getRP(2, x);                  // LD SP,HL
      return;
    case 2: {                                                     // JP cc,nn
      s.wz = imm16();
      if (condition(y)) s.pc = s.wz;
      return;
    }
    case 3:
      switch (y) {
      case 0: s.pc = s.wz = imm16(); return;
      case 2: {                                                   // OUT (n),A
        const n = imm();
        bus.out((s.a << 8) | n, s.a);
        s.wz = (s.a << 8) | ((n + 1) & 0xFF);
        return;
      }
      case 3: {                                                   // IN A,(n)
        const port = (s.a << 8) | imm();
        s.a = bus.in(port);
        s.wz = (port + 1) & 0xFFFF;
        return;
      }
      case 4: {                                                   // EX (SP),HL
        const lo = bus.read(s.sp), up = (s.sp + 1) & 0xFFFF, hi = bus.read(up);
        bus.idle(up, 1);
        const old = getRP(2, x);
        bus.write(up, old >> 8);
        bus.write(s.sp, old & 0xFF);
        bus.idle(s.sp, 2);
        s.wz = lo | (hi << 8);
        setRP(2, s.wz, x);
        return;
      }
      case 5: {                                                   // EX DE,HL (never IX or IY)
        const d = de();
        setDE(hl()); setHL(d);
        return;
      }
      case 6: s.iff1 = 0; s.iff2 = 0; return;                     // DI
      default: s.iff1 = 1; s.iff2 = 1; s.ei = 1; return;          // EI (CB is y = 1, taken by step)
      }
    case 4: {                                                     // CALL cc,nn
      const lo = imm(), at = s.pc;
      s.wz = lo | (imm() << 8);
      if (condition(y)) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; }
      return;
    }
    case 5:
      if (q === 0) {                                              // PUSH
        bus.idle(lastIr(), 1);
        push(p === 3 ? (s.a << 8) | s.f : getRP(p, x));
        return;
      }
      {                                                           // CALL nn (DD ED FD are taken by step)
        const lo = imm(), at = s.pc;
        s.wz = lo | (imm() << 8);
        bus.idle(at, 1);
        push(s.pc);
        s.pc = s.wz;
      }
      return;
    case 6: alu(y, imm()); return;
    default:                                                      // RST
      bus.idle(lastIr(), 1);
      push(s.pc);
      s.pc = s.wz = y * 8;
    }
  }

  // ---- CB, DDCB, FDCB --------------------------------------------------------

  function prefixCB(x) {
    if (x === null) {
      const op = m1(), y = (op >> 3) & 7, z = op & 7, group = op >> 6;
      if (z !== 6) {
        const v = get8(z, null);
        if (group === 0) set8(z, rotate(y, v), null);
        else if (group === 1) bitTest(y, v, v);
        else set8(z, group === 2 ? v & ~(1 << y) : v | (1 << y), null);
        return;
      }
      const addr = hl(), v = bus.read(addr);
      bus.idle(addr, 1);
      if (group === 1) { bitTest(y, v, s.wz >> 8); return; }
      bus.write(addr, group === 0 ? rotate(y, v) : group === 2 ? v & ~(1 << y) : v | (1 << y));
      return;
    }
    // DD CB d op: the last two are ordinary reads, so R does not count them.
    const d = (imm() << 24) >> 24, at = s.pc, op = imm();
    bus.idle(at, 2);
    const y = (op >> 3) & 7, z = op & 7, group = op >> 6;
    const addr = s.wz = (s[x] + d) & 0xFFFF;
    const v = bus.read(addr);
    bus.idle(addr, 1);
    if (group === 1) { bitTest(y, v, addr >> 8); return; }
    const r = group === 0 ? rotate(y, v) : group === 2 ? v & ~(1 << y) : v | (1 << y);
    bus.write(addr, r);
    if (z !== 6) set8(z, r, null);                                // undocumented: also copied to a register
  }

  // ---- ED -----------------------------------------------------------------------

  function prefixED() {
    const op = m1(), y = (op >> 3) & 7, z = op & 7, p = y >> 1, q = y & 1;
    if (op >= 0x40 && op < 0x80) { extended(y, z, p, q); return; }
    if (op >= 0xA0 && op < 0xC0 && z < 4) {
      const direction = (y & 1) === 0 ? 1 : -1, repeats = y >= 6;
      if (z === 0) blockLoad(direction, repeats);
      else if (z === 1) blockCompare(direction, repeats);
      else if (z === 2) blockIn(direction, repeats);
      else blockOut(direction, repeats);
    }
    // every other ED opcode does nothing for 8 T
  }

  function extended(y, z, p, q) {
    switch (z) {
    case 0: {                                                     // IN r,(C); y = 6 only sets flags
      const port = bc(), v = bus.in(port);
      s.wz = (port + 1) & 0xFFFF;
      if (y !== 6) set8(y, v, null);
      flags((s.f & CF) | SZP[v]);
      return;
    }
    case 1: {                                                     // OUT (C),r; y = 6 sends 0 on NMOS
      const port = bc();
      bus.out(port, y === 6 ? 0 : get8(y, null));
      s.wz = (port + 1) & 0xFFFF;
      return;
    }
    case 2:
      bus.idle(lastIr(), 7);
      adcSbc16(getRP(p, null), q === 0);
      return;
    case 3: {                                                     // LD (nn),rp and LD rp,(nn)
      const nn = imm16();
      if (q === 0) write16(nn, getRP(p, null)); else setRP(p, read16(nn), null);
      s.wz = (nn + 1) & 0xFFFF;
      return;
    }
    case 4: {                                                     // NEG
      const v = s.a;
      s.a = 0;
      alu(2, v);
      return;
    }
    case 5:                                                       // RETN, RETI
      s.pc = s.wz = pop();
      s.iff1 = s.iff2;
      return;
    case 6: s.im = IM_FOR_Y[y]; return;
    default:
      switch (y) {
      case 0: bus.idle(lastIr(), 1); s.i = s.a; return;
      case 1: bus.idle(lastIr(), 1); s.r = s.a; return;
      case 2: case 3:                                             // LD A,I and LD A,R
        bus.idle(lastIr(), 1);
        s.a = y === 2 ? s.i : s.r;
        flags((s.f & CF) | SZ[s.a] | (s.iff2 ? PF : 0));
        s.p = 1;
        return;
      case 4: case 5: {                                           // RRD, RLD
        const addr = hl(), v = bus.read(addr);
        bus.idle(addr, 4);
        if (y === 4) {
          bus.write(addr, ((s.a << 4) | (v >> 4)) & 0xFF);
          s.a = (s.a & 0xF0) | (v & 0x0F);
        } else {
          bus.write(addr, ((v << 4) | (s.a & 0x0F)) & 0xFF);
          s.a = (s.a & 0xF0) | (v >> 4);
        }
        flags((s.f & CF) | SZP[s.a]);
        s.wz = (addr + 1) & 0xFFFF;
        return;
      }
      default:
      }
    }
  }

  // A repeating block instruction that is not finished steps PC back onto itself; bits 3 and 5 of F then
  // show the high byte of that PC.
  function stepBack(idleAddress) {
    bus.idle(idleAddress, 5);
    s.pc = (s.pc - 2) & 0xFFFF;
  }

  function blockLoad(direction, repeats) {
    const from = hl(), to = de(), v = bus.read(from);
    bus.write(to, v);
    bus.idle(to, 2);
    const count = (bc() - 1) & 0xFFFF, n = s.a + v;
    setHL(from + direction); setDE(to + direction); setBC(count);
    let f = (s.f & (SF | ZF | CF)) | (count ? PF : 0) | (n & XF) | ((n << 4) & YF);
    if (repeats && count !== 0) {
      stepBack(to);
      s.wz = (s.pc + 1) & 0xFFFF;
      f = (f & ~XY) | ((s.pc >> 8) & XY);
    }
    flags(f);
  }

  function blockCompare(direction, repeats) {
    const from = hl(), v = bus.read(from);
    bus.idle(from, 5);
    const r = (s.a - v) & 0xFF, half = (s.a ^ v ^ r) & HF, count = (bc() - 1) & 0xFFFF;
    const n = r - (half ? 1 : 0);
    setHL(from + direction); setBC(count);
    s.wz = (s.wz + direction) & 0xFFFF;
    let f = (s.f & CF) | NF | half | (r & SF) | (r === 0 ? ZF : 0) | (count ? PF : 0) | (n & XF) | ((n << 4) & YF);
    if (repeats && count !== 0 && r !== 0) {
      stepBack(from);
      s.wz = (s.pc + 1) & 0xFFFF;
      f = (f & ~XY) | ((s.pc >> 8) & XY);
    }
    flags(f);
  }

  // Flags shared by the block I/O instructions; k is the 9-bit sum that sets H, C and parity.
  function blockIoFlags(v, k, repeats, idleAddress) {
    const b = s.b;
    let f = SZ[b] | ((v & 0x80) ? NF : 0) | (k > 0xFF ? HF | CF : 0) | (EVEN[(k & 7) ^ b] ? PF : 0);
    if (repeats && b !== 0) {
      stepBack(idleAddress);
      s.wz = (s.pc + 1) & 0xFFFF;
      f = (f & ~XY) | ((s.pc >> 8) & XY);
      // While repeating, H and P/V are changed again (described by David Banks).
      let adjust = b & 7;
      if (f & CF) {
        const down = (v & 0x80) !== 0;
        adjust = (down ? b - 1 : b + 1) & 7;
        f = (f & ~HF) | ((b & 0x0F) === (down ? 0 : 0x0F) ? HF : 0);
      }
      if (!EVEN[adjust]) f ^= PF;
    }
    flags(f);
  }

  function blockIn(direction, repeats) {
    bus.idle(lastIr(), 1);
    const port = bc(), v = bus.in(port), to = hl();
    s.wz = (port + direction) & 0xFFFF;
    s.b = (s.b - 1) & 0xFF;
    bus.write(to, v);
    setHL(to + direction);
    blockIoFlags(v, v + ((s.c + direction) & 0xFF), repeats, to);
  }

  function blockOut(direction, repeats) {
    bus.idle(lastIr(), 1);
    const from = hl(), v = bus.read(from);
    s.b = (s.b - 1) & 0xFF;
    const port = bc();
    bus.out(port, v);
    s.wz = (port + direction) & 0xFFFF;
    setHL(from + direction);
    blockIoFlags(v, v + s.l, repeats, port);
  }

  // ---- running --------------------------------------------------------------

  // The common unprefixed opcodes, done straight (generated by hand-checked rules from the generic code below, and judged by the
  // same vectors): the generic path decodes fields and goes through get8/set8/getRP, which costs more than the instruction.
  // Returns false for every opcode not listed, which then take the generic path.
  function fast(op) {
    switch (op) {
    case 0x40: return true;
    case 0x41: s.b = s.c; return true;
    case 0x42: s.b = s.d; return true;
    case 0x43: s.b = s.e; return true;
    case 0x44: s.b = s.h; return true;
    case 0x45: s.b = s.l; return true;
    case 0x46: s.b = bus.read((s.h << 8) | s.l); return true;
    case 0x47: s.b = s.a; return true;
    case 0x48: s.c = s.b; return true;
    case 0x49: return true;
    case 0x4A: s.c = s.d; return true;
    case 0x4B: s.c = s.e; return true;
    case 0x4C: s.c = s.h; return true;
    case 0x4D: s.c = s.l; return true;
    case 0x4E: s.c = bus.read((s.h << 8) | s.l); return true;
    case 0x4F: s.c = s.a; return true;
    case 0x50: s.d = s.b; return true;
    case 0x51: s.d = s.c; return true;
    case 0x52: return true;
    case 0x53: s.d = s.e; return true;
    case 0x54: s.d = s.h; return true;
    case 0x55: s.d = s.l; return true;
    case 0x56: s.d = bus.read((s.h << 8) | s.l); return true;
    case 0x57: s.d = s.a; return true;
    case 0x58: s.e = s.b; return true;
    case 0x59: s.e = s.c; return true;
    case 0x5A: s.e = s.d; return true;
    case 0x5B: return true;
    case 0x5C: s.e = s.h; return true;
    case 0x5D: s.e = s.l; return true;
    case 0x5E: s.e = bus.read((s.h << 8) | s.l); return true;
    case 0x5F: s.e = s.a; return true;
    case 0x60: s.h = s.b; return true;
    case 0x61: s.h = s.c; return true;
    case 0x62: s.h = s.d; return true;
    case 0x63: s.h = s.e; return true;
    case 0x64: return true;
    case 0x65: s.h = s.l; return true;
    case 0x66: s.h = bus.read((s.h << 8) | s.l); return true;
    case 0x67: s.h = s.a; return true;
    case 0x68: s.l = s.b; return true;
    case 0x69: s.l = s.c; return true;
    case 0x6A: s.l = s.d; return true;
    case 0x6B: s.l = s.e; return true;
    case 0x6C: s.l = s.h; return true;
    case 0x6D: return true;
    case 0x6E: s.l = bus.read((s.h << 8) | s.l); return true;
    case 0x6F: s.l = s.a; return true;
    case 0x70: bus.write((s.h << 8) | s.l, s.b); return true;
    case 0x71: bus.write((s.h << 8) | s.l, s.c); return true;
    case 0x72: bus.write((s.h << 8) | s.l, s.d); return true;
    case 0x73: bus.write((s.h << 8) | s.l, s.e); return true;
    case 0x74: bus.write((s.h << 8) | s.l, s.h); return true;
    case 0x75: bus.write((s.h << 8) | s.l, s.l); return true;
    case 0x77: bus.write((s.h << 8) | s.l, s.a); return true;
    case 0x78: s.a = s.b; return true;
    case 0x79: s.a = s.c; return true;
    case 0x7A: s.a = s.d; return true;
    case 0x7B: s.a = s.e; return true;
    case 0x7C: s.a = s.h; return true;
    case 0x7D: s.a = s.l; return true;
    case 0x7E: s.a = bus.read((s.h << 8) | s.l); return true;
    case 0x7F: return true;
    case 0x80: alu(0, s.b); return true;
    case 0x81: alu(0, s.c); return true;
    case 0x82: alu(0, s.d); return true;
    case 0x83: alu(0, s.e); return true;
    case 0x84: alu(0, s.h); return true;
    case 0x85: alu(0, s.l); return true;
    case 0x86: alu(0, (bus.read((s.h << 8) | s.l))); return true;
    case 0x87: alu(0, s.a); return true;
    case 0xC6: alu(0, imm()); return true;
    case 0x88: alu(1, s.b); return true;
    case 0x89: alu(1, s.c); return true;
    case 0x8A: alu(1, s.d); return true;
    case 0x8B: alu(1, s.e); return true;
    case 0x8C: alu(1, s.h); return true;
    case 0x8D: alu(1, s.l); return true;
    case 0x8E: alu(1, (bus.read((s.h << 8) | s.l))); return true;
    case 0x8F: alu(1, s.a); return true;
    case 0xCE: alu(1, imm()); return true;
    case 0x90: alu(2, s.b); return true;
    case 0x91: alu(2, s.c); return true;
    case 0x92: alu(2, s.d); return true;
    case 0x93: alu(2, s.e); return true;
    case 0x94: alu(2, s.h); return true;
    case 0x95: alu(2, s.l); return true;
    case 0x96: alu(2, (bus.read((s.h << 8) | s.l))); return true;
    case 0x97: alu(2, s.a); return true;
    case 0xD6: alu(2, imm()); return true;
    case 0x98: alu(3, s.b); return true;
    case 0x99: alu(3, s.c); return true;
    case 0x9A: alu(3, s.d); return true;
    case 0x9B: alu(3, s.e); return true;
    case 0x9C: alu(3, s.h); return true;
    case 0x9D: alu(3, s.l); return true;
    case 0x9E: alu(3, (bus.read((s.h << 8) | s.l))); return true;
    case 0x9F: alu(3, s.a); return true;
    case 0xDE: alu(3, imm()); return true;
    case 0xA0: alu(4, s.b); return true;
    case 0xA1: alu(4, s.c); return true;
    case 0xA2: alu(4, s.d); return true;
    case 0xA3: alu(4, s.e); return true;
    case 0xA4: alu(4, s.h); return true;
    case 0xA5: alu(4, s.l); return true;
    case 0xA6: alu(4, (bus.read((s.h << 8) | s.l))); return true;
    case 0xA7: alu(4, s.a); return true;
    case 0xE6: alu(4, imm()); return true;
    case 0xA8: alu(5, s.b); return true;
    case 0xA9: alu(5, s.c); return true;
    case 0xAA: alu(5, s.d); return true;
    case 0xAB: alu(5, s.e); return true;
    case 0xAC: alu(5, s.h); return true;
    case 0xAD: alu(5, s.l); return true;
    case 0xAE: alu(5, (bus.read((s.h << 8) | s.l))); return true;
    case 0xAF: alu(5, s.a); return true;
    case 0xEE: alu(5, imm()); return true;
    case 0xB0: alu(6, s.b); return true;
    case 0xB1: alu(6, s.c); return true;
    case 0xB2: alu(6, s.d); return true;
    case 0xB3: alu(6, s.e); return true;
    case 0xB4: alu(6, s.h); return true;
    case 0xB5: alu(6, s.l); return true;
    case 0xB6: alu(6, (bus.read((s.h << 8) | s.l))); return true;
    case 0xB7: alu(6, s.a); return true;
    case 0xF6: alu(6, imm()); return true;
    case 0xB8: alu(7, s.b); return true;
    case 0xB9: alu(7, s.c); return true;
    case 0xBA: alu(7, s.d); return true;
    case 0xBB: alu(7, s.e); return true;
    case 0xBC: alu(7, s.h); return true;
    case 0xBD: alu(7, s.l); return true;
    case 0xBE: alu(7, (bus.read((s.h << 8) | s.l))); return true;
    case 0xBF: alu(7, s.a); return true;
    case 0xFE: alu(7, imm()); return true;
    case 0x06: s.b = imm(); return true;
    case 0x04: s.b = inc8(s.b); return true;
    case 0x05: s.b = dec8(s.b); return true;
    case 0x0E: s.c = imm(); return true;
    case 0x0C: s.c = inc8(s.c); return true;
    case 0x0D: s.c = dec8(s.c); return true;
    case 0x16: s.d = imm(); return true;
    case 0x14: s.d = inc8(s.d); return true;
    case 0x15: s.d = dec8(s.d); return true;
    case 0x1E: s.e = imm(); return true;
    case 0x1C: s.e = inc8(s.e); return true;
    case 0x1D: s.e = dec8(s.e); return true;
    case 0x26: s.h = imm(); return true;
    case 0x24: s.h = inc8(s.h); return true;
    case 0x25: s.h = dec8(s.h); return true;
    case 0x2E: s.l = imm(); return true;
    case 0x2C: s.l = inc8(s.l); return true;
    case 0x2D: s.l = dec8(s.l); return true;
    case 0x36: bus.write((s.h << 8) | s.l, imm()); return true;
    case 0x3E: s.a = imm(); return true;
    case 0x3C: s.a = inc8(s.a); return true;
    case 0x3D: s.a = dec8(s.a); return true;
    case 0x01: { const v = imm16(); s.b = v >> 8; s.c = v & 0xFF; return true; }
    case 0x03: bus.idle(lastIr(), 2); { const v = ((s.b << 8) | s.c) + 1; s.b = (v >> 8) & 0xFF; s.c = v & 0xFF; } return true;
    case 0x0B: bus.idle(lastIr(), 2); { const v = ((s.b << 8) | s.c) - 1; s.b = (v >> 8) & 0xFF; s.c = v & 0xFF; } return true;
    case 0x09: bus.idle(lastIr(), 7); { const v = add16((s.h << 8) | s.l, (s.b << 8) | s.c); s.h = v >> 8; s.l = v & 0xFF; } return true;
    case 0x11: { const v = imm16(); s.d = v >> 8; s.e = v & 0xFF; return true; }
    case 0x13: bus.idle(lastIr(), 2); { const v = ((s.d << 8) | s.e) + 1; s.d = (v >> 8) & 0xFF; s.e = v & 0xFF; } return true;
    case 0x1B: bus.idle(lastIr(), 2); { const v = ((s.d << 8) | s.e) - 1; s.d = (v >> 8) & 0xFF; s.e = v & 0xFF; } return true;
    case 0x19: bus.idle(lastIr(), 7); { const v = add16((s.h << 8) | s.l, (s.d << 8) | s.e); s.h = v >> 8; s.l = v & 0xFF; } return true;
    case 0x21: { const v = imm16(); s.h = v >> 8; s.l = v & 0xFF; return true; }
    case 0x23: bus.idle(lastIr(), 2); { const v = ((s.h << 8) | s.l) + 1; s.h = (v >> 8) & 0xFF; s.l = v & 0xFF; } return true;
    case 0x2B: bus.idle(lastIr(), 2); { const v = ((s.h << 8) | s.l) - 1; s.h = (v >> 8) & 0xFF; s.l = v & 0xFF; } return true;
    case 0x29: bus.idle(lastIr(), 7); { const v = add16((s.h << 8) | s.l, (s.h << 8) | s.l); s.h = v >> 8; s.l = v & 0xFF; } return true;
    case 0x31: s.sp = imm16(); return true;
    case 0x33: bus.idle(lastIr(), 2); s.sp = (s.sp + 1) & 0xFFFF; return true;
    case 0x3B: bus.idle(lastIr(), 2); s.sp = (s.sp - 1) & 0xFFFF; return true;
    case 0x39: bus.idle(lastIr(), 7); { const v = add16((s.h << 8) | s.l, s.sp); s.h = v >> 8; s.l = v & 0xFF; } return true;
    case 0xC1: { const v = pop(); s.b = v >> 8; s.c = v & 0xFF; return true; }
    case 0xC5: bus.idle(lastIr(), 1); push((s.b << 8) | s.c); return true;
    case 0xD1: { const v = pop(); s.d = v >> 8; s.e = v & 0xFF; return true; }
    case 0xD5: bus.idle(lastIr(), 1); push((s.d << 8) | s.e); return true;
    case 0xE1: { const v = pop(); s.h = v >> 8; s.l = v & 0xFF; return true; }
    case 0xE5: bus.idle(lastIr(), 1); push((s.h << 8) | s.l); return true;
    case 0xF1: { const v = pop(); s.a = v >> 8; s.f = v & 0xFF; return true; }
    case 0xF5: bus.idle(lastIr(), 1); push((s.a << 8) | s.f); return true;
    case 0x18: relative(true); return true;
    case 0x10: bus.idle(lastIr(), 1); s.b = (s.b - 1) & 0xFF; relative(s.b !== 0); return true;
    case 0x20: relative((s.f & ZF) === 0); return true;
    case 0x28: relative((s.f & ZF) !== 0); return true;
    case 0x30: relative((s.f & CF) === 0); return true;
    case 0x38: relative((s.f & CF) !== 0); return true;
    case 0xC0: bus.idle(lastIr(), 1); if ((s.f & ZF) === 0) s.pc = s.wz = pop(); return true;
    case 0xC2: s.wz = imm16(); if ((s.f & ZF) === 0) s.pc = s.wz; return true;
    case 0xC4: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); if ((s.f & ZF) === 0) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; } return true; }
    case 0xC7: bus.idle(lastIr(), 1); push(s.pc); s.pc = s.wz = 0; return true;
    case 0xC8: bus.idle(lastIr(), 1); if ((s.f & ZF) !== 0) s.pc = s.wz = pop(); return true;
    case 0xCA: s.wz = imm16(); if ((s.f & ZF) !== 0) s.pc = s.wz; return true;
    case 0xCC: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); if ((s.f & ZF) !== 0) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; } return true; }
    case 0xCF: bus.idle(lastIr(), 1); push(s.pc); s.pc = s.wz = 8; return true;
    case 0xD0: bus.idle(lastIr(), 1); if ((s.f & CF) === 0) s.pc = s.wz = pop(); return true;
    case 0xD2: s.wz = imm16(); if ((s.f & CF) === 0) s.pc = s.wz; return true;
    case 0xD4: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); if ((s.f & CF) === 0) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; } return true; }
    case 0xD7: bus.idle(lastIr(), 1); push(s.pc); s.pc = s.wz = 16; return true;
    case 0xD8: bus.idle(lastIr(), 1); if ((s.f & CF) !== 0) s.pc = s.wz = pop(); return true;
    case 0xDA: s.wz = imm16(); if ((s.f & CF) !== 0) s.pc = s.wz; return true;
    case 0xDC: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); if ((s.f & CF) !== 0) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; } return true; }
    case 0xDF: bus.idle(lastIr(), 1); push(s.pc); s.pc = s.wz = 24; return true;
    case 0xE0: bus.idle(lastIr(), 1); if ((s.f & PF) === 0) s.pc = s.wz = pop(); return true;
    case 0xE2: s.wz = imm16(); if ((s.f & PF) === 0) s.pc = s.wz; return true;
    case 0xE4: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); if ((s.f & PF) === 0) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; } return true; }
    case 0xE7: bus.idle(lastIr(), 1); push(s.pc); s.pc = s.wz = 32; return true;
    case 0xE8: bus.idle(lastIr(), 1); if ((s.f & PF) !== 0) s.pc = s.wz = pop(); return true;
    case 0xEA: s.wz = imm16(); if ((s.f & PF) !== 0) s.pc = s.wz; return true;
    case 0xEC: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); if ((s.f & PF) !== 0) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; } return true; }
    case 0xEF: bus.idle(lastIr(), 1); push(s.pc); s.pc = s.wz = 40; return true;
    case 0xF0: bus.idle(lastIr(), 1); if ((s.f & SF) === 0) s.pc = s.wz = pop(); return true;
    case 0xF2: s.wz = imm16(); if ((s.f & SF) === 0) s.pc = s.wz; return true;
    case 0xF4: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); if ((s.f & SF) === 0) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; } return true; }
    case 0xF7: bus.idle(lastIr(), 1); push(s.pc); s.pc = s.wz = 48; return true;
    case 0xF8: bus.idle(lastIr(), 1); if ((s.f & SF) !== 0) s.pc = s.wz = pop(); return true;
    case 0xFA: s.wz = imm16(); if ((s.f & SF) !== 0) s.pc = s.wz; return true;
    case 0xFC: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); if ((s.f & SF) !== 0) { bus.idle(at, 1); push(s.pc); s.pc = s.wz; } return true; }
    case 0xFF: bus.idle(lastIr(), 1); push(s.pc); s.pc = s.wz = 56; return true;
    case 0xC3: s.pc = s.wz = imm16(); return true;
    case 0xC9: s.pc = s.wz = pop(); return true;
    case 0xCD: { const lo = imm(), at = s.pc; s.wz = lo | (imm() << 8); bus.idle(at, 1); push(s.pc); s.pc = s.wz; return true; }
    case 0x0A: { const addr = (s.b << 8) | s.c; s.a = bus.read(addr); s.wz = (addr + 1) & 0xFFFF; return true; }
    case 0x1A: { const addr = (s.d << 8) | s.e; s.a = bus.read(addr); s.wz = (addr + 1) & 0xFFFF; return true; }
    case 0x02: { const addr = (s.b << 8) | s.c; bus.write(addr, s.a); s.wz = ((addr + 1) & 0xFF) | (s.a << 8); return true; }
    case 0x12: { const addr = (s.d << 8) | s.e; bus.write(addr, s.a); s.wz = ((addr + 1) & 0xFF) | (s.a << 8); return true; }
    case 0x3A: { const nn = imm16(); s.a = bus.read(nn); s.wz = (nn + 1) & 0xFFFF; return true; }
    case 0x32: { const nn = imm16(); bus.write(nn, s.a); s.wz = ((nn + 1) & 0xFF) | (s.a << 8); return true; }
    case 0xEB: { const d = s.d, e = s.e; s.d = s.h; s.e = s.l; s.h = d; s.l = e; return true; }
    case 0x00: return true;
    case 0x08: { const af = (s.a << 8) | s.f; s.a = s.af_ >> 8; s.f = s.af_ & 0xFF; s.af_ = af; return true; }
    case 0xD9: {
      const b = (s.b << 8) | s.c, d = (s.d << 8) | s.e, h = (s.h << 8) | s.l;
      s.b = s.bc_ >> 8 & 0xFF; s.c = s.bc_ & 0xFF; s.d = s.de_ >> 8 & 0xFF; s.e = s.de_ & 0xFF; s.h = s.hl_ >> 8 & 0xFF; s.l = s.hl_ & 0xFF;
      s.bc_ = b; s.de_ = d; s.hl_ = h; return true;
    }
    case 0x2A: { const nn = imm16(), lo = bus.read(nn), hi = bus.read((nn + 1) & 0xFFFF); s.l = lo; s.h = hi; s.wz = (nn + 1) & 0xFFFF; return true; }
    case 0x22: { const nn = imm16(); bus.write(nn, s.l); bus.write((nn + 1) & 0xFFFF, s.h); s.wz = (nn + 1) & 0xFFFF; return true; }
    case 0xE9: s.pc = (s.h << 8) | s.l; return true;
    case 0xF9: bus.idle(lastIr(), 2); s.sp = (s.h << 8) | s.l; return true;
    case 0xD3: { const n = imm(); bus.out((s.a << 8) | n, s.a); s.wz = (s.a << 8) | ((n + 1) & 0xFF); return true; }
    case 0xDB: { const port = (s.a << 8) | imm(); s.a = bus.in(port); s.wz = (port + 1) & 0xFFFF; return true; }
    case 0xF3: s.iff1 = 0; s.iff2 = 0; return true;
    case 0xFB: s.iff1 = 1; s.iff2 = 1; s.ei = 1; return true;
    case 0x07: accumulatorOp(0); return true;
    case 0x0F: accumulatorOp(1); return true;
    case 0x17: accumulatorOp(2); return true;
    case 0x1F: accumulatorOp(3); return true;
    case 0x27: accumulatorOp(4); return true;
    case 0x2F: accumulatorOp(5); return true;
    case 0x37: accumulatorOp(6); return true;
    case 0x3F: accumulatorOp(7); return true;
    default: return false;
    }
  }

  // DD and FD prefixed opcodes that use IX or IY (written out once for each, so no s[x] lookup); everything else takes the generic path.
  function indexed_ix(op) {
    switch (op) {
    case 0x46: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; s.b = bus.read(a); return true; }
    case 0x70: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; bus.write(a, s.b); return true; }
    case 0x4E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; s.c = bus.read(a); return true; }
    case 0x71: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; bus.write(a, s.c); return true; }
    case 0x56: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; s.d = bus.read(a); return true; }
    case 0x72: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; bus.write(a, s.d); return true; }
    case 0x5E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; s.e = bus.read(a); return true; }
    case 0x73: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; bus.write(a, s.e); return true; }
    case 0x66: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; s.h = bus.read(a); return true; }
    case 0x74: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; bus.write(a, s.h); return true; }
    case 0x6E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; s.l = bus.read(a); return true; }
    case 0x75: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; bus.write(a, s.l); return true; }
    case 0x7E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; s.a = bus.read(a); return true; }
    case 0x77: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; bus.write(a, s.a); return true; }
    case 0x86: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; alu(0, bus.read(a)); return true; }
    case 0x8E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; alu(1, bus.read(a)); return true; }
    case 0x96: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; alu(2, bus.read(a)); return true; }
    case 0x9E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; alu(3, bus.read(a)); return true; }
    case 0xA6: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; alu(4, bus.read(a)); return true; }
    case 0xAE: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; alu(5, bus.read(a)); return true; }
    case 0xB6: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; alu(6, bus.read(a)); return true; }
    case 0xBE: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; alu(7, bus.read(a)); return true; }
    case 0x34: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; const v = bus.read(a); bus.idle(a, 1); bus.write(a, inc8(v)); return true; }
    case 0x35: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.ix + d) & 0xFFFF; s.wz = a; const v = bus.read(a); bus.idle(a, 1); bus.write(a, dec8(v)); return true; }
    case 0x36: { const d = (imm() << 24) >> 24, at = s.pc, n = imm(); bus.idle(at, 2); s.wz = (s.ix + d) & 0xFFFF; bus.write(s.wz, n); return true; }
    case 0x21: s.ix = imm16(); return true;
    case 0x23: bus.idle(lastIr(), 2); s.ix = (s.ix + 1) & 0xFFFF; return true;
    case 0x2B: bus.idle(lastIr(), 2); s.ix = (s.ix - 1) & 0xFFFF; return true;
    case 0x22: { const nn = imm16(); bus.write(nn, s.ix & 0xFF); bus.write((nn + 1) & 0xFFFF, s.ix >> 8); s.wz = (nn + 1) & 0xFFFF; return true; }
    case 0x2A: { const nn = imm16(), lo = bus.read(nn), hi = bus.read((nn + 1) & 0xFFFF); s.ix = lo | (hi << 8); s.wz = (nn + 1) & 0xFFFF; return true; }
    case 0xE5: bus.idle(lastIr(), 1); push(s.ix); return true;
    case 0xE1: s.ix = pop(); return true;
    case 0xE9: s.pc = s.ix; return true;
    case 0xF9: bus.idle(lastIr(), 2); s.sp = s.ix; return true;
    case 0x09: bus.idle(lastIr(), 7); s.ix = add16(s.ix, (s.b << 8) | s.c); return true;
    case 0x19: bus.idle(lastIr(), 7); s.ix = add16(s.ix, (s.d << 8) | s.e); return true;
    case 0x29: bus.idle(lastIr(), 7); s.ix = add16(s.ix, s.ix); return true;
    case 0x39: bus.idle(lastIr(), 7); s.ix = add16(s.ix, s.sp); return true;
    default: return false;
    }
  }

  // DD and FD prefixed opcodes that use IX or IY (written out once for each, so no s[x] lookup); everything else takes the generic path.
  function indexed_iy(op) {
    switch (op) {
    case 0x46: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; s.b = bus.read(a); return true; }
    case 0x70: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; bus.write(a, s.b); return true; }
    case 0x4E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; s.c = bus.read(a); return true; }
    case 0x71: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; bus.write(a, s.c); return true; }
    case 0x56: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; s.d = bus.read(a); return true; }
    case 0x72: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; bus.write(a, s.d); return true; }
    case 0x5E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; s.e = bus.read(a); return true; }
    case 0x73: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; bus.write(a, s.e); return true; }
    case 0x66: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; s.h = bus.read(a); return true; }
    case 0x74: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; bus.write(a, s.h); return true; }
    case 0x6E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; s.l = bus.read(a); return true; }
    case 0x75: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; bus.write(a, s.l); return true; }
    case 0x7E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; s.a = bus.read(a); return true; }
    case 0x77: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; bus.write(a, s.a); return true; }
    case 0x86: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; alu(0, bus.read(a)); return true; }
    case 0x8E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; alu(1, bus.read(a)); return true; }
    case 0x96: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; alu(2, bus.read(a)); return true; }
    case 0x9E: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; alu(3, bus.read(a)); return true; }
    case 0xA6: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; alu(4, bus.read(a)); return true; }
    case 0xAE: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; alu(5, bus.read(a)); return true; }
    case 0xB6: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; alu(6, bus.read(a)); return true; }
    case 0xBE: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; alu(7, bus.read(a)); return true; }
    case 0x34: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; const v = bus.read(a); bus.idle(a, 1); bus.write(a, inc8(v)); return true; }
    case 0x35: { const at = s.pc, d = (imm() << 24) >> 24; bus.idle(at, 5); const a = (s.iy + d) & 0xFFFF; s.wz = a; const v = bus.read(a); bus.idle(a, 1); bus.write(a, dec8(v)); return true; }
    case 0x36: { const d = (imm() << 24) >> 24, at = s.pc, n = imm(); bus.idle(at, 2); s.wz = (s.iy + d) & 0xFFFF; bus.write(s.wz, n); return true; }
    case 0x21: s.iy = imm16(); return true;
    case 0x23: bus.idle(lastIr(), 2); s.iy = (s.iy + 1) & 0xFFFF; return true;
    case 0x2B: bus.idle(lastIr(), 2); s.iy = (s.iy - 1) & 0xFFFF; return true;
    case 0x22: { const nn = imm16(); bus.write(nn, s.iy & 0xFF); bus.write((nn + 1) & 0xFFFF, s.iy >> 8); s.wz = (nn + 1) & 0xFFFF; return true; }
    case 0x2A: { const nn = imm16(), lo = bus.read(nn), hi = bus.read((nn + 1) & 0xFFFF); s.iy = lo | (hi << 8); s.wz = (nn + 1) & 0xFFFF; return true; }
    case 0xE5: bus.idle(lastIr(), 1); push(s.iy); return true;
    case 0xE1: s.iy = pop(); return true;
    case 0xE9: s.pc = s.iy; return true;
    case 0xF9: bus.idle(lastIr(), 2); s.sp = s.iy; return true;
    case 0x09: bus.idle(lastIr(), 7); s.iy = add16(s.iy, (s.b << 8) | s.c); return true;
    case 0x19: bus.idle(lastIr(), 7); s.iy = add16(s.iy, (s.d << 8) | s.e); return true;
    case 0x29: bus.idle(lastIr(), 7); s.iy = add16(s.iy, s.iy); return true;
    case 0x39: bus.idle(lastIr(), 7); s.iy = add16(s.iy, s.sp); return true;
    default: return false;
    }
  }

  // One instruction (or one 4 T cycle while halted). A prefix followed by another prefix has no effect of its
  // own: the step ends after fetching the second one, so a memory full of prefixes cannot hang the emulator.
  function step() {
    lastQ = s.q;
    s.q = 0; s.p = 0; s.ei = 0;
    if (s.halted) {
      bus.fetch(s.pc, ir());
      bumpR();
      return;
    }
    let op = s.prefix || m1();
    s.prefix = 0;
    let x = null;
    if (op === 0xDD || op === 0xFD) {
      x = op === 0xDD ? 'ix' : 'iy';
      lastQ = 0;                                                  // the prefix itself computes no flags
      op = m1();
      if (op === 0xDD || op === 0xFD) { s.prefix = op; return; }
    }
    if (op === 0xCB) prefixCB(x);
    else if (op === 0xED) prefixED();                             // a DD or FD before ED has no effect
    else if (x === null ? !fast(op) : !(x === 'ix' ? indexed_ix(op) : indexed_iy(op))) execute(op, x);
  }

  // Maskable interrupt. Returns false if the CPU cannot take it now.
  function irq() {
    if (!s.iff1 || s.ei || s.prefix) return false;
    if (s.p) s.f &= ~PF;                      // NMOS: an interrupt right after LD A,I or LD A,R clears P/V
    s.halted = 0; s.iff1 = 0; s.iff2 = 0; s.p = 0; s.q = 0;
    const data = bus.ack();
    bumpR();
    push(s.pc);
    if (s.im === 2) s.pc = read16((s.i << 8) | data);
    else if (s.im === 1) s.pc = 0x38;
    else s.pc = data & 0x38;                  // IM 0: only RST on the bus is supported
    s.wz = s.pc;
    return true;
  }

  function nmi() {
    if (s.p) s.f &= ~PF;
    s.halted = 0; s.iff1 = 0; s.ei = 0; s.p = 0; s.q = 0;
    bus.fetch(s.pc, ir());                    // an M1 whose opcode is ignored, then 1 T
    bumpR();
    bus.idle(lastIr(), 1);
    push(s.pc);
    s.pc = s.wz = 0x66;
  }

  reset();
  return { state: s, step, irq, nmi, reset };
}
