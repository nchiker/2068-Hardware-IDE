// SCLD 2 rest R2 and R3b (ours, MIT): the reference side of the display bench (spr_top.v, spr_bench.cpp): a scene written for the bench while core/scld2.js does the same, and the comparison.
// Used by tests/fpga-scld2r2.mjs and tests/fpga-scld2r3.mjs.
"use strict";
import { writeFileSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createScld2, VID, QUESTION, SPRITE, SHAPE_BANK } from '../../../core/scld2.js';
import { BANK_SIZE } from '../../../core/mapper.js';
import { TICKS_PER_FRAME } from '../../../core/clock.js';
import { FRAME_W, SCREEN_X } from '../../../core/raster.js';
import { buildBoardBench } from '../board/build.mjs';
import { prng } from './engine-seq.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export { prng };
const FILES = ['fpga/sim/scld2/spr_top.v', ...['conn', 'ebuf', 'engine', 'front', 'cover', 'pace', 'mc', 'mc_seq', 'mc_rom', 'mc_alu', 'mc_mem', 'mc_data', 'mc_word', 'mc_fill', 'regs', 'pal', 'rec', 'motion', 'disp', 'spr', 'watch'].map((x) => 'fpga/rtl/scld2/scld2_' + x + '.v')];
export const sprBench = (plant = '', name = 'scld2r2') => buildBoardBench({ name: name + (plant ? '-' + plant : ''), top: 'spr_top', prefix: 'Vtop', files: FILES, cpp: 'fpga/sim/scld2/spr_bench.cpp', defines: plant ? [plant] : [] });

