// Network E3, the owner's check on the board (docs/NET_BOARD_CHECK.md), rehearsed in the lab first with the same PC keys, key by key: the PC key map
// (app/pc-keyboard.js, which the Pico's bridge follows) into the stock ROM with the * commands, and a machine 2 that answers as the Pico's pretend one does
// (fpga/pico/net_helper/pretend.cpp: "2 got: " and the line). No browser, nothing leaves the computer.      node tests/net-board-check.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { PRESETS, machineFor } from '../core/config.js';
import { createPcKeyboard, MATRIX_KEY } from '../app/pc-keyboard.js';
import { createWebHost } from '../app/web-host.js';
import { createLinkHost, createNetHost } from '../app/link-host.js';
import { PENDING } from '../core/net-part.js';
import { createPretendLan } from './net-lib.mjs';
import { run, text, chord } from './commands-lib.mjs';
import { homeRom, exRom, checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const TIMES = { retryMs: 40, tries: 5, fullMs: 15, listMs: 60, claimMs: 15 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lan = createPretendLan();

// machine 2
const two = createLinkHost({ transport: lan.transport(), ...TIMES });
two.setOn(true);
const claim = two.claim(2);
await sleep(100);
const link = two.link(1, false);
let line = [], sending = false;
const timer = setInterval(() => {
  if (sending) { if (two.sent(link) !== PENDING) sending = false; return; }
  const got = two.receive(link, 128);
  if (got === PENDING || got === null) return;
  line.push(...got);
  if (line.at(-1) !== 13) return;
  for (const c of [...Buffer.from('2 got: '), ...line]) two.push(link, c);
  line = [];
  two.send(link);
  sending = true;
}, 3);

// machine 1: the board's
const port = lan.transport(), own = createLinkHost({ transport: port, ...TIMES });
const net = createNetHost(createWebHost({ fetch: async () => new Response('', { status: 404 }) }), own);
const m = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom }, { commandRom: rom, netHost: net });
run(m, 200); chord(m, ['ENTER']); run(m, 20);
net.setOn(true);
await sleep(50);

const kb = createPcKeyboard(m.keyboard.matrix);
const event = (key, code, shiftKey = false) => ({ key, code, shiftKey, repeat: false, preventDefault() {} });
const frames = async (n) => { for (let i = 0; i < n; i++) { run(m, 1); await sleep(1); } };
const tap = async (key, code, shift) => { kb.keyDown(event(key, code, shift)); await frames(5); kb.keyUp(event(key, code, shift)); await frames(5); };
const SHIFTED = { '"': 'Quote', '#': 'Digit3', ':': 'Semicolon', '$': 'Digit4', '+': 'Equal' };
const PLAIN = { ' ': 'Space', ',': 'Comma', ';': 'Semicolon', '.': 'Period', '/': 'Slash', '\n': 'Enter' };
async function press(c) {
  if (c in SHIFTED || /[A-Z]/.test(c)) {
    kb.keyDown(event('Shift', 'ShiftLeft', true)); await frames(3);
    await tap(c, SHIFTED[c] ?? 'Key' + c, true);
    kb.keyUp(event('Shift', 'ShiftLeft')); await frames(5);
  } else await tap(c, PLAIN[c] ?? (/\d/.test(c) ? 'Digit' + c : 'Key' + c.toUpperCase()), false);
}
const typed = async (s) => { for (const c of s) await press(c); };
const extended = async (digit) => {                 // Alt once (the cursor turns E), then Ctrl and a digit
  await tap('Alt', 'AltLeft');
  kb.keyDown(event('Control', 'ControlLeft')); await frames(3);
  await tap(digit, 'Digit' + digit);
  kb.keyUp(event('Control', 'ControlLeft')); await frames(5);
};
const enter = async () => { await tap('Enter', 'Enter'); for (let i = 0; i < 600 && !/\d OK|^[A-Z] /m.test(text(m).split(' | ').at(-1)); i++) await frames(1); await frames(5); return text(m); };
const ok = (s) => /0 OK/.test(s.split(' | ').at(-1));

// 1. OPEN #4,"n:2"
await extended('4'); await typed('4,"n:2"');
let s = await enter();
check('OPEN #4,"n:2" is 0 OK', ok(s), s);
// 2. PRINT #4;"HELLO"
await typed('p#4;"HELLO"');
s = await enter();
check('PRINT #4;"HELLO" is 0 OK', ok(s), s);
// 3. INPUT #4;LINE a$: PRINT a$
await typed('i#4;'); await extended('3'); await typed('a$:pa$');
s = await enter();
check('INPUT #4;LINE a$: PRINT a$ shows "2 got: HELLO"', s.includes('2 got: HELLO') && ok(s), s);
// 4. keys still typing
await typed('p"KEYS STILL TYPE"');
s = await enter();
check('PRINT "KEYS STILL TYPE"', s.includes('KEYS STILL TYPE') && ok(s), s);
// 5. CLOSE #4
await extended('5'); await typed('4');
s = await enter();
check('CLOSE #4 is 0 OK', ok(s), s);

clearInterval(timer);
two.close(); own.close();
done();
