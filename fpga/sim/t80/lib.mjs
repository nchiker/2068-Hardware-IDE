// Builds the T80 bench (F2): copy the vendored VHDL to out/, apply the bench-only patch there, convert it to one Verilog file
// with Yosys and the GHDL plugin (decision F-1), build it with Verilator together with t80_bench.cpp. Everything lands in out/fpga/t80/;
// each step is skipped when its inputs have not changed (a hash of the files and of tools.lock).
"use strict";
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { have, tool, env } from '../../tools.mjs';
import { convert } from './vec2txt.mjs';
import { rmSync } from 'node:fs';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
// T80_VENDOR and T80_OUT (both folders, with a trailing slash) and T80_PATCH point the build at another copy of the six files, another output
// folder and another patch: fpga/sim/t80/older.mjs uses them to run the commit before the 2026 fixes.
export const OUT = process.env.T80_OUT ?? ROOT + 'out/fpga/t80/';
const VENDOR = process.env.T80_VENDOR ?? ROOT + 'fpga/vendor/t80/';
// The patches, in the order they apply: 0002 (a build patch: the interrupt-acknowledge output, F-26), 0003 (a build patch: the cycle kind in T1, F-97), 0004 (a build patch: the interrupt enable out, storage S2), then 0001 (bench only). T80_PATCH replaces the list with one file.
const PATCHES = process.env.T80_PATCH ? [process.env.T80_PATCH]
  : ['0002-t80s-intack-out.patch', '0003-t80s-cycle-kind.patch', '0004-t80s-inte-out.patch', '0001-bench-register-load-wz-q.patch'].map((f) => ROOT + 'fpga/vendor/t80/patches/' + f);
const SIM = ROOT + 'fpga/sim/t80/';
export const VHDL = ['T80_Pack', 'T80_Reg', 'T80_MCode', 'T80_ALU', 'T80', 'T80s'];
export const BENCH = OUT + 'obj/Vt80_bench';

export const run = (cmd, args, opts = {}) => new Promise((done) => {
  const c = spawn(cmd, args, { env: env(), cwd: opts.cwd ?? ROOT }); let out = '';
  c.stdout.on('data', (d) => { out += d; opts.onData?.(d); }); c.stderr.on('data', (d) => { out += d; opts.onData?.(d); });
  c.on('close', (code) => done({ code, out }));
});
const hashOf = (files) => { const h = createHash('sha256'); for (const f of files) { h.update(f); h.update(readFileSync(f)); } return h.digest('hex'); };
const stamp = (name, hash) => { try { return readFileSync(OUT + name, 'utf8') === hash; } catch { return false; } };

export const toolsOk = () => ['verilator', 'yosys', 'ghdl'].every(have);

// Returns { verilog, built } or throws with the tool's own words.
export async function buildBench({ log = () => {} } = {}) {
  mkdirSync(OUT + 'vhdl', { recursive: true });
  const lock = ROOT + 'fpga/tools.lock';
  const vhdlIn = [...VHDL.map((f) => VENDOR + f + '.vhd'), ...PATCHES, lock];
  const vh = hashOf(vhdlIn);
  const verilog = OUT + 't80s.v';
  if (!stamp('t80s.v.hash', vh) || !existsSync(verilog)) {
    for (const f of VHDL) copyFileSync(VENDOR + f + '.vhd', OUT + 'vhdl/' + f + '.vhd');
    let r = { code: 0, out: '' };
    for (const p of PATCHES) { r = await run('patch', ['-p1', '-s', '-i', p], { cwd: OUT + 'vhdl' }); if (r.code !== 0) throw new Error('the patch ' + p + ' does not apply:\n' + r.out); }
    writeFileSync(OUT + 'c.ys', 'ghdl --std=08 -fsynopsys ' + VHDL.map((f) => OUT + 'vhdl/' + f + '.vhd').join(' ') + ' -e T80s\nhierarchy -top T80s\nflatten\nproc\nopt\nmemory_collect\nopt_clean\nwrite_verilog -noattr ' + verilog + '\n');
    r = await run(tool('yosys'), ['-m', 'ghdl', '-q', '-s', OUT + 'c.ys']);
    if (r.code !== 0 || !existsSync(verilog)) throw new Error('GHDL conversion failed:\n' + r.out.split('\n').slice(-20).join('\n'));
    writeFileSync(OUT + 't80s.v.hash', vh); log('converted the VHDL to Verilog');
  }
  const bh = hashOf([verilog, SIM + 't80_bench.cpp', lock]);
  let built = false;
  if (!stamp('bench.hash', bh) || !existsSync(BENCH)) {
    const r = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '4', '-Mdir', OUT + 'obj', '--top-module', 'T80s', '-Wno-fatal', '-Wno-lint', '-Wno-style', '-O3',
      '--prefix', 'VT80s', '-CFLAGS', '-O2', '-o', 'Vt80_bench', verilog, SIM + 't80_bench.cpp']);
    if (r.code !== 0) throw new Error('Verilator build failed:\n' + r.out.split('\n').slice(-25).join('\n'));
    writeFileSync(OUT + 'bench.hash', bh); built = true; log('built the bench');
  }
  return { verilog, built };
}

