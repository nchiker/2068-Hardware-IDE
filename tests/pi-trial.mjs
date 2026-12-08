// The Pi 400 trial kit (docs/STEP_L_PLAN.md): tools/pi-kit.mjs, pi-card.sh and pi-demos.mjs, tried on this computer.
// A temporary folder stands for the card; the script runs under dash. Part 1 uses --local; part 2 stands in for ssh,
// sudo, systemctl, findmnt and ss, so the over-the-network path runs without any network. No other machine is touched.
// Parts 3 and 4: the kiosk's autostart, and "demos" and "show" with this computer's headless Chrome as the Pi's browser.
// Not tried on a Pi 400, and not on FAT.      node tests/pi-trial.mjs [card|demos]      (needs git, dash, python3, Chrome)
// card: parts 1-3 (the runner's unit pi-card); demos: part 4 (pi-demos); no word: both. Seconds are since the last check.
"use strict";
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checker } from './lib.mjs';
import { launchChrome } from './browser-lib.mjs';
import { createServer } from 'node:net';

const { check: record, done } = checker();
// What the kit said is shown only when a check fails.
let since = Date.now();
const check = (ok, name, said = '') => {
  const seconds = Math.round((Date.now() - since) / 1000);
  since = Date.now();
  record(`${name} (${seconds} s)`, Boolean(ok), ok ? '' : `\n${said}`);
};
const PARTS = ['card', 'demos'], part = process.argv[2];
if (part && !PARTS.includes(part)) { record(`there is a part "${part}"`, false); done(); }
const only = (name) => !part || part === name;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const KIT = join(ROOT, 'tools/pi-kit.mjs');
const NAME = '2068-Hardware-IDE';
const temp = mkdtempSync(join(tmpdir(), 'pi-trial-'));
let made = 0;

// Everything this test starts ends with it: after a failure, a time limit or Ctrl+C. Each run of the kit that can start a
// browser has a process group of its own, so that its browser, page server and tunnel end with it even if it is killed.
const groups = new Set(), enders = [];
const endGroup = (pid) => { try { process.kill(-pid, 'SIGKILL'); } catch { /* all gone */ } groups.delete(pid); };
process.on('exit', () => {
  for (const pid of [...groups]) endGroup(pid);
  for (const end of enders) { try { end(); } catch { /* gone */ } }
  rmSync(temp, { recursive: true, force: true });
});
for (const [signal, code] of [['SIGHUP', 129], ['SIGINT', 130], ['SIGTERM', 143]]) process.on(signal, () => process.exit(code));
const newFolder = (what) => { const path = join(temp, `${what}-${++made}`); mkdirSync(path); return path; };

function write(path, text, mode) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  if (mode) chmodSync(path, mode);
}
// Every file under a folder and a hash of it: "was anything changed?"
function snapshot(folder) {
  const files = {};
  const walk = (path) => {
    if (statSync(path).isDirectory()) for (const name of readdirSync(path).sort()) walk(join(path, name));
    else files[relative(folder, path)] = createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16);
  };
  if (existsSync(folder)) walk(folder);
  return JSON.stringify(files);
}

// A small repository with the same shape as the real include list.
const repo = newFolder('repo');
const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@localhost', ...args], { stdio: 'pipe' });
function commit(build) {
  write(join(repo, 'index.html'), `<!doctype html>build ${build}\n`);
  git('add', '-A');
  git('commit', '-q', '-m', `build ${build}`);
}
for (const path of ['app/a.js', 'core/a.js', 'roms/a.rom', 'demos/a.tap', 'manual/index.html', 'pi/labwc/autostart', 'pi/labwc/rc.xml',
  'tools/pi-bridge.py', 'tools/pi_net.py', 'LICENSE', 'CREDITS.md', 'docs/not-copied.md']) write(join(repo, path), `${path}\n`);
git('init', '-q');
commit(1);

// A card as it is before the first copy: a working folder with no list of files.
function newCard() {
  const base = newFolder('card');
  write(join(base, NAME, 'index.html'), '<!doctype html>the copy found on the card\n');
  write(join(base, NAME, 'pi/labwc/autostart'), 'old autostart\n');
  write(join(base, 'config.txt'), 'the boot partition has other things on it\n');
  return base;
}
const at = (base, suffix = '') => join(base, NAME + suffix);
const page = (base, suffix = '') => (existsSync(join(at(base, suffix), 'index.html')) ? readFileSync(join(at(base, suffix), 'index.html'), 'utf8').trim().replace('<!doctype html>', '') : null);

// Stand-ins put first on PATH.
function stubs(scripts) {
  const folder = newFolder('bin');
  for (const [name, body] of Object.entries(scripts)) write(join(folder, name), `#!/bin/sh\n${body}\n`, 0o755);
  return folder;
}

function kit(words, base, { bin = null, from = repo, env = {} } = {}) {
  const result = spawnSync('node', [KIT, ...words], {
    encoding: 'utf8', timeout: 120000,
    env: { ...process.env, ...(from ? { TS2068_REPO: from } : {}), TS2068_LOCAL_BASE: base,
      ...(bin ? { PATH: `${bin}:${process.env.PATH}` } : {}), ...env },
  });
  return { code: result.status, text: result.stdout + result.stderr };
}
const local = (words, base, options) => kit([...words, '--local'], base, options);

