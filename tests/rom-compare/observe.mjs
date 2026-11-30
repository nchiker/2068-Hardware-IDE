// What is looked at, at each checkpoint, and how two observations are compared.
"use strict";

import { isDeepStrictEqual } from 'node:util';
import { ADDR } from './api.mjs';
import { EXCLUDED_VARS, MOVED_OS } from './exclude.mjs';

// The BASIC system variables (Technical Manual's list; names as there). [name, address, bytes]
// All are compared except those named in exclude.mjs.
export const SYSVARS = Object.freeze([
  ['KSTATE', 0x5C00, 8], ['LAST_K', 0x5C08, 1], ['REPDEL', 0x5C09, 1], ['REPPER', 0x5C0A, 1], ['DEFADD', 0x5C0B, 2],
  ['K_DATA', 0x5C0D, 1], ['TVDATA', 0x5C0E, 2], ['STRMS', 0x5C10, 38], ['CHARS', 0x5C36, 2], ['RASP', 0x5C38, 1],
  ['PIP', 0x5C39, 1], ['ERR_NR', 0x5C3A, 1], ['FLAGS', 0x5C3B, 1], ['TV_FLAG', 0x5C3C, 1], ['ERR_SP', 0x5C3D, 2],
  ['LIST_SP', 0x5C3F, 2], ['MODE', 0x5C41, 1], ['NEWPPC', 0x5C42, 2], ['NSPPC', 0x5C44, 1], ['PPC', 0x5C45, 2],
  ['SUBPPC', 0x5C47, 1], ['BORDCR', 0x5C48, 1], ['E_PPC', 0x5C49, 2], ['VARS', 0x5C4B, 2], ['DEST', 0x5C4D, 2],
  ['CHANS', 0x5C4F, 2], ['CURCHL', 0x5C51, 2], ['PROG', 0x5C53, 2], ['NXTLIN', 0x5C55, 2], ['DATADD', 0x5C57, 2],
  ['E_LINE', 0x5C59, 2], ['K_CUR', 0x5C5B, 2], ['CH_ADD', 0x5C5D, 2], ['X_PTR', 0x5C5F, 2], ['WORKSP', 0x5C61, 2],
  ['STKBOT', 0x5C63, 2], ['STKEND', 0x5C65, 2], ['BREG', 0x5C67, 1], ['MEM', 0x5C68, 2], ['FLAGS2', 0x5C6A, 1],
  ['DF_SZ', 0x5C6B, 1], ['S_TOP', 0x5C6C, 2], ['OLDPPC', 0x5C6E, 2], ['OSPPC', 0x5C70, 1], ['FLAGX', 0x5C71, 1],
  ['STRLEN', 0x5C72, 2], ['T_ADDR', 0x5C74, 2], ['SEED', 0x5C76, 2], ['FRAMES', 0x5C78, 3], ['UDG', 0x5C7B, 2],
  ['COORDS', 0x5C7D, 2], ['P_POSN', 0x5C7F, 1], ['PR_CC', 0x5C80, 1], ['NOT_USED', 0x5C81, 1], ['ECHO_E', 0x5C82, 2],
  ['DF_CC', 0x5C84, 2], ['DF_CCL', 0x5C86, 2], ['S_POSN', 0x5C88, 2], ['SPOSNL', 0x5C8A, 2], ['SCR_CT', 0x5C8C, 1],
  ['ATTR_P', 0x5C8D, 1], ['MASK_P', 0x5C8E, 1], ['ATTR_T', 0x5C8F, 1], ['MASK_T', 0x5C90, 1], ['P_FLAG', 0x5C91, 1],
  ['MEMBOT', 0x5C92, 30], ['USRNMI', 0x5CB0, 2], ['RAMTOP', 0x5CB2, 2], ['P_RAMT', 0x5CB4, 2], ['ERRLN', 0x5CB6, 2],
  ['ERRC', 0x5CB8, 2], ['ERRS', 0x5CBA, 1], ['ERRT', 0x5CBB, 1], ['SYSCON', 0x5CBC, 2], ['MAXBNK', 0x5CBE, 1],
  ['CRCBN', 0x5CBF, 1], ['MSTBOT', 0x5CC0, 2], ['VIDMOD', 0x5CC2, 2], ['ARSBUF', 0x5CC4, 2], ['ARSFLG', 0x5CC6, 1],
  ['ADATLN', 0x5CC7, 1], ['DTLNLN', 0x5CC8, 2], ['STRMN', 0x5CCB, 1],
]);

const word = (ram, at) => ram[at] | (ram[at + 1] << 8);
const hex = (v, n = 2) => v.toString(16).toUpperCase().padStart(n, '0');

