// The bridge's /pi/admin routes (step T1, docs/STEP_T_PLAN.md) in front of the real helper with a pretend nmcli: POST only,
// the app's header, the page's own origin, this computer's name, fixed verbs and fields; the 2068-programs switch that turns the
// bridge's w: and n: on and off and survives a restart; no password in what the bridge says; a missing helper is an answer.
// The real NetworkManager and a Pi 400 are not involved.                                            node tests/pi-admin.mjs
"use strict";
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { startBridge } from './bridge-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const HELPER = fileURLToPath(new URL('../pi/system/helper', import.meta.url));
const FAKE = fileURLToPath(new URL('./fake-nm.py', import.meta.url));
const PI_NET = fileURLToPath(new URL('../tools', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'hwlab-admin-'));
const fakes = join(root, 'fakes'), data = join(root, 'data'), run = join(root, 'run'), nmrun = join(root, 'nmrun'), sock = join(run, 'helper.sock');
for (const d of [fakes, data, run, join(data, 'user')]) mkdirSync(d);
for (const name of ['nmcli', 'iw', 'rfkill', 'systemctl']) symlinkSync(FAKE, join(fakes, name));
const hex = (t) => Buffer.from(t, 'latin1').toString('hex').toUpperCase();
const SECRET = 'my-very-secret-pass';
writeFileSync(join(fakes, 'world.json'), JSON.stringify({ nmrun, connectivity: 'full', networks: [{ ssid: hex('Home'), signal: 80, security: 'WPA2', psk: SECRET }] }));
writeFileSync(join(root, 'iso3166.tab'), 'US\tUnited States\nGB\tBritain (UK)\n');

let said = '';
const helper = spawn('python3', ['-I', HELPER, '--data', data, '--socket', sock, '--nm-run', nmrun, '--uid', String(process.getuid()), '--owner-uid', String(process.getuid()), '--status-cache', '0', '--countries', join(root, 'iso3166.tab'),
  '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl'), '--allow-unmounted']);
helper.stderr.on('data', (d) => { said += d; });
process.on('exit', () => helper.kill('SIGKILL'));
for (let i = 0; i < 100 && !said.includes('ready'); i++) await new Promise((r) => setTimeout(r, 50));
if (!said.includes('ready')) throw new Error('the helper did not start');

const programsFile = join(data, 'user', 'programs');
let bridge = await startBridge(['--helper', sock, '--programs', programsFile]);
const origin = () => new URL(bridge.url).origin;
const post = (verb, body, { app = true, headers = {}, raw = null } = {}) => fetch(`${bridge.url}pi/admin/${verb}`, {
  method: 'POST', body: raw ?? JSON.stringify(body ?? {}),
  headers: { 'Content-Type': 'application/json', ...(app ? { 'X-TS2068': '1', Origin: origin() } : {}), ...headers },
}).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
const info = () => fetch(`${bridge.url}pi/info`).then((r) => r.json());
const web = () => fetch(`${bridge.url}pi/web?url=example.com`, { headers: { 'X-TS2068': '1' } }).then((r) => r.json().catch(() => null));

check('/pi/info says there is a helper, and the network for programs is off at first', (await info()).admin === true && (await info()).net === false);
check('hello through the bridge', (await post('hello')).json?.countries?.length === 2);

// ---- the rules ----------------------------------------------------------------------------------------------------
const refused = async (what, result, status = 403) => check(`${what} is refused`, result.status === status && !result.json?.ok, `${result.status}`);
await refused('a POST without the app header', await post('status', {}, { app: false, headers: { Origin: origin() } }));
await refused('a POST without the page\'s origin', await post('status', {}, { app: false, headers: { 'X-TS2068': '1' } }));
await refused('a POST from another origin', await post('status', {}, { app: false, headers: { 'X-TS2068': '1', Origin: 'http://evil.example' } }));
const named = await new Promise((resolve) => {
  const r = httpRequest(`${bridge.url}pi/admin/status`, { method: 'POST', headers: { Host: 'evil.example', 'Content-Type': 'application/json', 'X-TS2068': '1', Origin: 'http://evil.example' } }, (res) => resolve(res.statusCode));
  r.end('{}');
});
check('a POST under another name for this computer is refused', named === 403, `${named}`);
await refused('a POST that is not JSON', await post('status', {}, { headers: { 'Content-Type': 'text/plain' } }));
check('a GET is refused', (await fetch(`${bridge.url}pi/admin/status`, { headers: { 'X-TS2068': '1' } })).status === 404);
await refused('a verb that does not exist (shell)', await post('shell', {}), 404);
await refused('a verb nobody has (back)', await post('back', {}), 404);
await refused('install with a number that is text', await post('install', { number: 'two' }), 400);
await refused('install with an address', await post('install', { number: 2, url: 'http://evil/' }), 400);
check('install with the network off is the helper\'s refusal, not a crash', (await post('install', { number: 2 })).json?.error === 'off');
check('check with the network off is the helper\'s refusal', (await post('check')).json?.error === 'off');
check('healthy and factory reach the helper', (await post('healthy')).json?.ok === true && (await post('factory')).json?.ok === true);
await refused('a verb the page may not use (restart)', await post('restart', {}), 404);
await refused('a path in the verb', await post('../status', {}), 404);
await refused('a field the verb has not', await post('status', { path: '/etc' }), 400);
await refused('a name that is not a string', await post('join', { ssid: 5, password: 'abcdefgh' }), 400);
await refused('a password of 65 characters', await post('join', { ssid: hex('Home'), password: 'a'.repeat(65) }), 400);
await refused('a body that is not an object', await post('status', null, { raw: '[1]' }), 400);
await refused('JSON nested too deep', await post('status', null, { raw: '['.repeat(500) + ']'.repeat(500) }), 400);
await refused('a body over 1 KB', await post('join', null, { raw: JSON.stringify({ ssid: 'AA', password: 'a'.repeat(2000) }) }), 413);
check('the bridge goes on after all that', (await post('status')).json?.ok === true);

