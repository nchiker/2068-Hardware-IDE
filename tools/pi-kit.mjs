// The Pi 400 trial kit (docs/STEP_L_PLAN.md): put the committed lab on the Pi's card, check it, and put the old one back.
// Runs on this computer; the card work is tools/pi-card.sh, sent over ssh. Node only, no packages. NOT tried on a Pi 400.
//
//   node tools/pi-kit.mjs check            reads only
//   node tools/pi-kit.mjs copy             the committed lab onto the card, verified, then the Pi restarts
//   node tools/pi-kit.mjs back [--orig]    the previous copy (--orig: the one found before the first copy), then restart
//   node tools/pi-kit.mjs demos [id...]    speed page, idle, each demo measured; report; the Pi restarts (debugging off)
//   node tools/pi-kit.mjs show ID          start one demo on the Pi's screen and leave it there (debugging stays on)
//   node tools/pi-kit.mjs off              the Pi restarts: debugging off, checked
//   node tools/pi-kit.mjs net on|off       whether the 2068 may use the network (docs/NETWORK.md), then the Pi restarts
//   node tools/pi-kit.mjs machine [FILE|off]  the setup the Pi powers on as: a file from the lab's "Save machine" (no FILE:
//                                          the newest one in ~/Downloads; off: the stock 2068), then the Pi restarts
//     --seconds N (per demo, default 60)
//     --pi user@host (or one line in inbox/pi-host)   --key FILE   --local (a try-out folder on this computer)
"use strict";
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFromText, configToText } from '../core/config.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CARD_SCRIPT = join(ROOT, 'tools/pi-card.sh');
// What goes on the card, from the committed files only.
const INCLUDE = ['index.html', 'app', 'core', 'roms', 'demos', 'manual', 'pi', 'tools/pi-bridge.py', 'tools/pi_net.py', 'LICENSE', 'CREDITS.md'];
const NAME = '2068-Hardware-IDE';
const SSH_OPTIONS = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'StrictHostKeyChecking=accept-new',
  '-o', 'ServerAliveInterval=5', '-o', 'ServerAliveCountMax=3'];
const SSH_LOST = 255;
const REBOOT_SECONDS = Number(process.env.TS2068_WAIT_S ?? 180);        // TS2068_*: for trying the kit (tests/pi-trial.mjs)
const PAGE_SECONDS = Number(process.env.TS2068_WAIT_S ?? 120);
const POLL_MS = Number(process.env.TS2068_POLL_MS ?? 5000);
// Time limits (s) for the card verbs that only read, and for asking for the restart.
const limit = (seconds) => Number(process.env.TS2068_READ_S ?? seconds);
const READ_SECONDS = { check: limit(120), state: limit(30), verify: limit(60), labwc: limit(30), reboot: limit(30) };
const REACH_SECONDS = limit(30);
READ_SECONDS['debug-on'] = Number(process.env.TS2068_DEBUG_LIMIT ?? 180);   // not a card write: a restart ends it
const REPO = process.env.TS2068_REPO ?? ROOT;
const USAGE = `Pi 400 trial kit:  node tools/pi-kit.mjs check | copy | back [--orig] | demos [id...] | show ID | off | net on|off | machine [FILE|off]
  --pi user@host   --key FILE   --seconds N   --local`;

