// The link's transport in the page (app/link-host.js): a BroadcastChannel between the windows of one browser, and the Web
// Locks API so that two windows never hold one number. No other computer is reached. Not tried on a Pi 400.
"use strict";

export const LINK_CHANNEL = 'ts2068-link';

export function createWindowTransport({ Channel = globalThis.BroadcastChannel, locks = globalThis.navigator?.locks } = {}) {
  const channel = Channel ? new Channel(LINK_CHANNEL) : null;
  return {
    post: (packet) => channel?.postMessage(packet),
    listen(fn) { if (channel) channel.onmessage = (event) => fn(event.data); },
    // The number is this window's until the release function is called or the window closes.
    claim: locks && ((number) => new Promise((resolve) => {
      locks.request(`ts2068-number-${number}`, { ifAvailable: true }, (lock) => {
        if (!lock) { resolve(null); return undefined; }
        return new Promise((release) => resolve(release));
      }).catch(() => resolve(null));
    })),
  };
}
