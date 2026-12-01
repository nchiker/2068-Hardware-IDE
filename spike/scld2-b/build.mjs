// SPIKE (throwaway, not the real build). SCLD 2 step B: builds second HOME ROMs from the movable stock source
// (out/rom-disasm/movable/, made by node tools/rom/movable.mjs), never from the stock listing, and the command
// banks for them. Everything it writes is in spike/scld2-b/out/ (ignored by git: it holds Timex code).
//   node spike/scld2-b/build.mjs           builds both variants and prints the byte-difference maps
// Variants:
//   mark   stock, with one visible change: "Variable not found" -> "variable not found" (S2)
//   hooks  the S1 hooks: letter and scroll tell the chip; clear is left to the watch (S1)
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MOVABLE = ROOT + 'out/rom-disasm/movable/';
const OUT = HERE + 'out/';
const CMDS = ROOT + 'rom-ext/commands/';
export const stockHome = Uint8Array.from(readFileSync(ROOT + 'roms/ts2068-0.rom'));
export const stockEx = Uint8Array.from(readFileSync(ROOT + 'roms/ts2068-1.rom'));
const hex = (n, w = 4) => '$' + n.toString(16).toUpperCase().padStart(w, '0');

// Each patch: the source lines marked ;@home:from .. ;@home:to are replaced by `text`. `expect` checks the first.
const PATCHES = {
  mark: [
    { from: 0x0F78, to: 0x0F78, expect: /DEFM "Variable not foun"/, text: '        DEFM "variable not foun",(\'d\'+$80) ; SPIKE mark' },
  ],
  hooks: [
    { from: 0x0013, to: 0x0017, expect: /RST \$38/, text: 'H_SCR:  LD C,2 ; SPIKE: scroll, before\n        JP GOBANK' },
    { from: 0x005F, to: 0x0065, expect: /RST \$38/, text: 'H_SCREND: LDIR ; SPIKE: scroll, after (what $097B did)\n        LD C,3\n        JP GOBANK' },
    { from: 0x06D0, to: 0x06D0, expect: /LD A,\(PFLAG\)/, text: '        CALL H_PRE ; SPIKE: letter, before (H_PRE ends with LD A,(PFLAG))' },
    { from: 0x0700, to: 0x0700, expect: /CALL Z ,ATTBYT/, text: '        JP Z,H_POST ; SPIKE: letter, after (the bank calls ATTBYT)' },
    { from: 0x093B, to: 0x093B, expect: /CALL A_09D6/, text: '        CALL H_SCR ; SPIKE (the bank calls A_09D6)' },
    { from: 0x097B, to: 0x097D, expect: /LDIR/, text: '        CALL H_SCREND ; SPIKE (does the LDIR; B = 1 on return)\n        NOP' },
    { from: 0x3CDC, to: 0x3CDC, expect: /DEFS \$3D00-\$,\$FF/, text: '        INCLUDE "hooks-home.inc"\n        DEFS $3D00-$,$FF' },
  ],
};

function patchSource(source, patches) {
  const lines = source.split('\n');
  const marker = (line) => { const m = /;@home:([0-9A-F]{4})\s*$/i.exec(line); return m ? parseInt(m[1], 16) : -1; };
  for (const p of patches) {
    const at = lines.findIndex((l) => marker(l) === p.from);
    if (at < 0 || !p.expect.test(lines[at])) throw new Error(`patch at ${hex(p.from)}: source line not as expected: ${lines[at]}`);
    let end = at;
    while (end + 1 < lines.length && (marker(lines[end + 1]) === -1 ? false : marker(lines[end + 1]) <= p.to)) end++;
    lines.splice(at, end - at + 1, p.text);
  }
  return lines.join('\n');
}

const symbols = (path) => {
  const table = {};
  for (const [, label, value] of readFileSync(path, 'utf8').matchAll(/^([\w.@]+):\s+EQU\s+0x([0-9A-F]+)/gmi)) table[label] = parseInt(value, 16);
  return table;
};

export function buildHome(variant) {
  const dir = `${OUT}${variant}/`;
  mkdirSync(dir, { recursive: true });
  for (const f of ['defs.inc', 'ex.inc', 'rom.asm']) copyFileSync(MOVABLE + f, dir + f);
  writeFileSync(dir + 'home.inc', patchSource(readFileSync(MOVABLE + 'home.inc', 'utf8'), PATCHES[variant]));
  execFileSync('sjasmplus', ['--nologo', '--msg=err', `--inc=${HERE}`, '--sym=rom.sym', '--lst=rom.lst', 'rom.asm'], { cwd: dir, stdio: 'inherit' });
  const home = Uint8Array.from(readFileSync(dir + 'home.rom')), ex = Uint8Array.from(readFileSync(dir + 'ex.rom'));
  if (!Buffer.from(ex).equals(Buffer.from(stockEx))) throw new Error(`${variant}: EXROM is not stock`);
  return { home, ex, dir, sym: symbols(dir + 'rom.sym') };
}

