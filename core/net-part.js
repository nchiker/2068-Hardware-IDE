// The network as a part (INVENTED; docs/NETWORK.md, docs/NETWORK_PLAN.md section 5): registers $D0-$DF. What is behind
// it is a "host" object, so this file has no DOM and no network. Four handles, each with a 256-byte receive buffer.
// Built: the web, read only. The link between machines ("n:", step N3) is not: its commands answer error 10.
//
// Registers (read / write):
//   $D0 version (1)                          $D4 chosen handle 0-3 / choose one
//   $D1 status: b0 BUSY b1 ERROR b2 END      $D5-$D6 AVAIL, 0-256: bytes that may be read now
//       b3 ON (the switch) b4 WAITING (N3)   $D7 data: the address (a zero ends it) to a closed handle / the stream
//       b5 OPEN                              $D8 this machine's number (N3: reads 0, writes ignored)
//   $D2 last command / command               $D9-$DF kept, read 0
//   $D3 the chosen handle's error code
// Commands: 1 OPEN_WEB (bytes as they are), 2 OPEN_WEB_TEXT (LF and CR LF read as CR, TAB as a space, any other byte
// under 32 or over 127 as "?" so that no colour or position code reaches the screen, and a last line with no end gets one), 6 CLOSE, 7 ABORT (give up whatever the handle is doing and forget its address; never an
// error). 3 OPEN_LINK, 4 SEND, 5 RECEIVE, 8 LIST are N3's.
// Every error stays with its handle until the next command on it.
//
// Host (nothing here ever waits; `now` is the time in master ticks):
//   host.status()               -> { on, offs }            the switch, and how often it has been switched off. A 2068
//                                                          program cannot change it. A handle opened before a switch-off
//                                                          stays failed, even if the switch is on again when it looks.
//   host.web(address)           -> request                 starts a fetch of https://address and returns at once
//   host.opened(request, now)   -> true | PENDING | { error }
//   host.read(request, n, now)  -> Uint8Array of 1 to n bytes | an empty one: the end | PENDING | { error }
//   host.close(request)         stops it if it still runs, and frees it
// The host keeps the address rules and the time and size limits, in real time, outside the emulation.
//
// How it could be built in an FPGA: see docs/NETWORK.md. NOT designed or measured. Not tried on a Pi 400.
"use strict";

export const NET_PART_BIT = 8, NET_VERSION = 1;
export const NET = { version: 0xD0, status: 0xD1, command: 0xD2, error: 0xD3, handle: 0xD4, availLow: 0xD5, availHigh: 0xD6,
  data: 0xD7, number: 0xD8 };
export const NET_STATUS = { busy: 1, error: 2, end: 4, on: 8, waiting: 0x10, open: 0x20 };
export const NET_COMMAND = { openWeb: 1, openWebText: 2, openLink: 3, send: 4, receive: 5, close: 6, abort: 7, list: 8 };
export const NET_ERROR = { off: 1, notFound: 2, refused: 3, tooBig: 4, failed: 5, noHandle: 6, underrun: 7, state: 8, notBuilt: 10 };
export const NET_HANDLES = 4, NET_PIECE = 256, ADDRESS_MAX = 255;
export const PENDING = Symbol('pending');
const TAB = 9, CR = 13, LF = 10, SPACE = 32, QUESTION = 63;

// A machine with the switch off for good: boot checks, benchmarks and tests that ask for no network.
export const createOffNet = () => ({
  status: () => ({ on: false }),
  web: () => null,
  opened: () => ({ error: NET_ERROR.off }),
  read: () => ({ error: NET_ERROR.off }),
  close: () => {},
});

const newHandle = () => ({ state: 'closed', err: 0, request: null, text: false, buf: new Uint8Array(NET_PIECE), len: 0, idx: 0,
  ended: false, afterCr: false, last: -1, offs: 0, address: [], addressDone: false, addressBad: false });

