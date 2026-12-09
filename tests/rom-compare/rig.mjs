// The rig: a machine per case from a boot snapshot, typing through the ROM's own editor, "ready", frame limits,
// the core's port, sound and tape-in handling, and running one case on a pair of ROMs.
"use strict";

import { createMachine, DEFAULT_IRQ_HOLD } from '../../core/machine.js';
import { TICKS_PER_FRAME, TICKS_PER_VT, MASTER_HZ } from '../../core/clock.js';
import { MATRIX_KEY } from '../../app/pc-keyboard.js';
import { toTap } from '../../tools/make-tape.mjs';
import { parseDck } from '../../core/tsrun/dock.js';
import { TOKENS, KEY_ENTER, KINDS, STEP_NAMES, CORE_CHANNELS, EXTRA_CHANNELS, ADDR, PORT, LIMITS } from './api.mjs';
import { QUIET_IGNORE, QUIET_IGNORE_MOVED } from './exclude.mjs';
import { observe, compare } from './observe.mjs';

const CHANNELS_FILE = new URL('./channels.mjs', import.meta.url);
const MOST_EVENTS = 5000;
// The ROM holds the tape bit high while it beeps and low when it sets the border. Tape output is that bit
// changing again and again with the speaker bit still.
const TAPE_EDGES = 32;
const DIRTY_SEED = 0x2068;
const NO_CHANNELS = Object.freeze({ supported: [], createChannel: null });

// channels.mjs is optional. Absent means "no tape output, no printer". A broken one is an error.
export async function loadChannels() {
  try {
    const module = await import(CHANNELS_FILE.href);
    return { supported: module.supported ?? [], createChannel: module.createChannel ?? null };
  } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && String(error.message).includes(CHANNELS_FILE.pathname)) return NO_CHANNELS;
    throw error;
  }
}

class Invalid extends Error {}
class Timeout extends Error {}

// ---- case text and case checks --------------------------------------------------------------------------
export function encodeText(text) {
  const out = [];
  for (let i = 0; i < text.length;) {
    if (text[i] === '{') {
      const end = text.indexOf('}', i);
      if (end < 0) throw new Invalid(`unclosed { in ${JSON.stringify(text)}`);
      const name = text.slice(i + 1, end), raw = /^\$([0-9A-Fa-f]{2})$/.exec(name);
      if (raw) out.push(parseInt(raw[1], 16));
      else if (Object.hasOwn(TOKENS, name)) out.push(TOKENS[name]);
      else throw new Invalid(`unknown keyword {${name}}`);
      i = end + 1;
      continue;
    }
    // $7B-$7F are keywords on this machine, so { | } ~ cannot be typed as characters.
    const code = text.charCodeAt(i);
    if (code < 32 || code > 0x7A) throw new Invalid(`cannot type character code ${code} in ${JSON.stringify(text)}: use {$XX} or {WORD}`);
    out.push(code);
    i++;
  }
  return out;
}

const stepName = (step) => STEP_NAMES.filter((name) => Object.hasOwn(step, name));

