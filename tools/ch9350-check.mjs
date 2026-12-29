// Ours, MIT. Checks what a Pico (or a CH9350 module) sends on its UART: the keyboard and mouse frames of fpga/PICO_BRIDGE.md (F-42, F-47), with no FPGA.
//   node tools/ch9350-check.mjs --port /dev/ttyUSB0 [--seconds 60] [--gap-ms 2]
// Wire a 3.3 V USB-serial adapter's RX to the Pico's GP0 (UART0 TX) and its GND to the Pico's GND. 115,200 8N1. Press keys; each frame is checked and the 2068 keys it gives are printed.
// Checked per frame: 57 AB header, type 01 (keyboard, 8 bytes) or 03 (our mouse, 3 bytes: buttons x y), each byte within --gap-ms (default 2) of the one before, reserved byte 0, usages the table knows. A developer frame (57 AB 8x) is an error: the Pico never sends one.
// Gaps are read from the time bytes arrive at this computer: a USB-serial adapter may hold bytes back and show a false slow byte (set its latency timer to 1 ms; adapter behaviour: unknown).
// The key names come from fpga/gen-keys.mjs, the same table the FPGA has.
"use strict";
import { spawnSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeTable, keysFrom, USAGES } from '../fpga/gen-keys.mjs';
import { MATRIX_KEY } from '../app/pc-keyboard.js';

const NAME = Object.fromEntries(Object.entries(MATRIX_KEY).map(([n, k]) => [k.row + ',' + k.bit, n]));
const hex = (b) => b.toString(16).toUpperCase().padStart(2, '0');

// bytes: [{ t (ms), b }]. Returns one result per frame or fault: { ok, text }. A fault restarts the parser, as ts_keyframe does.
export function checkBytes(bytes, { gapMs = 2, table = makeTable() } = {}) {
  const out = []; let st = 0, frame = [], last = 0, need = 8;
  const fault = (m) => { out.push({ ok: false, text: 'BAD  ' + m }); st = 0; frame = []; };
  const finish = () => {
    const mods = frame[0], reserved = frame[1], us = frame.slice(2), notes = [];
    if (reserved !== 0) notes.push('reserved byte is ' + hex(reserved) + ', not 00');
    for (const u of us) {
      if (u >= 1 && u <= 3) notes.push('usage ' + hex(u) + ' is a rollover error: the machine ignores it');
      else if (u && !USAGES[u]) notes.push('usage ' + hex(u) + ' is not on the table: the machine ignores it');
    }
    const keys = [...keysFrom(table, mods, us)].map((k) => NAME[k]).sort();
    out.push({ ok: true, text: 'ok   57 AB 01 ' + frame.map(hex).join(' ') + '  ->  ' + (keys.length ? keys.join(' + ') : '(no key)') + (notes.length ? '   note: ' + notes.join('; ') : '') });
    st = 0; frame = [];
  };
  const mouseFrame = () => {
    const [buttons, x, y] = frame, notes = [];
    let what;
    if (buttons === 0xFF && x === 0xFF && y === 0xFF) what = 'no mouse';
    else {
      if ((buttons & 0xFC) !== 0xFC) notes.push('button bits 2-7 are not all 1');
      const down = [buttons & 2 ? '' : 'left', buttons & 1 ? '' : 'right'].filter(Boolean);
      what = 'x=' + x + ' y=' + y + ' buttons: ' + (down.length ? down.join(' + ') : 'none');
    }
    out.push({ ok: true, text: 'ok   57 AB 03 ' + frame.map(hex).join(' ') + '  ->  mouse ' + what + (notes.length ? '   note: ' + notes.join('; ') : '') });
    st = 0; frame = [];
  };
  for (const { t, b } of bytes) {
    if (st >= 2 && t - last > gapMs) { const n = st === 2 ? 'after 57 AB' : 'after ' + frame.length + ' of ' + need + ' report bytes'; fault('slow byte ' + hex(b) + ' (' + (t - last).toFixed(1) + ' ms since the one before, limit ' + gapMs + ' ms), ' + n + ': frame dropped'); }
    else if (st === 1 && t - last > gapMs) st = 0;   // a late AB is not part of a frame
    last = t;
    if (st === 0) { if (b === 0x57) st = 1; else out.push({ ok: false, text: 'BAD  byte ' + hex(b) + ' outside a frame (a frame starts 57 AB)' }); }
    else if (st === 1) { if (b === 0xAB) st = 2; else if (b !== 0x57) fault('header: 57 then ' + hex(b) + ', not AB'); }
    else if (st === 2) {
      if (b === 0x01 || b === 0x03) { st = 3; need = b === 0x01 ? 8 : 3; }
      else if (b >= 0x80) fault('developer frame 57 AB ' + hex(b) + ': the Pico must never send these (they reset the machine, play the tape, dump the screen)');
      else fault('frame type ' + hex(b) + ' is not 01 or 03');
    } else { frame.push(b); if (frame.length === need) (need === 8 ? finish : mouseFrame)(); }
  }
  if (st >= 2) out.push({ ok: false, text: 'BAD  short frame at the end: ' + (st === 2 ? 'no report bytes' : frame.length + ' of ' + need + ' report bytes') });
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
  const port = opt('--port', null), seconds = Number(opt('--seconds', 60)), gapMs = Number(opt('--gap-ms', 2));
  if (!port) { console.log('usage: node tools/ch9350-check.mjs --port /dev/ttyUSBn [--seconds 60] [--gap-ms 2]'); process.exit(2); }
  const s = spawnSync('stty', ['-F', port, '115200', 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl', 'min', '0']);
  if (s.status !== 0) { console.log(port + ': stty failed: ' + String(s.stderr).trim()); process.exit(1); }
  console.log('listening on ' + port + ' for ' + seconds + ' s: press keys on the keyboard plugged into the Pico');
  const t0 = process.hrtime.bigint(); const all = []; let printed = 0, bad = 0, good = 0;
  const rs = createReadStream(port);
  rs.on('data', (d) => { const t = Number(process.hrtime.bigint() - t0) / 1e6; for (const b of d) all.push({ t, b }); });
  // the results so far are printed as they come; a frame still arriving is not judged until the end
  const show = (final) => {
    let r = checkBytes(all, { gapMs });
    if (!final && r.length && r[r.length - 1].text.startsWith('BAD  short frame at the end')) r = r.slice(0, -1);
    for (; printed < r.length; printed++) { console.log(r[printed].text); if (r[printed].ok) good++; else bad++; }
  };
  const tick = setInterval(() => show(false), 300);
  setTimeout(() => {
    clearInterval(tick); rs.destroy(); show(true);
    console.log(printed ? good + ' good frame(s), ' + bad + ' fault(s)' : 'nothing received: check the wiring (Pico GP0 to the adapter RX, common GND), the baud (115,200) and that a key was pressed');
    process.exit(bad || !printed ? 1 : 0);
  }, seconds * 1000);
}
