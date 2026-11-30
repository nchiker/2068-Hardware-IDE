// What a program appears to use, watched on the REFERENCE while its script runs (node tests/programs.mjs --observe).
// It plugs into the rig as one more channel, so the rig is unchanged: a bus device that watches the memory map and
// writes to the display half of RAM, and wrappers around the processor's step and every device's port write.
// Only the paths the script runs are seen.
//
//  - sysvar writes: $5CCC-$5EE9, by the program's own code, by BASIC's POKE, or by other ROM code that a plain
//    boot and a few typed lines did not show doing it.
//  - ROM entries: code outside ROM doing CALL, JP or RST into ROM, or "returning" to a ROM address other than
//    USR's own return address. Pairs the stock ROM's own RAM routines make in the baseline are left out.
//  - ROM reads: data reads of ROM by code outside ROM, and BASIC PEEKs of ROM. Reads that ROM routines make for
//    a program that calls them are not counted.
//  - port writes: other than to the ULA (any even port the video chip takes: border, speaker, tape out).
"use strict";

import { createPrinter } from '../rom-compare/channels.mjs';
import { createRig } from '../rom-compare/rig.mjs';
import { TOKENS, KEY_ENTER } from '../rom-compare/api.mjs';

const RESERVED = Object.freeze({ first: 0x5CCC, last: 0x5EE9, chunk: 2 });
// The ROM runs some of its own routines from RAM (its dispatcher near $658C among them). Those count as ROM, not
// as the program. They are known two ways: every instruction (address and 3 bytes) that a plain reset and a few
// typed lines run outside ROM, and the bytes this area holds just after boot (EXROM $1000-$162F is copied there).
const OS_RAM = Object.freeze({ first: 0x6200, end: 0x6830 });
const OP_JP = 0xC3, OP_JP_HL = 0xE9;
const noOwn = () => ({ learned: new Set(), image: new Uint8Array(0), learning: false });
const PROBE = Object.freeze({ peek: 4660, poke: 23800, code: 40000, ret: 201 });
const MOST_VALUES = 6;
const hex = (v, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');

const emptyData = () => ({ writes: new Map(), entries: new Map(), reads: new Set(), peeks: new Set(), ports: new Map() });
const into = (map, key, value) => { (map.get(key) ?? map.set(key, new Set()).get(key)).add(value); };

// The kind of instruction at `at` that has just taken the processor into ROM, or null.
function entryKind(peek, at) {
  let op = peek(at);
  if (op === 0xDD || op === 0xFD) op = peek((at + 1) & 0xFFFF);
  if (op === 0xCD || (op & 0xC7) === 0xC4) return 'call';
  if ((op & 0xC7) === 0xC7) return 'rst';
  if (op === 0xC3 || op === 0xE9 || (op & 0xC7) === 0xC2) return 'jp';
  if (op === 0xC9 || (op & 0xC7) === 0xC0 || (op === 0xED && (peek((at + 1) & 0xFFFF) & 0xC7) === 0x45)) return 'ret';
  return null;
}

export function createObserver() {
  const state = { data: emptyData(), on: false, peekAt: -1, everyRead: false, own: noOwn() };
  let bus = null, memory = null, at = 0, romMask = 0, ours = false;   // ours: this instruction is the ROM's
  const romName = new Array(8).fill('');
  const isRom = (addr) => (romMask & (1 << (addr >>> 13))) !== 0;
  const signature = (addr) => addr * 0x1000000 + bus.peek(addr) + 0x100 * bus.peek((addr + 1) & 0xFFFF) + 0x10000 * bus.peek((addr + 2) & 0xFFFF);
  function isOwnRam(addr) {
    if (state.own.learned.has(signature(addr))) return true;
    const i = addr - OS_RAM.first, image = state.own.image;
    if (addr < OS_RAM.first || addr >= OS_RAM.end || !image.length || bus.peek(addr) !== image[i]) return false;
    // A jump's address may be filled in as the ROM runs.
    return image[i] === OP_JP || image[i] === OP_JP_HL || (bus.peek(addr + 1) === image[i + 1] && bus.peek(addr + 2) === image[i + 2]);
  }

  const proxies = new WeakMap();
  const noteRead = (address) => {
    if (!ours) state.data.reads.add(`${romName[address >>> 13]}:${hex(address)}`);
    else if ((address < at || address > at + 2) && (state.everyRead || at === state.peekAt)) state.data.peeks.add(`${hex(at)}>${hex(address)}`);
  };
  function proxyOf(view, chunk) {
    let made = proxies.get(view)?.[chunk];
    if (!made) {
      made = new Proxy(view, { get(target, key) { const i = Number(key); if (Number.isInteger(i)) noteRead(chunk * 0x2000 + i); return target[key]; } });
      if (!proxies.has(view)) proxies.set(view, []);
      proxies.get(view)[chunk] = made;
    }
    return made;
  }

  const watchers = new Map();
  const device = {
    name: 'program set observer',
    attach(b) { bus = b; memory = b.devices.find((d) => d.name === 'memory'); },
    mapMemory(map) {
      romMask = 0;
      for (let c = 0; c < 8; c++) {
        const kind = memory.describe(c).kind;
        if (kind === 'HOME ROM' || kind === 'EXROM') { romMask |= 1 << c; romName[c] = kind === 'EXROM' ? 'EXROM' : 'HOME'; }
      }
      const inner = map.watch[RESERVED.chunk];
      if (inner === null) return;
      let outer = watchers.get(inner);
      if (!outer) {
        outer = { beforeWrite(addr, tick) {
          inner.beforeWrite(addr, tick);
          if (state.on && addr >= RESERVED.first && addr <= RESERVED.last) into(state.data.writes, ours ? `rom:${hex(at)}` : 'program', addr);
        } };
        watchers.set(inner, outer);
      }
      map.watch[RESERVED.chunk] = outer;
    },
  };

  function fit(machine) {
    const cpu = machine.cpu, s = cpu.state, step = cpu.step;
    cpu.step = () => {
      at = s.pc;
      if (!state.on) { step(); return; }
      const inRom = isRom(at);
      if (!inRom && state.own.learning && !(at >= PROBE.code && at < PROBE.code + 4)) state.own.learned.add(signature(at));
      const from = ours = inRom || isOwnRam(at);
      const swap = !from || state.everyRead || at === state.peekAt ? romMask : 0;
      const views = [];
      if (swap) for (let c = 0; c < 8; c++) if (swap & (1 << c)) { views[c] = bus.map.read[c]; bus.map.read[c] = proxyOf(views[c], c); }
      const before = from ? null : [0, 1, 2, 3].map((i) => bus.peek((at + i) & 0xFFFF));
      step();
      if (swap) views.forEach((view, c) => { if (bus.map.read[c] === proxies.get(view)?.[c]) bus.map.read[c] = view; });
      if (!from && !s.halted) {
        // Into ROM, or into the ROM's routines in RAM.
        const bank = isRom(s.pc) ? romName[s.pc >>> 13] : s.pc >= OS_RAM.first && s.pc < OS_RAM.end && isOwnRam(s.pc) ? 'RAM' : null;
        const kind = bank && entryKind((a) => before[(a - at) & 3], at);
        if (kind) into(state.data.entries, `${kind} ${bank}:${hex(s.pc)}`, at);
      }
    };
    for (const d of machine.bus.devices) {
      if (!d.portWrite) continue;
      const write = d.portWrite;
      d.portWrite = (port, value, tick) => {
        const low = port & 0xFF, ula = d.isVideo && low !== 0xFF;
        if (state.on && !ula) into(state.data.ports, `${ours ? `rom:${hex(at)}` : 'program'} ${hex(low, 2)}`, value);
        write.call(d, port, value, tick);
      };
    }
  }

  const fitted = new WeakSet();
  const channel = {
    devices: [device],
    attach(m) { if (!fitted.has(m)) { fitted.add(m); fit(m); } },
    take() { return null; },
  };
  return {
    channel, state,
    start(own = state.own) { state.own = own; state.data = emptyData(); state.on = true; },
    stop() { state.on = false; return state.data; },
  };
}

// A rig with an observer on it. -> { rig, observer } where observer is the one on the newest machine.
export function createObservedRig(roms) {
  let latest = null;
  const rig = createRig(roms, { channels: {
    supported: ['printer', 'observer'],
    createChannel: (name) => (name === 'printer' ? createPrinter() : (latest = createObserver()).channel),
  } });
  return { rig, observer: () => latest };
}

// What the stock ROM does by itself: a reset, a few typed lines, and one probe each for PEEK, POKE and USR, which
// give the ROM addresses doing those jobs.
export function baseline({ rig, observer }) {
  const session = rig.fresh({}), o = observer();
  const line = (text) => { session.type(text); session.key(KEY_ENTER); session.ready(); };
  const typed = (parts) => parts.map((p) => (Object.hasOwn(TOKENS, p) ? `{${p}}` : p)).join('');
  const own = noOwn();
  own.image = session.machine.memory.ram.slice(OS_RAM.first, OS_RAM.end);
  own.learning = true;
  o.start(own);
  session.machine.reset();
  session.run(300);
  line(typed(['PRINT', '1']));
  line(typed(['CLS']));
  const plain = o.stop();

  o.start(); o.state.everyRead = true;
  line(typed(['PRINT', 'PEEK', `${PROBE.peek}`]));
  const peeking = o.stop(); o.state.everyRead = false;
  const peekPcs = [...peeking.peeks].filter((p) => p.endsWith(`>${hex(PROBE.peek)}`)).map((p) => parseInt(p.slice(0, 4), 16));

  o.start();
  line(typed(['POKE', `${PROBE.poke},1`]));
  const poking = o.stop();
  const pokers = [...poking.writes].filter(([, set]) => set.has(PROBE.poke)).map(([who]) => who);

  line(typed(['POKE', `${PROBE.code},${PROBE.ret}`]));
  o.start();
  line(typed(['PRINT', 'USR', `${PROBE.code}`]));
  const calling = o.stop();
  const usrReturns = [...calling.entries].filter(([key, froms]) => key.startsWith('ret ') && froms.has(PROBE.code)).map(([key]) => key);

  own.learning = false;
  if (peekPcs.length !== 1 || pokers.length !== 1 || usrReturns.length !== 1) {
    throw new Error(`the observer's probes failed: PEEK ${peekPcs.length}, POKE ${pokers.length}, USR ${usrReturns.length} (each must find 1)`);
  }
  const pairs = new Set(), romWriters = new Set(plain.writes.keys()), romPorts = new Set(plain.ports.keys());
  for (const data of [plain, calling]) {
    for (const [key, froms] of data.entries) for (const from of froms) if (from !== PROBE.code) pairs.add(`${key}@${from}`);
  }
  return { own, peekAt: peekPcs[0], poker: pokers[0], usrReturn: usrReturns[0], pairs, romWriters, romPorts };
}

// "5CCC-5CD0 5D00": sorted numbers joined into ranges.
export function ranges(numbers, most = 8) {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b), out = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    out.push(i === j ? `$${hex(sorted[i])}` : `$${hex(sorted[i])}-$${hex(sorted[j])}`);
    i = j + 1;
  }
  return out.length > most ? `${out.slice(0, most).join(' ')} and ${out.length - most} more ranges` : out.join(' ');
}

