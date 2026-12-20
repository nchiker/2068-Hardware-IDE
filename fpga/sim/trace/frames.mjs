// The frame compare (F4_BRIEF.md 6.4): the pictures the JS machine and the HDL machine drew, pixel for pixel.
//   node fpga/sim/trace/frames.mjs <js-prefix> <hdl-prefix> [--json FILE] [--png DIR]
// Reads <prefix>.frames (640 x 240 bytes a frame, colour number 0-15 with 8 folded to 0) and, for the report, the JS .rows. Exit codes: 0 every
// frame equal; 1 the first different pixel (frame, x, y, line, lt, phase, both colours, how many pixels of that frame differ, $FF and the border at
// that pixel's tick, the last five writes to display memory and to $FF or an even port before it); 2 unreadable input or headers that disagree.
"use strict";
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import * as F from './format.mjs';

const W = 640, H = 240, FB = F.FRAME_BYTES, hex = (v, n = 4) => v.toString(16).padStart(n, '0');

// D-F9-3 (F9 part 4b, F-84): the HDL machine writes a DMA display byte 24 ticks after the JS machine does, so a group of 4 pixels painted in the 16 ticks from the JS time (24 from the go) of a DMA byte written to the address it shows
// (its bitmap byte or its attribute byte, screen mode 0 at $4000) may differ; any other pixel may not. `dmaMask` = the JS trace's .dmalog (u32 tick, u32 address pairs); WINDOW_SHIFT is the picture's own offset
// between a write and the first group that shows it (calibrated once against the unchanged tick of a CPU write, see tests/fpga-mem.mjs move).
export const DMA_D = 16, WINDOW_SHIFT = 0;      // 16 and not 24: the HDL lands a byte 24 ticks after the go's t0 and the JS writes it at t0 + 8 (measured by tests/fpga-mem.mjs move sweep: the diffs are the groups 0 and 8 ticks after a JS write)
function loadDmaLog(prefix) {
  const b = readFileSync(prefix + '.dmalog'), byAddr = new Map();
  for (let i = 0; i + 8 <= b.length; i += 8) { const t = b.readUInt32LE(i), a = b.readUInt32LE(i + 4); if (!byAddr.has(a)) byAddr.set(a, []); byAddr.get(a).push(t); }
  return byAddr;
}
function maskedPixel(byAddr, header, f, x, y, d) {
  const sx = (x - 64) >> 1, sy = y - 24;
  if (x < 64 || x >= 576 || sy < 0 || sy >= 192) return false;                       // the border shows no memory
  const bitmap = 0x4000 | ((sy & 0xC0) << 5) | ((sy & 7) << 8) | ((sy & 0x38) << 2) | (sx >> 3), attr = 0x5800 + (sy >> 3) * 32 + (sx >> 3);
  const line = y + 16, col = x + 64, g = header.firstFrameStart + f * header.frameTicks + line * 1792 + (col >> 2) * 8;
  for (const a of [bitmap, attr]) for (const tw of byAddr.get(a) ?? []) if (g >= tw + WINDOW_SHIFT && g < tw + d + WINDOW_SHIFT) return true;
  return false;
}
// D-F10-1 (F10 part 2, F-100): at 2x and 4x a CPU write lands at the edge ending tick X = W + 2L - 2 and the HDL reads each 4-pixel group two T-states ahead, so a write may show up to one group earlier than the JS machine's
// pixel-per-2-ticks drawing; the groups that may differ are exactly the group holding W and the group before it (`groupsBefore` 1; the planted widening uses 2). A memory write masks only the pixels that show that byte (the
// bitmap or the attribute of either screen file); a write to $FF or an even port masks every pixel of the two groups. W = the JS tick of the write (js-trace.mjs --ticks writes it to <prefix>.wlog: u32 tick, u32 address, u32 kind).
function loadWLog(prefix, header) {
  const b = readFileSync(prefix + '.wlog'), byKey = new Map();
  for (let i = 0; i + 12 <= b.length; i += 12) { const key = Math.floor((b.readUInt32LE(i) - header.firstFrameStart) / 8); if (!byKey.has(key)) byKey.set(key, []); byKey.get(key).push([b.readUInt32LE(i + 4), b.readUInt32LE(i + 8)]); }
  return byKey;
}
export function speedMasked(byKey, header, f, x, y, groupsBefore) {
  const line = y + 16, col = x + 64, kg = f * (header.frameTicks / 8) + line * 224 + (col >> 2);
  const sx = (x - 64) >> 1, sy = y - 24, shown = x >= 64 && x < 576 && sy >= 0 && sy < 192;
  const bitmap = shown ? 0x4000 | ((sy & 0xC0) << 5) | ((sy & 7) << 8) | ((sy & 0x38) << 2) | (sx >> 3) : -1, attr = shown ? 0x5800 + (sy >> 3) * 32 + (sx >> 3) : -1;
  for (let j = 0; j <= groupsBefore; j++) for (const [a, kind] of byKey.get(kg + j) ?? []) {      // a write at group kg + j masks the group kg when it is the group of W (j 0) or the one before it (j 1)
    if (kind === 1) return true;
    if (shown && (a === bitmap || a === attr || a === (bitmap | 0x2000) || a === (attr | 0x2000))) return true;
  }
  return false;
}
export function compareFrames(jsPrefix, hdlPrefix, { dmaMask = false, d = DMA_D, speedMask = false, groupsBefore = 1 } = {}) {
  const jb = readHeaderAndBody(jsPrefix + '.frames'), hb = readHeaderAndBody(hdlPrefix + '.frames');
  for (const key of ['scenario', 'frames']) if (jb.header[key] !== hb.header[key]) throw new Error('the headers disagree on ' + key);
  if (JSON.stringify(jb.header.roms) !== JSON.stringify(hb.header.roms)) throw new Error('the headers disagree on roms');
  if (jb.body.length % FB !== 0 || hb.body.length % FB !== 0) throw new Error('a .frames file is not a whole number of frames');
  let dmaLog = null, wlog = null, masked = 0;
  const nj = jb.body.length / FB, nh = hb.body.length / FB, n = Math.min(nj, nh);
  for (let f = 0; f < n; f++) {
    const a = jb.body.subarray(f * FB, (f + 1) * FB), b = hb.body.subarray(f * FB, (f + 1) * FB);
    if (Buffer.compare(a, b) === 0) continue;
    let first = -1, count = 0;
    for (let i = 0; i < FB; i++) if (a[i] !== b[i]) { if (speedMask) { wlog ??= loadWLog(jsPrefix, jb.header); if (speedMasked(wlog, jb.header, f, i % W, (i / W) | 0, groupsBefore)) { masked++; continue; } } if (dmaMask) { dmaLog ??= loadDmaLog(jsPrefix); if (maskedPixel(dmaLog, jb.header, f, i % W, (i / W) | 0, d)) { masked++; continue; } } if (first < 0) first = i; count++; }
    if (first < 0) continue;
    return report(jsPrefix, jb.header, f, first, count, a, b);
  }
  if (nj !== nh) return { result: 'difference', kind: 'length', frames: { js: nj, hdl: nh }, text: 'FRAMES DIFFER in length: JS ' + nj + ', HDL ' + nh };
  return { result: 'match', frames: n, masked, text: 'FRAMES MATCH  ' + jb.header.scenario + ': ' + n + ' frames of ' + W + ' x ' + H + ' pixels' + (dmaMask ? ' (' + masked + ' pixels differ inside the D-F9-3 mask of ' + d + ' ticks)' : '') };
}

