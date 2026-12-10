// The Christmas demo's second tape block (demos/christmas.bas): the fireworks' tables of the Showcase (worked out in demos/showcase-data.mjs,
// the same rows) and after them the music player (demos/christmas-player.asm). The program copies the tables into added memory with *DMA
// and takes them into an array with *FETCH.
//   at TABLES + 0: the fireworks: 3 bursts x 8 steps x 15 sparks of x, y, dx, dy (300 bytes a step)
"use strict";
import { fireworks, number } from './showcase-data.mjs';

export const PLAYER = 63360;                   // $F780, the player's code (demos/christmas-player.asm)
export const FIREWORKS_BYTES = 3 * 8 * 15 * 20;
export const TABLES = PLAYER - FIREWORKS_BYTES - 256;   // CLEAR TABLES-1 in the program, while the block loads (a little room before the player)

export function christmasBlock(player) {
  const block = new Uint8Array(PLAYER - TABLES + player.length);
  block.set(fireworks().flatMap((row) => row.flatMap(number)));
  block.set(player, PLAYER - TABLES);
  return block;
}
