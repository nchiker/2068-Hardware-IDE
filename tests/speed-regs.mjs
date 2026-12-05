// The speed registers $08 and $09 (docs/STEP_H_PLAN.md, H2).   node tests/speed-regs.mjs
import { createMachine } from '../core/machine.js';
import { createMapper } from '../core/mapper.js';
import { createHardwarePorts, SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { homeRom, exRom, checker } from './lib.mjs';

const { check, done } = checker();
function fitted(speed) {
  const mapper = createMapper({ banks: 1 }), ports = createHardwarePorts([mapper]);
  const m = createMachine({ homeRom, exRom, speed, contention: 'none', extra: [mapper, ports] });
  const set = (r, v) => { m.bus.cpuBus.out(SELECT_PORT, r); m.bus.cpuBus.out(DATA_PORT, v); };
  const get = (r) => { m.bus.cpuBus.out(SELECT_PORT, r); return m.bus.cpuBus.in(DATA_PORT); };
  return { m, ports, set, get };
}
const CODE = { 1: 0, 2: 1, 4: 2, 8: 3 };

for (const ceiling of [1, 2, 4, 8]) {
  const { m, ports, set, get } = fitted(ceiling);
  check(`ceiling ${ceiling}x: $09 reads ${CODE[ceiling]}, and $08 starts there`, get(0x09) === CODE[ceiling] && get(0x08) === CODE[ceiling]);
  for (const [want, code] of [[1, 0], [2, 1], [4, 2], [8, 3]]) {
    set(0x08, code);
    const expected = Math.min(want, ceiling);
    check(`  write ${code}: reads ${CODE[expected]}, the CPU's ticks per T is ${8 / expected}`, get(0x08) === CODE[expected] && m.bus.clockDiv === 8 / expected && get(0x09) === CODE[ceiling]);
  }
  set(0x08, 0);
  set(0x08, 200);
  check('  a value above 3 counts as the ceiling', get(0x08) === CODE[ceiling] && m.bus.clockDiv === 8 / ceiling);
  set(0x08, 0);
  ports.reset();
  check('  the start-up door (ports.reset, as NEW) puts $08 back to the ceiling', get(0x08) === CODE[ceiling]);
  set(0x08, 0);
  m.reset();
  check('  Reset does too', get(0x08) === CODE[ceiling] && m.bus.clockDiv === 8 / ceiling);
}
{
  const { m, set, get } = fitted(2);
  set(0x08, 0);
  m.setSpeed(8);
  check('the app changing the speed sets the ceiling and $08', get(0x09) === 3 && get(0x08) === 3 && m.bus.clockDiv === 1);
  m.setSpeed(2);
  check('and a lower one too', get(0x09) === 1 && get(0x08) === 1);
}
{
  const { m, set, get } = fitted(8);
  m.bus.setTapePlaying(true);
  check('while a tape plays $08 reads 0 and the CPU is at 1x', get(0x08) === 0 && m.bus.clockDiv === 8 && get(0x09) === 3);
  set(0x08, 2);
  check('a value written then does not act yet', get(0x08) === 0 && m.bus.clockDiv === 8);
  m.bus.setTapePlaying(false);
  check('it takes effect when the tape stops', get(0x08) === 2 && m.bus.clockDiv === 2);
}
{ // a program's own loop in RAM runs at the register's speed
  const timeOf = (code) => {
    const { m, set } = fitted(8);
    set(0x08, code);
    m.memory.ram.set([0x01, 0x00, 0x01, 0x0B, 0x78, 0xB1, 0x20, 0xFB, 0x18, 0xFE], 0x8000);   // LD BC,$100; DEC BC; LD A,B; OR C; JR NZ; JR $
    Object.assign(m.cpu.state, { pc: 0x8000, iff1: 0, iff2: 0 });
    const start = m.bus.ticks;
    while (m.cpu.state.pc !== 0x8008) m.stepInstruction();
    return m.bus.ticks - start;
  };
  const t = [0, 1, 2, 3].map(timeOf);
  check('a RAM loop takes 8, 4, 2, 1 ticks a T-state as the register says', t[0] === 8 * t[3] && t[1] === 4 * t[3] && t[2] === 2 * t[3], t.join(' '));
}
{ // no register part: the ceiling and the slow door still work
  const m = createMachine({ homeRom, exRom, speed: 4, contention: 'none' });
  check('a machine without the register ports runs at the ceiling', m.bus.clockDiv === 2 && m.bus.base === 4);
}
done();
