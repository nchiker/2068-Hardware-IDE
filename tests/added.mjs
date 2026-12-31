// Added memory and the SCLD 2: registers, banks, the new picture, the memory map, both demos on the stock ROM,
// and the speed tests.      node tests/added.mjs     (writes pictures to out/scld2-*.png)
import { SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { MEM, createMapper, ramBank, FIRST_BANKS, BANK_SIZE } from '../core/mapper.js';
import { createHardwarePorts, REG, MENU_KEYS, MENU_VERSION } from '../core/hwregs.js';
import { VID, screenCost, defaultColour, colourCube, chartColour } from '../core/scld2.js';
import { PRESETS, makeConfig, configToText, configFromText, machineFor, presetFor, bootsStockRom, memoryMap } from '../core/config.js';
import { BENCHMARKS, runBenchmark } from '../core/benchmarks.js';
import { FRAME_W, FRAME_H, SCREEN_X, SCREEN_Y } from '../core/raster.js';
import { cpuHz } from '../core/clock.js';
import { createMachine } from '../core/machine.js';
import { homeRom, exRom, tapCode, screenText, checker } from './lib.mjs';
import { writePng } from '../spike/png.mjs';

const { check, done } = checker();
const MENU = REG.menu;
const roms = { home: homeRom, ex: exRom };
const stock = PRESETS[0].slots;
const both = { ...stock, memory: 'plus-128k', video: 'scld2' };

function rig(slots = both) {
  const m = machineFor(slots, roms);
  for (let i = 0; i < 200; i++) m.runFrame();
  const dev = m.bus.devices.find((d) => d.name === 'hardware registers');
  const out = (port, value) => dev.portWrite(port, value, m.bus.ticks);
  return {
    m,
    set(r, v) { out(SELECT_PORT, r); out(DATA_PORT, v); },
    get(r) { out(SELECT_PORT, r); return dev.portRead(DATA_PORT, m.bus.ticks); },
    run(n) { for (let i = 0; i < n; i++) m.runFrame(); },
  };
}
const poke = (m, addr, value) => { m.bus.map.write[addr >>> 13][addr & 0x1FFF] = value; };
// The colour at picture pixel (x, y), 256 x 192, as [r, g, b].
const pixel = (m, x, y) => { const v = m.video.frame().rgba[(SCREEN_Y + y) * FRAME_W + SCREEN_X + x * 2]; return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255]; };
const same = (a, b) => a.join() === b.join();

// ---- fitted or not -------------------------------------------------------------------------------------------
{
  const p = rig();
  check('parts: memory and video; 16 banks for 128K; 6 video banks', p.get(4) === 0b11 && p.get(MEM.banks) === 16 && p.get(MEM.version) === 1 && p.get(VID.version) === 3 && p.get(VID.banks) === 6);
  check('at reset every slot is stock and the picture is stock', [0, 1, 2, 3, 4, 5, 6, 7].every((n) => p.get(MEM.slot + n) === 0xFF) && p.get(VID.mode) === 0);
  const video = rig({ ...stock, video: 'scld2' }), memory = rig({ ...stock, memory: 'plus-1792k' });
  check('SCLD 2 alone still has the slots, with no new RAM', video.get(4) === 0b11 && video.get(MEM.banks) === 0);
  check('1,792K is 224 banks, and no video part', memory.get(MEM.banks) === 224 && memory.get(4) === 1 && memory.get(VID.version) === 0);
}

// ---- back to the board's menu ($0A) -------------------------------------------------------------------------
{
  const p = rig(), pair = p.m.added.hwregs;
  const out = (port, v) => pair.portWrite(port, v, p.m.bus.ticks);
  const asked = (writes) => { p.set(MENU, 0); for (const [port, v] of writes) out(port, v); return pair.takeMenuAsked(); };
  const [a, b] = MENU_KEYS, D = DATA_PORT, S = SELECT_PORT;
  check('menu register reads its version', p.get(MENU) === MENU_VERSION);
  check('the two values in a row ask for the menu, once', asked([[D, a], [D, b]]) && !pair.takeMenuAsked());
  check('wrong order, one value, or another write between does nothing',
    !asked([[D, b], [D, a]]) && !asked([[D, b]]) && !asked([[D, a], [S, MENU], [D, b]]) && !asked([[D, a], [D, 0], [D, b]]));
  p.set(MENU, a); p.m.reset(); p.set(MENU, b);
  check('a reset between the two forgets the first', !pair.takeMenuAsked());
}

