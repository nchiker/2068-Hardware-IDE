// Network E3 (fpga/NET_WIRE.md), ours, MIT. The serial bench of ts_net (fpga/rtl/board/ts_net.v) under Verilator: (1) the same random register accesses on the RTL
// and on the model fpga/sim/store/net-hw.mjs must read the same, byte for byte, with the same causes; (2) the serial line both ways, bit by bit at 1 Mbaud;
// (3) the report snoop; (4) questions and answers with the pretend network the Pico runs (fpga/pico/net_helper/pretend.cpp): a line sent and answered, a web page.
// Exit 77 when Verilator is not found.      node tests/fpga-net-rtl.mjs
"use strict";
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createNetHw, NS } from '../fpga/sim/store/net-hw.mjs';
import { OP, ASYNC, question, createDecoder } from '../fpga/sim/store/net-wire.mjs';
import { checker } from './lib.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const { buildBoardBench } = await import('../fpga/sim/board/build.mjs');
const HELPER = 'fpga/pico/net_helper/';
const { exe } = await buildBoardBench({ name: 'net', top: 'net_top', prefix: 'Vnet', cpp: 'fpga/sim/board/net_bench.cpp',
  files: ['fpga/sim/board/net_top.v', 'fpga/rtl/board/ts_net.v', 'fpga/rtl/board/ts_uart_rx.v', HELPER + 'net_helper.cpp', HELPER + 'web_rules.cpp', HELPER + 'pretend.cpp'],
  extra: [ROOT + HELPER + 'net_helper.hpp', ROOT + HELPER + 'pretend.hpp'] }, { log: console.log });

const { check, done } = checker();
const benches = [];
function bench() {
  const p = spawn(exe, [], { stdio: ['pipe', 'pipe', 'inherit'] }), waiting = [];
  createInterface({ input: p.stdout }).on('line', (l) => { if (l.startsWith('= ')) waiting.shift()(l.slice(2)); });
  benches.push(p);
  const say = (line) => new Promise((resolve) => { waiting.push(resolve); p.stdin.write(line + '\n'); });
  const num = async (line) => Number(await say(line));
  return { say, num, r: (r) => num('r ' + r), w: (r, v) => num(`w ${r} ${v}`), vr: (port) => num('vr ' + port), vw: (port, v) => num(`vw ${port} ${v}`),
    tx: async () => (await say('tx')).trim().split(' ').filter(Boolean).map(Number) };
}

// ---- 1. as the model -------------------------------------------------------------------------------------------------
{
  let seed = 1;
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const b = bench(), buf = new Uint8Array(0x800), m = createNetHw({ buf, helper: { byte: () => null }, now: () => 0 });
  let bad = [], ops = 0, causesSeen = 0, used = false;
  const same = (what, rtl, model) => { if (rtl !== model && bad.length < 8) bad.push(`op ${ops} ${what}: rtl ${rtl}, model ${model}`); };
  const causes = async (what) => { const v = await b.vr(0xE7), want = m.in(0xE7); causesSeen |= want; same(what + ' causes', v, want); };
  const visit = async (port, v) => { await b.vw(port, v); m.out(port, v); };
  const setup = async () => {          // as the storage program leaves a handle
    const h = rnd(4);
    await visit(0xE9, h);
    const empty = rnd(8) === 0;        // a count of 256 has a low byte of 0
    await visit(0xEB, empty ? 0 : rnd(3) === 0 ? 250 + rnd(6) : 128 + rnd(128));
    await visit(0xED, [NS.read, NS.write, NS.read | NS.write | NS.link, NS.read | NS.link, NS.read | NS.err, 0][rnd(6)] | (empty ? NS.cnt8 : 0) | (rnd(8) === 0 ? NS.xorClr : 0));
  };
  for (ops = 0; ops < 4000 && bad.length < 8; ops++) {
    const k = rnd(100);
    if (k < 30) { const r = rnd(rnd(3) ? 10 : 16); const want = m.read(r); m.cause |= want.causes; same('read $D' + r.toString(16), await b.r(r), want.v); }
    else if (k < 45) { const want = m.read(7); m.cause |= want.causes; same('read $D7', await b.r(7), want.v); }
    else if (k < 62) { const v = rnd(8) === 0 ? 13 : rnd(256); m.cause |= m.write(7, v); await b.w(7, v); }
    else if (k < 72) { const r = [2, 4, 8, 9, 4, 4, 1, 12][rnd(8)], v = r === 4 ? (rnd(6) === 0 ? rnd(256) : rnd(4)) : rnd(256); m.cause |= m.write(r, v); await b.w(r, v); }
    else if (k < 78) await setup();
    else if (k < 82) await visit(0xE7, rnd(2));
    else if (k < 88) { await visit(0xF1, rnd(256)); await visit(0xF3, 4 + rnd(3)); for (let i = rnd(6); i >= 0; i--) await visit(0xEF, rnd(256)); }
    else if (k < 93) { await visit(0xF1, rnd(2) ? 0x40 + rnd(4) : rnd(256)); await visit(0xF3, 4 + rnd(3)); same('read $EF', await b.vr(0xEF), m.in(0xEF)); }
    else if (k < 95) await visit(0xF7, rnd(2) ? 0 : 120 + rnd(10));
    else if (k < 98) { const port = [0xE9, 0xEB, 0xED, 0xF1, 0xF3, 0xF7][rnd(6)]; same('read port ' + port.toString(16), await b.vr(port), m.in(port)); }
    else if (k < 99) { await causes('before reset'); await b.say(rnd(2) ? 'rst' : 'forget'); m.reset(); await visit(0xE9, 0); await visit(0xF1, 0); await visit(0xF3, 4); m.last = 0; m.reg = 0; used = false; for (const r of [2, 4]) { m.cause |= m.write(r, 1); await b.w(r, 1); } }
    else await setup();
    if (k < 72) { used = true; await causes('after'); await b.say('leave'); }
    if (ops % 500 === 499) for (let h = 0; h < 4; h++) { await visit(0xE9, h); for (const port of [0xEB, 0xED]) same(`handle ${h} port ${port}`, await b.vr(port), m.in(port)); }
  }
  check('4,000 random accesses: the RTL reads what the model reads, with the same causes', !bad.length && used, bad.join('; '));
  check('... and every cause but the report came up', (causesSeen & 63) === 63, causesSeen);
}

