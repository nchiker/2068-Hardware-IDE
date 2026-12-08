// Storage as a part (INVENTED; docs/STORAGE.md, docs/STEP_E_PLAN.md section 2): files by name, in registers $C0-$CF.
// What is behind it is a "host" object, so this file has no DOM, no network and no card. Four handles, each with two
// 256-byte buffers, so a refill (reading) or a flush (writing) overlaps the program's use of the other buffer.
//
// Registers (read / write):
//   $C0 version (1)                        $C5-$C6 AVAIL, 0-256: bytes it may read, or room it may write, right now
//   $C1 status: b0 BUSY b1 ERROR b2 EOF    $C7  the stream: next byte of the chosen handle / next byte into it
//       b3 MEDIA b4 READ-ONLY b5 OPEN      $C8-$CB  result, low byte first / argument
//   $C2 last command / command             $CC  XOR of every byte through $C7 of the handle / any write clears it
//   $C3 error code (while ERROR)           $CD  volume (E6): write bit 0 = 0 c: / 1 m: for the NEXT OPEN, DIR, ERASE or INFO (then back to 0);
//   $C4 chosen handle 0-3 / choose one           read bit 0 = chosen, bit 1 = m: exists.  $CE-$CF kept, read 0
// Command 10 FORMAT_VOLUME: m: is made empty, $C8-$CB = its size in KB (0 removes it; more than 1,024 is error 4). m: is RAM inside the part (a second volume); a handle remembers its volume.
// Command 11 DISCARD (step N review): a handle open for writing is closed and the file is again what it was before the OPEN
// (a file the OPEN made is gone). What FLUSH has kept stays kept. On a handle open for reading it is CLOSE. MOVE uses it when it fails.
// A name is written through $C7 (zero ends it) to a handle that is closed, then OPEN or ERASE is the command.
//
// Host (every call returns a result, { error: code }, or PENDING; the part asks again on its next register access,
// and shows BUSY meanwhile. `now` is the time in master ticks):
//   host.status()                 -> { media, readOnly }
//   host.open(name, mode, now)    -> { file, size }     mode 'read' | 'write' | 'append'
//   host.read(file, n, now)       -> Uint8Array of up to n bytes, in order
//   host.write(file, bytes, now)  -> true
//   host.flush(file, now)         (optional) the program's FLUSH command: keep the file now; not called for a full buffer
//   host.close(file, now) / host.erase(name, now) -> true
//   host.discard(file, now)       (optional; without it: close) close, and put back what the OPEN replaced
//   host.dir(from, n, now)        -> { entries: [{ name, size }], more }
//   host.info(now)                -> { free }
//   host.reset()                  (optional) forget open files
//   host.abort()                  (optional) the part gave up on the call it was waiting for
// The Z80 never waits inside a register access; it waits on BUSY.
//
// How it could be built in an FPGA: see docs/STORAGE.md. NOT designed or measured. Not tried on a Pi 400.
"use strict";

import { TICKS_PER_VT } from './clock.js';

export const STORAGE_PART_BIT = 7, STORAGE_VERSION = 1;
export const ST = { version: 0xC0, status: 0xC1, command: 0xC2, error: 0xC3, handle: 0xC4, availLow: 0xC5, availHigh: 0xC6,
  data: 0xC7, result: 0xC8, xor: 0xCC, volume: 0xCD };
export const STATUS = { busy: 1, error: 2, eof: 4, media: 8, readOnly: 0x10, open: 0x20 };
export const COMMAND = { openRead: 1, openWrite: 2, openAppend: 3, close: 4, flush: 5, erase: 6, dir: 7, info: 8, abort: 9, format: 10, discard: 11 };
export const TAKES_VOLUME = [1, 2, 3, 6, 7, 8];           // OPEN_READ, OPEN_WRITE, OPEN_APPEND, ERASE, DIR, INFO
export const MAX_RAM_KB = 1024;                         // m: is at most 1 MB (E6)
export const ERROR = { noMedia: 1, notFound: 2, badName: 3, full: 4, readOnly: 5, failed: 6, tooMany: 7, underrun: 8, aborted: 9,
  state: 10 };                                         // 10 is new: busy, or not allowed for this handle now (the plan had 1-9)
