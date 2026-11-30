// ROM comparison tests: the two channels the core leaves to this file, tape output and the printer.
// Interface: the end of api.mjs.
//
// TAPE (documented: Technical Manual 4.2; pulse widths checked against what the stock ROM sends in this
// simulator). The edges of port $FE bit 3 are turned back into blocks of bytes: flag, data, checksum. What is
// compared is those bytes, whether each pilot is the long (header) or short (data) one, and how many pilots were
// cut off before any data. Exact pulse widths, the length of the silences and the analogue signal are NOT
// compared: a width only has to fall in the ranges below, which are our choice, not a tested loader's limits.
// A bad checksum is not an error here: the bytes are kept and compared. Anything else that does not decode makes
// take() throw.
//
// PRINTER: THE DEVICE IS INVENTED. The core does not emulate a printer. This one is made up from the Technical
// Manual's port bits (2.1.13.3) and its listing of the ROM routine PRSCAN (printed with 4.1.3). It says nothing
// about how a real TS 2040 behaves: no timing, no paper feed, no speed, no "not fitted" or "no paper" state.
// How it could be built: emulation only. It is a test fixture, not a hardware design.
//   Only port $FB is decoded (the manual says a real printer answers any port with A7=1 and A2=0).
//   Write, motor off or between scan lines: 0 or 2 = motor on (fast or slow), 4 = motor off.
//   Read, motor off: $00 (fitted, nothing to say).
//   Read, motor on, between scan lines: $81 (start of paper, ready). A scan line of 256 pixels now begins.
//   Read, inside a scan line: $01 (ready).
//   Write inside a scan line: one pixel, bit 7. A read must come between two pixel writes. Only bits 7 and 1
//   may be set.
// Anything else (a pixel nobody asked for, motor off inside a line, other bits) makes take() throw. The speed
// bit is not compared: speed never fails a candidate.
"use strict";

import { TICKS_PER_FRAME, TICKS_PER_VT } from '../../core/clock.js';
import { PORT } from './api.mjs';

export const supported = Object.freeze(['tape', 'printer']);

const hex = (v) => v.toString(16).toUpperCase().padStart(2, '0');

// ---- tape ------------------------------------------------------------------------------------------------
const MIC_BIT = 3, SPEAKER_BIT = 4;
// Pulse widths in T-states: [least, most]. The ROM sends about 2168, 667, 735, 855 and 1710.
const PILOT_T = [1900, 2500], SYNC1_T = [500, 950], SYNC2_T = [550, 1050], ZERO_T = [600, 1150], ONE_T = [1450, 2100];
const GAP_T = 8000;                      // a longer silence ends a run of edges
const FEWEST_EDGES = 32;                 // fewer in one run: the ROM's beeps and border changes (as in rig.mjs)
const FEWEST_PILOT = 256, LONG_PILOT = 5000;
const STRAY_PULSES = 2;                  // odd edges allowed before the pilot and after the last bit
// "Ready" must not fire in the silence between a header and its data (about 1 s in the manual).
const HOLD_TICKS = 90 * TICKS_PER_FRAME;

const within = (t, [least, most]) => t >= least && t <= most;

