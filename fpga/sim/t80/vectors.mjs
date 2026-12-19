// Runs the per-instruction vector files on the T80 bench and sorts every difference into a kind (fpga/figures/t80-vectors.md).
//   node fpga/sim/t80/vectors.mjs [--json FILE] [--stall SEED] [--jobs N] [--only PREFIX]
"use strict";
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildBench, runVectors, listVectorFiles, groupOf, KINDS, EXPECTED_FILES } from './lib.mjs';

export const kindsOf = (f) => KINDS.map((k, i) => (f.kinds[i] ? k + '=' + f.kinds[i] : '')).filter(Boolean).join(',') || 'none';

export function totals(files) {
  const kinds = Object.fromEntries(KINDS.map((k) => [k, 0]));
  let vectors = 0, failed = 0; const failing = {};
  const groups = {};
  for (const f of files) {
    vectors += f.vectors; failed += f.failed;
    f.kinds.forEach((n, i) => { kinds[KINDS[i]] += n; });
    const g = (groups[groupOf(f.name)] ??= { files: 0, vectors: 0, failed: 0, failingFiles: 0 });
    g.files++; g.vectors += f.vectors; g.failed += f.failed; if (f.failed) g.failingFiles++;
    if (f.failed) (failing[kindsOf(f)] ??= []).push(f.name);
  }
  return { files: files.length, vectors, failed, kinds, groups, failing };
}

export async function runAll({ jobs = 4, stall = 0, only = '', log = () => {} } = {}) {
  await buildBench({ log });
  const names = listVectorFiles().filter((n) => n.startsWith(only));
  let done = 0, t0 = Date.now();
  const r = await runVectors(names, { jobs, stall, onFile: () => { if (++done % 400 === 0) log(done + ' files, ' + Math.round((Date.now() - t0) / 1000) + ' s'); } });
  return { ...r, seconds: (Date.now() - t0) / 1000, complete: !only && names.length === EXPECTED_FILES };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const r = await runAll({ jobs: +arg('--jobs', 4), stall: +arg('--stall', 0), only: arg('--only', ''), log: console.log });
  const t = totals(r.files);
  console.log(t.files + ' files, ' + t.vectors + ' vectors, ' + t.failed + ' differ (' + r.seconds.toFixed(0) + ' s)');
  console.log(JSON.stringify(t.kinds));
  for (const [k, v] of Object.entries(t.failing)) console.log(k + ': ' + v.length + ' files: ' + v.join(', '));
  if (arg('--json', '')) writeFileSync(arg('--json', ''), JSON.stringify({ ...r, totals: t }));
}
