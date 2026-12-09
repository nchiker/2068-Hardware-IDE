// The Pi bridge's setup routes (step T0, docs/STEP_T_PLAN.md): the setup chosen in the lab is kept in one file, read back,
// forgotten, and refused from any other web page; a bad or half-written file cannot hurt. Needs python3. A temporary folder
// stands in for the card. Nothing here has run on a Pi 400.      node tests/pi-setup.mjs
"use strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, symlinkSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { startBridge } from './bridge-lib.mjs';
import { checker } from './lib.mjs';
import { configFromText } from '../core/config.js';

const { check, done } = checker();
const root = mkdtempSync(join(tmpdir(), 'hwlab-setup-'));
const folder = join(root, 'files'), file = join(folder, 'lab-setup.json');
mkdirSync(folder);
const bridge = await startBridge(['--files', folder, '--setup', file]);
const port = new URL(bridge.url).port;

function call(method, path, { headers = {}, body = null, host = `127.0.0.1:${port}`, app = true } = {}) {
  const h = { Host: host, ...(app ? { 'X-TS2068': '1' } : {}), ...(app && method !== 'GET' ? { Origin: `http://${host}` } : {}), ...headers };
  if (body !== null) h['Content-Length'] = String(Buffer.byteLength(body));
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: h, setHost: false }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(parts).toString() }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
const JSON_TYPE = { 'Content-Type': 'application/json' };
const post = (text, options = {}) => call('POST', '/pi/setup', { body: text, headers: JSON_TYPE, ...options });
const read = async () => JSON.parse((await call('GET', '/pi/setup')).body);
const mine = JSON.stringify({ format: 'ts2068-lab-machine', version: 1, name: 'Mine', slots: { rom: 'stock', speed: 2, contention: 'measured', memory: 'stock-48k', video: 'scld', sound: 'ay-8912', extras: 'none' }, roms: {}, lab: { muted: true } });

