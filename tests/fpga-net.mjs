// Network E1 (fpga/REMAINING_PLAN.md part E), ours, MIT: the real storage program built with -DNET on core/z80.js, against a model of ts_net's hardware
// (fpga/sim/store/net-hw.mjs) and the pretend helper, run through the lab's own cases (net-part-cases.mjs). Then the link between two machines: the same register
// script on the lab's part and on the Z80 program must see the same things. No FPGA, no board.                                     node tests/fpga-net.mjs
"use strict";
import { NET, NET_STATUS as S, NET_COMMAND as C, NET_ERROR as E, PENDING, createNetPart, createOffNet } from '../core/net-part.js';
import { createLinkHost } from '../app/link-host.js';
import { buildStore } from '../fpga/build/store.mjs';
import { createStoreBench } from '../fpga/sim/store/bench.mjs';
import { createPretendHelper } from '../fpga/sim/store/net-helper.mjs';
import { OP, answer } from '../fpga/sim/store/net-wire.mjs';
import { netCases, driver, textOf } from './net-part-cases.mjs';
import { createPretendWeb, createPretendLan, bytesOf } from './net-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const { bin } = buildStore({ name: 'NET', defines: ['NET'] });
let longest = 0, faults = 0;

function rig(host = createOffNet()) {
  const helper = createPretendHelper(host);
  const bench = createStoreBench({ prog: bin, helper });
  const get = (r) => { const v = bench.netio.read(r - 0xD0); longest = Math.max(longest, bench.maxVisitT); return v; };
  const set = (r, v) => { bench.netio.write(r - 0xD0, v); longest = Math.max(longest, bench.maxVisitT); faults += bench.net.faults; bench.net.faults = 0; };
  return { bench, helper, part: { reset: () => bench.netio.reset(), failed: () => bench.netio.report() }, ...driver(get, set), allClosed: () => helper.idle() && bench.net.handles.every((h) => !(h.state & 1)) };
}

netCases({ check, rig, PIECE: 128, LIVE_SWITCH: false });

{ // The switch off at the helper's side.
  const web = createPretendWeb({ 'a.example/f': 'x' });
  web.setOn(false);
  const r = rig(web);
  r.open('a.example/f');
  r.open('a.example/f');
  check('a helper whose switch is off: ON reads 0, an open is error 1', !(r.status() & S.on) && r.error() === E.off && web.log.asked.length === 0, r.error());
}
{ // No helper, a lost answer, a helper that goes.
  const web = createPretendWeb({ 'a.example/f': 'x'.repeat(600) });
  const none = rig(web);
  none.helper.log.dead = true;
  none.open('a.example/f');
  check('nothing answers: no helper, error 1, ON reads 0', none.error() === E.off && !(none.status() & S.on), none.error());
  const once = rig(web);
  let lost = 0;
  once.helper.log.lose = (q) => q.op === 4 && lost++ === 0;      // the first piece's answer
  once.open('a.example/f');
  const got = once.readAll();
  check('a lost answer is asked for again and nothing is read twice', lost >= 2 && got.length === 600 && !once.error(), `${lost} ${got.length} ${once.error()}`);
  const goes = rig(createPretendWeb({ 'a.example/f': 'x'.repeat(600) }));
  goes.open('a.example/f');
  goes.helper.log.dead = true;
  const before = goes.readAll();
  check('the helper goes while a file is read: what was here, then error 1', before.length === 128 && goes.error() === E.off, `${before.length} ${goes.error()}`);
}
{ // NEW: every handle closed at the next access, the mailbox kept.
  const web = createPretendWeb({ 'a.example/f': 'abc' });
  let resets = 0;
  const r = rig({ ...web, reset: () => resets++ });
  r.open('a.example/f', C.openWeb, 2);
  check('the first use since power-on does not reset the helper: mail may have come before it', resets === 0, resets);
  r.bench.netio.renew();
  r.set(NET.handle, 0);
  check('NEW closes every handle and does not reset the helper', r.allClosed() && web.log.live.size === 0 && resets === 0);
  r.bench.netio.reset();
  r.get(NET.handle);
  r.status();
  check('the reset button resets the helper at the next use', resets === 1, resets);
}

