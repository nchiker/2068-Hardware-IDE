// The page, in headless Chrome: it boots, takes typing, makes sound, loads a tape, a cartridge and a ROM,
// remembers them, and fits the window without scrolling.      node tests/page.mjs
// Screenshots go to out/page/.
import { readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { checker, LEAP_FONT, LEAP_ORDER } from './lib.mjs';
import { startBridge } from './bridge-lib.mjs';

const { check, done } = checker();
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const browser = await startBrowser({ outDir: path('../out/page') });

// The screen as text, read through the ROM's own characters (see tests/lib.mjs for Leap's).
const SCREEN = `(() => { const m = lab.machine, ram = m.memory.ram, leap = lab.slots.rom === 'leap-v2';
  const font = leap ? ${LEAP_FONT} : ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF;
  const order = leap ? ${JSON.stringify(LEAP_ORDER)} : String.fromCharCode(...Array.from({ length: 96 }, (_, i) => i + 32));
  const glyphs = new Map();
  [...order].forEach((c, i) => { const g = Array.from({ length: 8 }, (_, y) => m.bus.peek(font + i * 8 + y));
    for (const shape of leap ? [g.map((row) => row | (row >> 1)), g] : [g]) if (!glyphs.has(shape.join())) glyphs.set(shape.join(), c); });
  return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
    const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    const cell = Array.from({ length: 8 }, (_, y) => ram[at + y * 256]);
    return glyphs.get(cell.join()) ?? (leap ? glyphs.get(cell.map((b) => b ^ 255).join()) : undefined) ?? '?'; }).join('').trimEnd()).join('\\n'); })()`;
const screenHas = (text, ms) => browser.waitFor(`${SCREEN}.includes(${JSON.stringify(text)})`, ms);
// The frame as the machine drew it (lab.frame), before the page scales it to the box.
const drawn = `(() => { const d = lab.frame.getContext('2d').getImageData(0, 0, 640, 240).data;
  const seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); return seen.size; })()`;

// A change that restarts the machine asks first when something was typed: these answer yes, as a person would.
const answerYes = async () => { await sleep(60); if (await browser.evaluate(`!document.getElementById('ask').hidden`)) { await browser.click('#ask-yes'); return true; } return false; };
const press = async (selector) => { await browser.click(selector); await answerYes(); };
const lookAt = async (name) => { await browser.click('#tab-look'); await browser.click(`#tab-${name}`); };

await browser.open();
check('the page starts', await browser.waitFor('globalThis.lab && lab.stats.frames > 10'));
check('the stock ROM boots', await screenHas('Timex Computer'));
check('the picture is drawn on the canvas', await browser.waitFor(`${drawn} >= 2`));

check('sound is running', await browser.waitFor('lab.soundRunning'));
const speed = await (async () => { const a = await browser.evaluate('[lab.stats.frames, performance.now()]'); await sleep(4000);
  const b = await browser.evaluate('[lab.stats.frames, performance.now()]'); return (b[0] - a[0]) / ((b[1] - a[1]) / 1000) / 60.1145; })();
check('it runs at real speed', speed > 0.95 && speed < 1.05, `${(speed * 100).toFixed(1)}%`);

// Real key presses: PRINT "Hi" and ENTER
for (const [key, code, text, modifiers] of [['p', 'KeyP', 'p'], ['"', 'Quote', '"', 8], ['H', 'KeyH', 'H', 8], ['i', 'KeyI', 'i'], ['"', 'Quote', '"', 8]]) await browser.key(key, code, { text, modifiers });
await browser.key('Enter', 'Enter', { text: '\r' });
check('typing on the PC keyboard reaches BASIC', await screenHas('Hi\n') && await screenHas('0 OK'), JSON.stringify((await browser.evaluate(SCREEN)).replace(/\n+/g, ' | ')));

// The keyboard design's modifier keys, with real browser key presses.
await browser.key('e', 'KeyE', { text: 'e' });                                   // REM
await browser.keyDown('Control', 'ControlLeft', 2);
await sleep(150);
await browser.key('p', 'KeyP', { modifiers: 2 });
await browser.keyUp('Control', 'ControlLeft');
await sleep(150);
check('Ctrl is SYMBOL SHIFT in the page: Ctrl+P types "', await screenHas('REM "'));
await browser.key('Alt', 'AltLeft', {});
await browser.key('q', 'KeyQ', { text: 'q' });
check('Alt is EXTEND MODE in the page: then Q types SIN', await screenHas('REM "SIN'), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await browser.key('[', 'BracketLeft', { text: '[' });
check('[ is typed in its two steps', await screenHas('SIN ['), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
check('Tab and Alt leave the keyboard with the 2068', await browser.evaluate('document.activeElement === document.body'));
for (let i = 0; i < 12; i++) await browser.key('Backspace', 'Backspace', { holdMs: 100 });

// A tone: written straight to the sound chip, as BASIC's sound keywords are awkward to type from a test.
const audibleBefore = await browser.evaluate('lab.stats.audible');
await browser.evaluate(`(() => { const s = lab.machine.sound, t = lab.machine.bus.ticks; for (const [r, v] of [[0, 100], [1, 0], [7, 0x3E], [8, 15]]) { s.portWrite(0xF5, r, t); s.portWrite(0xF6, v, t); } return 1; })()`);
await sleep(1000);
const audibleAfter = await browser.evaluate('lab.stats.audible');
check('a tone reaches the sound output', audibleAfter - audibleBefore > 30, `${audibleAfter - audibleBefore} frames with sound`);

// Pause really stops; Reset restarts the ROM.
await browser.click('#pause'); await sleep(300);
const held = await browser.evaluate('lab.stats.frames'); await sleep(600);
check('Pause stops the machine', held === await browser.evaluate('lab.stats.frames'));
await browser.click('#pause');
check('and Resume starts it again', await browser.waitFor(`lab.stats.frames > ${held + 20}`));
await browser.click('#reset');
check('Reset restarts the ROM', await browser.waitFor(`lab.machine.sound.regs[8] === 0`) !== null && await screenHas('Timex Computer'));

// A tape: no typing needed.
await browser.choose('#file', path('../tapes/labtest.tap'));
check('a loaded tape loads and runs by itself', await screenHas('HARDWARE LAB TAPE OK', 30000));
await browser.shot('tape');

// A cartridge.
const cart = path('../../Leap-IDE/arcade/build/play-breakout.dck');
if (existsSync(cart)) {
  await browser.choose('#file', cart);
  check('a loaded cartridge is put in', await browser.waitFor('lab.machine.memory.hasCartridge'));
  const first = await browser.waitFor(`lab.stats.frames > 0 && lab.machine.memory.ram.subarray(0x4000, 0x5800).reduce((n, v) => n + (v !== 0), 0) > 100`);
  await sleep(2500);
  check('and the game draws its screen', first === true && !(await browser.evaluate(SCREEN)).includes('Timex'));
  await browser.shot('cartridge');
  await browser.evaluate('globalThis.oldPage = true');     // so the checks wait for the NEW page
  await browser.reload();
  check('after a page reload the cartridge is still in', await browser.waitFor('!globalThis.oldPage && globalThis.lab && lab.machine.memory.hasCartridge && lab.files.cartridge.name === "play-breakout.dck"'));
} else check('cartridge file present', false, cart);

await press('#eject');
check('Eject gives a plain machine', await screenHas('Timex Computer') && !(await browser.evaluate('lab.machine.memory.hasCartridge')));

// A bad file says why.
await browser.choose('#file', path('../README-none.md').replace('README-none.md', 'LICENSE'));
check('a wrong file is refused with a reason', await browser.waitFor(`document.getElementById('message').textContent.includes('use a .dck')`));

// Joystick mode with real arrow keys.
await browser.click('#joystick');
await browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowLeft', code: 'ArrowLeft' });
check('arrow keys work joystick 1', await browser.waitFor('lab.machine.sound.joystick[0] === 0xFB', 3000));
await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft' });
check('and let go', await browser.waitFor('lab.machine.sound.joystick[0] === 0xFF', 3000));
await browser.click('#joystick');

// ---- the lab (Release 0.2) ----------------------------------------------------------------------------
await browser.size(1366, 768);
const text = (id) => browser.evaluate(`document.getElementById('${id}').textContent`);
const choose = async (id, value) => {
  const got = await browser.evaluate(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); return s.value; })()`);
  await answerYes();
  return got;
};

await choose('speed', '4');
check('choosing 4x changes the running machine', await browser.waitFor('lab.machine.bus.speed === 4'));
check('the box says what differs from stock', (await text('fitted')).includes('Processor: 4×'), await text('fitted'));
check('it says faster video delays are an assumption', (await text('caveat')).includes('assumption'));
check('it checks that the ROM still starts', await browser.waitFor(`document.getElementById('boots').textContent === 'ROM starts: yes'`));
await browser.click('#reset');
check('and the page machine does boot at 4x', await screenHas('Timex Computer'));
await lookAt('memory');
await choose('contention', 'none');
check('turning delays off shows in the memory map', await browser.waitFor(`!document.getElementById('map').textContent.includes('delayed')`, 3000));
await choose('contention', 'measured');
const map = await browser.waitFor(`document.getElementById('map').textContent.includes('delayed') && [...document.querySelectorAll('#map tr')].map((r) => [...r.cells].map((c) => c.textContent).join(' ')).join(' | ')`, 3000);
check('the memory map shows ROM, screen RAM and where delays apply', /HOME ROM.*RAM · screen delayed.*C000/.test(map), map);
check('the status says how much processor time is to spare', await browser.waitFor(`document.getElementById('status').textContent.includes('to spare')`, 5000),
  `${(await browser.evaluate('lab.spare')).toFixed(1)}x at 4x in headless Chrome`);

// The experimental 8x, with the picture drawn and sound playing.
// Switching must not freeze the page, although the boot check runs then: watch the longest gap between ticks.
await browser.evaluate(`(() => { globalThis.gap = 0; let last = performance.now(); globalThis.gapTimer = setInterval(() => { const now = performance.now(); gap = Math.max(gap, now - last); last = now; }, 10); return 1; })()`);
await choose('speed', '8');
await browser.waitFor(`document.getElementById('boots').textContent === 'ROM starts: yes'`);
const longest = await browser.evaluate('(clearInterval(gapTimer), gap)');
check('switching to 8x never freezes the page for long, boot check included', longest < 250, `longest pause ${longest.toFixed(0)} ms`);
await sleep(2000);                                           // let the sound queue settle
const a8 = await browser.evaluate('[lab.stats.frames, performance.now()]');
await sleep(5000);
const b8 = await browser.evaluate('[lab.stats.frames, performance.now()]');
const at8 = (b8[0] - a8[0]) / ((b8[1] - a8[1]) / 1000) / 60.1145;
check('at 8x the page still keeps real time (stock ROM waiting)', at8 > 0.95 && at8 < 1.05, `${(at8 * 100).toFixed(1)}%, ${(await browser.evaluate('lab.spare')).toFixed(1)}x to spare`);
await choose('speed', '4');

// Save the machine, change it, open the saved file again.
const downloads = path('../out/page/downloads');
rmSync(downloads, { recursive: true, force: true }); mkdirSync(downloads, { recursive: true });
await browser.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
await browser.click('#tab-machine');
await browser.click('#save-machine');
const saved = `${downloads}/classic-rom-4x.ts2068.json`;
for (let i = 0; i < 50 && !existsSync(saved); i++) await sleep(100);
check('Save writes a machine file named after the machine', existsSync(saved) && JSON.parse(readFileSync(saved)).slots.speed === 4, saved);
await press('#stock-machine');
check('Stock machine goes back to a stock one', await browser.waitFor('lab.machine.bus.speed === 1'));
await browser.choose('#file', saved);
check('opening the file brings the machine back', await browser.waitFor('lab.machine.bus.speed === 4') && (await text('message')).includes('Opened'));
await browser.evaluate('globalThis.oldPage = true');
await browser.reload();
check('the machine is remembered after a reload', await browser.waitFor('!globalThis.oldPage && globalThis.lab && lab.slots.speed === 4 && lab.machine.bus.speed === 4'));
await press('#stock-machine');

// Compare two machines.
await browser.click('#tab-compare');
await choose('other', '1');
await browser.click('#run');
check('a comparison finishes', await browser.waitFor(`!lab.comparing && !document.getElementById('results').hidden`, 90000));
const verdict = await text('verdict');
check('twice the processor is twice as fast on arithmetic', verdict === 'B (Twice as fast) is 2.00× as fast as A (yours).', `${verdict}  ${await text('time-0')} / ${await text('time-1')}, simulator ${await text('host-0')} / ${await text('host-1')}`);
const after = await browser.evaluate('lab.stats.frames');
check('the machine on screen carries on afterwards', await browser.waitFor(`lab.stats.frames > ${after + 20}`, 5000));
await choose('bench', 'fill');
await choose('other', '4');
await browser.click('#run');
await browser.waitFor('!lab.comparing', 90000);
check('video delays show up in a comparison', /^B \(Stock, no video delays\) is 1\.\d\d× as fast as A \(yours\)\.$/.test(await text('verdict')), await text('verdict'));
await browser.shot('compare');

// The panel must not scroll or run past its edge, and the page must not scroll.
const clipped = `(() => { const body = document.querySelector('.body'), box = document.getElementById('panel').getBoundingClientRect(), out = [];
  if (body.scrollHeight > body.clientHeight + 1) out.push('panel scrolls ' + body.scrollHeight + ' in ' + body.clientHeight);
  if ([...document.getElementById('panel').querySelectorAll('*')].some((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.right > box.right + 0.5; })) out.push('past the right edge');
  if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth) out.push('page scrolls');
  return out; })()`;
await lookAt('memory');
for (const [width, height] of [[1366, 768], [1024, 600]]) {
  await browser.size(width, height); await sleep(300);
  const cut = await browser.evaluate(clipped);
  check(`nothing is cut off in the panel at ${width}x${height}, with results showing`, cut.length === 0, cut.join());
  await browser.shot(`lab-${width}x${height}`);
}
await browser.size(500, 700); await sleep(300);
check('a narrow window hides the panel behind the Lab button', await browser.evaluate(`getComputedStyle(document.getElementById('panel')).display === 'none'`));
await browser.click('#lab-toggle');
await sleep(300);
check('which shows it below the picture, with nothing cut off', await browser.evaluate(`getComputedStyle(document.getElementById('panel')).display !== 'none'`) && !(await browser.evaluate(clipped)).includes('past the right edge'));
await browser.shot('lab-narrow-open');
await browser.click('#lab-toggle');
await browser.size(1366, 768);
await browser.evaluate(`document.getElementById('message').textContent = ''`);

// ---- the Leap V2 ROM: words typed in full, and keys that follow the ROM ------------------------------------
await browser.size(1366, 768);
await choose('speed', '1');
await choose('rom', 'leap-v2');
check('choosing Leap V2 starts that ROM', await screenHas('2068 LEAP V2'), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await sleep(2000);
check('and Leap starts, says the check', await browser.waitFor(`document.getElementById('boots').textContent === 'ROM starts: yes'`, 40000), await text('boots'));
check('the help line is about Leap', (await text('help')).startsWith('Leap: type words in full'));
for (const c of 'print "full"') await browser.key(c, c === ' ' ? 'Space' : c === '"' ? 'Quote' : 'Key' + c.toUpperCase(), { text: c, modifiers: c === '"' ? 8 : 0, holdMs: 100 });
await browser.key('Enter', 'Enter', { text: '\r' });
check('a command typed letter by letter is stored as a line', await screenHas('PRINT "full"') && await screenHas('LINE 2/1'));
await browser.key('ArrowUp', 'ArrowUp'); await browser.key('Tab', 'Tab'); await browser.key('Alt', 'AltLeft'); await sleep(300);
check('Tab does NOT delete the line in Leap', await screenHas('print "full"', 2000) && await screenHas('LINE 1/1', 2000), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await browser.keyDown('Shift', 'ShiftLeft', 8); await sleep(150);
await browser.key('Delete', 'Delete', { modifiers: 8 });
await browser.keyUp('Shift', 'ShiftLeft');
check('Shift+Delete deletes the line, on purpose', await browser.waitFor(`!${SCREEN}.toLowerCase().includes('print')`, 3000));
await browser.shot('leap');
await browser.choose('#file', path('../../Leap-IDE/arcade/build/play-breakout.dck'));
check('a cartridge brings the classic ROM back', await browser.waitFor(`lab.slots.rom === 'stock' && lab.machine.memory.hasCartridge`) && (await text('message')).includes('classic ROM'));
await press('#eject');

// ---- added memory and the SCLD 2 ----------------------------------------------------------------------------
await browser.size(1366, 768);
await choose('speed', '1');
await lookAt('video');
await choose('resolution', '640x480');
check('a mode that is not built says so, with its cost', (await text('cost')).startsWith('300K of video RAM (38 banks)') && (await text('cost')).endsWith('Not built yet.') && await browser.evaluate(`document.getElementById('test-picture').disabled`), await text('cost'));
await choose('resolution', '256x192');
await browser.click('#test-picture');
check('Test picture fits the SCLD 2 and shows 256 colours', await browser.waitFor(`lab.slots.video === 'scld2' && lab.machine.added.video.mode === 2`) && await browser.waitFor(`${drawn} > 200`, 8000), String(await browser.evaluate(drawn)));
check('the lab counts 256 different colours on the screen', await browser.waitFor(`document.getElementById('on-screen').textContent === 'Different colours in the picture now: 256'`, 5000), await text('on-screen'));
await browser.evaluate(`(() => { document.querySelectorAll('#palette i')[1].click();
  for (const [id, value] of [['red', 18], ['green', 52], ['blue', 86]]) { const s = document.getElementById(id); s.value = value; s.dispatchEvent(new Event('input')); } })()`);
check('a palette colour can be changed', await browser.evaluate(`lab.machine.added.video.colour(1).join() === '18,52,86'`));
// Everything on the tab must be wholly inside the window, without scrolling, down to a short laptop window.
const offScreen = `[...document.querySelectorAll('#panel .body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && (r.bottom > document.querySelector('.body').getBoundingClientRect().bottom + 0.5 || r.right > innerWidth + 0.5); }).map((e) => e.id || e.tagName).slice(0, 5)`;
for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 650], [1024, 600]]) {
  await browser.size(width, height); await sleep(700);
  const out = await browser.evaluate(offScreen);
  check(`the whole Video tab, sliders and palette, is on screen at ${width}x${height}`, out.length === 0 && await browser.evaluate(`document.querySelector('.body').scrollHeight <= document.querySelector('.body').clientHeight + 1`), out.join());
  const cut = await browser.evaluate(clipped);
  check(`nothing is cut off on the Video tab at ${width}x${height}`, cut.length === 0, cut.join());
  await browser.shot(`video-${width}x${height}`);
}
await browser.size(1366, 768);
await browser.click('#stock-picture');
check('and back to the stock picture', await browser.waitFor(`lab.machine.added.video.mode === 0 && ${drawn} < 20`));
await browser.click('#tab-demos');
await press('#demo-colours');
check('the colour demo runs with one click', await browser.waitFor(`lab.machine.added.video.mode === 2 && lab.machine.added.memory.slots[5] !== 255`, 90000));
await choose('video', 'scld');
await press('#demo-memory');
check('the memory demo fits memory and the * commands (for c:) and runs with one click', await browser.waitFor(`lab.slots.memory === 'plus-128k' && lab.slots.rom === 'stock-commands'`) && await screenHas('The Z80 sees 64K', 90000), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await browser.click('#tab-demos');
await press('#demo-flipbook');
check('the BASIC demo chooses the * commands by itself and its file is put on c:', await browser.waitFor(`lab.slots.rom === 'stock-commands' && document.getElementById('rom').value === 'stock-commands'`, 10000));
check('and starts by itself (the whole run, untouched, is in tests/demos-page.mjs)', await screenHas('Drawing page 1 of 6', 90000), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
check('... FLIPBOOK.TAP is on c: (the Media tab lists it)', await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'FLIPBOOK.TAP'))`));
await choose('rom', 'stock');
await choose('memory', 'stock-48k');
await choose('rom', 'stock-commands');
check('choosing the * commands adds what they need, and says so', await browser.waitFor(`lab.slots.memory === 'plus-128k' && document.getElementById('memory').value === 'plus-128k'`, 5000) && (await text('message')).includes('Added 128K of memory') && await browser.evaluate(`lab.slots.video === 'scld2' && document.getElementById('video').value === 'scld2'`), await text('message'));
check('and it starts, says the check', await browser.waitFor(`document.getElementById('boots').textContent === 'ROM starts: yes'`, 40000), await text('boots'));
check('with the classic keys', (await text('help')).includes('Ctrl = SYMBOL SHIFT'), await text('help'));
// Typed with real key presses, as a person would. A number typed by hand is not the same as one in a loaded tape,
// so this is the test that counts. "*" is typed as the character: the app presses SYMBOL SHIFT and B for it.
await browser.click('#reset');
await screenHas('Timex Computer');
await sleep(500);
await browser.key('Enter', 'Enter', { text: '\r' });
await sleep(500);
const CODES = { ' ': 'Space', ',': 'Comma', '*': 'Digit8' };
const typeKeys = async (chars) => {
  for (const c of chars) await browser.key(c, CODES[c] ?? (/\d/.test(c) ? 'Digit' + c : 'Key' + c.toUpperCase()), { text: c, modifiers: c === '*' ? 8 : 0, holdMs: 100 });
};
const direct = async (line) => {
  await typeKeys(line);
  await browser.key('Enter', 'Enter', { text: '\r' });
};
await direct('*put 0');
check('*put 0 typed by hand and entered directly works', await screenHas('0 OK, 0:1', 8000) && await browser.evaluate(`new TextDecoder().decode(lab.machine.added.memory.ram.subarray(6912, 6916)) === 'SCR1'`), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await browser.click('#reset');
await screenHas('Timex Computer');
await sleep(500);
await browser.key('Enter', 'Enter', { text: '\r' });
await sleep(500);
await direct('10*put 3');
// "*put3" would work too, so look at what was stored: the space bar must have typed a space.
check('the space bar types a space, and the name is listed in capitals', await screenHas('*PUT 3', 5000), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
// With the arrows set to joystick, Space is the fire button: the button has to say so.
await browser.click('#joystick');
check('the joystick setting says that it takes the space bar too', (await text('joystick')) === 'Joystick on' && (await text('help')).includes('Space does NOT type'), `${await text('joystick')} / ${await text('help')}`);
const fits = await browser.evaluate(offScreen);
check('and with that longer label everything is still on screen', fits.length === 0, fits.join());
await browser.click('#joystick');
await sleep(600);
await browser.key('r', 'KeyR', { text: 'r' });
await browser.key('Enter', 'Enter', { text: '\r' });
check('and as a program line, then RUN', await screenHas('0 OK, 10:1', 8000) && await browser.evaluate(`new TextDecoder().decode(lab.machine.added.memory.ram.subarray(3 * 8192 + 6912, 3 * 8192 + 6916)) === 'SCR1'`), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
// The picture commands. In modes 1 and 2 the stock screen is hidden, so what happened is read from the video part
// until the "Stock picture" button brings BASIC back.
await browser.click('#reset');
await screenHas('Timex Computer');
await sleep(500);
await browser.key('Enter', 'Enter', { text: '\r' });
await sleep(500);
// The first thing a person is asked to try: it must be seen.
await direct('*fill 40');
check('*fill 40 typed by hand turns the screen cyan, and the report is there', await screenHas('0 OK, 0:1', 8000) && await browser.evaluate('lab.machine.memory.ram.subarray(0x5800, 0x5800 + 704).every((v) => v === 40)'), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await sleep(300);
await browser.shot('fill');
await direct('*palette 5,11,22,33');
check('*palette 5,11,22,33 typed by hand works', await screenHas('0 OK, 0:1', 8000) && await browser.evaluate(`lab.machine.added.video.colour(5).join() === '11,22,33'`), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await direct('*mode 2');
// What is seen comes from the picture: the report's letters must be in it, at the bottom, in ink on paper.
const SEEN = `(() => { const v = lab.machine.added.video; let ink = 0, paper = 0; for (let y = 184; y < 192; y++) for (let x = 0; x < 80; x++) { const c = v.ram[y * 256 + x]; if (c === 0) ink++; else if (c === 7) paper++; } return v.mode === 2 && ink > 20 && paper > 300; })()`;
check('*mode 2 typed by hand: the new screen shows the report', await browser.waitFor(SEEN, 8000));
await sleep(600);
await browser.shot('mode2-report');
await direct('*fill 40');
check('and what is typed next works and shows there', await browser.waitFor('lab.machine.added.video.mode === 2 && lab.machine.added.video.ram[0] === 5', 8000), String(await browser.evaluate('lab.machine.added.video.ram[0]')));
await lookAt('video');
check('the Video tab says what the chip was told and how much it followed', await browser.waitFor(`document.getElementById('on-screen').title.includes('watch on') && /Writes followed: [1-9]/.test(document.getElementById('on-screen').textContent)`, 8000), String(await browser.evaluate(`document.getElementById('on-screen').textContent + ' / ' + document.getElementById('on-screen').title`)));
await browser.click('#stock-picture');
check('"Stock picture" shows the stock screen', await browser.waitFor('lab.machine.added.video.mode === 0') && await screenHas('0 OK, 0:1', 5000), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await browser.click('#tab-demos');
await press('#demo-video-basic');
check('the SCLD 2 BASIC demo starts with one click and reaches mode 2 (the whole run, untouched, is in tests/demos-page.mjs)', await browser.waitFor('lab.machine.added.video.mode === 2', 60000) && await screenHas('*MODE 2', 20000), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await sleep(600);
await browser.shot('mode2-demo');
for (const [width, height] of [[1366, 768], [1024, 600]]) {
  await browser.size(width, height); await sleep(700);
  const out = await browser.evaluate(offScreen), cut = await browser.evaluate(clipped);
  check(`the Video tab with its new button is all on screen at ${width}x${height}`, out.length === 0 && cut.length === 0, [...out, ...cut].join());
}
await browser.size(1366, 768);
await browser.evaluate('globalThis.oldPage = true');
await browser.reload();
check('the choice is remembered after a reload', await browser.waitFor(`!globalThis.oldPage && globalThis.lab && lab.slots.rom === 'stock-commands' && lab.machine.added.memory !== null && lab.stats.frames > 10`), await browser.evaluate('JSON.stringify(globalThis.lab?.slots)'));
await choose('rom', 'stock');
await choose('memory', 'plus-128k');
await lookAt('memory');
await choose('memory', 'plus-1792k');
await choose('video', 'scld2');
check('1,792K and video RAM show as 224 and 6 banks', await browser.waitFor(`document.querySelectorAll('#banks i').length === 224 && document.querySelectorAll('#video-banks i').length === 6`, 5000));
for (const [width, height] of [[1366, 768], [1024, 600]]) {
  await browser.size(width, height); await sleep(700);
  const cut = await browser.evaluate(clipped);
  check(`nothing is cut off on the Memory tab with everything fitted at ${width}x${height}`, cut.length === 0, cut.join());
  await browser.shot(`memory-${width}x${height}`);
}
await browser.size(1366, 768);
await choose('memory', 'stock-48k');
await choose('video', 'scld');
await press('#eject');

// ---- the Raspberry Pi part, with pretend pins --------------------------------------------------------------
await browser.size(1366, 768);
await browser.evaluate(`document.getElementById('message').textContent = ''`);
await choose('extras', 'pi');
check('fitting the Pi restarts a machine that still boots', await browser.waitFor(`lab.slots.extras === 'pi' && lab.machine.bus.devices.some((d) => d.name === 'hardware registers')`) && await screenHas('Timex Computer'));
await browser.choose('#file', path('../demos/pi-pins.tap'));
check('the demo tape loads and drives the pretend pins', await browser.waitFor('lab.pi.state.out === 0x00FF0000', 90000) && await screenHas('PRETEND PINS'));
await lookAt('pi');
check('the Pi tab shows them', await browser.waitFor(`document.getElementById('pin-16').dataset.kind === 'out' && document.getElementById('pin-24').dataset.kind === 'in'`));
await browser.click('#pin-24');
check('clicking an input wires it low, and says so', await browser.waitFor(`document.getElementById('pin-24').textContent.includes('in 0 wired 0')`), await text('pin-24'));
await sleep(600);
const stopped = await browser.evaluate('lab.pi.state.level');
await sleep(1500);
check('which the demo sees as its button held', await browser.evaluate('lab.pi.state.level') === stopped);
for (const [width, height] of [[1366, 768], [1024, 600]]) {
  await browser.size(width, height); await sleep(300);
  const cut = await browser.evaluate(clipped);
  check(`nothing is cut off on the Pi tab at ${width}x${height}`, cut.length === 0, cut.join());
  await browser.shot(`pi-${width}x${height}`);
}
await browser.size(1366, 768);
await choose('extras', 'none');
check('taking the Pi out releases the pins', await browser.waitFor(`lab.pi.state.out === 0 && lab.pi.state.up === 0`));
check('and the pins grey out, as no Pi is fitted', await browser.evaluate(`[...document.querySelectorAll('#pins button')].every((b) => b.disabled)`));
await press('#eject');
// The 2068-only look must be there from the first moment, not once the ROMs have loaded (the Pi 400 showed the whole lab
// for a second first). DOMContentLoaded comes before main.js has got past its first await.
await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: "document.addEventListener('DOMContentLoaded', () => { globalThis.__earlyAppliance = document.body.classList.contains('appliance') && !globalThis.lab; });" });
await browser.send('Page.navigate', { url: browser.url + '?appliance' });
await browser.waitFor('globalThis.__earlyAppliance !== undefined');
check('?appliance is applied before the lab has started', await browser.evaluate('globalThis.__earlyAppliance === true'));
check('?appliance shows only the 2068', await browser.waitFor(`globalThis.lab && lab.stats.frames > 10 && document.body.classList.contains('appliance') && document.querySelector('header').offsetParent === null && document.querySelector('aside').offsetParent === null`));
await browser.shot('appliance');
// The owner's Pi checklist, lines 4 and 5 (docs/PI_TRIAL_CHECKLIST.md), with real keys from the copyright screen.
await screenHas('Timex Computer');
for (const [key, code, text, modifiers] of [['1', 'Digit1', '1'], ['0', 'Digit0', '0'], ['p', 'KeyP', 'p'], ['"', 'Quote', '"', 8], ['h', 'KeyH', 'h'], ['i', 'KeyI', 'i'], ['"', 'Quote', '"', 8]]) await browser.key(key, code, { text, modifiers });
check('checklist line 4: the line reads 10 PRINT "hi"', await screenHas('10 PRINT "hi"'), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await browser.key('Enter', 'Enter', { text: '\r' });
await browser.key('r', 'KeyR', { text: 'r' });
await browser.key('Enter', 'Enter', { text: '\r' });
check('and RUN shows hi and 0 OK, 10:1', await screenHas('hi\n') && await screenHas('0 OK, 10:1'), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
const cursor = (letters) => browser.waitFor(`[${letters.map((l) => `'${l}'`)}].includes(${SCREEN}.trimEnd().split('\\n').at(-1).trim())`, 5000);
await browser.key('Meta', 'MetaLeft', {});
check('checklist line 5: the left Raspberry (Meta) key shows the G cursor', await cursor(['G']), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));
await browser.key('Meta', 'MetaLeft', {});
check('and again puts it back', await cursor(['K', 'L']), (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | '));

// ---- served by the Pi bridge, with pretend pins -------------------------------------------------------------
let stoppedAt = Infinity;
{
  const bridge = await startBridge(['--machine', path('../demos/pi.ts2068.json')]);
  await browser.send('Page.navigate', { url: bridge.url });
  check('through the bridge, its machine file fits the Pi', await browser.waitFor(`location.href === '${bridge.url}' && globalThis.lab && lab.stats.frames > 10 && lab.slots.extras === 'pi'`, 30000));
  await browser.choose('#file', path('../demos/pi-pins.tap'));
  check('the demo drives the bridge\'s pins and reads them back', await browser.waitFor(`lab.pi.state.out === 0x00FF0000 && (lab.pi.levels() & (1 << 24)) !== 0`, 90000), await browser.evaluate('JSON.stringify([lab.pi.state, lab.pi.levels(), lab.pi.problem])'));
  await lookAt('pi');
  check('and the Pi tab says what it is talking to', await browser.waitFor(`document.getElementById('pi-status').textContent === 'Bridge connected, with pretend pins.'`));
  stoppedAt = browser.pageErrors.length;
  bridge.stop();
  check('if the bridge goes away, the page says so', await browser.waitFor(`document.getElementById('pi-status').textContent.startsWith('The bridge is not answering')`, 8000));
  await choose('extras', 'none');
  await press('#eject');
}
await browser.evaluate('globalThis.oldPage = true');
await browser.open();
await browser.waitFor('!globalThis.oldPage && globalThis.lab && lab.stats.frames > 10');
// Stopping the bridge, and leaving the page while it is stopped, makes the browser log failed requests to /pi/sync,
// with a different network error each time (refused, reset, empty, not connected). Those, and only those, from the
// moment the bridge was stopped, are expected. Any other error, from any time, still fails the test.
const EXPECTED_AFTER_STOP = /net::ERR_(CONNECTION_\w+|SOCKET_NOT_CONNECTED|EMPTY_RESPONSE)\b.*\/pi\/sync|Pi bridge: /;
const real = browser.pageErrors.filter((e, i) => i < stoppedAt || !EXPECTED_AFTER_STOP.test(e));
browser.pageErrors.splice(0, Infinity, ...real);

// One screen, no scrolling, nothing cut off.
await browser.evaluate(`document.getElementById('message').textContent = ''`);
for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 600], [700, 700]]) {
  await browser.size(width, height); await sleep(300);
  const fit = await browser.evaluate(`(() => { const inside = [...document.querySelectorAll('button, #screen, #status, #help')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; });
    const tv = document.getElementById('tv').getBoundingClientRect(); return { inside, scroll: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth, ratio: tv.width / tv.height, tv: Math.round(tv.width) + 'x' + Math.round(tv.height) }; })()`);
  check(`fits ${width}x${height} without scrolling, picture 4:3`, fit.inside && !fit.scroll && Math.abs(fit.ratio - 4 / 3) < 0.02, `picture ${fit.tv}`);
  await browser.shot(`size-${width}x${height}`);
}
check('no errors or warnings in the page', browser.pageErrors.length === 0, browser.pageErrors.slice(0, 4).join(' | '));
browser.close();
done();
