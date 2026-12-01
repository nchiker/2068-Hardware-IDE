// The video ROM and its screen bank (docs/MACHINE_PLAN.md, section 2.2). Needs sjasmplus and the movable stock
// source (out/rom-disasm/movable/, made by node tools/rom/movable.mjs). Writes out/rom-video/ (not in git: Timex
// code) and roms/ts2068-0-video.rom, roms/screen-bank.bin, roms/video-doors.json (as roms/commands.bin).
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
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkHome } from '../rom-ext/commands-build.mjs';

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
// Step C1: S0's jump to stock's colour code goes to the bank's own copy (tell.asm, tv_col), which uses the jump-out for
// mode 0 and for FLASH, BRIGHT, INVERSE, OVER.
const REDIRECT = { TV_COL: 'tv_col' };
// Step C1: chunk-0 places outside S0 changed in the video ROM: CALL a call-in to bank code instead.
const PATCHES = {
  0x1C01: { expect: /CALL NZ ?,DO_ATTS/, text: 'CALL NZ,ci_tem_select', bank: 'tem_select' },   // TEM7: colour statements to the main screen
  0x1C18: { expect: /LD HL,\(ATTRT\)/, text: 'CALL ci_set_perm', bank: 'set_perm' },          // INK statement: permanent := temporary
  0x1C32: { expect: /CALL DO_ATTS/, text: 'CALL ci_tem_select', bank: 'tem_select' },          // TEM9
};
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
  const callOuts = new Map(), jumpOuts = new Set(), dataRefs = new Set(), rsts = new Set();
  const bankLines = [];
  for (let i = 0; i < s0.length; i++) {
    const line = s0[i], at = markerOf(line), code = codeOf(line);
    const m = /^(\s*(?:[A-Za-z_]\w*:)?\s*)([A-Z]+)\b\s*(.*?)\s*$/i.exec(code);
    if (!m || at < 0) { bankLines.push(line); continue; }
    const [, lead, op, operands] = m, mnemonic = op.toUpperCase();
    const comment = line.slice(code.length);
    const names = identifiers(operands);
    const target = names.at(-1);
    const external = (n) => n && !s0Labels.has(n) && homeSym[n] !== undefined;
    let out = line;
    if (mnemonic === 'RST') {
      const n = parseInt(operands.replace('$', ''), 16);
      if (n !== 0x08) { rsts.add(n); out = `${lead}CALL co_rst${n.toString(16)} ${comment}`; }
    } else if (mnemonic === 'JP' && REDIRECT[target]) {
      const cond = operands.includes(',') ? operands.slice(0, operands.indexOf(',')).trim() + ',' : '';
      jumpOuts.add(target);
      out = `${lead}JP ${cond}${REDIRECT[target]} ${comment}`;
    } else if (['CALL', 'JP'].includes(mnemonic) && external(target)) {
      const cond = operands.includes(',') ? operands.slice(0, operands.indexOf(',')).trim() + ',' : '';
      if (mnemonic === 'CALL') { callOuts.set(target, homeSym[target]); out = `${lead}CALL ${cond}co_${target} ${comment}`; }
      else { jumpOuts.add(target); out = `${lead}JP ${cond}jo_${target} ${comment}`; }
    } else if (['JR', 'DJNZ'].includes(mnemonic) && external(target)) {
      throw new Error(`${hex(at)}: ${mnemonic} out of S0 to ${target}`);
    } else if (mnemonic === 'JP' && /\(/.test(operands)) {
      throw new Error(`${hex(at)}: JP through a register inside S0`);
    } else if (mnemonic === 'RET' && markerOf(s0[i - 1] ?? '') === LISTSP_STOP) {
      out = `${lead}JP od ${comment}`;
    } else if (['LD', 'DEFW'].includes(mnemonic) && names.some((n) => ESCAPING.has(n))) {
      for (const n of names.filter((x) => ESCAPING.has(x))) { entries.add(n); dataRefs.add(n); }
      out = names.filter((n) => ESCAPING.has(n)).reduce((text, n) => text.replace(new RegExp(`\\b${n}\\b`), `@h_${n}`), line);
    } else if (['LD', 'DEFW', 'PUSH'].includes(mnemonic) && names.some((n) => s0Labels.has(n)) && !/^\(/.test(operands.split(',').at(-1).trim())) {
      for (const n of names.filter((x) => s0Labels.has(x))) dataRefs.add(`${n} (kept in the bank)`);
    }
    // Data reads of other external labels (TOKENS and the like) are fine: chunk 0 stays in view.
    const hook = HOOKS[at];
    if (hook) {
      if (!hook.expect.test(line)) throw new Error(`hook at ${hex(at)}: the source line is not as expected: ${line}`);
      if (hook.kind === 'replace') out = hook.text.replace(/^(hook_\w+:) /, '$1\n        '); else bankLines.push(hook.text);
    }
    bankLines.push(out);
  }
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
  for (const f of ['tell.asm', 'plot.asm']) copyFileSync(fileURLToPath(new URL(f, import.meta.url)), dir + f);
  const known = [
    ...Object.entries(homeSym).filter(([k]) => !s0Labels.has(k) && /^[A-Za-z_]\w*$/.test(k)).map(([k, v]) => `${k} EQU ${hex(v)}`),
    ...[...placed].map(([k, v]) => `${k} EQU ${hex(v)}`),
    ...entryList.map((e) => `h_${e.name} EQU ${hex(e.at)}`),
  ];
  writeFileSync(dir + 'bank-names.inc', known.join('\n') + '\n');
  writeFileSync(dir + 'bank.asm', [
    '; Generated by rom-video/build.mjs. Do not edit. The screen bank: S0 moved, with its ways out through stubs.',
    '        DEVICE NOSLOT64K',
    '        INCLUDE "defs.inc"',
    '        INCLUDE "bank-names.inc"',
    `        ORG ${hex(BANK_ORG)}`,
    '        MODULE b',
    ...bankLines.map((l) => l.replace(/@h_/g, 'h_')),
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
    `        SAVEBIN "bank.bin",${hex(BANK_ORG)},${hex(BANK_SIZE)}`,
  ].join('\n') + '\n');
  const bankSym = assemble(dir, 'bank.asm');

  // ---- the video ROM: stock source with S0 replaced ---------------------------------------------------------------
  const ciTarget = (name) => bankSym[`b.${name}`];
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
  const patched = (list) => list.map((line) => {
    const p = PATCHES[markerOf(line)];
    if (!p) return line;
    if (!p.expect.test(line)) throw new Error(`patch at ${hex(markerOf(line))}: the source line is not as expected: ${line}`);
    return line.replace(/^(\s*(?:[A-Za-z_]\w*:)?\s*)[^;]*/, `$1${p.text} `);
  });
  const videoLines = [...patched(lines.slice(0, start)), '; ---- S0 moved to the screen bank (rom-video/build.mjs) ----', ...regionText, ...patched(lines.slice(end + 1))];
  writeFileSync(dir + 'home.inc', videoLines.join('\n'));
  const videoSym = assemble(dir, 'rom.asm');
  const video = Uint8Array.from(readFileSync(dir + 'home.rom'));
  const ex = Uint8Array.from(readFileSync(dir + 'ex.rom'));
  const bank = Uint8Array.from(readFileSync(dir + 'bank.bin'));

  // ---- checks -------------------------------------------------------------------------------------------------
  const problems = [];
  if (!Buffer.from(ex).equals(Buffer.from(stockEx))) problems.push('EXROM is not stock');
  const patchedAt = (a) => Object.keys(PATCHES).some((p) => a >= Number(p) && a < Number(p) + 3);
  for (const p of Object.keys(PATCHES)) if ([0, 1, 2].every((i) => video[Number(p) + i] === stockHome[Number(p) + i])) problems.push(`no patch at ${hex(Number(p))}`);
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
    bank: [[bankSym['b.TELL_START'], bankSym['b.TELL_END'] - 1], [bankSym['b.PLOT_FREE_START'], bankSym['b.PLOT_FREE_END'] - 1]],
    paid: Object.entries(bankSym).filter(([k]) => k.startsWith('b.paid_')).map(([, v]) => v),
    calls: Object.entries(HOOKS).map(([a]) => bankSym[`b.hook_${Number(a).toString(16).padStart(4, '0')}`]),
    patches: [0x1C18],
  };
  if (doors.free.calls.some((a) => a === undefined)) throw new Error('a hook label is missing');
  const report = {
    entries: entryList.map((e) => `${e.name} ${hex(e.at)}`), dataRefs: [...dataRefs], callOuts: [...callOuts.keys()], jumpOuts: [...jumpOuts],
    rsts: [...rsts].map((n) => hex(n, 2)), bankBytes: bankSym.BANKEND - BANK_ORG, s0Room: PLOT_DOOR - bankSym['b.S0END'], s0Free: gaps.reduce((n, [a, b]) => n + b - a, 0) - stubs.reduce((n, s) => n + s.size, 0),
  };
  if (save) {
    writeFileSync(ROMS + 'ts2068-0-video.rom', video);
    writeFileSync(ROMS + 'screen-bank.bin', bank);
    writeFileSync(ROMS + 'video-doors.json', JSON.stringify(doors));
  }
  return { video, bank, doors, report };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { report, doors } = build();
  console.log(JSON.stringify(report, null, 1));
  console.log(`doors: ${doors.in.length} in, ${doors.out.length} out, error ${hex(doors.error[0])}`);
  console.log(`written: ${ROMS}ts2068-0-video.rom, screen-bank.bin, video-doors.json`);
}