// ---- a spoiled or stale answer, a helper that is not ours -------------------------------------------------------------
const TEXT = 'abcdefghij'.repeat(30);
function once(change) {
  const r = rig(createPretendWeb({ 'a.example/f': TEXT }));
  let done_ = false;
  r.helper.log.change = (q, reply) => { if (done_ || q.op !== OP.read) return reply; done_ = true; return change(q, reply); };
  r.open('a.example/f');
  const got = textOf(r.readAll());
  return [got === TEXT && !r.error(), `${got.slice(0, 12)} ${got.length} ${r.error()}`];
}
check('an answer whose check byte is wrong is not taken: asked again', ...once((q, reply) => { const bad = reply.slice(); bad[7] ^= 1; return bad; }));
check('an answer with another number is passed over', ...once((q, reply) => [...answer((q.seq + 255) & 255, q.op, 0, 0, [90, 90, 90]), ...reply]));
{
  const r = rig(createPretendWeb({ 'a.example/f': 'x' }));
  r.helper.log.change = (q, reply) => (q.op === OP.hello ? answer(q.seq, q.op, 0, 0, [2, 1, 1]) : reply);
  r.open('a.example/f');
  check('a helper with another wire version is no helper', !(r.status() & S.on) && r.error() === E.off, r.error());
}
{
  const host = linkHost();
  const r = rig(host);
  r.helper.log.change = (q, reply) => (q.op === OP.result ? answer(q.seq, q.op, 0, 1, Array(140).fill(7)) : reply);
  r.set(NET.command, C.list);
  r.status();
  check('a list longer than the buffer: error 5', r.error() === E.failed, r.error());
}

// ---- what the link says when things go wrong, on the lab's part and the board's ----------------------------------------
// A link host that does what the test says: a send is pending until finishSend().
function linkHost({ most = Infinity, fails = 0, full = false } = {}) {
  let pending = false, pushed = 0;
  const start = () => { pending = true; };
  return { ...createPretendWeb(), link: () => ({}), push: () => pushed++ < most, send: start, finish: start,
    sent: () => (fails ? { error: fails } : pending ? PENDING : true), waiting: () => full, drop: () => { pending = false; }, receive: () => PENDING,
    number: () => 1, list: () => ({ result: Uint8Array.of(1) }), claim: () => ({ result: true }), owes: () => true, finishSend: () => { pending = false; } };
}
const labRig = (host) => {
  const part = createNetPart(host);
  let now = 0;
  return { part, ...driver((x) => part.read(x, now += 100), (x, v) => part.write(x, v, now += 100)) };
};
for (const [name, make] of [['lab', labRig], ['board', rig]]) {
  const type = (r, text) => { for (const c of bytesOf(text)) r.set(NET.data, c); };
  const opened = (options) => { const host = linkHost(options), r = make(host); r.open('2', C.openLink); return { host, r }; };
  {
    const { r } = opened({ full: true });
    type(r, 'x\r');
    r.status();
    check(`${name}: the other end full: WAITING`, !!(r.status() & S.waiting) && !!(r.status() & S.busy), r.status());
  }
  {
    const { r } = opened({ most: 100 });
    type(r, 'y'.repeat(130));
    r.status();
    check(`${name}: a message too big: error 4`, r.error() === E.tooBig, r.error());
  }
  {
    const { host, r } = opened();
    type(r, 'x\r');
    r.set(NET.command, C.close);
    r.status();
    const during = [r.status() & (S.busy | S.open), r.error()];
    host.finishSend();
    r.status();
    check(`${name}: CLOSE while a line is on its way: the line is dropped, then the close goes through`, during[0] === (S.busy | S.open) && during[1] === 0 && !(r.status() & S.open) && !r.error(), `${during} ${r.status()} ${r.error()}`);
    if (r.helper) { const ops = r.helper.log.questions.map((q) => q.op); check('board: ... with a DROP before the FINISH', ops.lastIndexOf(OP.drop) > ops.indexOf(OP.send) && ops.lastIndexOf(OP.drop) < ops.indexOf(OP.finish), ops.join()); }
  }
  {
    const { r } = opened({ fails: E.nobody });
    type(r, 'ab');
    r.set(NET.command, C.close);
    r.status();
    const first = [r.status() & S.open, r.error()];
    r.set(NET.command, C.close);
    r.status();
    check(`${name}: CLOSE that cannot deliver reports it and stays open; the next CLOSE closes`, first[0] !== 0 && first[1] === E.nobody && !(r.status() & S.open), `${first} ${r.status()} ${r.error()}`);
  }
}
for (const known of [false, true]) {
  const r = rig(linkHost());
  r.open('2', C.openLink);
  for (const c of bytesOf('ab')) r.set(NET.data, c);
  r.helper.log.dead = true;
  if (known) r.open('2', C.openLink, 1);       // the silence is found out before the CLOSE
  r.set(NET.handle, 0);
  r.set(NET.command, C.close);
  r.status();
  const first = [r.status() & S.open, r.error()];
  r.set(NET.command, C.close);
  r.status();
  check(`the helper gone (${known ? 'already known' : 'found by the CLOSE'}), a link: CLOSE reports error 1, the next one closes`, first[0] !== 0 && first[1] === E.off && !(r.status() & S.open), `${first} ${r.status()} ${r.error()}`);
}
{ // A report on a machine with no helper must not wait for one.
  const r = rig(linkHost());
  r.helper.log.dead = true;
  r.bench.netio.report();
  check('a report before any helper has answered asks nothing', r.bench.maxVisitT < 100000 && r.bench.net.txUntil === 0, `${r.bench.maxVisitT} ${r.bench.net.txUntil}`);
  r.status(); r.set(NET.handle, 0); r.set(NET.command, C.list);       // now it is found out that there is none
  const asked = r.bench.net.txUntil;
  r.bench.netio.report();
  check('... nor after a helper failed to answer', r.bench.net.txUntil === asked, `${asked} ${r.bench.net.txUntil}`);
}

