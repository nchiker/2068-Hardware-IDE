// Step E0 study (not a feature): the $146E door of OPEN # (the way in noted at $146C, option a), for step E5. The door hardware here is
// the TEST's own device (what core/command-hw.js would gain); the bank is tests/commands-probe-doors.asm, built as bank 4.
// The EXROM tape door of the same study (W_TAPE, R_TAPE) is built for real in step E3: core/command-hw.js, bank-f3.asm,
// tests/tape-door.mjs (this file's probe of it was removed there).      node tests/e0-doors.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { buildCommands, SOURCES } from '../rom-ext/commands-build.mjs';
import { machine, enter, run, chord, text } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const PROBE = SOURCES.length;
const built = buildCommands(homeRom, [...SOURCES, fileURLToPath(new URL('commands-probe-doors.asm', import.meta.url))]);
const JP = 0xC3;
const ENTRY_OPEN = 0x2100;
const OPEN_NOTE = 0x146C, OPEN_TAKEN = 0x1472, OPEN_DOOR = 0x146E;

// What the doors would be in the machine: fetch watchers, a three-byte patch over whatever chunk 0 shows, the bank shown.
function addDoors(m) {
  const bus = m.bus, mapper = m.added.memory, doors = m.added.doors;
  const stock = bus.devices.find((d) => d.name === 'memory');
  const regs = bus.devices.find((d) => d.name === 'hardware registers');
  let patch = null, noted = false, from = null, patched = null;
  const seen = { home: 0 };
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
  doors.add({ at: [OPEN_NOTE, OPEN_TAKEN, OPEN_DOOR, ENTRY_OPEN], home: 0, fn(addr) {
    if (addr === OPEN_NOTE) noted = doors.homeIn(0b11);
    else if (addr === OPEN_TAKEN) noted = false;
    else if (addr === OPEN_DOOR) { if (noted && doors.homeIn(0b11)) { seen.home++; enter0(addr, ENTRY_OPEN); } noted = false; }
    if (patch !== null && addr === patch.target) { patch = null; bus.remap(); }
  } });
  bus.remap();
  return { seen };
}
const door = (m) => addDoors(m);
const ram = (m, at, n = 1) => Array.from(m.memory.ram.subarray(at, at + n));
const hex = (a) => a.map((v) => v.toString(16).padStart(2, '0')).join(' ');
const OPENED = 0xF130;
const fresh = () => { const m = machine(built.rom, { memory: 'plus-128k', video: 'scld2' }); const d = door(m); return { m, d }; };
const stockHome = (m) => m.added.memory.slots.every((s) => s === 0xFF) && m.added.memory.command === null && m.memory.f4 === 0;

// ---- the OPEN # door at $146E ------------------------------------------------------------------------------------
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
