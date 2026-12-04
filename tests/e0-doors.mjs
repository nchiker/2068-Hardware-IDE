// Step E0 studies (not features): (1) the EXROM tape door at W_TAPE ($0068) and R_TAPE ($00FC) with the EXROM in chunk 0
// and HOME paged back before the gate; (2) the $146E door of OPEN # (the way in noted at $146C, option a).
// The door hardware here is the TEST's own device (what core/command-hw.js would gain); the bank is
// tests/commands-probe-doors.asm, built as bank 4.      node tests/e0-doors.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { buildCommands, SOURCES } from '../rom-ext/commands-build.mjs';
import { machine, enter, run, chord, text } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';
import { SELECT_PORT } from '../core/hwregs.js';
import { TICKS_PER_VT } from '../core/clock.js';

const { check, done } = checker();
const PROBE = SOURCES.length;
const built = buildCommands(homeRom, [...SOURCES, fileURLToPath(new URL('commands-probe-doors.asm', import.meta.url))]);
const JP = 0xC3;
const WTAPE = 0x0068, RTAPE = 0x00FC, ENTRY_W = 0x2100, ENTRY_R = 0x2103, ENTRY_OPEN = 0x2106;
const OPEN_NOTE = 0x146C, OPEN_TAKEN = 0x1472, OPEN_DOOR = 0x146E;

// What the doors would be in the machine: fetch watchers, a three-byte patch over whatever chunk 0 shows, the bank shown.
function addDoors(m) {
  const bus = m.bus, mapper = m.added.memory, doors = m.added.doors;
  const stock = bus.devices.find((d) => d.name === 'memory');
  const regs = bus.devices.find((d) => d.name === 'hardware registers');
  let patch = null, noted = false, from = null, patched = null;
  const seen = { exrom: 0, home: 0, open: 0, passes: 0 };
  // $F4 must be exactly 1 (chunk 0 only), and no command bank may be shown: F1's tapecall calls W_TAPE with F1 in slot 1.
  const exromInChunk0 = () => stock.f4 === 1 && bus.signals.exrom && !stock.exCart[0] && mapper.command === null;
  const enter0 = (at, target) => { patch = { at, target }; mapper.showCommand(PROBE); };
  const device = {
    name: 'e0 doors',
    mapMemory(map) {
      if (patch === null) return;
      const base = map.read[0];
      if (base !== from || patched.at !== patch.at) {
        from = base; patched = Uint8Array.from(base); patched.at = patch.at;
        patched.set([JP, patch.target & 0xFF, patch.target >> 8], patch.at);
      }
      map.read[0] = patched;
    },
  };
  m.bus.devices.splice(m.bus.devices.indexOf(regs), 0, device);
  doors.add({ at: [WTAPE, RTAPE, OPEN_NOTE, OPEN_TAKEN, OPEN_DOOR, ENTRY_W, ENTRY_R, ENTRY_OPEN], home: 0, fn(addr) {
    if (addr === WTAPE && exromInChunk0()) { seen.exrom++; enter0(addr, ENTRY_W); }
    else if (addr === RTAPE && exromInChunk0()) { seen.exrom++; enter0(addr, ENTRY_R); }
    else if (addr === OPEN_NOTE) noted = doors.homeIn(0b11);
    else if (addr === OPEN_TAKEN) noted = false;
    else if (addr === OPEN_DOOR) { if (noted && doors.homeIn(0b11)) { seen.home++; enter0(addr, ENTRY_OPEN); } noted = false; }
    if (patch !== null && addr === patch.target) { patch = null; bus.remap(); }
  } });
  bus.remap();
  return { seen };
}
const door = (m) => addDoors(m);
// Record the tape output bit (port $FE bit 3) as edge times, and decode ROM-style blocks (as tests/scld2-tape.mjs does).
function recorder(m) {
  const edges = [], signals = m.bus.signals, speaker = signals.speaker;
  let level = -1;
  signals.speaker = (value, tick) => {
    const bit = (value >> 3) & 1;
    if (bit !== level) { edges.push(tick / TICKS_PER_VT); level = bit; }
    speaker(value, tick);
  };
  return edges;
}
function decode(edges) {
  const d = edges.slice(1).map((t, i) => t - edges[i]), blocks = [];
  let i = 0;
  while (i < d.length) {
    let pilot = 0;
    while (i < d.length && d[i] > 1900 && d[i] < 2600) { pilot++; i++; }
    if (pilot < 200) { i++; continue; }
    if (!(d[i] < 1000 && d[i + 1] < 1000)) continue;
    i += 2;
    const bits = [];
    while (i + 1 < d.length && d[i] < 2000 && d[i + 1] < 2000) { bits.push(d[i] > 1280 ? 1 : 0); i += 2; }
    const bytes = [];
    for (let b = 0; b + 8 <= bits.length; b += 8) bytes.push(bits.slice(b, b + 8).reduce((v, x) => (v << 1) | x, 0));
    blocks.push(Uint8Array.from(bytes));
  }
  return blocks;
}
const tap = (blocks) => Uint8Array.from(blocks.flatMap((b) => [b.length & 255, b.length >> 8, ...b]));
const ram = (m, at, n = 1) => Array.from(m.memory.ram.subarray(at, at + n));
const hex = (a) => a.map((v) => v.toString(16).padStart(2, '0')).join(' ');
const LOG = 0xF040, HDR = 0xF100, DATA1 = 0xF120, OPENED = 0xF130;
const fresh = () => { const m = machine(built.rom, { memory: 'plus-128k', video: 'scld2' }); const d = door(m); return { m, d }; };
const stockHome = (m) => m.added.memory.slots.every((s) => s === 0xFF) && m.added.memory.command === null && m.memory.f4 === 0;

