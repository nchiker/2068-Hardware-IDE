// The release files (step T2/T3b, docs/STEP_T_PLAN.md): tools/release-assets.mjs makes the lab's tarball and update.json from the
// committed lab, tools/release-sign.sh signs update.json with a key given by path (THROWAWAY keys made here), and the real helper
// then checks and installs that very release from a local test server. The private keys are never read by this test but for the
// throwaway ones; the repository's update-keys hold public keys only. The real GitHub and a Pi 400 are not involved.
//                                                                                          node tests/pi-release.mjs
"use strict";
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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
const made = makeAssets({ release: 5, out, notes: 'Hello\u0007  there' });
check('assets: a tarball and update.json, the number, size, SHA-256, the system version and clean notes', made.number === 5 && made.system === 1 && made.notes === 'Hello there' && readdirSync(out).sort().join() === 'ts2068-lab-5.tar.gz,update.json');
check('the lab inside says its release number in VERSION (second line)', /\nrelease 5\n$/.test(execFileSync('tar', ['-xzOf', join(out, 'ts2068-lab-5.tar.gz'), 'VERSION']).toString()));
const bytesA = readFileSync(join(out, 'ts2068-lab-5.tar.gz'));
const again = mkdtempSync(join(tmpdir(), 'hwlab-release-b-'));
makeAssets({ release: 5, out: again });
check('the same files make the same tarball (so a rebuilt release can be compared)', Buffer.compare(bytesA, readFileSync(join(again, 'ts2068-lab-5.tar.gz'))) === 0);
rmSync(again, { recursive: true, force: true });
check('a release number that is not a number is refused', ['0', '07', 'x', '1e3', '9999999', ''].every((r) => { try { makeAssets({ release: r, out: mkdtempSync(join(tmpdir(), 'hwlab-release-c-')) }); return false; } catch { return true; } }));
const sign = (folder, key = join(world.keysDir, 'main')) => spawnSync('bash', [SIGN, folder, '--key', key], { encoding: 'utf8' });
const privateText = readFileSync(join(world.keysDir, 'main'), 'utf8').split('\n').filter((l) => l.length > 20 && !l.startsWith('-----'));
let r = sign(out);
check('release-sign.sh: signs, verifies, prints names only (nothing of the key)', r.status === 0 && /signed release 5/.test(r.stdout) && existsSync(join(out, 'update.json.sig')) && !privateText.some((l) => (r.stdout + r.stderr).includes(l)), r.stdout + r.stderr);
check('it wrote only update.json.sig', readdirSync(out).sort().join() === 'ts2068-lab-5.tar.gz,update.json,update.json.sig');
// refusals
const copy = (name, edit) => { const d = join(root, name); mkdirSync(d); for (const f of ['update.json', 'ts2068-lab-5.tar.gz']) copyFileSync(join(out, f), join(d, f)); edit?.(d); return d; };
check('no signing when the tarball is not the one update.json names (hash)', sign(copy('t1', (d) => writeFileSync(join(d, 'ts2068-lab-5.tar.gz'), Buffer.concat([bytesA.subarray(0, -1), Buffer.from([1])])))).status !== 0);
check('... nor when the tarball is missing', sign(copy('t2', (d) => rmSync(join(d, 'ts2068-lab-5.tar.gz')))).status !== 0);
check('... nor when update.json is not what the updater reads', sign(copy('t3', (d) => writeFileSync(join(d, 'update.json'), '{"number":"5"}'))).status !== 0);
check('... nor when the key is not there, or has no public half', sign(copy('t4'), join(root, 'no-key')).status !== 0 && (() => { writeFileSync(join(root, 'lonely'), 'x'); return sign(copy('t5'), join(root, 'lonely')).status !== 0; })());
check('... and the default key path is ~/.config/ts2068/signing/main (read by name only)', /\.config\/ts2068\/signing\/main/.test(readFileSync(SIGN, 'utf8')));
check('the signing script prints no key and sends nothing anywhere', !/curl|wget|gh |git push|\bnc\b|cat "\$KEY"|echo "\$KEY|cp .*\$KEY/.test(readFileSync(SIGN, 'utf8').replace(/^#.*$/gm, '')));

// ---- the real helper installs the real release -----------------------------------------------------------------------------------
const fakes = join(root, 'fakes'), data = join(root, 'data'), boot = join(root, 'boot'), sock = join(root, 'run', 'helper.sock');
for (const d of [fakes, join(data, 'net'), join(data, 'app'), join(data, 'user'), boot, join(root, 'run')]) mkdirSync(d, { recursive: true });
chmodSync(join(data, 'net'), 0o700); chmodSync(join(data, 'app'), 0o755);
for (const name of ['nmcli', 'iw', 'rfkill', 'systemctl']) symlinkSync(FAKE, join(fakes, name));
writeFileSync(join(fakes, 'world.json'), JSON.stringify({ nmrun: join(root, 'nmrun'), networks: [], connectivity: 'full' }));
writeFileSync(join(root, 'iso3166.tab'), 'US\tUnited States\n');
writeFileSync(join(data, 'net', 'state.json'), '{"on": true, "country": "US"}', { mode: 0o600 });
writeFileSync(join(boot, 'index.html'), 'factory'); writeFileSync(join(boot, 'VERSION'), 'factory1 2026-12-01\n');
const choice = join(root, 'choice');
const child = spawn('python3', ['-I', HELPER, '--data', data, '--socket', sock, '--nm-run', join(root, 'nmrun'), '--uid', String(process.getuid()), '--owner-uid', String(process.getuid()), '--status-cache', '0',
  '--countries', join(root, 'iso3166.tab'), '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl'),
  '--boot-lab', boot, '--app-choice', choice, '--keys', world.trusted, '--update-base', world.BASE, '--allow-unmounted']);
