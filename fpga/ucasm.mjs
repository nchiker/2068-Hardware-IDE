// Microassembler for the Engine 2 core scld2_mc (ours, MIT; fpga/ENGINE2_BRIEF.md sections 4.1 and 6). Plain ES module, no dependencies.
//   import { assemble } from './ucasm.mjs';  const r = assemble(source, { plant: 'NAME', random: 1 });
//   node fpga/ucasm.mjs [--src fpga/rtl/scld2/scld2_mc.uc] [--out out/fpga/engine2] [--random SEED]
// A word is 36 bits: seq 35:33, cond 32:29, op 28:26, d 25:22, rb 21:18, bm 17:15, act 14:10, K 9:0 (brief 4.1; the tables below are that section's).
// F-87 (M3a), F-121 (M4-2), G1 (drawing commands): the ROM is 2,560 words (G3, F-202; array A 0-1,023, array B 1,024-2,559). JMP and CALL take {cond[1:0], K[9:0]}; JMPD stays inside 0-1,023
// (its table is at a multiple of 32: the command number is 5 bits); BT and BF go to {their own page (0 to 4), K[8:0]}. IDLE stays word 1,023. Two hex files: ucode.hex (0-1,023) and ucode_b.hex (1,024-2,559).
export const ROM_WORDS = 2560, ROM_A = 1024, IDLE = ROM_A - 1, PAGE = 512;
//
// Source: one microinstruction a line, `label: OP d, B ; ACT [reg[, n]] ; SEQ [cond,] target`. Fields after the first may come in any order; a field is an op, an act or a seq by its first word.
//   op:   NOP | MOV d, B | ADD d, B | SUB d, B | CMP d, B | AND d, B | OR d, B | MOVC.cond d, B
//   B:    REG | [IMM] n | BYTE[P14] | BYTE[PH14] (high: sign-extended byte times 256) | BYTE[W3] | BYTE[WH3] | CONST NAME | REG<<c | REG>>3 | REG<<3 | FUNC NAME(REG) | F.NAME(REG)
//   act:  RD RD1 RDS RDS1 WRF WRC WRP WRX RRD RWRF RWRR COVQ take a register (the address; COVQ reg, ROW asks for the whole row and reg, RUN | RUND also counts the cells that answer alike, read as the operand BYTE[RUN], F-211); LDCNT LDFM LDLM LDR LDFCOL LDREC LDPFL SLOT DECN ANSCLR take none; LDFL flag; WWR reg, idx; ANSW reg, regb (the length strobe since CS: no operands in the program; the two-register form stays for the golden encodings); ACT n
//   seq:  NEXT | JMP label | JMPD label (the dispatch: label's low 4 bits are 0; the target is {label[9:4], cmd}) | BT cond, label | BF cond, label | CALL label | RET | DONE | SEQ n, label
//   directives: .reg NAME n   .flag NAME i   .equ NAME v   .routine NAME ... .end   .org n        comments: # to the end of the line
//   a plant: a suffix `;@PLANT NAME: <replacement microinstruction>` on the line it replaces (one word for one; addresses never move).
// Refusals throw an Error whose message starts with the rule's name in capitals, then a colon.
"use strict";

export const NAMES = {
  seq: { NEXT: 0, JMP: 1, BT: 2, BF: 3, CALL: 4, RET: 5, JMPD: 6, DONE: 7 },
  op: { NOP: 0, MOV: 1, ADD: 2, SUB: 3, CMP: 4, AND: 5, OR: 6, MOVC: 7 },
  bm: { RF: 0, IMM: 1, BYTE: 2, CONST: 3, SHL_C: 4, SHR3: 5, SHL3: 6, FUNC: 7 },
  act: { NONE: 0, RD: 1, RD1: 2, RDS: 3, RDS1: 4, WRF: 5, WRC: 6, WRP: 7, WRX: 8, RRD: 9, RWRF: 10, RWRR: 11, COVQ: 12, LDCNT: 13, LDFM: 14, LDLM: 15, LDR: 16, LDFCOL: 17, LDREC: 18, LDPFL: 19, SLOT: 20, LDFL: 21, DECN: 22, WWR: 23, ANSW: 24, ANSCLR: 25, LDPAT: 26, LDLC: 27, LDPATR: 26, LDPATO: 26, LDPATP: 26, LDPATB: 26, GROW: 29, CARRY: 29, MCLR: 29, MACCZ: 29, FDIR: 29, FSET: 29, WSEL: 29, GSEED: 29, MACC: 29, RGET: 29, RSET: 29, RCLR: 29, LDLCR: 27, LDRECP: 18, WRL: 28, ANSB: 29, GWB: 30, STAT: 31 },
  cond: { Z: 0, NZ: 1, N: 2, NN: 3, LE: 4, GT: 5, LAST: 6, CZ: 7, COV: 8, LOOK: 9, C256: 10, CV: 11, DIRTY: 12, WIN0: 13, BASIC: 14, SMALL: 15, FL0: 16, FL1: 17, FL2: 18, FL3: 19, FL4: 20, FL5: 21, FL6: 22, FL7: 23, DRAWN: 24, TALL: 25, COLS64: 26, KEEPB: 27, KEEPF: 28, KEYHIT: 29, ROWDONE: 30, STOPQ: 30, WINLO: 31 },
  konst: { WIDTH: 0, HEIGHT: 1, COLS: 2, ROWS: 3, PIC1: 4, LB2: 5, VL8: 6, VT8: 7 },
  func: { ROWHA: 0, CROW: 1, SHR2: 2, SHL8: 3, SHADE: 4, EDGE: 5, EDGED: 6, MASKL: 7, MASKR: 15 },
};
const MEM_ACTS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 28]);     // the memory acts; SLOT (20) and DONE may not share a µI with them / a SLOT
const NO_DONE_ACTS = new Set([9, 10, 11, 22, 12, 26, 27, 29, 30, 31]);   // M4-4: the word unit's one-clock acts (LDPAT LDLC ANSB GWB STAT) would repeat while DONE stalls on OUTST   // RRD RWRF RWRR DECN COVQ: not gated by completion, they would repeat while DONE stalls on OUTST (F-87)
const ADDR_ACTS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 28]);   // acts whose address is RF[d]
const COND_COV = 8;
const FL_SRC = { EQ: 0, EDGEL: 1, EDGER: 2, NZ: 3, FRESH: 4, ANY: 5, ALL: 6, ROW: 7 };      // LDFL's sources other than N (d bit 3, K[2:0])
const ANS_SRC = { ROWB: 2, INK: 3, PAPER: 4, FLAGS: 5, PIXEL: 6, NEQ: 7, STOPPED: 8 };   // ANSB sources by name (0 and 1: a register's low and high byte)
const fail = (rule, msg) => { throw new Error(rule + ': ' + msg); };

