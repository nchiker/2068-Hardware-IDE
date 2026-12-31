// *exit (back to the board's menu), typed with real keys.   node tests/exit-cmd.mjs
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { REG, SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { homeRom, checker } from './lib.mjs';
import { machine, type, chord, run, text } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const line = (m, s, frames = 60) => { type(m, s); chord(m, ENTER); run(m, frames); return text(m); };

{
  const m = machine(built.rom), asked = () => m.added.hwregs.takeMenuAsked();
  line(m, '10 *exit');
  check('a program line with *exit is taken without leaving', !asked(), text(m));
  const bad = line(m, '*exit 1');
  check('*exit 1 is refused by the editor, and stays', !asked() && bad.includes('?'), bad);
}
{
  const m = machine(built.rom);
  line(m, '*exit');
  check('*exit typed by itself asks for the menu', m.added.hwregs.takeMenuAsked(), text(m));
}
{
  const m = machine(built.rom);
  line(m, '10 *exit');
  line(m, '{RUN}');
  check('*exit in a running program asks for the menu', m.added.hwregs.takeMenuAsked());
}
{ // a machine without the register: it reads 0
  const m = machine(built.rom), pair = m.added.hwregs, read = pair.portRead.bind(pair);
  let selected = 0;
  const write = pair.portWrite.bind(pair);
  pair.portWrite = (port, v, t) => { if ((port & 0xFF) === SELECT_PORT) selected = v; write(port, v, t); };
  pair.portRead = (port, t) => ((port & 0xFF) === DATA_PORT && selected === REG.menu ? 0 : read(port, t));
  const s = line(m, '*exit');
  check('without the register: J, and nothing is asked', s.includes('J Invalid') && !pair.takeMenuAsked(), s);
}
done();
