// 2068 Leap's score (plan step B1): our own tunes, 140 bars at 150 beats a minute, on both AY chips. The drum grid
// and the cut times are the approved film's (film/music.mjs); music/check.mjs holds them to it.
//
//   events(name)          what a section plays: notes, drums, noise effects (frames from the section's start)
//   part(bars, entry)     the register writes of one part-table entry, a list of [register, value] for each frame
//                         (lib/stream.mjs). entry = { name, variant }: the scene; a one-bar entry with a variant is
//                         that scene's bar of MEGAMIX. Registers 0-13 are the first AY, $80-$8D the second.
//
// Voices: first AY   A bass, B drums, C arpeggio
//         second AY  A tune, B echo or harmony, C pad, crash and rising noise
// TWIST plays sampled drums and stabs on the second AY's volumes (music/samples.mjs), so there the score is the
// first AY's alone (A bass, B tune, C arpeggio) and writes nothing to the second.
"use strict";
import { SCENES, FRAMES_A_BAR } from '../layout.mjs';

export const BEAT = FRAMES_A_BAR / 4, STEP = FRAMES_A_BAR / 16;
export const AY_HZ = 1764000;                                   // both chips' clock (core/sound.js)
export const SECTIONS = (() => { let at = 0; return SCENES.map(({ name, bars }) => { const s = { name, bars, startBar: at }; at += bars; return s; }); })();
export const TOTAL_BARS = SECTIONS.reduce((a, s) => a + s.bars, 0);
export const MIX = ['SOLIDS', 'TUNNEL', 'TWIST', 'DOTS', 'GLASS', 'ROAD', 'ROTOR', 'THREAD'];    // MEGAMIX, a bar each

