// Converts one public per-instruction vector file (test-data/z80/NN.json) to the simple text the T80 bench reads
// (fpga/sim/t80/t80_bench.cpp). One record per vector, whitespace-separated numbers, nothing else to parse:
//   V name_with_underscores
//   I a b c d e f h l i r ei wz ix iy af_ bc_ de_ hl_ im p q iff1 iff2 pc sp      initial registers
//   M n addr val ...                                                          initial memory
//   P n port val dir ...                                                      ports in order (dir 0 read, 1 write)
//   G a b c d e f h l i r af_ bc_ de_ hl_ ix iy pc sp wz iff1 iff2 im ei p q      final registers
//   H n addr val ...                                                          final memory
//   C n addr data pins ...                                                    T-states: data -1 when the bus is not driven
//   E                                                                          end of the vector
"use strict";
import { readFileSync } from 'node:fs';

const I = ['a', 'b', 'c', 'd', 'e', 'f', 'h', 'l', 'i', 'r', 'ei', 'wz', 'ix', 'iy', 'af_', 'bc_', 'de_', 'hl_', 'im', 'p', 'q', 'iff1', 'iff2', 'pc', 'sp'];
const G = ['a', 'b', 'c', 'd', 'e', 'f', 'h', 'l', 'i', 'r', 'af_', 'bc_', 'de_', 'hl_', 'ix', 'iy', 'pc', 'sp', 'wz', 'iff1', 'iff2', 'im', 'ei', 'p', 'q'];

export function convert(jsonPath) {
  const out = [];
  for (const t of JSON.parse(readFileSync(jsonPath, 'utf8'))) {
    out.push('V ' + t.name.replace(/ /g, '_'));
    out.push('I ' + I.map((k) => t.initial[k]).join(' '));
    out.push('M ' + t.initial.ram.length + ' ' + t.initial.ram.map(([a, v]) => a + ' ' + v).join(' '));
    const ports = t.ports ?? [];
    out.push('P ' + ports.length + ' ' + ports.map(([p, v, d]) => p + ' ' + v + ' ' + (d === 'w' ? 1 : 0)).join(' '));
    out.push('G ' + G.map((k) => t.final[k]).join(' '));
    out.push('H ' + t.final.ram.length + ' ' + t.final.ram.map(([a, v]) => a + ' ' + v).join(' '));
    out.push('C ' + t.cycles.length + ' ' + t.cycles.map(([a, d, p]) => a + ' ' + (d === null ? -1 : d) + ' ' + p).join(' '));
    out.push('E');
  }
  return out.join('\n') + '\n';
}