// Returns why a case cannot be run, or null.
export function caseProblem(c) {
  if (typeof c?.id !== 'string' || c.id === '') return 'no id';
  if (!Array.isArray(c.covers)) return 'covers must be a list';
  for (const w of c.covers) if (!Object.hasOwn(TOKENS, w)) return `covers unknown word ${JSON.stringify(w)}`;
  if (!Array.isArray(c.kinds) || !c.kinds.length || c.kinds.some((k) => !KINDS.includes(k))) return 'kinds must list N E B S K C';
  if ('mustFail' in c) return 'mustFail is reserved: self-tests belong in controls.mjs';
  const known = ['id', 'covers', 'kinds', 'steps', 'witness', 'observe', 'bootRam', 'cartridge'];
  const extra = Object.keys(c).find((k) => !known.includes(k));
  if (extra) return `unknown field ${extra}`;
  if (c.bootRam !== undefined && c.bootRam !== 'dirty') return 'bootRam can only be "dirty"';
  if (c.cartridge !== undefined) {
    if (!(c.cartridge instanceof Uint8Array)) return 'cartridge must be the bytes of a .dck file';
    const why = parseDck(c.cartridge).err;
    if (why !== null) return `cartridge: ${why}`;
  }
  for (const name of c.observe ?? []) if (!CORE_CHANNELS.includes(name) && !EXTRA_CHANNELS.includes(name)) return `unknown channel ${name}`;
  const w = c.witness;
  if (!w || (w.report === undefined && w.screen === undefined)) return 'no witness';
  for (const [k, v] of Object.entries(w)) {
    if (k !== 'report' && k !== 'screen') return `unknown witness field ${k}`;
    if (!(v instanceof RegExp) || v.global || v.sticky) return `witness ${k} must be a RegExp without g or y`;
    if (v.test('')) return `witness ${k} ${v} matches empty text, so it proves nothing`;
  }
  if (!Array.isArray(c.steps) || !c.steps.length) return 'no steps';
  const typed = new Set();
  let timedPause = false, usesKeys = false;
  for (const [i, step] of c.steps.entries()) {
    const names = stepName(step), allowed = names[0] === 'enter' ? ['enter', 'timed'] : [names[0]];
    if (names.length !== 1 || Object.keys(step).some((k) => !allowed.includes(k))) return `step ${i + 1} is not one known step`;
    if ('enter' in step || 'type' in step) {
      try { for (const b of encodeText(step.enter ?? step.type)) typed.add(b); } catch (e) { return `step ${i + 1}: ${e.message}`; }
    }
    if ('keys' in step) {
      usesKeys = true;
      if (!Array.isArray(step.keys) || step.keys.some((chord) => !Array.isArray(chord) || chord.some((k) => !Object.hasOwn(MATRIX_KEY, k)))) return `step ${i + 1}: unknown key name`;
    }
    if ('check' in step && step.check !== true && step.check !== 'now') return `step ${i + 1}: check is true or 'now'`;
    for (const k of ['frames', 'limit']) if (k in step && !(Number.isInteger(step[k]) && step[k] > 0)) return `step ${i + 1}: ${k} must be a positive whole number`;
    if (step.timed) timedPause = true;
  }
  const last = c.steps.at(-1);
  if (!('enter' in last) && !('check' in last)) return 'the last step must be enter or check, or nothing is compared at the end';
  const untyped = c.covers.find((word) => !typed.has(TOKENS[word]));
  if (untyped && !(c.kinds.includes('K') && usesKeys)) return `covers ${untyped} but never types it`;
  if (c.covers.includes('PAUSE') && !timedPause) return 'covers PAUSE but no step is timed';
  return null;
}

export function stepText(step) {
  const name = stepName(step)[0];
  if (name === 'enter') return `${step.enter}${step.timed ? '  (timed)' : ''} <ENTER>`;
  if (name === 'type') return `type ${step.type}`;
  if (name === 'keys') return `keys ${step.keys.map((c) => c.join('+')).join(' ')}`;
  if (name === 'tape') return 'insert tape';
  return `${name} ${JSON.stringify(step[name])}`;
}

