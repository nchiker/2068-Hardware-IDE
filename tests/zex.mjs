// Frank Cringle's instruction exercisers (ZEXDOC / ZEXALL, GPL-2.0) on core/z80.js. The program is fetched
// into test-data/zex/ and run as data for the emulated CPU; it is not part of this repository.
//   node tests/zex.mjs [zexall|zexdoc]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createZ80 } from '../core/z80.js';

const name = process.argv[2] ?? 'zexall';
if (!['zexall', 'zexdoc'].includes(name)) throw new Error('zexall or zexdoc');
const SHA = '319f7f9';
const dir = new URL('../test-data/zex/', import.meta.url), file = new URL(name + '.com', dir);
if (!existsSync(file)) {
  const res = await fetch(`https://raw.githubusercontent.com/agn453/ZEXALL/${SHA}/${name}.com`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

const ram = new Uint8Array(0x10000);
ram.set(readFileSync(file), 0x100);
ram[5] = 0xC9;                                    // the CP/M call returns at once; it is handled below
ram[6] = 0x00; ram[7] = 0xF0;                     // top of memory, which the exerciser uses as its stack
let t = 0;
const cpu = createZ80({
  fetch: (a) => { t += 4; return ram[a]; }, read: (a) => { t += 3; return ram[a]; },
  write: (a, v) => { t += 3; ram[a] = v; }, idle: (a, n) => { t += n; },
  in: () => { t += 4; return 0xFF; }, out: () => { t += 4; }, ack: () => 0xFF,
});
const s = cpu.state;
s.pc = 0x100;
const started = Date.now();
let out = '', line = '', instructions = 0;
const print = (text) => {
  out += text; line += text;
  const lines = line.split('\n'); line = lines.pop();
  for (const l of lines) console.log(l.replace(/\r/g, ''));
};
while (s.pc !== 0) {
  if (s.pc === 5) {
    if (s.c === 2) print(String.fromCharCode(s.e));
    else if (s.c === 9) {
      for (let a = (s.d << 8) | s.e; ram[a] !== 0x24; a = (a + 1) & 0xFFFF) print(String.fromCharCode(ram[a]));
    }
  }
  cpu.step();
  instructions++;
}
if (line) console.log(line);
const seconds = (Date.now() - started) / 1000;
const ok = (out.match(/ OK/g) ?? []).length, bad = (out.match(/ERROR/g) ?? []).length;
console.log(`\n${name}: ${ok} OK, ${bad} ERROR; ${instructions} instructions, ${t} T in ${seconds.toFixed(0)} s ` +
  `(${(t / seconds / 3528000).toFixed(0)}x a 3.528 MHz Z80, CPU alone)`);
process.exit(bad === 0 && ok === 67 ? 0 : 1);
