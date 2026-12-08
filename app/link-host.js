// The link between machines ("n:", docs/NETWORK.md, step N3): the numbers, the blocks, the retries and the mailbox. It is
// part of the network part's host (core/net-part.js), so it runs in real time outside the emulation: a paused machine still
// receives. What carries the blocks is a "transport", so this file has no DOM and no network:
//   transport.post(packet)      send a block (a Uint8Array) to the other machines
//   transport.listen(fn)        fn(packet) for every block that arrives
//   transport.claim?(number)    -> a promise of a release function, or null if another window holds the number
//   transport.setOn?(on)        the switch, for a transport that has something to start and stop (the bridge)
//   transport.setNumber?(n)     the number this machine now holds (the bridge's listener filters by it)
// The same host serves two windows (BroadcastChannel), the bridge (UDP) and the tests. Nothing is authenticated.
//
// A block: 'T' 'N', version 1, type, flags (bit 0: the last block of its message; bit 1, in "here": the number has been
// held longer than the claim time), to (a number, 0 = all), from, 0,
// the sender's id (4), the id it is meant for or 0 (4), message (2), block (2), length (2), then up to 1,024 bytes.
// Numbers are low byte first.
"use strict";

import { PENDING, NET_ERROR } from '../core/net-part.js';

export const LINK_VERSION = 1, HEADER = 22, BLOCK_BYTES = 1024;
export const TYPE = { text: 1, program: 2, end: 3, drop: 4, who: 5, here: 6, taken: 7, full: 8, no: 9 };
export const LAST = 1, SETTLED = 2;
export const HIGHEST = 64, SENDERS = 4, TEXT_ROOM = 4096, PROGRAM_MOST = 65536, UNREAD_MOST = 512;
export const SHOUT_ROOM = 1024, SHOUT_MOST = 32;           // each sender's lines to all: the oldest go when it is full
// A block of a message this far behind the last one taken is a late copy. (Message numbers count round 65,536 and are
// shared by everything a machine sends, so "behind" is only the near past.)
const LATE = 1024;
export const RETRY_MS = 600, TRIES = 5, FULL_MS = 200, LIST_MS = 1000, CLAIM_MS = 300, WANTED_MS = 1000;

export function packet({ type, flags = LAST, to = 0, from = 0, id, target = 0, message = 0, block = 0, data = new Uint8Array(0) }) {
  const p = new Uint8Array(HEADER + data.length), view = new DataView(p.buffer);
  p.set([0x54, 0x4E, LINK_VERSION, type, flags, to, from, 0]);
  view.setUint32(8, id, true);
  view.setUint32(12, target, true);
  view.setUint16(16, message, true);
  view.setUint16(18, block, true);
  view.setUint16(20, data.length, true);
  p.set(data, HEADER);
  return p;
}

// null for anything that is not one of ours, exactly.
export function unpack(p) {
  if (!(p instanceof Uint8Array) || p.length < HEADER || p[0] !== 0x54 || p[1] !== 0x4E || p[2] !== LINK_VERSION) return null;
  const view = new DataView(p.buffer, p.byteOffset, p.length);
  const length = view.getUint16(20, true);
  const got = { type: p[3], flags: p[4], to: p[5], from: p[6], id: view.getUint32(8, true), target: view.getUint32(12, true),
    message: view.getUint16(16, true), block: view.getUint16(18, true), data: p.slice(HEADER) };
  if (length !== got.data.length || length > BLOCK_BYTES || got.to > HIGHEST || got.from > HIGHEST || got.type < TYPE.text || got.type > TYPE.no || !got.id) return null;
  return got;
}

const randomId = () => (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] || 1) >>> 0;
const join = (pieces, size) => { const all = new Uint8Array(size); let at = 0; for (const p of pieces) { all.set(p, at); at += p.length; } return all; };

