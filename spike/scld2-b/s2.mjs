// SPIKE S2 (throwaway): switching HOME ROMs. The second HOME is stock with one visible change ("variable not
// found"), or (--hooks) the S1 hooked one. Typed keys, interrupt running.      node spike/scld2-b/s2.mjs [--hooks]
"use strict";
import { readFileSync } from 'node:fs';
import { buildHome, buildBanks } from './build.mjs';
import { booted, enter, type, chord, run, text, ENTER } from './machine.mjs';
import { LINK } from './scld2b.js';

let failed = 0, total = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const hooks = process.argv.includes('--hooks');
const variant = hooks ? 'hooks' : 'mark';
const built = buildHome(variant);
const { rom } = buildBanks(built.home, built.sym);
const fresh = () => booted({ home2: built.home, commandRom: rom });
const second = (m) => (m.added.video.link & LINK.rom) !== 0;
// Which HOME answers: the report text says it (mark), or the bytes at $0700 (hooks).
const which = (m) => (hooks ? (m.bus.peek(0x0700) === 0xCA ? 'second' : 'stock') : null);
const lastLine = (m) => text(m).split(' | ').at(-1);
const VNF = hooks ? /2 Variable not found/ : /2 variable not found/;
console.log(`second HOME: ${variant}`);

{
  const m = fresh();
  enter(m, '{PRINT} q', 60);
  check('power-on: stock HOME answers', /2 Variable not found/.test(lastLine(m)) && !second(m), lastLine(m));
  enter(m, '*mode 2', 80);
  check('*mode 2 typed: bit 2 set, the report printed by the second HOME, leaving through $3045 and $0A00', second(m) && /0 OK, 0:1/.test(lastLine(m)), lastLine(m));
  enter(m, '{PRINT} q', 60);
  check('next line: the second HOME reports', VNF.test(lastLine(m)) && (!hooks || which(m) === 'second'), lastLine(m));
  enter(m, '*put 1', 60);
  enter(m, '*get 1', 60);
  check('*put and *get (bank F0, CALLSTOCK, door 2) work with the second HOME in place', /0 OK, 0:1/.test(lastLine(m)) && second(m), lastLine(m));
  enter(m, '*mode 0', 80);
  enter(m, '{PRINT} q', 60);
  check('*mode 0: stock again', !second(m) && /2 Variable not found/.test(lastLine(m)), lastLine(m));
  enter(m, '*mode 2', 80);
  enter(m, '{NEW}', 200);
  enter(m, '{PRINT} q', 60);
  check('NEW from mode 2: $0D31 resets the chip, stock HOME', !second(m) && m.added.video.mode === 0 && /2 Variable not found/.test(lastLine(m)), lastLine(m));
}
{
  // Switching inside a running program: the statement loop's return address ($1AB9 area) is on the stack.
  const m = fresh();
  for (const line of ['10 *mode 2', '20 {PRINT} "A"; q', '30 {STOP}']) enter(m, line, 30);
  enter(m, '{RUN}', 120);
  check('RUN: *mode 2 inside a program, the next statement runs in the second HOME', second(m) && VNF.test(lastLine(m)) && /20:1/.test(lastLine(m)), lastLine(m));
  enter(m, '10 *mode 0', 30);
  enter(m, '{RUN}', 120);
  check('and *mode 0 inside a program back to stock', !second(m) && /2 Variable not found, 20:1/.test(lastLine(m)), lastLine(m));
  // A loop of switches with the interrupt running, many times.
  for (const line of ['10 {FOR} i=1 {TO} 40: *mode 2: {PRINT} i;: *mode 0: {PRINT} ";";: {NEXT} i', '20 *mode 2: {PRINT} q']) enter(m, line, 30);
  enter(m, '{RUN}', 1500);
  check('40 switches each way inside a FOR loop (interrupt running), then an error in mode 2', second(m) && VNF.test(lastLine(m)) && m.added.second.switches >= 80, `${m.added.second.switches} switches; ${lastLine(m)}`);
}
{
  // A USR caller on the stack: machine code switches (as only *mode should) and returns into the other HOME.
  const m = fresh();
  const on = [0x3E, 0x45, 0xD3, 0x27, 0xDB, 0x2F, 0xF6, 0x05, 0xD3, 0x2F, 0x01, 0x07, 0x00, 0xC9];   // ld a,$45: out: in: or 5: out: ld bc,7: ret
  const off = [0x3E, 0x45, 0xD3, 0x27, 0xDB, 0x2F, 0xE6, 0xFA, 0xD3, 0x2F, 0x01, 0x09, 0x00, 0xC9];  // and ~5, ld bc,9
  m.memory.ram.set(on, 65000); m.memory.ram.set(off, 65100);
  enter(m, '{PRINT} {USR} 65000', 60);
  check('USR returns 7 into the second HOME (calculator\'s USR caller on the stack)', second(m) && /^7$/.test(text(m).split(' | ').at(-2) ?? '') && /0 OK/.test(lastLine(m)), text(m).slice(-40));
  enter(m, '{PRINT} q', 60);
  check('and the second HOME carries on', VNF.test(lastLine(m)), lastLine(m));
  enter(m, '{PRINT} {USR} 65100', 60);
  enter(m, '{PRINT} q', 60);
  check('USR back to stock', !second(m) && /2 Variable not found/.test(lastLine(m)), lastLine(m));
}
{
  // EXROM calling HOME: loading a tape prints "Program: ..." (HOME's message, EXROM's tape code).
  const m = fresh();
  enter(m, '*mode 2', 80);
  const error = m.tape.insert(new Uint8Array(readFileSync(new URL('../../tapes/labtest.tap', import.meta.url))));
  if (error) throw new Error(error);
  type(m, '{LOAD} ""'); chord(m, ENTER);
  let seenProgram = false;
  for (let i = 0; i < 3000 && !/0 OK|Tape loading error|R /.test(lastLine(m)); i++) { run(m, 5); if (/Program:/.test(text(m))) seenProgram = true; }
  check('LOAD "" in mode 2: EXROM tape code prints HOME messages, loads, reports', seenProgram && second(m) && /0 OK/.test(lastLine(m)), `${seenProgram} ${lastLine(m)}`);
  enter(m, '{LIST}', 60);
  check('the loaded program lists', text(m).length > 20, text(m).slice(0, 60));
}
if (hooks) {
  const m = fresh();
  enter(m, '*mode 2', 80);
  // SAVE: EXROM prints its prompt through HOME; then BREAK.
  type(m, '{SAVE} "x"'); chord(m, ENTER); run(m, 60);
  const prompt = text(m);
  chord(m, ['CS', 'SPACE']); run(m, 60);
  check('SAVE prompt in mode 2 with the hooked HOME, then BREAK: hold clear', /tape/i.test(prompt) && !(m.added.video.link & LINK.hold), `${prompt.slice(-50)} / ${lastLine(m)}`);
}
console.log(`${total} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
