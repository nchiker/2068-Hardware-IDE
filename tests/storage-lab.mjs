// Storage in the page (step E2, docs/STORAGE.md), in headless Chrome: the demo saves the screen to c: and the Files panel shows it;
// the file is still there after a reload (IndexedDB, one key per file); import (a name made 8.3 and said so, a refused name,
// a drop that does not load as a tape) and export give the same bytes; Delete; Media off gives error 1; the 64 MB cap says
// "full" (error 4). Screenshots go to out/storage-lab/.      node tests/storage-lab.mjs
// The layout tests (ui-layout, ui-behaviour) cover the Media tab's room; this one looks at what it holds.
"use strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { checker } from './lib.mjs';
import { startBridge } from './bridge-lib.mjs';

const { check, done } = checker();
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const browser = await startBrowser({ outDir: path('../out/storage-lab') });
const temp = mkdtempSync(join(tmpdir(), 'hwlab-lab-'));
const bytesOf = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + (i >> 8) * 7 + seed) & 0xFF);
const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);

const SCREEN = `(() => { const m = lab.machine, ram = m.memory.ram;
  const font = ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF;
  const order = String.fromCharCode(...Array.from({ length: 96 }, (_, i) => i + 32));
  const glyphs = new Map();
  [...order].forEach((c, i) => { const g = Array.from({ length: 8 }, (_, y) => m.bus.peek(font + i * 8 + y)); if (!glyphs.has(g.join())) glyphs.set(g.join(), c); });
  return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
    const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    const cell = Array.from({ length: 8 }, (_, y) => ram[at + y * 256]);
    return glyphs.get(cell.join()) ?? '?'; }).join('').trimEnd()).join('\\n'); })()`;