export function createLinkHost({ transport, id = randomId(), retryMs = RETRY_MS, tries = TRIES, fullMs = FULL_MS, listMs = LIST_MS,
  claimMs = transport.claimMs ?? CLAIM_MS, now = () => Date.now() } = {}) {
  let held = 0;                                              // when the number was taken
  let on = false, number = 0, chosen = false, release = null, claiming = null, messages = 0, arrival = 0, epoch = 0;
  const boxes = new Map();                                   // sender's id -> what it sent
  const jobs = new Set();                                    // messages being sent
  const heard = new Map();                                   // number -> id, while listening
  const listeners = new Set();                               // who is collecting "here"
  const wanted = new Map();                                  // number -> when a program last asked for it
  const timers = new Set();

  const later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
  const stop = (t) => { clearTimeout(t); timers.delete(t); };
  const post = (fields) => transport.post(packet({ from: number, id, ...fields }));

  // ---- numbers --------------------------------------------------------------------------------------------------------
  // Ask who is there and give them `ms` to say.
  function listen(ms) {
    return new Promise((resolve) => {
      const found = new Map();
      listeners.add(found);
      post({ type: TYPE.who });
      later(ms, () => { listeners.delete(found); resolve(found); });
    });
  }
  function hold(n, free) {
    if (release) release();
    release = free;
    number = n;
    held = now();
    transport.setNumber?.(n);
    if (n) here();
  }
  // Whether the number is no longer a fresh claim.
  const settled = () => now() - held >= claimMs;
  const here = (fields) => post({ type: TYPE.here, flags: LAST | (settled() ? SETTLED : 0), ...fields });
  const lock = async (n) => (transport.claim ? transport.claim(n) : () => {});

  // Take number n (0: the lowest free one). Resolves to true, or false when it is another machine's.
  async function take(n) {
    const mine = epoch;
    const found = await listen(claimMs);
    if (mine !== epoch) return false;
    const choices = n ? [n] : Array.from({ length: HIGHEST }, (_, i) => i + 1);
    for (const c of choices) {
      if (found.has(c)) continue;
      if (c === number) return true;
      const free = await lock(c);
      if (mine !== epoch) { free?.(); return false; }
      if (free) { hold(c, free); return true; }
    }
    return false;
  }
  function ensureNumber() {
    if (!on) return Promise.resolve(false);
    if (number) return Promise.resolve(true);
    claiming ??= take(0).finally(() => { claiming = null; });
    return claiming;
  }

  // ---- the mailbox ----------------------------------------------------------------------------------------------------
  const waitedFor = (from) => now() - (wanted.get(from) ?? -Infinity) < WANTED_MS;
  const holdsMail = (b) => b.unread.length > 0 || b.program !== null || b.partial !== null;
  // This sender's room, or null when there is none: all four are other senders' that programs are waiting for, or this is
  // a line to all and the other rooms hold mail sent to this machine. A room with nothing but lines to all goes first.
  function boxOf(p) {
    let box = boxes.get(p.id);
    if (!box) {
      if (boxes.size >= SENDERS) {
        const old = [...boxes.values()].filter((b) => !waitedFor(b.from) && !(p.to === 0 && holdsMail(b)))
          .sort((a, b) => holdsMail(a) - holdsMail(b) || a.heard - b.heard)[0];
        if (!old) return null;
        boxes.delete(old.id);
      }
      box = { id: p.id, from: p.from, heard: 0, unread: [], bytes: 0, program: null, partial: null, last: null, done: null,
        shouts: [], shout: null };
      boxes.set(p.id, box);
    }
    box.from = p.from;
    box.heard = ++arrival;
    return box;
  }

  // A line to all: a room of its own, which never makes a sender wait.
  function storeShout(p) {
    const box = boxOf(p);
    if (!box || p.type !== TYPE.text) return;
    if (p.block === 0) box.shout = { message: p.message, next: 0, pieces: [], size: 0 };
    const part = box.shout;
    if (!part || part.message !== p.message || part.next !== p.block || part.size + p.data.length > TEXT_ROOM) return;
    part.pieces.push(p.data);
    part.size += p.data.length;
    part.next++;
    if (!(p.flags & LAST)) return;
    box.shout = null;
    box.shouts.push({ at: ++arrival, bytes: join(part.pieces, part.size), read: 0 });
    const size = () => box.shouts.reduce((n, i) => n + i.bytes.length - i.read, 0);
    while (box.shouts.length > 1 && (box.shouts.length > SHOUT_MOST || size() > SHOUT_ROOM)) box.shouts.shift();
  }

  // A block of text or of a program sent to this machine, or an end mark: what to answer.
  function store(p) {
    const box = boxOf(p);
    if (!box) return TYPE.full;
    if (box.last && box.last.message === p.message && box.last.type === p.type && p.block <= box.last.block) return TYPE.taken;   // a repeat
    if (box.done !== null && ((box.done - p.message) & 0xFFFF) < LATE) return TYPE.taken;          // a late copy of an earlier one
    if (p.type === TYPE.end) {
      if (box.unread.length >= UNREAD_MOST) return TYPE.full;
      box.unread.push({ at: ++arrival, end: true });
      box.done = p.message;
    } else {
      if (p.block === 0) box.partial = { message: p.message, type: p.type, next: 0, pieces: [], size: 0 };
      const part = box.partial;
      if (!part || part.message !== p.message || part.type !== p.type || part.next !== p.block) return TYPE.no;
      const size = part.size + p.data.length;
      if (p.type === TYPE.text) {
        if (size > TEXT_ROOM) { box.partial = null; return TYPE.no; }
        if (box.bytes + size > TEXT_ROOM || box.unread.length >= UNREAD_MOST) return TYPE.full;
      } else if (size > PROGRAM_MOST) { box.partial = null; return TYPE.no; }
      part.pieces.push(p.data);
      part.size = size;
      part.next++;
      if (p.flags & LAST) {
        const bytes = join(part.pieces, part.size);
        if (p.type === TYPE.program) box.program = bytes;                  // the unread one is replaced
        else { box.unread.push({ at: ++arrival, bytes, read: 0 }); box.bytes += bytes.length; }
        box.partial = null;
        box.done = p.message;
      }
    }
    box.last = { message: p.message, type: p.type, block: p.block };
    return TYPE.taken;
  }

  const forMe = (p) => (p.target ? p.target === id : p.to === 0 || (number !== 0 && p.to === number));

  function arrived(bytes) {
    if (!on) return;
    const p = unpack(bytes);
    if (!p || p.id === id) return;
    if (p.type === TYPE.who) { if (number) here({ to: p.from, target: p.id }); return; }
    if (p.type === TYPE.here) {
      if (p.target && p.target !== id) return;
      if (p.from) for (const found of listeners) found.set(p.from, p.id);
      if (!p.from || p.from !== number) return;
      // Two machines with one number: the one that has held it longer than the claim time keeps it; between two fresh
      // claims (or two old ones, when two networks meet) the lower id. The other is told, and takes another.
      const theirs = (p.flags & SETTLED) !== 0, mine = settled();
      if (theirs === mine ? p.id < id : theirs) { hold(0, null); ensureNumber(); }
      else if (!p.target) here({ to: p.from, target: p.id });
      return;
    }
    if (!forMe(p)) return;
    if (p.type === TYPE.taken || p.type === TYPE.full || p.type === TYPE.no) { for (const job of jobs) answered(job, p); return; }
    if (p.type === TYPE.drop) { const box = boxes.get(p.id); if (box?.partial?.message === p.message) box.partial = null; return; }
    if (p.to === 0) storeShout(p);
    else post({ type: store(p), to: p.from, target: p.id, message: p.message, block: p.block });
  }
  transport.listen(arrived);

  // ---- sending --------------------------------------------------------------------------------------------------------
  const blockOf = (job) => job.data.subarray(job.block * BLOCK_BYTES, (job.block + 1) * BLOCK_BYTES);
  const isLast = (job) => (job.block + 1) * BLOCK_BYTES >= job.data.length;
  function transmit(job) {
    post({ type: job.type, to: job.link.number, target: job.link.target, message: job.message, block: job.block,
      flags: isLast(job) ? LAST : 0, data: blockOf(job) });
  }
  function settleJob(job, result) {
    stop(job.timer);
    jobs.delete(job);
    job.done(result);
  }
  function arm(job, ms) {
    stop(job.timer);
    job.timer = later(ms, () => {
      if (++job.tried >= tries) return settleJob(job, { error: NET_ERROR.nobody });    // any answer starts the count again
      transmit(job);
      return arm(job, retryMs);
    });
  }
  function answered(job, p) {
    // The machine found at the first answer is the one followed; before that, whoever holds the number.
    if (p.message !== job.message || p.block !== job.block || (job.link.target ? p.id !== job.link.target : p.from !== job.link.number)) return;
    job.link.target = p.id;                                    // from now on this machine, whatever its number becomes
    if (p.type === TYPE.no) return settleJob(job, { error: NET_ERROR.failed });
    job.tried = 0;
    job.full = p.type === TYPE.full;                          // here, but no room: ask again shortly
    if (job.full) { arm(job, fullMs); return undefined; }
    if (isLast(job)) return settleJob(job, true);
    job.block++;
    transmit(job);
    return arm(job, retryMs);
  }
  // One message to the link's number. Resolves to true or { error }.
  function transfer(link, type, data) {
    return new Promise((done) => {
      const job = { link, type, data, message: (messages = (messages + 1) & 0xFFFF), block: 0, tried: 0, full: false, timer: null, done };
      link.job = job;
      const mine = epoch;
      ensureNumber().then((fine) => {
        if (link.job !== job) return;                           // dropped meanwhile
        if (!fine || mine !== epoch) { done({ error: NET_ERROR.off }); return; }
        if (link.number === 0) {                                // to all: sent once, nothing waits
          for (;;) { transmit(job); if (isLast(job)) break; job.block++; }
          done(true);
          return;
        }
        jobs.add(job);
        transmit(job);
        arm(job, retryMs);
      });
    });
  }
  // What the part polls: link.result is PENDING while something is on its way.
  function start(link, work) {
    const task = link.task = {};
    link.result = PENDING;
    work().then((result) => { if (link.task === task) link.result = result; });
  }
  async function sendOut(link) {
    if (!link.size) return true;
    const data = join(link.out, link.size);
    link.out = []; link.size = 0;
    const result = await transfer(link, link.file ? TYPE.program : TYPE.text, data);
    if (result === true) link.sent = true;
    return result;
  }

  // A byte of the message being written: false when it is more than a message may be.
  function push(link, byte) {
    if (link.size >= (link.file ? PROGRAM_MOST : TEXT_ROOM)) return false;
    if (!link.out.length || link.out.at(-1).used === BLOCK_BYTES) link.out.push(Object.assign(new Uint8Array(BLOCK_BYTES), { used: 0 }));
    const piece = link.out.at(-1);
    piece[piece.used++] = byte;
    link.size++;
    return true;
  }
  const trim = (link) => { link.out = link.out.map((p) => p.subarray(0, p.used ?? p.length)); };

  // The unfinished message goes, at both ends.
  function drop(link) {
    const job = link.job;
    link.job = null;
    link.task = null;
    link.result = true;
    link.out = []; link.size = 0;
    if (!job || !jobs.delete(job)) return;
    stop(job.timer);
    if (on) post({ type: TYPE.drop, to: link.number, target: link.target, message: job.message });
  }

  // ---- reading --------------------------------------------------------------------------------------------------------
  const nextText = (n) => {
    let best = null;
    for (const box of boxes.values()) {
      if (n && box.from !== n) continue;
      const list = n ? box.unread : box.shouts;               // n:0 reads only what was sent to all
      if (list.length && (!best || list[0].at < best.item.at)) best = { box, list, item: list[0] };
    }
    return best;
  };

  function empty() {
    boxes.clear();
    wanted.clear();
    for (const job of [...jobs]) settleJob(job, { error: NET_ERROR.off });
  }
  // The number is given up and whatever waits is forgotten.
  function leave() {
    epoch++;
    claiming = null;
    chosen = false;
    empty();
    for (const t of timers) clearTimeout(t);
    timers.clear();
    listeners.clear();
    hold(0, null);
  }

  return {
    id,
    setOn(value) {
      if ((value === true) === on) return;
      on = value === true;
      if (!on) leave();
      transport.setOn?.(on);
      if (on) ensureNumber();
    },
    // The reset button, or another machine built: the mailbox is emptied and a chosen number forgotten. (Not NEW.)
    reset() {
      if (!on) return;
      if (chosen || !number) leave();
      else empty();
      ensureNumber();
    },
    number: () => number,
    // A line to machine n (0: all); file: a program, not lines of text.
    link: (n, file) => ({ number: n, file, out: [], size: 0, target: 0, sent: false, job: null, task: null, result: true, program: null, at: 0 }),
    push,
    send(link) {
      trim(link);
      start(link, () => sendOut(link));
    },
    // CLOSE: what is not yet sent goes (a line with no end gets one), then the end mark (after something sent to one machine).
    finish(link) {
      const tail = link.out.at(-1);
      if (!link.file && tail && tail[tail.used - 1] !== 13) push(link, 13);
      trim(link);
      start(link, async () => {
        const result = await sendOut(link);
        if (result !== true || !link.sent || link.number === 0) return result;
        return transfer(link, TYPE.end, new Uint8Array(0));
      });
    },
    owes: (link) => link.size > 0 || link.task !== null && link.result === PENDING || (link.sent && link.number !== 0),
    sent: (link) => link.result,
    waiting: (link) => link.job?.full === true,
    drop,
    // Up to n bytes of what came from the link's machine: PENDING when nothing has, null for an end mark or a program's end.
    receive(link, n) {
      wanted.set(link.number, now());
      if (link.file) {
        if (!link.program) {
          const box = [...boxes.values()].filter((b) => b.from === link.number && b.program).sort((a, b) => b.heard - a.heard)[0];
          if (!box) return PENDING;
          link.program = box.program; box.program = null; link.at = 0;
        }
        const bytes = link.program.subarray(link.at, link.at + n);
        link.at += bytes.length;
        return bytes.length ? bytes : null;
      }
      const found = nextText(link.number);
      if (!found) return PENDING;
      const { box, list, item } = found;
      if (item.end) { list.shift(); return null; }
      const bytes = item.bytes.subarray(item.read, item.read + n);
      item.read += bytes.length;
      if (list === box.unread) box.bytes -= bytes.length;
      if (item.read >= item.bytes.length) list.shift();
      return bytes;
    },
    // CAT "n:": listen for a second. result: this machine's number, then the others', each once.
    list() {
      const request = { result: PENDING };
      ensureNumber().then(async (fine) => {
        if (!fine) { request.result = { error: NET_ERROR.failed }; return; }
        const found = await listen(listMs);
        request.result = Uint8Array.from([number, ...[...found.keys()].filter((n) => n !== number).sort((a, b) => a - b)]);
      });
      return request;
    },
    // FORMAT "n:";n
    claim(n) {
      const request = { result: PENDING };
      ensureNumber().then(() => take(n)).then((fine) => { chosen ||= fine; request.result = fine ? true : { error: NET_ERROR.taken }; });
      return request;
    },
    // For the tests and the page: what is held.
    get held() { return [...boxes.values()].map((b) => ({ from: b.from, lines: b.unread.length, shouts: b.shouts.length, bytes: b.bytes, program: b.program?.length ?? 0, partial: b.partial?.size ?? 0 })); },
    close() { leave(); on = false; },
  };
}

// The whole host of a network part: the web (app/web-host.js) and the link under one switch.
export function createNetHost(web, link) {
  const host = {
    status: () => web.status(),
    setOn(on) { web.setOn(on); link.setOn(web.status().on); },
    reset() { web.reset(); link.reset(); },
    get available() { return web.available; },
    get open() { return web.open; },
    linking: link,
  };
  for (const name of ['web', 'opened', 'read', 'close']) host[name] = (...args) => web[name](...args);
  for (const name of ['link', 'push', 'send', 'finish', 'owes', 'sent', 'waiting', 'drop', 'receive', 'number', 'list', 'claim']) host[name] = link[name];
  return host;
}