export const KINDS = ['flags', 'flags_xy', 'regs', 'memptr', 'q', 'p', 'ei', 'iff_im', 'memory', 'port', 'length', 'bus_addr', 'bus_pins', 'bus_data'];
export const VECTOR_DIR = ROOT + 'test-data/z80/';
export const EXPECTED_FILES = 1604;
export const listVectorFiles = () => readdirSync(VECTOR_DIR).filter((f) => f.endsWith('.json')).sort().map((f) => f.slice(0, -5));
// The instruction group of a file name: 'ddcb' for "dd cb __ 06", 'cb', 'ed', 'dd', 'fd', else 'base'.
export const groupOf = (name) => /^(dd|fd) cb/.test(name) ? name.slice(0, 2) + 'cb' : /^(cb|ed|dd|fd) /.test(name) ? name.slice(0, 2) : 'base';

// Runs the bench on some files, one process per file, `jobs` at a time. Returns per-file results and the merged signatures.
export async function runVectors(names, { jobs = 4, stall = 0, onFile = () => {} } = {}) {
  mkdirSync(OUT + 'tmp', { recursive: true });
  const files = [], sigs = new Map(), xs = [];
  let next = 0;
  const worker = async (id) => {
    while (next < names.length) {
      const name = names[next++];
      const tmp = OUT + 'tmp/job' + id + '.txt';
      writeFileSync(tmp, convert(VECTOR_DIR + name + '.json'));
      const r = await run(BENCH, ['vec', ...(stall ? ['--stall', String(stall)] : []), tmp]);
      for (const l of r.out.split('\n')) {
        if (l.startsWith('S ')) {
          const p = l.split(' ').slice(2); // the file name is replaced: the temp file's
          const f = { name, vectors: +p[0], failed: +p[1], kinds: p.slice(2).map(Number) };
          files.push(f); onFile(f);
        } else if (l.startsWith('X ')) xs.push(name + ': ' + l.slice(2).replace(/^\S+\s+/, ''));
        else if (l.startsWith('G\t')) {
          const [, key, n] = l.split('\t'); const s = sigs.get(key) ?? { n: 0, first: name }; s.n += +n; sigs.set(key, s);
        } else if (l.trim() && !l.startsWith('T ')) throw new Error('bench output not understood for ' + name + ': ' + l.slice(0, 300));
      }
      if (r.code !== 0) throw new Error('bench exit ' + r.code + ' for ' + name + ': ' + r.out.slice(-300));
    }
  };
  await Promise.all(Array.from({ length: jobs }, (_, i) => worker(i)));
  rmSync(OUT + 'tmp', { recursive: true, force: true });
  files.sort((a, b) => (a.name < b.name ? -1 : 1));
  return { files, sigs: [...sigs.entries()].map(([k, v]) => ({ key: k, n: v.n, first: v.first })).sort((a, b) => b.n - a.n), samples: xs };
}

// ZEXDOC / ZEXALL: every test of the program in its own process (zexsplit.mjs), `jobs` at a time. Returns one entry per test.
export async function runZex(comPath, { jobs = 6, only = null, onTest = () => {}, image = null } = {}) {
  // image(com, index) -> the bytes to run for that test (default: the test alone)
  const { findTable, onlyTest, readCom } = await import('./zexsplit.mjs');
  const com = readCom(comPath), { pointers } = findTable(com);
  mkdirSync(OUT + 'zex', { recursive: true });
  const bin = OUT + 'zex/bench';
  copyFileSync(BENCH, bin);                       // a rebuild of the bench must not disturb runs in progress
  const idx = (only ?? pointers.map((_, i) => i)), results = []; let next = 0;
  const worker = async () => {
    while (next < idx.length) {
      const i = idx[next++], file = OUT + 'zex/' + (comPath.split('/').pop()) + '.' + i + '.com';
      writeFileSync(file, image ? image(com, i) : onlyTest(com, i));
      const t0 = Date.now();
      const r = await run(bin, ['zex', file]);
      rmSync(file, { force: true });
      const text = r.out;
      const name = (text.match(/^(.*?)\.{3,}/m) ?? [, '?'])[1].trim();
      const sum = text.match(/^zex: (\d+) OK, (\d+) ERROR;.*finished/m);          // the bench's own last line
      const ok = !!sum && +sum[1] === 1 && +sum[2] === 0;
      const e = { index: i, name, ok, summary: sum ? sum[0] : null, error: ok ? null : (text.match(/ERROR.*/) ?? ['no finished line'])[0], seconds: (Date.now() - t0) / 1000, ticks: +(text.match(/(\d+) T-states/) ?? [, 0])[1], output: text.trim().split('\n').slice(-4).join(' | ') };
      results.push(e); onTest(e);
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  results.sort((a, b) => a.index - b.index);
  return results;
}
