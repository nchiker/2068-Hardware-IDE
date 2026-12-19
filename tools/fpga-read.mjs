// Ours, MIT. Reads the SDRAM tester's serial report from the Tang Nano 20K (ts_uart_tx.v, 115200 baud, 8N1) and prints it.
// Usage: node tools/fpga-read.mjs [PORT ...] [--wait SECONDS] [--raw]
//   No PORT: every /dev/ttyUSB* is listened to at once (the BL616 shows two; one carries the FPGA's UART). --wait: how long to wait for one whole report (default 120; the sweeps
//   take a while after loading, nothing is sent until the tester is done). Prints the first whole report: the result bus as hex, then the 27 screen lines. Exit 0 if one came, 1 if not.
"use strict";
import { createReadStream, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2); let wait = 120, raw = false; const ports = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '--wait') wait = Number(args[++i]); else if (args[i] === '--raw') raw = true; else ports.push(args[i]); }
if (!ports.length) for (const f of readdirSync('/dev').filter((n) => /^ttyUSB\d+$/.test(n)).sort()) ports.push('/dev/' + f);
if (!ports.length) { console.log('no /dev/ttyUSB* found (is the board plugged in?)'); process.exit(1); }
const listen = (port) => new Promise((done) => {
  const s = spawnSync('stty', ['-F', port, '115200', 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl']);
  if (s.status !== 0) { console.log(port + ': stty failed: ' + String(s.stderr).trim()); done(null); return; }
  let buf = ''; const st = createReadStream(port, { encoding: 'latin1' });
  const timer = setTimeout(() => { st.destroy(); done(null); }, wait * 1000);
  st.on('error', (e) => { console.log(port + ': ' + e.message); clearTimeout(timer); done(null); });
  st.on('data', (d) => {
    buf += d; if (raw) process.stdout.write(d);
    const a = buf.indexOf('RES '), b = a < 0 ? -1 : buf.indexOf('\n\n', a);
    if (a >= 0 && b >= 0) { clearTimeout(timer); st.destroy(); done({ port, text: buf.slice(a, b + 1) }); }
  });
});
const got = await new Promise((res) => { let n = ports.length; for (const p of ports) listen(p).then((x) => { if (x) res(x); else if (--n === 0) res(null); }); setTimeout(() => res(null), wait * 1000 + 2000); });
if (!got) { console.log('no report in ' + wait + ' s on ' + ports.join(', ')); process.exit(1); }       // exit by hand: a blocked read on a serial port would keep node alive
const lines = got.text.split('\n'); const hex = lines[0].slice(4);
console.log('port ' + got.port + (hex.length === 84 && lines.length === 29 ? '' : ' (INCOMPLETE: ' + hex.length + ' hex digits, ' + (lines.length - 1) + ' rows)'));
console.log('RES ' + hex);
for (const l of lines.slice(1)) console.log(l.replace(/\s+$/, ''));
process.stdout.write('', () => process.kill(process.pid, 'SIGKILL'));       // a blocked read on a serial port would keep node alive, and so may exit
