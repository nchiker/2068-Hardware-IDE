// One command for the tests, so that whoever reviews them only reads the result.
//   node tests/run.mjs NAME...      these tests (demos or demos-page: every demo of it)
//   node tests/run.mjs --all        every unit but those marked `only` (by name or --everything): before a push
//   node tests/run.mjs --everything every unit, forced, with no stock cache: only after a Node, Chrome or sjasmplus
//                                   upgrade, or when the owner asks (not at a step's end). A failure the selection would have
//                                   skipped is said so: such a line is a wrong list below, widen it.
//   node tests/run.mjs --why FILE...  the units a change to these files would run (nothing is run)
//   node tests/run.mjs --list UNIT    the files a unit depends on (nothing is run)
//   add --force to run a test again although nothing it depends on has changed
//   add --jobs N to run up to N tests at once (default 1: one at a time, in the order listed). --jobs alone, with no
//   number, takes half of os.availableParallelism(), at most 6. Tests marked `alone` (anything timed by the wall
//   clock, and page and pi-demos, which fail under load) run by themselves, after all the others. Of the browser tests two run together; of another `group`, one. A test with workers of its own
//   (rom-compare, rom-compare-video, programs) then runs 2 of them and counts as 2 of the N. The console shows each
//   test's result as one line when it finishes.
// Each test's output goes to out/tests/NAME.log; the result of this run to out/tests/summary.txt. A test that
// passed before is SKIPPED while the files it depends on are unchanged. Exit 1 if any fails.
//
// What a unit depends on (docs/TEST_SPLIT_PLAN.md 2.2): its test file, every file its relative imports reach (followed
// here; core/ is never followed, it is named as a group), and the files and groups named for it below. A unit is a test
// file, or one part of it chosen by an argument: file:part.
"use strict";
import { spawn, execFileSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve, relative, dirname } from 'node:path';
import { DEMOS } from '../app/lab.js';
import { INCLUDE as CARD_LIST } from '../tools/pi-stage.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'out/tests');
const STATE = join(OUT, 'passed.json');
const TIMES = join(OUT, 'times.json');          // seconds each test took last time: longest first when tests run at once

