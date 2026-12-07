#!/usr/bin/env node
// Do real programs behave the same on a candidate ROM pair as on stock?   docs/PROGRAM_SET.md
//   node tests/programs.mjs --home C0.rom --ex C1.rom [--ref-home R0 --ref-ex R1] [--only TEXT] [--jobs N]
//        [--log out/programs.log] [--verbose] [--fit FILE.mjs] [--shots DIR] [--record] [--observe]
//   --fit     extra hardware on the CANDIDATE only, as in tests/rom-compare.mjs
//   --shots   write the reference's screen at every check as a PNG
//   --record  write tests/programs/expected.json from the reference. Only after looking at the screens.
//   --observe also record what each program appears to use (out/programs/observed.json), on the reference
//   --cache   DIR: keep each program's results (tests/rom-compare/cache.mjs): the reference's run, and the candidate's
//             while its inputs and the command banks it was shown are the same (not with --shots or --observe).
//             Not with --record. The two controls run every time.
// Exit: 0 same; 1 differences; 2 run not valid. First: node tests/programs/fetch.mjs
"use strict";

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

// Node exits with 1 on an uncaught error, which here would mean "differences". So every such path says 2.
// (The project's modules are imported later for the same reason.)
if (isMainThread) {
  process.exitCode = 2;
  for (const event of ['uncaughtException', 'unhandledRejection']) {
    process.on(event, (error) => { console.error('programs: harness error:', error?.stack ?? error); process.exit(2); });
  }
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXPECTED = new URL('./programs/expected.json', import.meta.url);
const MOST_JOBS = 4;
// The two controls use a quick cartridge. The damage is one byte of the ROM's own picture of the letter T.
const CONTROL_PROGRAM = 'cart-toolkit';
const DAMAGE = Object.freeze({ offset: 0x3D00 + ('T'.charCodeAt(0) - 32) * 8 + 1, flip: 0xFF });
const VALUE_OPTIONS = ['home', 'ex', 'ref-home', 'ref-ex', 'only', 'log', 'jobs', 'fit', 'shots', 'cache'];
const FLAG_OPTIONS = ['verbose', 'record', 'observe'];
const USAGE = 'usage: node tests/programs.mjs --home C0.rom --ex C1.rom [--ref-home R0 --ref-ex R1] [--only TEXT] [--jobs N] [--log FILE] [--verbose] [--fit FILE] [--shots DIR] [--record] [--observe]';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].replace(/^--/, '');
    if (argv[i].startsWith('--') && FLAG_OPTIONS.includes(name)) out[name] = true;
    else if (argv[i].startsWith('--') && VALUE_OPTIONS.includes(name) && i + 1 < argv.length) out[name] = argv[++i];
    else throw new Error(`bad argument ${argv[i]}\n${USAGE}`);
  }
  if (!out.home || !out.ex) throw new Error(`--home and --ex are needed\n${USAGE}`);
  return out;
}

function readRom(path, size) {
  const bytes = new Uint8Array(readFileSync(path));
  if (bytes.length !== size) throw new Error(`${path}: ${bytes.length} bytes, must be ${size}`);
  return bytes;
}
function loadRoms(paths) {
  const refHome = readRom(paths.refHome, 0x4000), refEx = readRom(paths.refEx, 0x2000);
  return {
    ref: { home: refHome, ex: refEx, font: refHome },
    cand: { home: readRom(paths.home, 0x4000), ex: readRom(paths.ex, 0x2000), font: refHome },
  };
}