if (only('card')) {                              // parts 1-3, not indented
// ---------------------------------------------------------------- 1. the card script, --local
{
  const base = newCard();
  const original = snapshot(at(base));
  let r = local(['check'], base);
  check(r.code === 0 && /\nready\n/.test(r.text), `check says ready`, r.text);
  check(/no VERSION: the copy found on the card/.test(r.text) && /"copy" would change them/.test(r.text), 'check names the copy found and the kiosk settings difference');
  check(/skipped \(local\)/.test(r.text) && /not a Pi 400/.test(r.text), 'a --local run says what it skipped and that it is no Pi');
  check(snapshot(at(base)) === original && readdirSync(base).length === 2, 'check changes nothing');

  r = local(['copy'], base);
  check(r.code === 0, `first copy works`, r.text);
  check(page(base) === 'build 1' && existsSync(join(at(base), 'tools/pi-bridge.py')) && !existsSync(join(at(base), 'docs')), 'the include list arrives, nothing else');
  check(existsSync(join(at(base), 'VERSION')) && spawnSync('sha256sum', ['-c', '--quiet', 'MANIFEST.sha256'], { cwd: at(base) }).status === 0, 'VERSION is there and the list of files checks out');
  check(snapshot(at(base, '.orig')) === original && snapshot(at(base, '.old')) === original, 'the copy found is saved as .orig and is the previous copy');
  check(!existsSync(at(base, '.new')) && !existsSync(at(base, '.swap')), 'nothing is left over');
  const build1 = snapshot(at(base));

  commit(2);
  r = local(['copy'], base);
  check(r.code === 0 && page(base) === 'build 2' && snapshot(at(base, '.old')) === build1, `second copy: .old is the first one`, r.text);
  check(snapshot(at(base, '.orig')) === original, 'second copy keeps .orig');
  const build2 = snapshot(at(base));

  r = local(['copy'], base);
  check(r.code === 0 && /already on the card/.test(r.text) && snapshot(at(base, '.old')) === build1, 'the same build again does not push the previous one out');

  r = local(['back'], base);
  check(r.code === 0 && snapshot(at(base)) === build1 && snapshot(at(base, '.old')) === build2, `back: the previous copy`, r.text);
  r = local(['back'], base);
  check(r.code === 0 && snapshot(at(base)) === build2 && snapshot(at(base, '.old')) === build1, 'back twice returns to where it began');

  r = local(['back', '--orig'], base);
  check(r.code === 0 && snapshot(at(base)) === original && snapshot(at(base, '.old')) === build2 && snapshot(at(base, '.orig')) === original, `back --orig`, r.text);
  r = local(['back', '--orig'], base);
  check(r.code === 0 && /already in place/.test(r.text) && snapshot(at(base, '.old')) === build2, 'back --orig again keeps the previous copy');
  commit(3);
  r = local(['copy'], base);
  check(r.code === 0 && page(base) === 'build 3' && snapshot(at(base, '.orig')) === original, 'a copy after back --orig leaves .orig as it was');

  // No live folder (a power cut between the two renames).
  rmSync(at(base), { recursive: true });
  r = local(['check'], base);
  check(r.code === 1 && /there is no 2068-Hardware-IDE folder/.test(r.text), 'check says the folder is missing');
  r = local(['copy'], base);
  check(r.code === 1 && page(base, '.old') === 'the copy found on the card', 'copy refuses then, and keeps the previous copy');
  r = local(['back'], base);
  check(r.code === 0 && page(base) === 'the copy found on the card', `back repairs a missing folder`, r.text);
  r = local(['back'], base);
  check(r.code === 1 && /no previous copy/.test(r.text) && /--orig/.test(r.text) && page(base) !== null, 'back with nothing to go back to changes nothing and suggests --orig');

  r = local(['off'], base);
  check(r.code === 0 && /skipped \(local\): restarting/.test(r.text), 'off runs locally');

  // The network switch: a file beside the lab's folder.
  const flag = join(base, 'ts2068-net');
  r = local(['check'], base);
  check(/network: off/.test(r.text) && !existsSync(flag), 'check says the network is off');
  r = local(['net', 'on'], base);
  check(r.code === 1 && /too old/.test(r.text) && !existsSync(flag), 'net on is refused while the copy on the card does not know it', r.text);
  write(join(at(base), 'pi/labwc/autostart'), 'looks for ts2068-net\n');
  write(join(at(base), 'tools/pi_net.py'), 'x\n');
  r = local(['net', 'on'], base);
  check(r.code === 0 && existsSync(flag) && /network is ON/.test(r.text), 'net on puts the file there', r.text);
  check(/network: ON/.test(local(['check'], base).text), 'check says it is on');
  r = local(['net', 'off'], base);
  check(r.code === 0 && !existsSync(flag) && /network is off/.test(r.text), 'net off takes it away', r.text);
  for (const words of [['net'], ['net', 'maybe'], ['net', 'on', 'off']]) {
    r = local(words, base);
    check(r.code === 1 && !existsSync(flag), `"${words.join(' ')}" does nothing`, r.text);
  }

  // The machine the Pi powers on as: a file beside the lab's folder, from the lab's "Save machine".
  const kept = join(base, 'ts2068-machine.json'), mine = join(temp, 'mine.ts2068.json');
  const config = { format: 'ts2068-lab-machine', version: 1, name: 'My setup', slots: { rom: 'stock-commands', speed: 1, contention: 'measured', memory: 'stock-48k', video: 'scld', sound: 'ay-8912', extras: 'none' }, roms: { home: null, exrom: null } };
  write(mine, JSON.stringify(config, null, 2));
  check(/powers on as: the stock 2068/.test(local(['check'], base).text), 'check says it powers on as the stock 2068');
  r = local(['machine', mine], base);
  check(r.code === 1 && /too old/.test(r.text) && !existsSync(kept), 'machine is refused while the copy on the card does not know it', r.text);
  write(join(at(base), 'pi/labwc/autostart'), 'looks for ts2068-net and ts2068-machine\n');
  r = local(['machine', mine], base);
  check(r.code === 0 && existsSync(kept) && JSON.parse(readFileSync(kept, 'utf8')).slots.rom === 'stock-commands', 'machine puts the file there', r.text);
  check(/powers on as: My setup/.test(local(['check'], base).text), 'check names it');
  write(join(temp, 'own.ts2068.json'), JSON.stringify({ ...config, roms: { home: { name: 'x.rom', sha256: 'a'.repeat(64) }, exrom: null } }));
  write(join(temp, 'bad.ts2068.json'), 'not json');
  for (const [file, why] of [['own.ts2068.json', /own ROM/], ['bad.ts2068.json', /not a machine file/], ['none.ts2068.json', /no file/]]) {
    const before = readFileSync(kept, 'utf8');
    r = local(['machine', join(temp, file)], base);
    check(r.code === 1 && why.test(r.text) && readFileSync(kept, 'utf8') === before, `${file} is refused and the one there stays`, r.text);
  }
  r = local(['machine', 'off'], base);
  check(r.code === 0 && !existsSync(kept), 'machine off takes it away', r.text);
}

// Failures, each from the same state: build 4 live, the copy found as .old and .orig, build 5 waiting to be copied.
{
  const ready = () => {
    commit(`${++made}a`);
    const base = newCard();
    const r = local(['copy'], base);
    if (r.code !== 0) throw new Error(r.text);
    commit(`${++made}b`);
    return { base, before: snapshot(base) };
  };
  const failed = (name, words, scripts, pattern) => {
    const { base, before } = ready();
    const r = local(words, base, { bin: stubs(scripts) });
    check(r.code === 1 && pattern.test(r.text), `${name}: stops and says so`, r.text);
    check(snapshot(base) === before, `${name}: the card is as it was`);
    return { base, r };
  };
  failed('a file damaged on the card', ['copy'],
    { tar: '/bin/tar "$@" || exit 1\ncase "$*" in *--no-same-owner*) echo x >> "$4/index.html" ;; esac' }, /damaged on the card[\s\S]*not touched/);
  failed('a copy that stops arriving', ['copy'],
    { tar: 'case "$*" in *--no-same-owner*) head -c 4096 | /bin/tar "$@"; exit 2 ;; esac\nexec /bin/tar "$@"' }, /did not arrive whole/);
  failed('too little space', ['copy'], { df: 'echo header; echo "card 100 90 10 90% /x"' }, /not enough free space[\s\S]*Nothing was changed/);
  failed('back: the second rename fails', ['back'],
    { mv: 'case "$1" in *.old) exit 1 ;; esac\nexec /bin/mv "$@"' }, /'back' failed\. Nothing was changed/);

  // The swap itself. The old .old is removed before the renames (plan section 3), so what must survive is the live
  // folder and .orig.
  const swapFails = (name, mv, pattern) => {
    const { base } = ready();
    const live = snapshot(at(base)), orig = snapshot(at(base, '.orig'));
    const r = local(['copy'], base, { bin: stubs({ mv }) });
    check(r.code === 1 && pattern.test(r.text), `${name}: stops and says so`, r.text);
    check(snapshot(at(base)) === live && snapshot(at(base, '.orig')) === orig && !existsSync(at(base, '.new')), `${name}: the working copy is back in place`, r.text);
  };
  swapFails('the second rename fails', `case "$1" in *.new) case "$2" in */${NAME}) exit 1 ;; esac ;; esac\nexec /bin/mv "$@"`, /previous copy is back in place/);
  swapFails('a mismatch after the swap', `/bin/mv "$@" || exit 1\ncase "$1" in *.new) case "$2" in */${NAME}) echo x >> "$2/index.html" ;; esac ;; esac`, /did not match after the swap/);
  {
    const { base } = ready();
    const r = local(['copy'], base, { bin: stubs({ mv: `case "$1" in *.new|*.old) case "$2" in */${NAME}) exit 1 ;; esac ;; esac\nexec /bin/mv "$@"` }) });
    check(r.code === 1 && /rename 2068-Hardware-IDE\.old/.test(r.text) && existsSync(at(base, '.old')), `when it cannot be put back, the repair is named`, r.text);
    const again = local(['back'], base);
    check(again.code === 0 && page(base) !== null, 'and "back" then repairs it');
  }
  // The original is saved only whole.
  {
    const base = newCard();
    const before = snapshot(base);
    const r = local(['copy'], base, { bin: stubs({ cp: 'mkdir -p "$3"; echo half > "$3/index.html"; exit 1' }) });
    check(r.code === 1 && snapshot(base) === before && !existsSync(at(base, '.orig')), `a half-made .orig never gets that name`, r.text);
  }
  // A leftover .swap stops every verb that touches the folders.
  {
    const { base } = ready();
    write(join(at(base, '.swap'), 'index.html'), 'left over\n');
    const before = snapshot(base);
    for (const words of [['check'], ['copy'], ['back'], ['back', '--orig']]) {
      const r = local(words, base);
      check(r.code === 1 && ['.old', '.swap', NAME].every((s) => r.text.includes(s)) && snapshot(base) === before, `.swap stops "${words.join(' ')}"`, r.text);
    }
  }
}

// A .old the kit did not make (someone's own spare copy) is never removed; one the kit made is.
{
  const base = newCard();
  write(join(at(base, '.old'), 'index.html'), 'a spare copy made by hand\n');
  const before = snapshot(base);
  for (const words of [['check'], ['copy']]) {
    const r = local(words, base);
    check(r.code === 1 && /did not make/.test(r.text) && snapshot(base) === before, `a .old made by hand stops "${words.join(' ')}"`, r.text);
  }
  write(join(at(base, '.orig'), 'index.html'), 'an original\n');
  const r = local(['back', '--orig'], base);
  check(r.code === 1 && /did not make/.test(r.text) && page(base, '.old') === 'a spare copy made by hand', 'and "back --orig"', r.text);
}

// Names FAT cannot hold, and uncommitted changes.
{
  const refuses = (name, make, pattern) => {
    make();
    git('add', '-A'); git('commit', '-q', '-m', name);
    const base = newCard(), before = snapshot(base);
    const r = local(['copy'], base);
    check(r.code === 1 && pattern.test(r.text) && snapshot(base) === before, `${name} is refused`, r.text);
    git('reset', '-q', '--hard', 'HEAD~1');
  };
  refuses('a link', () => symlinkSync('a.js', join(repo, 'app/link.js')), /link or not an ordinary file/);
  refuses('two names differing in capitals', () => write(join(repo, 'app/A.js'), 'x'), /differ only in capitals/);
  refuses('a colon in a name', () => write(join(repo, 'demos/a:b'), 'x'), /does not allow the name/);

  write(join(repo, 'index.html'), '<!doctype html>not committed\n');
  const base = newCard();
  const r = local(['copy'], base);
  check(r.code === 0 && /Warning: there are changes not committed/.test(r.text) && page(base) !== 'not committed', 'only committed files are copied, with a warning');
  git('checkout', '-q', 'index.html');
}

// The real include list from this project's HEAD.
{
  const base = newCard();
  const r = local(['copy'], base, { from: null });
  check(r.code === 0, `the project's own files copy`, r.text);
  const names = execFileSync('git', ['-C', ROOT, 'ls-files', 'index.html', 'app', 'core', 'roms', 'demos', 'manual', 'pi', 'tools/pi-bridge.py', 'tools/pi_net.py', 'LICENSE', 'CREDITS.md'], { encoding: 'utf8' }).trim().split('\n');
  const listed = readFileSync(join(at(base), 'MANIFEST.sha256'), 'utf8').trim().split('\n').length;
  check(listed === names.length + 1 || /changes not committed/.test(r.text), `every committed file of the list arrives (${listed - 1} of ${names.length})`);
}

// ---------------------------------------------------------------- 2. over "ssh", with stand-ins for the Pi's programs
{
  const bin = stubs({
    // The command string goes through bash, the Pi user's login shell, as sshd does it.
    ssh: '[ ! -e "$FAKE/down" ] || { echo "ssh: connect to host pi port 22: No route to host" >&2; exit 255; }\n[ ! -e "$FAKE/hangs" ] || exec sleep 60\nfor word; do last=$word; done\nexec bash -c "$last"',
    sudo: '[ "$1" = -n ] && shift\n[ ! -e "$FAKE/password" ] || { echo "sudo: a password is required" >&2; exit 1; }\nexec "$@"',
    systemctl: `case "$1" in\n  cat) echo "ExecStart=/usr/bin/labwc -C $(cat "$FAKE/dash-c")" ;;\n  reboot) echo reboot >> "$FAKE/reboots"; [ -e "$FAKE/stays" ] || date +%s%N > "$FAKE/boot_id" ;;\n  *) exit 1 ;;\nesac`,
    findmnt: 'case "$*" in *FSTYPE*) cat "$FAKE/fstype" ;; *) cat "$FAKE/options" ;; esac',
    ss: 'echo "State  Recv-Q Send-Q Local Address:Port"\n[ ! -e "$FAKE/port" ] || echo "LISTEN 0 10 127.0.0.1:9222 0.0.0.0:*"',
  });
  const key = join(temp, 'key');
  write(key, 'not a real key\n');
  const pi = () => {
    const base = newCard(), fake = newFolder('fake');
    write(join(fake, 'boot_id'), 'first\n');
    write(join(fake, 'dash-c'), `${at(base)}/pi/labwc\n`);
    write(join(fake, 'fstype'), 'vfat\n');
    write(join(fake, 'options'), 'rw,relatime\n');
    const env = {
      FAKE: fake, TS2068_SSH: join(bin, 'ssh'), TS2068_SYSTEMCTL: join(bin, 'systemctl'), TS2068_BASE: base,
      TS2068_FLAG: join(fake, 'flag'), TS2068_BOOTID: join(fake, 'boot_id'), TS2068_DROP: join(fake, 'drop'),
      TS2068_URL: `file://${at(base)}/index.html`, TS2068_POLL_MS: '50', TS2068_WAIT_S: '3', TS2068_READ_S: '1',
    };
    const run = (...words) => kit([...words, '--pi', 'someone@pi.invalid', '--key', key], base, { bin, env });
    const reboots = () => (existsSync(join(fake, 'reboots')) ? readFileSync(join(fake, 'reboots'), 'utf8').trim().split('\n').length : 0);
    return { base, fake, env, run, reboots };
  };

  {
    const { base, fake, run, reboots } = pi();
    const before = snapshot(base);
    let r = run('check');
    check(r.code === 0 && /\nready\n/.test(r.text) && /vfat, rw/.test(r.text) && /debugging: off/.test(r.text), `check over ssh`, r.text);
    check(snapshot(base) === before && reboots() === 0, 'and changes nothing');
    r = run('copy');
    check(r.code === 0 && /page server answers/.test(r.text) && reboots() === 1 && page(base)?.startsWith('build'), `copy over ssh restarts once`, r.text);
    check(readFileSync(join(fake, 'drop'), 'utf8').trim() === '3', 'the memory cache is emptied before checking');
    r = run('back');
    check(r.code === 0 && reboots() === 2 && page(base) === 'the copy found on the card', `back over ssh`, r.text);
    write(join(fake, 'flag'), '');
    r = run('check');
    check(/debugging: ON/.test(r.text), 'check shows debugging on');
    r = run('off');
    check(r.code === 1 && /still ON/.test(r.text) && reboots() === 3, `off says so if debugging outlives the restart`, r.text);
    rmSync(join(fake, 'flag'));
    r = run('off');
    check(r.code === 0 && /Debugging is off/.test(r.text) && reboots() === 4, `off`, r.text);
    write(join(fake, 'stays'), '');
    r = run('off');
    check(r.code === 1 && /has not come back/.test(r.text) && /Unplug/.test(r.text), `a Pi that does not restart is reported`, r.text);
  }
  {
    // "net on" believes the running page server (/pi/info), not only the file it put on the card.
    const { base, run } = pi();
    write(join(at(base), 'pi/labwc/autostart'), 'looks for ts2068-net\n');
    write(join(at(base), 'tools/pi_net.py'), 'x\n');
    write(join(at(base), 'pi/info'), '{"net": false}');
    let r = run('net', 'on');
    check(r.code === 1 && /says the network is off/.test(r.text), 'net on fails if the bridge came back without it', r.text);
    write(join(at(base), 'pi/info'), '{"net": true}');
    r = run('net', 'on');
    check(r.code === 0 && /network is ON/.test(r.text), 'net on is done when the bridge says so', r.text);
    r = run('net', 'off');
    check(r.code === 1 && /still on/.test(r.text), 'net off fails if the bridge still has it', r.text);
    rmSync(join(at(base), 'pi/info'));
    r = run('net', 'off');
    check(r.code === 1 && /does not answer about it/.test(r.text), 'a bridge that does not say is not believed either way', r.text);
  }
  {
    const { base, env } = pi();
    const r = kit(['copy', '--pi', 'someone@pi.invalid', '--key', key], base, { bin, env: { ...env, TS2068_URL: `file://${base}/no-page` } });
    check(r.code === 1 && /page did not come back/.test(r.text) && /pi-kit\.mjs back/.test(r.text), `a page that does not come back names "back"`, r.text);
  }
  const refuses = (name, arrange, pattern, words = ['copy']) => {
    const { base, fake, run, reboots } = pi();
    arrange(fake, base);
    const before = snapshot(base);
    const r = run(...words);
    check(r.code === 1 && pattern.test(r.text) && snapshot(base) === before && reboots() === 0, `${name}`, r.text);
  };
  refuses('Pi off', (fake) => write(join(fake, 'down'), ''), /Pi not reachable: is it on, and on the same network\?/);
  refuses('sudo wants a password', (fake) => write(join(fake, 'password'), ''), /asks for a password/);
  refuses('not FAT', (fake) => write(join(fake, 'fstype'), 'overlay\n'), /not the card's FAT partition[\s\S]*NOT ready/);
  refuses('read-only card', (fake) => write(join(fake, 'options'), 'ro,relatime\n'), /read-only[\s\S]*NOT ready/);
  refuses('read-only card, back', (fake, base) => { write(join(fake, 'options'), 'ro\n'); write(join(at(base, '.old'), 'index.html'), 'x\n'); }, /read-only\. Nothing was changed/, ['back']);
  refuses('a Pi that never answers', (fake) => write(join(fake, 'hangs'), ''), /Pi not reachable[\s\S]*no answer in 1 s/);
  refuses('kiosk reads another folder', (fake) => write(join(fake, 'dash-c'), '/home/someone/.config/labwc\n'), /does not use -C[\s\S]*NOT ready/);

  // Asking wrongly does nothing.
  const { base, run, reboots } = pi();
  const before = snapshot(base);
  for (const words of [['back', '--orgi'], ['copy', '--orig'], ['wipe'], []]) {
    const r = run(...words);
    check(r.code === 1 && snapshot(base) === before && reboots() === 0, `"${words.join(' ')}" is refused`);
  }
}

// ---------------------------------------------------------------- 3. the kiosk's autostart: debugging only with the flag
{
  const bin = stubs({ chromium: 'echo "$@"', swaybg: ':', python3: 'echo "$@"', sleep: ':' });
  const started = (flag, netFlag = join(temp, 'no-such-flag'), machineFile = join(temp, 'no-such-flag')) => {
    const home = newFolder('home');
    const result = spawnSync('dash', ['-c', `. ${join(ROOT, 'pi/labwc/autostart')}; wait`],
      { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: home, TS2068_DEBUG_FLAG: flag, TS2068_NET_FLAG: netFlag, TS2068_MACHINE_FILE: machineFile }, encoding: 'utf8' });
    return { code: result.status, words: readFileSync(join(home, 'chromium.log'), 'utf8'), bridge: readFileSync(join(home, 'lab-server.log'), 'utf8') };
  };
  const without = started(join(temp, 'no-such-flag'));
  check(without.code === 0 && /--kiosk/.test(without.words) && /\?appliance/.test(without.words) && !/remote-debugging/.test(without.words), 'autostart with no flag: the kiosk, no debugging', without.words);
  write(join(temp, 'flag-there'), '');
  const withFlag = started(join(temp, 'flag-there'));
  check(/--remote-debugging-port=9222 --remote-debugging-address=127\.0\.0\.1 --kiosk/.test(withFlag.words), 'autostart with the flag: debugging on this computer only', withFlag.words);
  check(/pi-bridge\.py/.test(without.bridge) && !/--net/.test(without.bridge) && /--net/.test(started(join(temp, 'no-such-flag'), join(temp, 'flag-there')).bridge),
    'autostart: the bridge gets --net only while the card has the file', without.bridge);
  check(!/--machine/.test(without.bridge) && started(join(temp, 'no-such-flag'), undefined, join(temp, 'flag-there')).bridge.includes(`--machine ${join(temp, 'flag-there')}`),
    'autostart: the bridge gets the machine file only while the card has one', without.bridge);
}

}

