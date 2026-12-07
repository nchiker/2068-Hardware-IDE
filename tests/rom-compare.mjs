#!/usr/bin/env node
// Is a candidate ROM pair the same as the stock ROM to a BASIC user?   docs/ROM_TESTS_DESIGN.md
//   node tests/rom-compare.mjs --home C0.rom --ex C1.rom [--ref-home R0 --ref-ex R1] [--only TEXT]
//        [--log out/rom-compare.log] [--verbose] [--jobs N] [--full-control] [--extra-mutant home:OFFSET:BYTE]
//        [--speed N]   the CANDIDATE's CPU at N times (1, 2, 4, 8; the reference stays at 1x); [--no-door] the slow door off on the candidate
//        [--fit FILE.mjs]   extra hardware on the CANDIDATE only: default export () => ({ extra: devices, attach(machine),
//        video?: (scld, sound) => more devices })
// Exit: 0 same; 1 differences; 2 run not valid.
"use strict";

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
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
const VALUE_OPTIONS = ['home', 'ex', 'ref-home', 'ref-ex', 'only', 'log', 'jobs', 'extra-mutant', 'fit', 'speed'];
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

async function loadCases() {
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
  const roms = loadRoms(paths), cases = await loadCases();
  roms.cand.speed = paths.speed; roms.cand.slowDoor = !paths.noDoor;
  if (paths.fit) roms.cand.fit = (await import(pathToFileURL(paths.fit).href)).default;
  const refRig = rig.createRig(roms.ref, { channels });
  if (refRig.bootProblem) throw new Error(`the REFERENCE does not boot: ${refRig.bootProblem}`);
  let candRig = null, twinRig = null;
  const tapeBlocks = rig.tapeSource(refRig, cases);
  return {
    rig, refRig, channels, cases, allow, roms,
    candidate: () => (candRig ??= rig.createRig(roms.cand, { channels })),
    // task: { id, identity?: delay }
    run({ id, identity }) {
      const c = cases.find((x) => x.id === id);
      if (identity === undefined) return rig.runPair(refRig, this.candidate(), c, { allow, tapeBlocks });
      twinRig ??= rig.createRig(copyOf(roms.ref), { channels });
      return rig.runPair(refRig, twinRig, c, { delay: identity, tapeBlocks });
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
    const { runControls } = await import('./rom-compare/controls.mjs');
    results.controls = runControls({ refRig: runner.refRig, channels: runner.channels, identity, extraMutants });
    if (args.verbose) for (const c of results.controls) console.log(`${c.ok ? 'PASS' : 'FAIL'}  control: ${c.name}  ${c.detail}`);

    const candidate = runner.candidate();
    results.cases.push(runner.rig.bootPair(runner.refRig, candidate, runner.allow));
    if (candidate.bootProblem) results.bootStopped = true;
    else if (!bootOnly) results.cases.push(...await runTasks(selected.map((c) => ({ id: c.id })), jobs, paths, runner, progress));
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
