// Ours (Engine 2 M4-2, fpga/ENGINE2_M4_BRIEF.md 6, plant ROMPAGE), MIT. The crossing test copy of the microprogram: the same program with one present routine (r_pbases, the corner of a box) assembled at word 1,024
// (array B of the program ROM), so every CALL pbases crosses from array A to array B and its RET crosses back. The clean copy passes the present seeds; the plant ROMPAGE (select register one clock late)
// can only be found by such a program. Writes out/fpga/engine2/cross/ucode.hex and ucode_b.hex. node fpga/sim/scld2/cross_program.mjs
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assemble, ROM_A } from '../../ucasm.mjs';

const CROSS_AT = 1500;     // M4-4: the new letter and question routines start array B at word 1,024, so the moved routine goes to the end of it
const ROOT = fileURLToPath(new URL('../../../', import.meta.url)), ROUTINE = 'r_pbases';
const src = readFileSync(ROOT + 'fpga/rtl/scld2/scld2_mc.uc', 'utf8').split('\n');
const a = src.findIndex((l) => l.startsWith('.routine ' + ROUTINE)), e = src.findIndex((l, i) => i > a && l.trim() === '.end');
if (a < 0 || e < 0) throw new Error('cross_program: routine ' + ROUTINE + ' not found in scld2_mc.uc');
const block = src.slice(a, e + 1), rest = [...src.slice(0, a), ...src.slice(e + 1)];
const r = assemble(rest.join('\n') + '\n.org ' + CROSS_AT + '\n' + block.join('\n') + '\n');
const out = ROOT + 'out/fpga/engine2/cross/';
mkdirSync(out, { recursive: true });
writeFileSync(out + 'ucode.hex', r.hex.slice(0, ROM_A).join('\n') + '\n'); writeFileSync(out + 'ucode_b.hex', r.hex.slice(ROM_A).join('\n') + '\n');
console.log('cross_program: ' + ROUTINE + ' at ' + CROSS_AT + ', ' + r.count + ' words');
