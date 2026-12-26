// Ours (send from the PC, fpga/SEND.md), MIT. Builds the program the tool sends to the menu: sjasmplus -> out/fpga/send/SEND.BIN (at $8000). Fails when it has DD or FD followed by 03, 0B, 13 or 1B (T80's bug, F-19 (a))
// or is over 12K (its buffers are at $B000).
//   node fpga/build/send.mjs        or  import { buildSend } from './send.mjs'
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fontBytes } from './boot.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const SEND_OUT = ROOT + 'out/fpga/send/';
export function buildSend({ defines = [], name = 'SEND' } = {}) {
  mkdirSync(SEND_OUT, { recursive: true });
  const f = fontBytes(); let inc = '';
  for (let i = 0; i < f.length; i += 8) inc += '        db ' + Array.from(f.subarray(i, i + 8)).map((b) => '$' + b.toString(16).padStart(2, '0')).join(',') + '\n';
  writeFileSync(SEND_OUT + 'font.inc', inc);
  const raw = SEND_OUT + name + '.raw';
  execFileSync('sjasmplus', ['--nologo', '--msg=war', '-DSD_CRC', ...defines.map((d) => '-D' + d), '--raw=' + raw, '--lst=' + SEND_OUT + name + '.lst', '--sym=' + SEND_OUT + name + '.sym', '-I' + SEND_OUT, '-I' + ROOT + 'fpga/send', '-I' + ROOT + 'fpga/store', '-I' + ROOT + 'fpga/boot', ROOT + 'fpga/send/send.asm'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const bin = readFileSync(raw);
  if (bin.length > 0x3000) throw new Error('the send program is ' + bin.length + ' bytes, over 12K');
  for (let i = 0; i + 1 < bin.length; i++) if ((bin[i] === 0xDD || bin[i] === 0xFD) && [0x03, 0x0B, 0x13, 0x1B].includes(bin[i + 1])) throw new Error('DD/FD followed by ' + bin[i + 1].toString(16) + ' at ' + i.toString(16));
  writeFileSync(SEND_OUT + name + '.BIN', bin);
  return { bin };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('send program: ' + buildSend().bin.length + ' bytes');
