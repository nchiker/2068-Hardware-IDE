// Step E0 probe: is the space above the gate ($3046 up to $3C88) usable by a command bank? Code there, a stock call
// from there, PRINT through stock, IM 2 with a handler there. Not a feature: a test asset.   node tests/above-gate.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { buildCommands, SOURCES } from '../rom-ext/commands-build.mjs';
import { machine, enter } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const probe = buildCommands(homeRom, [...SOURCES, fileURLToPath(new URL('commands-probe-above.asm', import.meta.url))]);
const m = machine(probe.rom, { memory: 'plus-128k', video: 'scld2' });
const screen = enter(m, '*above', 150);
const note = (n) => m.memory.ram[0xF000 + n];
check('code at $3050 runs', note(0) === 0xA5, note(0).toString(16));
check('a stock call from there comes back to the right place', note(1) === 0xB6, note(1).toString(16));
check('PRINT through stock from there shows its letters', screen.includes('ZQ'), screen);
check('a routine ending at $3C88 runs and returns', note(2) === 0xC7, note(2).toString(16));
const count = m.memory.ram[0xF020] | (m.memory.ram[0xF021] << 8);
check('IM 2: a handler at $3131 (vector table in RAM) ran for each interrupt', count >= 3, `${count}`);
check('and the command ended normally, interrupts back on IM 1', note(3) === 0xD7 && screen.includes('0 OK'), screen);
const rom = probe.rom, bankAt = SOURCES.length * 0x2000;
check('the bank bytes at $3050 are the code (not filler)', rom[bankAt + 0x1050] !== 0xFF);
done();