// ---- recording what leaves the machine -----------------------------------------------------------------
// Wraps the devices' port handlers (looked up by the bus at each access) and adds a last device that sees the
// odd ports nobody claimed.
function createRecorder() {
  const log = { ports: [], portCount: 0, noBorder: [], noBorderCount: 0, ay: [], edges: [], modeOn: false, tapeEdges: 0, printer: 0, ulaWrites: 0, aySelected: 0 };
  let machine = null, channels = [], speaker = 0, tapeBit = 0, border = 0, videoBits = 0, recording = false;
  // The list without border changes is kept and counted on its own: with tape running, the stripes must neither
  // fill the limit nor show in the total (their number follows the tape routine's timing).
  const keep = (list, text) => { if (list.length < MOST_EVENTS) list.push(text); };
  const event = (text) => {
    keep(log.ports, text); log.portCount++;
    if (!text.startsWith('border ')) { keep(log.noBorder, text); log.noBorderCount++; }
  };
  const catchAll = {
    name: 'rom-compare catch-all',
    ports: [{ mask: 0xFF, value: PORT.PRINTER, read: true, write: true }, { mask: 0x00, value: 0x00, write: true }],
    portRead() { if (recording) log.printer++; return 0xFF; },           // as an undriven bus
    portWrite(port, value) {
      if (!recording) return;
      if ((port & 0xFF) === PORT.PRINTER) log.printer++;
      else event(`out $${port.toString(16).padStart(4, '0')}=${value}`);
    },
  };
  return {
    log, catchAll,
    attach(m, list) {
      machine = m; channels = list;
      const video = m.video, sound = m.sound, videoWrite = video.portWrite, soundWrite = sound.portWrite;
      video.portWrite = (port, value, tick) => {
        videoWrite(port, value, tick);
        if ((port & 0xFF) === PORT.VIDEO) {
          const bits = value & 0x3F;
          if (bits !== videoBits && recording) event(`video mode ${bits}`);
          videoBits = bits;
          if (bits) log.modeOn = true;                          // the ROM moved its OS up before writing this
          return;
        }
        log.ulaWrites++;
        for (const ch of channels) ch.ulaWrite?.(value, tick);
        if ((value & 7) !== border && recording) event(`border ${value & 7}`);
        border = value & 7;
        const before = speaker;
        if (((value >> 4) & 1) !== speaker && recording) log.edges.push(tick);
        speaker = (value >> 4) & 1;
        if (((value >> 3) & 1) !== tapeBit && ((value >> 4) & 1) === before && recording) log.tapeEdges++;
        tapeBit = (value >> 3) & 1;
      };
      sound.portWrite = (port, value, tick) => {
        if ((port & 0xFF) === PORT.AY_SELECT) log.aySelected = value;
        soundWrite(port, value, tick);
      };
      sound.onRegisterWrite = (register, value) => { if (recording) log.ay.push([register, value]); };
    },
    start() {
      border = machine.video.border; videoBits = machine.video.portFF & 0x3F; recording = true;
      log.ports.length = 0; log.portCount = 0; log.noBorder.length = 0; log.noBorderCount = 0; log.ay.length = 0; log.edges.length = 0;
    },
  };
}

// Runs of evenly spaced speaker edges. A new run starts when the spacing changes by more than 10%, so that the
// interpreter's time between two sounds (which depends on speed) is never part of a measurement.
export function beepsFrom(edges) {
  const ms = (ticks) => (ticks * 1000) / MASTER_HZ, longestHalfWave = MASTER_HZ * 0.04, jitter = MASTER_HZ * 20e-6;
  const out = [];
  for (let i = 0; i < edges.length;) {
    let j = i + 1;
    const first = j < edges.length ? edges[j] - edges[i] : Infinity;
    if (first <= longestHalfWave) {
      while (j + 1 < edges.length && Math.abs(edges[j + 1] - edges[j] - first) <= Math.max(jitter, first * 0.1)) j++;
      j++;
    }
    const length = ms(edges[j - 1] - edges[i]);
    out.push({ edges: j - i, ms: length, hz: length > 0 ? ((j - i - 1) * 500) / length : 0 });
    i = j;
  }
  return out;
}

