// Network E2 (fpga/REMAINING_PLAN.md part E), ours, MIT: the helper board's logic in C++ (fpga/pico/net_helper/), built for this PC, against the lab's own
// hosts (app/link-host.js, app/web-host.js). The link: both get the same questions, the same blocks and the same clock, with blocks lost, repeated, late and
// spoiled, and must send exactly the same bytes. The web: the address rules on many addresses, and a stream played to the helper. Nothing reaches a network.
//   node tests/fpga-net-helper.mjs [seeds]        exit 77: no g++
"use strict";
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createLinkHost, createNetHost, unpack, packet, TYPE } from '../app/link-host.js';
import { createWebHost, webUrl } from '../app/web-host.js';
import { createPretendHelper } from '../fpga/sim/store/net-helper.mjs';
import { OP, STATUS, HELLO_NEW, HELLO_RESET, question, answer, createDecoder, ASYNC, ANSWER_MOST } from '../fpga/sim/store/net-wire.mjs';
import { checker } from './lib.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), SRC = ROOT + 'fpga/pico/net_helper/', OUT = ROOT + 'out/fpga/net/';
const { check, done } = checker();
if (spawnSync('g++', ['--version']).status !== 0) { console.log('NOT RUN: g++ not found'); process.exit(77); }
mkdirSync(OUT, { recursive: true });
const sources = [...readdirSync(SRC).filter((f) => f.endsWith('.cpp')).map((f) => SRC + f), SRC + 'test/host_main.cpp'];
const built = spawnSync('g++', ['-std=c++17', '-O1', '-g', '-Wall', '-Wextra', '-Werror', '-fno-exceptions', '-fno-rtti', '-fsanitize=address,undefined', '-o', OUT + 'helper', ...sources], { encoding: 'utf8' });
if (built.status !== 0) { console.log('FAIL: the helper does not compile\n' + built.stderr); process.exit(1); }

const hex = (b) => Buffer.from(b).toString('hex');

// ---- a clock of our own for the lab's hosts ----------------------------------------------------------------------------
let clock = 0, timerSeq = 0;
const timers = new Map();
globalThis.setTimeout = (fn, ms = 0, ...args) => { const id = ++timerSeq; timers.set(id, { at: clock + ms, id, fn: () => fn(...args) }); return id; };
globalThis.clearTimeout = (id) => { timers.delete(id); };
const drain = async () => { for (let i = 0; i < 3; i++) await new Promise((resolve) => setImmediate(resolve)); };
async function advance(ms) {
  const end = clock + ms;
  for (;;) {
    const next = [...timers.values()].filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!next) break;
    timers.delete(next.id);
    clock = next.at;
    next.fn();
    await drain();
  }
  clock = end;
}

// ---- the helper in C++ -------------------------------------------------------------------------------------------------
function cpp(options = []) {
  const child = spawn(OUT + 'helper', options.map(String), { stdio: ['pipe', 'pipe', 'pipe'] });
  let errors = '', waiting = null, got = [];
  child.stderr.on('data', (d) => { errors += d; });
  createInterface({ input: child.stdout }).on('line', (line) => {
    if (line !== '.') { got.push(line); return; }
    const out = got;
    got = [];
    waiting(out);
  });
  child.on('exit', (code) => { if (code) { console.log('FAIL: the helper ended ' + code + '\n' + errors.slice(0, 3000)); process.exit(1); } });
  return {
    say: (line) => new Promise((resolve) => { waiting = resolve; child.stdin.write(line + '\n'); }),
    end: () => child.stdin.end(),
  };
}

// ---- the link, both helpers in step ------------------------------------------------------------------------------------
const T = { retry: 60, full: 20, list: 90, claim: 30 };
const ID = 0x5000;
const transport = (out) => { let deliver = () => {}; return { post: (p) => out.push(p.slice()), listen: (fn) => { deliver = fn; }, arrive: (p) => deliver(p) }; };

