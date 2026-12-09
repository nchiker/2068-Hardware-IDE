// The page's checks that are timed by the wall clock, in headless Chrome: real speed at 1x and 8x, sound arriving in
// time, no long freeze while switching speed. The runner runs it with nothing else running (tests/page.mjs, which
// holds every other check of the page, does not need that).      node tests/page-speed.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { checker } from './lib.mjs';
import { FRAME_HZ } from '../core/clock.js';

const { check, done } = checker();
const browser = await startBrowser({ outDir: fileURLToPath(new URL('../out/page-speed', import.meta.url)) });
const answerYes = async () => { await sleep(60); if (await browser.evaluate(`!document.getElementById('ask').hidden`)) await browser.click('#ask-yes'); };
const choose = async (id, value) => {
  await browser.evaluate(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
  await answerYes();
};
// Frames a second against a 2068's, over `ms`.
const rate = async (ms) => {
  const a = await browser.evaluate('[lab.stats.frames, performance.now()]');
  await sleep(ms);
  const b = await browser.evaluate('[lab.stats.frames, performance.now()]');
  return (b[0] - a[0]) / ((b[1] - a[1]) / 1000) / FRAME_HZ;
};

await browser.open();
check('the page starts', await browser.waitFor('globalThis.lab && lab.stats.frames > 10'));
check('sound is running', await browser.waitFor('lab.soundRunning'));
const speed = await rate(4000);
check('it runs at real speed', speed > 0.95 && speed < 1.05, `${(speed * 100).toFixed(1)}%`);

// A tone written straight to the sound chip: most of the next second's frames carry it.
const audibleBefore = await browser.evaluate('lab.stats.audible');
await browser.evaluate(`(() => { const s = lab.machine.sound, t = lab.machine.bus.ticks; for (const [r, v] of [[0, 100], [1, 0], [7, 0x3E], [8, 15]]) { s.portWrite(0xF5, r, t); s.portWrite(0xF6, v, t); } return 1; })()`);
await sleep(1000);
const audibleAfter = await browser.evaluate('lab.stats.audible');
check('a tone reaches the sound output in real time', audibleAfter - audibleBefore > 30, `${audibleAfter - audibleBefore} frames with sound`);
await browser.click('#reset');

// The experimental 8x, with the picture drawn and sound playing.
// Switching must not freeze the page, although the boot check runs then: watch the longest gap between ticks.
await choose('speed', '4');
await browser.waitFor(`document.getElementById('boots').textContent === 'ROM starts: yes'`);
await browser.evaluate(`(() => { globalThis.gap = 0; let last = performance.now(); globalThis.gapTimer = setInterval(() => { const now = performance.now(); gap = Math.max(gap, now - last); last = now; }, 10); return 1; })()`);
await choose('speed', '8');
await browser.waitFor(`document.getElementById('boots').textContent === 'ROM starts: yes'`);
const longest = await browser.evaluate('(clearInterval(gapTimer), gap)');
check('switching to 8x never freezes the page for long, boot check included', longest < 250, `longest pause ${longest.toFixed(0)} ms`);
await sleep(2000);                                           // let the sound queue settle
const at8 = await rate(5000);
check('at 8x the page still keeps real time (stock ROM waiting)', at8 > 0.95 && at8 < 1.05, `${(at8 * 100).toFixed(1)}%, ${(await browser.evaluate('lab.spare')).toFixed(1)}x to spare`);

// A computer too slow for 8x steps down for this visit only: the choice is kept, and is what a reload brings back.
await browser.evaluate('lab.pretendCostMs = 14');            // every frame looks 14 ms dearer: 8x is then too much, as on a Pi 400
check('too slow at 8x: the page steps down to 4x by itself', await browser.waitFor('lab.machine.bus.speed === 4', 40000));
check('the step down is only this visit\'s: the choice is still 8x', await browser.evaluate('lab.slots.speed === 8 && lab.stepCap === 4'));
check('the status says so', (await browser.evaluate(`document.getElementById('status').textContent`)).includes('running 4× (8× chosen'));
await browser.evaluate('globalThis.oldPage = true');
await browser.reload();
check('after a reload the choice of 8x is back, not the step down', await browser.waitFor('!globalThis.oldPage && globalThis.lab && lab.slots.speed === 8 && lab.machine.bus.speed === 8 && lab.stepCap === null'));
await browser.evaluate('lab.pretendCostMs = 14');
await browser.waitFor('lab.machine.bus.speed === 4', 40000);
await choose('speed', '2');
await choose('speed', '8');
check('choosing a speed again is looked at afresh (8x runs, no step down kept)', await browser.evaluate('lab.machine.bus.speed === 8 && lab.stepCap === null'));
await browser.evaluate('lab.pretendCostMs = 0');
await choose('speed', '1');                                  // the page remembers the choice: leave it stock
browser.close();
done();
