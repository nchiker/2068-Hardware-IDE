// Run one program's script on the rom-compare rig, and compare a candidate ROM pair with the reference.
// The rig, the observation and the comparison are tests/rom-compare's; this file adds only what a whole program
// needs: a TAP, TZX or cartridge put in as it is, a wait for the tape, and checks at fixed points of the script.
// Checks are "now" checks: they compare at a place in the script, so a candidate whose timing differs on a path
// a program takes will show differences.
"use strict";

import { compare } from '../rom-compare/observe.mjs';
import { LIMITS } from '../rom-compare/api.mjs';
import { createPrinter } from '../rom-compare/channels.mjs';
import { STOCK_SYMBOLS } from '../../app/pc-keyboard.js';
import { loadProgram, sha256 } from './files.mjs';

// The rig's tape channel decodes what the ROM saves, and calls anything else an error. Games that make sound with
// the tape-out bit are such an error, so only the printer channel is used and the bit's changes are counted.
export const CHANNELS = Object.freeze({ supported: ['printer'], createChannel: () => createPrinter() });

const LOAD_KEYS = [['J'], ['SS', 'P'], ['SS', 'P'], ['ENTER']];
const LOAD_CAP = 60000;                              // frames: more than 5 minutes of tape and margin
const NEVER_STARTED = 600, QUIET_BETWEEN = 300, QUIET_AFTER_END = 100;

class Timeout extends Error {}

const chordOf = (c) => (/[a-z0-9]/i.test(c) ? [c.toUpperCase()] : c === ' ' ? ['SPACE'] : c === '\n' ? ['ENTER'] : ['SS', STOCK_SYMBOLS[c]]);

// Run until a tape that started has been quiet for a while. -> did it start?
function waitForTape(session) {
  const tape = session.machine.tape;
  for (let quiet = 0, started = false, n = 0; n < LOAD_CAP; n++) {
    session.frame();
    if (tape.state === 'playing') { started = true; quiet = 0; } else quiet++;
    if (started && (quiet > QUIET_BETWEEN || (tape.state === 'done' && quiet > QUIET_AFTER_END))) return true;
    if (!started && quiet > NEVER_STARTED) return false;
  }
  return true;
}

// What identifies the picture: the display memory in use, the video mode and the border.
export function screenHash(obs) {
  const parts = [obs.screen, obs.attrs, obs.screen2 ?? new Uint8Array(0), Uint8Array.of(obs.videoMode, obs.border)];
  return sha256(Buffer.concat(parts.map((p) => Buffer.from(p)))).slice(0, 16);
}

function checkpoint(session, name, stepNumber) {
  const micEdges = session.recorder.log.tapeEdges;
  const obs = session.checkpoint(stepNumber);
  obs.micEdges = micEdges;
  obs.name = name;
  return obs;
}

// -> { status: 'ok'|'timeout'|'invalid', why, checkpoints, stepFrames, frames, timeoutObs, session }
// stepFrames: the reference's frames per step; given for the candidate, whose limit per step is 3x that + 100.
export function runScript(rig, entry, steps, bytes, { stepFrames = null } = {}) {
  const result = { status: 'ok', why: '', checkpoints: [], stepFrames: [], frames: 0, timeoutObs: null, session: null };
  let at = 0;
  try {
    const session = result.session = rig.fresh({});
    if (entry.format === 'dck') {
      const why = session.machine.insertCartridge(bytes);
      if (why) throw new Error(`cartridge: ${why}`);
      session.machine.reset();
    } else {
      const why = session.machine.tape.insert(bytes);
      if (why) throw new Error(`tape: ${why}`);
      session.tapeInserted = true;                   // as the rig does: tape stripes are not compared
    }
    for (const [i, step] of steps.entries()) {
      at = i;
      const start = session.frames;
      session.deadline = stepFrames ? start + stepFrames[i] * LIMITS.candidateFactor + LIMITS.candidateExtra : Infinity;
      if (step.do === 'load' || step.do === 'tape') {
        if (step.do === 'load') session.keys(LOAD_KEYS);
        if (!waitForTape(session) && !stepFrames) { Object.assign(result, { status: 'invalid', why: `step ${i + 1}: the tape never started` }); break; }
      } else if (step.do === 'wait') session.run(step.frames);
      else if (step.do === 'type') session.keys([...step.text].map(chordOf));
      else if (step.do === 'press') session.keys(step.chords);
      else if (step.do === 'hold') {
        session.chord(step.keys); session.run(step.frames); session.chord([]); session.run(LIMITS.chordUp);
      } else if (step.do === 'joy') {
        session.machine.sound.joystick.set([step.value, 0xFF]); session.run(step.frames); session.machine.sound.joystick.set([0xFF, 0xFF]);
      } else if (step.do === 'check') result.checkpoints.push(checkpoint(session, step.name, i + 1));
      else throw new Error(`unknown step ${step.do}`);
      result.stepFrames[i] = session.frames - start;
    }
  } catch (error) {
    if (error.message !== 'frame limit') return Object.assign(result, { status: 'invalid', why: `step ${at + 1}: ${error.stack ?? error.message}` });
    Object.assign(result, { status: 'timeout', why: `step ${at + 1}: more than ${LIMITS.candidateFactor}x the reference's frames` });
    try { result.timeoutObs = checkpoint(result.session, '(timeout)', at + 1); } catch (e) { return Object.assign(result, { status: 'invalid', why: e.message }); }
  }
  result.frames = result.session?.frames ?? 0;
  return result;
}