// ---- the session: one machine running one case ----------------------------------------------------------
function createSession(roms, channelModule, options = {}) {
  const recorder = createRecorder();
  const channels = new Map();
  for (const name of channelModule.supported) channels.set(name, channelModule.createChannel(name));
  const fitted = roms.fit?.() ?? null;                        // extra hardware for this side (--fit)
  const extra = [...[...channels.values()].flatMap((c) => c.devices ?? []), ...(fitted?.extra ?? []), recorder.catchAll];
  // A fit may change the video chip: video(scld, sound, keyboard) is called as it is built, and returns more devices.
  const video = fitted?.video && ((scld, sound, keyboard) => { extra.splice(extra.indexOf(recorder.catchAll), 0, ...fitted.video(scld, sound, keyboard)); return scld; });
  const machine = createMachine({ homeRom: roms.home, exRom: roms.ex, extra, speed: roms.speed ?? 1, slowDoor: roms.slowDoor !== false, ...(video ? { video } : {}) });
  fitted?.attach(machine);
  if (options.cartridge) {                                    // before the first instruction: the ROM looks at start-up
    const why = machine.insertCartridge(options.cartridge);
    if (why !== null) throw new Invalid(`cartridge: ${why}`);
  }
  machine.video.videoOn = false;                              // only memory is compared
  recorder.attach(machine, [...channels.values()]);
  if (options.dirty !== undefined) {
    let x = options.dirty;
    const ram = machine.memory.ram;
    for (let i = 0x4000; i < 0x10000; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; ram[i] = x >>> 24; }
  }
  const ram = machine.memory.ram;
  const before = Buffer.alloc(0xC000), now = Buffer.alloc(0xC000);
  const view = Buffer.from(ram.buffer, ram.byteOffset + 0x4000, 0xC000);
  const snapshotRam = (into) => {
    view.copy(into);
    const blank = ([first, last]) => into.fill(0, first - 0x4000, last - 0x4000 + 1);
    QUIET_IGNORE.forEach(blank);
    if (ram[ADDR.VIDMOD]) QUIET_IGNORE_MOVED.forEach(blank);
  };

  const session = {
    machine, font: roms.font, recorder, channels, frames: 0, deadline: Infinity,
    frame() {
      if (session.frames >= session.deadline) throw new Timeout('frame limit');
      machine.runFrame();
      session.frames++;
    },
    run(n) { for (let i = 0; i < n; i++) session.frame(); },
    // Run until nothing but the clock and the stack changes for `quiet` frames and `also()` holds.
    // Returns the number of frames run before the quiet ones began.
    settle(quiet, also = () => true) {
      const started = session.frames;
      snapshotRam(before);
      for (let same = 0; ;) {
        const ula = recorder.log.ulaWrites;
        session.frame();
        snapshotRam(now);
        const still = now.equals(before) && recorder.log.ulaWrites === ula;
        now.copy(before);
        same = still && also() ? same + 1 : 0;
        if (same >= quiet) return session.frames - started - quiet;
      }
    },
    ready() {
      const idle = () => {
        if (ram[ADDR.FLAGS] & 0x20) return false;                      // a key the ROM has not taken
        if (!machine.cpu.state.iff1 && !machine.cpu.state.ei) return false;
        for (const ch of channels.values()) if (ch.busy?.()) return false;
        // The lower two screen rows are not blank (a running program or a long PAUSE leaves them empty).
        for (let line = 0; line < 8; line++) {
          const at = 0x5000 + line * 256 + 0xC0;
          for (let i = at; i < at + 64; i++) if (ram[i] !== 0) return true;
        }
        return false;
      };
      return session.settle(LIMITS.quiet, idle);
    },
    // One key code through LAST_K: the ROM's own editor, syntax check and tokeniser do the rest.
    key(code) {
      ram[ADDR.LAST_K] = code;
      ram[ADDR.FLAGS] |= 0x20;
      do session.frame(); while (ram[ADDR.FLAGS] & 0x20);
    },
    type(text) {
      for (const code of encodeText(text)) {
        session.key(code);
        // Wait for the editor to finish with it (it drops keys that come while it is busy).
        const stop = session.frames + 30;
        snapshotRam(before);
        do {
          now.set(before);
          session.frame();
          snapshotRam(before);
        } while (!now.equals(before) && session.frames < stop);
      }
    },
    chord(names) {
      machine.keyboard.matrix.fill(0x1F);
      for (const name of names) { const { row, bit } = MATRIX_KEY[name]; machine.keyboard.matrix[row] &= ~(1 << bit); }
    },
    keys(chords) {
      session.run(LIMITS.keysLead);                // SAVE's "press any key" misses a key that comes at once
      for (const chord of chords) {
        session.chord(chord); session.run(LIMITS.chordDown);
        session.chord([]); session.run(LIMITS.chordUp);
      }
    },
    checkpoint(step) {
      const log = recorder.log;
      session.osMoved ||= log.modeOn;
      const obs = observe(session);
      obs.step = step;
      const tapeOut = log.tapeEdges >= TAPE_EDGES, tape = tapeOut || session.tapeInserted;
      const [list, count] = tape ? [log.noBorder, log.noBorderCount] : [log.ports, log.portCount];
      obs.ports = [...list];
      if (count > list.length) obs.ports.push(`... ${count} events in all`);
      obs.ay = [...log.ay];
      obs.beeps = beepsFrom(log.edges);
      for (const [name, ch] of channels) obs[name] = ch.take() ?? null;
      session.used.tape ||= tapeOut;
      session.used.printer ||= log.printer > 0;
      // Without a channel the activity itself is still compared; the case is made invalid by judge().
      if (tapeOut && !channels.has('tape')) obs.tape = 'tape output, not decoded';
      if (log.printer > 0 && !channels.has('printer')) obs.printer = 'printer port used, not captured';
      log.ports.length = 0; log.portCount = 0; log.noBorder.length = 0; log.noBorderCount = 0; log.ay.length = 0; log.edges.length = 0; log.tapeEdges = 0; log.printer = 0;
      return obs;
    },
    used: { tape: false, printer: false },
    tapeInserted: false,
  };
  return session;
}