// One run: the lab's helper and the C++ one, and `peers` other machines (the lab's link hosts). fault(to, packet): the copies of a block that are sent.
async function session(peers, tally, fault, peerId = (i) => 0x100 + i) {
  timers.clear();
  const sent = [];
  const port = transport(sent);
  const link = createLinkHost({ transport: port, id: ID, retryMs: T.retry, fullMs: T.full, listMs: T.list, claimMs: T.claim, now: () => clock });
  const web = createWebHost({ fetch: async () => new Response('', { status: 404 }) });
  const host = createNetHost(web, link);
  const lab = createPretendHelper(host);
  const board = cpp([ID, T.retry, T.full, T.list, T.claim]);
  const others = Array.from({ length: peers }, (_, i) => {
    const out = [], p = transport(out);
    const h = createLinkHost({ transport: p, id: peerId(i), retryMs: T.retry, fullMs: T.full, listMs: T.list, claimMs: T.claim, now: () => clock });
    return { h, p, out, links: [h.link(1, false), h.link(0, false), h.link(1, true)] };
  });

  const s = { link, lab, others, port, differs: null, flying: [], lastBytes: null, answers: [] };
  const trace = [];
  let seq = 0;
  const expect = [];                               // what the lab's helper has sent since the last comparison
  const fly = (to, p) => { for (let n = fault(to, p); n > 0; n--) s.flying.push({ to, p }); };
  const compare = async (command, what) => {
    await drain();
    for (const p of sent.splice(0)) expect.push('p ' + hex(p));
    const got = await board.say(command);
    const want = expect.splice(0);
    trace.push(what ?? command);
    // The answers in order, and the blocks in order: which of the two comes first after one command does not matter.
    const sorted = (lines) => [...lines.filter((l) => l[0] === 'a'), ...lines.filter((l) => l[0] !== 'a')].join();
    if (!s.differs && sorted(want) !== sorted(got)) s.differs = `after ${trace.slice(-6).join(' | ')}\n  lab   ${want.join('\n        ')}\n  board ${got.join('\n        ')}`;
    tally.compared += want.length;
    for (const line of want) {
      const bytes = Uint8Array.from(Buffer.from(line.slice(2), 'hex'));
      if (line.startsWith('a ')) { s.answers.push({ op: bytes[2], status: bytes[5], data: [...bytes.subarray(7, -1)] }); continue; }
      const type = unpack(bytes)?.type;
      tally.types[type] = (tally.types[type] ?? 0) + 1;
      for (const o of others) fly(o, bytes);
    }
  };
  s.say = async (bytes, what) => {
    for (const b of bytes) { const reply = lab.byte(b, clock); if (reply) expect.push('a ' + hex(reply)); }
    await compare('q ' + hex(bytes), what);
  };
  s.ask = async (op, data) => {
    s.lastBytes = question(seq = (seq + 1) & 255, op, data);
    await s.say(s.lastBytes, `op ${op} [${data.slice(0, 4)}] ${data.length}`);
    return s.answers.at(-1);
  };
  s.onOff = async (on) => { host.setOn(on); await compare('on ' + (on ? 1 : 0)); };
  s.fromNowhere = async (p) => { port.arrive(p); await compare('p ' + hex(p), 'a block from nowhere'); };
  s.pass = async (ms, what) => { await advance(ms); await compare('t ' + ms, what); };
  // What the others have sent goes on its way; then up to `most` of what flies arrives, `at()` picking which.
  s.deliver = async (most = Infinity, at = () => 0) => {
    await drain();
    for (const o of others) for (const p of o.out.splice(0)) { fly('dut', p); others.forEach((x) => x !== o && fly(x, p)); }
    for (let n = most; n > 0 && s.flying.length && !s.differs; n--) {
      const { to, p } = s.flying.splice(at(), 1)[0];
      if (to !== 'dut') { to.p.arrive(p); await drain(); }
      else { port.arrive(p); await compare('p ' + hex(p), `block type ${p[3]}`); }
      for (const o of others) for (const q of o.out.splice(0)) { fly('dut', q); others.forEach((x) => x !== o && fly(x, q)); }
    }
  };
  s.run = async (ms) => { for (let t = 0; t < ms; t += 5) { await s.deliver(); await s.pass(5); } };
  s.end = () => { for (const o of others) o.h.close(); link.close(); board.end(); return s.differs; };
  await s.onOff(true);
  await s.ask(OP.hello, [1, HELLO_RESET]);
  return s;
}

