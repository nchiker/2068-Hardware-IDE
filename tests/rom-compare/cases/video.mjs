// The video mode change service, CHG_V in the EXROM (Technical Manual 3.2.2.3 and 6.4). BASIC cannot ask for
// it, so a short routine does, made from the manual's interface routine (figure 3.2.2-2). It cannot be reached
// through the function dispatcher, and a moved ROM moves it, so the routine finds it in the service table, which
// stays put: entry 8, at $1FEE, holds CHG_V+$15 (stock $0EA3, the middle of an instruction; the manual says the
// table has wrong entries). That a candidate keeps that entry in step with CHG_V is what these cases rely on.
"use strict";

import { word, loadSteps, videoRoutine, CODE_AT, MODE_AT, DATA_AT } from '../code.mjs';

const VIDMOD = 0x5CC2;
const ROUTINE = videoRoutine(CODE_AT);

// A direct command or program text that changes to `mode`.
const change = (mode) => `{POKE} ${MODE_AT},${mode}: {RANDOMIZE} {USR} ${CODE_AT}`;
const to = (mode) => ({ enter: change(mode) });
const load = loadSteps(ROUTINE);
const show = { enter: `{PRINT} {PEEK} ${VIDMOD};" "; {IN} 255` };

// Things that live in memory the service moves or that it adjusts: UDGs, the machine stack (GO SUB, errors,
// the listing), variables and the calculator stack.
const SETUP = [
  { enter: '{FOR} i=0 {TO} 7: {POKE} {USR} "a"+i,i*36: {NEXT} i' },
  { enter: '10 {DIM} n(30): {LET} s$="keeps": {FOR} i=1 {TO} 30: {LET} n(i)=i*i: {NEXT} i' },
  { enter: '20 {GO SUB} 100: {PRINT} s$;" ";n(30);" ";{SQR} 2;" ";{CHR$} 144: {STOP}' },
  { enter: '100 {LET} s$=s$+"!": {RETURN}' },
];
const USE = [{ enter: '{RUN}' }, { enter: '{LIST}' }, { enter: '{PRINT} 1/0' }, { enter: '{PRINT} {PEEK} ({USR} "a"+1);" ";{USR} "a"' }];
const WORKS = { report: /^0 OK, 0:1$/, screen: /^36 \d+$/m };

const MODES = [['second-file', 1], ['hi-colour', 2], ['hi-res', 6], ['hi-res-white', 62], ['primary-dual', 128]];

// The OS RAM routines at their new addresses: the mode change moves them up by $97C0 and corrects the CALL and
// JP addresses inside them from a list in the EXROM (manual 6.5). These cases call them there.
const MOVED_BY = 0x97C0, up = (at) => at + MOVED_BY;
const SERVICES_AT = CODE_AT, VIDEO_AT = CODE_AT + 0x80, CALLED_AT = CODE_AT + 0x70;
const out = (n) => DATA_AT + n;
const ld16 = (op, n) => [op, ...word(n)], call = (to) => [0xCD, ...word(to)], push = (n) => [0x21, ...word(n), 0xE5];
const keepA = (at) => [0x32, ...word(at)], keepHL = (at) => [0x22, ...word(at)], keepBC = (at) => [0xED, 0x43, ...word(at)];
const service = (code, registers = []) => [...push(0), ...push(0), ...push(code), ...registers, ...call(up(0x6200))];
const done = [...ld16(0x01, 1), 0xC9];                     // BC = 1 for RANDOMIZE
function services(code, count) {
  const body = [...code, ...done];
  if (body.length > CALLED_AT - SERVICES_AT) throw new Error('cases/video.mjs: service code too long');
  const blob = [...body, ...new Array(CALLED_AT - SERVICES_AT - body.length).fill(0xC9)];
  blob.push(0x3E, 0x07, ...keepA(out(15)), 0xC9);          // the routine CALL_BANK and GOTO_BANK are sent to
  blob.push(...new Array(VIDEO_AT - SERVICES_AT - blob.length).fill(0), ...videoRoutine(VIDEO_AT));
  const mode = (m) => ({ enter: `{POKE} ${MODE_AT},${m}: {RANDOMIZE} {USR} ${VIDEO_AT}` });
  const results = { enter: `{CLS} : {FOR} i=0 {TO} ${count - 1}: {PRINT} {PEEK} (${DATA_AT}+i);" ";: {NEXT} i: {PRINT} {PEEK} ${out(15)}` };
  return [...loadSteps(blob), mode(1), { enter: `{RANDOMIZE} {USR} ${SERVICES_AT}` }, results, mode(0), { ...results }];
}
// Two things stock cannot do here, so there is no case for them (a reset proves nothing in a comparison):
//  - XFER_BYTES: the list lacks its CALL at $6743 to $651E, so after the move it calls into the second screen.
//    (The list also lacks three CALLs in BANK_ENABLE at $64A8, $650E and $6516, which by the disassembly only
//    run with expansion banks.) Found by a byte scan of the stock EXROM; the reset was seen in this simulator.
//  - a RAM service through the dispatcher: the service table still holds the low address.
const SERVICE_CASES = [
  ['status', [
    0x06, 0xFF, ...call(up(0x6405)), ...keepBC(out(0)),                       // GET_STATUS home, EXROM
    0x06, 0xFE, ...call(up(0x6405)), ...keepBC(out(2)),
    ...ld16(0x21, 0x4000), ...call(up(0x645E)), ...keepA(out(4)),             // GET_NUMBER
    0x06, 0xFE, ...ld16(0x21, 0x0038), ...call(up(0x6316)), ...keepHL(out(5)),  // GET_WORD
    ...ld16(0x01, 0xFF00), ...call(up(0x6499)),                               // BANK_ENABLE all HOME
  ], 7, '0 0 0 255 255 245 243 0'],
  ['call-bank', [...push(CALLED_AT), ...push(0xFF00), ...push(0), ...push(0), ...call(up(0x65D0))], 1, '0 7'],
  ['goto-bank', [...push(CALLED_AT), ...push(0xFF00), ...call(up(0x6572))], 1, '0 7'],
  ['dispatch-cls', [...service(34), 0x3E, 1, ...keepA(out(0))], 1, '1 0'],        // a HOME service
  ['dispatch-beeper', [...service(26, [...ld16(0x21, 0x0300), ...ld16(0x11, 0x0060)]), 0x3E, 1, ...keepA(out(0))], 1, '1 0'],
].map(([name, code, count, expected]) => ({
  id: `video-services-${name}`, covers: ['USR'], kinds: ['N'], steps: services(code, count),
  witness: { report: /^0 OK, 0:\d+$/, screen: new RegExp(`^${expected}$`, 'm') },
}));