class Stop extends Error {}
const stop = (message) => { throw new Stop(message); };
const say = (line) => console.log(line);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const quote = (word) => `'${String(word).replaceAll("'", `'\\''`)}'`;

function readArguments(words) {
  const options = { command: null, pi: null, key: join(homedir(), '.ssh/ts2068_pi_ed25519'), local: false, orig: false, ids: [], seconds: null };
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word === '--local') options.local = true;
    else if (word === '--orig') options.orig = true;
    else if ((word === '--pi' || word === '--key') && words[i + 1] !== undefined) options[word.slice(2)] = words[++i];
    else if (word === '--seconds' && /^[1-9]\d*$/.test(words[i + 1] ?? '')) options.seconds = Number(words[++i]);
    else if (!word.startsWith('-') && options.command === null) options.command = word;
    else if (!word.startsWith('-') && ['demos', 'show', 'net', 'machine'].includes(options.command)) options.ids.push(word);
    else stop(`I do not know "${word}". Nothing was done.\n${USAGE}`);
  }
  if (!['check', 'copy', 'back', 'off', 'demos', 'show', 'net', 'machine'].includes(options.command)) stop(USAGE);
  if (options.command === 'machine' && options.ids.length > 1) stop(`one machine file at most. Nothing was done.\n${USAGE}`);
  if (options.command === 'net' && !(options.ids.length === 1 && ['on', 'off'].includes(options.ids[0]))) stop(`say "net on" or "net off". Nothing was done.\n${USAGE}`);
  if (options.seconds !== null && options.command !== 'demos') stop('--seconds goes with "demos" only. Nothing was done.');
  options.seconds ??= 60;
  if (options.orig && options.command !== 'back') stop(`--orig goes with "back" only. Nothing was done.`);
  if (options.local && options.pi) stop('--local does not use --pi. Nothing was done.');
  return options;
}

// Run a program; give back its exit code and what it printed. `seconds`: a time limit (only for calls that change
// nothing on the card: a connection that hangs while the Pi shuts down must not hang the kit).
const TIMED_OUT = 124;
function run(program, args, { input, env, seconds = 0 } = {}) {
  return new Promise((resolve) => {
    let over = false;
    const done = (result) => { if (!over) { over = true; clearTimeout(timer); resolve(result); } };
    const child = spawn(program, args, { env: { ...process.env, ...env } });
    const out = [], err = [];
    // On time: kill it and answer at once (something it started may still hold its output open).
    const timer = seconds ? setTimeout(() => {
      child.kill('SIGKILL');
      done({ code: TIMED_OUT, out: Buffer.concat(out), err: `${Buffer.concat(err)}no answer in ${seconds} s` });
    }, seconds * 1000) : null;
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.stdin.on('error', () => {});                  // the other side stopped reading: its exit code says why
    child.on('error', (e) => done({ code: 127, out: Buffer.alloc(0), err: `${program}: ${e.message}` }));
    child.on('close', (code) => done({ code: code ?? 1, out: Buffer.concat(out), err: Buffer.concat(err).toString() }));
    child.stdin.end(input);
  });
}

// ---- where the card is: the Pi over ssh, or a folder on this computer ----

function piTarget(options) {
  const file = join(ROOT, 'inbox/pi-host');
  const pi = options.pi ?? (existsSync(file) ? readFileSync(file, 'utf8').trim() : '');
  if (!pi) stop('say where the Pi is: --pi user@host');
  if (pi.startsWith('-') || /\s/.test(pi)) stop(`"${pi}" is not a user@host. Nothing was done.`);
  if (!existsSync(options.key)) stop(`the key file ${options.key} is not there. Nothing was done.`);
  const ssh = process.env.TS2068_SSH ?? 'ssh';
  const send = (command, input, seconds) => run(ssh, ['-i', options.key, ...SSH_OPTIONS, '--', pi, command], { input, seconds });
  const script = readFileSync(CARD_SCRIPT, 'utf8');
  return {
    local: false,
    // As the ssh user, not root: reading only.
    user: async (command) => { const r = await send(command, undefined, REACH_SECONDS); return r.out.toString() || r.err; },
    // From a port on this computer only to the Pi's own debugging port.
    tunnel(port) {
      const child = spawn(ssh, ['-i', options.key, ...SSH_OPTIONS, '-N', '-o', 'ExitOnForwardFailure=yes', '-L', `127.0.0.1:${port}:127.0.0.1:9222`, '--', pi], { stdio: ['ignore', 'ignore', 'pipe'] });
      let said = '', ended = false;
      child.stderr.on('data', (d) => { said += d; });
      child.on('error', (e) => { said += e.message; ended = true; });
      child.on('exit', () => { ended = true; });
      const close = () => child.kill('SIGTERM');
      process.on('exit', close);
      return { close, ended: () => ended, said: () => said.trim() };
    },
    // The verbs that write (receive, swap, back, orig) have no time limit: cutting them off would not stop the Pi.
    card: (verb, args = [], input) => send(`sudo -n sh -c ${[script, 'pi-card', verb, ...args].map(quote).join(' ')}`, input, READ_SECONDS[verb] ?? 0),
    async reach() {
      const there = await send('true', undefined, REACH_SECONDS);
      if (there.code !== 0) {
        if (/IDENTIFICATION HAS CHANGED|Host key verification failed/i.test(there.err)) stop(`the Pi's identity key has changed since this computer last saw it. Nothing was done.\n${there.err}`);
        if (/Permission denied/i.test(there.err)) stop('the Pi answered but did not accept the key. Nothing was done.');
        stop(`Pi not reachable: is it on, and on the same network?\n${there.err.trim()}`);
      }
      const sudo = await send('sudo -n true', undefined, REACH_SECONDS);
      if (sudo.code !== 0) stop(`sudo on the Pi asks for a password (the kit never types one). Nothing was done.\n${sudo.err.trim()}`);
    },
  };
}

