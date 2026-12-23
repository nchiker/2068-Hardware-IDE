// The owner's typed test for the demos: each one started from the Demos panel by a click in the page (as a person would), then left
// alone to its end (or for 2,000+ frames when it never ends), with no report and no key. The screens are saved to out/demos-page/.
//   node tests/demos-page.mjs [id...]
// The page runs flat out (?turbo), so the wait is for the machine's work, not for a 2068's time.
"use strict";
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { checker, LEAP_FONT, LEAP_ORDER } from './lib.mjs';

const { check, done } = checker();
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const browser = await startBrowser({ outDir: path('../out/demos-page'), width: 1024, height: 600, limitMs: 1500000 });
const want = process.argv.slice(2);
const had = new Set();
const only = (id) => (!want.length || want.includes(id)) && !!had.add(id);

// The screen as text, read through the ROM's own characters (the same reader as tests/page.mjs; stock modes only).
const SCREEN = `(() => { const m = lab.machine, ram = m.memory.ram;
  const font = ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF;
  const glyphs = new Map();
  for (let c = 32; c < 128; c++) glyphs.set(Array.from({ length: 8 }, (_, y) => m.bus.peek(font + (c - 32) * 8 + y)).join(), String.fromCharCode(c));
  return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
    const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    const cell = Array.from({ length: 8 }, (_, y) => ram[at + y * 256]);
    return glyphs.get(cell.join()) ?? '?'; }).join('').trimEnd()).join('\\n'); })()`;
const screen = async () => (await browser.evaluate(SCREEN)).replace(/\n+/g, ' | ');
const screenHas = (text, ms) => browser.waitFor(`${SCREEN}.includes(${JSON.stringify(text)})`, ms);
const answerYes = async () => { await sleep(60); if (await browser.evaluate(`!document.getElementById('ask').hidden`)) await browser.click('#ask-yes'); };
// A demo's button: the app fetches the tape before it asks, so the question can come late. Waited for: the question, or the demo's start (the click clears the message line, the start writes it).
const answerDemo = async () => { await browser.waitFor(`!document.getElementById('ask').hidden || document.getElementById('message').textContent !== ''`, 10000); await answerYes(); };

// ?turbo: the page runs the machine as fast as it can. Nothing here is timed; real speed is tests/page-speed.mjs.
await browser.send('Page.navigate', { url: `${browser.url}?turbo` });
await browser.waitFor('globalThis.lab && lab.stats.frames > 10');

// A demo from the panel: click, then watch the run. `ends` is the text of its last caption; `slots` what it must have fitted.
async function demo(id, { ends, endsWhen, slots, limit = 240000, frames = 0 }) {
  await browser.click('#tab-demos');
  await browser.click(`#demo-${id}`);
  await answerDemo();
  check(`${id}: one click fits what it needs${slots ? ' (' + slots + ')' : ''}`, await browser.waitFor(slots ?? 'true', 15000));
  if (ends) await browser.waitFor(`!${SCREEN}.includes(${JSON.stringify(ends)})`, 20000);       // the last run's end text goes when the demo starts again
  const started = await browser.evaluate('lab.stats.frames');
  const ok = endsWhen ? await browser.waitFor(endsWhen, limit) : ends ? await screenHas(ends, limit) : await browser.waitFor(`lab.stats.frames > ${started + frames}`, limit);
  const shown = await screen();
  await browser.shot(id);
  check(`${id}: left alone it ${ends ? 'reaches its end caption' : `runs ${frames} frames`}, no report, no key pressed`, ok && !/ERROR|Invalid|Nonsense|Out of memory|Subscript|Integer out/.test(shown), shown.slice(-160));
  return shown;
}

