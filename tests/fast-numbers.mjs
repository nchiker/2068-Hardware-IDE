// Step G (docs/STEP_G_PLAN.md): the "*" words must give the same results whether a number is read and taken the stock way or by the
// banks' fast paths. The expected results were recorded from the ROM before step G (commit af9e464, tests/fast-numbers.expected.json):
// for each line the screen text, the system variables ($5C00-$5CCB except BREG, FRAMES and the other clocks), the calculator's stack and
// a checksum of the picture. After G the same lines must give the same.   node tests/fast-numbers.mjs   (--record writes the file; only
// with the ROM of af9e464 or stock-path banks).
"use strict";
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { machine, enter, type, chord, run, text } from './commands-lib.mjs';
import { BREAK, ENTER } from './rom-compare/keymap.mjs';
import { checker } from './lib.mjs';
import { rom as shippedRom } from './motion-lib.mjs';

const FILE = new URL('./fast-numbers.expected.json', import.meta.url);
// FAST_ROM=file: a commands.bin to run on instead of roms/commands.bin (the recording was made with the ROM of af9e464: git show af9e464:roms/commands.bin).
const rom = process.env.FAST_ROM ? new Uint8Array(readFileSync(process.env.FAST_ROM)) : shippedRom;
const fitted = (mode) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); if (mode) enter(m, `*mode ${mode}`); return m; };
const RECORD = process.argv.includes('--record');
// Not compared: BREG (stock's calculator entry changes it, the fast path does not) and FRAMES.
const SKIP = new Set([0x5C67, 0x5C78, 0x5C79, 0x5C7A]);
const hex = (a) => Buffer.from(a).toString('hex');