if (only('demos')) {                             // part 4, not indented
// ---------------------------------------------------------------- 4. demos and show
// A throwaway repository: this project's committed files for the card, the working kiosk settings, and a page error the
// test plants on the New colours button.
const planted = newFolder('planted');
{
  const names = ['index.html', 'app', 'core', 'roms', 'demos', 'manual', 'pi', 'tools/pi-bridge.py', 'tools/pi_net.py', 'LICENSE', 'CREDITS.md'];
  const archive = execFileSync('git', ['-C', ROOT, 'archive', '--format=tar', 'HEAD', '--', ...names], { maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-', '-C', planted], { input: archive });
  write(join(planted, 'pi/labwc/autostart'), readFileSync(join(ROOT, 'pi/labwc/autostart'), 'utf8'));
  const main = join(planted, 'app/main.js');
  write(main, `${readFileSync(main, 'utf8')}\naddEventListener('click', (e) => { if (e.target.id === 'demo-colours') console.error('made by the test'); }, true);\n`);
  const there = (...args) => execFileSync('git', ['-C', planted, '-c', 'user.name=test', '-c', 'user.email=test@localhost', ...args], { stdio: 'pipe' });
  there('init', '-q'); there('add', '-A'); there('commit', '-q', '-m', 'planted');
}
// Not spawnSync: the stand-in Pi's browser talks to this process while the kit runs.
// `during(text, child)` sees the output as it grows (to interrupt a run).
function kitAsync(words, env, during = null) {
  return new Promise((resolve) => {
    const child = spawn('node', [KIT, ...words], { env: { ...process.env, ...env }, detached: true });
    groups.add(child.pid);
    let text = '';
    child.stdout.on('data', (d) => { text += d; during?.(text, child); });
    child.stderr.on('data', (d) => { text += d; });
    const timer = setTimeout(() => endGroup(child.pid), 400000);
    child.on('exit', () => endGroup(child.pid));             // nothing it started outlives it
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, text }); });
  });
}
const reportIn = (folder) => {
  const run = existsSync(folder) ? readdirSync(folder).filter((n) => n !== 'show').sort().at(-1) : null;
  const file = run ? join(folder, run, 'report.md') : '';           // none if the kit was ended before its first save
  return run ? { folder: join(folder, run), text: existsSync(file) ? readFileSync(file, 'utf8') : '' } : { folder, text: '' };
};

