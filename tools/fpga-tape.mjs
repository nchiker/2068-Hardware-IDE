// Ours (F5 part 7), MIT. Sends a TAP file to the stock machine's tape buffer over the key stream (pin 70, F-47/F-50): the developer frame 83 (clear), then 57 AB 82 n data sum in frames of up to 255 bytes, and checks the report's
// LEN and SUM (F-49) against the file; if they differ it clears and sends once more.  node tools/fpga-tape.mjs FILE.tap [--port /dev/ttyUSB1] [--chunk 255] [--gap MS] [--play]
//   --play: sends the play frame (84) after a good check. The machine's LOAD "" then reads the tape as from a recorder (the tape starts at once: press play when the ROM is waiting, or send it and then type J SS+P SS+P ENTER first).
//   --gap: milliseconds between frames (default 4: a frame is stored about 0.07 ms after its last byte on the real board's second user, F-50; this is only a margin).
"use strict";
import { readFileSync, createReadStream, openSync, writeSync, closeSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2); const opt = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const port = opt('--port', '/dev/ttyUSB1'), chunk = Math.min(255, Number(opt('--chunk', 255))), gap = Number(opt('--gap', 4)); const play = args.includes('--play'); if (play) args.splice(args.indexOf('--play'), 1);
const file = args[0]; if (!file) { console.log('usage: node tools/fpga-tape.mjs FILE.tap [--port P] [--chunk N] [--gap MS] [--play]'); process.exit(2); }
const data = readFileSync(file), wantSum = data.reduce((a, b) => (a + b) & 0xFFFF, 0), wantLen = data.length;
const s = spawnSync('stty', ['-F', port, '115200', 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl']);
if (s.status !== 0) { console.log(port + ': stty failed: ' + String(s.stderr).trim()); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let buf = ''; const reports = []; const st = createReadStream(port, { encoding: 'latin1' });
st.on('data', (d) => { buf += d; for (;;) { const a = buf.indexOf('TS2068 FPGA '), b = a < 0 ? -1 : buf.indexOf('\n\n', a); if (a < 0 || b < 0) break; const blk = buf.slice(a, b); buf = buf.slice(b + 2); const m = /LEN (\d{6}) SUM ([0-9A-F]{4}) ERR (\d\d) P(\d)/.exec(blk); if (m) reports.push({ len: Number(m[1]), sum: parseInt(m[2], 16), err: Number(m[3]), play: Number(m[4]), at: Date.now() }); } });
const fd = openSync(port, 'w'); const send = (bytes) => writeSync(fd, Buffer.from(bytes));
async function sendAll() {
  send([0x57, 0xAB, 0x83]); await sleep(150);
  for (let o = 0; o < data.length; o += chunk) { const d = data.subarray(o, o + chunk); send([0x57, 0xAB, 0x82, d.length, ...d, d.reduce((a, b) => (a + b) & 255, 0)]); await sleep(Math.ceil(d.length * 10 / 115.2) + gap); }
  const t = Date.now(); const have = reports.length; for (let i = 0; i < 100 && reports.filter((r) => r.at > t).length < 2; i++) await sleep(100);       // the second report after the last byte: its LEN is final
  return reports.filter((r) => r.at > t).pop();
}
let r = null;
for (let attempt = 1; attempt <= 2; attempt++) {
  r = await sendAll();
  if (!r) { console.log('no report after sending (is the board running, and the report on pin 69?)'); break; }
  console.log('attempt ' + attempt + ': LEN ' + r.len + ' SUM ' + r.sum.toString(16).toUpperCase().padStart(4, '0') + ' ERR ' + r.err + ' (file: LEN ' + wantLen + ' SUM ' + wantSum.toString(16).toUpperCase().padStart(4, '0') + ')');
  if (r.len === wantLen && r.sum === wantSum) { if (play) { send([0x57, 0xAB, 0x84]); console.log('play'); } closeSync(fd); st.destroy(); process.stdout.write('OK\n', () => process.kill(process.pid, 'SIGKILL')); await new Promise(() => {}); }
}
console.log('FAILED: the tape buffer does not match the file'); closeSync(fd); process.stdout.write('', () => process.kill(process.pid, 'SIGKILL')); await new Promise(() => {});