// Raw data against the baseline -> plain facts (arrays and numbers, ready for JSON).
export function summarise(data, base) {
  const sysvar = { program: [], poke: [], otherRom: [], otherRomAt: [] };
  for (const [who, set] of data.writes) {
    if (who === 'program') sysvar.program.push(...set);
    else if (who === base.poker) sysvar.poke.push(...set);
    else if (!base.romWriters.has(who)) { sysvar.otherRom.push(...set); sysvar.otherRomAt.push(who.slice(4)); }
  }
  const entries = { rst8: [], calls: [], returns: [] };
  for (const [key, froms] of data.entries) {
    const fresh = [...froms].filter((from) => !base.pairs.has(`${key}@${from}`));
    if (!fresh.length || key === base.usrReturn) continue;
    const [kind, target] = key.split(' ');
    if (kind === 'ret') entries.returns.push(target);
    else if (kind === 'rst' && target === 'HOME:0008') entries.rst8.push(...fresh.map((f) => `$${hex(f)}`));
    else entries.calls.push(`${kind} ${target}`);
  }
  entries.calls.sort();
  entries.returns.sort();
  const readAddresses = (bank) => [...data.reads].filter((r) => r.startsWith(`${bank}:`)).map((r) => parseInt(r.slice(bank.length + 1), 16));
  const ports = { program: {}, rom: {} };
  for (const [key, values] of data.ports) {
    const [who, low] = key.split(' ');
    if (who !== 'program' && base.romPorts.has(key)) continue;
    const list = (ports[who === 'program' ? 'program' : 'rom'][`$${low}`] ??= new Set());
    for (const v of values) list.add(v);
  }
  for (const side of Object.values(ports)) {
    for (const [port, set] of Object.entries(side)) {
      side[port] = [...set].slice(0, MOST_VALUES).map((v) => `$${hex(v, 2)}`).join(' ') + (set.size > MOST_VALUES ? ` (${set.size} different)` : '');
    }
  }
  return {
    sysvar: { program: ranges(sysvar.program), poke: ranges(sysvar.poke), otherRom: ranges(sysvar.otherRom), otherRomAt: sysvar.otherRomAt.slice(0, 6) },
    rst8From: [...new Set(entries.rst8)].slice(0, 8), calls: entries.calls, returns: entries.returns,
    romReads: { home: ranges(readAddresses('HOME')), homeCount: readAddresses('HOME').length, exrom: ranges(readAddresses('EXROM')), exromCount: readAddresses('EXROM').length },
    peeks: ranges([...data.peeks].map((p) => parseInt(p.slice(5), 16))),
    ports,
  };
}
