// Ours (W2), MIT. The speed at 4x with the read buffer on LeapNext's benchmarks (fpga/MEMORY_WAIT_DESIGN.md 2), measured on the RTL of the SDRAM port: the lab runs a benchmark at 1x and at 4x, the memory
// accesses of the 4x run are recorded, and the port's bench (buf_bench.cpp, replay) plays them on ts_sdram_port and the SDRAM model, with the display's words of the video mode, and counts the CPU's waits.
// speed = the 1x run's ticks / (the 4x run's ticks + the waits). Beside it the model's figure (fpga/model/memwait.mjs, 4x with 32 lines) for the same program.
// Not in it: the T80 itself, the drawing engine's and the DMA's jobs, so flushes. Reads the LeapNext project (LEAPNEXT, default beside this one), writes only under out/.
//   SPEED=8 node fpga/sim/board/buf_speed.mjs      NAMES=int-for,float-arith for some of them (an environment variable: the model's file reads its own arguments)
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildBufBench } from './buf_build.mjs';
import { runOne } from '../../model/memwait.mjs';

const ROOT = join(import.meta.dirname, '../../../'), OUT = ROOT + 'out/w2/speed/', LN = process.env.LEAPNEXT || join(ROOT, '../LeapNext');
const SPEED = Number(process.env.SPEED || 4);      // 4 or 8 (W3)
const M = await import(LN + '/tools/machine.mjs'), B = await import(LN + '/tests/t5/bench.mjs');
const rd = (n) => new Uint8Array(readFileSync(LN + '/out/build/' + n));
const img = { home: rd('leapnext-0.rom'), ex: rd('leapnext-1.rom'), banks: rd('leapnext-banks.bin') };
const SY = M.syms(LN + '/out/build/home.sym'), S = (n) => { const v = SY.get(n); if (v === undefined) throw new Error('no symbol ' + n); return v; };
const prog = (id) => JSON.parse(readFileSync(LN + '/tests/t5/programs/' + id + '.json', 'utf8'));

function record(id) {
  const m = M.fullMachine({ home: img.home, ex: img.ex, banks: img.banks, speed: SPEED });
  const words = []; let on = false, prevEnd = 0;
  const blocks = new Map();                                           // 8K pieces of memory other than the stock RAM and video memory: a place in SDRAM bank 3
  const hook = () => {
    const bus = m.bus, cb = bus.cpuBus, v = m.added.video, ram = m.memory.ram;
    const push = (addr, len, write) => {
      const arr = (write ? bus.map.write : bus.map.read)[addr >>> 13], t1 = bus.ticks - len * bus.clockDiv;
      let fl = (write ? 1 : 0) | (len === 4 ? 2 : 0) | (v.mode & 7) << 8, a = 0;
      if (arr === bus.open || arr === bus.sink) fl |= 4;
      else if (arr.buffer === v.ram.buffer) { fl |= 1 << 4; a = (arr.byteOffset - v.ram.byteOffset + (addr & 0x1FFF)) & 0x7FFFF; }
      else if (arr.buffer === ram.buffer && arr.byteOffset - ram.byteOffset + (addr & 0x1FFF) < 0x10000) { const o = arr.byteOffset - ram.byteOffset + (addr & 0x1FFF); if (o >= 0x4000 && o < 0x8000) fl |= 4; else if (o < 0x4000) fl |= 4; else a = o - 0x8000; }
      else {
        let per = blocks.get(arr.buffer); if (!per) blocks.set(arr.buffer, per = new Map());
        let n = per.get(arr.byteOffset); if (n === undefined) { n = [...blocks.values()].reduce((s, x) => s + x.size, 0); if (n > 255) throw new Error('more than 2 MB of memory'); per.set(arr.byteOffset, n); }
        fl |= 3 << 4; a = n * 0x2000 + (addr & 0x1FFF);
      }
      words.push(Math.max(0, t1 - prevEnd), a, fl); prevEnd = bus.ticks;
    };
    const f = cb.fetch, r = cb.read, w = cb.write;
    cb.fetch = (a) => { const x = f(a); push(a, 4, false); return x; };
    cb.read = (a) => { const x = r(a); push(a, 3, false); return x; };
    cb.write = (a, x) => { w(a, x); push(a, 3, true); };
    prevEnd = bus.ticks; on = true;
  };
  const o = B.measure(m, S, prog(id), { mark: (n) => { if (n === 'start') hook(); if (n === 'compiled' && on) words.push(0, 0, 8); if (n === 'end') on = false; } });
  if (!o.ok) throw new Error(id + ': ' + o.why);
  const file = OUT + id + '.acc'; writeFileSync(file, new Uint8Array(new Uint32Array(words).buffer));
  return file;
}

mkdirSync(OUT, { recursive: true });
const names = (process.env.NAMES || 'int-for,int-goto,float-arith,float-step,str-concat,str-slice,arr-num,arr-str,proc-call,proc-fib').split(',');
const exe = await buildBufBench('');
for (const id of names) {
  const base = runOne(id, 1, null), lab = runOne(id, SPEED, null), model = runOne(id, SPEED, { burst: 1, lines: 32 });
  const b = spawnSync(exe, ['replay', record(id), String(Math.log2(SPEED))], { encoding: 'utf8', maxBuffer: 1 << 24 });
  const x = /^REPLAY ticks (\d+) sdreads (\d+) hits (\d+) readwait (\d+) writewait (\d+) max (\d+) late (\d+) gap (\d+)/m.exec(b.stdout);
  if (b.status !== 0 || !x) throw new Error(id + ': the bench: ' + (b.stdout + b.stderr).slice(-300));
  const [, , sd, hits, rw, ww, max, late, gap] = x.map(Number);
  console.log(id.padEnd(12) + ' lab ' + SPEED + 'x ' + (base.run / lab.run).toFixed(2) + ' | model ' + (base.run / model.run).toFixed(2) + ' hit ' + (100 * model.s.hits / model.s.sd).toFixed(1) + '% | RTL port ' + (base.run / (lab.run + rw + ww)).toFixed(2) +
    ' hit ' + (100 * hits / sd).toFixed(1) + '% (' + sd + ' reads, waits ' + rw + ' read + ' + ww + ' write ticks, longest ' + max + ', late lines ' + late + ', refresh gap ' + gap + ')');
}
