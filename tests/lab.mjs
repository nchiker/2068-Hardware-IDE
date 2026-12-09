// Release 0.2's rules without the page: machine files, presets, the boot check, the benchmarks and what a
// faster CPU may and may not change.      node tests/lab.mjs
import { PRESETS, SLOTS, makeConfig, stockConfig, configToText, configFromText, presetFor, bootsStockRom, memoryMap, machineFor, sha256 } from '../core/config.js';
import { BENCHMARKS, runBenchmark } from '../core/benchmarks.js';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { homeRom, exRom, checker } from './lib.mjs';
import { existsSync } from 'node:fs';
import { machineName, differences, DEMOS } from '../app/lab.js';

const { check, done } = checker();
const roms = { home: homeRom, ex: exRom };

// ---- machine files ------------------------------------------------------------------------------------
for (const preset of PRESETS) {
  const config = makeConfig(preset.name, preset.slots), back = configFromText(configToText(config));
  check(`machine file round trip: ${preset.name}`, back.error === null && JSON.stringify(back.config) === JSON.stringify(config) && presetFor(back.config.slots) === preset);
}
{
  const withRom = makeConfig('mine', PRESETS[0].slots, { home: { name: 'my.rom', sha256: await sha256(homeRom) }, exrom: null });
  check('a custom ROM is recorded by name and SHA-256', JSON.stringify(configFromText(configToText(withRom)).config) === JSON.stringify(withRom));
}
const broken = [['not JSON', '{'], ['another format', '{"format":"x"}'],
  ['a newer version', configToText({ ...stockConfig(), version: 2 })],
  ['an unsupported speed', configToText(makeConfig('x', { ...PRESETS[0].slots, speed: 3 }))],
  ['an unknown video chip', configToText(makeConfig('x', { ...PRESETS[0].slots, video: 'dream-chip' }))],
  ['a missing slot', configToText({ ...stockConfig(), slots: { speed: 1 } })]];
for (const [label, text] of broken) {
  const r = configFromText(text);
  check(`refused with a reason: ${label}`, r.config === null && typeof r.error === 'string' && r.error.length > 5, r.error ?? '');
}

// ---- the stock ROM boots in every preset and every combination -------------------------------------------
for (const preset of PRESETS) check(`stock ROM boots: ${preset.name}`, bootsStockRom(preset.slots, roms).boots);
{
  const failing = [];
  for (const speed of SLOTS.speed) for (const contention of SLOTS.contention) {
    if (!bootsStockRom({ ...PRESETS[0].slots, speed, contention }, roms).boots) failing.push(`${speed}x ${contention}`);
  }
  check('and with every speed and delay choice', failing.length === 0, failing.join(', '));
}
{
  // A ROM that does nothing. Asked after the good ROM, so a result remembered for that one must not be reused.
  const dead = bootsStockRom(PRESETS[0].slots, { home: new Uint8Array(16384), ex: exRom });
  check('the boot check says no, with a reason, for a ROM that does not start', dead.boots === false && dead.why.length > 5, dead.why);
}

// ---- benchmarks -----------------------------------------------------------------------------------------
const slots = (speed, contention = 'measured') => ({ ...PRESETS[0].slots, speed, contention });
const time = (id, s) => runBenchmark(BENCHMARKS.find((b) => b.id === id), s, roms).seconds;
const base = time('arithmetic', slots(1));
// 3 passes of 65,536 loops of 37 T (32 on each pass's last), plus the set-up, at 3.528 MHz.
const expected = (7 + 3 * (10 + 65535 * 37 + 32 + 4) + 2 * 12 + 7) / 3528000;
check('the arithmetic benchmark takes the time its instructions add up to', Math.abs(base - expected) < 1e-4, `${base.toFixed(5)} s, expected ${expected.toFixed(5)} s`);
for (const speed of [2, 4, 8]) {
  const t = time('arithmetic', slots(speed));
  check(`a ${speed}x CPU does it in 1/${speed} of the simulated time (within 1%)`, Math.abs(t * speed / base - 1) < 0.01, `${t.toFixed(5)} s`);
}
const slow = time('arithmetic-slow-ram', slots(1)), slowFree = time('arithmetic-slow-ram', slots(1, 'none'));
check('in screen RAM, video delays cost time; without them they cost none', slow > base * 1.1 && Math.abs(slowFree - base) < 1e-6,
  `upper RAM ${base.toFixed(3)} s, screen RAM ${slow.toFixed(3)} s, no delays ${slowFree.toFixed(3)} s`);
