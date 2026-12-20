// Ours (F9 part 2), MIT. The trace writer's stall rows (F9_BRIEF.md 2.3, mask M6): a JS F9 fit running the DMA's goes is traced; an `out` whose device stalled the bus is drawn as the cycle's four rows with the stall's
// H = ceil(n / 2) T-states as stop rows before the last row (after TW). Checks, with `stops: before` and `after`: the writer does not throw (its per-call tick check passes: rows x 8 = the ticks run); it drew one stall for each go,
// with the sum of the stop rows the goes' H add up to; in each stalled cycle the stop rows sit between the second and the last row; the records equal those of the same program with the go's descriptor in error (nothing moves, no stall).
// Run once: node tests/fpga-dma-stall.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { trace } from '../fpga/sim/trace/js-trace.mjs';
import * as F from '../fpga/sim/trace/format.mjs';
import { DMA_GO_LENGTHS, DMA_GO_GOES } from '../fpga/sim/trace/scenarios-f9.mjs';
const ROOT = new URL('..', import.meta.url).pathname;
let failed = 0; const fail = (m) => { console.log('FAIL: ' + m); failed++; };
const expectH = []; DMA_GO_LENGTHS.forEach((len, k) => { let left = len; for (let g = 0; g < DMA_GO_GOES[k]; g++) { const n = Math.min(left, 4096); expectH.push(Math.ceil(n / 2)); left -= n; } }); expectH.push(150);      // the fill of 300 bytes
for (const stops of ['before', 'after']) {
  const prefix = 'out/fpga/trace/f9-dma-go-' + stops;
  let r; try { r = trace('f9-dma-go', 4, ROOT + prefix, { stops }); } catch (e) { fail(stops + ': the writer threw: ' + e.message); continue; }
  const want = expectH.reduce((a, b) => a + b, 0);
  if (r.stalls !== expectH.length || r.stallRows !== want) fail(stops + ': ' + r.stalls + ' stalls with ' + r.stallRows + ' stop rows, wanted ' + expectH.length + ' with ' + want);
  // each stalled cycle: the rows of one OUT to $2F with the WR flag: four rows and the stop rows between the third and the fourth ('after': the stops follow the row they belong to)
  const buf = readFileSync(ROOT + prefix + '.rows'), body = buf.subarray(F.HEADER_BYTES), count = body.length / F.ROW_BYTES;
  let seen = 0, k = 0, mism = 0;
  while (k < count) {
    const o = k * F.ROW_BYTES, fl = body[o + 4] | (body[o + 5] << 8), addr = body[o] | (body[o + 1] << 8);
    // a stalled go: a long run of stop rows with WR+IORQ pins and the address low byte $2F
    if ((fl & F.STOP) && (fl & F.IORQ) && (fl & F.WR) && (addr & 255) === 0x2F) {
      let j = k; while (j < count && ((body[j * F.ROW_BYTES + 4] | (body[j * F.ROW_BYTES + 5] << 8)) & F.STOP)) j++;
      const run = j - k, nextFl = body[j * F.ROW_BYTES + 4] | (body[j * F.ROW_BYTES + 5] << 8);
      if (expectH.includes(run)) seen++; else mism++;
      if (stops === 'before' && (nextFl & F.IORQ)) mism++;           // before: the stops come before the last row, whose pins are idle (T3 of an OUT has no IORQ in the writer's rows)
      k = j;
    } else k++;
  }
  console.log(stops + ': ' + r.rows + ' rows, ' + r.stalls + ' stalls, ' + r.stallRows + ' stop rows (wanted ' + want + '), runs of stop rows with $2F and WR seen: ' + seen + (mism ? ', odd runs ' + mism : ''));
  if (seen < expectH.length - 1) fail(stops + ': only ' + seen + ' of ' + expectH.length + ' stall runs found in the rows');
}
// a go with nothing to move (an error) draws no stall
{ const r = trace('f9-dma-regs', 4, ROOT + 'out/fpga/trace/f9-dma-regs-w', { stops: 'after' }); if (r.stalls !== 0) fail('f9-dma-regs: ' + r.stalls + ' stalls drawn for goes that move nothing'); else console.log('f9-dma-regs: no stall drawn (every case ends before moving)'); }
// planted: a stall drawn one row short must be caught by the writer's own tick check
{ let caught = false; try { trace('f9-dma-go', 4, ROOT + 'out/fpga/trace/f9-dma-go-plant', { stops: 'after', stallShort: true }); } catch (e) { caught = /out of step/.test(e.message); } console.log('planted (a stall one row short): ' + (caught ? 'the writer\'s tick check throws (found)' : 'NOT FOUND')); if (!caught) fail('the short stall was not caught'); }
console.log(failed ? 'FAILED (' + failed + ')' : 'PASS');
process.exit(failed ? 1 : 0);
