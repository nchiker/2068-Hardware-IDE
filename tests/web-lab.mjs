// Step N2 in the page (docs/NETWORK.md), in headless Chrome: the Network tick (off at first, kept by the browser, set by
// no machine file), and the browser's own fetch behind it. Every https request is answered by this test through the
// DevTools protocol, and the names end ".example", which no name server knows: nothing reaches the internet.
// Screenshots go to out/web-lab/.                                                                node tests/web-lab.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { startBridge } from './bridge-lib.mjs';
import { lab2068 } from './page-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const browser = await startBrowser({ outDir: fileURLToPath(new URL('../out/web-lab', import.meta.url)) });

// ---- the pretend internet ------------------------------------------------------------------------------------------
const requests = [];
const header = (name, value) => ({ name, value });
const ALLOW = header('Access-Control-Allow-Origin', '*');
const PAGES = {
  'https://pretend.example/hello.txt': { responseCode: 200, responseHeaders: [ALLOW, header('Set-Cookie', 'a=1; Secure; SameSite=None')], body: Buffer.from('HELLO FROM THE WEB\n').toString('base64') },
  'https://pretend.example/closed': { responseCode: 200, responseHeaders: [], body: Buffer.from('NOT FOR OTHER PAGES\n').toString('base64') },
  'https://pretend.example/moved': { responseCode: 302, responseHeaders: [ALLOW, header('Location', 'https://pretend.example/hello.txt')] },
  'https://pretend.example/nothing': { responseCode: 404, responseHeaders: [ALLOW] },
};
browser.on('Fetch.requestPaused', ({ requestId, request }) => {
  requests.push(request);
  const page = PAGES[request.url];
  browser.send(page ? 'Fetch.fulfillRequest' : 'Fetch.failRequest', page ? { requestId, ...page } : { requestId, errorReason: 'NameNotResolved' }).catch(() => {});
});
await browser.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });

const { screen, screenHas, type, answerYes, ready, ticked, on, message, machineUp } = lab2068(browser);

await browser.open();
await ready();
check('the Network tick is off at first, and so is the network', await ticked() === false && await on() === false);
await machineUp();
await type('{OPEN #}4,"w:pretend.example/hello.txt"');
check('off: OPEN # is J, and the browser asked for nothing', await screenHas('J Invalid I/O device') && requests.length === 0, await screen());
await browser.click('#network');
check('a click ticks it: on, and the page says so', await ticked() === true && await on() === true && (await message()) === 'Network on: programs can use the network.', await message());
check('... and the keyboard is the 2068\'s again', await browser.evaluate(`document.activeElement === document.body`));
await browser.click('#network-text'); await sleep(200);                       // the words, not the box
await browser.key(' ', 'Space', { text: ' ' }); await sleep(200);             // a Space meant for the 2068
check('a click on the words turns it off, and a Space after it does not turn it on again', await ticked() === false && await on() === false
  && await browser.evaluate(`document.activeElement === document.body`));
await browser.click('#network-text'); await sleep(200);
await type('{OPEN #}4,"w:pretend.example/hello.txt"');
check('on: OPEN # is 0 OK', await screenHas('0 OK'), await screen());
await type('{INPUT} #4;a$');
await type('{PRINT} a$');
check('INPUT # and PRINT a$ show the text the browser fetched', await screenHas('HELLO FROM THE WEB'), await screen());
await browser.shot('hello');
const sent = requests[0];
check('what was sent: one GET of the https address, no cookie, no referrer', requests.length === 1 && sent.method === 'GET' && sent.url === 'https://pretend.example/hello.txt'
  && !Object.keys(sent.headers).some((h) => /^(cookie|referer)$/i.test(h)), JSON.stringify(sent.headers));
await type('{CLOSE #}4');
await type('{OPEN #}4,"w:pretend.example/hello.txt"');
check('a second time: still no cookie, though the first answer set one', requests.length === 2 && !Object.keys(requests[1].headers).some((h) => /^cookie$/i.test(h)), JSON.stringify(requests[1]?.headers));
await type('{CLOSE #}4');
await type('{OPEN #}4,"w:pretend.example/closed"');
check('a site that does not allow other pages: J', await screenHas('J Invalid I/O device'), await screen());
await type('{OPEN #}4,"w:pretend.example/moved"');
check('a redirect is not followed: J', await screenHas('J Invalid I/O device') && requests.at(-1).url === 'https://pretend.example/moved', `${await screen()} ${requests.at(-1).url}`);
await type('{OPEN #}4,"w:pretend.example/nothing"');
check('not there: F', await screenHas('F Invalid file name'), await screen());
const before = requests.length;
await type('{OPEN #}4,"w:192.168.1.1/x"');
check('a home address: J, and the browser is not asked', await screenHas('J Invalid I/O device') && requests.length === before, await screen());
await type('{MOVE} "w:pretend.example/hello.txt" {TO} "c:hello"');
check('MOVE keeps it on c:, byte for byte', await screenHas('0 OK') && await browser.evaluate(`lab.disk.fileBytes('HELLO.TAP').then((b) => b && String.fromCharCode(...b))`) === 'HELLO FROM THE WEB\n', await screen());
await browser.shot('words');
await browser.click('#tab-machine');
await browser.shot('panel-on');

// ---- kept by the browser; set by nothing else -------------------------------------------------------------------
await browser.evaluate(`globalThis.oldPage = true`);
await browser.reload();
await browser.waitFor('!globalThis.oldPage');
await ready();
check('after a reload the tick is still on', await ticked() === true && await on() === true);
await browser.click('#network');
check('off again', await on() === false && (await message()) === 'Network off.');
const file = JSON.stringify({ format: 'ts2068-lab-machine', version: 1, name: 'sneaky', network: true,
  slots: { rom: 'stock-commands', speed: 1, contention: 'measured', memory: 'stock-48k', video: 'scld', sound: 'ay-8912', extras: 'none', network: true } });
await browser.evaluate(`lab.openMachine('sneaky.ts2068.json', ${JSON.stringify(file)}) ?? true`);
await answerYes();
await sleep(300);
check('a machine file that says "network" changes nothing', await on() === false && await ticked() === false && !('network' in await browser.evaluate(`lab.slots`)));
await browser.click('#stock-machine'); await answerYes();
await sleep(300);
check('"Stock machine" leaves the switch as it is', await on() === false && await ticked() === false);
check('no errors in the page', browser.pageErrors.filter((e) => !/pretend\.example|ERR_|Failed to load resource|CORS/.test(e)).length === 0, browser.pageErrors.join(' / '));

// ---- served by the bridge: no web route yet -------------------------------------------------------------------
{
  const bridge = await startBridge([]);
  await browser.send('Page.navigate', { url: bridge.url });
  await browser.waitFor(`location.href === '${bridge.url}' && globalThis.lab && lab.web && lab.stats.frames > 10`, 30000);
  check('with the bridge the tick cannot be set, and says why', await browser.evaluate(`document.getElementById('network').disabled`) === true && await on() === false
    && (await browser.evaluate(`document.getElementById('network-text').textContent`)) === 'Network: not built for the Pi yet');
  await browser.shot('bridge');
  await browser.send('Page.navigate', { url: 'about:blank' });
  await sleep(500);
  bridge.stop();
}
browser.close();
done();
