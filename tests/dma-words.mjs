// *dma typed with real keys (docs/STEP_M_PLAN.md 7.2; the letters of the reports: docs/STEP_M_MID_REVIEW.md). The
// owner's own lines come first. Screens are saved in out/dma/.      node tests/dma-words.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, text, run } from './commands-lib.mjs';
import { save } from './motion-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const lab = (slots = {}) => machine(rom, { memory: 'plus-128k', video: 'scld2', ...slots });
const added = (m) => m.added.memory.ram;
const B = /B Integer out of range/, J = /J Invalid I\/O device/, OK = /0 OK/;
const sameBytes = (a, b) => Buffer.from(a).equals(Buffer.from(b));

{ // the owner's lines, one after another on one machine
  const m = lab();
  const first = enter(m, '{PRINT} "KEPT": *dma 255,16384,0,0,6912', 100);
  check('PRINT "KEPT": *dma 255,16384,0,0,6912 saves the screen in bank 0', OK.test(first) && first.includes('KEPT') && added(m).subarray(0, 6144).some(Boolean), first);
  const back = enter(m, '*dma 0,0,255,16384,6912', 100);
  save(m, 'dma', 'typed-1-kept-is-back');
  check('*dma 0,0,255,16384,6912: the screen starts clear, KEPT comes back', OK.test(back) && back.includes('KEPT'), back);
  const solid = enter(m, '*dma 254,255,255,16384,2048', 100);
  save(m, 'dma', 'typed-2-top-third-solid');
  check('*dma 254,255,255,16384,2048: the top third turns solid', OK.test(solid) && m.memory.ram.subarray(0x4000, 0x4800).every((v) => v === 255) && m.memory.ram.subarray(0x4800, 0x5000).every((v) => v === 0), solid);
  const bank = added(m).slice(0, 8192);
  const long = enter(m, '*dma 254,0,0,0,100000', 100);
  save(m, 'dma', 'typed-3-length-too-big');
  check('*dma 254,0,0,0,100000: B, and nothing moved', B.test(long) && sameBytes(bank, added(m).subarray(0, 8192)), long);
  const low = enter(m, '*dma 255,0,0,0,1', 100);
  check('*dma 255,0,0,0,1: B', B.test(low) && sameBytes(bank, added(m).subarray(0, 8192)), low);
}

{ // numbers, reports
  const m = lab();
  const bad = [];
  for (const [line, want] of [
    ['*dma 255,0,0,0,0', B], ['*dma 255,16383,0,0,1', B], ['*dma 255,65535,0,0,2', B], ['*dma 224,0,0,0,1', B], ['*dma 253,0,0,0,1', B], ['*dma 320,0,0,0,1', B],
    ['*dma 0,0,512,0,1', B], ['*dma 0,0,254,0,1', B], ['*dma 254,256,0,0,1', B], ['*dma -1,0,0,0,1', B], ['*dma 0,65536,0,0,1', B], ['*dma 0,0,0,0,65536', B], ['*dma 0,0,0,0,-1', B],
    ['*dma 254,0,15,8191,2', B], ['*dma 254,0,319,8191,2', B],
    ['*dma 254,0,15,8192,0', J], ['*dma 254,0,16,0,1', J], ['*dma 223,0,0,0,1', J], ['*dma 0,0,319,8192,1', J],
    ['*dma 255,65535,0,0,1', OK], ['*dma 254,0,15,8191,1', OK], ['*dma 0,0,319,8191,1', OK], ['*dma 0,0,0,0,0', OK],
  ]) {
    const screen = enter(m, line, 60);
    if (!want.test(screen)) bad.push(`${line} -> ${screen}`);
  }
  check('bank codes, addresses and lengths: B out of range or past the end, J memory that is not fitted, else done', bad.length === 0, bad.join(' | '));
  enter(m, '*dma 254,7,0,8190,4', 60);
  check('an address counts on into the following banks', [...added(m).subarray(8189, 8195)].join() === '0,7,7,7,7,0', `${added(m).subarray(8189, 8195)}`);
  enter(m, '*dma 254,9,280,0,100', 60);
  check('bank 280 is the start of picture 1', m.added.video.ram[196608] === 9 && m.added.video.ram[196707] === 9 && m.added.video.ram[196708] === 0);
  const full = enter(m, '*dma 254,3,1,0,65535', 100);
  check('the longest length, 65535', OK.test(full) && added(m)[8192] === 3 && added(m)[8192 + 65534] === 3 && added(m)[8192 + 65535] === 0, full);
}
{
  const bare = lab({ memory: 'stock-48k' });
  check('without added memory: J', J.test(enter(bare, '*dma 254,0,0,0,1', 80)));
  const plain = lab({ video: 'scld' });
  check('without the SCLD 2, a video bank: J', J.test(enter(plain, '*dma 254,0,256,0,1', 80)));
}
{ // in a program: expressions, capitals, the chosen register put back
  const m = lab();
  enter(m, '10 {LET} b=1: {LET} a=100: *dma 254,40+2,b,a*2,b+9', 40);
  enter(m, '20 {OUT} 39,5: *dma 254,1,0,0,5: {PRINT} "REG "; {IN} 39: {STOP}', 40);
  const listed = enter(m, '{LIST}', 80);
  check('stored and listed in capitals', listed.replaceAll(' | ', ' ').includes('*DMA 254,40+2,b,a*2,b+9'), listed);   // the line wraps
  const ran = enter(m, '{RUN}', 150);
  const bytes = added(m).subarray(8192 + 200, 8192 + 211);
  check('expressions as numbers, in a program line', /STOP statement, 20:/.test(ran) && [...bytes].join() === '42,42,42,42,42,42,42,42,42,42,0', `${bytes} ${ran}`);
  check('register $27 is as the program left it', ran.includes('REG 5'), ran);
}
for (const line of ['*dma', '*dma 1,2,3,4', '*dma 1,2,3,4,5,6', '*dma "a",1,2,3,4']) {
  const m = lab();
  const screen = enter(m, `10 ${line}`);
  check(`refused when typed: ${line}`, screen.includes('?'), screen);
}
{ // mode 2: the picture to added memory and back
  const m = lab();
  enter(m, '10 *mode 2: *box 20,20,100,60: *dma 256,0,0,0,49152: {CLS}: {PAUSE} 120', 40);
  enter(m, '20 *dma 0,0,256,0,49152: {PAUSE} 0', 40);
  enter(m, '{RUN}', 90);
  const picture = () => m.added.video.ram.subarray(0, 49152);
  const kept = added(m).slice(0, 49152);
  const cleared = picture().slice();
  save(m, 'dma', 'mode2-1-cleared');
  run(m, 150);
  save(m, 'dma', 'mode2-2-back');
  const ink = kept.filter((v) => v === 0).length;
  check('mode 2: *box, *dma 256,0,0,0,49152 keeps the picture and CLS clears it', ink >= 6000 && !sameBytes(cleared, kept), `${ink}`);
  check('*dma 0,0,256,0,49152 brings it back', sameBytes(picture(), kept), text(m));
}
done();