async function fuzz(seed, steps, peers, tally) {
  let random = seed * 2654435761 % 4294967296 || 1;
  const rnd = (n) => { random ^= random << 13; random >>>= 0; random ^= random >>> 17; random ^= random << 5; random >>>= 0; return random % n; };
  const chance = (percent) => rnd(100) < percent;
  const s = await session(peers, tally, () => (chance(8) ? 0 : chance(8) ? 2 : 1), (i) => 0x100 + i * (chance(50) ? 1 : 0x10000));
  const { link, others, ask } = s;
  const bytesFor = () => {
    const n = [1, 2, 5, 40, 127, 128][rnd(6)];
    const out = Array.from({ length: n }, () => 32 + rnd(90));
    if (chance(45)) out[n - 1] = 13;
    return out;
  };
  for (let step = 0; step < steps && !s.differs; step++) {
    const h = rnd(4), pick = rnd(100), number = chance(12) ? 0 : 1 + rnd(peers + 1);
    if (pick < 9) await ask(OP.link, [h, number, chance(30) ? 1 : 0]);
    else if (pick < 24) { const data = bytesFor(); for (let i = chance(8) ? 40 : 1; i > 0; i--) await ask(OP.push, [h, ...data]); }
    else if (pick < 30) await ask(chance(65) ? OP.send : OP.finish, [h]);
    else if (pick < 36) await ask(OP.sent, [h]);
    else if (pick < 47) await ask(OP.receive, [h, 128]);
    else if (pick < 49) await ask(chance(50) ? OP.drop : OP.close, [h]);
    else if (pick < 50) await ask(OP.list, [h]);
    else if (pick < 51) await ask(OP.claim, [h, 1 + rnd(8)]);
    else if (pick < 53) await ask(OP.result, [h]);
    else if (pick < 54) await ask(OP.number, []);
    else if (pick < 55 && chance(25)) await ask(OP.hello, [1, chance(50) ? HELLO_NEW : HELLO_RESET]);
    else if (pick < 57 && s.lastBytes) await s.say(s.lastBytes, 'the last question again');
    else if (pick < 58 && s.lastBytes) { const bad = s.lastBytes.slice(); bad[rnd(bad.length)] ^= 1 << rnd(8); await s.say(bad, 'a spoiled question'); await s.pass(150, 'silence'); }
    else if (pick < 59 && chance(20)) { await s.onOff(false); await s.onOff(true); }
    else if (pick < 76) {                          // another machine does something
      const o = others[rnd(others.length)], k = rnd(3), l = o.links[k], what = rnd(12);
      if (what === 0) o.h.setOn(true);
      else if (what === 1 && chance(20)) o.h.setOn(false);
      else if (what === 2 && chance(30)) o.links[k] = o.h.link(chance(20) ? 0 : link.number() || 1, k === 2);
      else if (what < 6) { for (let i = chance(10) ? 1500 : 1 + rnd(30); i > 0; i--) o.h.push(l, 32 + rnd(90)); if (!l.file) o.h.push(l, 13); o.h.send(l); }
      else if (what === 6) o.h.finish(l);
      else if (what < 9) { l.number = chance(20) ? 0 : link.number() || 1; o.h.receive(l, 128); }
      else if (what === 9) o.h.drop(l);
      else if (what === 10 && chance(30)) o.h.claim(1 + rnd(8));
      else if (chance(15)) o.h.reset();
      await drain();
    } else if (pick < 77) {                        // a block from nowhere
      const p = packet({ type: 1 + rnd(11), flags: rnd(4), to: rnd(3) ? link.number() : rnd(70), from: rnd(70), id: rnd(5) ? 0x100 + rnd(3) : 0, target: chance(50) ? ID : 0,
        message: rnd(4), block: rnd(3), data: Uint8Array.from({ length: rnd(20) }, () => rnd(256)) });
      if (chance(20)) p[rnd(p.length)] ^= 1 << rnd(8);
      await s.fromNowhere(p);
    } else if (pick < 90) {
      const ms = chance(10) ? 400 + rnd(1200) : 1 + rnd(50);
      await s.pass(ms);
    }
    // Deliver some of what is on its way, not always in order.
    await s.deliver(rnd(8), () => (chance(10) ? rnd(s.flying.length) : 0));
  }
  return s.end();
}

