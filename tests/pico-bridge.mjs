// The friend's Pico bridge hand-off (docs/RUNBOOK_FPGA_ADVANCED.md task P): fpga/PICO_BRIDGE.md's key table equals the generator's, and tools/ch9350-check.mjs judges frames right.
//   node tests/pico-bridge.mjs
// The good frames are written by hand from F-42's text (57 AB 01 + the 8-byte boot report), not made by tools/fpga-keys.mjs.
"use strict";
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkBytes } from '../tools/ch9350-check.mjs';
import { listTable } from '../fpga/gen-keys.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ROOT = fileURLToPath(new URL('..', import.meta.url));

// 1. the note's table is the generator's output
const note = readFileSync(ROOT + 'fpga/PICO_BRIDGE.md', 'utf8');
const m = /<!-- table:start -->\n([\s\S]*?)<!-- table:end -->/.exec(note);
check('note has its table markers', !!m);
check('note table equals gen-keys listTable()', m && m[1] === listTable());
check('note table equals `node fpga/gen-keys.mjs --list`', m && m[1] === execFileSync('node', [ROOT + 'fpga/gen-keys.mjs', '--list'], { encoding: 'utf8' }));
check('note says never 57 AB 8x', /Never send `57 AB 8x`/.test(note));
check('note names pin 71, 115,200 and the 2 ms rule', /pin 71/.test(note) && /115,200/.test(note) && /within 2 ms/.test(note));

// 2. the checker: bytes with times (ms). 87 us a byte, as a UART sends them back to back.
const at = (bytes, start = 0, step = 0.087) => bytes.map((b, i) => ({ t: start + i * step, b }));
const one = (bytes, opts) => checkBytes(at(bytes), opts);
const hand = (bs) => [0x57, 0xAB, 0x01, ...bs];

let r = one(hand([0, 0, 0x04, 0, 0, 0, 0, 0]));                 // A
check('frame A: ok, gives A', r.length === 1 && r[0].ok && /->  A\b/.test(r[0].text), r[0]?.text);
r = one(hand([0x02, 0, 0x04, 0, 0, 0, 0, 0]));                  // Shift + A
check('frame Shift+A: A + CS', r.length === 1 && r[0].ok && /A \+ CS/.test(r[0].text), r[0]?.text);
r = one(hand([0x01, 0, 0x04, 0, 0, 0, 0, 0]));                  // Ctrl + A
check('frame Ctrl+A: A + SS', r.length === 1 && r[0].ok && /A \+ SS/.test(r[0].text), r[0]?.text);
r = one(hand([0, 0, 0x28, 0, 0, 0, 0, 0]));                     // Enter
check('frame Enter: ENTER', r.length === 1 && r[0].ok && /ENTER/.test(r[0].text), r[0]?.text);
r = one(hand([0, 0, 0, 0, 0, 0, 0, 0]));                        // release
check('frame of zeros: ok, no key', r.length === 1 && r[0].ok && /no key/.test(r[0].text), r[0]?.text);
r = one([...hand([0, 0, 0x04, 0, 0, 0, 0, 0]), ...hand([0, 0, 0, 0, 0, 0, 0, 0])]);
check('two frames back to back: both ok', r.length === 2 && r.every((x) => x.ok));
r = one(hand([0, 0, 0x04, 0x05, 0, 0, 0, 0]));                  // A and B
check('two usages: both keys', r.length === 1 && r[0].ok && /A \+ B/.test(r[0].text), r[0]?.text);
r = one(hand([0, 0, 0x01, 0, 0, 0, 0, 0]));
check('rollover error usage 01: ok with a note', r.length === 1 && r[0].ok && /rollover/.test(r[0].text), r[0]?.text);
r = one(hand([0, 0, 0xE8, 0, 0, 0, 0, 0]));
check('unknown usage E8: ok with a note', r.length === 1 && r[0].ok && /not on the table/.test(r[0].text), r[0]?.text);
r = one(hand([0, 7, 0x04, 0, 0, 0, 0, 0]));
check('reserved byte not 0: noted', r.length === 1 && r[0].ok && /reserved/.test(r[0].text), r[0]?.text);

// planted bad frames: each must be found
r = one(hand([0, 0, 0x04, 0, 0]));
check('planted: short frame found', r.some((x) => !x.ok && /short frame/.test(x.text)), r.map((x) => x.text).join(' | '));
const slow = at(hand([0, 0, 0x04, 0, 0, 0, 0, 0])); for (let i = 7; i < slow.length; i++) slow[i].t += 3;   // the 7th byte is 3 ms late
r = checkBytes(slow);
check('planted: slow byte found, frame not accepted', r.some((x) => !x.ok && /slow byte/.test(x.text)) && !r.some((x) => x.ok), r.map((x) => x.text).join(' | '));
const edge = at(hand([0, 0, 0x04, 0, 0, 0, 0, 0])); for (let i = 7; i < edge.length; i++) edge[i].t += 1.9;
check('a byte 1.9 ms late is still taken', checkBytes(edge).length === 1 && checkBytes(edge)[0].ok);
r = one([0x57, 0xAA, 0x01, 0, 0, 0x04, 0, 0, 0, 0, 0]);
check('planted: wrong header found', r.some((x) => !x.ok && /header/.test(x.text)) && !r.some((x) => x.ok), r.map((x) => x.text).join(' | '));
r = one([0x57, 0xAB, 0x86]);
check('planted: developer frame 86 found', r.length === 1 && !r[0].ok && /developer frame/.test(r[0].text), r[0]?.text);
r = one([0x57, 0xAB, 0x81]);
check('planted: developer frame 81 found', r.length === 1 && !r[0].ok && /developer frame/.test(r[0].text), r[0]?.text);
r = one([0x57, 0xAB, 0x05, 0, 0]);
check('planted: unknown type found', r.some((x) => !x.ok && /not 01/.test(x.text)), r.map((x) => x.text).join(' | '));
// a bad frame does not spoil the next good one
r = checkBytes([...at([0x57, 0xAB, 0x01, 0, 0], 0), ...at(hand([0, 0, 0x04, 0, 0, 0, 0, 0]), 10)]);
check('good frame after a short one is still read', r.length === 2 && !r[0].ok && r[1].ok, r.map((x) => x.text).join(' | '));

// the tool without a port says how to use it
let code = 0; try { execFileSync('node', [ROOT + 'tools/ch9350-check.mjs'], { stdio: 'pipe' }); } catch (e) { code = e.status; }
check('no --port: usage and exit 2', code === 2);
done();
