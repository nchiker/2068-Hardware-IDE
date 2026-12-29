// Ours, MIT. Sends mouse frames (57 AB 03 buttons x y, fpga/PICO_BRIDGE.md) over the key stream of pin 70, beside tools/fpga-keys.mjs: what the Pico would send on pin 71.
// Only a --lean (debug) build (node fpga/build/build.mjs ts --lean) reads pin 70; the release build does not, so this checks the machine and not the bitstream to be accepted.
// A --lean build reads pin 70 only, not the Pico's pin 71: no USB keyboard or mouse works on it.
//   node tools/fpga-mouse.mjs X Y [left] [right]     the position (0-255 each) and the buttons held
//   node tools/fpga-mouse.mjs none                   no mouse (FF FF FF)
//   options: --port /dev/ttyUSB1
"use strict";
import { spawnSync } from 'node:child_process';
import { openSync, writeSync, closeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The six bytes. none: true for "no mouse". With a mouse y is never sent as FF (it goes as FE), as the Pico does.
export function mouseFrame({ x = 0xFE, y = 0xFE, left = false, right = false, none = false } = {}) {
  if (none) return [0x57, 0xAB, 0x03, 0xFF, 0xFF, 0xFF];
  for (const v of [x, y]) if (!Number.isInteger(v) || v < 0 || v > 255) throw new Error('x and y are 0 to 255, not ' + v);
  const buttons = 0xFF ^ ((left ? 2 : 0) | (right ? 1 : 0));
  return [0x57, 0xAB, 0x03, buttons, x, y === 0xFF ? 0xFE : y];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--port'), port = i < 0 ? '/dev/ttyUSB1' : args.splice(i, 2)[1];
  let frame;
  try {
    if (args[0] === 'none') frame = mouseFrame({ none: true });
    else {
      if (args.length < 2 || args.slice(2).some((a) => a !== 'left' && a !== 'right')) throw new Error('usage: node tools/fpga-mouse.mjs X Y [left] [right] | none  [--port /dev/ttyUSB1]');
      frame = mouseFrame({ x: Number(args[0]), y: Number(args[1]), left: args.includes('left'), right: args.includes('right') });
    }
  } catch (e) { console.log(e.message); process.exit(2); }
  const s = spawnSync('stty', ['-F', port, '115200', 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl']);
  if (s.status !== 0) { console.log(port + ': stty failed: ' + String(s.stderr).trim()); process.exit(1); }
  const fd = openSync(port, 'w'); writeSync(fd, Buffer.from(frame)); closeSync(fd);
  console.log('sent ' + frame.map((b) => b.toString(16).padStart(2, '0')).join(' '));
}
