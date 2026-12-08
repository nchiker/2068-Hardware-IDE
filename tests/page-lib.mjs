// Driving the 2068 in the page from a test: its screen as text, its own keys, and a machine with the "*" commands up.
// Shared by web-lab and link-lab. `page`: from browser-lib.mjs.
"use strict";
import { sleep } from './browser-lib.mjs';
import { keysFor, ENTER } from './rom-compare/keymap.mjs';

export function lab2068(browser) {
  const SCREEN = `(() => { const m = lab.machine, ram = m.memory.ram;
    const font = ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF;
    const glyphs = new Map();
    for (let c = 32; c < 128; c++) { const g = Array.from({ length: 8 }, (_, y) => m.bus.peek(font + (c - 32) * 8 + y)).join(); if (!glyphs.has(g)) glyphs.set(g, String.fromCharCode(c)); }
    return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
      const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
      return glyphs.get(Array.from({ length: 8 }, (_, y) => ram[at + y * 256]).join()) ?? '?'; }).join('').trimEnd()).filter(Boolean).join(' | '); })()`;
  const screen = () => browser.evaluate(SCREEN);
  const screenHas = (text, ms = 20000) => browser.waitFor(`${SCREEN}.includes(${JSON.stringify(text)})`, ms);
  const frames = (n) => browser.evaluate(`new Promise((resolve) => { const end = lab.stats.frames + ${n}; const look = () => (lab.stats.frames >= end ? resolve(true) : setTimeout(look, 5)); look(); })`);
  // The 2068's own keys, one chord after another, as the Node tests press them.
  const type = async (line) => {
    await browser.evaluate(`(async () => {
      const { MATRIX_KEY } = await import('./app/pc-keyboard.js');
      lab.machine.memory.ram[0x5C09] = 255;          // REPDEL: a busy computer must not make a held key repeat
      const wait = (n) => new Promise((resolve) => { const end = lab.stats.frames + n; const look = () => (lab.stats.frames >= end ? resolve() : setTimeout(look, 4)); look(); });
      for (const chord of ${JSON.stringify([...keysFor(line), ENTER])}) {
        const matrix = lab.machine.keyboard.matrix;
        for (const name of chord) { const { row, bit } = MATRIX_KEY[name]; matrix[row] &= ~(1 << bit); }
        await wait(6); matrix.fill(0x1F); await wait(6);
      }
    })()`);
    await frames(60);
  };
  const answerYes = async () => { await sleep(60); if (await browser.evaluate(`!document.getElementById('ask').hidden`)) await browser.click('#ask-yes'); };
  const choose = async (id, value) => {
    await browser.evaluate(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
    await answerYes();
  };
  const ready = async () => { await browser.waitFor('globalThis.lab && lab.stats.frames > 10 && lab.web'); };
  const ticked = () => browser.evaluate(`document.getElementById('network').checked`);
  const on = () => browser.evaluate(`lab.web.status().on`);
  const message = () => browser.evaluate(`document.getElementById('message').textContent`);
  const machineUp = async () => {                    // a freshly started 2068 with the * commands, past the start screen
    await choose('rom', 'stock-commands');
    await browser.click('#reset'); await answerYes();
    await screenHas('Timex Computer');
    await browser.evaluate(`(async () => { const { MATRIX_KEY } = await import('./app/pc-keyboard.js'); const { row, bit } = MATRIX_KEY.ENTER; lab.machine.keyboard.matrix[row] &= ~(1 << bit); return true; })()`);
    await frames(6);
    await browser.evaluate(`lab.machine.keyboard.matrix.fill(0x1F) && true`);
    await frames(20);
  };
  return { screen, screenHas, frames, type, answerYes, choose, ready, ticked, on, message, machineUp };
}