export const HANDLES = 4, PIECE = 256, DIR_ENTRY = 16, DIR_ENTRIES = 16, NAME_MAX = 12;
export const PENDING = Symbol('pending');
// Busy times in stock T-states. INVENTED: no real card was measured. The plan gave open, piece and DIR; the others are guesses of the same size.
export const BUSY_VT = { open: 4000, piece: 1500, dir: 4000, close: 1500, erase: 4000, info: 1000 };
export const RAM_FASTER = 4;                            // m: is RAM in the helper: the same busy times divided by this (invented)

// FAT 8.3 exactly: 1-8 characters, then optionally a dot and 1-3; A-Z 0-9 _ -; folded to capitals. null if it does not fit.
export function storageName(text) {
  const name = String(text).toUpperCase();
  return /^[A-Z0-9_-]{1,8}(\.[A-Z0-9_-]{1,3})?$/.test(name) ? name : null;
}

// A name a PC file brings, made into one the 2068 can use (decision 10: the Files panel converts it and says so, or refuses it).
// Capitals; a character that is not A-Z 0-9 _ - becomes _ in the name and is dropped from the extension; 8 and 3 characters
// at most; the last dot starts the extension. null: nothing is left to call it (".profile", or no letter at all).
// { name, changed }: changed is false when only the case differed (the machine folds case silently).
export function convertName(original) {
  const text = String(original).split(/[\\/]/).pop().trim().toUpperCase();
  const dot = text.lastIndexOf('.');
  if (dot === 0 || text === '') return null;
  const base = (dot > 0 ? text.slice(0, dot) : text).replace(/[^A-Z0-9_-]/g, '_').slice(0, 8);
  const extension = dot > 0 ? text.slice(dot + 1).replace(/[^A-Z0-9_-]/g, '').slice(0, 3) : '';
  if (base.replace(/_/g, '') === '') return null;                                   // nothing but filler: no name at all
  const name = extension ? `${base}.${extension}` : base;
  return { name, changed: name !== String(original).split(/[\\/]/).pop().trim().toUpperCase() };
}

// A name for a file that must not replace another: VERYLONG.TAP is taken, so VERYLON1.TAP, VERYLON2.TAP ... (as FAT short names do).
// taken: a Set of names in use. null if every one of the first 99 is taken too.
export function freeName(name, taken) {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.'), base = dot >= 0 ? name.slice(0, dot) : name, extension = dot >= 0 ? name.slice(dot) : '';
  for (let n = 1; n < 100; n++) {
    const candidate = base.slice(0, 8 - String(n).length) + n + extension;
    if (!taken.has(candidate)) return candidate;
  }
  return null;
}

const isError = (r) => r !== null && typeof r === 'object' && !(r instanceof Uint8Array) && typeof r.error === 'number';

function newHandle() {
  return { state: 'closed', closing: false, err: 0, file: null, size: 0, hostPos: 0, bufs: [new Uint8Array(PIECE), new Uint8Array(PIECE)],
    cur: 0, curLen: 0, curIdx: 0, nextLen: 0, nextReady: false, fillQueued: false, flushQueued: false, more: false,
    xor: 0, name: [], nameDone: false, nameBad: false, nameText: '', opening: false, hv: null };
}

