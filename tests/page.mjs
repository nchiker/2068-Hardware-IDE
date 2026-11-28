// The page, in headless Chrome: it boots, takes typing, makes sound, loads a tape, a cartridge and a ROM,
// remembers them, and fits the window without scrolling.      node tests/page.mjs
// Screenshots go to out/page/.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const browser = await startBrowser({ outDir: path('../out/page') });

// The screen as text, read through the ROM's font.
const SCREEN = `(() => { const m = lab.machine, ram = m.memory.ram, font = ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF;
  const glyphs = new Map();
  for (let c = 32; c < 128; c++) glyphs.set(Array.from({ length: 8 }, (_, y) => m.bus.peek(font + (c - 32) * 8 + y)).join(), String.fromCharCode(c));
  return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
    const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    return glyphs.get(Array.from({ length: 8 }, (_, y) => ram[at + y * 256]).join()) ?? '?'; }).join('').trimEnd()).join('\\n'); })()`;
const screenHas = (text, ms) => browser.waitFor(`${SCREEN}.includes(${JSON.stringify(text)})`, ms);
const drawn = `(() => { const d = document.getElementById('screen').getContext('2d').getImageData(0, 0, 640, 240).data;
  const seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); return seen.size; })()`;

await browser.open();
check('the page starts', await browser.waitFor('globalThis.lab && lab.stats.frames > 10'));
check('the stock ROM boots', await screenHas('Timex Computer'));
check('the picture is drawn on the canvas', await browser.waitFor(`${drawn} >= 2`));

check('sound is running', await browser.waitFor('lab.soundRunning'));
const speed = await (async () => { const a = await browser.evaluate('[lab.stats.frames, performance.now()]'); await sleep(4000);
  const b = await browser.evaluate('[lab.stats.frames, performance.now()]'); return (b[0] - a[0]) / ((b[1] - a[1]) / 1000) / 60.1145; })();
check('it runs at real speed', speed > 0.95 && speed < 1.05, `${(speed * 100).toFixed(1)}%`);

// Real key presses: PRINT "Hi" and ENTER
for (const [key, code, text] of [['p', 'KeyP', 'p'], ['"', 'Quote', '"'], ['H', 'KeyH', 'H'], ['i', 'KeyI', 'i'], ['"', 'Quote', '"']]) await browser.key(key, code, { text });
await browser.key('Enter', 'Enter', { text: '\r' });
check('typing on the PC keyboard reaches BASIC', await screenHas('Hi\n') && await screenHas('0 OK'), JSON.stringify((await browser.evaluate(SCREEN)).replace(/\n+/g, ' | ')));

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
  await browser.reload();
  check('after a page reload the cartridge is still in', await browser.waitFor('globalThis.lab && lab.machine.memory.hasCartridge && lab.files.cartridge.name === "play-breakout.dck"'));
} else check('cartridge file present', false, cart);

await browser.click('#eject');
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