// ---- the screen as text, always read with the REFERENCE font ------------------------------------------
const FONT_AT = 0x3D00, UNKNOWN = '·';
const glyphSets = new WeakMap();
function glyphsOf(font) {
  let set = glyphSets.get(font);
  if (!set) {
    set = new Map();
    const bytes = (c) => Array.from(font.subarray(FONT_AT + (c - 32) * 8, FONT_AT + (c - 31) * 8));
    const name = (c) => (c === 127 ? '©' : String.fromCharCode(c));
    for (let c = 32; c < 128; c++) { const k = bytes(c).join(); if (!set.has(k)) set.set(k, name(c)); }
    for (let c = 32; c < 128; c++) { const k = bytes(c).map((b) => b ^ 255).join(); if (!set.has(k)) set.set(k, name(c)); }
    glyphSets.set(font, set);
  }
  return set;
}
const cellAt = (row, col) => 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
function textRows(ram, glyphs) {
  const cell = new Array(8);
  return Array.from({ length: 24 }, (_, row) => {
    let line = '';
    for (let col = 0; col < 32; col++) {
      const at = cellAt(row, col);
      for (let y = 0; y < 8; y++) cell[y] = ram[at + y * 256];
      line += glyphs.get(cell.join()) ?? UNKNOWN;
    }
    return line.trimEnd();
  });
}

// session: { machine, font, events (from the rig's recorder) }
export function observe(session) {
  const ram = session.machine.memory.ram, ff = session.machine.video.portFF, mode = ff & 7;
  const glyphs = glyphsOf(session.font);
  const text = textRows(ram, glyphs);
  const lowerRows = Math.min(Math.max(ram[ADDR.DF_SZ], 2), 24);
  const report = text.slice(24 - lowerRows).filter((l) => l !== '').join(' / ').trim();
  // The syntax error marker: a flashing "?" in the lower screen.
  let marker = false;
  for (let row = 24 - lowerRows; row < 24; row++) {
    for (let col = 0; col < 32; col++) {
      if (!(ram[ADDR.ATTRS + row * 32 + col] & 0x80)) continue;
      const cell = Array.from({ length: 8 }, (_, y) => ram[cellAt(row, col) + y * 256]);
      if (glyphs.get(cell.join()) === '?') marker = true;
    }
  }
  const vars = {};
  // Every variable is recorded; the ones in exclude.mjs are skipped when comparing, so other checks can read them.
  for (const [name, at, size] of SYSVARS) {
    vars[name] = size <= 2 ? hex(size === 1 ? ram[at] : word(ram, at), size * 2)
      : Array.from(ram.subarray(at, at + size), (b) => hex(b)).join(' ');
  }
  const prog = word(ram, ADDR.PROG), v = word(ram, ADDR.VARS), eline = word(ram, ADDR.E_LINE);
  const slice = (from, to) => (to >= from && from >= 0x4000 ? ram.slice(from, to) : new Uint8Array(0));
  const base = word(ram, ADDR.RAMTOP) + 1;
  return {
    screen: ram.slice(ADDR.SCREEN, ADDR.ATTRS), attrs: ram.slice(ADDR.ATTRS, 0x5B00),
    screen2: mode === 0 ? null : ram.slice(ADDR.FILE1, ADDR.FILE1 + 0x1B00),
    videoMode: ff & 0x3F, border: session.machine.video.border,
    text, report, marker, vars,
    program: slice(prog, v), variables: slice(v, eline),
    userRam: { base, bytes: ram.slice(Math.min(base, 0x10000)) },
    tape: null, printer: null, time: null,
    osMoved: (session.osMoved ||= ram[ADDR.VIDMOD] !== 0),
  };
}

// ---- comparing ------------------------------------------------------------------------------------------
const clip = (s, n = 120) => (s.length > n ? s.slice(0, n - 3) + '...' : s);
function firstByte(a, b) {
  const n = Math.max(a.length, b.length);
  let first = -1, count = 0;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) { if (first < 0) first = i; count++; }
  return { first, count };
}
const bytesAt = (a, at) => Array.from(a.subarray(at, at + 8), (b) => hex(b)).join(' ');

