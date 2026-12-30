// Throwaway (step 1b): the file, and loader.asm run in the second machine.
"use strict";
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { H, S, LN } from './lib.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BUILD = [...createHash('sha256').update(Buffer.concat(['leapnext-0.rom', 'leapnext-1.rom', 'leapnext-banks.bin'].map((n) => readFileSync(LN + '/out/build/' + n)))).digest().subarray(0, 4)];
const ORG = 0xC000;

export function fileOf(image) {
  const parts = [Buffer.from('APP1'), Buffer.from([224, image.banks.length, ...BUILD]), Buffer.from(image.cells)];
  for (const { bank, bytes } of image.banks) parts.push(Buffer.from([bank]), Buffer.from(bytes));
  return Buffer.concat(parts);
}

let code = null;
function loader() {
  if (code) return code;
  const dir = mkdtempSync(tmpdir() + '/app-trial-');
  execFileSync('sjasmplus', ['--nologo', '--msg=war', '--raw=' + dir + '/l.bin', '-I' + ROOT + 'demos', '-DENTRY=' + S('V2_COMPILE_RUN.base'), '-DCARVE=' + S('VM_CARVE_TABLES'),
    ...BUILD.map((b, i) => `-DBUILD${i}=${b}`), ROOT + 'spike/app-trial/loader.asm']);
  return (code = readFileSync(dir + '/l.bin'));
}

// Runs the loader at the entry point. { refused: code } or { ticks } once it has jumped to the entry point.
export function load(t) {
  t.m.memory.ram.set(loader(), ORG);
  const st = t.m.cpu.state, entry = S('V2_COMPILE_RUN.base'), from = t.m.bus.ticks;
  st.pc = ORG;
  for (let i = 0; i < 20_000_000; i++) {
    t.m.stepInstruction();
    if (st.pc === entry) return { ticks: t.m.bus.ticks - from };
    if (st.halted) return { refused: st.a ?? (st.af >> 8) };
  }
  throw new Error('the loader did not finish');
}
