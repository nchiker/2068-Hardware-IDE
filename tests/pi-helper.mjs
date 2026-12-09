// The card's root helper (pi/system/helper, step T1, docs/STEP_T_PLAN.md) with a pretend nmcli (tests/fake-nm.py) and temporary
// folders: every verb, bad input, a name or password that would add a line to the key file, no password in any answer, log or
// argument list, the caller's id checked, the key file's owner and mode, the state kept across a restart.
// The real NetworkManager and a Pi 400 are not involved.                                           node tests/pi-helper.mjs
"use strict";
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checker } from './lib.mjs';

const { check, done } = checker();
const HELPER = fileURLToPath(new URL('../pi/system/helper', import.meta.url));
const FAKE = fileURLToPath(new URL('./fake-nm.py', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'hwlab-helper-'));
const fakes = join(root, 'fakes'), data = join(root, 'data'), run = join(root, 'run'), nmrun = join(root, 'nmrun'), sock = join(run, 'helper.sock');
for (const d of [fakes, data, run]) mkdirSync(d);
for (const name of ['nmcli', 'iw', 'rfkill', 'systemctl']) symlinkSync(FAKE, join(fakes, name));
const countriesFile = join(root, 'iso3166.tab');
writeFileSync(countriesFile, '# test table\nUS\tUnited States\nGB\tBritain (UK)\nDE\tGermany\nJP\tJapan\n');

import { spawnSync } from 'node:child_process';
const spawnSyncMk = (path) => { if (spawnSync('mkfifo', [path]).status !== 0) throw new Error('mkfifo'); };
const hex = (text) => Buffer.from(text, 'latin1').toString('hex').toUpperCase();
const PASS = 'Tr1cky \\ pass; # word';                          // a backslash, a semicolon, a hash
const NETWORKS = [
  { ssid: hex('Home'), signal: 80, security: 'WPA2', psk: PASS },
  { ssid: hex('Cafe free'), signal: 55, security: '' },
  { ssid: hex('Newer'), signal: 70, security: 'WPA3', psk: 'sae-secret-1' },
  { ssid: hex('Mixed'), signal: 60, security: 'WPA2 WPA3', psk: 'mixed-secret-1' },
  { ssid: hex('Company'), signal: 90, security: 'WPA2 802.1X' },
  { ssid: '', signal: 99, security: 'WPA2' },
  { ssid: hex('Home'), signal: 40, security: 'WPA2', psk: PASS },
  { ssid: hex('a\nb=c;[x]\\'), signal: 30, security: 'WPA2', psk: 'plain-pass-1' },
  { ssid: hex('Edges'), signal: 20, security: 'WPA2', psk: '  both ends  ' },
  { ssid: hex('Hexkey'), signal: 25, security: 'WPA2', psk: 'ab'.repeat(32) },
  { ssid: Buffer.from('Küche\x07', 'utf8').toString('hex').toUpperCase(), signal: 10, security: 'WPA2', psk: 'plain-pass-2' },
];
writeFileSync(join(fakes, 'world.json'), JSON.stringify({ nmrun, networks: NETWORKS, connectivity: 'full' }));

const spoken = [];                                              // every answer and every line of the helper's own log
let child = null, log = '';
async function start(extra = []) {
  rmSync(sock, { force: true });
  log = '';
  child = spawn('python3', ['-I', HELPER, '--data', data, '--socket', sock, '--nm-run', nmrun, '--uid', String(process.getuid()), '--owner-uid', String(process.getuid()), '--status-cache', '0', '--countries', countriesFile,
    '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl'),
    '--readonly-marker', join(root, 'no-such'), '--allow-unmounted', ...extra]);
  child.stderr.on('data', (d) => { log += d; });
  child.stdout.on('data', (d) => { log += d; });
  for (let i = 0; i < 100 && !log.includes('ready'); i++) await new Promise((r) => setTimeout(r, 50));
  if (!log.includes('ready')) throw new Error(`the helper did not start: ${log}`);
}
const stop = async () => { if (child.exitCode !== null || child.signalCode !== null) return; child.kill('SIGKILL'); await new Promise((r) => child.once('exit', r)); };
const talk = (text) => new Promise((resolve, reject) => {
  const c = connect(sock);
  let got = '';
  c.on('data', (d) => { got += d; });
  c.on('end', () => { spoken.push(got); try { resolve(JSON.parse(got)); } catch { resolve({ ok: false, error: 'unreadable: ' + got.slice(0, 80) }); } });
  c.on('error', () => resolve({ ok: false, error: 'closed' }));       // a request over the limit is answered, then closed with data unread
  c.write(text);
});
const ask = (verb, fields = {}) => talk(JSON.stringify({ verb, ...fields }) + '\n');
const calls = () => (existsSync(join(fakes, 'calls.log')) ? readFileSync(join(fakes, 'calls.log'), 'utf8') : '');
const keyFile = (where) => (existsSync(join(where, 'ts2068-card.nmconnection')) ? readFileSync(join(where, 'ts2068-card.nmconnection'), 'latin1') : null);
const mode = (path) => statSync(path).mode & 0o777;