// ---- snapshot -------------------------------------------------------------------------------------------
// Boot, wait for ready, then step clear of the interrupt request, so that nothing the machine holds privately
// is pending when its state is copied.
export function boot(roms, channelModule = NO_CHANNELS, options = {}) {
  const session = createSession(roms, channelModule, options);
  session.deadline = LIMITS.boot;
  let problem = null;
  try {
    session.run(LIMITS.bootLeast);
    session.ready();
  } catch (error) {
    if (!(error instanceof Timeout)) throw error;
    problem = `boot did not reach ready in ${LIMITS.boot} frames`;
  }
  const { bus } = session.machine;
  while (bus.ticks - bus.frameStart <= DEFAULT_IRQ_HOLD * TICKS_PER_VT || bus.ticks - bus.frameStart > TICKS_PER_FRAME / 2) {
    session.machine.stepInstruction();
  }
  session.deadline = Infinity;
  for (const ch of session.channels.values()) { ch.attach?.(session.machine); }
  return { session, problem };
}

function snapshotOf(session) {
  const m = session.machine;
  return {
    ram: m.memory.ram.slice(), cpu: { ...m.cpu.state }, ticks: m.bus.ticks, frameStart: m.bus.frameStart,
    f4: m.memory.f4, ff: m.video.portFF, border: m.video.border,
    ay: Uint8Array.from(m.sound.regs), aySelected: session.recorder.log.aySelected,
  };
}

function restore(session, snap) {
  const m = session.machine;
  m.bus.frameStart = snap.frameStart;
  m.bus.ticks = snap.ticks;
  m.sound.listen(0);                                          // moves the sound clock to now
  m.video.nextFrame(snap.frameStart);
  m.memory.ram.set(snap.ram);
  m.video.portWrite(PORT.VIDEO, snap.ff, snap.ticks);
  m.video.portWrite(PORT.ULA, snap.border, snap.ticks);
  m.memory.portWrite(PORT.PAGE, snap.f4);
  for (let r = 0; r < 16; r++) { m.sound.portWrite(PORT.AY_SELECT, r, snap.ticks); m.sound.portWrite(PORT.AY_DATA, snap.ay[r], snap.ticks); }
  m.sound.portWrite(PORT.AY_SELECT, snap.aySelected, snap.ticks);
  Object.assign(m.cpu.state, snap.cpu);
}

