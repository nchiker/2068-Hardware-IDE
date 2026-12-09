// The release files (step T2/T3b, docs/STEP_T_PLAN.md): tools/release-assets.mjs makes the lab's tarball and update.json from the
// committed lab, tools/release-sign.sh signs update.json with a key given by path (THROWAWAY keys made here), and the real helper
// then checks and installs that very release from a local test server. The private keys are never read by this test but for the
// throwaway ones; the repository's update-keys hold public keys only. The real GitHub and a Pi 400 are not involved.
//                                                                                          node tests/pi-release.mjs
"use strict";
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeAssets } from '../tools/release-assets.mjs';
import { updateWorld } from './update-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HELPER = join(ROOT, 'pi/system/helper');
const FAKE = join(ROOT, 'tests/fake-nm.py');
const SIGN = join(ROOT, 'tools/release-sign.sh');
const root = mkdtempSync(join(tmpdir(), 'hwlab-release-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));

// ---- the keys in the repository: public, two, valid ssh keys --------------------------------------------------------------
const repoKeys = readFileSync(join(ROOT, 'pi/system/update-keys'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
check('update-keys: two lines, both namespace-limited ssh-ed25519 public keys', repoKeys.length === 2 && repoKeys.every((l) => /^ts2068-update namespaces="ts2068-update" ssh-ed25519 AAAA[A-Za-z0-9+/=]+$/.test(l)));
const fingerprints = repoKeys.map((l) => { const f = join(root, 'k.pub'); writeFileSync(f, l.split(' ').slice(2).join(' ') + '\n'); return execFileSync('ssh-keygen', ['-l', '-f', f]).toString().split(' ')[1]; });
check('... which are two different keys', fingerprints.length === 2 && fingerprints[0] !== fingerprints[1] && fingerprints.every((f) => f.startsWith('SHA256:')));
check('no private key text anywhere in the repository files for updates', !/PRIVATE KEY/.test(readFileSync(join(ROOT, 'pi/system/update-keys'), 'utf8')));

// ---- assets, signed, then installed --------------------------------------------------------------------------------------------
const world = await updateWorld(root);
process.on('exit', () => world.close());
const out = world.assets;
for (const f of readdirSync(out)) rmSync(join(out, f));
const HEAD = execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD']).toString().trim();
const made = makeAssets({ release: 5, out, notes: 'Hello\u0007  there' });
check('assets: a tarball and update.json, the number, size, SHA-256, the system version and clean notes', made.number === 5 && made.system === 1 && made.notes === 'Hello there' && readdirSync(out).sort().join() === 'ts2068-lab-5.tar.gz,update.json');
check('the lab inside says its release number in VERSION (second line)', /\nrelease 5\n$/.test(execFileSync('tar', ['-xzOf', join(out, 'ts2068-lab-5.tar.gz'), 'VERSION']).toString()));
const bytesA = readFileSync(join(out, 'ts2068-lab-5.tar.gz'));
const again = mkdtempSync(join(tmpdir(), 'hwlab-release-b-'));
makeAssets({ release: 5, out: again });
check('the same files make the same tarball (so a rebuilt release can be compared)', Buffer.compare(bytesA, readFileSync(join(again, 'ts2068-lab-5.tar.gz'))) === 0);
rmSync(again, { recursive: true, force: true });
// Another umask (the unpacked files would be 600/700 without the normal modes), and a build from a named commit: the same bytes.
const odd = mkdtempSync(join(tmpdir(), 'hwlab-release-d-')), fromCommit = mkdtempSync(join(tmpdir(), 'hwlab-release-e-'));
const underUmask = spawnSync('sh', ['-c', 'umask 077; exec node "$0" --release 5 --out "$1" --notes "Hello there"', join(ROOT, 'tools/release-assets.mjs'), odd], { encoding: 'utf8' });
const byCommit = spawnSync('node', [join(ROOT, 'tools/release-assets.mjs'), '--release', '5', '--out', fromCommit, '--notes', 'Hello there', '--commit', HEAD], { encoding: 'utf8' });
check('built under umask 077: the same bytes (tarball and update.json)', underUmask.status === 0 && Buffer.compare(bytesA, readFileSync(join(odd, 'ts2068-lab-5.tar.gz'))) === 0 && readFileSync(join(odd, 'update.json'), 'utf8') === readFileSync(join(out, 'update.json'), 'utf8'), underUmask.stderr);
check('built from the named commit (a clone with HEAD there): the same bytes', byCommit.status === 0 && Buffer.compare(bytesA, readFileSync(join(fromCommit, 'ts2068-lab-5.tar.gz'))) === 0, byCommit.stderr);
const listing = execFileSync('tar', ['-tvzf', join(out, 'ts2068-lab-5.tar.gz')], { env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } }).toString().split('\n').filter(Boolean);
check('every entry: owner 0/0, modes drwxr-xr-x, -rw-r--r-- or -rwxr-xr-x, time 1970, names sorted at the top', listing.every((l) => /^(d[r-][w-][x-]r-xr-x|-rw[-x]r--r--|-rw[xs-]r-[xs-]r-[xs-]) 0\/0 /.test(l) && / 1970-01-01 00:00 /.test(l)) && !listing.some((l) => /rw-------|rwx------/.test(l)), listing.slice(0, 3).join(' | '));
for (const d of [odd, fromCommit]) rmSync(d, { recursive: true, force: true });
check('a commit that is not in the repository, or not a full name: refused', ['0'.repeat(40), 'HEAD', 'abc'].every((c) => { const d = mkdtempSync(join(tmpdir(), 'hwlab-release-f-')); const r = spawnSync('node', [join(ROOT, 'tools/release-assets.mjs'), '--release', '5', '--out', d, '--commit', c], { encoding: 'utf8' }); rmSync(d, { recursive: true, force: true }); return r.status !== 0; }));
check('a release number that is not a number is refused', ['0', '07', 'x', '1e3', '9999999', ''].every((r) => { try { makeAssets({ release: r, out: mkdtempSync(join(tmpdir(), 'hwlab-release-c-')) }); return false; } catch { return true; } }));
const sign = (folder, key = join(world.keysDir, 'main'), commit = HEAD, extra = []) => spawnSync('bash', [SIGN, folder, '--commit', commit, '--key', key, '--keys', world.trusted, ...extra], { encoding: 'utf8' });
const privateText = readFileSync(join(world.keysDir, 'main'), 'utf8').split('\n').filter((l) => l.length > 20 && !l.startsWith('-----'));
let r = sign(out);
const local = join(out, 'local');
check('release-sign.sh: rebuilds from the commit, signs its own file, verifies against the cards\' key list, prints names only', r.status === 0 && /signed release 5/.test(r.stdout) && existsSync(join(local, 'update.json.sig')) && !privateText.some((l) => (r.stdout + r.stderr).includes(l)), r.stdout + r.stderr);
check('it wrote only local/ (the tarball and update.json it built, and update.json.sig); the draft files are untouched', readdirSync(out).sort().join() === 'local,ts2068-lab-5.tar.gz,update.json' && readdirSync(local).sort().join() === 'ts2068-lab-5.tar.gz,update.json,update.json.sig'
  && Buffer.compare(readFileSync(join(local, 'ts2068-lab-5.tar.gz')), bytesA) === 0);
check('the signature is over the locally built update.json and passes ssh-keygen against the key list', spawnSync('sh', ['-c', 'ssh-keygen -Y verify -f "$0" -I ts2068-update -n ts2068-update -s "$1/update.json.sig" < "$1/update.json"', world.trusted, local]).status === 0);
// refusals
const copy = (name, edit) => { const d = join(root, name); mkdirSync(d); for (const f of ['update.json', 'ts2068-lab-5.tar.gz']) copyFileSync(join(out, f), join(d, f)); edit?.(d); return d; };
const noSig = (d) => !existsSync(join(d, 'local', 'update.json.sig'));
let d1 = copy('t1', (d) => writeFileSync(join(d, 'ts2068-lab-5.tar.gz'), Buffer.concat([bytesA.subarray(0, -1), Buffer.from([1])])));
check('no signing when the draft tarball is not the one its update.json names (hash)', sign(d1).status !== 0 && noSig(d1));
check('... nor when the tarball is missing', sign(copy('t2', (d) => rmSync(join(d, 'ts2068-lab-5.tar.gz')))).status !== 0);
check('... nor when update.json is not what the updater reads', sign(copy('t3', (d) => writeFileSync(join(d, 'update.json'), '{"number":"5"}'))).status !== 0);
check('... nor when the key is not there', sign(copy('t4'), join(root, 'no-key')).status !== 0);
// A draft GitHub built wrongly (or a tampered one): a tarball with an extra file whose update.json is consistent with it. The script rebuilds from the commit and the bytes differ.
const forged = copy('t7', (d) => {
  const bytes = Buffer.concat([bytesA, Buffer.from('trailing bytes')]);               // still a gzip (trailing garbage), a different SHA-256
  writeFileSync(join(d, 'ts2068-lab-5.tar.gz'), bytes);
  const j = JSON.parse(readFileSync(join(d, 'update.json'), 'utf8'));
  writeFileSync(join(d, 'update.json'), JSON.stringify({ ...j, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }) + '\n');
});
r = sign(forged);
check('a draft whose tarball is not what the commit builds to: NOT signed ("not the draft\'s"), no signature file', r.status !== 0 && /NOT the draft's/.test(r.stderr) && noSig(forged), r.stderr);
const older = copy('t8');
r = sign(older, join(world.keysDir, 'main'), execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD~1']).toString().trim());
check('... nor when the commit named is another one', r.status !== 0 && /NOT the draft's/.test(r.stderr) && noSig(older), r.stderr);
check('... nor with no commit, a short one or one that is not there', [[], ['--commit', 'abc'], ['--commit', '0'.repeat(40)]].every((extra, i) => { const d = copy(`t9${i}`); const args = [SIGN, d, '--key', join(world.keysDir, 'main'), '--keys', world.trusted, ...extra]; return spawnSync('bash', args, { encoding: 'utf8' }).status !== 0 && noSig(d); }));
const wrongKey = copy('t10');
r = sign(wrongKey, join(world.keysDir, 'wrong'));
check('a key the cards do not trust: refused after signing ("does not verify against ... the keys the cards trust") and the signature is removed', r.status !== 0 && /the keys the cards trust/.test(r.stderr) && noSig(wrongKey), r.stderr);
const solo = join(root, 'solo-key'); copyFileSync(join(world.keysDir, 'spare'), solo); chmodSync(solo, 0o600);
const soloDir = copy('t11');
check('the key\'s own .pub is not needed (the check is against the cards\' list); the spare key signs too', sign(soloDir, solo).status === 0 && !existsSync(`${solo}.pub`) && existsSync(join(soloDir, 'local', 'update.json.sig')));
check('... and the default key path is ~/.config/ts2068/signing/main (read by name only)', /\.config\/ts2068\/signing\/main/.test(readFileSync(SIGN, 'utf8')));
check('the signing script verifies against pi/system/update-keys by default and uses the helper\'s own checks', /KEYS=\$REPO\/pi\/system\/update-keys/.test(readFileSync(SIGN, 'utf8')) && /unpack_archive/.test(readFileSync(SIGN, 'utf8')) && /parse_update/.test(readFileSync(SIGN, 'utf8')) && !/\.pub/.test(readFileSync(SIGN, 'utf8').replace(/^#.*$/gm, '')));
check('the signing script prints no key and sends nothing anywhere', !/curl|wget|gh |git push|\bnc\b|cat "\$KEY"|echo "\$KEY|cp .*\$KEY/.test(readFileSync(SIGN, 'utf8').replace(/^#.*$/gm, '')));
// A release file the helper would refuse to unpack must not be signed: the script runs the helper's unpack_archive on it (here directly).
const hostile = spawnSync('python3', ['-I', '-c', String.raw`
import importlib.machinery, importlib.util, io, os, sys, tarfile, tempfile
loader = importlib.machinery.SourceFileLoader('h', sys.argv[1]); h = importlib.util.module_from_spec(importlib.util.spec_from_loader('h', loader)); loader.exec_module(h)
def make(version):
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode='w:gz') as t:
        for name, data in (('index.html', b'x'), ('VERSION', version)):
            ti = tarfile.TarInfo(name); ti.size = len(data); t.addfile(ti, io.BytesIO(data))
    return b.getvalue()
res = []
for version in (b'abc\nrelease 5\n', b'abc\n', b'abc\nrelease 6\n'):
    with tempfile.TemporaryDirectory() as f:
        p = os.path.join(f, 't.tar.gz'); open(p, 'wb').write(make(version))
        try: h.unpack_archive(p, os.path.join(f, 'tree'), 5); res.append('ok')
        except h.Refused as e: res.append(e.why)
print(' '.join(res))`, HELPER], { encoding: 'utf8' });
check('the helper\'s unpack_archive (used by the script) takes "release 5" for release 5 and refuses a VERSION with no or another release', hostile.stdout.trim() === 'ok bad-archive bad-archive', hostile.stdout + hostile.stderr);

// ---- the real helper installs the real release -----------------------------------------------------------------------------------
const fakes = join(root, 'fakes'), data = join(root, 'data'), boot = join(root, 'boot'), sock = join(root, 'run', 'helper.sock');
for (const d of [fakes, join(data, 'net'), join(data, 'app'), join(data, 'user'), boot, join(root, 'run')]) mkdirSync(d, { recursive: true });
chmodSync(data, 0o755); chmodSync(join(data, 'net'), 0o700); chmodSync(join(data, 'app'), 0o755);
for (const name of ['nmcli', 'iw', 'rfkill', 'systemctl']) symlinkSync(FAKE, join(fakes, name));
writeFileSync(join(fakes, 'world.json'), JSON.stringify({ nmrun: join(root, 'nmrun'), networks: [], connectivity: 'full' }));
writeFileSync(join(root, 'iso3166.tab'), 'US\tUnited States\n');
writeFileSync(join(data, 'net', 'state.json'), '{"on": true, "country": "US"}', { mode: 0o600 });
writeFileSync(join(boot, 'index.html'), 'factory'); writeFileSync(join(boot, 'VERSION'), 'factory1 2026-12-01\n');
const choice = join(root, 'choice');
// Under umask 077, as the service runs it (UMask=0077).
const child = spawn('sh', ['-c', 'umask 077; exec python3 -I "$@"', 'sh', HELPER, '--data', data, '--socket', sock, '--nm-run', join(root, 'nmrun'), '--uid', String(process.getuid()), '--owner-uid', String(process.getuid()), '--status-cache', '0',
  '--countries', join(root, 'iso3166.tab'), '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl'),
  '--boot-lab', boot, '--app-choice', choice, '--keys', world.trusted, '--update-base', world.BASE, '--allow-unmounted']);
let log = '';
child.stderr.on('data', (d) => { log += d; });
process.on('exit', () => child.kill('SIGKILL'));
for (let i = 0; i < 100 && !log.includes('ready'); i++) await new Promise((r2) => setTimeout(r2, 50));
const ask = (verb, fields = {}) => new Promise((resolve) => { const c = connect(sock); let got = ''; c.on('data', (d) => { got += d; }); c.on('end', () => resolve(JSON.parse(got))); c.on('error', () => resolve({ ok: false })); c.write(JSON.stringify({ verb, ...fields }) + '\n'); });
copyFileSync(join(local, 'update.json.sig'), join(world.assets, 'update.json.sig'));
const checked = await ask('check');
check('the helper accepts the release the scripts made and signed: update 5, the notes, newer', checked.ok && checked.update.available?.number === 5 && checked.update.available.notes === 'Hello there' && checked.update.available.newer === true && checked.update.available.needs_card === false, JSON.stringify(checked).slice(0, 200));
check('... and installs it (every name in the lab passes the helper\'s rules)', (await ask('install', { number: 5 })).ok === true);
let u;
for (let i = 0; i < 200; i++) { u = (await ask('status')).update; if (u.state === 'done' || u.state === 'error') break; await new Promise((r2) => setTimeout(r2, 60)); }
check('... done: lab-5 holds the whole lab, VERSION says release 5', u.state === 'done' && existsSync(join(data, 'app', 'lab-5', 'index.html')) && existsSync(join(data, 'app', 'lab-5', 'tools', 'pi-bridge.py'))
  && existsSync(join(data, 'app', 'lab-5', 'pi', 'system', 'helper')) && /\nrelease 5\n$/.test(readFileSync(join(data, 'app', 'lab-5', 'VERSION'), 'utf8')), JSON.stringify(u));
check('... and the kiosk\'s user can walk it (the helper ran under umask 077): lab-5 and the folders in it 755, files 644 or 755', readdirSync(join(data, 'app', 'lab-5'), { recursive: true, withFileTypes: true }).every((e) => { const m = statSync(join(e.parentPath, e.name)).mode & 0o777; return e.isDirectory() ? m === 0o755 : (m & 0o644) === 0o644 && (m & 0o022) === 0; }) && (statSync(join(data, 'app', 'lab-5')).mode & 0o777) === 0o755);
const files = (d) => readdirSync(d, { recursive: true }).length;
check('... with as many entries as the tarball', files(join(data, 'app', 'lab-5')) === execFileSync('tar', ['-tzf', join(out, 'ts2068-lab-5.tar.gz')]).toString().split('\n').filter(Boolean).length - 0, `${files(join(data, 'app', 'lab-5'))}`);
rmSync(join(world.assets, 'update.json.sig'));
execFileSync('ssh-keygen', ['-q', '-Y', 'sign', '-n', 'ts2068-update', '-f', join(world.keysDir, 'wrong'), join(world.assets, 'update.json')]);
check('a signature by a key that is not trusted (made by hand) is refused by the same helper', (await ask('check')).error === 'bad-signature');
child.kill('SIGKILL');
done();