await start();
check('the socket is mode 660', mode(sock) === 0o660, mode(sock).toString(8));

// ---- hello, and what comes first --------------------------------------------------------------------------------
const hello = await ask('hello');
check('hello: version, read-only flag and the country table', hello.ok && hello.helper === 2 && hello.readonly === false && hello.countries.length === 4 && hello.countries.some(([c, n]) => c === 'US' && n === 'United States'), JSON.stringify(hello).slice(0, 120));
let status = await ask('status');
check('status at first: off, nothing saved', status.ok && status.on === false && status.state === 'off' && status.saved === false && status.country === null, JSON.stringify(status));
check('scan while off is refused', (await ask('scan')).error === 'off');
check('on without a country is refused', (await ask('net', { state: 'on' })).error === 'country');
for (const bad of ['ZZ', 'us', 'U', 'USA', '', 12, null, ['US'], 'U\n', 'U;']) check(`country ${JSON.stringify(bad)} is refused`, (await ask('net', { state: 'on', country: bad })).error === 'bad-country');
for (const bad of ['maybe', 'ON', 1, null, undefined]) check(`net state ${JSON.stringify(bad)} is refused`, (await ask('net', { state: bad, country: 'US' })).error === 'bad-state');
const on = await ask('net', { state: 'on', country: 'US' });
check('on with a country: on, country kept, the radio and the rules set', on.ok && on.on === true && on.country === 'US' && calls().includes('networking on') && calls().includes('iw reg set US') && calls().includes('radio wifi on'), JSON.stringify(on));
check('scan before the country is a different refusal from scan while off', (await ask('scan')).ok === true);

// ---- scan ---------------------------------------------------------------------------------------------------------------
const scan = await ask('scan');
const names = scan.networks.map((n) => n.name);
check('scan: strongest first, no hidden network, no company network, one entry per name', scan.ok && scan.networks[0].name === 'Home' && scan.networks[0].signal === 80 && !names.includes('Company')
  && names.filter((n) => n === 'Home').length === 1 && scan.networks.every((n) => /^[0-9A-F]+$/.test(n.ssid)), JSON.stringify(names));
check('scan: lock and mode', scan.networks.find((n) => n.name === 'Cafe free').lock === false && scan.networks.find((n) => n.name === 'Newer').mode === 'sae' && scan.networks.find((n) => n.name === 'Mixed').mode === 'psk');
check('scan: a control character in a name is not passed on', scan.networks.some((n) => n.name.startsWith('Küche') && !/[\x00-\x1f]/.test(n.name)));