export function createRig(roms, { channels = NO_CHANNELS, snapshot = true } = {}) {
  const booted = boot(roms, channels);
  const bootObs = (() => { const s = booted.session; s.recorder.start(); return s.checkpoint(0); })();
  const snap = snapshotOf(booted.session);
  const rig = {
    roms, channels, bootProblem: booted.problem, bootObs,
    fresh(c = {}, { delay = 0 } = {}) {
      let session;
      if (c.bootRam === 'dirty' || c.cartridge || !snapshot) {
        const cold = boot(roms, channels, { dirty: c.bootRam === 'dirty' ? DIRTY_SEED : undefined, cartridge: c.cartridge });
        if (cold.problem) throw new Timeout(cold.problem);
        session = cold.session;
        session.frames = 0;
      } else {
        session = createSession(roms, channels);
        restore(session, snap);
        for (const ch of session.channels.values()) ch.attach?.(session.machine);
      }
      for (const ch of session.channels.values()) ch.take();        // drop anything from before the case
      session.recorder.start();
      if (delay) session.run(delay);
      return session;
    },
  };
  return rig;
}

// ---- running a case ------------------------------------------------------------------------------------
// stepFrames: the reference's frames per step; given for the candidate, whose limit per step is 3x that + 100.
export function runCase(rig, c, { delay = 0, stepFrames = null, tapeBlocks = null } = {}) {
  const result = { status: 'ok', why: '', checkpoints: [], stepFrames: [], frames: 0, typed: [], used: { tape: false, printer: false }, step: 0 };
  const invalid = (why) => Object.assign(result, { status: 'invalid', why });
  const problem = caseProblem(c);
  if (problem) return invalid(problem);
  for (const name of c.observe ?? []) {
    if (EXTRA_CHANNELS.includes(name) && !rig.channels.supported.includes(name)) return invalid(`unsupported channel: ${name} (channels.mjs does not provide it)`);
  }
  let session;
  try {
    session = rig.fresh(c, { delay });
    let limit = LIMITS.step;
    for (const [i, step] of c.steps.entries()) {
      result.step = i + 1;
      const start = session.frames;
      const allowed = stepFrames ? stepFrames[i] * LIMITS.candidateFactor + LIMITS.candidateExtra : limit;
      session.deadline = start + allowed;
      if ('enter' in step) {
        session.type(step.enter);
        for (const b of encodeText(step.enter)) result.typed.push(b);
        const sent = session.frames;
        session.key(KEY_ENTER);
        session.ready();
        const time = session.frames - sent - LIMITS.quiet;          // frames until nothing more changed
        const obs = session.checkpoint(i + 1);
        if (step.timed) obs.time = time;
        result.checkpoints.push(obs);
        if (!stepFrames && obs.marker && !c.kinds.includes('S')) {
          invalid(`step ${i + 1}: the ROM rejected the line (flashing "?"): ${obs.report}`);
        }
      } else if ('type' in step) {
        session.type(step.type);
        for (const b of encodeText(step.type)) result.typed.push(b);
      } else if ('keys' in step) session.keys(step.keys);
      else if ('brk' in step) {
        session.chord(['CS', 'SPACE']); session.run(LIMITS.brk); session.chord([]); session.run(LIMITS.chordUp);
      } else if ('frames' in step) {
        session.deadline = Infinity;
        session.run(step.frames);
      } else if ('check' in step) {
        if (step.check === true) session.ready();
        result.checkpoints.push(session.checkpoint(i + 1));
      } else if ('tape' in step) {
        const blocks = Array.isArray(step.tape) ? step.tape : tapeBlocks?.(step.tape.fromSave);
        if (!blocks?.length) { invalid(`step ${i + 1}: no tape blocks to insert`); break; }
        const why = session.machine.tape.insert(toTap(blocks.map((b) => Uint8Array.from(b))));
        if (why) { invalid(`step ${i + 1}: ${why}`); break; }
        session.tapeInserted = true;
      } else if ('joystick' in step) session.machine.sound.joystick.set(step.joystick);
      else if ('limit' in step) limit = step.limit;
      result.stepFrames[i] = session.frames - start;
      if (result.status !== 'ok') break;
    }
  } catch (error) {
    if (error instanceof Timeout) Object.assign(result, { status: 'timeout', why: `step ${result.step}: no ready state within the frame limit` });
    else return invalid(`step ${result.step}: ${error.stack ?? error.message}`);
    if (session) {
      try { result.timeoutObs = session.checkpoint(result.step); } catch (e) { return invalid(`channel: ${e.message}`); }
    }
  }
  if (session) {
    result.frames = session.frames;
    // Words made with real keys were not injected: they count only if their token is in the stored program.
    for (const w of c.covers) {
      if (result.typed.includes(TOKENS[w])) continue;
      if (result.checkpoints.some((o) => o.program.includes(TOKENS[w]))) result.typed.push(TOKENS[w]);
      else if (result.status === 'ok') invalid(`covers ${w}, but its token was neither typed nor stored by the keys`);
    }
    result.used = { tape: session.used.tape, printer: session.used.printer };
  }
  return result;
}