// The pixel box and the text rows that differ between two 6144-byte bitmaps.
function pixelBox(a, b) {
  let x0 = 256, y0 = 192, x1 = -1, y1 = -1, count = 0;
  for (let i = 0; i < 6144; i++) {
    const delta = a[i] ^ b[i];
    if (!delta) continue;
    count++;
    const y = ((i & 0x1800) >> 5) | ((i & 0x700) >> 8) | ((i & 0xE0) >> 2), left = (i & 31) * 8;
    const first = Math.clz32(delta) - 24, last = 7 - (31 - Math.clz32(delta & -delta));
    x0 = Math.min(x0, left + first); x1 = Math.max(x1, left + last); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { count, text: `pixels x ${x0}-${x1}, y ${y0}-${y1} from the top` };
}

function listDiff(a, b, show) {
  let i = 0;
  while (i < a.length && i < b.length && isDeepStrictEqual(a[i], b[i])) i++;
  const from = (list) => clip(`${list.length} events; from #${i}: ${list.slice(i, i + 4).map(show).join(', ') || '(end)'}`);
  return { ref: from(a), cand: from(b) };
}

// BEEP: the number of edges, length and pitch within 2%. The absolute floors cover key clicks, which last a
// few waves, where one delayed port write is more than 2%. (2% is the design's guess; not calibrated.)
const close = (a, b, floor) => Math.abs(a - b) <= Math.max(floor, Math.abs(a) * 0.02);
const sameBeep = (a, b) => close(a.edges, b.edges, 1) && close(a.ms, b.ms, 0.2) && (a.edges < 8 || close(a.hz, b.hz, 1));
// Timed steps: 2 frames or 2%.
export const sameTime = (a, b) => close(a, b, 2);

// channels: name -> optional compare function from channels.mjs
export function compare(ref, cand, channels = {}) {
  const diffs = [];
  const add = (field, r, c, detail = '') => diffs.push({ field, step: ref.step, ref: clip(String(r)), cand: clip(String(c)), detail });

  if (ref.report !== cand.report) add('report', ref.report, cand.report);
  const rows = [];
  for (let i = 0; i < 24; i++) if (ref.text[i] !== cand.text[i]) rows.push(`row ${i}: ref "${ref.text[i]}" cand "${cand.text[i]}"`);
  const bitmap = firstByte(ref.screen, cand.screen);
  if (bitmap.count) {
    add('screen', ref.report, cand.report, [`${bitmap.count} bytes; ${pixelBox(ref.screen, cand.screen).text}`, ...rows.slice(0, 4)].join('\n'));
  }
  for (const [field, base] of [['attrs', ADDR.ATTRS], ['program', null], ['variables', null], ['screen2', ADDR.FILE1]]) {
    const a = ref[field], b = cand[field];
    if (a === null || b === null) {
      if (a !== b) add(field, a === null ? 'not shown' : 'shown', b === null ? 'not shown' : 'shown');
      continue;
    }
    const d = firstByte(a, b);
    if (d.count || a.length !== b.length) {
      const where = base === null ? `offset ${d.first}` : `address $${hex(base + d.first, 4)}`;
      add(field, `${a.length} bytes: ${bytesAt(a, d.first)}`, `${b.length} bytes: ${bytesAt(b, d.first)}`, `${d.count} bytes differ, first at ${where}`);
    }
  }
  const from = Math.max(ref.userRam.base, cand.userRam.base);
  const udg = parseInt(ref.vars.UDG, 16);
  const skipped = (at) => ref.osMoved && at >= MOVED_OS.first && at <= MOVED_OS.last && !(at >= udg && at < udg + MOVED_OS.udgBytes);
  const high = (o) => o.userRam.bytes.subarray(from - o.userRam.base).map((byte, i) => (skipped(from + i) ? 0 : byte));
  const u = firstByte(high(ref), high(cand));
  if (u.count) add('userRam', bytesAt(high(ref), u.first), bytesAt(high(cand), u.first), `${u.count} bytes above RAMTOP differ, first at $${hex(from + u.first, 4)}`);
  for (const name of Object.keys(ref.vars)) if (!(name in EXCLUDED_VARS) && ref.vars[name] !== cand.vars[name]) add(`var.${name}`, ref.vars[name], cand.vars[name]);
  if (ref.videoMode !== cand.videoMode) add('videoMode', ref.videoMode, cand.videoMode);
  if (ref.border !== cand.border) add('border', ref.border, cand.border);
  if (!isDeepStrictEqual(ref.ports, cand.ports)) { const d = listDiff(ref.ports, cand.ports, String); add('ports', d.ref, d.cand); }
  if (!isDeepStrictEqual(ref.ay, cand.ay)) { const d = listDiff(ref.ay, cand.ay, ([r, val]) => `R${r}=${val}`); add('ay', d.ref, d.cand); }
  if (ref.beeps.length !== cand.beeps.length || ref.beeps.some((b, i) => !sameBeep(b, cand.beeps[i]))) {
    const show = (b) => `${b.edges} edges ${b.ms.toFixed(2)} ms ${b.hz.toFixed(0)} Hz`;
    let i = 0;
    while (i < ref.beeps.length && i < cand.beeps.length && sameBeep(ref.beeps[i], cand.beeps[i])) i++;
    const at = (list) => `${list.length} beeps; #${i}: ${list[i] ? show(list[i]) : '(none)'}`;
    add('beeps', at(ref.beeps), at(cand.beeps));
  }
  for (const name of ['tape', 'printer']) {
    const a = ref[name], b = cand[name];
    if (a === null && b === null) continue;
    if (a !== null && b !== null && channels[name]) {
      const d = channels[name](a, b);
      if (d) add(name, d.ref, d.cand, d.detail);
    } else if (!isDeepStrictEqual(a, b)) {
      add(name, a === null ? 'no output' : 'output', b === null ? 'no output' : 'output', a !== null && b !== null ? 'the output differs' : '');
    }
  }
  if (ref.time !== null && (cand.time === null || !sameTime(ref.time, cand.time))) add('time', `${ref.time} frames`, `${cand.time} frames`);
  return diffs;
}
