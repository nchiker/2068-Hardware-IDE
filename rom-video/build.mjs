// The video ROM and its screen bank (docs/MACHINE_PLAN.md, section 2.2). Needs sjasmplus and the movable stock
// source (out/rom-disasm/movable/, made by node tools/rom/movable.mjs). Writes out/rom-video/ (not in git: Timex
// code) and roms/ts2068-0-video.rom, roms/screen-bank.bin (32x24 text), screen-bank-64x24.bin, screen-bank-64x48.bin
// (step D2), roms/video-doors.json (as roms/commands.bin).
// Build step 2 moved the screen code; step B adds rom-video/tell.asm, which tells the SCLD 2 what was drawn.
//   node rom-video/build.mjs
//
// The video ROM is stock HOME with the screen and printer code ("S0", $0500-$0A81) replaced by:
//   - at each address other code or EXROM reaches, a JP to a "call-in" stub (K_CLS keeps stock's CALL CLS);
//   - call-in stubs   ci: CALL bank routine / RET      door IN at ci, door OUT at ci+3;
//   - call-outs       co: CALL routine (or RST n) / RET  door OUT at co, door IN at the RET;
//   - jump-outs       jo: JP routine                   door OUT at jo;
//   - the out door    od: RET                          door OUT (LIST's early stop leaves through it).
// Everything else is stock, byte for byte. The screen bank holds S0's code, moved, with every jump or call that
// leaves it sent through a call-out or jump-out, and same-address copies of what S0 reads in $2000-$3FFF.
// Step D2: three banks, one for each text size (32x24, 64x24, 64x48). Each starts at $2000 with the same jump table
// (one JP for each entry, 3 bytes apart), and the call-in stubs call the table, so a stub's target is the same in every
// bank. The 64-column banks are made from the same S0 text with the overrides of rom-video/geometry.mjs.
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkHome } from '../rom-ext/commands-build.mjs';
import { VARIANTS, NOT_GEOMETRY, SIZE_PATCHES, overrides } from './geometry.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const MOVABLE = ROOT + 'out/rom-disasm/movable/';
const OUT = ROOT + 'out/rom-video/';                            // the build's own files
const ROMS = ROOT + 'roms/';                                    // what the lab and the tests load
const S0_FIRST = 0x0500, S0_LAST = 0x0A81, BANK_ORG = 0x2000, BANK_SIZE = 0x2000;
export const ERROR_DOOR = 0x0055;
// What S0 reads in $2000-$3FFF (docs/MACHINE_PLAN_REVIEW.md, finding 4): the tape messages and the font.
const COPIES = [[0x3C89, 0x3CDB], [0x3D00, 0x3FFF]];
// Kept as stock bytes inside S0: the gate's way out (rom-ext/commands-build.mjs), and K_CLS's CALL CLS.
const PINNED = [[0x0A00, 2], [0x08A6, 3]];
const LISTSP_STOP = 0x07B8;                                    // LD SP,(LISTSP), then RET: leaves through od
// Where the bank tells the chip (rom-video/tell.asm; SCLD 2 step B). replace: the stock instruction is done inside the
// routine called, so it costs what stock's did; insert: a call stock does not make.
const hookAt = (at, expect, routine, words, kind = 'insert') => [at, { kind, expect, text: `hook_${at.toString(16).padStart(4, '0')}: CALL ${routine} ; ${words} (tell.asm)` }];
// Modes 1-2 only (the 32x24 bank): stock's three LDIRs in the scroll (SCRL, $0939-$097D) become a call to an unrolled copy
// (tidy-up item A9 in docs/STATUS.md; the method is Leap's GFX_SCROLL_OUTPUT_UP, CREDITS.md). Mode 0's stock ROM is not touched.
// Every LDIR there moves a nonzero multiple of 32 bytes upward (HL above DE), keeps A, and leaves BC = 0.
const SCROLL_COPY = new Map([[0x0952, /LDIR/], [0x0964, /LDIR/], [0x097B, /LDIR/]]);
const SCROLL_COPY_LINES = `
; Leap's scroll copy method (Leap GFX_SCROLL_OUTPUT_UP: LDI in runs of 16, 16 T a byte against LDIR's 21), used
; for stock's three scroll LDIRs. BC = a nonzero multiple of 16; HL -> DE going up; A kept; BC = 0 on return.
scroll_copy:
.again: REPT 16
        ldi
        ENDR
        jp pe,.again
        ret`.split('\n');