// Cases that chance seldom reaches: each block of a long program twice and the first again at the end; a receiver with no room; five senders for four rooms;
// and a number that two machines claim.
async function directed(tally) {
  const out = [];
  const bytes = (n, k = 0) => Array.from({ length: n }, (_, i) => (i * 11 + 3 + k) & 255);
  const text = (n, c) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 13 : c));
  {
    const late = [];
    const s = await session(1, tally, (to, p) => { if (to === 'dut' && p[3] === 2) late.push(p); return to === 'dut' ? 2 : 1; });
    const o = s.others[0];
    o.h.setOn(true);
    await s.run(100);
    await s.ask(OP.link, [0, o.h.number(), 1]);
    const l = o.links[2];
    l.number = s.link.number();
    for (const b of bytes(5000)) o.h.push(l, b);
    o.h.send(l);
    await s.run(100);
    for (const p of [...late]) await s.fromNowhere(p);                      // every block once more, after the message is in
    const got = [];
    for (let a = await s.ask(OP.receive, [0, 128]); a.status === STATUS.ok && !s.differs; a = await s.ask(OP.receive, [0, 128])) got.push(...a.data);
    out.push(['a 5,000-byte program with every block twice and all again later arrives once', !s.differs && got.join() === bytes(5000).join() && s.link.held.every((h) => !h.program && !h.partial), got.length]);
    // Half a message, then a repeat of a middle block.
    late.length = 0;
    for (const b of bytes(3000, 1)) o.h.push(l, b);
    o.h.send(l);
    for (let i = 0; i < 4 && !s.differs; i++) await s.deliver(1);
    if (late.length) await s.fromNowhere(late.at(-1));
    await s.run(100);
    await s.ask(OP.receive, [0, 128]);
    out.push(['a repeated block in the middle of a message', !s.differs, s.end()]);
  }
  {
    const s = await session(1, tally, () => 1);
    const o = s.others[0];
    o.h.setOn(true);
    await s.run(100);
    await s.ask(OP.link, [1, o.h.number(), 0]);
    let waiting = false;
    for (let n = 0; n < 40 && !waiting && !s.differs; n++) {                // 120-byte lines until the other has no room
      await s.ask(OP.push, [1, ...text(120, 65)]);
      await s.ask(OP.send, [1]);
      await s.run(20);
      const a = await s.ask(OP.sent, [1]);
      waiting = a.status === STATUS.pending && a.data[0] === 1;
    }
    await s.run(T.full * 4);                                                // asked again every "full" time
    const theirs = o.links[0];
    theirs.number = s.link.number();
    for (let i = 0; i < 6; i++) { o.h.receive(theirs, 128); await s.run(T.full * 2); }
    const after = await s.ask(OP.sent, [1]);
    const theirLink = o.links[0];                                           // and the other way: the helper has no room
    for (let n = 0; n < 40; n++) { for (const b of text(120, 66)) o.h.push(theirLink, b); o.h.send(theirLink); await s.run(10); }
    for (let i = 0; i < 40 && !s.differs; i++) await s.ask(OP.receive, [1, 128]);
    await s.run(T.full * 4);
    out.push(['a receiver with no room is asked again until it reads, both ways', !s.differs && waiting && after.status === STATUS.ok, `${waiting} ${after.status} ${s.end()}`]);
  }
  {
    const s = await session(5, tally, () => 1);
    for (const o of s.others) { o.h.setOn(true); await s.run(80); }
    for (let k = 0; k < 5; k++) {                                            // a line to the machine and one to all from each
      const o = s.others[k];
      for (const l of [o.links[0], o.links[1]]) { l.number = l === o.links[0] ? s.link.number() : 0; for (const b of text(20 + k, 66 + k)) o.h.push(l, b); o.h.send(l); await s.run(30); }
    }
    for (let round = 0; round < 2; round++) {
      for (let n = 0; n <= 6; n++) {
        await s.ask(OP.link, [2, n, 0]);
        for (let i = 0; i < 3; i++) await s.ask(OP.receive, [2, 128]);
      }
      await s.run(1100);                                                      // nobody is "waited for" any more
    }
    await s.ask(OP.claim, [3, s.others[0].h.number()]);
    await s.run(100);
    await s.ask(OP.result, [3]);
    await s.ask(OP.list, [3]);
    await s.run(150);
    await s.ask(OP.result, [3]);
    out.push(['five senders, lines to all, a number that is taken, the list', !s.differs, s.end()]);
  }
  {
    const s = await session(2, tally, () => 1);                               // two who cannot hear each other take the same number
    let cut = true;
    const [a, b] = s.others;
    const arrive = a.p.arrive.bind(a.p);
    a.p.arrive = (p) => { if (!cut) arrive(p); };
    a.h.setOn(true);
    await s.pass(100);
    a.out.length = 0;
    s.flying.length = 0;
    cut = false;
    await s.run(50);
    b.h.setOn(true);
    await s.run(100);
    await s.ask(OP.list, [0]);
    await s.run(150);
    await s.ask(OP.result, [0]);
    out.push(['two machines that took one number', !s.differs, `${s.link.number()} ${s.end()}`]);
  }
  {
    const s = await session(1, tally, () => 1);                               // the switch off, and on again, with things on their way
    const o = s.others[0];
    o.h.setOn(true);
    await s.run(100);
    await s.ask(OP.link, [0, 9, 0]);                                          // nobody: the send stays on its way
    await s.ask(OP.push, [0, 65, 13]);
    await s.ask(OP.send, [0]);
    await s.ask(OP.link, [1, o.h.number(), 0]);
    await s.ask(OP.list, [2]);
    await s.ask(OP.claim, [3, 7]);
    await s.onOff(false);
    const all = async () => [await s.ask(OP.sent, [0]), await s.ask(OP.receive, [1, 128]), await s.ask(OP.result, [2]), await s.ask(OP.result, [3])].map((a) => a.status);
    const off = await all();
    await s.onOff(true);
    await s.run(400);
    const again = await all();
    const want = Array(4).fill(STATUS.error | 1).join();
    out.push(['the switch off with a send, a list and a claim on their way: each answers error 1, also once on again', !s.differs && off.join() === want && again.join() === want, `${off} ${again} ${s.end()}`]);
  }
  return out;
}

