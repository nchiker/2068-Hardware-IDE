// Step N5's speed test: what the 2068 itself takes to send, receive and fetch, in frames (60 a second) at 1x, with a
// network and a web that answer at once. A real network adds its own time, which this does not measure; nor does it
// measure the Pi 400.                                                                           node tests/net-speed.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machineFor, PRESETS } from '../core/config.js';
import { createWebHost } from '../app/web-host.js';
import { createLinkHost, createNetHost } from '../app/link-host.js';
import { createMemoryDisk } from '../core/storage-part.js';
import { createPretendLan } from './net-lib.mjs';
import { run, chord, type, text, hold, release, videoRom } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { checker, homeRom, exRom } from './lib.mjs';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Everything the network has to do between two frames is done.
const settle = async () => { for (let i = 0; i < 400; i++) await new Promise((resolve) => setImmediate(resolve)); };
const web = new Uint8Array(100000).fill(65);

const lan = createPretendLan();
async function station() {
  const link = createLinkHost({ transport: lan.transport(), claimMs: 15, retryMs: 2000 });
  const net = createNetHost(createWebHost({ fetch: async () => new Response(web) }), link);
  const m = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: createMemoryDisk(), netHost: net });
  run(m, 200); chord(m, ENTER); run(m, 20);
  net.setOn(true);
  await sleep(60);
  return { m, link };
}
const one = await station(), two = await station();
const reported = (m) => /^[0-9A-Z] .*, \d+:\d+$/.test(text(m).split(' | ').at(-1));
// Frames from ENTER to the report.
async function time(m, line) {
  type(m, line);
  hold(m, ['ENTER']);                       // held here, so that the frames it takes are counted too
  let frames = 0;
  while (frames < 20000) {
    if (frames === 4) release(m);
    run(m, 1);
    frames++;
    await settle();
    if (frames > 4 && reported(m)) break;
  }
  return { frames, report: text(m).split(' | ').at(-1) };
}
async function row(what, m, line, bytes) {
  const { frames, report } = await time(m, line);
  check(`${what}: 0 OK`, /^0 OK/.test(report), report);
  console.log(`      ${what}: ${frames} frames, ${(frames / 60).toFixed(1)} s${bytes ? `, ${Math.round(bytes / (frames / 60) / 1000)} KB/s` : ''}`);
  return frames;
}
const screen = await row('SAVE "n:2" SCREEN$ (6,912 bytes)', one.m, '{SAVE} "n:2" {SCREEN$}', 6912);
await row('LOAD "n:1" SCREEN$', two.m, '{LOAD} "n:1" {SCREEN$}', 6912);
const pattern = (i) => (i * 23 + (i >> 8)) & 0xFF;
for (let i = 0; i < 24576; i++) one.m.bus.cpuBus.write(32768 + i, pattern(i));
const big = await row('SAVE "n:2" CODE 32768,24576 (24K)', one.m, '{SAVE} "n:2" {CODE} 32768,24576', 24576);
await time(two.m, '{CLEAR} 32767');
await row('LOAD "n:1" CODE 32768', two.m, '{LOAD} "n:1" {CODE} 32768', 24576);
check('... byte for byte', Array.from({ length: 24576 }, (_, i) => two.m.bus.peek(32768 + i) === pattern(i)).every(Boolean));
await time(one.m, '{OPEN #}4,"n:2"');
await row('100 lines of 20 letters sent', one.m, '{FOR} i=1 {TO} 100: {PRINT} #4;"abcdefghijklmnopqrst": {NEXT} i');
await time(two.m, '{OPEN #}4,"n:1"');
await row('... and read', two.m, '{FOR} i=1 {TO} 100: {INPUT} #4;{LINE} a$: {NEXT} i');
await row('MOVE a 100,000-byte web file TO "c:"', one.m, '{MOVE} "w:a.example/x" {TO} "c:x"', 100000);
check('a screen takes under a second and 24K under five at 1x', screen < 60 && big < 300, `${screen} ${big}`);
one.link.close(); two.link.close();
done();