// host: see above. busy: a multiple of the invented busy times (0 = every command is done at once).
export function createStoragePart(host, { busy: busyScale = 1 } = {}) {
  const handles = Array.from({ length: HANDLES }, newHandle);
  let selected = 0, errorFlag = false, errorCode = 0, lastCommand = 0, argument = 0, result = 0;
  let queue = [], clockAt = 0, lastNow = 0, serial = 0, commandPending = 0, settling = false;
  let volume = 0;                                              // $CD bit 0: the volume of the next OPEN, DIR, ERASE, INFO
  let ram = null, ramBytes = 0;                                // m: (E6): files in the part's own RAM; null = not formatted
  const noRam = { error: ERROR.noMedia };
  const mHost = { status: () => ({ media: ram !== null, readOnly: false }), reset: () => ram?.reset(), abort: () => undefined };
  for (const call of ['open', 'read', 'write', 'close', 'discard', 'erase', 'dir', 'info']) mHost[call] = (...args) => (ram ? ram[call](...args) : noRam);
  const cost = (vt, hv = host) => Math.round(vt * TICKS_PER_VT * busyScale / (hv === mHost ? RAM_FASTER : 1));

  const chosen = () => handles[selected] ?? null;
  const setError = (code) => { errorFlag = true; errorCode = code; };
  const isStream = (h) => h.state === 'read' || h.state === 'dir';

  function avail(h) {
    if (h === null || h.closing) return 0;
    if (isStream(h)) return h.curLen - h.curIdx;
    return h.state === 'write' ? PIECE - h.curLen : 0;
  }
  const atEnd = (h) => (h.state === 'dir' ? !h.more : h.state === 'read' && h.hostPos >= h.size && !h.nextReady && !h.fillQueued);
  // BUSY: a command is running, or the program waits for the chosen handle to get data or room.
  function isBusy() {
    if (commandPending) return true;
    const h = chosen();
    if (queue.length === 0 || h === null || h.err || h.closing) return false;
    if (isStream(h)) return avail(h) === 0 && !atEnd(h);
    return h.state === 'write' && avail(h) === 0;
  }

  // ---- the queue of host work: one job at a time, in order, each with an invented busy time -----------------------------
  // job: { handle, command, final, cost (ticks), begin(), run(now), done(r), failed(code) }
  function enqueue(job, now) {
    if (queue.length === 0 && !settling) clockAt = Math.max(now, lastNow);
    queue.push({ cost: 0, final: false, command: 0, started: false, reply: undefined, ...job });
  }

  function settle(now) {
    now = Math.max(now ?? lastNow, lastNow); lastNow = now;
    if (settling) return;
    settling = true;
    try { work(now); } finally { settling = false; }
  }
  function work(now) {
    while (queue.length) {
      const job = queue[0];
      if (!job.started) { job.started = true; job.start = clockAt; job.begin?.(); job.ready = job.start + job.cost; }
      if (job.reply === undefined) {
        const at = job.asked ? now : job.start;
        job.asked = true;
        const r = job.run(at);
        if (r === PENDING) { if (at === job.start && now > at) continue; break; }
        job.reply = r; job.answered = at;
      }
      const finish = Math.max(job.ready, job.answered);
      if (finish > now) break;
      queue.shift(); clockAt = finish;
      if (isError(job.reply)) {
        setError(job.reply.error);
        if (job.handle && job.stream) job.handle.err = job.reply.error;      // the failure stays with the handle
        job.failed?.(job.reply.error);
        if (job.command) { queue = queue.filter((j) => j.command !== job.command); if (commandPending === job.command) commandPending = 0; }
        continue;
      }
      job.done?.(job.reply);
      if (job.final && commandPending === job.command) commandPending = 0;
    }
  }

  // ---- reading --------------------------------------------------------------------------------------------------------
  function queueFill(h, toCur, now, command = 0, final = false) {
    let want = 0;
    if (!toCur) h.fillQueued = true;
    enqueue({ handle: h, stream: true, command, final, cost: 0,
      begin() { want = Math.min(PIECE, h.size - h.hostPos); this.cost = want ? cost(BUSY_VT.piece, h.hv) : 0; },
      run(at) { return want === 0 ? new Uint8Array(0) : h.hv.read(h.file, want, at); },
      failed() { h.fillQueued = false; if (toCur) { h.hv.close(h.file, lastNow); Object.assign(h, newHandle()); } },   // a first fill that fails leaves nothing open
      done(bytes) {
        if (bytes.length !== want) { setError(ERROR.failed); h.err = ERROR.failed; h.fillQueued = false; return; }
        h.hostPos += want;
        if (toCur) { h.bufs[h.cur].set(bytes); h.curLen = want; h.curIdx = 0; }
        else { h.bufs[1 - h.cur].set(bytes); h.nextLen = want; h.nextReady = true; h.fillQueued = false; }
        advance(h, lastNow);
      } }, now);
  }
  // A drained buffer gives way to the other one; an empty other one is filled behind the program's back.
  function advance(h, now) {
    if (h.state !== 'read' || h.closing || h.err) return;
    if (h.curIdx >= h.curLen && h.nextReady) {
      h.cur = 1 - h.cur; h.curLen = h.nextLen; h.curIdx = 0; h.nextReady = false; h.nextLen = 0;
    }
    if (!h.nextReady && !h.fillQueued && h.hostPos < h.size) queueFill(h, false, now);
  }

  // ---- writing ----------------------------------------------------------------------------------------------------------
  // The buffer is taken when the job starts; the program writes into the other buffer from then on.
  function queueFlush(h, now, command = 0, final = false) {
    h.flushQueued = true;
    let sent = 0;
    enqueue({ handle: h, stream: true, command, final, cost: 0,
      begin() {
        h.flushQueued = false;
        if (h.curLen === 0 || h.err) { this.skip = true; return; }
        // The two buffers swap: the host gets this one, the program writes into the other from now on (the other is free: one job at a time).
        sent = h.curLen; this.out = h.bufs[h.cur].subarray(0, sent); h.cur = 1 - h.cur; h.curLen = 0;
        this.cost = cost(BUSY_VT.piece, h.hv);
      },
      run(at) { return this.skip ? true : h.hv.write(h.file, this.out, at); },
      done() { h.hostPos += sent; },
      failed() { h.flushQueued = false; } }, now);
  }

  function putByte(h, value, now) {
    if (h === null) { setError(ERROR.tooMany); return; }
    if (h.state === 'closed' && !h.closing && !h.opening) {    // a name is being written
      if (h.nameDone) return;
      if (value === 0) h.nameDone = true; else if (h.name.length < NAME_MAX + 4) h.name.push(value); else h.nameBad = true;
      return;
    }
    if (h.state !== 'write' || h.closing) { setError(ERROR.state); return; }
    if (h.err) { setError(h.err); return; }                    // a failed handle takes nothing: the byte would be lost
    if (h.curLen >= PIECE) { setError(ERROR.underrun); return; }
    h.bufs[h.cur][h.curLen++] = value; h.xor ^= value;
    if (h.curLen === PIECE && !h.flushQueued) { queueFlush(h, now); settle(now); }
  }
  function getByte(h, now) {
    if (h === null || !isStream(h) || h.closing) { setError(h === null ? ERROR.tooMany : ERROR.state); return 0; }
    if (h.err) { setError(h.err); return 0; }
    if (h.curIdx >= h.curLen) { setError(ERROR.underrun); return 0; }
    const value = h.bufs[h.cur][h.curIdx++];
    h.xor ^= value;
    if (h.curIdx >= h.curLen) { advance(h, now); settle(now); }
    return value;
  }

  // ---- commands -----------------------------------------------------------------------------------------------------------
  const takeName = (h) => {
    const text = String.fromCharCode(...h.name);
    const fine = h.nameDone && !h.nameBad ? storageName(text) : null;
    h.name = []; h.nameDone = false; h.nameBad = false;
    return fine;
  };
  const nameInUse = (name, except, hv) => handles.some((o) => o !== except && (o.state !== 'closed' || o.opening) && o.hv === hv && o.nameText === name);

  function begin(command, now) {
    const h = chosen(), id = ++serial;
    const refuse = (code) => { setError(code); };
    const hv = volume ? mHost : host;                           // the volume of this command; the register goes back to c: after it
    if (TAKES_VOLUME.includes(command)) volume = 0;            // only these four use the register; CLOSE, FLUSH, ABORT, FORMAT leave it
    const media = hv.status();
    switch (command) {
      case COMMAND.openRead: case COMMAND.openWrite: case COMMAND.openAppend: {
        if (h === null) return refuse(ERROR.tooMany);
        if (h.state !== 'closed' || h.closing || h.opening) return refuse(ERROR.state);
        const name = takeName(h);
        if (name === null) return refuse(ERROR.badName);
        if (!media.media) return refuse(ERROR.noMedia);
        const mode = command === COMMAND.openRead ? 'read' : command === COMMAND.openWrite ? 'write' : 'append';
        if (mode !== 'read' && media.readOnly) return refuse(ERROR.readOnly);
        if (nameInUse(name, h, hv) && (mode !== 'read' || handles.some((o) => o !== h && o.hv === hv && o.nameText === name && o.state === 'write'))) return refuse(ERROR.state);
        h.opening = true; h.nameText = name; h.hv = hv; commandPending = id;
        enqueue({ handle: h, command: id, final: mode !== 'read', cost: cost(BUSY_VT.open, hv), hv,
          run: (at) => hv.open(name, mode, at),
          failed() { h.opening = false; h.nameText = ''; h.hv = null; },
          done(r) {
            Object.assign(h, { opening: false, state: mode === 'read' ? 'read' : 'write', file: r.file, size: r.size, hostPos: mode === 'write' ? 0 : r.size,
              cur: 0, curLen: 0, curIdx: 0, nextLen: 0, nextReady: false, fillQueued: false, flushQueued: false, err: 0 });      // (a closed handle is always a fresh one, so xor is already 0)
            result = r.size >>> 0;
            if (mode === 'read') { h.hostPos = 0; queueFill(h, true, lastNow, id, true); }
          } }, now);
        return undefined;
      }
      case COMMAND.close: {
        if (h === null) return refuse(ERROR.tooMany);
        if (h.state === 'closed' || h.closing) return refuse(ERROR.state);
        h.closing = true; commandPending = id;
        if (h.state === 'write') queueFlush(h, now);
        enqueue({ handle: h, command: id, final: true, cost: h.state === 'dir' ? 0 : cost(BUSY_VT.close, h.hv),
          run: (at) => (h.state === 'dir' || h.file === null ? true : h.hv.close(h.file, at)),
          failed() { Object.assign(h, newHandle()); },
          done() { const e = h.err; Object.assign(h, newHandle()); if (e) setError(e); } }, now);       // closes, but says the data was lost
        return undefined;
      }
      case COMMAND.discard: {
        if (h === null) return refuse(ERROR.tooMany);
        if (h.state === 'closed' || h.closing) return refuse(ERROR.state);
        h.closing = true; commandPending = id;
        enqueue({ handle: h, command: id, final: true, cost: h.state === 'dir' ? 0 : cost(BUSY_VT.close, h.hv),
          run: (at) => (h.state === 'dir' || h.file === null ? true : h.state === 'write' && h.hv.discard ? h.hv.discard(h.file, at) : h.hv.close(h.file, at)),
          failed() { Object.assign(h, newHandle()); },
          done() { Object.assign(h, newHandle()); } }, now);
        return undefined;
      }
      case COMMAND.flush: {
        if (h === null) return refuse(ERROR.tooMany);
        if (h.state !== 'write' || h.closing) return refuse(ERROR.state);
        commandPending = id; queueFlush(h, now, id, false);
        // FLUSH is the program saying "keep it now": a host that keeps files elsewhere (the browser's store, the Pi's folder) does it here
        // and not at each full buffer.
        enqueue({ handle: h, stream: true, command: id, final: true, cost: 0, run: (at) => (h.hv.flush ? h.hv.flush(h.file, at) : true) }, now);
        return undefined;
      }
      case COMMAND.erase: {
        if (h === null) return refuse(ERROR.tooMany);
        if (h.state !== 'closed' || h.closing || h.opening) return refuse(ERROR.state);
        const name = takeName(h);
        if (name === null) return refuse(ERROR.badName);
        if (!media.media) return refuse(ERROR.noMedia);
        if (media.readOnly) return refuse(ERROR.readOnly);
        if (nameInUse(name, h, hv)) return refuse(ERROR.state);
        commandPending = id;
        enqueue({ command: id, final: true, cost: cost(BUSY_VT.erase, hv), run: (at) => hv.erase(name, at) }, now);
        return undefined;
      }
      case COMMAND.dir: {
        if (h === null) return refuse(ERROR.tooMany);
        if ((h.state !== 'closed' && h.state !== 'dir') || h.closing || h.opening) return refuse(ERROR.state);
        if (!media.media) return refuse(ERROR.noMedia);
        const from = argument;
        commandPending = id;
        h.hv = hv;
        enqueue({ handle: h, command: id, final: true, cost: cost(BUSY_VT.dir, hv),
          run: (at) => hv.dir(from, DIR_ENTRIES, at),
          done(r) {
            const bytes = h.bufs[0];
            bytes.fill(0);
            r.entries.slice(0, DIR_ENTRIES).forEach((e, i) => {
              for (let c = 0; c < NAME_MAX; c++) bytes[i * DIR_ENTRY + c] = c < e.name.length ? e.name.charCodeAt(c) : 0;
              for (let b = 0; b < 4; b++) bytes[i * DIR_ENTRY + NAME_MAX + b] = (e.size >>> (b * 8)) & 0xFF;
            });
            Object.assign(h, { state: 'dir', cur: 0, curLen: Math.min(r.entries.length, DIR_ENTRIES) * DIR_ENTRY, curIdx: 0, more: r.more, xor: 0 });
          } }, now);
        return undefined;
      }
      case COMMAND.info: {
        commandPending = id;
        enqueue({ command: id, final: true, cost: cost(BUSY_VT.info, hv), run: (at) => (media.media ? hv.info(at) : { error: ERROR.noMedia }),
          done(r) { result = r.free >>> 0; } }, now);
        return undefined;
      }
      case COMMAND.format: {                                    // m: made empty at argument KB; 0 removes it (E6)
        const kb = argument;
        if (kb > MAX_RAM_KB) return refuse(ERROR.full);
        if (handles.some((o) => o.hv === mHost && (o.state !== 'closed' || o.opening || o.closing))) return refuse(ERROR.state);
        commandPending = id;
        enqueue({ command: id, final: true, cost: cost(BUSY_VT.info, mHost),
          run: () => { ram = kb ? createMemoryDisk({}, { capacity: kb * 1024 }) : null; ramBytes = kb * 1024; return true; } }, now);
        return undefined;
      }
      default: return refuse(ERROR.state);                     // 12-15 and 0 are kept
    }
  }

  function abort() {
    if (queue.length === 0 && !commandPending) return;
    for (const job of queue) {
      if (job.reply?.file !== undefined) job.hv.close(job.reply.file, lastNow);        // opened but not yet taken
      if (job.handle) { job.handle.opening = false; job.handle.fillQueued = false; job.handle.flushQueued = false; if (job.stream) job.handle.err = ERROR.aborted; }
    }
    for (const h of handles) if (h.closing) { h.closing = false; h.err = ERROR.aborted; }
    queue = []; commandPending = 0;
    host.abort?.();
    setError(ERROR.aborted);
  }

  function command(c, now) {
    settle(now);
    if (c === COMMAND.abort) { lastCommand = c; abort(); return; }
    if (commandPending) return;                                  // ignored while a command is running; no error is set
    errorFlag = false; errorCode = 0; lastCommand = c;
    begin(c, now);
    const h = chosen();                                          // a name waits for the one command that takes it
    if (h) { h.name = []; h.nameDone = false; h.nameBad = false; }
    settle(now);
  }

  const status = (now) => {
    settle(now);
    const h = chosen(), m = (volume ? mHost : host).status();
    return (isBusy() ? STATUS.busy : 0) | (errorFlag || h?.err ? STATUS.error : 0) | (h && atEnd(h) ? STATUS.eof : 0) |
      (m.media ? STATUS.media : 0) | (m.readOnly ? STATUS.readOnly : 0) | (h && h.state !== 'closed' && !h.closing ? STATUS.open : 0);
  };

  return {
    name: 'storage', bit: STORAGE_PART_BIT, registers: [0xC0, 0xCF], host, handles,
    ramInfo() { return ram ? { size: ramBytes, used: ramBytes - ram.info().free } : null; },      // m: for the page: null, or bytes
    ramFiles() { return ram ? ram.names() : []; },
    tick(now) { settle(now); },                                  // the machine calls this every frame: a host that answered PENDING is asked again without the program touching a register
    reset() {
      queue = []; commandPending = 0; errorFlag = false; errorCode = 0; lastCommand = 0; argument = 0; result = 0; selected = 0;
      for (let i = 0; i < HANDLES; i++) handles[i] = newHandle();
      volume = 0;                                              // m: itself stays over NEW and reset; it is lost only when the part is made again (power-off)
      host.reset?.(); ram?.reset();
    },
    read(r, now) {
      if (r === ST.version) return STORAGE_VERSION;
      if (r === ST.status) return status(now);
      settle(now);
      if (r === ST.command) return lastCommand;
      if (r === ST.error) return errorFlag ? errorCode : (chosen()?.err ?? 0);
      if (r === ST.handle) return selected;
      if (r === ST.availLow) return avail(chosen()) & 0xFF;
      if (r === ST.availHigh) return avail(chosen()) >> 8;
      if (r === ST.data) return getByte(chosen(), now);
      if (r >= ST.result && r < ST.result + 4) return (result >>> ((r - ST.result) * 8)) & 0xFF;
      if (r === ST.xor) return chosen()?.xor ?? 0;
      if (r === ST.volume) return volume | (ram ? 2 : 0);
      return 0;
    },
    write(r, value, now) {
      settle(now);
      if (r === ST.command) command(value, now);
      else if (r === ST.handle) selected = value;
      else if (r === ST.data) putByte(chosen(), value, now);
      else if (r >= ST.result && r < ST.result + 4) { const s = (r - ST.result) * 8; argument = ((argument & ~(0xFF << s)) | (value << s)) >>> 0; }
      else if (r === ST.xor) { const h = chosen(); if (h) h.xor = 0; }
      else if (r === ST.volume) volume = value & 1;
    },
  };
}

