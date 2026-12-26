// Ours (network E1), MIT. The wire between the machine and the helper board (fpga/NET_WIRE.md): the numbers, and a decoder of its frames. The Z80's side is
// fpga/store/net.inc, the helper's fpga/pico/net_helper/ (C++) and net-helper.mjs (the pretend one). Plain data, no board.
"use strict";

export const QSYNC = 0x5A, ASYNC = 0xA5, WIRE_VERSION = 1;
export const OP = { hello: 1, web: 2, opened: 3, read: 4, close: 5, link: 6, push: 7, send: 8, finish: 9, sent: 10, receive: 11,
  drop: 12, list: 13, claim: 14, result: 15, number: 16 };
export const STATUS = { ok: 0, pending: 1, end: 2, error: 0x80 };
export const HELLO_NEW = 1, HELLO_RESET = 2;
export const QUESTION_MOST = 260, ANSWER_MOST = 140;
export const GAP_MS = 100;                       // a frame cut off for this long is forgotten

const sumOf = (bytes) => bytes.reduce((n, b) => (n + b) & 0xFF, 0);
export function frame(sync, seq, op, data) {
  const body = [seq, op, data.length & 0xFF, data.length >> 8, ...data];
  return Uint8Array.from([sync, ...body, (-sumOf(body)) & 0xFF]);
}
export const question = (seq, op, data = []) => frame(QSYNC, seq, op, data);
export const answer = (seq, op, status, number, data = []) => frame(ASYNC, seq, op, [status, number, ...data]);

// Bytes in, whole good questions out: { seq, op, data }. A wrong sum or length, or a silence, throws the frame away.
export function createDecoder(sync = QSYNC, most = QUESTION_MOST) {
  let got = [], last = 0;
  return (byte, ms = 0) => {
    if (got.length && ms - last > GAP_MS) got = [];
    last = ms;
    if (!got.length && byte !== sync) return null;
    got.push(byte);
    if (got.length < 5) return null;
    const n = got[3] | (got[4] << 8);
    if (n > most) { got = []; return null; }
    if (got.length < 6 + n) return null;
    const whole = got;
    got = [];
    return sumOf(whole.slice(1)) === 0 ? { seq: whole[1], op: whole[2], data: Uint8Array.from(whole.slice(5, 5 + n)) } : null;
  };
}
