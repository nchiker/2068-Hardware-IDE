// What the page says and does, with the owner's real keystrokes and clicks (headless Chrome): load results, the question
// before a restart, "Machine restarted", Stock machine, a screen-only tape, Pause, the keyboard way to the controls,
// the palette by keyboard, focus after a menu, a failed start, the two-way link to the speed page.   node tests/ui-behaviour.mjs
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { startBrowser, sleep } from './browser-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const browser = await startBrowser({ outDir: path('../out/ui-behaviour') });
const evaluate = browser.evaluate;
const text = (id) => evaluate(`document.getElementById('${id}').textContent`);
const active = () => evaluate(`document.activeElement === document.body ? 'body' : (document.activeElement.id || document.activeElement.tagName)`);
const asking = () => evaluate(`!document.getElementById('ask').hidden`);
const choose = async (id, value) => {
  await evaluate(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
  await sleep(80);
};
const yes = async () => { if (await asking()) await browser.click('#ask-yes'); };
const SCREEN_HAS = (t) => evaluate(`(() => { const m = lab.machine, ram = m.memory.ram, font = ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF; const g = new Map();
  for (let c = 32; c < 128; c++) g.set(Array.from({ length: 8 }, (_, y) => m.bus.peek(font + (c - 32) * 8 + y)).join(), String.fromCharCode(c));
  const rows = Array.from({ length: 24 }, (_, r) => Array.from({ length: 32 }, (_, c) => { const at = 0x4000 + ((r & 0x18) << 8) + ((r & 7) << 5) + c; return g.get(Array.from({ length: 8 }, (_, y) => ram[at + y * 256]).join()) ?? '?'; }).join(''));
  return rows.join('\\n').includes(${JSON.stringify(t)}); })()`);
const key = (k, code, text, modifiers) => browser.key(k, code, { text, modifiers });
const typeP = () => key('p', 'KeyP', 'p');

await browser.open();
await browser.waitFor('globalThis.lab && lab.stats.frames > 10');
check('the sound counters are on the debug object', await evaluate(`(() => { const s = lab.sound; return s === null || (typeof s.cut === 'number' && typeof s.gap === 'number'); })()`));
// tests/run.mjs does not run the Pi kit's browser test for a change to the app: these are the names the kit reads.
check('the page has what the Pi kit reads (tools/pi-demos.mjs)', await evaluate(`import('/app/lab.js').then(({ DEMOS }) =>
  typeof lab.typing === 'boolean' && typeof lab.watching === 'boolean' && typeof lab.spare === 'number' && 'sound' in lab
  && typeof lab.stats.frames === 'number' && typeof lab.stats.audible === 'number' && typeof lab.machine.tape.state === 'string'
  && ['ask', 'ask-yes', 'message'].every((id) => document.getElementById(id)) && DEMOS.every((d) => document.getElementById('demo-' + d.id)))`));
check('the stock ROM boots', await browser.waitFor(`lab.stats.frames > 200`) && await SCREEN_HAS('Timex Computer'));

// ---- load results ------------------------------------------------------------------------------------------
await browser.choose('#file', path('../tapes/labtest.tap'));
check('a tape says it is loading, and that the machine restarted', await browser.waitFor(`document.getElementById('message').textContent.startsWith('Loading labtest.tap')`, 5000) || (await text('message')).includes('Loaded'), await text('message'));
check('and says "Loaded" when it is done', await browser.waitFor(`document.getElementById('message').textContent.startsWith('Loaded labtest.tap')`, 60000), await text('message'));
check('the program is running', await SCREEN_HAS('HARDWARE LAB TAPE OK'));

// ---- messages are cleared by the next action, and a restart is always said -----------------------------------------------
await browser.click('#eject'); await sleep(200);
check('Eject says the machine restarted', (await text('message')).includes('Machine restarted'), await text('message'));
await choose('speed', '2'); await sleep(100);
check('the next action (a new speed) clears the old message', (await text('message')) === '', await text('message'));
await choose('speed', '1');
for (const [id, value] of [['memory', 'plus-128k'], ['video', 'scld2'], ['extras', 'pi'], ['rom', 'stock-commands']]) {
  await choose(id, value);
  check(`choosing ${id} says "Machine restarted"`, (await text('message')).includes('Machine restarted'), await text('message'));
}

// ---- Stock machine ---------------------------------------------------------------------------------------------------
await browser.click('#tab-machine');
await browser.click('#stock-machine'); await sleep(300);
check('Stock machine: stock ROM, 1x, measured, 48K, stock SCLD, no extras', await evaluate(`JSON.stringify(lab.slots) === JSON.stringify({ rom: 'stock', speed: 1, contention: 'measured', memory: 'stock-48k', video: 'scld', sound: 'ay-8912', extras: 'none' }) && lab.machine.bus.speed === 1 && lab.machine.added.memory === null && lab.machine.added.video === null`), await evaluate('JSON.stringify(lab.slots)'));
check('and says so on screen', (await text('message')).startsWith('Stock TS2068: classic ROM, 1×, measured video delays, 48K, stock SCLD, nothing else fitted.') && (await text('fitted')).startsWith('Stock TS2068'), await text('message'));

// ---- the question before a restart ----------------------------------------------------------------------------------------
await SCREEN_HAS('Timex');
await typeP();
check('typing on the 2068 is noticed', await evaluate('lab.typedSince'));
const machineBefore = await evaluate('lab.machine.memory.ram[0x5C00]');
await choose('memory', 'plus-128k');
check('a change that restarts the machine asks first, in the page (not a dialog)', await asking() && (await text('ask-text')).includes('loses what you typed'), await text('ask-text'));
check('and nothing has changed yet', await evaluate(`lab.slots.memory === 'stock-48k' && lab.machine.added.memory === null`));
await browser.click('#ask-no'); await sleep(150);
check('"Keep it" keeps the machine, and the menu goes back', !(await asking()) && await evaluate(`lab.slots.memory === 'stock-48k' && document.getElementById('memory').value === 'stock-48k' && lab.typedSince`));
await choose('memory', 'plus-128k');
await key('Escape', 'Escape');
check('Esc also keeps it', !(await asking()) && await evaluate(`lab.slots.memory === 'stock-48k'`));
await choose('memory', 'plus-128k');
await browser.click('#ask-yes'); await sleep(200);
check('"Restart" restarts it, and says so', await evaluate(`lab.slots.memory === 'plus-128k' && lab.machine.added.memory !== null && !lab.typedSince`) && (await text('message')).includes('Machine restarted'), await text('message'));
await choose('video', 'scld2');
check('with nothing typed, no question is asked', !(await asking()) && await evaluate(`lab.slots.video === 'scld2'`));
await typeP();
await browser.click('#tab-demos'); await browser.click('#demo-memory');
check('a demo asks too', await browser.waitFor(`!document.getElementById('ask').hidden`, 3000));
await browser.click('#ask-no');
await browser.click('#tab-machine');
await browser.click('#stock-machine');
check('and so does Stock machine', await browser.waitFor(`!document.getElementById('ask').hidden`, 3000));
await browser.click('#ask-yes'); await sleep(300);

// ---- the demos --------------------------------------------------------------------------------------------------------------
const demos = await evaluate(`[...document.querySelectorAll('#demo-list button')].map((b) => [b.querySelector('b').textContent, b.querySelector('span').textContent])`);
check('seventeen demos, each with its own name and a line on what it fits', demos.length === 17 && new Set(demos.map((d) => d[0])).size === 17 && demos.every((d) => d[1].length > 15), demos.map((d) => d[0]).join(', '));
check('the demo list says that a demo restarts the machine', (await evaluate(`document.getElementById('demos-panel').textContent`)).includes('restarts the machine'));
await browser.click('#tab-demos');
await browser.click('#demo-colours');
check('the colour demo says "Press SPACE" when loaded, and what it fitted', await browser.waitFor(`document.getElementById('message').textContent.includes('Loaded New colours.') && document.getElementById('message').textContent.includes('Press SPACE')`, 90000) && (await text('message')).includes('Fitted: SCLD 2'), await text('message'));

// A BASIC demo (the * commands, added memory): its file is put on c:, LOAD "c:flipbook" is typed, and its *PUT leaves a screen in added memory.
await browser.click('#tab-demos');
await browser.click('#demo-flipbook');
check('the Flip book demo is put on c:, loads with the * commands and memory fitted, and its *PUT fills a bank', await browser.waitFor(`document.getElementById('message').textContent.includes('Flip book: put on c: as FLIPBOOK.TAP')`, 90000) && (await text('message')).includes('Fitted: ') && await browser.waitFor(`lab.machine.added.memory.ram.some((v) => v !== 0)`, 90000), await text('message'));

// ---- a tape that does not start, and one that Leap reads ------------------------------------------------------------------
await browser.click('#tab-machine');
await browser.click('#stock-machine'); await sleep(300);
await browser.choose('#file', path('../tapes/labtest.tap'));
await sleep(300);
await evaluate(`(() => { const m = lab.machine; m.memory.ram.set([0xF3, 0x18, 0xFE], 0x8000); m.cpu.state.pc = 0x8000; return 1; })()`);   // the machine hangs: no prompt to type LOAD at
check('a tape that nothing reads says that nothing has started, and what to do', await browser.waitFor(`document.getElementById('message').textContent.startsWith('Nothing has started')`, 40000) && (await text('message')).includes('Reset'), await text('message'));
await browser.click('#reset'); await sleep(300);
await choose('rom', 'leap-v2');
await browser.choose('#file', path('../tapes/labtest.tap'));
check('Leap with a classic tape: "Loaded" comes with a warning to look at the screen', await browser.waitFor(`document.getElementById('message').textContent.startsWith('Loaded labtest.tap') || document.getElementById('message').textContent.startsWith('Nothing has started')`, 60000) && (await text('message')).includes('Leap V2 may not take a classic tape'), await text('message'));
await browser.click('#stock-machine'); await sleep(300);

// ---- LeapNext: its needs, its keys, and a picture tape that must not switch it to the stock ROM -------------------------------
await choose('rom', 'leapnext'); await yes(); await sleep(300);
check('choosing LeapNext fits 512K and the SCLD 2, and says so', await evaluate(`lab.slots.rom === 'leapnext' && lab.slots.memory === 'plus-512k' && lab.slots.video === 'scld2'`) && (await text('message')).includes('Added 512K of memory and the SCLD 2 for LeapNext'), await text('message'));
await choose('memory', 'stock-48k'); await yes(); await sleep(300);
check('less memory picked later is made 512K again', await evaluate(`lab.slots.rom === 'leapnext' && lab.slots.memory === 'plus-512k'`), await evaluate('JSON.stringify(lab.slots)'));
await choose('video', 'scld'); await yes(); await sleep(300);
check('the stock SCLD picked later is made the SCLD 2 again', await evaluate(`lab.slots.rom === 'leapnext' && lab.slots.video === 'scld2'`), await evaluate('JSON.stringify(lab.slots)'));
check('LeapNext starts to its editor', await browser.waitFor(`lab.stats.frames > 100 && lab.machine.added.video && lab.machine.added.video.mode === 4`, 40000));
check('the help line is the Leap keys', (await text('help')).startsWith('Leap: type words in full'), await text('help'));
await browser.choose('#file', path('../demos/scld2-picture.tap'));
await browser.waitFor(`document.getElementById('message').textContent.includes('LeapNext has no tape')`, 10000);
check('a picture tape leaves a LeapNext machine alone (no switch to the * commands ROM) and says it has no tape', await evaluate(`lab.slots.rom === 'leapnext' && lab.slots.memory === 'plus-512k' && lab.slots.video === 'scld2'`) && (await text('message')).includes('LeapNext has no tape'), await text('message'));
await browser.click('#stock-machine'); await yes(); await sleep(300);
// The needs rule on the two other ways in: a machine file, and a remembered setting at the next visit.
const lean = JSON.stringify({ format: 'ts2068-lab-machine', version: 1, name: 'x', slots: { rom: 'leapnext', speed: 1, contention: 'measured', memory: 'stock-48k', video: 'scld', sound: 'ay-8912', extras: 'none' }, roms: { home: null, exrom: null } });
await evaluate(`lab.openMachine('x.ts2068.json', ${JSON.stringify(lean)})`); await yes(); await sleep(300);
check('a LeapNext machine file saved with 48K and the stock SCLD opens as 512K and the SCLD 2', await evaluate(`lab.slots.rom === 'leapnext' && lab.slots.memory === 'plus-512k' && lab.slots.video === 'scld2'`), await evaluate('JSON.stringify(lab.slots)'));
await browser.click('#stock-machine'); await yes(); await sleep(300);
await evaluate(`(async () => { const db = await new Promise((ok, no) => { const r = indexedDB.open('ts2068-hardware-lab', 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const settings = { slots: JSON.parse(${JSON.stringify(lean)}).slots };
  await new Promise((ok, no) => { const t = db.transaction('keep', 'readwrite'); t.objectStore('keep').put(settings, 'settings'); t.oncomplete = ok; t.onerror = () => no(t.error); }); db.close(); return true; })()`);
await browser.reload();
await browser.waitFor('globalThis.lab && lab.stats.frames > 10');
check('a remembered LeapNext setting of 48K and the stock SCLD starts as 512K and the SCLD 2', await evaluate(`lab.slots.rom === 'leapnext' && lab.slots.memory === 'plus-512k' && lab.slots.video === 'scld2'`), await evaluate('JSON.stringify(lab.slots)'));
await browser.click('#stock-machine'); await yes(); await sleep(300);

// ---- a tape that holds only a screen -----------------------------------------------------------------------------------------
await browser.choose('#file', path('../demos/scld2-picture.tap'));
await sleep(500);
check('a picture tape fits the * commands ROM and the SCLD 2 and says what it types', await evaluate(`lab.slots.rom === 'stock-commands' && lab.slots.video === 'scld2' && lab.slots.memory !== 'stock-48k'`) && (await text('message')).includes('*load "" screen'), await text('message'));
check('and the picture loads (mode 2, 256 colours)', await browser.waitFor(`lab.machine.added.video && lab.machine.added.video.mode === 2 && document.getElementById('message').textContent.startsWith('Loaded scld2-picture.tap')`, 240000), `${await text('message')} / mode ${await evaluate('lab.machine.added.video?.mode')} / tape ${await evaluate('lab.machine.tape.state')}`);
check('with the chart in the picture', await evaluate(`(() => { const d = lab.frame.getContext('2d').getImageData(0, 0, 640, 240).data, s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return s.size > 200; })()`));
await browser.shot('picture-tape');
check('the tape is at its end', (await evaluate('lab.machine.tape.state')) === 'done');
await browser.click('#reset'); await sleep(300);
check('Reset puts the tape back at its start, and says so', (await evaluate('lab.machine.tape.state')) === 'ready' && (await text('message')).includes('back at its start'), await text('message'));

// ---- Pause -----------------------------------------------------------------------------------------------------------------------
await browser.click('#stock-machine'); await sleep(300);
await browser.click('#pause'); await sleep(300);
const shownPause = await evaluate(`(() => { const n = document.getElementById('notice'), t = document.getElementById('tv').getBoundingClientRect(), b = n.getBoundingClientRect(); return !n.hidden && n.textContent === 'Paused' && b.left >= t.left && b.right <= t.right && b.top >= t.top && b.bottom <= t.bottom; })()`);
check('Paused is shown over the picture', shownPause);
await browser.click('#tab-look'); await browser.click('#tab-video');
await browser.click('#test-picture'); await sleep(600);
check('Test picture while paused still shows (the picture is redrawn)', await evaluate(`lab.paused && (() => { const d = lab.frame.getContext('2d').getImageData(0, 0, 640, 240).data, s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return s.size > 200; })()`));
await browser.choose('#file', path('../tapes/labtest.tap'));
check('loading a tape while paused takes the machine off pause', await browser.waitFor(`!lab.paused && document.getElementById('notice').hidden`, 5000));
await browser.waitFor(`document.getElementById('message').textContent.startsWith('Loaded labtest')`, 90000);

// ---- the keyboard way in and out -----------------------------------------------------------------------------------------------
await browser.click('#stock-machine'); await sleep(300);
await evaluate('document.activeElement.blur()');
await key('F9', 'F9');
check('F9 moves from the 2068 to the first button', (await active()) === 'load', await active());
let reached = false;
for (let i = 0; i < 30 && !reached; i++) { await key('Tab', 'Tab'); reached = await evaluate(`!!document.activeElement.closest('aside')`); }
check('Tab goes on along the buttons into the panel', reached, await active());
await key('Escape', 'Escape');
check('Esc comes back to the 2068', (await active()) === 'body');
await typeP();
check('and typing reaches the 2068 again', await evaluate('lab.typedSince') && await SCREEN_HAS('P'));
await browser.click('#keys-button');
check('Keys shows the key (F9) and Esc, under Keys', (await evaluate(`document.getElementById('help-focus').getBoundingClientRect().height`)) > 0 && (await text('help-focus')).includes('F9') && (await text('help-focus')).includes('Esc'));
await browser.click('#keys-button');

// ---- paste: the browser's own paste event, and the button -------------------------------------------------------------
await browser.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: new URL(browser.url).origin });
const clip = (t) => evaluate(`navigator.clipboard.writeText(${JSON.stringify(t)}).then(() => true)`);
const ctrlV = async (side = 'ControlLeft') => {
  await browser.keyDown('Control', side, 2);
  await browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'v', code: 'KeyV', modifiers: 2, windowsVirtualKeyCode: 86, commands: side === 'ControlLeft' ? ['paste'] : [] });
  await sleep(150);
  await browser.keyUp('v', 'KeyV', 2);
  await browser.keyUp('Control', side);
};
const pasted = () => browser.waitFor(`document.getElementById('message').textContent.startsWith('Pasted ')`, 30000);
await browser.click('#reset'); await sleep(4000);
await clip('10 eFromClip é\n');
await ctrlV();
check('Ctrl+V types the clipboard on the 2068, and counts what it skipped', await pasted() && await SCREEN_HAS('REM FromClip') && (await text('message')).includes('1 skipped'), await text('message'));
await clip('20 eByButton\n');
await browser.click('#paste');
check('the Paste button does the same, and hands the keyboard back', await pasted() && await SCREEN_HAS('REM ByButton') && (await active()) === 'body', await text('message'));
await clip('30 e' + 'x'.repeat(200));
await ctrlV(); await sleep(400);
await key('Escape', 'Escape');
check('a key stops a paste', (await text('message')).startsWith('Paste stopped after'), await text('message'));
await ctrlV(); await sleep(300);
await browser.click('#reset'); await sleep(200);
check('so does Reset', !(await text('message')).startsWith('Pasting') && !(await evaluate('lab.typing')), await text('message'));
await sleep(4000);
await evaluate(`document.getElementById('message').textContent = ''`);
await ctrlV('ControlRight'); await sleep(300);
check('right Ctrl+V is still SYMBOL SHIFT+V, not a paste', (await text('message')) === '' && await evaluate('lab.typedSince'), await text('message'));
await choose('rom', 'leapnext'); await yes();
await browser.waitFor(`lab.machine.added.video && lab.machine.added.video.mode === 4`, 40000);
await clip('new\nPRINT 1\nPRINT 2\n');
await ctrlV();
check('on LeapNext the paste follows the ROM to its end', await pasted(), await text('message'));
await choose('rom', 'leapnextc'); await yes();
await browser.waitFor(`lab.stats.frames > 100 && lab.machine.added.video && lab.machine.added.video.mode === 4`, 40000);
await clip('int f() {\n\tx;\n}\nsave "c:ui"\n');
await ctrlV();
const savedC = `new Promise((ok) => { const r = indexedDB.open('ts2068-hardware-lab', 1); r.onsuccess = () => { const q = r.result.transaction('keep').objectStore('keep').get('file:UI.C'); q.onsuccess = () => { r.result.close(); ok(q.result ? new TextDecoder().decode(q.result.bytes ?? q.result) : null); }; }; })`;
await pasted();
await browser.waitFor(`(${savedC}).then((t) => t !== null)`, 10000).catch(() => {});
check('on LeapNext-C a pasted tab is four spaces and the } line is not indented', (await evaluate(savedC)) === 'int f() {\n    x;\n}\n', JSON.stringify(await evaluate(savedC)));
await browser.click('#tab-machine'); await browser.click('#stock-machine'); await yes(); await sleep(300);
// The browser aims "paste" at the text selection: one left in the panel must not take it away from the 2068.
await sleep(4000);
await evaluate(`(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('fitted')); getSelection().removeAllRanges(); getSelection().addRange(r); document.activeElement.blur(); })()`);
await clip('40 eSelected\n');
await ctrlV();
check('a selection left in the panel does not stop Ctrl+V', await pasted() && await SCREEN_HAS('REM Selected'), await text('message'));
await evaluate('getSelection().removeAllRanges()');

