// The new-hardware registers and the Raspberry Pi part, against a pretend Pi, then the demo program, then the
// bridge in its pretend mode (needs python3).      node tests/pi.mjs
// Nothing here touches real pins.
import { createPretendPi } from '../core/pretend-pi.js';
import { USABLE_PINS, PI } from '../core/pi-part.js';
import { SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { PRESETS, makeConfig, configToText, configFromText, machineFor, presetFor, bootsStockRom } from '../core/config.js';
import { BENCHMARKS, runBenchmark } from '../core/benchmarks.js';
import { homeRom, exRom, tapCode, screenText, checker } from './lib.mjs';
import { startBridge } from './bridge-lib.mjs';
import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';

const { check, done } = checker();
const roms = { home: homeRom, ex: exRom };
const stock = PRESETS[0].slots, withPi = { ...stock, extras: 'pi' };
const fixed = () => createPretendPi({ clock: () => ({ hours: 13, minutes: 5, seconds: 59 }), temperature: () => 47.4 });

function rig(slots = withPi, host = fixed()) {
  const m = machineFor(slots, roms, { piHost: host });
  for (let i = 0; i < 200; i++) m.runFrame();
  const out = (port, value) => { const d = m.bus.devices.find((x) => x.name === 'hardware registers'); d.portWrite(port, value); };
  const dev = m.bus.devices.find((x) => x.name === 'hardware registers');
  return {
    m, host,
    set(r, v) { out(SELECT_PORT, r); out(DATA_PORT, v); },
    get(r) { out(SELECT_PORT, r); return dev.portRead(DATA_PORT); },
  };
}

// ---- registers ------------------------------------------------------------------------------------------
{
  const p = rig();
  check('signature, interface version and the Pi part bit', p.get(0) === 0x4C && p.get(1) === 1 && p.get(4) === 0x20);
  p.set(2, 0x35);
  check('the scratch register reads back, and inverted', p.get(2) === 0x35 && p.get(3) === 0xCA);
  p.set(0x07, 9); p.set(0x60, 9);
  check('unused registers read 0; memory slots read $FF', p.get(0x07) === 0 && p.get(0x60) === 0 && p.get(0x08) === 0 && p.get(0x10) === 0xFF && p.get(0x17) === 0xFF);
  check('status: answering, not real pins', p.get(PI.status) === 1 && p.get(PI.version) === 1);
}
{
  const p = rig(), pins = () => p.host.state;
  for (let n = 0; n < 4; n++) { p.set(PI.direction + n, 0xFF); p.set(PI.output + n, 0xFF); }
  check('with pins off, nothing is driven whatever the registers say', pins().out === 0 && pins().level === 0 && p.get(PI.input) === 0);
  p.set(PI.control, 1);
  check('turned on: GPIO 2-27 only', pins().out === USABLE_PINS && pins().level === USABLE_PINS, pins().out.toString(16));
  check('GPIO 0, 1 and 28-31 cannot be set', p.get(PI.direction) === 0xFC && p.get(PI.direction + 3) === 0x0F);
  p.set(PI.control, 0);
  check('turned off: released again', pins().out === 0);
  p.set(PI.control, 1);
  p.m.reset();
  check('Reset releases the pins and clears the registers', pins().out === 0 && p.get(PI.control) === 0 && p.get(PI.direction) === 0);
}
{
  const p = rig();
  p.set(PI.control, 1); p.set(PI.direction + 2, 0x01); p.set(PI.output + 2, 0x03); p.set(PI.pullUp + 3, 1);
  check('an output reads what it drives; an input does not drive', p.get(PI.input + 2) === 0x01 && p.host.state.level === (1 << 16));
  check('an input with a pull-up reads 1', p.get(PI.input + 3) === 1);
  p.host.drive(24, 0);
  check('and 0 when wired low', p.get(PI.input + 3) === 0);
  check('the clock is empty until latched', p.get(PI.hours) === 0);
  p.set(PI.latch, 0);
  check('latched clock and temperature', p.get(PI.hours) === 13 && p.get(PI.minutes) === 5 && p.get(PI.seconds) === 59 && p.get(PI.temperature) === 47);
}

// ---- the rest of the machine -------------------------------------------------------------------------------
check('the stock ROM still boots with the Pi fitted, at 1x and 8x', bootsStockRom(withPi, roms).boots && bootsStockRom({ ...withPi, speed: 8 }, roms).boots);
check('a preset leaves the extras alone', presetFor(withPi) === PRESETS[0]);
{
  const text = configToText(makeConfig('pi', withPi)), old = JSON.parse(text);
  check('extras are saved in the machine file', configFromText(text).config.slots.extras === 'pi');
  delete old.slots.extras;
  check('an older machine file means no extras', configFromText(JSON.stringify(old)).config?.slots.extras === 'none');
}
{
  const bench = BENCHMARKS.find((b) => b.id === 'register-writes');
  const a = runBenchmark(bench, stock, roms).seconds, b = runBenchmark(bench, withPi, roms).seconds;
  const c = runBenchmark(bench, { ...withPi, contention: 'none' }, roms).seconds;
  check('speed test: with the Pi fitted, register writes get no video delay', b === c && a > b, `${b.toFixed(4)} s, ${Math.round(20000 / b)} writes a second`);
}
{
  // A write with $40 on the high address byte, made while the picture is being drawn.
  const cost = (slots) => {
    const { m } = rig(slots), bus = m.bus, s = m.cpu.state;
    m.memory.ram.set([0xD3, 0x2F], 0x8000);                // out ($2F),a
    let total = 0;
    for (let i = 0; i < 6000; i++) {                       // more than a frame, so the picture is included
      Object.assign(s, { pc: 0x8000, a: 0x40, halted: 0, iff1: 0, iff2: 0 });
      const before = bus.ticks; m.stepInstruction(); total += (bus.ticks - before) / bus.clockDiv;
    }
    return total / 6000;
  };
  const fitted = cost(withPi), bare = cost(stock);
  check('fitted ports are never delayed (Successor timing); without them the stock rule applies', fitted === 11 && bare > 11, `${fitted} T against ${bare.toFixed(1)} T`);
}
{
  const { org, bytes } = tapCode(new URL('../demos/pi-pins.tap', import.meta.url));
  const start = (slots) => {
    const p = rig(slots), s = p.m.cpu.state;
    p.m.memory.ram.set(bytes, org);
    p.m.memory.ram.set([0x18, 0xFE], 0xFE00); p.m.memory.ram.set([0x00, 0xFE], 0xFDF0);
    Object.assign(s, { pc: org, sp: 0xFDF0, halted: 0, iff1: 1, iff2: 1 });
    return p;
  };
  const run = (p, n) => { for (let i = 0; i < n; i++) p.m.runFrame(); };
  const text = (p) => screenText(p.m).join(' | ');
  const count = (p) => (p.host.state.level >>> 16) & 0xFF;
  const p = start(withPi);
  run(p, 120);
  const first = count(p);
  run(p, 120);
  check('demo: counts on GPIO 16-23', first > 3 && count(p) > first && p.host.state.out === (0xFF << 16) >>> 0, `${first} then ${count(p)}`);
  check('demo: shows pretend pins, the clock and the temperature, and the one caption line', ['Pins 16-23 count. SPACE stops.', 'PRETEND PINS', '13:05:59', '047'].every((t) => text(p).includes(t)), text(p));
  p.host.drive(24, 0);
  run(p, 30);
  const held = count(p);
  run(p, 120);
  check('demo: waits while the button is held', count(p) === held);
  p.m.keyboard.matrix[7] &= ~1;                            // SPACE
  run(p, 60);
  check('demo: SPACE stops it and releases every pin', p.host.state.out === 0 && p.host.state.up === 0 && text(p).includes('PINS RELEASED'), text(p));
  const bare = start(stock);
  run(bare, 60);
  check('demo: on a stock machine it says so and stops', text(bare).includes('NO PI HARDWARE FITTED'), text(bare));
}
// ---- the bridge ---------------------------------------------------------------------------------------------
{
  const bridge = await startBridge(), origin = bridge.url.slice(0, -1);
  check('the bridge starts with pretend pins unless told otherwise', bridge.banner.includes('pins: pretend'), bridge.banner);
  // node:http, because fetch will not let a test forge the Host header.
  const call = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = request(origin + path, { method, headers }, (res) => {
      let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject); req.end(body);
  });
  const good = { Origin: origin, 'X-TS2068': '1', 'Content-Type': 'application/json' };
  const none = { out: 0, level: 0, up: 0, down: 0 }, state = { ...none, out: 1 << 16, level: 1 << 16, up: 1 << 24 };
  const sync = (headers, data = { client: 'test', changes: [], state }) => call('/pi/sync', { method: 'POST', headers, body: JSON.stringify(data) });
  const ok = await sync(good);
  check('the app can set pins and read them', ok.status === 200 && JSON.parse(ok.text).levels === ((1 << 16) | (1 << 24)), ok.text);
  const refused = [
    ['another site\'s page', { ...good, Origin: 'http://evil.example' }],
    ['no Origin', { 'X-TS2068': '1', 'Content-Type': 'application/json' }],
    ['a plain form post', { ...good, 'Content-Type': 'text/plain' }],
    ['no app header', { Origin: origin, 'Content-Type': 'application/json' }],
    ['another host name pointed here', { ...good, Host: 'evil.example', Origin: 'http://evil.example' }],
  ];
  for (const [label, headers] of refused) check(`refused: ${label}`, (await sync(headers)).status === 403);
  for (const [label, bad] of [['GPIO 0', 1], ['a pin past 27', 1 << 28], ['not a number', 'x'], ['a negative mask', -4]]) {
    check(`refused: ${label}`, (await sync(good, { client: 'test', changes: [], state: { ...none, out: bad } })).status === 400);
  }
  check('only the app\'s own files are served', (await call('/tools/pi-bridge.py')).status === 404 && (await call('/app/../CLAUDE.md')).status === 404
    && (await call('/app/%2e%2e/%2e%2e/etc/passwd')).status === 404 && (await call('/app/speed.html')).status === 200);
  { const info = JSON.parse((await call('/pi/info')).text); check('the info says where the Pi is: a host name and an address (empty with no network, never 127.x)', typeof info.hostname === 'string' && info.hostname.length > 0 && typeof info.address === 'string' && !info.address.startsWith('127.'), JSON.stringify([info.hostname, info.address])); }
  check('with no machine file there is none to fetch', (await call('/pi/machine')).status === 404 && JSON.parse((await call('/pi/info')).text).machine === false);
  bridge.stop();
}
{
  const lines = execFileSync('python3', ['-B', fileURLToPath(new URL('gpio-fake.py', import.meta.url))], { encoding: 'utf8' }).trim().split('\n');
  for (const line of lines) check(`real-pin code on stand-ins: ${line.slice(5)}`, line.startsWith('PASS '));
}
done();