// ---- the network, through the bridge ------------------------------------------------------------------------------------
check('scan while off: the helper\'s refusal comes back', (await post('scan')).json?.error === 'off');
let net = await post('net', { state: 'on', country: 'US' });
check('net on: on, and the bridge tells the answer the programs\' state', net.json?.ok && net.json.on === true && net.json.programs === true && net.json.programs_on === true, JSON.stringify(net.json));
check('and now w: and n: are on in the bridge (the page\'s switch follows)', (await info()).net === true && (await web())?.error !== 'off');
const scan = await post('scan');
check('scan: the list', scan.json?.networks?.[0]?.name === 'Home');
const wrong = await post('join', { ssid: hex('Home'), password: 'not-the-password' });
check('join with a wrong password says so', wrong.json?.state === 'wrong-password', JSON.stringify(wrong.json));
const right = await post('join', { ssid: hex('Home'), password: SECRET });
check('join: connected, name and address', right.json?.state === 'connected' && right.json.name === 'Home' && right.json.address === '192.168.7.23', JSON.stringify(right.json));
check('no password in any answer', !JSON.stringify([wrong.json, right.json, (await post('status')).json]).includes(SECRET));

// ---- the 2068 programs' tick ----------------------------------------------------------------------------------------------
await refused('the programs switch with a word for a boolean', await post('programs', { on: 'yes' }), 400);
await refused('the programs switch with another field', await post('programs', { on: true, x: 1 }), 400);
let tick = await post('programs', { on: false });
check('the tick off: w: and n: go off, the file says off', tick.json?.programs === false && tick.json.programs_on === false && (await info()).net === false && (await web())?.error === 'off' && readFileSync(programsFile, 'utf8') === 'off');
bridge.stop();
bridge = await startBridge(['--helper', sock, '--programs', programsFile]);
await new Promise((r) => setTimeout(r, 1500));
check('after a restart the tick is still off, though the network is on', (await post('status')).json?.programs === false && (await info()).net === false);
tick = await post('programs', { on: true });
check('the tick on again: on while the network is on', tick.json?.programs_on === true && (await info()).net === true);
net = await post('net', { state: 'off' });
check('the network off: programs off whatever the tick says', net.json?.on === false && net.json.programs === true && net.json.programs_on === false && (await info()).net === false);
check('forget', (await post('forget')).json?.saved === false);

// ---- the UDP port is freed when the link closes -------------------------------------------------------------------------------
const freed = execFileSync('python3', ['-B', '-I', '-c', `
import sys, socket
sys.path.insert(0, ${JSON.stringify(PI_NET)})
import pi_net
link = pi_net.Link(bind=('127.0.0.1', 0))
port = link.socket.getsockname()[1]
link.close()
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
s.bind(('127.0.0.1', port))
print('freed', link.thread.is_alive() is False)
`]).toString().trim();
check('Link.close ends the thread and frees the UDP port at once', freed === 'freed True', freed);

// ---- no helper, no admin ----------------------------------------------------------------------------------------------------------
bridge.stop();
bridge = await startBridge(['--helper', join(run, 'nobody-listens.sock')]);
check('a helper that does not answer: 503 no-helper, never a crash', (await post('hello')).status === 503 && (await info()).admin === true);
bridge.stop();
// "healthy" carries the folder this bridge really runs from (TS2068_APP): the page cannot name it, the bridge adds it.
const heard = [];
const fakeSock = join(run, 'fake.sock');
const fake = createServer((c) => { let got = ''; c.on('data', (d) => { got += d; if (got.includes('\n')) { heard.push(JSON.parse(got)); c.end('{"ok":true}\n'); } }); });
await new Promise((r) => fake.listen(fakeSock, r));
process.env.TS2068_APP = '/mnt/ts2068-data/app/lab-7';
bridge = await startBridge(['--helper', fakeSock]);
delete process.env.TS2068_APP;
await post('healthy');
await post('healthy', { app: '/boot/firmware/2068-Hardware-IDE' });
const said2 = () => heard.filter((h) => h.verb === 'healthy');
check('healthy: the bridge adds its own TS2068_APP folder to the request', said2().length === 1 && said2()[0].app === '/mnt/ts2068-data/app/lab-7', JSON.stringify(heard));
check('... and a page that names a folder itself is refused (400), nothing reaches the helper', (await post('healthy', { app: '/x' })).status === 400 && said2().length === 1);
fake.close();
bridge.stop();
bridge = await startBridge([]);
check('without --helper: no admin (404), /pi/info says so', (await post('hello')).status === 404 && (await info()).admin === false);
bridge.stop();
check('the helper\'s log has fixed words only, no password', !said.includes(SECRET) && said.trim() === 'ts2068 helper ready');
rmSync(root, { recursive: true, force: true });
done();