// ---- the palette by keyboard ---------------------------------------------------------------------------------------------------------
await browser.click('#tab-look'); await browser.click('#tab-video');
await browser.click('#test-picture'); await yes(); await sleep(600);
await evaluate(`document.getElementById('palette').focus()`);
await key('ArrowRight', 'ArrowRight'); await key('ArrowDown', 'ArrowDown');
check('the palette is reached by keyboard: arrows choose colour 17', (await text('edit-name')).startsWith('Colour 17:') && (await active()) === 'palette', await text('edit-name'));
check('the swatches are not stolen by the 2068 (typing did not change)', await evaluate(`document.activeElement.id === 'palette'`));
await key('Escape', 'Escape');
check('Esc leaves the palette', (await active()) === 'body');
const pw = await evaluate(`document.getElementById('palette').getBoundingClientRect().width`);
check('the palette uses the panel (at least 190 px at 1366x768; it was 13-px swatches before)', pw >= 190, String(pw));

// ---- focus goes back to the 2068 --------------------------------------------------------------------------------------------------------
await browser.click('#tab-machine');
await browser.click('#reset');
check('a click on a button hands the keyboard back', (await active()) === 'body', await active());
await browser.click('#speed');
await choose('speed', '2');
check('a menu used with the mouse hands the keyboard back', (await active()) === 'body', await active());
await evaluate(`document.getElementById('rom').focus()`);
await key('Escape', 'Escape');
check('a menu left with Esc hands the keyboard back', (await active()) === 'body');
await choose('speed', '1');
await evaluate(`document.getElementById('stage').dispatchEvent(new Event('pointerdown'))`);

