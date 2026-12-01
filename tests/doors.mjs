// The door part and the shared fixes of build step 1 (docs/MACHINE_PLAN.md, sections 2.3, 2.11, 3).
//   node tests/doors.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { createMachine } from '../core/machine.js';
import { createMapper, MEM, SYSTEM_BANK, BANK_SIZE } from '../core/mapper.js';
import { createHardwarePorts, SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { createDoors } from '../core/doors.js';
import { homeRom, exRom } from './lib.mjs';
import { machine, run, enter } from './commands-lib.mjs';

let failed = 0, total = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  ' + detail : ''}`); };
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const word = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
const out = (m, port, value) => m.bus.cpuBus.out(port, value);
const set = (m, r, v) => { out(m, SELECT_PORT, r); out(m, DATA_PORT, v); };
const get = (m, r) => { out(m, SELECT_PORT, r); return m.bus.cpuBus.in(DATA_PORT); };

// ---- IM 2 while a command bank is over slot 1 --------------------------------------------------------------------
// The vector is read from $20FF (I = $20, the bus reads $FF). Stock HOME has one word there, command bank 1 another.
for (const hidden of [false, true]) {
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
  const s = m.bus.cpu.state;
  m.memory.ram[0x8000] = 0x76;                                 // HALT
  s.pc = 0x8000; s.i = 0x20; s.im = 2; s.iff1 = s.iff2 = 1; s.halted = 0;
  if (hidden) m.added.memory.showCommand(1);
  const bank1 = rom.subarray(BANK_SIZE, 2 * BANK_SIZE);
  const before = m.added.doors.seen.vectors;
  const fromRom = word(homeRom, 0x20FF), fromBank = bank1[0xFF] | (bank1[0x100] << 8);
  let landed = null, bankThen = null;                          // the first instruction the interrupt runs
  m.bus.watchFetches([fromRom, fromBank], (addr) => { if (landed === null) { landed = addr; bankThen = m.bus.peek(0x2000); } });
  m.runFrame();
  if (hidden) {
    check('IM 2 with a command bank over slot 1: the vector comes from what slot 1 shows without it',
      fromRom !== fromBank && landed === fromRom && m.added.doors.seen.vectors === before + 2,
      `rom ${fromRom.toString(16)} bank ${fromBank.toString(16)} landed ${landed?.toString(16)}`);
    check('... and the command bank is back over slot 1 after the two reads', bankThen === bank1[0]);
  } else {
    check('the control: IM 2 with no bank reads the vector as before, the door part not involved', m.added.doors.seen.vectors === before);
  }
}

// ---- bank numbers ------------------------------------------------------------------------------------------------
{
  const mapper = createMapper({ banks: 16, systemBanks: 2, commandRom: rom });
  const m = createMachine({ homeRom, exRom, extra: [mapper, createHardwarePorts([mapper])] });
  const show = (slot, bank) => { set(m, MEM.high + slot, bank >> 8); set(m, MEM.slot + slot, bank & 0xFF); };
  show(5, 0xF1);
  check('bank $F1 no longer shows a command bank (they have their own switch)', m.bus.peek(0xA000) === 0xFF && m.bus.peek(0xA001) === 0xFF);
  show(5, 0xE6);
  check('bank $E6 (kept) reads $FF and is not video RAM', m.bus.peek(0xA000) === 0xFF && m.bus.map.watch[5] === null);
  show(5, SYSTEM_BANK + 1);
  m.bus.cpuBus.write(0xA000, 0x5A);
  show(5, SYSTEM_BANK);
  m.bus.cpuBus.write(0xA000, 0xA5);
  show(5, SYSTEM_BANK + 1);
  check('system RAM: banks $FF00 and $FF01 are separate RAM', m.bus.peek(0xA000) === 0x5A && mapper.system[0] === 0xA5 && mapper.system[BANK_SIZE] === 0x5A);
  show(5, SYSTEM_BANK + 2);
  check('system RAM beyond what is fitted reads $FF', m.bus.peek(0xA000) === 0xFF);
  show(5, 3);
  check('program RAM is not system RAM', m.bus.peek(0xA000) === 0 && mapper.ram[3 * BANK_SIZE] === 0);
  let refused = false;
  try { createMapper({ systemBanks: 17 }); } catch { refused = true; }
  check('at most 16 system RAM banks (128K)', refused);
}

// ---- the register map ---------------------------------------------------------------------------------------------
{
  const stray = { name: 'stray', bit: 0, registers: [0x40, 0x41], read: () => 0, write() {} };
  let message = '';
  try { createHardwarePorts([stray]); } catch (e) { message = e.message; }
  check('a part claiming registers outside its place in the map is refused', /outside its place/.test(message), message);
}

// ---- NEW resets every part, the register ports too ---------------------------------------------------------------
{
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
  set(m, 0x02, 0x77);                                         // scratch register
  out(m, SELECT_PORT, 0x45);
  const before = m.added.doors.seen.startups;
  enter(m, '{NEW}', 200);
  check('NEW: the start-up door acts once', m.added.doors.seen.startups === before + 1);
  check('NEW: the register ports part is reset too (chosen register, scratch)', m.bus.cpuBus.in(SELECT_PORT) === 0 && get(m, 0x02) === 0);
}

// ---- one rule for "HOME is there" ---------------------------------------------------------------------------------
{
  const m = machine(rom, { memory: 'plus-128k' });
  const { doors, memory } = m.added;
  const okBefore = doors.homeIn(0b11);
  memory.show(1, 4);
  const slot1 = doors.homeIn(0b11), chunk0Only = doors.homeIn(0b01);
  memory.show(1, 0xFF);
  memory.showCommand(0);
  const command = doors.homeIn(0b11);
  memory.showCommand(null);
  out(m, 0xF4, 0x01);
  const paged = doors.homeIn(0b01);
  out(m, 0xF4, 0x00);
  check('HOME is there: stock; not with a memory slot over chunk 1 (chunk 0 still is); not with a command bank; not with $F4 paging',
    okBefore && !slot1 && chunk0Only && !command && !paged);
}

// A machine with no new parts has no door part and pays nothing.
{
  const m = createMachine({ homeRom, exRom });
  check('a stock machine has no door part', !m.bus.devices.some((d) => d.name === 'doors'));
  void createDoors;
}

console.log(`\n${total} checks, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
