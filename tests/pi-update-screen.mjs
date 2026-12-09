// The lab's System > Update screen (step T2, docs/STEP_T_PLAN.md) in headless Chrome, served by the Pi bridge in front of the real
// helper, a local test server and THROWAWAY signing keys: Check, the notes shown as text, Install N with its progress, the
// version line, Factory version, and the errors in plain words (not signed, needs a new card, nothing published). A real Enter key
// presses Check. Screens go to out/pi-update/ (1024x600 and 1920x1080). The real GitHub, the real keys and a Pi 400 are not involved.
//                                                                                          node tests/pi-update-screen.mjs
"use strict";
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, attach, sleep } from './browser-lib.mjs';
import { startBridge } from './bridge-lib.mjs';
import { updateWorld } from './update-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const HELPER = fileURLToPath(new URL('../pi/system/helper', import.meta.url));
const FAKE = fileURLToPath(new URL('./fake-nm.py', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'hwlab-upscreen-'));
const fakes = join(root, 'fakes'), data = join(root, 'data'), boot = join(root, 'boot'), run = join(root, 'run'), sock = join(run, 'helper.sock');
for (const d of [fakes, join(data, 'net'), join(data, 'app'), join(data, 'user'), boot, run]) mkdirSync(d, { recursive: true });
chmodSync(join(data, 'net'), 0o700); chmodSync(join(data, 'app'), 0o755);
for (const name of ['nmcli', 'iw', 'rfkill', 'systemctl']) symlinkSync(FAKE, join(fakes, name));
writeFileSync(join(fakes, 'world.json'), JSON.stringify({ nmrun: join(root, 'nmrun'), networks: [], connectivity: 'full' }));
writeFileSync(join(root, 'iso3166.tab'), 'GB\tBritain (UK)\n');
writeFileSync(join(data, 'net', 'state.json'), JSON.stringify({ on: true, country: 'GB' }), { mode: 0o600 });     // the network is on already
writeFileSync(join(boot, 'index.html'), 'factory'); writeFileSync(join(boot, 'VERSION'), 'factory1 2026-12-01\n');
const world = await updateWorld(root);
process.on('exit', () => world.close());
const NOTES = 'Faster <b>demos</b> & a nicer screen';
world.publish({ notes: NOTES });

let said = '';
const helper = spawn('python3', ['-I', HELPER, '--data', data, '--socket', sock, '--nm-run', join(root, 'nmrun'), '--uid', String(process.getuid()), '--owner-uid', String(process.getuid()), '--status-cache', '0',
  '--countries', join(root, 'iso3166.tab'), '--nmcli', join(fakes, 'nmcli'), '--iw', join(fakes, 'iw'), '--rfkill', join(fakes, 'rfkill'), '--systemctl', join(fakes, 'systemctl'),
  '--boot-lab', boot, '--app-choice', join(root, 'choice'), '--keys', world.trusted, '--update-base', world.BASE, '--allow-unmounted']);
helper.stderr.on('data', (d) => { said += d; });
process.on('exit', () => helper.kill('SIGKILL'));
for (let i = 0; i < 100 && !said.includes('ready'); i++) await sleep(50);

const bridge = await startBridge(['--helper', sock, '--programs', join(data, 'user', 'programs'), '--setup', join(data, 'user', 'setup.json')]);
const chrome = await launchChrome({ width: 1024, height: 600, page: `${bridge.url}?appliance` });
const page = await attach({ httpBase: chrome.httpBase, outDir: fileURLToPath(new URL('../out/pi-update', import.meta.url)) });
setTimeout(() => { console.error('pi-update-screen: gave up after 5 minutes'); process.exit(2); }, 300000).unref();
const size = (w, h) => page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
await size(1024, 600);
await page.waitFor(`globalThis.lab && lab.stats.frames > 10`);
const shown = (selector) => page.evaluate(`document.querySelector('${selector}').offsetParent !== null`);
const text = (selector) => page.evaluate(`document.querySelector('${selector}').textContent`);
const waitText = async (selector, re) => { if (!await page.waitFor(`${re}.test(document.querySelector('${selector}').textContent)`, 15000)) throw new Error(`${selector} never said ${re}: "${await text(selector)}"`); };
const state = () => { try { return JSON.parse(readFileSync(join(data, 'app', 'state.json'), 'utf8')); } catch { return null; } };

