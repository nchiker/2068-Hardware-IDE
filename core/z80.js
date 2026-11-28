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
  function push(v) {
    s.sp = (s.sp - 1) & 0xFFFF; bus.write(s.sp, v >> 8);
    s.sp = (s.sp - 1) & 0xFFFF; bus.write(s.sp, v & 0xFF);
  }
  function pop() {
    const lo = bus.read(s.sp); s.sp = (s.sp + 1) & 0xFFFF;
    const hi = bus.read(s.sp); s.sp = (s.sp + 1) & 0xFFFF;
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
    else execute(op, x);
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
