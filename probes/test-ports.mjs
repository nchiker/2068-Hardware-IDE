// Check the port probe on our machine: the stock ROM loads the real .wav through the EAR bit; then, with made-up
// add-ons fitted on the candidate ports, the probe must report what each does.
//   node probes/build.mjs ports && node probes/test-ports.mjs
import { readFileSync } from 'node:fs';
import { createMachine } from '../core/machine.js';
import { MASTER_HZ, FRAME_HZ } from '../core/clock.js';
import { homeRom, exRom, screenText, checker } from '../tests/lib.mjs';

const { check, done } = checker();
const SECOND = process.argv.includes('--second');            // tapes/ports2.wav: $37 and $6F
const wav = readFileSync(new URL(`../tapes/${SECOND ? 'ports2' : 'ports'}.wav`, import.meta.url));
const samples = wav.subarray(44), rate = wav.readUInt32LE(24);

// A made-up add-on decoding one low byte.
function addOn(port, { stores = false, onWrite = () => {}, reads = null } = {}) {
  let bus, held = 0xFF;
  return {
    name: 'test add-on',
    ports: [{ mask: 0xFF, value: port, read: true, write: true }],
    attach(b) { bus = b; },
    portRead: () => (stores ? held : reads ?? 0xFF),
    portWrite(p, v, tick) { held = v; onWrite(bus, v, tick); },
  };
}

function run(extra) {
  // The probe runs from the tape, as on the real machine. An add-on is fitted after loading, so that it cannot
  // disturb the load itself.
  const m = createMachine({ homeRom, exRom, extra });
  const frames = (n) => { for (let i = 0; i < n; i++) m.runFrame(); };
  const press = (...keys) => {
    for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b);
    frames(6); m.keyboard.matrix.fill(0x1F); frames(6);
  };
  frames(300);
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);        // LOAD "" ENTER
  frames(30);
  const start = m.bus.ticks;
  m.keyboard.ear = (port, tick) => { const i = Math.floor((tick - start) * rate / MASTER_HZ); return i < samples.length && samples[i] > 128 ? 1 : 0; };
  frames(Math.ceil(samples.length / rate * FRAME_HZ) + 300);
  return screenText(m);
}
const block = (text, row) => text.slice(row, row + 7).join(' | ').replace(/ +/g, ' ');

console.log('== a plain TS2068');
let text = run([]);
console.log(text.map((l) => '  | ' + l).join('\n'));
check('the control: the sound chip stores all four values, so the test can see a store', text[2].endsWith('4 OF 4') && text[3] === 'THE TEST CAN SEE A STORE', text[2]);
for (const [row, port] of SECOND ? [[5, '37'], [13, '6F']] : [[5, '27'], [13, '2F']]) {
  check(`port $${port}: reads FF, stores nothing, disturbs nothing`,
    text[row] === `PORT $${port}` && /READS +FF FF FF FF/.test(text[row + 1]) && text[row + 2].endsWith('0 OF 4')
    && [3, 4, 5, 6].every((i) => text[row + i].endsWith('UNCHANGED')), block(text, row));
}
check('it returned to BASIC', text.some((l) => l.includes('STOP statement')));

if (SECOND) { done(); process.exit(); }                    // the add-on checks below are for $27 and $2F
console.log('\n== add-ons: one that stores on $27, one that answers reads on $2F');
text = run([addOn(0x27, { stores: true }), addOn(0x2F, { reads: 0x42 })]);
check('a port that stores is reported', text[7].endsWith('4 OF 4'), block(text, 5));
check('a port that answers reads shows what it returns', /READS +42 42 42 42/.test(text[14]), block(text, 13));

console.log('\n== add-ons whose writes disturb the machine');
text = run([addOn(0x27, { onWrite: (bus) => { bus.map.write[5][0] = 1; } })]);
check('a write that changes memory is not noticed outside the area watched (a limit, stated)', text[11].endsWith('UNCHANGED'));
text = run([addOn(0x27, { onWrite: (bus, v) => { bus.map.write[2][0x1000] = v; } })]);
check('a write that changes the watched memory is reported', text[11].endsWith('CHANGED') && !text[11].endsWith('UNCHANGED'), text[11]);
text = run([addOn(0x2F, { onWrite: (bus, v, tick) => { const sound = bus.devices.find((d) => d.name === 'sound'); sound.portWrite(0xF6, v, tick); } })]);
check('a write that reaches the sound chip is reported', text[18].includes('SOUND REG') && !text[18].endsWith('UNCHANGED'), text[18]);
text = run([addOn(0x27, { onWrite: (bus, v, tick) => { bus.devices.find((d) => d.isVideo).portWrite(0xFF, 0x40, tick); } })]);
check('a write that changes port $FF is reported', !text[9].endsWith('UNCHANGED') && text[9].includes('FF'), text[9]);
done();
