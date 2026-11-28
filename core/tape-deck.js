// The tape player: plays a TAP or TZX into the EAR bit as real edges. The player is TSRun's
// (core/tsrun/tape.js). How it notices a loader, and when it stops again, is adapted from TSRun's machine.js
// (noteTapeRead, stopTapeIfLoaderIdle), used with permission: see CREDITS.md. Not covered by this project's
// MIT licence.
//
// Tape time is video T-states (3.528 MHz). Loaders time the signal with the CPU, so while a tape plays the CPU
// is dropped to stock speed.
"use strict";

import { parseTape, createTape, startTape, rearmTape, resetTape, earLevel } from './tsrun/tape.js';
import { TICKS_PER_VT, MASTER_HZ } from './clock.js';

const HZ = MASTER_HZ / TICKS_PER_VT;
const POLL_READS = 8, POLL_GAP_T = 256;                    // this many closely spaced reads look like a loader
const PLAYING_GAP_T = 1024;                                // longer than any ROM-style edge loop's gap
const IDLE_STOP_T = HZ * 3 / 2;                            // loader silence that stops a playing tape
const REARM_T = HZ / 10;

export function createTapeDeck({ sound }) {
  let bus, memory, video;
  let tape = createTape(null, '', 0);
  const poll = { pc: -1, port: -1, lastT: 0, prevT: 0, firstT: 0, count: 0 };
  let dividerToRestore = null;
  const now = (tick) => Math.floor(tick / TICKS_PER_VT);

  const resetPoll = (t) => Object.assign(poll, { pc: -1, port: -1, lastT: t, prevT: t, firstT: t, count: 0 });
  // The stock loader runs from the EXROM paged into chunk 0.
  const romLoaderActive = () => (memory.f4 & 1) !== 0 && (video.portFF & 0x80) !== 0;
  function audible(level, t) {
    sound.tape(level === 1 && tape.state === 'playing' && tape.phase !== 'start' && tape.phase !== 'pause', t * TICKS_PER_VT);
  }
  const onEdge = (t, level) => audible(level, t);

  // Watch reads of the keyboard/EAR port to start the tape when a loader begins listening.
  function noteRead(port, t) {
    const pc = bus.cpu.state.pc, gap = t - poll.lastT;
    if (tape.state === 'blocked') {
      if (gap < REARM_T) { poll.count = 0; poll.lastT = t; return; }
      rearmTape(tape);
    }
    if (tape.state === 'playing') {
      if (romLoaderActive()) { poll.lastT = t; return; }
      // Only a tight loop counts as a loader: a keyboard scan must not keep the tape rolling.
      if (poll.count > 0 && poll.pc === pc && poll.port === port && t - poll.prevT <= PLAYING_GAP_T) {
        if (++poll.count > POLL_READS) poll.lastT = t;
      } else Object.assign(poll, { pc, port, count: 1 });
      poll.prevT = t;
      return;
    }
    if (tape.state !== 'ready') { poll.count = 0; poll.lastT = t; return; }
    if (romLoaderActive()) { startTape(tape, t); poll.count = 0; poll.lastT = t; return; }
    if (poll.count > 0 && poll.pc === pc && poll.port === port && gap <= POLL_GAP_T) poll.count++;
    else Object.assign(poll, { pc, port, firstT: t, count: 1 });
    poll.lastT = t;
    if (poll.count >= POLL_READS) { const first = poll.firstT; poll.count = 0; startTape(tape, first); }
  }

  function followClock() {
    const playing = tape.state === 'playing';
    if (playing && dividerToRestore === null && bus.clockDiv !== 4) { dividerToRestore = bus.clockDiv; bus.clockDiv = 4; }
    else if (!playing && dividerToRestore !== null) { bus.clockDiv = dividerToRestore; dividerToRestore = null; }
  }

  const deck = {
    name: 'tape',
    get state() { return tape.state; },                    // empty, ready, playing, blocked, done
    get slowedClock() { return dividerToRestore !== null; },
    attach(b) {
      bus = b;
      memory = bus.devices.find((d) => d.name === 'memory');
      video = bus.devices.find((d) => d.isVideo);
    },
    reset() { resetTape(tape); resetPoll(now(bus.ticks)); },
    // Returns null, or why the file could not be read.
    insert(bytes) {
      const parsed = parseTape(bytes);
      tape = parsed.err === null ? createTape(parsed.entries, parsed.format, now(bus.ticks)) : createTape(null, '', 0);
      resetPoll(now(bus.ticks));
      return parsed.err;
    },
    eject() { tape = createTape(null, '', 0); followClock(); },
    // The EAR level for a port read at `tick`, or `idle` when no tape is running.
    ear(port, tick, idle) {
      const t = now(tick);
      noteRead(port, t);
      followClock();
      return tape.state === 'playing' || tape.state === 'blocked' ? earLevel(tape, t, onEdge) : idle;
    },
    // Once a frame: keep the tape moving, and stop it if the loader has gone quiet.
    runTo(tick) {
      const t = now(tick);
      if (tape.state === 'playing') {
        earLevel(tape, t, onEdge);
        if (tape.state === 'playing' && !romLoaderActive() && t - poll.lastT >= IDLE_STOP_T) resetTape(tape);
      }
      if (tape.state !== 'playing') sound.tape(false, tick);
      followClock();
    },
  };
  return deck;
}
