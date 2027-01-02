// LeapNext-C as a dev ROM choice: the choice, its needs rule, the bundled files against roms/README.md, a boot to its editor, the
// characters C needs from a PC keyboard, a pasted C program arriving as written, and RUN of a small one. The program is read back as the file the
// editor saves on c:. Also a program that prints with printf, and RUN's wait for a key when a program ends outside mode 4.
//   node tests/leapnextc.mjs
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SLOTS, ROM_LABELS, LEAPNEXT_NAMES, leapNextNeeds, machineFor, configFromText, configToText, makeConfig } from '../core/config.js';
import { createDiskHost } from '../app/disk-host.js';
import { createPcKeyboard, PROFILES } from '../app/pc-keyboard.js';
import { pasteChords, createPaste, keyWait, editLine } from '../app/paste.js';
import { manualFor } from '../app/manual-links.js';
import { leapText, checker } from './lib.mjs';

const { check, done } = checker();
const rd = (n) => new Uint8Array(readFileSync(new URL(`../roms/${n}`, import.meta.url)));
const FILES = ['leapnextc-0.rom', 'leapnextc-1.rom', 'leapnextc-banks.bin'];
const base = { rom: 'leapnextc', speed: 1, contention: 'measured', memory: 'stock-48k', video: 'scld', sound: 'ay-8912', extras: 'none' };

// ---- the choice and its needs rule -----------------------------------------------------------------------------
check('LeapNext-C is a ROM choice, with a label and its own name in notes', SLOTS.rom.includes('leapnextc') && ROM_LABELS.leapnextc === 'LeapNext-C (C editor)' && LEAPNEXT_NAMES.leapnextc === 'LeapNext-C');
check('a machine file with the LeapNext-C ROM is accepted', !configFromText(configToText(makeConfig('x', { ...base, memory: 'plus-512k', video: 'scld2' }))).error);
const need = (s) => leapNextNeeds({ ...base, ...s });
check('48K and 128K become 512K, the stock SCLD becomes the SCLD 2', need({}).slots.memory === 'plus-512k' && need({}).slots.video === 'scld2' && need({}).added.length === 2 && need({ memory: 'plus-128k' }).slots.memory === 'plus-512k');
check('1,792K with the SCLD 2 stays, and nothing is said', need({ memory: 'plus-1792k', video: 'scld2' }).added.length === 0 && need({ memory: 'plus-1792k', video: 'scld2' }).slots.memory === 'plus-1792k');
check('its manual link says there is no LeapNext-C manual', manualFor('leapnextc').href === 'manual/index.html' && manualFor('leapnextc').title.includes('no LeapNext-C manual'));

// ---- the files --------------------------------------------------------------------------------------------------
const readme = readFileSync(new URL('../roms/README.md', import.meta.url), 'utf8');
for (const name of FILES) {
  const sha = createHash('sha256').update(rd(name)).digest('hex');
  check(`roms/README.md gives the SHA-256 of ${name}`, readme.includes(sha), sha);
}
check('HOME is 16K, EXROM 8K, the banks eight 8K', rd(FILES[0]).length === 16384 && rd(FILES[1]).length === 8192 && rd(FILES[2]).length === 8 * 8192);

// ---- the machine ------------------------------------------------------------------------------------------------
const roms = { home: rd(FILES[0]), ex: rd(FILES[1]), commands: rd(FILES[2]) };
const slots = { ...base, memory: 'plus-512k', video: 'scld2' };
const wait = keyWait(roms.home), line = editLine(roms.home);
check('the ROM\'s key wait and edit line are found', wait !== null && line !== null, `${JSON.stringify(wait)} ${line}`);
const run = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
// c: is the lab's own host (app/disk-host.js) over a backing that keeps files in a map, a turn later, as the browser's store does.
async function boot() {
  const kept = new Map();
  const disk = await createDiskHost({ write: async (name, bytes) => { kept.set(name, bytes); }, remove: async (name) => kept.delete(name) });
  const m = machineFor(slots, roms, { storageHost: disk });
  run(m, 400);
  return { m, kept };
}

// The 64-column picture read as text, two halves (as tests/leapnext.mjs).
const leapHome = rd('leap-0.rom');
function text(m) {
  const v = m.added.video;
  const half = (first) => {
    v.freeAt(m.bus.ticks);
    const img = new Uint8Array(6912), at0 = v.drawn * 196608;
    for (let row = 0; row < 24; row++) for (let col = 0; col < 32; col++) {
      const r = v.record(row * 64 + first + col);
      for (let k = 0; k < 8; k++) {
        const y = row * 8 + k, at = ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | col;
        let b = 0;
        for (let x = 0; x < 8; x++) if (v.ram[at0 + y * 512 + (first + col) * 8 + x] !== r.paper) b |= 0x80 >> x;
        img[at] = b;
      }
    }
    const ram = new Uint8Array(0x10000); ram.set(img, 0x4000);
    return leapText({ memory: { ram } }, leapHome);
  };
  const l = half(0), r = half(32);
  return l.map((s, i) => (s.padEnd(32) + r[i]).trimEnd());
}

