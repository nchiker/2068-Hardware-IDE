// Step N3 in the page: two windows of one headless Chrome, linked by BroadcastChannel. The "2nd machine" button, the
// numbers, the owner's lines typed in each, a program sent across, and the second window keeping no files. Nothing leaves
// this computer. Screenshots go to out/link-lab/.                                                node tests/link-lab.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { lab2068 } from './page-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const browser = await startBrowser({ outDir: fileURLToPath(new URL('../out/link-lab', import.meta.url)) });
const one = lab2068(browser);

await browser.open();
await one.ready();
await one.machineUp();
await browser.click('#network');
check('the first window is machine 1', await browser.waitFor('lab.web.linking.number() === 1'), await browser.evaluate('lab.web.linking.number()'));
await one.type('{SAVE} "c:mine"');
await browser.click('#second-machine');
const page = await browser.window((t) => /[?&]second/.test(t.url));
const two = lab2068(page);
await two.ready();
check('"2nd machine" opens a second window with the network on', await two.on() === true && await two.ticked() === true);
check('... which is machine 2', await page.waitFor('lab.web.linking.number() === 2'), await page.evaluate('lab.web.linking.number()'));
check('... has a copy of c:, and says its files are not kept', (await page.evaluate(`lab.disk.files().then((f) => f.map((e) => e.name).join())`)) === 'MINE.TAP'
  && await page.waitFor(`document.getElementById('files-free').textContent === 'Second machine: these files go when its window closes.'`)
  && await page.evaluate(`document.getElementById('second-machine').hidden`));
await two.machineUp();

await one.type('{OPEN #}4,"n:2": {PRINT} #4;"HELLO": {CLOSE #}4');
check('window 1: OPEN #4,"n:2": PRINT #4;"HELLO": CLOSE #4', await one.screenHas('0 OK'), await one.screen());
await browser.shot('sender');
await two.type('{OPEN #}4,"n:1": {INPUT} #4;{LINE} a$: {PRINT} a$');
check('window 2, typed afterwards, shows HELLO', await two.screenHas('HELLO') && await two.screenHas('0 OK'), await two.screen());
await page.shot('receiver');
await two.type('{CAT} "n:"');
check('CAT "n:" in window 2', await two.screenHas('n:2  this machine') && await two.screenHas('n:1'), await two.screen());
await page.shot('cat');

await two.type('10 {PRINT} "SENT FROM TWO"');
await two.type('{SAVE} "n:1" {LINE} 10');
await one.type('{LOAD} "n:2"');
check('SAVE "n:1" in one window, LOAD "n:2" in the other: it runs', await one.screenHas('SENT FROM TWO'), await one.screen());
await browser.shot('loaded');

await two.type('{SAVE} "c:theirs"');
await sleep(300);
const kept = await browser.evaluate(`new Promise((resolve) => { const open = indexedDB.open('ts2068-hardware-lab', 1); open.onsuccess = () => { const r = open.result.transaction('keep').objectStore('keep').getAllKeys(); r.onsuccess = () => resolve(r.result.filter((k) => k.startsWith('file:')).join()); }; })`);
check('a file saved in the second window is not kept', kept === 'file:MINE.TAP' && (await page.evaluate(`lab.disk.files().then((f) => f.map((e) => e.name).join())`)) === 'MINE.TAP,THEIRS.TAP', kept);

await browser.click('#network');
await one.type('{CAT} "n:"');
check('network off in window 1: CAT "n:" is J', await one.screenHas('J Invalid I/O device'), await one.screen());
// The Network demo: it asks before turning the network on, and "2nd machine" then runs the other half by itself.
const shown = (id) => browser.evaluate(`document.getElementById('${id}').textContent`);
await browser.click('#tab-demos');
await browser.click('#demo-network');
check('the Network demo asks first, and the network stays off until answered', await browser.waitFor(`!document.getElementById('ask').hidden`)
  && await shown('ask-text') === 'Network needs the network. Turn it on?' && await shown('ask-yes') === 'Turn it on' && await one.on() === false, await shown('ask-text'));
await browser.click('#ask-yes');
await browser.waitFor(`document.getElementById('ask').hidden`);
if (await browser.waitFor(`!document.getElementById('ask').hidden`, 500)) await browser.click('#ask-yes');       // "this restarts the machine"
check('... "Turn it on" ticks it, and the demo runs: nothing of its own on the web here', await one.on() === true && await one.screenHas('Now press: 2nd machine', 90000)
  && await one.screenHas('the web: nothing to read.'), await one.screen());
await browser.shot('demo-waiting');
await browser.click('#tab-machine');
await browser.click('#second-machine');
check('"2nd machine" runs the other half by itself: the line, the picture and the answer arrive', await two.screenHas('It came over n: from 1.', 90000) && await one.screenHas('n: works both ways.', 40000), `${await one.screen()} / ${await two.screen()}`);
await browser.shot('demo-one');
await page.shot('demo-two');
check('no errors in either page', browser.pageErrors.length === 0 && page.pageErrors.length === 0, [...browser.pageErrors, ...page.pageErrors].join(' / '));
page.disconnect();
browser.close();
done();