const seeds = Number(process.argv[2] ?? 24);
const tally = { compared: 0, types: {}, asked: {} };
let first = null, bad = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const d = await fuzz(seed, 700, 1 + (seed % 5), tally);
  if (d) { bad++; first ??= `seed ${seed}: ${d}`; }
}
check(`the link: ${seeds} runs, lost, repeated, late and spoiled blocks and questions: every byte sent is the lab's (${tally.compared} compared)`, bad === 0, `${bad} differ; ${first}`);
for (const [what, ok, detail] of await directed(tally)) check(what, ok, detail);
const sentOf = Object.entries(TYPE).filter(([, v]) => tally.types[v]).map(([k]) => k);
check('... and every kind of block was sent', sentOf.length === Object.keys(TYPE).length, JSON.stringify(tally.types));

// ---- the web: the address rules ----------------------------------------------------------------------------------------
const helper = cpp();
const urlOf = async (address) => (await helper.say('u ' + Buffer.from(address, 'latin1').toString('hex')))[0]?.slice(2) ?? null;
{
  const fixed = ['example.com/a.txt', 'Example.COM', 'a.example/x?q=1&r="2"#f g', 'a.example/a/./b/../c', 'a.example/..', 'a.example/%2e%2E/x', 'a.example//x', 'a.example/{}^`<>',
    'localhost/x', 'a.localhost', 'printer.local', 'nas.lan', 'x.home.arpa', 'fritz.box', 'a.fritz.box', 'box', 'intranet', '127.0.0.1', '127.1', '0x7f.1', '017700000001', '10.0.0.1',
    '192.168.1.1/', '172.16.0.1', '172.32.0.1', '100.64.0.1', '100.128.0.1', '169.254.1.1', '224.0.0.1', '8.8.8.8', '1.1', '134744072', '0xc0.0xa8.0.1', '1.2.3.4.5', '256.1.1.1',
    '1.2.3.09', 'a.b.0x', 'foo.123', 'a..example.com', '.example.com', 'example.com.', 'example.com:443', 'user@example.com', '[::1]', '%6c.example', 'a b.com', 'a\\b.com',
    'a<b.com', 'a|b.com', 'a^b.com', 'a_b.com', "a'b.com", 'a`b.com', '', '/x', '?x', 'com', '1.2.3.4294967296', '99999999999999999999.1.1.1'];
  const alphabet = ['a', 'b', 'f', 'l', 'x', '0', '1', '2', '5', '6', '7', '9', '.', '.', '.', '/', '/', '?', '#', '%', '2', 'e', 'E', '-', '_', ':', '@', '[', ']', '{', '}', '^', '|', '<', '>', '"', "'", '`', ' ', '\\', 'A', 'L', 'X', '!', '~', '&', '=', '+', ';', ',', '*', '$', '(', ')'];
  const stems = ['a.example', '127.0.0.1', '192.168.0', '10', '0x', 'local', '.lan', '.home.arpa', 'localhost', '/..', '/.', '%2e'];
  let random = 7;
  const rnd = (n) => { random = (random * 48271) % 2147483647; return random % n; };
  const made = Array.from({ length: 20000 }, () => Array.from({ length: 1 + rnd(6) }, () => (rnd(4) ? alphabet[rnd(alphabet.length)] : stems[rnd(stems.length)])).join(''));
  let wrong = 0, one = null, allowed = 0;
  for (const address of [...fixed, ...made]) {
    if (/xn--/i.test(address)) continue;
    const want = webUrl(address), got = await urlOf(address);
    if (want !== null) allowed++;
    if (want !== got) { wrong++; one ??= `${JSON.stringify(address)}: lab ${want}, board ${got}`; }
  }
  check(`the web's address rules as the lab's on ${fixed.length + made.length} addresses (${allowed} allowed)`, wrong === 0 && allowed > 1000, `${wrong} differ; ${one}`);
  const private4 = [];
  for (const a of ['10.1.2.3', '127.0.0.1', '192.168.1.1', '172.31.255.255', '8.8.8.8', '172.32.0.0', '100.64.0.0', '240.0.0.1']) {
    private4.push((await helper.say('i ' + a.split('.').reduce((n, p) => n * 256 + Number(p), 0)))[0].slice(2));
  }
  check('a looked-up address is judged the same way (the board must ask)', private4.join('') === '00001100', private4.join(''));
}
helper.end();

