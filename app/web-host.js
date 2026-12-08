// The network part's host in the page (core/net-part.js): the web, by the browser's fetch (docs/NETWORK.md,
// docs/NETWORK_PLAN.md sections 3 and 4). No DOM, so it runs in Node with a pretend fetch.
// The switch starts off and only the page sets it (setOn). The whole file is fetched before `opened` answers, so a
// fetch that fails half way leaves a program nothing, not a part of a file. Time limits are real time.
// A page cannot see what a name resolves to: a public-looking name that points at a home device IS sent the request,
// though the answer may be hidden. Weaker than what the Pi's bridge does (tools/pi_net.py), whose fetch the page uses
// when it is served by the bridge.
"use strict";

import { PENDING, NET_ERROR } from '../core/net-part.js';

export const MOST_BYTES = 1 << 20, SILENCE_MS = 15000, TOTAL_MS = 60000;

// Address ranges that are not the public internet: [first number of the range, bits that must match].
const NOT_PUBLIC = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 3],                                             // multicast and everything above it
];
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const number = (dotted) => dotted.split('.').reduce((n, part) => n * 256 + Number(part), 0);
const isPublic = (dotted) => NOT_PUBLIC.every(([first, bits]) => Math.floor(number(dotted) / 2 ** (32 - bits)) !== Math.floor(number(first) / 2 ** (32 - bits)));
// Names that mean this computer or the home network.
const HOME_NAME = /(^|\.)(localhost|local|lan|home\.arpa|localdomain|internal|home|intranet|corp|private|fritz\.box)$/;

// What a program wrote after "w:" -> the https address to ask for, or null: refused.
export function webUrl(address) {
  // Printable ASCII only: no space, no control byte, and not the 2068's pound sign (96) or copyright sign (127).
  if (!/^[!-_a-~]+$/.test(address) || address.includes('\\')) return null;
  // As typed: no port, no user@, no IPv6 literal, no %-written name, no dot at the end (the parser would hide some of these).
  const typed = address.split(/[/?#]/, 1)[0];
  if (typed === '' || /[@:%[\]]/.test(typed) || typed.endsWith('.')) return null;
  let url;
  try { url = new URL(`https://${address}`); } catch { return null; }
  // And after parsing ("127.1" is "127.0.0.1").
  const host = url.hostname;
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return null;
  if (host.startsWith('[') || host.endsWith('.') || !host.includes('.') || HOME_NAME.test(host)) return null;
  if (IPV4.test(host) && !isPublic(host)) return null;
  return url.href;
}

// available false: there is no web here whatever the switch says.
export function createWebHost({ fetch = (...args) => globalThis.fetch(...args), available = true, silenceMs = SILENCE_MS, totalMs = TOTAL_MS } = {}) {
  let wanted = false;
  let offs = 0;                                              // times switched off: a stream opened before one stays failed
  const live = new Set();

  // The request is over: nothing more of it is kept, and a fetch still running is stopped.
  function end(request, error) {
    request.result = { error };
    request.bytes = null;
    request.stop.abort();
  }

  async function get(request, url) {
    let silence = 0;
    const give = (error) => { if (request.result === PENDING) end(request, error); };
    const total = setTimeout(give, totalMs, NET_ERROR.failed);
    const heard = () => { clearTimeout(silence); silence = setTimeout(give, silenceMs, NET_ERROR.failed); };
    try {
      heard();
      const response = await fetch(url, { method: 'GET', mode: 'cors', credentials: 'omit', referrer: '', referrerPolicy: 'no-referrer',
        redirect: 'error', cache: 'no-store', signal: request.stop.signal });
      if (request.result !== PENDING) return;
      heard();
      if (response.netError) return give(response.netError);      // the bridge's own answer (app/net-bridge.js)
      if (response.status === 404 || response.status === 410) return give(NET_ERROR.notFound);
      if (response.status !== 200) return give(NET_ERROR.failed);
      const pieces = [], reader = response.body?.getReader();
      let size = 0;
      while (reader) {
        const { done, value } = await reader.read();
        if (request.result !== PENDING) return;
        if (done) break;
        heard();
        size += value.length;
        if (size > MOST_BYTES) return give(NET_ERROR.tooBig);
        pieces.push(value);
      }
      request.bytes = new Uint8Array(size);
      let at = 0;
      for (const piece of pieces) { request.bytes.set(piece, at); at += piece.length; }
      request.result = true;
    } catch {
      give(NET_ERROR.failed);                                  // no such name, no answer, a redirect, a site that does not allow other pages
    } finally {
      clearTimeout(silence);
      clearTimeout(total);
    }
    return undefined;
  }

  const host = {
    available,
    status: () => ({ on: wanted && available, offs }),
    setOn(on) {
      if (wanted && on !== true) offs++;
      wanted = on === true;
      if (!wanted) for (const request of live) end(request, NET_ERROR.off);
    },
    web(address) {
      const request = { result: PENDING, bytes: null, at: 0, stop: new AbortController() };
      live.add(request);
      const url = webUrl(address);
      if (!host.status().on) end(request, NET_ERROR.off);
      else if (url === null) end(request, NET_ERROR.refused);
      else get(request, url);
      return request;
    },
    opened: (request) => request.result,
    read(request, n) {
      if (request.result !== true) return request.result;
      const bytes = request.bytes.slice(request.at, request.at + n);
      request.at += bytes.length;
      return bytes;
    },
    close(request) {
      if (live.delete(request)) end(request, NET_ERROR.failed);
    },
    // Another machine is built: whatever the old one asked for is stopped.
    reset() { for (const request of [...live]) host.close(request); },
    get open() { return live.size; },
  };
  return host;
}