const screenHas = (text, ms = 30000) => browser.waitFor(`${SCREEN}.includes(${JSON.stringify(text)})`, ms);
const answerYes = async () => { await sleep(60); if (await browser.evaluate(`!document.getElementById('ask').hidden`)) await browser.click('#ask-yes'); };
const choose = async (id, value) => {
  await browser.evaluate(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
  await answerYes();
};
const message = () => browser.evaluate(`document.getElementById('message').textContent`);
const rows = () => browser.evaluate(`[...document.querySelectorAll('#files .file')].map((r) => r.querySelector('b').textContent + ' ' + r.querySelector('i').textContent.replace(/,/g, ''))`);
const listed = (name) => browser.waitFor(`[...document.querySelectorAll('#files .file b')].some((b) => b.textContent === '${name}')`, 5000);
const gone = (name) => browser.waitFor(`![...document.querySelectorAll('#files .file b')].some((b) => b.textContent === '${name}')`, 5000);
const diskBytes = (name) => browser.evaluate(`lab.disk.fileBytes('${name}').then((b) => b && [...b])`).then((b) => (b ? Uint8Array.from(b) : null));
const ready = async () => { await browser.waitFor('globalThis.lab && lab.stats.frames > 10 && lab.disk'); await screenHas('Timex Computer'); };

// A program's view of the part, from the page: the registers $C0-$CF as a Z80 uses them, with time moved by hand (the machine
// runs meanwhile; the part keeps time that never goes back).
const DRIVER = `globalThis.st = (() => {
  const part = () => lab.machine.added.storage, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let now = 5e11;
  const s = { set: (r, v) => part().write(r, v, now), get: (r) => part().read(r, now) };
  s.wait = async () => { for (let n = 0; s.get(0xC1) & 1; n++) { now += 4000; await wait(2); if (n > 5000) throw new Error('stuck'); } };
  s.err = () => (s.get(0xC1) & 2 ? s.get(0xC3) : 0);
  s.name = (text) => { for (const c of text) s.set(0xC7, c.charCodeAt(0)); s.set(0xC7, 0); };
  s.do = async (h, c, name) => { s.set(0xC4, h); if (name) s.name(name); s.set(0xC2, c); await s.wait(); return s.err(); };
  s.put = async (h, n) => { s.set(0xC4, h); for (let at = 0; at < n;) { await s.wait(); const room = s.get(0xC5) | (s.get(0xC6) << 8), k = Math.min(room, n - at); for (let i = 0; i < k; i++) s.set(0xC7, (at + i) & 255); at += k; if (!k) now += 400; } };
  return s; })()`;

// Count the page's own calls to persist(): persisted() answers a boolean whether or not it was asked.
await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__persistCalls = 0; if (navigator.storage) { const p = navigator.storage.persist.bind(navigator.storage); navigator.storage.persist = () => { window.__persistCalls++; return p(); }; }` });
await browser.open();
await ready();
check('the lab starts with the Media tab, Media on, and the card in', await browser.evaluate(`document.getElementById('tab-media') !== null && document.getElementById('media-on').getAttribute('aria-pressed') === 'true' && lab.disk.media === true`));
check('the page asked the browser to keep its storage (persist() called once)', await browser.evaluate(`window.__persistCalls`) === 1);
await browser.click('#tab-media');
check('the Media tab shows the tape line and an empty list', (await browser.evaluate(`document.getElementById('tape-line').textContent`)).startsWith('No tape') && (await rows()).length === 0
  && (await browser.evaluate(`document.getElementById('files').textContent`)).includes('No files yet'));

// ---- the demo, as the owner runs it: choose the * commands ROM, load the tape (LOAD "" is typed for you) ---------------------------
await choose('rom', 'stock-commands');
await browser.waitFor(`lab.slots.rom === 'stock-commands' && lab.machine.added.storage`);
await browser.choose('#file', path('../demos/storage-hw.tap'));
check('the demo says the picture came back the same', await screenHas('THE PICTURE IS THE SAME'), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
check('the Files panel lists SCREEN.SCR, 6,912 bytes', await listed('SCREEN.SCR') && (await rows()).includes('SCREEN.SCR 6912'), (await rows()).join());
check('the tape line shows the tape', (await browser.evaluate(`document.getElementById('tape-line').textContent`)).includes('storage-hw.tap'));
const saved = await diskBytes('SCREEN.SCR');
check('the saved file is the screen: 6,912 bytes, the title in it', saved?.length === 6912 && saved.some((v) => v !== 0));
await browser.shot('files-after-demo');
// m: (E6): not made, then made by FORMAT_VOLUME through the registers (as bank 3 does), then removed.
await browser.click('#tab-media');
const ramLine = () => browser.evaluate(`document.getElementById('ram-line').textContent`);
check('the Media tab says m: is not made', await browser.waitFor(`document.getElementById('ram-line').textContent.startsWith('m: not made')`, 5000), await ramLine());
const formatM = (kb) => browser.evaluate(`(() => { const p = lab.machine.added.storage, t = lab.machine.bus.ticks; p.write(0xC8, ${kb} & 255, t); p.write(0xC9, ${kb} >> 8, t); p.write(0xCA, 0, t); p.write(0xCB, 0, t); p.write(0xC4, 0, t); p.write(0xC2, 10, t); return p.ramInfo() !== null; })()`);
check('FORMAT_VOLUME 64 through the registers makes m:', await formatM(64) === true);
check('the line reads "m: 64 KB, 0 KB used. Not kept."', await browser.waitFor(`document.getElementById('ram-line').textContent === 'm: 64 KB, 0 KB used. Not kept.'`, 5000), await ramLine());
await browser.shot('files-ram-line');
await formatM(0);
check('FORMAT_VOLUME 0 and the line says not made again', await browser.waitFor(`document.getElementById('ram-line').textContent.startsWith('m: not made')`, 5000), await ramLine());

// ---- kept after a reload (IndexedDB, one key per file) ---------------------------------------------------------------------------
await browser.open();                                                    // a new page in the same profile: what was kept stays
await browser.reload();
await ready();
await browser.click('#tab-media');
check('after a reload SCREEN.SCR is still there, the same bytes', await listed('SCREEN.SCR') && same(await diskBytes('SCREEN.SCR'), saved));
check('one IndexedDB key per file: file:SCREEN.SCR', await browser.evaluate(`new Promise((resolve) => { const r = indexedDB.open('ts2068-hardware-lab', 1); r.onsuccess = () => { const q = r.result.transaction('keep').objectStore('keep').getAllKeys(); q.onsuccess = () => resolve(q.result.filter((k) => k.startsWith('file:'))); }; })`).then((k) => k.join() === 'file:SCREEN.SCR'));

// ---- import: a name that is not 8.3 is converted and the message line says so; the bytes are the same ------------------------------
const picture = bytesOf(7000, 5);
writeFileSync(join(temp, 'my holiday picture.scr'), picture);
await browser.choose('#files-input', join(temp, 'my holiday picture.scr'));
check('an import is listed under its 8.3 name', await listed('MY_HOLID.SCR'));
check('the message line says the name was changed', (await message()).includes('Added as MY_HOLID.SCR') && (await message()).includes('my holiday picture.scr'), await message());
check('the imported bytes are the same on the disk', same(await diskBytes('MY_HOLID.SCR'), picture));
check('the 2068 can see it: DIR through the registers lists both files', await (async () => {
  await browser.evaluate(DRIVER);
  const e = await browser.evaluate(`st.do(0, 7)`);                     // DIR
  const names = await browser.evaluate(`(() => { const out = []; const n = st.get(0xC5) | (st.get(0xC6) << 8); st.set(0xC4, 0); for (let i = 0; i < n; i += 16) { let t = ''; for (let c = 0; c < 16; c++) { const v = st.get(0xC7); if (c < 12 && v) t += String.fromCharCode(v); } out.push(t); } return out; })()`);
  await browser.evaluate(`st.do(0, 4)`);
  return e === 0 && names.join() === 'MY_HOLID.SCR,SCREEN.SCR';
})());

// A download gives the same bytes (the click is caught in the page: headless Chrome has nowhere to put the file).
await browser.evaluate(`(() => { window.__got = null; const make = URL.createObjectURL; URL.createObjectURL = (blob) => { window.__got = blob; return make(blob); };
  HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; })()`);
await browser.click('button[data-act=download][data-name="MY_HOLID.SCR"]');
const exported = await browser.waitFor(`window.__got && window.__got.arrayBuffer().then((b) => [...new Uint8Array(b)])`, 5000);
check('Download gives a file called MY_HOLID.SCR with the same bytes', same(Uint8Array.from(exported || []), picture) && await browser.evaluate('window.__name') === 'MY_HOLID.SCR');

// A drop on the list imports; it does not load as a tape or a ROM.
const dropped = bytesOf(300, 9);
await browser.evaluate(`(() => { const t = new DataTransfer(); t.items.add(new File([new Uint8Array([${[...dropped]}])], 'Drop Me.tap'));
  document.getElementById('files').dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true })); })()`);
check('a drop on the list imports DROP_ME.TAP', await listed('DROP_ME.TAP') && same(await diskBytes('DROP_ME.TAP'), dropped));
check('and did not load it as a tape', await browser.evaluate(`lab.files.tape === null || !lab.files.tape.name.toLowerCase().includes('drop')`));
await browser.evaluate(`(() => { const t = new DataTransfer(); t.items.add(new File(['x'], '.bashrc'));
  document.getElementById('files').dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true })); })()`);
check('a name with nothing to use is refused, and the message line is red', await browser.waitFor(`document.getElementById('message').textContent.includes('Not added: .bashrc')`, 3000) && await browser.evaluate(`document.getElementById('message').classList.contains('error')`));
check('and it is not in the list', !(await rows()).some((r) => r.includes('BASHRC')));
await browser.shot('files-imported');

// ---- Delete ---------------------------------------------------------------------------------------------------------------------------
await browser.click('button[data-act=delete][data-name="DROP_ME.TAP"]');
check('Delete takes the file out of the list and the disk', await gone('DROP_ME.TAP') && (await diskBytes('DROP_ME.TAP')) === null);
await browser.reload();
await ready();
await browser.click('#tab-media');
check('and it stays deleted after a reload', await listed('MY_HOLID.SCR') && !(await rows()).some((r) => r.startsWith('DROP_ME')));

// ---- Media off: error 1, in the page and in the demo -------------------------------------------------------------------------------------
await browser.click('#media-on');
check('Media off: the button says so, the list is greyed, the buttons are off', await browser.evaluate(`document.getElementById('media-on').textContent === 'Media off' && lab.disk.media === false && document.querySelector('#files').classList.contains('off') && [...document.querySelectorAll('#files button')].every((b) => b.disabled)`));
await browser.evaluate(DRIVER);
await browser.evaluate(`st.set(0xC4, 0)`);
check('with Media off the part gives error 1 for OPEN_READ, and the status has no MEDIA bit', await browser.evaluate(`st.do(0, 1, 'SCREEN.SCR')`) === 1 && ((await browser.evaluate(`st.get(0xC1)`)) & 8) === 0);
check('the setting is kept over a reload', await (async () => {
  await browser.waitFor(`new Promise((resolve) => { const r = indexedDB.open('ts2068-hardware-lab', 1); r.onsuccess = () => { const q = r.result.transaction('keep').objectStore('keep').get('settings'); q.onsuccess = () => resolve(q.result?.media === false); }; })`, 5000);   // the store writes in its own time
  await browser.reload(); await ready(); return browser.evaluate(`lab.disk.media === false`); })());
await choose('rom', 'stock-commands');
await browser.waitFor(`lab.slots.rom === 'stock-commands' && lab.machine.added.storage`);
await browser.choose('#file', path('../demos/storage-hw.tap'));
check('the demo says NO CARD with error 001', await screenHas('NO CARD'), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await browser.click('#tab-media');
await browser.shot('files-media-off');
await browser.click('#media-on');
check('Media on again: the files are back', await browser.evaluate(`lab.disk.media === true`) && await listed('SCREEN.SCR'));

// ---- a name that is already there is never replaced; a file the 2068 has open is not touched --------------------------------------------------
writeFileSync(join(temp, 'verylongname1.tap'), bytesOf(100, 1)); writeFileSync(join(temp, 'verylongname2.tap'), bytesOf(200, 2));
await browser.choose('#files-input', join(temp, 'verylongname1.tap'));
await browser.choose('#files-input', join(temp, 'verylongname2.tap'));
check('two long names that clash: VERYLONG.TAP and VERYLON1.TAP, each with its own bytes', await listed('VERYLON1.TAP') && same(await diskBytes('VERYLONG.TAP'), bytesOf(100, 1)) && same(await diskBytes('VERYLON1.TAP'), bytesOf(200, 2)));
check('and the message line says so', (await message()).includes('Added as VERYLON1.TAP') && (await message()).includes('already there'), await message());
writeFileSync(join(temp, 'SCREEN.SCR'), bytesOf(50, 3));
await browser.choose('#files-input', join(temp, 'SCREEN.SCR'));
check('importing SCREEN.SCR over the demo\'s file does not replace it: it comes in as SCREEN1.SCR', await listed('SCREEN1.SCR') && same(await diskBytes('SCREEN.SCR'), saved));
await browser.evaluate(DRIVER);
await browser.evaluate(`st.do(2, 2, 'OPEN.TAP')`);
writeFileSync(join(temp, 'open.tap'), bytesOf(10, 4));
await browser.choose('#files-input', join(temp, 'open.tap'));
check('a file the 2068 has open: an import of that name goes to a free name (OPEN1.TAP), the open one is not replaced', await listed('OPEN1.TAP'));
for (const n of ['VERYLONG.TAP', 'VERYLON1.TAP', 'SCREEN1.SCR', 'OPEN1.TAP']) { await browser.click(`button[data-act=delete][data-name="${n}"]`); await gone(n); }
await browser.evaluate(`lab.filesPanel.refresh(true)`);
await browser.click('button[data-act=delete][data-name="OPEN.TAP"]');
check('Delete of a file the 2068 has open is refused and says why', await browser.waitFor(`document.getElementById('message').textContent.includes('is open on the 2068')`, 3000) && await listed('OPEN.TAP'), await message());
await browser.evaluate(`(async () => { await st.do(2, 4); })()`);
await browser.click('button[data-act=delete][data-name="OPEN.TAP"]'); await gone('OPEN.TAP');

// ---- the 64 MB cap says "full" ----------------------------------------------------------------------------------------------------------
// A file is written in 1 MB pieces until the host says no; it is never closed, so the 64 MB do not go to the store.
await browser.evaluate(DRIVER);
const fill = await browser.evaluate(`(async () => {
  const d = lab.disk, chunk = new Uint8Array(1024 * 1024);
  const first = d.open('FILL0.BIN', 'write').file;
  let perFile = 0, error = 0;
  for (;;) { const r = d.write(first, chunk); if (r !== true) { error = r.error; break; } perFile++; }
  let total = perFile, i = 1;
  for (;; i++) {                                                  // more files of 16 MB until the 64 MB are used
    const f = d.open('FILL' + i + '.BIN', 'write').file; let n = 0;
    for (;;) { const r = d.write(f, chunk); if (r !== true) break; n++; }
    total += n; if (n === 0 || i > 6) break;
  }
  const room = await d.free();                                    // under 1 MB is left: leave 300 bytes
  const top = d.write(d.open('TOP.BIN', 'write').file, new Uint8Array(room - 300));
  return { perFile, error, total, room, top: top === true, left: await d.free() };
})()`);
check('one file stops at 16 MB (error 4); all together at 64 MB less what is there; 300 bytes left', fill.perFile === 16 && fill.error === 4 && fill.total >= 62 && fill.total <= 63 && fill.top && fill.left === 300, JSON.stringify(fill));
writeFileSync(join(temp, 'big.dat'), bytesOf(5000, 2));
await browser.choose('#files-input', join(temp, 'big.dat'));
check('importing 5,000 bytes then says it is full, in red', await browser.waitFor(`document.getElementById('message').textContent.includes('Not added: big.dat') && document.getElementById('message').textContent.includes('full')`, 5000) && await browser.evaluate(`document.getElementById('message').classList.contains('error')`), await message());
check('and it is not in the list', !(await rows()).some((r) => r.startsWith('BIG.DAT')));
check('a program writing 600 bytes (300 fit) gets error 4 at CLOSE', await browser.evaluate(`(async () => { const open = await st.do(1, 2, 'PAD.BIN'); await st.put(1, 600); const closed = await st.do(1, 4); return [open, closed]; })()`).then((r) => r.join() === '0,4'));
await browser.evaluate(`(() => { lab.disk.reset(); for (const n of lab.disk.inner.names()) if (/^(FILL|TOP)/.test(n)) lab.disk.inner.erase(n); })()`);
await browser.shot('files-after-cap');


// ---- the page served by the bridge with a folder: the files are the Pi's (Chromium's own Origin on PUT and DELETE) -------------------------
{
  const folder = join(temp, 'card'); mkdirSync(folder);
  const bridge = await startBridge(['--files', folder]);
  await browser.send('Page.navigate', { url: bridge.url });
  check('served by the bridge with --files, the page keeps files in the folder', await browser.waitFor(`location.href === '${bridge.url}' && globalThis.lab && lab.disk && lab.disk.backing.kind === 'pi' && lab.stats.frames > 10`, 30000));
  await browser.click('#tab-media');
  const keptSays = await browser.waitFor(`document.getElementById('files-free').textContent.includes("Pi's folder")`, 5000);   // the panel fills in after a request to the bridge
  check('the panel says where they are kept', keptSays, await browser.evaluate(`document.getElementById('files-free').textContent`));
  writeFileSync(join(folder, 'FROM_PC.TXT'), 'hello');
  check('a file a PC put in the folder shows in the list (looked at every second)', await listed('FROM_PC.TXT'));
  writeFileSync(join(temp, 'to pi.bin'), bytesOf(3000, 6));
  await browser.choose('#files-input', join(temp, 'to pi.bin'));
  check('an import is a PUT with the page\'s own Origin: the folder has the file, the same bytes', await listed('TO_PI.BIN') && same(new Uint8Array(readFileSync(join(folder, 'TO_PI.BIN'))), bytesOf(3000, 6)));
  await browser.click('button[data-act=delete][data-name="TO_PI.BIN"]');
  check('Delete is a DELETE: gone from the folder', await gone('TO_PI.BIN') && !existsSync(join(folder, 'TO_PI.BIN')));
  await choose('rom', 'stock-commands');
  await browser.waitFor(`lab.slots.rom === 'stock-commands' && lab.machine.added.storage`);
  await browser.choose('#file', path('../demos/storage-hw.tap'));
  check('the demo saves SCREEN.SCR into the Pi folder and reads it back the same', await screenHas('THE PICTURE IS THE SAME') && existsSync(join(folder, 'SCREEN.SCR')) && readFileSync(join(folder, 'SCREEN.SCR')).length === 6912);
  const bare = await startBridge([]);
  await browser.send('Page.navigate', { url: bare.url });
  // Stop the first bridge only once the page served by it is gone: it looks at the folder every second, and a busy machine
  // can still be running it when the navigation is asked for (seen under --jobs: "Pi bridge: Failed to fetch").
  await browser.waitFor(`location.href === '${bare.url}' && globalThis.lab && lab.disk && lab.stats.frames > 10`, 30000);
  bridge.stop();
  await browser.click('#tab-media');
  check('served by the bridge with no folder, the panel says the files are NOT kept (they go at power-off)', await browser.waitFor(`document.getElementById('files-free').textContent.startsWith('Not kept')`, 5000) && !(await browser.evaluate(`document.getElementById('files-free').textContent`)).includes('Kept by this browser'), await browser.evaluate(`document.getElementById('files-free').textContent`));
  await browser.shot('files-pi-no-folder');
  await browser.send('Page.navigate', { url: 'about:blank' });
  await browser.waitFor(`location.href === 'about:blank'`, 30000);   // the same race as above: the page polls its bridge every 20 ms
  bare.stop();
}

check('no errors or warnings in the page', browser.pageErrors.length === 0, browser.pageErrors.slice(0, 3).join(' | '));
browser.close();
rmSync(temp, { recursive: true, force: true });
done();
