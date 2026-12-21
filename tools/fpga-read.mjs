// Ours, MIT. Reads the SDRAM tester's serial report from the Tang Nano 20K (ts_uart_tx.v, 115200 baud, 8N1) and prints it.
// Usage: node tools/fpga-read.mjs [PORT ...] [--wait SECONDS] [--raw] [--text [--all]] [--machine [--all]]
//   --machine: the stock machine's report (F5, ts_report.v, brief 4.4): from the line "TS2068 FPGA" to the empty line, 20 lines of 32 characters since F10 (18 since F9, 16 since F7) (13 before; one more, the SET line, with CLOCK BAD; the ROM, IMG and P71 lines follow HD); prints the first whole block, or with --all every one.
//   --text: for the clock tests (modes 5 and 6 of the test pattern, F-37): the report is the screen's ten text rows (32 characters each, then an empty line), sent once a second, starting with
//   the row "TS2068 HARDWARE LAB". Prints the first whole one (about 30 ms of serial time) and exits; with --all it prints every one that arrives until --wait is up (use --wait 330 for a five-minute watch),
//   each ended by a line of dashes. Exit 0 if one came, 1 if not.
//   No PORT: every /dev/ttyUSB* is listened to at once (the BL616 shows two; one carries the FPGA's UART). --wait: how long to wait for one whole report (default 120; the sweeps
//   take a while after loading, nothing is sent until the tester is done). Prints the first whole report: the result bus as hex, then the 27 screen lines. Exit 0 if one came, 1 if not.
"use strict";
import { createReadStream, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2); let wait = 120, raw = false, text = false, all = false, machine = false; const ports = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '--wait') wait = Number(args[++i]); else if (args[i] === '--raw') raw = true; else if (args[i] === '--text') text = true; else if (args[i] === '--machine') { text = true; machine = true; } else if (args[i] === '--all') all = true; else ports.push(args[i]); }
if (!ports.length) for (const f of readdirSync('/dev').filter((n) => /^ttyUSB\d+$/.test(n)).sort()) ports.push('/dev/' + f);
if (!ports.length) { console.log('no /dev/ttyUSB* found (is the board plugged in?)'); process.exit(1); }
const nbytes = {};      // bytes that arrived per port, for the timeout message
for (const p of ports) { nbytes[p] = 0; const u = spawnSync('fuser', [p]); if (u.status === 0) console.log(p + ': another program has it open (pid ' + String(u.stdout).trim() + '): its bytes may be taken from this read; stop it first'); }
const listen = (port) => new Promise((done) => {
  const s = spawnSync('stty', ['-F', port, '115200', 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl']);
  if (s.status !== 0) { console.log(port + ': stty failed: ' + String(s.stderr).trim()); done(null); return; }
  let buf = ''; const st = createReadStream(port, { encoding: 'latin1' });
  const timer = setTimeout(() => { st.destroy(); done(null); }, wait * 1000);
  st.on('error', (e) => { console.log(port + ': ' + e.message); clearTimeout(timer); done(null); });
  st.on('data', (d) => {
    nbytes[port] += d.length; buf += d; if (raw) process.stdout.write(d);
    if (text) {                                    // the clock tests' report: from the first row to the empty line; a block cut at its start (the port opened mid-report) has no first row and is skipped
      for (;;) {
        const a = buf.indexOf(machine ? 'TS2068 FPGA ' : 'TS2068 HARDWARE LAB'), b = a < 0 ? -1 : buf.indexOf('\n\n', a);
        if (a < 0 || b < 0) break;
        const rows = buf.slice(a, b).split('\n'); buf = buf.slice(b + 2);
        const ok = (machine ? [13, 14, 16, 17, 18, 19].includes(rows.length) : rows.length === 10) && rows.every((r) => r.length === 32);
        const block = (ok ? '' : '(INCOMPLETE: ' + rows.length + ' rows) ') + rows.map((r) => r.replace(/\s+$/, '')).join('\n');
        if (!all) { clearTimeout(timer); st.destroy(); done({ port, text: block, plain: true }); return; }
        console.log(block + '\n' + '-'.repeat(32));
      }
      return;
    }
    const a = buf.indexOf('RES '), b = a < 0 ? -1 : buf.indexOf('\n\n', a);
    if (a >= 0 && b >= 0) { clearTimeout(timer); st.destroy(); done({ port, text: buf.slice(a, b + 1) }); }
  });
});
if (text && all) { await new Promise((res) => { let n = ports.length; for (const p of ports) listen(p).then(() => { if (--n === 0) res(); }); setTimeout(res, wait * 1000 + 2000); }); process.stdout.write('', () => process.kill(process.pid, 'SIGKILL')); await new Promise(() => {}); }
const got = await new Promise((res) => { let n = ports.length; for (const p of ports) listen(p).then((x) => { if (x) res(x); else if (--n === 0) res(null); }); setTimeout(() => res(null), wait * 1000 + 2000); });
if (!got) { console.log('no report in ' + wait + ' s; tried ' + ports.map((p) => p + ' (' + nbytes[p] + ' bytes arrived)').join(', ')); process.exit(1); }       // exit by hand: a blocked read on a serial port would keep node alive
if (got.plain) { console.log('port ' + got.port); console.log(got.text); process.stdout.write('', () => process.kill(process.pid, 'SIGKILL')); await new Promise(() => {}); }
const lines = got.text.split('\n'); const hex = lines[0].slice(4);
console.log('port ' + got.port + (hex.length === 84 && lines.length === 29 ? '' : ' (INCOMPLETE: ' + hex.length + ' hex digits, ' + (lines.length - 1) + ' rows)'));
console.log('RES ' + hex);
for (const l of lines.slice(1)) console.log(l.replace(/\s+$/, ''));
process.stdout.write('', () => process.kill(process.pid, 'SIGKILL'));       // a blocked read on a serial port would keep node alive, and so may exit