const HOOKS = Object.fromEntries([
  hookAt(0x06D0, /LD A,\(PFLAG\)/, 'tell_coming', 'a letter is coming'),
  hookAt(0x0973, /CALL A_09C3/, 'tell_scroll', 'the lines have moved'),
  // Step C1: wherever stock changes ATTR_T, the chip's temporary colours follow; clears are drawn in the permanent ones.
  hookAt(0x0888, /XOR A/, 'tell_atts', 'DO_ATTS: temporary := permanent or BORDCR'),
  // These four replace stock's own LD (done in the routine), so S0's short jumps keep their reach.
  hookAt(0x07CE, /LD HL,\(ATTRT\)/, 'tell_save1', 'the scroll prompt saves ATTR_T', 'replace'),
  hookAt(0x080A, /LD \(ATTRT\),HL/, 'tell_restore1', '... and restores it', 'replace'),
  hookAt(0x084B, /LD HL,\(ATTRT\)/, 'tell_save2', 'the lower lines grow: ATTR_T saved', 'replace'),
  hookAt(0x0874, /LD \(ATTRT\),HL/, 'tell_restore2', '... and restored', 'replace'),
  hookAt(0x08BC, /LD A,\(ATTRP\)/, 'tell_fill_on', 'CLLHS: old lower lines get ATTR_P'),
  hookAt(0x08CB, /LD \(IY\+ODFSZ\)/, 'tell_fill_off', '... done'),
  hookAt(0x09BB, /LD \(HL\),A/, 'tell_fill', 'CLS_B: colour bytes in the permanent colours'),
  hookAt(0x09BF, /POP BC/, 'tell_fill_off', '... done'),
]);
// The hooks the 64-column banks keep: the colour code. Their letters, scrolls and clears are messages to the chip
// already (rom-video/text64.asm), so the others (a letter coming, the scroll, the colour bytes of the clears) go.
const HOOKS_BIG = Object.fromEntries(Object.entries(HOOKS).filter(([a]) => [0x0888, 0x07CE, 0x080A, 0x084B, 0x0874].includes(Number(a))));
// Step C1: S0's jump to stock's colour code goes to the bank's own copy (tell.asm, tv_col), which uses the jump-out for
// mode 0 and for FLASH, BRIGHT, INVERSE, OVER.
const REDIRECT = { TV_COL: 'tv_col' };
// Step C1: chunk-0 places outside S0 changed in the video ROM: CALL a call-in to bank code instead.
const PATCHES = {
  0x1C01: { expect: /CALL NZ ?,DO_ATTS/, text: 'CALL NZ,ci_tem_select', bank: 'tem_select' },   // TEM7: colour statements to the main screen
  0x1C18: { expect: /LD HL,\(ATTRT\)/, text: 'CALL ci_set_perm', bank: 'set_perm' },          // INK statement: permanent := temporary
  0x1C32: { expect: /CALL DO_ATTS/, text: 'CALL ci_tem_select', bank: 'tem_select' },          // TEM9
};
// Step D2: places that depend on the screen's size (rom-video/geometry.mjs, SIZE_PATCHES): the stock instructions move
// into the bank (rom-video/geometry.asm), a call-in stub calls them. The first 3 bytes become the CALL, the rest NOPs.
const SIZE_EXPECT = { 0x0E72: /LD A,\$19/, 0x2254: /LD C,\$21/, 0x225B: /LD A,\$19/, 0x150F: /LD DE,\$02C0/ };
// Step F: the main loop's report ($0EC8, LD A,$07 : OUT ($F5),A, 4 bytes): in modes 1-6 drawn := shown (tell.asm, report_fix).
const REPORT_AT = 0x0EC8, REPORT_SIZE = 4;
PATCHES[REPORT_AT] = { expect: /LD A,\$07/, text: 'CALL ci_report_fix', bank: 'report_fix', size: REPORT_SIZE };
for (const p of SIZE_PATCHES) PATCHES[p.at] = { expect: SIZE_EXPECT[p.at], text: `CALL ci_${p.bank}`, bank: p.bank, size: p.size };
// Step D3: graphics in modes 3-6 (rom-video/graphics.asm). Thirteen CALLs in chunk 1 (each 3 bytes) go to a call-in stub:
// in the 32x24 image the routine does stock's own call (a call-out), in the 64-column images the 9-bit work.
const GFX_SITES = [
  [0x2624, /CALL GET_XY/, 'gfx_point'], [0x2635, /CALL GET_XY/, 'gfx_plot'],       // POINT, PLOT
  [0x26CA, /CALL INS_U1/, 'gfx_circ_x'], [0x26CF, /CALL INS_U1/, 'gfx_circ_y'],    // CIRCLE's centre
  [0x2764, /CALL STK_A/, 'gfx_stk_x'], [0x276F, /CALL STK_A/, 'gfx_stk_y'], [0x279D, /CALL STK_A/, 'gfx_stk_x'],
  [0x27AC, /CALL STK_A/, 'gfx_stk_y'], [0x27C0, /CALL STK_A/, 'gfx_stk_x'], [0x27CA, /CALL STK_A/, 'gfx_stk_y'],   // COORDS on the stack
  [0x2810, /CALL GET_XY/, 'gfx_draw'], [0x288E, /CALL GET_XY/, 'gfx_scrn'], [0x28D7, /CALL GET_XY/, 'gfx_attr'],
];
for (const [at, expect, bank] of GFX_SITES) PATCHES[at] = { expect, text: `CALL ci_${bank}`, bank };
// Stock routines the new bank code calls out to (as S0's own calls out, each through a stub of chunk 0).
const EXTRA_CALLOUTS = ['GET_XY', 'INS_U1', 'STK_A', 'STK_BC', 'FP2BC'];
const EXTRA_RSTS = [0x30];
const PLOT_DOOR = 0x263E;                                       // PLOTBC: the bank's copy at the same address (plot.asm)
// S0 addresses S0 stores where outside code finds them: the channel record's output address (written at $059A-$059C
// by A_0597, with these three). They must be the stubs' addresses. Every other S0 address S0 uses as a value stays a
// bank address: tables it reads (CONTRO, SCROLLMSG) and a return address it pushes (TVFUL's STTVC).
const ESCAPING = new Set(['SENDTV', 'A_0584', 'A_059E']);

