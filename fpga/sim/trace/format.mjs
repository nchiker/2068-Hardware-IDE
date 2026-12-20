// The trace format, version 1 (fpga/F3_BRIEF.md section 3). Shared by the JS writer, the compare and the tests; the bench
// (trace_bench.cpp) writes the same bytes. Both files of a trace (P.rows and P.ins) are a header and fixed-size little-endian records.
"use strict";
import { readFileSync } from 'node:fs';

// 1,024 bytes (F-22, fpga/DECISIONS.md; the brief said 256, the fields measure 394 JS and 477 HDL). Compact JSON padded with spaces, last byte
// \n. This is the one constant (the bench takes the length of the JS header it reads, by its newline).
export const HEADER_BYTES = 1024;
export const ROW_BYTES = 8;
export const REC_BYTES = 36;
export const VERSION = 1;
export const VERSION_TICKS = 2;      // F10 (fpga/F10_BRIEF.md 2.6, F-99): one row a machine tick (header tpr 1), the row layout of version 1 and the new flag CE; version 1 stays for every 1x scenario
export const RAM_BYTES = 49152, INPUT_BYTES = 16, FRAME_BYTES = 640 * 240;   // .ram, .ramend; a .inputs record; one frame of .frames (F4_BRIEF.md 6.2)
export const TICKS_PER_ROW = 8;
export const FRAME_TICKS = 469504;

// flags (u16) of a row: outputs in bits 0-6, inputs in bits 8-10
export const RD = 1, WR = 2, MREQ = 4, IORQ = 8, M1 = 16, RFSH = 32, HALT = 64;
export const INT = 256, STOP = 512, NMI = 1024, CE = 2048;       // CE (version 2 only): the CPU's clock enable fires at the end of this tick
export const PIN_MASK = RD | WR | MREQ | IORQ;
export const OUT_FLAGS = 0x7F, IN_FLAGS = INT | STOP | NMI;      // CE is an output of the machine (version 2): compared as the clock's own
export const rowTicks = (header) => header.ticksPerRow ?? TICKS_PER_ROW;

// cycle of a row (JS rows)
export const C_FETCH = 1, C_READ = 2, C_WRITE = 3, C_IDLE = 4, C_IN = 5, C_OUT = 6, C_ACK = 7;
export const CYCLE_NAMES = ['', 'fetch', 'read', 'write', 'idle', 'in', 'out', 'acknowledge'];
// type of a record
export const T_INSTRUCTION = 0, T_ACK = 1, T_HALT = 3;
export const TYPE_NAMES = { 0: 'instruction', 1: 'acknowledge', 3: 'halted cycle' };
// bits of a record's state byte
export const S_IFF1 = 1, S_IFF2 = 2, S_EI = 16, S_Q = 32, S_HALTED = 64, S_NOREGS = 128;   // IM is bits 2-3
export const REG_NAMES = ['PC', 'SP', 'AF', 'BC', 'DE', 'HL', 'IX', 'IY', "AF'", "BC'", "DE'", "HL'", 'WZ'];   // u16 each, bytes 6-31
export const OFF_I = 32, OFF_R = 33;                                       // u8 each

// the pins of one row as the recorder in tests/z80-bus.js writes them: 'r-m-'
export const pinsOf = (flags) => (flags & RD ? 'r' : '-') + (flags & WR ? 'w' : '-') + (flags & MREQ ? 'm' : '-') + (flags & IORQ ? 'i' : '-');
export const PIN_FLAGS = { '----': 0, 'r-m-': RD | MREQ, '-wm-': WR | MREQ, 'r--i': RD | IORQ, '-w-i': WR | IORQ };