// --local: a folder standing for the card, with a made-up old copy in it. The card script runs here under dash.
function localTarget() {
  const base = process.env.TS2068_LOCAL_BASE ?? join(ROOT, 'out/pi-local/card');
  if (!existsSync(base)) {
    mkdirSync(join(base, NAME, 'pi/labwc'), { recursive: true });
    writeFileSync(join(base, NAME, 'index.html'), '<!doctype html>made-up old copy\n');
    writeFileSync(join(base, NAME, 'pi/labwc/autostart'), '# made-up old autostart\n');
  }
  say(`--local: this computer, not a Pi 400. The "card" is ${base}`);
  const script = readFileSync(CARD_SCRIPT, 'utf8');
  const env = { TS2068_LOCAL: '1', TS2068_BASE: base, TS2068_FLAG: join(base, 'no-flag') };
  const user = async (command) => (await run('dash', ['-c', command])).out.toString();
  return { local: true, user, card: (verb, args = [], input) => run('dash', ['-c', script, 'pi-card', verb, ...args], { input, env }), async reach() {} };
}

// A card verb whose words are shown to the user, and which must work.
async function cardDo(target, verb, args, input) {
  const result = await target.card(verb, args, input);
  if (result.out.length) process.stdout.write(result.out);
  if (result.code === SSH_LOST && !target.local) stop(`the connection to the Pi was lost during "${verb}".\nWait a minute, then run: node tools/pi-kit.mjs check\n${result.err.trim()}`);
  if (result.code !== 0) stop(result.err.trim() || `"${verb}" did not work (see the lines above).`);
  if (result.err.trim()) say(result.err.trim());
}