export function witnessProblem(c, obs) {
  const { report, screen } = c.witness;
  if (report && !report.test(obs.report)) return `witness failed: report ${report} does not match "${obs.report}"`;
  if (screen && !screen.test(obs.text.join('\n'))) return `witness failed: screen ${screen} does not match: ${obs.text.filter(Boolean).join(' | ')}`;
  return null;
}

const channelComparers = (rig) => {
  const out = {};
  for (const name of rig.channels.supported) {
    const ch = rig.channels.createChannel(name);
    if (ch.compare) out[name] = ch.compare.bind(ch);
  }
  return out;
};

// The reference half: run it and decide whether the case can prove anything.
export function judgeReference(rig, c, options) {
  const ref = runCase(rig, c, options);
  if (ref.status === 'timeout') return { ...ref, status: 'invalid', why: `reference ${ref.why}` };
  if (ref.status !== 'ok') return ref;
  for (const name of EXTRA_CHANNELS) {
    if (ref.used[name] && !rig.channels.supported.includes(name)) {
      return { ...ref, status: 'invalid', why: `unsupported channel: the case used ${name === 'tape' ? 'tape output' : 'the printer port'} and channels.mjs does not provide '${name}'` };
    }
  }
  const why = witnessProblem(c, ref.checkpoints.at(-1));
  return why ? { ...ref, status: 'invalid', why } : ref;
}