function readHeaderAndBody(path) {
  const body = F.readFileKind(path, 'frames');
  const header = F.parseHeader(Buffer.from(F.readFileHeaderBytes(path)), path);
  return { header, body };
}

function report(jsPrefix, header, f, first, count, a, b) {
  const x = first % W, y = (first / W) | 0, line = y + 16, col = x + 64, lt = col >> 2, phase = (col & 3) * 2;
  const tick = header.firstFrameStart + f * header.frameTicks + line * 1792 + col * 2;
  const info = { frame: f, x, y, line, lt, phase, js: a[first], hdl: b[first], differing: count, tick };
  const L = ['FIRST DIFFERENCE  frame ' + f + '  x ' + x + '  y ' + y + '  (line ' + line + ', T ' + lt + ' in the line, tick phase ' + phase + ')',
    '  colours: JS ' + a[first] + ', HDL ' + b[first] + '; ' + count + ' pixels of frame ' + f + ' differ'];
  try {
    const rows = F.readTraceFile(jsPrefix + '.rows', 'rows'), k = Math.floor((tick - header.startTick) / 8), d = rows.data, H0 = F.HEADER_BYTES;
    let ff = 0, border = 0; const mem = [], ports = [];
    const lastPorts = new Map();
    for (let q = Math.min(k, rows.count - 1); q >= 0; q--) {
      const o = H0 + q * 8, flags = d[o + 4] | (d[o + 5] << 8), addr = d[o] | (d[o + 1] << 8);
      if (d[o + 6] === F.C_WRITE && (flags & F.WR) && addr >= 0x4000 && addr < 0x8000 && mem.length < 5) mem.push({ row: q, addr, value: d[o + 2] });
      if (d[o + 6] === F.C_OUT && d[o + 7] === 3 && (flags & F.WR)) {
        const low = addr & 255;
        if ((low === 0xFF || (low & 1) === 0 && low !== 0xF4 && low !== 0xF6) && ports.length < 5) ports.push({ row: q, port: addr, value: d[o + 2] });
        if (low === 0xFF && !lastPorts.has('ff')) lastPorts.set('ff', d[o + 2]);
        else if ((low & 1) === 0 && low !== 0xF4 && low !== 0xF6 && !lastPorts.has('border')) lastPorts.set('border', d[o + 2] & 7);
      }
      if (mem.length >= 5 && ports.length >= 5 && lastPorts.has('ff') && lastPorts.has('border')) break;
    }
    ff = lastPorts.get('ff') ?? 0; border = lastPorts.get('border') ?? 0;
    Object.assign(info, { row: k, ff, border, lastMemWrites: mem, lastPortWrites: ports });
    L.push('  at that tick (JS row ' + k + '): $FF ' + hex(ff, 2) + ', border ' + border + ' (the last writes; 0 if none yet)');
    L.push('  the last 5 writes to display memory: ' + (mem.map((w) => 'row ' + w.row + ' ' + hex(w.addr) + '=' + hex(w.value, 2)).join(', ') || 'none'));
    L.push('  the last 5 writes to $FF or an even port: ' + (ports.map((w) => 'row ' + w.row + ' port ' + hex(w.port) + '=' + hex(w.value, 2)).join(', ') || 'none'));
  } catch (e) { L.push('  (the JS rows could not be read for the report: ' + e.message + ')'); }
  return { result: 'difference', kind: 'pixel', ...info, a, b, text: L.join('\n') };
}

