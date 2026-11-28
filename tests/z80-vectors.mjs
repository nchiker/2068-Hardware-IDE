// Every public per-instruction vector against core/z80.js: registers (with MEMPTR, Q and the EI flag),
// memory, port accesses and every T-state on the bus.
//   node tools/fetch-vectors.mjs && node tests/z80-vectors.mjs [name filter]
import { readFileSync, readdirSync } from 'node:fs';
import { createZ80 } from '../core/z80.js';
import { recorder } from './z80-bus.js';

const DIR = new URL('../test-data/z80/', import.meta.url);
const SAME = ['a', 'f', 'b', 'c', 'd', 'e', 'h', 'l', 'af_', 'bc_', 'de_', 'hl_', 'ix', 'iy', 'sp', 'pc', 'wz', 'i', 'r',
  'iff1', 'iff2', 'im', 'ei', 'p', 'q'];
const EXPECTED_FILES = 1604;

let bus;
const cpu = createZ80({
  fetch: (a, ir) => bus.fetch(a, ir), read: (a) => bus.read(a), write: (a, v) => bus.write(a, v),
  idle: (a, n) => bus.idle(a, n), in: (p) => bus.in(p), out: (p, v) => bus.out(p, v),
});
const s = cpu.state;
const filter = process.argv[2];
const files = readdirSync(DIR).filter((f) => f.endsWith('.json') && (!filter || f.startsWith(filter))).sort();
let total = 0, failed = 0;
const badFiles = [];
for (const file of files) {
  let bad = 0, first = '';
  const tests = JSON.parse(readFileSync(new URL(encodeURIComponent(file), DIR), 'utf8'));
  for (const t of tests) {
    cpu.reset();
    for (const k of SAME) s[k] = t.initial[k];
    bus = recorder(t.initial.ram, t.ports);
    let why = '';
    try {
      cpu.step();
    } catch (e) { why = e.message; }
    why ||= SAME.filter((k) => s[k] !== t.final[k]).map((k) => `${k}=${s[k]} want ${t.final[k]}`).join(', ');
    why ||= t.final.ram.some(([a, v]) => (bus.ram.get(a) ?? 0) !== v) ? 'memory differs' : '';
    why ||= bus.portsLeft() ? 'a port access is missing' : '';
    why ||= JSON.stringify(bus.rows) !== JSON.stringify(t.cycles)
      ? `bus differs: got ${JSON.stringify(bus.rows)} want ${JSON.stringify(t.cycles)}` : '';
    if (why) { bad++; first ||= `${t.name}: ${why}`; }
  }
  total += tests.length; failed += bad;
  if (bad) badFiles.push({ file: file.slice(0, -5), bad, first });
}
for (const b of badFiles.slice(0, 25)) console.log(`FAIL  ${b.file}  ${b.bad} wrong\n      ${b.first.slice(0, 400)}`);
const short = !filter && files.length !== EXPECTED_FILES;
if (short) console.log(`FAIL  expected ${EXPECTED_FILES} files, found ${files.length}`);
console.log(`\n${files.length} files, ${total} vectors, ${failed} failed in ${badFiles.length} files`);
if (badFiles.length) console.log('failing files:', badFiles.map((b) => b.file).join(', ').slice(0, 1500));
process.exit(failed || short || !files.length ? 1 : 0);
