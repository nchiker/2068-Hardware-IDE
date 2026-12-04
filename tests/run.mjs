// One command for the tests, so that whoever reviews them only reads the result.
//   node tests/run.mjs NAME...     these tests        node tests/run.mjs --all      every test listed here
//   add --force to run a test again although nothing it depends on has changed
// Each test's output goes to out/tests/NAME.log; the result of this run to out/tests/summary.txt. A test that
// passed before is SKIPPED while the files it depends on are unchanged. Tests run one at a time. Exit 1 if any fails.
"use strict";
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'out/tests');
const STATE = join(OUT, 'passed.json');

const CORE = ['core', 'tests/lib.mjs'];
const TYPED = [...CORE, 'rom-ext', 'roms', 'tests/commands-lib.mjs', 'tests/rom-compare/keymap.mjs', 'app/pc-keyboard.js'];
// The stock ROM on both sides, with the "*" command hardware fitted.
const ROMS = ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/commands-fit.mjs'];
const VIDEO_ROMS = ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/video-rom-fit.mjs'];
// uses: the files and folders whose change means the test must run again. A test's own file is always included.
const test = (uses, args = [], file = null) => ({ uses, args, file });
const TESTS = {
  'scld2-watch': test(TYPED),
  'doors': test(TYPED),
  'scld2-tell': test(TYPED),
  'scld2-colours': test(TYPED),
  'scld2-box': test(TYPED),
  'scld2-tape': test([...TYPED, 'tools/make-tape.mjs', 'demos/scld2-picture.tap']),
  // Step D1: modes 3-6 in the chip. Needs the movable stock source (node tools/rom/movable.mjs), as video-rom does.
  'scld2-modes': test([...TYPED, 'rom-video', 'demos/scld2-modes.tap', 'tests/rom-compare/keymap.mjs']),
  // Step D2: text in 64 columns (modes 3-6) from BASIC. Slow (about 8 min); MODES=3,5 runs some modes only.
  'scld2-text64': test([...TYPED, 'rom-video', 'demos/scld2-picture.tap', 'tools/make-tape.mjs']),
  // Step D3: PLOT, DRAW, CIRCLE, POINT, ATTR, SCREEN$ in modes 3-6, against stock's in mode 0 (about 1 min).
  'scld2-draw64': test([...TYPED, 'rom-video']),
  // Step D3 speed: DRAW and CIRCLE in modes 0, 2 and 5 by the program's own frame counter (about 1 min). A measurement.
  'scld2-draw64-speed': test([...TYPED, 'rom-video']),
  // Modes 1 and 2 against the chip before step D1, which it reads from git (commit e926891): needs the history.
  'scld2-old': test(['core', 'tests/lib.mjs']),
  'channels': test([...TYPED, 'tests/channels-probe.asm']),
  // Step E1: the storage part, registers $C0-$CF (docs/STORAGE.md), driven as a program drives it; and its demo and speed test.
  'storage-hw': test([...TYPED, 'demos/storage-hw.tap']),
  'storage-speed': test([...TYPED]),
  // Step E2: the Pi bridge's folder routes and the page's bridge host with the part on top (needs python3); and the page: Files panel, kept after a reload.
  'storage-pi': test([...CORE, 'app/disk-host.js', 'tools/pi-bridge.py', 'tests/bridge-lib.mjs']),
  'storage-lab': test(['core', 'app', 'index.html', 'demos', 'roms', 'tests/browser-lib.mjs']),
  'windows': test(TYPED),
  // Step E0 study: code above the gate (docs/STEP_E_PLAN.md "E0 results"). The $146E door study became the real OPEN door (E5); its test is open-files.
  'above-gate': test([...TYPED, 'tests/commands-probe-above.asm']),
  // Step E3: SAVE, LOAD, VERIFY, MERGE with "c:name" through the EXROM tape door; CAT, ERASE, *tape (docs/STORAGE.md "E3 as built").
  'tape-door': test([...TYPED, 'demos']),
  // Step E3, last part: plain CAT and ERASE through the syntax-error door (docs/STEP_E_PLAN.md decision 17).
  'plain-words': test([...TYPED, 'demos']),
  // Step E4: pictures to storage (*save/*load "c:name" screen).
  'picture-files': test([...TYPED, 'spike/png.mjs']),
  // Step E5: OPEN #n,"c:name" (the $146E door).
  'open-files': test([...TYPED]),
  // Step D4 speed: window printing (PRINT #4) in modes 2 and 5 by the program's own frame counter (about 10 s). A measurement.
  // Step D4: the owner's typed test in mode 5 with *save and *load of the picture (about 4 min).
  'windows-picture': test([...TYPED, 'tools/make-tape.mjs']),
  'scld2-window-speed': test(TYPED),
  'commands': test([...TYPED, 'demos']),
  'commands-more': test([...TYPED, 'demos', 'tests/commands-probe-f2.asm', 'tests/commands-probe-f3.asm']),
  'added': test([...CORE, 'demos', 'spike/png.mjs']),
  'page': test(['core', 'app', 'index.html', 'demos', 'roms', 'keyboard', 'tests/browser-lib.mjs']),
  'sound-margin': test(['app/sound-margin.js']),
  'ui-layout': test(['core', 'app', 'index.html', 'demos', 'roms', 'tests/browser-lib.mjs']),
  'ui-behaviour': test(['core', 'app', 'index.html', 'demos', 'roms', 'tapes', 'tests/browser-lib.mjs']),
  'lab': test([...CORE, 'app', 'demos']),
  'machine': test(CORE),
  'machine-vs-tsrun': test([...CORE, 'tests/tsrun-pair.mjs']),
  'basic': test([...CORE, 'demos', 'tools']),
  'pi': test([...CORE, 'demos']),
  'media': test(CORE),
  'keyboard': test([...CORE, 'app', 'keyboard']),
  'z80-own': test(['core', 'tests/z80-bus.js']),
  'hardware-probes': test([...CORE, 'probes']),
  'rom-compare': test([...TYPED, 'tests/rom-compare', 'tests/commands-fit.mjs'],
    ROMS),
  'programs': test([...TYPED, 'tests/programs', 'tests/commands-fit.mjs'], ROMS),
  // Build step 2 of docs/MACHINE_PLAN.md: the video ROM kept on must give the stock results. Needs
  // node rom-video/build.mjs first (out/rom-video/). The comparison gives the stubs' time back (VIDEO_ROM_FREE): with
  // their real time, text is a few per cent slower and timed cases differ. The program set is not run here: two of
  // its programs differ for reasons outside the video ROM (docs/MACHINE_PLAN.md, section 8).
  'video-rom': test([...TYPED, 'rom-video', 'tests/video-rom-fit.mjs', 'tests/commands-fit.mjs']),
  'rom-compare-video': { ...test([...TYPED, 'tests/rom-compare', 'tests/video-rom-fit.mjs', 'rom-video'],
    [...VIDEO_ROMS, '--log', 'out/rom-compare-video.log'], 'rom-compare'), env: { VIDEO_ROM_FREE: '1' } },
  // A measurement, never skipped: it has no pass or fail of its own beyond finishing.
  'bench': { ...test(CORE), always: true },
};

