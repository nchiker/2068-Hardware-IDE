// Makes movable source for both ROMs from the disassembly and the table in fixes.mjs, and assembles it.
// Reads out/rom-disasm/original; writes only under the folder it is given. No DOM, no npm; needs sjasmplus.
"use strict";

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES, convertText } from './convert.mjs';
import * as FIX from './fixes.mjs';
import { walkCalculator, signed } from './calculator.mjs';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const ORIGINAL = resolve(ROOT, 'out/rom-disasm/original');
export const ROMS = Object.freeze({
  home: { size: 0x4000, module: 'h', source: 'home.inc', bin: 'home.rom', stock: resolve(ROOT, 'roms/ts2068-0.rom') },
  ex: { size: 0x2000, module: 'x', source: 'ex.inc', bin: 'ex.rom', stock: resolve(ROOT, 'roms/ts2068-1.rom') },
});
export const TRAP = 0xC7;                       // RST 0: a stale address that gets here reboots the machine
const SMALL = 0x20;                             // below this a loaded number is a count or a fixed restart
const ROM_LIMIT = 0x4000;

const hex = (n, w = 4) => `$${n.toString(16).toUpperCase().padStart(w, '0')}`;
const tag = (rom, at) => `;@${rom}:${at.toString(16).toUpperCase().padStart(4, '0')}`;

// The code part of a line: comment removed, quotes respected.
export function codeOf(line) {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"') quote = c;
    else if (c === "'" && /^'.'/.test(line.slice(i))) quote = c;
    else if (c === ';') return line.slice(0, i);
  }
  return line;
}
const labelOf = (code) => /^([A-Za-z_]\w*)(?::|(?=\s|$))/.exec(code)?.[1] ?? null;
const bodyOf = (code) => code.replace(/^[A-Za-z_]\w*(?::|(?=\s|$))/, '').trim();

function sjasm(dir, args) {
  try {
    execFileSync('sjasmplus', ['--nologo', '--msg=err', ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    throw new Error(`sjasmplus failed:\n${String(error.stderr || error.message).split('\n').slice(0, 20).join('\n')}`);
  }
}

// Listing lines as { file-depth, number, addr, hasBytes, source }.
function readListing(path) {
  const out = [];
  for (const line of readFileSync(path, 'latin1').split('\n')) {
    const m = /^\s*(\d+)(?:(\++)\s*|\s+)([0-9A-F]{4}) (.{12}) ?(.*)$/.exec(line);
    if (m) out.push({ number: Number(m[1]), included: !!m[2], addr: parseInt(m[3], 16), hasBytes: m[4].trim() !== '', source: m[5] });
  }
  return out;
}

// Assemble the unchanged conversion once, to learn the stock address and bytes of every line.
export function loadStock(workDir, original = ORIGINAL) {
  mkdirSync(workDir, { recursive: true });
  const read = (name) => convertText(readFileSync(join(original, name), 'latin1'));
  const defs = read(SOURCES.defs);
  writeFileSync(join(workDir, '2068_DEFS.ASM'), `${defs.join('\n')}\n`);
  const stock = { defs, roms: {} };
  for (const [rom, info] of Object.entries(ROMS)) {
    const lines = read(SOURCES[rom]);
    writeFileSync(join(workDir, `stock-${rom}.asm`), `${lines.join('\n')}\n`);
    sjasm(workDir, [`--raw=stock-${rom}.bin`, `--lst=stock-${rom}.lst`, `stock-${rom}.asm`]);
    const bytes = new Uint8Array(readFileSync(info.stock));
    const rows = lines.map((text) => ({ text, addr: null, len: 0 }));
    for (const l of readListing(join(workDir, `stock-${rom}.lst`))) {
      if (l.included || l.number > rows.length) continue;
      const row = rows[l.number - 1];
      if (row.addr === null) { row.addr = l.addr; row.emits = l.hasBytes; }
    }
    const emitting = rows.filter((r) => r.emits);
    emitting.forEach((r, i) => { r.len = (emitting[i + 1]?.addr ?? info.size) - r.addr; });
    // A line without bytes takes the address of the next line that has them.
    let next = info.size;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].emits) next = rows[i].addr; else rows[i].addr = next;
    }
    // ORG leaves holes; the source fills every one, so lengths must add up.
    const total = emitting.reduce((n, r) => n + r.len, 0);
    if (total !== info.size) throw new Error(`${rom}: lines cover ${total} bytes of ${info.size}`);
    const built = Uint8Array.from(readFileSync(join(workDir, `stock-${rom}.bin`)));
    for (const [at, to] of Object.entries(FIX.REBUILD[rom] ?? {})) {
      const row = emitting.find((r) => r.addr === Number(at));
      row.text = row.text.replace(to.from, to.to);
      built[Number(at) + 1] = bytes[Number(at) + 1];
    }
    if (built.length !== bytes.length || built.some((b, i) => b !== bytes[i])) throw new Error(`${rom}: the disassembly does not rebuild the stock ROM`);
    stock.roms[rom] = { rows, bytes };
  }
  return stock;
}