// ---- banks ----------------------------------------------------------------------------------------------------
{
  const p = rig(), m = p.m, ramAt = m.memory.ram[0xA000];
  p.set(MEM.slot + 5, 3); poke(m, 0xA000, 33);
  p.set(MEM.slot + 5, 4); poke(m, 0xA000, 44);
  p.set(MEM.slot + 5, 3);
  check('two banks hold different bytes', m.bus.peek(0xA000) === 33);
  p.set(MEM.slot + 6, 3);
  check('one bank can show in two slots', m.bus.peek(0xC000) === 33);
  p.set(MEM.protect, 1 << 5); poke(m, 0xA000, 99);
  check('write protect stops writes through that slot', m.bus.peek(0xA000) === 33);
  p.set(MEM.protect, 0); p.set(MEM.slot + 5, 16); poke(m, 0xA000, 7);
  check('a bank that is not there reads $FF and ignores writes', m.bus.peek(0xA000) === 0xFF);
  p.set(MEM.slot + 5, 0xFF);
  check('stock RAM was never touched', m.bus.peek(0xA000) === ramAt);
  p.set(MEM.slot + 5, 3);
  // OUT ($F4),A with bit 5: stock paging moves slot 5's chunk to the DOCK.
  Object.assign(m.cpu.state, { a: 0x20, pc: 0x8000, halted: 0, iff1: 0, iff2: 0 });
  m.memory.ram.set([0xD3, 0xF4], 0x8000); m.stepInstruction();
  check('new memory stays above stock paging', m.memory.f4 === 0x20 && m.bus.peek(0xA000) === 33, `$F4 = ${m.memory.f4}, read ${m.bus.peek(0xA000)}`);
  m.reset();
  check('Reset puts the slots back and keeps new RAM', p.get(MEM.slot + 5) === 0xFF && m.added.memory.ram[3 * 0x2000] === 33);
}

// ---- two-byte bank numbers -------------------------------------------------------------------------------------
{
  const banks = 600, mapper = createMapper({ banks });         // more than one byte can name
  const m = createMachine({ homeRom, exRom, extra: [mapper, createHardwarePorts([mapper])] });
  const dev = m.bus.devices.find((d) => d.name === 'hardware registers');
  const set = (r, v) => { dev.portWrite(SELECT_PORT, r, m.bus.ticks); dev.portWrite(DATA_PORT, v, m.bus.ticks); };
  const get = (r) => { dev.portWrite(SELECT_PORT, r, m.bus.ticks); return dev.portRead(DATA_PORT, m.bus.ticks); };
  const show = (slot, bank) => { set(MEM.high + slot, bank >> 8); set(MEM.slot + slot, bank & 0xFF); };
  check('how much is fitted is told in two bytes; the old register stops at 224', get(MEM.total) + 256 * get(MEM.totalHigh) === 600 && get(MEM.banks) === FIRST_BANKS);
  for (let n = 0; n < banks; n++) { show(5, ramBank(n)); poke(m, 0xA000, n & 0xFF); poke(m, 0xA001, n >> 8); }
  let right = 0;
  for (let n = 0; n < banks; n++) { show(5, ramBank(n)); if (m.bus.peek(0xA000) === (n & 0xFF) && m.bus.peek(0xA001) === n >> 8) right++; }
  check('600 banks each keep their own bytes', right === banks && mapper.ram.length === banks * BANK_SIZE, `${right}`);
  show(5, ramBank(300));
  check('the two registers read back what the slot shows', get(MEM.slot + 5) + 256 * get(MEM.high + 5) === ramBank(300) && ramBank(300) === 0x014C);
  set(MEM.high + 5, 2);
  check('a high byte alone changes nothing', m.bus.peek(0xA000) === (300 & 0xFF) && get(MEM.high + 5) === 1);
  set(MEM.slot + 5, 3); const used = get(MEM.slot + 5) + 256 * get(MEM.high + 5);
  set(MEM.slot + 5, 3);
  check('the high byte is used once: the next write of a low byte alone means high byte 0', used === 0x0203 && get(MEM.high + 5) === 0 && m.bus.peek(0xA000) === 3);
  set(MEM.high + 6, 1); set(MEM.slot + 5, 4);
  check('each slot has its own: a high byte waiting for slot 6 does not move slot 5', get(MEM.high + 5) === 0 && m.bus.peek(0xA000) === 4);
  set(MEM.high + 5, 1); set(MEM.slot + 5, 0xFF);
  check('low byte $FF is stock whatever the high byte', mapper.slots[5] === 0xFF && m.bus.map.fast[5] === 0);
  show(5, 0x01E0);
  check('with a high byte, $E0 is new RAM, not video RAM', m.bus.peek(0xA000) === ((FIRST_BANKS + 0xE0) & 0xFF));
  show(5, 0x0900);
  check('a bank that is not there reads $FF', m.bus.peek(0xA000) === 0xFF);
  set(MEM.high + 5, 1); m.reset(); set(MEM.slot + 5, 7);
  check('Reset forgets a waiting high byte', get(MEM.high + 5) === 0 && m.bus.peek(0xA000) === 7);
}

