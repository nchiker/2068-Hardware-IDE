// AFTERGLOW's soundtrack (original), six voices on two AY chips. 6 ticks a row at 60 Hz = 150 BPM; a pattern is 32 rows (two bars).
"use strict";
const NAMES = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
export const note = (s) => { const m = /^([A-G]#?)(\d)$/.exec(s); if (!m) throw new Error('note ' + s); return (m[2] - 1) * 12 + NAMES[m[1]] + 2; };
const rows = (text) => {
  const r = text.trim().split(/\s+/).map((t) => t === '.' ? 0 : t === '-' ? 1 : note(t));
  if (r.length !== 32) throw new Error('pattern of ' + r.length + ' rows: ' + text);
  return r;
};
// chords: [root for bass (octave 2), minor, pad note]
const CH = { Am: ['A2', 1, 'C4'], F: ['F2', 0, 'A3'], C: ['C3', 0, 'G3'], G: ['G2', 0, 'B3'], Em: ['E2', 1, 'B3'], E: ['E2', 0, 'G#3'], Dm: ['D2', 1, 'A3'] };
const BASS = [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 12, 0, 12];
const bassOf = (a, b) => [a, b].flatMap((c) => BASS.map((o, i) => (i % 2 === 0 || i === 13 || i === 15) ? note(CH[c][0]) + o : 0));
// the arpeggio voice: a chord root, high; bit 7 says minor
const arpOf = (a, b) => [a, b].flatMap((c) => Array.from({ length: 16 }, (_, i) => [0, 3, 6, 10, 12, 14].includes(i) ? (note(CH[c][0]) + 24) | (CH[c][1] ? 128 : 0) : 0));
const padOf = (a, b) => [a, b].flatMap((c) => Array.from({ length: 16 }, (_, i) => i === 0 ? note(CH[c][2]) : 0));
// drums: 2 kick, 3 snare, 4 closed hat, 5 open hat (0 is nothing, 1 is off, as for notes)
const beat = (s) => [...s].map((c) => ({ '.': 0, k: 2, s: 3, h: 4, o: 5 })[c]);
const DRUMS = {
  none: beat('................................'),
  hats: beat('..h...h...h...h...h...h...h...h.'),
  build: beat('k...k...k...k...k.k.k.k.sssssss.'.slice(0, 32)),
  main: beat('k.h.s.h.k.hks.o.k.h.s.h.k.hks.hh'),
  fill: beat('k.h.s.h.k.hks.o.k.h.s.h.s.sskkss'),
  half: beat('k.....h.....s...k..k..h.....s...'),
};
const LEAD = {
  rest: rows('- . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .'),
  a: rows('E5 . . . A5 . . . G5 . E5 . C5 . D5 . E5 . . . . . C5 . A4 . . . C5 . D5 .'),
  b: rows('E5 . . . G5 . . . C6 . . B5 . . G5 . D5 . . . . . B4 . D5 . . . G5 . F5 .'),
  a2: rows('E5 . A5 . . . B5 . C6 . B5 . A5 . E5 . F5 . . . A5 . . . G5 . F5 . E5 . C5 .'),
  b2: rows('E5 . . G5 . . C6 . . . D6 . C6 . B5 . B5 . . . G5 . . . D5 . E5 . G5 . B5 .'),
  c1: rows('A5 . . . . . G5 . F5 . . . A5 . C6 . B5 . . . . . A5 . G5 . . . D5 . . .'),
  c2: rows('G5 . . . B5 . . . E6 . . D6 . . B5 . C6 . . . . . B5 . A5 . . . E5 . . .'),
  c3: rows('A5 . C6 . F6 . . . E6 . C6 . A5 . . . D6 . . . B5 . . . G5 . B5 . D6 . . .'),
  c4: rows('E6 . . . . . . . B5 . . . G#5 . . . B5 . . . G#5 . . . E5 . G#5 . B5 . D6 .'),
};
// [chords, lead, drums, bass on, arp on]
const SONG = [
  ['Am', 'F', 'rest', 'none', 0, 1], ['C', 'G', 'rest', 'hats', 0, 1], ['Am', 'F', 'rest', 'hats', 1, 1], ['C', 'G', 'rest', 'build', 1, 1],
  ['Am', 'F', 'a', 'main', 1, 1], ['C', 'G', 'b', 'main', 1, 1], ['Am', 'F', 'a2', 'main', 1, 1], ['C', 'G', 'b2', 'fill', 1, 1],
  ['F', 'G', 'c1', 'main', 1, 1], ['Em', 'Am', 'c2', 'main', 1, 1], ['F', 'G', 'c3', 'main', 1, 1], ['E', 'E', 'c4', 'fill', 1, 1],
  ['Am', 'F', 'rest', 'half', 1, 1], ['C', 'G', 'b', 'half', 1, 1], ['Dm', 'F', 'rest', 'half', 1, 1], ['E', 'E', 'rest', 'build', 1, 1],
  ['Am', 'F', 'a2', 'main', 1, 1], ['C', 'G', 'b2', 'fill', 1, 1], ['F', 'G', 'c1', 'main', 1, 1], ['Em', 'Am', 'c2', 'main', 1, 1],
  ['F', 'G', 'c3', 'main', 1, 1], ['E', 'E', 'c4', 'fill', 1, 1],
];
export const LOOP_TO = 4;

// Each order entry is five pattern numbers: bass, arpeggio, drums, lead, pad.
export function song() {
  const patterns = [], index = new Map();
  const id = (p) => { const k = p.join(); if (!index.has(k)) { index.set(k, patterns.length); patterns.push(p); } return index.get(k); };
  const none = Array(32).fill(0), off = [1, ...Array(31).fill(0)];
  const order = SONG.map(([a, b, lead, drums, bass, arp]) => [
    id(bass ? bassOf(a, b) : off), id(arp ? arpOf(a, b) : off), id(DRUMS[drums] ?? none), id(LEAD[lead]), id(padOf(a, b)),
  ]);
  return { order, patterns };
}
// AY periods for note numbers 0.. (0 and 1 are not notes): C1 is note 2
export const periods = () => Array.from({ length: 98 }, (_, n) => n < 2 ? 0 : Math.round(1764000 / (16 * 440 * 2 ** ((n - 2 - 45) / 12))));
