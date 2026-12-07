// Build step 2 of docs/MACHINE_PLAN.md: the video ROM with its screen bank must behave exactly as stock. Each case
// is typed into two machines, the lab's "Classic + * commands" and the same with the video ROM kept on; their
// screens, system variables and BASIC memory must match. A guard counts every read of $2000-$3FFF while the
// screen bank is in that falls outside the bank's own code and its copies of stock bytes: there must be none.
// Build first: node rom-video/build.mjs.        node tests/video-rom.mjs
"use strict";
import { createMachine } from '../core/machine.js';
import fitVideo, { videoRom } from './video-rom-fit.mjs';
import fitStock from './commands-fit.mjs';
import { homeRom, exRom } from './lib.mjs';
import { run, chord, text, hold, release } from './commands-lib.mjs';
import { ENTER, BREAK, EDIT, keysFor } from './rom-compare/keymap.mjs';

// The video ROM's own time (stubs, telling the chip) is given back, so the two machines keep step at fixed frame
// counts; that it costs time is measured elsewhere (docs/MACHINE_PLAN.md, section 8).
process.env.VIDEO_ROM_FREE = '1';
let failed = 0, total = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  ' + detail : ''}`); };

// Where the bank's own code ends and its copies of stock bytes begin (rom-video/build.mjs: COPIES).
const BANK_CODE_END = 0x2000 + videoRom.bank.findLastIndex((v, i) => i < 0x1C89 - 0x0000 && v !== 0xFF) + 1;
const COPIES = [[0x3C89, 0x3CDB], [0x3D00, 0x3FFF]];
const allowed = (a) => (a >= 0x2000 && a < BANK_CODE_END) || COPIES.some(([x, y]) => a >= x && a <= y);

function machine(fit) {
  const f = fit(), extra = [];
  const m = createMachine({ homeRom, exRom, video: (scld, sound) => { extra.push(...f.video(scld, sound)); return scld; }, extra });
  f.attach(m);
  m.stray = [];
  const vr = m.added.videoRom;
  if (vr) {
    const cpu = m.bus.cpuBus, read = cpu.read, fetch = cpu.fetch;
    const guard = (addr) => { if (vr.shown && addr >>> 13 === 1 && !allowed(addr) && m.stray.length < 10) m.stray.push(addr.toString(16)); };
    cpu.read = (addr) => { guard(addr); return read(addr); };
    cpu.fetch = (addr) => { guard(addr); return fetch(addr); };
  }
  run(m, 200);
  chord(m, ENTER);
  run(m, 30);
  return m;
}
const typeLine = (m, line) => { for (const k of keysFor(line)) chord(m, k); chord(m, ENTER); };
// What must match: the screen, the system variables bar the frame counter, and BASIC's memory up to its stack.
const FRAMES = [0x5C78, 0x5C79, 0x5C7A];
function differences(a, b) {
  const out = [];
  const ra = a.memory.ram, rb = b.memory.ram;
  for (let i = 0x4000; i < 0x5B00; i++) if (ra[i] !== rb[i]) { out.push(`screen $${i.toString(16)}`); break; }
  for (let i = 0x5C00; i < 0x5CB6; i++) if (!FRAMES.includes(i) && ra[i] !== rb[i]) out.push(`sysvar $${i.toString(16)}`);
  // The machine stack lies below ERR_SP, under the program. It is left out: the stubs add return addresses, and the
  // two machines stop at slightly different places in their wait loops (the stubs take a few T-states).
  const top = (m) => m.memory.ram[0x5C65] | (m.memory.ram[0x5C66] << 8);          // STKEND
  const end = Math.min(top(a), top(b));
  const errSp = ra[0x5C3D] | (ra[0x5C3E] << 8), stack = (i) => i >= errSp - 0x400 && i < errSp;
  for (let i = 0x5CB6; i < end; i++) if (!stack(i) && ra[i] !== rb[i]) { out.push(`memory $${i.toString(16)}`); break; }
  return out;
}

