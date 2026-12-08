// Step N5: the "Network" demo on two machines, loaded as the lab loads it (the two settle between them which sends), over a
// pretend network and a pretend web. Frames for looking at go to out/network-demo/.              node tests/network-demo.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machineFor } from '../core/config.js';
import { createWebHost } from '../app/web-host.js';
import { createLinkHost, createNetHost } from '../app/link-host.js';
import { createMemoryDisk } from '../core/storage-part.js';
import { createPretendLan } from './net-lib.mjs';
import { demoOf, slotsFor, tapeOf, save, rom, run, chord, text } from './demos-lib.mjs';
import { videoRom, type } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { checker, homeRom, exRom, screenText } from './lib.mjs';

const { check, done } = checker();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TIMES = { retryMs: 40, fullMs: 15, listMs: 40, claimMs: 15 };
const TEXT = readFileSync(new URL('../demos/network.txt', import.meta.url), 'utf8');
const flat = (m) => text(m).replace(/ \| /g, ' ').replace(/ +/g, ' ');

async function station(lan, web, { on = true, missing = false } = {}) {
  const demo = demoOf('network');
  const link = createLinkHost({ transport: lan.transport(), ...TIMES });
  const asked = [];
  const net = createNetHost(createWebHost({ fetch: async (url) => { asked.push(url); return new Response(TEXT, { status: missing ? 404 : 200 }); } }), link);
  const disk = createMemoryDisk();
  disk.put('NETWORK.TAP', tapeOf(demo.file));
  disk.put('NETDEMO.TAP', new TextEncoder().encode(`${web}\r`));
  const m = machineFor(slotsFor(demo), { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: disk, netHost: net });
  run(m, 200); chord(m, ENTER); run(m, 20);
  net.setOn(on);
  await sleep(100);
  type(m, '{LOAD} "c:network"');
  chord(m, ENTER);
  return { m, link, asked };
}
// Both go on until `ready` holds.
async function go(machines, ready, most = 3000) {
  for (let f = 0; f < most && !ready(); f++) { for (const s of machines) run(s.m, 1); await sleep(1); }
  return ready();
}

{
  const lan = createPretendLan();
  const one = await station(lan, 'lab.example/demos/network.txt');
  check('the first machine reads the web file and shows it', await go([one], () => /Machine tab/.test(flat(one.m))) && TEXT.trim().split('\n').every((l) => screenText(one.m).join('\n').includes(l))
    && one.asked[0] === 'https://lab.example/demos/network.txt', flat(one.m));
  check('... and says what to do', /This is machine 1\./.test(flat(one.m)) && /2nd machine/.test(flat(one.m)), flat(one.m));
  await go([one], () => false, 20);
  save(one.m, 'network-demo', '1-waiting');
  const two = await station(lan, '', { missing: true });
  const both = [one, two];
  check('the second machine finds the first', await go(both, () => /Machine 1 sends to me/.test(flat(two.m))), flat(two.m));
  check('the line arrives', await go(both, () => /Hello from machine 1\./.test(flat(two.m))), flat(two.m));
  save(two.m, 'network-demo', '2-line');
  await go(both, () => false, 200);
  check('... and is still there four seconds later, before the picture covers it', /Hello from machine 1\./.test(flat(two.m)), flat(two.m));
  save(one.m, 'network-demo', '1-sent');
  check('the picture arrives', await go(both, () => /It came over n: from 1\./.test(flat(two.m))), flat(two.m));
  check('... and is the first machine\'s', /A picture from machine 1/.test(flat(two.m)), flat(two.m));
  check('the answer comes back', await go(both, () => /n: works both ways\./.test(flat(one.m))) && /Machine 2 got it\. Thanks\./.test(flat(one.m)), flat(one.m));
  save(one.m, 'network-demo', '1-end');
  save(two.m, 'network-demo', '2-end');
  await go(both, () => /0 OK/.test(flat(one.m)) && /0 OK/.test(flat(two.m)), 200);
  check('both programs end 0 OK', /0 OK/.test(flat(one.m)) && /0 OK/.test(flat(two.m)), `${flat(one.m)} / ${flat(two.m)}`);
  // Again, typed as on the Pi: no reset, so what the first run left is still in both mailboxes. The other one starts first.
  const again = (s) => { chord(s.m, ENTER); run(s.m, 20); type(s.m, '{LOAD} "c:network"'); chord(s.m, ENTER); };
  again(two);
  await go([two], () => /Machine tab/.test(flat(two.m)));
  await go([two], () => false, 100);
  check('again, the second one started first: it waits', /Looking for/.test(flat(two.m)), flat(two.m));
  again(one);
  check('... and the same two do it all again', await go(both, () => /n: works both ways\./.test(flat(one.m)) && /It came over n: from 1\./.test(flat(two.m))), `${flat(one.m)} / ${flat(two.m)}`);
  one.link.close(); two.link.close();
}
{
  const one = await station(createPretendLan(), 'gone.example/nothing', { missing: true });
  check('the web does not answer: it says so and goes on', await go([one], () => /Looking for/.test(flat(one.m))) && /The web did not answer\./.test(flat(one.m)), flat(one.m));
  save(one.m, 'network-demo', '1-no-web');
  one.link.close();
}
{
  const one = await station(createPretendLan(), '', { on: false });
  check('network off: it asks about the network and ends', await go([one], () => /Then run the demo again/.test(flat(one.m))) && /Is the network on\?/.test(flat(one.m)), flat(one.m));
  save(one.m, 'network-demo', 'off');
}
done();
