// Spike B: run SingleStepTests vectors against the trial core, comparing every T-state.
//   node tools/fetch-vectors.mjs && node spike/run-b.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { step } from './z80spike.js';

const DIR = new URL('../test-data/z80/', import.meta.url);
const REGS = ['pc', 'sp', 'a', 'b', 'c', 'd', 'e', 'f', 'h', 'l', 'i', 'r', 'wz', 'ix', 'iy'];

// Expands machine cycles into the vectors' one-row-per-T-state form: [address, data, pins].
function recorder(t) {
  const ram = new Map(t.initial.ram), rows = [], ports = [...(t.ports ?? [])];
  const row = (a, d = null, pins = '----') => rows.push([a, d, pins]);
  const port = (p, dir) => {
    const x = ports.shift();
    if (!x || x[0] !== p || x[2] !== dir) throw new Error(`port ${dir} ${p}, expected ${JSON.stringify(x)}`);
    return x[1];
  };
  return {
    ram, rows,
    fetch(a, ir) { const v = ram.get(a) ?? 0; row(a); row(a, null, 'r-m-'); row(ir, v); row(ir); return v; },
    read(a) { const v = ram.get(a) ?? 0; row(a); row(a, null, 'r-m-'); row(a, v); return v; },
    write(a, v) { ram.set(a, v); row(a); row(a, v, '-wm-'); row(a); },
    idle(a, n) { while (n--) row(a); },
    in(p) { const v = port(p, 'r'); row(p); row(p); row(p, null, 'r--i'); row(p, v); return v; },
    out(p, v) { if (port(p, 'w') !== v) throw new Error('port data'); row(p); row(p); row(p, v, '-w-i'); row(p); },
  };
}

let total = 0, failed = 0;
const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();
for (const file of files) {
  let bad = 0, first = '';
  const tests = JSON.parse(readFileSync(new URL(encodeURIComponent(file), DIR), 'utf8'));
  for (const t of tests) {
    const r = Object.fromEntries(REGS.map((k) => [k, t.initial[k]])), bus = recorder(t);
    let why = '';
    try { step(r, bus); } catch (e) { why = e.message; }
    why ||= REGS.filter((k) => r[k] !== t.final[k]).map((k) => `${k}=${r[k]} want ${t.final[k]}`).join(', ');
    why ||= t.final.ram.find(([a, v]) => (bus.ram.get(a) ?? 0) !== v) ? 'memory differs' : '';
    why ||= JSON.stringify(bus.rows) !== JSON.stringify(t.cycles)
      ? `cycles differ: ${bus.rows.length}T ${JSON.stringify(bus.rows)} want ${t.cycles.length}T ${JSON.stringify(t.cycles)}` : '';
    if (why) { bad++; first ||= `${t.name}: ${why}`; }
  }
  total += tests.length; failed += bad;
  console.log(`${bad ? 'FAIL' : 'PASS'}  ${file.slice(0, -5).padEnd(6)} ${tests.length - bad}/${tests.length}${bad ? '\n      ' + first.slice(0, 600) : ''}`);
}
// The vectors' random BC is practically never 1, so none of them reach LDIR's last step. Check it by hand:
// 16 T-states, PC moves on, P/V clear, bits 3 and 5 from (A + byte), MEMPTR unchanged.
for (const [a, byte, f] of [[0x00, 0x02, 0x20], [0x00, 0x08, 0x08], [0x01, 0x09, 0x28], [0x00, 0x00, 0x00]]) {
  const r = { pc: 0x8000, sp: 0, a, b: 0, c: 1, d: 0x90, e: 0, f: 0, h: 0xA0, l: 0, i: 0, r: 0, wz: 0x1234, ix: 0, iy: 0 };
  const bus = recorder({ initial: { ram: [[0x8000, 0xED], [0x8001, 0xB0], [0xA000, byte]] } });
  step(r, bus);
  const ok = bus.rows.length === 16 && r.pc === 0x8002 && r.f === f && r.wz === 0x1234 && bus.ram.get(0x9000) === byte;
  total++; if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  LDIR last step, A=${a} byte=${byte} (own test)`);
}
console.log(`\n${files.length} opcodes, ${total} vectors, ${failed} failed`);
process.exit(failed || files.length < 20 ? 1 : 0);
