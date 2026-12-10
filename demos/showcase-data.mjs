// The Showcase demo's second tape block (demos/showcase.bas): tables worked out here, so the demo does not make them in BASIC while it is
// watched, and after them the music player (demos/showcase-player.asm). The program copies the tables into added memory with *DMA and
// takes them into an array with *FETCH. A number is five bytes, as BASIC keeps a whole number.
//   at TABLES + 0:     the fireworks: 3 bursts x 8 steps x 15 sparks of x, y, dx, dy (300 bytes a step)
//   at TABLES + 7200:  the swarm: 64 balls of x, y, dx, dy
"use strict";

export const TABLES = 53248;                   // CLEAR 53247 in the program
export const PLAYER = 63488;
export const BURSTS = 3, STEPS = 8, SPARKS = 15, BALLS = 64, ROW = 20;
export const SWARM = BURSTS * STEPS * SPARKS * ROW;
export const TABLE_BYTES = SWARM + BALLS * ROW;
export const CENTRES = [[58, 104], [176, 112], [116, 96]];    // the same as DATA line 8800 of the listing: the rockets rise to them

export const number = (v) => { const n = v < 0 ? v + 65536 : v; return [0, v < 0 ? 0xFF : 0, n & 255, n >> 8, 0]; };

// A spark k steps (of 4 passes) after the bang: it flies out, slows, and falls.
function spark(burst, i, k) {
  const [cx, cy] = CENTRES[burst], angle = i * 2 * Math.PI / SPARKS + burst * 0.7, radius = i % 3 === 2 ? 26 : 44;
  const out = k * (16 - k) / 64;
  return [Math.round(cx + radius * Math.cos(angle) * out), Math.round(cy + radius * Math.sin(angle) * out - 0.6 * k * k)];
}
export function fireworks() {
  const rows = [];
  for (let burst = 0; burst < BURSTS; burst++) for (let k = 0; k < STEPS; k++) for (let i = 0; i < SPARKS; i++) {
    const [x, y] = spark(burst, i, k), [x1, y1] = spark(burst, i, k + 1);
    rows.push([x, y, Math.round((x1 - x) / 4), Math.round((y1 - y) / 4)]);
  }
  return rows;
}
// The balls' places and steps in mode 6 (512 x 368). A fixed sequence, so the tape is the same each time it is built.
export function swarm() {
  let seed = 2068;
  const random = (n) => { seed = (seed * 75 + 74) % 65537; return Math.floor(seed / 65537 * n); };
  const step = (low) => (low + random(5)) * (random(2) ? 1 : -1);
  return Array.from({ length: BALLS }, () => [random(490), random(350), step(3), step(2)]);
}

export function showcaseBlock(player) {
  const block = new Uint8Array(PLAYER - TABLES + player.length);
  block.set([...fireworks(), ...swarm()].flatMap((row) => row.flatMap(number)));
  block.set(player, PLAYER - TABLES);
  return block;
}