// ---- an older STORAGE.BIN (no NET): every visit only ends --------------------------------------------------------------
{
  const b = bench(), seen = [];
  const look = async () => { const v = [await b.r(1), await b.r(3)]; await b.say('leave'); return v.join(); };
  await b.say('idle 100');
  seen.push(await look());
  await b.w(4, 0); for (const c of [50, 0]) await b.w(7, c); await b.w(2, 3); await b.say('leave');
  seen.push(await look());
  await b.say('forget'); await b.say('idle 100');
  seen.push(await look());
  check('nothing serves the registers: status reads ERROR (not busy), code 1 (off), also after a command and NEW', seen.join(' ') === '2,1 2,1 2,1', seen.join(' '));
}

// ---- the trap --------------------------------------------------------------------------------------------------------
{
  const b = bench(), trap = () => b.num('trap');
  const idle = await trap();
  await b.r(0);
  const first = await trap();
  await b.say('leave');
  const left = await trap();
  await b.r(0);
  const second = await trap();
  await b.w(4, 0);
  const wrote = await trap();
  await b.say('leave');
  check('a visit for the first access after a reset, and for a cause; dropped when the visit ends, read or not', !idle && first && !left && !second && wrote && !(await trap()), [idle, first, left, second, wrote].join());
  check('$D0 is 1', (await b.r(0)) === 1);
  await b.say('conf 1 0');
  const unloaded = [await b.r(0), await b.r(7)];
  await b.w(4, 1);
  check('no storage program loaded: reads 0, never a visit', unloaded.join() === '0,0' && !(await trap()), unloaded.join());
  await b.say('conf 0 1');
  check('the gateway off (a stock ROM set): nothing here answers', (await b.r(0)) === -1 && !(await trap()));
}

// ---- 2. the serial line ----------------------------------------------------------------------------------------------
{
  const b = bench();
  const send = async (bytes) => { for (const v of bytes) { for (let i = 0; (await b.vr(0xE5)) & 2; i++) if (i > 200) throw new Error('still sending'); await b.vw(0xE3, v); } await b.say('idle 400'); };
  const receive = async (n) => { const got = []; while (got.length < n && ((await b.vr(0xE5)) & 1)) got.push(await b.vr(0xE3)); return got; };
  const out = Array.from({ length: 300 }, (_, i) => (i * 7 + 3) & 255);
  await send(out);
  check('300 bytes out at 1 Mbaud, every stop bit high', (await b.tx()).join() === out.join() && (await b.num('badstop')) === 0);
  for (const div of [28, 29, 27]) {
    const into = Array.from({ length: 147 }, (_, i) => (i * 11 + div) & 255);
    await b.say('div ' + div);
    for (const v of into) await b.say('rx ' + v);
    await b.say('idle 50000');
    const got = await receive(147);
    check(`147 bytes in, a bit of ${div} clocks: all kept while nothing reads, in order`, got.join() === into.join() && ((await b.vr(0xE5)) & 1) === 0, got.length);
  }
  await b.say('div 28');
  for (let i = 0; i < 300; i++) await b.say('rx ' + (i & 255));
  await b.say('idle 90000');
  const over = await receive(400);
  check('300 bytes in: 255 kept, the rest dropped', over.length === 255 && over.every((v, i) => v === i), over.length);
  await b.say('rx 5');
  await b.say('idle 600');
  await b.vw(0xE5, 0);
  check('a write of $E5 forgets what was received', ((await b.vr(0xE5)) & 1) === 0);
  check('a quiet line: no byte waits', ((await b.vr(0xE5)) & 3) === 0);
}

