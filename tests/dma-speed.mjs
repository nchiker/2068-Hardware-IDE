// Speed of the DMA (docs/STEP_M_PLAN.md 7.4; numbers in docs/DMA.md): frames by the program's own counter at 1x and
// 8x. A measurement of the SIMULATOR's invented times: it fails only if a program does not finish or a copy is wrong.
// Nothing here was measured on a real board or a Pi 400. Needs sjasmplus.      node tests/dma-speed.mjs
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { DMA, DMA_COMMAND, DMA_STATUS, PLACE } from '../core/dma.js';
import { callCode, checker } from './lib.mjs';
import { machine, enter, run, text } from './commands-lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const DEMOS = fileURLToPath(new URL('../demos/', import.meta.url));
const FRAME_MS = 1000 / 60.1145;
const lab = (speed, mode = 0) => {
  const m = machine(rom, { memory: 'plus-512k', video: 'scld2', speed }, false);
  if (mode) enter(m, `*mode ${mode}`, 120);
  return m;
};
const pattern = (i) => (i * 31 + (i >> 8)) & 255;
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

// A program that runs `body` n times (at $E000, above the slots it pages) and leaves the frames it took at $F800.
function program(n, body, data = '') {
  const work = mkdtempSync(join(tmpdir(), 'dma-speed-'));
  try {
    writeFileSync(join(work, 'p.asm'), `        org $E000
        ei
        halt
        ld hl,($5C78)
        ld (start),hl
        ld hl,${n}
again:  push hl
${body}
        pop hl
        dec hl
        ld a,h
        or l
        jr nz,again
        ld hl,($5C78)
        ld de,(start)
        or a
        sbc hl,de
        ld ($F800),hl
        ret
start:  dw 0
${data}
        include "dma.inc"
`);
    execFileSync('sjasmplus', ['--nologo', '--msg=war', `--inc=${DEMOS}`, '--raw=p.bin', 'p.asm'], { cwd: work, stdio: 'inherit' });
    return { org: 0xE000, bytes: new Uint8Array(readFileSync(join(work, 'p.bin'))) };
  } finally { rmSync(work, { recursive: true, force: true }); }
}
// Milliseconds for one of n.
function time(m, n, body, data) {
  callCode(m, program(n, body, data), 6000);
  return (m.memory.ram[0xF800] | (m.memory.ram[0xF801] << 8)) * FRAME_MS / n;
}
const block = (from, source, to, target, length) => `block:  db ${from},${source & 255},${(source >> 8) & 255},${source >> 16},${to},${target & 255},${(target >> 8) & 255},${target >> 16},${length & 255},${(length >> 8) & 255},${length >> 16},0`;
const DMA_BODY = '        ld hl,block\n        call dmarun';
const reg = (r, v) => `        ld a,${r}\n        out ($27),a\n        ld a,${v}\n        out ($2F),a`;