// ---- delays: the video chip leaves new memory alone ---------------------------------------------------------------
{
  const cost = (slot2) => {
    const p = rig(), m = p.m, s = m.cpu.state;
    if (slot2 !== null) p.set(MEM.slot + 2, slot2);
    m.memory.ram.set([0x3A, 0x00, 0x50], 0x8000);           // ld a,($5000)
    let total = 0;
    for (let i = 0; i < 6000; i++) { Object.assign(s, { pc: 0x8000, halted: 0, iff1: 0, iff2: 0 }); const t = m.bus.ticks; m.stepInstruction(); total += (m.bus.ticks - t) / m.bus.clockDiv; }
    return total / 6000;
  };
  const mapped = cost(0), plain = cost(null);
  check('a read from new memory at $5000 is never delayed; from stock RAM it is', mapped === 13 && plain > 13, `${mapped} T against ${plain.toFixed(2)} T`);
}

// ---- the SCLD 2 picture ----------------------------------------------------------------------------------------
{
  const p = rig(), m = p.m;
  p.set(MEM.slot + 5, 0xE0);
  poke(m, 0xA000, 0x2E); poke(m, 0xA000 + 128, 0x90);
  p.run(2);
  const before = pixel(m, 0, 0);
  p.set(VID.mode, 1); p.run(2);
  check('16 colours: high half of the byte is the left pixel', same(pixel(m, 0, 0), defaultColour(2)) && same(pixel(m, 1, 0), defaultColour(14)) && !same(before, defaultColour(2)));
  check('16 colours: a line is 128 bytes', same(pixel(m, 0, 1), defaultColour(9)));
  p.set(VID.mode, 2); p.run(2);
  check('256 colours: one byte a pixel, 256 bytes a line', same(pixel(m, 0, 0), defaultColour(0x2E)) && same(pixel(m, 128, 0), defaultColour(0x90)));
  p.set(VID.entry, 0x2E); p.set(VID.colour, 10); p.set(VID.colour, 20); p.set(VID.colour, 30); p.set(VID.colour, 40);
  p.run(2);
  check('a palette entry is red, green, blue, and then the next entry', same(pixel(m, 0, 0), [10, 20, 30]) && m.added.video.colour(0x2F)[0] === 40);
  p.set(VID.entry, 0x2E);
  check('and reads back the same way', [p.get(VID.colour), p.get(VID.colour), p.get(VID.colour), p.get(VID.colour)].join() === '10,20,30,40');
  const edge = m.video.frame().rgba[0];
  p.set(VID.mode, 0); p.run(2);
  check('mode 0 is the stock picture again, with the same border', same(pixel(m, 0, 0), before) && m.video.frame().rgba[0] === edge);
  p.set(VID.mode, 9);
  check('an unknown mode means stock', p.get(VID.mode) === 0);
  m.reset(); p.run(2);
  check('Reset restores the colours and keeps video RAM', same(m.added.video.colour(0x2E), defaultColour(0x2E)) && m.added.video.ram[0] === 0x2E);
}

