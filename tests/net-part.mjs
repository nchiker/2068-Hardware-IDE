// Step N1: the network part (core/net-part.js, registers $D0-$DF) driven as a program drives it, with pretend hosts: slow,
// failing, given up, reset and NEW. The cases are net-part-cases.mjs's.                          node tests/net-part.mjs
"use strict";
import { createNetPart, NET, NET_COMMAND as C, NET_PART_BIT } from '../core/net-part.js';
import { createHardwarePorts } from '../core/hwregs.js';
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machineFor, PRESETS } from '../core/config.js';
import { enter, run, chord, videoRom } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { createPretendWeb, bytesOf } from './net-lib.mjs';
import { netCases, driver } from './net-part-cases.mjs';
import { checker, homeRom, exRom } from './lib.mjs';

const { check, done } = checker();

function rig(host) {
  const part = createNetPart(host);
  let now = 0;
  const get = (r) => part.read(r, now += 100), set = (r, v) => part.write(r, v, now += 100);
  return { part, ...driver(get, set), allClosed: () => part.handles.every((h) => h.state === 'closed') };
}

check('the registers are in the register map (part bit 8)', NET_PART_BIT === 8 && (() => { try { createHardwarePorts([createNetPart()]); return true; } catch { return false; } })());
netCases({ check, rig, PIECE: 256, LIVE_SWITCH: true });

{ // In a machine.
  const web = createPretendWeb({ 'a.example/f': 'abc' }, { openDelay: 2 });
  const rom = buildCommands(homeRom).rom;
  const m = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, netHost: web });
  run(m, 200); chord(m, ENTER); run(m, 20);
  const net = m.added.net;
  for (const b of bytesOf('a.example/f')) net.write(NET.data, b, m.bus.ticks);
  net.write(NET.data, 0, m.bus.ticks);
  net.write(NET.command, C.openWeb, m.bus.ticks);
  run(m, 5);
  check('in a machine the part is fitted with the command hardware, and a frame moves it on', net.handles[0].state === 'read' && web.log.live.size === 1);
  enter(m, '{NEW}', 100);
  check('NEW closes it', net.handles[0].state === 'closed' && web.log.live.size === 0);
  const bare = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom }, { commandRom: rom });
  check('a machine given no network host has the switch off', bare.added.net.host.status().on === false);
  check('... and one with no command hardware has no part', !machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom }).added?.net);
}
done();
