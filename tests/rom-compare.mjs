#!/usr/bin/env node
// Is a candidate ROM pair the same as the stock ROM to a BASIC user?   docs/ROM_TESTS_DESIGN.md
//   node tests/rom-compare.mjs --home C0.rom --ex C1.rom [--ref-home R0 --ref-ex R1] [--only TEXT]
//        [--log out/rom-compare.log] [--verbose] [--jobs N] [--full-control] [--extra-mutant home:OFFSET:BYTE]
//        [--speed N]   the CANDIDATE's CPU at N times (1, 2, 4, 8; the reference stays at 1x); [--no-door] the slow door off on the candidate
//        [--fit FILE.mjs]   extra hardware on the CANDIDATE only: default export () => ({ extra: devices, attach(machine),
//        video?: (scld, sound) => more devices })
//        [--cache DIR]   keep each case's results (tests/rom-compare/cache.mjs): the reference's and the identity runs, and
//                        the candidate's while its inputs and the command banks the case was shown are the same
// Exit: 0 same; 1 differences; 2 run not valid.
"use strict";

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

// Node exits with 1 on an uncaught error, which here would mean "differences". So every such path says 2.
// (The project's modules are imported inside main() for the same reason.)
if (isMainThread) {
  process.exitCode = 2;
  for (const event of ['uncaughtException', 'unhandledRejection']) {
    process.on(event, (error) => { console.error('rom-compare: harness error:', error?.stack ?? error); process.exit(2); });
  }
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CASES = new URL('./rom-compare/cases/', import.meta.url);
const MOST_JOBS = 4, IDENTITY_SAMPLE = 8, EXTRA_MUTANT_CASE = 'control-mixed';
const VALUE_OPTIONS = ['home', 'ex', 'ref-home', 'ref-ex', 'only', 'log', 'jobs', 'extra-mutant', 'fit', 'speed', 'cache'];
const FLAG_OPTIONS = ['verbose', 'full-control', 'no-door'];
const USAGE = 'usage: node tests/rom-compare.mjs --home C0.rom --ex C1.rom [--ref-home R0 --ref-ex R1] [--only TEXT] [--log FILE] [--verbose] [--jobs N] [--full-control]';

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

// files (if given): case id -> the file it is in.
async function loadCases(files = new Map()) {
  const cases = [], seen = new Set();
  for (const file of readdirSync(CASES).filter((f) => f.endsWith('.mjs')).sort()) {
    let list;
    try { list = (await import(new URL(file, CASES).href)).default; } catch (error) { throw new Error(`cases/${file} does not load: ${error.message}`); }
    if (!Array.isArray(list)) throw new Error(`cases/${file}: the default export must be a list of cases`);
    const prefix = file.replace(/\.mjs$/, '') + '-';
    for (const c of list) {
      if (typeof c?.id !== 'string' || !c.id.startsWith(prefix)) throw new Error(`cases/${file}: id ${JSON.stringify(c?.id)} must start with "${prefix}"`);
      if (seen.has(c.id)) throw new Error(`cases/${file}: id ${c.id} is used twice`);
      seen.add(c.id);
      files.set(c.id, fileURLToPath(new URL(file, CASES)));
      cases.push(c);
    }
  }
  return cases;
}

// What a worker (or the main thread, with one job) needs to run tasks.
async function createRunner(paths) {
  const rig = await import('./rom-compare/rig.mjs');
  const { copyOf } = await import('./rom-compare/controls.mjs');
  const allow = (await import('./rom-compare/allow.mjs')).default;
  const channels = await rig.loadChannels();
  const caseFiles = new Map();
  const roms = loadRoms(paths), cases = await loadCases(caseFiles);
  roms.cand.speed = paths.speed; roms.cand.slowDoor = !paths.noDoor;
  const fitModule = paths.fit ? await import(pathToFileURL(paths.fit).href) : null;
  if (fitModule) roms.cand.fit = fitModule.default;
  const refRig = rig.createRig(roms.ref, { channels });
  if (refRig.bootProblem) throw new Error(`the REFERENCE does not boot: ${refRig.bootProblem}`);
  let candRig = null, twinRig = null;
  const cache = paths.cache ? await referenceCache(paths, roms, cases, caseFiles, rig, fitModule) : null;
  const reference = cache?.reference ?? rig.judgeReference;
  const tapeBlocks = rig.tapeSource(refRig, cases, reference);
  return {
    rig, refRig, channels, cases, allow, roms,
    candidate: () => {
      const make = () => rig.createRig(roms.cand, { channels });
      return (candRig ??= cache ? cache.booting(make) : make());
    },
    // task: { id, identity?: delay }
    run({ id, identity }) {
      const c = cases.find((x) => x.id === id);
      const counted = (result) => (cache ? Object.assign(result, { stats: cache.take() }) : result);
      if (identity === undefined) {
        const pair = () => rig.runPair(refRig, this.candidate(), c, { allow, tapeBlocks, reference });
        return counted(cache ? cache.candidate(c, pair) : pair());
      }
      const run = () => {
        twinRig ??= rig.createRig(copyOf(roms.ref), { channels });
        return rig.runPair(refRig, twinRig, c, { delay: identity, tapeBlocks, reference });
      };
      return counted(cache ? cache.identity(c, identity, run) : run());
    },
  };
}

function cacheLine(t) {
  const n = (k) => t[k] ?? 0;
  return `cache: reference ${n('referenceKept')} kept, ${n('referenceRun')} run (${(n('referenceMs') / 1000).toFixed(1)} s of thread time); identity ${n('identityKept')} kept, ${n('identityRun')} run`;
}

// With --cache: both halves of each case, and the identity runs (which are reference only), kept between runs.
async function referenceCache(paths, roms, cases, caseFiles, rig, fitModule) {
  const { createStore, keyOf, reachedBy, createCandidates, countCandidate } = await import('./rom-compare/cache.mjs');
  const here = (name) => fileURLToPath(new URL(`./rom-compare/${name}`, import.meta.url));
  const common = keyOf(reachedBy([here('rig.mjs'), here('channels.mjs'), here('allow.mjs'), here('cache.mjs'), here('controls.mjs'), fileURLToPath(import.meta.url)]), roms.ref.home, roms.ref.ex);
  const store = createStore(`${paths.cache}/ref-compare`);
  const keys = new Map(), fileKeys = new Map();
  const fileKey = (file) => { if (!fileKeys.has(file)) fileKeys.set(file, keyOf(reachedBy([file]))); return fileKeys.get(file); };
  // A case that loads what another case saved depends on that case too.
  const keyFor = (c) => {
    if (!keys.has(c.id)) {
      const sources = (c.steps ?? []).map((s) => s.tape?.fromSave).filter(Boolean);
      keys.set(c.id, keyOf([], common, [c.id, ...sources].map((id) => (caseFiles.has(id) ? fileKey(caseFiles.get(id)) : null))));
    }
    return keys.get(c.id);
  };
  const kept = (name, key, run) => {
    let value = store.get(name, key);
    if (value !== undefined) return { value, hit: true };
    value = run();
    store.put(name, key, value);
    return { value, hit: false };
  };
  // What was reused and what was run, and the time the runs took, since the last take(). Not part of the log.
  let stats = {};
  const count = (what, n = 1) => { stats[what] = (stats[what] ?? 0) + n; };
  const variant = `${paths.fit ? basename(paths.fit, '.mjs') : 'stock'}${process.env.VIDEO_ROM_FREE ? '-free' : ''}`;
  const candidates = createCandidates(`${paths.cache}/cand-compare-${variant}`, paths.fit, fitModule, [roms.cand.home, roms.cand.ex, paths.speed, paths.noDoor]);
  return {
    booting: candidates.booting,
    candidate(c, pair) {
      const out = candidates.run(c.id, keyFor(c), pair);
      countCandidate(count, out);
      return out.value;
    },
    take() { const out = stats; stats = {}; return out; },
    keyFor,
    reference(refRig, c, options) {
      // Only the plain run of a case of the case files is kept (the controls run every time).
      if (options.delay || !cases.includes(c)) return rig.judgeReference(refRig, c, options);
      const { value, hit } = kept(c.id, keyFor(c), () => {
        const start = performance.now();
        const out = rig.judgeReference(refRig, c, options);
        count('referenceMs', performance.now() - start);
        return out;
      });
      count(hit ? 'referenceKept' : 'referenceRun');
      return value;
    },
    identity(c, delay, run) {
      const { value, hit } = kept(`${c.id}.identity`, keyOf([], keyFor(c), delay), run);
      count(hit ? 'identityKept' : 'identityRun');
      return value;
    },
  };
}

// Run tasks on `jobs` workers (or here, with one). Results come back in task order.
async function runTasks(tasks, jobs, paths, local, progress) {
  const results = new Array(tasks.length);
  if (jobs <= 1 || tasks.length <= 1) {
    tasks.forEach((task, i) => { results[i] = local.run(task); progress(task, results[i]); });
    return results;
  }
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, () => new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: paths });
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
    parentPort.on('message', (task) => {
      try { parentPort.postMessage({ result: runner.run(task) }); } catch (error) { parentPort.postMessage({ error: error.stack }); }
    });
    parentPort.postMessage({ ready: true });
  } catch (error) { parentPort.postMessage({ error: error.stack }); }
}