// ---- classifying and rewriting --------------------------------------------------------------------------
const NUMBER = /\$[0-9A-Fa-f]+|\b[0-9][0-9A-Fa-f]*[Hh]\b|\b\d+\b/g;
const valueOf = (t) => (t[0] === '$' ? parseInt(t.slice(1), 16) : /h$/i.test(t) ? parseInt(t.slice(0, -1), 16) : Number(t));

function contextOf(body) {
  const op = /^(\w+)/.exec(body)?.[1]?.toUpperCase();
  if (['CALL', 'JP', 'JR', 'DJNZ'].includes(op)) return 'branch';
  if (op === 'DEFW') return 'word';
  if (op === 'DEFB' && body.includes('-$')) return 'relative';
  if (op === 'LD' && (/^LD\s+(BC|DE|HL|SP|IX|IY)\s*,\s*[^(]/i.test(body) || /\(\s*[$0-9]/.test(body))) return 'load16';
  if (op === 'EQU') return 'equ';
  return 'byte';
}

const inRange = (ranges, at) => ranges?.find(([from, to]) => at >= from && at < to);

function classify(rom, at, value, context) {
  const t = FIX.TABLE[rom];
  const cross = t.cross[at], expr = t.expr[at];
  if (expr && expr.literal === value) return { kind: 'expression', expr: expr.expr, why: expr.why };
  if (context === 'word' && t.words.some(([from, to, into]) => into === null && at >= from && at < to)) return { kind: 'constant', why: 'offset inside the RAM block, or end of list' };
  if (cross && cross.literal === value) return { kind: 'address', rom: cross.rom, why: cross.why };
  if (context === 'relative') return { kind: 'address', rom, why: 'offset table entry' };
  if (t.consts[at]) return { kind: 'constant', why: t.consts[at] };
  if (context === 'byte') return { kind: 'constant', why: '8-bit operand' };
  if (value >= ROM_LIMIT) return { kind: 'ram', why: 'above the ROMs: RAM, screen, port pair or constant' };
  if (context === 'branch') return { kind: 'address', rom, why: 'jump or call target' };
  if (context === 'word') {
    const range = t.words.find(([from, to]) => at >= from && at < to);
    if (range) return value === 0 || range[2] === null ? { kind: 'constant', why: range[3] } : { kind: 'address', rom: range[2], why: range[3] };
  }
  if (t.addresses.has(at)) return { kind: 'address', rom, why: 'ROM address (table)' };
  if (value < SMALL) return { kind: 'constant', why: 'small number' };
  return { kind: 'unclassified' };
}

// The definitions file keeps, for each ROM, a block of numbers that are addresses in the other ROM.
const OTHER_BLOCK = { home: ['NOT_XROM', 'ex'], ex: ['NOT_HOMEROM', 'home'] };
function otherRomNames(defs, rom) {
  const [guard, other] = OTHER_BLOCK[rom], out = [];
  let inside = false;
  for (const line of defs) {
    if (new RegExp(`^\\s*IFDEF\\s+${guard}\\b`).test(line)) inside = true;
    else if (/^\s*ENDIF\b/.test(line)) inside = false;
    else if (inside) {
      const m = /^([A-Za-z_]\w*)\s+EQU\s+\$([0-9A-Fa-f]+)/.exec(line);
      if (m) out.push([m[1], other, parseInt(m[2], 16)]);
    }
  }
  return out;
}

// Bytes of the stock ROM as DEFB text.
const defb = (bytes, from, to) => `        DEFB ${Array.from(bytes.subarray(from, to), (b) => hex(b, 2)).join(',')}`;

// Every calculator program, found from the ways into the calculator. Stops if one runs over a line that
// the source would assemble as an instruction: that line is data and must be listed in fixes.mjs.
export function calculatorOf(stock, rom) {
  const { rows, bytes } = stock.roms[rom];
  const table = FIX.TABLE[rom];
  if (!table.calculator) return { offsets: [], used: new Set() };
  const isData = (r) => /^DEF[BMW]\b/i.test(bodyOf(codeOf(r.text))) || table.data.some(([from, to]) => r.addr >= from && r.addr + r.len <= to);
  const entries = rows.filter((r) => r.emits && !isData(r) && /^RST\s+\$28$/i.test(bodyOf(codeOf(r.text)))).map((r) => r.addr + 1);
  const walk = walkCalculator(bytes, [...entries, ...table.calculator]);
  const wrong = rows.filter((r) => r.emits && !isData(r) && walk.used.has(r.addr));
  if (wrong.length) throw new Error(`${rom}: calculator data assembled as instructions at ${wrong.map((r) => hex(r.addr)).join(' ')}`);
  return walk;
}

// sjasmplus cuts an offset byte that is out of range down to 8 bits without a word, so each one is asserted.
const reach = (label) => `        ASSERT (${label})-$ >= 0 && (${label})-$ <= 255`;

// options: pads [{rom, at, k}], ramShift, fixShift, fill (null = stock bytes, else the trap byte)
export function generate(stock, outDir, { pads = [], ramShift = 0, fixShift = 0, fill = null } = {}) {
  mkdirSync(outDir, { recursive: true });
  const shifts = { ramShift, fixShift };
  const report = [], problems = [], targets = { home: new Map(), ex: new Map() }, starts = {}, labels = {};

  for (const rom of Object.keys(ROMS)) {
    starts[rom] = stock.roms[rom].rows.filter((r) => r.emits).map((r) => r.addr);
    labels[rom] = new Map();
    for (const [address, name] of Object.entries(FIX.SEEDS[rom])) targets[rom].set(Number(address), name);
    for (const row of stock.roms[rom].rows) {
      const code = codeOf(row.text), name = labelOf(code);
      if (name && !/^EQU\b/i.test(bodyOf(code)) && !labels[rom].has(row.addr)) labels[rom].set(row.addr, name);
    }
  }

  const calculator = {}, splits = {};
  for (const rom of Object.keys(ROMS)) {
    calculator[rom] = calculatorOf(stock, rom);
    const { bytes } = stock.roms[rom];
    // A calculator jump into the middle of a data line splits the line there, so that a label fits.
    const middles = calculator[rom].offsets.map((a) => a + signed(bytes[a])).filter((a) => !starts[rom].includes(a));
    splits[rom] = [...new Set([...FIX.TABLE[rom].split, ...middles])].sort((a, b) => a - b);
  }

  // A reference to a stock address, as text that follows the code. Makes the label if there is none.
  const refer = (fromRom, rom, address) => {
    let base = address;
    if (!labels[rom].has(address)) {
      // The start of a line, or a place where a data line can be split, gets its own label.
      if (!starts[rom].includes(address) && !FIX.TABLE[rom].mid.has(address) && !splits[rom].includes(address)) problems.push(`${rom} ${hex(address)}: referenced from ${fromRom}, not at the start of a line`);
      if (FIX.TABLE[rom].mid.has(address)) {
        base = Math.max(...starts[rom].filter((a) => a < address));
      }
      if (!targets[rom].has(base)) targets[rom].set(base, `A_${base.toString(16).toUpperCase().padStart(4, '0')}`);
    }
    const name = labels[rom].get(base) ?? targets[rom].get(base);
    const full = rom === fromRom ? name : `@${ROMS[rom].module}.${name}`;
    return base === address ? full : `${full}+${address - base}`;
  };

  const out = {};
  for (const rom of Object.keys(ROMS)) {
    const { rows, bytes } = stock.roms[rom];
    const table = FIX.TABLE[rom];
    out[rom] = rows.map((row) => ({ row, lines: null }));
    for (const entry of out[rom]) {
      const { row } = entry;
      let text = row.text;
      const code = codeOf(text);
      if (/^\s*(DEFINE|INCLUDE)\b/i.test(code) || /^\s*ORG\b/i.test(code)) { entry.lines = []; continue; }
      const name = labelOf(code), body = bodyOf(code);
      const isEqu = /^EQU\b/i.test(body);
      if (isEqu) {
        const alias = table.equates[name];
        if (alias) {
          text = `${name} EQU ${refer(rom, alias.rom, valueOf(body.slice(3).trim()))}`;
          report.push([rom, name, body.slice(3).trim(), 'equ', 'address', alias.why]);
        } else {
          for (const [find, put] of table.substitute) text = text.replaceAll(find, put);
          report.push([rom, name, body.slice(3).trim(), 'equ', 'constant or RAM', 'left as written']);
        }
        entry.lines = [text];
        continue;
      }
      if (!row.emits || table.data.some(([from, to]) => row.addr >= from && row.addr + row.len <= to)) { entry.lines = [text]; continue; }
      const comment = text.slice(code.length);
      let rewritten = code;
      for (const [find, put] of table.substitute) rewritten = rewritten.replaceAll(find, put);
      const context = contextOf(bodyOf(rewritten));
      const head = name ? rewritten.slice(0, rewritten.length - bodyOf(rewritten).length - (rewritten.length - rewritten.trimEnd().length)) : '';
      const operand = rewritten.slice(head.length).replace(/"[^"]*"|'.'/g, (q) => ' '.repeat(q.length));
      let result = rewritten.slice(0, head.length), last = 0;
      const tail = rewritten.slice(head.length);
      for (const m of operand.matchAll(NUMBER)) {
        const value = valueOf(m[0]);
        const c = classify(rom, row.addr, value, context);
        let put = m[0];
        if (c.kind === 'address') put = refer(rom, c.rom, value);
        else if (c.kind === 'expression') put = c.expr;     // no brackets: they would mean "memory at"
        else if (c.kind === 'unclassified') problems.push(`${rom} ${hex(row.addr)}: unclassified ${m[0]} in "${bodyOf(code)}"`);
        if (context !== 'byte' || c.kind !== 'constant') {
          if (value >= SMALL || c.kind !== 'constant') report.push([rom, hex(row.addr), m[0], context, c.kind, c.why ?? '']);
        }
        result += tail.slice(last, m.index) + put;
        last = m.index + m[0].length;
      }
      const offset = /^DEFB\s+(\S+?)-\$$/i.exec(bodyOf((result + tail.slice(last)).trimEnd()));
      entry.lines = [result + tail.slice(last) + comment];
      if (offset) { entry.lines.unshift(reach(offset[1])); entry.guarded = true; }
    }

    // Places where the source has the wrong shape: replace the bytes of an address range.
    const replace = (from, to, lines) => {
      const hit = out[rom].filter((e) => e.row.emits && e.row.addr < to && e.row.addr + e.row.len > from);
      if (!hit.length) throw new Error(`${rom}: nothing at ${hex(from)}`);
      const first = hit[0].row.addr, end = hit.at(-1).row.addr + hit.at(-1).row.len;
      for (const e of hit) {
        const label = labelOf(codeOf(e.row.text));
        e.kept = label && !/^EQU\b/i.test(bodyOf(codeOf(e.row.text))) ? [`${label}:`] : [];
        e.lines = [...e.kept];
        e.replaced = true;
      }
      const at = hit[0].lines;
      if (first < from) at.push(`${defb(bytes, first, from)} ${tag(rom, first)}`);
      at.push(...lines);
      if (end > to) at.push(`${defb(bytes, to, end)} ${tag(rom, to)}`);
    };

    // Single replacements, merged by source line so two on one line do not undo each other.
    const pieces = [];
    for (const [at, op] of table.code) {
      const target = bytes[at + 1] | (bytes[at + 2] << 8);
      pieces.push({ from: at, to: at + 3, make: () => [`        ${op} ${refer(rom, rom, target)} ${tag(rom, at)}`] });
    }
    for (const [at, into] of table.pointers) {
      const target = bytes[at] | (bytes[at + 1] << 8);
      pieces.push({ from: at, to: at + 2, make: () => [`        DEFW ${refer(rom, into, target)} ${tag(rom, at)}`] });
    }
    for (const at of table.offsets) {
      pieces.push({ from: at, to: at + 1, make: () => { const label = refer(rom, rom, at + bytes[at]); return [reach(label), `        DEFB ${label}-$ ${tag(rom, at)}`]; } });
    }
    // Calculator jumps are signed.
    for (const at of calculator[rom].offsets) {
      pieces.push({
        from: at, to: at + 1,
        make: () => {
          const label = refer(rom, rom, at + signed(bytes[at]));
          return [`        ASSERT ${label}-$ >= -128 && ${label}-$ <= 127`, `        DEFB (${label}-$)&$FF ${tag(rom, at)}  ; calculator jump`];
        },
      });
    }
    // Everything else that must be written as bytes: data shown as instructions, and lines that are split.
    // Cut at each split point and around the pieces above.
    const asBytes = new Set(), cuts = new Set(splits[rom]);
    for (const [from, to] of table.data) { for (let a = from; a < to; a++) asBytes.add(a); cuts.add(from); }
    for (const at of splits[rom]) {
      const row = rows.find((r) => r.emits && r.addr <= at && r.addr + r.len > at);
      for (let a = at; a < row.addr + row.len; a++) asBytes.add(a);
    }
    for (const p of pieces) for (let a = p.from; a < p.to; a++) asBytes.delete(a);
    const ordered = [...asBytes].sort((a, b) => a - b);
    for (let i = 0; i < ordered.length;) {
      let j = i + 1;
      while (j < ordered.length && ordered[j] === ordered[j - 1] + 1 && !cuts.has(ordered[j])) j++;
      const from = ordered[i], to = ordered[j - 1] + 1;
      pieces.push({ from, to, make: () => [`${defb(bytes, from, to)} ${tag(rom, from)}`] });
      i = j;
    }
    for (const f of FIX.FILL[rom]) {
      const end = f.to + (f.shift ? shifts[f.shift] : 0);
      pieces.push({
        from: f.from, to: f.to,
        make: () => [`        ASSERT $ <= ${hex(end)}`, `        DEFS ${hex(end)}-$,${hex(fill ?? f.stock, 2)} ${tag(rom, f.from)}`],
      });
    }
    pieces.sort((a, b) => a.from - b.from);
    const groups = [];
    const lineSpan = (from, to) => {
      const hit = out[rom].filter((e) => e.row.emits && e.row.addr < to && e.row.addr + e.row.len > from);
      return [hit[0].row.addr, hit.at(-1).row.addr + hit.at(-1).row.len];
    };
    for (const p of pieces) {
      const [a, b] = lineSpan(p.from, p.to), g = groups.at(-1);
      if (g && a < g.end) { g.pieces.push(p); g.end = Math.max(g.end, b); }
      else groups.push({ start: a, end: b, pieces: [p] });
    }
    for (const g of groups) {
      const lines = [];
      let at = g.pieces[0].from;
      for (const p of g.pieces) {
        if (p.from > at) lines.push(`${defb(bytes, at, p.from)} ${tag(rom, at)}`);
        lines.push(...p.make());
        at = p.to;
      }
      replace(g.pieces[0].from, at, lines);
    }
  }

  // Labels, address tags and padding. All references are known by now.
  const files = {};
  for (const rom of Object.keys(ROMS)) {
    const wanted = new Map(targets[rom]);
    const padAt = new Map();
    for (const p of pads.filter((x) => x.rom === rom)) padAt.set(p.at, (padAt.get(p.at) ?? 0) + p.k);
    const lines = [];
    const before = (address) => {
      if (padAt.has(address)) { lines.push(`        DEFS ${padAt.get(address)},${hex(fill ?? TRAP, 2)} ;pad`); padAt.delete(address); }
    };
    for (const entry of out[rom]) {
      const { row } = entry;
      // Padding goes before the first line (label or comment) that shares the address.
      before(row.addr);
      if (row.emits && wanted.has(row.addr)) { lines.push(`${wanted.get(row.addr)}:`); wanted.delete(row.addr); }
      entry.lines.forEach((line, i) => {
        lines.push(!entry.replaced && row.emits && i === (entry.guarded ? 1 : 0) ? `${line} ${tag(rom, row.addr)}` : line);
      });
    }
    for (const a of padAt.keys()) problems.push(`${rom} ${hex(a)}: no line starts here, so no padding`);
    // Names that live in the other ROM: the disassembly's own list gives them as numbers.
    const aliases = [...FIX.PRELUDE[rom], ...otherRomNames(stock.defs, rom).map(([alias, other, address]) => `${alias} EQU ${refer(rom, other, address)}`)];
    files[rom] = { aliases, lines };
  }
  // refer() above may have asked for new labels in a file already written.
  for (const rom of Object.keys(ROMS)) {
    for (const [address, name] of targets[rom]) {
      if (files[rom].lines.some((l) => l === `${name}:`)) continue;
      const i = files[rom].lines.findIndex((l) => l.endsWith(tag(rom, address)));
      if (i < 0) problems.push(`${rom} ${hex(address)}: label could not be placed`);
      else files[rom].lines.splice(i, 0, `${name}:`);
    }
  }

  let skipping = false;
  const defs = stock.defs.filter((line) => {
    if (/^\s*IFDEF\s+NOT_(HOMEROM|XROM)\b/.test(line)) { skipping = true; return false; }
    if (skipping && /^\s*ENDIF\b/.test(line)) { skipping = false; return false; }
    return !skipping;
  });
  writeFileSync(join(outDir, 'defs.inc'), `${defs.join('\n')}\n`);
  const main = ['; Generated by tools/rom. Do not edit. Source: David Anderson\'s disassembly, CC BY-SA 4.0.', '        INCLUDE "defs.inc"'];
  for (const [rom, info] of Object.entries(ROMS)) {
    writeFileSync(join(outDir, info.source), `${[...files[rom].aliases, ...files[rom].lines].join('\n')}\n`);
    main.push(`        OUTPUT "${info.bin}"`, '        ORG 0', `        MODULE ${info.module}`, `        INCLUDE "${info.source}"`, `        ASSERT $ == ${hex(info.size)}`, '        ENDMODULE', '        OUTEND');
  }
  writeFileSync(join(outDir, 'rom.asm'), `${main.join('\n')}\n`);
  writeFileSync(join(outDir, 'numbers.tsv'), `rom\tstock address\tas written\tcontext\tclass\twhy\n${report.map((r) => r.join('\t')).join('\n')}\n`);
  if (problems.length) throw Object.assign(new Error(`${problems.length} problems:\n${problems.join('\n')}`), { problems });

  sjasm(outDir, ['--lst=rom.lst', 'rom.asm']);
  // Where each stock line went.
  const moved = { home: new Map(), ex: new Map() };
  for (const l of readListing(join(outDir, 'rom.lst'))) {
    const m = /;@(home|ex):([0-9A-F]{4})/.exec(l.source);
    if (m && l.hasBytes && !moved[m[1]].has(parseInt(m[2], 16))) moved[m[1]].set(parseInt(m[2], 16), l.addr);
  }
  const bin = {};
  for (const [rom, info] of Object.entries(ROMS)) {
    bin[rom] = new Uint8Array(readFileSync(join(outDir, info.bin)));
    if (bin[rom].length !== info.size) throw new Error(`${rom}: built ${bin[rom].length} bytes`);
  }
  return { bin, moved, report, labels, targets, calculator };
}

// Stock address -> address in a build. segments: sorted [stock start, new start] of every tagged line.
export function mapper(moved) {
  const marks = [...moved].sort((a, b) => a[0] - b[0]);
  return (address) => {
    let lo = 0, hi = marks.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (marks[mid][0] <= address) lo = mid; else hi = mid - 1; }
    return address - marks[lo][0] + marks[lo][1];
  };
}
