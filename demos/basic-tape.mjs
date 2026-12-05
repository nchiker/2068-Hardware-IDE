#!/usr/bin/env node
// A BASIC program plus machine code as one tape that runs itself.   node demos/basic-tape.mjs
// writes demos/basic-move.tap (needs sjasmplus). Tests import it to make other programs around the same code.
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toTap } from '../tools/make-tape.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ORG = 32768;
// Only the keywords these programs use. Longer names first, where one begins another.
const TOKENS = [['INKEY$', 0xA6], ['BORDER', 0xE7], ['DIM', 0xE9], ['RANDOMIZE', 0xF9], ['CONTINUE', 0xE8], ['ON ERR', 0x7B], ['RESET', 0x7F], ['CLEAR', 0xFD],
  ['GO TO', 0xEC], ['PRINT', 0xF5], ['PAUSE', 0xF2], ['PEEK', 0xBE], ['POKE', 0xF4], ['STOP', 0xE2], ['THEN', 0xCB],
  ['LOAD', 0xEF], ['CODE', 0xAF], ['MOVE', 0xD1], ['FORMAT', 0xD0], ['ERASE', 0xD2], ['CAT', 0xCF], ['NEXT', 0xF3], ['USR', 0xC0], ['FOR', 0xEB], ['CLS', 0xFB],
  ['SCREEN$', 0xAA], ['SAVE', 0xF8], ['CIRCLE', 0xD8], ['PAPER', 0xDA], ['POINT', 0xA9], ['PLOT', 0xF6], ['DRAW', 0xFC],
  ['STEP', 0xCD], ['REM', 0xEA], ['LET', 0xF1], ['VAL', 0xB0], ['OUT', 0xDF], ['IF', 0xFA], ['TO', 0xCC],
  ['OVER', 0xDE], ['INK', 0xD9], ['AT', 0xAC], ['CLOSE #', 0xD4], ['OPEN #', 0xD3], ['INPUT', 0xEE], ['OR', 0xC5]];

// The stored form of one line's text: keywords become tokens, and each number is followed by its binary form.
// Whole numbers up to 65535 only.
export function tokenize(text) {
  const out = [];
  for (let i = 0, quoted = false; i < text.length;) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    // A "*" command at the start of a statement: its name, and the space that ends it, are stored as typed.
    const atStart = !out.length || out.at(-1) === 0x3A || out.at(-1) === 0xCB;
    const command = !quoted && atStart && /^\*[A-Za-z]+ ?/.exec(text.slice(i))?.[0];
    if (command) { out.push(...Buffer.from(command)); i += command.length; continue; }
    if (!quoted && c !== '"') {
      if (c === ' ') { i++; continue; }
      const token = TOKENS.find(([name]) => text.startsWith(name, i));
      if (token) { out.push(token[1]); i += token[0].length; continue; }
      const digits = /^\d+/.exec(text.slice(i))?.[0];
      if (digits) {
        const n = Number(digits);
        // A larger number needs the ROM's other number format. Refuse, rather than store a different value.
        if (n > 65535) throw new Error(`the tape builder cannot store ${digits}: write it as a sum or product`);
        out.push(...Buffer.from(digits), 0x0E, 0, 0, n & 255, n >> 8, 0);
        i += digits.length;
        continue;
      }
    }
    out.push(text.charCodeAt(i));
    i++;
  }
  return out;
}

// lines: [[number, text], ...]
export function basicTape(name, lines, code) {
  const basic = lines.flatMap(([no, text]) => {
    const body = [...tokenize(text), 0x0D];
    return [no >> 8, no & 255, body.length & 255, body.length >> 8, ...body];
  });
  const block = (flag, data) => { const b = [flag, ...data]; return Uint8Array.from([...b, b.reduce((a, v) => a ^ v, 0)]); };
  const header = (type, title, length, p1, p2) =>
    block(0x00, [type, ...Buffer.from(title.padEnd(10).slice(0, 10)), length & 255, length >> 8, p1 & 255, p1 >> 8, p2 & 255, p2 >> 8]);
  const program = [header(0, name, basic.length, lines[0][0], basic.length), block(0xFF, basic)];
  if (code === null) return toTap(program);                  // BASIC alone
  return toTap([...program, header(3, 'code', code.length, ORG, 32768), block(0xFF, [...code])]);
}

