// The mouse on the board (docs/MOUSE_BORDER_SPRITES_PLAN.md 2.4, P3), Verilator. Exit 77 without it.
//   node tests/fpga-mouse.mjs keys       ts_keys (both parsers), release and debug forms: mouse frames in, the held bytes out; cut and bad frames; the keys unchanged after a mouse frame and a $24 change
//   node tests/fpga-mouse.mjs ports      the board machine bench: the CPU reads the three ports (ts_mouseport), trace-compared with the lab's mouse (core/mouse.js); no added parts: $FF
"use strict";
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { writeTable } from '../fpga/gen-keys.mjs';
import { mouseFrame } from '../tools/fpga-mouse.mjs';

const part = process.argv[2];
if (part !== 'keys' && part !== 'ports') { console.error('usage: node tests/fpga-mouse.mjs <keys|ports>'); process.exit(2); }
if (!toolsOk()) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const ROOT = fileURLToPath(new URL('..', import.meta.url));
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const hex = (a) => a.map((x) => x.toString(16).padStart(2, '0')).join(' ');

if (part === 'keys') {
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  writeTable();
  const spec = (name, defines = [], args = []) => ({ name, top: 'ts_keys', prefix: 'Vts_keys', files: ['uart_rx', 'keyframe', 'kbframe', 'hidkeys', 'membrane', 'keys'].map((f) => 'fpga/rtl/board/ts_' + f + '.v'), cpp: 'fpga/sim/board/keys_bench.cpp', extra: [ROOT + 'out/fpga/keys.hex'], args, defines });
  const run = (exe, name, lines) => {
    const f = RUN + 'mouse-' + name + '.script'; writeFileSync(f, lines.join('\n') + '\n');
    const r = spawnSync(exe, [f], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) fail(name + ': the bench exited ' + r.status);
    return r.stdout.split('\n').filter((l) => l.startsWith('keys=')).map((l) => Object.fromEntries(l.split(' ').map((w) => w.split('='))));
  };
  const frame = (o) => hex(mouseFrame(o));
  const LEFT_KEY = '57 ab 01 00 00 50 00 00 00 00 00', NONE = '57 ab 01 00 00 00 00 00 00 00 00';   // Left: a new key with a stock press (CAPS SHIFT + 5), which $24 bit 0 takes away
  const LONG = 'I 60000';                                                                          // over the 2 ms gap (56,448 clocks)
  // pin 71 is the only one the release form reads; the debug form reads both (70 is the PC's: tools/fpga-mouse.mjs)
  const forms = [['release', ['-GRELEASE=1'], 1], ['debug', [], 0], ['debug', [], 1]];
  const built = new Map();
  for (const [form, args, pin] of forms) {
    if (!built.has(form)) built.set(form, (await buildBoardBench(spec('mouse-' + form, [], args))).exe);
    const exe = built.get(form), tag = form + ' pin ' + (70 + pin), B = (bytes) => 'B ' + pin + ' 245 ' + bytes;
    const lines = [], steps = [];
    const step = (why, want, ...script) => { lines.push(...script, 'Q'); steps.push([why, want]); };
    step('at power-up: no mouse', { ms: 'ffffff', hid: '0' }, 'I 100');
    step('a frame: the three bytes', { ms: 'fd1234', hid: '0', err: '0' }, B(frame({ x: 0x12, y: 0x34, left: true })), 'I 200');
    step('another', { ms: 'fefe00' }, B(frame({ x: 0xFE, y: 0, right: true })), 'I 200');
    step('no mouse', { ms: 'ffffff' }, B(frame({ none: true })), 'I 200');
    step('a frame cut after the buttons: that byte arrived, the rest is kept', { ms: 'fc1234' }, B(frame({ x: 0x12, y: 0x34, left: true })), 'I 200', B('57 ab 03 fc'), LONG);
    step('the next frame heals it', { ms: 'fd5060' }, B(frame({ x: 0x50, y: 0x60, left: true })), 'I 200');
    step('an unknown type changes nothing', { ms: 'fd5060', hid: '0' }, B('57 ab 05 01 02 03'), LONG);
    step('the developer and keyboard types are not mouse bytes', { ms: 'fd5060', hid: '1' }, B(NONE), 'I 200');
    step('Left held', { keys: '?', ms: 'fd5060', hid: '2' }, B(LEFT_KEY), 'I 200');
    step('a mouse frame leaves the keys as they are', { keys: '=held', nk: '=held', hid: '2', ms: 'ff0102' }, B(frame({ x: 1, y: 2 })), 'I 200');
    step('$24 bit 0 set after it: the stock press goes', { keys: '0000000000', nk: '=held' }, 'Z 1', 'I 200');
    step('and cleared: the keys held come back, no others', { keys: '=held', nk: '=held' }, 'Z 0', 'I 200');
    step('a mouse frame cut short does not stop the $24 change', { keys: '0000000000' }, B('57 ab 03 ff'), LONG, 'Z 1', 'I 200');
    step('and back', { keys: '=held' }, 'Z 0', 'I 200');
    step('released', { keys: '0000000000', nk: '0000000' }, B(NONE), 'I 200');
    // a mouse frame that lost its y byte swallows the start of a release that follows at once; the Pico's repeat of the keyboard frame puts it right
    step('Left held again', { keys: '=held' }, B(LEFT_KEY), 'I 200');
    step('a short mouse frame swallows the release behind it', { keys: '=held', ms: 'ff0157' }, B(frame({ x: 0, y: 0 })), 'I 200', B('57 ab 03 ff 01 ' + NONE), LONG);
    step('the repeated release frame lets the key up', { keys: '0000000000', nk: '0000000' }, B(NONE), 'I 200');
    step('a framing error inside a mouse frame drops the rest', { ms: 'fd0000' }, B(frame({ x: 0, y: 0 })), 'I 200', B('57 ab 03 fd'), 'E ' + pin + ' 245 55', B('66 77'), LONG);
    step('a keyboard frame cut short, then a mouse frame: nothing goes down on a $24 change', { keys: '0000000000', ms: 'ff0708' }, B('57 ab 01 02 00 04 00'), LONG, B(frame({ x: 7, y: 8 })), 'I 200', 'Z 1', 'I 100', 'Z 0', 'I 100');
    const qs = run(exe, form + pin, lines);
    let held = null, bad = 0;
    if (qs.length !== steps.length) fail(tag + ': ' + qs.length + ' of ' + steps.length + ' readings');
    else steps.forEach(([why, want], i) => {
      if (want.keys === '?') { held = qs[i]; if (held.keys === '0000000000') { bad++; fail(tag + ': Left pressed nothing'); } }
      for (const [k, v] of Object.entries(want)) {
        if (v === '?') continue;
        const w = v === '=held' ? held[k] : v;
        if (qs[i][k] !== w) { bad++; fail(tag + ', ' + why + ': ' + k + ' = ' + qs[i][k] + ', want ' + w); }
      }
    });
    if (!bad) console.log(tag + ': ' + steps.length + ' readings right (frames, cut and unknown ones, the keys and $20-$23 unchanged through mouse frames and $24)');
  }
  // planted: a mouse frame that marks the keyboard's frame as half written, so a change of $24 is not looked up again
  for (const [form, args, pin] of forms.slice(0, 2)) {
    const exe = (await buildBoardBench(spec('mouse-planted-' + form, ['PLANT_MS_BUSY'], args))).exe;
    const qs = run(exe, 'planted-' + form, ['B ' + pin + ' 245 ' + LEFT_KEY, 'I 200', 'Q', 'B ' + pin + ' 245 ' + frame({ x: 1, y: 2 }), 'I 200', 'Z 1', 'I 200', 'Q']);
    if (qs.length === 2 && qs[1].keys === qs[0].keys) console.log('planted (a mouse frame sets busy, ' + form + '): found, $24 no longer takes the stock press away'); else fail('planted PLANT_MS_BUSY not found (' + form + ')');
  }
}

