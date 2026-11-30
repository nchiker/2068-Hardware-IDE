// Checks a moved build against stock without running it: finds numbers that still point where code used to be.
"use strict";

import { ROMS, mapper, codeOf } from './build.mjs';
import { signed } from './calculator.mjs';
import { REVIEWED } from './reviewed.mjs';
import { FILL, TABLE } from './fixes.mjs';

const hex = (n) => `$${n.toString(16).toUpperCase().padStart(4, '0')}`;
const isData = (code) => /\bDEF[BMW]\b/i.test(code);
const inside = (list, a) => list.some((r) => a >= r.from && a < r.to);

// Stock addresses that something refers to by name: a stale number that equals one of these is suspicious.
function knownTargets(build, rom) {
  return new Set([...build.targets[rom].keys(), ...build.labels[rom].keys()]);
}

// Returns { moved: {rom: [moved bytes, movable bytes]}, candidates, strong, offsets: [errors] }
export function staticCheck(stock, build) {
  const maps = { home: mapper(build.moved.home), ex: mapper(build.moved.ex) };
  const known = { home: knownTargets(build, 'home'), ex: knownTargets(build, 'ex') };
  const result = { moved: {}, windows: 0, candidates: [], offsetErrors: [], offsetsChecked: 0, calculatorChecked: 0 };
  const movedAt = (rom, a) => a < ROMS[rom].size && !inside(FILL[rom], a) && maps[rom](a) !== a;

  for (const rom of Object.keys(ROMS)) {
    const { rows, bytes } = stock.roms[rom];
    const other = rom === 'home' ? 'ex' : 'home';
    let moved = 0, movable = 0;
    for (let a = 0; a < bytes.length; a++) {
      if (inside(FILL[rom], a) || (rom === 'home' && a >= 0x3D00)) continue;
      movable++;
      if (maps[rom](a) !== a) moved++;
    }
    result.moved[rom] = [moved, movable];
    // Offset tables: the ones the source writes as "label-$" and the ones fixes.mjs lists. Each byte must
    // still reach the same place.
    const written = rows.filter((r) => r.emits && r.len === 1 && /\bDEFB\b.*-\$/i.test(codeOf(r.text))).map((r) => r.addr);
    for (const a of new Set([...written, ...TABLE[rom].offsets])) {
      const target = a + bytes[a], here = maps[rom](a);
      result.offsetsChecked++;
      if (here + build.bin[rom][here] !== maps[rom](target)) result.offsetErrors.push(`${rom} ${hex(a)} -> ${hex(target)}`);
    }
    for (const a of build.calculator[rom].offsets) {
      const target = a + signed(bytes[a]), here = maps[rom](a);
      result.calculatorChecked++;
      if (here + signed(build.bin[rom][here]) !== maps[rom](target)) result.offsetErrors.push(`${rom} ${hex(a)} -> ${hex(target)} (calculator)`);
    }
    const dataBytes = new Set();
    const dataRow = (row) => isData(codeOf(row.text)) || TABLE[rom].data.some(([from, to]) => row.addr >= from && row.addr + row.len <= to);
    for (const row of rows) if (row.emits && dataRow(row)) for (let i = 0; i < row.len; i++) dataBytes.add(row.addr + i);

    for (const row of rows) {
      if (!row.emits || inside(FILL[rom], row.addr)) continue;
      const code = codeOf(row.text);

      // Data: every two bytes that read as an address of moved code, and did not change.
      // (Instruction operands need no scan: build.mjs stops on any 16-bit operand that is not classified.)
      if (!dataRow(row)) continue;
      for (let a = row.addr; a < row.addr + row.len; a++) {
        // Both bytes must be data. A window into the next instruction is not a stored address.
        if (!dataBytes.has(a + 1) || inside(FILL[rom], a + 1)) continue;
        result.windows++;
        const value = bytes[a] | (bytes[a + 1] << 8);
        const into = [rom, other].filter((r) => movedAt(r, value));
        if (!into.length) continue;
        const here = maps[rom](a);
        const now = build.bin[rom][here] | (build.bin[rom][here + 1] << 8);
        if (now !== value) continue;
        const strong = into.some((r) => known[r].has(value));
        const reviewed = REVIEWED[rom].find((r) => a >= r.from && a < r.to);
        result.candidates.push({ rom, at: a, value, strong, reviewed: reviewed?.why ?? null });
      }
    }
  }
  return result;
}

export function staticText(result) {
  const open = result.candidates.filter((c) => !c.reviewed);
  const lines = [];
  for (const [rom, [moved, movable]] of Object.entries(result.moved)) {
    lines.push(`moved: ${rom} ${moved} of ${movable} bytes outside fillers and font (${((100 * moved) / movable).toFixed(1)}%)`);
  }
  lines.push(`calculator jumps checked: ${result.calculatorChecked}`);
  lines.push(`offsets checked: ${result.offsetsChecked + result.calculatorChecked}, wrong: ${result.offsetErrors.length}`);
  lines.push(`two-byte windows in data: ${result.windows}; unchanged ones that read as moved addresses: ${result.candidates.length}`);
  lines.push(`  in reviewed data: ${result.candidates.length - open.length}; not reviewed: ${open.length} (${open.filter((c) => c.strong).length} equal a referenced address)`);
  for (const c of open) lines.push(`  ${c.strong ? 'STRONG' : 'weak  '} ${c.rom} ${hex(c.at)} holds ${hex(c.value)}`);
  for (const e of result.offsetErrors) lines.push(`  OFFSET ${e}`);
  return lines.join('\n');
}