if (only('memory')) {
  const shown = await demo('memory', { ends: 'Type LIST to see how', slots: `lab.slots.memory === 'plus-128k' && lab.slots.rom === 'stock-commands'` });
  check('memory: the table was fetched from, and the rate is on the screen', /\d+ records a second/.test(shown), shown);
  await browser.click('#tab-look'); await browser.click('#tab-memory');
  check('memory: the bank map shows 16 banks with data', await browser.waitFor(`document.querySelectorAll('#banks i[data-state="used"]').length === 16`, 5000));
}
if (only('flipbook')) {
  const shown = await demo('flipbook', { ends: 'Drawn once. Played from memory.', slots: `lab.slots.memory === 'plus-128k' && lab.slots.rom === 'stock-commands'` });
  check('flipbook: both rates are on the screen', /\d+ pages a second.*\d+ pages a second/.test(shown), shown);
  check('flipbook: FLIPBOOK.TAP is on c:', await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'FLIPBOOK.TAP'))`));
}
if (only('dma')) {
  const ppc = `(lab.machine.memory.ram[0x5C45] | (lab.machine.memory.ram[0x5C46] << 8))`;
  const slots = `lab.slots.video === 'scld2' && lab.slots.rom === 'stock-commands'`;
  await browser.click('#tab-demos');
  await browser.click('#demo-dma');
  await answerDemo();
  check('dma: the view rolls (a line of the roll routine runs)', await browser.waitFor(`${slots} && lab.machine.added.video.mode === 2 && ${ppc} >= 40 && ${ppc} <= 60`, 240000));
  await sleep(1200);
  await browser.shot('dma-rolling');                              // the roll as the browser shows it
  await demo('dma', { endsWhen: `lab.machine.added.video.mode === 2 && ${ppc} === 9990`, slots });
  check('dma: DMA.TAP is on c:', await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'DMA.TAP'))`));
}
if (only('chips')) {
  await demo('chips', { ends: 'Both go quiet when this ends.', slots: `lab.slots.rom === 'stock-commands'` });
}
if (only('ask')) {
  const shown = await demo('ask', { endsWhen: `(lab.machine.memory.ram[0x5C45] | (lab.machine.memory.ram[0x5C46] << 8)) === 9990`, slots: `lab.slots.video === 'scld2' && lab.slots.rom === 'stock-commands'` });
  check('ask: ASK.TAP is on c:', await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'ASK.TAP'))`), shown);
}
if (only('keys')) {
  const ppc = `(lab.machine.memory.ram[0x5C45] | (lab.machine.memory.ram[0x5C46] << 8))`;
  const lit = (n) => `lab.machine.added.keys.read(${0x20 + (n >> 3)}) === ${1 << (n & 7)}`;
  await browser.click('#joystick');                          // on: the demo must turn it off itself
  await demo('keys', { endsWhen: `lab.machine.added.video.mode === 6 && ${ppc} >= 700 && ${ppc} < 900`, slots: `lab.slots.video === 'scld2' && lab.slots.rom === 'stock-commands'` });
  check('keys: joystick mode is set aside, so the arrows reach the keyboard', await browser.evaluate(`document.getElementById('joystick').textContent === 'Joystick off'`));
  await browser.keyDown('Enter', 'Enter');
  const back = await browser.waitFor(`${ppc} === 9990 && document.getElementById('joystick').textContent === 'Joystick on'`, 20000);
  await browser.keyUp('Enter', 'Enter');
  check('keys: when the demo ends, the joystick setting comes back', !!back);
  await demo('keys', { endsWhen: `lab.machine.added.video.mode === 6 && ${ppc} >= 700 && ${ppc} < 900 && lab.machine.added.keys.read(0x24) === 1`, slots: `lab.slots.video === 'scld2' && lab.slots.rom === 'stock-commands'` });
  await browser.keyDown('ArrowLeft', 'ArrowLeft');
  const left = await browser.waitFor(`${lit(0)} && (() => { const r = lab.machine.added.video.sprite(0, true); return (r[0] | (r[1] << 8)) < 150; })()`, 20000);
  await browser.shot('keys-arrow');
  await browser.keyUp('ArrowLeft', 'ArrowLeft');
  check('keys: a real left arrow sets key 0 and flies the ship left', !!left);
  await browser.click('#joystick');
  await browser.keyDown('ArrowRight', 'ArrowRight');
  await sleep(300);
  check('keys: in joystick mode the arrows are the joystick\'s and the keys read 0', await browser.evaluate(`lab.machine.added.keys.read(0x20) === 0 && lab.machine.sound.joystick[0] !== 0xFF`));
  await browser.keyUp('ArrowRight', 'ArrowRight');
  await browser.click('#joystick');
  check('keys: KEYS.TAP is on c:', await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'KEYS.TAP'))`));
}
if (only('video-basic')) {
  const ppc = `(lab.machine.memory.ram[0x5C45] | (lab.machine.memory.ram[0x5C46] << 8))`;
  await demo('video-basic', { endsWhen: `lab.machine.added.video.mode === 5 && ${ppc} === 9990`, slots: `lab.slots.video === 'scld2' && lab.slots.rom === 'stock-commands'` });
  check('video-basic: ends in mode 5, and VIDEO.TAP is on c:', await browser.evaluate(`lab.machine.added.video.mode === 5`) && await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'VIDEO.TAP'))`));
}
if (only('speed')) {
  const slots = `lab.slots.rom === 'stock-commands'`;
  const slow = await demo('speed', { ends: 'and run again.', slots });
  check('speed at 1x: @max says 1x and it says where the faster speeds are', /@max says top speed: 1x/.test(slow) && /Processor to 8x/.test(slow), slow);
  await browser.evaluate(`(() => { const s = document.getElementById('speed'); s.value = '8'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await answerYes();
  const fast = await demo('speed', { ends: 'Your own loops run fast.', slots: `${slots} && lab.slots.speed === 8` });
  check('speed at 8x: @max says 8x and the four timings are there', /@max says top speed: 8x/.test(fast) && (fast.match(/\d+ frames \|/g) ?? []).length === 4, fast);
  await browser.evaluate(`(() => { const s = document.getElementById('speed'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await answerYes();
}
if (only('motion')) {
  const shown = await demo('motion', { frames: 4800, slots: `lab.slots.video === 'scld2' && lab.slots.rom === 'stock-commands'` });
  check('motion: the game is running (sprites on, the camera has moved) and nothing was pressed', await browser.evaluate(`lab.machine.added.video.sprites.on && lab.machine.added.video.offset.x > 300`), shown);
  check('motion: MOTION.TAP is on c:', await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'MOTION.TAP'))`));
}
if (only('files')) {
  const slots = `lab.slots.rom === 'stock-commands'`;
  await demo('files', { ends: 'Run it again: it remembers.', slots });
  check('files: the card has the demo, VISITS.TAP and NOTES.TAP and no RINGS.TAP (the other demos\' files may be there too)', await browser.evaluate(`lab.disk.files().then((list) => { const n = list.map((f) => f.name); return ['FILES.TAP', 'NOTES.TAP', 'VISITS.TAP'].every((x) => n.includes(x)) && !n.includes('RINGS.TAP'); })`));
  const second = await demo('files', { ends: 'Run it again: it remembers.', slots });
  check('files: started again from the panel it remembers: the notes now hold two runs', await browser.evaluate(`lab.disk.fileBytes('NOTES.TAP').then((b) => new TextDecoder().decode(b))`) === 'Run 1 was here\rRun 2 was here\r', second.slice(0, 100));
}
// Last: it asks for 4x, which is put back for whatever is clicked after.
if (only('showcase')) {
  const ppc = `(lab.machine.memory.ram[0x5C45] | (lab.machine.memory.ram[0x5C46] << 8))`;
  const playing = `lab.machine.bus.peek(63491) === 1`;
  const slots = `lab.slots.video === 'scld2' && lab.slots.rom === 'stock-commands' && lab.slots.speed === 4`;
  await demo('showcase', { endsWhen: `lab.machine.added.video.mode === 6 && ${ppc} >= 400 && ${ppc} < 500 && ${playing}`, slots });
  check('showcase: SHOWCASE.TAP is on c:', await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'SHOWCASE.TAP'))`));
  check('showcase: left alone it reaches the fireworks, the music still playing, no report', await browser.waitFor(`${ppc} >= 800 && ${ppc} < 1000 && ${playing} && lab.machine.memory.ram[23610] === 255`, 240000));
  await browser.shot('showcase-fireworks');
  check('showcase: joystick mode is set aside for the arrows', await browser.evaluate(`document.getElementById('joystick').textContent === 'Joystick off'`));
  await demo('showcase', { endsWhen: `lab.machine.added.video.mode === 2 && ${ppc} >= 300 && ${ppc} < 400 && ${playing}`, slots });
  check('showcase: clicked again it starts again with its music', await browser.evaluate(playing));
  await browser.evaluate(`(() => { const s = document.getElementById('speed'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await answerYes();
}
// Christmas asks for 4x too (and the Showcase's block above put the speed back).
if (only('christmas')) {
  const ppc = `(lab.machine.memory.ram[0x5C45] | (lab.machine.memory.ram[0x5C46] << 8))`;
  const playing = `lab.machine.bus.peek(63363) === 1`;
  const slots = `lab.slots.video === 'scld2' && lab.slots.rom === 'stock-commands' && lab.slots.speed === 4`;
  await demo('christmas', { endsWhen: `lab.machine.added.video.mode === 2 && ${ppc} >= 30 && ${ppc} < 70 && ${playing}`, slots });
  check('christmas: XMAS.TAP is on c:', await browser.evaluate(`lab.disk.files().then((list) => list.some((f) => f.name === 'XMAS.TAP'))`));
  check('christmas: left alone it reaches the sleigh, the music still playing, no report', await browser.waitFor(`${ppc} >= 410 && ${ppc} < 490 && ${playing} && lab.machine.memory.ram[23610] === 255`, 240000));
  await browser.shot('christmas-sleigh');
  check('christmas: joystick mode is set aside for the arrows', await browser.evaluate(`document.getElementById('joystick').textContent === 'Joystick off'`));
  await demo('christmas', { endsWhen: `lab.machine.added.video.mode === 2 && ${ppc} >= 30 && ${ppc} < 70 && ${playing}`, slots });
  check('christmas: clicked again it starts again with its music', await browser.evaluate(playing));
  await browser.evaluate(`(() => { const s = document.getElementById('speed'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await answerYes();
}
// An id that no part above took would pass with nothing tested (a demo renamed).
for (const id of want) if (!had.has(id)) check(`${id}: there are checks for it here`, false);
done();