const readExpected = () => { try { return JSON.parse(readFileSync(EXPECTED, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return {}; throw error; } };

// What a worker (or the main thread, with one job) needs to run tasks.
async function createRunner(setup) {
  const { createRig } = await import('./rom-compare/rig.mjs');
  const { runProgramPair, CHANNELS } = await import('./programs/runner.mjs');
  const { PROGRAMS } = await import('./programs/manifest.mjs');
  const { SCRIPTS } = await import('./programs/scripts.mjs');
  const { pngOf } = await import('./programs/png.mjs');
  const roms = loadRoms(setup);
  const fitModule = setup.fit ? await import(pathToFileURL(setup.fit).href) : null;
  if (fitModule) roms.cand.fit = fitModule.default;
  const expected = setup.record ? null : readExpected();
  const refRig = createRig(roms.ref, { channels: CHANNELS });
  if (refRig.bootProblem) throw new Error(`the REFERENCE does not boot: ${refRig.bootProblem}`);
  const rigs = new Map();
  const rigFor = (kind) => {
    if (!rigs.has(kind)) {
      let side = roms.cand;
      if (kind === 'copy') side = { home: roms.ref.home.slice(), ex: roms.ref.ex.slice(), font: roms.ref.home };
      if (kind === 'damaged') {
        side = { home: roms.ref.home.slice(), ex: roms.ref.ex, font: roms.ref.home };
        side.home[DAMAGE.offset] ^= DAMAGE.flip;
      }
      const make = () => createRig(side, { channels: CHANNELS });
      rigs.set(kind, cache && kind === 'candidate' ? cache.booting(make) : make());
    }
    return rigs.get(kind);
  };
  let observed = null;
  const cache = setup.cache && !setup.record ? await referenceCache(setup, roms, fitModule) : null;

  // What the program appears to use: its script again, on an observed reference.
  async function observe(entry, script) {
    const compat = await import('./programs/compat.mjs');
    const { runScript } = await import('./programs/runner.mjs');
    const { loadProgram } = await import('./programs/files.mjs');
    if (!observed) {
      const made = compat.createObservedRig(roms.ref);
      observed = { ...made, base: compat.baseline(made) };
    }
    const rig = { fresh: (c) => { const session = observed.rig.fresh(c); observed.observer().start(observed.base.own); observed.observer().state.peekAt = observed.base.peekAt; return session; } };
    const run = runScript(rig, entry, script.steps, loadProgram(entry));
    const data = observed.observer().stop();
    if (run.status !== 'ok') return { problem: run.why };
    // The observer must not change what happens.
    const { screenHash } = await import('./programs/runner.mjs');
    return { facts: compat.summarise(data, observed.base), hashes: Object.fromEntries(run.checkpoints.map((o) => [o.name, screenHash(o)])) };
  }

  return {
    PROGRAMS, SCRIPTS,
    // task: { id, control?: 'copy'|'damaged' }
    async run({ id, control }) {
      const entry = PROGRAMS.find((p) => p.id === id), script = SCRIPTS[id];
      const whole = () => {
        const candidate = rigFor(control ?? 'candidate');
        if (!control && candidate.bootProblem) {
          return { id, status: 'different', depth: script.depth, why: '', check: 'power on', checks: 0, refFrames: 0, candFrames: 0, hashes: {}, rows: [],
            diffs: [{ field: 'timeout', step: 0, ref: 'boots', cand: '', detail: `candidate: ${candidate.bootProblem}` }] };
        }
        const onReference = control || !setup.shots ? null : (run) => {
          mkdirSync(setup.shots, { recursive: true });
          for (const [i, obs] of run.checkpoints.entries()) {
            writeFileSync(`${setup.shots}/${id}-${i + 1}-${obs.name}${obs.videoMode ? `-mode${obs.videoMode}` : ''}.png`, pngOf(obs));
          }
        };
        const options = { expected: expected === null ? null : expected[id] ?? {}, onReference };
        if (cache && !control) options.reference = cache.reference;
        return runProgramPair(refRig, candidate, entry, script, options);
      };
      const kept = cache && !control && !setup.shots && !setup.observe;
      const result = kept ? cache.candidate(entry, expected?.[id], whole) : whole();
      if (cache) result.stats = cache.take();
      if (setup.observe && !control && result.status !== 'invalid') {
        const seen = await observe(entry, script);
        if (seen.problem) Object.assign(result, { status: 'invalid', why: `observer: ${seen.problem}` });
        else if (Object.entries(result.hashes).some(([name, hash]) => seen.hashes[name] !== hash)) {
          Object.assign(result, { status: 'invalid', why: 'observer: the observed run showed other screens' });
        } else result.observed = seen.facts;
      }
      return result;
    },
  };
}

// With --cache: both halves of each program, kept between runs.
async function referenceCache(setup, roms, fitModule) {
  const { createStore, keyOf, reachedBy, createCandidates, countCandidate } = await import('./rom-compare/cache.mjs');
  const { loadProgram } = await import('./programs/files.mjs');
  const { runScript } = await import('./programs/runner.mjs');
  const here = (name) => fileURLToPath(new URL(name, import.meta.url));
  const common = keyOf(reachedBy(['./rom-compare/rig.mjs', './rom-compare/cache.mjs', './programs/runner.mjs', './programs/manifest.mjs', './programs/scripts.mjs', './programs.mjs'].map(here)), roms.ref.home, roms.ref.ex);
  const store = createStore(`${setup.cache}/ref-programs`);
  let stats = {};
  const count = (what, n = 1) => { stats[what] = (stats[what] ?? 0) + n; };
  const variant = `${setup.fit ? basename(setup.fit, '.mjs') : 'stock'}${process.env.VIDEO_ROM_FREE ? '-free' : ''}`;
  const candidates = createCandidates(`${setup.cache}/cand-programs-${variant}`, setup.fit, fitModule, [roms.cand.home, roms.cand.ex]);
  return {
    booting: candidates.booting,
    // expected: the recorded screens the result was judged against.
    candidate(entry, expected, whole) {
      let bytes = null;
      try { bytes = loadProgram(entry); } catch { return whole(); }       // absent: the run says so
      const out = candidates.run(entry.id, keyOf([], common, entry.id, bytes, expected), whole);
      countCandidate(count, out);
      return out.value;
    },
    take() { const out = stats; stats = {}; return out; },
    reference(rig, entry, steps, bytes) {
      const key = keyOf([], common, entry.id, bytes);
      let value = store.get(entry.id, key);
      count(value ? 'referenceKept' : 'referenceRun');
      if (value) return value;
      const start = performance.now();
      value = { ...runScript(rig, entry, steps, bytes), session: null };       // the machine itself is not kept
      count('referenceMs', performance.now() - start);
      store.put(entry.id, key, value);
      return value;
    },
  };
}

// Run tasks on `jobs` workers (or here, with one). Results come back in task order.
async function runTasks(tasks, jobs, setup, progress) {
  const results = new Array(tasks.length);
  if (jobs <= 1 || tasks.length <= 1) {
    const runner = await createRunner(setup);
    for (const [i, task] of tasks.entries()) { results[i] = await runner.run(task); progress(task, results[i]); }
    return results;
  }
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, () => new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: setup });
    let current = -1, finished = false;
    const send = () => {
      if (next >= tasks.length) { finished = true; worker.terminate().then(done); return; }
      current = next++;
      worker.postMessage(tasks[current]);
    };
    worker.on('message', (message) => {
      if (message.error) { fail(new Error(message.error)); return; }
      if (message.result) { results[current] = message.result; progress(tasks[current], message.result); }
      send();
    });
    worker.on('error', fail);
    worker.on('exit', () => { if (!finished) fail(new Error('a worker stopped early')); });
  })));
  if (results.some((r) => !r)) throw new Error('a task has no result');
  return results;
}

