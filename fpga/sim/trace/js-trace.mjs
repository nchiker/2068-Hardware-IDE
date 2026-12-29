// The JS trace writer (F3_BRIEF.md 4.2): runs the stock machine one instruction at a time and writes every CPU T-state (a row) and
// every step (a record) in the format of format.mjs. It hooks the bus from outside (bus.cpuBus), never touching core/.
//   node fpga/sim/trace/js-trace.mjs <scenario> <frames> <out-prefix> [--stops after] [--frames] [--ticks]
// --ticks (F10, F-99): trace version 2, one row a machine tick at any CPU speed (a T-state of the call is `clockDiv` rows with the call's pins, the last one with CE; waits are STOP rows after the T-state that causes
// them; the rounding of a change to 1x is drawn as extra ticks of the T-state that follows it; a DMA stall is STOP rows after R3). Needs --stops after. Version 1 (one row a T-state, 1x only) is unchanged.
// writes <out-prefix>.rows and .ins, and (F4, F4_BRIEF.md 6.2) .ram, .ramend, .inputs and, with --frames, .frames.
// --stops after (F-25): each wait is drawn after the T-state that causes it (copies of that row's outputs) instead of before the T-state it delays.
"use strict";
import { openSync, writeSync, closeSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitTicks } from '../../../core/contention.js';
import { TICKS_PER_FRAME, TICKS_PER_VT } from '../../../core/clock.js';
import { DEFAULT_IRQ_HOLD } from '../../../core/machine.js';
import { homeRom, exRom } from '../../../tests/lib.mjs';
import { createScenario, scenarioInfo } from './scenarios.mjs';
import { PALETTE_RGBA } from '../../../core/scld.js';
import { shapeFetch, shapeRead, shapeWrite, shapeIdle, shapeIn, shapeOut, shapeAck } from './shapes.mjs';
import * as F from './format.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ROW_CAP_V1 = 1 << 17, REC_CAP = 1 << 13;

export const romsHash = () => [homeRom, exRom].map((r) => createHash('sha256').update(r).digest('hex'));
export function commitId() {
  const run = (c) => execSync(c, { cwd: ROOT, encoding: 'utf8' }).trim();
  try { return run('git rev-parse --short HEAD') + (run('git status --porcelain') !== '' ? '-dirty' : ''); } catch { return 'unknown'; }
}

