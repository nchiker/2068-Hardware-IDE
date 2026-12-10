// The BASIC demos of the Demos list (docs/DEMOS_PLAN.md section 4), each loaded from c: as the lab does it and watched: what is drawn,
// the captions in order, the numbers it measures, how it ends. PNGs go to out/demos/ for looking at.   node tests/demos.mjs [name...]
"use strict";
import { readFileSync } from 'node:fs';
import { startDemo, until, said, save, text, run, tapeOf, demoOf, slotsFor, hold, release } from './demos-lib.mjs';
import { screenText } from './lib.mjs';
import { createMemoryDisk } from '../core/storage-part.js';
import { createPcKeyboard, NEW_KEY_CODES } from '../app/pc-keyboard.js';
import { enter } from './commands-lib.mjs';
import { RATE, pitch, still } from './sound-lib.mjs';
import { checker, homeRom } from './lib.mjs';
import { PLAYER } from '../demos/christmas-data.mjs';
import { DEMOS } from '../app/lab.js';
const DEMOS_ORDER = () => DEMOS.map((d) => d.id);

const { check, done } = checker();
const want = process.argv.slice(2);
const had = new Set();
const only = (name) => (!want.length || want.includes(name)) && !!had.add(name);
const flat = (m) => text(m).replace(/ \| /g, ' ');
const allStock = (m) => m.added.memory.slots.every((s) => s === 0xFF) && m.added.memory.command === null;
const bank = (m, n, from = 0, to = 6912) => Buffer.from(m.added.memory.ram.subarray(n * 8192 + from, n * 8192 + to));

// ---- Flip book ------------------------------------------------------------------------------------------------------------------
if (only('flipbook')) {
  const demo = demoOf('flipbook'), s = slotsFor(demo);
  check('Flip book: asks for the * commands (which bring the storage part) and memory, and loads from c:', s.rom === 'stock-commands' && s.memory === 'plus-128k' && demo.onC === 'flipbook');
  const m = startDemo('flipbook');
  const seen = [];                                              // the captions, in the order they first show
  const watch = (re, label) => { if (re.test(flat(m)) && !seen.includes(label)) seen.push(label); };
  const line = () => m.memory.ram[0x5C45] | (m.memory.ram[0x5C46] << 8);        // PPC: the line being run
  let frames = 0, ended = false;
  const marks = { slow: new Set(), get: new Set(), move: new Set() }, shots = {};
  const held = [];                                              // slow turning: how many frames each page stayed up
  let was = '', since = 0;
  for (; frames < 9000 && !ended; frames++) {
    run(m, 1);
    if (line() >= 620 && line() <= 640) {
      const page = /PAGE (\d)/.exec(flat(m))?.[1] ?? was;
      if (page !== was) { if (was) held.push(frames - since); was = page; since = frames; }
    }
    if (frames % 4) continue;
    const t = flat(m), at = line(), phase = at >= 620 && at <= 640 ? 'slow' : at >= 750 && at <= 770 ? 'get' : at >= 880 && at <= 890 ? 'move' : '';
    if (at < 600) { watch(/Drawing page 1 of 6/, 'drawing 1'); watch(/Drawing page 6 of 6/, 'drawing 6'); }
    if (phase) {
      watch({ slow: /\*GET, held so you can see them/, get: /\*GET flat out: being timed/, move: /Classic BASIC: MOVE "GET",n/ }[phase], phase);
      const page = /PAGE (\d)/.exec(t)?.[1];
      if (page) marks[phase].add(page);
      if (!shots[phase] && seen.includes(phase)) { shots[phase] = true; save(m, 'demos', `flipbook-${phase}`); }
    }
    watch(/Drawn once\. Played from memory\./, 'end');
    ended = /0 OK, 9990/.test(t);
  }
  run(m, 30);
  const screen = flat(m);
  save(m, 'demos', 'flipbook-end');
  check('Flip book: runs to its end by itself (0 OK, not a STOP report), no error shown', ended && !/ERROR|Invalid|Nonsense/.test(screen), `${frames} frames: ${screen.slice(-120)}`);
  check('... the captions came in order: drawing 1, drawing 6, *GET held, *GET flat out, MOVE, the end', seen.join() === 'drawing 1,drawing 6,slow,get,move,end', seen.join());
  const middle = [...held].sort((a, b) => a - b)[held.length >> 1];
  held.shift();                                                 // the page left over from drawing, up until the first *GET
  check('... in the slow turn every page stays up for 4 frames or more (a person can see it turn)', held.length >= 25 && Math.min(...held) >= 4 && middle <= 8, `${held.length} pages, ${Math.min(...held)} to ${Math.max(...held)} frames`);
  check('... the end says the rates are flat out', /Flat out, with no pauses:/.test(screen), screen.slice(-200));
  const banks0 = new Set([...Array(6).keys()].map((n) => bank(m, n).toString('hex'))), banks8 = new Set([...Array(6).keys()].map((n) => bank(m, 8 + n).toString('hex')));
  check('... 6 banks hold 6 different pages, and banks 8-13 hold the same 6 again', banks0.size === 6 && banks8.size === 6);
  // page n and its copy differ only in the caption row (row 21: pixel lines 168-175 of the picture: bytes at 168*32...), so the rest is the same
  // row 21 is the third 2, character row 5: 32 bytes in each of the 8 pixel lines, and its 32 colour bytes
  const noCaption = (n) => { const b = bank(m, n); for (let y = 0; y < 8; y++) b.fill(0, 4096 + 160 + y * 256, 4096 + 192 + y * 256); b.fill(0, 6144 + 21 * 32, 6144 + 22 * 32); return b; };
  let sameBody = 0;
  for (let n = 0; n < 6; n++) if (noCaption(n).equals(noCaption(8 + n))) sameBody++;
  check('... a page and its copy have the same drawing (only the caption row differs)', sameBody === 6 && !bank(m, 0).equals(bank(m, 8)), `${sameBody} of 6`);
  check('... the page marks seen while *GET played: at least 5 of the 6; while MOVE played: at least 5', marks.get.size >= 5 && marks.move.size >= 5, `${[...marks.get]} / ${[...marks.move]}`);
  const rates = [...screen.matchAll(/(\d+) pages a second/g)].map((r) => Number(r[1]));
  check('... both rates are on the screen: *GET 45-60 a second (it copies by the DMA), MOVE 5-12', rates.length === 2 && rates[0] >= 45 && rates[0] <= 60 && rates[1] >= 5 && rates[1] <= 12, rates.join());
  check('... it says the rates were timed by @frames', /Timed by @frames: 60 a second/.test(screen), screen.slice(-200));
  check('... slot 5 is stock at the end', allStock(m));
  check('... it loaded from c: (FLIPBOOK.TAP is there) with no "Start tape" and no key', m.added.storage.host.get('FLIPBOOK.TAP')?.length > 3000 && !/Start tape/.test(screen));
  check('... BASIC answers when the demo has stopped: a typed PRINT 1, then CLS and LIST show the headings (LIST does not clear the picture)', /0 OK/.test(enter(m, '{PRINT} 1', 40)) && (enter(m, '{CLS}', 20), /REM/.test(enter(m, '{LIST}', 60))), text(m));
}