const rows = [];
const row = (name, one, eight) => rows.push([name, one, eight]);
const times = { 1: {}, 8: {} };
for (const speed of [1, 8]) {
  const t = times[speed];
  { // 6,912 bytes: added memory to the screen
    const m = lab(speed), added = m.added.memory.ram;
    for (let i = 0; i < 6912; i++) added[i] = pattern(i);
    // LDIR through slot 4 (added bank 0 at $8000).
    t.screenLdir = time(m, 60, `${reg('$14', 0)}\n        ld hl,$8000\n        ld de,$4000\n        ld bc,6912\n        ldir\n${reg('$14', 255)}`);
    check(`${speed}x: LDIR of 6,912 bytes is right`, same(m.memory.ram.subarray(0x4000, 0x5B00), added.subarray(0, 6912)));
    m.memory.ram.fill(0, 0x4000, 0x5B00);
    t.screenDma = time(m, 600, DMA_BODY, block(PLACE.added, 0, PLACE.stock, 0x4000, 6912));
    check(`${speed}x: the DMA's 6,912 bytes are right`, same(m.memory.ram.subarray(0x4000, 0x5B00), added.subarray(0, 6912)));
  }
  { // 49,152 bytes: added memory to the picture (mode 2)
    const m = lab(speed, 2), added = m.added.memory.ram, video = m.added.video.ram;
    for (let i = 0; i < 49152; i++) added[i] = pattern(i);
    // LDIR 8K at a time: added bank n in slot 4, video bank n through the window in slot 5.
    t.pictureLdir = time(m, 10, `        ld b,6
        ld c,0
bank:   push bc
        ld a,$14
        out ($27),a
        ld a,c
        out ($2F),a
        ld a,$15
        out ($27),a
        ld a,c
        add a,$E0
        out ($2F),a
        ld hl,$8000
        ld de,$A000
        ld bc,8192
        ldir
        pop bc
        inc c
        djnz bank
${reg('$14', 255)}
${reg('$15', 255)}`);
    check(`${speed}x: LDIR of 49,152 bytes is right`, same(video.subarray(0, 49152), added.subarray(0, 49152)));
    video.fill(0, 0, 49152);
    t.pictureDma = time(m, 100, DMA_BODY, block(PLACE.added, 0, PLACE.video, 0, 49152));
    check(`${speed}x: the DMA's 49,152 bytes are right`, same(video.subarray(0, 49152), added.subarray(0, 49152)));
  }
  { // 192K: picture 0 to picture 1 in mode 6, the engine's *copy against the DMA
    const m = lab(speed, 6), video = m.added.video.ram;
    for (let i = 0; i < 196608; i++) video[i] = pattern(i);
    // The engine's copy command over the whole 512 x 384, taken from picture 0 into picture 1; wait until it is not busy.
    const params = [0, 0, 0, 0, 0, 2, 128, 1, 0, 0, 0, 0, 0, 0, 0x80, 0];
    const body = `${reg('$47', 1)}\n${reg('$50', 0)}\n        ld a,$51\n        out ($27),a\n        ld hl,params\n        ld bc,$102F\n        otir\n${reg('$52', 5)}\nbusy:   in a,($2F)\n        and 1\n        jr nz,busy\n${reg('$50', 14)}\n${reg('$51', 0)}\n${reg('$47', 0)}`;
    t.engine = time(m, 40, body, `params: db ${params.join(',')}`);
    check(`${speed}x: the engine's copy of a mode 6 picture is right`, same(video.subarray(196608, 393216), video.subarray(0, 196608)));
    video.fill(0, 196608, 393216);
    t.mode6 = time(m, 40, DMA_BODY, block(PLACE.video, 0, PLACE.video, 196608, 196608));
    check(`${speed}x: the DMA's 192K is right`, same(video.subarray(196608, 393216), video.subarray(0, 196608)));
  }
  { // from BASIC, timed by @frames
    const m = lab(speed), added = m.added.memory.ram;
    enter(m, '10 {PRINT} "KEPT": *put 0: {LET} f=@frames: {FOR} i=1 {TO} 120: *get 0: {NEXT} i: {LET} g=@frames-f', 40);
    enter(m, '20 {LET} f=@frames: {FOR} i=1 {TO} 120: *dma 0,0,255,16384,6912: {NEXT} i', 40);
    enter(m, '30 {PRINT} "T=";g;",";@frames-f;"."', 40);
    enter(m, '{RUN}', 0);
    for (let f = 0; f < 3000 && !/T=\d+,\d+\./.test(text(m)); f += 10) run(m, 10);
    const found = /T=(\d+),(\d+)\./.exec(text(m));
    check(`${speed}x: *get and *dma in a BASIC loop finish, the screen is the one kept`, found !== null && text(m).includes('KEPT') && added.subarray(0, 6144).some(Boolean), text(m));
    t.get = Number(found?.[1]) * FRAME_MS / 120;
    t.statement = Number(found?.[2]) * FRAME_MS / 120;
  }
}
row('6,912 bytes to the screen, `LDIR`', times[1].screenLdir, times[8].screenLdir);
row('6,912 bytes to the screen, DMA (machine code)', times[1].screenDma, times[8].screenDma);
row('49,152 bytes to the mode 2 picture, `LDIR` through the window', times[1].pictureLdir, times[8].pictureLdir);
row('49,152 bytes to the mode 2 picture, DMA', times[1].pictureDma, times[8].pictureDma);
row('mode 6 picture to picture, the engine\'s copy (`*copy`)', times[1].engine, times[8].engine);
row('mode 6 picture to picture, DMA (196,608 bytes)', times[1].mode6, times[8].mode6);
row('`*get n`, in a `FOR` loop', times[1].get, times[8].get);
row('`*dma 0,0,255,16384,6912`, in a `FOR` loop', times[1].statement, times[8].statement);

// The host's time for a 192K transfer: what a Pi 400 run can be compared with.
{
  const m = lab(1, 6);
  const ports = m.bus.devices.find((d) => d.name === 'hardware registers');
  const set = (r, v) => { ports.portWrite(SELECT_PORT, r, m.bus.ticks); ports.portWrite(DATA_PORT, v, m.bus.ticks); };
  const status = () => { ports.portWrite(SELECT_PORT, DMA.status, m.bus.ticks); return ports.portRead(DATA_PORT, m.bus.ticks); };
  set(DMA.index, 0);
  for (const b of [PLACE.video, 0, 0, 0, PLACE.video, 0, 0, 3, 0, 0, 3, 0]) set(DMA.data, b);
  const N = 50, start = process.hrtime.bigint();
  for (let i = 0; i < N; i++) do set(DMA.status, DMA_COMMAND.go); while (status() & DMA_STATUS.more);
  const host = Number(process.hrtime.bigint() - start) / 1e6 / N;
  check('192K moved from the test, picture 1 equal to picture 0', same(m.added.video.ram.subarray(196608, 393216), m.added.video.ram.subarray(0, 196608)));
  console.log(`\nHost time (this computer, Node) to simulate a 192K transfer: ${host.toFixed(2)} ms`);
}
console.log('\n| Job (simulator time, ms for one) | 1x | 8x |\n|---|---|---|');
for (const [name, one, eight] of rows) console.log(`| ${name} | ${one.toFixed(1)} | ${eight.toFixed(1)} |`);
done();