// ---- the first host: files in memory, answering at once ----------------------------------------------------------------------
// files: a Map or an object, name -> bytes. capacity: bytes the disk holds. Names are kept as given; DIR lists only those that are 8.3.
export function createMemoryDisk(files = {}, { capacity = 64 * 1024 * 1024 } = {}) {
  const store = new Map();                                   // name -> { data: Uint8Array (room), size }
  for (const [name, bytes] of files instanceof Map ? files : Object.entries(files)) store.set(name, { data: Uint8Array.from(bytes), size: bytes.length });
  let media = true, readOnly = false;
  const used = () => { let n = 0; for (const f of store.values()) n += f.size; return n; };
  const open = new Set();

  const disk = {
    get media() { return media; }, get readOnly() { return readOnly; },
    setMedia(on) { media = !!on; },                          // the Media control, and the tests' "no card"
    setReadOnly(on) { readOnly = !!on; },
    get(name) { const f = store.get(name); return f ? f.data.subarray(0, f.size) : undefined; },
    put(name, bytes) { store.set(name, { data: Uint8Array.from(bytes), size: bytes.length }); },
    names() { return [...store.keys()].sort(); },
    get openFiles() { return open.size; },
    status: () => ({ media, readOnly }),
    open(name, mode) {
      if (!media) return { error: ERROR.noMedia };
      let entry = store.get(name);
      const before = entry;
      if (mode === 'read') { if (!entry) return { error: ERROR.notFound }; }
      else {
        if (readOnly) return { error: ERROR.readOnly };
        if (!entry || mode === 'write') { entry = { data: new Uint8Array(1024), size: 0 }; store.set(name, entry); }
      }
      // What DISCARD puts back: the entry as it was (none: the file goes). An append writes into the same entry, so its size is enough.
      const file = { entry, pos: mode === 'append' ? entry.size : 0, name, mode, before, beforeSize: before?.size ?? 0 };
      open.add(file);
      return { file, size: entry.size };
    },
    read(file, n) {
      if (!media) return { error: ERROR.noMedia };
      const { entry } = file, bytes = entry.data.slice(file.pos, Math.min(entry.size, file.pos + n));
      file.pos += bytes.length;
      return bytes;
    },
    write(file, bytes) {
      if (!media) return { error: ERROR.noMedia };
      if (readOnly) return { error: ERROR.readOnly };
      const { entry } = file, end = file.pos + bytes.length;
      if (used() - entry.size + Math.max(entry.size, end) > capacity) return { error: ERROR.full };
      if (end > entry.data.length) { const grown = new Uint8Array(Math.max(end, entry.data.length * 2)); grown.set(entry.data.subarray(0, entry.size)); entry.data = grown; }
      entry.data.set(bytes, file.pos);
      file.pos = end; entry.size = Math.max(entry.size, end);
      return true;
    },
    close(file) { open.delete(file); return true; },
    discard(file) {
      if (!open.delete(file) || file.mode === 'read' || store.get(file.name) !== file.entry) return true;
      if (file.before === undefined) store.delete(file.name);
      else { file.before.size = file.beforeSize; store.set(file.name, file.before); }
      return true;
    },
    erase(name) {
      if (!media) return { error: ERROR.noMedia };
      if (readOnly) return { error: ERROR.readOnly };
      return store.delete(name) ? true : { error: ERROR.notFound };
    },
    dir(from, n) {
      if (!media) return { error: ERROR.noMedia };
      const all = [...store.keys()].filter((name) => storageName(name) === name).sort();
      return { entries: all.slice(from, from + n).map((name) => ({ name, size: store.get(name).size })), more: from + n < all.length };
    },
    info() { return media ? { free: Math.max(0, capacity - used()) } : { error: ERROR.noMedia }; },
    reset() { open.clear(); },
  };
  return disk;
}