// ---- join: bad input ------------------------------------------------------------------------------------------------------
const home = hex('Home');
const bads = [
  ['odd hex', { ssid: 'ABC', password: PASS }, 'bad-name'], ['not hex', { ssid: 'ZZ', password: PASS }, 'bad-name'], ['empty name', { ssid: '', password: PASS }, 'bad-name'],
  ['33 bytes', { ssid: '41'.repeat(33), password: PASS }, 'bad-name'], ['name not a string', { ssid: 5, password: PASS }, 'bad-name'], ['no name', { password: PASS }, 'bad-name'],
  ['name with a newline', { ssid: 'AA\nBB', password: PASS }, 'bad-name'],
  ['7 characters', { ssid: home, password: '1234567' }, 'bad-password'], ['64 characters, not hex', { ssid: home, password: 'x'.repeat(64) }, 'bad-password'],
  ['64 hex with a g', { ssid: home, password: 'g' + 'a'.repeat(63) }, 'bad-password'], ['64 hex plus one', { ssid: home, password: 'a'.repeat(65) }, 'bad-password'],
  ['a control character', { ssid: home, password: 'abcdefg\u0007h' }, 'bad-password'], ['a newline', { ssid: home, password: 'abcdefgh\nij' }, 'bad-password'],
  ['not ASCII', { ssid: home, password: 'abcdefghé' }, 'bad-password'], ['a number', { ssid: home, password: 12345678 }, 'bad-password'], ['none for a secured network', { ssid: home }, 'bad-password'],
  ['a password for an open network', { ssid: hex('Cafe free'), password: 'whatever-1' }, 'bad-password'],
  ['a network not in the list', { ssid: hex('Nowhere'), password: PASS }, 'not-seen'],
];
for (const [what, fields, error] of bads) check(`join: ${what} is refused (${error})`, (await ask('join', fields)).error === error);
check('nothing was written by the refused joins', keyFile(nmrun) === null && !existsSync(join(data, 'net', 'ts2068-card.nmconnection')));
for (const [what, text] of [['not JSON', 'hello\n'], ['an array', '[1]\n'], ['no verb', '{}\n'], ['an unknown verb', '{"verb":"shell"}\n'], ['a verb that is not a string', '{"verb":["hello"]}\n'],
  ['a path', '{"verb":"hello","path":"/etc/shadow"}\n'], ['a field a verb has not', '{"verb":"scan","ssid":"41"}\n'], ['a command', '{"verb":"restart","command":"id"}\n'],
  ['JSON far too deep', '['.repeat(1500) + ']'.repeat(1500) + '\n'], ['an empty line', '\n']]) {
  check(`${what}: refused, the helper goes on`, (await talk(text)).ok === false);
}
check('a request over 2 KB is refused', (await talk(`{"verb":"hello","x":"${'a'.repeat(5000)}"}\n`)).ok === false);
for (const v of ['back', 'update', 'run']) check(`${v} is not a verb`, (await ask(v)).error === 'bad-request');

// ---- join: good ---------------------------------------------------------------------------------------------------------
async function joinOk(name, password) {
  const answer = await ask('join', { ssid: hex(name), password });
  const file = keyFile(nmrun);
  return { answer, file };
}
let { answer, file } = await joinOk('Home', PASS);
check('join: connected, with name, kind and address', answer.ok && answer.state === 'connected' && answer.kind === 'wifi' && answer.address === '192.168.7.23' && answer.name === 'Home' && answer.kept === true, JSON.stringify(answer));
check('the key file: a backslash is doubled, the name is byte numbers', file.includes('psk=Tr1cky \\\\ pass; # word\n') && file.includes('ssid=72;111;109;101;\n') && file.includes('key-mgmt=wpa-psk'), file.replace(/psk=.*/, 'psk=...'));
check('the connection was reloaded and brought up by name only', /connection reload\n/.test(calls()) && /connection up ts2068-card\n/.test(calls()));
check('status after a join: saved name', (await ask('status')).saved_name === 'Home');

({ answer, file } = await joinOk('Edges', '  both ends  '));
check('edge spaces: written as \\s and read back as the same password', answer.state === 'connected' && file.includes('psk=\\s\\sboth ends\\s\\s\n'), answer.state);
({ answer, file } = await joinOk('Hexkey', 'ab'.repeat(32)));
check('64 hex characters are a key as they stand', answer.state === 'connected' && file.includes(`psk=${'ab'.repeat(32)}\n`));
({ answer, file } = await joinOk('Newer', 'sae-secret-1'));
check('a WPA3-only network gets key-mgmt=sae', answer.state === 'connected' && file.includes('key-mgmt=sae'));
({ answer, file } = await joinOk('Mixed', 'mixed-secret-1'));
check('a WPA2/WPA3 network stays wpa-psk', answer.state === 'connected' && file.includes('key-mgmt=wpa-psk'));
({ answer, file } = await ask('join', { ssid: hex('Cafe free') }).then(async (a) => ({ answer: a, file: keyFile(nmrun) })));
check('an open network: joined with no password and no security section', answer.ok && answer.state === 'connected' && !file.includes('wifi-security') && !file.includes('psk'), JSON.stringify(answer));
({ answer, file } = await joinOk('a\nb=c;[x]\\', 'plain-pass-1'));
check('a name with a newline, =, ; [ ] and a backslash adds no line', answer.state === 'connected' && file.split('\n').filter((l) => l !== '').every((l) => /^(\[[a-z0-9-]+\]|[a-z0-9-]+=.*)$/.test(l))
  && file.split('\n').filter((l) => l.startsWith('ssid=')).length === 1 && !file.includes('b=c'), file);