const hex = (n, w = 4) => '$' + n.toString(16).toUpperCase().padStart(w, '0');
const stockHome = Uint8Array.from(readFileSync(ROOT + 'roms/ts2068-0.rom'));
const stockEx = Uint8Array.from(readFileSync(ROOT + 'roms/ts2068-1.rom'));

function assemble(dir, source, extra = []) {
  execFileSync('sjasmplus', ['--nologo', '--msg=err', `--sym=${source.replace(/\.asm$/, '.sym')}`, `--lst=${source.replace(/\.asm$/, '.lst')}`, ...extra, source], { cwd: dir, stdio: 'inherit' });
  const table = {};
  for (const [, label, value] of readFileSync(dir + source.replace(/\.asm$/, '.sym'), 'utf8').matchAll(/^([\w.@]+):\s+EQU\s+0x([0-9A-F]+)/gmi)) table[label] = parseInt(value, 16);
  return table;
}

const markerOf = (line) => { const m = /;@home:([0-9A-F]{4})\s*$/i.exec(line); return m ? parseInt(m[1], 16) : -1; };
const labelOf = (line) => /^([A-Za-z_]\w*):/.exec(line)?.[1] ?? null;
const codeOf = (line) => line.replace(/;.*$/, '');
const REGISTERS = new Set(['A', 'B', 'C', 'D', 'E', 'H', 'L', 'I', 'R', 'AF', 'BC', 'DE', 'HL', 'SP', 'IX', 'IY', 'IXH', 'IXL', 'IYH', 'IYL',
  'NZ', 'Z', 'NC', 'PO', 'PE', 'P', 'M', "AF'"]);
const identifiers = (operands) => [...operands.replace(/\$[0-9A-F]+/gi, '').matchAll(/\b[A-Za-z_]\w*\b/g)].map((m) => m[0]).filter((w) => !REGISTERS.has(w.toUpperCase()));

