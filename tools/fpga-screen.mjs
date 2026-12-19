// Ours (F5 part 6), MIT. Asks the board for the screen dump (the developer frame 57 AB 86 on the key stream, F-47), reads the dump from the report port (F-49: "DUMP FF xx BORDER x", 432 lines of 64 hex digits, END)
// and shows the screen: the text on it (each 8 x 8 cell matched against the ROM's character set, 32 x 24) and a PNG (out/fpga/screen.png, scaled x2, from the simulator's palette).
//   node tools/fpga-screen.mjs [--port /dev/ttyUSB1] [--png FILE] [--hex FILE] [--wait S]     (the serial port both ways: pin 70 receives the key stream, pin 69 sends the report)
//   node tools/fpga-screen.mjs --js-crc [N]   prints the CRC-32 the report's CRC line shows for the JS machine's frame N - 1 (default N = 200), taken from the simulator's own frames (fpga/sim/trace, cached)
//   node tools/fpga-screen.mjs --from FILE    reads a saved dump (--hex) instead of the board
// Modes drawn: $FF bits 0-2 = 0 (display file 0), 1 (display file 1), 2 (hi-colour), 6 (hi-res 512 x 192, ink and paper by $FF bits 3-5); others show file 0 as mode 0.
"use strict";
import { readFileSync, writeFileSync, mkdirSync, createReadStream, openSync, writeSync, closeSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PALETTE } from '../core/scld.js';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2); const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const CT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; return c; });
const crc32 = (buf, fold = false) => { let c = -1; for (let i = 0; i < buf.length; i++) c = CT[(c ^ (fold && buf[i] === 8 ? 0 : buf[i])) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

if (args.includes('--js-crc')) {
  const n = Number(args[args.indexOf('--js-crc') + 1]) || 200;
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'); const F = await import('../fpga/sim/trace/format.mjs');
  const js = traceCached('boot', n, { stops: 'after', frames: true }), fr = F.readFileKind(js.prefix + '.frames', 'frames');
  console.log('JS machine, frame ' + (n - 1) + ' (' + fr.length / 153600 + ' frames): CRC ' + crc32(fr.subarray((n - 1) * 153600, n * 153600), true).toString(16).toUpperCase().padStart(8, '0'));
  process.exit(0);
}

let dump = null;
if (opt('--from')) dump = readFileSync(opt('--from'), 'latin1');
else {
  const port = opt('--port', '/dev/ttyUSB1'), wait = Number(opt('--wait', 30));
  const s = spawnSync('stty', ['-F', port, '115200', 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl']);
  if (s.status !== 0) { console.log(port + ': stty failed: ' + String(s.stderr).trim()); process.exit(1); }
  dump = await new Promise((done) => {
    let buf = ''; const st = createReadStream(port, { encoding: 'latin1' }); const timer = setTimeout(() => { st.destroy(); done(null); }, wait * 1000);
    st.on('error', (e) => { console.log(port + ': ' + e.message); clearTimeout(timer); done(null); });
    st.on('data', (d) => { buf += d; const a = buf.indexOf('DUMP FF '), e = a < 0 ? -1 : buf.indexOf('END\n', a); if (e >= 0) { clearTimeout(timer); st.destroy(); done(buf.slice(a, e + 4)); } });
    // the request goes out after the first bytes have come: opening the port takes a moment, and a dump that starts before the read is running loses its header (board check 2026-12-19)
    let sent = false; st.on('data', () => { if (sent) return; sent = true; const fd = openSync(port, 'w'); writeSync(fd, Buffer.from([0x57, 0xAB, 0x86])); closeSync(fd); });
  });
  if (!dump) { console.log('no dump in ' + wait + ' s on ' + port + ' (is the board running the stock machine build, and the key stream on pin 70?)'); process.exit(1); }
}
if (opt('--hex')) writeFileSync(opt('--hex'), dump);
const lines = dump.split('\n'); const m = /^DUMP FF ([0-9A-F]{2}) BORDER ([0-7])$/.exec(lines[0]);
if (!m || lines.length < 434 || lines.slice(1, 433).some((l) => l.length !== 64) || lines[433] !== 'END') { console.log('the dump is incomplete or malformed (' + lines.length + ' lines, header ' + JSON.stringify(lines[0]) + ')'); process.exit(1); }
const ff = parseInt(m[1], 16), border = Number(m[2]);
const mem = [Buffer.from(lines.slice(1, 217).join(''), 'hex'), Buffer.from(lines.slice(217, 433).join(''), 'hex')];     // the two files, 6,912 bytes each
const mode = ff & 7;
// the pixels: 192 rows of colour numbers (0-15); 256 wide, or 512 in hi-res
const rows = []; const rom = readFileSync(ROOT + 'roms/ts2068-0.rom');
const bmAddr = (y, x) => ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | x;
const hires = mode === 6, W = hires ? 512 : 256;
for (let y = 0; y < 192; y++) {
  const row = new Array(W);
  for (let x = 0; x < 32; x++) {
    if (hires) {
      const ink = (ff >> 3) & 7, paper = 7 - ink;
      for (const k of [0, 1]) { const b = mem[k][bmAddr(y, x)]; for (let i = 0; i < 8; i++) row[(x * 2 + k) * 8 + i] = (b >> (7 - i)) & 1 ? ink : paper; }
    } else {
      const file = mode === 1 ? 1 : 0, b = mem[file][bmAddr(y, x)];
      const a = mode === 2 ? mem[1][bmAddr(y, x)] : mem[file][0x1800 + (y >> 3) * 32 + x];
      const bright = (a >> 6) & 1, ink = (a & 7) + 8 * bright, paper = ((a >> 3) & 7) + 8 * bright;
      for (let i = 0; i < 8; i++) row[x * 8 + i] = (b >> (7 - i)) & 1 ? ink : paper;
    }
  }
  rows.push(row);
}
// the text: standard modes only; a cell is a character of the ROM's set (32-127), inverse shown as #, blank as a space, anything else ?
const text = [];
if (!hires) {
  const bits = (r, c) => { const b = []; for (let k = 0; k < 8; k++) b.push(mem[mode === 1 ? 1 : 0][bmAddr(r * 8 + k, c)]); return b; };
  for (let r = 0; r < 24; r++) { let s = ''; for (let c = 0; c < 32; c++) {
    const b = bits(r, c); let ch = '?';
    if (b.every((v) => v === 0) || b.every((v) => v === 255)) ch = ' ';
    else for (let g = 32; g < 128 && ch === '?'; g++) { const o = 0x3D00 + (g - 32) * 8; if (b.every((v, i) => v === rom[o + i])) ch = g === 0x60 ? String.fromCharCode(163) : g === 0x7F ? String.fromCharCode(169) : String.fromCharCode(g); else if (b.every((v, i) => v === (rom[o + i] ^ 255))) ch = '#'; }
    s += ch; } text.push(s.replace(/\s+$/, '')); }
}
console.log('$FF ' + m[1] + ' (mode ' + mode + '), border ' + border + ', display RAM CRC ' + crc32(Buffer.concat(mem)).toString(16).toUpperCase().padStart(8, '0'));
if (!hires) console.log(text.map((l) => '| ' + l).join('\n'));
// the PNG: the picture with a border of 16 pixels, scaled x2
const S = 2, bd = 16, pw = (W + 2 * bd) * S, ph = (192 + 2 * bd) * S, raw = Buffer.alloc((pw * 3 + 1) * ph);
for (let y = 0; y < ph; y++) { raw[y * (pw * 3 + 1)] = 0;
  for (let x = 0; x < pw; x++) { const sx = (x / S | 0) - bd, sy = (y / S | 0) - bd; const c = (sx >= 0 && sx < W && sy >= 0 && sy < 192) ? rows[sy][sx] : border; const [r, g, b] = PALETTE[c]; const o = y * (pw * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(pw, 0); ihdr.writeUInt32BE(ph, 4); ihdr[8] = 8; ihdr[9] = 2;
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
const pngFile = opt('--png', ROOT + 'out/fpga/screen.png'); mkdirSync(pngFile.replace(/\/[^/]*$/, ''), { recursive: true }); writeFileSync(pngFile, png);
console.log('PNG ' + pngFile + ' (' + pw + ' x ' + ph + ')');