// ---- encoding -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const FIELDS = [['seq', 33, 3], ['cond', 29, 4], ['op', 26, 3], ['d', 22, 4], ['rb', 18, 4], ['bm', 15, 3], ['act', 10, 5], ['K', 0, 10]];
export function encode(f) { let w = 0n; for (const [n, lo, bits] of FIELDS) { const v = BigInt(f[n] ?? 0); if (v < 0n || v >= (1n << BigInt(bits))) fail('FIELD', `${n} = ${v} does not fit ${bits} bits`); w |= v << BigInt(lo); } return w; }
export function decode(w) { const o = {}; for (const [n, lo, bits] of FIELDS) o[n] = Number((w >> BigInt(lo)) & ((1n << BigInt(bits)) - 1n)); return o; }
export const hex9 = (w) => w.toString(16).toUpperCase().padStart(9, '0');

// ---- parsing --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
function parseNumber(s, env) {
  s = s.trim(); if (/^-?(0x[0-9a-f]+|\d+)$/i.test(s)) return Number(s);
  if (/^-/.test(s) && env.equ.has(s.slice(1))) return -env.equ.get(s.slice(1));
  if (env.equ.has(s)) return env.equ.get(s);
  return null;
}
const splitArgs = (s) => s.split(',').map((x) => x.trim()).filter((x) => x.length);

function regOf(s, env, where) { s = s.trim(); if (!env.reg.has(s)) fail('REGISTER', `unknown register '${s}' (${where})`); return env.reg.get(s); }
function condOf(s, env) {
  s = s.trim(); if (env.flag.has(s)) return 16 + env.flag.get(s);
  if (s in NAMES.cond) return NAMES.cond[s];
  const n = parseNumber(s, env); if (n !== null && n >= 0 && n < 32) return n;
  fail('COND', `unknown condition '${s}'`);
}

// B operand: returns { bm, rb, K }
function parseB(s, env) {
  s = s.trim(); let m;
  if (/^BYTE\[RUN\]$/i.test(s)) return { bm: 2, rb: 0, K: 0x80 };   // F-211: the run the cover block counted, in dots
  if ((m = /^BYTE\[(PH|WH|P|W)(\w+)\]$/i.exec(s))) {
    const kind = m[1].toUpperCase(), idx = parseNumber(m[2], env); if (idx === null || idx < 0 || idx > 31) fail('BYTE', `bad byte index in '${s}'`);
    if (kind[0] === 'W' && idx > 15) fail('BYTE', `window byte index ${idx} over 15`);
    return { bm: 2, rb: 0, K: idx | (kind[0] === 'W' ? 0x20 : 0) | (kind.length === 2 ? 0x40 : 0) };
  }
  if ((m = /^CONST(?:\[(\d+)\]|\s+(\w+))$/i.exec(s))) { const k = m[1] !== undefined ? Number(m[1]) : NAMES.konst[m[2].toUpperCase()]; if (k === undefined || k < 0 || k > 7) fail('CONST', `unknown constant in '${s}'`); return { bm: 3, rb: 0, K: k }; }
  if ((m = /^(?:FUNC\s+|F\.)(\w+)\s*\(\s*(\w+)\s*\)$/i.exec(s))) {
    const f = /^\d+$/.test(m[1]) ? Number(m[1]) : NAMES.func[m[1].toUpperCase()]; if (f === undefined) fail('FUNC', `unknown function '${m[1]}'`);
    if (/^\d+$/.test(m[1]) && f === 7) fail('RESERVED', 'FUNC 7 by number is reserved: write MASKL or MASKR'); return { bm: 7, rb: regOf(m[2], env, 'FUNC'), K: f };
  }
  if ((m = /^(\w+)\s*<<\s*c$/.exec(s))) return { bm: 4, rb: regOf(m[1], env, '<<c'), K: 0 };
  if ((m = /^(\w+)\s*>>\s*3$/.exec(s))) return { bm: 5, rb: regOf(m[1], env, '>>3'), K: 0 };
  if ((m = /^(\w+)\s*<<\s*3$/.exec(s))) return { bm: 6, rb: regOf(m[1], env, '<<3'), K: 0 };
  const im = /^IMM\s+(.+)$/i.exec(s), n = parseNumber(im ? im[1] : s, env);
  if (n !== null) { if (n < -512 || n > 511) fail('IMM', `immediate ${n} outside -512..511`); return { bm: 1, rb: 0, K: n & 0x3FF }; }
  return { bm: 0, rb: regOf(s, env, 'B operand'), K: 0 };
}