// edges: master-tick times of one run. -> null (strays) | {pilotOnly:true} | {bytes, lead}. Throws otherwise.
export function decodeRun(edges) {
  if (edges.length < FEWEST_EDGES) return null;
  const pulses = [];
  for (let i = 1; i < edges.length; i++) pulses.push((edges[i] - edges[i - 1]) / TICKS_PER_VT);
  const fail = (why, at) => {
    const near = pulses.slice(Math.max(0, at - 2), at + 4).map(Math.round).join(' ');
    throw new Error(`tape output does not decode: ${why} (pulse ${at} of ${pulses.length}; T-states near it: ${near})`);
  };
  let i = 0;
  while (i < STRAY_PULSES && !within(pulses[i], PILOT_T)) i++;
  const first = i;
  while (i < pulses.length && within(pulses[i], PILOT_T)) i++;
  const pilot = i - first;
  if (pilot < FEWEST_PILOT) fail(`a pilot of only ${pilot} pulses`, i);
  if (pulses.length - i <= STRAY_PULSES) return { pilotOnly: true };        // BREAK, or reset, during the pilot
  if (!within(pulses[i], SYNC1_T) || !within(pulses[i + 1] ?? 0, SYNC2_T)) fail('no sync after the pilot', i);
  i += 2;
  const bytes = [];
  let value = 0, bits = 0;
  while (i + 1 < pulses.length) {
    const a = pulses[i], b = pulses[i + 1];
    let bit;
    if (within(a, ZERO_T) && within(b, ZERO_T)) bit = 0;
    else if (within(a, ONE_T) && within(b, ONE_T)) bit = 1;
    else break;
    value = (value << 1) | bit;
    if (++bits === 8) { bytes.push(value); value = 0; bits = 0; }
    i += 2;
  }
  if (pulses.length - i > STRAY_PULSES) fail('a pulse pair that is no bit', i);
  if (bits !== 0) fail(`${bits} bits left over after ${bytes.length} bytes`, i);
  if (bytes.length < 2) fail(`a block of ${bytes.length} bytes`, i);
  return { bytes: Uint8Array.from(bytes), lead: pilot >= LONG_PILOT ? 'long' : 'short' };
}

const checksumOk = (block) => block.reduce((a, v) => a ^ v, 0) === 0;
const blockText = (b, lead) => (b === undefined ? '(no block)'
  : `flag $${hex(b[0])}, ${b.length - 2} data bytes, checksum $${hex(b[b.length - 1])} ${checksumOk(b) ? 'good' : 'BAD'}, ${lead} pilot`);

function compareTape(ref, cand) {
  const n = Math.max(ref.blocks.length, cand.blocks.length);
  for (let i = 0; i < n; i++) {
    const a = ref.blocks[i], b = cand.blocks[i];
    let at = -1;
    for (let j = 0; a && b && j < Math.max(a.length, b.length); j++) if (a[j] !== b[j]) { at = j; break; }
    if (a && b && at < 0 && ref.leads[i] === cand.leads[i]) continue;
    return {
      ref: blockText(a, ref.leads[i]), cand: blockText(b, cand.leads[i]),
      detail: `block ${i + 1} of ${ref.blocks.length} (cand ${cand.blocks.length})${at < 0 ? '' : `, first difference at byte ${at}, flag is byte 0`}`,
    };
  }
  if (ref.pilotOnly === cand.pilotOnly) return null;
  return { ref: `${ref.pilotOnly} cut-off pilots`, cand: `${cand.pilotOnly} cut-off pilots`, detail: 'the blocks are the same' };
}

function createTapeChannel() {
  let machine = null, mic = 0, speaker = 0, run = [], closed = [], lastTape = -Infinity;
  const close = () => { if (run.length >= FEWEST_EDGES) closed.push(run); run = []; };
  return {
    devices: [],
    attach(m) { machine = m; },
    // Tape output is bit 3 changing with the speaker bit still: a beep or a border change moves it only once.
    ulaWrite(value, tick) {
      const nowMic = (value >> MIC_BIT) & 1, nowSpeaker = (value >> SPEAKER_BIT) & 1;
      if (nowMic !== mic && nowSpeaker === speaker) {
        if (run.length && tick - run[run.length - 1] > GAP_T * TICKS_PER_VT) close();
        run.push(tick);
        if (run.length >= FEWEST_EDGES) lastTape = tick;
      }
      mic = nowMic;
      speaker = nowSpeaker;
    },
    busy() { return machine !== null && machine.bus.ticks - lastTape < HOLD_TICKS; },
    // A run still arriving stays for the next take().
    take() {
      if (run.length && machine !== null && machine.bus.ticks - run[run.length - 1] > GAP_T * TICKS_PER_VT) close();
      const runs = closed;
      closed = [];
      const out = { blocks: [], leads: [], pilotOnly: 0 };
      for (const edges of runs) {
        const got = decodeRun(edges);
        if (got === null) continue;
        if (got.pilotOnly) { out.pilotOnly++; continue; }
        out.blocks.push(got.bytes);
        out.leads.push(got.lead);
      }
      return out.blocks.length || out.pilotOnly ? out : null;
    },
    compare: compareTape,
  };
}

