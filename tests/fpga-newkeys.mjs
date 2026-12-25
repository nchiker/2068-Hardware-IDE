// The new keys on the board (fpga/REMAINING_PLAN.md part B2), Verilator: ts_keys (the frame parsers, the table, fpga/sim/board/keys_bench.cpp) against app/pc-keyboard.js over core/keyboard.js. Each new key
// alone, with Shift and with a letter, $24 bit 0 clear, set and clear again while it is held: the stock keys pressed (as a port read sees them) and registers $20-$23. One planted fault.
// Exit 77 without Verilator. Usage: node tests/fpga-newkeys.mjs
"use strict";
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { writeTable, USAGES, NEW_PLACES, NEW_MODIFIERS } from '../fpga/gen-keys.mjs';
import { createPcKeyboard, NEW_KEY_CODES } from '../app/pc-keyboard.js';
import { createKeyboard } from '../core/keyboard.js';

if (!toolsOk()) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
writeTable();
const spec = (name, defines = [], args = ['-GRELEASE=1']) => ({ name, top: 'ts_keys', prefix: 'Vts_keys', files: ['uart_rx', 'keyframe', 'kbframe', 'hidkeys', 'membrane', 'keys'].map((f) => 'fpga/rtl/board/ts_' + f + '.v'), cpp: 'fpga/sim/board/keys_bench.cpp', extra: [ROOT + 'out/fpga/keys.hex'], args, defines });

// e.key for a place, without and with Shift (US layout)
const PLACE = { BracketLeft: ['[', '{'], BracketRight: [']', '}'], Backslash: ['\\', '|'] };
for (const [code, plain, shifted] of Object.values(USAGES)) PLACE[code] = [plain, shifted];
const MOD_KEY = { AltLeft: 'Alt', AltRight: 'Alt', ControlRight: 'Control', MetaLeft: 'Meta', MetaRight: 'Meta' };

// what the lab holds after these keys go down in this order: [e.code, is Shift down]
function lab(codes) {
  const kb = createKeyboard(), pc = createPcKeyboard(kb.matrix, { device: kb, takesF5: () => true });
  let shift = false;
  for (const code of codes) {
    if (code === 'ShiftLeft') shift = true;
    const key = code === 'ShiftLeft' ? 'Shift' : MOD_KEY[code] ?? (code === 'KeyA' ? (shift ? 'A' : 'a') : PLACE[code] ? PLACE[code][shift ? 1 : 0] : code);
    pc.keyDown({ key, code, shiftKey: shift, ctrlKey: codes.includes('ControlRight'), altKey: false, repeat: false, preventDefault() {} });
  }
  const stock = (quiet) => { let v = 0n; for (let r = 0; r < 8; r++) { let bits = kb.matrix[r]; if (!quiet) bits &= kb.added[r]; else if (r === 0 && kb.quietShift) bits &= 0x1E; v |= BigInt(~bits & 0x1F) << BigInt(5 * r); } return v.toString(16).padStart(10, '0'); };
  const nk = Array.from(kb.newKeys).reduce((s, b, i) => s + b * 2 ** (8 * i), 0).toString(16).padStart(7, '0');
  return { stock, nk };
}

// the USB frame of the same keys
const usageOf = {}; for (const [u, code] of Object.entries(NEW_PLACES)) usageOf[code] ??= Number(u);
usageOf.KeyA = 4;
const modBit = {}; for (const [b, code] of Object.entries(NEW_MODIFIERS)) modBit[code] = Number(b);
modBit.ShiftLeft = 1;
const frame = (codes) => {
  let mods = 0; const us = [];
  for (const c of codes) { if (c in modBit) mods |= 1 << modBit[c]; else us.push(usageOf[c]); }
  return [0x57, 0xAB, 0x01, mods, 0, ...us, ...Array(6 - us.length).fill(0)].map((x) => x.toString(16).padStart(2, '0')).join(' ');
};