// Typed lines, one after another on the same machine (a line's effect stays for the next).
const LINES = [
  // numbers in every shape, as the words take them
  '*mode 2', '*sprite 3,100,50,7,2', '*sprite 4,-5,-7', '*camera -3,4', '*camera 70000,1', '*sprite 0,70000,0', '*hide 99', '*sprite 0,1.5,2', '*sprite 64,0,0',
  '*hide 3', '*sprite 0,5,5,300', '*sprite 1,-32768,0', '*sprite 1,-32769,0', '*sprite 1,32767,32767', '*sprite 1,32768,0', '*camera 1E3,0', '*camera 2.5,-2.5',
  '*camera 0,0', '*camera .5,.5', '*camera -0,-0', '*camera 2.5,3.5', '*camera 255,256', '*camera 65535,65536', '*camera -32768,-32769', '*camera 32767,32768',
  '*sprite 255,255,255,255', '*sprite 0,256,0', '*sprite 0,0,0,256', '*sprite 0,0,0,-1', '*hide 255', '*hide 256', '*hide 65535', '*hide 0',
  '*hit 60000,0,1', '*hit 100,0,1', '*touch 60000,1', '*touch 60000', '*touch 100', '*touch 65535', '*touch 65536', '*touch -1', '*draw 1', '*draw 2', '*draw 0', '*show 1', '*show 0',
  // too few, too many, wrong kinds: the report must be stock's
  '*sprite 0,5', '*sprite 0', '*sprite 0,5,5,', '*hide', '*hide -1', '*sprite 0,5,', '*sprite 0,5 6,7', '*camera 1 2', '*sprite "a",1,2', '*sprite 1,"a",2', '*sprite 0,5,6,7,8,9,10',
  '*hide 1,2', '*draw', '*draw 0,1', '*show', '*camera', '*camera 1', '*hit', '*hit 60000', '*touch',
  // spaces, signs, brackets, operators, variables: the slow way, the same answers
  '{LET} a=5: *sprite 0,a,a', '{LET} a=5.5: *sprite 0,a,a,1', '{LET} a=300: *sprite 0,a,5', '{LET} a=2.5: *camera a,a', '*sprite 0,5 ,6', '*sprite 0, 5, 6', '*sprite 0 ,5,6',
  '*sprite 0,(5),6', '*sprite 0,+5,6', '*sprite 0,5+1,6', '*sprite 0,2*3,6', '*camera 5,7: *camera 6,8', '*sprite 0,5,6,0: *sprite 1,6,7,1', '*sprite 0,{INT} 5.5,{ABS} -3',
  '*sprite 0,1e2,6', '*sprite 0,1E+2,6', '*sprite 0,1e-1,6', '*sprite 0,05,6', '*sprite 0,5.0,6', '*sprite 0,5.,6', '*sprite 0,{PEEK} 23672,6',
  // in programs: stored lines hold the hidden numbers
  '10 *sprite 1,2,3,4,1: {PRINT} "x"', '{RUN}', '10 *camera 4,4: *hide 0: {PRINT} 1', '{RUN}', '{LIST}',
  '10 {FOR} i=1 {TO} 3: *sprite i,i*5,10+i,i,1: {NEXT} i', '{RUN}',
  '10 {FOR} i=0 {TO} 4: *sprite i,i*10+1,20,0: {NEXT} i: *camera 3,4: *hide 2: {PRINT} "done"', '{RUN}',
  '10 {LET} a=7: *sprite 0,a,a,a: *hide 0: *camera 255,255: {PRINT} {PEEK} 23672>0', '{RUN}',
  '10 *sprite 0,5,50,0: {GO TO} 30', '20 {PRINT} "no"', '30 *hide 0: *camera 1,2', '{RUN}', '{LIST}',
  '10 *sprite 0,5,50,300', '{RUN}', '10 *sprite 0,5,50', '{RUN}', '10 *sprite 0,5,50,0,', '{RUN}', '10 *sprite 0,5,"x"', '{RUN}',
  '10 *hit 60000,0,1: *touch 60000: {PRINT} "ok"', '{RUN}', '10 *draw 0: *show 0: {PRINT} 5', '{RUN}',
  '10 *sprite 0,5 6,7', '10 *camera 1 2', '10 *sprite 0,5,', '10 *hide',
  // other modes and words in the same banks
  '*mode 5', '*sprite 1,5000,300', '*camera -40000,0', '*hide 0', '*sprite 0,500,300,1', '*mode 0', '*sprite 0,1,2',
  '*mode 2', '*cls', '*cls 1', '*scroll 1,1', '*box 10,10,20,20', '*copy 0,1', '*copy 1,0,1', '*pan 3,4', '*put 0,0', '*window 0,0,10,10', '*fill 0,0,5,5', '*get 0,0,5,5',
  '*flip', '*shape 3,10,10', '*shape 256,10,10', '*copy 0,0,10,10,20,20', '*copy 0,0,10,10,20,20,1', '*copy 0,0,10,10,20,20,2', '*cls', '*box 1,2,3,4,5',
  '*window #4,0,0,10,10', '*scroll #4,1', '*scroll #4,-1', '*scroll #4,255', '*scroll #4,-255', '*scroll #4,256', '*scroll #4,1.5', '*pan #4,255', '*pan #4,-256', '*pan #4,2.5', '*cls #4', '*cls #4,1', '*cls #4,5',
  '*zzq', '*sprite',
];

