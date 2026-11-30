#!/usr/bin/env node
// node tools/rom/coverage.mjs
// How much of the stock ROM code does the comparison suite run? Runs every case on the stock ROMs and notes
// each instruction fetched from ROM, or from a RAM copy of ROM code. Report: out/rom-disasm/coverage.txt.
"use strict";

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMachine } from '../../core/machine.js';
import * as rig from '../../tests/rom-compare/rig.mjs';
import { ROOT, ROMS, loadStock, generate, codeOf } from './build.mjs';
import { TABLE, FILL } from './fixes.mjs';

const OUT = resolve(ROOT, 'out/rom-disasm');
const BOOT_FRAMES = 300;
// RAM copies of ROM code: [RAM start, length, ROM, ROM start].
const COPIES = [
  [0x6200, 0x0624, 'ex', 0x1000],         // bank switching and interrupt code
  [0xF9C0, 0x0624, 'ex', 0x1000],         // the same after a video mode change
  [0x6000, 0x001D, 'home', 0x0E0B],       // start-up: copies the block above
  [0x6000, 0x000B, 'ex', 0x004F],         // restart from the EXROM
];

const stock = loadStock(resolve(OUT, 'coverage-work'));
const { report } = generate(stock, resolve(OUT, 'coverage-work/gen'));
const roms = { home: stock.roms.home.bytes, ex: stock.roms.ex.bytes };
const ran = { home: new Uint8Array(0x4000), ex: new Uint8Array(0x2000) };

function watch(machine) {
  const { cpu, bus, memory } = machine;
  if (cpu.watched) return;
  cpu.watched = true;
  const step = cpu.step;
  cpu.step = (...args) => {
    const pc = cpu.state.pc, view = bus.map.read[pc >>> 13];
    // A cartridge page is 8K like the EXROM: it is not ROM, so it counts for neither.
    const cartridge = [memory.dock, memory.exCart, memory.homeCart].some((pages) => pages.some((p) => p?.data === view));
    if (cartridge) return step(...args);
    if (view !== bus.open && view.buffer.byteLength === 0x4000) ran.home[view.byteOffset + (pc & 0x1FFF)] = 1;
    else if (view !== bus.open && view.buffer.byteLength === 0x2000) ran.ex[pc & 0x1FFF] = 1;
    else {
      for (const [from, length, rom, source] of COPIES) {
        if (pc >= from && pc < from + length && memory.ram[pc] === roms[rom][source + pc - from]) { ran[rom][source + pc - from] = 1; break; }
      }
    }
    return step(...args);
  };
}

function coldBoot(cartridge) {
  const machine = createMachine({ homeRom: roms.home, exRom: roms.ex });
  if (cartridge) machine.insertCartridge(cartridge);
  watch(machine);
  for (let i = 0; i < BOOT_FRAMES; i++) machine.runFrame();
}

const channels = await rig.loadChannels();
const cases = [];
const dir = new URL('../../tests/rom-compare/cases/', import.meta.url);
for (const file of readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort()) cases.push(...(await import(new URL(file, dir).href)).default);
const font = roms.home;
const reference = rig.createRig({ home: roms.home, ex: roms.ex, font }, { channels });
const tapeBlocks = rig.tapeSource(reference, cases);
const fresh = reference.fresh;
reference.fresh = (...args) => { const session = fresh(...args); watch(session.machine); return session; };
// A cold boot, and one with each case's cartridge (the rig's own boot happens before the watching starts).
coldBoot();
for (const c of cases) if (c.cartridge) coldBoot(c.cartridge);
const bad = [];
for (const c of cases) {
  const result = rig.runCase(reference, c, { tapeBlocks });
  if (result.status !== 'ok') bad.push(`${c.id}: ${result.status} ${result.why}`);
}

// ---- the report -----------------------------------------------------------------------------------------
const lines = [`cases run: ${cases.length}, not ok: ${bad.length}`, ...bad.slice(0, 20)];
for (const rom of Object.keys(ROMS)) {
  const data = (a) => TABLE[rom].data.some(([from, to]) => a >= from && a < to) || FILL[rom].some((f) => a >= f.from && a < f.to);
  const hidden = new Set(TABLE[rom].code.map(([a]) => a));
  let routine = '(start)', total = 0, done = 0;
  const unrun = new Map(), runLines = new Set(), codeLines = new Set();
  for (const row of stock.roms[rom].rows) {
    const code = codeOf(row.text), name = /^([A-Za-z_]\w*):?(?=\s|$)/.exec(code)?.[1];
    if (name) routine = `${name} $${row.addr.toString(16).toUpperCase().padStart(4, '0')}`;
    const body = code.replace(/^[A-Za-z_]\w*(?::|(?=\s|$))/, '').trim();
    if (!row.emits || /^(DEF|ORG|INCLUDE|DEFINE)/i.test(body) || data(row.addr)) continue;
    codeLines.add(row.addr);
    total += row.len;
    let hit = false;
    for (let a = row.addr; a < row.addr + row.len; a++) hit ||= ran[rom][a] === 1;
    if (hit) { done += row.len; runLines.add(row.addr); }
    else {
      const u = unrun.get(routine) ?? { bytes: 0, first: row.addr, last: 0, refs: 0 };
      u.bytes += row.len; u.last = row.addr + row.len - 1;
      unrun.set(routine, u);
    }
  }
  for (const a of hidden) { total += 3; codeLines.add(a); if (ran[rom][a]) { done += 3; runLines.add(a); } }
  // References the generator turned into labels, on instruction lines.
  const refs = report.filter((r) => r[0] === rom && ['address', 'expression'].includes(r[4]) && r[1].startsWith('$'));
  let codeRefs = 0, unrunRefs = 0;
  const owner = [...unrun];
  for (const r of refs) {
    const a = parseInt(r[1].slice(1), 16);
    if (!codeLines.has(a)) continue;
    codeRefs++;
    if (runLines.has(a)) continue;
    unrunRefs++;
    const found = owner.find(([, u]) => a >= u.first && a <= u.last);
    if (found) found[1].refs++;
  }
  lines.push('', `${rom}: ${done} of ${total} instruction bytes ran (${((100 * done) / total).toFixed(1)}%)`);
  lines.push(`${rom}: ${unrunRefs} of ${codeRefs} address operands in instructions are on lines that never ran`);
  lines.push(`${rom}: not run, by routine label (bytes, address operands there):`);
  for (const [name, u] of [...unrun].sort((a, b) => b[1].bytes - a[1].bytes)) lines.push(`  ${name}  ${u.bytes}  ${u.refs}`);
}
writeFileSync(resolve(OUT, 'coverage.txt'), `${lines.join('\n')}\n`);
console.log(lines.filter((l) => /^(cases|home:|ex:)/.test(l) && !l.includes('by routine')).join('\n'));
console.log(`report: ${resolve(OUT, 'coverage.txt')}`);