export default [
  ...SERVICE_CASES,
  ...MODES.map(([name, mode]) => ({
    id: `video-${name}`, covers: ['USR', 'POKE', 'IN'], kinds: ['N', 'C'],
    steps: [...load, ...SETUP, to(mode), show, ...USE],
    witness: WORKS,
  })),
  ...MODES.map(([name, mode]) => ({
    id: `video-back-from-${name}`, covers: ['USR'], kinds: ['N'],
    steps: [...load, ...SETUP, to(mode), { enter: '{RUN}' }, to(0), show, ...USE],
    witness: WORKS,
  })),
  {
    id: 'video-mode-to-mode', covers: ['USR'], kinds: ['N', 'C'],
    steps: [...load, ...SETUP, to(1), to(6), show, to(2), { enter: '{POKE} 24576,170: {POKE} 31487,85: {PRINT} {PEEK} 24576' },
      to(1), { enter: '{PRINT} {PEEK} 24576;" ";{PEEK} 31487' }, to(0), show, ...USE],
    witness: WORKS,
  },
  {
    id: 'video-zero-when-zero', covers: ['USR'], kinds: ['B'],
    steps: [...load, ...SETUP, to(0), show, ...USE], witness: WORKS,
  },
  {
    id: 'video-twice', covers: ['USR'], kinds: ['B'],
    steps: [...load, ...SETUP, to(1), to(0), to(6), to(0), show, ...USE], witness: WORKS,
  },
  {
    id: 'video-from-program', covers: ['USR'], kinds: ['N'],
    steps: [...load, ...SETUP, { enter: `200 ${change(6)}: {GO SUB} 100: {PRINT} s$: ${change(0)}: {PRINT} s$` },
      { enter: '{RUN}' }, { enter: '{CLS} : {GO TO} 200' }, show],
    witness: { report: /^0 OK, 0:1$/, screen: /^keeps!!\nkeeps!!$[\s\S]*^0 0$/m },
  },
  {
    id: 'video-sound-and-lines', covers: ['BEEP', 'PLOT', 'DRAW', 'CLS'], kinds: ['N'],
    steps: [...load, to(6), { enter: '{CLS} : {PLOT} 10,20: {DRAW} 200,100: {BEEP} .1,5: {PRINT} "text"' }, { enter: '10 {REM} new line in this mode' },
      { enter: '{LIST}' }],
    witness: { screen: /new line in this mode/ },
  },
  {
    // The second display file needs more room than is left below RAMTOP.
    // It returns without a report and changes nothing, whatever the manual's "Error 4" suggests.
    id: 'video-out-of-memory', covers: ['USR', 'CLEAR'], kinds: ['E'],
    steps: [...load, { enter: '{CLEAR} 30000' }, to(1), show],
    witness: { report: /^0 OK, 0:1$/, screen: /^0 0$/m },
  },
];