// one microinstruction's text (without label and plant suffix) to its fields; labels stay as { label } until pass 2
function parseUI(text, env) {
  const f = { seq: 0, cond: 0, op: 0, d: 0, rb: 0, bm: 0, act: 0, K: 0 };
  const info = { label: null, kimm: false, isMovc: false, movcCond: 0, branchCond: null, dispatch: false, actName: null, hasD: false };
  const fields = text.split(';').map((x) => x.trim()).filter((x) => x.length);
  let sawOp = false, sawAct = false, sawSeq = false;
  const setD = (r, what) => { if (info.hasD && f.d !== r) fail('REGISTER', `${what} names register ${r} but the µI's d is ${f.d}`); f.d = r; info.hasD = true; };
  for (const fld of fields) {
    const w = /^[A-Za-z0-9_.]+/.exec(fld)?.[0] ?? '', head = w.split('.')[0].toUpperCase(), rest = fld.slice(w.length).trim();
    if (head in NAMES.op) {
      if (sawOp) fail('FORMAT', `two ops in one µI: '${fld}'`); sawOp = true; f.op = NAMES.op[head];
      if (head === 'MOVC') { info.isMovc = true; const c = w.split('.')[1]; if (c === undefined) fail('MOVC-COND', 'MOVC needs a condition (MOVC.cond)'); info.movcCond = condOf(c, env); if (info.movcCond >= 16) fail('MOVC-COND', `MOVC with condition ${c} (16 or more)`); f.cond = info.movcCond; }
      if (head !== 'NOP') {
        const a = splitArgs(rest); if (a.length !== 2) fail('FORMAT', `'${fld}' needs d, B`);
        setD(regOf(a[0], env, head), head);
        const b = parseB(a[1], env); f.bm = b.bm; f.rb = b.rb; f.K = b.K; info.kimm = [1, 2, 3, 7].includes(b.bm);
        if (head === 'MOV' || true) { /* every op takes B */ }
      } else if (rest) fail('FORMAT', `NOP takes no operands: '${fld}'`);
    } else if (head in NAMES.act || head === 'ACT') {
      if (sawAct) fail('FORMAT', `two acts in one µI: '${fld}'`); sawAct = true;
      let a = splitArgs(rest);
      if (head === 'ACT') { const n = parseNumber(a[0] ?? '', env); if (n === null || n < 0 || n > 31) fail('RESERVED', `bad act number '${a[0]}'`); f.act = n; info.actName = 'ACT'; if (n > 31) fail('RESERVED', `act ${n} is reserved`); continue; }
      f.act = NAMES.act[head]; info.actName = head;
      if (head === 'COVQ' && a.length === 2) { const q = { ROW: 1, RUN: 2, RUND: 6 }[a[1]]; if (!q) fail('FORMAT', `bad COVQ query '${a[1]}'`); f.K = q; info.actK = true; a = [a[0]]; }   // F-211: K[0] the cell's row, K[1] the run from the cell, K[2] leftwards
      if (ADDR_ACTS.has(f.act)) { if (a.length !== 1) fail('FORMAT', `${head} takes one register (the address)`); setD(regOf(a[0], env, head), head); }
      else if (head === 'LDFL' && a.length === 1 && a[0] === 'CNTOFF') { setD(15, 'LDFL'); }        // the line counter's off switch (value: N). d, not K: K is a branch's target
      else if (head === 'LDFL') {                                    // LDFL flag[, EQ]: EQ takes the record compare instead of N (d bit 3)
        let eq = 0; if (a.length === 2 && a[1] in FL_SRC) { eq = 8; if (FL_SRC[a[1]]) { f.K = FL_SRC[a[1]]; info.actK = true; } a = [a[0]]; }
        if (a.length !== 1) fail('FORMAT', 'LDFL takes a flag'); const n = env.flag.has(a[0]) ? env.flag.get(a[0]) : (/^FL(\d)$/i.test(a[0]) ? Number(a[0].slice(2)) : parseNumber(a[0], env)); if (n === null || n < 0 || n > 7) fail('FORMAT', `bad flag '${a[0]}'`); if (eq && n === 7) fail('FORMAT', 'LDFL 7, EQ is CNTOFF'); setD(n | eq, 'LDFL'); }
      else if (head === 'WWR') { if (a.length !== 2) fail('FORMAT', 'WWR takes reg, window byte index'); setD(regOf(a[0], env, 'WWR'), 'WWR'); const n = parseNumber(a[1], env); if (n === null || n < 0 || n > 15) fail('FORMAT', 'bad window byte index'); f.rb = n; info.wwrRb = true; }
      // G3 (FILL): operations of scld2_mc_fill (ANSB with K[8]) and LDPAT's other sources
      else if (['GROW', 'CARRY', 'MCLR', 'MACCZ', 'FDIR', 'FSET', 'WSEL', 'GSEED', 'MACC', 'RGET', 'RSET', 'RCLR'].includes(head)) {
        const takes = { FDIR: 'n', FSET: 'n', WSEL: 'n', GSEED: 'r', MACC: 'r', RGET: 'r', RSET: 'r', RCLR: 'r' }[head] ?? '';
        if (a.length !== takes.length) fail('FORMAT', `${head} takes ${takes === 'n' ? 'one number' : takes === 'r' ? 'one register' : 'no operands'}`);
        const code = { GROW: 0, FDIR: 1, CARRY: 2, GSEED: 3, MCLR: 4, MACC: 5, MACCZ: 5 | 16, FSET: 6, WSEL: 7, RGET: 8, RSET: 9, RCLR: 10 }[head]; let arg = 0;
        if (takes === 'r') setD(regOf(a[0], env, head), head);
        if (takes === 'n') { const n = parseNumber(a[0], env); if (n === null || n < 0 || n > 3) fail('FORMAT', `bad ${head} operand '${a[0]}'`); arg = n << 4; }
        f.K = 256 | code | arg; info.actK = true; info.needNop = true;
      }
      else if (head === 'LDPATO' || head === 'LDPATB') { if (a.length !== 1) fail('FORMAT', `${head} takes a register`); setD(regOf(a[0], env, head), head); f.K = head === 'LDPATO' ? 128 : 256; info.actK = true; info.needNop = true; }
      else if (head === 'LDPATP') { if (a.length) fail('FORMAT', 'LDPATP takes no operands'); f.K = 192; info.actK = true; info.needNop = true; }
      else if (head === 'LDPATR') { if (a.length !== 1) fail('FORMAT', 'LDPATR takes a register'); setD(regOf(a[0], env, head), head); f.K = 64; info.actK = true; info.needNop = true; }
      else if (head === 'LDLCR') { if (a.length !== 3) fail('FORMAT', 'LDLCR takes reg, regb, n'); setD(regOf(a[0], env, head), head); f.rb = regOf(a[1], env, head); const n = parseNumber(a[2], env); if (n === null || n < 1 || n > 3) fail('FORMAT', `bad LDLCR flags '${a[2]}'`); f.K = n; info.actK = true; info.wwrRb = true; info.needNop = true; }
      else if (head === 'LDRECP') { if (a.length) fail('FORMAT', 'LDRECP takes no operands'); f.K = 1; info.actK = true; }
      else if (head === 'LDPAT' || head === 'STAT') {                  // M4-4: K is the parameter index (LDPAT) or the status bits (STAT)
        if (a.length !== 1) fail('FORMAT', `${head} takes one number`); const n = parseNumber(a[0], env); if (n === null || n < 0 || n > (head === 'LDPAT' ? 31 : 3)) fail('FORMAT', `bad ${head} operand '${a[0]}'`);
        f.K = n; info.actK = true;
      }
      else if (head === 'LDLC') { if (a.length !== 2) fail('FORMAT', 'LDLC takes reg (ink and flags), regb (paper)'); setD(regOf(a[0], env, 'LDLC'), 'LDLC'); f.rb = regOf(a[1], env, 'LDLC'); info.wwrRb = true; }
      else if (head === 'ANSW') { if (a.length !== 0 && a.length !== 2) fail('FORMAT', 'ANSW takes no operands or reg, regb'); if (a.length === 2) { setD(regOf(a[0], env, 'ANSW'), 'ANSW'); f.rb = regOf(a[1], env, 'ANSW'); } info.wwrRb = true; }   // CS P-2: the hardware ignores both registers now (ANSW is the length strobe); the operands stay so the assembler's golden encodings stand
      else if (head === 'ANSB') {                                    // ANSB src, idx[, reg]: src a register (its low byte), H.reg (its high byte) or ROWB INK PAPER FLAGS PIXEL NEQ; reg the address register PIXEL and NEQ look at
        if (a.length < 2 || a.length > 3) fail('FORMAT', 'ANSB takes src, index[, reg]'); const idx = parseNumber(a[1], env); if (idx === null || idx < 0 || idx > 15) fail('FORMAT', `bad answer index '${a[1]}'`);
        let src, h; if (a[0].toUpperCase() in ANS_SRC) src = ANS_SRC[a[0].toUpperCase()]; else if ((h = /^H\.(\w+)$/.exec(a[0]))) { src = 1; setD(regOf(h[1], env, 'ANSB'), 'ANSB'); } else { src = 0; setD(regOf(a[0], env, 'ANSB'), 'ANSB'); }
        if (a[2] !== undefined) setD(regOf(a[2], env, 'ANSB'), 'ANSB');
        f.K = idx | (src << 4); info.actK = true;
      }
      else if (head === 'GWB') {                                     // GWB reg, n: n bit 0 also writes the packed word at RF[reg]; bit 1 takes the byte from RF[rb] (written as the optional third operand)
        if (a.length < 2 || a.length > 3) fail('FORMAT', 'GWB takes reg, n[, regb]'); setD(regOf(a[0], env, 'GWB'), 'GWB'); const n = parseNumber(a[1], env); if (n === null || n < 0 || n > 7) fail('FORMAT', `bad GWB flags '${a[1]}'`);
        f.K = n; info.actK = true; if (a[2] !== undefined) { f.rb = regOf(a[2], env, 'GWB'); info.wwrRb = true; }
      }
      else if (a.length) fail('FORMAT', `${head} takes no operands`);
      if (f.act === NAMES.act.LDFL || f.act === NAMES.act.WWR || f.act === NAMES.act.ANSW || f.act === NAMES.act.LDLC || (f.act === NAMES.act.GWB && info.wwrRb)) info.needNop = true;
      if (info.actK) info.kval = f.K;                                  // the act's own K: an op written after the act must not overwrite it
    } else if (head in NAMES.seq || head === 'SEQ') {
      if (sawSeq) fail('FORMAT', `two sequencer fields in one µI: '${fld}'`); sawSeq = true;
      const a = splitArgs(rest); let name = head;
      if (head === 'SEQ') { const n = parseNumber(a.shift() ?? '', env); if (n === null || n < 0 || n > 7) fail('RESERVED', 'bad SEQ number'); f.seq = n; name = Object.keys(NAMES.seq).find((k) => NAMES.seq[k] === n); }
      else f.seq = NAMES.seq[head];
      if (name === 'BT' || name === 'BF') {
        if (a.length !== 2) fail('FORMAT', `${name} takes cond, label`); const c = condOf(a[0], env); if (c > 31) fail('RESERVED', `condition ${c} is reserved`);
        f.cond = c & 15; info.branchCond = c; if (c >= 16) f.K |= 0x200; info.label = a[1];
      } else if (name === 'JMP' || name === 'CALL' || name === 'JMPD') {
        if (a.length !== 1) fail('FORMAT', `${name} takes a label`); info.label = a[0]; if (name === 'JMPD') info.dispatch = true;
      } else if (a.length) fail('FORMAT', `${name} takes no operands`);
      info.seqName = name;
    } else fail('FORMAT', `cannot read '${fld}'`);
  }
  // per-µI rules
  if (f.act === NAMES.act.COVQ && !info.actK && (info.kimm || [1, 2, 3, 4, 6].includes(f.seq))) fail('K-COVQ', 'COVQ reads K: a K operand, a branch, a jump or a call on its µI would choose the query');
  if (f.bm === 2 && (f.K & 0x80) && info.kimm && f.act !== NAMES.act.NONE) fail('RUN-ACT', `BYTE[RUN] stalls until the run is counted: no act on its µI (${info.actName})`);
  if (info.actK && info.kimm) fail('K-ACT', `${info.actName} uses K: a K operand (IMM, BYTE, CONST, FUNC) on the same µI would clash`);
  const branch = [1, 2, 3, 4, 6].includes(f.seq);
  if (branch && info.kimm) fail('K-BRANCH', `a K operand (IMM, BYTE, CONST, FUNC) with ${info.seqName}: K is the branch target`);
  if (branch && (f.act === NAMES.act.LDLC || f.act === NAMES.act.LDREC)) fail('K-BRANCH', `${info.actName}'s K bits choose its source: with ${info.seqName}, K is the branch target`);
  if (info.actK && branch) fail('K-BRANCH', `${info.actName} uses K: with ${info.seqName}, K is the branch target`);
  if (info.actK && f.K !== info.kval) fail('K-ACT', `${info.actName} uses K: an operation written after it on the µI overwrites it`);
  if (info.isMovc && (f.seq === 2 || f.seq === 3)) fail('MOVC-BRANCH', 'MOVC with BT or BF');
  if (info.isMovc && [1, 4, 6].includes(f.seq)) fail('MOVC-JMP', 'MOVC with JMP, CALL or JMPD (their cond field is address bit 10)');
  if (info.needNop && f.op !== 0) fail('NOP-ONLY', `${info.actName} needs op NOP`);
  if (f.act === NAMES.act.ANSCLR && !(f.bm === 2 && (f.K & 0x7F) === 14)) fail('ANSCLR-B', 'ANSCLR needs B = BYTE[P14] (parameter 14, low)');
  if (f.seq === 7 && (MEM_ACTS.has(f.act) || f.act === NAMES.act.SLOT || (f.act === NAMES.act.GWB && (f.K & 1)))) fail('DONE-MEM', 'DONE shares a µI with a memory act or SLOT');
  if (f.seq === 7 && NO_DONE_ACTS.has(f.act)) fail('DONE-ACT', `DONE shares a µI with ${info.actName} (not gated by completion: it would repeat while DONE stalls on OUTST)`);
  return { f, info };
}