async function workerMain() {
  try {
    const runner = await createRunner(workerData);
    parentPort.on('message', async (task) => {
      try { parentPort.postMessage({ result: await runner.run(task) }); } catch (error) { parentPort.postMessage({ error: error.stack }); }
    });
    parentPort.postMessage({ ready: true });
  } catch (error) { parentPort.postMessage({ error: error.stack }); }
}

async function main() {
  const started = Date.now();
  let logPath = resolve(ROOT, 'out/programs.log');
  const report = { programs: [], controls: [], problems: [], selected: 0 };
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.log) logPath = resolve(args.log);
    const setup = {
      home: resolve(args.home), ex: resolve(args.ex),
      refHome: resolve(args['ref-home'] ?? `${ROOT}roms/ts2068-0.rom`), refEx: resolve(args['ref-ex'] ?? `${ROOT}roms/ts2068-1.rom`),
      fit: args.fit === undefined ? null : resolve(args.fit), shots: args.shots === undefined ? null : resolve(args.shots),
      record: !!args.record, observe: !!args.observe, cache: args.cache === undefined ? null : resolve(args.cache),
    };
    const jobs = args.jobs === undefined ? Math.min(MOST_JOBS, availableParallelism()) : Number(args.jobs);
    if (!Number.isInteger(jobs) || jobs < 1) throw new Error('--jobs must be 1 or more');
    const roms = loadRoms(setup);
    const side = (names, r) => ({ names, sha: [r.home, r.ex].map((b) => createHash('sha256').update(b).digest('hex')) });
    report.reference = side([setup.refHome, setup.refEx], roms.ref);
    report.candidate = side([setup.home, setup.ex], roms.cand);
    report.fit = setup.fit;
    const quote = (s) => (/^[\w./-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`);
    const extra = ['ref-home', 'ref-ex', 'fit'].filter((k) => args[k] !== undefined).map((k) => ` --${k} ${quote(args[k])}`).join('');
    report.repro = (id) => `node tests/programs.mjs --home ${quote(args.home)} --ex ${quote(args.ex)}${extra} --only ${id}`;

    const { PROGRAMS } = await import('./programs/manifest.mjs');
    const { SCRIPTS } = await import('./programs/scripts.mjs');
    for (const p of PROGRAMS) if (!SCRIPTS[p.id]) report.problems.push(`${p.id} is in the manifest and has no script`);
    for (const id of Object.keys(SCRIPTS)) if (!PROGRAMS.some((p) => p.id === id)) report.problems.push(`script ${id} has no manifest entry`);
    const selected = PROGRAMS.filter((p) => SCRIPTS[p.id] && (args.only === undefined || p.id.includes(args.only)));
    if (!selected.length) throw new Error(`no program id contains "${args.only ?? ''}"`);
    report.selected = selected.length;
    report.titles = Object.fromEntries(selected.map((p) => [p.id, p.title]));

    // Controls first in the list: stock against a copy must be the same, and against a damaged copy must differ.
    const tasks = [{ id: CONTROL_PROGRAM, control: 'copy' }, { id: CONTROL_PROGRAM, control: 'damaged' }, ...selected.map((p) => ({ id: p.id }))];
    const results = await runTasks(tasks, jobs, setup, (task, r) => {
      if (args.verbose) console.log(`${r.status.padEnd(9)} ${task.control ? `(control ${task.control}) ` : ''}${r.id} ${r.why}`);
    });
    if (setup.cache) {
      const totals = {};
      for (const r of results) { for (const [k, v] of Object.entries(r.stats ?? {})) totals[k] = (totals[k] ?? 0) + v; delete r.stats; }
      console.log(`cache: reference ${totals.referenceKept ?? 0} kept, ${totals.referenceRun ?? 0} run (${((totals.referenceMs ?? 0) / 1000).toFixed(1)} s of thread time)`);
      console.log((await import('./rom-compare/cache.mjs')).candidateLine(totals));
    }
    const [copy, damaged] = results;
    report.controls = [
      { name: `a copy of the reference is the same (${CONTROL_PROGRAM})`, ok: copy.status === 'same', detail: `${copy.status} ${copy.why} ${copy.diffs.map((d) => d.field)}` },
      { name: `a reference with one byte of the letter T damaged differs (${CONTROL_PROGRAM})`, ok: damaged.status === 'different', detail: `${damaged.status} ${damaged.why}` },
    ];
    report.programs = results.slice(2);

    if (setup.record) {
      if (report.programs.some((r) => r.status === 'invalid')) report.problems.push('--record: nothing was written, because a program is invalid');
      else {
        const all = readExpected();
        for (const r of report.programs) all[r.id] = r.hashes;
        writeFileSync(EXPECTED, `${JSON.stringify(all, null, 1)}\n`);
        report.problems.push('--record wrote expected.json. A recording run proves nothing; run again without --record.');
      }
    }
    if (setup.observe) {
      const out = resolve(ROOT, 'out/programs/observed.json');
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, `${JSON.stringify(Object.fromEntries(report.programs.filter((r) => r.observed).map((r) => [r.id, r.observed])), null, 1)}\n`);
      report.observedPath = out;
    }
  } catch (error) {
    report.problems.push(error.stack ?? String(error));
  }
  report.wallSeconds = (Date.now() - started) / 1000;
  const { text, exitCode } = writeText(report);
  mkdirSync(dirname(logPath), { recursive: true });
  writeFileSync(logPath, text);
  console.log(text.split('\n').filter((l) => /^(Program comparison|PROBLEM|controls:| {2}CONTROL|programs:|speed:)/.test(l)).join('\n'));
  console.log(`log: ${logPath}`);
  process.exitCode = exitCode;
}

function writeText(report) {
  const programs = report.programs, count = (status) => programs.filter((r) => r.status === status).length;
  const failed = report.controls.filter((c) => !c.ok);
  const problems = [...report.problems];
  if (!problems.length && (!report.controls.length || !programs.length)) problems.push('no controls or no programs ran');
  const exitCode = problems.length || failed.length || count('invalid') ? 2 : count('different') ? 1 : 0;
  const verdict = ['SAME: no differences in what was compared', 'DIFFERENT', 'RUN NOT VALID: it proves nothing about "same"'][exitCode];
  const out = [`Program comparison: ${verdict} (exit ${exitCode})`];
  for (const which of ['reference', 'candidate']) {
    const s = report[which];
    if (s) s.names.forEach((name, i) => out.push(`${i ? '          ' : which.padEnd(10)} ${name}  sha256 ${s.sha[i]}`));
  }
  if (report.fit) out.push(`extra hardware on the candidate: ${report.fit}`);
  for (const p of problems.slice(0, 8)) out.push(...String(p).split('\n').slice(0, 8).map((l) => `PROBLEM: ${l}`));
  out.push(`controls: ${report.controls.length - failed.length} of ${report.controls.length} passed`);
  for (const c of failed) out.push(`  CONTROL FAILED: ${c.name}: ${c.detail}`);
  out.push(`programs: ${programs.length} run of ${report.selected} selected: ${count('same')} same, ${count('different')} different, ${count('invalid')} invalid`);
  const depths = ['running', 'started', 'menu', 'title'].map((d) => `${d} ${programs.filter((r) => r.status !== 'invalid' && r.depth === d).length}`);
  out.push(`exercised (valid ones): ${depths.join(', ')}. Only "running" shows the main thing answering keys.`);
  const refFrames = programs.reduce((n, r) => n + (r.candFrames ? r.refFrames : 0), 0), candFrames = programs.reduce((n, r) => n + r.candFrames, 0);
  out.push(`speed: ${refFrames ? `candidate used ${(candFrames / refFrames).toFixed(3)} x the reference's frames` : 'not measured'}; wall time ${report.wallSeconds.toFixed(1)} s`);
  out.push('', 'EACH PROGRAM: result, id, depth, checks, reference frames');
  for (const r of programs) out.push(`  ${r.status.padEnd(9)} ${r.id.padEnd(14)} ${r.depth.padEnd(8)} ${String(r.checks).padStart(2)} ${String(r.refFrames).padStart(6)}`);
  const invalid = programs.filter((r) => r.status === 'invalid');
  if (invalid.length) {
    out.push('', 'INVALID');
    for (const r of invalid) out.push(`  ${r.id}: ${r.why.split('\n').slice(0, 3).join(' / ')}`.slice(0, 300));
  }
  const different = programs.filter((r) => r.status === 'different');
  if (different.length) {
    out.push('', 'DIFFERENCES (the first differing check of each program)');
    for (const r of different) {
      out.push(`* ${r.id} (${report.titles[r.id]}) at check "${r.check}": ${r.diffs.map((d) => d.field).join(', ')}`);
      for (const [row, ref, cand] of r.rows.slice(0, 3)) out.push(`  row ${row}: ref "${ref}" cand "${cand}"`);
      for (const d of r.diffs.slice(0, 5)) out.push(`  ${d.field}: ref ${d.ref} / cand ${d.cand}${d.detail ? ` (${d.detail.split('\n')[0]})` : ''}`.slice(0, 220));
      if (r.diffs.length > 5) out.push(`  ... ${r.diffs.length - 5} more fields`);
      out.push(`  repro: ${report.repro(r.id)}`);
    }
  }
  if (report.observedPath) out.push('', `what each program appears to use: ${report.observedPath}`);
  return { text: `${out.join('\n')}\n`, exitCode };
}

if (isMainThread) await main();
else await workerMain();
