// The boot menu and the board's parts byte (fpga/STORAGE_D_REVIEW.md findings 3 and 5), ours, MIT. A card with one ROM set for each NEEDS.TXT word is booted by the JS boot bench with FIT0_V as ts_top.v of the
// release build gives it (DMA fitted, MEMORY part, FIT1 $02): every part the build has starts its set, every other word is refused.
//   node tests/fpga-menu.mjs
// Exit 77 when a needed tool is missing.
"use strict";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { missingTools, makeCardFromDir } = await import('../fpga/sim/boot/cards.mjs');
const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
const { buildBoot, buildDate } = await import('../fpga/build/boot.mjs'); buildBoot();
const { screenText, rowText } = await import('../fpga/sim/boot/menu-text.mjs');
const { runBoot } = await import('../fpga/sim/boot/boot-bench.mjs');
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };

const top = readFileSync(ROOT + 'fpga/boards/tangnano20k/ts_top.v', 'utf8'), m = /FIT0_V = 8'h([0-9A-F]{2}) \| \{([^}]*)\};/.exec(top);
if (!m) { console.log('FAIL: FIT0_V of ts_top.v is not the form this test reads'); process.exit(1); }
const scld2 = m[2].includes('SCLD2[0]') && /localparam SCLD2 = 1;/.test(top);
const fit = parseInt(m[1], 16) | (m[2].includes('DMA_ON') ? 0x10 : 0) | (m[2].includes('MEM_ON') ? 0x01 : 0) | (scld2 ? 0x02 : 0);

// word: whether the release build has the part
const WORDS = { MEMORY: true, '512K': true, COMMANDS: true, STORAGE: true, DMA: true, SPEED: true, AY2: true, KEYS2: true, SCLD2: scld2, NETWORK: false, PI: false, NONSENSE: false };
const rom = (f) => readFileSync(ROOT + 'roms/' + f);
const dir = ROOT + 'out/fpga/card-menu/';
for (const [word, has] of Object.entries(WORDS)) {
  const d = dir + word; rmSync(d, { recursive: true, force: true });
  for (const set of ['CLASSIC', 'ASET']) mkdirSync(d + '/ROMS/' + set, { recursive: true });
  writeFileSync(d + '/ROMS/DEFAULT.TXT', 'CLASSIC\n');
  writeFileSync(d + '/ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')); writeFileSync(d + '/ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom'));
  writeFileSync(d + '/ROMS/ASET/HOME.ROM', rom('leap-0.rom')); writeFileSync(d + '/ROMS/ASET/NEEDS.TXT', word + '\n');          // a set needs a ROM file of its own
  const r = runBoot({ card: { image: makeCardFromDir('CARDMENU', d), ncr: 8 }, fit1: fit, fit2: 2, keys: [[10, 14, ['1']]], maxT: 60e6 });
  const started = !!(r.ok && r.handover);
  if (started !== has) fail(word + ': the set ' + (started ? 'started' : 'was refused') + ' with the parts byte $' + fit.toString(16) + (r.fail ? ' (' + r.fail.join('; ') + ')' : ''));
  else console.log(word + ': ' + (started ? 'starts' : 'refused'));
}
// The menu's own lines: the S1 line, the card, the network (ts_net's two boot ports: absent, nothing wired, a helper with its switch off and on, one that answers late), the build's date, the colour bars;
// ten rows listed with a cartridge in and a refusal message: nothing overlaps.
{
  const sets = dir + 'TEN';
  rmSync(sets, { recursive: true, force: true });
  for (let i = 1; i <= 9; i++) { mkdirSync(sets + '/ROMS/SET' + i, { recursive: true }); writeFileSync(sets + '/ROMS/SET' + i + '/HOME.ROM', rom('leap-0.rom')); writeFileSync(sets + '/ROMS/SET' + i + '/NEEDS.TXT', 'PI\n'); writeFileSync(sets + '/ROMS/SET' + i + '/NAME.TXT', 'A very long name of a set ' + i + '\n'); }
  mkdirSync(sets + '/ROMS/CLASSIC', { recursive: true });
  writeFileSync(sets + '/ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')); writeFileSync(sets + '/ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom'));
  const image = makeCardFromDir('CARDMENUTEN', sets);
  const look = (o, frame = 90) => { let mem = null; const r = runBoot({ rom: 'card', card: { image, ncr: 8 }, menuAsked: true, maxFrames: frame + 2, maxT: 90e6, ...o, until: (R, T, m, fn) => { if (!mem && R.menuFrame0 !== null && fn - R.menuFrame0 >= frame) mem = Uint8Array.from(m); return false; } }); if (!r.ok) fail('menu: ' + r.fail.join('; ')); return { r, mem, t: screenText(mem) }; };
  const foot = (card, net) => '  ' + card.padEnd(10) + net.padEnd(9) + buildDate();
  for (const [label, net, want] of [['no ts_net', undefined, 'Net off'], ['nothing wired', 'silent', 'Net off'], ['switch off', { on: 0 }, 'Net off'], ['helper', { on: 1 }, 'Net on'], ['helper a second late', { on: 1, wait: 3e6 }, 'Net on']]) {
    const a = look({ net });
    if (a.t[23] !== foot('Card OK', want)) fail('menu, ' + label + ': row 23 is "' + a.t[23] + '"'); else console.log('menu, ' + label + ': "' + a.t[23].trim() + '", HELLO asked ' + a.r.netAsked);
    if (a.t[22] !== '  Hold S1 2 seconds for menu') fail('menu: row 22 is "' + a.t[22] + '"');
    if (net === 'silent' && a.r.netAsked < 2) fail('menu: a silent line was not asked again');
    if (net?.on !== undefined && !net.wait && a.r.netAsked !== 1) fail('menu: an answering helper was asked ' + a.r.netAsked + ' times');
  }
  // no card
  const none = look({ card: null });
  if (none.t[23] !== foot('No card', 'Net off')) fail('menu, no card: row 23 is "' + none.t[23] + '"');
  // the worst case: ten rows, a refusal under them, a cartridge in
  const w = look({ cartOn: 1, kept: 'TEST    ', net: { on: 1 }, keys: [[20, 24, ['1']]] });
  const rows = { 1: '  TS2068' + ' '.repeat(14) + '######', 3: '  0  Classic', 12: '  9  A very long name of a se..', 14: '  Press a number, S for setup', 16: '  This machine lacks PI', 17: '  Cart TEST in, 0 starts it', 18: '  C then N takes it out', 19: '', 20: '', 21: '', 22: '  Hold S1 2 seconds for menu', 23: foot('Card OK', 'Net on') };
  for (const [r, s] of Object.entries(rows)) if (w.t[r] !== s) fail('menu, worst: row ' + r + ' is "' + w.t[r] + '", wanted "' + s + '"');
  const bars = [0x3A, 0x16, 0x34, 0x25, 0x29, 0x0F];
  for (const [r, c] of [[0, 23], [1, 22]]) if (String(bars.map((_, i) => w.mem[0x5800 + r * 32 + c + i])) !== String(bars)) fail('menu: the colour bars of row ' + r);
  if (rowText(w.mem, 0) !== ' '.repeat(23) + '######') fail('menu: row 0 is "' + rowText(w.mem, 0) + '"');
  // the countdown is not held back by a silent line: Classic starts at its end
  const cd = runBoot({ rom: 'card', card: { image, ncr: 8 }, net: 'silent', maxT: 90e6 });
  const at = cd.handover ? cd.handover.frames - cd.menuFrame0 : -1;
  if (!cd.ok || at < 360 || at > 400) fail('menu: with a silent line the countdown ended at frame ' + at + ' ' + cd.fail.join('; ')); else console.log('menu: a silent line, Classic at frame ' + at);
}

