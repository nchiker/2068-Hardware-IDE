// Step N4: the network behind the Pi's bridge, all on this computer. A pretend https site (its own certificate), two
// bridges (tests/pretend-bridge.py) as each other's home network, and two machines typed with real keys through them.
// Also the real bridge with and without --net, and each rule of tools/pi_net.py (tests/pi-net-rules.py).
// Nothing reaches the internet or the home network.                                              node tests/bridge-net.mjs
"use strict";
import { spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { startBridge } from './bridge-lib.mjs';
import { startPretendBridge, startPretendSite, freeUdpPorts } from './pretend-bridge.mjs';
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machineFor, PRESETS } from '../core/config.js';
import { createWebHost } from '../app/web-host.js';
import { createLinkHost, createNetHost } from '../app/link-host.js';
import { bridgeFetch, createBridgeTransport } from '../app/net-bridge.js';
import { createMemoryDisk } from '../core/storage-part.js';
import { run, chord, type, text, videoRom } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { checker, homeRom, exRom, screenText } from './lib.mjs';

const { check, done } = checker();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- the rules -------------------------------------------------------------------------------------------------------
{
  const rules = spawnSync('python3', ['-B', fileURLToPath(new URL('pi-net-rules.py', import.meta.url))], { encoding: 'utf8' });
  const lines = rules.stdout.trim().split('\n');
  for (const line of lines.filter((l) => l.startsWith('FAIL'))) console.log(line);
  check(`each rule of tools/pi_net.py (${lines.at(-1)})`, rules.status === 0, rules.stderr);
}

// ---- the pretend site -------------------------------------------------------------------------------------------------
const seen = [];
const BODY = 'HELLO THROUGH THE BRIDGE\nline "two"\n';
const to = (response, location) => { response.writeHead(302, { Location: location }); response.end(); };
const site = await startPretendSite(['pretend.example', 'two.example', 'private.example', 'mixed.example', 'six.example'], (request, response) => {
  seen.push({ url: request.url, headers: request.headers });
  const path = request.url.split('?')[0];
  if (path === '/hello') { response.writeHead(200, { 'Set-Cookie': 'a=1' }); response.end(BODY); }
  else if (path === '/moved') to(response, '/hello');
  else if (path === '/far') to(response, 'https://two.example/hello');
  else if (path.startsWith('/chain/')) { const n = Number(path.slice(7)); to(response, n ? `/chain/${n - 1}` : '/hello'); }
  else if (path === '/to-private') to(response, 'https://private.example/hello');
  else if (path === '/to-http') to(response, 'http://pretend.example/hello');
  else if (path === '/to-number') to(response, 'https://192.168.1.1/');
  else if (path === '/gzip') { response.writeHead(200, { 'Content-Encoding': 'gzip' }); response.end(gzipSync(BODY)); }
  else if (path === '/big') { response.writeHead(200); response.end(Buffer.alloc((1 << 20) + 1)); }
  else if (path === '/just') { response.writeHead(200); response.end(Buffer.alloc(1 << 20, 7)); }
  else if (path === '/short') { response.writeHead(200, { 'Content-Length': '100' }); response.write('abc'); setTimeout(() => response.socket.destroy(), 50); }
  else if (path === '/silent') { /* never answers */ }
  else if (path === '/drip') { response.writeHead(200); const t = setInterval(() => response.write('.'), 300); response.on('close', () => clearInterval(t)); }
  else if (path === '/error') { response.writeHead(500); response.end('no'); }
  else if (path === '/gone') { response.writeHead(410); response.end(); }
  else { response.writeHead(404); response.end(); }
});

const names = {
  'pretend.example': ['1.2.3.4'], 'two.example': ['1.2.3.5'], 'private.example': ['10.0.0.5'], 'mixed.example': ['1.2.3.4', '127.0.0.1'],
  'six.example': ['::1'], 'other.example': ['1.2.3.4'],
};
const [portA, portB] = await freeUdpPorts();
const common = { site: site.port, ca: site.cert, names, silence: 1, total: 3 };
const a = await startPretendBridge({ ...common, udp: portA, peer: portB });
const b = await startPretendBridge({ ...common, udp: portB, peer: portA });