// A line that needs more than typing (keys held, the machine's memory changed).
const SPECIAL = [
  ['a literal with no hidden number (the 5 bytes overwritten)', (m) => {
    enter(m, '10 *sprite 0,5,50,0: {PRINT} 1');
    const ram = m.memory.ram; let at = ram[0x5C53] | ram[0x5C54] << 8;     // PROG
    const end = ram[0x5C4B] | ram[0x5C4C] << 8;                            // VARS
    for (; at < end; at++) if (ram[at] === 0x0E) { ram[at] = 0x20; break; }
    type(m, '{RUN}'); chord(m, ENTER); run(m, 60); return text(m);
  }],
  ['a hidden number with sign byte 1, 128, 255 and 2 (POKEd to 00 SS 05 00 00 in 10 *camera 5,0)', (m) => {
    const ram = m.memory.ram, seen = [];
    enter(m, '10 *camera 5,0');
    for (const sign of [1, 2, 128, 255, 0]) {
      let at = ram[0x5C53] | ram[0x5C54] << 8;                              // the first $0E of the program: the 5 of "5,0"
      while (ram[at] !== 0x0E) at++;
      ram.set([0, sign, 5, 0, 0], at + 1);
      seen.push(enter(m, '{RUN}', 40) + ' ' + (ram[0x5C45] | 0) + ' x' + m.added.video.read(0x68));
    }
    return seen.join(' ## ');
  }],
  ['the gap RAMTOP - STKEND (stock reports 4 under about 117): *sprite, *copy and *camera in a program', (m) => {
    const ram = m.memory.ram, stkend = () => ram[0x5C65] | ram[0x5C66] << 8, seen = [];
    for (const prog of ['*sprite 0,5,50,0', '*copy 1,2,3,4,5,6', '*camera 3,4']) {
      enter(m, `10 ${prog}: {PRINT} "ok"`);
      for (const gap of [140, 120, 117, 116, 112, 111, 100, 91, 90, 88, 87, 86, 80]) {
        enter(m, `{CLEAR} ${stkend() + gap}`, 30); clearEditor(m);
        seen.push(gap + ':' + enter(m, '{RUN}', 30).replace(/ \| /g, ' '));
        clearEditor(m);
      }
      enter(m, '{CLEAR} 65367', 30);
    }
    return seen.join(' ## ');
  }, true],
  ['BREAK in a loop of *sprite', (m) => {
    enter(m, '10 *sprite 0,5,50,0: *camera 3,4: {GO TO} 10'); type(m, '{RUN}'); chord(m, ENTER); run(m, 30);
    chord(m, BREAK); run(m, 40); return text(m);
  }, false, true],
  ['the calculator stack nearly full (RAMTOP so the gap above STKEND is small: the fast paths need 512)', (m) => {
    const ram = m.memory.ram, stkend = () => ram[0x5C65] | ram[0x5C66] << 8, seen = [];
    for (const room of [700, 520, 300, 200, 190]) {
      enter(m, `{CLEAR} ${stkend() + room}`);
      for (const l of ['*sprite 0,5,50,0', '*camera 3,4', '*hide 0', '*hit 60000,0,1']) { seen.push(enter(m, l, 40)); clearEditor(m); }
      enter(m, '10 *sprite 0,5,50,0: *camera 3,4: *hide 0: {PRINT} 1'); seen.push(enter(m, '{RUN}', 40));
    }
    enter(m, '{CLEAR} 65367');
    return seen.join(' ## ');
  }, true],
];

// A line that stopped with a syntax error stays in the editor. Take it out the way stock's CLEAR-SP does (E_LINE holds only ENTER, the
// workspace and the calculator's stack are empty, the cursor and the error mark reset); keys cannot do it for every kind of line.
function clearEditor(m) {
  const ram = m.memory.ram, w = (a, v) => { ram[a] = v & 255; ram[a + 1] = v >> 8; }, e = ram[0x5C59] | ram[0x5C5A] << 8;
  if ((ram[0x5C61] | ram[0x5C62] << 8) === e + 2 && !(ram[0x5C5F] | ram[0x5C60])) return;
  ram[e] = 0x0D; ram[e + 1] = 0x80;
  for (const a of [0x5C61, 0x5C63, 0x5C65]) w(a, e + 2);   // WORKSP, STKBOT, STKEND
  w(0x5C5B, e); w(0x5C5F, 0);                              // K_CUR, X_PTR
  ram[0x5C41] = 0; ram[0x5C3B] &= ~8;                      // MODE and FLAGS bit 3: a K cursor
  run(m, 2);
}