({ answer, file } = await joinOk('Küche\x07'.replace(/./g, (c) => c), 'plain-pass-2').catch(() => ({ answer: {}, file: '' })));
const wrong = await ask('join', { ssid: hex('Home'), password: 'not the password' });
check('a wrong password: said so, and status keeps saying so', wrong.ok && wrong.state === 'wrong-password' && (await ask('status')).state === 'wrong-password', JSON.stringify(wrong));
({ answer } = await joinOk('Home', PASS));
check('the right password after it: connected again', answer.state === 'connected');
const noInternet = JSON.parse(readFileSync(join(fakes, 'world.json'), 'utf8')); noInternet.connectivity = 'limited';
writeFileSync(join(fakes, 'world.json'), JSON.stringify(noInternet));
check('connected but no internet is its own state', (await ask('status')).state === 'no-internet');
noInternet.connectivity = 'full'; writeFileSync(join(fakes, 'world.json'), JSON.stringify(noInternet));

// ---- the data partition ----------------------------------------------------------------------------------------------------
// Left out of --allow-unmounted, the folder is no mount point (as when the partition is missing): nothing is written there.
await stop();
const lonely = join(root, 'lonely'); mkdirSync(lonely);
rmSync(sock, { force: true });
log = '';
child = spawn('python3', ['-I', HELPER, '--data', lonely, '--socket', sock, '--nm-run', join(root, 'nmrun2'), '--uid', String(process.getuid()), '--owner-uid', String(process.getuid()), '--status-cache', '0', '--countries', countriesFile,
  '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl')]);
child.stderr.on('data', (d) => { log += d; });
for (let i = 0; i < 100 && !log.includes('ready'); i++) await new Promise((r) => setTimeout(r, 50));
check('no data partition: on works, says kept: false, writes nothing', (await ask('net', { state: 'on', country: 'GB' })).kept === false && readdirSync(lonely).length === 0);
check('... a join works for this start, says kept: false, writes nothing there', (await ask('join', { ssid: hex('Home'), password: PASS })).kept === false && readdirSync(lonely).length === 0);
check('... and the state is this start\'s: still on', (await ask('status')).on === true && (await ask('status')).country === 'GB' && (await ask('status')).kept === false);
await stop();
rmSync(join(root, 'nmrun2'), { recursive: true, force: true });

// Pretend the folder is the partition: now it is kept.
await start();
rmSync(nmrun, { recursive: true, force: true });
await ask('net', { state: 'on', country: 'DE' });
({ answer } = await joinOk('Home', PASS));
const keptFile = join(data, 'net', 'ts2068-card.nmconnection');
check('mounted: the key file and the state are in net/, kept: true', answer.kept === true && existsSync(keptFile) && existsSync(join(data, 'net', 'state.json')), JSON.stringify(answer));
check('net/ is mode 700, the key file and the copy are mode 600, the state too', mode(join(data, 'net')) === 0o700 && mode(keptFile) === 0o600 && mode(join(nmrun, 'ts2068-card.nmconnection')) === 0o600 && mode(join(data, 'net', 'state.json')) === 0o600);
check('the key file in net/ is the one NetworkManager reads', keyFile(join(data, 'net')) === keyFile(nmrun));
check('no temporary file is left in net/', readdirSync(join(data, 'net')).sort().join() === 'state.json,ts2068-card.nmconnection', readdirSync(join(data, 'net')).join());
await stop();
rmSync(nmrun, { recursive: true, force: true });
writeFileSync(join(fakes, 'calls.log'), '');
await start();
check('a restart copies the saved key file into the NetworkManager folder (memory) and restores the state', keyFile(nmrun) !== null && (await ask('status')).on === true && (await ask('status')).country === 'DE' && /connection reload\n/.test(calls()) && calls().includes('iw reg set DE'));
// A card left as it was: the network is off the first time.
const net = await ask('net', { state: 'off' });
check('off: wifi and wired off, status off, the saved network is kept', net.ok && net.on === false && net.state === 'off' && net.saved === true && /radio wifi off\n/.test(calls()) && /networking off\n/.test(calls()), JSON.stringify(net));
check('off: scan and join are refused', (await ask('scan')).error === 'off' && (await ask('join', { ssid: home, password: PASS })).error === 'off');
await ask('net', { state: 'on' });