// ---- the web route ----------------------------------------------------------------------------------------------------
const OWN = { 'X-TS2068': '1' };
const ask = async (url, headers = OWN, bridge = a) => {
  const response = await fetch(`${bridge.url}pi/web?url=${encodeURIComponent(url)}`, { headers });
  const type = response.headers.get('Content-Type');
  const body = type === 'application/octet-stream' ? Buffer.from(await response.arrayBuffer()) : await response.json();
  return { status: response.status, body };
};
let r = await ask('https://pretend.example/hello?x=1');
check('a public https file comes through', r.status === 200 && String(r.body) === BODY, JSON.stringify(r.body));
check('... asked at the address that was checked', a.connects.at(-1) === '1.2.3.4', a.connects.join());
const sent = seen.at(-1);
check('... with no cookie, no referrer, no compression asked for, and the query', sent.url === '/hello?x=1' && !sent.headers.cookie && !sent.headers.referer
  && sent.headers['accept-encoding'] === 'identity' && sent.headers.host === 'pretend.example', JSON.stringify(sent.headers));
for (const [what, url, why] of [
  ['a name with a private address', 'https://private.example/hello', 'refused'],
  ['a name with one public and one loopback address', 'https://mixed.example/hello', 'refused'],
  ['a name that leads to ::1', 'https://six.example/hello', 'refused'],
  ['a certificate for another name', 'https://other.example/hello', 'failed'],
  ['an unknown name', 'https://nowhere.example/hello', 'failed'],
  ['http', 'http://pretend.example/hello', 'refused'],
  ['a redirect to a private name', 'https://pretend.example/to-private', 'refused'],
  ['a redirect to a home-network number', 'https://pretend.example/to-number', 'refused'],
  ['a redirect to http', 'https://pretend.example/to-http', 'refused'],
  ['six redirects', 'https://pretend.example/chain/5', 'failed'],
  ['a compressed answer', 'https://pretend.example/gzip', 'failed'],
  ['over 1 MB', 'https://pretend.example/big', 'tooBig'],
  ['an answer shorter than it said', 'https://pretend.example/short', 'failed'],
  ['silence', 'https://pretend.example/silent', 'failed'],
  ['a file that drips for ever', 'https://pretend.example/drip', 'failed'],
  ['500', 'https://pretend.example/error', 'failed'],
  ['404', 'https://pretend.example/none', 'notFound'],
  ['410', 'https://pretend.example/gone', 'notFound'],
]) {
  const before = a.connects.length, began = Date.now();
  r = await ask(url);
  check(`${what}: ${why}`, r.status === 200 && r.body.error === why && Date.now() - began < 5000, `${JSON.stringify(r.body).slice(0, 80)} ${Date.now() - began} ms`);
  if (what.startsWith('a name with')) check('... without connecting', a.connects.length === before);
}
for (const [what, url] of [['a redirect', 'https://pretend.example/moved'], ['a redirect to another public name', 'https://pretend.example/far'], ['five redirects', 'https://pretend.example/chain/4']]) {
  r = await ask(url);
  check(`${what} is followed`, String(r.body) === BODY, JSON.stringify(r.body));
}
r = await ask('https://pretend.example/just');
check('exactly 1 MB comes through', r.body.length === 1 << 20, r.body.length);
const asked = seen.length;
r = await ask('https://pretend.example/hello', {});
check('without the app\'s header: refused, nothing fetched', r.status === 403 && seen.length === asked, r.status);
const named = await new Promise((resolve) => {
  import('node:http').then(({ get }) => get(`${a.url}pi/web?url=https%3A%2F%2Fpretend.example%2Fhello`, { headers: { ...OWN, Host: 'evil.example' } }, (response) => { response.resume(); resolve(response.statusCode); }));
});
check('under another host name: refused', named === 403 && seen.length === asked, named);

// ---- the link route's guards --------------------------------------------------------------------------------------------
const post = async (headers) => (await fetch(`${a.url}pi/link?page=1&number=0`, { method: 'POST', headers, body: new Uint8Array(0) })).status;
const origin = a.url.slice(0, -1);
const good = { ...OWN, Origin: origin, 'Content-Type': 'application/octet-stream' };
check('a block is taken only from the app\'s own page', await post(good) === 200 && await post({ ...good, Origin: 'http://evil.example' }) === 403
  && await post({ ...OWN, 'Content-Type': 'application/octet-stream' }) === 403 && await post({ Origin: origin }) === 403);
check('... and what is not a block is refused', (await fetch(`${a.url}pi/link?page=1&number=0`, { method: 'POST', headers: good, body: 'hello' })).status === 400);
check('reading blocks needs the app\'s header', (await fetch(`${a.url}pi/link?page=1&number=0`)).status === 403);
await fetch(`${a.url}pi/link?page=1&number=0&leave=1`, { method: 'POST', headers: good, body: new Uint8Array(0) });