// For the "*" commands: BASIC alone, with no setup lines at all. The last lines time 60 screen copies with the
// ROM's frame counter (60 a second).
export const SCREENS_DEMO = [
  [10, 'CLS: PRINT : PRINT : PRINT "PICTURE ONE": *PUT 0'],
  [20, 'CLS: PRINT : PRINT : PRINT "PICTURE TWO": *PUT 1'],
  [30, 'LET a=0: LET b=1: FOR i=1 TO 3: PAUSE 60: *GET a: PAUSE 60: *GET a+b: NEXT i'],
  [40, 'LET t=PEEK 23672+256*PEEK 23673: FOR i=1 TO 60: *GET 0: NEXT i'],
  [50, 'LET u=PEEK 23672+256*PEEK 23673: PRINT "60 SCREENS FROM ADDED MEMORY": PRINT "IN ";(u-t)/60;" SECONDS": STOP']];

// The SCLD 2 from BASIC: ordinary PRINT, colours, CIRCLE, DRAW and POKE in the new screens, then the palette
// changing under what is already drawn, and BASIC reading the screen back. It times 5 CLS and full lines of text
// in mode 2 with the ROM's frame counter, and ends in mode 2 so the result can be seen.
export const VIDEO_DEMO = [
  [10, 'CLS: PRINT : PRINT "SCLD 2 FROM BASIC": PAUSE 90'],
  [20, '*MODE 2: PRINT "THIS IS MODE 2": FOR i=0 TO 7: PRINT PAPER i;"    ";: NEXT i'],
  [30, 'CIRCLE 128,70,50: PLOT 20,20: DRAW 216,100: FOR i=0 TO 255: POKE 18432+i,85: NEXT i: PAUSE 60'],
  [40, 'FOR r=0 TO 255 STEP 5: *PALETTE 0,r,0,255-r: PAUSE 2: NEXT r: PAUSE 60: *PALETTE 0,0,0,0'],
  [50, '*MODE 1: PRINT "THIS IS MODE 1": CIRCLE 128,80,60: PAUSE 90'],
  // Step D2: 64 columns and 48 lines of text from BASIC.
  [51, '*MODE 5: PRINT "MODE 5: 64 COLUMNS, 48 LINES": FOR i=1 TO 300: PRINT i;" ";: NEXT i: PRINT AT 44,40;"PRINT AT 44,40": PAUSE 120'],
  // Step D3: PLOT, DRAW and CIRCLE on the whole 512 x 384 picture; POINT reads it.
  [52, '*MODE 5: PLOT 0,0: DRAW 511,367: PLOT 511,0: DRAW -511,367: FOR r=20 TO 140 STEP 20: CIRCLE INK 8+r/20;256,184,r: NEXT r: PRINT AT 0,0;"PLOT, DRAW, CIRCLE ON 512 X 384": PRINT "POINT (0,0) IS ";POINT (0,0): PAUSE 150'],
  [53, '*MODE 3: FOR i=1 TO 6: PRINT INK i;"MODE 3: 64 COLUMNS, 24 LINES. ";: NEXT i: CIRCLE 256,80,70: PLOT 56,80: DRAW 400,0: PAUSE 120'],
  // Step D4: a window in mode 5; the circle and the main text stay out of it, and it scrolls by itself.
  [54, '*MODE 5: *WINDOW #4,40,10,20,12: FOR i=1 TO 16: PRINT #4;"WINDOW LINE ";i: NEXT i: CIRCLE 256,180,150: PRINT AT 15,45;"MAIN TEXT STAYS OUT": PAUSE 150: CLOSE #4'],
  // Step B: two inks in one character cell, OVER 1, no colour clash.
  [55, '*MODE 2: FOR i=1 TO 6: PRINT AT 4,i*4; INK i;"O"; AT 4,i*4; OVER 1; INK 7-i;"/": NEXT i: PRINT AT 8,0;"NO COLOUR CLASH": PAUSE 150'],
  // B2: a window in the QL's style, scrolling on its own beside the main screen.
  [57, '*MODE 2: *WINDOW #4,18,1,13,8: FOR i=1 TO 24: POKE 23692,255: PRINT #4; INK i-6*(i>6)-6*(i>12)-6*(i>18);"WINDOW LINE ";i: PRINT "MAIN ";i: NEXT i: PAUSE 150: CLOSE #4'],
  // Step C1: INK and PAPER 0-255, and CIRCLE through letters with no colour clash.
  [58, '*MODE 2: FOR i=0 TO 255: PRINT INK i; PAPER 255-i;"#";: NEXT i: FOR r=8 TO 80 STEP 6: CIRCLE INK 16+r*2;128,88,r: NEXT r: PAUSE 150'],
  // Step C2: *box and *copy, from the bottom left as PLOT; POINT sees them.
  [59, '*MODE 2: INK 200: PAPER 100: CLS: CIRCLE 60,88,40: *BOX 110,60,40,40: *COPY 15,43,95,90,140,40: PRINT AT 0,0;"POINT ";POINT (130,80): PAUSE 150: INK 0: PAPER 7'],
  [60, '*MODE 2: LET t=PEEK 23672+256*PEEK 23673: FOR i=1 TO 5: CLS: FOR j=1 TO 20: PRINT "ABCDEFGHIJKLMNOPQRSTUVWXYZ012345";: NEXT j: NEXT i'],
  [70, 'LET u=PEEK 23672+256*PEEK 23673: CLS: PLOT 20,20: POKE 18432,85: PRINT "PEEK READS BACK ";PEEK 18432: PRINT "POINT READS BACK ";POINT (20,20)'],
  [80, 'PRINT "5 SCREENS OF TEXT": PRINT "IN ";(u-t)/60;" SECONDS": STOP']];