// ---- notes
const NAMES = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
export const midi = (s) => { const m = /^([A-G]#?)(\d)$/.exec(s); return 12 * (+m[2] + 1) + NAMES[m[1]]; };
export const hz = (n) => 440 * 2 ** ((n - 69) / 12);
// a bar in sixteenths: a note, "." held (the note before goes on), "-" silence
const bar = (text) => { const t = text.trim().split(/\s+/); if (t.length !== 16) throw new Error('bar: ' + text); return t.map((x) => x === '.' ? 0 : x === '-' ? -1 : midi(x)); };

// ---- the tunes
const HOOK = [                                                   // Dm Bb F C, twice
  'D5 . . A4 . . D5 . E5 . F5 . . . E5 .', 'D5 . . F5 . . A#5 . . . A5 . F5 . . .',
  'C5 . . F5 . . A5 . G5 . F5 . . . C5 .', 'E5 . . G5 . . C6 . . . A#5 . G5 . E5 .',
  'D5 . . A4 . . D5 . E5 . F5 . . . A5 .', 'A#5 . . A5 . . F5 . D5 . . . F5 . A5 .',
  'C6 . . A5 . . F5 . G5 . A5 . . . C6 .', 'E5 . G5 . C6 . E6 . D6 . C6 . A#5 . C6 .',
].map(bar);
const RIDE = [                                                   // the road's tune: long notes over the same chords
  'A5 . A5 . . . D6 . C6 . A5 . F5 . . .', 'A#5 . . . D6 . . . F6 . E6 . D6 . . .',
  'C6 . A5 . F5 . A5 . C6 . . . A5 . . .', 'G5 . . . E5 . G5 . A#5 . A5 . G5 . E5 .',
].map(bar);
const SECOND = [                                                 // the tunnel's tune
  'A5 . . . . . G5 . F5 . . . D5 . . .', 'F5 . . . . . G5 . A5 . . . A#5 . . .',
  'A5 . . . C6 . . . A5 . . . F5 . . .', 'G5 . . . E5 . . . C5 . D5 . E5 . G5 .',
].map(bar);
const SECOND_UP = [                                              // and its turn, higher
  'D6 . . . . . C6 . A5 . . . F5 . . .', 'A#5 . . . . . C6 . D6 . . . F6 . . .',
  'C6 . . . F6 . . . C6 . . . A5 . . .', 'G5 . . . C6 . . . E6 . D6 . C6 . E6 .',
].map(bar);
const GLINT = [                                                  // the glass's first bars: a few high drops
  '- . . . . . A5 . . . - . D6 . - .', '- . . . . . A#5 . . . - . F6 . - .',
  '- . . . . . C6 . . . - . F6 . - .', '- . . . E6 . - . G6 . - . E6 . C6 .',
].map(bar);
const BIG = [                                                    // WAVES: Bb C Dm Dm Bb C A A
  'F5 . . . . . D5 . F5 . . . A#5 . . .', 'G5 . . . . . E5 . G5 . . . C6 . . .',
  'A5 . . . . . . . F5 . A5 . D6 . . .', 'C6 . . . A5 . . . F5 . . . D5 . E5 .',
  'F5 . . . . . D5 . F5 . . . A#5 . D6 .', 'E6 . . . . . C6 . G5 . . . C6 . E6 .',
  'E6 . . . C#6 . . . A5 . . . E5 . . .', 'A5 . C#6 . E6 . . . . . C#6 . E6 . G6 .',
].map(bar);

const HOOK_CHORDS = ['Dm', 'Bb', 'F', 'C'];
const BIG_CHORDS = ['Bb', 'C', 'Dm', 'Dm', 'Bb', 'C', 'A', 'A'];
const CHORD = { Dm: [midi('D2'), 0, 3, 7], Bb: [midi('A#1'), 0, 4, 7], F: [midi('F2'), 0, 4, 7], C: [midi('C2'), 0, 4, 7], A: [midi('A1'), 0, 4, 7] };

// ---- the drum grid, in sixteenths (the film's)
const drums = (k, s, h) => ({ k, s, h });
const MAIN = drums([0, 4, 8, 12], [4, 12], [2, 6, 10, 14]), BROKEN = drums([0, 3, 10, 11], [4, 12, 15], [0, 2, 6, 8, 14]);
const HEAVY = drums([0, 4, 8, 10, 12], [4, 12], [2, 3, 6, 7, 10, 11, 14, 15]), HALF = drums([0, 10], [8], [4, 12]), NONE = drums([], [], []);

// ---- what each section plays
export function events(name) {
  const sec = SECTIONS.find((s) => s.name === name);
  if (!sec) throw new Error('no section ' + name);
  const notes = [], hits = [], fx = [];
  const note = (at, n, len, inst, vol) => { if (at < sec.bars * FRAMES_A_BAR) notes.push({ at, n, len, inst, vol }); };
  const hit = (at, kind, vol = 1) => hits.push({ at, kind, vol });
  for (let b = 0; b < sec.bars; b++) {
    const at = b * FRAMES_A_BAR, last = b === sec.bars - 1, s = (k) => at + k * STEP;
    const big = name === 'WAVES', key = name === 'ROTOR' || name === 'POUR' ? 3 : name === 'MEGAMIX' && b >= 4 ? 2 : 0;
    const chord = CHORD[big ? BIG_CHORDS[b % 8] : HOOK_CHORDS[b % 4]], root = chord[0] + key, tone = (i) => chord[1 + (i % 3)];
    let beat = MAIN;
    if (name === 'GLASS' || name === 'TUNNEL') beat = BROKEN;
    if (name === 'TWIST' || name === 'MEGAMIX' || name === 'FINALE') beat = HEAVY;
    if (name === 'BURST' && b < 4) beat = NONE;
    if (name === 'DOTS' && b >= 4 && b < 8) beat = HALF;
    if (name === 'THREAD') beat = b < 4 ? HALF : MAIN;
    if (name === 'FINALE' && last) beat = NONE;
    const fill = (last || name === 'MEGAMIX') && !(name === 'FINALE' && last);
    for (const k of beat.k) if (!(fill && k >= 12)) hit(s(k), 'kick');
    for (const k of beat.s) if (!(fill && k >= 12)) hit(s(k), 'snare');
    for (const k of beat.h) if (!(fill && k >= 12)) hit(s(k), k % 8 === 6 ? 'open' : 'hat');
    if (fill) { hit(s(12), 'kick'); for (let k = 12; k < 16; k++) hit(s(k), 'snare', 0.5 + (k - 12) * 0.17); }

    if (name === 'BURST' && b < 4) {                             // hits, a climbing arpeggio, a rising noise
      hit(s(0), 'kick'); hit(s(8), 'kick');
      if (b < 2) fx.push({ at, kind: 'crash', len: 90, vol: 14 });
      if (b === 2) fx.push({ at, kind: 'rise', len: 2 * FRAMES_A_BAR, vol: 13 });
      for (let k = 0; k < 16; k++) note(s(k), root + 24 + [0, 7, 12, 19][k % 4] + (b >= 2 ? 12 : 0), STEP, 'arp', 7 + b);
      note(s(0), root, BEAT * 3, 'bass', 14);
      note(s(0), root + 36 + [0, 3, 7, 12][b], FRAMES_A_BAR - 6, 'lead', 8 + b);
      continue;
    }
    if (b === 0 || (b % 8 === 0) || (name === 'BURST' && b === 4)) fx.push({ at, kind: 'crash', len: 56, vol: 14 });

    // bass
    const buzz = big || name === 'FINALE' || (name === 'MEGAMIX' && b >= 4) || name === 'TWIST';
    const bassAs = buzz ? 'buzz' : 'bass';
    if (name === 'THREAD') for (let k = 0; k < 16; k += 2) note(s(k), root + (k === 14 ? 1 : 0), STEP + 3, 'bass', 9 + Math.floor(b / 2));
    else if (name === 'FINALE' && last) note(s(0), root + 12, BEAT, 'bass', 13);
    else if (name === 'GLASS' || name === 'TUNNEL') [0, 3, 6, 8, 10, 11, 14].forEach((k, i) => note(s(k), root + [0, 0, 12, 0, 12, 7, 10][i], i === 1 || i === 2 ? 2 * STEP - 1 : STEP, 'bass', 14));
    else for (let k = 0; k < 16; k += 2) note(s(k), root + (k % 4 === 2 ? 12 : 0) + (k === 14 ? 7 : 0), 2 * STEP - (buzz ? 2 : 1), bassAs, 14);

    // arpeggio
    const dense = name !== 'THREAD' && !(name === 'DOTS' && b >= 4 && b < 8);
    if (name === 'FINALE' && last) { for (let k = 0; k < 12; k++) note(s(k), root + 60 - k * 3, STEP, 'arp', 12 - (k >> 1)); continue; }
    if (dense) for (let k = 0; k < 16; k++) note(s(k), root + 36 + tone(k) + (k % 6 >= 3 ? 12 : 0), STEP - 1, 'arp', name === 'GLASS' || name === 'TUNNEL' ? 10 : 8);
    else if (name === 'THREAD') for (let k = 0; k < 16; k += b < 6 ? 4 : 2) note(s(k), root + 36 + tone(k / 2) + 2 * b, 4, 'arp', 5 + b);
    else for (let k = 0; k < 16; k += 4) note(s(k), root + 36 + tone(k / 4), 3 * STEP, 'arp', 8);

    // the tune
    let tune = HOOK[b % 8];
    if (name === 'SOLIDS' && b >= 8) tune = RIDE[b % 4];
    if ((name === 'ROAD' && b >= 4 && b < 8) || (name === 'FINALE' && b >= 4 && b < 8)) tune = RIDE[b % 4];
    if (name === 'GLASS') tune = b >= 4 ? SECOND[b % 4] : GLINT[b % 4];
    if (name === 'TUNNEL') tune = (b >= 4 && b < 8 ? SECOND_UP : SECOND)[b % 4];
    if (big) tune = BIG[b % 8];
    if (name === 'THREAD' || (name === 'DOTS' && b >= 4 && b < 8)) tune = null;
    if (tune) tune.forEach((n, k) => {
      if (n <= 0) return;
      let len = 1;
      while (k + len < 16 && tune[k + len] === 0) len++;
      note(s(k), n + key, len * STEP, 'lead', 13);
      if (big && b >= 8) note(s(k), n + key - (chord[2] === 3 ? 5 : 4), len * STEP - 2, 'echo', 10);     // the second time, in harmony
      else note(s(k) + 3 * STEP, n + key + 0.08, Math.min(len, 3) * STEP, 'echo', name === 'ROTOR' || name === 'POUR' ? 10 : 7);
    });

    // pad: a chord spun a note every three frames; thin air in THREAD, and the noise that builds
    if (big || (name === 'FINALE' && b >= 8)) note(at, root + 36, FRAMES_A_BAR - 2, 'pad', 8), notes[notes.length - 1].spin = chord.slice(1);
    if (name === 'GLASS' && b < 4) note(at, root + 24, FRAMES_A_BAR - 2, 'pad', 7), notes[notes.length - 1].spin = [chord[2], 12];
    if (name === 'DOTS' && b >= 4 && b < 8) note(at, root + 36, FRAMES_A_BAR - 2, 'pad', 7), notes[notes.length - 1].spin = chord.slice(1);
    if (name === 'THREAD') note(at, midi('A5') + b, FRAMES_A_BAR, 'drone', 4 + Math.floor(b * 0.8));
    if (name === 'DOTS' && b >= 8) for (let k = 0; k < 16; k += b >= 10 ? 1 : 2) hit(s(k), 'roll', 0.3 + 0.12 * (b - 8) + k / 100);
    if ((name === 'DOTS' && b === 10) || (name === 'THREAD' && b === 6)) fx.push({ at, kind: 'rise', len: 2 * FRAMES_A_BAR, vol: 12 });
  }
  notes.sort((a, b) => a.at - b.at);
  return { name, bars: sec.bars, notes, hits, fx };
}

// the part of a section's events that falls in bars [from, from + count), as a section of its own
export function window(ev, from, count) {
  const a = from * FRAMES_A_BAR, z = a + count * FRAMES_A_BAR;
  const cut = (list) => list.filter((e) => e.at >= a && e.at < z).map((e) => ({ ...e, at: e.at - a }));
  return { name: ev.name, bars: count, notes: cut(ev.notes), hits: cut(ev.hits), fx: cut(ev.fx) };
}
// which section and bar a part-table entry plays
export function entry(bars, e = {}) {
  const name = String(e.name ?? '').toUpperCase();
  const known = SECTIONS.some((s) => s.name === name);
  if (known && e.variant && bars === 1 && MIX.includes(name)) return { name, from: MIX.indexOf(name), events: window(events('MEGAMIX'), MIX.indexOf(name), 1), sampled: name === 'TWIST' };
  const section = known ? name : 'SOLIDS';                       // a part that is no scene (the dummies): the drop
  const ev = events(section);
  const whole = { ...ev, bars, notes: [], hits: [], fx: [] };
  for (let at = 0; at < bars; at += ev.bars) for (const k of ['notes', 'hits', 'fx']) whole[k].push(...window(ev, 0, Math.min(ev.bars, bars - at))[k].map((x) => ({ ...x, at: x.at + at * FRAMES_A_BAR })));
  return { name: section, from: 0, events: whole, sampled: section === 'TWIST' };
}

// ---- the instruments: each turns a note or a hit into what its channel's registers should be, frame by frame
const period = (n) => Math.max(1, Math.min(4095, Math.round(AY_HZ / (16 * hz(n)))));
const DRUM = {
  kick: { len: 6, prio: 2, at: (a) => ({ tone: Math.round(AY_HZ / (16 * [230, 130, 85, 62, 50, 45][a])), noise: a === 0 ? 6 : 0, vol: [15, 15, 15, 13, 11, 7][a] }) },
  snare: { len: 9, prio: 3, at: (a, v) => ({ tone: a < 3 ? Math.round(AY_HZ / (16 * [220, 190, 170][a])) : 0, noise: 9, vol: Math.max(0, Math.round([15, 14, 12, 11, 9, 7, 5, 4, 2][a] - (1 - v) * 7)) }) },
  roll: { len: 4, prio: 1, at: (a, v) => ({ tone: 0, noise: 8, vol: Math.max(0, Math.round([12, 10, 7, 4][a] - (1 - v) * 7)) }) },
  hat: { len: 2, prio: 0, at: (a) => ({ tone: 0, noise: 1, vol: [10, 6][a] }) },
  open: { len: 7, prio: 0, at: (a) => ({ tone: 0, noise: 2, vol: [10, 10, 9, 8, 6, 5, 3][a] }) },
};
const VOICE = {
  bass: (n, a, len, v) => ({ tone: period(n), vol: a >= len - 1 ? v - 6 : v - Math.min(3, a >> 2) }),
  buzz: (n, a, len) => ({ env: Math.max(1, Math.round(AY_HZ / (256 * hz(n)))), vol: a >= len - 1 ? 0 : 16 }),
  arp: (n, a, len, v) => ({ tone: period(n), vol: Math.max(0, a >= len - 1 ? v - 6 : v - (a >= 2 ? 3 : 0)) }),
  lead: (n, a, len, v) => ({
    tone: period(n) + (a >= 14 ? [0, 1, 0, -1][((a - 14) >> 2) & 3] * Math.max(1, Math.round(period(n) / 160)) : 0),
    vol: Math.max(0, a >= len - 2 ? v - 6 : a < 3 ? v + 1 : v - Math.min(3, (a - 3) >> 3)),
  }),
  echo: (n, a, len, v) => ({ tone: period(n), vol: Math.max(0, a >= len - 2 ? v - 4 : v - Math.min(3, a >> 3)) }),
  pad: (n, a, len, v, spin) => ({ tone: period(n + spin[Math.floor(a / 3) % spin.length]), vol: Math.max(0, a < 6 ? v - 3 : a >= len - 6 ? v - 3 : v) }),
  drone: (n, a, len, v) => ({ tone: period(n) + (a >> 2) % 2, vol: v }),
};
const CHANNEL = { bass: [0, 0], buzz: [0, 0], arp: [0, 2], lead: [1, 0], echo: [1, 1], pad: [1, 2], drone: [1, 2] };
const ALONE = { bass: [0, 0], buzz: [0, 0], lead: [0, 1], arp: [0, 2] };      // TWIST: the first AY alone

// ---- the registers
// a part's entry as register writes: every register in its first frame, after that only what changes
export function render({ events: ev, sampled }) {
  const frames = ev.bars * FRAMES_A_BAR, channels = sampled ? ALONE : CHANNEL;
  const line = [[[], [], []], [[], [], []]];                     // the notes of each channel, in time order
  for (const x of ev.notes) { const c = channels[x.inst]; if (c) line[c[0]][c[1]].push(x); }
  const next = [[0, 0, 0], [0, 0, 0]];
  const now = [new Array(14).fill(0), new Array(14).fill(0)], out = [];
  for (const chip of now) { chip[6] = 8; chip[7] = 0x38; }
  const shown = [new Array(14).fill(-1), new Array(14).fill(-1)];
  const drumAt = new Map();
  for (const h of ev.hits) { const old = drumAt.get(h.at); if (!old || DRUM[h.kind].prio > DRUM[old.kind].prio) drumAt.set(h.at, { ...h, kick: h.kind === 'kick' || old?.kind === 'kick' }); else if (h.kind === 'kick') old.kick = true; }
  const fxAt = new Map(ev.fx.map((x) => [x.at, x]));
  let drum = null, effect = null;

  for (let f = 0; f < frames; f++) {
    let trigger = null;
    // drums (first AY, channel B), or in TWIST only a hit on the cut, before the part's samples are running
    const h = drumAt.get(f);
    if (h && !sampled && !(drum && DRUM[drum.kind].prio > DRUM[h.kind].prio && f - drum.at < (h.kind === 'kick' ? 3 : 5))) drum = h;
    if (drum && f - drum.at >= DRUM[drum.kind].len) drum = null;
    for (let chip = 0; chip < (sampled ? 1 : 2); chip++) {
      const regs = now[chip];
      let mixer = 0x38;
      for (let ch = 0; ch < 3; ch++) {
        const list = line[chip][ch];
        while (next[chip][ch] < list.length && list[next[chip][ch]].at <= f) next[chip][ch]++;
        const x = list[next[chip][ch] - 1];
        let v = null;
        if (x && f < x.at + x.len) {
          v = VOICE[x.inst](x.n, f - x.at, x.len, x.vol, x.spin);
          if (x.inst === 'buzz') {
            mixer |= 1 << ch;
            regs[11] = v.env & 255; regs[12] = v.env >> 8;
            if (f === x.at) trigger = 8;
          } else { regs[2 * ch] = v.tone & 255; regs[2 * ch + 1] = v.tone >> 8; }
        }
        regs[8 + ch] = v ? Math.max(0, v.vol) : 0;
      }
      if (chip === 0 && drum) {
        const a = f - drum.at, d = DRUM[drum.kind].at(a, drum.vol);
        let tone = d.tone;
        if (drum.kick && drum.kind === 'snare' && a < 5) tone = DRUM.kick.at(a).tone;        // both at once: noise and the sweep
        if (tone) { regs[2] = tone & 255; regs[3] = tone >> 8; } else mixer |= 2;
        if (d.noise) { regs[6] = d.noise; mixer &= ~16; }
        regs[9] = d.vol;
      }
      if (chip === 0 && sampled && f < 8) { regs[6] = 7; mixer = (mixer | 4) & ~32; regs[10] = 15 - f; }
      if (chip === 1) {
        if (fxAt.has(f)) effect = fxAt.get(f);
        if (effect && f - effect.at >= effect.len) effect = null;
        if (effect) {
          const a = f - effect.at;
          regs[6] = effect.kind === 'rise' ? 31 - Math.floor(30 * a / effect.len) : 5;
          regs[10] = effect.kind === 'rise' ? Math.round(6 + (effect.vol - 6) * a / effect.len) : Math.max(0, effect.vol - Math.floor(a / 4));
          mixer = (mixer | 4) & ~32;
        }
      }
      regs[7] = mixer;
    }
    const writes = [];
    // the first frame says everything; frames 4 and 8 say the volumes again, for the part before may still be leaving
    for (let chip = 0; chip < (sampled ? 1 : 2); chip++) {
      const again = chip === 1 && (f === 4 || f === 8);
      for (let r = 0; r <= 12; r++) if (f === 0 || now[chip][r] !== shown[chip][r] || (again && r >= 7 && r <= 10)) { writes.push([chip * 0x80 + r, now[chip][r]]); shown[chip][r] = now[chip][r]; }
    }
    if (trigger !== null) writes.push([13, trigger]);
    out.push(writes);
  }
  return out;
}

export const part = (bars, e) => render(entry(bars, e));

// the kicks and snares a picture may listen to (frames from the start of the events)
export function beats(ev) {
  const of = (...kinds) => [...new Set(ev.hits.filter((h) => kinds.includes(h.kind)).map((h) => h.at))].sort((a, b) => a - b);
  return { kicks: of('kick'), snares: of('snare', 'roll') };          // DOTS' building roll counts, as in the film
}