// ---- the real bridge, with and without --net ----------------------------------------------------------------------------
{
  const off = await startBridge();
  const info = await (await fetch(`${off.url}pi/info`)).json();
  const web = await (await fetch(`${off.url}pi/web?url=https%3A%2F%2Fexample.com%2F`, { headers: OWN })).json();
  const link = (await fetch(`${off.url}pi/link?page=1&number=0`, { headers: OWN })).status;
  check('without --net: the bridge says so, and neither web nor link answers', info.net === false && web.error === 'off' && link === 404 && /network: off/.test(off.banner), `${JSON.stringify(info)} ${web.error} ${link} ${off.banner}`);
  off.stop();
  const on = await startBridge(['--net']);                   // its UDP port is 20680; nothing is sent
  const info2 = await (await fetch(`${on.url}pi/info`)).json();
  const refused = await (await fetch(`${on.url}pi/web?url=https%3A%2F%2F192.168.1.1%2F`, { headers: OWN })).json();
  check('with --net: on, and the real rules hold', info2.net === true && refused.error === 'refused' && /network: ON/.test(on.banner), `${JSON.stringify(info2)} ${on.banner}`);
  on.stop();
}

// ---- two machines through the two bridges -------------------------------------------------------------------------------
const rom = buildCommands(homeRom).rom;
const everyone = [];
async function station(bridge, locks) {
  const origin = bridge.url.slice(0, -1);
  const fromPage = (url, options = {}) => fetch(url, { ...options, headers: { ...options.headers, Origin: origin } });
  const transport = createBridgeTransport({ base: bridge.url, fetch: fromPage, claim: locks });
  const link = createLinkHost({ transport });
  const net = createNetHost(createWebHost({ fetch: bridgeFetch(bridge.url) }), link);
  const m = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: createMemoryDisk(), netHost: net });
  run(m, 200); chord(m, ENTER); run(m, 20);
  net.setOn(true);
  await sleep(1500);
  everyone.push({ m, link, net });
  return { m, link, net };
}
const one = await station(a), two = await station(b);
check('through two bridges the machines are 1 and 2', one.link.number() === 1 && two.link.number() === 2, `${one.link.number()} ${two.link.number()}`);
const last = (s) => s.split(' | ').at(-1);
const reported = (m) => /^[0-9A-Z] .*, \d+:\d+$/.test(last(text(m)));
async function enter(m, line) {
  type(m, line);
  chord(m, ENTER);
  for (let f = 0; f < 2000; f++) {
    run(m, 1);
    if (f > 3 && reported(m)) break;
    await sleep(2);
  }
  await sleep(20);
  return text(m);
}
let s = await enter(one.m, '{OPEN #}4,"n:2": {PRINT} #4;"HELLO": {CLOSE #}4');
check('machine 1: OPEN #4,"n:2": PRINT #4;"HELLO": CLOSE #4', /^0 OK/.test(last(s)), s);
s = await enter(two.m, '{OPEN #}4,"n:1": {INPUT} #4;{LINE} a$: {PRINT} a$');
check('machine 2 shows HELLO', screenText(two.m).includes('HELLO'), s);
s = await enter(two.m, '{CAT} "n:"');
check('CAT "n:" across the bridges', /n:2 +this machine \| n:1 /.test(s), s);
for (let i = 0; i < 4000; i++) one.m.bus.cpuBus.write(40000 + i, (i * 11) & 0xFF);
const began = Date.now();
s = await enter(one.m, '{SAVE} "n:2" {CODE} 40000,4000');
check('4,000 bytes are sent', /^0 OK/.test(last(s)), `${s} ${Date.now() - began} ms`);
s = await enter(two.m, '{LOAD} "n:1" {CODE} 45000');
check('... and loaded, every byte the same', /^0 OK/.test(last(s)) && Array.from({ length: 4000 }, (_, i) => two.m.bus.peek(45000 + i) === ((i * 11) & 0xFF)).every(Boolean), s);
s = await enter(one.m, '{OPEN #}5,"w:pretend.example/hello": {INPUT} #5;{LINE} a$: {PRINT} a$: {CLOSE #}5');
check('w: through the bridge: OPEN #, INPUT #', /HELLO THROUGH THE BRIDGE/.test(s), s);
for (const [line, report] of [['{OPEN #}5,"w:private.example/hello"', /^J /], ['{OPEN #}5,"w:pretend.example/none"', /^F /], ['{OPEN #}5,"w:pretend.example/big"', /^4 /]]) {
  s = await enter(one.m, line);
  check(`${line}: ${report.source.slice(1, 2)}`, report.test(last(s)), s);
}
for (const x of everyone) x.link.close();
two.net.setOn(false);
one.net.setOn(false);
check('no trouble in the bridges', a.errors === '' && b.errors === '', `${a.errors} ${b.errors}`.slice(-400));
a.stop(); b.stop(); site.stop();
done();