// Files on c: (step E3): stock SAVE and LOAD with a name that starts "c:", then *CAT and *ERASE. A SAVE to c: does not ask "Start tape" and
// does not wait a second (the door goes on past stock's message and wait). Draws, saves one byte of code and the screen, clears it, loads the code back (a 201 in memory), then the screen, lists the files, erases them and lists again.
export const FILES_DEMO = [
  [10, 'CLS: PRINT "FILES ON C:": PRINT : PRINT "SAVE AND LOAD WITH A NAME ON C:": PAUSE 150'],
  [20, 'CLS: FOR i=0 TO 15: PRINT AT i,i;INK 1+i-6*(i>5)-6*(i>11);"FILE DEMO ";i: NEXT i: CIRCLE 160,100,50: PAUSE 60'],
  [30, 'POKE 40000,201: SAVE "c:ret" CODE 40000,1: SAVE "c:demo" SCREEN$'],
  [40, 'CLS: PRINT AT 10,8;"SCREEN CLEARED": POKE 40000,0: PAUSE 90'],
  [50, 'LOAD "c:ret" CODE: LET p=PEEK 40000'],
  [60, 'LOAD "c:demo" SCREEN$: PRINT AT 21,0;"PEEK 40000 IS ";p: PAUSE 150'],
  [80, 'CLS: PRINT "FILES ON C:": CAT: PAUSE 150'],
  [82, 'CLS: PRINT "A LOG WITH OPEN #": OPEN #4,"c:log": FOR i=1 TO 3: PRINT #4;"LOG LINE ";i: NEXT i: CLOSE #4'],
  [84, 'OPEN #4,"c:log": FOR i=1 TO 3: INPUT #4;a$: PRINT "READ BACK: ";a$: NEXT i: CLOSE #4: PAUSE 120'],
  [86, 'MOVE "c:log" TO "c:log2": PRINT "MOVE MADE LOG2.TAP": MOVE "c:log2" TO #2: PAUSE 150'],
  [87, 'CLS: PRINT "THE RAM DISK M:": FORMAT "m:";64: MOVE "c:log" TO "m:log": MOVE "c:log2" TO "m:log2": CAT "m:": PAUSE 150'],
  [88, 'ERASE "m:log2": PRINT "M: AFTER ERASE": CAT "m:": MOVE "m:log" TO #2: FORMAT "m:";0: PAUSE 150'],
  [90, 'ERASE "c:demo": ERASE "c:ret": ERASE "c:log": ERASE "c:log2": CLS: PRINT "FILES ON C: (ERASED)": CAT'],
  [100, 'PRINT : PRINT "FILES ARE KEPT AS TAPES": STOP']];