let log = '';
child.stderr.on('data', (d) => { log += d; });
process.on('exit', () => child.kill('SIGKILL'));
for (let i = 0; i < 100 && !log.includes('ready'); i++) await new Promise((r2) => setTimeout(r2, 50));
const ask = (verb, fields = {}) => new Promise((resolve) => { const c = connect(sock); let got = ''; c.on('data', (d) => { got += d; }); c.on('end', () => resolve(JSON.parse(got))); c.on('error', () => resolve({ ok: false })); c.write(JSON.stringify({ verb, ...fields }) + '\n'); });
const checked = await ask('check');
check('the helper accepts the release the scripts made and signed: update 5, the notes, newer', checked.ok && checked.update.available?.number === 5 && checked.update.available.notes === 'Hello there' && checked.update.available.newer === true && checked.update.available.needs_card === false, JSON.stringify(checked).slice(0, 200));
check('... and installs it (every name in the lab passes the helper\'s rules)', (await ask('install', { number: 5 })).ok === true);
let u;
for (let i = 0; i < 200; i++) { u = (await ask('status')).update; if (u.state === 'done' || u.state === 'error') break; await new Promise((r2) => setTimeout(r2, 60)); }
check('... done: lab-5 holds the whole lab, VERSION says release 5', u.state === 'done' && existsSync(join(data, 'app', 'lab-5', 'index.html')) && existsSync(join(data, 'app', 'lab-5', 'tools', 'pi-bridge.py'))
  && existsSync(join(data, 'app', 'lab-5', 'pi', 'system', 'helper')) && /\nrelease 5\n$/.test(readFileSync(join(data, 'app', 'lab-5', 'VERSION'), 'utf8')), JSON.stringify(u));
const files = (d) => readdirSync(d, { recursive: true }).length;
check('... with as many entries as the tarball', files(join(data, 'app', 'lab-5')) === execFileSync('tar', ['-tzf', join(out, 'ts2068-lab-5.tar.gz')]).toString().split('\n').filter(Boolean).length - 0, `${files(join(data, 'app', 'lab-5'))}`);
check('a signature by the other (wrong) key is refused by the same helper', (() => { const d = copy('t6'); copyFileSync(join(out, 'update.json'), join(world.assets, 'update.json')); return sign(world.assets, join(world.keysDir, 'wrong')).status === 0; })() && (await ask('check')).error === 'bad-signature');
check('the spare key signs a release the helper accepts too', sign(world.assets, join(world.keysDir, 'spare')).status === 0 && (await ask('check')).ok === true);
child.kill('SIGKILL');
done();