// The groups. Test libraries are not named here: the imports bring them in.
const CORE = ['core'];                           // all of it: the optional parts are not told apart
const STOCK = ['roms/ts2068-0.rom', 'roms/ts2068-1.rom'];
const CMD_ROM = ['roms/commands.bin'];           // the bytes; commands-bin proves that rom-ext/ builds to them
const VIDEO_ROM = ['roms/ts2068-0-video.rom', 'roms/screen-bank.bin', 'roms/screen-bank-64x24.bin', 'roms/screen-bank-64x48.bin', 'roms/video-doors.json'];
const LEAP = ['roms/leap-0.rom', 'roms/leap-1.rom'];
const LEAPNEXT = ['roms/leapnext-0.rom', 'roms/leapnext-1.rom', 'roms/leapnext-banks.bin'];
const LEAPNEXTC = ['roms/leapnextc-0.rom', 'roms/leapnextc-1.rom', 'roms/leapnextc-banks.bin'];
// The roms folder without LeapNext's and LeapNext-C's files and the README: the FPGA units read these, and only the units with LEAPNEXT in their list read LeapNext's (a refresh of LeapNext's ROMs then runs about 15 units, not 109).
const LAB_ROMS = readdirSync(join(ROOT, 'roms')).filter((n) => !/^leapnextc?-|^README|^LICENSE-LEAPNEXTC/.test(n)).sort().map((n) => `roms/${n}`);
const MACHINE = [...CORE, ...STOCK];
const STOCK_HDL = [...MACHINE, 'fpga/rtl/stock', 'fpga/vendor/t80', 'fpga/vendor/jt49', 'fpga/sim/jt49.mjs', 'fpga/sim/t80', 'fpga/sim/trace', 'fpga/sim/machine', 'fpga/tools.lock'];   // F4
const SCLD_RTL = ['fpga/rtl/scld2', 'fpga/ucasm.mjs'];   // the SCLD 2 as ts_top builds it (connected stage C4): in the board units that build ts_top or need its files
const HDMI_HDL = ['fpga/rtl/ts_hdmi.v', 'fpga/rtl/ts_hdmi_xs.v', 'fpga/rtl/ts_tone.v', 'fpga/rtl/ts_tmds.v', 'fpga/hdmi-ref.mjs', 'fpga/sim/hdmi', 'tests/fpga-hdmi-unit.mjs'];
const BOARD_HDL = [...STOCK_HDL, 'fpga/rtl/board', 'fpga/sim/board', 'fpga/sim/sd_model.v', 'fpga/rtl/sd_engine.v', 'fpga/rtl/ts_tmds.v', 'fpga/rtl/ts_uart_tx.v', 'fpga/rtl/ts_meas.v', 'fpga/boards/tangnano20k/pins.mjs', 'fpga/gen-keys.mjs', 'fpga/gen-board.mjs', 'fpga/build/roms.mjs', 'app/pc-keyboard.js', ...LAB_ROMS];   // F5
const ROM_HDL = [...BOARD_HDL, 'fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/sim/spi', 'fpga/sim/boot'];   // F7
// The whole board folder (ts_top.v, constraints): only the units that lint or generate from it. BOARD_HDL has pins.mjs alone.
const BOARD_DIR = 'fpga/boards/tangnano20k';
// The parts of fpga/sim the machine benches read; not sim/boot, sim/store, sim/scld2c or the clock benches.
const SIM = ['fpga/sim/board', 'fpga/sim/scld2', 'fpga/sim/trace', 'fpga/sim/t80', 'fpga/sim/machine', 'fpga/sim/spi', 'fpga/sim/jt49.mjs', 'fpga/sim/sd_model.v'];
const TYPED = [...MACHINE, ...CMD_ROM, ...VIDEO_ROM];
const GW_HDL = [...BOARD_HDL, 'fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/sim/spi', 'tests/fpga-f8-fit.mjs', 'core', 'roms/commands.bin'];   // F8
const MEM_HDL = [...GW_HDL, 'tests/fpga-f9-fit.mjs', 'tests/memory-banks.tap', 'demos/memory.tap', 'demos/dma.tap'];   // F9
// The page in Chrome: what the server gives it. Not CMD_ROM: the same bytes are typed at on the same core without Chrome.
const PAGE = [...MACHINE, ...VIDEO_ROM, ...LEAP, ...LEAPNEXT, ...LEAPNEXTC, 'app', 'index.html'];
// Imports that bring files with them, read through paths the follower cannot see.
const BRINGS = {
  'rom-ext/commands-build.mjs': ['rom-ext'],     // a test that builds the command ROM from its sources
  'rom-video/build.mjs': ['rom-video'],          // and one that builds the video ROM
  'tests/commands-lib.mjs': VIDEO_ROM,
};
const MAKE_TAPE = 'tools/make-tape.mjs';
const PI_KIT = ['tools/pi-kit.mjs', 'core/config.js', 'tools/pi-card.sh', 'tools/pi-bridge.py', 'tools/pi_net.py', 'pi'];
const tapes = (...names) => names.map((n) => `demos/${n}.tap`);
// The stock ROM on both sides, with the "*" command hardware fitted.
const ROMS = ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/commands-fit.mjs'];
const VIDEO_ROMS = ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/video-rom-fit.mjs'];
// uses: the files and folders named for the unit (beside its file and its imports).
// alone: true -> runs with nothing else running (for what is timed by the wall clock or has failed under load; a speed
// test that counts the 2068's own frames is neither). group: 'x' -> at most GROUP_SIZE[x] (or 1) of group x together. only: true -> not in --all (run by name and by --everything).
// skip: files the imports would bring that this unit never loads. names: folders whose committed file NAMES count.
// cache: true -> given --cache STOCK_CACHE (not with --everything). after: 'x' -> not before x has finished, if x is to run.
const test = (uses, args = [], file = null) => ({ uses, args, file });
const alone = (t) => ({ ...t, alone: true });
// The step-end tier (docs/TEST_SPLIT_PLAN.md 2.5): proofs of something once, run by name and by --everything only.
const stepEnd = (t) => ({ ...t, only: true });
// A test that starts worker threads of its own: with --jobs it gets WORKERS of them and takes that many of the places.
const WORKERS = 2;
const workers = (t) => ({ ...t, weight: WORKERS });
// The stock comparisons keep the reference's results there (docs/TEST_SPLIT_PLAN.md 2.3); delete the folder at will.
const STOCK_CACHE = 'out/stock-cache';
const BROWSER = 'browser';   // a Chrome and a server each (ports are chosen by the system), each test with its own out/ folder
const GROUP_SIZE = { [BROWSER]: 2 };
// One unit for each demo a demo test has checks for: the ids are the only('id') of the file, and must be demos of app/lab.js.
function perDemo(file, uses, extra = {}) {
  const text = readFileSync(join(ROOT, `tests/${file}.mjs`), 'utf8');
  const ids = [...text.matchAll(/\bonly\('([\w-]+)'\)/g)].map((m) => m[1]);
  // A block written another way would get no unit and never run, with nothing to show it.
  if (ids.length !== [...text.matchAll(/\bif \(only\b|\bonly\(/g)].length) throw new Error(`tests/${file}.mjs: each demo block must be written if (only('id'))`);
  return Object.fromEntries(ids.map((id) => {
    const demo = DEMOS.find((d) => d.id === id);
    if (!demo) throw new Error(`tests/${file}.mjs checks "${id}", which is not a demo of app/lab.js`);
    return [`${file}:${id}`, { ...test([...uses, `demos/${demo.file}.tap`, `demos/${demo.file}.bas`], [id], file), ...extra }];
  }));
}
const TESTS = {
  'scld2-watch': test(TYPED),
  'doors': test(TYPED),
  'scld2-tell': test(TYPED),
  'scld2-colours': test(TYPED),
  'scld2-box': test(TYPED),
  'scld2-tape': test([...TYPED, 'demos/scld2-picture.tap']),
  'scld2-tape-real': stepEnd(test(TYPED, ['real'], 'scld2-tape')),
  // Step D1: modes 3-6 in the chip. Needs the movable stock source (node tools/rom/movable.mjs), as video-rom does.
  'scld2-modes': { ...test([...TYPED, 'demos/scld2-modes.tap']), group: 'video-build' },
  // Step D2: text in 64 columns (modes 3-6) from BASIC. Slow (about 8 min); MODES=3,5 runs some modes only.
  'scld2-text64': { ...test([...TYPED, 'demos/scld2-picture.tap']), group: 'video-build' },   // both build the video ROM into out/rom-video/build: never together (review 9)
  // Step D3: PLOT, DRAW, CIRCLE, POINT, ATTR, SCREEN$ in modes 3-6, against stock's in mode 0 (about 1 min).
  'scld2-draw64': test(TYPED),
  // Step D3 speed: DRAW and CIRCLE in modes 0, 2 and 5 by the program's own frame counter (about 1 min). A measurement.
  'scld2-draw64-speed': test(TYPED),
  // Modes 1 and 2 against the chip before step D1, which it reads from git (commit e926891): needs the history.
  'scld2-old': stepEnd(test(MACHINE)),
  // Step F (motion, docs/STEP_F_PLAN.md): F1 two pictures in the chip; the words typed with real keys (F1 pictures, F2 *camera, F3 sprites).
  'scld2-pictures': test(TYPED),
  'scld2-offset': test(MACHINE),
  'scld2-sprites': test(MACHINE),
  // The drawing commands (docs/SCLD2_DRAWING_BRIEF.md, parts L1 to L4; the demo: scld2-draw-demo), against plain models and the chip before them (read from git, commit 3f02eb0): needs the history.
  'scld2-draw': test(MACHINE),
  'scld2-draw-demo': test([...MACHINE, 'demos/scld2-draw.tap']),
  // The RAM slot counter (docs/FPGA_ARCHITECTURE.md 2.8): known counts by hand, and counting changes nothing (about 3 min).
  'slot-count': stepEnd(test(TYPED)),
  // The engine's time in RAM slots and the watch redraw's charge (docs/FPGA_ARCHITECTURE.md 8.1, 8.2): hand-worked times, and the counter agrees.
  'engine-time': stepEnd(test(TYPED)),
  'demo-listings': test([...TYPED, 'demos']),
  // Step R (docs/STEP_R_PLAN.md): the Showcase demo's interrupt music player (needs sjasmplus).
  'showcase-player': test([...TYPED, 'demos/showcase-player.asm', 'demos/music-player.inc', 'demos/showcase-tune.inc']),
  // The Christmas demo (docs/XMAS_DEMO_PLAN.md): its music, with the same player and its own tunes.
  'christmas-player': test([...TYPED, 'demos/christmas-player.asm', 'demos/music-player.inc', 'demos/christmas-tune.inc']),
  'motion': test([...TYPED, ...tapes('motion')]),
  'manual-pages': { ...test([...PAGE, 'manual', 'tools/manual-build.mjs', 'tools/pages-prep.mjs', 'tools/serve.mjs', 'site', 'LICENSE', 'CREDITS.md']), group: BROWSER },
  'manual-motion': test([...TYPED, 'manual/index.html']),
  'manual-words': test([...TYPED, 'manual/index.html']),
  'motion-words': test(TYPED),
  // Step G (docs/STEP_G_PLAN.md): the "*" words give the same as before the fast number paths (recorded from the ROM of af9e464).
  // The step F fresh review's fixes (M1 sprite go, L1 stack, L3 shape and the view), step G.
  'motion-fresh': test(TYPED),
  'motion-flip': test(TYPED),
  'fast-speed': test(TYPED),
  'fast-numbers': stepEnd(test([...TYPED, 'tests/fast-numbers.expected.json'])),
  'channels': test(TYPED),
  // Step E1: the storage part, registers $C0-$CF (docs/STORAGE.md), driven as a program drives it; and its demo and speed test.
  'storage-hw': test([...TYPED, 'demos/storage-hw.tap']),
  'storage-speed': test([...TYPED, 'tests/storage-speed.asm', 'demos/storage.inc']),
  // Step E2: the Pi bridge's folder routes and the page's bridge host with the part on top (needs python3); and the page: Files panel, kept after a reload.
  'storage-pi': test(MACHINE),
  // The demos clicked in the page: not core and not the command ROM, demos:ID runs the same demo on the same core and bytes.
  ...perDemo('demos-page', [...VIDEO_ROM, 'app', 'index.html'], { group: BROWSER }),
  ...perDemo('demos', TYPED),
  // Every demo clicked one after another in one page, as the panel is used: what a demo leaves behind meets the next.
  'demos-page-all': stepEnd({ ...test([...VIDEO_ROM, 'app', 'index.html', 'demos'], [], 'demos-page'), group: BROWSER }),
  'storage-lab': { ...test([...PAGE, ...tapes('storage-hw')]), group: BROWSER },
  'windows': test(TYPED),
  // Step E0 study: code above the gate (docs/STEP_E_PLAN.md "E0 results"). The $146E door study became the real OPEN door (E5); its test is open-files.
  'above-gate': stepEnd(test(TYPED)),
  // Step E3: SAVE, LOAD, VERIFY, MERGE with "c:name" through the EXROM tape door; CAT, ERASE, *tape (docs/STORAGE.md "E3 as built").
  'tape-door': test(TYPED),
  // Step E3, last part: plain CAT and ERASE through the syntax-error door (docs/STEP_E_PLAN.md decision 17).
  'plain-words': test(TYPED),
  // Step E4: pictures to storage (*save/*load "c:name" screen).
  'picture-files': test(TYPED),
  // Step E5: OPEN #n,"c:name" (the $146E door).
  'open-files': test(TYPED),
  // Step E6: m:, the RAM disk, a second volume in the storage part (register $CD, command 10); FORMAT "m:";n.
  'ram-disk': test(TYPED),
  'ram-disk-speed': test(TYPED),
  'open-speed': test(TYPED),
  // Step S (docs/STEP_S_PLAN.md): LPRINT and LLIST into a file.
  'print-file': test(TYPED),
  'window-input': test(TYPED),
  'tape-door-speed': test(TYPED),
  // Step N (docs/NETWORK_PLAN.md): the network part, registers $D0-$DF, with pretend hosts. No test reaches the internet.
  'net-part': test(TYPED),
  // The web ("w:") typed with real keys over a pretend fetch; and the Network tick and the browser's fetch in the page.
  'web': test([...TYPED, 'app/web-host.js', 'app/disk-host.js']),
  'web-lab': { ...test([...PAGE, 'tools/pi-bridge.py', 'tools/pi_net.py', 'tests/pretend-bridge.py']), group: BROWSER },
  'link': test([...TYPED, 'app/web-host.js', 'app/link-host.js']),
  'link-lab': { ...test([...PAGE, 'demos/network.tap', 'demos/network.txt']), group: BROWSER },
  'network-demo': test([...TYPED, 'app', 'demos/network.tap', 'demos/network.txt']),
  'net-speed': test([...TYPED, 'app/web-host.js', 'app/link-host.js']),
  'bridge-net': test([...TYPED, 'app', 'tools/pi-bridge.py', 'tools/pi_net.py', 'tests/pretend-bridge.py', 'tests/pi-net-rules.py']),
  // The shipped roms/commands.bin is the build of the sources.
  'commands-bin': test([...MACHINE, ...CMD_ROM, 'rom-ext', 'demos/storage.inc']),
  // Step D4 speed: window printing (PRINT #4) in modes 2 and 5 by the program's own frame counter (about 10 s). A measurement.
  // Step D4: the owner's typed test in mode 5 with *save and *load of the picture (about 4 min).
  'windows-picture': test(TYPED),
  'scld2-window-speed': test(TYPED),
  'commands': test(TYPED),
  'commands-more': test(TYPED),
  'added': test([...MACHINE, ...tapes('scld2-colours'), 'tests/memory-banks.tap']),
  // The mouse ports, and the page's pointer capture (docs/MOUSE_BORDER_SPRITES_PLAN.md, P1).
  'mouse': test([...MACHINE]),
  'mouse-demo': test([...MACHINE, 'demos/mouse.tap']),
  'page': alone({ ...test([...PAGE, 'keyboard', 'tapes/labtest.tap', 'demos/pi.ts2068.json', 'LICENSE',
    ...tapes('pi-pins', 'scld2-colours', 'memory', 'flipbook', 'video')]), group: BROWSER }),
  'page-speed': alone({ ...test(PAGE), group: BROWSER }),
  'sound-margin': test(MACHINE),
  'step-down': test(MACHINE),
  'root-tools': test(['tools/root']),
  'ui-layout': { ...test([...PAGE, ...tapes('memory')]), group: BROWSER },
  'ui-behaviour': { ...test([...PAGE, 'tapes/labtest.tap', ...tapes('memory', 'scld2-colours', 'flipbook', 'scld2-picture')]), group: BROWSER },
  'lab': test([...MACHINE, 'app', 'demos']),
  'machine': test(MACHINE),
  'leapnext': test([...CORE, ...LEAP, ...LEAPNEXT, 'roms/README.md', 'app/pc-keyboard.js']),
  'leapnextc': test([...CORE, ...LEAPNEXTC, 'roms/leap-0.rom', 'roms/README.md', 'app/paste.js', 'app/pc-keyboard.js', 'app/manual-links.js']),
  'machine-vs-tsrun': stepEnd(test(MACHINE)),
  'basic': test([...MACHINE, 'demos/basic-move.asm', 'demos/hw.inc']),
  'pi': test([...MACHINE, ...tapes('pi-pins')]),
  // Step T0 (docs/STEP_T_PLAN.md): the bridge's setup routes (python3), and the kiosk's page in Chrome served by it: F9, the full
  // machine, a setup kept and coming back, Starting setup, a bad saved setup.
  'pi-setup': test([...MACHINE, 'tools/pi-bridge.py', 'pi/full.ts2068.json']),
  // Step T3a: the GitHub workflow that builds the card, read as text, and the build script's options (--check, no sudo).
  'card-workflow': test(['.github/workflows/card.yml', 'tools/pi-image-build.sh', 'tools/pi-stage.mjs', 'tools/release-assets.mjs']),
  'pi-lab': { ...test([...PAGE, 'tools/pi-bridge.py', 'tools/pi_net.py', 'pi/full.ts2068.json']), group: BROWSER },
  // Step T1 (docs/STEP_T_PLAN.md): the root helper with a pretend nmcli, and the system files read as text.
  'pi-helper': test(['pi/system/helper', 'tests/fake-nm.py']),
  'pi-admin': test(['pi/system/helper', 'tests/fake-nm.py', 'tools/pi-bridge.py', 'tools/pi_net.py']),
  'pi-network': { ...test([...PAGE, 'pi/system/helper', 'tests/fake-nm.py', 'tools/pi-bridge.py', 'tools/pi_net.py']), group: BROWSER },
  // Step T2: updates in the helper: signatures (throwaway keys), archives, the trial, the factory copy, a stop after every write step.
  'pi-update': test(['pi/system/helper', 'tests/fake-nm.py', 'tests/update-lib.mjs']),
  'pi-update-screen': { ...test([...PAGE, 'pi/system/helper', 'tests/fake-nm.py', 'tests/update-lib.mjs', 'tools/pi-bridge.py', 'tools/pi_net.py']), group: BROWSER },
  // Step T3b: the release scripts (update files, signing with throwaway keys) and the helper installing what they made.
  'pi-release': test(['pi/system/helper', 'pi/system/update-keys', 'tests/fake-nm.py', 'tests/update-lib.mjs', 'tools/release-assets.mjs', 'tools/release-sign.sh', 'tools/pi-stage.mjs']),
  'pi-system': test(['pi/system', 'pi/labwc', 'pi/ts2068-kiosk.service', 'tools/pi-kiosk-setup.sh', 'tools/pi-image-build.sh']),
  // Step L (docs/STEP_L_PLAN.md): the Pi 400 trial kit, on this computer only. It copies the committed (HEAD) files, so
  // neither part needs the app, core, ROMs or demos in its list. pi-card (check, copy, back, off, autostart) depends on
  // the names of the committed files that go on the card; pi-demos on what the kit drives in a browser.
  'pi-card': { ...test([...PI_KIT], ['card'], 'pi-trial'), skip: ['tools/pi-demos.mjs'], names: CARD_LIST },
  'pi-demos': alone({ ...test([...PI_KIT, 'tools/pi-demos.mjs', 'app/speed.html', 'app/speed.js'], ['demos'], 'pi-trial'), group: BROWSER }),
  // The card image (docs/PI_CARD_BUILD_PLAN.md), if one has been built here: out/pi-image/ is not a file this runner
  // can watch, so it is never skipped. Without an image it says so and passes.
  'pi-image': { ...test(['tools/pi-image-build.sh', 'tools/pi-kiosk-setup.sh', 'pi']), always: true },
  'media': test([...MACHINE, 'tapes']),
  // Step M (docs/STEP_M_PLAN.md): the DMA part (needs sjasmplus).
  'dma': test([...TYPED, 'demos/dma.inc']),
  'dma-words': test(TYPED),
  'dma-speed': alone(test([...TYPED, 'demos/dma.inc'])),
  // Step P (docs/STEP_P_PLAN.md): *sprites, typed with real keys, and its speed.
  'sprites-words': test(TYPED),
  'sprites-speed': test(TYPED),
  // docs/STORE_FETCH_PLAN.md: *store and *fetch, typed with real keys.
  'store-words': test(TYPED),
  'store-speed': test(TYPED),
  // Step I (docs/STEP_I_PLAN.md): the second AY.
  'sound2': test(TYPED),
  'sound-cmd': test(TYPED),
  'sound2-mix': test([...MACHINE, 'app/tsrun']),
  'sound2-speed': alone(test([...MACHINE, ...CMD_ROM, 'app/tsrun'])),
  'speed-regs': test(MACHINE),
  'speed-door-speed': alone(test([...TYPED, ...tapes('speed')])),
  'speed-cmd': test(TYPED),
  'menu-cmd': test(TYPED),
  // Step J (docs/STEP_J_PLAN.md): the "@" functions, typed with real keys.
  'functions': test(TYPED),
  'functions-speed': test(TYPED),
  'slow-door': test(TYPED),
  'keyboard': test([...MACHINE, ...LEAP, 'app', 'keyboard']),
  'paste': test([...MACHINE, ...LEAP, ...LEAPNEXT, 'app/paste.js', 'app/pc-keyboard.js']),
  // Step Q (docs/STEP_Q_PLAN.md): the new keys' registers and the page's mapping.
  'keys-part': test([...TYPED, 'app']),
  'keys-words': test([...TYPED, 'app/pc-keyboard.js']),
  'keys-speed': test(TYPED),
  // Task P (docs/RUNBOOK_FPGA_ADVANCED.md): the friend's Pico bridge note, its table and the frame checker; no HDL.
  'pico-bridge': test(['fpga/PICO_BRIDGE.md', 'fpga/gen-keys.mjs', 'tools/ch9350-check.mjs', 'app/pc-keyboard.js', 'fpga/pico/pico_bridge', 'tests/pico-logic.cpp']),
  'z80-own': test(CORE),
  // The FPGA parts (fpga/PLAN.md F1b). They need Verilator (fpga/tools.mjs finds it) and exit 77 when it is missing.
  'fpga-tp': test(['fpga/rtl', 'fpga/sim/tp_bench.cpp', 'fpga/sim/tmds_bench.cpp', 'fpga/sim/tp-golden.json', 'fpga/modes.mjs', 'fpga/gen.mjs', 'fpga/boards', 'fpga/tools.lock']),
  // F-37 clock tests (tpc_top: modes 5 and 6): the frequency counter, lock-lost count, text rows and serial report against model clocks.
  'fpga-clk': test(['fpga/rtl', 'fpga/sim/clk_bench.cpp', 'fpga/sim/bcd_bench.cpp', 'fpga/boards', 'fpga/modes.mjs', 'fpga/gen.mjs', 'fpga/tools.lock']),
  'fpga-sdram': test(['fpga/rtl', 'fpga/sim/sd_bench.cpp', 'fpga/sim/sd-golden.json', 'fpga/sim/sd_model.v', 'fpga/sim/sd_sim_top.v', 'fpga/boards', 'fpga/tools.lock']),
  // F2 (fpga/PLAN.md): T80 against our Z80. The bench build and a few vector files and interrupt scenarios (needs Yosys with the GHDL plugin and Verilator);
  // the whole vector set and ZEXDOC/ZEXALL are step-end (slow). The vector files come from `node tools/fetch-vectors.mjs` (test-data/, not tracked).
  'fpga-t80': test([...CORE, 'fpga/vendor/t80', 'fpga/sim/t80', 'fpga/tools.lock', 'test-data/z80']),
  'fpga-t80-vectors': stepEnd(test([...CORE, 'fpga/vendor/t80', 'fpga/sim/t80', 'fpga/tools.lock', 'test-data/z80', 'fpga/figures/t80-vectors.md'])),
  'fpga-t80-zex': stepEnd(test([...CORE, 'fpga/vendor/t80', 'fpga/sim/t80', 'fpga/tools.lock', 'test-data/zex'])),
  // F3: the trace compare. The JS machine's trace against T80 driven by the same inputs (scenarios boot, int-mix, dd13, the slip and the mutations).
  'fpga-trace': test([...MACHINE, 'fpga/vendor/t80', 'fpga/sim/t80', 'fpga/sim/trace', 'fpga/tools.lock']),
  // F3 step-end: 300 frames of boot (about 140 MB a side), run once under the heavy lock.
  'fpga-trace-boot': stepEnd(test([...MACHINE, 'fpga/vendor/t80', 'fpga/sim/t80', 'fpga/sim/trace', 'fpga/tools.lock'])),
  // F4 (fpga/F4_BRIEF.md): the stock machine in HDL against the JS machine, one unit a part (tests/fpga-stock.mjs <part>). Slow ones are step-end and run by name.
  'fpga-stock-mem': test(STOCK_HDL, ['mem'], 'fpga-stock'),
  'fpga-stock-video': test(STOCK_HDL, ['video'], 'fpga-stock'),
  'fpga-stock-contend': test(STOCK_HDL, ['contend'], 'fpga-stock'),
  'fpga-stock-int': test(STOCK_HDL, ['int'], 'fpga-stock'),
  'fpga-stock-keys': test(STOCK_HDL, ['keys'], 'fpga-stock'),
  'fpga-stock-ay': test([...STOCK_HDL, 'fpga/sim/ay'], ['ay'], 'fpga-stock'),
  // F4 step end (slow, run once by name under the heavy lock): 300 frames of boot, and three programs from tests/programs, all from the HDL; rows, RAM and every picture.
  // F5 (fpga/F5_BRIEF.md): the stock machine on the Tang Nano 20K, one unit a part (tests/fpga-board.mjs <part>); a unit is added when its part is built.
  // F7 (fpga/F7_BRIEF.md): ROM sets, one unit a part (tests/fpga-rom.mjs <part>).
  'fpga-spi': test(['fpga/rtl/board/ts_spi.v', 'fpga/sim/spi', 'fpga/tools.lock'], ['spi'], 'fpga-rom'),
  'fpga-boot': test(['fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/sim/boot', 'core/z80.js', 'roms'], ['boot'], 'fpga-rom'),
  'fpga-rom-classic': test(['fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/sim/boot', 'core/z80.js', 'roms'], ['classic'], 'fpga-rom'),     // RS: the stock ROM from the card (JS bench of the boot program)
  'fpga-rom-tapes': test(['fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/sim/boot', 'core/z80.js', 'roms'], ['tapes'], 'fpga-rom'),     // RS: the menu's tape page and the load from the card (JS bench)
  'fpga-rom-carts': test(['fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/sim/boot', 'fpga/sim/trace/scenarios-cart.mjs', 'demos/cart-test.dck', 'core', 'tests/programs/manifest.mjs', 'tests/programs/files.mjs', 'roms'], ['carts'], 'fpga-rom'),     // F-223: the menu's cartridge page and the load from the card (JS bench)
  'fpga-rom-taperule': test(['core', 'tools/make-tape.mjs', 'roms'], ['taperule'], 'fpga-rom'),     // RS: the tape's start and stop rule over the real ROMs (JS)
  'fpga-rom-stock': test([...MEM_HDL, ...ROM_HDL], ['stock'], 'fpga-rom'),     // RS: the card build (no block ROM) equals the JS machine at 1x, and boots Classic from a card
  'fpga-rom-cart': test([...MEM_HDL, ...ROM_HDL, 'tests/programs/manifest.mjs', 'tests/programs/files.mjs'], ['cart'], 'fpga-rom'),     // F-223: cartridge pages in bank 2 equal the JS machine with the cartridge inserted
  'fpga-rom-cartfive': stepEnd(test([...MEM_HDL, ...ROM_HDL, 'tests/programs/manifest.mjs', 'tests/programs/files.mjs'], ['cartfive'], 'fpga-rom')),     // F-223: the other four downloaded cartridges equal the lab (20 min)
  'fpga-rom-menureg': test(['fpga/rtl/board/ts_gw.v', 'fpga/rtl/board/ts_romctl.v', 'fpga/rtl/board/ts_spi.v', 'fpga/sim/boot/menureg_bench.cpp', 'fpga/sim/boot/menureg_top.v', 'fpga/sim/board/build.mjs'], ['menureg'], 'fpga-rom'),     // register $0A: back to the board's menu
  'fpga-rom-cartctl': test(['fpga/rtl/board/ts_romctl.v', 'fpga/rtl/board/ts_spi.v', 'fpga/sim/boot/cartctl_bench.cpp', 'fpga/sim/boot/cartctl_top.v', 'fpga/sim/board/build.mjs'], ['cartctl'], 'fpga-rom'),     // F-223: the cartridge's flags in ts_romctl
  'fpga-rom-cartboot': stepEnd(test([...BOARD_HDL, 'fpga/boot', 'fpga/store/card.inc', 'fpga/sim/boot', 'demos/cart-test.dck', 'tests/programs/manifest.mjs', 'tests/programs/files.mjs'], ['cartboot'], 'fpga-rom')),     // F-223: C, 1, 0 in the menu, then our test cartridge on the board's form equals the lab (16 min)
  'fpga-rom-map': test(ROM_HDL, ['map'], 'fpga-rom'),
  'fpga-rom-map2': test(ROM_HDL, ['map2'], 'fpga-rom'),
  'fpga-rom-map3': test(ROM_HDL, ['map3'], 'fpga-rom'),
  'fpga-board-load': test([...ROM_HDL, ...LEAPNEXT, 'tools/fpga-load.mjs'], ['load'], 'fpga-rom'),
  // Storage (fpga/STORAGE_BRIEF.md): S0, the storage program's build and a visit's entry and exit on the JS bench.
  'fpga-store-bench': test(['fpga/store', 'fpga/build/store.mjs', 'fpga/sim/store', 'core/z80.js']),
  // S1: the card write check on the JS card model with every fault of 13.3, and the PC tool.
  'fpga-store-steps': test(['fpga/store', 'fpga/build/store.mjs', 'fpga/sim/store', 'fpga/sim/boot/boot-bench.mjs', 'core/z80.js']),
  'fpga-store-write': test(['fpga/store', 'fpga/boot/shared', 'fpga/build/store.mjs', 'fpga/sim/store', 'fpga/sim/boot/boot-bench.mjs', 'core/z80.js']),
  'fpga-send': test(['fpga/send', 'fpga/build/send.mjs', 'fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/store/card.inc', 'tools/fpga-send.mjs', 'fpga/sim/boot/boot-bench.mjs', 'core/z80.js']),     // files from the PC (fpga/SEND.md): the tool against the boot and send programs
  'fpga-send-rtl': test(['fpga/rtl/board/ts_send.v', 'fpga/sim/boot/send_bench.cpp', 'fpga/sim/board/build.mjs']),
  'fpga-send-machine': test(['fpga/rtl', 'fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/send', 'fpga/build/send.mjs', 'fpga/gen.mjs', 'fpga/store/card.inc', 'tools/fpga-send.mjs', 'fpga/sim/t80', 'fpga/sim/jt49.mjs', 'fpga/sim/sd_model.v',     // ts_send with T80 and the real boot ROM
    'fpga/sim/spi/sd_card_model.h', 'fpga/sim/board/board_machine_top.v', 'fpga/sim/board/build.mjs', 'fpga/sim/boot/send_machine_bench.cpp']),
  'fpga-store-files': test(['fpga/store', 'fpga/boot/shared', 'fpga/build/store.mjs', 'fpga/sim/store', 'fpga/sim/boot/boot-bench.mjs', 'core/z80.js']),
  // m: (fpga/RAMDISK_HIT_DESIGN.md part 1): the storage program's RAM disk on the JS bench, against the lab's part.
  'fpga-store-ram': test(['fpga/store', 'fpga/boot/shared', 'fpga/build/store.mjs', 'fpga/sim/store', 'fpga/sim/boot/boot-bench.mjs', 'core/z80.js', 'core/storage-part.js']),
  // The network through the helper board (fpga/NET_WIRE.md): E1, the Z80 part on the JS bench; E2, the helper's C++ against the lab's hosts (needs g++).
  'fpga-net': test(['fpga/store', 'fpga/build/store.mjs', 'fpga/sim/store', 'core/z80.js', 'core/net-part.js', 'app/link-host.js']),
  'fpga-net-helper': test(['fpga/pico/net_helper', 'fpga/sim/store', 'core/net-part.js', 'app/link-host.js', 'app/web-host.js']),
  'fpga-net-rtl': test(['fpga/rtl/board/ts_net.v', 'fpga/rtl/board/ts_uart_rx.v', 'fpga/sim/board', 'fpga/pico/net_helper']),
  'fpga-net-scene': stepEnd(test([...BOARD_HDL, 'fpga/store', 'fpga/build/store.mjs', 'fpga/sim/trace', 'fpga/sim/spi', 'fpga/sim/boot', 'fpga/pico/net_helper', 'fpga/boot', 'fpga/store/card.inc', 'tools/fpga-card.mjs'])),
  'net-board-check': test([...TYPED, 'app/web-host.js', 'app/link-host.js', 'app/pc-keyboard.js', 'fpga/PICO_BRIDGE.md']),
  'fpga-store-load': test([...BOARD_HDL, 'fpga/store', 'fpga/build/store.mjs', 'fpga/sim/trace', 'fpga/sim/spi', 'tests/fpga-store-load.mjs']),
  'fpga-store-door': test([...BOARD_HDL, 'fpga/store', 'fpga/build/store.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace', 'tests/fpga-store-door.mjs']),
  'fpga-store-card': test(['fpga/store', 'fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/build/store.mjs', 'fpga/gen.mjs', 'fpga/sim/store', 'fpga/sim/boot', 'fpga/sim/spi', 'tools/fpga-write-test.mjs', 'core/z80.js']),
  'fpga-menu': test(['tests/fpga-menu.mjs', 'fpga/boards/tangnano20k/ts_top.v', 'fpga/sim/boot', 'fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'core/z80.js', 'roms'], [], 'fpga-menu'),     // the boot menu takes every NEEDS.TXT word the release build has
  'fpga-card': test(['tools/fpga-card.mjs', 'fpga/sim/boot', 'fpga/boot', 'fpga/store/card.inc', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'core/z80.js', 'roms'], ['card'], 'fpga-rom'),
  'fpga-rom-rel': test([...ROM_HDL, ...LEAPNEXT], ['rel'], 'fpga-rom'),      // R0: the card boot in the release build's form (LOADER_SERIAL 0)
  'fpga-rom-leap': stepEnd(test(ROM_HDL, ['leap'], 'fpga-rom')),
  // F8 (fpga/F8_BRIEF.md): the gateway, one unit a part (tests/fpga-gw.mjs <part>); a unit is added when its part is built.
  'fpga-f8-fit': test(['tests/fpga-f8-fit.mjs', 'core', 'roms/commands.bin', 'fpga/rtl/board/ts_doors.v'], ['fit'], 'fpga-gw'),   // ts_doors.v: the door-address set-equality reads it by a built path (F8 end review E2)
  'fpga-f8-speed': test(['tests/fpga-f8-fit.mjs', 'tests/commands-lib.mjs', 'demos/gateway.bas', 'demos/basic-tape.mjs', 'core', 'roms/commands.bin', ...VIDEO_ROM], ['speed'], 'fpga-gw'),
  'fpga-gw-regs': test([...GW_HDL, ...LEAPNEXT], ['regs'], 'fpga-gw'),
  // The mouse (P3): frames into ts_keys, release and debug; and the CPU's reads of its three ports on the board machine.
  'fpga-mouse-keys': test([...BOARD_HDL, 'tools/fpga-mouse.mjs'], ['keys'], 'fpga-mouse'),
  'fpga-mouse-ports': test([...GW_HDL, 'tools/fpga-mouse.mjs'], ['ports'], 'fpga-mouse'),
  'fpga-gw-store': test(GW_HDL, ['store'], 'fpga-gw'),
  'fpga-gw-io': test(GW_HDL, ['io'], 'fpga-gw'),
  'fpga-f8-classicx': stepEnd(test([...GW_HDL, 'tests/programs'], ['classicx'], 'fpga-gw')),
  'fpga-gw-doors-fill': test(GW_HDL, ['doors', 'fill'], 'fpga-gw'),
  'fpga-gw-doors-words': test(GW_HDL, ['doors', 'words'], 'fpga-gw'),
  'fpga-gw-doors-tape': test(GW_HDL, ['doors', 'tape'], 'fpga-gw'),
  'fpga-gw-doors-direct': test(GW_HDL, ['doors', 'direct'], 'fpga-gw'),
  'fpga-gw-doors-plants': test(GW_HDL, ['doors', 'plants'], 'fpga-gw'),
  // F9 (fpga/F9_BRIEF.md): added memory and the DMA, one unit a part (tests/fpga-mem.mjs <part>); a unit is added when its part is built.
  'fpga-f9-fit': test(['tests/fpga-f9-fit.mjs', 'core', 'roms/commands.bin'], ['fit'], 'fpga-mem'),
  // F10 part 1 (F9 end review): the real tapes and the F9 words on the F9 fit; each takes minutes warm, so the step end runs them
  'fpga-f9-memory-tap': stepEnd(test(MEM_HDL, ['memory', 'memory-tap'], 'fpga-mem')),
  'fpga-f9-dma-tap': stepEnd(test(MEM_HDL, ['memory', 'dma-tap'], 'fpga-mem')),
  'fpga-f9-words': stepEnd(test(MEM_HDL, ['memory', 'words'], 'fpga-mem')),
  'fpga-f9-memory-plants': stepEnd(test(MEM_HDL, ['memory', 'plants'], 'fpga-mem')),
  // F10 (fpga/F10_BRIEF.md): the speed; tests/fpga-spd.mjs <part>
  'fpga-f10-fit': test(['tests/fpga-f10-fit.mjs', 'tests/fpga-f9-fit.mjs', 'tests/fpga-spd.mjs', 'core', 'roms/commands.bin'], ['fit'], 'fpga-spd'),
  'fpga-f10-speed': test(['tests/fpga-f10-fit.mjs', 'tests/fpga-f10-speed.mjs', 'tests/fpga-f9-fit.mjs', 'tests/fpga-spd.mjs', 'core', 'roms/commands.bin'], ['speed'], 'fpga-spd'),
  'fpga-trace-ticks': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs'], ['ticks'], 'fpga-spd'),
  'fpga-trace-ticks-hdl': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs'], ['hdl-ticks'], 'fpga-spd'),
  'fpga-spd-slow-2x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'slow'], 'fpga-spd'),      // part 5: the slow door's loops, $08 and the 1x entry at 2x and 4x (typed, 60 to 90 frames: minutes)
  'fpga-spd-slow-4x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'slow'], 'fpga-spd'),
  'fpga-spd-slow-plants-2x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'slowplants'], 'fpga-spd'),
  'fpga-spd-slow-plants-4x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'slowplants'], 'fpga-spd'),
  'fpga-spd-fill-2x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'fill'], 'fpga-spd'),      // F-161 item 8: `*FILL 40` typed into program lines (the F8 door scenarios), the doors at T1 and the command bank at speed
  'fpga-spd-fill-4x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'fill'], 'fpga-spd'),
  'fpga-spd-dma-2x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'dma'], 'fpga-spd'),      // part 6 (F-98): the DMA at speed, every F9 mover scenario plus the read-back, short pieces, the refresh round and the hold across the frame end, at 2x
  'fpga-spd-dma-4x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'dma'], 'fpga-spd'),
  'fpga-spd-dma-plants-2x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'dmaplants'], 'fpga-spd'),      // part 6 plants: h by the 1x formula, the pause from phase-6 events, a paused tick end - 1 (D = 24 at 4x only)
  'fpga-spd-dma-plants-4x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'dmaplants'], 'fpga-spd'),
  'fpga-spd-dma-plants-1x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-1x', 'dmaplants1'], 'fpga-spd'),      // the paused tick end - 1 once at 1x (brief part 6)
  'fpga-spd-dcap': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'dcap'], 'fpga-spd'),      // F-162: fn-hi and tape-C-hi (the doors' captured bytes above $8000) at 4x against the JS 4x traces; DCAP counted
  'fpga-spd-dcap-2x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'dcap'], 'fpga-spd'),
  'fpga-spd-dcap-plants': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'dcapplants'], 'fpga-spd'),      // ATSIGN on fn-hi, ARM on tape-C-hi, SPD_DCAP on tape-C-var-hi (a buffer miss)
  'fpga-spd-tags': test(['tests/fpga-spd-tags.mjs', 'core/slow-door.js', 'fpga/rtl/stock/ts_mem.v', 'fpga/rtl/board/ts_gw.v', 'fpga/figures/f10-speed.md', 'roms/ts2068-0.rom', 'roms/ts2068-1.rom'], [], 'fpga-spd-tags'),      // F-161 item 7: the board's tag ranges against core/slow-door.js, the not-designed list, the $08 read is base
  'fpga-spd-top1': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['top1'], 'fpga-spd'),      // F-160: the board's top (TOP 1) at 2x and a 4x request
  'fpga-spd-cyc1': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches'], ['cyc1'], 'fpga-spd'),      // part 3
  'fpga-spd-core-2x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'a'], 'fpga-spd'), 'fpga-spd-core-2x-f9': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'b'], 'fpga-spd'), 'fpga-spd-core-2x-plants': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'plants'], 'fpga-spd'),      // part 4
  'fpga-spd-core-4x': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'a'], 'fpga-spd'), 'fpga-spd-core-4x-f9': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'b'], 'fpga-spd'), 'fpga-spd-core-4x-plants': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'plants'], 'fpga-spd'),
  'fpga-spd-core-2x-long': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', 'long'], 'fpga-spd'),      // part 4 d, e: stock boot and Leap V2 from bank 2, 20 frames
  'fpga-spd-core-4x-b2': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'b2'], 'fpga-spd'),      // F-160 step 8: f9-cmd at 4x with HOME read from the SDRAM (the patched places reach the late-byte multiplexer)
  'fpga-spd-core-4x-long': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'long'], 'fpga-spd'),
  'fpga-f10-classic4x': stepEnd(test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-4x', 'classic'], 'fpga-spd')),      // part 7 (F10_BRIEF part 7): Classic's boot, 300 frames at 4x (TOP=2 bench) against the JS stock machine at 4x
  'fpga-f10-programs4x': stepEnd(test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace', 'tests/programs'], ['core-4x', 'progs'], 'fpga-spd')),      // part 7: androids, 150 frames at 4x (TOP=2 bench) against the JS machine at 4x
  'fpga-spd-1x-under-2x': stepEnd(test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], ['core-2x', '1xu'], 'fpga-spd')),      // F10 end review I1: board checks 6 and 7's lines with the setting at 1x under a ceiling of 2x equal the JS trace
  'fpga-spd-regs1': test([...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'tests/fpga-spd.mjs', 'fpga/vendor/t80/patches'], ['regs1'], 'fpga-spd'),
  'fpga-mem-slots-lo': test(MEM_HDL, ['slots', 'lo'], 'fpga-mem'),
  'fpga-mem-slots-hi': test(MEM_HDL, ['slots', 'hi'], 'fpga-mem'),
  'fpga-mem-slots-misc': test(MEM_HDL, ['slots', 'misc'], 'fpga-mem'),
  'fpga-mem-slots-banks': test(MEM_HDL, ['slots', 'banks'], 'fpga-mem'),
  'fpga-mem-slots-plants': test(MEM_HDL, ['slots', 'plants'], 'fpga-mem'),
  'fpga-dma-stall': test(['tests/fpga-dma-stall.mjs', 'tests/fpga-f9-fit.mjs', 'fpga/sim/trace', 'core', 'roms/commands.bin']),
  'fpga-dma-hold': test(MEM_HDL, ['slots', 'hold'], 'fpga-mem'),
  'fpga-dma-regs': test(MEM_HDL, ['slots', 'dma'], 'fpga-mem'),
  'fpga-dma-move-a': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'a'], 'fpga-mem'),
  'fpga-dma-move-b': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'b'], 'fpga-mem'),
  'fpga-dma-move-big': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'big'], 'fpga-mem'),
  'fpga-dma-move-ovl': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'ovl'], 'fpga-mem'),
  'fpga-dma-move-fill': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'fill'], 'fpga-mem'),
  'fpga-dma-move-sweep': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'sweep'], 'fpga-mem'),
  'fpga-dma-move-disp': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'disp'], 'fpga-mem'),
  'fpga-dma-move-plants': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'plants'], 'fpga-mem'),
  'fpga-dma-move-cross': test([...MEM_HDL, 'fpga/sim/trace/frames.mjs'], ['move', 'cross'], 'fpga-mem'),   // F9 end review: copies across $8000 (display RAM and SDRAM in one piece)
  // Engine core measurement (fpga/ENGINE_BRIEF.md), one unit a part (tests/fpga-engine.mjs <part>): ref = the reference side in Node.
  'fpga-engine-ref': test([...CORE, 'fpga/sim/scld2'], ['ref'], 'fpga-engine'),
  // Engine 2 (fpga/ENGINE2_BRIEF.md 6): the microassembler's golden encodings, refusals, plants and --random, Node only.
  'fpga-ucasm': test(['fpga/ucasm.mjs', 'tests/fpga-engine.mjs'], ['ucasm'], 'fpga-engine'),
  // The engine (the microcoded core, joined as scld2_engine) against core/scld2.js (Verilator, fpga/sim/scld2): unit = the sequences and hand cases, plant = the planted faults. C0 renamed fpga-engine2 and its plant unit to these names.
  'fpga-engine': test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2', 'fpga/sim/board', 'fpga/ucasm.mjs', 'fpga/tools.lock'], ['unit'], 'fpga-engine'),
  'fpga-engine-plant': test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2', 'fpga/sim/board', 'fpga/ucasm.mjs', 'fpga/tools.lock'], ['plant'], 'fpga-engine'),
  // Connected stage C1 (fpga/SCLD2_CONNECT_BRIEF.md 7): the display and the palette registers against core/scld2.js (Verilator, fpga/sim/scld2c), and their planted faults.
  'fpga-scld2c-disp': test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2c', 'fpga/sim/board', 'fpga/tools.lock'], ['disp'], 'fpga-scld2c'),
  'fpga-scld2c-regs': test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2c', 'fpga/sim/board', 'fpga/tools.lock'], ['regs'], 'fpga-scld2c'),
  // C2: scld2_conn with the engine, the records and the display on the bench against core/scld2.js (the brief's script, models A and B), and its planted faults.
  'fpga-scld2c-join': test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2c', 'fpga/sim/scld2', 'fpga/sim/board', 'fpga/ucasm.mjs', 'fpga/tools.lock'], ['join'], 'fpga-scld2c'),
  'fpga-scld2c-jplant': test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2c', 'fpga/sim/scld2', 'fpga/sim/board', 'fpga/ucasm.mjs', 'fpga/tools.lock'], ['jplant'], 'fpga-scld2c'),
  'fpga-scld2c-plant': test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2c', 'fpga/sim/board', 'fpga/tools.lock'], ['plant'], 'fpga-scld2c'),
  // Connected stage C4 (fpga/SCLD2_CONNECT_BRIEF.md 7): the SCLD 2 joined to the machine on the board bench, against core/scld2.js; F-154's DMA scenarios, F-155's speeds, the plants GWSEL, DOORRST, WAITEDGE, DMAWANT.
  ...Object.fromEntries(['join', 'plants', 'dmavid', 'dma', 'short', 'speed', 'demo-modes', 'demo-connect', 'demo-colours', 'demo-flip'].map((part) => ['fpga-scld2m-' + part, test([...(part.startsWith('demo-') ? ['demos/scld2-' + part.slice(5) + '.tap'] : []), ...CORE, 'fpga/rtl', ...SIM, 'fpga/build/roms.mjs', 'fpga/build/boot.mjs', 'fpga/jt49', 'fpga/t80', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock', 'tests/fpga-f9-fit.mjs', 'tests/lib.mjs', ...LAB_ROMS], [part], 'fpga-scld2m')])),
  ...Object.fromEntries(['latch', 'camera', 'flash', 'records', 'draw1'].map((part) => ['fpga-scld2r1-' + part, test([...CORE, 'fpga/rtl', ...SIM, 'fpga/build/roms.mjs', 'fpga/build/boot.mjs', 'fpga/jt49', 'fpga/t80', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock', 'tests/fpga-f9-fit.mjs', 'tests/lib.mjs', ...LAB_ROMS], [part], 'fpga-scld2r1')])),      // SCLD 2 rest R1
  ...Object.fromEntries(['watch', 'view', 'speed', 'order', 'basic', 'lost'].map((part) => ['fpga-scld2r4-' + part, test([...CORE, 'fpga/rtl', ...SIM, 'fpga/build/roms.mjs', 'fpga/build/boot.mjs', 'fpga/jt49', 'fpga/t80', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock', 'tests/fpga-f9-fit.mjs', 'tests/lib.mjs', 'tests/rom-compare/keymap.mjs', ...LAB_ROMS], [part], 'fpga-scld2r4')])),      // R4: the screen watch (F-231, part 2 F-236)
  'fpga-board-gen': test([...BOARD_HDL, BOARD_DIR, ...SCLD_RTL], ['gen'], 'fpga-board'),
  'fpga-board-carrier': test([...BOARD_HDL, BOARD_DIR, ...SCLD_RTL, 'fpga/rtl/ts_hdmi.v', 'fpga/rtl/ts_hdmi_xs.v'], ['carrier'], 'fpga-board'),      // the friend's carrier board: carrier_top lint and its key stream and reset button
  'fpga-board-sdram': test(BOARD_HDL, ['sdram'], 'fpga-board'),
  'fpga-board-mem': test(BOARD_HDL, ['mem'], 'fpga-board'),
  'fpga-board-memmix': test(BOARD_HDL, ['memmix'], 'fpga-board'),
  'fpga-board-video': test(BOARD_HDL, ['video'], 'fpga-board'),
  'fpga-board-keys': test(BOARD_HDL, ['keys'], 'fpga-board'),
  'fpga-board-palette': test([...BOARD_HDL, ...SCLD_RTL], ['palette'], 'fpga-board'),
  'fpga-board-audio': test(BOARD_HDL, ['audio'], 'fpga-board'),
  // The second AY and the new keys (fpga/REMAINING_PLAN.md part B)
  'fpga-ay2': test(BOARD_HDL, [], 'fpga-ay2'),
  'fpga-newkeys': test(BOARD_HDL, [], 'fpga-newkeys'),
  'fpga-board-report': test(BOARD_HDL, ['report'], 'fpga-board'),
  'fpga-board-top': test([...BOARD_HDL, BOARD_DIR, ...SCLD_RTL], ['top'], 'fpga-board'),
  // W1 (fpga/MEMORY_WAIT_DESIGN.md 5): the CPU wait, the order of memory users above 1x, the SCLD 2 modes at 2x and 4x
  ...Object.fromEntries(['core-2x', 'core-4x', 'core-8x', 'jam-2x', 'jam-4x', 'jam-8x', 'plants', 'scld-2x', 'scld-4x', 'scld-8x', 'free', 'long', 'long-8x', 'plants-8x', 'doors-8x'].map((part) => { const t = test([...MEM_HDL, ...SCLD_RTL, 'tests/fpga-wait.mjs', 'fpga/vendor/t80/patches', 'fpga/sim/trace'], [part], 'fpga-wait'); return ['fpga-wait-' + part, part.startsWith('long') ? stepEnd(t) : t]; })),
  // W2: the read buffer at the port (directed cases, random traffic, planted faults); its own bench, no machine
  ...Object.fromEntries(['check', 'plants'].map((part) => ['fpga-buf-' + part, test(['tests/fpga-buf.mjs', 'fpga/rtl/board/ts_sdram.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/buf_top.v', 'fpga/sim/board/buf_bench.cpp', 'fpga/sim/board/buf_build.mjs', 'fpga/sim/board/build.mjs', 'fpga/sim/board/harness.h', 'fpga/sim/t80/lib.mjs', 'fpga/tools.mjs', 'fpga/tools.lock'], [part], 'fpga-buf')])),
  // SCLD 2 rest R5: the covered cells of windows 2-7 (scld2_cover) alone, in the engine bench and on the connected machine
  'fpga-scld2r5-map': test([...CORE, 'fpga/rtl/scld2/scld2_cover.v', 'fpga/sim/scld2', 'fpga/sim/board', 'fpga/tools.mjs', 'fpga/tools.lock'], ['map'], 'fpga-scld2r5'),
  'fpga-scld2r5-engine': test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2', 'fpga/sim/board', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock'], ['engine'], 'fpga-scld2r5'),
  ...Object.fromEntries(['engine', 'draw', 'flip'].map((part) => ['fpga-scld2g-' + part, test([...CORE, 'fpga/rtl', ...SIM, 'fpga/build/roms.mjs', 'fpga/build/boot.mjs', 'fpga/jt49', 'fpga/t80', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock', 'tests/fpga-f9-fit.mjs', 'tests/fpga-f8-fit.mjs', 'tests/lib.mjs', ...LAB_ROMS], [part], 'fpga-scld2g')])),      // the drawing commands (G1-G4)
  'fpga-scld2r5-machine': test([...CORE, 'fpga/rtl', ...SIM, 'fpga/build/roms.mjs', 'fpga/build/boot.mjs', 'fpga/jt49', 'fpga/t80', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock', 'tests/fpga-f9-fit.mjs', 'tests/lib.mjs', ...LAB_ROMS], ['machine'], 'fpga-scld2r5'),
  // SCLD 2 rest R2: sprites (scld2_spr with the display and the camera registers) against core/scld2.js on a bench that plays the video stream and the two memory users
  ...Object.fromEntries(['frame', 'touch', 'hit'].map((part) => ['fpga-scld2r2-' + part, test([...CORE, 'fpga/rtl/scld2', 'fpga/sim/scld2', 'fpga/sim/board', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock'], [part], 'fpga-scld2r2')])),
  ...Object.fromEntries(['machine', 'load'].map((part) => ['fpga-scld2r2-' + part, test([...CORE, 'fpga/rtl', ...SIM, 'fpga/build/roms.mjs', 'fpga/build/boot.mjs', 'fpga/jt49', 'fpga/t80', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock', 'tests/fpga-f9-fit.mjs', 'tests/fpga-f8-fit.mjs', 'tests/lib.mjs'], [part], 'fpga-scld2r2')])),
  // R3b: picture modes 5 and 6 on the board (two picture lines a screen line)
  ...Object.fromEntries(['frame56', 'dbl'].map((part) => ['fpga-scld2r3-' + part, test([...CORE, 'fpga/rtl/scld2', 'fpga/rtl/board', 'fpga/sim/scld2', 'fpga/sim/board', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock'], [part], 'fpga-scld2r3')])),
  ...Object.fromEntries(['engine56', 'sprites56', 'load56'].map((part) => ['fpga-scld2r3-' + part, test([...CORE, 'fpga/rtl', ...SIM, 'fpga/build/roms.mjs', 'fpga/build/boot.mjs', 'fpga/jt49', 'fpga/t80', 'fpga/ucasm.mjs', 'fpga/tools.mjs', 'fpga/tools.lock', 'tests/fpga-f9-fit.mjs', 'tests/fpga-f8-fit.mjs', 'tests/lib.mjs'], [part], 'fpga-scld2r3')])),
  // EB: the engine's lines of 4 words (scld2_ebuf, the port, the controller); its own bench, no machine
  ...Object.fromEntries(['check', 'plants'].map((part) => ['fpga-ebuf-' + part, test(['tests/fpga-ebuf.mjs', 'fpga/rtl/board/ts_sdram.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/rtl/scld2/scld2_ebuf.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/ebuf_top.v', 'fpga/sim/board/ebuf_bench.cpp', 'fpga/sim/board/ebuf_build.mjs', 'fpga/sim/board/build.mjs', 'fpga/sim/board/harness.h', 'fpga/sim/t80/lib.mjs', 'fpga/tools.mjs', 'fpga/tools.lock'], [part], 'fpga-ebuf')])),
  'fpga-board-boot': stepEnd(test(BOARD_HDL, ['boot'], 'fpga-board')),
  'fpga-board-programs': stepEnd(test([...BOARD_HDL, 'tests/programs'], ['programs'], 'fpga-board')),
  'fpga-board-tape': test(BOARD_HDL, ['tape'], 'fpga-board'),
  'fpga-board-tapeauto': test(BOARD_HDL, ['tapeauto'], 'fpga-board'),     // RS: the card's tape, its automatic start and stop
  // step end: 73 s alone, over the 30 s rule. It simulates 31.9 million T-states of a header and a data block (two 1 s pauses and the pilots) edge for edge, and the one data block of the planted check and the stop check each run again; there is no shorter form that keeps the pilot and the pause lengths the test is about
  'fpga-board-tapeplay': stepEnd(test(BOARD_HDL, ['tapeplay'], 'fpga-board')),
  // F6 (fpga/F6_BRIEF.md): sound over the HDMI cable, one unit a part (tests/fpga-hdmi.mjs <part>); a unit is added when its part is built.
  'fpga-hdmi-ref': test(['fpga/hdmi-ref.mjs'], ['ref'], 'fpga-hdmi'),
  'fpga-hdmi': test([...HDMI_HDL, 'fpga/tools.lock'], ['unit'], 'fpga-hdmi'),
  'fpga-board-hdmi': test([...BOARD_HDL, ...HDMI_HDL], ['hdmi'], 'fpga-board'),
  'fpga-tp-hdmi': test([...HDMI_HDL, 'fpga/rtl', 'fpga/modes.mjs', 'fpga/gen.mjs', 'fpga/sim/tp-golden.json', 'fpga/tools.lock', 'tests/fpga-tp-hdmi.mjs'], ['tp'], 'fpga-hdmi'),
  'fpga-stock-boot': stepEnd(test(STOCK_HDL)),
  'fpga-stock-programs': stepEnd(test([...STOCK_HDL, 'tests/programs'])),
  // The Z80 proofs. zex fetches its program into test-data/ if missing; z80-vectors needs node tools/fetch-vectors.mjs
  // first; z80-vs-tsrun needs ../Leap-IDE/tsrun.
  'zex': stepEnd(test(CORE)),
  'z80-vectors': stepEnd(test(CORE)),
  'z80-vs-tsrun': stepEnd(test(CORE)),
  'hardware-probes': stepEnd(test([...MACHINE, 'probes', 'tapes/paging.tap', 'measurements'])),
  'rom-compare': workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/commands-fit.mjs'], ROMS), cache: true }),
  'programs': workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/programs', 'tests/commands-fit.mjs'], ROMS), cache: true }),
  // F8 (fpga/F8_BRIEF.md 2.1): the stock ROMs with the F8 fit (the reference of the gateway on the board): JS only, the existing harness and expected outputs.
  'rom-compare-f8': workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/fpga-f8-fit.mjs'], ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/fpga-f8-fit.mjs', '--log', 'out/rom-compare-f8.log'], 'rom-compare'), cache: true }),
  'programs-f8': workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/programs', 'tests/fpga-f8-fit.mjs'], ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/fpga-f8-fit.mjs', '--log', 'out/programs-f8.log'], 'programs'), cache: true }),
  // F9 (F9_BRIEF.md 7, F-58; added by the F9 end review): the stock comparisons on the F9 fit (memory part and DMA beside the gateway)
  'rom-compare-f9': workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/fpga-f9-fit.mjs'], ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/fpga-f9-fit.mjs', '--log', 'out/rom-compare-f9.log'], 'rom-compare'), cache: true }),
  'programs-f9': workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/programs', 'tests/fpga-f9-fit.mjs'], ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/fpga-f9-fit.mjs', '--log', 'out/programs-f9.log'], 'programs'), cache: true }),
  // Build step 2 of docs/MACHINE_PLAN.md: the video ROM kept on must give the stock results. Needs
  // node rom-video/build.mjs first (out/rom-video/). The comparison gives the stubs' time back (VIDEO_ROM_FREE): with
  // their real time, text is a few per cent slower and timed cases differ. The program set is not run here: two of
  // its programs differ for reasons outside the video ROM (docs/MACHINE_PLAN.md, section 8).
  'video-rom': test(TYPED),
  'rom-compare-video': workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/video-rom-fit.mjs'],
    [...VIDEO_ROMS, '--log', 'out/rom-compare-video.log'], 'rom-compare'), env: { VIDEO_ROM_FREE: '1' }, cache: true, after: 'rom-compare' }),
  // A measurement, never skipped: it has no pass or fail of its own beyond finishing. By name or --everything only.
  'bench': { ...test(MACHINE), only: true, always: true, alone: true, group: BROWSER },  // times a page in Chrome too
};

const SKIPPED_FOLDERS = new Set(['out', '__pycache__']);
function filesUnder(path) {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).sort().filter((name) => !SKIPPED_FOLDERS.has(name)).flatMap((name) => filesUnder(join(path, name)));
}

// The relative paths a script names: import ... from './x', import './x', import('./x') and new URL('x', import.meta.url),
// each with the path written out. A path built at run time is not seen: it is named in the table above.
const IMPORTS = [/\bfrom\s+['"](\.{1,2}\/[^'"$]+)['"]/g, /\bimport\s+['"](\.{1,2}\/[^'"$]+)['"]/g,
  /\bimport\(\s*['"](\.{1,2}\/[^'"$]+)['"]\s*\)/g, /\bnew URL\(\s*['"]([^'"$]+)['"]\s*,\s*import\.meta\.url/g];
const reached = new Map();                        // script -> the files its own text names
function namedBy(file) {
  if (!reached.has(file)) {
    const text = readFileSync(join(ROOT, file), 'utf8'), found = [];
    for (const pattern of IMPORTS) for (const [, path] of text.matchAll(pattern)) {
      const full = resolve(ROOT, dirname(file), path), name = relative(ROOT, full);
      if (!name.startsWith('..') && !name.startsWith('out/') && existsSync(full) && statSync(full).isFile()) found.push(name);
    }
    reached.set(file, found);
  }
  return reached.get(file);
}

// A unit's files and folders: `roots` as named (so that a new file in a folder counts), `files` as they are now.
const listsOf = new Map();
function lists(name) {
  if (listsOf.has(name)) return listsOf.get(name);
  const unit = TESTS[name], roots = new Set([`tests/${unit.file ?? name}.mjs`, ...unit.uses]), files = new Set();
  const queue = [...roots].flatMap((path) => filesUnder(join(ROOT, path)).map((f) => relative(ROOT, f)));
  while (queue.length) {
    const file = queue.pop();
    if (files.has(file) || unit.skip?.includes(file)) continue;
    files.add(file);
    for (const path of BRINGS[file] ?? []) {
      roots.add(path);
      queue.push(...filesUnder(join(ROOT, path)).map((f) => relative(ROOT, f)));
    }
    if (/\.m?js$/.test(file) && !file.startsWith('core/')) queue.push(...namedBy(file).filter((f) => !f.startsWith('core/')));
  }
  const found = { roots: [...roots], files: [...files].sort() };
  listsOf.set(name, found);
  return found;
}
// F-213 (owner, 2026-12-24): a gateway, speed or DMA-move plant unit reruns only when its test, the benches (fpga/sim), the tools or a file that holds a planted fault of its kind changes, not for any other machine file.
// All of them once at RE: by name with --force, or --everything. A fault only they would see shows up there.
const GW_PLANTED = ['fpga/rtl/stock/ts_machine.v', 'fpga/rtl/stock/ts_mem.v', 'fpga/rtl/board/ts_board_mem.v', 'fpga/rtl/board/ts_gw.v', 'fpga/rtl/board/ts_doors.v'];
const SPD_PLANTED = ['fpga/rtl/stock/ts_irq.v', 'fpga/rtl/stock/ts_contend.v', 'fpga/rtl/stock/ts_speed.v', 'fpga/rtl/stock/ts_mem.v', 'fpga/rtl/stock/ts_machine.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/rtl/board/ts_dma_mv.v'];
const DMA_PLANTED = ['fpga/rtl/board/ts_dma.v', 'fpga/rtl/board/ts_dma_mv.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/rtl/board/ts_doors.v', 'fpga/rtl/stock/ts_contend.v', 'fpga/rtl/stock/ts_machine.v', 'fpga/rtl/stock/ts_mapper.v'];
for (const [name, planted] of [['fpga-gw-doors-plants', GW_PLANTED], ['fpga-dma-move-plants', DMA_PLANTED], ...['slow-plants-2x', 'slow-plants-4x', 'dma-plants-2x', 'dma-plants-4x', 'dma-plants-1x', 'core-2x-plants', 'core-4x-plants'].map((p) => ['fpga-spd-' + p, SPD_PLANTED]), ['fpga-spd-dcap-plants', [...new Set([...SPD_PLANTED, ...GW_PLANTED])]]]) TESTS[name] = { ...TESTS[name], uses: [...SIM, 'fpga/tools.mjs', 'fpga/tools.lock', ...planted] };
// ts_top.v and the menu's screen reader reach every fpga-rom unit through tests/fpga-rom.mjs: they are read only by these parts.
const MENU_TEXT_UNITS = ['fpga-card', 'fpga-boot', 'fpga-rom-classic', 'fpga-rom-tapes', 'fpga-rom-carts'];
for (const [name, unit] of Object.entries(TESTS)) {
  if (unit.file !== 'fpga-rom') continue;
  const skip = [...(name === 'fpga-card' ? [] : ['fpga/boards/tangnano20k/ts_top.v']), ...(MENU_TEXT_UNITS.includes(name) ? [] : ['fpga/sim/boot/menu-text.mjs'])];
  TESTS[name] = { ...unit, skip: [...(unit.skip ?? []), ...skip] };
}
function fingerprint(name) {
  const { args, env } = TESTS[name], hash = createHash('sha256').update(JSON.stringify([args, env ?? null]));
  listsOf.delete(name);                           // read again: files may have come or gone while the test ran
  reached.clear();
  for (const file of lists(name).files) hash.update(file).update(readFileSync(join(ROOT, file)));
  const { names } = TESTS[name];
  if (names) hash.update(execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', '--', ...names], { cwd: ROOT }));
  return hash.digest('hex');
}
const touches = (name, file) => lists(name).files.includes(file) || lists(name).roots.some((r) => file.startsWith(`${r}/`));

const words = process.argv.slice(2), everything = words.includes('--everything'), force = everything || words.includes('--force');
const jobsAt = words.indexOf('--jobs');
const jobsWord = jobsAt >= 0 && /^\d+$/.test(words[jobsAt + 1] ?? '') ? words[jobsAt + 1] : null;
const jobs = jobsAt < 0 ? 1 : jobsWord ? Math.max(1, Number(jobsWord)) : Math.min(6, Math.max(1, Math.floor(availableParallelism() / 2)));
const plain = words.filter((w, i) => !w.startsWith('--') && !(jobsWord && i === jobsAt + 1));
const times = existsSync(TIMES) ? JSON.parse(readFileSync(TIMES, 'utf8')) : {};

if (words.includes('--list')) {
  for (const name of plain) console.log(TESTS[name] ? `${name}:\n  ${lists(name).files.join('\n  ')}` : `Unknown: ${name}`);
  process.exit(plain.length && plain.every((n) => TESTS[n]) ? 0 : 2);
}
if (words.includes('--why')) {
  const files = plain.map((f) => relative(ROOT, existsSync(f) ? resolve(f) : resolve(ROOT, f)));
  const hit = Object.keys(TESTS).filter((n) => files.some((f) => touches(n, f)));
  const run = hit.filter((n) => !TESTS[n].only), held = hit.filter((n) => TESTS[n].only);
  const known = run.filter((n) => times[n] !== undefined);
  console.log(`${files.join(' ')}: ${run.length} units: ${run.join(' ') || '(none)'}`);
  const byName = Object.keys(TESTS).filter((n) => !hit.includes(n) && files.some((f) => TESTS[n].names?.some((r) => f === r || f.startsWith(`${r}/`))));
  if (byName.length) console.log(`  also, if it adds, removes or renames a committed file: ${byName.join(' ')}`);
  if (held.length) console.log(`  also, by name or --everything only: ${held.join(' ')}`);
  console.log(`  last times: ${known.reduce((sum, n) => sum + times[n], 0)} s for ${known.length}${run.length > known.length ? `, ${run.length - known.length} not timed yet` : ''}`);
  process.exit(files.length ? 0 : 2);
}

// A name stands for itself, or for every unit of its file (demos -> demos:ID).
const expand = (word) => (TESTS[word] ? [word] : Object.keys(TESTS).filter((n) => n.startsWith(`${word}:`)));
const unknown = plain.filter((w) => !expand(w).length);
const names = everything ? Object.keys(TESTS) : words.includes('--all') ? Object.keys(TESTS).filter((n) => !TESTS[n].only) : [...new Set(plain.flatMap(expand))];
if (!names.length || unknown.length) {
  console.error(`${unknown.length ? `Unknown: ${unknown.join(', ')}. ` : ''}Tests: ${Object.keys(TESTS).join(' ')}`);
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const passed = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const lines = {};
const missed = [];                                // --everything: failed although the selection would have skipped it
let failures = 0;
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 1));

// Runs one test; resolves when it has finished and its result is recorded. Only this process writes the state files, and
// only here, one finish at a time (the callbacks of one thread), so concurrent tests cannot corrupt them.
function runOne(name) {
  const before = fingerprint(name), unchanged = !TESTS[name].always && passed[name]?.fingerprint === before;
  if (!force && unchanged) {
    lines[name] = `SKIP  ${name}: passed ${passed[name].at}, nothing it uses has changed`;
    console.log(lines[name]);
    return Promise.resolve();
  }
  const start = Date.now();
  return new Promise((done) => {
    const threads = jobs > 1 && TESTS[name].weight ? ['--jobs', String(TESTS[name].weight)] : [];
    const cache = TESTS[name].cache && !everything ? ['--cache', STOCK_CACHE] : [];
    const child = spawn('node', [`tests/${TESTS[name].file ?? name}.mjs`, ...TESTS[name].args, ...cache, ...threads], { cwd: ROOT, env: { ...process.env, ...TESTS[name].env } });
    const chunks = [];
    child.stdout.on('data', (d) => chunks.push(d));
    child.stderr.on('data', (d) => chunks.push(d));
    let status = null;
    child.on('error', (e) => { chunks.push(Buffer.from(String(e))); status = 127; });
    child.on('close', (code) => {
      status = status ?? code ?? 1;
      const output = Buffer.concat(chunks).toString('utf8');
      writeFileSync(join(OUT, `${name}.log`), output);
      const seconds = Math.round((Date.now() - start) / 1000);
      const tail = output.trim().split('\n').slice(-1)[0]?.slice(0, 200) ?? '';
      if (status === 77) delete passed[name];                  // exit 77: cannot run here (a tool is missing): not a pass, not a failure
      else if (status === 0) passed[name] = { fingerprint: before, at: new Date().toISOString() };
      else { delete passed[name]; failures++; if (everything && unchanged && !TESTS[name].only) missed.push(`failed, but selection would have skipped it: ${name}`); }
      const changed = fingerprint(name) !== before ? ' (files changed while it ran)' : '';
      if (changed) delete passed[name];
      lines[name] = `${status === 0 ? 'PASS' : status === 77 ? 'NOT RUN' : 'FAIL'}  ${name}: exit ${status}, ${seconds} s${changed}. Last line: ${tail}`;
      times[name] = seconds;
      save(STATE, passed); save(TIMES, times);
      console.log(lines[name]);
      done();
    });
  });
}

// The order: as listed when one at a time. With --jobs, units of 30 s or less first (a failure shows early), then the slowest known first, and tests marked alone last, one by one.
const together = jobs > 1 ? names.filter((n) => !TESTS[n].alone).sort((a, b) => ((times[b] ?? 0) <= 30) - ((times[a] ?? 0) <= 30) || (times[b] ?? 0) - (times[a] ?? 0)) : names;
const aloneLast = jobs > 1 ? names.filter((n) => TESTS[n].alone) : [];
async function pool(queue, limit) {
  const running = new Map();                                  // name -> promise
  const full = (group) => group && [...running.keys()].filter((n) => TESTS[n].group === group).length >= (GROUP_SIZE[group] ?? 1);
  const places = (n) => Math.min(limit, TESTS[n].weight ?? 1);
  while (queue.length || running.size) {
    const free = limit - [...running.keys()].reduce((sum, n) => sum + places(n), 0);
    const waits = (n) => TESTS[n].after && (queue.includes(TESTS[n].after) || running.has(TESTS[n].after));
    const at = queue.findIndex((n) => places(n) <= free && !waits(n) && !full(TESTS[n].group));
    if (at >= 0) {
      const [name] = queue.splice(at, 1);
      running.set(name, runOne(name).then(() => running.delete(name)));
    } else await Promise.race(running.values());
  }
}
await pool([...together], jobs);
await pool([...aloneLast], 1);
const summary = `${[...names.map((n) => lines[n]), ...missed].join('\n')}\n${failures} failed\n`;
writeFileSync(join(OUT, 'summary.txt'), summary);
if (missed.length) console.log(missed.join('\n'));
console.log(`${failures} failed. Logs: out/tests/`);
process.exit(failures ? 1 : 0);