// Motion (step F): a game screen from BASIC that does not flicker. Mode 2, two pictures, a camera that sways the ground, four sprites (the ship,
// three mines) and the touches. Q A O P move the ship, SPACE leaves. The ship touching a mine scores (the border changes); touching the wall ends
// it. The gauge in the top left is drawn each frame on the picture that is not shown, then *FLIP shows it: no frame is ever half drawn. The score is
// in the lower screen, which the camera does not move. A * statement costs 1 to 4 ms in BASIC (step G; more numbers, more time), but the stock BASIC around them (IF, LET on arrays, PLOT, DRAW) is most of a pass: it goes round about 4 times a second.
export const MOTION_DEMO = [
  [10, 'CLEAR 59999: *MODE 2: PAPER 0: INK 7: CLS : BORDER 0: DIM a(3): DIM b(3): DIM e(3): DIM f(3)'],
  [20, 'INK 6: *BOX 20,20,16,8: INK 2: *BOX 24,28,8,6: *SHAPE 0,20,20'],
  [30, 'INK 2: *BOX 52,20,16,16: INK 7: *BOX 56,24,8,8: *SHAPE 1,52,20'],
  [40, '*DRAW 1: PAPER 0: CLS : *DRAW 0: PAPER 0: CLS '],
  [50, 'LET c=4: FOR i=0 TO 15: INK c: *BOX i*16,0,16,8: LET c=9-c: NEXT i'],
  [60, '*DRAW 1: *COPY 0,0,128,8,0,0,0: *COPY 128,0,128,8,128,0,0: *DRAW 0'],
  [70, '*TOUCH 60000,0: LET x=100: LET y=60: LET s=0: LET w=0: LET v=2: LET n=1: LET g=0'],
  [80, 'FOR m=1 TO 3: LET a(m)=40*m+20: LET b(m)=20+25*m: LET e(m)=2+m-2*(m>1): LET f(m)=3-m+2*(m>2): *SPRITE m,a(m),b(m),1: NEXT m'],
  [90, '*SPRITE 0,x,y,0: PRINT #1;AT 0,0;"SCORE 0 (Q A O P, SPACE)"'],
  [110, 'LET k$=INKEY$: IF k$="q" THEN LET y=y+3'],
  [120, 'IF k$="a" THEN LET y=y-3'],
  [130, 'IF k$="o" THEN LET x=x-3'],
  [140, 'IF k$="p" THEN LET x=x+3'],
  [150, 'IF k$=" " THEN GO TO 900'],
  [160, 'IF x<0 THEN LET x=0'],
  [170, 'IF x>240 THEN LET x=240'],
  [180, 'IF y>130 THEN LET y=130'],
  [190, '*SPRITE 0,x,y'],
  [200, 'LET a(n)=a(n)+e(n): IF a(n)<0 OR a(n)>240 THEN LET e(n)=-e(n)'],
  [210, 'LET b(n)=b(n)+f(n): IF b(n)<24 OR b(n)>130 THEN LET f(n)=-f(n)'],
  [220, '*SPRITE n,a(n),b(n): LET n=n+1: IF n>3 THEN LET n=1'],
  [230, 'LET w=w+v: IF w>47 OR w<1 THEN LET v=-v'],
  [240, 'INK 0: *BOX 0,146,120,30: INK 1: *BOX w,148,60,26: INK 6: *BOX w+3,151,s*5+1,8: INK 5: PLOT w+30,154: DRAW 20-s*3,18'],
  [250, '*CAMERA w,0: *FLIP'],
  [260, '*TOUCH 60000: LET t=PEEK 60000'],
  [270, 'IF t>1 THEN GO TO 800'],
  [280, 'IF t=1 THEN GO TO 700'],
  [290, 'GO TO 110'],
  [700, 'LET s=s+1: IF s>9 THEN LET s=9'],
  [710, 'BORDER 1+s-5*(s>5): PRINT #1;AT 0,0;"SCORE ";s;" (Q A O P, SPACE)"'],
  [720, 'FOR m=1 TO 3: IF PEEK (60000+m)=1 THEN LET a(m)=240-a(m): LET b(m)=30+100*(a(m)>120)'],
  [730, 'NEXT m: GO TO 110'],
  [800, 'PRINT #1;AT 0,0;"CRASHED INTO THE WALL. SCORE ";s: PAUSE 100'],
  [900, 'BORDER 0: *CAMERA 0,0: STOP ']];

