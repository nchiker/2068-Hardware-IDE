// Step N2 in the page (docs/NETWORK.md), in headless Chrome: the Network tick (off at first, kept by the browser, set by
// no machine file), and the browser's own fetch behind it. Every https request is answered by this test through the
// DevTools protocol, and the names end ".example", which no name server knows: nothing reaches the internet.
// Screenshots go to out/web-lab/.                                                                node tests/web-lab.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { startBridge } from './bridge-lib.mjs';
import { startPretendBridge, startPretendSite, freeUdpPorts } from './pretend-bridge.mjs';
import { createLinkHost } from '../app/link-host.js';
import { createBridgeTransport } from '../app/net-bridge.js';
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

// ---- served by the bridge: --net is the switch -------------------------------------------------------------------
const at = async (url) => {
  await browser.send('Page.navigate', { url });
  await browser.waitFor(`location.href === '${url}' && globalThis.lab && lab.web && lab.stats.frames > 10`, 30000);
};
const leave = async () => { await browser.send('Page.navigate', { url: 'about:blank' }); await sleep(500); };
const words = () => browser.evaluate(`document.getElementById('network-text').textContent`);
const locked = () => browser.evaluate(`document.getElementById('network').disabled`);
{
  const bridge = await startBridge([]);
  await at(bridge.url);
  check('with a bridge started without --net: off, and the tick cannot set it', await locked() === true && await on() === false && await words() === 'Network off (bridge)'
    && await browser.evaluate(`document.getElementById('second-machine').hidden`));
  await browser.shot('bridge');
  await leave();
  bridge.stop();
}
{ // With the network: the page's w: and n: go through the bridge (a pretend one: all on this computer).
  const site = await startPretendSite(['pretend.example'], (request, response) => { response.writeHead(request.url === '/hello' ? 200 : 404); response.end('FROM THE BRIDGE\n'); });
  const [portA, portB] = await freeUdpPorts();
  const common = { site: site.port, ca: site.cert, names: { 'pretend.example': ['1.2.3.4'] } };
  const near = await startPretendBridge({ ...common, udp: portA, peer: portB });
  const far = await startPretendBridge({ ...common, udp: portB, peer: portA });
  await at(near.url);
  check('with --net: on, shown ticked and not to be changed here', await locked() === true && await on() === true && await ticked() === true && await words() === 'Network on (bridge)');
  // The other machine: a link host in this test, behind the other bridge.
  const fromPage = (url, options = {}) => fetch(url, { ...options, headers: { ...options.headers, Origin: far.url.slice(0, -1) } });
  const other = createLinkHost({ transport: createBridgeTransport({ base: far.url, fetch: fromPage }) });
  check('the page takes number 1', await browser.waitFor('lab.web.linking.number() === 1'), await browser.evaluate('lab.web.linking.number()'));
  other.setOn(true);
  await sleep(2000);
  check('... and the machine behind the other bridge number 2', other.number() === 2, other.number());
  await machineUp();
  await type('{OPEN #}4,"w:pretend.example/hello": {INPUT} #4;{LINE} a$: {PRINT} a$: {CLOSE #}4');
  check('w: typed in the page is fetched by the bridge', await screenHas('FROM THE BRIDGE') && near.connects.length === 1, await screen());
  await type('{OPEN #}4,"n:2": {PRINT} #4;"HI TWO": {CLOSE #}4');
  const link = other.link(1, false);
  let got = null;
  for (let i = 0; i < 100 && !(got instanceof Uint8Array); i++) { got = other.receive(link, 64); await sleep(100); }
  check('n: typed in the page reaches the other computer', got instanceof Uint8Array && String.fromCharCode(...got) === 'HI TWO\r', String(got));
  await browser.shot('bridge-net');
  other.close();
  other.setOn(false);
  await leave();
  near.stop(); far.stop(); site.stop();
}
browser.close();
done();