function filesUnder(path) {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).sort().flatMap((name) => filesUnder(join(path, name)));
}
function fingerprint(name) {
  const { uses, args, env } = TESTS[name], hash = createHash('sha256').update(JSON.stringify([args, env ?? null]));
  for (const path of [`tests/${TESTS[name].file ?? name}.mjs`, ...uses]) {
    for (const file of filesUnder(join(ROOT, path))) hash.update(file.slice(ROOT.length)).update(readFileSync(file));
  }
  return hash.digest('hex');
}

const words = process.argv.slice(2), force = words.includes('--force');
const names = words.includes('--all') ? Object.keys(TESTS) : words.filter((w) => !w.startsWith('--'));
const unknown = names.filter((n) => !TESTS[n]);
if (!names.length || unknown.length) {
  console.error(`${unknown.length ? `Unknown: ${unknown.join(', ')}. ` : ''}Tests: ${Object.keys(TESTS).join(' ')}`);
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const passed = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const lines = [];
let failures = 0;
for (const name of names) {
  const before = fingerprint(name);
  if (!force && !TESTS[name].always && passed[name]?.fingerprint === before) {
    lines.push(`SKIP  ${name}: passed ${passed[name].at}, nothing it uses has changed`);
  } else {
    const start = Date.now();
    const result = spawnSync('node', [`tests/${TESTS[name].file ?? name}.mjs`, ...TESTS[name].args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...TESTS[name].env } });
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    writeFileSync(join(OUT, `${name}.log`), output);
    const seconds = Math.round((Date.now() - start) / 1000);
    const tail = output.trim().split('\n').slice(-1)[0]?.slice(0, 200) ?? '';
    if (result.status === 0) passed[name] = { fingerprint: before, at: new Date().toISOString() };
    else { delete passed[name]; failures++; }
    const changed = fingerprint(name) !== before ? ' (files changed while it ran)' : '';
    if (changed) delete passed[name];
    lines.push(`${result.status === 0 ? 'PASS' : 'FAIL'}  ${name}: exit ${result.status}, ${seconds} s${changed}. Last line: ${tail}`);
    writeFileSync(STATE, JSON.stringify(passed, null, 1));
  }
  console.log(lines.at(-1));
}
const summary = `${lines.join('\n')}\n${failures} failed\n`;
writeFileSync(join(OUT, 'summary.txt'), summary);
console.log(`${failures} failed. Logs: out/tests/`);
process.exit(failures ? 1 : 0);