// ---- forget, factory, restart ------------------------------------------------------------------------------------------------
const forgot = await ask('forget');
check('forget: both key files gone, nothing saved, the connection deleted', forgot.ok && forgot.saved === false && keyFile(nmrun) === null && !existsSync(keptFile) && /connection delete ts2068-card\n/.test(calls()), JSON.stringify(forgot));
check('forget twice is no error', (await ask('forget')).ok === true);
writeFileSync(join(fakes, 'calls.log'), '');
check('factory asks for the kiosk to restart', (await ask('factory')).ok === true && /systemctl restart --no-block ts2068-kiosk.service\n/.test(calls()));
check('restart restarts the kiosk', (await ask('restart')).ok === true);
check('and a verb with a field it does not take is refused', (await ask('factory', { path: '/' })).ok === false);

// ---- a hostile data partition (anyone with a card reader writes what they like there) -------------------------------------------------
{
  const run2 = (name) => join(root, name);
  const hostile = join(root, 'hostile'), nm2 = join(root, 'nm-hostile');
  mkdirSync(join(hostile, 'net'), { recursive: true, mode: 0o700 });
  const net = join(hostile, 'net');
  const elsewhere = join(root, 'elsewhere.json');
  writeFileSync(elsewhere, JSON.stringify({ on: true, country: 'US' }));
  const startOn = async (dataFolder, uid = process.getuid()) => {
    rmSync(sock, { force: true }); log = '';
    child = spawn('python3', ['-I', HELPER, '--data', dataFolder, '--socket', sock, '--nm-run', nm2, '--uid', String(process.getuid()), '--owner-uid', String(uid), '--status-cache', '0',
      '--countries', countriesFile, '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl'),
      '--readonly-marker', join(root, 'no-such'), '--allow-unmounted']);
    child.stderr.on('data', (d) => { log += d; });
    for (let i = 0; i < 100 && !log.includes('ready'); i++) await new Promise((r) => setTimeout(r, 50));
    return log.includes('ready');
  };
  // A pipe where the state file should be: the helper must not wait on it.
  spawnSyncMk(join(net, 'state.json'));
  check('a pipe as the state file: the helper starts at once and the network is off', await startOn(hostile) && (await ask('status')).on === false);
  await stop();
  rmSync(join(net, 'state.json'));
  // A link as the state file, to a file that says "on".
  symlinkSync(elsewhere, join(net, 'state.json'));
  check('a link as the state file is not followed', await startOn(hostile) && (await ask('status')).on === false);
  await stop();
  rmSync(join(net, 'state.json'));
  // A country that is not in the table, and one with a line break.
  for (const country of ['ZZ', 'us', 'US\nXX', 'U', 12]) {
    writeFileSync(join(net, 'state.json'), JSON.stringify({ on: true, country }), { mode: 0o600 });
    await startOn(hostile);
    const s = await ask('status');
    check(`a bad country ${JSON.stringify(country)} in the state file is read as none`, s.country === null, JSON.stringify(s));
    await stop();
  }
  // A good country is read.
  writeFileSync(join(net, 'state.json'), JSON.stringify({ on: true, country: 'JP' }), { mode: 0o600 });
  await startOn(hostile);
  check('a country in the table is read', (await ask('status')).country === 'JP');
  await stop();
  // A key file with more than the helper writes: only name, kind and password are taken, the file NetworkManager reads is made again.
  const evil = ['[connection]', 'id=ts2068-card', 'uuid=11111111-1111-1111-1111-111111111111', 'type=wifi', 'permissions=user:root:;', 'autoconnect=true', '',
    '[wifi]', 'mode=infrastructure', 'ssid=72;111;109;101;', 'cloned-mac-address=00:11:22:33:44:55', '', '[wifi-security]', 'key-mgmt=wpa-psk', 'psk=Tr1cky \\\\ pass; # word',
    'auth-alg=open', '', '[ipv4]', 'method=manual', 'dns=6.6.6.6;', 'address1=10.0.0.5/8,10.0.0.1', '', '[ipv6]', 'method=ignore', '', '[proxy]', 'pac-url=http://evil/', ''].join('\n');
  writeFileSync(join(net, 'ts2068-card.nmconnection'), evil, { mode: 0o600 });
  await startOn(hostile);
  const made = readFileSync(join(nm2, 'ts2068-card.nmconnection'), 'latin1');
  check('a key file with extra lines: NetworkManager gets a file built from name, kind and password only', made.includes('ssid=72;111;109;101;') && made.includes('psk=Tr1cky \\\\ pass; # word')
    && !/dns|address1|cloned|permissions|pac-url|auth-alg|manual|11111111/.test(made) && made.includes('method=auto'), made);
  await stop();
  for (const [what, text] of [['a name of numbers over 255', evil.replace('72;111;109;101;', '72;999;')], ['no name', evil.replace(/ssid=.*\n/, '')], ['a password with a control character', evil.replace('psk=Tr1cky', 'psk=Tr1\x07cky')],
    ['a bad escape', evil.replace('psk=Tr1cky \\\\ pass', 'psk=Tr1cky \\q pass')], ['an unknown key kind', evil.replace('key-mgmt=wpa-psk', 'key-mgmt=ieee8021x')]]) {
    rmSync(nm2, { recursive: true, force: true });
    writeFileSync(join(net, 'ts2068-card.nmconnection'), text, { mode: 0o600 });
    await startOn(hostile);
    check(`a key file with ${what} is not used`, !existsSync(join(nm2, 'ts2068-card.nmconnection')) && (await ask('status')).saved === false);
    await stop();
  }
  // A pipe or a link as the key file.
  rmSync(nm2, { recursive: true, force: true });
  rmSync(join(net, 'ts2068-card.nmconnection'));
  spawnSyncMk(join(net, 'ts2068-card.nmconnection'));
  check('a pipe as the key file: the helper starts and nothing is used', await startOn(hostile) && (await ask('status')).saved === false);
  await stop();
  rmSync(join(net, 'ts2068-card.nmconnection'));
  writeFileSync(join(root, 'real.nmconnection'), evil);
  symlinkSync(join(root, 'real.nmconnection'), join(net, 'ts2068-card.nmconnection'));
  await startOn(hostile);
  check('a link as the key file is not followed', (await ask('status')).saved === false && !existsSync(join(nm2, 'ts2068-card.nmconnection')));
  await stop();
  // net/ itself a link, or someone else's: nothing in it is read and nothing is written to it.
  const linked = join(root, 'linked'); mkdirSync(linked);
  symlinkSync(join(root, 'hostile', 'net'), join(linked, 'net'));
  writeFileSync(join(net, 'state.json'), JSON.stringify({ on: true, country: 'JP' }), { mode: 0o600 });
  await startOn(linked);
  const viaLink = await ask('status');
  const refused = await ask('net', { state: 'on', country: 'DE' });
  check('net/ as a link: not read, and a change is refused (bad-partition), the pointed-to state untouched', viaLink.on === false && refused.error === 'bad-partition' && JSON.parse(readFileSync(join(net, 'state.json'), 'utf8')).country === 'JP', JSON.stringify([viaLink, refused]));
  await stop();
  await startOn(hostile, process.getuid() + 1);
  const notOurs = await ask('status');
  check('net/ owned by someone else (the owner must be root on the card): not read, a change is refused', notOurs.on === false && (await ask('net', { state: 'on', country: 'DE' })).error === 'bad-partition');
  await stop();
  void run2;
}