const places = [...new Set([...Object.values(NEW_PLACES), ...Object.values(NEW_MODIFIERS)])].filter((c) => c in NEW_KEY_CODES);
const numbers = new Set(places.map((c) => NEW_KEY_CODES[c]));
if (Object.values(NEW_KEY_CODES).some((n) => !numbers.has(n))) fail('a new key of the lab has no USB code here');
const cases = [];
for (const c of places) cases.push([c], ['ShiftLeft', c], ['KeyA', c], [c, 'KeyA'], ['ShiftLeft', c, 'KeyA']);
cases.push(['ArrowLeft', 'ArrowUp', 'Minus', 'F1', 'Tab', 'PageUp'], ['AltLeft', 'ControlRight'], ['ControlRight', 'MetaLeft', 'KeyA']);

const lines = [], want = [];
for (const codes of cases) {
  const l = lab(codes);
  lines.push('Z 0', 'B 1 245 ' + frame(codes), 'I 200', 'Q', 'Z 1', 'I 100', 'Q', 'Z 0', 'I 100', 'Q');
  for (const q of [false, true, false]) want.push({ keys: l.stock(q), nk: l.nk, why: codes.join('+') + ', $24 = ' + Number(q) });
  lines.push('B 1 245 ' + frame([]), 'I 200');
}
lines.push('Q'); want.push({ keys: '0000000000', nk: '0000000', why: 'all released' });

function differ(exe, name) {
  const f = RUN + 'newkeys-' + name + '.script'; writeFileSync(f, lines.join('\n') + '\n');
  const r = spawnSync(exe, [f], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const qs = r.stdout.split('\n').filter((l) => l.startsWith('keys=')).map((l) => Object.fromEntries(l.split(' ').map((w) => w.split('='))));
  if (r.status !== 0 || qs.length !== want.length) return ['the bench exited ' + r.status + ' with ' + qs.length + ' of ' + want.length + ' readings'];
  return want.flatMap((w, i) => (qs[i].keys === w.keys && qs[i].nk === w.nk ? [] : [w.why + ': keys ' + qs[i].keys + ' new ' + qs[i].nk + ', the lab ' + w.keys + ' new ' + w.nk]));
}
// a keyboard frame cut off after its first usage, then a change of $24: nothing may go down (the parser's frame is half written); the next whole frame is looked up as usual.
// Pin 71 in the release form is ts_kbframe, pin 70 in the debug form is ts_keyframe.
function cutOff(exe, pin) {
  const f = RUN + 'newkeys-cut' + pin + '.script', l = lab(['ShiftLeft', 'KeyA']);
  writeFileSync(f, ['Z 0', 'B ' + pin + ' 245 57 ab 01 02 00 04 00', 'I 60000', 'Q', 'Z 1', 'I 100', 'Q', 'Z 0', 'I 100', 'Q', 'B ' + pin + ' 245 ' + frame(['ShiftLeft', 'KeyA']), 'I 200', 'Q'].join('\n') + '\n');
  const r = spawnSync(exe, [f], { encoding: 'utf8' });
  const got = r.stdout.split('\n').filter((x) => x.startsWith('keys=')).map((x) => x.split(' ')[0].slice(5));
  const none = '0000000000', expect = [none, none, none, l.stock(false)];
  if (r.status !== 0 || got.join() !== expect.join()) fail('cut-off frame on pin ' + (pin ? 71 : 70) + ': keys ' + got.join() + ', want ' + expect.join());
  else console.log('cut-off frame on pin ' + (pin ? 71 : 70) + ': no key down when $24 changes; the next frame is taken');
}
const release = (await buildBoardBench(spec('newkeys'))).exe;
cutOff(release, 1);
cutOff((await buildBoardBench(spec('newkeys-debug', [], []))).exe, 0);
const bad = differ(release, 'all');
if (bad.length) fail(bad.length + ' readings differ; first: ' + bad.slice(0, 8).join('; '));
else console.log(places.length + ' places (' + numbers.size + ' new keys), ' + cases.length + ' chords, $24 0, 1 and 0 again while held: stock keys and $20-$23 equal to the lab\'s (' + want.length + ' readings)');
const planted = differ((await buildBoardBench(spec('newkeys-planted', ['PLANT_KEYS_NOQUIET']))).exe, 'planted');
if (!planted.length) fail('planted ($24 stops nothing) was not found'); else console.log('planted ($24 stops nothing): found, ' + planted.length + ' readings differ');
console.log(failed ? 'FAIL' : 'PASS fpga-newkeys');
process.exit(failed ? 1 : 0);