// ---- 1. the EXROM door: SAVE and LOAD -------------------------------------------------------------------------------
{
  const { m, d } = fresh();
  m.memory.ram[0xF030] = 1;                                          // take the calls
  for (let i = 0; i < 16; i++) m.memory.ram[40000 + i] = 0x41 + i;
  enter(m, '{SAVE} "c:zz" {CODE} 40000,10', 40);
  chord(m, ['A']);                                               // "Start tape, then press any key."
  run(m, 120);
  const screen = text(m);
  const log = ram(m, LOG, 9);
  check('SAVE "c:zz" CODE: the door took the header and the data block (2 writes) and SAVE finished "0 OK"', log[0] === 2 && /0 OK/.test(screen), `${log[0]} ${screen}`);
  check('the header seen: type 3, name "c:zz", length 10, start 40000', hex(ram(m, HDR, 1)) === '03' && Buffer.from(ram(m, HDR + 1, 10)).toString() === 'c:zz      ' && ram(m, HDR + 11, 2).join() === '10,0' && ram(m, HDR + 13, 2).join() === '64,156', hex(ram(m, HDR, 17)));
  check('the data block seen: flag $FF, DE = 10 (the check byte is added by the door), the first bytes are the program\'s', log[4] === 0xFF && (log[6] | (log[7] << 8)) === 10 && hex(ram(m, DATA1, 10)) === hex(Array.from({ length: 10 }, (_, i) => 0x41 + i)), hex(log) + ' | ' + hex(ram(m, DATA1, 10)));
  check('with the EXROM in chunk 0 the door met $F4 = 1, and HOME was paged back (F4 = 0) while the gate was used', log[2] === 1 && log[3] === 0, `${log[2]} ${log[3]}`);
  check('afterwards chunk 0 shows HOME again, the bank is out', stockHome(m) && d.seen.exrom === 2, `${m.memory.f4} ${d.seen.exrom}`);
  m.memory.ram.fill(0, 40000, 40016);
  const loaded = enter(m, '{LOAD} "c:zz" {CODE} 40000', 120);
  const read = ram(m, LOG, 2);
  check('LOAD "c:zz" CODE 40000: the door gave the header and the data (2 reads), "0 OK", the bytes are in memory', read[1] === 2 && /0 OK/.test(loaded) && hex(ram(m, 40000, 10)) === hex(Array.from({ length: 10 }, (_, i) => i + 1)) && ram(m, 40010)[0] === 0, `${read[1]} ${loaded} ${hex(ram(m, 40000, 12))}`);
  check('and the machine is stock again', stockHome(m));
}
{
  const { m, d } = fresh();
  m.memory.ram[0xF030] = 0;                                          // pass on: the EXROM's own tape code runs
  for (let i = 0; i < 16; i++) m.memory.ram[40000 + i] = 0x41 + i;
  const edges = recorder(m);
  enter(m, '{SAVE} "zz" {CODE} 40000,10', 40);
  chord(m, ['A']);
  run(m, 1500);
  const after = text(m);
  check('not taken (MODE 0): stock\'s SAVE ran its own tape code through the door ("0 OK", W_TAPE met twice)', d.seen.exrom >= 2 && /0 OK/.test(after) && stockHome(m), `${d.seen.exrom} ${after}`);
  const blocks = decode(edges);
  const xor = (b) => b.reduce((x, v) => x ^ v, 0);
  check('the tape it wrote decodes: a 19-byte header (type 3, "zz", 10 bytes at 40000) and a 12-byte data block with the right check bytes',
    blocks.length === 2 && blocks[0].length === 19 && blocks[0][0] === 0 && blocks[0][1] === 3 && Buffer.from(blocks[0].subarray(2, 12)).toString() === 'zz        ' && xor(blocks[0]) === 0
    && blocks[1].length === 12 && blocks[1][0] === 0xFF && xor(blocks[1]) === 0 && hex(Array.from(blocks[1].subarray(1, 11))) === hex(Array.from({ length: 10 }, (_, i) => 0x41 + i)), blocks.map((b) => b.length).join());
  // and back: stock's LOAD through R_TAPE's pass-on
  const { m: n, d: dn } = fresh();
  n.memory.ram[0xF030] = 0;
  n.memory.ram.fill(0, 40000, 40016);
  const error = n.tape.insert(tap(blocks));
  enter(n, '{LOAD} "zz" {CODE} 40000', 30);
  for (let f = 0; f < 3000 && !/0 OK/.test(text(n)); f += 50) run(n, 50);
  check('LOAD "zz" CODE 40000 of that tape through R_TAPE\'s pass-on gives "0 OK" and the 10 bytes', !error && dn.seen.exrom >= 2 && /0 OK/.test(text(n)) && hex(ram(n, 40000, 10)) === hex(Array.from({ length: 10 }, (_, i) => 0x41 + i)), `${error} ${dn.seen.exrom} ${text(n)} ${hex(ram(n, 40000, 10))}`);
}
// A command bank that calls the tape code (F1's *save ... screen, tapecall) must not meet the door.
{
  const { m, d } = fresh();
  m.memory.ram[0xF030] = 0;
  enter(m, '*mode 1', 100);
  enter(m, '*save "one" screen', 60);
  chord(m, ['A']);
  for (let f = 0; f < 15000 && !/0 OK|[0-9A-Z] [A-Za-z ]+, \d+:\d+/.test(text(m).split(' | ').at(-1)); f += 50) run(m, 50);
  const last = text(m);
  check('with the door fitted, *save "one" screen (tape, a command bank in slot 1) ends "0 OK", the door was not met, the machine was not reset', /0 OK/.test(last) && d.seen.exrom === 0 && !/Copyright|Timex|1983/i.test(last), `${d.seen.exrom} ${last}`);
}