// Each case: steps done to both machines, then compared.
const cases = [
  ['print with colour codes, AT, TAB and commas', (m) => {
    typeLine(m, '{PRINT} {AT} 3,4;{INK} 2;{PAPER} 6;"A",{TAB} 20;"B";{FLASH} 1;"C";{BRIGHT} 1;"D";{INVERSE} 1;"E";{OVER} 1;"_"');
    run(m, 40);
  }],
  ['a keyword-heavy program, LIST until scroll?, answered yes', (m) => {
    for (let n = 1; n <= 30; n++) typeLine(m, `${n * 10} {IF} {INKEY$}="" {THEN} {GO TO} ${n * 10}: {REM} line ${n}`);
    typeLine(m, '{LIST}');
    run(m, 60);
    chord(m, keysFor('y')[0]);
    run(m, 80);
  }],
  ['scroll? answered no: "D BREAK" raised inside the moved code', (m) => {
    typeLine(m, '10 {FOR} i=1 {TO} 30: {PRINT} i: {NEXT} i');
    typeLine(m, '{RUN}');
    run(m, 60);
    hold(m, BREAK); run(m, 10); release(m);
    run(m, 60);
  }],
  ['a program printing past the last line: scroll? from a program', (m) => {
    typeLine(m, '10 {PRINT} {AT} 21,31;"ab"');
    typeLine(m, '{RUN}');
    run(m, 60);
  }],
  ['a program that scrolls the screen, then CLS', (m) => {
    typeLine(m, '10 {FOR} i=1 {TO} 40: {PRINT} i;" ";{INK} i-8*{INT} (i/8);"colour": {NEXT} i');
    typeLine(m, '{RUN}');
    run(m, 60);
    chord(m, keysFor('y')[0]);
    run(m, 120);
    typeLine(m, '{CLS}');
    run(m, 30);
  }],
  ['INPUT with a prompt, the lower screen growing', (m) => {
    typeLine(m, '10 {INPUT} "first";a$;"second";b: {PRINT} a$;b');
    typeLine(m, '{RUN}');
    run(m, 30);
    typeLine(m, 'xyz');
    run(m, 20);
    typeLine(m, '42');
    run(m, 40);
  }],
  ['EDIT a line and move the cursor', (m) => {
    typeLine(m, '10 {PRINT} "hello"');
    chord(m, EDIT);
    run(m, 20);
    for (let i = 0; i < 3; i++) chord(m, ['CS', '5']);
    chord(m, keysFor('X')[0]);
    chord(m, ENTER);
    run(m, 20);
    typeLine(m, '{LIST}');
    run(m, 30);
  }],
  ['SAVE: the tape message (read from the ROM\'s second half), then BREAK', (m) => {
    typeLine(m, '{SAVE} "x"');
    run(m, 40);
    hold(m, BREAK); run(m, 10); release(m); run(m, 30);
  }],
  ['LPRINT and COPY with no printer attached', (m) => {
    typeLine(m, '{LPRINT} "to the printer";1/3');
    run(m, 40);
    typeLine(m, '{COPY}');
    run(m, 200);
  }],
];

for (const [name, steps] of cases) {
  const a = machine(fitStock), b = machine(fitVideo);
  steps(a); steps(b);
  const diff = differences(a, b);
  check(`as stock: ${name}`, diff.length === 0, `${diff.slice(0, 6).join(', ')} | stock: ${text(a).slice(-80)} | video: ${text(b).slice(-80)}`);
  check(`  ... the bank was used and nothing read past it`, b.added.videoRom.seen.shows > 0 && b.stray.length === 0, `shows ${b.added.videoRom.seen.shows}, stray reads at ${b.stray.join(' ')}`);
}
// An error raised inside the bank (BREAK at scroll?, RST 8 at $083B) hid it through the error door.
{
  const b = machine(fitVideo);
  cases[2][1](b);
  check('the error door hid the bank after BREAK at scroll?', b.added.videoRom.seen.errors > 0 && !b.added.videoRom.shown && /D BREAK/.test(text(b)),
    `errors ${b.added.videoRom.seen.errors}: ${text(b).slice(-60)}`);
}

console.log(`\n${total} checks, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
