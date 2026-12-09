// The card's update flow (step T2, docs/STEP_T_PLAN.md) in the real helper (pi/system/helper), against a local test server and
// THROWAWAY signing keys made here: check, install, the signature (wrong key, wrong name, edited file), size and SHA-256, only a
// higher number, hostile archives (paths, links, pipes, devices, too many, too big), redirects to another host, a stop dead after
// every write step and a start again, the trial period (healthy, two starts, 90 seconds), the factory copy, a base that moved,
// links in the partition, files that must not change. The real GitHub, the real keys and a Pi 400 are not involved.
//                                                                                          node tests/pi-update.mjs
"use strict";
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { updateWorld } from './update-lib.mjs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checker } from './lib.mjs';

const { check, done } = checker();
const HELPER = fileURLToPath(new URL('../pi/system/helper', import.meta.url));
const FAKE = fileURLToPath(new URL('./fake-nm.py', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'hwlab-update-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
const fakes = join(root, 'fakes');
mkdirSync(fakes);
for (const name of ['nmcli', 'iw', 'rfkill', 'systemctl']) symlinkSync(FAKE, join(fakes, name));
writeFileSync(join(fakes, 'world.json'), JSON.stringify({ nmrun: join(root, 'nmrun'), networks: [], connectivity: 'full' }));
writeFileSync(join(root, 'iso3166.tab'), 'US\tUnited States\n');
const calls = () => (existsSync(join(fakes, 'calls.log')) ? readFileSync(join(fakes, 'calls.log'), 'utf8') : '');
const restarts = () => (calls().match(/systemctl restart --no-block ts2068-kiosk\.service/g) ?? []).length;

const { publish, server, BASE, trusted, assets } = await updateWorld(root);

// ---- one card: a data folder, a boot copy, a helper ---------------------------------------------------------------------
const sock = join(root, 'run', 'helper.sock');
mkdirSync(join(root, 'run'));
// The helper and its --pick run under umask 077, as the service's UMask=0077 makes them: a mode that is right only under 022 fails here.
const UMASK = 'umask 077; exec python3 -I "$@"';
let n = 0, data, boot, choice, child = null, log = '';
function newCard({ release = 0, first = 'factory1 2026-12-01' } = {}) {
  n++;
  data = join(root, `data${n}`); boot = join(root, `boot${n}`); choice = join(root, `choice${n}`);
  for (const d of [join(data, 'net'), join(data, 'app'), join(data, 'user'), boot]) mkdirSync(d, { recursive: true });
  chmodSync(data, 0o755); chmodSync(join(data, 'net'), 0o700); chmodSync(join(data, 'app'), 0o755); chmodSync(join(data, 'user'), 0o755);
  writeFileSync(join(boot, 'index.html'), 'factory');
  writeFileSync(join(boot, 'VERSION'), `${first}\n${release ? `release ${release}\n` : ''}`);
}
const common = () => ['--data', data, '--nm-run', join(root, 'nmrun'), '--uid', String(process.getuid()), '--owner-uid', String(process.getuid()), '--status-cache', '0', '--countries', join(root, 'iso3166.tab'),
  '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl'), '--readonly-marker', join(root, 'no-such'),
  '--boot-lab', boot, '--app-choice', choice, '--keys', trusted, '--allow-unmounted'];
async function start(extra = [], { net = true } = {}) {
  rmSync(sock, { force: true }); log = '';
  child = spawn('sh', ['-c', UMASK, 'sh', HELPER, '--socket', sock, ...common(), '--update-base', BASE, ...extra]);
  child.stderr.on('data', (d) => { log += d; });
  child.stdout.on('data', (d) => { log += d; });
  for (let i = 0; i < 100 && !log.includes('ready'); i++) await new Promise((r) => setTimeout(r, 50));
  if (!log.includes('ready')) throw new Error(`the helper did not start: ${log}`);
  if (net) await ask('net', { state: 'on', country: 'US' });
}
const stop = async () => { if (child && child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await new Promise((r) => child.once('exit', r)); } };
const exited = (ms = 5000) => new Promise((resolve) => { if (child.exitCode !== null) return resolve(child.exitCode); const t = setTimeout(() => resolve(null), ms); child.once('exit', (c) => { clearTimeout(t); resolve(c); }); });
const talk = (text) => new Promise((resolve) => { const c = connect(sock); let got = ''; c.on('data', (d) => { got += d; }); c.on('end', () => { try { resolve(JSON.parse(got)); } catch { resolve({ ok: false, error: 'unreadable' }); } }); c.on('error', () => resolve({ ok: false, error: 'closed' })); c.write(text); });
const ask = (verb, fields = {}) => talk(JSON.stringify({ verb, ...fields }) + '\n');
const pick = () => { const r = spawnSync('sh', ['-c', UMASK, 'sh', HELPER, '--pick', ...common()], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`pick: ${r.stderr}`); return readFileSync(choice, 'utf8').trim(); };
const state = () => { try { return JSON.parse(readFileSync(join(data, 'app', 'state.json'), 'utf8')); } catch { return null; } };
async function settle(limit = 15000) {                      // until the install is over (done or error)
  const t0 = Date.now();
  for (;;) {
    const s = await ask('status');
    if (s.ok && s.update && (s.update.state === 'done' || s.update.state === 'error')) return s.update;
    if (Date.now() - t0 > limit) return s.update ?? { state: 'timeout' };
    await new Promise((r) => setTimeout(r, 60));
  }
}
const installOk = async (number = 2) => { const c = await ask('check'); const i = await ask('install', { number }); return { c, i, u: await settle() }; };
const apps = () => readdirSync(join(data, 'app')).filter((a) => a !== '.lock').sort();     // .lock: the flock file of app/
const lab = (number = 2) => join(data, 'app', `lab-${number}`);
const healthy = (app = lab()) => ask('healthy', app === null ? {} : { app });
const notCreated = () => !existsSync(join(root, 'evil')) && !existsSync('/tmp/ts2068-test-evil') && !existsSync(join(data, 'evil')) && !existsSync(join(data, 'app', 'evil'));

// ===== the flow ============================================================================================================
newCard();
await start([], { net: false });
publish();
check('check with the network off: refused (Network must be on)', (await ask('check')).error === 'off');
await ask('net', { state: 'on', country: 'US' });
check('install before any check: refused', (await ask('install', { number: 2 })).error === 'check-first');
check('install with a bad number: refused', (await ask('install', { number: '2' })).error === 'bad-request' && (await ask('install', { number: true })).error === 'bad-request');
check('install takes no path or address: another field is refused', (await ask('install', { number: 2, url: 'http://evil/' })).error === 'bad-request' && (await ask('check', { url: 'http://evil/' })).error === 'bad-request');
let c = await ask('check');
check('check: release 2 found over a redirect to another host name; notes shown, newer, no new card needed', c.ok && c.update.available?.number === 2 && c.update.available.notes === 'A nicer screen' && c.update.available.newer === true && c.update.available.needs_card === false && server.hits.some((h) => h.startsWith('/assets/')), JSON.stringify(c).slice(0, 300));
check('check changes nothing on the card', apps().join() === '', apps().join());
check('an install of a number that was not the checked one: refused', (await ask('install', { number: 3 })).error === 'check-first');

// signatures
const bad = async (what, p, error = 'bad-signature') => { publish(p); const r = await ask('check'); check(`${what}: refused (${error}), nothing offered`, r.ok === false && r.error === error && (await ask('status')).update.available === null, JSON.stringify(r)); };
await bad('signed by a key that is not trusted', { key: 'wrong' });
await bad('signed for another name (namespace)', { namespace: 'git' });
await bad('edited after it was signed', { editSigned: true });
publish({ key: 'spare' });
check('signed by the spare key: accepted', (await ask('check')).ok === true);
publish(); rmSync(join(assets, 'update.json.sig'));
check('no signature file: refused', (await ask('check')).ok === false);
publish(); writeFileSync(join(assets, 'update.json.sig'), 'not a signature');
check('a signature that is not one: refused', (await ask('check')).error === 'bad-signature');
publish({ edit: (j) => ({ ...j, number: '2' }) });
check('a number that is text: refused (bad-update)', (await ask('check')).error === 'bad-update');
publish({ edit: (j) => ({ ...j, sha256: 'ABC' }) });
check('a SHA-256 that is not 64 hex digits: refused', (await ask('check')).error === 'bad-update');
publish({ edit: (j) => ({ ...j, size: 40 * 1024 * 1024 }) });
check('a size over the limit: refused (too-big)', (await ask('check')).error === 'too-big');
rmSync(join(assets, 'update.json'));
check('no release published (404): no-update', (await ask('check')).error === 'no-update');
server.mode = 'loop'; publish();
check('redirects without end: stops (network)', (await ask('check')).error === 'network');
server.mode = 'ftp';
check('a redirect to ftp: refused', (await ask('check')).error === 'network');
server.mode = 'file';
check('a redirect to a file: refused', (await ask('check')).error === 'network');
server.mode = 'normal';
publish({ system: 2 });
c = await ask('check');
check('an update that needs a newer system: says so, and install is refused', c.update.available.needs_card === true && (await ask('install', { number: 2 })).error === 'needs-card');

// hostile archives, each validly signed with the right size and SHA-256
for (const [kind, error] of [['parent', 'bad-archive'], ['innerparent', 'bad-archive'], ['absolute', 'bad-archive'], ['symlink', 'bad-archive'], ['symlink-up', 'bad-archive'], ['hardlink', 'bad-archive'],
  ['fifo', 'bad-archive'], ['device', 'bad-archive'], ['backslash', 'bad-archive'], ['space', 'bad-archive'], ['control', 'bad-archive'], ['long', 'bad-archive'], ['deep', 'bad-archive'],
  ['many', 'bad-archive'], ['big', 'too-big'], ['dup', 'bad-archive'], ['noindex', 'bad-archive'], ['wrongrelease', 'bad-archive']]) {
  publish({ kind });
  await ask('check');
  const i = await ask('install', { number: 2 });
  const u = await settle();
  check(`archive "${kind}": refused (${error}), nothing installed, nothing left, nothing outside`, i.ok && u.state === 'error' && u.error === error && state() === null && apps().join() === '' && notCreated(), `${JSON.stringify(u)} ${apps()}`);
}
publish({ tar: Buffer.from('this is not a gzip file at all'.repeat(10)) });
await ask('check');
await ask('install', { number: 2 });
check('an archive that is not one: refused (bad-archive)', (await settle()).error === 'bad-archive' && apps().join() === '');
// size and hash
publish({ edit: (j) => ({ ...j, sha256: 'a'.repeat(64) }) });
await ask('check'); await ask('install', { number: 2 });
check('a SHA-256 that does not match the file: refused (bad-update), nothing left', (await settle()).error === 'bad-update' && apps().join() === '');
publish({ edit: (j) => ({ ...j, size: j.size + 10 }) });
await ask('check'); await ask('install', { number: 2 });
check('a size larger than the file: refused (bad-update)', (await settle()).error === 'bad-update' && apps().join() === '');
publish({ edit: (j) => ({ ...j, size: j.size - 10 }) });
await ask('check'); await ask('install', { number: 2 });
check('a size smaller than the file: refused (too-big)', (await settle()).error === 'too-big' && apps().join() === '');
publish(); server.mode = 'extra';
await ask('check'); await ask('install', { number: 2 });
check('a server that sends more than was signed: stopped (too-big)', (await settle()).error === 'too-big' && apps().join() === '');
server.mode = 'normal';

// a good install, and the files that must not change
writeFileSync(join(data, 'user', 'setup.json'), '{"setup":1}');
writeFileSync(join(data, 'net', 'extra.txt'), 'net file');
const before = ['user/setup.json', 'net/extra.txt'].map((f) => [readFileSync(join(data, f), 'utf8'), statSync(join(data, f)).mtimeMs]);
publish();
let r = await installOk();
check('install: done, the kiosk restarted, a trial copy in lab-2 with only plain files', r.u.state === 'done' && r.u.done === r.u.total && restarts() >= 1 && apps().join() === 'lab-2,state.json'
  && existsSync(join(data, 'app', 'lab-2', 'app', 'main.js')) && state().trial === true && state().starts === 0 && state().folder === 'lab-2' && state().base === 'factory1 2026-12-01', JSON.stringify([r.u, apps(), state()]));
check('the new folder and files are root\'s kind of safe: folders 755, files 644, no setuid', statSync(join(data, 'app', 'lab-2')).mode % 0o10000 === 0o755 && statSync(join(data, 'app', 'lab-2', 'index.html')).mode % 0o10000 === 0o644
  && statSync(join(data, 'app', 'lab-2', 'tools', 'pi-bridge.py')).mode % 0o10000 === 0o644);
check('setup, network and c: files are untouched', ['user/setup.json', 'net/extra.txt'].every((f, i) => readFileSync(join(data, f), 'utf8') === before[i][0] && statSync(join(data, f)).mtimeMs === before[i][1]));
let s = (await ask('status')).update;
check('status says: copy 2 on trial', s.app.number === 2 && s.app.trial === true && s.app.factory === false, JSON.stringify(s.app));
check('healthy before the kiosk has started that copy is ignored (the page is the old one)', (await healthy()).app.trial === true && state().trial === true);
// the trial: starts counted by --pick
check('start 1 of the trial copy: it runs, one start counted', pick() === join(data, 'app', 'lab-2') && state().starts === 1);
check('healthy from its page: the trial is over, the count reset', (await healthy()).app.trial === false && state().trial === false && state().starts === 0);
check('later starts run the copy without counting', pick() === join(data, 'app', 'lab-2') && pick() === join(data, 'app', 'lab-2') && state().starts === 0);
// a number that is not higher
publish({ number: 2 });
c = await ask('check');
check('the same number again: nothing newer, and install is refused', c.update.available.newer === false && (await ask('install', { number: 2 })).error === 'not-newer');
publish({ number: 1 });
await ask('check');
check('a lower number (downgrade): nothing newer, install refused', (await ask('install', { number: 1 })).error === 'not-newer');
// the factory copy
const calls0 = restarts();
const f = await ask('factory');
check('factory: the state names no copy, the folders go, the kiosk restarts, and the next start is the boot copy', f.ok && state().folder === null && apps().join() === 'state.json' && restarts() === calls0 + 1 && pick() === boot && f.app.factory === true);
await stop();

// two starts without a report: the factory copy, for good
newCard();
await start();
publish();
await installOk();
check('trial, start 1', pick() === join(data, 'app', 'lab-2') && state().starts === 1);
check('trial, start 2 (power cut again)', pick() === join(data, 'app', 'lab-2') && state().starts === 2);
check('trial, start 3: given up, the factory copy runs, the update is named as failed', pick() === boot && state().folder === null && state().failed === 2);
check('and it stays the factory copy', pick() === boot && (await ask('status')).update.app.failed === 2);
await stop();

// no report in 90 seconds (here 2)
newCard();
await start(['--trial-seconds', '2']);
publish();
await installOk();
pick();
const kicks = restarts();
await new Promise((r) => setTimeout(r, 4500));
check('no healthy within the time: given up, the kiosk restarted, the factory copy next', state().folder === null && state().failed === 2 && restarts() === kicks + 1 && pick() === boot);
await stop();
newCard();
await start(['--trial-seconds', '2']);
publish();
await installOk();
pick(); await healthy();
await new Promise((r) => setTimeout(r, 3500));
check('healthy within the time: the copy stays', state().folder === 'lab-2' && state().trial === false);
await stop();

// the boot copy changed (a kit copy, or a card written again): the updated copy is not used and goes
newCard();
await start();
publish();
await installOk();
await stop();
writeFileSync(join(boot, 'VERSION'), 'factory2 2026-12-20\n');
check('the boot copy is not the one the update was made over: the boot copy runs', pick() === boot);
await start();
check('... and the old updated copy is removed at the helper\'s start', apps().join() === 'state.json' || apps().join() === '' || !apps().includes('lab-2'), apps().join());
await stop();

// links, pipes and strangers in the partition
newCard();
await start();
publish();
await installOk();
await stop();
const lab2 = join(data, 'app', 'lab-2');
rmSync(lab2, { recursive: true });
mkdirSync(join(root, 'elsewhere'), { recursive: true });
writeFileSync(join(root, 'elsewhere', 'index.html'), 'evil');
symlinkSync(join(root, 'elsewhere'), lab2);
check('lab-2 is a link: not run', pick() === boot);
rmSync(lab2);
writeFileSync(join(root, 'good-state.json'), readFileSync(join(data, 'app', 'state.json')));
rmSync(join(data, 'app', 'state.json'));
symlinkSync(join(root, 'good-state.json'), join(data, 'app', 'state.json'));
mkdirSync(lab2); chmodSync(lab2, 0o755); writeFileSync(join(lab2, 'index.html'), 'x');
check('state.json is a link: not read', pick() === boot);
rmSync(join(data, 'app', 'state.json'));
check('a pipe as state.json: no wait, the boot copy', spawnSync('mkfifo', [join(data, 'app', 'state.json')]).status === 0 && pick() === boot);
rmSync(join(data, 'app', 'state.json'));
writeFileSync(join(data, 'app', 'state.json'), '{"folder": "lab-2", "number": 2, "trial": ');
check('a half-written state.json: the boot copy', pick() === boot);
writeFileSync(join(data, 'app', 'state.json'), JSON.stringify({ folder: '../../x', number: 2, trial: false, starts: 0, base: 'factory1 2026-12-01' }));
check('a state naming another folder: the boot copy', pick() === boot);
writeFileSync(join(data, 'app', 'state.json'), JSON.stringify({ folder: 'lab-2', number: 2, trial: false, starts: 0, base: 'factory1 2026-12-01' }), { mode: 0o644 }); chmodSync(join(data, 'app', 'state.json'), 0o644);
check('a good state and a lab folder with the boot copy it was made over: that copy', pick() === lab2);
rmSync(join(data, 'app'), { recursive: true });
symlinkSync(join(root, 'elsewhere'), join(data, 'app'));
check('app/ itself a link: the boot copy', pick() === boot);
rmSync(join(data, 'app'));
writeFileSync(join(data, 'app'), 'a file');
check('app/ a file: the boot copy, no failure', pick() === boot);

// a stop dead after every write step, and a start again
for (const step of ['download', 'verify', 'unpack', 'sync', 'rename', 'state', 'cleanup']) {
  newCard();
  await start(['--die-after', step]);
  publish();
  await ask('check');
  await ask('install', { number: 2 });
  const code = await exited();
  const through = ['state', 'cleanup'].includes(step);
  if (step === 'sync') writeFileSync(join(data, 'app', 'state.json.tmp'), 'half');       // a state written but not yet renamed
  check(`stopped dead after "${step}" (code 7)`, code === 7, String(code));
  check(`... before the state is replaced the boot copy runs; after, the new one (on trial)`, pick() === (through ? join(data, 'app', 'lab-2') : boot), `${step} ${apps()}`);
  rmSync(choice, { force: true });
  await start();
  await new Promise((r) => setTimeout(r, 300));
  check('... started again: leftovers gone, only a copy the state names stays', through ? apps().join() === 'lab-2,state.json' : apps().join() === '' , `${step}: ${apps()}`);
  if (!through) {
    publish();
    const again = await installOk();
    check('... and the same update installs on the second try', again.u.state === 'done' && state().folder === 'lab-2');
  } else {
    check('... and the state is whole', state().trial === true && state().number === 2);
  }
  await stop();
}

// ---- the folder the page really runs from (a lab the kiosk's user cannot read must not be "healthy") -------------------------------
// The kiosk's user is not root. Under umask 077 an unpacked folder was 0700: the launcher fell back to the factory copy, whose page
// then said "healthy" and ended the trial while the factory copy ran. The helper now makes the folder 755, refuses (in --pick) a lab
// the others cannot walk, and takes `healthy` only from the folder the bridge reports and --pick chose.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
newCard();
await start();
publish();
await installOk();
check('lab-2 made under umask 077 can be walked by others: 755, index.html 644', (statSync(lab()).mode & 0o777) === 0o755 && (statSync(join(lab(), 'index.html')).mode & 0o777) === 0o644);
check('healthy before --pick chose the copy: ignored', (await healthy()).app.trial === true && state().trial === true);
check('start 1 runs lab-2', pick() === lab());
check('healthy with no folder (an old page, or a bridge without TS2068_APP): ignored', (await healthy(null)).ok === true && state().trial === true);
check('healthy from the factory copy\'s folder (the launcher fell back): ignored, the trial goes on', (await healthy(boot)).app.trial === true && state().trial === true);
check('healthy from another folder or a path that is not text: ignored', (await healthy(join(data, 'app', 'lab-3'))).app.trial === true && (await ask('healthy', { app: 5 })).app.trial === true && state().trial === true);
check('healthy from lab-2 itself: the trial is over', (await healthy()).app.trial === false && state().trial === false);
await stop();

newCard();
await start();
publish();
await installOk();
chmodSync(lab(), 0o700);                           // what UMask=0077 used to make of it
check('a lab folder the kiosk\'s user cannot read (0700): --pick chooses the factory copy', pick() === boot);
check('... and the factory page\'s "healthy" does not end the trial (nothing to end: the copy is not in use)', (await healthy(boot)).ok === true && (await healthy()).ok === true && state().trial === true && state().starts === 0);
check('... status says the factory copy runs', (await ask('status')).update.app.factory === true);
chmodSync(lab(), 0o755);
check('the same folder at 755: chosen again', pick() === lab());
chmodSync(join(lab(), 'index.html'), 0o600);
check('index.html that others cannot read: the factory copy', pick() === boot);
chmodSync(join(lab(), 'index.html'), 0o644);
chmodSync(join(data, 'app'), 0o750);
check('app/ that others cannot walk: the factory copy', pick() === boot);
chmodSync(join(data, 'app'), 0o755); chmodSync(data, 0o750);
check('the data folder itself that others cannot walk: the factory copy', pick() === boot);
chmodSync(data, 0o755);
check('back to normal: lab-2 again', pick() === lab());
await stop();

// ---- the floor: the highest release number ever installed ----------------------------------------------------------------
newCard();
await start();
publish({ number: 3 });
await installOk(3);
pick(); await healthy(lab(3));
check('install 3: the state keeps the floor 3', state().floor === 3 && state().number === 3);
publish({ number: 4 });
await installOk(4);
check('install 4: the floor is 4', state().floor === 4 && state().number === 4);
await ask('factory');
check('factory: no copy, but the floor stays 4', state().folder === null && state().floor === 4 && state().number === 0);
for (const number of [3, 4]) {
  publish({ number });
  await ask('check');
  check(`after factory a release at or below the floor (${number}) is not installed again`, (await ask('install', { number })).error === 'not-newer');
}
publish({ number: 5 });
check('a higher one is', (await installOk(5)).u.state === 'done' && state().floor === 5);
await stop();
newCard();
await start();
publish();
await installOk();
pick(); pick(); pick();
check('a release that gave up on this card: marked failed, floor 2', state().failed === 2 && state().floor === 2 && state().folder === null);
publish();
await ask('check');
check('... and it is not installed again (not-newer, as the floor is 2)', (await ask('install', { number: 2 })).error === 'not-newer');
writeFileSync(join(data, 'app', 'state.json'), JSON.stringify({ folder: null, number: 0, trial: false, starts: 0, base: '', failed: 2, floor: 1 }));
await ask('check');
check('a number marked failed is refused on its own (floor 1, failed 2)', (await ask('install', { number: 2 })).error === 'failed-before');
writeFileSync(join(data, 'app', 'state.json'), JSON.stringify({ folder: null, number: 0, trial: false, starts: 0, base: '', failed: null, floor: 'x' }));
check('a floor that is not a number reads as 0 (the boot copy\'s release still counts)', (await ask('check')).ok === true && (await ask('install', { number: 2 })).ok === true && (await settle()).state === 'done');
await stop();

// ---- two writers of the state: --pick takes the same lock as the helper; temporary names are unique ----------------------------
newCard();
await start();
publish();
await installOk();
await stop();
const holder = spawn('python3', ['-I', '-c', 'import fcntl, os, sys, time\nf = os.open(sys.argv[1], os.O_RDWR | os.O_CREAT, 0o600)\nfcntl.flock(f, fcntl.LOCK_EX)\nprint("held", flush=True)\ntime.sleep(1.5)', join(data, 'app', '.lock')]);
await new Promise((r) => holder.stdout.once('data', r));
const t0 = Date.now();
const picked = pick();
const waited = Date.now() - t0;
check('--pick waits while another process holds the lock of app/ (flock), then goes on', waited >= 1000 && picked === lab() && state().starts === 1, `${waited} ms`);
await new Promise((r) => holder.once('exit', r));
writeFileSync(join(data, 'app', 'state.json.deadbeef.tmp'), 'half');
writeFileSync(join(data, 'app', 'state.json.tmp'), 'half');
await start();
await sleep(300);
check('a leftover temporary state file (either kind of name) is removed at the helper\'s start; the lock file stays', apps().join() === 'lab-2,state.json' && existsSync(join(data, 'app', '.lock')), apps().join());
check('the source writes the state through a name of its own', /write_file\(os\.path\.join\(app_folder\(\), STATE_NAME\), json\.dumps\(state\)\.encode\(\), 0o644, unique=True\)/.test(readFileSync(HELPER, 'utf8')));
await stop();

// ---- connections: one deadline for the whole request, and a slot kept back for `factory` ---------------------------------------
newCard();
await start();
await sleep(300);                                  // the slots of the requests before are free
const closedAt = [], sockets = [], begin = Date.now();
for (let i = 0; i < 11; i++) {
  const c = connect(sock);
  c.on('error', () => {});
  c.on('close', () => closedAt.push(Date.now() - begin));
  if (i >= 6) { const t = setInterval(() => { if (!c.destroyed) c.write('x'); }, 1000); c.on('close', () => clearInterval(t)); }       // a byte a second
  sockets.push(c);
  await sleep(25);                                   // not all at once: the listen queue is 8
}
await sleep(400);
check('11 connections that send nothing or a byte a second hold every ordinary slot: `factory` still gets through', (await ask('factory')).ok === true);
const busy = await ask('status');
check('... and any other verb is answered "busy" at once', busy.error === 'busy', JSON.stringify(busy));
for (let i = 0; i < 120 && closedAt.length < 11; i++) await sleep(100);
check('... each of the 11 is cut once 5 seconds are over (one deadline for the whole request, not one per read)', closedAt.length === 11 && Math.min(...closedAt) >= 4500 && Math.max(...closedAt) < 7500, closedAt.join(' '));
check('... and then the helper answers everything again', (await ask('status')).ok === true);
await stop();

// the test-only options are the helper's command line only
newCard();
await start([], { net: false });
const noBase = spawnSync('python3', ['-I', HELPER, '--bogus-option'], { encoding: 'utf8' });
check('the helper refuses an option it does not have (nothing is read from the environment)', noBase.status !== 0);
await stop();
done();