check('delays hold back a faster CPU: 4x gains less than 4x in screen RAM', slow / time('arithmetic-slow-ram', slots(4)) < 3.9);
const fill = time('fill', slots(1)), fillFree = time('fill', slots(1, 'none'));
check('the screen fill is slower with video delays', fill > fillFree * 1.05, `${fill.toFixed(3)} s against ${fillFree.toFixed(3)} s`);
check('a benchmark gives the same time twice', time('fill', slots(1)) === fill);

// ---- what a faster CPU must not change --------------------------------------------------------------------
function frameAndPitch(speed) {
  const m = machineFor(slots(speed, 'none'), roms);
  m.memory.ram.set([0xF3, 0x18, 0xFE], 0x8000); m.cpu.state.pc = 0x8000;
  for (const [r, v] of [[0, 100], [7, 0x3E], [8, 15]]) { m.sound.portWrite(0xF5, r, m.bus.ticks); m.sound.portWrite(0xF6, v, m.bus.ticks); }
  m.sound.listen(44100);
  const samples = [], t0 = m.bus.frameStart;
  for (let i = 0; i < 60; i++) { m.runFrame(); const o = m.sound.take(); samples.push(...o.a.subarray(0, o.n)); }
  const mean = samples.reduce((a, v) => a + v, 0) / samples.length;
  let rising = 0;
  for (let i = 1; i < samples.length; i++) if (samples[i - 1] < mean && samples[i] >= mean) rising++;
  return { frameTicks: (m.bus.frameStart - t0) / 60, hz: rising / (samples.length / 44100) };
}
const one = frameAndPitch(1);
for (const speed of [2, 4, 8]) {
  const f = frameAndPitch(speed);
  check(`at ${speed}x the frame length and sound pitch are unchanged`, f.frameTicks === TICKS_PER_FRAME && Math.abs(f.hz - one.hz) < 0.5, `${f.hz.toFixed(1)} Hz`);
}

// ---- memory map -----------------------------------------------------------------------------------------
{
  const m = machineFor(slots(1), roms);
  const map = memoryMap(m);
  check('memory map: ROM, then RAM; $4000-$7FFF delayed; the screen marked', map.map((c) => c.kind).join() === 'HOME ROM,HOME ROM,RAM,RAM,RAM,RAM,RAM,RAM'
    && map.map((c) => (c.delayed ? 1 : 0)).join('') === '00110000' && map[2].note === 'screen' && map[3].note === '');
  m.setContention('none'); m.video.portWrite(0xFF, 6, m.bus.ticks);
  const wide = memoryMap(m);
  check('memory map: follows the screen mode and the delay choice', wide[3].note === 'screen' && wide.every((c) => !c.delayed));
}

// ---- what the new panel says about a machine (app/lab.js, no page needed) ---------------------------------------
{
  const stock = PRESETS[0].slots;
  check('a stock machine differs from stock in nothing, and is named so', differences(stock, false).length === 0 && machineName(stock) === 'Stock TS2068');
  check('a preset is named by what it changes, not by a preset name', machineName(PRESETS[2].slots) === 'Classic ROM, 4×' && machineName(PRESETS[4].slots) === 'Classic ROM, no video delays');
  const all = { ...stock, rom: 'stock-commands', speed: 8, contention: 'fuse', memory: 'plus-1792k', video: 'scld2', extras: 'pi' };
  check('every difference is listed: ROM, processor, delays, memory, video, extras', differences(all, false).map(([n]) => n).join() === 'ROM,Processor,Video delays,Memory,Video,Extras', machineName(all));
  check('your own ROM file counts as a difference', differences(stock, true).some(([, v]) => v === 'your own file') && machineName(stock, true).startsWith('Your own ROM'));
  const names = DEMOS.map((d) => d.name);
  check('the demos have distinct names and every demo tape exists', new Set(names).size === names.length && DEMOS.every((d) => existsSync(new URL(`../demos/${d.file}.tap`, import.meta.url))), names.join(', '));
  const has = { ...stock, rom: 'stock-commands', memory: 'plus-512k' }, added = DEMOS.find((d) => d.id === 'memory'), show = DEMOS[0];
  check('each demo says what it fits, and a demo asks for only what is missing', DEMOS.every((d) => d.about.length > 15) && Object.entries(added.needs(has)).every(([k, v]) => has[k] === v) && added.needs(stock).memory === 'plus-128k');
  check('the Showcase is first, asks for 4x, and keeps a faster processor', show.id === 'showcase' && show.needs(stock).speed === 4 && show.needs({ ...stock, speed: 8 }).speed === 8);
}
done();