export function createNetPart(host = createOffNet()) {
  const handles = Array.from({ length: NET_HANDLES }, newHandle);
  let selected = 0, lastCommand = 0, now = 0;
  const chosen = () => handles[selected] ?? null;
  const on = () => host.status().on === true;
  const offs = () => host.status().offs ?? 0;

  // The handle goes back to closed; error stays to be read.
  function drop(h, error = 0) {
    if (h.state !== 'closed') host.close(h.request);
    Object.assign(h, newHandle(), { err: error });
  }

  // Text mode: what the program reads for these bytes of the file. Never more bytes than came in.
  function asText(h, bytes) {
    let n = 0;
    for (const byte of bytes) {
      const skip = byte === LF && h.afterCr;
      h.afterCr = byte === CR;
      if (!skip) h.buf[n++] = byte === LF || byte === CR ? CR : byte === TAB ? SPACE : byte < SPACE || byte > 127 ? QUESTION : byte;
    }
    if (n) h.last = h.buf[n - 1];
    return n;
  }

  function fill(h) {
    while (h.idx >= h.len && !h.ended && !h.err) {
      const r = host.read(h.request, NET_PIECE, now);
      if (r === PENDING) return;
      if (!(r instanceof Uint8Array) || r.length > NET_PIECE) { h.err = r?.error ?? NET_ERROR.failed; return; }
      h.idx = 0;
      h.len = 0;
      if (r.length === 0) {
        h.ended = true;
        if (h.text && h.last >= 0 && h.last !== CR) { h.buf[0] = CR; h.len = 1; }
      } else if (h.text) h.len = asText(h, r);
      else { h.buf.set(r); h.len = r.length; }
    }
  }

  function settle(h) {
    if (h.state === 'closed') return;
    if (!on() || offs() !== h.offs) {                         // the switch went off: an open that waits fails, a stream stops
      if (h.state === 'opening') drop(h, NET_ERROR.off);
      else h.err ||= NET_ERROR.off;
      return;
    }
    if (h.state === 'opening') {
      const r = host.opened(h.request, now);
      if (r === PENDING) return;
      if (r !== true) { drop(h, r?.error ?? NET_ERROR.failed); return; }
      h.state = 'read';
    }
    fill(h);
  }
  const settleChosen = (at) => { now = Math.max(now, at ?? now); const h = chosen(); if (h) settle(h); return h; };

  const avail = (h) => (h && h.state === 'read' && !h.err ? h.len - h.idx : 0);
  const busy = (h) => h.state === 'opening' || (h.state === 'read' && !h.err && !h.ended && h.idx >= h.len);

  function status() {
    const h = chosen(), power = on() ? NET_STATUS.on : 0;
    if (!h) return power | NET_STATUS.error;
    return power | (busy(h) ? NET_STATUS.busy : 0) | (h.err ? NET_STATUS.error : 0) | (h.state === 'read' && h.ended && h.idx >= h.len ? NET_STATUS.end : 0)
      | (h.state !== 'closed' ? NET_STATUS.open : 0);
  }

  function open(h, text) {
    if (h.state !== 'closed') { h.err = NET_ERROR.state; return; }
    const address = h.addressDone && !h.addressBad && h.address.length ? String.fromCharCode(...h.address) : null;
    if (!on()) { h.err = NET_ERROR.off; return; }
    if (address === null) { h.err = NET_ERROR.refused; return; }
    Object.assign(h, { state: 'opening', text, offs: offs(), request: host.web(address) });
  }

  function command(c) {
    lastCommand = c;
    const h = chosen();
    if (!h) return;
    if (c === NET_COMMAND.abort) { drop(h); return; }
    h.err = 0;
    if (c === NET_COMMAND.openWeb || c === NET_COMMAND.openWebText) open(h, c === NET_COMMAND.openWebText);
    else if (c === NET_COMMAND.close) { if (h.state === 'closed') h.err = NET_ERROR.state; else drop(h); }
    else h.err = c === NET_COMMAND.openLink || c === NET_COMMAND.send || c === NET_COMMAND.receive || c === NET_COMMAND.list ? NET_ERROR.notBuilt : NET_ERROR.state;
    h.address = []; h.addressDone = false; h.addressBad = false;     // an address waits for the one command that takes it
    settle(h);
  }

  function putByte(h, value) {
    if (!h) return;
    if (h.state !== 'closed') { h.err = NET_ERROR.state; return; }   // the web is read only
    if (h.addressDone) h.addressBad = true;                          // a zero inside the address: nothing is cut short
    else if (value === 0) h.addressDone = true;
    else if (h.address.length < ADDRESS_MAX) h.address.push(value);
    else h.addressBad = true;
  }

  function getByte(h) {
    if (!h || h.state !== 'read') { if (h) h.err = NET_ERROR.state; return 0; }
    if (h.err) return 0;
    if (h.idx >= h.len) { h.err = NET_ERROR.underrun; return 0; }
    const value = h.buf[h.idx++];
    fill(h);
    return value;
  }

  return {
    name: 'network', bit: NET_PART_BIT, registers: [0xD0, 0xDF], host, handles,
    tick(at) { now = Math.max(now, at ?? now); for (const h of handles) settle(h); },     // once a frame
    reset() {
      for (const h of handles) drop(h);
      selected = 0; lastCommand = 0;
    },
    read(r, at) {
      if (r === NET.version) return NET_VERSION;
      const h = settleChosen(at);
      if (r === NET.status) return status();
      if (r === NET.command) return lastCommand;
      if (r === NET.error) return h ? h.err : NET_ERROR.noHandle;
      if (r === NET.handle) return selected;
      if (r === NET.availLow) return avail(h) & 0xFF;
      if (r === NET.availHigh) return avail(h) >> 8;
      if (r === NET.data) return getByte(h);
      return 0;
    },
    write(r, value, at) {
      settleChosen(at);
      if (r === NET.command) command(value);
      else if (r === NET.handle) selected = value;
      else if (r === NET.data) putByte(chosen(), value);
    },
  };
}