// ---- the program ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export function assemble(source, opts = {}) {
  if (opts.random !== undefined) return randomProgram(opts.random);
  const env = { reg: new Map(), flag: new Map(), equ: new Map() };
  const labels = new Map(), uis = [], plants = new Map(), routines = []; let addr = 0, open = null, lineNo = 0;
  const lines = source.split('\n');
  for (const raw of lines) {
    lineNo++; let line = raw, plantPart = null;
    const pi = line.indexOf(';@PLANT'); if (pi >= 0) { plantPart = line.slice(pi + 7).trim(); line = line.slice(0, pi); }
    const ci = line.indexOf('#'); if (ci >= 0) line = line.slice(0, ci);
    line = line.trim(); if (!line && !plantPart) continue;
    let m;
    try {
      if (line.startsWith('.')) {
        const a = line.split(/\s+/);
        if (a[0] === '.reg') { const n = parseNumber(a[2] ?? '', env); if (n === null || n < 0 || n > 15) fail('REGISTER', `bad register number in '${line}'`); env.reg.set(a[1], n); }
        else if (a[0] === '.flag') { const n = parseNumber(a[2] ?? '', env); if (n === null || n < 0 || n > 7) fail('REGISTER', `bad flag number in '${line}'`); env.flag.set(a[1], n); }
        else if (a[0] === '.equ') { const n = parseNumber(a.slice(2).join(' '), env); if (n === null) fail('FORMAT', `bad .equ '${line}'`); env.equ.set(a[1], n); }
        else if (a[0] === '.org') { const n = parseNumber(a[1] ?? '', env); if (n === null || n < addr) fail('ORG', `.org ${a[1]} goes backwards or is unreadable (at ${addr})`); addr = n; }
        else if (a[0] === '.routine') { if (open) fail('FORMAT', 'nested .routine'); open = { name: a[1], start: addr, calls: new Set() }; routines.push(open); if (labels.has(a[1])) fail('LABEL', `label ${a[1]} defined twice`); labels.set(a[1], addr); }
        else if (a[0] === '.end') { if (!open) fail('FORMAT', '.end without .routine'); open.end = addr; open = null; }
        else fail('FORMAT', `unknown directive '${a[0]}'`);
        continue;
      }
      if ((m = /^([A-Za-z_]\w*)\s*:(.*)$/.exec(line))) { if (labels.has(m[1])) fail('LABEL', `label ${m[1]} defined twice`); labels.set(m[1], addr); line = m[2].trim(); }
      if (!line && !plantPart) continue;
      const { f, info } = parseUI(line, env);
      // an operation written after the branch on one line clears K, and with it the branch's condition bit 4 (conditions 16 and up): refused
      if (info.branchCond >= 16 && !(f.K & 0x200)) fail('COND-HI', 'a branch on condition 16 or higher is written after the operation on its line, not before it');
      const u = { addr, f, info, line: raw.trim(), lineNo, routine: open ? open.name : null };
      if (plantPart !== null) {
        const pm = /^(\w+)\s*:\s*(.*)$/.exec(plantPart); if (!pm) fail('FORMAT', `bad plant suffix '${plantPart}'`);
        const r = parseUI(pm[2], env); if (!plants.has(pm[1])) plants.set(pm[1], []); plants.get(pm[1]).push({ idx: uis.length, f: r.f, info: r.info, text: pm[2] });
      }
      uis.push(u); addr++;
      if (addr > ROM_WORDS) fail('SIZE', `program over ${ROM_WORDS} words (at line ${lineNo})`);
    } catch (e) { e.message = `line ${lineNo} (${raw.trim()}): ${e.message}`; throw e; }
  }
  if (open) fail('FORMAT', `.routine ${open.name} has no .end`);
  if (opts.plant !== undefined && !plants.has(opts.plant)) fail('PLANT-NAME', `no plant named '${opts.plant}' (have: ${[...plants.keys()].join(', ') || 'none'})`);
  const resolve = (info, f, at, where) => {
    if (info.label === null) return;
    let t = labels.get(info.label); if (t === undefined && /^\d+$/.test(info.label)) t = Number(info.label);
    if (t === undefined) fail('LABEL', `undefined label '${info.label}' (${where})`);
    if (f.seq === 2 || f.seq === 3) {   // BT, BF: inside the branch's own 512-word page; K[9] stays the condition's bit 4
      if (Math.floor(t / PAGE) !== Math.floor(at / PAGE)) fail('PAGE', `${info.label} (${t}) is outside the branch's page (the branch at ${at} is in page ${Math.floor(at / PAGE)}; BT and BF reach K[8:0] of their own page)`);
      f.K = (f.K & 0x200) | (t % PAGE);
    } else {   // JMP, CALL, JMPD: {cond[0], K[9:0]}; cond[0] is 0 while the ROM is 1,024 words
      if (t >= ROM_WORDS) fail('COND0', `target ${info.label} (${t}) is past the ROM's last word (${ROM_WORDS - 1}): there is no word there`);
      if (info.dispatch && t >= ROM_A) fail('DISPATCH', `JMPD target ${info.label} (${t}) must lie in words 0-${ROM_A - 1} (the dispatch table is in array A)`);
      if (info.dispatch && (t & 31)) fail('DISPATCH', `JMPD target ${info.label} (${t}) must be a multiple of 32`);
      f.K = t % ROM_A; f.cond = Math.floor(t / ROM_A);
    }
  };
  // the clean program
  const used = uis.length ? uis[uis.length - 1].addr + 1 : 0;
  const clean = uis.map((u) => { const f = { ...u.f }; try { resolve(u.info, f, u.addr, `line ${u.lineNo}`); } catch (e) { e.message = `line ${u.lineNo} (${u.line}): ${e.message}`; throw e; } return f; });
  checkProgram(uis, clean, routines, labels);
  const finalF = clean.map((f) => ({ ...f }));
  if (opts.plant !== undefined) {
    let changed = 0;
    for (const p of plants.get(opts.plant)) { const f = { ...p.f }; resolve(p.info, f, uis[p.idx].addr, `plant ${opts.plant}`); const before = encode(clean[p.idx]), after = encode(f); if (before !== after) changed++; finalF[p.idx] = f; }
    if (!changed) fail('PLANT-NOOP', `plant '${opts.plant}' changes no word`);
  }
  // the image: unwritten words are IDLE (NOP, JMP 1023), so a stray jump finds the idle loop
  const words = new Array(ROM_WORDS).fill(null).map(() => encode({ seq: 1, K: IDLE })), where = new Array(ROM_WORDS).fill(null);
  uis.forEach((u, i) => { words[u.addr] = encode(finalF[i]); where[u.addr] = u; });
  return { words, hex: words.map(hex9), used, count: uis.length, labels, plantNames: [...plants.keys()], plantWords: new Map([...plants].map(([k, v]) => [k, v.map((p) => uis[p.idx].addr)])), listing: words.map((w, a) => `${a.toString(16).padStart(3, '0')} ${hex9(w)} ${where[a] ? where[a].line : ''}`.trimEnd()) };
}

