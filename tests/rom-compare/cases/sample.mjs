// Sample cases: one of each shape the rig supports without channels.mjs. See the notes at the top of ../api.mjs.
"use strict";

export default [
  {
    id: 'sample-sum', covers: ['PRINT', 'SQR', 'PI'], kinds: ['N'],
    steps: [{ enter: '{PRINT} {SQR} 2;" ";{PI}*3' }],
    witness: { report: /^0 OK, 0:1$/, screen: /^1\.4142136 9\.424778$/m },
  },
  {
    id: 'sample-divide-by-zero', covers: ['PRINT'], kinds: ['E'],
    steps: [{ enter: '{PRINT} 1/0' }],
    witness: { report: /^6 Number too big, 0:1$/ },
  },
  {
    id: 'sample-syntax-reject', covers: ['PRINT'], kinds: ['S'],
    steps: [{ enter: '{PRINT} 1)' }],
    witness: { report: /^PRINT +1\?\)/ },
  },
  {
    id: 'sample-program', covers: ['FOR', 'TO', 'NEXT', 'DIM', 'LET', 'RUN', 'LIST', 'CLS'], kinds: ['N'],
    steps: [
      { enter: '10 {DIM} a(5): {LET} s$="x"' },
      { enter: '20 {FOR} i=1 {TO} 5: {LET} a(i)=i*i/3: {NEXT} i' },
      { enter: '30 {PRINT} a(5)' },
      { enter: '{RUN}' },
      { enter: '{CLS} : {LIST}' },
    ],
    witness: { screen: /30 PRINT +a\(5\)/ },
  },
  {
    id: 'sample-delete-lines', covers: ['REM', 'DELETE', 'LIST'], kinds: ['N'],
    steps: [{ enter: '10 {REM} one' }, { enter: '20 {REM} two' }, { enter: '{DELETE} 10,10' }, { enter: '{LIST}' }],
    witness: { screen: /^ +20 REM +two$/m },
  },
  {
    id: 'sample-pause', covers: ['PAUSE'], kinds: ['N'],
    steps: [{ enter: '{PAUSE} 90', timed: true }],
    witness: { report: /^0 OK, 0:1$/ },
  },
  {
    id: 'sample-beep', covers: ['BEEP'], kinds: ['N', 'C'],
    steps: [{ enter: '{BEEP} .2,0: {BEEP} .1,12' }],
    witness: { report: /^0 OK, 0:2$/ },
  },
  {
    id: 'sample-sound-border', covers: ['SOUND', 'BORDER', 'OUT'], kinds: ['N', 'C'],
    steps: [{ enter: '{SOUND} 7,62;0,200;8,15: {BORDER} 4: {OUT} 95,9' }],
    witness: { report: /^0 OK, 0:3$/ },
  },
  {
    id: 'sample-graphics', covers: ['PLOT', 'DRAW', 'CIRCLE', 'INK', 'PAPER'], kinds: ['N', 'C'],
    steps: [{ enter: '{INK} 2: {PAPER} 6: {CLS} : {PLOT} 10,10: {DRAW} 50,40: {CIRCLE} 128,88,30' }],
    witness: { report: /^0 OK, 0:6$/ },
  },
  {
    id: 'sample-udg', covers: ['CLEAR', 'POKE', 'USR', 'PRINT', 'PEEK'], kinds: ['N'],
    steps: [{ enter: '{CLEAR} 60000: {POKE} 60001,77: {POKE} {USR} "a",255' }, { enter: '{PRINT} {PEEK} 60001;"{$90}"' }],
    witness: { report: /^0 OK, 0:1$/, screen: /^77/m },
  },
  {
    id: 'sample-input', covers: ['INPUT', 'PRINT'], kinds: ['N'],
    steps: [{ enter: '10 {INPUT} n: {PRINT} n*2' }, { enter: '{RUN}' }, { enter: '21' }],
    witness: { screen: /^42$/m },
  },
  {
    id: 'sample-dirty-boot', covers: ['PRINT', 'PEEK'], kinds: ['N'], bootRam: 'dirty',
    steps: [{ enter: '{PRINT} {PEEK} 23730+256*{PEEK} 23731' }],
    witness: { report: /^0 OK, 0:1$/, screen: /^65367$/m },
  },
  {
    id: 'sample-break', covers: ['GO TO'], kinds: ['E'],
    steps: [{ enter: '10 {GO TO} 10' }, { type: '{RUN}' }, { keys: [['ENTER']] }, { frames: 30 }, { brk: true }, { check: true }],
    witness: { report: /BREAK/ },
  },
];
