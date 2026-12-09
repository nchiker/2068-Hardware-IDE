// The lab's System tab and Network screen (step T1, docs/STEP_T_PLAN.md) in headless Chrome, served by the Pi bridge in front of
// the real helper with a pretend nmcli: the tab is there only with a helper; country, On, the list (names shown as text), a
// password typed with real keys that never reach the 2068, Join, wrong password, the tick for 2068 programs, Forget.
// Screens go to out/pi-network/ (1024x600 and 1920x1080). The real NetworkManager and a Pi 400 are not involved.
//                                                                                            node tests/pi-network.mjs
"use strict";
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, attach, sleep } from './browser-lib.mjs';
import { startBridge } from './bridge-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const HELPER = fileURLToPath(new URL('../pi/system/helper', import.meta.url));
const FAKE = fileURLToPath(new URL('./fake-nm.py', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'hwlab-network-'));
const fakes = join(root, 'fakes'), data = join(root, 'data'), run = join(root, 'run'), nmrun = join(root, 'nmrun'), sock = join(run, 'helper.sock');
for (const d of [fakes, data, run, join(data, 'user')]) mkdirSync(d);
for (const name of ['nmcli', 'iw', 'rfkill', 'systemctl']) symlinkSync(FAKE, join(fakes, name));
const hex = (t) => Buffer.from(t, 'utf8').toString('hex').toUpperCase();
const PASS = 'correct horse 9';
const EVIL = '<img src=x onerror=pwned=1>';
writeFileSync(join(fakes, 'world.json'), JSON.stringify({ nmrun, connectivity: 'full', networks: [
  { ssid: hex('Home'), signal: 82, security: 'WPA2', psk: PASS }, { ssid: hex(EVIL), signal: 60, security: 'WPA2', psk: 'whatever-1' },
  { ssid: hex('Cafe free'), signal: 45, security: '' }, { ssid: hex('Newer'), signal: 30, security: 'WPA3', psk: 'sae-secret-1' }] }));
writeFileSync(join(root, 'iso3166.tab'), 'DE\tGermany\nGB\tBritain (UK)\nUS\tUnited States\n');
let said = '';
const helper = spawn('python3', ['-I', HELPER, '--data', data, '--socket', sock, '--nm-run', nmrun, '--uid', String(process.getuid()), '--owner-uid', String(process.getuid()), '--status-cache', '0', '--countries', join(root, 'iso3166.tab'),
  '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl'), '--allow-unmounted']);
helper.stderr.on('data', (d) => { said += d; });
process.on('exit', () => helper.kill('SIGKILL'));
for (let i = 0; i < 100 && !said.includes('ready'); i++) await sleep(50);

