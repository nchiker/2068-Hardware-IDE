// The speed page: runs core/speed.js a step at a time and gives a result that can be copied.
"use strict";
import { speedSteps, SPEED_CASES, mode6Steps, FRAME_MS } from '../core/speed.js';

import { FRAME_W, FRAME_H, TALL_FRAME_H } from '../core/raster.js';

const $ = (id) => document.getElementById(id);
// Plain names for the cases (core/speed.js names them for the people who wrote it).
const plain = (name) => name.replace('stock ROM idle', 'Waiting at the BASIC prompt').replace('screen hammer + contention', 'Writing the screen flat out, with video delays')
    .replace('screen hammer', 'Writing the screen flat out, no video delays')
    .replace(/, (\d)x CPU/, ' at $1× processor speed')
    .replace('(command 5, ', '(').replace('mode 6: ', '');
// Letting the page repaint between runs also keeps the browser from calling it unresponsive.
const breathe = () => new Promise((resolve) => setTimeout(resolve, 50));
const rom = async (name) => {
  const response = await fetch(new URL(`../roms/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`could not load ${name}`);
  return new Uint8Array(await response.arrayBuffer());
};

// What the lab does besides: its frame copied to a canvas each time the screen is refreshed, 640 x 240, or 640 x 480
// in modes 5 and 6. Only the call is timed (the browser may finish the work later, and showing it on the screen is not
// counted).
function canvasCost(height, runs = 3, times = 100) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: FRAME_W, height });
  const context = canvas.getContext('2d'), image = context.createImageData(FRAME_W, height);
  const frame = new Uint32Array(FRAME_W * height).fill(0xFF204060), results = [];
  for (let run = 0; run < runs; run++) {
    const t0 = performance.now();
    for (let i = 0; i < times; i++) { new Uint32Array(image.data.buffer).set(frame); context.putImageData(image, 0, 0); }
    results.push((performance.now() - t0) / times);
  }
  results.sort((a, b) => a - b);
  return { name: `The page copying one ${FRAME_W} × ${height} picture to the screen`, ms: +results[runs >> 1].toFixed(3), slowestMs: +results[runs - 1].toFixed(3) };
}

async function measure() {
  $('run').disabled = true;
  $('rows').replaceChildren();
  $('rows6').replaceChildren();
  $('report').hidden = true;
  const lines = [];
  try {
    const roms = [await rom('ts2068-0.rom'), await rom('ts2068-1.rom')];
    let done = 0;
    for (const step of speedSteps(...roms, { videos: [true] })) {
      if (step.progress) {
        $('status').textContent = `${done + 1} of ${SPEED_CASES.length}: ${plain(step.progress)}`;
        await breathe();
        continue;
      }
      const { name: caseName, xReal, slowest } = step.row, name = plain(caseName);
      const tr = $('rows').insertRow();
      for (const value of [name, `${xReal}×`, `${slowest}×`]) tr.insertCell().textContent = value;
      $('table').hidden = false;
      lines.push(`${name}: ${xReal}x (slowest ${slowest}x)`);
      done++;
    }
    const six = [];
    const add6 = ({ name, ms, slowestMs }) => {
      const tr = $('rows6').insertRow();
      const shown = plain(name);
      for (const value of [shown, `${ms} ms`, `${slowestMs} ms`]) tr.insertCell().textContent = value;
      $('table6').hidden = false;
      six.push(`${shown}: ${ms} ms (slowest ${slowestMs} ms)`);
    };
    for (const step of mode6Steps(...roms)) {
      if (step.progress) { $('status').textContent = step.progress; await breathe(); continue; }
      add6(step.row);
    }
    $('status').textContent = 'mode 6, putting the picture on the page';
    await breathe();
    add6(canvasCost(FRAME_H));
    add6(canvasCost(TALL_FRAME_H));
    $('text').value = [navigator.userAgent, `processor threads: ${navigator.hardwareConcurrency}`,
      'times real speed, with video:', ...lines,
      `SCLD 2 mode 6, milliseconds each (one frame is ${FRAME_MS.toFixed(1)} ms):`, ...six].join('\n') + '\n';
    $('report').hidden = false;
    $('status').textContent = 'Done.';
  } catch (error) {
    console.error(error);
    $('status').textContent = `Could not measure: ${error.message}`;
  } finally {
    $('run').disabled = false;
  }
}

$('run').addEventListener('click', measure);
$('copy').addEventListener('click', async () => {
  $('text').select();
  try { await navigator.clipboard.writeText($('text').value); $('status').textContent = 'Copied.'; }
  catch { $('status').textContent = 'Press Ctrl+C to copy.'; }
});
