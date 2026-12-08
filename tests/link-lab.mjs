// Step N3 in the page: two windows of one headless Chrome, linked by BroadcastChannel. The "2nd machine" button, the
// numbers, the owner's lines typed in each, a program sent across, and the second window keeping no files. Nothing leaves
// this computer. Screenshots go to out/link-lab/.                                                node tests/link-lab.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { lab2068 } from './page-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const browser = await startBrowser({ outDir: fileURLToPath(new URL('../out/link-lab', import.meta.url)) });
const one = lab2068(browser);

await browser.open();
// The demo reads the project's public page: answered here, from the file in this folder. Nothing else may be asked for.
const PUBLIC = 'https://nchiker.github.io/2068-Hardware-IDE/demos/network.txt';
const asked = [];
browser.on('Fetch.requestPaused', ({ requestId, request }) => {
  asked.push(request.url);
  const page = request.url === PUBLIC ? { requestId, responseCode: 200, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }],
    body: readFileSync(new URL('../demos/network.txt', import.meta.url)).toString('base64') } : null;
  browser.send(page ? 'Fetch.fulfillRequest' : 'Fetch.failRequest', page ?? { requestId, errorReason: 'NameNotResolved' }).catch(() => {});
});
await browser.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
await one.ready();
const shown = (id) => browser.evaluate(`document.getElementById('${id}').textContent`);
const asks = () => browser.waitFor(`!document.getElementById('ask').hidden`);
const rom = (page) => page.evaluate(`document.getElementById('rom').value`);
const SETUP = '2nd machine needs Network and Classic + * commands. Set both? (restarts)';
await browser.click('#second-machine');
check('"2nd machine" on a stock machine asks to set both', await asks() && await shown('ask-text') === SETUP, await shown('ask-text'));
await browser.click('#ask-no');
check('... "Not now" changes nothing and opens nothing', await one.on() === false && await rom(browser) === 'stock'
  && !(await (await fetch(`${browser.httpBase}/json`)).json()).some((t) => /[?&]second/.test(t.url)));
await browser.click('#second-machine');
await asks();
await browser.click('#ask-yes');
const page = await browser.window((t) => /[?&]second/.test(t.url));
const two = lab2068(page);
await two.ready();
check('"Set both" sets them here and opens a second window with both', await one.on() === true && await rom(browser) === 'stock-commands'
  && await two.on() === true && await two.ticked() === true && await rom(page) === 'stock-commands', `${await rom(browser)} ${await rom(page)}`);
check('... the first is machine 1, the second 2', await browser.waitFor('lab.web.linking.number() === 1') && await page.waitFor('lab.web.linking.number() === 2'),
  `${await browser.evaluate('lab.web.linking.number()')} ${await page.evaluate('lab.web.linking.number()')}`);
check('... and the second is past the start screen', await page.waitFor('lab.stats.frames > 230 && !lab.typing') && !(await two.screen()).includes('Timex Computer'), await two.screen());

// The owner's lines, with real keys.
await one.keys.start();
await one.screenHas('Timex Computer');
await one.keys.extended('4'); await one.keys.text('4,"n:2":'); await one.keys.text('p'); await one.keys.text('#4;"HELLO":'); await one.keys.extended('5'); await one.keys.text('4');
await browser.shot('sender-typed');
await one.keys.enter();
check('window 1: OPEN #4,"n:2": PRINT #4;"HELLO": CLOSE #4', await one.screenHas('0 OK'), await one.screen());
await browser.shot('sender');
await two.keys.start();
await two.keys.extended('4'); await two.keys.text('4,"n:1":'); await two.keys.text('i'); await two.keys.text('#4;'); await two.keys.extended('3'); await two.keys.text('a$:'); await two.keys.text('p'); await two.keys.text('a$');
await page.shot('receiver-typed');
await two.keys.enter();
check('window 2, typed afterwards, shows HELLO', await two.screenHas('HELLO') && await two.screenHas('0 OK'), await two.screen());
await page.shot('receiver');

await one.type('{SAVE} "c:mine"');
await page.evaluate(`(setTimeout(() => location.reload(), 50), true)`);
await sleep(500);
await two.ready();
check('the second window has a copy of c:, and says its files are not kept', await page.waitFor('lab.stats.frames > 230 && !lab.typing && lab.web.linking.number() === 2')
  && (await page.evaluate(`lab.disk.files().then((f) => f.map((e) => e.name).join())`)) === 'MINE.TAP'
  && await page.waitFor(`document.getElementById('files-free').textContent === 'Second machine: these files go when its window closes.'`)
  && await page.evaluate(`document.getElementById('second-machine').hidden`));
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
await browser.click('#tab-demos');
await browser.click('#demo-network');
check('the Network demo asks first, and the network stays off until answered', await browser.waitFor(`!document.getElementById('ask').hidden`)
  && await shown('ask-text') === 'This demo uses your network. Turn it on?' && await shown('ask-yes') === 'Turn it on' && await one.on() === false, await shown('ask-text'));
await browser.click('#ask-yes');
await browser.waitFor(`document.getElementById('ask').hidden`);
if (await browser.waitFor(`!document.getElementById('ask').hidden`, 500)) await browser.click('#ask-yes');       // "this restarts the machine"
check('... "Turn it on" ticks it, and the demo runs, reading the public copy of its text', await one.on() === true && await one.screenHas('press 2nd machine', 90000)
  && await one.screenHas('read by a 2068 with OPEN #') && asked.length === 1 && asked[0] === PUBLIC, `${asked} ${await one.screen()}`);
await browser.shot('demo-waiting');
await browser.click('#tab-machine');
await browser.click('#second-machine');
check('"2nd machine" runs the other half by itself: the line, the picture and the answer arrive', await two.screenHas('It came over n: from 1.', 90000) && await one.screenHas('n: works both ways.', 40000), `${await one.screen()} / ${await two.screen()}`);
await browser.shot('demo-one');
await page.shot('demo-two');
// The second window reads the web too, before this test can answer for it: Chrome's refusal of that one address is expected.
const others = page.pageErrors.filter((e) => !(e.includes('ERR_NAME_NOT_RESOLVED') && e.includes(PUBLIC)));
check('no errors in either page', browser.pageErrors.length === 0 && others.length === 0, [...browser.pageErrors, ...others].join(' / '));
page.disconnect();
browser.close();
done();
