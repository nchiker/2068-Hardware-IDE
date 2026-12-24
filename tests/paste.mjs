// Paste (app/paste.js): text typed into the real ROMs arrives whole.   node tests/paste.mjs
import { readFileSync } from 'node:fs';
import { createMachine } from '../core/machine.js';
import { machineFor } from '../core/config.js';
import { PROFILES } from '../app/pc-keyboard.js';
import { pasteChords, keyWait, createPaste } from '../app/paste.js';
import { bootedMachine, screenText, leapText, checker } from './lib.mjs';

const { check, done } = checker();
const rd = (n) => new Uint8Array(readFileSync(new URL(`../roms/${n}`, import.meta.url)));
const leapHome = rd('leap-0.rom'), nextHome = rd('leapnext-0.rom');

// ---- the key presses ------------------------------------------------------------------------------------
{
  const n = (text, profile, options) => { const r = pasteChords(text, profile, options); return `${r.chords.length}:${r.skipped.join('')}`; };
  check('CR LF is one ENTER, a tab a space', n('a\r\nb\r\tc', PROFILES.leap) === '6:', n('a\r\nb\r\tc', PROFILES.leap));
  check('what a Leap ROM cannot type is skipped and listed', n('a[é]{b', PROFILES.leap) === '2:[é]{', n('a[é]{b', PROFILES.leap));
  check('the classic ROM has [ ] \\ { } in Extended Mode, and no | ~', n('[]\\{}|~', PROFILES.classic) === '10:|~', n('[]\\{}|~', PROFILES.classic));
  check('characters the ROM lacks, and line indents, can be left out', n('  ^a\n  b c', PROFILES.leap, { without: '^', trimIndent: true }) === '5:^');
  check('both Leap ROMs have the wait loop paste watches; the stock ROM does not', keyWait(nextHome) !== null && keyWait(leapHome) !== null && keyWait(rd('ts2068-0.rom')) === null);
}

function run(m, wait, text, profile, options) {
  const { chords, skipped } = pasteChords(text, profile, options), job = createPaste(m, chords, wait);
  let frames = 0;
  while (frames < 100000) { const over = job.step(); m.runFrame(); frames++; if (over) break; }
  for (let i = 0; i < 120; i++) m.runFrame();
  return { frames, total: chords.length, sent: job.sent, skipped };
}

// ---- LeapNext --------------------------------------------------------------------------------------------
function leapNext() {
  const m = machineFor({ rom: 'leapnext', speed: 1, contention: 'measured', memory: 'plus-512k', video: 'scld2', sound: 'ay-8912', extras: 'none' },
    { home: nextHome, ex: rd('leapnext-1.rom'), commands: rd('leapnext-banks.bin') });
  for (let i = 0; i < 400; i++) m.runFrame();
  return m;
}
// Its 64-column editor read as two halves, as tests/leapnext.mjs does.
function nextText(m) {
  const v = m.added.video;
  function half(first) {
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
  }
  const l = half(0), r = half(32);
  return l.map((line, i) => (line.padEnd(32) + r[i]).trimEnd());
}
const NEXT = { trimIndent: true };
{
  const lines = ['DIM s(8,4)', 'BLOCK 0,0,15,15 : GRAB 0,0,0 : CLS', 'FOR i=0 TO 7', 's(i,0)=i*24 : s(i,1)=i*16 : s(i,2)=2 : s(i,3)=1',
    'SPRITE i,s(i,0),s(i,1),0', 'NEXT i', 'a: MOVE s(,) : PAUSE 1 : GOTO a', 'PRINT "aaaa bbbb  ll00 !@#$%&\'()_<>;\"^-+=:?/*,."',
    'REM MiXed CASE zzZZ', 'PRINT "' + 'abcdefghij'.repeat(12) + '"'];
  const m = leapNext(), r = run(m, keyWait(nextHome), `new\n${lines.join('\n')}\n`, PROFILES.leap, NEXT);
  const got = nextText(m).slice(0, 22).join('').replace(/ /g, ''), want = lines.join('').replace(/ /g, '');
  check('LeapNext: a program with repeats, capitals, symbols and a long line arrives', r.sent === r.total && got === want, got === want ? `${r.total} keys, ${r.frames} frames` : got);
  check('LeapNext: no more than 4 frames a key', r.frames < r.total * 4, `${r.frames} frames, ${r.total} keys`);
}
// Every large byte array the machine has, as text: LeapNext keeps the program's lines in banked RAM.
function memoryText(m) {
  const seen = new Set(), found = [];
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || seen.has(o) || depth > 3) return;
    seen.add(o);
    if (o instanceof Uint8Array) { if (o.length >= 8192) found.push(Buffer.from(o).toString('latin1')); return; }
    for (const k of Object.keys(o)) walk(o[k], depth + 1);
  };
  walk(m.memory, 0); walk(m.added, 0);
  return found;
}
{
  // Longer than the screen, so the editor's work after ENTER grows. Then a command, and a line typed behind it.
  const lines = Array.from({ length: 60 }, (_, i) => `s=s+${1000 + i} : REM aa zz !! L${i}e`);
  const m = leapNext(), r = run(m, keyWait(nextHome), `new\n${lines.join('\n')}\n:CLS\n behind a command\nz=1 : REM last\n`, PROFILES.leap, NEXT);
  const all = memoryText(m), missing = [...lines, 'z=1 : REM last'].filter((l) => !all.some((t) => t.includes(l)));
  check('LeapNext: 60 lines, a command and more lines: every key is taken', r.sent === r.total, `${r.sent}/${r.total} in ${r.frames} frames`);
  check('LeapNext: and every stored line is in memory as pasted', missing.length === 0, missing.slice(0, 3).join(' | '));
}

// ---- Leap V2 ------------------------------------------------------------------------------------------------
{
  const m = createMachine({ homeRom: leapHome, exRom: rd('leap-1.rom') });
  for (let i = 0; i < 400; i++) m.runFrame();
  const lines = ['10 FOR i=1 TO 3', '  PRINT "aabbcc ll00 !@#"', '30 NEXT i', 'REM ZZzz MiXed'];
  const r = run(m, keyWait(leapHome), lines.join('\n'), PROFILES.leap, { without: '^' });
  const got = leapText(m, leapHome).slice(0, 4);
  check('Leap V2: lines arrive as written, indent included', r.sent === r.total && got.join('\n') === lines.join('\n'), got.join(' / '));
}

// ---- the classic ROM (timed) ----------------------------------------------------------------------------------
{
  const m = bootedMachine();
  // In keyword mode the E key is REM; after it, letters are letters.
  const r = run(m, null, '10 eaabbll00 AbCz !?()"" [] {} \\\n20 ehello  hello\n', PROFILES.classic);
  const got = screenText(m).join('\n');
  check('classic: text after REM arrives, repeats and Extended Mode characters included', r.sent === r.total && got.replace(/\n/g, '').includes('aabbll00 AbCz !?()"" [] {} \\') && got.includes('REM hello  hello'), got.trim().slice(0, 120));
}
done();
