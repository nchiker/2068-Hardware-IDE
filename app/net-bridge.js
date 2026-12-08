// The network when the page is served by tools/pi-bridge.py started with --net (docs/NETWORK.md): the bridge fetches from
// the web (it can see what a name leads to, which a page cannot) and passes the link's blocks to and from the home network.
// The mailbox and the link's protocol stay in the page (app/link-host.js). No DOM, so it runs in Node. Not tried on a Pi 400.
"use strict";

import { NET_ERROR } from '../core/net-part.js';

const OWN = { 'X-TS2068': '1' };
const RETRY_MS = 500;
const WHY = { notFound: NET_ERROR.notFound, refused: NET_ERROR.refused, tooBig: NET_ERROR.tooBig, off: NET_ERROR.off, failed: NET_ERROR.failed };

// In place of the browser's fetch for app/web-host.js. base: the bridge's address, ending in /.
export function bridgeFetch(base, fetch = (...args) => globalThis.fetch(...args)) {
  return async (url, { signal } = {}) => {
    const response = await fetch(new URL(`pi/web?url=${encodeURIComponent(url)}`, base), { headers: OWN, cache: 'no-store', signal });
    if (response.ok && response.headers.get('Content-Type') === 'application/octet-stream') return response;
    const { error } = await response.json().catch(() => ({}));
    return { netError: WHY[error] ?? NET_ERROR.failed };
  };
}

// A transport for app/link-host.js. claim: the window transport's, so two windows on one computer never take one number.
export function createBridgeTransport({ base, claim, fetch = (...args) => globalThis.fetch(...args), name = String(Math.floor(Math.random() * 1e9)) }) {
  let on = false, number = 0, deliver = () => {}, turn = 0;
  let stopPoll = null;
  const address = (extra = '') => new URL(`pi/link?page=${name}&number=${number}${extra}`, base);
  const send = (body, extra) => fetch(address(extra), { method: 'POST', headers: { ...OWN, 'Content-Type': 'application/octet-stream' }, body, keepalive: true }).catch(() => {});

  // Ask again and again for what has come: the bridge holds each question until there is something, or a few seconds.
  async function poll(mine) {
    while (on && mine === turn) {
      try {
        stopPoll = new AbortController();
        const response = await fetch(address(), { headers: OWN, cache: 'no-store', signal: stopPoll.signal });
        if (!response.ok) throw new Error('the bridge refused');
        const bytes = new Uint8Array(await response.arrayBuffer());
        for (let at = 0; at + 2 <= bytes.length;) {
          const length = bytes[at] | (bytes[at + 1] << 8);
          if (on && mine === turn) deliver(bytes.slice(at + 2, at + 2 + length));
          at += 2 + length;
        }
      } catch {
        if (on && mine === turn) await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
  }

  return {
    claim,
    claimMs: 1000,                                           // a home network, and two askings through bridges
    listen(fn) { deliver = fn; },
    post(packet) { if (on) send(packet); },
    setOn(value) {
      if (on === value) return;
      on = value;
      turn++;
      if (on) poll(turn);
      else { stopPoll?.abort(); send(new Uint8Array(0), '&leave=1'); }
    },
    // The bridge takes blocks for this number only, so it is told at once.
    setNumber(n) { number = n; if (on) send(new Uint8Array(0)); },
  };
}
