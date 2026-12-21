// Ours (F5 part 6), MIT. Types on the stock machine over the key stream (pin 70, F-47): keyboard frames 57 AB 01 + 8 bytes (modifiers, 0, six HID usages), as a USB keyboard through the CH9350 would send them, and the developer frames.
//   node tools/fpga-keys.mjs P 2 SS+K 2 ENTER        a key each: A-Z, 0-9, ENTER, SPACE, BACKSPACE (the PC's keys; the machine adds the shifts it needs), SS+X (Ctrl: SYMBOL SHIFT with X), CS+X (Shift), 0xNN (a HID usage)
//   node tools/fpga-keys.mjs --reset | --clear | --tape-play | --tape-stop | --dump | --menu     one developer frame (81, 83, 84, 85, 86; 8B is the ROM menu, F7), the frames of F-47
//   --speed s     first the developer frame 8C (F10): s = 1, 2, 4 or 8 (the board's top is 2x: 4 and 8 give 2x), then the keys
//   options: --port /dev/ttyUSB1  --hold MS (key down, default 120)  --gap MS (key up, default 120)
// The serial settings are 115,200 8N1 (the key stream's DIV 245 at 28.224 MHz). The keys are the ROM's: in keyword mode P gives PRINT, J gives LOAD.
"use strict";
import { spawnSync } from 'node:child_process';
import { openSync, writeSync, closeSync } from 'node:fs';
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const lineText = opt('--line', null);       // F8: a line as the tests type it (tests/rom-compare/keymap.mjs keysFor; keywords as {PRINT} {OUT} ...), then ENTER, every chord as one USB frame
const speedArg = opt('--speed', null);       // F10 (F-101): 1, 2, 4 or 8: the developer frame 57 AB 8C s (s = 0, 1, 2, 3: the ceiling and the setting; the board's top is 2x, so 4 and 8 give 2x)
const port = opt('--port', '/dev/ttyUSB1'), hold = Number(opt('--hold', 120)), gap = Number(opt('--gap', 120));
const s = spawnSync('stty', ['-F', port, '115200', 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl']);
if (s.status !== 0) { console.log(port + ': stty failed: ' + String(s.stderr).trim()); process.exit(1); }
const fd = openSync(port, 'w'); const send = (bytes) => writeSync(fd, Buffer.from(bytes));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEV = { '--reset': 0x81, '--clear': 0x83, '--tape-play': 0x84, '--tape-stop': 0x85, '--dump': 0x86, '--menu': 0x8B };
const NAMED = { ENTER: 0x28, SPACE: 0x2C, BACKSPACE: 0x2A, ESC: 0x29, UP: 0x52, DOWN: 0x51, LEFT: 0x50, RIGHT: 0x4F };
const usageOf = (k) => { const u = k.toUpperCase(); if (NAMED[u] !== undefined) return NAMED[u]; if (/^[A-Z]$/.test(u)) return 4 + u.charCodeAt(0) - 65; if (/^[1-9]$/.test(u)) return 0x1E + Number(u) - 1; if (u === '0') return 0x27; if (/^0X[0-9A-F]{1,2}$/.test(u)) return parseInt(u, 16); throw new Error('unknown key ' + k); };
if (speedArg !== null) {
  const code = { '1': 0, '2': 1, '4': 2, '8': 3 }[speedArg];
  if (code === undefined) { console.log('--speed takes 1, 2, 4 or 8'); process.exit(1); }
  send([0x57, 0xAB, 0x8C, code]); console.log('developer frame 8c ' + code + ' (speed ' + speedArg + 'x)'); await sleep(50);
}
for (const a of args.filter((x) => DEV[x] !== undefined)) { send([0x57, 0xAB, DEV[a]]); console.log('developer frame ' + DEV[a].toString(16)); await sleep(50); }
for (const tok of args.filter((x) => DEV[x] === undefined)) {
  let mods = 0, key = tok; const m = /^(SS|CS)\+(.+)$/i.exec(tok); if (m) { mods = m[1].toUpperCase() === 'SS' ? 0x01 : 0x02; key = m[2]; }
  const u = usageOf(key);
  send([0x57, 0xAB, 0x01, mods, 0, u, 0, 0, 0, 0, 0]); await sleep(hold);
  send([0x57, 0xAB, 0x01, 0, 0, 0, 0, 0, 0, 0, 0]); await sleep(gap);
  console.log('typed ' + tok);
}
if (lineText !== null) {
  const { keysFor, ENTER } = await import('../tests/rom-compare/keymap.mjs');
  for (const names of [...keysFor(lineText), ENTER]) {
    let mods = 0; const us = [];
    for (const n of names) { if (n === 'SS') mods |= 0x01; else if (n === 'CS') mods |= 0x02; else us.push(usageOf(n)); }
    send([0x57, 0xAB, 0x01, mods, 0, ...us, ...new Array(6 - us.length).fill(0), 0].slice(0, 11)); await sleep(hold);
    send([0x57, 0xAB, 0x01, 0, 0, 0, 0, 0, 0, 0, 0]); await sleep(gap);
  }
  console.log('typed line ' + JSON.stringify(lineText) + ' and ENTER');
}
closeSync(fd);