// ---- long errors can be read ------------------------------------------------------------------------------------------------------------------
await browser.size(390, 740); await sleep(300);
writeFileSync(path('../out/ui-behaviour/not-a-tape.md'), 'Not a tape and not a cartridge.\n');
await browser.choose('#file', path('../out/ui-behaviour/not-a-tape.md'));
await sleep(500);
const err = await evaluate(`(() => { const m = document.getElementById('message'), b = m.getBoundingClientRect(); return { cls: m.className, h: b.height, left: b.left, right: b.right, full: m.textContent }; })()`);
check('a long error opens over the picture, wrapped, so all of it can be read', err.cls.includes('error') && err.h > 40 && err.left >= 0 && err.right <= 390.5 && err.full.includes('use a .dck'), JSON.stringify(err));
await browser.shot('long-error-390');
await browser.size(1366, 768);

// ---- saved files are named after the machine ---------------------------------------------------------------------------------------------------
const downloads = path('../out/ui-behaviour/downloads');
rmSync(downloads, { recursive: true, force: true }); mkdirSync(downloads, { recursive: true });
await browser.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
await choose('rom', 'stock-commands'); await yes(); await choose('speed', '4');
await browser.click('#save-machine');
const file = `${downloads}/commands-rom-4x-48k-128k-scld-2.ts2068.json`;
for (let i = 0; i < 50 && !existsSync(file); i++) await sleep(100);
check('a saved file is named for the real machine, not a speed preset', existsSync(file) && JSON.parse(readFileSync(file)).slots.video === 'scld2', file);
await browser.click('#stock-machine'); await yes();

