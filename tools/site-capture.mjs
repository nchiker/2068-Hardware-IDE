#!/usr/bin/env node
"use strict";
// Captures the pictures of the front page (site/index.html) from the REAL lab in headless Chrome:
//   node tools/site-capture.mjs            page pictures (site/img/lab-*.png) and the demo screens (site/img/demos/*.png)
//   node tools/site-capture.mjs showcase   only the named demo screens
// Each picture is a screenshot of the running page, not a mock-up. The demos run flat out (?turbo) to the moment
// named below (a caption on the screen, or a number of frames), then the 2068's screen is cut out of the page 1:1.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { startBrowser, sleep } from '../tests/browser-lib.mjs';

const OUT = fileURLToPath(new URL('../site/img/', import.meta.url));
mkdirSync(`${OUT}demos`, { recursive: true });
const want = process.argv.slice(2);
const browser = await startBrowser({ outDir: '/tmp', width: 1100, height: 640, limitMs: 900000 });
await browser.send('Page.navigate', { url: `${browser.url}?turbo` });
await browser.waitFor('globalThis.lab && lab.stats.frames > 10');

const SCREEN_TEXT = `(() => { const m = lab.machine, ram = m.memory.ram;
  const font = ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF, glyphs = new Map();
  for (let c = 32; c < 128; c++) glyphs.set(Array.from({ length: 8 }, (_, y) => m.bus.peek(font + (c - 32) * 8 + y)).join(), String.fromCharCode(c));
  return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
    const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    const cell = Array.from({ length: 8 }, (_, y) => ram[at + y * 256]);
    return glyphs.get(cell.join()) ?? '?'; }).join('')).join('\\n'); })()`;
const answerYes = async () => { await sleep(80); if (await browser.evaluate(`!document.getElementById('ask').hidden`)) await browser.click('#ask-yes'); };
const png = async (path, clip) => {
  const reply = await browser.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  writeFileSync(path, Buffer.from(reply.result.data, 'base64'));
  console.log('  ', path.replace(OUT, 'site/img/'));
};
const page = (name) => png(`${OUT}${name}.png`);
const screen = async (name) => {
  const r = await browser.evaluate(`(() => { const b = document.getElementById('screen').getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; })()`);
  await png(`${OUT}demos/${name}.png`, r);
};
const after = (frames) => browser.waitFor(`lab.stats.frames > ${frames}`, 120000);
const frames = () => browser.evaluate('lab.stats.frames');

async function start(id) {
  await browser.click('#tab-demos');
  await browser.click(`#demo-${id}`);
  await answerYes();
  await sleep(1500);
}
async function until(text, limit = 90000) { await browser.waitFor(`${SCREEN_TEXT}.includes(${JSON.stringify(text)})`, limit); await sleep(150); }
async function more(n) { await after((await frames()) + n); }

// Demo screens: the moment to take, as a caption on the screen or a number of frames after the demo starts.
const DEMOS = {
  showcase: async () => { await until('Sparks fly'); },
  christmas: async () => { await until('Sparks: *FETCH'); await more(150); },
  motion: async () => { await more(2600); },
  'video-basic': async () => { await until('Type LIST', 120000); await sleep(200); },
  colours: async () => { await more(1500); },
  modes: async () => { await more(1500); },
  flipbook: async () => { await until('Drawn once. Played from memory.'); },
  dma: async () => { await more(2500); },
  memory: async () => { await until('Type LIST to see how'); },
  chips: async () => { await until('Both go quiet when this ends.'); },
  speed: async () => { await until('and run again.'); },
  ask: async () => { await more(2000); },
  keys: async () => { await more(2200); },
  files: async () => { await until('Run it again: it remembers.'); },
  pi: async () => { await more(1500); },
};

if (!want.length) {
  // The page itself: the stock machine at its prompt, then a demo running, then the Look tab.
  await sleep(800);
  await page('lab-open');
}
for (const [id, moment] of Object.entries(DEMOS)) {
  if (want.length && !want.includes(id)) continue;
  await start(id);
  await moment();
  await screen(id);
  if (!want.length && id === 'showcase') await page('lab-demos');
}
if (!want.length) {
  await browser.click('#tab-look');
  await sleep(600);
  await page('lab-look');
}
console.log('page errors:', browser.pageErrors.length ? browser.pageErrors.slice(0, 3) : 'none');
browser.close();