await page.waitFor(`!document.getElementById('tab-system').hidden`);
await page.key('F9', 'F9');
await page.click('#tab-system');
await page.click('#sys-update');
await sleep(300);
check('the Update screen: the version line says factory, there is Check, no Install, no Factory button yet', await shown('#sys-updates') && !await shown('#sys-network') && /^Factory version \(factory1 2026-12-01\)\.$/.test(await text('#up-version'))
  && await shown('#up-check') && !await shown('#up-install') && !await shown('#up-factory'), await text('#up-version'));
await page.shot('update-start-1024');

// A real Enter key presses Check.
await page.evaluate(`document.getElementById('up-check').focus()`);
await page.key('Enter', 'Enter', { text: '\r' });
await waitText('#up-line', /Update 2 is ready/);
check('Check: update 2 is ready, "Install 2" shows, the notes are text (no element was made)', await shown('#up-install') && (await text('#up-install')) === 'Install 2' && (await text('#up-notes')) === NOTES
  && await page.evaluate(`document.querySelector('#up-notes b') === null`), `${await text('#up-line')} | ${await shown('#up-install')} | ${await text('#up-install')} | ${await text('#up-notes')}`);
await page.shot('update-ready-1024');
await size(1920, 1080); await sleep(400); await page.shot('update-ready-1920'); await size(1024, 600);
await page.click('#up-install');
await waitText('#up-line', /is installed/);
check('Install 2: installed, the version line says update 2 on trial, the Factory button shows, the progress is gone', /^Update 2 \(abc123 2026-12-09\), on trial\.$/.test(await text('#up-version')) && await shown('#up-factory')
  && !await shown('#up-progress') && !await shown('#up-install') && state()?.folder === 'lab-2' && state()?.trial === true, `${await text('#up-version')} | ${JSON.stringify(state())}`);
await page.shot('update-installed-1024');
await size(1920, 1080); await sleep(400); await page.shot('update-installed-1920'); await size(1024, 600);
await page.click('#up-factory');
await waitText('#up-line', /factory version is back/i);
check('Factory version: the state names no copy, the button goes, the line says it', state()?.folder === null && !await shown('#up-factory') && /^Factory version/.test(await text('#up-version')));

// The errors, in plain words.
const asks = async (re, setup) => { setup(); await page.click('#up-check'); await waitText('#up-line', re); return text('#up-line'); };
check('not signed by a trusted key: said plainly', /not signed by us/.test(await asks(/not signed/, () => world.publish({ key: 'wrong' }))));
await page.shot('update-error-1024');
check('needs a newer system: "Needs a new card", and no Install', /Needs a new card/.test(await asks(/Needs a new card/, () => world.publish({ number: 3, system: 2 }))) && !await shown('#up-install'));
check('a signed file that is not a lab: the plain words after Install', await (async () => {
  world.publish({ number: 4, kind: 'noindex' });
  await page.click('#up-check'); await waitText('#up-line', /Update 4 is ready/);
  await page.click('#up-install'); await waitText('#up-line', /damaged/);
  return state()?.folder === null;
})());
check('nothing published: said', /No update has been published/.test(await asks(/No update/, () => { for (const f of ['update.json', 'update.json.sig']) rmSync(join(world.assets, f), { force: true }); })));
// Release 2 was installed once and went back with Factory version: the card's floor (2) keeps it from being installed again.
check('after Factory version the same release 2 is not offered again (the floor): "newest version"', /newest version/.test(await asks(/newest/, () => world.publish({ number: 2 }))) && !await shown('#up-install'));
world.publish({ number: 5 });
await page.click('#up-check'); await waitText('#up-line', /Update 5 is ready/);
await page.click('#up-install'); await waitText('#up-line', /is installed/);
check('the same number as the lab now runs: "newest version", and no Install', /newest version/.test(await asks(/newest/, () => {})) && !await shown('#up-install'));
await page.click('#sys-net');
check('Network is one click away', await shown('#sys-network') && !await shown('#sys-updates'));
check('no errors in the page', page.pageErrors.length === 0, page.pageErrors.join(' | '));
check('the helper\'s log has fixed words only', said.trim() === 'ts2068 helper ready');
page.disconnect(); chrome.stop(); bridge.stop(); setTimeout(chrome.remove, 200);
rmSync(root, { recursive: true, force: true });
done();