// save: false leaves roms/ alone, for a test that compares what is there with what the sources build.
export function build({ save = true } = {}) {
  mkdirSync(OUT, { recursive: true });
  const lines = readFileSync(MOVABLE + 'home.inc', 'utf8').split('\n');
  // S0's lines: from just after the last instruction before $0500 to the instruction at $0A81.
  const firstCode = lines.findIndex((l) => markerOf(l) === S0_FIRST);
  let start = firstCode;
  while (start > 0 && markerOf(lines[start - 1]) === -1) start--;
  const end = lines.findIndex((l) => markerOf(l) === S0_LAST);
  if (firstCode < 0 || end < 0 || markerOf(lines[end + 1] ?? '') !== -1 && markerOf(lines[end + 1]) <= S0_LAST) throw new Error('S0 not found as expected');
  const s0 = lines.slice(start, end + 1);
  // Labels defined in S0, with their stock addresses.
  const s0Labels = new Map();
  for (let i = 0; i < s0.length; i++) {
    const name = labelOf(s0[i]);
    if (!name) continue;
    let j = i;
    while (j < s0.length && markerOf(s0[j]) === -1) j++;
    s0Labels.set(name, markerOf(s0[j]));
  }

  // Stock symbols (the movable source assembled as it is).
  const stockDir = OUT + 'stock/';
  mkdirSync(stockDir, { recursive: true });
  for (const f of ['defs.inc', 'ex.inc', 'home.inc', 'rom.asm']) copyFileSync(MOVABLE + f, stockDir + f);
  const stockSym = assemble(stockDir, 'rom.asm');
  const homeSym = Object.fromEntries(Object.entries(stockSym).filter(([k]) => k.startsWith('h.')).map(([k, v]) => [k.slice(2), v]));

  // Entries: S0 labels used outside S0 (HOME code, EXROM), and S0 labels S0 uses as data (stored addresses).
  const outside = [...lines.slice(0, start), ...lines.slice(end + 1)].map(codeOf).join('\n');
  const exText = readFileSync(MOVABLE + 'ex.inc', 'utf8');
  const entries = new Set();
  for (const name of s0Labels.keys()) {
    if (new RegExp(`\\b${name}\\b`).test(outside) || exText.includes(`@h.${name}`) || new RegExp(`\\bh\\.${name}\\b`).test(exText)) entries.add(name);
  }

  // ---- the bank source: S0 with every way out sent through a stub -----------------------------------------------
  // One bank for each text size. The 32x24 bank is S0 moved; the 64-column banks apply geometry.mjs' overrides as well.
  // The call-outs, jump-outs and data references come from the 32x24 bank, whose S0 is all of stock's.
  const callOuts = new Map(), jumpOuts = new Set(), dataRefs = new Set(), rsts = new Set();
  const geometryRows = [];
  // Labels stay in column 0, instructions are indented.
  const indented = (l) => (/^[A-Za-z_]\w*:/.test(l) || /^\s/.test(l) ? l : `        ${l}`);
  function makeBankLines(variant) {
    const bankLines = [], scratch = variant.big;
    const [callOutsHere, jumpOutsHere, dataRefsHere, rstsHere] = scratch ? [new Map(), new Set(), new Set(), new Set()] : [callOuts, jumpOuts, dataRefs, rsts];
    const hooks = variant.big ? HOOKS_BIG : HOOKS;
    // The overrides: lines by stock address, ranges of stock lines (with the label lines in front of them).
    const lineOv = new Map(), rangeAt = new Map(), covered = new Set();
    if (variant.big) {
      for (const o of overrides(variant)) {
        if (o.at !== undefined) { lineOv.set(o.at, o); covered.add(o.at); continue; }
        let first = s0.findIndex((l) => markerOf(l) === o.from), last = s0.findIndex((l) => markerOf(l) === o.to);
        if (first < 0 || last < first) throw new Error(`override range ${hex(o.from)}-${hex(o.to)} not found`);
        while (first > 0 && markerOf(s0[first - 1]) === -1 && /^\s*(?:[A-Za-z_]\w*:\s*)?(?:;.*)?$/.test(s0[first - 1])) first--;
        const dropped = s0.slice(first, last + 1), defined = dropped.map(labelOf).filter(Boolean);
        const elsewhere = [...s0.slice(0, first), ...s0.slice(last + 1)].map(codeOf).join('\n') + '\n' + outside + '\n' + exText;
        for (const name of defined) if (new RegExp(`\\b${name}\\b`).test(elsewhere) && !new RegExp(`\\b${name}:`).test(o.text)) throw new Error(`override ${hex(o.from)}-${hex(o.to)}: the label ${name} is used elsewhere and not defined again`);
        rangeAt.set(first, { ...o, last });
        for (const l of dropped) if (markerOf(l) >= 0) covered.add(markerOf(l));
      }
    }
    for (let i = 0; i < s0.length; i++) {
      if (rangeAt.has(i)) {
        const r = rangeAt.get(i);
        bankLines.push(`at_${r.from.toString(16).padStart(4, '0')}:`, ...r.text.split('\n').map(indented));
        geometryRows.push({ variant: variant.id, at: r.from, to: r.to, label: `at_${r.from.toString(16).padStart(4, '0')}`, what: r.what });
        i = r.last;
        continue;
      }
      const line = s0[i], at = markerOf(line), code = codeOf(line);
      const m = /^(\s*(?:[A-Za-z_]\w*:)?\s*)([A-Z]+)\b\s*(.*?)\s*$/i.exec(code);
      const ov = lineOv.get(at);
      if (ov) {
        if (!ov.expect.test(code)) throw new Error(`override at ${hex(at)}: the source line is not as expected: ${line}`);
        const lead = m ? m[1] : '        ';
        const label = `at_${at.toString(16).padStart(4, '0')}`;
        geometryRows.push({ variant: variant.id, at, label, what: ov.what });
        const [first, ...rest] = ov.text.split('\n');
        if (/[A-Za-z_]\w*:/.test(lead)) bankLines.push(lead.replace(/\s+$/, ''), `${label}:`, indented(first), ...rest.map(indented));
        else bankLines.push(`${label}:`, indented(first), ...rest.map(indented));
        continue;
      }
      if (!m || at < 0) { bankLines.push(line); continue; }
      const [, lead, op, operands] = m, mnemonic = op.toUpperCase();
      const comment = line.slice(code.length);
      const names = identifiers(operands);
      const target = names.at(-1);
      const external = (n) => n && !s0Labels.has(n) && homeSym[n] !== undefined;
      let out = line;
      if (mnemonic === 'RST') {
        const n = parseInt(operands.replace('$', ''), 16);
        if (n !== 0x08) { rstsHere.add(n); out = `${lead}CALL co_rst${n.toString(16)} ${comment}`; }
      } else if (mnemonic === 'JP' && REDIRECT[target]) {
        const cond = operands.includes(',') ? operands.slice(0, operands.indexOf(',')).trim() + ',' : '';
        jumpOutsHere.add(target);
        out = `${lead}JP ${cond}${REDIRECT[target]} ${comment}`;
      } else if (['CALL', 'JP'].includes(mnemonic) && external(target)) {
        const cond = operands.includes(',') ? operands.slice(0, operands.indexOf(',')).trim() + ',' : '';
        if (mnemonic === 'CALL') { callOutsHere.set(target, homeSym[target]); out = `${lead}CALL ${cond}co_${target} ${comment}`; }
        else { jumpOutsHere.add(target); out = `${lead}JP ${cond}jo_${target} ${comment}`; }
      } else if (['JR', 'DJNZ'].includes(mnemonic) && external(target)) {
        throw new Error(`${hex(at)}: ${mnemonic} out of S0 to ${target}`);
      } else if (mnemonic === 'JP' && /\(/.test(operands)) {
        throw new Error(`${hex(at)}: JP through a register inside S0`);
      } else if (mnemonic === 'RET' && markerOf(s0[i - 1] ?? '') === LISTSP_STOP) {
        out = `${lead}JP od ${comment}`;
      } else if (['LD', 'DEFW'].includes(mnemonic) && names.some((n) => ESCAPING.has(n))) {
        for (const n of names.filter((x) => ESCAPING.has(x))) { entries.add(n); dataRefsHere.add(n); }
        out = names.filter((n) => ESCAPING.has(n)).reduce((text, n) => text.replace(new RegExp(`\\b${n}\\b`), `@h_${n}`), line);
      } else if (['LD', 'DEFW', 'PUSH'].includes(mnemonic) && names.some((n) => s0Labels.has(n)) && !/^\(/.test(operands.split(',').at(-1).trim())) {
        for (const n of names.filter((x) => s0Labels.has(x))) dataRefsHere.add(`${n} (kept in the bank)`);
      }
      // Data reads of other external labels (TOKENS and the like) are fine: chunk 0 stays in view.
      if (!variant.big && SCROLL_COPY.has(at)) {
        if (!SCROLL_COPY.get(at).test(code)) throw new Error(`scroll copy at ${hex(at)}: the source line is not as expected: ${line}`);
        out = `${lead}CALL scroll_copy               ; was LDIR: Leap's unrolled copy (CREDITS.md)`;
      }
      const hook = hooks[at];
      if (hook) {
        if (!hook.expect.test(line)) throw new Error(`hook at ${hex(at)}: the source line is not as expected: ${line}`);
        if (hook.kind === 'replace') out = hook.text.replace(/^(hook_\w+:) /, '$1\n        '); else bankLines.push(hook.text);
      }
      bankLines.push(out);
    }
    if (!variant.big) bankLines.push(...SCROLL_COPY_LINES);
    if (variant.big) {
      // The table is complete: every stock instruction with a screen size in it is overridden or named as not geometry.
      const SIZES = new Set([0x16, 0x17, 0x18, 0x19, 0x1F, 0x20, 0x21, 0x22, 0x1721, 0x1821, 0x5AC0, 0x5AE0]);
      const unlisted = [];
      for (const line of s0) {
        const at = markerOf(line);
        if (at < 0 || covered.has(at)) continue;
        const m = /^\s*(?:[A-Za-z_]\w*:)?\s*(LD|CP|SUB|ADD|AND|OR|XOR)\b\s*(.*?)\s*$/i.exec(codeOf(line));
        if (!m) continue;
        const imm = m[2].split(',').filter((x) => /^\$[0-9A-F]+$/i.test(x.trim())).map((x) => parseInt(x.trim().slice(1), 16));
        const sized = imm.some((v) => SIZES.has(v));
        if (sized && !NOT_GEOMETRY[at]) unlisted.push(`${hex(at)}: ${codeOf(line).trim()}`);
        if (!sized && NOT_GEOMETRY[at]) unlisted.push(`${hex(at)}: NOT_GEOMETRY names it but it has no size in it`);
      }
      for (const a of Object.keys(NOT_GEOMETRY)) if (covered.has(Number(a))) unlisted.push(`${hex(Number(a))}: NOT_GEOMETRY names an overridden instruction`);
      if (unlisted.length) throw new Error(`these may depend on the screen's size: override them (rom-video/geometry.mjs) or say why not (NOT_GEOMETRY):\n${unlisted.join('\n')}`);
    }
    return bankLines;
  }
  const bankLinesOf = Object.fromEntries(VARIANTS.map((v) => [v.id, makeBankLines(v)]));
  for (const n of EXTRA_CALLOUTS) callOuts.set(n, homeSym[n]);
  for (const n of EXTRA_RSTS) rsts.add(n);
  const entryList = [...entries].map((name) => ({ name, at: s0Labels.get(name) })).sort((a, b) => a.at - b.at);

  // ---- place the stubs in the video ROM's S0 region -------------------------------------------------------------
  const fixed = [
    ...entryList.filter((e) => !PINNED.some(([a]) => a === e.at)).map((e) => ({ at: e.at, size: 3, text: `${e.name}: JP ci_${e.name}`, name: e.name })),
    ...PINNED.map(([a, n]) => ({ at: a, size: n, text: `        DEFB ${[...stockHome.subarray(a, a + n)].map((v) => hex(v, 2)).join(',')}`, name: entryList.find((e) => e.at === a)?.name })),
  ].sort((a, b) => a.at - b.at);
  for (const f of fixed) if (f.name && PINNED.some(([a]) => a === f.at)) f.text = `${f.name}:\n${f.text}`;
  const stubs = [
    ...entryList.filter((e) => e.at !== 0x08A6).map((e) => ({ label: `ci_${e.name}`, size: 4, text: `ci_${e.name}: CALL ${hex(0)} ; bank\n        RET`, kind: 'ci', name: e.name })),
    ...[...new Set(Object.values(PATCHES).map((p) => p.bank))].map((name) => ({ label: `ci_${name}`, size: 4, text: '', kind: 'ci', name })),
    ...[...callOuts.keys()].map((n) => ({ label: `co_${n}`, size: 4, text: `co_${n}: CALL ${n}\n        RET`, kind: 'co' })),
    ...[...rsts].map((n) => ({ label: `co_rst${n.toString(16)}`, size: 2, text: `co_rst${n.toString(16)}: RST ${hex(n, 2)}\n        RET`, kind: 'cr' })),
    ...[...jumpOuts].map((n) => ({ label: `jo_${n}`, size: 3, text: `jo_${n}: JP ${n}`, kind: 'jo' })),
    { label: 'od', size: 1, text: 'od:     RET', kind: 'od' },
  ];
  const placed = new Map();                                    // stub label -> address
  const region = [];
  let pc = S0_FIRST, queue = [...stubs].sort((a, b) => b.size - a.size);
  const gaps = [];
  for (const f of [...fixed, { at: S0_LAST + 1, size: 0 }]) { if (f.at > pc) gaps.push([pc, f.at]); pc = f.at + f.size; }
  const inGap = new Map();
  for (const [from, to] of gaps) {
    let p = from;
    const here = [];
    for (const s of [...queue]) if (p + s.size <= to) { here.push(s); placed.set(s.label, p); p += s.size; queue.splice(queue.indexOf(s), 1); }
    inGap.set(from, here);
  }
  if (queue.length) throw new Error(`no room in S0 for ${queue.length} stubs`);

  // ---- assemble the bank (it needs the stubs' addresses) ---------------------------------------------------------
  const dir = OUT + 'build/';
  mkdirSync(dir, { recursive: true });
  for (const f of ['defs.inc', 'ex.inc', 'rom.asm']) copyFileSync(MOVABLE + f, dir + f);
  for (const f of ['tell.asm', 'plot.asm', 'geometry.asm', 'text64.asm', 'graphics.asm']) copyFileSync(fileURLToPath(new URL(f, import.meta.url)), dir + f);
  const known = [
    ...Object.entries(homeSym).filter(([k]) => !s0Labels.has(k) && /^[A-Za-z_]\w*$/.test(k)).map(([k, v]) => `${k} EQU ${hex(v)}`),
    ...[...placed].map(([k, v]) => `${k} EQU ${hex(v)}`),
    ...entryList.map((e) => `h_${e.name} EQU ${hex(e.at)}`),
  ];
  writeFileSync(dir + 'bank-names.inc', known.join('\n') + '\n');
  // The jump table every bank starts with: one JP for each call-in stub's target, 3 bytes apart (FPGA: the same table in
  // each image). Entries first, in stock's order, then the routines the patches call.
  const patchBanks = [...new Set(Object.values(PATCHES).map((p) => p.bank))];
  const tableNames = [...entryList.filter((e) => e.at !== 0x08A6).map((e) => e.name), ...patchBanks];
  const tableAt = (name) => BANK_ORG + 3 * tableNames.indexOf(name);
  const banks = {}, bankSyms = {};
  for (const v of VARIANTS) {
    writeFileSync(dir + v.asm, [
      '; Generated by rom-video/build.mjs. Do not edit. The screen bank: S0 moved, with its ways out through stubs.',
      `; Text size ${v.cols}x${v.rows} (modes ${v.modes}).`,
      '        DEVICE NOSLOT64K',
      '        INCLUDE "defs.inc"',
      '        INCLUDE "bank-names.inc"',
      `COLS    EQU ${v.cols}`,
      `ROWS    EQU ${v.rows}`,
      `BIG     EQU ${v.big ? 1 : 0}`,
      `        ORG ${hex(BANK_ORG)}`,
      '        MODULE b',
      'JUMPTABLE:',
      ...tableNames.map((n) => `        JP ${n}`),
      'JUMPTABLE_END:',
      ...bankLinesOf[v.id].map((l) => l.replace(/@h_/g, 'h_')),
      'S0END:',
      `        ASSERT $ <= ${hex(PLOT_DOOR)}`,
      `        DS ${hex(PLOT_DOOR)}-$,$FF`,
      '        INCLUDE "plot.asm"',
      '        INCLUDE "tell.asm"',
      '        ENDMODULE',
      'BANKEND:',
      `        ASSERT $ <= ${hex(COPIES[0][0])}`,
      ...COPIES.flatMap(([a, z]) => [`        DS ${hex(a)}-$,$FF`, `        INCBIN "../stock/home.rom",${hex(a)},${hex(z - a + 1)}`]),
      `        DS ${hex(BANK_ORG + BANK_SIZE)}-$,$FF`,
      `        SAVEBIN "${v.asm.replace(/\.asm$/, '.bin')}",${hex(BANK_ORG)},${hex(BANK_SIZE)}`,
    ].join('\n') + '\n');
    bankSyms[v.id] = assemble(dir, v.asm);
    banks[v.id] = Uint8Array.from(readFileSync(dir + v.asm.replace(/\.asm$/, '.bin')));
  }
  const bankSym = bankSyms.text32;

  // ---- the video ROM: stock source with S0 replaced ---------------------------------------------------------------
  const ciTarget = (name) => tableAt(name);
  const regionText = [];
  pc = S0_FIRST;
  for (const f of [...fixed, null]) {
    const to = f ? f.at : S0_LAST + 1;
    const gapStart = pc;
    for (const s of inGap.get(gapStart) ?? []) {
      regionText.push(s.kind === 'ci' ? `ci_${s.name}: CALL ${hex(ciTarget(s.name))} ; b.${s.name}\n        RET` : s.text);
    }
    regionText.push(`        DEFS ${hex(to)}-$,$FF`);
    if (!f) break;
    regionText.push(f.text);
    pc = f.at + f.size;
  }
  const patched = (list) => {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const line = list[i], p = PATCHES[markerOf(line)];
      if (!p) { out.push(line); continue; }
      if (!p.expect.test(line)) throw new Error(`patch at ${hex(markerOf(line))}: the source line is not as expected: ${line}`);
      const size = p.size ?? 3, at = markerOf(line);
      out.push(line.replace(/^(\s*(?:[A-Za-z_]\w*:)?\s*)[^;]*/, `$1${p.text} `));
      for (let n = 3; n < size; n++) out.push('        NOP                             ; rest of the replaced stock instructions');
      // Stock instructions that lie inside the patch go; the next one must start where the patch ends, and the labels and
      // comments in front of it stay.
      let j = i + 1, pending = [];
      for (; j < list.length; j++) {
        const mk = markerOf(list[j]);
        if (mk >= at + size) break;
        if (mk === -1) { pending.push(list[j]); continue; }
        if (pending.some((l) => /^\s*[A-Za-z_]\w*:/.test(l))) throw new Error(`patch at ${hex(at)}: a label lies inside it`);
        pending = [];
      }
      if (markerOf(list[j] ?? '') !== at + size) throw new Error(`patch at ${hex(at)}: its ${size} bytes do not end at an instruction`);
      out.push(...pending);
      i = j - 1;
    }
    return out;
  };
  const videoLines = [...patched(lines.slice(0, start)), '; ---- S0 moved to the screen bank (rom-video/build.mjs) ----', ...regionText, ...patched(lines.slice(end + 1))];
  writeFileSync(dir + 'home.inc', videoLines.join('\n'));
  const videoSym = assemble(dir, 'rom.asm');
  const video = Uint8Array.from(readFileSync(dir + 'home.rom'));
  const ex = Uint8Array.from(readFileSync(dir + 'ex.rom'));
  const bank = banks.text32;

  // ---- checks -------------------------------------------------------------------------------------------------
  const problems = [];
  if (!Buffer.from(ex).equals(Buffer.from(stockEx))) problems.push('EXROM is not stock');
  const patchedAt = (a) => Object.keys(PATCHES).some((p) => a >= Number(p) && a < Number(p) + (PATCHES[p].size ?? 3));
  for (const p of Object.keys(PATCHES)) if ([0, 1, 2].every((i) => video[Number(p) + i] === stockHome[Number(p) + i]) && video[Number(p)] !== 0xCD) problems.push(`no patch at ${hex(Number(p))}`);
  for (let a = 0; a < 0x4000; a++) if ((a < S0_FIRST || a > S0_LAST) && !patchedAt(a) && video[a] !== stockHome[a]) { problems.push(`video ROM differs from stock at ${hex(a)}, outside S0`); break; }
  if (bankSym['b.PLOTBC_COPY'] !== PLOT_DOOR) problems.push('PLOTBC\'s copy is not at its own address');
  for (const e of entryList) if (videoSym[`h.${e.name}`] !== e.at) problems.push(`${e.name} is not at ${hex(e.at)}`);
  for (const [a, z] of COPIES) for (let x = a; x <= z; x++) if (bank[x - BANK_ORG] !== stockHome[x]) { problems.push(`bank copy differs at ${hex(x)}`); break; }
  try { checkHome(video); } catch (e) { problems.push(e.message); }
  if (problems.length) throw new Error('video ROM build: ' + problems.join('; '));

  // The doors, for the video ROM part (core/video-rom.js).
  const doors = { in: [], out: [], error: [ERROR_DOOR] };
  for (const [label, at] of placed) {
    const s = stubs.find((x) => x.label === label);
    if (s.kind === 'ci') { doors.in.push(at); doors.out.push(at + 3); }
    else if (s.kind === 'co') { doors.out.push(at); doors.in.push(at + 3); }
    else if (s.kind === 'cr') { doors.out.push(at); doors.in.push(at + 1); }
    else doors.out.push(at);
  }
  doors.in.push(PLOT_DOOR);
  doors.in.sort((a, b) => a - b); doors.out.sort((a, b) => a - b);
  // For tests that give the video ROM's own time back (tests/video-rom-fit.mjs): the telling code, and the calls
  // stock does not make.
  // bank: free ranges, except paid (stock's own instructions there); calls: inserted calls; patches: chunk-0 calls that
  // replace a stock instruction whose work the bank does (paid there).
  doors.free = {
    bank: [[bankSym['b.JUMPTABLE'], bankSym['b.JUMPTABLE_END'] - 1], [bankSym['b.TELL_START'], bankSym['b.TELL_END'] - 1], [bankSym['b.PLOT_FREE_START'], bankSym['b.PLOT_FREE_END'] - 1], [bankSym['b.GFX_START'], bankSym['b.GFX_END'] - 1]],
    paid: Object.entries(bankSym).filter(([k]) => k.startsWith('b.paid_')).map(([, v]) => v),
    calls: Object.entries(HOOKS).map(([a]) => bankSym[`b.hook_${Number(a).toString(16).padStart(4, '0')}`]),
    // The patched CALLs (their stock instructions are paid in the bank) and the NOPs that fill the rest of a patch.
    patches: [0x1C18, ...Array.from({ length: REPORT_SIZE }, (_, i) => REPORT_AT + i), ...SIZE_PATCHES.flatMap((p) => Array.from({ length: p.size }, (_, i) => p.at + i).filter((a) => a === p.at || p.size > 3))],
  };
  if (doors.free.calls.some((a) => a === undefined)) throw new Error('a hook label is missing');
  // The table of every geometry site, for the three banks (out/rom-video/geometry.txt).
  const geometryTable = [];
  for (const r of geometryRows) {
    const row = { at: r.at, to: r.to, what: r.what };
    for (const v of VARIANTS) row[v.id] = bankSyms[v.id][`b.${r.label}`];
    geometryTable.push(row);
  }
  const tableText = ['stock address  what                                                       32x24 bank  64x24 bank  64x48 bank'];
  const seen = new Set();
  for (const r of geometryTable.sort((a, b) => a.at - b.at)) {
    const key = `${r.at}:${r.what}`;
    if (seen.has(key) || r.text32 === undefined && r.text64x24 === undefined && r.text64x48 === undefined) { if (seen.has(key)) continue; }
    seen.add(key);
    tableText.push(`${hex(r.at)}${r.to ? '-' + hex(r.to) : '      '}  ${r.what.slice(0, 58).padEnd(58)}  ${'-'.padEnd(10)}  ${r.text64x24 !== undefined ? hex(r.text64x24) : '-'}      ${r.text64x48 !== undefined ? hex(r.text64x48) : '-'}`);
  }
  for (const p of SIZE_PATCHES) tableText.push(`${hex(p.at)}        ${('patch: ' + p.what).slice(0, 58).padEnd(58)}  ${hex(bankSym['b.' + p.bank])}  (the same routine in each bank: ${p.bank}; table entry ${hex(tableAt(p.bank))})`);
  writeFileSync(OUT + 'geometry.txt', tableText.join('\n') + '\n');
  const report = {
    entries: entryList.map((e) => `${e.name} ${hex(e.at)}`), dataRefs: [...dataRefs], callOuts: [...callOuts.keys()], jumpOuts: [...jumpOuts],
    rsts: [...rsts].map((n) => hex(n, 2)), bankBytes: bankSym.BANKEND - BANK_ORG, s0Room: PLOT_DOOR - bankSym['b.S0END'], s0Free: gaps.reduce((n, [a, b]) => n + b - a, 0) - stubs.reduce((n, s) => n + s.size, 0),
  };
  if (save) {
    writeFileSync(ROMS + 'ts2068-0-video.rom', video);
    for (const v of VARIANTS) writeFileSync(ROMS + v.file, banks[v.id]);
    writeFileSync(ROMS + 'video-doors.json', JSON.stringify(doors));
  }
  return { video, bank, banks, doors, report, geometry: geometryTable };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { report, doors } = build();
  console.log(JSON.stringify(report, null, 1));
  console.log(`doors: ${doors.in.length} in, ${doors.out.length} out, error ${hex(doors.error[0])}`);
  console.log(`written: ${ROMS}ts2068-0-video.rom, ${VARIANTS.map((v) => v.file).join(', ')}, video-doors.json; the geometry table: ${OUT}geometry.txt`);
}