export function sprScene(OUT) {
  // ---- the reference: core/scld2.js, the script for the bench written beside it ----------------------------------------------------------------------------------------------------------------------------
    const VBYTES = 524288, PIC1 = 0x30000, SHAPES = SHAPE_BANK * BANK_SIZE, DOTS = 192 * 512;
    function chip(mem) {
    const bus = { frameStart: 0, ticks: 0, stall() {} };
    const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
    const c = createScld2(stub);
    c.ram.set(mem.subarray(0, c.ram.length));
    return { c, bus, stub };
  }
  // tall: the frames have two rows for each picture line (modes 5 and 6; the second row of a line in modes 1-4 is the same as the first)
    function scene(mem, tall = false) {
    const k = chip(mem), script = [], frames = [], reads = [];
    let tick = 100, painted = 0;
    const px = new Uint32Array(FRAME_W), rows = tall ? 2 : 1, size = DOTS * rows;
    let dots = new Uint32Array(size);
    const paintTo = (y) => {
      for (; painted < y; painted++) {
        k.stub.picture(px, 0, painted, SCREEN_X, SCREEN_X + 512); const top = px.subarray(SCREEN_X, SCREEN_X + 512);
        dots.set(top, painted * rows * 512);
        if (tall) dots.set(k.stub.secondLines ? k.stub.secondLines.subarray(SCREEN_X, SCREEN_X + 512) : top, (painted * 2 + 1) * 512);
      }
    };
    const s = {
      k, script, frames, reads,
      w(reg, v) { script.push('W ' + reg + ' ' + v); tick += 40; k.c.write(reg, v, k.bus.frameStart + tick); },
      r(reg) { script.push('R ' + reg); tick += 40; reads.push({ reg, v: k.c.read(reg, k.bus.frameStart + tick), frame: frames.length }); },
      // the accesses after this start at machine line 40 + y: the lab has painted y picture lines
      at(y) { paintTo(y); script.push('L ' + (40 + y)); tick = (40 + y) * 224 * 2; },
      // the accesses after this start n clocks before the frame tick
      late(n) { script.push('L 261 ' + (1792 - n)); tick = TICKS_PER_FRAME - 400; },
      end(skip = false) {
        paintTo(192); frames.push({ dots, skip }); script.push('E'); dots = new Uint32Array(size); painted = 0;
        k.bus.frameStart += TICKS_PER_FRAME; k.bus.ticks = k.bus.frameStart; k.c.tick(k.bus.frameStart); tick = 100;
      },
      mode(m) { s.w(VID.mode, m); },
      // the stock flash phase, for the frames from here on
      flash(on) { k.stub.flashing = !!on; script.push('F ' + (on ? 1 : 0)); },
      record(n, x, y, shape, flags) { s.w(SPRITE.select, n); for (const b of [x & 255, (x >> 8) & 255, y & 255, (y >> 8) & 255, shape, flags, 0, 0]) s.w(SPRITE.data, b); },
      ask() { s.w(VID.command, QUESTION.touches); s.w(VID.aindex, 0); for (let i = 0; i < 16; i++) s.r(VID.adata); s.r(VID.aindex); },
    };
    s.size = size;
    return s;
  }
  // video memory: pictures mostly of one colour (the $63 of the scene), shapes 0-15 with holes
    function memory(r, bg) {
    const mem = new Uint8Array(VBYTES);
    for (let a = 0; a < PIC1 * 2; a++) mem[a] = r.chance(0.03) ? r.int(256) : bg;
    for (let p = 0; p < 16; p++) for (let i = 0; i < 256; i++) mem[SHAPES + p * 256 + i] = p === 15 ? 0 : r.chance(p === 0 ? 0 : 0.4) ? 0 : 1 + r.int(255);
    return mem;
  }

    function run(exe, name, s, mem, lat, tall = false) {
    writeFileSync(OUT + name + '.txt', s.script.join('\n') + '\n'); writeFileSync(OUT + name + '.mem', mem);
    const b = spawnSync(exe, [OUT + name + '.txt', OUT + name + '.pic', OUT + name + '.mem', '--lat', String(lat), ...(tall ? ['--tall'] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) return { error: 'the bench exited ' + b.status + ': ' + (b.stdout.split('\n').find((l) => l.startsWith('FAIL')) ?? b.stderr.slice(-300)) };
    const data = readFileSync(OUT + name + '.pic'), end = /late (\d+) unfinished (\d+)/.exec(b.stdout);
    return { pic: new Uint16Array(data.buffer, data.byteOffset, data.length / 2), got: b.stdout.split('\n').filter((l) => l.startsWith('r ')).map((l) => +l.slice(2)), late: +end[1], unfinished: +end[2], held: +(/^held (\d+)/m.exec(b.stdout)?.[1] ?? 0) };
  }
    const abgr = (k, n) => { const [r, g, b] = k.c.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
  // the differences of a run from the lab; '' = equal
    function differ(s, hw) {
    if (hw.error) return hw.error;
    const rgb = Uint32Array.from({ length: 256 }, (_, n) => abgr(s.k, n));
    const size = s.size;
    if (hw.pic.length !== s.frames.length * size) return 'the bench wrote ' + hw.pic.length / size + ' frames, the lab ' + s.frames.length;
    if (hw.got.length !== s.reads.length) return 'the bench read ' + hw.got.length + ' values, the lab ' + s.reads.length;
    for (let i = 0; i < s.reads.length; i++) if (hw.got[i] !== s.reads[i].v) return 'frame ' + s.reads[i].frame + ': read ' + i + ' of $' + s.reads[i].reg.toString(16) + ' gives ' + hw.got[i] + ', the lab ' + s.reads[i].v;
    for (let f = 0; f < s.frames.length; f++) {
      if (s.frames[f].skip) continue;
      let n = 0, at = -1;
      for (let d = 0; d < size; d++) { const v = hw.pic[f * size + d]; if (v > 255 || rgb[v] !== s.frames[f].dots[d]) { n++; if (at < 0) at = d; } }
      if (n) return 'frame ' + f + ': ' + n + ' dots differ, the first at row ' + (at >> 9) + ' column ' + (at & 511) + ' (' + hw.pic[f * size + at] + ')';
    }
    if (hw.late) return hw.late + ' late display lines';
    return '';
  }

  return { chip, scene, memory, run, differ, abgr, DOTS, VBYTES, PIC1, SHAPES };
}