// whole-program rules (checked on the clean program only; plants are exempt: a plant may break a protocol on purpose)
function checkProgram(uis, fs, routines, labels) {
  const byAddr = new Map(uis.map((u, i) => [u.addr, i]));
  const where = (u) => `line ${u.lineNo} (${u.line})`;
  const falls = (f) => !(f.seq === 1 || f.seq === 4 || f.seq === 5 || f.seq === 6 || f.seq === 7);
  uis.forEach((u, i) => {
    const f = fs[i];
    if (u.addr === ROM_WORDS - 1 && falls(f)) fail('FALLOFF', `${where(u)}: the last word (${ROM_WORDS - 1}) falls through past the ROM`);
    // COV only right after a COVQ, and not by a µI with a memory act
    const testsCov = ((f.seq === 2 || f.seq === 3) && u.info.branchCond === COND_COV) || (u.info.isMovc && u.info.movcCond === COND_COV);
    if (testsCov) {
      const pj = byAddr.get(u.addr - 1);
      if (pj === undefined || fs[pj].act !== NAMES.act.COVQ || !falls(fs[pj])) fail('COV-ADJ', `${where(u)}: COV tested by a µI that does not directly follow a COVQ`);
      if (MEM_ACTS.has(f.act)) fail('COV-ADJ', `${where(u)}: the µI that tests COV carries a memory act`);
    }
    // nothing that uses REC (WRP, RWRR) and no second RRD right after an RRD, on the fall-through or the branch target
    if (f.act === NAMES.act.RRD) {
      const nexts = []; if (falls(f)) nexts.push(byAddr.get(u.addr + 1)); if ([1, 2, 3, 4].includes(f.seq)) nexts.push(byAddr.get(f.seq === 2 || f.seq === 3 ? Math.floor(u.addr / PAGE) * PAGE + (f.K & 0x1FF) : f.K + (f.cond & 1) * ROM_A));
      for (const j of nexts) if (j !== undefined && ([NAMES.act.WRP, NAMES.act.RWRR, NAMES.act.RRD].includes(fs[j].act) || (fs[j].act === NAMES.act.LDFL && (fs[j].d & 8)))) fail('REC-ADJ', `${where(u)}: a REC user or another RRD right after an RRD (${uis[j].line})`);
    }
  });
  // call depth and recursion: the call graph between routines; code outside any routine is '<top>'
  const rOf = (a) => { for (const r of routines) if (a >= r.start && a < r.end) return r.name; return null; };
  const edges = new Map();
  uis.forEach((u, i) => { if (fs[i].seq !== 4) return; const from = u.routine ?? '<top>', t = fs[i].K + (fs[i].cond & 3) * ROM_A, to = rOf(t) ?? `@${t}`; if (!edges.has(from)) edges.set(from, new Set()); edges.get(from).add(to); });
  const depth = (n, path) => { if (path.includes(n)) fail('RECURSION', `call cycle: ${[...path, n].join(' -> ')}`); let d = 0; for (const t of edges.get(n) ?? []) d = Math.max(d, 1 + depth(t, [...path, n])); return d; };
  for (const n of edges.keys()) { const d = depth(n, []); if (d > 3) fail('CALL-DEPTH', `call chain from ${n} is ${d} deep (the return stack holds 3)`); }
}

