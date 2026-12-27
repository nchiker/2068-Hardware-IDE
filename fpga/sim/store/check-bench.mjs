// Ours (storage S1), MIT. Runs the card write check image (out/fpga/store/card-check.bin) on core/z80.js, 1x, with the ports of the boot program it uses ($C1, $C3,
// keys, border) and the byte-level card of fpga/sim/boot/boot-bench.mjs. Keys are pressed when the screen shows a line. It imports nothing under fpga/rtl.
"use strict";
import { createZ80 } from '../../../core/z80.js';
import { makeCard } from '../boot/boot-bench.mjs';
import { checkScreenText as screenText } from '../boot/menu-text.mjs';
import { crc16Byte } from './bench.mjs';

const FRAME_T = 58688;

// opts: bin, card (a card object from makeCard, kept over runs), script [{ when: text on screen, key: 'Y'|'P'|'I'|'SPACE'|null, do: (card, run) => }] run in order,
// maxT, resetAt: (run) => true to stop as the reset button would, record: true to keep every CS change and byte
export function runCheck(o) {
  const mem = new Uint8Array(65536), card = o.card ?? makeCard(o.cardOptions);
  const R = { T: 0, fail: [], text: () => screenText(mem), card, frames: 0, halted: false, trace: [], step: 0, writesAtPull: null };
  let T = 0, busyUntil = 0, fast = false, rx = 0xFF, cs = false, nextInt = FRAME_T, key = null, keyUntil = 0, ctl = 0, crc = 0;
  if (!o.byteBusy) card.now = () => T;      // byteBusy: busy counted in bytes, as the C++ model counts it (for the replay)
  R.mark = (s) => R.trace.push(s);
  const KEYS = { Y: [0xDF, 0x10], P: [0xDF, 0x01], I: [0xDF, 0x04], SPACE: [0x7F, 0x01] };
  const bus = {
    fetch(a) { T += 4; if (a >= o.bin.length) R.fail.push('opcode at ' + a.toString(16)); return o.bin[a] ?? 0xFF; },
    read(a) { T += 3; return a < 0x4000 ? o.bin[a] ?? 0xFF : mem[a]; },
    write(a, v) { T += 3; if (a < 0x4000 || a >= 0x8000) R.fail.push('write to ' + a.toString(16)); else mem[a] = v; },
    idle(a, n) { T += n; },
    ack() { T += 7; return 0xFF; },
    in(p) {
      T += 4; const lo = p & 255;
      if (lo === 0xC1) return rx;
      if (lo === 0xC3) return (T < busyUntil ? 0x80 : 0) | (fast ? 2 : 0) | (cs ? 1 : 0);
      if (lo === 0xFE) { const hi = p >> 8; return key && KEYS[key][0] === hi ? 0xFF & ~KEYS[key][1] : 0xFF; }
      R.fail.push('IN ' + p.toString(16)); return 0xFF;
    },
    out(p, v) {
      T += 4; const lo = p & 255;
      if (lo === 0xC1) {
        if (T < busyUntil) R.fail.push('$C1 written while busy');
        if (ctl & 0x20) { v = (crc >> 8) ^ (ctl & 0x40 ? 0xFF : 0); crc = (crc << 8) & 0xFFFF; } else crc = crc16Byte(crc, v);
        rx = card.exchange(v); busyUntil = T + (fast ? 4 : 72); if (o.record) R.trace.push('b' + v + ' ' + rx); }
      else if (lo === 0xC3) { ctl = v; if (v & 0x10) crc = 0; cs = !!(v & 1); fast = !!(v & 2); card.select(cs); if (o.record) R.trace.push('s' + (cs ? 1 : 0)); }
      else if (lo !== 0xFE) R.fail.push('OUT ' + p.toString(16));
    },
  };
  const cpu = createZ80(bus);
  R.cpu = cpu;
  const script = [...(o.script ?? [])], maxT = o.maxT ?? 3e8;
  let checkAt = 0, haltAt = Infinity;
  while (T < maxT && T < haltAt && !R.fail.length) {
    if (T >= nextInt) { if (cpu.irq()) { R.frames++; nextInt += FRAME_T; } else nextInt = T + 32; }
    cpu.step();
    if (o.resetAt && o.resetAt(R)) { R.reset = true; break; }
    if (T < checkAt) continue;
    checkAt = T + 20000;
    if (key && T > keyUntil) key = null;
    const screen = screenText(mem).join('\n');
    if (script.length && screen.includes(script[0].when)) { const s = script.shift(); R.step++; s.do?.(card, R); if (s.key) { key = s.key; keyUntil = T + 2000000; } }
    if (haltAt === Infinity && /STOP:|DONE\. PASS/.test(screen)) { R.halted = true; haltAt = T + 400000; }      // the line is still being printed
  }
  R.T = T; R.mem = mem; R.cpu = cpu;
  return R;
}