// ---- the failed start ----------------------------------------------------------------------------------------------------------------------------------
await browser.send('Network.enable');
await browser.send('Network.setBlockedURLs', { urls: ['*ts2068-1.rom'] });
await evaluate('globalThis.oldPage = true');
await browser.reload();
await sleep(2500);
const failed = await evaluate(`(() => ({ notice: document.getElementById('notice').textContent, shown: !document.getElementById('notice').hidden, failed: document.body.classList.contains('failed'), message: document.getElementById('message').textContent, error: document.getElementById('message').classList.contains('error') }))()`);
check('a failed start names the file and says what to do', failed.shown && failed.failed && failed.error && failed.notice.includes('roms/ts2068-1.rom') && failed.message.includes('node tools/serve.mjs'), JSON.stringify(failed));
await browser.shot('start-failure');
await browser.send('Network.setBlockedURLs', { urls: [] });
browser.pageErrors.length = 0;

// ---- the speed page and the lab ------------------------------------------------------------------------------------------------------------------------
await browser.open();
await browser.waitFor('globalThis.lab && lab.stats.frames > 10');
check('the Compare tab links to the speed page', await evaluate(`document.querySelector('#compare-panel a').getAttribute('href') === 'app/speed.html'`));
const speedPage = await (await fetch(`${browser.url}app/speed.html`)).text();
check('the speed page links back to the lab', speedPage.includes('href="../index.html"'));
const speedJs = await (await fetch(`${browser.url}app/speed.js`)).text();
check('and its rows have plain names', speedJs.includes('Writing the screen flat out') && !/'screen hammer'\s*\)?\s*;/.test(speedJs.replace(/\.replace\([^)]*\)/g, '')));

check('no errors or warnings in the page', browser.pageErrors.length === 0, browser.pageErrors.slice(0, 4).join(' | '));
browser.close();
done();
