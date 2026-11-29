// The Pi part's host when the app is served by tools/pi-bridge.py: pin changes go to the bridge, which answers
// with what the pins read. The 2068 never waits, so what it reads is what the bridge last said (at least one
// round trip old). Changes arrive in order, but their TIMING is not kept: no bit-banged protocols this way.
"use strict";

const POLL_MS = 20, STALE_MS = 1000, MOST_CHANGES = 512;
export const RELEASED = { out: 0, level: 0, up: 0, down: 0 };
const HEADERS = { 'Content-Type': 'application/json', 'X-TS2068': '1' };

export function createBridgeHost({ real }) {
  const client = crypto.randomUUID();
  let state = RELEASED, changes = [], levels = 0, temperature = 0, heard = 0, problem = '';
  const body = () => JSON.stringify({ client, changes: changes.splice(0), state });

  async function poll() {
    try {
      const response = await fetch(new URL('../pi/sync', import.meta.url), { method: 'POST', headers: HEADERS, body: body() });
      const reply = await response.json();
      if (!response.ok) throw new Error(reply.error);
      ({ levels, temperature } = reply);
      heard = performance.now();
      problem = '';
    } catch (error) {
      if (problem !== error.message) console.warn('Pi bridge:', error.message);
      problem = error.message;
    }
    setTimeout(poll, POLL_MS);
  }
  poll();
  const connected = () => problem === '' && performance.now() - heard < STALE_MS;

  // Leaving the page lets the pins go at once; if this is lost, the bridge's own time limit does it.
  addEventListener('pagehide', () => {
    state = RELEASED;
    changes = [RELEASED];
    fetch(new URL('../pi/sync', import.meta.url), { method: 'POST', headers: HEADERS, body: body(), keepalive: true });
  });

  return {
    status: () => ({ connected: connected(), real: real && connected() }),
    pins(next) {
      if (JSON.stringify(next) === JSON.stringify(state)) return;
      state = { ...next };
      changes.push(state);
      if (changes.length > MOST_CHANGES) changes.shift();       // the latest state always gets there
    },
    get state() { return state; },
    levels: () => (connected() ? levels : 0),
    clock() { const now = new Date(); return { hours: now.getHours(), minutes: now.getMinutes(), seconds: now.getSeconds() }; },
    temperature: () => (connected() ? temperature : 0),
    get problem() { return problem; },
  };
}
