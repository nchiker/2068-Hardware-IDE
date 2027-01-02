// The film's rough music (original): 150 beats a minute, 96 video frames a bar at 60 a second, drums on the beat, one
// hook. Two AY chips' worth of square waves and noise, with volume steps once a frame; sampled drums and a chord stab
// in TWIST. Not the show's score (step B1 writes that): this is to hear the beat the pictures cut to.
"use strict";
import { LEVELS } from '../lib/ay.mjs';
import { SCENES, FRAMES_A_BAR } from '../layout.mjs';

export const RATE = 44100, A_FRAME = 735, BEAT = FRAMES_A_BAR / 4, STEP = FRAMES_A_BAR / 16;
export const SECTIONS = (() => { let at = 0; return SCENES.map((s) => { const r = { ...s, start: at * FRAMES_A_BAR, frames: s.bars * FRAMES_A_BAR }; at += s.bars; return r; }); })();
export const FRAMES = SECTIONS.reduce((a, s) => a + s.frames, 0);

const NAMES = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const midi = (s) => { const m = /^([A-G]#?)(\d)$/.exec(s); return 12 * (+m[2] + 1) + NAMES[m[1]]; };
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const bar = (text) => { const t = text.trim().split(/\s+/); if (t.length !== 16) throw new Error('bar: ' + text); return t.map((x) => x === '.' ? 0 : x === '-' ? -1 : midi(x)); };
const HOOK = [
  bar('D5 . . A4 . . D5 . E5 . F5 . . . E5 .'), bar('D5 . . F5 . . A#5 . . . A5 . F5 . . .'),
  bar('C5 . . F5 . . A5 . G5 . F5 . . . C5 .'), bar('E5 . . G5 . . C6 . . . A#5 . G5 . E5 .'),
  bar('D5 . . A4 . . D5 . E5 . F5 . . . A5 .'), bar('A#5 . . A5 . . F5 . D5 . . . F5 . A5 .'),
  bar('C6 . . A5 . . F5 . G5 . A5 . . . C6 .'), bar('E5 . G5 . C6 . E6 . D6 . C6 . A#5 . C6 .'),
];
const HOOK_CHORDS = ['Dm', 'Bb', 'F', 'C'];
const BIG = [
  bar('F5 . . . . . D5 . F5 . . . A#5 . . .'), bar('G5 . . . . . E5 . G5 . . . C6 . . .'),
  bar('A5 . . . . . . . F5 . A5 . D6 . . .'), bar('C6 . . . A5 . . . F5 . . . D5 . E5 .'),
  bar('F5 . . . . . D5 . F5 . . . A#5 . D6 .'), bar('E6 . . . . . C6 . G5 . . . C6 . E6 .'),
  bar('E6 . . . C#6 . . . A5 . . . E5 . . .'), bar('A5 . C#6 . E6 . . . . . C#6 . E6 . G6 .'),
];
const BIG_CHORDS = ['Bb', 'C', 'Dm', 'Dm', 'Bb', 'C', 'A', 'A'];
const SECOND = [bar('A5 . . . . . G5 . F5 . . . D5 . . .'), bar('F5 . . . . . G5 . A5 . . . A#5 . . .'), bar('A5 . . . C6 . . . A5 . . . F5 . . .'), bar('G5 . . . E5 . . . C5 . D5 . E5 . G5 .')];
const CHORD = { Dm: [midi('D2'), 0, 3, 7], Bb: [midi('A#1'), 0, 4, 7], F: [midi('F2'), 0, 4, 7], C: [midi('C2'), 0, 4, 7], A: [midi('A1'), 0, 4, 7] };
const drums = (k, s, h) => ({ k, s, h });
const MAIN = drums([0, 4, 8, 12], [4, 12], [2, 6, 10, 14]), BROKEN = drums([0, 3, 10, 11], [4, 12, 15], [0, 2, 6, 8, 14]);
const HEAVY = drums([0, 4, 8, 10, 12], [4, 12], [2, 3, 6, 7, 10, 11, 14, 15]), HALF = drums([0, 10], [8], [4, 12]), NONE = drums([], [], []);

// events: { at (frame), voice, ... }; kicks and snares are what the pictures listen to
export function score() {
  const notes = [], kicks = [], snares = [], hits = [];
  const note = (at, n, len, kind, vol = 12) => { if (at < FRAMES) notes.push({ at, n, len, kind, vol }); };
  const kick = (at, sampled) => { kicks.push(at); hits.push({ at, kind: sampled ? 'bigkick' : 'kick' }); };
  const snare = (at, sampled, vol = 1) => { snares.push(at); hits.push({ at, kind: sampled ? 'bigsnare' : 'snare', vol }); };
  for (const sec of SECTIONS) {
    const name = sec.name;
    for (let b = 0; b < sec.bars; b++) {
      const at = sec.start + b * FRAMES_A_BAR, last = b === sec.bars - 1;
      const big = name === 'WAVES', key = name === 'ROTOR' || name === 'POUR' ? 3 : name === 'MEGAMIX' && b >= 4 ? 2 : 0;
      const cname = big ? BIG_CHORDS[b % 8] : HOOK_CHORDS[b % 4], chord = CHORD[cname], root = chord[0] + key;
      let beat = MAIN;
      if (name === 'GLASS' || name === 'TUNNEL') beat = BROKEN;
      if (name === 'TWIST' || name === 'MEGAMIX' || name === 'FINALE') beat = HEAVY;
      if (name === 'BURST' && b < 4) beat = NONE;
      if (name === 'DOTS' && b >= 4 && b < 8) beat = HALF;
      if (name === 'THREAD') beat = b < 4 ? HALF : MAIN;
      if (name === 'FINALE' && last) beat = NONE;
      const sampled = name === 'TWIST';
      const fill = (last || name === 'MEGAMIX') && !(name === 'FINALE' && last);
      for (const k of beat.k) if (!(fill && k >= 12)) kick(at + k * STEP, sampled);
      for (const k of beat.s) if (!(fill && k >= 12)) snare(at + k * STEP, sampled);
      for (const k of beat.h) if (!(fill && k >= 12)) hits.push({ at: at + k * STEP, kind: k % 8 === 6 ? 'open' : 'hat' });
      if (fill) { kick(at + 12 * STEP, sampled); for (let k = 12; k < 16; k++) snare(at + k * STEP, sampled, 0.5 + (k - 12) * 0.17); }
      if (name === 'BURST' && b < 4) {                        // hits and a rising noise, then the beat drops
        kick(at, false); kick(at + 2 * BEAT, false); hits.push({ at, kind: 'crash' });
        for (let k = 0; k < 16; k++) if (b >= 2 && (b === 3 || k % 2 === 0)) hits.push({ at: at + k * STEP, kind: 'rise', vol: ((b - 2) * 16 + k) / 32 });
        for (let k = 0; k < 16; k++) note(at + k * STEP, root + 24 + [0, 7, 12, 19][k % 4] + (b >= 2 ? 12 : 0), STEP - 1, 'arp', 5 + b);
        note(at, root, BEAT * 3, 'bass', 13);
        continue;
      }
      if (b === 0 && name !== 'BURST') hits.push({ at, kind: 'crash' });
      // bass
      if (name === 'THREAD') for (let k = 0; k < 16; k += 2) note(at + k * STEP, root + (k === 14 ? 1 : 0), STEP + 3, 'bass', 8 + Math.floor(b / 2));
      else if (!(name === 'FINALE' && last)) for (let k = 0; k < 16; k += 2) note(at + k * STEP, root + (k % 4 === 2 ? 12 : 0) + (k === 14 ? 7 : 0), STEP + 4, 'bass', 13);
      // arpeggio
      const dense = name !== 'THREAD' && !(name === 'DOTS' && b >= 4 && b < 8);
      if (name === 'FINALE' && last) { for (let k = 0; k < 12; k++) note(at + k * STEP, root + 60 - k * 3, STEP, 'arp', 12 - k); continue; }
      if (dense) for (let k = 0; k < 16; k++) note(at + k * STEP, root + 36 + chord[1 + (k % 3)] + (k % 6 >= 3 ? 12 : 0), STEP - 2, 'arp', name === 'GLASS' || name === 'TUNNEL' ? 9 : 6);
      else if (name === 'THREAD') for (let k = 0; k < 16; k += b < 6 ? 4 : 2) note(at + k * STEP, root + 36 + chord[1 + ((k / 2) % 3)] + 2 * b, 3, 'arp', 4 + b);
      // the tune
      let tune = HOOK[(b % 4) + (b % 8 >= 4 ? 4 : 0)];
      if (name === 'GLASS' || name === 'TUNNEL') tune = b >= 4 || name === 'TUNNEL' ? SECOND[b % 4] : null;
      if (big) tune = BIG[b % 8];
      if (name === 'THREAD') tune = null;
      if (name === 'DOTS' && b >= 4 && b < 8) tune = null;
      if (name === 'DOTS' && b >= 8) for (let k = 0; k < 16; k += b >= 10 ? 1 : 2) snare(at + k * STEP, false, 0.15 + 0.1 * (b - 8));
      if (tune) tune.forEach((n, k) => {
        if (n <= 0) return;
        let len = 1;
        while (k + len < 16 && tune[k + len] === 0) len++;
        note(at + k * STEP, n + key, len * STEP, 'lead', 13);
        note(at + k * STEP + STEP * 3, n + key, Math.min(len, 2) * STEP, 'echo', name === 'ROTOR' || name === 'POUR' ? 9 : 6);
      });
      if (big) for (const i of [1, 2, 3]) note(at, root + 24 + chord[i], FRAMES_A_BAR - 2, 'pad', 7);
      if (sampled && b % 2 === 1) { hits.push({ at: at + 6 * STEP, kind: 'stab', n: root + 36 }); hits.push({ at: at + 14 * STEP, kind: 'stab', n: root + 36 }); }
    }
  }
  const order = (a, b) => a - b;
  return { notes, hits, kicks: [...new Set(kicks)].sort(order), snares: [...new Set(snares)].sort(order) };
}

export function wav(sc = score()) {
  const out = new Float32Array(FRAMES * A_FRAME);
  const level = (v) => LEVELS[Math.max(0, Math.min(15, Math.round(v)))] / 255;
  let seed = 1;
  const white = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 2147483648 - 1; };
  const add = (at, len, f) => { const s0 = at * A_FRAME, n = Math.round(len); for (let i = 0; i < n && s0 + i < out.length; i++) out[s0 + i] += f(i, Math.floor(i / A_FRAME), i / RATE); };
  const square = (phase) => (phase % 1) < 0.5 ? 1 : -1;
  for (const { at, n, len, kind, vol } of sc.notes) {
    const f = hz(n);
    const gain = { bass: 0.20, arp: 0.08, lead: 0.17, echo: 0.09, pad: 0.06 }[kind];
    add(at, len * A_FRAME, (i, frame, t) => {
      const v = kind === 'arp' ? vol - frame * 2 : kind === 'bass' ? vol - frame * 0.5 : kind === 'pad' ? vol : vol - Math.max(0, frame - 2) * 0.25;
      const wobble = kind === 'lead' && frame > 8 ? 1 + 0.006 * Math.sin(t * 38) : 1;
      return square(f * wobble * t) * level(v) * gain;
    });
  }
  for (const { at, kind, vol = 1, n } of sc.hits) {
    if (kind === 'kick') add(at, 9 * A_FRAME, (i, frame, t) => (square(45 * t + 3.2 * (1 - Math.exp(-t * 30))) * level(15 - frame) * 0.42) + (frame < 1 ? white() * 0.2 : 0));
    else if (kind === 'snare') add(at, 9 * A_FRAME, (i, frame, t) => (white() * 0.28 + square(190 * t) * 0.08) * level(14 - frame * 1.2) * vol);
    else if (kind === 'hat') add(at, 2 * A_FRAME, (i, frame) => white() * (i % 2 ? 1 : -1) * level(12 - frame * 3) * 0.16);
    else if (kind === 'open') add(at, 7 * A_FRAME, (i, frame) => white() * (i % 2 ? 1 : -1) * level(12 - frame) * 0.15);
    else if (kind === 'crash') add(at, 40 * A_FRAME, (i, frame) => white() * level(14 - frame / 4) * 0.22);
    else if (kind === 'rise') add(at, STEP * A_FRAME, () => white() * (0.03 + 0.2 * vol));
    // the sampled ones: sines and formants, 8-bit steps held for a video line (15.7 kHz)
    else {
      const held = (f, len) => { let v = 0; add(at, len * A_FRAME, (i, frame, t) => { if (i % 3 === 0) v = Math.round(f(t) * 63) / 63; return v; }); };
      if (kind === 'bigkick') held((t) => Math.sin(2 * Math.PI * (48 * t + 4 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 11) * 0.75, 14);
      else if (kind === 'bigsnare') held((t) => (white() * 0.5 + Math.sin(2 * Math.PI * 185 * t) * 0.5) * Math.exp(-t * 18) * 0.65 * vol, 10);
      else held((t) => [0, 3, 7, 12].reduce((a, k) => a + (((hz(n + k) * t) % 1) * 2 - 1), 0) * 0.11 * Math.min(1, t * 60) * Math.exp(-t * 6) * (1 + Math.sin(2 * Math.PI * 760 * t)), 22);
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const data = Buffer.alloc(44 + out.length * 2), g = 30000 / Math.min(peak, 1.15);
  data.write('RIFF', 0); data.writeUInt32LE(36 + out.length * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(out.length * 2, 40);
  for (let i = 0; i < out.length; i++) data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * g))), 44 + 2 * i);
  return data;
}
// how hard the last kick or snare still rings at frame f: 1 on the beat, falling to 0
export const pulse = (list, f, decay = 8) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] <= f) lo = m + 1; else hi = m; } return lo ? Math.exp(-(f - list[lo - 1]) / decay) : 0; };