// ---- --random: 1,024 pseudo-random words, every value of every field present -------------------------------------------------------------------------------
function randomProgram(seed) {
  let s = (Number(seed) >>> 0) || 1; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const w = new Array(ROM_WORDS).fill(0n).map(() => { let x = 0n; for (const [, lo, bits] of FIELDS) x |= BigInt(Math.floor(rnd() * (1 << bits))) << BigInt(lo); return x; });
  let base = 0;
  for (const [n, lo, bits] of FIELDS) {
    if (bits > 5) { for (let b = 0; b < bits; b++) { w[base + 2 * b] |= 1n << BigInt(lo + b); w[base + 2 * b + 1] &= ~(1n << BigInt(lo + b)); } base += 2 * bits; continue; }
    for (let v = 0; v < (1 << bits); v++) { const i = base + v, mask = ((1n << BigInt(bits)) - 1n) << BigInt(lo); w[i] = (w[i] & ~mask) | (BigInt(v) << BigInt(lo)); }
    base += 1 << bits;
  }
  const r = { words: w, hex: w.map(hex9), used: ROM_WORDS, count: ROM_WORDS, labels: new Map(), plantNames: [], plantWords: new Map(), listing: w.map((x, a) => `${a.toString(16).padStart(3, '0')} ${hex9(x)} random`) };
  const miss = randomCoverage(w); if (miss.length) fail('COVERAGE', `random program lacks ${miss.join(', ')}`);
  return r;
}
export function randomCoverage(words) {
  const miss = [];
  for (const [n, lo, bits] of FIELDS) {
    const seen = new Set(words.map((x) => Number((x >> BigInt(lo)) & ((1n << BigInt(bits)) - 1n))));
    if (bits <= 5) { for (let v = 0; v < (1 << bits); v++) if (!seen.has(v)) miss.push(`${n}=${v}`); }
    else for (let b = 0; b < bits; b++) { if (!words.some((x) => (x >> BigInt(lo + b)) & 1n) || !words.some((x) => !((x >> BigInt(lo + b)) & 1n))) miss.push(`${n} bit ${b}`); }
  }
  return miss;
}