// The command banks: stock F0, the spike's F1 (*mode sets bit 2), and for the hooks the screen bank F2.
export function buildBanks(home2, sym) {
  const RET = 0xC9, POP_AF = 0xF1;
  const leaveAt = stockHome.indexOf(RET, 0x3000);
  const popAfRet = stockHome.findIndex((v, i) => v === POP_AF && stockHome[i + 1] === RET);
  if (home2[leaveAt] !== RET || home2[popAfRet] !== POP_AF || home2[popAfRet + 1] !== RET) throw new Error('the second HOME does not keep the gate\'s RET and POP AF : RET');
  const dir = `${OUT}banks/`;
  mkdirSync(dir, { recursive: true });
  const sources = [CMDS + 'bank-f0.asm', HERE + 'bank-f1.asm'];
  const extra = [];
  if (sym && sym['h.GOEND'] !== undefined) {
    sources.push(HERE + 'bank-f2.asm');
    const d = { GOEND: sym['h.GOEND'], EXITOUT: sym['h.TAIL'] - 2, ATTBYT: sym['h.ATTBYT'], LINEADDR: sym['h.A_09D6'], POSTRET: 0x0703 };
    extra.push(...Object.entries(d).map(([k, v]) => `-D${k}=${v}`));
  }
  const banks = [], bankSyms = [];
  for (const [n, source] of sources.entries()) {
    const name = source.split('/').at(-1).replace(/\.asm$/, '');
    execFileSync('sjasmplus', ['--nologo', '--msg=err', `--inc=${CMDS}`, `--inc=${ROOT}rom-ext/`, `--inc=${HERE}`, `-DLEAVEAT=${leaveAt}`, `-DPOPAFRET=${popAfRet}`,
      `-DBANK=${0xF0 + n}`, ...extra, `--sym=${name}.sym`, `--lst=${name}.lst`, source], { cwd: dir, stdio: 'inherit' });
    banks.push(Uint8Array.from(readFileSync(`${dir}${name}.bin`)));
    bankSyms.push(symbols(`${dir}${name}.sym`));
  }
  const { GATE: gate, gateend } = bankSyms[0];
  const g = (b) => Buffer.from(b.subarray(gate - 0x2000, gateend - 0x2000));
  banks.forEach((b, n) => { if (!g(b).equals(g(banks[0]))) throw new Error(`bank ${n}: gate differs`); });
  const rom = new Uint8Array(banks.length * 0x2000);
  banks.forEach((b, n) => rom.set(b, n * 0x2000));
  return { rom, banks, bankSyms, leaveAt, popAfRet };
}

// Byte-difference map: runs of changed bytes.
export function diffMap(a, b) {
  const runs = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    let j = i;
    while (j + 1 < a.length && (a[j + 1] !== b[j + 1] || (j + 2 < a.length && a[j + 2] !== b[j + 2]))) j++;
    runs.push([i, j]);
    i = j;
  }
  return runs;
}

// Addresses whose bytes outside code or programs rely on (review F1, F8, F12; rom-ext/commands-build.mjs RELIED_ON).
export const MUST_KEEP = {
  0x0000: 0x13, 0x0018: 13, 0x0028: 3, 0x0030: 0x2F, 0x0066: 14,       // restarts, IM 1, NMI (fills excluded)
  0x0500: 3, 0x05B2: 2, 0x0710: 2, 0x073F: 2, 0x08A9: 3, 0x08A6: 3, 0x08EA: 3, 0x0939: 2, 0x2603: 2,
  0x09C3: 0x13, 0x09D6: 0x11, 0x0A00: 2, 0x3045: 1, 0x0D31: 3, 0x1A71: 6, 0x1AB9: 3, 0x1ABE: 2, 0x1B4A: 3,
  0x1BE5: 3, 0x1BED: 2, 0x1F29: 2, 0x2567: 2, 0x3193: 3, 0x11DF: 2, 0x3D00: 0x300,
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const variant of Object.keys(PATCHES)) {
    const { home, dir, sym } = buildHome(variant);
    const runs = diffMap(stockHome, home);
    const changed = runs.reduce((n, [a, b]) => n + b - a + 1, 0);
    console.log(`\n${variant}: ${dir}home.rom; EXROM identical to stock; ${changed} bytes differ in ${runs.length} runs:`);
    for (const [a, b] of runs) console.log(`  ${hex(a)}-${hex(b)}  ${b - a + 1}`);
    const broken = Object.entries(MUST_KEEP).filter(([at, n]) => !stockHome.subarray(+at, +at + n).every((v, i) => home[+at + i] === v));
    console.log(`  kept addresses (${Object.keys(MUST_KEEP).length} checked): ${broken.length ? 'CHANGED ' + broken.map(([a]) => hex(+a)).join(' ') : 'all unchanged'}`);
    const { rom, banks, bankSyms } = buildBanks(home, sym);
    writeFileSync(`${OUT}${variant}/commands.bin`, rom);
    console.log(`  command ROM: ${banks.length} banks (${OUT}${variant}/commands.bin)`);
    if (variant === 'hooks') {
      const used = sym['h.SPK_HOMEEND'] - sym['h.H_PRE'];
      const fills = 5 + 7;                                    // H_SCR at $0013, H_SCREND at $005F
      const f2 = bankSyms[2];
      console.log(`  in the second HOME: ${used} of 36 bytes at $3CDC, ${fills} of 20 fill bytes in chunk 0 ($0013 5, $0025 3, $002B 5, $005F 7)`);
      console.log(`  in the screen bank: ${f2.CODEEND - f2.dispatch} bytes of hook code (+3 JP at GOEND, +2 OUT at EXITOUT); free there: ${0x2F00 - f2.CODEEND}`);
    }
  }
}
