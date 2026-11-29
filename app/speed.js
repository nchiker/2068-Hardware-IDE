// The speed page: runs core/speed.js a step at a time and gives a result that can be copied.
"use strict";
import { speedSteps, SPEED_CASES } from '../core/speed.js';

const $ = (id) => document.getElementById(id);
// Letting the page repaint between runs also keeps the browser from calling it unresponsive.
const breathe = () => new Promise((resolve) => setTimeout(resolve, 50));
const rom = async (name) => {
  const response = await fetch(new URL(`../roms/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`could not load ${name}`);
  return new Uint8Array(await response.arrayBuffer());
};

async function measure() {
  $('run').disabled = true;
  $('rows').replaceChildren();
  $('report').hidden = true;
  const lines = [];
  try {
    const roms = [await rom('ts2068-0.rom'), await rom('ts2068-1.rom')];
    let done = 0;
    for (const step of speedSteps(...roms, { videos: [true] })) {
      if (step.progress) {
        $('status').textContent = `${done + 1} of ${SPEED_CASES.length}: ${step.progress}`;
        await breathe();
        continue;
      }
      const { name, xReal, slowest } = step.row;
      const tr = $('rows').insertRow();
      for (const value of [name, `${xReal}×`, `${slowest}×`]) tr.insertCell().textContent = value;
      $('table').hidden = false;
      lines.push(`${name}: ${xReal}x (slowest ${slowest}x)`);
      done++;
    }
    $('text').value = [navigator.userAgent, `processor threads: ${navigator.hardwareConcurrency}`,
      'times real speed, with video:', ...lines].join('\n') + '\n';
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