// ---- 2. the OPEN # door at $146E ------------------------------------------------------------------------------------
{
  const { m, d } = fresh();
  const cases = [['"c:x"', 'opens'], ['"c:"', 'J'], ['""', 'J'], ['"c"', 'J'], ['"x"', 'J'], ['"xy"', 'J'], ['"C:HELLO"', 'opens']];
  for (const [name, expect] of cases) {
    const before = d.seen.home;
    const screen = enter(m, `{OPEN #} 5,${name}`, 60);
    const entered = d.seen.home - before;
    if (expect === 'J') {
      check(`OPEN #5,${name}: stock's "J Invalid I/O device"`, /J Invalid I\/O device/.test(screen), screen);
    } else {
      check(`OPEN #5,${name}: opens (0 OK), and the door was entered once`, /0 OK/.test(screen) && entered === 1, `${entered} ${screen}`);
      enter(m, '{CLOSE #} 5', 40);
    }
    const lens = { '"c:x"': 3, '"c:"': 2, '""': 0, '"c"': 1, '"x"': 1, '"xy"': 2, '"C:HELLO"': 7 }[name];
    const doorEntry = lens === 0 || lens >= 2;
    check(`OPEN #5,${name}: length ${lens}: the door ${doorEntry ? 'is' : 'is NOT'} entered (way in $146C then $146E next)`, (d.seen.home - before > 0) === doorEntry, `${entered}`);
    // the door says "entered" for length 0 and 2 or more, and only through $146C (not for the way in from $1486)
  }
  m.added.commands.scratch.fill(0);
  enter(m, '{OPEN #} 5,"c:abc"', 60);
  const printed = enter(m, '{PRINT} #5;"QR"', 60);
  const sc = m.added.commands.scratch;
  check('PRINT #5 after OPEN #5,"c:abc" reaches the file driver (it saw Q R ENTER)', hex(Array.from(sc.subarray(0, 8))).includes('51 52 0d') && /0 OK/.test(printed), `${hex(Array.from(sc.subarray(0, 8)))} ${printed}`);
  const closed = enter(m, '{CLOSE #} 5', 60);
  check('CLOSE #5 tells the driver (it writes C)', hex(Array.from(sc.subarray(0, 8))).includes('51 52 0d 43') && /0 OK/.test(closed), `${hex(Array.from(sc.subarray(0, 8)))} ${closed}`);
  check('the stream pointer seen at the door was = STRMS + 2 * (5 + 3) = $5C20', (ram(m, OPENED + 4)[0] | (ram(m, OPENED + 5)[0] << 8)) === 0x5C20);
  check('and the machine is stock again', stockHome(m) && m.added.memory.command === null);
}
done();