// ---- the link: two machines, each the lab's part or the board's program, the same script --------------------------------
const settle = () => new Promise((resolve) => setTimeout(resolve, 2));
async function pair(kind) {
  const lan = createPretendLan(), made = [], seen = [];
  const make = (id) => {
    const host = createLinkHost({ transport: lan.transport(), id, retryMs: 15, fullMs: 8, listMs: 40, claimMs: 15 });
    const net = { ...createPretendWeb(), ...Object.fromEntries(['link', 'push', 'send', 'finish', 'owes', 'sent', 'waiting', 'drop', 'receive', 'number', 'list', 'claim'].map((n) => [n, host[n]])), reset: () => {} };
    let r;
    if (kind === 'lab') {
      const part = createNetPart(net);
      let now = 0;
      r = { part, ...driver((x) => part.read(x, now += 100), (x, v) => part.write(x, v, now += 100)) };
    } else r = rig(net);
    made.push(host);
    host.setOn(true);
    return Object.assign(r, { host });
  };
  const a = make(100);
  await new Promise((resolve) => setTimeout(resolve, 60));
  const b = make(200);
  await new Promise((resolve) => setTimeout(resolve, 60));
  const wait = async (r) => { for (let n = 0; r.status() & S.busy; n++) { if (n > 2000) throw new Error('stuck busy'); await settle(); } };
  const note = (what, v) => seen.push(`${what}: ${JSON.stringify(v)}`);
  const state = (what, r) => note(what, [r.status() & ~S.waiting, r.error()]);
  const open = (r, address, command = C.openLink, handle = 0) => r.open(address, command, handle);
  const line = async (r) => { const out = []; for (;;) { r.set(NET.command, C.receive); r.status(); await wait(r); if (r.error() || r.status() & S.end) return [textOf(out), r.status() & S.end, r.error()]; const n = r.avail(); for (let i = 0; i < n; i++) out.push(r.get(NET.data)); if (out.at(-1) === 13) return textOf(out); } };
  const print = async (r, text) => { for (const c of bytesOf(text)) r.set(NET.data, c); await wait(r); };
  try {
    a.status(); b.status();                  // (the board: the helper is greeted at the first access)
    b.set(NET.handle, 0); a.set(NET.handle, 0);
    note('numbers', [a.host.number(), b.host.number()]);
    a.get(NET.number);
    note('$D8', [a.get(NET.number), b.get(NET.number), b.get(NET.number)].slice(2));
    open(a, '2'); open(b, '1');
    state('a open', a); state('b open', b);
    await print(a, 'half a li');              // BASIC reports an error: the line is not sent
    a.part.failed(); a.status();
    state('after a report', a);
    await print(a, 'hello\r'); state('a sent', a);
    note('b line', await line(b));
    note('xor', [a.get(NET.xor), b.get(NET.xor)]);
    const long = 'x'.repeat(700) + '\r';
    await print(a, long);
    note('b long', (await line(b)) === long);
    // a line written after ENTER with no look between
    for (const c of bytesOf('one\r')) a.set(NET.data, c);
    await new Promise((resolve) => setTimeout(resolve, 60));
    await print(a, 'two\r');
    note('b one', await line(b)); note('b two', await line(b));
    // an answer on the same stream, with what has come not yet all read
    await print(a, 'ab\r');
    b.set(NET.command, C.receive); b.status(); await wait(b);
    note('b first', textOf([b.get(NET.data)]));
    await print(b, 'back\r'); state('b answered', b);
    note('a gets', await line(a));
    // nothing there: what INKEY$ # does
    a.set(NET.command, C.receive);
    note('a none', [a.status() & S.busy, a.avail()]);
    a.set(NET.data, 65); state('a writes while waiting', a);
    a.set(NET.command, C.drop); state('a dropped', a);
    await print(a, 'last');
    a.set(NET.command, C.close); a.status(); await wait(a); state('a closed', a);
    note('b last', await line(b)); note('b end', await line(b));
    b.set(NET.command, C.close); b.status(); await wait(b); state('b closed', b);
    // nobody, refused, a number
    open(a, '7'); await print(a, 'hi\r'); state('nobody', a);
    a.set(NET.command, C.close); a.status(); await wait(a); state('nobody close', a);
    a.set(NET.command, C.close); a.status(); await wait(a); state('nobody close again', a);
    for (const bad of ['65', '1x', '', '123']) { open(a, bad); state(`refused "${bad}"`, a); }
    open(a, '0', C.openFileLink); state('a program to all', a);
    a.set(NET.command, C.list); a.status(); await wait(a);
    const n = a.avail(); note('list', Array.from({ length: n }, () => a.get(NET.data))); state('list end', a);
    a.set(NET.command, C.close);
    a.set(NET.number, 9); a.status(); await wait(a); state('claim 9', a); a.status(); note('number', [a.host.number(), a.get(NET.number)].slice(0, 1));
    a.set(NET.number, 2); a.status(); await wait(a); state('claim taken', a);
    a.set(NET.number, 65); state('claim 65', a);
    a.set(NET.command, C.abort);
    // a program of 3,000 bytes
    const prog = Uint8Array.from({ length: 3000 }, (_, i) => (i * 11 + 3) & 255);
    open(a, '2', C.openFileLink); open(b, '9', C.openFileLink);
    for (const c of prog) a.set(NET.data, c);
    state('a written', a);
    a.set(NET.command, C.send); a.status(); await wait(a); state('a sent program', a);
    b.set(NET.command, C.receive); b.status(); await wait(b);
    const got = [];
    while (!b.error() && !(b.status() & S.end)) { await wait(b); const m = b.avail(); for (let i = 0; i < m; i++) got.push(b.get(NET.data)); b.status(); }
    note('program', [got.length, got.every((v, i) => v === prog[i]), b.get(NET.xor) === a.get(NET.xor)]);
  } finally { for (const h of made) h.close(); }
  return seen;
}
const lab = await pair('lab'), board = await pair('board');
check('the link script on the lab\'s part gets through', lab.length > 30 && lab.some((l) => l === 'program: [3000,true,true]'), lab.join('\n'));
for (let i = 0; i < Math.max(lab.length, board.length); i++) check(`as the lab: ${lab[i]}`, lab[i] === board[i], `board ${board[i]}`);
check('the program never wrote a byte while the line was still sending', faults === 0, faults);
console.log(`longest visit ${longest} T (the longest is a helper that never answers)`);
done();