// ---- Added memory ---------------------------------------------------------------------------------------------------------------
// Two parts: the banks behind slot 5, then a table too big for BASIC kept in banks 0-5 by *store and *fetch.
if (only('memory')) {
  const attr = (m, row, col) => m.memory.ram[0x5800 + row * 32 + col];
  const paper = (m, row, col) => (attr(m, row, col) >> 3) & 7;
  const colourOfBank = (b) => 2 + b - 6 * Math.floor(b / 6);
  // Record r of the table, as the listing's parts make it.
  const data = [...readFileSync(new URL('../demos/memory.bas', import.meta.url), 'utf8').matchAll(/^81[1-9]0 DATA (.*)$/gm)].map((d) => [...d[1].matchAll(/"([^"]*)"/g)].map((q) => q[1]));
  const starts = data[0], sets = data.slice(1).flat();
  const record = (r) => {
    const [mid, , kind, far] = sets.slice(4 * (Math.floor(r / 16) % 16), 4 * (Math.floor(r / 16) % 16) + 4), end = sets[4 * (r % 16) + 1];
    return starts[Math.floor(r / 256)] + mid.padEnd(3) + end.padEnd(3) + '  ' + kind.padEnd(12) + ' ' + far.padEnd(7);
  };
  const all = new Set([...Array(1536).keys()].map((r) => record(r).trimEnd()));
  for (const [memory, banks] of [['plus-128k', 16], ['plus-1792k', 224]]) {
    const m = startDemo('memory', { memory }), seen = [], line = () => m.memory.ram[0x5C45] | (m.memory.ram[0x5C46] << 8);
    const watch = (re, label) => { if (re.test(flat(m)) && !seen.includes(label)) seen.push(label); };
    const shots = new Set();
    const shot = (name) => { if (!shots.has(name)) { shots.add(name); save(m, 'demos', `memory-${banks}-${name}`); } };
    const title = `ADDED MEMORY: ${banks} BANKS OF 8K`, font = 0x3D00 - 32 * 8;       // the title bar is printed inverse: its cells are the font's bytes flipped
    const bar = () => [...title].every((ch, i) => Array.from({ length: 8 }, (_, y) => m.memory.ram[0x4000 + y * 256 + 1 + i] ^ 255).join() === Array.from({ length: 8 }, (_, y) => homeRom[font + ch.charCodeAt(0) * 8 + y]).join());
    const hear = () => {
      watch(/The Z80 sees 64K: 8 slots of 8K/, '1'); watch(/Added: \d+ x 8K = \d+K/, '2'); watch(/Slot 5 is a window on one bank/, '3');
      watch(/OUT 47,bank picks the bank/, '4'); watch(/One address, 16 different bytes/, '5'); watch(/OUT 47,255: the 2068 as it was/, '6');
      watch(/\d+ banks of 8K behind one slot/, 'behind'); watch(/Next: a table bigger than BASIC/, 'next'); watch(/Filling: \*store sends a record/, 'filling');
      watch(/Copying: \*dma, then \*store/, 'copying'); watch(/All 1536 are in added memory/, 'all'); watch(/Ask for a star: \*fetch brings it/, 'one');
      watch(/DIM t\$\(8,32\): 8 rows at once/, 'page'); watch(/Timing 100 \*fetch/, 'timing'); watch(/Type LIST to see how/, 'end');
    };
    let frames = 0, ended = false, slotBoxes = 0, bankBoxes = 0, consistent = 0, sampled = 0, titled = false, marked = false;
    const colours = new Set(), cards = new Set(), pages = new Set();
    for (; frames < 12000 && !ended; frames++) {
      run(m, 1);
      if (frames % 5) continue;
      const at = line(), t = flat(m);
      hear();
      if (at >= 290 && at < 300 && !slotBoxes) slotBoxes = [...Array(8).keys()].filter((s) => paper(m, 3, 4 * s) === 7 && paper(m, 4, 4 * s + 2) === 7).length;
      if (at >= 360 && at < 400 && !bankBoxes) bankBoxes = [...Array(16).keys()].filter((b) => paper(m, 13, 2 * b) === 0 && paper(m, 14, 2 * b + 1) === 0).length;
      if (at >= 600 && at < 620 && !colours.size) for (let b = 0; b < 16; b++) colours.add(paper(m, 13, 2 * b));
      if (at >= 740 && at < 790) {                                  // stage 5: the readout box has the colour of the bank it says
        const n = /from bank (\d+)/.exec(t)?.[1];
        if (n !== undefined) { sampled++; if (paper(m, 8, 1) === colourOfBank(Number(n))) consistent++; }
      }
      if (at === 890 && /behind one slot/.test(t) && !shots.has('banks')) {      // the end of the first part, before the table is written
        titled = bar();
        marked = [...Array(16).keys()].every((b) => m.added.memory.ram[b * 8192] === colourOfBank(b));
        shot('banks');
      }
      const rows = screenText(m);
      if ((at === 1250 || at === 1260) && /star \d+/.test(t)) shot('filling');
      if (at >= 1360 && at < 1390 && /Banks 1-5/.test(t)) shot('copies');
      if (at === 1550) {
        const found = /star (\d+) in bank (\d)/.exec(rows[14]);
        if (found) { const want = record(Number(found[1])); if (rows[15].trim() === want.slice(0, 10).trim() && rows[16].trim() === want.slice(12).trim() && Number(found[2]) === Math.floor(found[1] / 256)) cards.add(found[1]); shot('card'); }
      }
      if (at === 1710) { pages.add(rows.slice(11, 19).join('/')); shot('page'); }
      ended = /0 OK, 9990/.test(t);
    }
    run(m, 30);
    hear();                                                       // the last caption can go up between two looks
    save(m, 'demos', `memory-${banks}-end`);
    const t = flat(m);
    check(`Added memory (${banks} banks): runs to its end by itself, no error`, ended && !/ERROR|Invalid|Nonsense|wrong|not found|Out of memory/.test(t), `${frames} frames: ${t.slice(-100)}`);
    check('... the captions came in order (the 6 stages, then the table)', seen.join() === '1,2,3,4,5,6,behind,next,filling,copying,all,one,page,timing,end', seen.join());
    check('... the title bar says how many banks are fitted', titled, title);
    check('... the 8 slot boxes and 16 bank boxes are drawn', slotBoxes === 8 && bankBoxes === 16, `${slotBoxes} slots, ${bankBoxes} banks`);
    check('... each of the first 16 banks got its own colour in its first byte, and the boxes show 6 colours', marked && colours.size === 6, `${[...colours]}`);
    check('... one address gives 16 answers: the readout box has the colour of the bank it names in most frames of stage 5', sampled >= 5 && consistent >= sampled * 0.6, `${consistent} of ${sampled}`);
    let wrong = 0;
    for (let r = 0; r < 1536; r++) if (Buffer.from(m.added.memory.ram.subarray(r * 32, r * 32 + 32)).toString('latin1') !== record(r)) wrong++;
    check('... all 1536 records are in banks 0-5 as the listing makes them, 32 characters each', wrong === 0 && sets.length === 64 && starts.length === 6, `${wrong} wrong`);
    check('... banks 6-15 still hold their colour: the table took no more', [...Array(10).keys()].every((i) => m.added.memory.ram[(i + 6) * 8192] === colourOfBank(i + 6)));
    check('... the table is larger than the memory BASIC says is free, and the screen names the banks fitted', Number(/BASIC has (\d+) bytes free/.exec(t)?.[1]) < 49152 && t.includes(`banks 0 to 5 of ${banks}`), t.slice(0, 200));
    check('... the stars asked for come up right, with their bank', cards.size >= 8, `${cards.size} of 12`);
    const whole = [...pages].filter((p) => p.split('/').every((row) => all.has(row)));
    check('... a page of 8 records is shown, and the pages change', whole.length >= 4, `${whole.length} of ${pages.size}`);
    const rate = Number(/(\d+) records a second/.exec(t)?.[1]);
    check('... the rate from BASIC is on the screen, 40 to 150 records a second', rate >= 40 && rate <= 150, `${rate}`);
    check('... slot 5 is given back (stock) and a typed PRINT 1 works', allStock(m) && /0 OK/.test(enter(m, '{PRINT} 1', 40)));
  }
}
// ---- Video from BASIC -----------------------------------------------------------------------------------------------------------
if (only('video-basic')) {
  const demo = demoOf('video-basic'), s = slotsFor(demo);
  check('Video from BASIC: asks for the * commands, the SCLD 2 and memory, and loads from c:', s.rom === 'stock-commands' && s.video === 'scld2' && s.memory === 'plus-128k' && demo.onC === 'video');
  const m = startDemo('video-basic'), v = m.added.video, seen = [], modes = [];
  const watch = (re, label) => { if (re.test(flat(m)) && !seen.includes(label)) seen.push(label); };
  const snap = () => ({ ram: Buffer.from(v.ram.subarray(0, 160 * 256)), frame: Uint32Array.from(m.video.frame().rgba) });
  const line = () => m.memory.ram[0x5C45] | (m.memory.ram[0x5C46] << 8);
  let frames = 0, ended = false, ringsClash = 0, ringsClean = 0, sky = new Set(), sun = 0, walls = 0, before = null, after = null, dawn = 0, dusk = 0;
  const colourAt = (x, y) => v.ram[y * 256 + x];
  const hotCell = () => { let n = 0; for (let y = 78; y < 110; y++) for (let x = 90; x < 130; x++) if (colourAt(x, y)) n++; return n; };
  for (; frames < 9000 && !ended; frames++) {
    run(m, 1);
    if (frames % 5) continue;
    if (modes.at(-1) !== v.mode) modes.push(v.mode);
    watch(/Stock screen: colours clash/, '1'); watch(/\*MODE 2: each dot its own colour/, '2'); watch(/A town, drawn with \*BOX/, '3');
    watch(/Dusk: only \*PALETTE runs/, '4'); watch(/Nothing was drawn again/, '5');
    if (seen.at(-1) === '1' && v.mode === 0 && !ringsClash && line() >= 230) { const c = new Set(); for (let r = 8; r < 14; r++) for (let col = 0; col < 32; col++) c.add(m.memory.ram[0x5800 + r * 32 + col]); ringsClash = c.size; }
    if (seen.at(-1) === '2' && v.mode === 2 && !ringsClean && line() >= 340) { const c = new Set(); for (let y = 60; y < 140; y++) for (let x = 0; x < 256; x++) c.add(colourAt(x, y)); ringsClean = c.size; }
    if (seen.at(-1) === '3' && line() >= 680 && line() < 700 && !sky.size) {
      for (let y = 0; y < 192; y++) sky.add(colourAt(20, y));
      for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) { if (colourAt(x, y) === 61) sun++; if (colourAt(x, y) === 70) walls++; }
    }
    if (seen.at(-1) === '4' && !before) { before = snap(); dawn = frames; }
    if (seen.at(-1) === '5' && !after) { after = snap(); dusk = frames; }
    if (v.mode === 5 && line() >= 9990) ended = true;
  }
  run(m, 30);
  save(m, 'demos', 'video-end');
  check('Video from BASIC: runs to its end by itself (0 OK, 9990), in mode 5', ended && v.mode === 5, `${frames} frames, mode ${v.mode}`);
  check('... the modes come in order 0, 2, 5; the captions of the 5 stages in mode 0-2 come in order', modes.join() === '0,2,5' && seen.join() === '1,2,3,4,5', `${modes} / ${seen}`);
  check('... stage 2 is mode 2: the five rings show at least 6 colours (they clash in stage 1: a cell holds one ink)', ringsClean >= 6, `${ringsClean} colours, stage 1 had ${ringsClash} different cell attributes`);
  check('... the town: 12 sky colours down one column, a sun of over 300 dots, walls over 1,500 dots', sky.size >= 12 && sun > 300 && walls > 1500, `${sky.size} colours, ${sun} sun, ${walls} wall`);
  check('... dusk: the pixels in video RAM do not change, the picture the monitor gets does, and it takes 3 to 10 seconds', before && after && before.ram.equals(after.ram) && before.frame.some((c, i) => c !== after.frame[i]) && (dusk - dawn) > 150 && (dusk - dawn) < 600, `${dusk - dawn} frames`);
  const cellOf = (r, c) => v.record(r * 64 + c);
  const w1 = cellOf(30, 10), w2 = cellOf(30, 40);
  check('... mode 5: window one is white, window two is red, each a clean box (all cells of the box have the paper)', w1.paper === 7 && w2.paper === 2 && [...Array(18).keys()].every((r) => [...Array(28).keys()].every((c) => cellOf(25 + r, 2 + c).paper === 7 && cellOf(25 + r, 33 + c).paper === 2)), `${w1.paper} ${w2.paper}`);
  const dots = {}; for (let y = 0; y < 384; y++) for (let x = 0; x < 512; x++) { const k = (v.ram[y * 256 + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15; dots[k] = (dots[k] || 0) + 1; }
  check('... the graph is drawn (yellow and cyan curves, over 100 dots each) and the title bar is yellow', dots[6] > 100 && dots[5] > 100 && cellOf(0, 3).paper === 6, JSON.stringify(dots));
  check('... allStock: nothing left fitted on the slots', allStock(m));
}
// ---- Files on c: ----------------------------------------------------------------------------------------------------------------
if (only('files')) {
  const line = (m) => m.memory.ram[0x5C45] | (m.memory.ram[0x5C46] << 8);
  const cells = (m, from, to) => { const out = []; for (let r = from; r <= to; r++) for (let c = 0; c < 32; c++) { for (let y = 0; y < 8; y++) out.push(m.memory.ram[0x4000 + ((r & 0x18) << 8) + ((r & 7) << 5) + c + y * 256]); out.push(m.memory.ram[0x5800 + r * 32 + c]); } return Buffer.from(out); };
  const names = (host) => host.names().sort().join(' ');
  const str = (b) => Buffer.from(b ?? []).toString('latin1').replace(/\r/g, '|');
  // One run: from `m` until STOP. Returns what was seen.
  function play(m, label, limit = 6000) {
    const seen = new Set(), frames = { save: 0, load: 0 }, snap = {};
    let ended = false, f = 0;
    for (; f < limit && !ended; f++) {
      run(m, 1);
      const at = line(m);
      if (at === 420) { frames.save++; snap.before ??= cells(m, 3, 19); }
      if (at === 550) frames.load++;
      if (at === 570 || at === 580) snap.after ??= cells(m, 3, 19);
      if (f % 5) continue;
      const t = flat(m);
      for (const [re, key] of [[/Run (\d)\. The count is in a file\./, 'count'], [/First run\. Run me again\./, 'first'], [/Saved\. No tape, no wait\./, 'saved'], [/Back at once\. A tape: 45 s\./, 'loaded'],
        [/CAT lists what is on c:/, 'cat'], [/PRINT #4 adds a note to a file/, 'note'], [/INPUT #4 reads every note back/, 'read'], [/m: is memory\. Gone at power off\./, 'm'],
        [/Tidy\. The notes stay on c:\./, 'tidy'], [/Run it again: it remembers\./, 'end'], [/No card: turn Media on, RUN\./, 'nocard']]) {
        const hit = re.exec(t);
        if (hit) { seen.add(key); if (key === 'count') seen.add(`run ${hit[1]}`); }
      }
      if (at >= 810 && at < 880) seen.add('rows:' + [...t.matchAll(/Run (\d) was here/g)].map((r) => r[1]).join(''));
      ended = /0 OK, 9990/.test(t);
    }
    run(m, 20);
    return { seen, frames, snap, ended, f, screen: flat(m) };
  }
  const disk = createMemoryDisk();
  const m1 = startDemo('files', { host: disk });
  const r1 = play(m1, 'run 1');
  save(m1, 'demos', 'files-run1');
  check('Files on c:, run 1: First run says so, and it runs to its end by itself (0 OK), no error', r1.ended && r1.seen.has('first') && !/ERROR|Invalid|Nonsense|Variable not found/.test(r1.screen), `${r1.f} frames: ${r1.screen.slice(-100)}`);
  check('... the captions come in order: first run, saved, loaded, CAT, note, read, m:, tidy, end', ['first', 'saved', 'loaded', 'cat', 'note', 'read', 'm', 'tidy', 'end'].every((k) => r1.seen.has(k)), [...r1.seen].join());
  check('... SAVE of the picture takes under a second of the 2068\'s time (frames in the statement), LOAD too, and no "Start tape" and no key', r1.frames.save < 60 && r1.frames.load < 60 && !/Start tape/.test(r1.screen), `${r1.frames.save} and ${r1.frames.load} frames`);
  check('... the picture that is loaded equals the picture that was saved (rows 3-19, pixels and colours)', r1.snap.before && r1.snap.after && r1.snap.before.equals(r1.snap.after));
  check('... at the end c: holds the program, VISITS.TAP and NOTES.TAP (RINGS.TAP erased), m: is gone, the part is idle, stock is back', names(disk) === 'FILES.TAP NOTES.TAP VISITS.TAP' && !m1.added.storage.ramInfo?.() && disk.openFiles === 0 && allStock(m1), `${names(disk)} ${JSON.stringify(m1.added.storage.ramInfo?.())}`);
  check('... VISITS.TAP says 1 and NOTES.TAP says "Run 1 was here"', str(disk.get('VISITS.TAP')) === '1|' && str(disk.get('NOTES.TAP')) === 'Run 1 was here|', `${str(disk.get('VISITS.TAP'))} ${str(disk.get('NOTES.TAP'))}`);
  // run 2: RUN typed again on the same machine
  enter(m1, '{RUN}', 5);
  const r2 = play(m1, 'run 2');
  check('Files on c:, run 2 (RUN typed again): the caption says Run 2 and the notes read back are runs 1 and 2', r2.ended && r2.seen.has('run 2') && r2.seen.has('rows:12'), `${[...r2.seen]}`);
  // run 3: a new machine on the same card
  const m3 = startDemo('files', { host: disk });
  const r3 = play(m3, 'run 3');
  save(m3, 'demos', 'files-run3');
  check('... run 3 on a new machine with the same card: Run 3, and three notes read back', r3.ended && r3.seen.has('run 3') && r3.seen.has('rows:123') && str(disk.get('NOTES.TAP')) === 'Run 1 was here|Run 2 was here|Run 3 was here|', `${[...r3.seen]} ${str(disk.get('NOTES.TAP'))}`);
  // run 7: the count starts again
  disk.put('VISITS.TAP', Buffer.from('6\r')); disk.put('NOTES.TAP', Buffer.from(Array.from({ length: 6 }, (_, i) => `Run ${i + 1} was here\r`).join('')));
  const m7 = startDemo('files', { host: disk });
  const r7 = play(m7, 'run 7');
  check('... the seventh run starts the count again: Run 1, and one note', r7.ended && r7.seen.has('first') && str(disk.get('VISITS.TAP')) === '1|' && str(disk.get('NOTES.TAP')) === 'Run 1 was here|', `${[...r7.seen]} ${str(disk.get('NOTES.TAP'))}`);
  // no card
  disk.setMedia(false);
  enter(m7, '{RUN}', 5);
  const rn = play(m7, 'no card');
  save(m7, 'demos', 'files-nocard');
  check('... with Media off the caption says so and the program stops cleanly', rn.ended && rn.seen.has('nocard') && !/ERROR|Variable not found/.test(rn.screen), rn.screen.slice(-100));
}
// ---- Speed -------------------------------------------------------------------------------------------------------------------
if (only('speed')) {
  const demo = demoOf('speed'), s = slotsFor(demo);
  check('Speed: asks for the * commands and loads from c:', s.rom === 'stock-commands' && demo.onC === 'speed');
  {
    const m = startDemo('speed');                                // the panel at 1x
    check('at a 1x panel it says where the faster speeds are', until(m, said(/Processor to 8x/), 600) !== null, flat(m));
    check('... after saying what @max found: 1x, and that @frames does the timing', /@max says top speed: 1x/.test(flat(m)) && /@frames times a loop/.test(flat(m)), flat(m));
    save(m, 'demos', 'speed-1x');
    check('and stops there: no bars, no BEEP', !/\d+ frames/.test(flat(m)) && m.bus.base === 1);
  }
  {
    const m = startDemo('speed', { speed: 8 });                  // the panel at 8x
    const edges = [], out = m.bus.cpuBus.out;
    m.bus.cpuBus.out = (port, value) => { if ((port & 0xFF) === 0xFE) edges.push(m.bus.ticks / 8); out(port, value); };
    check('it explains itself and times the loop', until(m, said(/Fewer frames = faster/), 600) !== null);
    const done = until(m, said(/Your own loops run fast/), 6000);
    check('it reaches its last caption (the why)', done !== null, flat(m));
    const t = flat(m), frames = [...t.matchAll(/(\d)x[^a-z0-9]*(\d+) frames/g)].map((x) => [Number(x[1]), Number(x[2])]);
    console.log(`      loop frames: ${frames.map(([x, f]) => `${x}x ${f}`).join(', ')}`);
    check('a bar for each of 1x, 2x, 4x, 8x, each faster than the one before', frames.map((f) => f[0]).join() === '1,2,4,8' && frames.every((f, i) => i === 0 || f[1] < frames[i - 1][1]), t);
    check('1x takes between 5 and 11 times the frames of 8x', frames[0][1] / frames[3][1] > 5 && frames[0][1] / frames[3][1] < 11);
    check('it says what @max found and that @frames times the loop', /@max says top speed: 8x/.test(t) && /@frames times a loop: 60 a sec\./.test(t), t);
    check('the captions: what the BEEP is and why it sounds the same', /BEEP 0\.3,0 at each speed/.test(t) && /slow\s+door/.test(t) && /tape SAVE/.test(t));
    const notes = [];                                            // the four BEEPs: edges separated by more than a note's gap
    edges.forEach((e, i) => { if (i === 0 || e - edges[i - 1] > 20000) notes.push([]); notes.at(-1).push(e); });
    const gaps = (n) => n.slice(1).map((e, i) => e - n[i]);
    check('four BEEPs of the same length and pitch (edge gaps within a video wait)', notes.length === 4 && notes.every((n) => n.length === notes[0].length && gaps(n).every((g, i) => Math.abs(g - gaps(notes[0])[i]) <= 24)), notes.map((n) => n.length).join(' '));
    check('and the speed is back at the panel\'s at the end', m.bus.base === 8);
    save(m, 'demos', 'speed-8x');
  }
}
// ---- Two chips ---------------------------------------------------------------------------------------------------------------
if (only('chips')) {
  const demo = demoOf('chips'), s = slotsFor(demo);
  check('Two chips: asks for the * commands and loads from c:', s.rom === 'stock-commands' && demo.onC === 'chips');
  const m = startDemo('chips', { frames: 5 });
  m.sound.listen(RATE);
  // Every frame: the caption on the screen, and which channels are moving (a tone or the drum).
  const stages = [['one', /Chip 1 alone, played by SOUND/], ['two', /Chip 2 alone, by \*sound 2/], ['both', /Both at once: six voices/], ['last', /\*sound 1 or 2, register, value/]];
  const heard = Object.fromEntries(stages.map(([name]) => [name, Object.fromEntries(['a', 'b', 'c', 'a2', 'b2', 'c2'].map((n) => [n, []]))]));
  const seen = [], shot = new Set();
  let stage = null, frames = 0, inStage = 0, ended = false, screens = {};
  for (; frames < 6000 && !ended; frames++) {
    run(m, 1);
    const chunk = m.sound.take();
    if (frames % 3 === 0) {
      const t = flat(m), now = stages.find(([, re]) => re.test(t))?.[0] ?? null;
      if (now !== stage) { stage = now; inStage = 0; if (now) seen.push(now); }
      ended = /0 OK, 9990/.test(t);
      screens[stage] = t;
    }
    inStage++;
    // The first 40 frames of a stage clear the score and set the chips up.
    if (stage && stage !== 'last' && inStage > 40) for (const n of Object.keys(heard[stage])) for (let j = 0; j < chunk.n; j++) heard[stage][n].push(chunk[n][j]);
    if ((stage === 'one' || stage === 'two' || stage === 'both') && inStage === 220 && !shot.has(stage)) { shot.add(stage); save(m, 'demos', `chips-${stage}`); }
  }
  check('the captions in order: chip 1 alone, chip 2 alone, both, then how to write it', seen.join() === 'one,two,both,last', seen.join());
  const moves = (name) => ['a', 'b', 'c', 'a2', 'b2', 'c2'].filter((n) => !still(heard[name][n])).join();
  check('chip 1 alone: only the first chip\'s three channels sound', moves('one') === 'a,b,c', moves('one'));
  check('chip 2 alone: only the second chip\'s three channels sound', moves('two') === 'a2,b2,c2', moves('two'));
  check('both: all six channels sound', moves('both') === 'a,b,c,a2,b2,c2', moves('both'));
  // The first chord's bass (period 843) and the tune's first note, E (period 167).
  const bass = pitch(heard.one.a.slice(0, RATE / 2)), tune = pitch(heard.two.a2.slice(0, RATE / 4));
  check('the bass is a C (about 131 Hz) and the tune starts around E to F (650 to 710 Hz)', Math.abs(bass - 131) < 4 && tune > 650 && tune < 710, `${bass.toFixed(1)} ${tune.toFixed(1)}`);
  check('the screen says which chip is which', /CHIP 2, new: tune and drum/.test(screens.both) && /CHIP 1, stock: chords/.test(screens.both) && /A stock 2068 has one/.test(screens.both));  // the title bar is inverse: seen in the PNG
  check('it ends by itself with "0 OK" and says both go quiet', ended && /Both go quiet when this ends/.test(flat(m)), flat(m).slice(-200));
  console.log(`      ${(frames / 60).toFixed(0)} s from the load to the end`);
  run(m, 5);
  m.sound.listen(RATE);
  const after = { a: [], a2: [] };
  for (let i = 0; i < 20; i++) { m.runFrame(); const chunk = m.sound.take(); if (i > 2) for (const n of ['a', 'a2']) after[n].push(...chunk[n].subarray(0, chunk.n)); }
  check('and both are quiet', still(after.a) && still(after.a2));
  save(m, 'demos', 'chips-end');
}

// ---- Ask the machine (step J): the @ functions --------------------------------------------------------------------------------
// ---- Block copy (step M) --------------------------------------------------------------------------------------------------------
if (only('dma')) {
  const demo = demoOf('dma'), s = slotsFor(demo);
  check('Block copy: asks for the * commands, the SCLD 2 and memory, and loads from c:', s.rom === 'stock-commands' && s.video === 'scld2' && s.memory === 'plus-128k' && demo.onC === 'dma');
  const m = startDemo('dma', { frames: 5 });
  const line = () => m.memory.ram[0x5C45] | (m.memory.ram[0x5C46] << 8);
  const ram = m.memory.ram, video = m.added.video.ram, added = m.added.memory.ram;
  const read = () => screenText(m, { inverse: true }).filter(Boolean).join(' ');
  const same = (a, b) => Buffer.from(a.buffer, a.byteOffset, a.length).equals(Buffer.from(b.buffer, b.byteOffset, b.length));
  const TALL = 45056, captions = [], views = [], shots = {};
  const CAPTIONS = [['basic', /BASIC copies a byte at a time/], ['screen', /\*dma: the whole screen at once/], ['kept', /Drawn once, kept in memory/],
    ['tall', /Two screens tall: \*dma, \*flip/], ['step', /Each step: 45K copied, \*flip/], ['alone', /Copy alone: 6 ms \(simulator\)/],
    ['rate', /\*dma from BASIC: \d+ a second/], ['list', /Type LIST to see how/]];
  let rate = 0;
  const hear = () => {
    const shown = read();
    for (const [name, re] of CAPTIONS) if (re.test(shown) && !captions.includes(name)) captions.push(name);
    rate ||= Number(/\*dma from BASIC: (\d+) a second/.exec(shown)?.[1] ?? 0);
  };
  const shot = (name) => { if (!shots[name]) { shots[name] = true; save(m, 'demos', `dma-${name}`); } };
  let frames = 0, crawl = 0, crawled = false, cleared = false, restored = 0, wasClear = false, still = 0;
  for (; frames < 8000 && line() !== 9990; frames++) {
    run(m, 1);
    const mode = m.added.video.mode, at = line();
    if (frames % 5 === 0) hear();
    if (mode === 0) {
      if (at >= 240 && at <= 270) { crawl++; if (crawl === 100) shot('basic'); }
      if (at === 280 || at === 290) { crawled = [...Array(8).keys()].every((y) => same(ram.subarray(16544 + y * 256, 16576 + y * 256), ram.subarray(18656 + y * 256, 18688 + y * 256))) && ram.subarray(18656, 18688).some(Boolean); shot('basic-done'); }
      const gone = !ram.subarray(0x4000, 0x4020).some(Boolean);          // the title bar's top line of dots
      if (at >= 390 && at < 500) {
        still = gone === wasClear ? still + 1 : 0;                      // a shot waits for a whole frame after a change
        if (gone && !wasClear) cleared = true;
        if (!gone && wasClear && same(ram.subarray(0x4000, 0x5B00), added.subarray(0, 6912))) restored++;
        wasClear = gone;
        if (gone && still === 10) shot('screen-gone');
        if (!gone && restored === 1 && still === 10) shot('screen-back');
      }
    } else if (mode === 2) {
      // Which line of the tall picture the shown picture starts at: a copy of the memory from there, or none.
      if (frames % 2 === 0 && ((at >= 40 && at <= 60) || (at >= 1030 && at < 1100))) {
        const from = m.added.video.shown * 196608, picture = video.subarray(from, from + TALL);
        for (let y = 0; y <= 176; y += 2) if (same(picture, added.subarray(y * 256, y * 256 + TALL))) { if (views.at(-1) !== y) views.push(y); break; }
        if (views.at(-1) === 0) shot('roll-stars');
        if (views.at(-1) > 80 && views.at(-1) < 96) shot('roll-middle');
      }
      if (at === 640) shot('sky-drawing');
      if (at === 740) shot('sky');
      if (at === 910) shot('town');
      if (at === 1170) shot('rate');
    }
  }
  run(m, 30);
  hear();
  save(m, 'demos', 'dma-end');
  const screen = read();
  check('Block copy: runs to its end by itself, no error shown', line() === 9990 && /0 OK/.test(screen) && !/ERROR|Invalid|Nonsense|Integer out/.test(screen), `${frames} frames: ${screen.slice(-100)}`);
  check('... BASIC crawls for a few seconds and its row arrives lower down', crawl > 150 && crawl < 420 && crawled, `${crawl} frames`);
  check('... *dma keeps the screen and brings it back after each CLS, three times', cleared && restored === 3, `${restored}`);
  check('... the sky is kept from address 0 and the town after it', added.subarray(0, TALL).includes(28) && !added.subarray(0, TALL).includes(24) && added.subarray(TALL, 2 * TALL).includes(24) && added.subarray(TALL, 2 * TALL).includes(26));
  const ends = views.filter((y) => y === 0 || y === 176).filter((y, i, a) => y !== a[i - 1]);
  check('... the view rises from the sea to the stars and back, twice, in small steps', ends.join().includes('0,176,0,176') && new Set(views).size >= 80, `${ends} (${new Set(views).size} views)`);
  check('... it times 50 *dma statements and says how many a second (40 to 70), beside the 6 ms the copy alone takes', rate >= 40 && rate <= 70, `${rate}`);
  const listed = enter(m, '{LIST}', 80);
  check('... and LIST then works', /REM Block copy/.test(listed.replaceAll(' | ', '')), listed.slice(0, 120));
  // "step" and "tall" are the two lines of one caption, printed one after the other: which is sampled first is a matter of timing.
  check('... the captions came in order, the last saying to LIST it', captions.join().replace('tall,step', 'step,tall') === 'basic,screen,kept,step,tall,alone,rate,list', captions.join());
}

// ---- Keys (step Q3) -------------------------------------------------------------------------------------------------------------
if (only('keys')) {
  const demo = demoOf('keys'), s = slotsFor(demo);
  check('Keys: asks for the * commands and the SCLD 2, loads from c:, and sets joystick mode aside', s.rom === 'stock-commands' && s.video === 'scld2' && demo.onC === 'keys' && demo.keys === true);
  // Where each new key is drawn, read from the listing: key n (28 is SPACE) -> x, y (PLOT, bottom left), width.
  const listing = readFileSync(new URL('../demos/keys.bas', import.meta.url), 'utf8');
  const keys = [...listing.matchAll(/^8[4-7]\d0 DATA (\d+),(\d+),(\d+),\d+,\d+,"/gm)].map((k) => k.slice(1).map(Number));
  check('... the listing has a place for each of keys 0 to 27, and SPACE', keys.length === 29, `${keys.length}`);
  const codes = Object.fromEntries(Object.entries(NEW_KEY_CODES).map(([code, n]) => [n, code]));
  const NAMES = { AltLeft: 'Alt', AltRight: 'Alt', ControlRight: 'Control', Space: ' ' };
  const event = (code) => ({ code, key: NAMES[code] ?? code, repeat: false, shiftKey: false, preventDefault() {} });

  const m = startDemo('keys', { frames: 5 });
  const v = m.added.video, pc = createPcKeyboard(m.keyboard.matrix, { device: m.keyboard, takesF5: () => true });
  const line = () => m.memory.ram[0x5C45] | (m.memory.ram[0x5C46] << 8);
  const looping = () => line() >= 700 && line() < 900;
  const ready = until(m, looping, 900, 1);
  run(m, 30);
  save(m, 'demos', 'keys-ready');
  check('Keys: the keyboard is drawn and it is waiting for keys within 8 seconds at normal speed', ready !== null && ready < 480 && v.mode === 6, `${ready} frames, mode ${v.mode}`);
  check('... the new keys are its own already (*KEYS 1)', m.added.keys.read(0x24) === 1);
  const dot = (x, y) => v.ram[v.shown * 196608 + (367 - y) * 512 + x];
  const colourOfKey = (n) => dot(keys[n][0] + 2, keys[n][1] + 19);
  const lit = () => keys.map((_, n) => n).filter((n) => colourOfKey(n) === 21).join();
  check('... the new keys are blue, SPACE is grey like the old ones', keys.slice(0, 28).every((_, n) => colourOfKey(n) === 20) && colourOfKey(28) === 18, keys.map((_, n) => colourOfKey(n)).join());
  const ship = () => { const r = v.sprite(0, true); return [r[0] | (r[1] << 8), r[2] | (r[3] << 8)]; };
  // Several at once: two arrows and SPACE.
  const [x0, y0] = ship();
  for (const code of ['ArrowLeft', 'ArrowUp', 'Space']) pc.keyDown(event(code));
  run(m, 90);
  const [x1, y1] = ship();
  save(m, 'demos', 'keys-flying');
  check('left, up and SPACE together: all three light, the ship flies up and left, a shot is fired, no BREAK', lit() === '0,2,28' && x1 < x0 - 40 && y1 < y0 - 30 && looping() && v.sprites.list.includes(2),
    `lit ${lit()}, ${x0},${y0} -> ${x1},${y1}, sprites ${v.sprites.list}, line ${line()}`);
  pc.releaseAll();
  run(m, 120);
  check('... let go: they go out and the ship stops', lit() === '' && ship().join() === (run(m, 30), ship().join()), lit());
  m.bus.setSpeed(8);                                           // the rest is not about time
  const wrong = [];
  for (let n = 0; n < 28; n++) {
    pc.keyDown(event(codes[n])); run(m, 40);
    const on = lit();
    pc.releaseAll(); run(m, 30);
    if (on !== String(n) || lit() !== '') wrong.push(`${n} ${codes[n]}: "${on}"`);
  }
  check('each of the 28 keys lights its own key and no other, and goes out', wrong.length === 0, wrong.slice(0, 5).join(' | '));
  for (const code of ['F1', 'Tab', 'Backspace', 'Semicolon', 'AltLeft', 'ControlRight', 'PageDown']) pc.keyDown(event(code));
  run(m, 120);
  save(m, 'demos', 'keys-many');
  check('seven at once all light', lit() === '4,9,10,13,15,17,23', lit());
  pc.releaseAll(); run(m, 90);
  hold(m, ['ENTER']); run(m, 30); release(m); run(m, 40);
  save(m, 'demos', 'keys-end');
  check('ENTER ends it: 0 OK, the sprites gone, the keys given back', line() === 9990 && m.memory.ram[23610] === 255 && v.sprites.list.every((n) => n > 2) && m.added.keys.read(0x24) === 0, `line ${line()}, sprites ${v.sprites.list}`);
  const again = startDemo('keys', { frames: 5 });
  until(again, () => (again.memory.ram[0x5C45] | (again.memory.ram[0x5C46] << 8)) >= 700, 900, 5);
  hold(again, ['CS', 'SPACE']); run(again, 20); release(again); run(again, 30);
  check('Esc (BREAK) stops it too, and the keys are given back', again.memory.ram[23610] === 20 && again.added.keys.read(0x24) === 0, `${again.memory.ram[23610]}`);
}

if (only('ask')) {
  const demo = demoOf('ask'), s = slotsFor(demo);
  check('Ask the machine: asks for the * commands and the SCLD 2, and loads from c:', s.rom === 'stock-commands' && s.video === 'scld2' && demo.onC === 'ask');
  const m = startDemo('ask', { frames: 5 });
  const line = () => m.memory.ram[0x5C45] | (m.memory.ram[0x5C46] << 8);
  const read = () => screenText(m, { inverse: true }).filter(Boolean).join(' ');       // the live answers are INVERSE
  let frames = 0, shot = false, saidNoPeek = false;
  const seen = new Set();                                              // the answers read off the screen while it plays
  for (; frames < 4000 && line() !== 9990; frames++) {
    run(m, 1);
    if (line() >= 600 && line() < 800) continue;                       // the last scene is checked at the end
    saidNoPeek ||= line() >= 510 && line() <= 590 && /No POKE, no PEEK\./.test(read());
    if (frames % 3 === 0 || line() === 9210) for (const found of read().matchAll(/@(?:touch\(\d\)|hit\(1,3\)) = \d (?:nothing|a sprite|the wall|both|no|yes)/g)) seen.add(found[0]);
    if (!shot && line() === 9210 && frames > 500) { shot = true; run(m, 3); save(m, 'demos', 'ask-playing'); }
  }
  run(m, 30);
  const screen = read();
  save(m, 'demos', 'ask-end');
  check('Ask the machine: runs to its end by itself, no error shown', line() === 9990 && !/ERROR|Invalid|Nonsense|Integer out/.test(screen), `${frames} frames: ${screen}`);
  check('... it shows what the machine says: top speed 1x, speed 1x, 16 added banks (a machine at 1x)', /top speed: +1x/.test(screen) && /speed now: +1x/.test(screen) && /added banks: 16/.test(screen), screen);
  const wanted = ['@touch(1) = 0 nothing', '@touch(1) = 2 the wall', '@touch(2) = 2 the wall', '@touch(1) = 1 a sprite', '@hit(1,3) = 1 yes', '@hit(1,3) = 0 no'];
  check('... while it plays each question has its answer beside it', wanted.every((w) => seen.has(w)), [...seen].join('; '));
  const counts = /bounces (\d+) and (\d+), gem crossed (\d+)/.exec(screen);
  check('... each ball bounced off the walls at least 3 times, and ball 1 crossed the gem at least twice', counts && Number(counts[1]) >= 3 && Number(counts[2]) >= 3 && Number(counts[3]) >= 2, counts?.[0]);
  const ran = Number(/60 a second: (\d+)/.exec(screen)?.[1]);
  check('... it ran for 900 frames by @frames', ran >= 900 && ran < 960, `${ran}`);
  check('... at the end ball 2\'s answer was still there after ball 1\'s was asked, and is told once', /@touch\(1\) = 2 the wall/.test(screen) && /@touch\(2\) = 2 the wall/.test(screen) && /Ball 2 again: 0, told once\./.test(screen), screen);
  check('... the last words say what to take away', /Asking one keeps the others\./.test(screen), screen);
  check('... while it played it said that no POKE or PEEK is used', saidNoPeek);
}

// ---- Showcase -------------------------------------------------------------------------------------------------------------------
// Run at 4x, as the lab fits it. Left alone for a whole turn and into the next; then keys: SPACE through the scenes, the arrows, BREAK, RUN.
if (only('showcase')) {
  const demo = demoOf('showcase'), s = slotsFor(demo);
  check('Showcase: asks for the * commands, the SCLD 2, memory and 4x, loads from c: and sets joystick mode aside', s.rom === 'stock-commands' && s.video === 'scld2' && s.memory === 'plus-128k' && s.speed === 4 && demo.onC === 'showcase' && demo.keys === true);
  const begin = (speed) => {
    const m = startDemo('showcase', { speed, frames: 0 });
    const peek = (a) => m.bus.peek(a), line = () => peek(23621) | (peek(23622) << 8);
    const frames = () => peek(23672) | (peek(23673) << 8), ticks = () => peek(63492) | (peek(63493) << 8);
    const fine = () => peek(23610) === 255;
    const inLines = (a, b) => () => line() >= a && line() <= b;
    const upTo = (done, limit) => until(m, done, limit, 1);
    return { m, v: m.added.video, peek, line, frames, ticks, fine, inLines, upTo };
  };
  const { m, v, peek, line, frames, ticks, fine, inLines, upTo } = begin(4);
  const shot = (name) => { run(m, 2); save(m, 'demos', `showcase-${name}`); };
  const place = (n) => { const r = v.sprite(n, true); return [r[0] | (r[1] << 8), ((r[2] | (r[3] << 8)) << 16) >> 16]; };
  const colours = () => Array.from({ length: 16 }, (_, i) => v.colour(32 + i).join()).join(' ');
  const screenColours = () => { const f = m.video.frame(), seen = new Set(); for (let i = 0; i < f.rgba.length; i += 7) seen.add(f.rgba[i]); return seen.size; };
  // Counted from when the player starts: a tick for every frame means the music has never stopped.
  const playing = upTo(() => peek(63491) === 1 && m.cpu.state.im === 2, 200);
  const apart = () => (frames() - ticks() + 65536) % 65536, first = apart();
  check('the music starts within 2 seconds', playing !== null && playing < 120, `${playing} frames`);

  // 1: the title
  upTo(inLines(310, 320), 1000);
  const before = colours();
  run(m, 20);
  shot('1-title');
  check('title: mode 2, the colours flow behind the big letters', v.mode === 2 && colours() !== before && screenColours() > 25, `mode ${v.mode}, ${screenColours()} colours`);

  // 2: the swarm
  upTo(inLines(410, 480), 900);
  run(m, 40);
  const eight = v.sprites.list.length;
  upTo(() => v.sprites.list.length === 64, 700);
  run(m, 20);
  // Moves a second as the picture shows them, by watching ball 0. At 4x the swarm waits for a frame after each move (PAUSE 1), so the count
  // the program writes under the picture is near what is shown.
  const moves = (n) => { let c = 0, was = place(0).join(); for (let f = 0; f < n; f++) { run(m, 1); const now = place(0).join(); if (now !== was) c++; was = now; } return c * 60 / n; };
  const slow = moves(100);
  shot('2-swarm-1x');
  check('swarm: mode 6, 8 balls first, then 64, all on the screen', v.mode === 6 && eight === 8 && v.sprites.list.length === 64, `${eight}, ${v.sprites.list.length}`);
  const spread = Array.from({ length: 64 }, (_, n) => place(n));
  run(m, 20);
  check('... every ball moves and stays on the picture', spread.filter(([x, y], n) => x !== place(n)[0] || y !== place(n)[1]).length === 64 && spread.every(([x, y]) => x >= 0 && x <= 496 && y >= 0 && y <= 368));
  run(m, 150);                                             // past the switch to the top speed, 12 s into the scene
  const fast = moves(100);
  shot('2-swarm-4x');
  console.log(`      swarm: ${slow.toFixed(0)} moves a second shown at 1x, ${fast.toFixed(0)} at 4x`);
  check('... at *speed 1 about 12 moves a second shown, then at 4x at least 1.7 times that', slow >= 8 && slow <= 17 && fast >= 1.7 * slow, `${slow.toFixed(1)} -> ${fast.toFixed(1)}`);
  upTo(inLines(3000, 3050), 900);
  check('... it goes on to the flight by itself, no error', fine() && line() >= 3000, `line ${line()}`);

  // 3: the flight
  upTo(inLines(510, 590), 700);
  run(m, 30);
  const shownPictures = new Set(), cameras = new Set();
  let moved = 0, last = v.offset.x;
  for (let f = 0; f < 120; f++) { run(m, 1); shownPictures.add(v.shown); cameras.add(v.offset.x); if (v.offset.x !== last) moved++; last = v.offset.x; }
  shot('3-flight');
  console.log(`      flight: ${(moved / 2).toFixed(0)} moves a second at 4x`);
  check('flight: mode 2, the camera goes round, the two pictures take turns, at least 18 moves a second', v.mode === 2 && cameras.size >= 30 && shownPictures.size === 2 && moved >= 36, `${cameras.size} cameras, ${moved} moves in 2 s`);
  check('... nine sprites: ship, flame, two pines, moon', v.sprites.on && v.sprites.list.length === 9, `${v.sprites.list}`);
  const pc = createPcKeyboard(m.keyboard.matrix, { device: m.keyboard });
  const event = (code) => ({ code, key: code, repeat: false, shiftKey: false, preventDefault() {} });
  const from = place(0);
  pc.keyDown(event('ArrowRight')); run(m, 60);
  const right = place(0);
  pc.releaseAll(); pc.keyDown(event('ArrowDown')); run(m, 90);
  const low = place(0);
  pc.releaseAll();
  const heights = new Set();
  for (let f = 0; f < 120; f++) { run(m, 1); heights.add(place(0)[1]); }
  check('... the arrows fly the ship (no BREAK, no next scene), and let go it flies itself again', right[0] > from[0] + 40 && low[1] > right[1] + 30 && heights.size > 8 && line() >= 510 && line() < 800 && fine(), `x ${from[0]} -> ${right[0]}, line from top ${right[1]} -> ${low[1]}, ${heights.size} heights after`);

  // 4: fireworks
  upTo(inLines(810, 980), 1600);
  let bangs = 0, was = 0, most = 0;
  for (let f = 0; f < 360; f++) {
    run(m, 1);
    const bang = peek(63494) ? 1 : 0;
    if (bang && !was) bangs++;
    was = bang;
    const up = Array.from({ length: 30 }, (_, n) => place(n)).filter(([, y]) => y >= 0 && y < 176).length;
    if (up > most) { most = up; if (up === 30) save(m, 'demos', 'showcase-4-fireworks'); }
  }
  check('fireworks: bursts of 15 sparks, two at once, each with a bang from the player', most === 30 && bangs >= 4 && fine(), `${most} sparks at once, ${bangs} bangs in 6 s`);

  // 5: the close
  upTo(inLines(30, 80), 900);
  run(m, 420);
  shot('5-close');
  const bar = () => Array.from({ length: 6 }, (_, i) => { let h = 0; for (let y = 30; y < 140; y++) if (v.ram[v.shown * 196608 + (367 - y) * 512 + 72 * i + 72] !== 90) h++; return h; }).join();
  const bars = new Set();
  for (let f = 0; f < 90; f++) { run(m, 3); bars.add(bar()); }
  check('close: mode 6, and the six bars rise and fall with the voices', v.mode === 6 && bars.size > 10, `${bars.size} different heights seen`);
  // and round again
  upTo(inLines(310, 320), 1200);
  check('left alone it goes round to the title again, no report, and the music never stopped', fine() && v.mode === 2 && Math.abs(apart() - first) <= 1 && peek(63491) === 1, `line ${line()}, frames less ticks ${first} -> ${apart()}`);

  // SPACE goes on a scene at a time
  const space = () => { hold(m, ['SPACE']); run(m, 20); release(m); };
  const order = [];
  for (const [name, a, b] of [['swarm', 410, 480], ['flight', 510, 590], ['fireworks', 810, 980], ['close', 30, 80], ['title', 310, 320]]) {
    space();
    if (upTo(inLines(a, b), 900) !== null) order.push(name);
    run(m, 10);
  }
  check('SPACE: on to the next scene each time, round to the title', order.join() === 'swarm,flight,fireworks,close,title' && fine(), order.join());
  hold(m, ['CS', 'SPACE']); run(m, 20); release(m); run(m, 30);
  const quiet = () => [...m.sound.regs.slice(8, 11), ...m.added.sound2.regs.slice(8, 11)].every((x) => x === 0) && m.cpu.state.im === 1;
  check('BREAK stops it: quiet, the stock interrupt, the keys given back', peek(23610) === 20 && quiet() && m.added.keys.read(0x24) === 0, `report ${peek(23610) + 1}`);
  const disk = m.added.storage.host, reading = disk.read.bind(disk);
  let reads = 0;
  disk.read = (...args) => { reads++; return reading(...args); };
  enter(m, '{RUN}', 5);
  const againAt = upTo(inLines(310, 320), 1000);
  check('RUN again: no second load, the title and the music again', againAt !== null && reads === 0 && fine() && peek(63491) === 1 && v.mode === 2, `line ${line()}, ${reads} reads of c:`);

  // The music stopped in a scene (as after BREAK and CONTINUE): each loop starts it again and stays in its scene.
  const restarted = [];
  for (const [name, from, to] of [['title', 310, 320], ['swarm', 410, 480], ['flight', 510, 590], ['fireworks', 810, 980], ['close', 30, 80]]) {
    if (name !== 'title') space();
    upTo(inLines(from, to), 900); run(m, 30);
    m.memory.ram[63491] = 0; run(m, 120);
    if (peek(63491) === 1 && m.cpu.state.im === 2 && upTo(inLines(from, to), 100) !== null) restarted.push(name);
  }
  check('music stopped inside a scene: started again within 2 seconds, in all five', restarted.join() === 'title,swarm,flight,fireworks,close' && fine(), restarted.join());

  // BREAK in the swarm's 1x part and in the flight
  const stopped = () => { hold(m, ['CS', 'SPACE']); run(m, 20); release(m); run(m, 30); return peek(23610) === 20; };
  space(); upTo(inLines(310, 320), 1000); run(m, 10);
  space(); upTo(inLines(410, 480), 900); run(m, 30);
  const at = m.bus.setting, broke = stopped();
  check('BREAK in the swarm: the speed goes back to the app\'s', broke && at === 1 && m.bus.setting === 4, `${at}x -> ${m.bus.setting}x`);
  enter(m, '{RUN}', 5); upTo(inLines(310, 320), 1000); run(m, 10);
  space(); upTo(inLines(410, 480), 900); run(m, 10);
  space(); upTo(inLines(510, 590), 900); run(m, 60);
  const camera = v.offset.x, broke2 = stopped();
  check('BREAK in the flight: the camera goes back to 0, the sprites are off', broke2 && camera !== 0 && v.offset.x === 0 && !v.sprites.on, `${camera} -> ${v.offset.x}`);
  enter(m, '{RUN}', 5); upTo(inLines(310, 320), 1000); run(m, 10);
  space(); upTo(inLines(410, 480), 900); run(m, 10);
  space(); upTo(inLines(510, 590), 900); run(m, 30);

  // FRAMES goes round at 2^24 (77 hours): a scene still ends
  const setFrames = (n) => { for (let i = 0; i < 3; i++) m.memory.ram[23672 + i] = (n >> (8 * i)) & 255; };
  setFrames(0);                                            // as just after the wrap: the counter is far behind the scene's start t
  check('@frames past its wrap: the scene ends', upTo(inLines(4000, 4300), 900) !== null && fine(), `line ${line()}`);

  // a machine held at 1x: the same program, slower
  const one = begin(1);
  const reached = [];
  for (const [name, a, b, limit] of [['title', 310, 320, 2400], ['swarm', 410, 480, 1500], ['flight', 510, 590, 3000], ['fireworks', 810, 980, 3000], ['close', 30, 80, 2500]]) {
    if (one.upTo(one.inLines(a, b), limit) !== null) reached.push(name);
    if (name === 'title') { run(one.m, 5); }
  }
  check('at 1x it runs the whole turn too, no report', reached.join() === 'title,swarm,flight,fireworks,close' && one.fine(), `${reached} line ${one.line()}`);
}

// ---- Christmas ------------------------------------------------------------------------------------------------------------------
// Run at 4x, as the lab fits it, for two turns; then keys: SPACE through the scenes, BREAK, RUN again (docs/XMAS_DEMO_PLAN.md).
if (only('christmas')) {
  const demo = demoOf('christmas'), s = slotsFor(demo);
  check('Christmas: second in the list, asks for the * commands, the SCLD 2, memory and 4x, loads from c: (XMAS.TAP) and sets joystick mode aside', DEMOS_ORDER().slice(0, 2).join() === 'showcase,christmas' && s.rom === 'stock-commands' && s.video === 'scld2' && s.memory === 'plus-128k' && s.speed === 4 && demo.onC === 'xmas' && demo.keys === true);
  const begin = (speed) => {
    const m = startDemo('christmas', { speed, frames: 0 });
    const peek = (a) => m.bus.peek(a), line = () => peek(23621) | (peek(23622) << 8);
    const frames = () => peek(23672) | (peek(23673) << 8), ticks = () => peek(PLAYER + 4) | (peek(PLAYER + 5) << 8);
    const fine = () => peek(23610) === 255;
    const inLines = (a, b) => () => line() >= a && line() <= b;
    const upTo = (done, limit) => until(m, done, limit, 1);
    return { m, v: m.added.video, peek, line, frames, ticks, fine, inLines, upTo };
  };
  const { m, v, peek, line, frames, ticks, fine, inLines, upTo } = begin(4);
  const shot = (name) => { run(m, 2); save(m, 'demos', `christmas-${name}`); };
  const place = (n) => { const r = v.sprite(n, true); return [r[0] | (r[1] << 8), ((r[2] | (r[3] << 8)) << 16) >> 16]; };
  const colour = (n) => v.colour(n).join();
  // Counted from when the player starts: a tick for every frame means the music has never stopped.
  const playing = upTo(() => peek(PLAYER + 3) === 1 && m.cpu.state.im === 2, 200);
  const apart = () => (frames() - ticks() + 65536) % 65536, first = apart();
  check('the music starts within 2 seconds', playing !== null && playing < 120, `${playing} frames`);

  // 1: snow over a village (the card shows while it is painted)
  upTo(inLines(1050, 1100), 600);
  run(m, 20);
  shot('1-card');
  check('scene 1: a card shows while it is painted (mode 2, no sprites yet; the card is looked at in christmas-1-card.png)', v.mode === 2 && v.sprites.list.length === 0 && fine());
  upTo(inLines(30, 70), 900);
  run(m, 120);
  shot('1-snow');
  check('scene 1: the captions say what is seen and name the word', said(/36 flakes: one \*SPRITES a pass/)(m) && said(/Windows and stars: \*PALETTE/)(m));
  check('... 36 flakes on the picture', v.sprites.list.length === 36, `${v.sprites.list.length}`);
  // The flakes fall, never go back up but to start again at the top, and keep to the picture.
  const flakes = () => Array.from({ length: 36 }, (_, n) => place(n));
  let was = flakes(), fell = 0, bounced = 0, restarted = 0, onPicture = true;
  const windows = new Set(), stars = new Set();
  for (let f = 0; f < 480; f++) {
    run(m, 1);
    const now = flakes();
    now.forEach(([x, y], n) => { const dy = y - was[n][1]; if (dy > 0) fell++; else if (dy < 0) { if (y < 30 && was[n][1] > 100) restarted++; else bounced++; } if (x < 0 || x > 240 || y < 0 || y > 160) onPicture = false; });
    was = now;
    windows.add(colour(48)); stars.add(colour(29));
  }
  check('... they fall (top-line numbers grow) and start again at the top; none bounces back up', fell > 3000 && restarted > 30 && bounced === 0 && onPicture, `${fell} falls, ${restarted} restarts, ${bounced} bounces`);
  check('... the stars and the windows twinkle: *PALETTE changes their colours', windows.size >= 4 && stars.size >= 4, `${windows.size} window colours, ${stars.size} star colours`);

  // 2: the tree
  upTo(inLines(2000, 2090), 1200);
  run(m, 20);
  shot('2-card');
  check('scene 2: the curtain, then a card (the sprites are off)', v.mode === 2 && v.sprites.list.length === 0 && fine());
  upTo(inLines(310, 380), 1200);
  run(m, 60);
  shot('2-tree-1');
  const lights = () => Array.from({ length: 8 }, (_, i) => colour(200 + i)).join('|');
  const seen = new Set(), tick = [];
  for (let f = 0; f < 240; f++) { run(m, 1); seen.add(lights()); if (f % 10 === 0) tick.push(lights()); }
  check('scene 2: one *PALETTE a pass recolours the lights: the 8 light colours change all the time', seen.size >= 40 && said(/One \*PALETTE recolours lights/)(m), `${seen.size} colour sets in 4 s`);
  run(m, 300);
  shot('2-tree-2');
  check('... presents come one at a time and no report', fine() && said(/Presents come, one by one/)(m));

  // 3: the sleigh
  upTo(inLines(3040, 3210), 1500);
  run(m, 20);
  shot('3-card');
  check('scene 3: the curtain, then a card (the sprites are off)', v.mode === 2 && v.sprites.list.length === 0 && fine());
  upTo(inLines(410, 490), 1500);
  run(m, 40);
  shot('3-sleigh-1');
  const shown = new Set(), cameras = new Set(), rows = [];
  let moved = 0, lastCamera = v.offset.x;
  for (let f = 0; f < 240; f++) {
    run(m, 1);
    shown.add(v.shown); cameras.add(v.offset.x);
    if (v.offset.x !== lastCamera) moved++;
    lastCamera = v.offset.x;
    if (f % 20 === 0) rows.push(place(1)[1]);
  }
  check('scene 3: 7 sprites (sleigh, Santa, five reindeer-parts), the camera goes round, the two pictures take turns', v.sprites.list.length === 7 && cameras.size >= 60 && shown.size === 2 && moved >= 60, `${v.sprites.list.length} sprites, ${cameras.size} cameras, ${moved} moves in 4 s`);
  check('... the sleigh bobs up and down; both pictures have the two captions', new Set(rows).size >= 5 && said(/\*CAMERA scrolls the night sky/)(m) && said(/Sleigh bells: the noise channel/)(m), `${new Set(rows).size} heights`);
  shot('3-sleigh-2');

  // 4: the greeting and the fireworks
  upTo(inLines(4040, 4310), 1500);
  run(m, 20);
  shot('4-card');
  check('scene 4: the curtain, then a card (the sprites are off)', v.mode === 2 && v.sprites.list.length === 0 && v.offset.x === 0 && fine());
  upTo(inLines(810, 990), 1500);
  run(m, 120);
  shot('4-greeting-1');
  const waves = new Set();
  let lit = 0;
  for (let f = 0; f < 480; f++) {
    run(m, 1);
    waves.add(colour(112));
    if (v.sprites.list.length > 20) lit++;
  }
  check('scene 4: the letters\' colours flow by *PALETTE and the sparks fly (31 sprites made)', waves.size >= 6 && lit > 100, `${waves.size} colours of one letter, ${lit} frames with sparks`);
  check('... the captions name the words', said(/\*BOX letters, \*PALETTE waves/)(m) && said(/Sparks: \*FETCH, the bang: POKE/)(m));
  shot('4-greeting-2');
  run(m, 60);
  shot('4-greeting-3');

  // and round again
  upTo(inLines(1000, 1130), 1500);
  check('left alone it goes round to the snow again, no report, and the music never stopped', fine() && Math.abs(apart() - first) <= 1 && peek(PLAYER + 3) === 1, `line ${line()}, frames less ticks ${first} -> ${apart()}`);

  // SPACE goes on a scene at a time; BREAK stops it, quiet, the keys and the stock interrupt given back
  const space = () => { hold(m, ['SPACE']); run(m, 20); release(m); };
  upTo(inLines(30, 70), 1500);
  const order = [];
  for (const [name, a, b] of [['tree', 310, 380], ['sleigh', 410, 490], ['greeting', 810, 990], ['snow', 30, 70]]) {
    space();
    if (upTo(inLines(a, b), 1500) !== null) order.push(name);
    run(m, 10);
  }
  check('SPACE: on to the next scene each time, round to the snow', order.join() === 'tree,sleigh,greeting,snow' && fine(), order.join());
  space(); upTo(inLines(310, 380), 1500); space(); upTo(inLines(410, 490), 1500); run(m, 60);
  const camera = v.offset.x;
  hold(m, ['CS', 'SPACE']); run(m, 20); release(m); run(m, 30);
  const quiet = () => [...m.sound.regs.slice(8, 11), ...m.added.sound2.regs.slice(8, 11)].every((x) => x === 0) && m.cpu.state.im === 1;
  check('BREAK in the sleigh: it stops, quiet, the stock interrupt, the keys given back', peek(23610) === 20 && quiet() && m.added.keys.read(0x24) === 0, `report ${peek(23610) + 1}`);
  check('... the camera goes back to 0 and the sprites are off', camera !== 0 && v.offset.x === 0 && !v.sprites.on, `${camera} -> ${v.offset.x}`);
  enter(m, '{RUN}', 5);
  const again = upTo(inLines(30, 70), 1500);
  check('RUN again: the snow and the music again, no report', again !== null && fine() && peek(PLAYER + 3) === 1 && v.mode === 2, `line ${line()}`);
}

// An id that no part above took would pass with nothing tested (a demo renamed).
for (const id of want) if (!had.has(id)) check(`${id}: there are checks for it here`, false);
done();