const bridge = await startBridge(['--helper', sock, '--programs', join(data, 'user', 'programs'), '--setup', join(data, 'user', 'setup.json')]);
const chrome = await launchChrome({ width: 1024, height: 600, page: `${bridge.url}?appliance` });
const page = await attach({ httpBase: chrome.httpBase, outDir: fileURLToPath(new URL('../out/pi-network', import.meta.url)) });
setTimeout(() => { console.error('pi-network: gave up after 5 minutes'); process.exit(2); }, 300000).unref();
const size = (w, h) => page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
await size(1024, 600);
await page.waitFor(`globalThis.lab && lab.stats.frames > 10`);
const shown = (selector) => page.evaluate(`document.querySelector('${selector}').offsetParent !== null`);
const text = (selector) => page.evaluate(`document.querySelector('${selector}').textContent`);
const info = () => fetch(`${bridge.url}pi/info`).then((r) => r.json());
const choose = (id, value) => page.evaluate(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
const rows = () => page.evaluate(`[...document.querySelectorAll('#net-list .net-row')].map((r) => r.firstChild.textContent)`);
const waitText = (selector, re) => page.waitFor(`${re}.test(document.querySelector('${selector}').textContent)`);

check('with a helper the System tab is there once the lab is open', await page.waitFor(`!document.getElementById('tab-system').hidden`).then(() => true, () => false));
await page.key('F9', 'F9');
await page.click('#tab-system');
await sleep(300);
check('the System tab shows the Network screen: Off is chosen, the Wi-Fi list is not there yet', await shown('#system-panel') && await shown('#net-on') && !await shown('#net-wifi')
  && await page.evaluate(`document.getElementById('net-off').getAttribute('aria-pressed') === 'true'`));
check('the country list comes from the system\'s table', (await page.evaluate(`[...document.querySelectorAll('#net-country option')].map((o) => o.textContent).join('|')`)) === 'Choose…|Britain (UK)|Germany|United States');
await page.shot('network-off-1024');
await page.click('#net-on');
check('On without a country: asked for it, nothing turns on', /country/i.test(await text('#message')) && (await page.evaluate(`document.getElementById('net-on').getAttribute('aria-pressed')`)) === 'false');
await choose('net-country', 'GB');
await waitText('#net-status', /^Off\.$/);
await page.click('#net-on');
await page.waitFor(`document.getElementById('net-on').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#net-list .net-row').length > 0`);
check('On with a country: the list, strongest first, names as text', (await rows()).join('|') === `Home|${EVIL}|Cafe free|Newer`, (await rows()).join('|'));
check('a name that is HTML is not HTML: no element was made, nothing ran', await page.evaluate(`document.querySelector('#net-list img') === null && globalThis.pwned === undefined`));
check('the network is on for 2068 programs too (bridge /pi/info)', (await info()).net === true);
await page.shot('network-list-1024');

// ---- join with typed keys -----------------------------------------------------------------------------------------------
await page.evaluate(`document.querySelector('#net-list .net-row').click()`);
await sleep(200);
check('choosing Home asks for a password, in a hidden box', await shown('#net-password') && (await page.evaluate(`document.getElementById('net-password').type`)) === 'password');
const typedBefore = await page.evaluate(`lab.typedSince`);
const keyboardBefore = await page.evaluate(`JSON.stringify([...lab.machine.keyboard?.rows ?? []])`).catch(() => '');
for (const ch of 'wrong pass') await page.key(ch === ' ' ? ' ' : ch, ch === ' ' ? 'Space' : `Key${ch.toUpperCase()}`, { text: ch, holdMs: 20 });
check('keys typed in the box land in the box, not in the 2068', (await page.evaluate(`document.getElementById('net-password').value`)) === 'wrong pass' && (await page.evaluate(`lab.typedSince`)) === typedBefore
  && (await page.evaluate(`JSON.stringify([...lab.machine.keyboard?.rows ?? []])`).catch(() => '')) === keyboardBefore);
await page.key('Enter', 'Enter', {});
await waitText('#message', /Wrong password/);
check('a wrong password is said, and the box is empty again', (await page.evaluate(`document.getElementById('net-password').value`)) === '' && /Wrong password/.test(await text('#net-status')));
await page.click('#net-show');
check('Show makes the box plain text', (await page.evaluate(`document.getElementById('net-password').type`)) === 'text');
await page.evaluate(`document.getElementById('net-password').focus()`);
for (const ch of PASS) await page.key(ch === ' ' ? ' ' : ch, ch === ' ' ? 'Space' : /[a-z]/i.test(ch) ? `Key${ch.toUpperCase()}` : `Digit${ch}`, { text: ch, holdMs: 20 });
check('the right password, shown, is what was typed', (await page.evaluate(`document.getElementById('net-password').value`)) === PASS);
await page.click('#net-join-button');
await waitText('#net-status', /Connected to Home, 192\.168\.7\.23/);
check('Join: connected to Home with its address', true);
check('the page keeps no password: not in the box, not in the page\'s text, not in what the bridge said', (await page.evaluate(`document.getElementById('net-password').value === '' && !document.body.innerText.includes(${JSON.stringify(PASS)})`)));
check('Forget names the saved network', (await text('#net-forget')) === 'Forget Home' && await shown('#net-forget'));
await page.shot('network-connected-1024');
await size(1920, 1080); await sleep(400); await page.shot('network-connected-1920'); await size(1024, 600);
check('the 2068 got no key from all of it', (await page.evaluate(`lab.typedSince`)) === typedBefore);

// ---- the tick, and Forget ---------------------------------------------------------------------------------------------------
check('the tick is on and so is w: and n:', await page.evaluate(`document.getElementById('net-programs').checked`) && (await info()).net === true);
await page.click('#net-programs');
for (let i = 0; i < 40 && (await info()).net; i++) await sleep(100);
check('unticked: the bridge turns w: and n: off, and the lab\'s own switch follows', (await info()).net === false && /off/.test(await text('#network-text')));
await page.click('#net-programs');
await page.waitFor(`document.getElementById('network').checked === true`);
check('ticked again: on', (await info()).net === true);
await page.click('#net-forget');
await page.waitFor(`document.getElementById('net-forget').hidden`);
check('Forget: nothing saved, status says not connected', /not connected/i.test(await text('#net-status')));
await page.click('#net-off');
await page.waitFor(`document.getElementById('net-off').getAttribute('aria-pressed') === 'true'`);
check('Off: the list goes, programs have no network', !await shown('#net-wifi') && (await info()).net === false);
await page.shot('network-off-again-1024');
check('no errors in the page', page.pageErrors.length === 0, page.pageErrors.join(' | '));
check('the helper\'s log has fixed words only', said.trim() === 'ts2068 helper ready' && !said.includes(PASS));

page.disconnect(); chrome.stop(); bridge.stop(); setTimeout(chrome.remove, 200);
rmSync(root, { recursive: true, force: true });
done();