// The lab's paste, run to its end. -> what could not be typed, or 'stuck'.
const turn = () => new Promise((resolve) => setImmediate(resolve));
async function paste(m, source, { profile = PROFILES.leapnextc, clear = line } = {}) {
  const { chords, skipped } = pasteChords(source, profile, { tabStop: 4 });
  const job = createPaste(m, chords, wait, clear);
  for (let i = 0; i < chords.length * 60 + 2000; i++) {
    if (job.step()) { for (let k = 0; k < 60; k++) { m.runFrame(); await turn(); } return skipped.join(''); }
    m.runFrame();
    await turn();
  }
  return 'stuck';
}
// The program as the editor saves it: a fresh name each time.
let saves = 0;
async function saved({ m, kept }, volume = 'c:') {
  const name = `T${++saves}`;
  await paste(m, `save "${volume}${name}"\n`);
  const message = text(m)[23];
  await paste(m, ' ');                                   // the message stays until a key
  const bytes = kept.get(`${name}.C`);
  return { message, text: bytes ? Buffer.from(bytes).toString('latin1') : null, name };
}

const a = await boot();
check('it starts in the chip mode 4 and shows its status row', a.m.added.video.mode === 4 && text(a.m)[23].startsWith('LeapNext-C'), JSON.stringify(text(a.m)[23]));

check('all eight command banks are fitted', a.m.added.memory.romBanks === 8, String(a.m.added.memory.romBanks));

// ---- RUN: compile and run -----------------------------------------------------------------------------------------
const r = await boot();
await paste(r.m, 'int main(void)\n{\n    long a = 100000;\n    return a / 10000 - 3;\n}\n');
await paste(r.m, 'run\n');
for (let i = 0; i < 1000 && !text(r.m)[23].startsWith('EXIT'); i += 50) run(r.m, 50);
check('RUN compiles and runs a program with long: EXIT 7', text(r.m)[23] === 'EXIT 7', JSON.stringify(text(r.m)[23]));

// The library: a program prints, and in mode 4 (where RUN starts it) there is no wait at its end.
const p = await boot();
await paste(p.m, '#include <leap.h>\nint main(void)\n{\n    long a = 100000;\n    printf("N=%d L=%ld S=%s\\n", 42, a, "ok");\n    return 5;\n}\n');
await paste(p.m, 'run\n');
for (let i = 0; i < 1000 && !text(p.m)[23].startsWith('EXIT'); i += 50) run(p.m, 50);
const printed = text(p.m);
check('a program that prints with printf shows its text, then EXIT 5', printed.includes('N=42 L=100000 S=ok') && printed[23] === 'EXIT 5', JSON.stringify(printed.filter((l) => l)));

// A program that ends outside mode 4 keeps its picture until a key; then the editor is back in mode 4 with the report.
const w = await boot();
await paste(w.m, 'int main(void)\n{\n    mode(0);\n    puts("WAITING");\n    return 3;\n}\n');
await paste(w.m, 'run\n');
for (let i = 0; i < 1000 && w.m.added.video.mode === 4; i += 10) run(w.m, 10);
run(w.m, 600);
check('a program ending in mode(0) is still waiting 600 frames later (the chip is not back in mode 4)', w.m.added.video.mode !== 4, `mode ${w.m.added.video.mode}`);
const wpc = createPcKeyboard(w.m.keyboard.matrix, { profile: PROFILES.leapnextc, device: w.m.keyboard });
const space = { key: ' ', code: 'Space', shiftKey: false, repeat: false, preventDefault() {} };
wpc.keyDown(space); run(w.m, 8);
wpc.keyUp(space);
for (let i = 0; i < 1000 && !(w.m.added.video.mode === 4 && text(w.m)[23].startsWith('EXIT')); i += 50) run(w.m, 50);
check('after a key it shows EXIT 3 in mode 4', w.m.added.video.mode === 4 && text(w.m)[23] === 'EXIT 3', `mode ${w.m.added.video.mode} ${JSON.stringify(text(w.m)[23])}`);