// Why the reference run cannot prove anything, or null. expected: { checkName: screen hash } seen and looked at.
export function witnessProblem(steps, run, expected) {
  const seen = new Map();
  const checks = steps.filter((s) => s.do === 'check');
  if (!checks.length || run.checkpoints.length !== checks.length) return `${run.checkpoints.length} of ${checks.length} checks were reached`;
  for (const [i, step] of checks.entries()) {
    const obs = run.checkpoints[i], hash = screenHash(obs);
    if (step.text && !step.text.test(obs.text.join('\n'))) {
      return `check "${step.name}": screen text does not match ${step.text}: ${obs.text.filter(Boolean).join(' | ').slice(0, 200)}`;
    }
    if (step.after !== undefined) {
      if (!seen.has(step.after)) return `check "${step.name}": no earlier check "${step.after}"`;
      if (seen.get(step.after) === hash) return `check "${step.name}": the screen is the same as at "${step.after}", so nothing answered`;
    }
    seen.set(step.name, hash);
    if (expected) {
      if (expected[step.name] === undefined) return `check "${step.name}": no recorded screen (look at it, then --record)`;
      if (expected[step.name] !== hash) {
        return `check "${step.name}": the reference screen is not the recorded one (${hash}, recorded ${expected[step.name]}). Look with --shots; do not just --record`;
      }
    }
  }
  return null;
}

const clip = (s, n = 160) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);

// Reference against candidate. -> { id, status, why, depth, diffs, rows, check, refFrames, candFrames, hashes }
// reference: stands in for the reference's run (programs.mjs --cache).
export function runProgramPair(refRig, candRig, entry, script, { expected = null, onReference = null, reference = runScript } = {}) {
  const out = { id: entry.id, status: 'same', why: '', depth: script.depth, diffs: [], rows: [], check: '', checks: 0, refFrames: 0, candFrames: 0, hashes: {} };
  const invalid = (why) => Object.assign(out, { status: 'invalid', why });
  let bytes;
  try { bytes = loadProgram(entry); } catch (error) { return invalid(error.message); }
  const ref = reference(refRig, entry, script.steps, bytes);
  onReference?.(ref);
  if (ref.status !== 'ok') return invalid(`reference: ${ref.why}`);
  out.refFrames = ref.frames;
  out.checks = ref.checkpoints.length;
  out.hashes = Object.fromEntries(ref.checkpoints.map((o) => [o.name, screenHash(o)]));
  const problem = witnessProblem(script.steps, ref, expected);
  if (problem) return invalid(`reference: ${problem}`);

  const cand = runScript(candRig, entry, script.steps, bytes, { stepFrames: ref.stepFrames });
  if (cand.status === 'invalid') return invalid(`candidate: ${cand.why}`);
  out.candFrames = cand.frames;
  // Only the first differing check is reported: what follows is usually a consequence.
  for (let i = 0; i < ref.checkpoints.length && !out.diffs.length; i++) {
    const a = ref.checkpoints[i], b = cand.checkpoints[i] ?? null;
    let shown = b;
    if (b) {
      out.diffs = compare(a, b, { printer: createPrinter().compare });
      if (a.micEdges !== b.micEdges) out.diffs.push({ field: 'micEdges', step: a.step, ref: `${a.micEdges}`, cand: `${b.micEdges}`, detail: 'changes of the tape-out bit' });
    } else {
      shown = cand.timeoutObs;
      out.diffs = [{ field: 'timeout', step: a.step, ref: a.report, cand: shown?.report ?? '', detail: `candidate ${cand.why || `reached ${cand.checkpoints.length} checks`}` }];
    }
    if (out.diffs.length) {
      out.status = 'different';
      out.check = a.name;
      if (shown) for (let row = 0; row < 24; row++) if (a.text[row] !== shown.text[row]) out.rows.push([row, clip(a.text[row]), clip(shown.text[row])]);
    }
  }
  return out;
}
