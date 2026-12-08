// A pretend web for the network tests (core/net-part.js's host): no test reaches the real internet.
"use strict";
import { PENDING, NET_ERROR } from '../core/net-part.js';

export const bytesOf = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 0xFF);

// pages: address -> a text, bytes, or { error }. openDelay: how many asks before `opened` answers; readDelay: before each
// piece. piece: the most bytes of one read. stallAfter: after that many reads nothing more ever comes. log: what was asked for and what was closed.
export function createPretendWeb(pages = {}, { openDelay = 0, readDelay = 0, piece = 256, failRead = 0, stallAfter = Infinity } = {}) {
  const log = { asked: [], closed: 0, live: new Set() };
  let power = true, offs = 0;
  return {
    pages, log,
    setOn(value) { if (power && !value) offs++; power = !!value; },
    status: () => ({ on: power, offs }),
    web(address) {
      const request = { address, wait: openDelay, pause: readDelay, at: 0, reads: 0 };
      log.asked.push(address);
      log.live.add(request);
      return request;
    },
    opened(request) {
      if (request.wait > 0) { request.wait--; return PENDING; }
      const page = pages[request.address];
      if (page === undefined) return { error: NET_ERROR.notFound };
      if (page.error) return { error: page.error };
      request.bytes = typeof page === 'string' ? bytesOf(page) : page;
      return true;
    },
    read(request, n) {
      if (request.pause > 0) { request.pause--; return PENDING; }
      request.pause = readDelay;
      if (request.reads >= stallAfter) return PENDING;
      if (++request.reads >= failRead && failRead) return { error: NET_ERROR.failed };
      const bytes = request.bytes.slice(request.at, request.at + Math.min(n, piece));
      request.at += bytes.length;
      return bytes;
    },
    close(request) { if (log.live.delete(request)) log.closed++; },
  };
}

// A pretend network between link hosts (app/link-host.js's transport): blocks arrive on the next turn. lose(packet, from)
// says which are lost; sent keeps them all.
export function createPretendLan() {
  const ports = new Set();
  const lan = {
    lose: () => false,
    sent: [],
    transport() {
      let deliver = () => {};
      const port = {
        post(packet) {
          const copy = packet.slice();
          lan.sent.push(copy);
          for (const other of ports) if (other !== port && !lan.lose(copy, port)) setImmediate(() => other.arrive(copy.slice()));
        },
        listen(fn) { deliver = fn; },
        arrive(packet) { deliver(packet); },
        leave() { ports.delete(port); },
      };
      ports.add(port);
      return port;
    },
  };
  return lan;
}