// trace(scenario, frames, prefix, { stops: 'before' | 'after', frames: bool }) -> { rows, records, seconds, machine } (the machine as the trace left it: a unit may read its screen). Throws "writer out of step with core/bus.js" when a call's rows do not
// add up to the ticks the bus took.
const hex = (v, n = 2) => v.toString(16).padStart(n, '0');
export function trace(scenario, frames, prefix, opts = {}) {
  const t0 = Date.now();
  const after = opts.stops === 'after', wantFrames = opts.frames === true, v2 = opts.ticks === true, TPR = v2 ? 1 : F.TICKS_PER_ROW;
  if (v2 && !after) throw new Error('trace version 2 draws the waits after (--stops after)');
  if (opts.stops !== undefined && opts.stops !== 'before' && !after) throw new Error('--stops is before or after');
  const m = createScenario(scenario), info = scenarioInfo(scenario), bus = m.bus, cpu = m.cpu, st = cpu.state, cb = bus.cpuBus;
  if (!v2 && bus.clockDiv !== TICKS_PER_VT) throw new Error('the writer traces the stock machine at 1x only (clockDiv ' + bus.clockDiv + '): version 2 (--ticks) traces other speeds');
  // the stock machine, or the stock machine plus exactly the F8 fit's five devices (fpga/F8_BRIEF.md 2.1; the mouse's ports came later)
  const F8_FIT = ['added memory', 'command hardware', 'hardware registers', 'mouse', 'doors'];
  if (!(bus.devices.length === 5 || (bus.devices.length === 10 && F8_FIT.every((nm, i) => bus.devices[5 + i].name === nm)))) throw new Error('the writer traces the stock machine or the stock machine plus the F8 fit only (' + bus.devices.length + ' devices)');
  const con = bus.contention, map = bus.map;
  // F9 part 4b: the log of the DMA's display bytes (the JS ticks the picture mask of frames.mjs needs): every scld.beforeWrite made inside the DMA's own write (a go)
  const dmaLog = [];
  if (m.added?.dma) {
    const sc = m.video, bw = sc.beforeWrite, dw = m.added.dma.write; let inDma = false;
    sc.beforeWrite = (addr, tick, value) => { if (inDma) dmaLog.push([tick, addr]); return bw.call(sc, addr, tick, value); };
    m.added.dma.write = (r, v, t) => { inDma = true; try { return dw(r, v, t); } finally { inDma = false; } };
  }
  if (con === null || con.name !== 'measured') throw new Error('the writer traces contention "measured" only');
  const undelayed = new Uint8Array(256);
  for (const d of bus.devices) for (const claim of d.ports ?? []) if (claim.undelayed) for (let low = 0; low < 256; low++) if ((low & claim.mask) === claim.value) undelayed[low] = 1;

  const startTick = bus.ticks, firstFrameStart = bus.frameStart;
  const machine = () => ({ f4: hex(m.memory.f4), ff: hex(m.video.portFF), border: hex(m.video.border), flash: hex(m.counts.frames & 255), aySel: hex(m.counts.aySel),
    ayRegs: Array.from(m.sound.regs, (v) => hex(v)).join(''), vt0: Math.floor((startTick - firstFrameStart) / F.TICKS_PER_ROW), ...(v2 ? { ph0: (startTick - firstFrameStart) % F.TICKS_PER_ROW, spd: { ceil: Math.log2(bus.speed), setting: Math.log2(bus.setting), slow: bus.base > 1 && bus.effective() === 1 ? 1 : 0, prev: bus.clockDiv, tape: bus.tapePlaying ? 1 : 0 } } : {}), fresh: info.fresh, irq: info.irq ? 1 : 0 });
  const header = (kind) => ({ format: 'ts2068-trace', version: v2 ? F.VERSION_TICKS : F.VERSION, kind, side: 'js', scenario, frames, startTick, ticksPerRow: TPR, frameTicks: F.FRAME_TICKS, firstFrameStart,
    speed: v2 ? bus.speed : 1, contention: 'measured', irqHold: info.irqHold ?? DEFAULT_IRQ_HOLD, roms: romsHash(), commit: commitId(), options: '', ...(after ? { stops: 'after' } : {}), ...(kind === 'rows' ? { machine: machine() } : {}) });
  mkdirSync(dirname(prefix), { recursive: true });
  const fdRows = openSync(prefix + '.rows', 'w'), fdIns = openSync(prefix + '.ins', 'w');
  writeSync(fdRows, F.makeHeader(header('rows'))); writeSync(fdIns, F.makeHeader(header('ins')));
  // the RAM at row 0, the inputs file, the frames file
  const writeFile = (ext, kind, ...parts) => { const fd = openSync(prefix + ext, 'w'); writeSync(fd, F.makeHeader(header(kind))); for (const p of parts) writeSync(fd, p); closeSync(fd); };
  writeFile('.ram', 'ram', Buffer.from(m.memory.ram.subarray(0x4000, 0x10000)));
  const fdInputs = openSync(prefix + '.inputs', 'w'); writeSync(fdInputs, F.makeHeader(header('inputs')));
  const fdFrames = wantFrames ? openSync(prefix + '.frames', 'w') : -1; if (wantFrames) writeSync(fdFrames, F.makeHeader(header('frames')));
  const colourOf = new Map(); for (let i = 15; i >= 0; i--) colourOf.set(PALETTE_RGBA[i], i);      // bright black has black's RGBA: the lowest number (0) wins, 8 is folded to 0
  let nInputs = 0;
  const putInput = (row, kind, bytes) => { const b = Buffer.alloc(F.INPUT_BYTES); b.writeUInt32LE(row, 0); b[4] = kind; Buffer.from(bytes).copy(b, 5); writeSync(fdInputs, b); nInputs++; };
  const putFrame = () => {
    const px = m.video.frame().rgba, out = Buffer.alloc(px.length);
    for (let i = 0; i < px.length; i++) out[i] = colourOf.get(px[i]);
    writeSync(fdFrames, out);
  };
  const applyInputs = (frameNo) => {
    for (const ev of info.inputs?.(frameNo, m) ?? []) {
      if (ev.kind === 'keys') { for (let r = 0; r < 8; r++) m.keyboard.matrix[r] = ev.data[r] & 0x1F; }
      else if (ev.kind === 'sticks') { m.sound.joystick[0] = ev.data[0]; m.sound.joystick[1] = ev.data[1]; }
      else throw new Error('unknown input kind ' + ev.kind);
      putInput(baseRow + nbuf, ev.kind === 'keys' ? 0 : 1, ev.data);
    }
  };

  // ---- the rows ----
  const ROW_CAP = v2 ? 1 << 20 : ROW_CAP_V1, rows = Buffer.alloc(ROW_CAP * F.ROW_BYTES), recs = Buffer.alloc(REC_CAP * F.REC_BYTES);
  let nbuf = 0, baseRow = 0, nrec = 0, totalRecs = 0, rowTick = startTick;
  let intFrom = 0, intUntil = 0;
  if (info.irq) { intFrom = bus.frameStart; intUntil = bus.frameStart + (info.irqHold ?? DEFAULT_IRQ_HOLD) * TICKS_PER_VT; }      // a snapshot taken right after a frame's end: that frame's request is up and not yet taken
  let lastAddr = 0, lastDout = 0, lastOut = 0, lastDin = 0xFF;
  let cycle = 0, pos = 0, callDin = 0xFF, callRow = 0, recPending = false, haltedBefore = 0, rowsInCall = 0;
  let stalls = 0, stallRows = 0;                           // F9: the stalls drawn, and their stop rows
  const stops = new Int32Array(16);                        // stop rows before row i of the current call (version 2: stop ticks after T-state i)
  const tlen = new Int32Array(16);                         // version 2: the ticks of T-state i of the current call
  const scratch = Buffer.alloc(F.REC_BYTES);               // the registers when the step started

  function pushRow(addr, dout, din, flags, stop, tstatePos = 0) {
    if (nbuf === ROW_CAP) throw new Error('trace buffer full (a frame ended too late)');
    if (stop && after && rowsInCall === 0 && !opts.plantStopBefore) throw new Error('writer: a stop row is the first row of a call (stops after)');
    if (!stop) rowsInCall++;
    if (!stop && recPending) startRecord(baseRow + nbuf);
    if (rowTick + (v2 ? 1 : 0) >= intFrom && rowTick + (v2 ? 1 : 0) < intUntil) flags |= F.INT;      // version 2: the line as presented at the edge that ends this tick (T80 takes it there)
    const o = nbuf * F.ROW_BYTES;
    F.putRow(rows, o, addr, dout, din, flags, cycle, stop ? 0 : (v2 ? tstatePos : ++pos));
    nbuf++; rowTick += TPR;
    lastAddr = addr; lastDout = dout; lastOut = flags & F.OUT_FLAGS; lastDin = din;
  }
  function pushStops(n) { for (let i = 0; i < n; i++) pushRow(lastAddr, lastDout, callDin, lastOut | F.STOP | (v2 && i === n - 1 ? F.CE : 0), true); }      // version 2: the CE the stop withheld fires at the end of its last tick
  function emit(addr, data, pins, m1, rfsh) {
    if (!after) pushStops(stops[callRow]);
    let flags = F.PIN_FLAGS[pins] | (m1 ? F.M1 : 0) | (rfsh ? F.RFSH : 0);
    if (haltCycle) flags |= F.HALT;
    const wr = (flags & F.WR) !== 0;
    if (v2 && opts.plantStopBefore) pushStops(stops[callRow]);      // a planted fault (unit fpga-trace-ticks): the wait drawn before the T-state that causes it
    if (v2) { const n = tlen[callRow], ps = ++pos; for (let i = 0; i < n; i++) pushRow(addr, wr ? data : 0, callDin, flags | (i === n - 1 && stops[callRow] === 0 ? F.CE : 0), false, ps); }
    else pushRow(addr, wr ? data : 0, callDin, flags, false);
    if (after && !(v2 && opts.plantStopBefore)) pushStops(stops[callRow]);
    callRow++;
  }
  let haltCycle = false;
  function startRecord(row) {
    recPending = false;
    if (nrec === REC_CAP) flushRecs();
    const type = cycle === F.C_ACK ? F.T_ACK : haltedBefore ? F.T_HALT : F.T_INSTRUCTION;
    const o = nrec * F.REC_BYTES;
    scratch.copy(recs, o);
    recs[o] = row & 255; recs[o + 1] = (row >>> 8) & 255; recs[o + 2] = (row >>> 16) & 255; recs[o + 3] = (row >>> 24) & 255; recs[o + 4] = type;
    nrec++; totalRecs++;
  }
  function flushRecs() { if (nrec) writeSync(fdIns, recs, 0, nrec * F.REC_BYTES); nrec = 0; }
  const flushRows = (n) => {                                 // the first n rows of the buffer to the file
    if (n > 0) writeSync(fdRows, rows, 0, n * F.ROW_BYTES);
    rows.copy(rows, 0, n * F.ROW_BYTES, nbuf * F.ROW_BYTES);
    nbuf -= n; baseRow += n;
  };

  // ---- the waits: where bus.js puts them (see core/bus.js) ----
  const delayedMem = (addr) => (con.chunks[addr >>> 13] === 1 && map.fast[addr >>> 13] === 0);
  const wait = (t) => waitTicks(con.table, t, bus.frameStart);
  let sMark = bus.stallTo, fMark = bus.stallFrom;            // the last stall the writer has seen (F9 part 2: only an `out` may stall the bus, by the DMA's go)
  const check = (name, args, t0) => {
    if (name !== 'out' && (bus.stallTo !== sMark || bus.stallFrom !== fMark)) throw new Error('the writer does not trace a stall in ' + name + ' (stallTo ' + bus.stallTo + ')');
    if (rowTick !== bus.ticks) throw new Error('writer out of step with core/bus.js: ' + name + '(' + args + ') started at tick ' + t0 + ', rows end at tick ' + rowTick + ', the bus is at ' + bus.ticks);
  };
  function planMem(addr) {                           // one wait before row 0
    stops.fill(0, 0, 16);
    if (!v2 && delayedMem(addr)) stops[0] = wait(rowTick) / F.TICKS_PER_ROW;
  }
  // version 2: the plan of a call made after it ran (the bus said what the clock did): s0 and d0 the tick and the ticks a T-state before, d1 after.
  const ceil8 = (t) => Math.ceil(t / TICKS_PER_VT) * TICKS_PER_VT;
  let lastW = 0;                                       // the tick the device saw the last port access (JS: portWrite's tick)
  const wlog = [];                                     // version 2: the CPU's writes to display memory and to the video ports: [JS tick, address or port, kind 0 memory 1 port] (D-F10-1's mask, frames.mjs)
  function plan2Mem(addr, s0, d0, n, fetch) {
    stops.fill(0, 0, 16); const d1 = bus.clockDiv, r0 = fetch && d1 === TICKS_PER_VT && d0 !== TICKS_PER_VT ? ceil8(s0) - s0 : 0;
    if (delayedMem(addr)) stops[0] = wait(s0 + r0);
    for (let i = 0; i < n; i++) tlen[i] = fetch ? d1 : d0;
    tlen[0] += r0;                                    // a change to 1x rounds the tick up first: drawn as extra ticks of the T1 that follows it
  }
  function planPort(port) {
    stops.fill(0, 0, 16);
    if (undelayed[port & 255] === 1) return;
    const high = con.chunks[port >>> 13] === 1, ula = con.ulaPort[port & 255] === 1;
    let t = rowTick;
    if (high) { const w = wait(t); stops[0] = w / 8; t += w; }
    t += 8;
    if (ula) { const w = wait(t); stops[1] = w / 8; return; }
    if (!high) return;
    let w = wait(t); stops[1] = w / 8; t += w + 8;
    w = wait(t); stops[2] = w / 8; t += w + 8;
    w = wait(t); stops[3] = w / 8;
  }

  // version 2: a port call planned after it ran. The device saw the access after R1 and the waits (portCycle): at R2 for a low port or a ULA port, at R4 for a high-byte port the video chip delays; a clock change there
  // (the speed register) applies from that T-state on, and a change to 1x rounds its first tick up to the grid, drawn as extra ticks of that T-state.
  function plan2Port(port, s0, d0, isOut) {
    stops.fill(0, 0, 16); const d1 = bus.clockDiv;
    let t = s0, wp = 1;
    const noWait = bus.contention === null || undelayed[port & 255] === 1;
    if (!noWait) {
      const high = con.chunks[port >>> 13] === 1, ula = con.ulaPort[port & 255] === 1;
      if (high) { const w = wait(t); stops[0] = w; t += w; }
      t += d0;
      if (ula) { const w = wait(t); stops[1] = w; t += w; }
      else if (high) { let w = wait(t); stops[1] = w; t += w + d0; w = wait(t); stops[2] = w; t += w + d0; w = wait(t); stops[3] = w; t += w; wp = 3; }
    } else t += d0;
    for (let i = 0; i < 4; i++) tlen[i] = i < wp ? d0 : d1;
    if (isOut && d1 === TICKS_PER_VT && d0 !== TICKS_PER_VT) tlen[wp] += ceil8(t) - t;
    lastW = t;
  }
  const orig = { fetch: cb.fetch, read: cb.read, write: cb.write, idle: cb.idle, in: cb.in, out: cb.out, ack: cb.ack };
  // F10 (F-161): the tape flag changes at an instruction boundary, applied at the next fetch's first tick (the rounding up to the 8-tick grid is then drawn as the T1's extra ticks, as for a retag); input kind 2 at that row,
  // and the EAR level (kind 3) at each ULA read while the flag is up whose level differs from the last one sent (idle 1 after the stop). Written only while a tape plays: every other trace is byte-identical.
  let pendingTape = null, lastEar = 1;
  const applyTape = (t0) => {
    const row = (t0 - startTick) / TPR, on = pendingTape; pendingTape = null;
    bus.setTapePlaying(on === 1); putInput(row, 2, [on]);
    if (on === 0 && lastEar !== 1) { putInput(row, 3, [1]); lastEar = 1; }
  };
  // W1 (fpga/MEMORY_WAIT_DESIGN.md 5): waits are an input. opts.waits: a Map from a row (the tick after a T2) to the ticks the board's CPU waited there for its memory; they are drawn as stop ticks after T-state 2 of the fetch,
  // read or write and added to the bus's time, so that everything after (contention, the interrupt, the frames) is as the machine with those ticks has it. waitsUsed counts the entries that found their access.
  let waitsUsed = 0;
  const memWait = () => {
    const w = opts.waits?.get(rowTick - startTick + stops[0] + tlen[0] + tlen[1]);
    if (w) { stops[1] = w; bus.ticks += w; waitsUsed++; }
  };
  // Storage S2 (fpga/STORAGE_BRIEF.md 13.2): a visit of the storage program is an input too. opts.visits: a Map from the row of an instruction's start to the visit's ticks (version 2). They are drawn as stop rows there and
  // the bus's time moves on by them (as a stall, so that a request that rises inside lasts as much longer). The writer keeps its own request time (R4): a request already up lasts the visit's ticks longer, and after a
  // visit one instruction runs before it can be taken. visitsUsed counts the entries that found their start.
  let visitsUsed = 0, held = false, ownUntil = 0, machineUntil = 0;
  const visit = () => {
    const n = opts.visits.get(bus.ticks - startTick); if (!n) return;
    const t0 = bus.ticks; visitsUsed++; held = true;
    if (intUntil > t0 && intFrom <= t0) { if (ownUntil < intUntil) machineUntil = intUntil; intUntil += n; ownUntil = intUntil; }
    bus.stallFrom = t0; bus.stallTo = t0 + n; bus.ticks = t0 + n; sMark = bus.stallTo; fMark = bus.stallFrom;
    pushStops(n);
  };
  cb.fetch = (addr, ir) => {
    const t0 = bus.ticks, d0 = bus.clockDiv; if (pendingTape !== null) applyTape(t0); planMem(addr); cycle = F.C_FETCH; callRow = 0; pos = 0; rowsInCall = 0;
    const v = orig.fetch(addr, ir); callDin = v; haltCycle = haltedBefore === 1;
    if (v2) { plan2Mem(addr, t0, d0, 4, true); memWait(); }
    shapeFetch(addr, ir, v, emit); haltCycle = false; check('fetch', addr.toString(16), t0); return v;
  };
  cb.read = (addr) => {
    const t0 = bus.ticks, d0 = bus.clockDiv; planMem(addr); cycle = F.C_READ; callRow = 0; pos = 0; rowsInCall = 0;
    const v = orig.read(addr); callDin = v; if (v2) { plan2Mem(addr, t0, d0, 3, false); memWait(); } shapeRead(addr, v, emit); check('read', addr.toString(16), t0); return v;
  };
  cb.write = (addr, value) => {
    const t0 = bus.ticks, d0 = bus.clockDiv; planMem(addr); cycle = F.C_WRITE; callRow = 0; pos = 0; rowsInCall = 0; callDin = lastDin;
    orig.write(addr, value); if (v2) { plan2Mem(addr, t0, d0, 3, false); memWait(); if (addr >= 0x4000 && addr < 0x8000) wlog.push([t0 + stops[0], addr, 0]); } shapeWrite(addr, value, emit); check('write', addr.toString(16), t0);
  };
  cb.idle = (addr, n) => {
    const t0 = bus.ticks; cycle = F.C_IDLE; callRow = 0; pos = 0; rowsInCall = 0; callDin = lastDin;
    stops.fill(0, 0, 16);
    if (delayedMem(addr)) { let t = rowTick; for (let i = 0; i < n; i++) { const w = wait(t); stops[i] = v2 ? w : w / 8; t += w + (v2 ? bus.clockDiv : 8); } }
    orig.idle(addr, n); if (v2) for (let i = 0; i < n; i++) tlen[i] = bus.clockDiv; shapeIdle(addr, n, emit); check('idle', addr.toString(16) + ',' + n, t0);
  };
  cb.in = (port) => {
    const t0 = bus.ticks, d0 = bus.clockDiv; planPort(port); cycle = F.C_IN; callRow = 0; pos = 0; rowsInCall = 0;
    const v = orig.in(port); callDin = v; if (bus.tapePlaying && (port & 1) === 0) { const lv = (v >> 6) & 1; if (lv !== lastEar) { putInput((t0 - startTick) / TPR, 3, [lv]); lastEar = lv; } }
    if (v2) plan2Port(port, t0, d0, false); shapeIn(port, v, emit); check('in', port.toString(16), t0); return v;
  };
  cb.out = (port, value) => {
    const t0 = bus.ticks, d0 = bus.clockDiv; planPort(port); cycle = F.C_OUT; callRow = 0; pos = 0; rowsInCall = 0; callDin = lastDin;
    orig.out(port, value);
    if (v2) { plan2Port(port, t0, d0, true); const low = port & 255; if (low === 0xFF || ((low & 1) === 0 && low !== 0xF4 && low !== 0xF6)) wlog.push([lastW, port, 1]); }
    // F9 (F-83, mask M6): an `out` whose device stalled the bus (the DMA's go): the stall's H T-states are drawn as stop rows before the cycle's last row (after TW), where the HDL holds the CPU.
    // JS has no pins inside a stall: this is a drawing rule, not a change of time. Every record, the end tick and the request keep JS's values (the per-call check below still holds: the rows add up to the stalled bus's ticks).
    if (bus.stallTo !== sMark || bus.stallFrom !== fMark) {
      const len = bus.stallTo - bus.stallFrom;
      if (v2 ? len <= 0 : (len % F.TICKS_PER_ROW !== 0 || len <= 0)) throw new Error('the writer: a stall of ' + len + ' ticks is not whole T-states');
      stops[after ? 2 : 3] += v2 ? len : len / F.TICKS_PER_ROW - (opts.stallShort ? 1 : 0);      sMark = bus.stallTo; fMark = bus.stallFrom; stalls++; stallRows += v2 ? len : len / F.TICKS_PER_ROW;      // stallShort: a planted fault (unit fpga-dma-stall): one stop row too few
    }
    shapeOut(port, value, emit); check('out', port.toString(16) + ',' + value.toString(16), t0);
  };
  cb.ack = () => {
    const t0 = bus.ticks; stops.fill(0, 0, 16); cycle = F.C_ACK; callRow = 0; pos = 0; rowsInCall = 0; callDin = 0xFF;
    const pc = st.pc;
    const ackLen = v2 ? Math.max(bus.clockDiv, 2) : F.TICKS_PER_ROW; if (after && intUntil > t0 + ackLen) intUntil = t0 + ackLen;      // F-29: the request ends at the acknowledge's first row (inclusive; version 2: its first T-state; at 8x that is one tick, whose row still shows the line as T80 takes it: W3)
    const v = orig.ack(); if (v2) for (let i = 0; i < 7; i++) tlen[i] = bus.clockDiv; shapeAck(pc, emit); check('ack', '', t0); return v;
  };

  // the interrupt request: each time the CPU takes it, the row of that tick must carry INT
  const origIrq = cpu.irq;
  cpu.irq = () => {
    if (held) return false;
    const t = bus.ticks, taken = origIrq();
    if (taken) {
      ownUntil = 0;
      const k = (t - startTick) / TPR - baseRow - (v2 ? 1 : 0);      // version 2: the line as T80 saw it at the edge ending the tick before the acknowledge
      if (v2 && k < 0) { /* the row before the frame's start was written already */ } else if (k < 0 || k >= nbuf || !(F.getFlags(rows, k * F.ROW_BYTES) & F.INT)) throw new Error('writer out of step with the interrupt: the CPU took the request at tick ' + t + ' (row ' + (k + baseRow) + ') and that row has no INT');
    }
    return taken;
  };

  const snapshot = () => {
    const o = 6, s = st, w = (n, v) => { scratch[o + 2 * n] = v & 255; scratch[o + 1 + 2 * n] = (v >> 8) & 255; };
    w(0, s.pc); w(1, s.sp); w(2, (s.a << 8) | s.f); w(3, (s.b << 8) | s.c); w(4, (s.d << 8) | s.e); w(5, (s.h << 8) | s.l); w(6, s.ix); w(7, s.iy);
    w(8, s.af_); w(9, s.bc_); w(10, s.de_); w(11, s.hl_); w(12, s.wz);
    scratch[F.OFF_I] = s.i; scratch[F.OFF_R] = s.r; scratch[34] = 0; scratch[35] = 0;
    scratch[5] = F.stateByte(s.iff1, s.iff2, s.im, s.ei, s.q !== 0, s.halted);
  };

  let framesDone = 0, curFS = bus.frameStart, stepNo = 0;
  applyInputs(0);
  while (framesDone < frames) {
    if (info.boundary) { const ev = info.boundary(m, stepNo++); if (ev === 0 || ev === 1) pendingTape = ev; }
    if (opts.visits) visit();
    snapshot(); haltedBefore = st.halted; recPending = true;
    // a request the visit made longer than the machine holds it: the writer offers it itself once the machine's own time is over
    if (!(opts.visits && !held && ownUntil > bus.ticks && bus.ticks >= machineUntil && cpu.irq())) m.stepInstruction();
    held = false;
    if (recPending) throw new Error('writer: a step made no bus call');
    if (bus.frameStart !== curFS) {
      const end = bus.frameStart; curFS = end; framesDone++;
      const e = (end - startTick) / TPR - baseRow;       // buffer index of the row that starts at tick end
      intFrom = intUntil = 0;
      if (m.video.irqEnabled()) {
        intFrom = end; intUntil = end + (info.irqHold ?? DEFAULT_IRQ_HOLD) * TICKS_PER_VT + (bus.stallTo > end ? bus.stallTo - Math.max(end, bus.stallFrom) : 0);      // as machine.js: the part of a stall after the frame's end lengthens the request
        for (let k = Math.max(0, e - (v2 ? 1 : 0)); k < nbuf; k++) {
          const tk = startTick + (baseRow + k) * TPR + (v2 ? 1 : 0);
          if (tk >= intFrom && tk < intUntil) { const o = k * F.ROW_BYTES + 5; rows[o] |= F.INT >> 8; }
        }
      }
      flushRows(e); flushRecs();
      if (wantFrames) putFrame();
      applyInputs(framesDone);
    }
  }
  const total = baseRow + nbuf;
  if (total * TPR !== bus.ticks - startTick) throw new Error('writer: ' + total + ' rows x ' + TPR + ' is not the ' + (bus.ticks - startTick) + ' ticks run');
  flushRows(nbuf); flushRecs();
  closeSync(fdRows); closeSync(fdIns); closeSync(fdInputs); if (wantFrames) closeSync(fdFrames);
  writeFile('.ramend', 'ramend', Buffer.from(m.memory.ram.subarray(0x4000, 0x10000)));
  if (v2) { const lg = Buffer.alloc(wlog.length * 12); wlog.forEach(([t, ad, kind], i) => { lg.writeUInt32LE(t, i * 12); lg.writeUInt32LE(ad, i * 12 + 4); lg.writeUInt32LE(kind, i * 12 + 8); }); writeFileSync(prefix + '.wlog', lg); }
  { const lg = Buffer.alloc(dmaLog.length * 8); dmaLog.forEach(([t, ad], i) => { lg.writeUInt32LE(t, i * 8); lg.writeUInt32LE(ad, i * 8 + 4); }); writeFileSync(prefix + '.dmalog', lg); }      // u32 tick, u32 address a byte (ticks as the rows' startTick)
  return { rows: total, records: totalRecs, seconds: (Date.now() - t0) / 1000, machine: m, stalls, stallRows, waitsUsed, visitsUsed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; args.splice(i, 1); return true; };
  const opt = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
  const stops = opt('--stops') ?? 'before', wantFrames = flag('--frames') === true, ticks = flag('--ticks') === true;
  const [scenario, frames, prefix] = args;
  if (!scenario || !(+frames > 0) || !prefix) { console.error('usage: node fpga/sim/trace/js-trace.mjs <scenario> <frames> <out-prefix> [--stops before|after] [--frames]'); process.exit(2); }
  const r = trace(scenario, +frames, prefix, { stops, frames: wantFrames, ticks });
  console.log('js-trace ' + scenario + ': ' + r.rows + ' rows, ' + r.records + ' records, ' + r.seconds.toFixed(1) + ' s, ' + Math.round(r.rows / r.seconds) + ' rows a second');
}

