// DMA, the block copier (docs/STEP_M_PLAN.md): INVENTED hardware, registers $F0-$FF, part bit 4. A TS2068 has none.
// It copies by place and address, not by what the processor sees: the 2068's own RAM, added memory or video memory, or
// fills one of them with a value. Paging and write protection change nothing. The processor stops while it copies: one
// "go" moves at most 4,096 bytes at 4 ticks a byte, the same at every CPU speed; interrupts are served between goes.
// An overlapping copy comes out as if the source had been read first. A range that does not fit is refused whole.
//
//   $F0 read: version   $F1 read: status (MORE, ERROR), write: 1 go, 0 stop   $F2 index 0-15
//   $F3 the byte at the index, which then steps: 0 source place, 1-3 source address, 4 target place, 5-7 target address,
//       8-10 length (numbers low byte first), 11 must be 0, 12 error code, 13-15 bytes still to move (12-15 read only)
//
// FPGA (not designed, synthesised or measured; docs/DMA.md): this register block, two address counters, a length and a
// piece counter, a 32 byte buffer with byte lanes; no new outside parts. On SDRAM it must move words or bursts, not
// single bytes. Two things the simulator gets for free and the hardware must do:
//   - hold the processor by the same signal as the drawing engine's wait, so that the frame interrupt request's length
//     counter stops during the hold as it does for WAIT. Otherwise a request ends during a go and is lost.
//   - before a go that touches video memory, ask the engine to draw the cells the watch has marked, then wait for its
//     busy line (not only wait).
// Not tried on a Pi 400.
"use strict";

import { TICKS_PER_VT } from './clock.js';

export const DMA_PART_BIT = 4, DMA_VERSION = 1;
export const DMA = { version: 0xF0, status: 0xF1, index: 0xF2, data: 0xF3, last: 0xFF };
export const DMA_COMMAND = { stop: 0, go: 1 };
export const DMA_STATUS = { more: 1, error: 2 };
// Place 3 is kept for devices.
export const PLACE = { stock: 0, added: 1, video: 2, fill: 4 };
export const DMA_ERROR = { none: 0, place: 1, range: 2 };
export const AT = { sourcePlace: 0, source: 1, targetPlace: 4, target: 5, length: 8, kept: 11, error: 12, left: 13 };
export const PIECE = 4096, TICKS_PER_BYTE = 4;

const RUN = 64;                                 // bytes moved between two catch-ups of the beam
const STOCK_FIRST = 0x4000;                     // place 0 starts here
const WATCHED_END = 0x8000;                     // $4000-$7FFF: the video chip is told of each byte, as for the processor

// scld: the stock video chip (the 2068's RAM and the bus come from it). mapper: added memory. video: the SCLD 2, or null.
export function createDmaPart({ scld, mapper, video = null }) {
  const bytes = new Uint8Array(16);
  let index = 0, status = 0;

  const get24 = (at) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
  const setLeft = (n) => { bytes[AT.left] = n; bytes[AT.left + 1] = n >> 8; bytes[AT.left + 2] = n >> 16; };
  const bufferOf = (place) => (place === PLACE.stock ? scld.ram : place === PLACE.added ? mapper.ram
    : place === PLACE.video ? video?.ram ?? null : null);

  // The error code of the descriptor as it stands.
  function refused() {
    const from = bytes[AT.sourcePlace], to = bytes[AT.targetPlace], fill = from === PLACE.fill;
    const source = get24(AT.source), target = get24(AT.target), length = get24(AT.length);
    const sourceBuffer = bufferOf(from), targetBuffer = bufferOf(to);    // none for the fill place: not a target
    if (bytes[AT.kept] !== 0 || targetBuffer === null || target >= targetBuffer.length
      || (!fill && (sourceBuffer === null || source >= sourceBuffer.length))) return DMA_ERROR.place;
    if ((to === PLACE.stock && target < STOCK_FIRST) || target + length > targetBuffer.length
      || (from === PLACE.stock && source < STOCK_FIRST) || (!fill && source + length > sourceBuffer.length)) return DMA_ERROR.range;
    return DMA_ERROR.none;
  }

  // Move the next n bytes of a transfer of which `moved` are done; byte i of this go is stored at tick start + 4i.
  function move(moved, n, start) {
    const from = bytes[AT.sourcePlace], to = bytes[AT.targetPlace], fill = from === PLACE.fill;
    const source = get24(AT.source), target = get24(AT.target), length = get24(AT.length);
    const input = fill ? null : bufferOf(from), output = bufferOf(to), value = bytes[AT.source];
    const down = from === to && target > source && target < source + length;    // overlapping upwards: from the top down
    for (let i = 0; i < n;) {
      const run = Math.min(RUN, n - i);
      const low = down ? length - moved - i - run : moved + i;                  // the run's lowest byte, from the start
      if (to === PLACE.stock && target + low < WATCHED_END) {
        for (let j = 0; j < run; j++) {
          const at = down ? low + run - 1 - j : low + j, address = target + at;
          const byte = fill ? value : input[source + at];
          if (address < WATCHED_END) scld.beforeWrite(address, start + (i + j) * TICKS_PER_BYTE, byte);
          output[address] = byte;
        }
      } else {
        if (to === PLACE.video) video.beforeWrite(start + i * TICKS_PER_BYTE);
        if (fill) output.fill(value, target + low, target + low + run);
        else if (input === output) output.copyWithin(target + low, source + low, source + low + run);
        else for (let j = 0; j < run; j++) output[target + low + j] = input[source + low + j];
      }
      i += run;
    }
  }

  function go(tick) {
    if (!(status & DMA_STATUS.more)) {                         // a new transfer: every check before anything moves
      const error = refused();
      bytes[AT.error] = error;
      status = error ? DMA_STATUS.error : 0;
      setLeft(error ? 0 : get24(AT.length));
    }
    const left = get24(AT.left);
    if (left === 0) return;
    const n = Math.min(left, PIECE);
    // The drawing engine is waited for here, not stalled for: one stall a go (docs/STEP_M_PLAN.md section 3).
    const usesVideo = bytes[AT.sourcePlace] === PLACE.video || bytes[AT.targetPlace] === PLACE.video;
    const start = usesVideo ? video.freeAt(tick) : tick;
    move(get24(AT.length) - left, n, start);
    setLeft(left - n);
    status = left > n ? DMA_STATUS.more : 0;
    // The processor goes on at a video T-state edge.
    scld.bus.stall(Math.ceil((start + n * TICKS_PER_BYTE) / TICKS_PER_VT) * TICKS_PER_VT);
  }

  // The transfer in progress, if any, is dropped.
  function abandon() { status &= ~DMA_STATUS.more; setLeft(0); }

  return {
    name: 'dma', bit: DMA_PART_BIT, registers: [DMA.version, DMA.last],
    reset() { bytes.fill(0); index = 0; status = 0; },
    read(r) {
      if (r === DMA.version) return DMA_VERSION;
      if (r === DMA.status) return status;
      if (r === DMA.index) return index;
      if (r !== DMA.data) return 0;
      const value = bytes[index];
      index = (index + 1) & 15;
      return value;
    },
    write(r, value, tick) {
      if (r === DMA.status) {
        if (value === DMA_COMMAND.go) go(tick);
        else if (value === DMA_COMMAND.stop) { abandon(); status = 0; bytes[AT.error] = 0; }
      } else if (r === DMA.index) index = value & 15;
      else if (r === DMA.data) {
        if (index < AT.error) { bytes[index] = value; abandon(); }
        index = (index + 1) & 15;
      }
    },
  };
}