// ---- the rest of the machine -------------------------------------------------------------------------------------
for (const [name, slots] of [['128K and SCLD 2', both], ['1,792K', { ...stock, memory: 'plus-1792k' }], ['SCLD 2 at 8x', { ...stock, video: 'scld2', speed: 8 }]]) {
  check(`the stock ROM boots with ${name}`, bootsStockRom(slots, roms).boots);
}
check('a preset leaves memory and video alone', presetFor(both) === PRESETS[0]);
{
  const back = configFromText(configToText(makeConfig('x', both))).config;
  check('memory and video are saved in the machine file', back.slots.memory === 'plus-128k' && back.slots.video === 'scld2');
  const p = rig();
  p.set(MEM.slot + 2, 5); p.set(MEM.slot + 5, 0xE1);
  const map = memoryMap(p.m);
  check('the memory map names the banks, with no delay and no stock screen there', map[2].kind === 'New RAM bank 5' && !map[2].delayed && map[2].note === '' && map[5].kind === 'Video RAM bank $E1' && map[3].delayed);
}
{
  const cost = screenCost(256, 192, 256, cpuHz(1)), big = screenCost(640, 480, 256, cpuHz(8));
  check('screen costs: 48K, 6 banks, built; 640x480 is 300K, not built', cost.bytes === 49152 && cost.banks === 6 && cost.mode === 2 && big.bytes === 307200 && big.mode === null);
}