function parseMutant(text) {
  const [rom, offset, byte] = text.split(':');
  const m = { name: `extra ${text}`, rom, offset: Number(offset), set: Number(byte), caughtBy: EXTRA_MUTANT_CASE };
  if (!['home', 'ex'].includes(rom) || !Number.isInteger(m.offset) || m.offset < 0 || m.offset >= (rom === 'home' ? 0x4000 : 0x2000)
    || !Number.isInteger(m.set) || m.set < 0 || m.set > 255) throw new Error('--extra-mutant is home|ex:OFFSET:BYTE');
  return m;
}

async function main() {
  const started = Date.now();
  let logPath = resolve(ROOT, 'out/rom-compare.log');
  const results = { cases: [], controls: [] };
  let log = null;
  try {
    log = await import('./rom-compare/log.mjs');
    const args = parseArgs(process.argv.slice(2));
    if (args.log) logPath = resolve(args.log);
    const paths = {
      home: resolve(args.home), ex: resolve(args.ex),
      refHome: resolve(args['ref-home'] ?? `${ROOT}roms/ts2068-0.rom`), refEx: resolve(args['ref-ex'] ?? `${ROOT}roms/ts2068-1.rom`),
      fit: args.fit === undefined ? null : resolve(args.fit),
      speed: args.speed === undefined ? 1 : Number(args.speed), noDoor: args['no-door'] === true,
      cache: args.cache === undefined ? null : resolve(args.cache),
    };
    if (![1, 2, 4, 8].includes(paths.speed)) throw new Error('--speed is 1, 2, 4 or 8');
    const jobs = args.jobs === undefined ? Math.min(MOST_JOBS, availableParallelism()) : Number(args.jobs);
    if (!Number.isInteger(jobs) || jobs < 1) throw new Error('--jobs must be 1 or more');
    const extraMutants = args['extra-mutant'] ? [parseMutant(args['extra-mutant'])] : [];

    const roms = loadRoms(paths);
    const side = (names, r) => ({ names, sha: [r.home, r.ex].map((b) => createHash('sha256').update(b).digest('hex')) });
    results.reference = side([paths.refHome, paths.refEx], roms.ref);
    results.candidate = side([paths.home, paths.ex], roms.cand);
    const quote = (s) => (/^[\w./-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`);
    const refArgs = args['ref-home'] || args['ref-ex'] ? ` --ref-home ${quote(paths.refHome)} --ref-ex ${quote(paths.refEx)}` : '';
    const fitArgs = args.fit === undefined ? '' : ` --fit ${quote(args.fit)}`;
    results.repro = (id) => `node tests/rom-compare.mjs --home ${quote(args.home)} --ex ${quote(args.ex)}${refArgs}${fitArgs}${paths.speed === 1 ? '' : ` --speed ${paths.speed}`}${paths.noDoor ? ' --no-door' : ''} --only ${id === 'boot' ? 'boot' : quote(id)}`;

    const runner = await createRunner(paths);
    results.channels = runner.channels.supported;
    const totals = {};
    const add = (list) => { for (const r of list) { for (const [k, v] of Object.entries(r.stats ?? {})) totals[k] = (totals[k] ?? 0) + v; delete r.stats; } };
    results.allowProblems = runner.allow
      .filter((a) => ![a.case, a.field, a.reason].every((v) => typeof v === 'string' && v.trim() !== ''))
      .map((a) => `allow.mjs: an entry lacks a case, field or reason: ${JSON.stringify(a)}`);

    const selected = args.only === undefined ? runner.cases : runner.cases.filter((c) => c.id.includes(args.only));
    const bootOnly = args.only === 'boot';
    if (!selected.length && !bootOnly) throw new Error(`no case id contains "${args.only ?? ''}"`);
    results.selected = selected.length;
    const progress = (task, r) => { if (args.verbose) console.log(`${r.status.padEnd(9)} ${task.identity === undefined ? '' : '(copy) '}${r.id} ${r.why}`); };

    // Controls. The identity subset comes from all case files, whatever --only says.
    const every = args['full-control'] ? 1 : Math.max(1, Math.floor(runner.cases.length / IDENTITY_SAMPLE));
    const identityTasks = runner.cases.filter((_, i) => i % every === 0).map((c, i) => ({ id: c.id, identity: 1 + (i % 7) }));
    const identity = await runTasks(identityTasks, jobs, paths, runner, progress);
    add(identity);
    const { runControls } = await import('./rom-compare/controls.mjs');
    results.controls = runControls({ refRig: runner.refRig, channels: runner.channels, identity, extraMutants });
    if (args.verbose) for (const c of results.controls) console.log(`${c.ok ? 'PASS' : 'FAIL'}  control: ${c.name}  ${c.detail}`);

    const candidate = runner.candidate();
    results.cases.push(runner.rig.bootPair(runner.refRig, candidate, runner.allow));
    if (candidate.bootProblem) results.bootStopped = true;
    else if (!bootOnly) {
      const ran = await runTasks(selected.map((c) => ({ id: c.id })), jobs, paths, runner, progress);
      add(ran);
      results.cases.push(...ran);
    }
    if (paths.cache) console.log(`${cacheLine(totals)}\n${(await import('./rom-compare/cache.mjs')).candidateLine(totals)}`);
    if (bootOnly) results.cases[0].bootOnly = true;
    const ran = new Set(results.cases.map((r) => r.id));
    const used = new Set(results.cases.flatMap((r) => r.allowed.map((a) => `${a.case}\n${a.field}`)));
    results.staleAllow = runner.allow.filter((a) => (ran.has(a.case) || args.only === undefined) && !used.has(`${a.case}\n${a.field}`));
  } catch (error) {
    results.fatal = error.stack ?? String(error);
  }
  results.wallSeconds = (Date.now() - started) / 1000;
  if (!log) { console.error(results.fatal); process.exit(2); }
  const { text, exitCode } = log.writeLog(results);
  mkdirSync(dirname(logPath), { recursive: true });
  writeFileSync(logPath, text);
  console.log(text.split('\n').filter((l) => /^(ROM comparison|PROBLEM|controls:| {2}CONTROL|cases:|allowed differences|speed:|THE CANDIDATE)/.test(l)).join('\n'));
  console.log(`log: ${logPath}`);
  process.exitCode = exitCode;
}

if (isMainThread) await main();
else await workerMain();
