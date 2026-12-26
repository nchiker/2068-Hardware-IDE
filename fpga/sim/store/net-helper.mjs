// Ours (network E1), MIT. The pretend helper: the wire's questions answered by a "host" of core/net-part.js (the lab's web and link hosts, or a test's pretend
// ones). The real helper (fpga/pico/net_helper/, step E2) does the same in C++. A question repeated (same number, same bytes) is answered again, not done again.
"use strict";
import { PENDING, NET_ERROR, NET_HANDLES } from '../../../core/net-part.js';
import { OP, STATUS, HELLO_RESET, WIRE_VERSION, answer, createDecoder } from './net-wire.mjs';

export function createPretendHelper(host) {
  const decode = createDecoder();
  const handles = Array.from({ length: NET_HANDLES }, () => null);      // { kind: 'web' | 'link' | 'ask', it }
  let last = null;
  const log = { questions: [], dead: false, lose: () => false, change: (q, reply) => reply };   // dead: nothing is heard; lose(q): this answer is lost; change: what goes on the line instead

  function free(h) {
    const had = handles[h];
    handles[h] = null;
    if (had?.kind === 'web') host.close(had.it);
    if (had?.kind === 'link') host.drop(had.it);
  }
  const failure = (r) => ({ status: STATUS.error | (r?.error ?? NET_ERROR.failed) });
  const settledAs = (r) => (r === PENDING ? { status: STATUS.pending } : r === true ? { status: STATUS.ok } : failure(r));
  const bytes = (r) => (r === PENDING ? { status: STATUS.pending } : r === null || (r instanceof Uint8Array && !r.length) ? { status: STATUS.end }
    : r instanceof Uint8Array ? { status: STATUS.ok, data: [...r] } : failure(r));
  const notHere = { status: STATUS.error | NET_ERROR.failed };
  // Switched off now, or since this handle's link or question was made: what it waits for is gone and never ends.
  const offs = () => host.status().offs ?? 0;
  const stale = (at) => host.status().on !== true || at.offs !== offs();
  const gone = { status: STATUS.error | NET_ERROR.off };

  // One message at a time on a link: the machine drops the one on its way first.
  function message(h, how) {
    const at = handles[h];
    if (at?.kind !== 'link') return notHere;
    if (host.sent(at.it) === PENDING) return { status: STATUS.error | NET_ERROR.state };
    host[how](at.it);
    return { status: STATUS.ok };
  }
  const DO = {
    [OP.hello]: (d) => {
      for (let h = 0; h < NET_HANDLES; h++) free(h);
      if (d[1] === HELLO_RESET) host.reset?.();
      return { status: STATUS.ok, data: [WIRE_VERSION, host.status().on === true ? 1 : 0, host.link ? 1 : 0] };
    },
    [OP.web]: (d) => { free(d[0]); handles[d[0]] = { kind: 'web', it: host.web(String.fromCharCode(...d.subarray(1))) }; return { status: STATUS.ok }; },
    [OP.opened]: (d) => (handles[d[0]]?.kind === 'web' ? settledAs(host.opened(handles[d[0]].it)) : notHere),
    [OP.read]: (d) => (handles[d[0]]?.kind === 'web' ? bytes(host.read(handles[d[0]].it, d[1])) : notHere),
    [OP.close]: (d) => { free(d[0]); return { status: STATUS.ok }; },
    [OP.link]: (d) => {
      if (!host.link) return { status: STATUS.error | NET_ERROR.notBuilt };
      free(d[0]);
      handles[d[0]] = { kind: 'link', it: host.link(d[1], d[2] !== 0), offs: offs() };
      return { status: STATUS.ok };
    },
    [OP.push]: (d) => {
      const at = handles[d[0]];
      if (at?.kind !== 'link') return notHere;
      for (const b of d.subarray(1)) if (!host.push(at.it, b)) return { status: STATUS.error | NET_ERROR.tooBig };
      return { status: STATUS.ok };
    },
    [OP.send]: (d) => message(d[0], 'send'),
    [OP.finish]: (d) => message(d[0], 'finish'),
    [OP.sent]: (d) => {
      const at = handles[d[0]];
      if (at?.kind !== 'link') return notHere;
      if (stale(at)) return gone;
      const r = settledAs(host.sent(at.it));
      return r.status === STATUS.pending ? { ...r, data: [host.waiting(at.it) ? 1 : 0] } : r;
    },
    [OP.receive]: (d) => {
      const at = handles[d[0]];
      if (at?.kind !== 'link') return notHere;
      return stale(at) ? gone : bytes(host.receive(at.it, d[1]));
    },
    [OP.drop]: (d) => { if (handles[d[0]]?.kind === 'link') host.drop(handles[d[0]].it); return { status: STATUS.ok }; },
    [OP.list]: (d) => {
      if (!host.list) return { status: STATUS.error | NET_ERROR.notBuilt };
      free(d[0]);
      handles[d[0]] = { kind: 'ask', it: host.list(), offs: offs() };
      return { status: STATUS.ok };
    },
    [OP.claim]: (d) => {
      if (!host.claim) return { status: STATUS.error | NET_ERROR.notBuilt };
      free(d[0]);
      handles[d[0]] = { kind: 'ask', it: host.claim(d[1]), offs: offs() };
      return { status: STATUS.ok };
    },
    [OP.result]: (d) => {
      const at = handles[d[0]];
      if (at?.kind !== 'ask') return notHere;
      if (stale(at)) return gone;
      const r = at.it.result;
      return r instanceof Uint8Array ? { status: STATUS.ok, data: [...r] } : settledAs(r);
    },
    [OP.number]: () => ({ status: STATUS.ok }),
  };

  return {
    log, host, handles,
    idle: () => handles.every((h) => h === null),
    // One byte from the machine; what goes back (a whole answer), or null.
    byte(value, ms = 0) {
      if (log.dead) return null;
      const q = decode(value, ms);
      if (!q) return null;
      log.questions.push(q);
      const key = [q.seq, q.op, ...q.data].join();
      if (last?.key !== key || q.op === OP.hello) {
        const r = DO[q.op]?.(q.data) ?? { status: STATUS.error | NET_ERROR.failed };
        last = { key, reply: answer(q.seq, q.op, r.status, (host.status().on && host.number?.()) || 0, r.data ?? []) };
      }
      return log.lose(q) ? null : log.change(q, last.reply);
    },
  };
}