// ---- 3. the report ---------------------------------------------------------------------------------------------------
{
  const b = bench(), report = async (code, seen = 1) => { await b.say(`rpt ${code} ${seen}`); const c = await b.vr(0xE7); await b.say('leave'); return c & 64; };
  check('a report before the network was touched brings nothing', !(await report(5)) && !(await b.num('trap')));
  await b.r(0); await b.say('leave');
  const got = [await report(5), await report(0xFF), await report(8), await report(0), await report(8, 0)];
  check('a report brings a cause; "0 OK" and STOP do not; a jump straight to $0055 counts', got.join() === '64,0,0,64,64', got.join());
}

// ---- 4. with the pretend network of the Pico -------------------------------------------------------------------------
{
  const b = bench();
  await b.say('helper');
  await b.say('idle 2500000');       // machine 2 takes its number
  let seq = 0;
  const ask = async (op, data = []) => {
    await b.vw(0xE5, 0);
    for (const v of question(++seq, op, data)) { while ((await b.vr(0xE5)) & 2); await b.vw(0xE3, v); }
    const decode = createDecoder(ASYNC, 200);
    for (let n = 0; n < 3000; n++) {
      if (!((await b.vr(0xE5)) & 1)) { await b.say('idle 280'); continue; }
      const a = decode(await b.vr(0xE3));
      if (a) return { status: a.data[0], number: a.data[1], data: [...a.data.slice(2)] };
    }
    return { status: -1, data: [] };
  };
  const later = async (op, data) => { let r; for (let n = 0; n < 60; n++) { r = await ask(op, data); if (r.status !== 1) return r; await b.say('idle 100000'); } return r; };
  const hello = await ask(OP.hello, [1, 1]);
  check('HELLO is answered: wire 1, switch on, links machines', hello.status === 0 && hello.data.join() === '1,1,1', JSON.stringify(hello));
  await ask(OP.link, [0, 2, 0]);
  await ask(OP.push, [0, ...Buffer.from('HELLO\r')]);
  await ask(OP.send, [0]);
  const sent = await later(OP.sent, [0]);
  check('a line to machine 2 is delivered; this machine is 1', sent.status === 0 && sent.number === 1, JSON.stringify(sent));
  const back = await later(OP.receive, [0, 128]);
  check('machine 2 answers it', String.fromCharCode(...back.data) === '2 got: HELLO\r', JSON.stringify(back));
  await ask(OP.web, [1, ...Buffer.from('example.com/x')]);
  await b.say('idle 100000');
  const opened = await later(OP.opened, [1]), page = await ask(OP.read, [1, 128]);
  check('any web address gets the pretend page', opened.status === 0 && String.fromCharCode(...page.data).startsWith('Pretend web page from the Pico.\nYou asked for https://example.com/x'), JSON.stringify([opened, String.fromCharCode(...page.data)]));
}

// ---- 5. the boot program's two ports (the menu's HELLO): the gateway off and no storage program, as at boot ---------------------------
{
  const b = bench();
  await b.say('helper');
  await b.say('conf 0 0'); await b.say('boot 1');
  const others = [await b.vr(0xE7), await b.vr(0xED), await b.r(0)];
  check('at boot only $E3 and $E5 answer', others.join() === '-1,-1,-1' && (await b.vr(0xE5)) === 0, others.join());
  for (const v of [0x5A, 0, 1, 2, 0, 1, 1, 0xFB]) { while ((await b.vr(0xE5)) & 2); await b.vw(0xE3, v); }      // boot.asm's HELLOQ
  const got = [];
  for (let n = 0; n < 3000 && got.length < 11; n++) { if ((await b.vr(0xE5)) & 1) got.push(await b.vr(0xE3)); else await b.say('idle 280'); }
  check('boot.asm\'s HELLO is answered in 11 bytes: done, version 1, switch on', got.length === 11 && got.slice(0, 6).join() === '165,0,1,5,0,0' && got[7] === 1 && got[8] === 1 && (got.slice(1).reduce((s, v) => s + v, 0) & 255) === 0, got.join());
  check('... and it asks for no visit', !(await b.num('trap')));
  await b.say('boot 0'); await b.say('rst'); await b.say('conf 1 1');
  const first = [await b.num('trap'), await b.r(0), await b.num('trap')];
  check('after the hand-over the registers and their first visit are as before', first.join() === '0,1,1', first.join());
}

for (const p of benches) p.stdin.end();
done();
