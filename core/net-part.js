// The network as a part (INVENTED; docs/NETWORK.md, docs/NETWORK_PLAN.md section 5): registers $D0-$DF. What is behind
// it is a "host" object, so this file has no DOM and no network. Four handles, each with a 256-byte receive buffer.
//
// Registers (read / write):
//   $D0 version (1)                          $D4 chosen handle 0-3 / choose one
//   $D1 status: b0 BUSY b1 ERROR b2 END      $D5-$D6 AVAIL, 0-256: bytes that may be read now
//       b3 ON (the switch)                   $D7 data: to a closed handle the address (a zero ends it); then the stream
//       b4 WAITING (the other end is full)   $D8 this machine's number (0: none) / take this one, on a closed handle
//       b5 OPEN                              $D9 XOR of every byte through $D7 of the handle / any write clears it
//   $D2 last command / command               $DA-$DF kept, read 0
//   $D3 the chosen handle's error code
// Commands:
//   1 OPEN_WEB (bytes as they are), 2 OPEN_WEB_TEXT (LF and CR LF read as CR, TAB as a space, any other byte under 32 or
//     over 127 as "?", so that no colour or position code reaches the screen, and a last line with no end gets one)
//   3 OPEN_LINK (lines of text, both ways), 10 OPEN_FILE_LINK (a program): the address is the other machine's number in
//     digits, 0 = all (a program cannot go to all). Bytes written are the message; a CR written to a text link sends it.
//   4 SEND: the message written is complete.  5 RECEIVE: bring what has come (a text link: the next piece; a program:
//     the next program, whole). BUSY until it is there; it is only looked for while the program looks. A byte written to
//     the link, a SEND or a CLOSE ends a RECEIVE that is still waiting.
//   6 CLOSE (a link first sends what is left and its end mark: BUSY meanwhile. If they do not arrive, the error stays and
//     the link stays open: the next CLOSE, with nothing written in between, just closes it).  7 ABORT (give up whatever the handle is
//     doing and forget its address; never an error).  8 LIST: this machine's number, then the others'.
//   9 DROP: a link stays open, but the message being written and any waiting are given up.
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
// and, for the link between machines (app/link-host.js; a host without these answers error 10):
//   host.link(number, file)     -> link                    host.push(link, byte) -> false when the message is too big
//   host.send(link), host.finish(link) (CLOSE), host.sent(link) -> true | PENDING | { error }, host.waiting(link)
//   host.receive(link, n)       -> Uint8Array | null: an end mark, or the program's end | PENDING
//   host.owes(link) (whether CLOSE would send anything), host.drop(link), host.number(), host.list() and host.claim(n) -> { result: PENDING | bytes or true | { error } }
// The host keeps the mailbox, the address rules and the time and size limits, in real time, outside the emulation.
//
// How it could be built in an FPGA: see docs/NETWORK.md. NOT designed or measured. Not tried on a Pi 400.
"use strict";

export const NET_PART_BIT = 8, NET_VERSION = 1;
export const NET = { version: 0xD0, status: 0xD1, command: 0xD2, error: 0xD3, handle: 0xD4, availLow: 0xD5, availHigh: 0xD6,
  data: 0xD7, number: 0xD8, xor: 0xD9 };
export const NET_STATUS = { busy: 1, error: 2, end: 4, on: 8, waiting: 0x10, open: 0x20 };
export const NET_COMMAND = { openWeb: 1, openWebText: 2, openLink: 3, send: 4, receive: 5, close: 6, abort: 7, list: 8, drop: 9, openFileLink: 10 };
export const NET_ERROR = { off: 1, notFound: 2, refused: 3, tooBig: 4, failed: 5, noHandle: 6, underrun: 7, state: 8, nobody: 9, notBuilt: 10, taken: 11 };
export const NET_HANDLES = 4, NET_PIECE = 256, ADDRESS_MAX = 255, NET_NUMBERS = 64;
export const PENDING = Symbol('pending');
const PRINT_COMMA = 6, TAB = 9, CR = 13, LF = 10, SPACE = 32, QUESTION = 63;