// The cache (F4 brief part 1, M3): the JS trace of a scenario is written once and reused while the writer's inputs are unchanged. Keyed by the
// hash of core/, the writer's files, the ROM images, the scenario name, the frame count and the options; the stamp is written last. The
// files live in out/fpga/machine/js-cache/. Returns the prefix to read (relative to the repository root).
const hashTree = (h, dir) => { for (const f of readdirSync(dir).sort()) { const p = dir + '/' + f; if (statSync(p).isDirectory()) hashTree(h, p); else { h.update(p); h.update(readFileSync(p)); } } };
export function writerHash() {
  const h = createHash('sha256');
  hashTree(h, ROOT + 'core');
  for (const f of ['fpga/sim/trace/js-trace.mjs', 'fpga/sim/trace/scenarios.mjs', 'fpga/sim/trace/format.mjs', 'fpga/sim/trace/shapes.mjs', 'tests/lib.mjs', 'tests/fpga-f8-fit.mjs', 'tests/fpga-f9-fit.mjs', 'fpga/sim/trace/scenarios-f9.mjs', 'fpga/sim/trace/scenarios-f10.mjs', 'fpga/sim/trace/scenarios-scld2.mjs', 'fpga/sim/trace/scenarios-cart.mjs', 'demos/cart-test.dck', 'fpga/sim/scld2/engine-seq.mjs', 'fpga/sim/scld2/c2-script.mjs', 'tests/rom-compare/keymap.mjs', 'demos/scld2-connect.tap', 'demos/scld2-colours.tap', 'demos/scld2-flip.tap', 'demos/scld2-modes.tap', 'roms/commands.bin', 'roms/ts2068-0.rom', 'roms/ts2068-1.rom', 'roms/leap-0.rom', 'roms/leap-1.rom']) { h.update(f); h.update(readFileSync(ROOT + f)); }
  const banks = 'roms/leapnext-banks.bin';      // gw-regs-ln's command banks (scenarios.mjs); not in git when absent
  h.update(banks); if (existsSync(ROOT + banks)) h.update(readFileSync(ROOT + banks));
  return h.digest('hex');
}
export const CACHE = ROOT + 'out/fpga/machine/js-cache/';
// Several test processes may ask for the same trace at once (a cold cache under tests/run.mjs --jobs): one writes it, under a lock file, and the others wait and then find the stamp.
function withLock(lock, fn) {
  let fd = -1; const t0 = Date.now();
  for (;;) {
    try { fd = openSync(lock, 'wx'); break; } catch (e) { if (e.code !== 'EEXIST') throw e; if (Date.now() - t0 > 900000) rmSync(lock, { force: true }); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); }
  }
  try { return fn(); } finally { closeSync(fd); rmSync(lock, { force: true }); }
}
export function traceCached(scenario, frames, opts = {}) {
  const key = scenario + '-' + frames + '-' + (opts.stops ?? 'before') + (opts.frames ? '-frames' : '') + (opts.ticks ? '-ticks' : '');
  const prefix = CACHE + key, stamp = prefix + '.stamp', want = writerHash();
  const stale = () => { try { return readFileSync(stamp, 'utf8') !== want; } catch { return true; } };
  let r = null;
  if (stale()) {
    mkdirSync(CACHE, { recursive: true });
    r = withLock(prefix + '.lock', () => {
      if (!stale()) return null;                       // another process wrote it while this one waited
      rmSync(stamp, { force: true });
      const w = trace(scenario, frames, prefix, opts);
      writeFileSync(stamp, want);
      return w;
    });
  }
  return { prefix, fresh: r !== null, ...(r ?? {}) };
}