// ---- command line ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
if (import.meta.url === `file://${process.argv[1]}`) {
  const crypto = await import('node:crypto'), fs = await import('node:fs'), url = await import('node:url'), path = await import('node:path');
  const ROOT = url.fileURLToPath(new URL('../', import.meta.url)), a = process.argv.slice(2), opt = (n, d) => (a.includes(n) ? a[a.indexOf(n) + 1] : d);
  const out = path.resolve(ROOT, opt('--out', 'out/fpga/engine2')), random = opt('--random');
  fs.mkdirSync(out, { recursive: true });
  try {
    const src = random === undefined ? fs.readFileSync(path.resolve(ROOT, opt('--src', 'fpga/rtl/scld2/scld2_mc.uc')), 'utf8') : '';
    const r = assemble(src, random === undefined ? {} : { random });
    const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12), hexA = r.hex.slice(0, ROM_A).join('\n') + '\n', hexB = r.hex.slice(ROM_A).join('\n') + '\n';
    const oldA = fs.existsSync(out + '/ucode.hex') ? fs.readFileSync(out + '/ucode.hex', 'utf8') : null;
    fs.writeFileSync(out + '/ucode.hex', hexA); fs.writeFileSync(out + '/ucode_b.hex', hexB);
    console.log(`ucode.hex sha256 ${oldA === null ? '(none before)' : sha(oldA) + (oldA === hexA ? ' (same)' : ' -> ' + sha(hexA))}; ucode_b.hex ${sha(hexB)}`); fs.writeFileSync(out + '/ucode.lst', r.listing.join('\n') + '\n');
    for (const p of r.plantNames) { const q = assemble(src, { plant: p }); fs.writeFileSync(`${out}/ucode-PLANT_${p}.hex`, q.hex.slice(0, ROM_A).join('\n') + '\n'); fs.writeFileSync(`${out}/ucode-PLANT_${p}_b.hex`, q.hex.slice(ROM_A).join('\n') + '\n'); }
    console.log(`ucasm: ${random === undefined ? r.count + ' words used of ' + ROM_WORDS + ' (highest address ' + (r.used - 1) + ')' : 'random program, seed ' + random + ', ' + ROM_WORDS + ' words'}; ${r.plantNames.length} plants; wrote ${out}/ucode.hex`);
  } catch (e) { console.error('ucasm: ' + e.message); process.exit(1); }
}