// ---- the header ----
export function makeHeader(fields) {
  const text = JSON.stringify(fields);
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length > HEADER_BYTES - 1) throw new Error('trace header is ' + bytes.length + ' bytes, longer than ' + (HEADER_BYTES - 1));
  const out = Buffer.alloc(HEADER_BYTES, 0x20);
  bytes.copy(out); out[HEADER_BYTES - 1] = 0x0A;
  return out;
}
export function parseHeader(buf, name = 'trace file') {
  if (buf.length < HEADER_BYTES || buf[HEADER_BYTES - 1] !== 0x0A) throw new Error(name + ': no ' + HEADER_BYTES + '-byte header');
  let h;
  try { h = JSON.parse(buf.subarray(0, HEADER_BYTES).toString('utf8')); } catch (e) { throw new Error(name + ': header is not JSON'); }
  if (h.format !== 'ts2068-trace') throw new Error(name + ': not a ts2068 trace');
  if (h.version !== VERSION && h.version !== VERSION_TICKS) throw new Error(name + ': trace version ' + h.version + ', this tool reads ' + VERSION + ' and ' + VERSION_TICKS);
  if ((h.version === VERSION_TICKS) !== (h.ticksPerRow === 1)) throw new Error(name + ': version ' + h.version + ' with ticksPerRow ' + h.ticksPerRow);
  return h;
}
// Reads P.rows or P.ins whole: { header, data (a Buffer), count }.
export function readTraceFile(path, kind) {
  const buf = readFileSync(path);
  const header = parseHeader(buf, path);
  if (header.kind !== kind) throw new Error(path + ': kind is ' + header.kind + ', expected ' + kind);
  const size = kind === 'rows' ? ROW_BYTES : REC_BYTES, body = buf.length - HEADER_BYTES;
  if (body % size !== 0) throw new Error(path + ': size is not a whole number of records');
  return { header, data: buf, count: body / size };
}
// Reads one of the F4 files whole and returns its body: P.ram, P.ramend (RAM_BYTES), P.frames (FRAME_BYTES a frame), P.inputs (INPUT_BYTES a record).
export function readFileKind(path, kind) {
  const buf = readFileSync(path), header = parseHeader(buf, path);
  if (header.kind !== kind) throw new Error(path + ': kind is ' + header.kind + ', expected ' + kind);
  return buf.subarray(HEADER_BYTES);
}
// The header bytes of a file (for tools that read the body separately).
export const readFileHeaderBytes = (path) => readFileSync(path).subarray(0, HEADER_BYTES);
export const readTrace = (prefix) => ({ rows: readTraceFile(prefix + '.rows', 'rows'), ins: readTraceFile(prefix + '.ins', 'ins') });

// ---- rows: 8 bytes at data[HEADER_BYTES + 8 k] ----
export const rowOffset = (k) => HEADER_BYTES + k * ROW_BYTES;
export function putRow(b, o, addr, dout, din, flags, cycle, pos) {
  b[o] = addr & 255; b[o + 1] = (addr >> 8) & 255; b[o + 2] = dout; b[o + 3] = din;
  b[o + 4] = flags & 255; b[o + 5] = (flags >> 8) & 255; b[o + 6] = cycle; b[o + 7] = pos;
}
export const getAddr = (b, o) => b[o] | (b[o + 1] << 8);
export const getFlags = (b, o) => b[o + 4] | (b[o + 5] << 8);
export function unpackRow(b, o) {
  return { addr: getAddr(b, o), dout: b[o + 2], din: b[o + 3], flags: getFlags(b, o), cycle: b[o + 6], pos: b[o + 7] };
}

// ---- records: 36 bytes at data[HEADER_BYTES + 36 n] ----
export const recOffset = (n) => HEADER_BYTES + n * REC_BYTES;
export const getRecRow = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
// regs: an array of 13 u16 (REG_NAMES order), then i, r
export function putRecord(b, o, row, type, state, regs13, i, r) {
  b[o] = row & 255; b[o + 1] = (row >>> 8) & 255; b[o + 2] = (row >>> 16) & 255; b[o + 3] = (row >>> 24) & 255;
  b[o + 4] = type; b[o + 5] = state;
  for (let n = 0; n < 13; n++) { b[o + 6 + 2 * n] = regs13[n] & 255; b[o + 7 + 2 * n] = (regs13[n] >> 8) & 255; }
  b[o + OFF_I] = i; b[o + OFF_R] = r; b[o + 34] = 0; b[o + 35] = 0;
}
export function unpackRecord(b, o) {
  const regs = [];
  for (let n = 0; n < 13; n++) regs.push(b[o + 6 + 2 * n] | (b[o + 7 + 2 * n] << 8));
  return { row: getRecRow(b, o), type: b[o + 4], state: b[o + 5], regs, i: b[o + OFF_I], r: b[o + OFF_R] };
}
export const imOf = (state) => (state >> 2) & 3;
export const stateByte = (iff1, iff2, im, ei, q, halted) => (iff1 ? S_IFF1 : 0) | (iff2 ? S_IFF2 : 0) | ((im & 3) << 2) | (ei ? S_EI : 0) | (q ? S_Q : 0) | (halted ? S_HALTED : 0);
