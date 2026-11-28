// The probe programs that ran on two real TS2068s, run on our machine; their numbers must be the real ones
// (measurements/).      node tests/hardware-probes.mjs [path/to/ts2068-p4/test/basic/q10probe.tap]
// q10probe is GPL and not part of this repository; without a path (or $Q10_TAP) that part is skipped.
import { readFileSync } from 'node:fs';
import { bootedMachine, tapCode, callCode, screenText, checker } from './lib.mjs';
import { createContention, DEFAULT_FIRST_VT } from '../core/contention.js';

const { check, done } = checker();
const real = (name) => JSON.parse(readFileSync(new URL('../measurements/' + name, import.meta.url)));
const paging = real('paging-2026-11-28.json'), q10 = real('q10-2026-11-28.json');
const worst = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

function runPaging(contention) {
  const m = bootedMachine({ contention });
  callCode(m, tapCode(new URL('../tapes/paging.tap', import.meta.url)));
  const text = screenText(m), counts = {};
  for (const [row, label] of [[14, '8000'], [15, 'HOME'], [16, 'EXROM'], [17, 'DOCK']]) counts[label] = text[row].trim().split(/\s+/).slice(1).map(Number);
  return { text, counts };
}

console.log('== paging probe (ours), contention "measured"');
const p = runPaging('measured');
// Pass mark: every number within 1 of the real one. (The real counts themselves can move by one with the
// interrupt's timing; q10probe's own comparison script allows 2.)
for (const [label, want] of Object.entries(paging.counts_8_frames)) {
  check(`${label} counts within 1`, worst(p.counts[label], want) <= 1, `ours ${p.counts[label]}  real ${want}`);
}
check('EXROM verdict', p.text[18].endsWith('SWITCHED') && p.text[19].includes('LIKE 4000'), p.text[18] + ' / ' + p.text[19].trim());
check('ports read back as on the real machines', /04 80 +NO/.test(p.text[10]) && /04 00 +NO/.test(p.text[11]));

const q10Path = process.argv[2] ?? process.env.Q10_TAP;
const NAMES = ['REF', 'R40', 'R7F', 'W5A', 'X5A', 'EXR', 'DCK', 'INFB', '80FE', '40FE', '80FF', '40FF', '80F4', '40F4', '40FB', 'FRM'];
function runQ10(contention) {
  const m = bootedMachine({ contention });
  callCode(m, tapCode(q10Path));
  const raw = (t, pad) => { const a = 0x9200 + (t * 8 + pad) * 2; return m.memory.ram[a] | (m.memory.ram[a + 1] << 8); };
  const rows = Object.fromEntries(NAMES.map((n, t) => [n, Array.from({ length: 8 }, (_, pad) => raw(t, pad))]));
  // As the probe's screen shows them: counts for REF INFB FRM, passes lost against a reference otherwise.
  for (const [i, n] of NAMES.entries()) {
    if (['REF', 'INFB', 'FRM'].includes(n)) continue;
    const ref = rows[i < 7 ? 'REF' : 'INFB'];
    rows[n] = rows[n].map((v, pad) => ref[pad] - v);
  }
  return rows;
}
const realRows = { ...q10.counts, ...q10.lost };
const score = (rows) => {
  let max = 0, off = 0;
  for (const n of NAMES) for (let i = 0; i < 8; i++) { const d = Math.abs(rows[n][i] - realRows[n][i]); max = Math.max(max, d); if (d) off++; }
  return { max, off };
};

if (!q10Path) console.log('\nSKIP  q10probe: no path given');
else {
  console.log('\n== q10probe (ts2068-p4), contention "measured": 128 numbers against real machine 1');
  const rows = runQ10('measured');
  for (const n of NAMES) check(`${n.padEnd(4)} within 1`, worst(rows[n], realRows[n]) <= 1, worst(rows[n], realRows[n]) ? `ours ${rows[n]}  real ${realRows[n]}` : 'exact');
  console.log('numbers that differ at all:', score(rows).off, 'of 128; largest difference:', score(rows).max);
  console.log('\n== the same with Fuse\'s port rule (it should NOT match the real port rows)');
  const fuse = runQ10('fuse');
  check('"fuse" differs from the real machine on port $40FB', worst(fuse['40FB'], realRows['40FB']) > 5, `worst ${worst(fuse['40FB'], realRows['40FB'])}`);
}

if (process.argv.includes('--sweep')) {
  console.log('\n== how much does the first delayed T-state matter? (numbers that differ, largest difference)');
  for (let first = DEFAULT_FIRST_VT - 24; first <= 9184; first += 4) {
    for (const f of [first, first + 1, first + 2, first + 3]) {
      const model = createContention('measured', f);
      const a = runPaging(model).counts;
      const pagingOff = Object.entries(paging.counts_8_frames).reduce((n, [k, want]) => n + want.filter((v, i) => v !== a[k][i]).length, 0);
      const s = q10Path ? score(runQ10(model)) : null;
      console.log(`first delayed T ${f}: paging ${pagingOff}/12 differ` + (s ? `, q10 ${s.off}/128 differ (max ${s.max})` : ''));
    }
  }
}
done();