// ---- typed on a PC keyboard ------------------------------------------------------------------------------------
const pc = createPcKeyboard(a.m.keyboard.matrix, { profile: PROFILES.leapnextc, device: a.m.keyboard });
function type(key, code, shiftKey = false) {
  const e = { key, code, shiftKey, repeat: false, preventDefault() {} };
  if (shiftKey) pc.keyDown({ ...e, key: 'Shift', code: 'ShiftLeft' });
  pc.keyDown(e); run(a.m, 8);
  pc.keyUp(e);
  if (shiftKey) pc.keyUp({ ...e, key: 'Shift', code: 'ShiftLeft' });
  run(a.m, 8);
}
// A US layout: these places are read by the ROM as the new keys.
type('{', 'BracketLeft', true); type('}', 'BracketRight', true); type('|', 'Backslash', true); type('~', 'Backquote', true);
type('[', 'BracketLeft'); type(']', 'BracketRight'); type('\\', 'Backslash');
// Other layouts: the same characters at places with no new key, so SYMBOL SHIFT types them.
for (const [i, ch] of [...'{}|~[]\\'].entries()) type(ch, `Digit${i + 1}`);
type('Enter', 'Enter');
const typed = await saved(a);
check('{ } | ~ [ ] \\ reach the editor, from US places and from other places', typed.message.startsWith('SAVED') && typed.text === '{}|~[]\\{}|~[]\\\n', `${typed.message} ${JSON.stringify(typed.text)}`);

// ---- a pasted program ------------------------------------------------------------------------------------------
const PROGRAM = `#include <stdio.h>

/* nested blocks */
int main(void)
{
    int a[4] = {1, 2, 3, 4};
    char c = '\\\\';

    for (int i = 0; i < 4; i++) {
        if (a[i] & 1 || !(a[i] ^ ~0)) {
            a[i] |= 2;
        } else {
            while (a[i] > 0) {
                a[i]--;
            }
        }
    }

  return a[0] ? 1 : 0;   // odd indent, and a comment that goes past the sixty-four columns of one screen row
}

struct s {
    int x;
};
`;
const b = await boot();
const skipped = await paste(b.m, PROGRAM);
const got = await saved(b);
check('a pasted program with nested blocks and } lines arrives as written', skipped === '' && got.text === PROGRAM, `${skipped} ${got.message} ${JSON.stringify(got.text)}`);

const c = await boot();
await paste(c.m, 'void f(void) {\r\n\tif (x) {\r\n\t\ty();\r\n');        // ends inside two blocks: the edit line shows an indent
await paste(c.m, '\t}\r\n}\r\n');                                          // a second paste onto it
const two = await saved(c);
check('CRLF and tabs, and a second paste onto an indented empty line', two.text === 'void f(void) {\n    if (x) {\n        y();\n    }\n}\n', JSON.stringify(two.text));

// A fragment pasted where the editor shows an indent: its first line keeps it (and any spaces typed there), later lines are as written.
const e = await boot();
await paste(e.m, 'void f() {\n');
await paste(e.m, 'foo();\n}\n');
await paste(e.m, 'void g() {\n');
await paste(e.m, '  ', { clear: null });                            // two spaces as typed after the indent: nothing is emptied
await paste(e.m, 'bar();\n}\n');
const part = await saved(e);
check('a fragment keeps the editor\'s indent and the typed spaces on its first line', part.text === 'void f() {\n    foo();\n}\nvoid g() {\n      bar();\n}\n', JSON.stringify(part.text));

const d = await boot();
await paste(d.m, 'int f() {\n}\n', { clear: null });
const wrong = await saved(d);
check('control: without the emptying, the } line takes the editor\'s indent', wrong.text === 'int f() {\n    }\n', JSON.stringify(wrong.text));
check('control: Leap\'s profile cannot type { } | ~ [ ] \\', pasteChords('{}|~[]\\', PROFILES.leap).skipped.join('') === '{}|~[]\\');

// ---- files on c: and m: ----------------------------------------------------------------------------------------
await paste(b.m, 'new\n');
await paste(b.m, `load "c:${got.name}"\n`);
const loaded = text(b.m)[23];
await paste(b.m, ' ');
const again = await saved(b);
check('LOAD from c: brings the program back', loaded.startsWith('LOADED') && again.text === PROGRAM, `${loaded} ${JSON.stringify(again.text)}`);
await paste(b.m, 'save "m:t"\n');
const onM = text(b.m)[23];
await paste(b.m, ' ');
await paste(b.m, 'new\n');
await paste(b.m, 'load "m:t"\n');
const fromM = text(b.m)[23];
await paste(b.m, ' ');
const fromMtext = await saved(b);
console.log(`m: without a format: SAVE said ${JSON.stringify(onM)}, LOAD said ${JSON.stringify(fromM)}, program ${fromMtext.text === PROGRAM ? 'back' : 'not back'}`);
done();