// The calls a host has; a test host wraps them. The Media control and test hooks of the inner disk stay reachable.
const CALLS = ['open', 'read', 'write', 'close', 'discard', 'erase', 'dir', 'info'];
function wrapHost(inner, wrap) {
  const outer = { inner, status: () => inner.status(), reset: () => inner.reset?.(),
    abort: () => inner.abort?.(), setMedia: (on) => inner.setMedia?.(on), setReadOnly: (on) => inner.setReadOnly?.(on) };
  for (const name of CALLS) outer[name] = wrap(name);
  return outer;
}

// A host that answers PENDING until `delay` master ticks have passed since it was first asked (for tests).
export function createSlowDisk(inner, delay) {
  let since = null;
  const host = wrapHost(inner, (method) => (...args) => {
    const now = args[args.length - 1];
    if (since === null) since = now;
    if (now - since < delay) return PENDING;
    since = null;
    return inner[method](...args);
  });
  host.reset = () => { since = null; inner.reset?.(); };
  host.abort = () => { since = null; };
  return host;
}

// A host that fails: the nth call (1 up) of a method, and every call after it, answers { error: code } (for tests).
export function createFailingDisk(inner, { method, after = 1, code = ERROR.failed }) {
  let calls = 0;
  return wrapHost(inner, (name) => (...args) => (name === method && ++calls >= after ? { error: code } : inner[name](...args)));
}