export function assemble() {
  // Built in a folder of its own, so that two tests doing this at the same time do not share the .bin file.
  const work = mkdtempSync(join(tmpdir(), 'hwlab-move-'));
  try {
    execFileSync('sjasmplus', ['--nologo', '--msg=war', `--inc=${HERE}`, HERE + 'basic-move.asm'], { cwd: work, stdio: 'inherit' });
    return readFileSync(join(work, 'basic-move.bin'));
  } finally { rmSync(work, { recursive: true, force: true }); }
}

export const START = [10, 'CLEAR 32767: LOAD ""CODE'];
// The handler every program using the command needs. It must be switched on with ON ERR GO TO 900, and the
// program must say ON ERR RESET before it stops: the ROM treats STOP as something to trap too.
export const HANDLER = [
  [900, 'IF USR 32768=1 THEN ON ERR CONTINUE'],
  [910, 'ON ERR RESET: PRINT "ERROR ";PEEK 23739;" IN LINE ";PEEK 23736+256*PEEK 23737: STOP'],
];
const DEMO = [START,
  [20, 'ON ERR GO TO 900'],
  [30, 'CLS: PRINT "PICTURE ONE": MOVE "PUT",0'],
  [40, 'CLS: PRINT "PICTURE TWO": MOVE "PUT",1'],
  [50, 'LET a=0: LET b=1'],
  [60, 'FOR i=1 TO 3'],
  [70, 'PAUSE 60: MOVE "GET",a: PAUSE 60: MOVE "GET",a+b'],
  [80, 'NEXT i'],
  [90, 'PRINT "BOTH CAME FROM ADDED MEMORY": ON ERR RESET: STOP'],
  ...HANDLER];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = assemble();
  writeFileSync(HERE + 'basic-move.tap', basicTape('basic-move', DEMO, code));
  console.log(`basic-move: ${code.length} bytes of code, ${DEMO.length} BASIC lines; demos/basic-move.tap`);
  writeFileSync(HERE + 'commands-screens.tap', basicTape('screens', SCREENS_DEMO, null));
  console.log(`commands-screens: ${SCREENS_DEMO.length} BASIC lines, no code; demos/commands-screens.tap`);
  writeFileSync(HERE + 'commands-video.tap', basicTape('video', VIDEO_DEMO, null));
  console.log(`commands-video: ${VIDEO_DEMO.length} BASIC lines, no code; demos/commands-video.tap`);
  writeFileSync(HERE + 'commands-files.tap', basicTape('files', FILES_DEMO, null));
  console.log(`commands-files: ${FILES_DEMO.length} BASIC lines, no code; demos/commands-files.tap`);
  writeFileSync(HERE + 'commands-motion.tap', basicTape('motion', MOTION_DEMO, null));
  console.log(`commands-motion: ${MOTION_DEMO.length} BASIC lines, no code; demos/commands-motion.tap`);
}