// ---- the demos, on the stock ROM ------------------------------------------------------------------------------------
function demo(name, slots) {
  const { org, bytes } = tapCode(new URL(`${name === 'memory-banks' ? '' : '../demos/'}${name}.tap`, import.meta.url));
  const p = rig(slots), s = p.m.cpu.state;
  p.m.memory.ram.set(bytes, org);
  p.m.memory.ram.set([0x18, 0xFE], 0xFE00); p.m.memory.ram.set([0x00, 0xFE], 0xFDF0);
  Object.assign(s, { pc: org, sp: 0xFDF0, halted: 0, iff1: 1, iff2: 1 });
  return p;
}
const text = (p) => screenText(p.m).filter(Boolean).join(' | ');
for (const [memory, banks] of [['plus-128k', '016'], ['plus-1792k', '224']]) {
  const p = demo('memory-banks', { ...stock, memory });
  p.run(300);
  check(`memory demo: all ${Number(banks)} banks are good, and slot 5 is given back`, text(p).includes(`BANKS  ${banks}`) && text(p).includes(`GOOD   ${banks}`) && p.get(MEM.slot + 5) === 0xFF, text(p));
}
{
  const bare = demo('memory-banks', stock); bare.run(50);
  const noVideo = demo('scld2-colours', { ...stock, memory: 'plus-128k' }); noVideo.run(50);
  check('both demos say when the hardware is not there', text(bare).includes('NO ADDED MEMORY') && text(noVideo).includes('NO SCLD 2'), `${text(bare)} / ${text(noVideo)}`);
}
{
  const shot = (p, name) => {
    const rgba = p.m.video.frame().rgba, seen = new Map(), palette = [];
    const pixels = Array.from(rgba, (v) => { if (!seen.has(v)) { seen.set(v, palette.length); palette.push([v & 255, (v >>> 8) & 255, (v >>> 16) & 255]); } return seen.get(v); });
    writePng(new URL(`../out/${name}.png`, import.meta.url).pathname, { width: FRAME_W, height: FRAME_H, pixels, palette });
  };
  const p = demo('scld2-colours', { ...stock, video: 'scld2' });
  const press = (down) => { p.m.keyboard.matrix[7] = down ? 0x1E : 0x1F; };
  p.run(400);
  let wrong = 0;
  const seen = new Set();
  for (let y = 0; y < 192; y++) {
    for (let x = 0; x < 256; x++) {
      const shown = pixel(p.m, x, y);
      if ((y >= 8 && y < 184) && !same(shown, colourCube(chartColour(x, y)))) wrong++;      // rows 0 and 23 hold the words, in black bands
      seen.add(shown.join());
    }
  }
  check('video demo: the 256-colour chart (all but the top and bottom text rows) is drawn right, pixel by pixel', p.get(VID.mode) === 2 && wrong === 0, `${wrong} wrong`);
  check('video demo: 256 DIFFERENT colours are on the screen', seen.size === 256, `${seen.size}`);
  const edge = p.m.video.frame().rgba[0];
  const black = p.m.added.video.colour(0);
  check('and the border is this palette\'s entry 0, black (the demo sets the border to 0)', (edge & 255) === black[0] && ((edge >>> 8) & 255) === black[1] && ((edge >>> 16) & 255) === black[2] && black.join() === '0,0,0');
  shot(p, 'scld2-256');
  const wordsAt = (row, col, text) => { const { ram } = p.m.added.video; return [...text].every((ch, i) => { const rec = p.m.added.video.record(row * 32 + col + i); return rec.ink === 255 && rec.paper === 0; }); };
  check('video demo: the title and the caption are in black bands with white letters (cell records: ink 255, paper 0)', wordsAt(0, 0, '256 COLOURS AT ONCE: SCLD 2') && wordsAt(23, 0, 'Mode 2: one byte a dot. SPACE'));
  // Stage 2: the palette turns; the picture memory is not written again.
  press(true); p.run(5); press(false); p.run(20);
  const ramNow = () => Buffer.from(p.m.added.video.ram.subarray(0, 192 * 256)), frameNow = () => Uint32Array.from(p.m.video.frame().rgba);
  const r1 = ramNow(), f1 = frameNow(); p.run(30);
  const r2 = ramNow(), f2 = frameNow();
  check('video demo: stage 2: two frames 30 apart differ (the palette turns) while the picture memory is byte for byte the same', r1.equals(r2) && f1.some((c, i) => c !== f2[i]));
  shot(p, 'scld2-turn');
  press(true); p.run(5); press(false); p.run(300);
  const bars = Array.from({ length: 16 }, (_, c) => c).filter((c) => same(pixel(p.m, c * 16 + 8, 100), defaultColour(c)));
  check('video demo: then 16 bars in 16 colours', p.get(VID.mode) === 1 && bars.length === 16, `${bars.length} right`);
  shot(p, 'scld2-16');
  press(true); p.run(5); press(false); p.run(20);
  check('video demo: it leaves the palette as Reset would', Array.from({ length: 256 }, (_, n) => n).every((n) => same(p.m.added.video.colour(n), defaultColour(n))));
  check('video demo: then the stock picture, slot 5 given back', p.get(VID.mode) === 0 && p.get(MEM.slot + 5) === 0xFF && text(p).includes('DEMO DONE'), text(p));
}

// ---- speed tests --------------------------------------------------------------------------------------------------
{
  const time = (id, slots) => runBenchmark(BENCHMARKS.find((b) => b.id === id), slots, roms).seconds;
  const fill = time('video-fill', both), fill8 = time('video-fill', { ...both, speed: 8 }), switches = time('bank-switches', both);
  check('speed test: filling 48K of video RAM takes about the 0.29 s calculated', Math.abs(fill - 0.293) < 0.01, `${fill.toFixed(3)} s at 1x, ${fill8.toFixed(3)} s at 8x`);
  const follow = runBenchmark(BENCHMARKS.find((b) => b.id === 'screen-follow'), both, roms), plain = time('screen-follow', stock);
  check('speed test: following the stock screen costs the 2068 no time', Math.abs(follow.seconds - plain) / plain < 0.02, `${follow.seconds.toFixed(3)} s followed, ${plain.toFixed(3)} s without; the simulator ran at ${(follow.seconds / follow.hostSeconds).toFixed(1)}x real time`);
  check('speed test: bank switching runs', switches > 0.1 && switches < 0.5, `${switches.toFixed(3)} s for 20,000, ${Math.round(20000 / switches)} a second`);
}
done();