// Reference against candidate. allow: entries of allow.mjs.
// -> { id, status:'same'|'different'|'invalid', why, diffs, allowed, rows, refFrames, candFrames, typed, covers, kinds, steps }
// reference: stands in for judgeReference (the cached one of cache.mjs).
export function runPair(refRig, candRig, c, { delay = 0, refDelay = 0, allow = [], tapeBlocks = null, reference = judgeReference } = {}) {
  const out = {
    id: c?.id ?? '(no id)', status: 'same', why: '', diffs: [], allowed: [], rows: [], refFrames: 0, candFrames: 0,
    typed: [], covers: c?.covers ?? [], kinds: c?.kinds ?? [], steps: [], usedKeys: false,
  };
  const ref = reference(refRig, c, { delay: refDelay, tapeBlocks });
  if (ref.status !== 'ok') return Object.assign(out, { status: 'invalid', why: ref.why });
  Object.assign(out, {
    steps: c.steps.map(stepText), typed: ref.typed, refFrames: ref.frames, usedKeys: c.steps.some((s) => 'keys' in s),
    refReports: ref.checkpoints.map((o) => o.report),
  });
  const cand = runCase(candRig, c, { delay, stepFrames: ref.stepFrames, tapeBlocks });
  if (cand.status === 'invalid') return Object.assign(out, { status: 'invalid', why: `candidate: ${cand.why}` });
  out.candFrames = cand.frames;
  // A candidate that alone makes tape or printer output gets a difference below, with or without a channel.
  const comparers = channelComparers(refRig);
  const allowedBy = (d) => allow.find((a) => a.case === c.id && a.field === d.field);
  const sort = (diffs) => {
    const real = [];
    for (const d of diffs) {
      const entry = allowedBy(d);
      if (entry) out.allowed.push({ case: c.id, field: d.field, step: d.step, reason: entry.reason });
      else real.push(d);
    }
    return real;
  };
  let refObs = null, candObs = null;
  // Only the first differing checkpoint is reported: what follows it is usually a consequence.
  for (let i = 0; i < ref.checkpoints.length && !out.diffs.length; i++) {
    refObs = ref.checkpoints[i];
    candObs = cand.checkpoints[i];
    if (candObs) { out.diffs = sort(compare(refObs, candObs, comparers)); continue; }
    candObs = cand.timeoutObs ?? null;
    const why = cand.status === 'timeout' ? cand.why : `${cand.checkpoints.length} checkpoints`;
    out.diffs = [{ field: 'timeout', step: refObs.step, ref: refObs.report, cand: candObs?.report ?? '', detail: `TIMEOUT: candidate ${why}` }];
  }
  if (!out.diffs.length && cand.status === 'timeout') {
    candObs = cand.timeoutObs;
    out.diffs = [{ field: 'timeout', step: cand.step, ref: refObs.report, cand: candObs?.report ?? '', detail: `TIMEOUT: candidate ${cand.why}` }];
  }
  if (out.diffs.length) {
    out.status = 'different';
    out.refReport = refObs.report;
    out.candReport = candObs?.report ?? '';
    if (candObs) for (let i = 0; i < 24; i++) if (refObs.text[i] !== candObs.text[i]) out.rows.push([i, refObs.text[i], candObs.text[i]]);
  }
  return out;
}

// The start-up screens, as a pseudo case with the id "boot".
export function bootPair(refRig, candRig, allow = []) {
  const out = { id: 'boot', status: 'same', why: '', diffs: [], allowed: [], rows: [], refFrames: 0, candFrames: 0, typed: [], covers: [], kinds: [], steps: ['power on'] };
  if (candRig.bootProblem) {
    out.diffs = [{ field: 'timeout', step: 0, ref: refRig.bootObs.report, cand: candRig.bootObs.report, detail: `TIMEOUT: candidate ${candRig.bootProblem}` }];
  } else {
    for (const d of compare(refRig.bootObs, candRig.bootObs, channelComparers(refRig))) {
      const entry = allow.find((a) => a.case === 'boot' && a.field === d.field);
      if (entry) out.allowed.push({ case: 'boot', field: d.field, step: 0, reason: entry.reason });
      else out.diffs.push(d);
    }
  }
  if (out.diffs.length) {
    out.status = 'different';
    out.refReport = refRig.bootObs.report;
    out.candReport = candRig.bootObs.report;
    for (let i = 0; i < 24; i++) if (refRig.bootObs.text[i] !== candRig.bootObs.text[i]) out.rows.push([i, refRig.bootObs.text[i], candRig.bootObs.text[i]]);
  }
  return out;
}

// For {tape:{fromSave:id}}: the blocks the reference saved while running case `id`.
export function tapeSource(refRig, cases, reference = judgeReference) {
  const saved = new Map();
  return (id) => {
    if (!saved.has(id)) {
      const source = cases.find((c) => c.id === id);
      const run = source && !source.steps.some((s) => s.tape?.fromSave) ? reference(refRig, source, {}) : null;
      saved.set(id, run?.status === 'ok' ? run.checkpoints.flatMap((o) => o.tape?.blocks ?? []) : null);
    }
    return saved.get(id);
  };
}