// ---- the invented printer --------------------------------------------------------------------------------
const LINE_PIXELS = 256, LINE_BYTES = LINE_PIXELS / 8;
const PIXEL_BIT = 0x80, SLOW_BIT = 0x02, MOTOR_OFF_BIT = 0x04;
const READY = 0x01, START_OF_PAPER = 0x80, MOTOR_IS_OFF = 0x00;

export function createPrinter() {
  let motor = false, inLine = false, asked = false, count = 0, problem = null;
  const line = new Uint8Array(LINE_BYTES);
  let paper = [];
  const wrong = (why, value) => { problem ??= `printer output does not decode: ${why} (wrote $${hex(value)} after ${paper.length} scan lines and ${count} pixels)`; };
  const device = {
    name: 'invented test printer (rom-compare)',
    ports: [{ mask: 0xFF, value: PORT.PRINTER, read: true, write: true }],
    portRead() {
      if (!motor) return MOTOR_IS_OFF;
      asked = true;
      if (inLine) return READY;
      inLine = true;
      count = 0;
      line.fill(0);
      return START_OF_PAPER | READY;
    },
    portWrite(port, value) {
      if (!inLine) {
        if (value === MOTOR_OFF_BIT) motor = false;
        else if ((value & ~SLOW_BIT) === 0) motor = true;
        else wrong('this is no motor command, and no scan line has begun', value);
        return;
      }
      if (value & ~(PIXEL_BIT | SLOW_BIT)) { wrong('a motor or unused bit inside a scan line', value); return; }
      if (!asked) { wrong('a pixel written without asking whether the printer is ready', value); return; }
      asked = false;
      if (value & PIXEL_BIT) line[count >> 3] |= 0x80 >> (count & 7);
      if (++count === LINE_PIXELS) { paper.push(line.slice()); inLine = false; count = 0; }
    },
  };
  return {
    devices: [device],
    busy: () => motor,
    // Whole scan lines only: a line still being printed stays for the next take().
    take() {
      if (problem !== null) throw new Error(problem);
      if (!paper.length) return null;
      const rows = new Uint8Array(paper.length * LINE_BYTES);
      paper.forEach((l, i) => rows.set(l, i * LINE_BYTES));
      paper = [];
      return { lines: rows.length / LINE_BYTES, rows };
    },
    compare: comparePaper,
  };
}

function comparePaper(ref, cand) {
  const n = Math.max(ref.rows.length, cand.rows.length);
  let first = -1;
  for (let i = 0; i < n; i++) if (ref.rows[i] !== cand.rows[i]) { first = i; break; }
  if (first < 0) return null;
  const y = Math.floor(first / LINE_BYTES);
  const show = (p) => {
    if (y >= p.lines) return `${p.lines} scan lines`;
    const bytes = p.rows.subarray(first, Math.min(first + 8, (y + 1) * LINE_BYTES));
    return `${p.lines} scan lines; line ${y}: ${Array.from(bytes, hex).join(' ')}`;
  };
  return { ref: show(ref), cand: show(cand), detail: `first difference at scan line ${y}, x ${(first % LINE_BYTES) * 8}` };
}

const MAKERS = { tape: createTapeChannel, printer: createPrinter };
export function createChannel(name) {
  if (!Object.hasOwn(MAKERS, name)) throw new Error(`channels.mjs has no channel ${name}`);
  return MAKERS[name]();
}