if (part === 'ports') {
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { createScenario, GW_MOUSE, GW_MOUSE_BENCH, GW_MOUSE_HIGHS } = await import('../fpga/sim/trace/scenarios.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/mouse/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = readFileSync(ROOT + 'roms/commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000);
  const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  // the lab's answers are what the program should store: the compare below is only as good as they are
  { const m = createScenario('gw-mouse'); m.runFrame();
    const want = GW_MOUSE_HIGHS.flatMap((h) => { const v = !(h & 1) ? GW_MOUSE.buttons : h & 4 ? GW_MOUSE.y : GW_MOUSE.x; return [v, v]; }).concat(0xFF);
    const got = [...m.memory.ram.subarray(0xA000, 0xA000 + want.length)];
    if (got.join() !== want.join()) fail('the lab stored ' + hex(got) + ', wanted ' + hex(want)); }
  const mach = await buildBoardMachine({ ram: 'sdram' }), planted = await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_MS_XY' });
  const go = (bench, tag, scenario, extra) => {
    const js = traceCached(scenario, 3, { stops: 'after' }), hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--mouse', GW_MOUSE_BENCH, ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); return null; }
    try { return compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); return null; }
  };
  const banks = ['--banks', 5, '--bank2', b2];
  const match = (tag, r) => { if (!r) return; if (exitCodeOf(r) !== 0) fail(tag + ': the compare did not match:\n' + r.text.split('\n').slice(0, 30).join('\n')); else console.log(tag + ': ' + r.text.split('\n').find((l) => l.startsWith('MATCH')).slice(0, 160)); };
  match('gw-mouse: the three ports with the added parts', go(mach, 'mouse', 'gw-mouse', banks));
  match('gw-mouse-stock: no added parts, a mouse held all the same: $FF, as the stock machine', go(mach, 'mouse-stock', 'gw-mouse-stock', []));
  const p = go(planted, 'mouse-planted', 'gw-mouse', banks);
  if (p) { if (exitCodeOf(p) !== 0 && p.kind === 'din') console.log('planted PLANT_MS_XY (x and y swapped): found at row ' + p.row); else fail('planted PLANT_MS_XY not found (' + p.result + ' ' + p.kind + ')'); }
}
console.log(failed ? 'FAIL fpga-mouse ' + part : 'PASS fpga-mouse ' + part);
process.exit(failed ? 1 : 0);