// A machine with the switch off for good: boot checks, benchmarks and tests that ask for no network.
export const createOffNet = () => ({
  status: () => ({ on: false }),
  web: () => null,
  opened: () => ({ error: NET_ERROR.off }),
  read: () => ({ error: NET_ERROR.off }),
  close: () => {},
});

const newHandle = () => ({ state: 'closed', err: 0, request: null, text: false, buf: new Uint8Array(NET_PIECE), len: 0, idx: 0,
  ended: false, afterCr: false, last: -1, offs: 0, address: [], addressDone: false, addressBad: false,
  link: null, file: false, wanting: false, tx: null, closeFailed: false, xor: 0 });

export function createNetPart(host = createOffNet()) {
  const handles = Array.from({ length: NET_HANDLES }, newHandle);
  let selected = 0, lastCommand = 0, now = 0;
  const chosen = () => handles[selected] ?? null;
  const on = () => host.status().on === true;
  const offs = () => host.status().offs ?? 0;

  // The handle goes back to closed; error stays to be read.
  function drop(h, error = 0) {
    if (h.state === 'opening' || h.state === 'read') host.close(h.request);
    if (h.state === 'link') host.drop(h.link);
    Object.assign(h, newHandle(), { err: error });
  }

  // Text mode: what the program reads for these bytes. Never more bytes than came in. From another 2068 (own) the
  // characters over 127 are its own, and the comma of PRINT is a space.
  function asText(h, bytes, own = false) {
    let n = 0;
    for (const byte of bytes) {
      const skip = byte === LF && h.afterCr;
      h.afterCr = byte === CR;
      if (skip) continue;
      h.buf[n++] = byte === LF || byte === CR ? CR : byte === TAB || (own && byte === PRINT_COMMA) ? SPACE
        : byte < SPACE || (byte > 127 && !own) ? QUESTION : byte;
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

  // CLOSE could not deliver: the handle stays the link's, so that no other OPEN takes it while its stream is still there.
  function notDelivered(h, error) {
    host.drop(h.link);
    Object.assign(h, { tx: null, wanting: false, closeFailed: true, err: error });
  }

  // looking: the program is asking (a register read). Only then is something taken out of the mailbox.
  function settleLink(h, looking) {
    if (h.tx) {
      const r = host.sent(h.link);
      if (r === PENDING) return;
      const error = r === true ? 0 : r?.error ?? NET_ERROR.failed;
      if (h.tx === 'close') {
        if (error) notDelivered(h, error);
        else drop(h);
        return;
      }
      h.tx = null;
      if (error) { h.err = error; host.drop(h.link); }
      return;
    }
    while (looking && h.wanting && h.idx >= h.len && !h.ended && !h.err) {
      const r = host.receive(h.link, NET_PIECE);
      if (r === PENDING) return;
      h.idx = 0;
      h.len = 0;
      if (r === null) { h.ended = true; h.wanting = false; return; }
      if (h.file) { h.buf.set(r); h.len = r.length; return; }
      h.len = asText(h, r, true);
      if (h.len) h.wanting = false;                          // a line's next piece is asked for again
    }
  }

  function settle(h, looking = false) {
    if (h.state === 'closed') return;
    if (!on() || offs() !== h.offs) {                         // the switch went off: what waits fails, a stream stops
      if (h.state === 'read') h.err ||= NET_ERROR.off;
      else if (h.state === 'link' && h.tx === 'close') notDelivered(h, NET_ERROR.off);
      else if (h.state === 'link') { h.err ||= NET_ERROR.off; h.tx = null; h.wanting = false; }
      else drop(h, NET_ERROR.off);
      return;
    }
    if (h.state === 'link') { settleLink(h, looking); return; }
    if (h.state === 'list' || h.state === 'claim') {
      const r = h.request.result;
      if (r === PENDING || h.ended) return;
      if (r === true) drop(h);
      else if (!(r instanceof Uint8Array)) drop(h, r?.error ?? NET_ERROR.failed);
      else { h.buf.set(r); h.len = r.length; h.ended = true; }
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
  const settleChosen = (at, looking) => { now = Math.max(now, at ?? now); const h = chosen(); if (h) settle(h, looking); return h; };

  const readable = (h) => h.state === 'read' || h.state === 'link' || h.state === 'list';
  const avail = (h) => (h && readable(h) && !h.err ? h.len - h.idx : 0);
  const drained = (h) => !h.err && !h.ended && h.idx >= h.len;
  const busy = (h) => h.state === 'opening' || h.state === 'claim' || ((h.state === 'read' || h.state === 'list') && drained(h))
    || (h.state === 'link' && (h.tx !== null || (h.wanting && drained(h))));

  function status() {
    const h = chosen(), power = on() ? NET_STATUS.on : 0;
    if (!h) return power | NET_STATUS.error;
    return power | (busy(h) ? NET_STATUS.busy : 0) | (h.err ? NET_STATUS.error : 0) | (readable(h) && h.ended && h.idx >= h.len ? NET_STATUS.end : 0)
      | (h.state === 'link' && h.tx && host.waiting(h.link) ? NET_STATUS.waiting : 0) | (h.state !== 'closed' ? NET_STATUS.open : 0);
  }

  const addressOf = (h) => (h.addressDone && !h.addressBad && h.address.length ? String.fromCharCode(...h.address) : null);

  function openWeb(h, text) {
    if (h.state !== 'closed') { h.err = NET_ERROR.state; return; }
    const address = addressOf(h);
    if (!on()) { h.err = NET_ERROR.off; return; }
    if (address === null) { h.err = NET_ERROR.refused; return; }
    Object.assign(h, { state: 'opening', text, offs: offs(), request: host.web(address) });
  }

  // What every use of the link needs: a closed handle, a host that links, the switch.
  function mayLink(h, call) {
    if (h.state !== 'closed') h.err = NET_ERROR.state;
    else if (!host[call]) h.err = NET_ERROR.notBuilt;
    else if (!on()) h.err = NET_ERROR.off;
    else return true;
    return false;
  }

  function openLink(h, file) {
    if (!mayLink(h, 'link')) return;
    const address = addressOf(h), number = /^[0-9]{1,2}$/.test(address ?? '') ? Number(address) : null;
    if (number === null || number > NET_NUMBERS || (file && number === 0)) { h.err = NET_ERROR.refused; return; }
    Object.assign(h, { state: 'link', file, offs: offs(), link: host.link(number, file) });
  }

  const COMMANDS = {
    [NET_COMMAND.openWeb]: (h) => openWeb(h, false),
    [NET_COMMAND.openWebText]: (h) => openWeb(h, true),
    [NET_COMMAND.openLink]: (h) => openLink(h, false),
    [NET_COMMAND.openFileLink]: (h) => openLink(h, true),
    [NET_COMMAND.send]: (h) => {
      if (h.state !== 'link' || h.tx) h.err = NET_ERROR.state;
      else { host.send(h.link); h.tx = 'send'; h.wanting = false; }
    },
    [NET_COMMAND.receive]: (h) => {
      if (h.state === 'link') { h.wanting = true; if (!h.file) h.ended = false; }
      else if (h.state !== 'read') h.err = NET_ERROR.state;          // a web file comes by itself
    },
    [NET_COMMAND.close]: (h) => {
      if (h.state === 'closed') h.err = NET_ERROR.state;
      else if (h.state !== 'link' || h.closeFailed) drop(h);
      else if ((!on() || offs() !== h.offs) && host.owes?.(h.link) === false) drop(h);    // nothing to deliver
      else if (h.tx !== 'close') {
        if (h.tx) host.drop(h.link);
        host.finish(h.link);
        h.tx = 'close';
        h.wanting = false;
      }
    },
    [NET_COMMAND.list]: (h) => {
      if (mayLink(h, 'list')) Object.assign(h, { state: 'list', offs: offs(), request: host.list() });
    },
  };

  function command(c) {
    lastCommand = c;
    const h = chosen();
    if (!h) return;
    if (c === NET_COMMAND.abort) { drop(h); return; }
    if (c === NET_COMMAND.drop) {                                    // a link only: a web file's failure stays
      if (h.state === 'link') { host.drop(h.link); h.closeFailed ||= h.tx === 'close'; h.tx = null; h.wanting = false; h.err = 0; }
      return;
    }
    h.err = 0;
    if (COMMANDS[c]) COMMANDS[c](h);
    else h.err = NET_ERROR.state;
    h.address = []; h.addressDone = false; h.addressBad = false;     // an address waits for the one command that takes it
    settle(h);
  }

  function putByte(h, value) {
    if (!h) return;
    if (h.state === 'link') {
      if (h.err) return;
      if (h.tx) { h.err = NET_ERROR.state; return; }
      h.wanting = false;                                              // writing ends a RECEIVE still waiting
      if (!host.push(h.link, value)) { h.err = NET_ERROR.tooBig; host.drop(h.link); return; }
      h.closeFailed = false;                                          // something new to send
      h.xor ^= value;
      if (!h.file && value === CR) { host.send(h.link); h.tx = 'send'; settle(h); }
      return;
    }
    if (h.state !== 'closed') { h.err = NET_ERROR.state; return; }   // the web is read only
    if (h.addressDone) h.addressBad = true;                          // a zero inside the address: nothing is cut short
    else if (value === 0) h.addressDone = true;
    else if (h.address.length < ADDRESS_MAX) h.address.push(value);
    else h.addressBad = true;
  }

  function getByte(h) {
    if (!h || !readable(h)) { if (h) h.err = NET_ERROR.state; return 0; }
    if (h.err) return 0;
    if (h.idx >= h.len) { h.err = NET_ERROR.underrun; return 0; }
    const value = h.buf[h.idx++];
    h.xor ^= value;
    if (h.state === 'read') fill(h);
    return value;
  }

  function claim(h, number) {
    h.err = 0;
    if (!mayLink(h, 'claim')) return;
    if (number < 1 || number > NET_NUMBERS) { h.err = NET_ERROR.refused; return; }
    Object.assign(h, { state: 'claim', offs: offs(), request: host.claim(number) });
  }

  return {
    name: 'network', bit: NET_PART_BIT, registers: [0xD0, 0xDF], host, handles,
    tick(at) { now = Math.max(now, at ?? now); for (const h of handles) settle(h); },     // once a frame
    // BASIC reports an error: a line half written to another machine is not sent.
    failed() { for (const h of handles) if (h.state === 'link' && !h.tx) host.drop(h.link); },
    reset() {
      for (const h of handles) drop(h);
      selected = 0; lastCommand = 0;
    },
    read(r, at) {
      if (r === NET.version) return NET_VERSION;
      const h = settleChosen(at, true);
      if (r === NET.status) return status();
      if (r === NET.command) return lastCommand;
      if (r === NET.error) return h ? h.err : NET_ERROR.noHandle;
      if (r === NET.handle) return selected;
      if (r === NET.availLow) return avail(h) & 0xFF;
      if (r === NET.availHigh) return avail(h) >> 8;
      if (r === NET.data) return getByte(h);
      if (r === NET.number) return (on() && host.number?.()) || 0;
      if (r === NET.xor) return h?.xor ?? 0;
      return 0;
    },
    write(r, value, at) {
      settleChosen(at);
      if (r === NET.command) command(value);
      else if (r === NET.handle) selected = value;
      else if (r === NET.data) putByte(chosen(), value);
      else if (r === NET.number && chosen()) claim(chosen(), value);
      else if (r === NET.xor && chosen()) chosen().xor = 0;
    },
  };
}