// Every line's outcome on a fresh machine.
function results() {
  const out = [];
  const one = (m, name, shown, loose = false) => {   // loose: where BREAK stops depends on the speed, so only the report is kept
    const ram = m.memory.ram;
    const vars = []; for (let a = 0x5C00; a <= 0x5CCB; a++) vars.push(SKIP.has(a) ? 0 : ram[a]);
    const bot = ram[0x5C63] | ram[0x5C64] << 8, end = ram[0x5C65] | ram[0x5C66] << 8;
    if (loose) { out.push({ name, text: shown.replace(/:\d+$/, ''), vars: '', stack: '', picture: 0 }); clearEditor(m); return; }
    out.push({ name, text: shown, vars: hex(vars), stack: hex(ram.subarray(bot, end)), picture: crc32(Buffer.from(m.video.frame().rgba.buffer)) });
    clearEditor(m);
  };
  const m = fitted(0);
  for (const l of LINES) { try { one(m, l, enter(m, l, 60)); } catch (e) { one(m, l, 'THROW ' + e.message); } }
  for (const [name, f, fresh, loose] of SPECIAL) {
    const x = fresh ? fitted(2) : m;
    try { one(x, name, f(x), loose); } catch (e) { one(x, name, 'THROW ' + e.message, loose); }
  }
  return out;
}

const got = results();
if (RECORD) { writeFileSync(FILE, JSON.stringify(got, null, 1) + '\n'); console.log(`recorded ${got.length} cases`); process.exit(0); }
const want = JSON.parse(readFileSync(FILE, 'utf8'));
const { check, done } = checker();
check('the same cases as recorded', got.length === want.length && got.every((g, i) => g.name === want[i].name), `${got.length} ${want.length}`);
for (let i = 0; i < want.length; i++) {
  const w = want[i], g = got[i] ?? {};
  const dv = [];
  if (g.vars !== w.vars) for (let k = 0; k < w.vars.length; k += 2) if (g.vars?.[k] !== w.vars[k] || g.vars?.[k + 1] !== w.vars[k + 1]) dv.push((0x5C00 + k / 2).toString(16) + ':' + w.vars.slice(k, k + 2) + '/' + g.vars?.slice(k, k + 2));
  check(`${w.name}`, g.text === w.text && !dv.length && g.stack === w.stack && g.picture === w.picture,
    `${g.text === w.text ? '' : 'text [' + g.text + '] want [' + w.text + '] '}${dv.length ? 'vars ' + dv.slice(0, 6).join(' ') + ' ' : ''}${g.stack === w.stack ? '' : 'stack '}${g.picture === w.picture ? '' : 'picture'}`);
}
// The recorded cases must show what they are meant to (a recording of errors everywhere would prove little).
const textOf = (n) => (want.find((w) => w.name === n) ?? want.find((w) => w.name.startsWith(n)))?.text ?? '';
check('recorded: out-of-range *sprite number reports B', /B Integer out of range/.test(textOf('*sprite 0,70000,0')), textOf('*sprite 0,70000,0'));
check('recorded: *sprite 0,5 (too few) stays in the editor with the error mark', /^\*SPRITE 0,5\?L$/.test(textOf('*sprite 0,5')), textOf('*sprite 0,5'));
check('recorded: *scroll #4,1 and *pan #4,255 ran (0 OK), so takesigned_sub is compared', /0 OK/.test(textOf('*scroll #4,1')) && /0 OK/.test(textOf('*pan #4,255')), textOf('*scroll #4,1') + ' / ' + textOf('*pan #4,255'));
check('recorded: the gap sweep reached stock\'s report 4 and also ran', /4 Out of memory/.test(textOf('the gap RAMTOP - STKEND')) && /ok/.test(textOf('the gap RAMTOP - STKEND')), textOf('the gap RAMTOP - STKEND').slice(0, 200));
check('recorded: a hidden number with sign byte 1 (00 01 05 00 00) was run', textOf('a hidden number with sign byte').length > 0, textOf('a hidden number with sign byte'));
check('recorded: the nearly full stack case ended in a report', /1 \| 0 OK, 10:4/.test(textOf('the calculator stack nearly full')));
done();
