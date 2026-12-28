// The whole machine with the SCLD 2 (the board bench, SCLD2_SIM) against core/scld2.js on the F9 fit, ours, MIT: a program of fpga/sim/trace/scenarios-scld2.mjs run on both, then the results in RAM, video memory,
// palette, the pictures of the frames in which MARK is set, late display lines and unfinished sprite lines. Used by tests/fpga-scld2r1.mjs and tests/fpga-scld2r2.mjs. Video memory is filled with other bytes
// before every run, on the bench (--sc-fill) and in the reference.
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { makeRoms } from '../../build/roms.mjs';
import { buildBoot } from '../../build/boot.mjs';
import { buildBoardMachine } from '../board/machine_build.mjs';
import { traceCached } from '../trace/js-trace.mjs';
import { PALETTE_RGBA } from '../../../core/scld.js';
import * as S from '../trace/scenarios-scld2.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

// RUN: the folder of the runs; tag0: the part's name ('latch' compares picture changes by frame, every other the pictures of each step)
export function machineCheck(RUN, tag0, version = 3) {
  makeRoms(); buildBoot(); mkdirSync(RUN, { recursive: true });
  const cmd = readFileSync(ROOT + 'roms/commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd-' + tag0 + '.b2'; writeFileSync(b2, pages);
  const N = 640 * 240;

  // the reference: the program on core/ with the video memory filled, frame by frame to its end. pictures: for every step number in MARK the distinct pictures of the frames in which it is set.
  // changes: every frame whose picture differs from the one before, from the frame MARK is first 1 (number, rgba)
  function reference(name) {
    const m = S.scld2Machine(version), v = m.added.video;
    for (let a = 0; a < v.ram.length; a++) v.ram[a] = (a * 7 + (a >> 9) + 0x5A) & 255;
    // r4-basic (F-231): typed lines, not a program of accesses: booted and typed as the trace's machine is, then the same key events
    const basic = name === 'r4-basic';
    if (basic) S.r4Basic(m); else S.loadProgram(m, name, (mm, given) => Object.assign(mm.cpu.state, given));
    const steps = new Map(), changes = []; let prev = null, f = 0, tall = false;
    while (m.memory.ram[S.DONE] !== 0xA5) {
      const keys = basic && S.R4_EVENTS.get(f); if (keys) for (let row = 0; row < 8; row++) m.keyboard.matrix[row] = keys[row] & 0x1F;
      m.runFrame(); if (++f > 1500) throw new Error('the JS reference of ' + name + ' does not end');
      // a frame of two rows a line (modes 5 and 6) is taken as all the upper rows, then all the lower ones, as the bench writes them; any other frame as its rows, then the same again when a tall one came before
      const frame = m.video.frame(), x = frame.rgba, all = new Uint32Array(x.buffer, x.byteOffset, x.byteLength >> 2), mark = m.memory.ram[S.MARK];
      const two = frame.height === 480; if (two) tall = true;
      let rgba;
      if (two) { rgba = new Uint32Array(2 * N); for (let y = 0; y < 240; y++) { rgba.set(all.subarray(2 * y * 640, (2 * y + 1) * 640), y * 640); rgba.set(all.subarray((2 * y + 1) * 640, (2 * y + 2) * 640), N + y * 640); } }
      else rgba = all.slice(0, N);
      const same = prev && prev.length === rgba.length && prev.every((p, i) => p === rgba[i]);
      if (mark === 1 || changes.length) { if (!same) changes.push({ f, rgba }); }
      if (mark) { let l = steps.get(mark); if (!l) steps.set(mark, l = []); if (!l.some((w) => w.length === rgba.length && w.every((p, i) => p === rgba[i]))) l.push(rgba); }
      prev = rgba;
    }
    const pal = new Uint8Array(768); for (let n = 0; n < 256; n++) pal.set(v.colour(n), 3 * n);
    if (tall) tallNames.add(name);
    return { steps, changes, video: v.ram, pal, ram: m.memory.ram.slice(0x4000, 0x10000), frames: f };
  }
  const benches = new Map();
  const tallNames = new Set();                 // programs whose reference had a frame of two rows a line (reference() is called before run())
  const benchOf = async (plant = '') => { if (!benches.has(plant)) benches.set(plant, await buildBoardMachine({ ram: 'sdram', scld2: true, plant })); return benches.get(plant); };
  function argsOf(bench, name, frames, tag, extra) {
    const tall = tallNames.has(name);
    const js = traceCached('sc4-' + name, frames, { stops: 'after' }), out = RUN + tag;
    return { tall, out, args: [js.prefix, out, '--replay', 'none', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, '--sc-dump', out + '.sc', '--sc-fill', '--sc-frames', out + '.frames', '--no-regs', ...(tall ? ['--sc-tall'] : []), ...extra].map(String) };
  }
  function run(bench, name, frames, tag, extra = []) {
    const a = argsOf(bench, name, frames, tag, extra);
    const b = spawnSync(bench.exe, a.args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    return result(b, a, tag);
  }
  // as run, without blocking: several runs of one bench at once
  async function runAsync(bench, name, frames, tag, extra = []) {
    const a = argsOf(bench, name, frames, tag, extra);
    const b = await new Promise((done) => {
      const p = spawn(bench.exe, a.args, { cwd: ROOT }); let stdout = '', stderr = '';
      p.stdout.on('data', (d) => { stdout += d; }); p.stderr.on('data', (d) => { stderr += d; });
      p.on('close', (status) => done({ status, stdout, stderr }));
    });
    return result(b, a, tag);
  }
  function result(b, { tall, out }, tag) {
    if (b.status !== 0) throw new Error(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300));
    const dump = readFileSync(out + '.sc'), ramFile = readFileSync(out + '.ramend'), ram = ramFile.subarray(ramFile.length - 49152), pal = dump.subarray(524288);
    const data = readFileSync(out + '.frames'), pics = [], planes = tall ? 4 : 2;
    const rgb = Uint32Array.from({ length: 256 }, (_, n) => (0xFF000000 | (pal[3 * n + 2] << 16) | (pal[3 * n + 1] << 8) | pal[3 * n]) >>> 0);
    for (let o = 0; o < data.length; o += 4 + planes * N) pics.push({ no: data.readUInt32LE(o), px: data.subarray(o + 4, o + 4 + planes * N) });
    const late = +/^SCLD late (\d+)/m.exec(b.stdout)[1];
    const unfinished = +(/^SCSPR unfinished (\d+)/m.exec(b.stdout)?.[1] ?? NaN);
    return { pics, rgb, video: dump.subarray(0, 524288), pal, ram, late: +late, unfinished, effMax: +(/^SCEFF (\d+)/m.exec(b.stdout)?.[1] ?? NaN), held: +(/^SCHIT held (\d+)/m.exec(b.stdout)?.[1] ?? NaN), done: ram[S.DONE - 0x4000] === 0xA5,
      vhold: (/^VHOLD (\d+) (\d+) (\d+) (\d+) (\d+)/m.exec(b.stdout)?.slice(1) ?? []).map(Number), lateCnt: +(/late_cnt (\d+)/.exec(b.stdout)?.[1] ?? NaN) };
  }
  // dots in which a bench picture differs from a reference picture (stops at `most`)
  function dots(hw, pic, want, most) {
    const px = pic.px; let n = 0;
    const at = (p, k) => px[p + N + k] ? hw.rgb[px[p + k]] : PALETTE_RGBA[px[p + k] & 15];
    for (let k = 0; k < N && n < most; k++) if (at(0, k) !== want[k]) n++;
    if (px.length > 2 * N) {                                  // the lower monitor lines (the reference's second half, or its one row again)
      for (let k = 0; k < N && n < most; k++) if (at(2 * N, k) !== want[want.length > N ? N + k : k]) n++;
    } else if (want.length > N) n = most;
    return n;
  }
  // the differences of a run from the reference; [] = equal
  // region: the RAM compared, as addresses (default the results; r4-basic: the stock screen)
  function check(hw, js, region = [S.RESULTS, 0xFF00]) {
    const out = [];
    if (!hw.done) out.push('the program did not end on the bench');
    const first = (a, b, lo, hi) => { for (let i = lo; i < hi; i++) if (a[i] !== b[i]) return i; return -1; };
    const r = first(hw.ram, js.ram, region[0] - 0x4000, region[1] - 0x4000); if (r >= 0) out.push('RAM differs at $' + (r + 0x4000).toString(16) + ' (' + hw.ram[r] + ', JS ' + js.ram[r] + ')');
    const v = first(hw.video, js.video, 0, 524288); if (v >= 0) out.push('video memory differs at $' + v.toString(16));
    const p = first(hw.pal, js.pal, 0, 768); if (p >= 0) out.push('palette differs at entry ' + (p / 3 | 0));
    if (hw.late) out.push(hw.late + ' late lines');
    if (hw.unfinished !== 0) out.push(hw.unfinished + ' unfinished sprite lines');
    if (tag0 === 'latch') {
      // the frames in which the picture changes: the same pictures in the same order, the same number of frames apart
      const c = js.changes; let at = -1; for (let i = 0; i < hw.pics.length && at < 0; i++) if (dots(hw, hw.pics[i], c[0].rgba, 1) === 0) at = i;
      if (at < 0) out.push('the first picture is not on the bench');
      else for (let k = 0; k < c.length && out.length < 4; k++) {
        const pic = hw.pics[at + k];
        if (!pic) { out.push('the bench has ' + (hw.pics.length - at) + ' picture changes, the reference ' + c.length); break; }
        const d = dots(hw, pic, c[k].rgba, N), gap = pic.no - hw.pics[at].no, want = c[k].f - c[0].f;
        if (d) out.push('change ' + k + ' (frame ' + want + '): ' + d + ' dots differ'); else if (gap !== want) out.push('change ' + k + ': ' + gap + ' frames after the first, the reference ' + want);
      }
      if (!out.length) console.log('latch: ' + c.length + ' picture changes in the same frames as JS');
    } else {
      let from = 0, n = 0;
      for (const [mark, want] of js.steps) {
        let next = from;
        for (const w of want) {
          let at = -1, best = N;
          for (let i = from; i < hw.pics.length && at < 0; i++) { const d = dots(hw, hw.pics[i], w, best + 1); if (d < best) best = d; if (!d) at = i; }
          if (at < 0) { out.push('step ' + mark + ': its picture is not on the bench (the nearest differs in ' + best + ' dots)'); break; }
          n++; next = Math.max(next, at);
        }
        from = next; if (out.length > 3) break;
      }
      if (!out.length) console.log(tag0 + ': ' + n + ' reference pictures are on the bench');
    }
    return out;
  }
  return { reference, run, runAsync, check, benchOf };
}