// The Setup page (key S) and ROMS/DEFAULT.TXT: the choices saved on a card image, which then passes fsck.fat with every other file as it was; what was saved is what the next start does;
// a card taken out, a refused write and a read-only file give a message and change nothing.
{
  const { execFileSync, spawnSync } = await import('node:child_process');
  const fsck = spawnSync('which', ['fsck.fat']).status === 0 ? 'fsck.fat' : '/usr/sbin/fsck.fat';
  const d = dir + 'SETUP';
  rmSync(d, { recursive: true, force: true });
  for (const set of ['CLASSIC', 'LEAPV2']) mkdirSync(d + '/ROMS/' + set, { recursive: true });
  writeFileSync(d + '/ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')); writeFileSync(d + '/ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom'));
  writeFileSync(d + '/ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')); writeFileSync(d + '/ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')); writeFileSync(d + '/ROMS/LEAPV2/NAME.TXT', 'Leap V2\n');
  const bytes = (img) => readFileSync(img);
  const out = (img, f) => execFileSync('mcopy', ['-i', img, '::/' + f, '-']);
  const listing = (img) => execFileSync('mdir', ['-/', '-b', '-i', img, '::/'], { encoding: 'utf8' }).split('\n').filter((l) => l && !/DEFAULT\.TXT$/i.test(l)).sort().join();
  const same = (a, b, label) => { if (listing(a) !== listing(b)) fail(label + ': other files changed: ' + listing(b)); for (const f of listing(a).split(',')) if (!f.endsWith('/') && !out(a, f.slice(3)).equals(out(b, f.slice(3)))) fail(label + ': ' + f + ' changed'); };
  const written = (img, card, name) => { const b = bytes(img); for (const [s, x] of card.written) x.copy(b, s * 512); const file = dir + name; writeFileSync(file, b); return file; };
  const clean = (img, label) => { const r = spawnSync(fsck, ['-n', img], { encoding: 'utf8' }); if (r.status !== 0) fail(label + ': fsck: ' + r.stdout + r.stderr); };
  // press each key for 4 frames, 20 frames apart, from frame 20; the screen is taken 60 frames after the last
  const press = (img, keys, o = {}) => { const gap = o.gap ?? 20; const k = keys.map((x, i) => [20 + gap * i, 24 + gap * i, [x]]); const at = 60 + gap * keys.length; let mem = null;
    const r = runBoot({ rom: 'card', card: { image: img, ncr: 8, ...o.card }, menuAsked: true, keys: k, maxFrames: at + 2, maxT: 200e6, lateCard: o.lateCard, until: (R, T, m, fn) => { if (!mem && R.menuFrame0 !== null && fn - R.menuFrame0 >= at) mem = Uint8Array.from(m); return false; } });
    if (!r.ok) fail('setup: ' + r.fail.join('; ')); return { r, t: screenText(mem) }; };
  const start = (img) => { const r = runBoot({ rom: 'card', card: { image: img, ncr: 8 }, maxT: 200e6, maxFrames: 1900 }); return { r, at: r.handover ? r.handover.frames - r.menuFrame0 : -1 }; };
  const base = makeCardFromDir('CARDSETUP', d);
  clean(base, 'setup, the card as made');
  // the page as it opens
  let p = press(base, ['S']);
  const page = { 1: '  Setup', 3: '  1  Start automatically', 4: '     Classic', 6: '  2  Wait before starting', 7: '     6 seconds', 10: '  Press 1 or 2 to change', 11: '  ENTER saves, 0 goes back', 14: '' };
  for (const [r, s] of Object.entries(page)) if (p.t[r] !== s) fail('setup: row ' + r + ' is "' + p.t[r] + '", wanted "' + s + '"');
  if (p.r.card.writes.length) fail('setup: opening the page wrote to the card');
  p = press(base, ['S', '1', '2', '0']);
  if (p.r.card.writes.length || !p.t.includes('  Press a number, S for setup')) fail('setup: 0 without saving: ' + p.r.card.writes.length + ' writes, ' + JSON.stringify(p.t.filter(Boolean)));
  // a new file: Leap V2 after 10 s
  p = press(base, ['S', '1', '2', 'ENTER']);
  if (p.t[14] !== '  Saved') fail('setup, new file: ' + JSON.stringify(p.t.filter(Boolean)));
  const one = written(base, p.r.card, 'setup1.img');
  clean(one, 'setup, new file'); same(base, one, 'setup, new file');
  if (String(out(one, 'ROMS/DEFAULT.TXT')) !== 'LEAPV2\r\n10\r\n') fail('setup: DEFAULT.TXT is ' + JSON.stringify(String(out(one, 'ROMS/DEFAULT.TXT'))));
  let s = start(one);
  if (s.r.name !== 'LEAPV2  ' || s.at < 600 || s.at > 640) fail('setup: after saving, ' + s.r.name + ' started at frame ' + s.at + ' ' + s.r.fail.join('; ')); else console.log('setup: a new DEFAULT.TXT, fsck clean; LEAPV2 starts by itself at frame ' + s.at);
  // the file there is rewritten: nothing starts by itself, 30 s kept
  p = press(one, ['S', '1', '2', 'ENTER']);
  if (p.t[14] !== '  Saved') fail('setup, rewrite: ' + JSON.stringify(p.t.filter(Boolean)));
  const two = written(one, p.r.card, 'setup2.img');
  clean(two, 'setup, rewrite'); same(base, two, 'setup, rewrite');
  if (String(out(two, 'ROMS/DEFAULT.TXT')) !== 'NONE\r\n30\r\n') fail('setup: DEFAULT.TXT is ' + JSON.stringify(String(out(two, 'ROMS/DEFAULT.TXT'))));
  s = start(two);
  if (s.r.handover) fail('setup: NONE, and ' + s.r.name + ' started at frame ' + s.at); else console.log('setup: rewritten; with NONE nothing starts by itself (1,900 frames)');
  p = press(two, ['S']);
  if (p.t[4] !== '     Nothing: wait for a key' || p.t[7] !== '     30 seconds') fail('setup: the saved choices show as ' + p.t[4] + ' / ' + p.t[7]);
  // 0 after saving: the menu, from the card as written
  p = press(base, ['S', '2', 'ENTER', '0'], { gap: 200 });      // (the save takes a moment: keys are not queued)
  if (!p.t.includes('  Press a number, S for setup') || p.t.some((l) => /starts in/.test(l))) fail('setup: 0 after saving: ' + JSON.stringify(p.t.filter(Boolean)));
  // an older file: one word, 6 s; a file of 3 s
  for (const [text, frames, name] of [['leapv2', 360, 'LEAPV2  '], ['CLASSIC\r\n3\r\n', 180, 'CLASSIC '], ['leapv2\n7\n', 360, 'LEAPV2  ']]) {
    writeFileSync(d + '/ROMS/DEFAULT.TXT', text); const old = makeCardFromDir('CARDSETUPD', d); s = start(old);
    if (s.r.name !== name || s.at < frames || s.at > frames + 40) fail('setup: DEFAULT.TXT ' + JSON.stringify(text) + ': ' + s.r.name + ' at frame ' + s.at); else console.log('setup: DEFAULT.TXT ' + JSON.stringify(text) + ': ' + s.r.name.trim() + ' at frame ' + s.at);
    p = press(old, ['S', '2', 'ENTER']); const n = written(old, p.r.card, 'setup3.img'); clean(n, 'setup, an older file'); same(old, n, 'setup, an older file');
    if (p.t[14] !== '  Saved') fail('setup, an older file: ' + p.t[14]);
  }
  // FAT16, and a card with a partition table (as cards are sold): a new file on each
  { const { makeCard } = await import('../fpga/sim/boot/cards.mjs');
    const mbr = () => { const v = bytes(base), b = Buffer.alloc(2048 * 512 + v.length); v.copy(b, 2048 * 512); b[0x1C2] = 0x0C; b.writeUInt32LE(2048, 0x1C6); b.writeUInt32LE(v.length / 512, 0x1CA); b.writeUInt16LE(0xAA55, 510); const f = dir + 'setup-mbr.img'; writeFileSync(f, b); return f; };
    for (const [label, img, skip, name] of [['FAT16', makeCard('K5'), 0, 'CLASSIC'], ['partition table', mbr(), 2048 * 512, 'CLASSIC']]) {
      p = press(img, ['S', '2', 'ENTER']); const vol = (f, n) => { writeFileSync(dir + n, bytes(f).subarray(skip)); return dir + n; };
      const after = vol(written(img, p.r.card, 'setup5.img'), 'setup5v.img'), before = vol(img, 'setup5b.img');
      clean(after, 'setup, ' + label); same(before, after, 'setup, ' + label);
      const text = String(out(after, 'ROMS/DEFAULT.TXT')); if (p.t[14] !== '  Saved' || text !== name + '\r\n10\r\n') fail('setup, ' + label + ': ' + p.t[14] + ' ' + JSON.stringify(text)); else console.log('setup, ' + label + ': a new DEFAULT.TXT, fsck clean');
    } }
  // failures: nothing is written, and it says so
  writeFileSync(d + '/ROMS/DEFAULT.TXT', 'leapv2\n'); const ro = makeCardFromDir('CARDSETUPR', d); execFileSync('mattrib', ['+r', '-i', ro, '::/ROMS/DEFAULT.TXT']);
  for (const [label, img, o, msg] of [['read only', ro, {}, '  Not saved: card not written'], ['the card refuses the write', base, { card: { refuseCmd24: 4 } }, '  Not saved: card not written'],
    ['the card taken out', base, { lateCard: { frame: 50, card: { noCard: true } } }, '  No card']]) {
    p = press(img, ['S', '2', 'ENTER'], o);
    if (p.t[14] !== msg || p.r.card.writes.length) fail('setup, ' + label + ': "' + p.t[14] + '", ' + p.r.card.writes.length + ' writes'); else console.log('setup, ' + label + ': "' + msg.trim() + '", nothing written');
  }
  // a write that fails part of the way: a message, and the file system still passes (at worst a cluster marked and unused)
  for (const n of [1, 2, 3, 4]) {
    p = press(base, ['S', '2', 'ENTER'], { card: { writeResp: { [n]: 0xED } } });
    const img = written(base, p.r.card, 'setup4.img'); same(base, img, 'setup, write ' + n + ' fails');
    const r = spawnSync(fsck, ['-n', img], { encoding: 'utf8' });
    if (p.t[14] !== '  Not saved: card not written' || (r.status !== 0 && !/Reclaim|unused|differ/i.test(r.stdout))) fail('setup, write ' + n + ' fails: "' + p.t[14] + '" ' + r.stdout);
    else console.log('setup, write ' + n + ' refused: "Not saved"' + (r.status === 0 ? ', fsck clean' : ', fsck: ' + r.stdout.split('\n').slice(1, 4).join(' / ')));
  }
}

console.log(failed ? failed + ' failed' : 'ok, parts byte $' + fit.toString(16).toUpperCase());
process.exit(failed ? 1 : 0);