{
  const out = newFolder('out');
  const r = await kitAsync(['demos', '--local', 'memory', 'colours', '--seconds', '5'], { TS2068_REPO: planted, TS2068_LOCAL_BASE: newCard(), TS2068_OUT: out });
  const report = reportIn(out);
  check(r.code === 0 && report.text.startsWith('this computer, not a Pi 400'), 'demos --local: a report that says it is no Pi', r.text);
  check(['idle', 'memory', 'colours'].every((n) => existsSync(join(report.folder, `${n}.png`))), 'a picture for idle and each demo', r.text);
  check(/\| idle \| - \| \d+ \(\d+\) \| [\d.]+ \/ [\d.]+ \|/.test(report.text) && /\| Added memory \| [\d.]+ \| \d+ /.test(report.text), 'load time, speed and spare are there', report.text);
  check(/times real speed, with video:/.test(report.text), 'the speed page\'s text is kept', report.text);
  check(/\| New colours \|.*\*\*look\*\* \|/.test(report.text) && /New colours: made by the test/.test(report.text), 'a page error shows as look, with its text', report.text);
}

{
  // The stand-in Pi: its card, its list of processes (made-up folders: no real process is looked at or signalled),
  // its kiosk programs, and headless Chrome as its browser.
  const forward = join(temp, 'forward.mjs');
  write(forward, `import { createServer, connect } from 'node:net';
const [from, to] = process.argv.slice(2).map(Number);
createServer((a) => { const b = connect(to, '127.0.0.1'); a.pipe(b).pipe(a); a.on('error', () => b.destroy()); b.on('error', () => a.destroy()); }).listen(from, '127.0.0.1');
`);
  const bin = stubs({
    ssh: `forward=; tunnel=
for word; do case "$word" in -N) tunnel=1 ;; 127.0.0.1:*:127.0.0.1:9222) forward=$word ;; esac; last=$word; done
if [ -n "$tunnel" ]; then port=\${forward#127.0.0.1:}; exec node ${forward} "\${port%%:*}" "$(cat "$FAKE/chrome-port")"; fi
exec bash -c "$last"`,
    sudo: '[ "$1" = -n ] && shift\nexec "$@"',
    systemctl: `case "$1" in
  cat) echo "ExecStart=/usr/bin/labwc -C $TS2068_BASE/${NAME}/pi/labwc" ;;
  stop) echo stop >> "$FAKE/service"; rm -f "$FAKE/port" ;;
  start) echo start >> "$FAKE/service"; [ ! -e "$TS2068_FLAG" ] || [ -e "$FAKE/nodebug" ] || : > "$FAKE/port" ;;
  reboot) echo reboot >> "$FAKE/reboots"; rm -f "$FAKE/flag" "$FAKE/port"; date +%s%N > "$FAKE/boot_id" ;;
esac`,
    findmnt: 'case "$*" in *FSTYPE*) echo vfat ;; *) echo rw ;; esac',
    ss: `echo "State Recv-Q Send-Q Local Peer"
[ ! -e "$FAKE/port" ] || echo "LISTEN 0 10 127.0.0.1:9222 0.0.0.0:*"
[ ! -e "$FAKE/exposed" ] || [ ! -e "$FAKE/port" ] || echo "LISTEN 0 10 0.0.0.0:9222 0.0.0.0:*"`,
    // Ends a made-up process: removes its folder in the made-up list.
    kill: 'echo "$2" >> "$FAKE/killed"\nrm -rf "${TS2068_PROC:?}/${2:?}"',
  });
  const key = join(temp, 'key');
  write(key, 'not a real key\n');
  const freePort = await new Promise((resolve) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

  const base = newCard(), fake = newFolder('fake'), out = newFolder('out'), proc = newFolder('proc');
  const processes = () => {
    for (const [pid, comm, ...words] of [[101, 'labwc', 'labwc'], [102, 'swaybg', 'swaybg'],
      [103, 'chromium', 'chromium', '--user-data-dir=/home/x/.chromium-kiosk'], [104, 'python3', 'python3', `/boot/firmware/${NAME}/tools/pi-bridge.py`],
      [105, 'sh', 'sh', '-c', 'a script that names chromium-kiosk and pi-bridge.py'], [106, 'chromium', 'chromium', '--user-data-dir=/home/x/other'],
      [107, 'python3', 'python3', '-c', 'something else']]) {
      write(join(proc, `${pid}`, 'comm'), `${comm}\n`);
      write(join(proc, `${pid}`, 'cmdline'), `${words.join('\0')}\0`);
    }
  };
  write(join(fake, 'boot_id'), 'first\n');
  const env = {
    FAKE: fake, PATH: `${bin}:${process.env.PATH}`, TS2068_REPO: planted, TS2068_SSH: join(bin, 'ssh'), TS2068_SYSTEMCTL: join(bin, 'systemctl'),
    TS2068_PROC: proc, TS2068_KILL: join(bin, 'kill'), TS2068_BASE: base, TS2068_FLAG: join(fake, 'flag'), TS2068_BOOTID: join(fake, 'boot_id'),
    TS2068_DROP: join(fake, 'drop'), TS2068_POLL_MS: '50', TS2068_WAIT_S: '30', TS2068_DEBUG_WAIT: '10', TS2068_OUT: out,
    TS2068_TUNNEL_PORT: String(freePort), TS2068_URL: `file://${at(base)}/index.html`,
    TS2068_SPEED_PAGE: '0',                      // minutes of measuring that only the --local run above reads
  };
  const onPi = (words, during) => kitAsync([...words, '--pi', 'someone@pi.invalid', '--key', key], env, during);
  const lines = (name) => (existsSync(join(fake, name)) ? readFileSync(join(fake, name), 'utf8').trim().split('\n') : []);
  const clear = () => { for (const name of ['killed', 'service', 'reboots', 'port', 'flag']) rmSync(join(fake, name), { force: true }); processes(); };

  // The old copy on the card cannot do debugging: nothing happens.
  clear();
  let r = await onPi(['demos', 'memory']);
  check(r.code === 1 && /too old for this[\s\S]*copy/.test(r.text) && !lines('killed').length && !lines('service').length && !lines('reboots').length && !existsSync(join(fake, 'flag')),
    'demos on an old copy says "run copy first" and touches nothing', r.text);

  r = await onPi(['copy']);
  check(r.code === 0, 'the stand-in Pi takes the copy', r.text);
  // Its kiosk: the card's own page server and a browser on it.
  const bridge = spawn('python3', ['-B', join(at(base), 'tools/pi-bridge.py'), '--port', '0']);
  enders.push(() => bridge.kill('SIGKILL'));
  const url = await new Promise((resolve) => { let text = ''; bridge.stdout.on('data', (d) => { text += d; const m = text.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) resolve(m[0]); }); });
  const chrome = await launchChrome({ width: 1920, height: 1080, page: `${url}?appliance` });
  enders.push(() => { chrome.stop(); chrome.remove(); });
  write(join(fake, 'chrome-port'), `${new URL(chrome.httpBase).port}\n`);
  env.TS2068_URL = `${url}index.html`;
  try {
    clear();
    r = await onPi(['demos', 'memory', '--seconds', '3']);
    const report = reportIn(out);
    check(r.code === 0 && /\| Added memory \| [\d.]+ \| \d+ /.test(report.text) && !report.text.startsWith('this computer'), 'demos through the stand-in tunnel writes its report', r.text);
    check(lines('killed').sort().join() === '101,102,103,104', `only the kiosk's own programs are ended (${lines('killed').join()})`, r.text);
    check(lines('service').join() === 'stop,start' && lines('reboots').length === 1 && /Debugging is off/.test(r.text) && !existsSync(join(fake, 'flag')),
      'the kiosk is restarted once with debugging, and the Pi restarted at the end', r.text);

    clear();
    r = await onPi(['show', 'memory']);
    check(r.code === 0 && /Debugging stays on/.test(r.text) && existsSync(join(fake, 'flag')) && !lines('reboots').length, 'show leaves the demo and debugging on', r.text);
    rmSync(join(fake, 'service'), { force: true });
    r = await onPi(['show', 'speed']);
    check(r.code === 0 && !lines('service').length, 'a second show does not restart the kiosk', r.text);
    r = await onPi(['check']);
    check(/debugging: ON/.test(r.text), 'check says debugging is on', r.text);
    r = await onPi(['off']);
    check(r.code === 0 && /Debugging is off/.test(r.text), 'off ends it', r.text);

    // Ctrl+C in the middle of a measurement.
    clear();
    let sent = false;
    r = await onPi(['demos', 'memory', '--seconds', '120'], (text, child) => { if (!sent && /Idle at the BASIC prompt/.test(text)) { sent = true; child.kill('SIGINT'); } });
    check(r.code === 1 && /stopped by you/.test(r.text) && lines('reboots').length === 1 && /Debugging is off/.test(r.text) && !existsSync(join(fake, 'flag')),
      'Ctrl+C still restarts the Pi, debugging off', r.text);

    // The tunnel leads nowhere: the Pi is restarted all the same.
    clear();
    write(join(fake, 'chrome-port'), '1\n');
    r = await onPi(['demos', 'memory', '--seconds', '3']);
    check(r.code === 1 && /could not reach the Pi's browser/.test(r.text) && lines('reboots').length === 1 && /Debugging is off/.test(r.text), 'no tunnel: debugging is turned off again', r.text);
  } finally {
    chrome.stop();
    bridge.kill('SIGKILL');
    setTimeout(chrome.remove, 200);
  }

  env.TS2068_URL = `file://${at(base)}/index.html`;
  const fails = async (name, mark, pattern) => {
    clear();
    write(join(fake, mark), '');
    const result = await onPi(['demos', 'memory']);
    rmSync(join(fake, mark));
    check(result.code === 1 && pattern.test(result.text) && /could not be turned on; the 2068 has been restarted/.test(result.text)
      && lines('reboots').length >= 1 && !existsSync(join(fake, 'flag')), name, result.text);
  };
  await fails('a kiosk that does not come back: restarted', 'nodebug', /did not come back with debugging/);
  await fails('a debugging port open to the network: restarted at once', 'exposed', /open to the network/);

  clear();
  r = await onPi(['show', 'nosuchdemo']);
  check(r.code === 1 && /there is no demo "nosuchdemo"[\s\S]*motion/.test(r.text) && !lines('service').length && !lines('reboots').length, 'an unknown demo does nothing', r.text);
}
}

rmSync(temp, { recursive: true, force: true });
done();