async function readState(target) {
  const result = await target.card('state');
  if (result.code !== 0) return null;
  return Object.fromEntries(result.out.toString().trim().split('\n').map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
}

// ---- the new copy, built from the committed files ----

const git = (...args) => execFileSync('git', ['-C', REPO, ...args], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

// The card is FAT: no links, names ignore case, some characters are not allowed.
function checkNamesForFat(entries) {
  const seen = new Map();
  for (const { mode, path } of entries) {
    if (mode !== '100644' && mode !== '100755') stop(`cannot copy: ${path} is a link or not an ordinary file (the card is FAT). Nothing was done.`);
    if (/[<>:"\\|?*\x00-\x1f]/.test(path) || path.split('/').some((part) => /[. ]$/.test(part))) stop(`cannot copy: the card (FAT) does not allow the name "${path}". Nothing was done.`);
    const parts = path.split('/');
    for (let n = 1; n <= parts.length; n++) {
      const name = parts.slice(0, n).join('/'), lower = name.toLowerCase();
      if (seen.has(lower) && seen.get(lower) !== name) stop(`cannot copy: "${name}" and "${seen.get(lower)}" differ only in capitals (the card is FAT). Nothing was done.`);
      seen.set(lower, name);
    }
  }
}

// Stage HEAD's files in `folder`, with VERSION and MANIFEST.sha256. The tar has the manifest first.
async function stageCopy(folder) {
  const entries = git('ls-tree', '-r', '-z', 'HEAD', '--', ...INCLUDE).toString().split('\0').filter(Boolean)
    .map((line) => ({ mode: line.slice(0, 6), path: line.slice(line.indexOf('\t') + 1) }));
  checkNamesForFat(entries);
  const archive = git('archive', '--format=tar', 'HEAD', '--', ...INCLUDE);
  const unpacked = await run('tar', ['-xf', '-', '-C', folder], { input: archive });
  if (unpacked.code !== 0) stop(`could not make the copy on this computer: ${unpacked.err}`);
  const version = git('log', '-1', '--abbrev=12', '--format=%h %cs').toString().trim();
  writeFileSync(join(folder, 'VERSION'), `${version}\n`);
  const files = ['VERSION', ...entries.map((e) => e.path)];
  const manifest = files.map((path) => `${createHash('sha256').update(readFileSync(join(folder, path))).digest('hex')}  ${path}\n`).join('');
  writeFileSync(join(folder, 'MANIFEST.sha256'), manifest);
  const tar = await run('tar', ['-cf', '-', '-C', folder, 'MANIFEST.sha256', 'VERSION', ...INCLUDE]);
  if (tar.code !== 0) stop(`could not make the copy on this computer: ${tar.err}`);
  return {
    version,
    tar: tar.out,
    manifestSha: createHash('sha256').update(manifest).digest('hex'),
    kilobytes: files.reduce((sum, path) => sum + Math.ceil(statSync(join(folder, path)).size / 4096) * 4, 0),
    dirty: git('status', '--porcelain').toString().trim() !== '',
  };
}

async function withStagedCopy(work) {
  const folder = mkdtempSync(join(tmpdir(), 'pi-kit-'));
  try {
    const staged = await stageCopy(folder);
    if (staged.dirty) say(`Warning: there are changes not committed. Only commit ${staged.version} is copied.`);
    return await work(staged, folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

// ---- restarting ----

// Restart the Pi and wait until it is a new start and the page is served from the card again.
// `since`: the state read before something that may already have restarted the Pi (a failed debugging start).
async function reboot(target, advice, since = null) {
  if (target.local) { await cardDo(target, 'reboot', []); return readState(target); }
  const before = since ?? await readState(target);
  if (!before) stop('could not read the Pi before restarting it. Unplug the Pi and plug it in again.');
  say('Restarting the Pi (up to a few minutes)...');
  const asked = await target.card('reboot');
  if (!since && asked.code !== 0 && asked.code !== SSH_LOST && asked.code !== TIMED_OUT) stop(`the Pi would not restart. Unplug it and plug it in again.\n${asked.err.trim()}`);
  let state = null;
  for (const end = Date.now() + REBOOT_SECONDS * 1000; Date.now() < end; ) {
    await sleep(POLL_MS);
    const now = await readState(target);
    if (now && now.boot !== before.boot) { state = now; break; }
  }
  if (!state) stop('the Pi has not come back. Look at its screen. Unplug it and plug it in again, then run: node tools/pi-kit.mjs check');
  for (const end = Date.now() + PAGE_SECONDS * 1000; state.served !== 'yes' && Date.now() < end; ) {
    await sleep(POLL_MS);
    state = (await readState(target)) ?? state;
  }
  if (state.served !== 'yes') stop(`the Pi restarted, but the 2068's page did not come back. ${advice}`);
  say('The Pi restarted and its page server answers. Look at the monitor: the kit cannot see it.');
  return state;
}

// ---- the commands ----

async function check(target) {
  await withStagedCopy(async (staged, folder) => {
    await target.reach();
    await cardDo(target, 'check', [staged.kilobytes]);
    const card = await target.card('labwc');
    if (card.code !== 0) { say(`could not read the card's kiosk settings (pi/labwc): ${card.err.trim()}`); return; }
    const theirs = mkdtempSync(join(tmpdir(), 'pi-kit-card-'));
    try {
      await run('tar', ['-xf', '-', '-C', theirs], { input: card.out });
      const difference = await run('diff', ['-ruN', join(theirs, 'pi/labwc'), join(folder, 'pi/labwc')]);
      if (difference.code === 0) say('kiosk settings (pi/labwc): the same as the new copy');
      else say(`kiosk settings (pi/labwc): "copy" would change them (- on the card, + new):\n${difference.out.toString().replaceAll(`${theirs}/`, 'card:').replaceAll(`${folder}/`, 'new:')}`);
    } finally {
      rmSync(theirs, { recursive: true, force: true });
    }
  });
}

async function copy(target) {
  await withStagedCopy(async (staged) => {
    await target.reach();
    await cardDo(target, 'check', [staged.kilobytes]);
    const before = await readState(target);
    if (!before) stop('could not read the card. Nothing was changed.');
    // Copying the same build again would push the previous one out of .old.
    if (before.version === staged.version && (await target.card('verify')).code === 0) {
      say(`${staged.version} is already on the card and checks out. Nothing copied, so the previous copy is kept.`);
    } else {
      say(`Copying ${staged.version} to the card...`);
      await cardDo(target, 'receive', [staged.manifestSha], staged.tar);
      await cardDo(target, 'swap', []);
    }
    const state = await reboot(target, 'To put the previous copy back: node tools/pi-kit.mjs back');
    if (!state) stop('could not read the card afterwards. Run: node tools/pi-kit.mjs check');
    if (state.version !== staged.version) stop(`the card says "${state.version}", not ${staged.version}. Run: node tools/pi-kit.mjs check`);
    say(`Done. On the card: ${state.version}. Kept as previous: ${state.old}. Free: ${Math.floor(Number(state.free) / 1024)} MB.`);
  });
}

async function back(target, orig) {
  await target.reach();
  await cardDo(target, orig ? 'orig' : 'back', []);
  const state = await reboot(target, orig ? 'To return: node tools/pi-kit.mjs back' : 'Try: node tools/pi-kit.mjs back --orig');
  say(`Done. On the card: ${state?.version ?? 'unknown'}. Kept as previous: ${state?.old ?? 'unknown'}.`);
}

async function off(target) {
  await target.reach();
  const state = await reboot(target, 'Run: node tools/pi-kit.mjs check');
  if (target.local) return;
  if (state.flag !== 'no' || state.port !== 'no') stop('debugging is still ON after the restart. Unplug the Pi and plug it in again, then run: node tools/pi-kit.mjs check');
  say('Debugging is off.');
}

// The switch is a file on the card, beside the lab's folder, so a new copy leaves it as it is.
async function net(target, wanted) {
  await target.reach();
  await cardDo(target, `net-${wanted}`, []);
  const state = await reboot(target, 'Run: node tools/pi-kit.mjs check');
  const word = wanted === 'on' ? 'yes' : 'no';
  if (state && state.net !== word) stop('the setting did not stay. Run: node tools/pi-kit.mjs check');
  if (state && state.answers !== 'skipped' && state.answers !== word) {          // what the bridge that is running says
    stop(`the setting is on the card, but the 2068's page server ${state.answers === 'unknown' ? 'does not answer about it' : `says the network is ${wanted === 'on' ? 'off' : 'still on'}`}. Run: node tools/pi-kit.mjs check`);
  }
  say(wanted === 'on' ? 'Done. The network is ON: programs on the 2068 can use it.' : 'Done. The network is off.');
}

// The newest machine file the lab's "Save machine" has put in the downloads folder.
function newestMachineFile() {
  const folder = process.env.TS2068_DOWNLOADS ?? join(homedir(), 'Downloads');
  const found = (existsSync(folder) ? readdirSync(folder) : []).filter((name) => name.endsWith('.ts2068.json'))
    .map((name) => join(folder, name)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (!found.length) stop(`no machine file in ${folder}. In the lab press "Save machine", or name a file. Nothing was done.`);
  return found[0];
}

// Like the network switch, the file is beside the lab's folder, so a new copy leaves it as it is.
async function machineCommand(target, wanted) {
  let text = null;
  if (wanted !== 'off') {
    const file = wanted ?? newestMachineFile();
    if (!existsSync(file)) stop(`there is no file ${file}. Nothing was done.`);
    const { config, error } = configFromText(readFileSync(file, 'utf8'));
    if (error) stop(`${file}: ${error}. Nothing was done.`);
    if (config.roms.home || config.roms.exrom) stop(`${file} uses your own ROM files, which the card does not have. Nothing was done.`);
    say(`${config.name} (${file})`);
    text = configToText(config);
  }
  await target.reach();
  await cardDo(target, text === null ? 'machine-off' : 'machine-set', [], text ?? undefined);
  await reboot(target, 'Run: node tools/pi-kit.mjs machine off');
  say(text === null ? 'Done. The Pi powers on as the stock 2068.' : 'Done. The Pi powers on as this machine.');
}

// demos and show live in their own file, loaded only for them: a fault there cannot stop the commands above.
async function demoCommand(target, options) {
  let interrupted = 0;
  const onSignal = () => {
    if (++interrupted > 1) {
      console.error('Stopped at once. Debugging may still be on: unplug the Pi and plug it in again, or run: node tools/pi-kit.mjs off');
      process.exit(1);
    }
    console.error('Stopping: the Pi will be restarted to turn debugging off (press again to give up).');
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, onSignal);
  const module = await import('./pi-demos.mjs');
  await module[options.command]({
    target, options, say, stop, check, off, readState, withStagedCopy,
    restart: (since) => reboot(target, 'Run: node tools/pi-kit.mjs check', since),
    interrupted: () => interrupted > 0,
  });
}

try {
  const options = readArguments(process.argv.slice(2));
  const target = options.local ? localTarget() : piTarget(options);
  if (options.command === 'check') await check(target);
  else if (options.command === 'copy') await copy(target);
  else if (options.command === 'back') await back(target, options.orig);
  else if (options.command === 'off') await off(target);
  else if (options.command === 'net') await net(target, options.ids[0]);
  else if (options.command === 'machine') await machineCommand(target, options.ids[0]);
  else await demoCommand(target, options);
} catch (error) {
  console.error(error instanceof Stop ? error.message : `The kit stopped on its own error: ${error.stack ?? error}`);
  process.exitCode = 1;
}
