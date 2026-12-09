// The kiosk's page (step T0, docs/STEP_T_PLAN.md) in headless Chrome, served by the Pi bridge with --setup, as on the Pi:
// the 2068 alone with no pointer; F9 (a real key) shows the whole lab and the pointer, F9 or Esc hides it; the starting
// setup is the full machine; a choice is kept by the bridge and comes back after a reload with the browser's own store
// emptied; "Starting setup" forgets it; a demo keeps nothing; a bad saved setup starts the full machine and F9 still works.
// Screenshots go to out/pi-lab/. Nothing here has run on a Pi 400.                              node tests/pi-lab.mjs
"use strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, attach, sleep } from './browser-lib.mjs';
import { startBridge } from './bridge-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const root = mkdtempSync(join(tmpdir(), 'hwlab-pi-lab-'));
const folder = join(root, 'files'), file = join(folder, 'lab-setup.json');
mkdirSync(folder);
const bridge = await startBridge(['--files', folder, '--setup', file]);
const chrome = await launchChrome({ width: 1024, height: 600, page: `${bridge.url}?appliance` });
const page = await attach({ httpBase: chrome.httpBase, outDir: fileURLToPath(new URL('../out/pi-lab', import.meta.url)) });
setTimeout(() => { console.error('pi-lab: gave up after 5 minutes'); process.exit(2); }, 300000).unref();
const size = (w, h) => page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
await size(1024, 600);
const ready = () => page.waitFor(`globalThis.lab && lab.stats.frames > 10`);
const slots = () => page.evaluate(`JSON.stringify(lab.slots)`).then(JSON.parse);
const FULL = { rom: 'stock-commands', speed: 4, contention: 'measured', memory: 'plus-512k', video: 'scld2', sound: 'ay-8912', extras: 'pi' };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const shown = (selector) => page.evaluate(`document.querySelector('${selector}').offsetParent !== null`);
const pointer = () => page.evaluate(`getComputedStyle(document.querySelector('#stage')).cursor + '/' + getComputedStyle(document.body).cursor`);
const choose = (id, value) => page.evaluate(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
const saved = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
const reload = async () => {                       // as after a power cut: the browser's own store is empty
  await page.send('Storage.clearDataForOrigin', { origin: new URL(bridge.url).origin, storageTypes: 'all' });
  await page.evaluate('(globalThis.oldPage = true)');
  await page.send('Page.reload');
  await page.waitFor(`!globalThis.oldPage && globalThis.lab && lab.stats.frames > 10`);
};

await ready();
check('the kiosk shows only the 2068, and no pointer', await page.evaluate(`document.body.classList.contains('appliance')`) && !await shown('header') && !await shown('aside') && (await pointer()) === 'none/none', await pointer());
check('no helper (a card without one): no System tab', !await shown('#tab-system') && (await page.evaluate(`document.getElementById('tab-system').hidden`)));
check('with nothing chosen it is the full machine', same(await slots(), FULL), JSON.stringify(await slots()));
check('five seconds of "F9: lab" are shown', await shown('#f9-hint'));
await page.shot('kiosk-1024');

// ---- F9 shows the lab, F9 or Esc hides it -------------------------------------------------------------------------
await page.key('F9', 'F9');
check('F9 shows the whole lab: buttons and panel, and the pointer', await shown('header') && await shown('aside') && await shown('#panel') && (await pointer()) !== 'none/none' && !await shown('#f9-hint'), await pointer());
check('and the lab shows what is fitted', (await page.evaluate(`document.getElementById('memory').value + '/' + document.getElementById('speed').value`)) === 'plus-512k/4');
await page.shot('lab-1024');
check('"Starting setup" is there (the Pi only)', await shown('#starting-setup'));
await size(1920, 1080); await sleep(400); await page.shot('lab-1920'); await size(1024, 600);
check('the 2068 keeps running behind it', await page.evaluate(`(async () => { const a = lab.stats.frames; await new Promise((r) => setTimeout(r, 300)); return lab.stats.frames > a; })()`));
await page.key('F9', 'F9');
check('F9 again hides it, and the pointer', !await shown('header') && !await shown('aside') && (await pointer()) === 'none/none');
await page.key('F9', 'F9');
await page.key('Escape', 'Escape');
check('Esc hides it too', !await shown('header') && !await shown('aside'));
// while the lab is open its keys are the lab's, even after a click on the picture
await page.key('F9', 'F9');
check('links that leave the lab are not offered in the kiosk (keyword manual, speed page)', !await shown('#manual-link') && !await shown('a[href="app/speed.html"]'));
const typedBefore = await page.evaluate(`lab.typedSince`);
await page.click('#stage');
await page.key('a', 'KeyA', { text: 'a' });
check('a click on the picture, then a letter: the lab is still open and the 2068 got no key', await shown('aside') && (await page.evaluate(`lab.typedSince`)) === typedBefore);
await page.key('Escape', 'Escape');
check('Esc closes the lab even after a click on the picture', !await shown('header') && !await shown('aside'));
await page.key('a', 'KeyA', { text: 'a' });
check('and with the lab closed the letter goes to the 2068', (await page.evaluate(`lab.typedSince`)) === true);

// ---- a choice is kept, and comes back with an empty browser store -------------------------------------------------
check('nothing is written until something is chosen', saved() === null);
// a demo's machine is never what sound, joystick or media then save: only the machine in force at power-on (or chosen)
await page.key('F9', 'F9');
await page.evaluate(`document.getElementById('tab-demos').click()`);
await page.evaluate(`document.querySelector('[id^=demo-]').click()`);
await sleep(500);
if (await shown('#ask')) await page.click('#ask-yes');
await sleep(500);
const demoSlots = await slots();
await page.click('#sound'); await sleep(500);
check('power-on, a demo, then mute: what is kept is the full machine, not the demo\'s', saved() === null || (same(saved().slots, FULL) && saved().lab.muted === true), JSON.stringify(saved()?.slots) + ' demo: ' + JSON.stringify(demoSlots));
if (saved()) rmSync(file);
await reload();
await page.key('F9', 'F9');
await choose('speed', '2');
await sleep(500);
check('a choice in the Machine tab is kept by the bridge at once', saved()?.slots?.speed === 2 && saved().slots.rom === 'stock-commands', JSON.stringify(saved()?.slots));
check('and the lab choices (sound, joystick, media) go with it', saved()?.lab?.muted === false && saved().lab.joystick === false && saved().lab.media === true, JSON.stringify(saved()?.lab));
await page.click('#joystick'); await sleep(500);
check('the joystick choice is kept', saved()?.lab?.joystick === true);
await reload();
check('after a reload with the store emptied the choice is back: 2x, joystick on', (await slots()).speed === 2 && await page.evaluate(`document.getElementById('joystick').getAttribute('aria-pressed') === 'true'`), JSON.stringify(await slots()));
check('and the rest is the full machine still', (await slots()).memory === 'plus-512k' && (await slots()).extras === 'pi');
check('the kiosk is still only the 2068', !await shown('header'));

// ---- a demo keeps nothing --------------------------------------------------------------------------------------
const before = readFileSync(file, 'utf8');
await page.key('F9', 'F9');
await page.evaluate(`document.getElementById('tab-demos').click()`);
await page.evaluate(`document.querySelector('[id^=demo-]').click()`);
await sleep(500);
if (await shown('#ask')) await page.click('#ask-yes');
await sleep(500);
check('a demo keeps nothing: the saved setup is as it was', readFileSync(file, 'utf8') === before);

// ---- Starting setup -------------------------------------------------------------------------------------------
await page.evaluate(`document.getElementById('tab-machine').click()`);
await page.click('#starting-setup');
await sleep(800);
if (await shown('#ask')) { await page.click('#ask-yes'); await sleep(800); }
check('"Starting setup" forgets the saved one and is the full machine', saved() === null && same(await slots(), FULL), JSON.stringify(await slots()));
check('the joystick is back off', await page.evaluate(`document.getElementById('joystick').getAttribute('aria-pressed') === 'false'`));
await reload();
check('and it stays the full machine after a reload', same(await slots(), FULL));

// ---- a bad saved setup cannot lock anyone out ------------------------------------------------------------------------
for (const [name, text] of [['not JSON', '{"half'], ['a setup this version cannot fit', JSON.stringify({ format: 'ts2068-lab-machine', version: 1, name: 'x', slots: { rom: 'nothing', speed: 4 } })], ['empty', '']]) {
  writeFileSync(file, text);
  await reload();
  const message = await page.evaluate(`document.getElementById('message').textContent`);
  check(`saved setup ${name}: the full machine starts, with a message`, same(await slots(), FULL) && /not usable/.test(message), message);
  check('... and the message shows even in the kiosk', await shown('#message'));
  await page.key('F9', 'F9');
  check('... F9 still opens the lab', await shown('aside'));
  await page.key('F9', 'F9');
}
await page.key('F9', 'F9');
await choose('speed', '2'); await sleep(500);
check('a choice replaces the bad file', saved()?.slots?.speed === 2);
await page.key('F9', 'F9');
check('no errors in the page', page.pageErrors.length === 0, page.pageErrors.join(' | '));

page.disconnect(); chrome.stop(); bridge.stop(); setTimeout(chrome.remove, 200);
rmSync(root, { recursive: true, force: true });
done();