{
  const info = JSON.parse((await call('GET', '/pi/info')).body);
  check('/pi/info says there is a setup, and a place to keep it', info.setup === true && info.setupKept === true, JSON.stringify(info));
  const none = await startBridge([]);
  const bare = JSON.parse(await (await fetch(`${none.url}pi/info`)).text());
  const answer = await fetch(`${none.url}pi/setup`, { headers: { 'X-TS2068': '1' } });
  check('without --setup: no setup, and the routes answer 404', bare.setup === false && answer.status === 404);
  none.stop();
}
{
  check('nothing chosen yet: the text is null', (await read()).text === null);
  const full = await call('GET', '/pi/full');
  check('/pi/full is pi/full.ts2068.json, and the page can read it', full.status === 200 && full.body === readFileSync(new URL('../pi/full.ts2068.json', import.meta.url), 'utf8') && !configFromText(full.body).error);
  const { config } = configFromText(full.body);
  check('the full machine: * commands, 4x, 512K, SCLD 2, Pi hardware, measured delays',
    JSON.stringify(config.slots) === JSON.stringify({ rom: 'stock-commands', speed: 4, contention: 'measured', memory: 'plus-512k', video: 'scld2', sound: 'ay-8912', extras: 'pi' }), JSON.stringify(config.slots));
}
{
  check('POST keeps a setup', (await post(mine)).status === 200 && readFileSync(file, 'utf8') === mine);
  const got = await read();
  check('GET gives it back, and says it can be kept', got.text === mine && got.kept === true);
  check('no temporary file is left behind', readdirSync(folder).join() === 'lab-setup.json', readdirSync(folder).join());
  check('another POST replaces it whole', (await post('{"a":1}')).status === 200 && readFileSync(file, 'utf8') === '{"a":1}');
}
{
  const before = readFileSync(file, 'utf8');
  const refused = async (name, answer) => check(`refused: ${name}`, answer.status >= 400 && readFileSync(file, 'utf8') === before, `${answer.status} ${answer.body}`);
  await refused('no X-TS2068 header', await post(mine, { app: false }));
  await refused('another site (no Origin)', await call('POST', '/pi/setup', { body: mine, headers: { ...JSON_TYPE, 'X-TS2068': '1' }, app: false }));
  await refused('an Origin that is not this page', await call('POST', '/pi/setup', { body: mine, headers: { ...JSON_TYPE, 'X-TS2068': '1', Origin: 'http://evil.example' }, app: false }));
  await refused('a host name that is not this computer', await post(mine, { host: 'evil.example' }));
  await refused('not sent as application/json', await post(mine, { headers: { 'Content-Type': 'text/plain' } }));
  await refused('more than 4 KB', await post(JSON.stringify({ pad: 'x'.repeat(5000) })));
  await refused('empty', await post(''));
  await refused('not JSON', await post('{nope'));
  await refused('JSON that is not an object', await post('[1,2]'));
  await refused('DELETE without the origin', await call('DELETE', '/pi/setup', { app: false, headers: { 'X-TS2068': '1' } }));
  await refused('GET without the header', await call('GET', '/pi/setup', { app: false }));
  await refused('GET /pi/full without the header', await call('GET', '/pi/full', { app: false }));
}
{
  check('DELETE forgets it, and a second DELETE is no error', (await call('DELETE', '/pi/setup')).status === 200 && !existsSync(file) && (await call('DELETE', '/pi/setup')).status === 200);
  check('then the text is null again', (await read()).text === null);
}
{
  // What is on the card when the plug is pulled or the card is damaged: the bridge never fails, the page decides.
  writeFileSync(`${file}.tmp`, '{"half');
  check('a half-written temporary file is not the setup', (await read()).text === null);
  writeFileSync(file, 'x'.repeat(5000));
  check('a file over 4 KB is not given', (await read()).text === null);
  writeFileSync(file, Buffer.from([0xff, 0xfe, 0x80, 0x41]));
  check('bytes that are not text are not given', (await read()).text === null);
  rmSync(file);
  symlinkSync(join(root, 'elsewhere'), file);
  writeFileSync(join(root, 'elsewhere'), mine);
  check('a link is not followed', (await read()).text === null);
  rmSync(file);
  writeFileSync(file, '{"format":"nonsense"');
  const text = (await read()).text;
  check('a file that is text but is no machine is given, and the page refuses it', text === '{"format":"nonsense"' && configFromText(text).error !== null, String(configFromText(text).error));
  check('a good POST then replaces a broken file', (await post(mine)).status === 200 && (await read()).text === mine);
  rmSync(`${file}.tmp`, { force: true });
}
{
  // The 2068 reaches only 8.3 capital names in the files folder: this file's name is too long for c:.
  check('c: cannot read the setup', (await call('GET', '/pi/file/LAB-SETUP.JSON')).status === 400 && (await call('GET', '/pi/file/lab-setup.json')).status === 400);
  check('c: cannot write or delete it', (await call('PUT', '/pi/file/LAB-SETUP.JSON', { body: 'x', headers: { 'Content-Type': 'application/octet-stream' } })).status === 400
    && (await call('DELETE', '/pi/file/LAB-SETUP.JSON')).status === 400 && readFileSync(file, 'utf8') === mine);
  check('and it is not in the listing', !JSON.parse((await call('GET', '/pi/files')).body).files.some((f) => /LAB/.test(f.name)));
}
{
  // No place to keep it (a card without the partition).
  const lost = await startBridge(['--setup', join(root, 'not-there', 'setup.json')]);
  const info = JSON.parse(await (await fetch(`${lost.url}pi/info`)).text());
  const answer = await fetch(`${lost.url}pi/setup`, { headers: { 'X-TS2068': '1' } });
  const wrote = await fetch(`${lost.url}pi/setup`, { method: 'POST', headers: { 'X-TS2068': '1', 'Content-Type': 'application/json', Origin: new URL(lost.url).origin }, body: mine });
  check('a folder that is not there: still starts, says it cannot keep, and a POST fails with an error', info.setup === true && info.setupKept === false
    && (await answer.json()).kept === false && wrote.status >= 400, `${wrote.status}`);
  lost.stop();
}
{
  // A folder that exists but is no mount point (the data partition is missing under the read-only system): not kept, no write.
  const open = join(root, 'plain'); mkdirSync(open);
  const unmounted = await startBridge(['--setup', join(open, 'setup.json'), '--setup-mount', open]);
  const info = JSON.parse(await (await fetch(`${unmounted.url}pi/info`)).text());
  const post = (text) => fetch(`${unmounted.url}pi/setup`, { method: 'POST', headers: { 'X-TS2068': '1', 'Content-Type': 'application/json', Origin: new URL(unmounted.url).origin }, body: text });
  const wrote = await post(mine);
  check('a folder that is not a mount point: says not kept, and writes nothing', info.setupKept === false && wrote.status >= 400 && !existsSync(join(open, 'setup.json')), `${wrote.status}`);
  // JSON nested far too deep is a refusal, not a crash.
  const nest = (n) => '['.repeat(n) + ']'.repeat(n), deep = nest(2000), deeper = nest(40000);
  const refused = await fetch(`${bridge.url}pi/setup`, { method: 'POST', headers: { 'X-TS2068': '1', 'Content-Type': 'application/json', Origin: new URL(bridge.url).origin }, body: deep }).catch(() => null);
  check('JSON nested too deep (setup) is refused', refused?.status === 400, `${refused?.status}`);
  const sync = await fetch(`${bridge.url}pi/sync`, { method: 'POST', headers: { 'X-TS2068': '1', 'Content-Type': 'application/json', Origin: new URL(bridge.url).origin }, body: deeper }).catch(() => null);
  check('JSON nested too deep (pins) is refused with 400, the bridge goes on', sync?.status === 400 && (await fetch(`${bridge.url}pi/info`)).ok, `${sync?.status}`);
  unmounted.stop();
}
bridge.stop();
rmSync(root, { recursive: true, force: true });
done();