// ---- the web: one stream -----------------------------------------------------------------------------------------------
async function stream() {
  const h = cpp();
  let seq = 0;
  const decode = createDecoder(ASYNC, ANSWER_MOST);
  const ask = async (op, data = []) => {
    const out = await h.say('q ' + hex(question(seq = (seq + 1) & 255, op, data)));
    let got = null;
    for (const line of out.filter((l) => l.startsWith('a '))) for (const b of Buffer.from(line.slice(2), 'hex')) got = decode(b) ?? got;
    return { status: got.data[0], data: [...got.data.slice(2)], out: out.filter((l) => !l.startsWith('a ')) };
  };
  await h.say('on 1');
  await ask(OP.hello, [1, HELLO_RESET]);
  const open = async (address, hn = 0) => {
    const r = await ask(OP.web, [hn, ...Buffer.from(address)]);
    const f = r.out.find((l) => l.startsWith('f '));
    return f ? f.split(' ')[1] : null;
  };
  const feed = async (id, bytes) => Number((await h.say(`wd ${id} ${hex(bytes)}`)).find((l) => l.startsWith('w ')).slice(2));
  return { h, ask, open, feed };
}
const E = (n) => STATUS.error | n;
{
  const { h, ask, open, feed } = await stream();
  const id = await open('a.example/f');
  check('WEB starts a fetch of https://, and OPENED is pending until the answer', !!id && (await ask(OP.opened, [0])).status === STATUS.pending);
  await h.say(`ws ${id} 200`);
  check('... 200: open', (await ask(OP.opened, [0])).status === STATUS.ok);
  const body = Uint8Array.from({ length: 20000 }, (_, i) => (i * 7 + (i >> 8)) & 255), got = [];
  let at = 0, full = false, ended = false;
  while (!ended) {
    if (at < body.length) { const n = await feed(id, body.subarray(at, at + 700)); at += n; full ||= n < 700 && at < body.length; if (at >= body.length) await h.say(`we ${id}`); }
    if (at < body.length && !full) continue;
    const r = await ask(OP.read, [0, 128]);
    if (r.status === STATUS.end) ended = true;
    else if (r.status === STATUS.ok) got.push(...r.data);
    else if (r.status !== STATUS.pending) break;
  }
  check('a 20,000-byte file passes through a 4K buffer byte for byte, then the end', full && got.length === body.length && got.every((v, i) => v === body[i]), got.length);
  await ask(OP.close, [0]);
  for (const [code, want] of [[404, 2], [410, 2], [500, 5], [204, 5], [301, 5]]) {
    const n = await open('a.example/x', 1);
    await h.say(`ws ${n} ${code}`);
    check(`status ${code}: error ${want}`, (await ask(OP.opened, [1])).status === E(want));
  }
  check('a refused address: error 3, nothing fetched', (await open('192.168.0.1/x', 1)) === null && (await ask(OP.opened, [1])).status === E(3));
  const broken = await open('a.example/x', 2);
  await h.say(`ws ${broken} 200`); await feed(broken, Buffer.from('half')); await h.say(`wf ${broken}`);
  const first = await ask(OP.read, [2, 128]), second = await ask(OP.read, [2, 128]);
  check('a transfer that breaks: what came, then error 5', Buffer.from(first.data).toString() === 'half' && second.status === E(5), `${first.status} ${second.status}`);
  const big = await open('a.example/x', 3);
  await h.say(`ws ${big} 200`);
  let total = 0, last = null;
  const piece = new Uint8Array(2048).fill(65);
  while (total <= 1 << 20) {
    const n = await feed(big, piece);
    total += n;
    if (n === piece.length) continue;
    last = await ask(OP.read, [3, 128]);
    for (let i = 0; i < 20 && last.status === STATUS.ok; i++) last = await ask(OP.read, [3, 128]);
    if (last.status !== STATUS.ok && last.status !== STATUS.pending) break;
  }
  check('over 1 MB: error 4', last?.status === E(4) && total <= 1 << 20, `${total} ${last?.status}`);
  const quiet = await open('a.example/x', 1);
  await h.say('t 14999');
  const before = (await ask(OP.opened, [1])).status;
  const out = await h.say('t 1');
  check('15 s of silence: error 5, the fetch stopped', before === STATUS.pending && out.includes(`x ${quiet}`) && (await ask(OP.opened, [1])).status === E(5), out.join());
  const slow = await open('a.example/x', 1);
  await h.say(`ws ${slow} 200`);
  for (let i = 0; i < 6; i++) { await h.say('t 9999'); await feed(slow, Buffer.from('a')); }
  await h.say('t 100');
  const reads = [];
  for (let i = 0; i < 2; i++) reads.push((await ask(OP.read, [1, 128])).status);
  check('60 s in all: what came, then error 5', reads[0] === STATUS.ok && reads[1] === E(5), reads.join());
  const paused = await open('a.example/x', 1);
  await h.say(`ws ${paused} 200`); await feed(paused, piece); await feed(paused, piece);
  await h.say('t 100000');
  check('a program that reads nothing for long is not the network\'s fault', (await ask(OP.read, [1, 128])).status === STATUS.ok);
  const gone = await open('a.example/x', 2);
  const off = await h.say('on 0');
  check('the switch off: the fetch is stopped, error 1; a new one is error 1', off.includes(`x ${gone}`) && (await ask(OP.opened, [2])).status === E(1) && (await open('a.example/x', 2)) === null && (await ask(OP.opened, [2])).status === E(1));
  h.end();
}
done();