// ---- PNG: the two frames and a difference map side by side, 16 colours ----
const RGB = Array.from({ length: 16 }, (_, i) => { const v = i & 8 ? 255 : 205; return [i & 2 ? v : 0, i & 4 ? v : 0, i & 1 ? v : 0]; });
function png(width, height, rgbOf) {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows.set(rgbOf(x, y), y * (width * 3 + 1) + 1 + x * 3);
  const chunk = (type, data) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4); Buffer.from(data).copy(out, 8); out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length); return out; };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(width, 0); hd.writeUInt32BE(height, 4); hd.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
export function writePng(dir, r) {
  mkdirSync(dir, { recursive: true });
  const name = 'frame' + r.frame + '.png';
  writeFileSync(dir + '/' + name, png(W * 3 + 8, H, (x, y) => {
    if (x < W) return RGB[r.a[y * W + x]]; if (x < W + 4) return [255, 255, 255];
    if (x < 2 * W + 4) return RGB[r.b[y * W + x - W - 4]]; if (x < 2 * W + 8) return [255, 255, 255];
    const i = y * W + x - 2 * W - 8; return r.a[i] === r.b[i] ? [0, 0, 0] : [255, 0, 255];
  }));
  return dir + '/' + name;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), take = (n) => { const i = args.indexOf(n); if (i < 0) return null; return args.splice(i, 2)[1]; };
  const jsonFile = take('--json'), pngDir = take('--png');
  if (args.length !== 2) { console.error('usage: node fpga/sim/trace/frames.mjs <js-prefix> <hdl-prefix> [--json FILE] [--png DIR]'); process.exit(2); }
  let r;
  try { r = compareFrames(args[0], args[1]); } catch (e) { console.error('frames: ' + e.message); process.exit(2); }
  console.log(r.text);
  if (pngDir && r.result === 'difference' && r.kind === 'pixel') console.log('  png: ' + writePng(pngDir, r));
  if (jsonFile) { const { text, a, b, ...rest } = r; writeFileSync(jsonFile, JSON.stringify(rest)); }
  process.exit(r.result === 'match' ? 0 : 1);
}