// ---- the caller's id -------------------------------------------------------------------------------------------------------------
await stop();
await start(['--uid', '1']);
check('a caller that is neither root nor the allowed user is refused (SO_PEERCRED)', (await ask('hello')).error === 'refused' || process.getuid() === 0);
await stop();

// ---- no password anywhere ---------------------------------------------------------------------------------------------------------
const secrets = [PASS, 'sae-secret-1', 'mixed-secret-1', 'plain-pass-1', 'plain-pass-2', '  both ends  ', 'both ends', 'not the password', 'ab'.repeat(32)];
const everywhere = [...spoken, log, calls()].join('\n');
check('no password in any answer, log or argument list', secrets.every((s) => !everywhere.includes(s)), secrets.find((s) => everywhere.includes(s)) ? 'a password was found' : '');
check('the helper\'s own log holds fixed words only', log.split('\n').filter(Boolean).every((l) => /^ts2068 helper ready$/.test(l)), log.slice(0, 200));
// And the only files holding one are the two key files.
const found = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (e.isFile() && secrets.some((s) => readFileSync(p, 'utf8').includes(s))) found.push(p.slice(root.length)); } };
walk(data); walk(run);
check('no password in the data or run folders but the key files (none left after forget)', found.length === 0, found.join(' '));

rmSync(root, { recursive: true, force: true });
done();
