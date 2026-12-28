// Connected stage C4 (fpga/SCLD2_CONNECT_BRIEF.md 7), ours, MIT. Z80 programs for the machine bench with the SCLD 2 joined: each is a table of register accesses run by a small interpreter at $8000 (table at $C000,
// results at $F000, $FFF0 = $A5 when done). The JS machine of the trace writer is the F9 fit (no SCLD 2: its trace only gives the bench the start state and the run length; nothing is compared with it). The
// reference for the results is scld2Machine below: the F9 fit with core/scld2.js added. tests/fpga-scld2m.mjs runs both and compares RAM results, video memory and palette.
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMachine } from '../../../core/machine.js';
import { createMapper } from '../../../core/mapper.js';
import { createDoors } from '../../../core/doors.js';
import { createCommandHardware } from '../../../core/command-hw.js';
import { createHardwarePorts } from '../../../core/hwregs.js';
import { soundAndKeys } from '../../../tests/fpga-f8-fit.mjs';
import { createDmaPart } from '../../../core/dma.js';
import { createScld2, VID } from '../../../core/scld2.js';
import { builder, REG, QCODE } from '../scld2/engine-seq.mjs';
import { c2Script } from '../scld2/c2-script.mjs';
import { keysFor } from '../../../tests/rom-compare/keymap.mjs';
import { MATRIX_KEY } from '../../../app/pc-keyboard.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const ORG = 0x8000, TABLE = 0xC000, RESULTS = 0xF000, DONE = 0xFFF0, DMA_SRC = 0xA000, DMA_DST = 0xB000, DMA_LEN = 1000, DMA_GOES = 12;

// op codes of the table
const W = 1, R = 2, WAIT = 3, DELAY = 4, JUMP = 5, POKE = 6, PEEK = 7, DROP = 8, GOREAD = 9, FRAMES = 10, LINE = 11, FILL = 12, TIGHT = 13, SPIN = 14, SPINW = 15, TIGHT0 = 16, SUM = 17, LDIRC = 200, END = 0;
export const MARK = 0xEFF0;                    // R1: a program's step number, for the reference (which pictures to take)
const SOURCE = `
        org ${ORG}
        di
        ld hl,${TABLE}
        ld de,${RESULTS}
next:   ld a,(hl)
        inc hl
        or a
        jp z,done
        cp ${LDIRC}
        jp z,opldir
        dec a
        jp z,opw
        dec a
        jp z,opr
        dec a
        jp z,opwait
        dec a
        jp z,opdelay
        dec a
        jp z,opjump
        dec a
        jp z,oppoke
        dec a
        jp z,oppeek
        dec a
        jp z,opdrop
        dec a
        jp z,opgo
        dec a
        jp z,opframes
        dec a
        jp z,opline
        dec a
        jp z,opfill
        dec a
        jp z,optight
        dec a
        jp z,opspin
        dec a
        jp nz,optigh0
opspinw: call spinhd            ; W1 code review 1: a command, and a CPU write to its last byte as soon as \$52 says free; long after, that byte is kept
sw1:    push af
        call spingo
        ld a,\$3C
        ld (bc),a
        push bc
        ld b,0
sw2:    djnz sw2
        pop bc
        ld a,(bc)
        ld (de),a
        inc de
        pop af
        call spinwt
        jr nz,sw1
        jp next
opsum:  ld a,(hl)               ; F-236: the register, a count (2 bytes): the 16-bit sum of count reads of it, 2 result bytes
        inc hl
        out (\$27),a
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        push hl
        ld hl,0
su1:    in a,(\$2F)
        add a,l
        ld l,a
        jr nc,su2
        inc h
su2:    dec bc
        ld a,b
        or c
        jr nz,su1
        ld a,l
        ld (de),a
        inc de
        ld a,h
        ld (de),a
        inc de
        pop hl
        jp next
opspin: call spinhd             ; W1 code review 1: a command, and its last byte read as soon as \$52 says free
sr1:    push af
        call spingo
        ld a,(bc)
        ld (de),a
        inc de
        pop af
        call spinwt
        jr nz,sr1
        jp next
spinhd: pop ix                  ; the entry: the byte's address, the count; -> bc, a
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        inc hl
        jp (ix)
spingo: ld a,\$5A              ; the byte set to another value, the command 4 started (its parameters are in place), \$52 polled
        ld (bc),a
        ld a,\$52
        out (\$27),a
        ld a,4
        out (\$2F),a
sg1:    in a,(\$2F)
        rla
        jr c,sg1
        ret
spinwt: push af                 ; a delay that is shorter each time, then the count down
sq1:    dec a
        jr nz,sq1
        pop af
        dec a
        ret
optigh0: dec a
        jp nz,opsum
        push de                ; the line, the delay, the byte's address: mode 0 near the start of the next line, the go 27 T-states later, the byte read at once
        ld e,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        inc hl
        push hl
        ld h,(hl)
        ld l,a
        ld a,\$66
        out (\$27),a
t0a:    in a,(\$2F)
        cp e
        jr nz,t0a
        ld a,\$41
        out (\$27),a
        ld c,\$27
        ld d,\$F1
        xor a
t0b:    djnz t0b
        out (\$2F),a             ; mode 0
        out (c),d
        inc a
        out (\$2F),a             ; the go
        ld a,(hl)
        pop hl
        inc hl
        pop de
        ld (de),a
        inc de
        jp next
optight: push hl                ; W1: at line (hl) mode 0, at once the DMA's go (the descriptor is written) and the last target byte read; the entry is the line, then the byte's address
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        pop hl
        ld a,\$66
        out (\$27),a
tl1:    in a,(\$2F)
        cp (hl)
        jr nz,tl1
        ld a,\$41
        out (\$27),a
        xor a
        out (\$2F),a
        ld a,\$F1
        out (\$27),a
        ld a,1
        out (\$2F),a
        ld a,(bc)
        ld (de),a
        inc de
        inc hl
        inc hl
        inc hl
        jp next
opgo:   ld c,(hl)               ; start the DMA (\$F1 = 1) and read (addr) with the very next instruction
        inc hl
        ld b,(hl)
        inc hl
        ld a,\$F1
        out (\$27),a
        ld a,1
        out (\$2F),a
        ld a,(bc)
        ld (de),a
        inc de
        jp next
opframes: ld b,(hl)             ; wait until the frame counter (register \$65) has moved on b frames
        inc hl
        ld a,\$65
        out (\$27),a
fr1:    in a,(\$2F)
        ld c,a
fr2:    in a,(\$2F)
        cp c
        jr z,fr2
        djnz fr1
        jp next
opline: ld c,(hl)               ; wait for video line c (register \$66, the low byte)
        inc hl
        ld a,\$66
        out (\$27),a
ln1:    in a,(\$2F)
        cp c
        jr nz,ln1
        jp next
opfill: ld a,(hl)               ; register, count (2 bytes), first value, step: count writes of first, first + step, ...
        inc hl
        out (\$27),a
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        inc hl
        push de
        ld e,(hl)
        inc hl
fi1:    out (\$2F),a
        add a,e
        ld d,a
        dec bc
        ld a,b
        or c
        ld a,d
        jr nz,fi1
        pop de
        jp next
opdrop: ld a,(hl)
        inc hl
        out (\$27),a
        in a,(\$2F)
        jp next
opw:    ld a,(hl)
        inc hl
        out (\$27),a
        ld a,(hl)
        inc hl
        out (\$2F),a
        jp next
opr:    ld a,(hl)
        inc hl
        out (\$27),a
        in a,(\$2F)
        ld (de),a
        inc de
        jp next
opwait: ld a,\$52
        out (\$27),a
busy:   in a,(\$2F)
        and \$80
        jr nz,busy
        jp next
opdelay: ld b,(hl)
        inc hl
dl:     djnz dl
        jp next
opjump: ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a
        jp (hl)
opldir: push de                 ; F-231: LDIR, the entry is the source, the target and the length
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        push de
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ex (sp),hl
        ldir
        pop hl
        pop de
        jp next
oppoke: ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        inc hl
        ld (bc),a
        jp next
oppeek: ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(bc)
        ld (de),a
        inc de
        jp next
done:   ld a,\$A5
        ld (${DONE}),a
stop:   jr stop
`.replaceAll('\\$', '$');
let interp = null;
function interpreter() {
  if (interp) return interp;
  const dir = ROOT + 'out/fpga/scld2m/'; mkdirSync(dir, { recursive: true });
  const base = dir + 'interp-' + process.pid;
  writeFileSync(base + '.asm', SOURCE);
  execFileSync('sjasmplus', ['--nologo', '--msg=war', '--raw=' + base + '.bin', base + '.asm']);
  return (interp = new Uint8Array(readFileSync(base + '.bin')));
}

// ---- the programs: a list of table entries
function list() {
  const t = [];
  t.results = 0;                           // the result bytes the reads of the table store (loadProgram checks they fit)
  const L = {
    t,
    w: (r, v) => { t.push(W, r, v & 255); },
    r: (r) => { t.push(R, r); t.results++; },
    sum: (r, n) => { t.push(SUM, r, n & 255, n >> 8); t.results += 2; },
    drop: (r) => { t.push(DROP, r); },
    wait: () => { t.push(WAIT); },
    delay: (n) => { t.push(DELAY, n & 255); },
    jump: (a) => { t.push(JUMP, a & 255, a >> 8); },
    poke: (a, v) => { t.push(POKE, a & 255, a >> 8, v & 255); },
    peek: (a) => { t.push(PEEK, a & 255, a >> 8); t.results++; },
    ldir: (src, dst, len) => { t.push(LDIRC, src & 255, src >> 8, dst & 255, dst >> 8, len & 255, len >> 8); },
    goRead: (a) => { t.push(GOREAD, a & 255, a >> 8); },
    frames: (n) => { t.push(FRAMES, n & 255); },
    line: (n) => { t.push(LINE, n & 255); },
    tight: (line, a) => { t.push(TIGHT, line & 255, a & 255, a >> 8); },
    tight0: (line, n, a) => { t.push(TIGHT0, line & 255, n, a & 255, a >> 8); },
    spin: (a, n) => { t.push(SPIN, a & 255, a >> 8, n); },
    spinw: (a, n) => { t.push(SPINW, a & 255, a >> 8, n); },
    fill: (r, count, first, step) => { t.push(FILL, r, count & 255, count >> 8, first & 255, step & 255); },
    // the builder's accesses (engine-seq.mjs): a command waits until the engine is free (unless noWait), a mode write waits for the record clear (SC5); reads of $52 are not kept (they hold the busy bit: SC4)
    items: (items, { noWait = false } = {}) => {
      for (const it of items) {
        if (it.op === 'W') { L.w(it.reg, it.val); if (it.reg === VID.mode) L.delay(60); if (it.reg === VID.command && !noWait) L.wait(); }
        else if (it.reg === VID.command) L.drop(it.reg); else L.r(it.reg);
      }
    },
  };
  return L;
}
const boxParams = (x, y, w, h, p15 = 0) => { const p = new Array(16).fill(0), w16 = (at, v) => { p[at] = v & 255; p[at + 1] = v >> 8; }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); p[15] = p15; return p; };
const box = (L, ...a) => { L.w(VID.pindex, 0); for (const v of boxParams(...a)) L.w(VID.pdata, v); L.w(VID.command, 4); };

// join: the C2 script (every kind of command, mode changes, palette), then the CPU's own access to video memory through slot 5 ($48 = 2), register reads at the gateway, and a window record read right after a command (the wait)
function joinProgram() {
  const L = list();
  L.items(c2Script().items);
  for (const r of [VID.version, VID.mode, 0x7F, VID.banks, VID.ramBanks, VID.windowBase]) L.r(r);
  L.r(0x04);
  L.w(VID.mode, 4); L.delay(60);
  // video memory through slot 5: register $15 = $E0 shows bank $48; bytes written and read back
  L.w(VID.windowBase, 2); L.w(0x15, 0xE0);
  for (const [a, v] of [[0xA000, 0x12], [0xA001, 0x34], [0xB234, 0x56], [0xBFFF, 0x78]]) L.poke(a, v);
  for (const a of [0xA000, 0xA001, 0xB234, 0xBFFF, 0xA002]) L.peek(a);
  L.w(VID.windowBase, 0); L.peek(0xA000); L.peek(0xB234);
  L.w(0x15, 0xFF); L.peek(0xA000);
  // the wait (F-153): window record byte 0 written, a long box started, $55 read at once (the CPU is held until the engine is free; a byte taken early is the version read before)
  L.w(VID.window, 0); L.w(VID.rindex, 0); L.w(VID.rdata, 0x5A); L.w(VID.rindex, 0);
  L.r(VID.version); box(L, 0, 0, 512, 192); L.r(VID.rdata); L.wait();
  return L.t;
}
// door: a palette entry set, then the start-up door (JP $0D31, NEW): the palette is the reset one again
function doorProgram() {
  const L = list();
  L.w(VID.entry, 5); for (const v of [1, 2, 3]) L.w(VID.colour, v);
  L.w(VID.windowBase, 3); L.jump(0x0D31);
  return L.t;
}
// DMA (F-154): mode M; DMA_GOES times (a box over the whole picture started, when the engine works, then a DMA of DMA_LEN bytes from $A000 to added memory), then DMAs back to $B000 (stock RAM above $8000, in the SDRAM: below it the target is display RAM, whose paced bytes never give up a read)
const le3 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
function dmaProgram({ mode, engine }) {
  const L = list();
  L.w(VID.mode, mode); L.delay(60);
  const go = (sp, src, tp, tgt, len) => { L.w(0xF2, 0); for (const b of [sp, ...le3(src), tp, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b); L.w(0xF1, 1); L.r(0xF1); };
  for (let k = 0; k < DMA_GOES; k++) {
    if (engine) { L.wait(); box(L, 0, 0, mode >= 3 ? 512 : 256, 192, k & 1); }
    go(0, DMA_SRC + k, 1, 1100 * k, DMA_LEN);
  }
  for (let k = 0; k < 3; k++) go(1, 1100 * k * 4, 0, DMA_DST + DMA_LEN * k, DMA_LEN);
  L.wait();
  return L.t;
}
// short goes (mid review finding 1): mode M (1-4), goes of 16, 40 and 128 bytes from $A000 to stock RAM at $D000, at places swept over the picture (a delay before each), the last target byte read by the instruction
// after the go. A CPU that runs on before the movers have finished reads the byte the target held before (another source offset's).
export const SHORT_SIZES = [16, 40, 128], SHORT_GOES = 24;
function shortProgram(mode) {
  const L = list();
  L.w(VID.mode, mode); L.delay(60);
  let k = 0;
  for (const len of SHORT_SIZES) for (let i = 0; i < SHORT_GOES; i++, k++) {
    const tgt = 0xD000 + (k % 16) * 256, src = DMA_SRC + ((k * 7) % 64);
    L.w(0xF2, 0); for (const b of [0, ...le3(src), 0, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b);
    L.delay((k * 37) % 251 + 1);
    L.goRead(tgt + len - 1);
  }
  L.wait();
  return L.t;
}
// mid review finding 2 (F-212): mode 4 or 2, goes of 4,096 bytes from SDRAM ($A000) into display RAM at $6000: the movers keep the lab's time, and no line is late
function lateProgram(mode = 4) {
  const L = list();
  L.w(VID.mode, mode); L.delay(60);
  for (let k = 0; k < 12; k++) { L.w(0xF2, 0); for (const b of [0, ...le3(DMA_SRC + k), 0, ...le3(0x6000), ...le3(4096), 0]) L.w(0xF3, b); L.delay((k * 61) % 251 + 1); L.goRead(0x6000 + 4095); L.peek(0x6000 + (k * 341)); }
  L.wait();
  return L.t;
}
// R3b: the DMA to and from video memory (place 2). Mode 0 or 4/6, $08 = setting. With the engine (modes 4, 6) a box over the whole picture is started before the goes marked e: the go must wait for it. The last target
// byte of a copy into stock RAM is read by the instruction after the go.
function dmaVideoProgram({ mode, setting = 0 }) {
  const L = list(), stock = 0, added = 1, video = 2, fill = 4;
  L.w(0x08, setting);
  if (mode) { L.w(VID.mode, mode); L.delay(60); }
  const set = (sp, src, tp, tgt, len) => { L.w(0xF2, 0); for (const b of [sp, ...le3(src), tp, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b); };
  const go = (sp, src, tp, tgt, len) => { set(sp, src, tp, tgt, len); for (let n = 0; n < Math.max(1, Math.ceil(len / 4096)); n++) L.w(0xF1, 1); L.r(0xF1); };
  const engine = (k) => { if (mode) { L.wait(); box(L, 0, 0, 512, 192, k & 1); } };
  go(fill, 0x5A, video, 100000, 6000);
  go(stock, DMA_SRC, video, 3, DMA_LEN);                                    // an odd start
  // the box draws its rows from the top, so the goes use its last rows, and the descriptor is set before the box is started
  const low = mode === 4 ? 256 * 188 : 512 * 188;
  const goe = (k, sp, src, tp, tgt, len) => { set(sp, src, tp, tgt, len); engine(k); L.w(0xF1, 1); L.r(0xF1); };
  goe(0, video, low, stock, DMA_DST, DMA_LEN);                              // reads what the box draws: waits for it
  goe(1, stock, DMA_SRC, video, low + 1, DMA_LEN);                          // writes where the box draws: waits for it
  goe(0, video, low, added, 9000, 3000);
  go(video, 0, video, 200000, 9000); go(video, 200000, video, 200100, 8000);  // overlapping upwards: from the top down
  go(video, 200100, video, 200000, 5000);
  go(added, 9000, video, 524288 - 3000, 3000);                              // to the last byte of video memory
  go(video, 524288 - 3000, stock, DMA_DST + DMA_LEN, DMA_LEN);
  go(stock, DMA_SRC + 5, video, 300001, 1);
  set(video, low, stock, DMA_DST + 2 * DMA_LEN, DMA_LEN); engine(1); L.goRead(DMA_DST + 3 * DMA_LEN - 1);
  go(video, 524288 - 16, stock, DMA_DST, 17);                               // past the end: error 2
  go(stock, DMA_SRC, video, 524288, 1);                                     // starts beyond video memory: error 1
  L.wait();
  return L.t;
}
// R3b review: goes of 1, 8 and 15 bytes to and from video memory while a box is being drawn, above 1x (setting 1, 2, 3 = 2x, 4x, 8x): a short piece that waits must not hold the engine back
export const DMA_VID_SHORT = [1, 8, 15];
function dmaShortVideoProgram(setting) {
  const L = list(), stock = 0, video = 2, low = 512 * 188;
  L.w(0x08, setting); L.w(VID.mode, 6); L.delay(60);
  const goe = (k, sp, src, tp, tgt, len) => { L.w(0xF2, 0); for (const b of [sp, ...le3(src), tp, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b); L.wait(); box(L, 0, 0, 512, 192, k & 1); L.w(0xF1, 1); L.r(0xF1); };
  DMA_VID_SHORT.forEach((len, i) => {
    goe(0, video, low + 64 * i, stock, DMA_DST + 32 * i, len);              // reads what the box draws
    goe(1, stock, DMA_SRC + i, video, low + 64 * i + 33, len);              // writes where the box draws
  });
  L.wait();
  return L.t;
}
// speed (F-155): the same commands (boxes, a copy, letters, the two asks), one at a time, the CPU polling $52; $08 = setting (2 = 4x, 1 = 2x, 0 = 1x); mode 1 or 0
function speedProgram({ mode, setting }) {
  const L = list();
  const b = builder();
  L.w(0x08, setting);
  if (mode) { b.setMode(mode); }
  b.selWin(0);
  const pats = (i) => Array.from({ length: 8 }, (_, j) => (i * 29 + j * 71 + 3) & 255);
  for (let i = 0; i < 4; i++) { b.params(16, [...pats(i), 2 + i, 2, 5, 2, i & 2]); b.command(10, {}); }
  const boxB = (x, y, w, h, p15) => { b.params(0, boxParams(x, y, w, h, p15)); b.command(4, {}); };
  boxB(0, 8, 96, 40, 1); boxB(40, 20, 100, 30, 0); boxB(0, 0, 256, 192, 0);
  { const p = boxParams(0, 8, 100, 24); p[8] = 100; p[10] = 60; b.params(0, p); b.command(5, {}); }
  for (const [c, x, y] of [[13, 3, 2], [12, 9, 9]]) { b.params(0, [x, 0, y, 0]); b.command(QCODE[c], {}); b.W(REG.aindex, 0); for (let i = 0; i < 8; i++) b.R(REG.adata); }
  // in mode 0 the status after each command is kept too (refused, never busy: the same in JS), so the results show what became of it
  if (mode) L.items(b.items);
  else for (const it of b.items) { L.items([it]); if (it.op === 'W' && it.reg === VID.command) L.r(VID.command); }
  return L.t;
}

// ---- R1 (SCLD 2 rest plan section 8): the second picture, the camera, FLASH. Video memory is filled with other bytes by the bench (--sc-fill) and by the reference, so both pictures hold something at once.
// A step: the state is written, 2 frames pass, MARK gets the step's number and one more frame passes before the next step writes: the frame in which MARK is written is stable, and it is the reference's picture.
const s16 = (v) => [v & 255, (v >> 8) & 255];
function r1Steps(L) {
  let k = 0;
  return { step: (hold = 0) => { L.frames(2); L.poke(MARK, ++k); L.frames(hold || 1); if (hold) { L.poke(MARK, 0); L.frames(1); } } };
}
const view = (L, x, y) => { const [xl, xh] = s16(x), [yl, yh] = s16(y); L.w(0x68, xl); L.w(0x69, xh); L.w(0x6A, yl); L.w(0x6B, yh); };
export const CAMERA_VALUES = [0, 1, 7, -1, 175, 176, 177, 367, 368, 32767, -32768];
// camera: x and y through the edge values in modes 1-4, one value pair a step (x and y from the list, shifted against each other)
function cameraProgram(mode) {
  const L = list(), s = r1Steps(L), v = CAMERA_VALUES;
  L.w(VID.mode, mode); L.delay(60);
  v.forEach((y, i) => { view(L, v[(i + 3) % v.length], y); s.step(); });
  for (const r of [0x68, 0x69, 0x6A, 0x6B]) L.r(r);
  return L.t;
}
// latch: $46 written at lines 38, 39 and 40, with "with flip" off and on, and offsets with "with flip" on and no new $46; the reference compares the frames in which the picture changes
function latchProgram() {
  const L = list();
  L.w(VID.mode, 1); L.delay(60); L.frames(3); L.poke(MARK, 1);
  let p = 0;
  for (const flip of [0, 4]) {
    L.w(0x64, flip);
    for (const line of [38, 39, 40, 100, 37]) { L.frames(1); L.line(line); L.w(0x46, p ^= 1); L.r(0x46); L.frames(3); }
  }
  // "with flip": the offsets wait for a frame that also shows a new picture
  L.w(0x64, 4); view(L, 16, 24); L.frames(3); L.w(0x46, p ^= 1); L.frames(3); view(L, 40, 3); L.frames(3); L.w(0x64, 0); L.frames(3);
  L.w(0x64, 3); L.r(0x64); L.frames(2); L.r(0x64);               // "go" clears itself at the latch
  L.poke(MARK, 2); L.frames(2);
  return L.t;
}
// G1 (tests/fpga-scld2g.mjs flip): $52 bit 5 is "flip pending": set by a write of $46 (also of the picture shown), not cleared by reading, cleared at line 39 and by a mode write
function flipProgram() {
  const L = list();
  L.w(VID.mode, 1); L.delay(60); L.frames(2); L.r(VID.command);
  let p = 0;
  for (const line of [38, 39, 40, 100, 37, 200]) { L.frames(1); L.line(line); L.w(0x46, p ^= 1); L.r(VID.command); L.r(VID.command); L.frames(2); L.r(VID.command); }
  L.line(100); L.w(0x46, p); L.r(VID.command);                    // the picture shown: still pending
  L.w(VID.mode, 2); L.delay(60); L.r(VID.command);                // a mode write clears it
  return L.t;
}
// G (tests/fpga-scld2g.mjs draw): the drawing commands from the Z80: boxes with every operation, lines and points under the colour rule, FILL by both rules, a FILL stopped at once (nothing painted,
// answer 2), a $46 write and a parameter write while a FILL runs (both wait), then on the whole picture. Each step's picture is compared.
function drawProgram(mode) {
  const L = list(), s = r1Steps(L), b = builder();
  const lo = (v) => v & 255, hi = (v) => (v >> 8) & 255, two = (v) => [lo(v), hi(v)];
  const W = mode >= 3 ? 512 : 256, H = mode >= 5 ? 384 : 192;
  const run = () => { L.items(b.items.splice(0)); L.wait(); };
  const colours = (ink, paper, flags = 0) => b.winBytes(0, 6, [ink, paper, flags]);
  const box = (x, y, w, h, p15) => { b.params(0, [...two(x), ...two(y), ...two(w), ...two(h)]); b.params(15, [p15]); b.command(4, {}); };
  const line = (x, y, x1, y1, p15) => { b.params(0, [...two(x), ...two(y)]); b.params(8, [...two(x1), ...two(y1), 0, 0, 0, p15]); b.command(7, {}); };
  const point = (x, y, p15) => { b.params(0, [...two(x), ...two(y)]); b.params(15, [p15]); b.command(8, {}); };
  const fill = (x, y, p15) => { b.params(0, [...two(x), ...two(y)]); b.params(15, [p15]); b.command(12, {}); };
  const answer = () => { L.w(0x56, 0); L.r(0x57); L.r(0x56); L.drop(VID.command); };
  b.setMode(mode); b.selWin(0); colours(1, 7); b.command(1, {}); run();
  b.winBytes(2, 0, [6, 5, 6, 4, 0, 0, 2, 5, 0]); b.selWin(0); run();
  colours(2, 6, 4); box(20, 12, 90, 50, 16); box(130, 9, 61, 43, 18); box(40, 80, 80, 60, 2); run();
  colours(5, 1); box(60, 30, 120, 70, 4); box(100, 100, 64, 40, 8); box(33, 90, 50, 30, 6); box(3, 3, 8, 8, 12); run(); s.step(1);
  for (let i = 0; i < 12; i++) { colours(i & 7, (i + 3) & 7, i & 4); line(10 + 17 * i, 5, W - 20 - 13 * i, H - 9, 2); point(7 * i, H - 4, 2); }   /* no FLASH: its phase follows the frame count, which FILL's longer time on the board shifts */
  run(); s.step(1);
  const circle = (x, y, rad, p15) => { b.params(0, [...two(x), ...two(y), ...two(rad)]); b.params(15, [p15]); b.command(14, {}); };
  colours(3, 1); circle(W >> 1, H >> 1, 70, 2); circle(30, 30, 45, 0); circle(W - 1, 0, 33, 2); circle(50, H - 20, 0, 2); circle(90, 90, -5, 2); circle(W >> 2, H >> 2, 1, 2); run(); L.r(VID.version); s.step(1);
  // FILL: rule A with the colour rule, rule B, paint in paper; the answers
  colours(4, 7); fill(2, 2, 2); run(); answer(); s.step(1);
  colours(3, 5); fill(75, 30, 32); run(); answer(); s.step(1);
  colours(0, 2); fill(W - 3, H - 2, 3); run(); answer(); fill(-1, 4, 0); run(); answer(); s.step(1);
  // stopped at once: nothing painted
  colours(6, 1); b.command(1, {}); run(); fill(W >> 1, H >> 1, 2); L.items(b.items.splice(0), { noWait: true }); L.w(VID.command, 0); L.wait(); answer(); s.step(1);
  // a $46 write and a parameter write while a FILL runs
  colours(2, 5); fill(5, 5, 2); L.items(b.items.splice(0), { noWait: true }); L.w(0x46, 1); L.r(0x46); L.drop(VID.command); L.wait(); answer();
  colours(1, 4); fill(9, 9, 3); L.items(b.items.splice(0), { noWait: true }); L.w(VID.pindex, 3); L.drop(VID.command); L.wait(); answer(); L.w(0x46, 0); s.step(1);
  return L.t;
}
// flash: records with FLASH on some cells, both phases, 16 and 256 colours, with an offset, on both pictures
function flashProgram() {
  const L = list(), s = r1Steps(L);
  for (const mode of [1, 2, 4, 3]) {
    L.w(VID.mode, mode); L.delay(60);
    const cells = mode >= 3 ? 1536 : 768;
    for (const p of [0, 1]) { L.w(0x47, p); L.w(0x5B, 0); L.fill(0x5C, 3 * cells, p * 5 + 1, mode === 1 || mode === 3 ? 27 : 89); }
    L.w(0x46, 0); view(L, 0, 0); s.step(34);
    L.w(0x46, 1); view(L, 11, 13); s.step(34);
  }
  return L.t;
}
// records: $5B and $5C round the drawn picture's records on both pictures, the wrap at the mode's cells, a mode write clearing both; the other registers of R1 read back
function recordsProgram() {
  const L = list();
  const rd = (n) => { for (let i = 0; i < n; i++) L.r(0x5C); };
  for (const mode of [2, 4]) {
    const cells = mode >= 3 ? 1536 : 768;
    L.w(VID.mode, mode); L.delay(60);
    for (const p of [0, 1]) { L.w(0x47, p); L.w(0x5B, 0); L.fill(0x5C, 90, p * 100 + 3, 7); }
    for (const p of [0, 1]) { L.w(0x47, p); L.w(0x5B, 0); rd(48); }
    // the wrap: past the last cell the next access is cell 0 again
    L.w(0x47, 1); L.w(0x5B, 0); L.fill(0x5C, 3 * cells, 9, 11); L.fill(0x5C, 6, 200, 1); L.w(0x5B, 0); rd(12);
    L.w(VID.mode, mode); L.delay(60);
    for (const p of [0, 1]) { L.w(0x47, p); rd(9); }
  }
  L.w(VID.mode, 0); L.delay(60); L.w(0x5B, 0); L.fill(0x5C, 2304, 1, 3); L.fill(0x5C, 3, 77, 0); L.w(0x5B, 0); rd(6);
  for (const set of [0, 1]) { L.w(VID.regset, set); L.r(0x5D); L.w(0x5D, 2 + set); L.r(0x5D); }
  L.w(VID.regset, 0); L.r(0x5D); L.w(VID.regset, 1); L.r(0x5D); L.w(VID.regset, 0);
  view(L, -300, 500); for (const r of [0x68, 0x69, 0x6A, 0x6B, 0x46, 0x47, 0x5B]) L.r(r);
  L.w(VID.mode, 1); L.delay(60); for (const r of [0x68, 0x69, 0x6A, 0x6B, 0x46, 0x47, 0x5D, 0x64]) L.r(r);
  return L.t;
}
// draw1: the engine draws on picture 1 (letters, boxes, a copy), a keyed copy and a copy from the other picture both ways, the records of picture 1 read back, then both pictures shown
function draw1Program() {
  const L = list(), b = builder();
  const lo = (v) => v & 255, hi = (v) => (v >> 8) & 255;
  const params = (x, y, w, h, tx = 0, ty = 0, p12 = 0, p14 = 0, p15 = 0) => { const p = new Array(16).fill(0), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); w16(8, tx); w16(10, ty); p[12] = p12; p[14] = p14; p[15] = p15; return p; };
  const cmd = (n, p) => { b.params(0, p); b.command(n, {}); };
  for (const mode of [2, 3]) {
    b.setMode(mode); b.selWin(0); b.setDrawn(1);
    for (let i = 0; i < 24; i++) { b.params(16, [...Array.from({ length: 8 }, (_, j) => (i * 29 + j * 71 + 3) & 255), i, 2 + (i & 3), 5, 2, i & 2]); b.command(10, {}); }
    cmd(4, params(0, 40, 90, 30, 0, 0, 0, 0, 1)); cmd(5, params(0, 16, 120, 24, 40, 100));
    b.setDrawn(0); cmd(4, params(8, 8, 64, 48, 0, 0, 0, 0, 1));
    cmd(6, params(0, 16, 100, 40, 90, 120, 5, 0x81)); cmd(5, params(0, 40, 80, 32, 128, 60, 0, 0x81));
    b.setDrawn(1); cmd(5, params(8, 8, 64, 48, 150, 130, 0, 0x80));
    if (mode === 2) { L.items(b.items.splice(0)); L.wait(); L.w(0x47, 1); L.w(0x5B, 0); for (let i = 0; i < 240; i++) L.r(0x5C); }
  }
  L.items(b.items.splice(0)); L.wait();
  L.w(0x47, 1); L.w(0x5B, 0); for (let i = 0; i < 240; i++) L.r(0x5C);
  const s = r1Steps(L);
  L.w(0x46, 1); s.step();
  L.w(0x46, 0); s.step();
  return L.t;
}

// W1: mode M, full boxes running (not waited for), the CPU going on at speed beside them (its program and table are in the SDRAM), DMAs of DMA_LEN bytes both ways while the engine works, $52 polled; the speed set to
// 1x and back in the middle of the picture
function busyProgram(mode) {
  const L = list();
  L.w(VID.mode, mode); L.delay(60);
  const go = (sp, src, tp, tgt, len) => { L.w(0xF2, 0); for (const b of [sp, ...le3(src), tp, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b); L.w(0xF1, 1); };
  for (let k = 0; k < 8; k++) {
    L.wait(); box(L, 0, 0, mode >= 3 ? 512 : 256, 192, k & 1);
    go(0, DMA_SRC + k, 1, 1100 * k, DMA_LEN);
    for (let i = 0; i < 40; i++) { L.poke(0xD000 + i, i * 7 + k); L.peek(0xD000 + i); }
    L.line(100); L.w(0x08, 0); L.delay(3); L.w(0x08, 2);
    go(1, 1100 * k * 4, 0, DMA_DST + DMA_LEN * (k % 3), DMA_LEN);
  }
  L.wait();
  return L.t;
}
const dmaGo = (L, sp, src, tp, tgt, len) => { L.w(0xF2, 0); for (const b of [sp, ...le3(src), tp, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b); L.w(0xF1, 1); };
// W1 (review 5): mode 4, a 4,096-byte fill and a display RAM to added memory DMA (only writes to the SDRAM) with boxes running; read back to stock RAM
function fillProgram() {
  const L = list();
  L.w(VID.mode, 4); L.delay(60);
  for (let k = 0; k < 6; k++) {
    L.wait(); box(L, 0, 0, 512, 192, k & 1);
    dmaGo(L, 4, 0x30 + k, 1, 0x2000 + 4096 * k, 4096);
    dmaGo(L, 0, 0x4000, 1, 0x10000 + 4096 * k, 4096);
    dmaGo(L, 4, 0xA0 + k, 1, 0x2000 + 4096 * k + 100, 4096);
    dmaGo(L, 1, 0x2000 + 4096 * k + 90, 0, DMA_DST + 100 * k, 100);
  }
  L.wait();
  return L.t;
}
// W1 (review 2): mode 4, many goes of 8 and 12 bytes (short pieces) with full boxes running
function tinyProgram() {
  const L = list();
  L.w(VID.mode, 4); L.delay(60);
  for (let k = 0; k < 60; k++) {      // (the table stays below the targets at $D000)
    if (k % 12 === 0) { L.wait(); box(L, 0, 0, 512, 192, k & 1); }
    L.w(0xF2, 0); for (const b of [0, ...le3(DMA_SRC + (k % 64)), 0, ...le3(0xD000 + (k % 16) * 256), ...le3(k & 1 ? 12 : 8), 0]) L.w(0xF3, b);      // goRead is the go
    L.delay((k * 37) % 61 + 1);
    L.goRead(0xD000 + (k % 16) * 256 + (k & 1 ? 11 : 7));
  }
  L.wait();
  return L.t;
}
// W1 (review 4): from mode 4 to mode 0 and at once a DMA, its last target byte read straight after the go
function mode0Program() {
  const L = list();
  for (let k = 0; k < 16; k++) {
    const tgt = 0xD000 + (k % 8) * 256, len = k & 1 ? 256 : 24;
    L.w(VID.mode, 4); L.delay(60); L.frames(1);
    L.w(0xF2, 0); for (const b of [0, ...le3(DMA_SRC + k), 0, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b);      // the descriptor first: the go follows the switch at once
    L.line(40 + k * 9);
    L.w(VID.mode, 0);
    L.goRead(tgt + len - 1);                                                                                      // (goRead is the go itself)
  }
  // fpga/stuck/W1-1.md: the go inside the display's left-over fetch, goes of 16, 24 and 64 bytes, lines 40 to 175; the target's old last byte is set to differ from the new one
  const pat = pattern(DMA_LEN + 64);
  for (let k = 0; k < 16; k++) {
    const len = [16, 24, 64][k % 3], tgt = 0xD000 + (k % 8) * 256, last = tgt + len - 1;
    L.w(VID.mode, 4); L.delay(60); L.frames(1);
    L.poke(last, pat[k + len - 1] ^ 0xFF);
    L.w(0xF2, 0); for (const b of [0, ...le3(DMA_SRC + k), 0, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b);
    L.tight(40 + k * 9, last);
  }
  L.wait();
  return L.t;
}
// R3a review: as w1-mode0's second half, the switch to mode 0 and the go tied to the start of a line by the program itself, goes of 12, 16 and 24 bytes
function mode0tProgram() {      // 'w1-mode0t'
  const L = list(), pat = pattern(DMA_LEN + 64);
  for (let k = 0; k < 48; k++) {
    const len = [12, 16, 12, 24][k & 3], tgt = 0xD000 + (k % 8) * 256, last = tgt + len - 1;
    L.w(VID.mode, 4); L.delay(60); L.frames(1);
    L.poke(last, pat[(k % 40) + len - 1] ^ 0xFF);
    L.w(0xF2, 0); for (const b of [0, ...le3(DMA_SRC + (k % 40)), 0, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b);
    L.delay((k * 7) % 30 + 1);
    L.tight0(40 + (k * 5) % 130, 13, last);      // 13: at 1x the go falls inside the left-over fetch in more than half of the goes
  }
  L.wait();
  return L.t;
}
// W1 code review 1: mode M, speed setting S ($08): boxes of 4, 8, 16 and 64 dots, one line, $52 polled. The box's last byte (video memory through slot 5) is set to another value first and then read at once,
// or written at once ($3C, which the engine's older write must not take away). Modes 1 and 3 hold two dots a byte.
export const FREE_WIDTHS = [4, 8, 16, 64], FREE_READS = 150, FREE_WRITES = 60;
function freeProgram(mode, setting) {
  const L = list();
  L.w(0x08, setting); L.w(VID.mode, mode); L.delay(60); L.w(VID.windowBase, 0); L.w(0x15, 0xE0);                     // slot 5 shows video memory from 0: where the box's line lies
  for (const w of FREE_WIDTHS) {
    const last = 0xA000 + (mode & 1 ? w >> 1 : w) - 1;
    L.wait(); L.w(VID.pindex, 0); for (const v of boxParams(0, 0, w, 1, 1)) L.w(VID.pdata, v);
    L.spin(last, FREE_READS); L.spinw(last, FREE_WRITES);
  }
  L.wait();
  return L.t;
}
// R5 (tests/fpga-scld2r5.mjs): windows 2-7 open (overlapping, past the picture's edge), every command in window 0 and in them, a window moved and one closed; then the sprite questions $83 and $84,
// $83 answering zeros (no sprite is shown) and $84 the overlap of two hidden sprites.
function windowsProgram(mode) {
  const L = list(), b = builder();
  const lo = (v) => v & 255, hi = (v) => (v >> 8) & 255;
  const cols = mode >= 3 ? 64 : 32, rows = mode >= 5 ? 48 : 24, W = cols * 8, H = rows * 8;
  const params = (x, y, w, h, tx = 0, ty = 0, p12 = 0, p13 = 0, p14 = 0, p15 = 0) => { const p = new Array(16).fill(0), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); w16(8, tx); w16(10, ty); p[12] = p12; p[13] = p13; p[14] = p14; p[15] = p15; return p; };
  const cmd = (n, p) => { if (p) b.params(0, p); b.command(n, {}); };
  const pat = (i) => Array.from({ length: 8 }, (_, j) => (i * 29 + j * 71 + 3) & 255);
  const letter = (i, col, row) => { b.params(16, [...pat(i), col & 255, row & 255, i & 15, (i + 5) & 15, i & 2]); b.command(10, {}); };
  const open = (n, l, t, w, h, flags = 0) => b.winBytes(n, 0, [l, t, w, h, 0, 0, n, 9 - n, flags]);
  // window 0: everything it can draw, over the open windows
  const back = (k) => {
    b.selWin(0);
    cmd(4, params(4 + k, 4, W - 9, H - 7, 0, 0, 0, 0, 0, k & 1));
    for (let i = 0; i < 24; i++) letter(i + k, (i * 7 + k) % cols, (i * 5 + k) % rows);
    for (let i = 0; i < 6; i++) cmd(7, params(i * 37 + k, 0, 0, 0, W - i * 41, H - 1, 0, 0, i & 1));
    for (let i = 0; i < 12; i++) cmd(8, params((i * 43 + k) % W, (i * 17 + 3) % H, 0, 0));
    cmd(5, params(0, 0, W >> 1, 56, 24, 40));                                   // whole bytes and records, overlapping
    cmd(5, params(17, 9, 90, 30, 41, 61));                                       // the pixel path
    cmd(6, params(0, 16, 100, 40, 90, 70, 5));
    cmd(5, params(8, 8, 120, 64, 8, 24));
  };
  b.setMode(mode);
  open(2, 3, 2, 10, 5, 0x10); open(3, 9, 4, 8, 8); open(4, cols - 4, rows - 3, 10, 10); open(5, 0, rows - 6, 13, 3); open(6, 20, 1, 1, 1); open(7, cols + 3, 2, 4, 4);
  b.selWin(0); cmd(1); back(0);
  for (const n of [2, 3, 4, 5, 6]) {
    b.selWin(n); cmd(1); cmd(4, params(3, 3, 30, 12, 0, 0, 0, 0, 0, 1));
    letter(n, 0, 0); letter(n + 1, 1, 1);
    cmd(7, params(0, 0, 0, 0, 90, 50, 0, 0, 1)); cmd(8, params(5, 6, 0, 0));
    cmd(5, params(0, 0, 48, 24, 9, 9)); cmd(2, params(0, 0, 0, 0, 0, 0, 0, 1));
  }
  b.selWin(2); for (let i = 0; i < 70; i++) { if (i % 10 === 0) b.params(16, pat(i)); b.command(3, {}); }  // letters at window 2's cursor: it wraps and scrolls itself
  b.selWin(0); cmd(2, params(0, 0, 0, 0, 0, 0, 0, 1)); cmd(2, params(0, 0, 0, 0, 0, 0, 0, 3));
  // a window moved (left and top alone), one closed (width 0), one resized (height alone): window 0 keeps out of the new places only
  b.winBytes(3, 0, [1, 12]); b.winBytes(2, 2, [0]); b.winBytes(5, 3, [5]);
  back(1); b.selWin(0); cmd(2, params(0, 0, 0, 0, 0, 0, 0, 2));
  cmd(11, [...params(40, 30, 0, 0).slice(0, 8), 7]);
  const ask = (n, x, y) => { cmd(QCODE[n], params(x, y, 0, 0).slice(0, 4)); b.W(REG.aindex, 0); for (let i = 0; i < 9; i++) b.R(REG.adata); };
  ask(13, 3, 2);
  for (const q of [0x83, 0x84]) { b.command(QCODE[13], {}); b.command(q, {}); for (let i = 0; i < 16; i++) b.R(REG.adata); b.R(REG.aindex); }
  L.items(b.items.splice(0)); L.wait();
  L.w(0x5B, 0); for (let i = 0; i < 1200; i++) L.r(0x5C);                       // the records of the first cells
  return L.t;
}

// R2 (tests/fpga-scld2r2.mjs): sprites on the connected machine. The shapes are what the bench fills video memory with. Records written through $60/$61; $83 asked twice, two frames apart, over a standing picture
const spriteRecords = (L, rec) => { L.w(0x60, 0); for (let n = 0; n < 64; n++) { const [x, y, shape, flags] = rec(n); for (const v of [x & 255, (x >> 8) & 255, y & 255, (y >> 8) & 255, shape, flags, 0, 0]) L.w(0x61, v); } };
const askTouches = (L) => { L.w(VID.command, 0x83); L.frames(2); L.w(VID.command, 0x83); for (let i = 0; i < 16; i++) L.r(VID.adata); L.r(VID.aindex); };
function spriteProgram(mode) {
  const L = list(), s = r1Steps(L), wide = mode >= 3 ? 2 : 1, tall = mode >= 5 ? 2 : 1;      // modes 5 and 6: 368 lines of sprites
  L.w(VID.mode, mode); L.delay(60); L.w(0x62, 0); L.w(0x63, 0);
  // 17 on a line, pairs that meet, both mirrors, the edges
  spriteRecords(L, (n) => n < 17 ? [n * 13 * wide, 40 * tall + (tall - 1), n, 1 + 2 * (n & 3)] : [((n * 37) % 270 - 8) * wide, (56 + ((n * 23) % 136)) * tall + (n & (tall - 1)), n, n & 7 ? 1 + 2 * (n & 3) : 0]);
  L.w(0x64, 3); s.step(); askTouches(L);
  L.r(0x64); L.r(0x60); L.r(0x61); L.r(0x62); L.r(0x63);
  spriteRecords(L, (n) => [((n * 29) % 256) * wide, ((n * 11) % 180 - 4) * tall + (n & (tall - 1)), 63 - n, 1 + 2 * ((n >> 1) & 3)]);
  L.w(0x64, 3); s.step(); askTouches(L);
  L.w(0x68, 5); L.w(0x6A, 3); L.w(0x46, 1); L.w(0x64, 7); L.frames(1); L.w(0x46, 0); s.step(); askTouches(L);
  L.w(0x64, 0); s.step();
  askOverlaps(L);
  return L.t;
}
// $84 (F-230): shapes 200 and 201 made empty by GRAB (command 11) from outside the picture, then one dot each written by the CPU through slot 5 (video bank 54), and asked at once; then dx 1; then shape 201 emptied by
// GRAB and asked straight after command 11, the parameters being the GRAB's own ($F0, $FF: sprites 48 and 63), so the $52 write is the next thing the engine's GRAB meets: it must wait for it.
function askOverlaps(L) {
  const grab = (shape) => { L.w(VID.pindex, 0); for (const v of [0xF0, 0xFF, 0xF0, 0xFF, 0, 0, 0, 0, shape]) L.w(VID.pdata, v); L.w(VID.command, 11); };
  const ask = () => { L.w(VID.pindex, 0); L.w(VID.pdata, 0); L.w(VID.pdata, 1); L.w(VID.command, 0x84); L.w(VID.aindex, 0); for (let i = 0; i < 3; i++) L.r(VID.adata); L.r(VID.aindex); };
  const place = (x1) => { L.w(0x60, 0); for (const v of [100, 0, 80, 0, 200, 1, 0, 0, x1, 0, 80, 0, 201, 3, 0, 0]) L.w(0x61, v); };
  grab(200); grab(201); L.wait();
  place(100); ask();
  L.w(VID.windowBase, 54); L.w(0x15, 0xE0);
  L.poke(0xA800 + 3 * 16 + 5, 7); L.poke(0xA900 + 3 * 16 + 10, 7); ask();      // shape 201 is mirrored: its column 10 is shown at column 5
  place(101); ask(); place(100); ask();
  L.w(0x15, 0xFF);
  // at 8x, so that the engine is still writing when the question is asked: a dot in the last row of both shapes, records 48 and 63, then GRAB and the question with no parameter written between
  L.w(0x15, 0xE0); L.poke(0xA800 + 15 * 16 + 5, 7); L.poke(0xA900 + 15 * 16 + 5, 7); L.w(0x15, 0xFF);
  for (const [n, shape] of [[48, 200], [63, 201]]) { L.w(0x60, n); for (const v of [100, 0, 80, 0, shape, 1]) L.w(0x61, v); }
  L.w(0x08, 3); grab(201); L.w(VID.command, 0x84); L.w(VID.aindex, 0); for (let i = 0; i < 2; i++) L.r(VID.adata);
}
// R2 load: mode 4, four bands of 16 sprites (16 on every line of a band), the CPU reading SDRAM without a pause, engine copies and DMA into display RAM; no line may be late, no sprite line unfinished
function spriteLoadProgram(setting, mode = 4) {
  const L = list();
  L.w(0x08, setting); L.w(VID.mode, mode); L.delay(60); L.w(0x62, 0);
  spriteRecords(L, (n) => [(n & 15) * 31, 16 + (mode >= 5 ? 88 : 44) * (n >> 4), n, 1 + 2 * (n & 3)]);
  // shape 200 emptied (GRAB from outside the picture) for sprite 63, which $84 asks about below
  L.w(VID.pindex, 0); for (const v of [0xF0, 0xFF, 0xF0, 0xFF, 0, 0, 0, 0, 200]) L.w(VID.pdata, v); L.w(VID.command, 11); L.wait();
  L.w(0x60, 63); for (const v of [15 * 31, 0, 16 + (mode >= 5 ? 88 : 44) * 3, 0, 200, 7]) L.w(0x61, v);
  L.w(0x64, 3); L.frames(2);
  for (let k = 0; k < 16; k++) {
    L.wait(); L.w(VID.pindex, 0); const p = boxParams(k, k, 400, 100, k & 1); p[8] = 64; p[10] = 80; for (const v of p) L.w(VID.pdata, v); L.w(VID.command, 5);
    dmaGo(L, 0, DMA_SRC + k, 0, 0x6000, 4096);
    for (let i = 0; i < 24; i++) { L.delay(255); L.peek(0xA000 + i * 64 + k); L.poke(0xB000 + i + k * 24, i + k); }      // the CPU's code, data and table are in the SDRAM: it reads it all the while
    // $84 (F-230): the empty sprite against itself, so all 16 rows of both are fetched through the real memory port and compared, in modes 5 and 6 too (load56)
    L.w(VID.pindex, 0); L.w(VID.pdata, 63); L.w(VID.pdata, 63); L.w(VID.command, 0x84); L.w(VID.aindex, 0); L.r(VID.adata); L.r(VID.adata);
  }
  L.wait(); r1Steps(L).step(); askTouches(L);      // the picture at the end is compared, at every speed
  return L.t;
}

// ---- F-231: the screen watch (tests/fpga-scld2r4.mjs; fpga/SCREEN_LINK_REVIEW.md). Stock screen writes by the CPU, LDIR and the DMA with the watch on; the pictures of the marked steps (two quiet frames
// each), the records read back and video memory against core/scld2.js. FLASH is left out of the pictures' attributes (its phase depends on the frame); the records' FLASH bit is checked by cell reads.
const rng = (seed) => { let x = seed >>> 0 || 1; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x >>> 8; }; };
// n pokes into the stock screen, about a third of them colour bytes; rows: [first, last] character row
function stockPokes(L, n, seed, rows = [0, 23]) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const row = rows[0] + r() % (rows[1] - rows[0] + 1), col = r() % 32;
    if (r() % 3 === 0) L.poke(0x5800 + row * 32 + col, r() & 0x7F);
    else L.poke(0x4000 + ((row & 0x18) << 8) + ((r() & 7) << 8) + ((row & 7) << 5) + col, r());
  }
}
// a step held one frame and then cleared: the reference takes only the quiet frame's picture (the watch draws at its own pace while the next step writes); quiet: frames first, 5 in modes 5 and 6
// (a whole redraw there is more than a frame)
const quietSteps = (L, quiet = 2) => { let k = 0; return { step: () => { L.frames(quiet); L.poke(MARK, ++k); L.frames(1); L.poke(MARK, 0); L.frames(1); } }; };
const quietOf = (mode) => (mode >= 5 ? 5 : 2);
const records = (L, n) => { L.w(0x5B, 0); for (let i = 0; i < n; i++) L.r(0x5C); };
const dmaSet = (L, sp, src, tp, tgt, len) => { dmaGo(L, sp, src, tp, tgt, len); L.r(0xF1); };      // the next instruction after the DMA's hold
const winRecord = (L, n, col, row, cols, rows) => { L.w(VID.window, n); L.w(VID.rindex, 0); for (const v of [col, row, cols, rows]) L.w(VID.rdata, v); L.w(VID.window, 0); };
const watchOn = 1, watchHold = 9;
const stockByte = (col, row, y = 0) => 0x4000 + ((row & 0x18) << 8) + (y << 8) + ((row & 7) << 5) + col;
// one stock cell's 8 rows and its colour byte
const stockCell = (L, col, row, seed, attr) => { const r = rng(seed); for (let y = 0; y < 8; y++) L.poke(stockByte(col, row, y), r()); L.poke(0x5800 + row * 32 + col, attr); };
export const R4_BUSY = [];                     // the result numbers of the watch program's $52 reads beside a running FILL (the test: bit 7 set)
// one program a mode (the test runs them one by one)
function r4WatchProgram(mode) {
  const L = list(), s = quietSteps(L, quietOf(mode)), seed = mode * 100, recs = mode >= 3 ? 192 : 96;
  R4_BUSY.length = 0;
  stockPokes(L, 120, 11);
  L.w(VID.mode, mode); L.delay(60);
  L.w(0x45, watchOn);
  s.step(); records(L, recs);
  L.r(0x45); stockPokes(L, 140, seed + 1); s.step(); records(L, recs);
  dmaSet(L, 4, 0x2A, 0, 0x5800 + 200, 100); dmaSet(L, 0, DMA_SRC, 0, 0x4800 + 7, 200); dmaSet(L, 0, DMA_SRC + 3, 0, 0x4000 + 31, 40); s.step();
  L.w(0x45, watchHold); L.r(0x45); stockPokes(L, 60, seed + 2); s.step();
  L.w(0x45, watchOn); stockPokes(L, 30, seed + 3); s.step();
  L.w(0x45, 0); stockPokes(L, 40, seed + 4); s.step();
  L.w(0x45, 0xF2 | watchOn); L.r(0x45); s.step(); records(L, recs);
  L.w(0x45, watchOn);
  // windows 2 and 3 open: their cells are left, by the pokes and by a whole redraw. In modes 3 to 6 at odd cells, so that they cut a doubled character
  if (mode < 3) { winRecord(L, 2, 3, 2, 8, 5); winRecord(L, 3, 20, 10, 6, 9); winRecord(L, 4, 14, 1, 5, 4); winRecord(L, 7, 1, 15, 12, 6); }
  else { winRecord(L, 2, 7, 3, 9, 7); winRecord(L, 3, 41, 11, 13, 9); winRecord(L, 4, 29, 1, 5, 5); winRecord(L, 7, 1, 17, 23, 5); }
  stockPokes(L, 120, seed + 5); s.step();
  L.w(0x45, 0); L.w(0x45, watchOn); s.step(); records(L, recs);
  for (const n of [2, 3, 4, 7]) winRecord(L, n, 0, 0, 0, 0);
  // FILL running: the pokes beside it are drawn after it
  L.wait(); L.w(VID.pindex, 0); for (const v of boxParams(1, 100, 0, 0)) L.w(VID.pdata, v); L.w(VID.command, 12); stockPokes(L, 60, seed + 6); R4_BUSY.push(L.t.results); L.r(VID.command); L.wait(); s.step();
  // a mode write straight after pokes, a whole redraw under way: the sweep is given up and the whole screen drawn again
  L.w(0x45, 0); L.w(0x45, watchOn); stockPokes(L, 25, seed + 11); L.w(VID.mode, mode); L.delay(60); s.step(); records(L, recs);
  // the second picture: the cells marked before $47 go into picture 0
  stockPokes(L, 30, seed + 7); L.w(0x47, 1); stockPokes(L, 60, seed + 8); s.step(); records(L, recs);
  L.w(0x46, 1); s.step(); L.w(0x46, 0); L.w(0x47, 0); s.step();
  // the view: moved far (nothing in modes 1 and 2, part of the screen or nothing in modes 3 to 6), a small one moved and cut
  L.w(0x45, 0); L.w(0x58, 40); L.w(0x45, watchOn); stockPokes(L, 30, seed + 9); s.step();
  L.w(0x45, 0); L.w(0x58, 3); L.w(0x59, 2); L.w(0x45, watchOn); stockPokes(L, 50, seed + 10); s.step(); records(L, recs);
  L.w(0x58, 0); L.w(0x59, 0); s.step(); records(L, recs);          // with the watch on: followed
  L.w(VID.mode, 0); L.delay(60); stockPokes(L, 30, 7); s.step(); L.r(0x45);
  return L.t;
}
// speed: LDIR and DMA over the whole screen at 1x, 4x and 8x while the sweeps run; no write lost
function r4SpeedProgram(mode = 2) {
  const L = list(), s = quietSteps(L, quietOf(mode) + (mode >= 5 ? 1 : 0));
  L.w(VID.mode, mode); L.delay(60); L.w(0x45, watchOn); s.step();
  [0, 2, 3].forEach((setting, k) => {
    L.w(0x08, setting);
    for (let pass = 0; pass < 3; pass++) {
      L.ldir(0x0100 + 0x0700 * k + 0x131 * pass, 0x4000, 0x1800);
      for (let row = 0; row < 24; row++) { L.poke(0x5800 + row * 32, (row * 5 + k * 9 + pass * 17) & 0x7F); L.ldir(0x5800 + row * 32, 0x5801 + row * 32, 31); }
      dmaSet(L, 0, DMA_SRC + k * 11 + pass, 0, 0x4000 + 2048 * k + 100 * pass, 700);
      dmaSet(L, 4, 0x11 * (k + 1) + pass, 0, 0x5900 + 7 * pass, 64);
    }
    s.step(); records(L, 96);
    L.w(0x08, 0);
  });
  // cell 0 written again just after the frame's sweep has read it: the second value must be drawn by the next frame's (the mark is cleared before the read)
  for (let k = 0; k < 3; k++) { L.frames(2); L.poke(0x4000, 0x55 ^ k); L.poke(0x5800, 0x17 + k); L.frames(1); L.poke(0x4000, 0xF0 ^ k); L.poke(0x5800, 0x29 + k); s.step(); }
  // modes 3 to 6: the same cell written between two runs of its doubling, at several delays (all the runs must agree at the end)
  if (mode >= 3) [3, 9, 17, 29, 47, 71, 101, 160].forEach((d, k) => {
    L.frames(2); L.poke(0x4000, 0x3C ^ k); L.poke(0x5800, 0x0A + k); L.frames(1); L.delay(d); L.poke(0x4100, 0xC3 ^ k); L.poke(0x5800, 0x31 + k); s.step();
  });
  return L.t;
}
// order: what must come after the marked cells (a command, $83, $84, $47, a video DMA) and what need not wait ($46), each right after a stock write
function r4OrderProgram(mode = 2) {
  const L = list(), s = quietSteps(L, quietOf(mode)), dmaLines = mode >= 3 ? 512 : 256;
  L.w(VID.mode, mode); L.delay(60); L.w(0x45, watchOn); stockPokes(L, 150, 21); s.step();
  // $5C while whole redraws run (nothing changes, so every byte is the same before, during and after; R1-1)
  for (let k = 0; k < 3; k++) { L.w(0x45, 0); L.w(0x45, watchOn); records(L, mode >= 3 ? 100 : 420); }
  s.step();
  // a box right after a stock write to the cells it covers
  for (let k = 0; k < 8; k++) {
    L.wait(); L.w(VID.pindex, 0); for (const v of boxParams(8 * k, 8 * k + 3, 40, 10, k & 1)) L.w(VID.pdata, v);
    L.poke(0x4000 + 32 * (k + 0) + k + 1, 0xA5 ^ k); L.poke(0x5800 + 32 * (k + 1) + k + 1, 0x20 + k); L.w(VID.command, 4);
  }
  L.wait(); s.step(); records(L, 256);
  stockPokes(L, 12, 22); L.w(VID.command, 0x83); for (let i = 0; i < 16; i++) L.r(0x57);
  stockPokes(L, 12, 23); L.w(VID.command, 0x84); L.r(0x57); L.r(0x57);
  // $46 right after a write (no flush), then $47
  stockPokes(L, 6, 24); L.w(0x46, 0); L.r(0x46);
  stockPokes(L, 40, 25); L.w(0x47, 1); stockPokes(L, 25, 26); s.step(); L.w(0x46, 1); s.step(); L.w(0x46, 0); L.w(0x47, 0); s.step();
  // a video DMA right after stock writes: the first lines of picture 0 to RAM, then video memory into the stock screen (its own writes are marked while it runs)
  for (let k = 0; k < 4; k++) {
    stockPokes(L, 16, 30 + k, [0, 0]); dmaSet(L, 2, dmaLines * (2 * k + 1), 0, DMA_DST + 256 * k, 256);
    for (let i = 0; i < 16; i++) L.peek(DMA_DST + 256 * k + 15 * i + 1);
  }
  stockPokes(L, 10, 34); dmaSet(L, 2, dmaLines * 40, 0, 0x4800, 600); s.step(); records(L, 96);
  // a view write while a FILL runs: it waits for the FILL to end
  L.wait(); L.w(VID.pindex, 0); for (const v of boxParams(1, 100, 0, 0)) L.w(VID.pdata, v); L.w(VID.command, 12); stockPokes(L, 10, 35); L.w(0x59, 1); s.step(); records(L, 96); L.w(0x59, 0); s.step();
  // what *mode does: a mode write, the screen cleared, $47 = 1, cleared again, $47 = 0 ($47 first finishes the sweep into the old picture)
  L.w(VID.mode, mode === 2 ? 1 : mode); L.delay(60);
  const cls = () => { L.poke(0x4000, 0); L.ldir(0x4000, 0x4001, 0x17FF); L.poke(0x5800, 0x38); L.ldir(0x5800, 0x5801, 0x2FF); };
  cls(); L.w(0x47, 1); cls(); stockPokes(L, 40, 41); L.w(0x47, 0); stockPokes(L, 40, 42); s.step(); L.w(0x46, 1); s.step(); L.w(0x46, 0); s.step();
  // an answer survives a flush
  L.w(VID.pindex, 0); for (const v of [20, 0, 12, 0]) L.w(VID.pdata, v); L.w(VID.command, 0x80); L.wait();
  stockPokes(L, 60, 43); L.frames(3); L.w(0x56, 0); for (let i = 0; i < 4; i++) L.r(0x57);
  L.r(VID.command);
  return L.t;
}
// recwait: $5C and a view write against the walker, which is ahead of a program that begins at record 0 (about 200 machine clocks a run, a $5C write through W about 940, traced 2026-12-28): so the records used
// here are far down the picture, where a program that does not wait gets there first. $5B only sets record 0 and a view write leaves the place alone, so the place is set by reads before it.
function r4RecWaitProgram(mode) {
  const L = list(), s = quietSteps(L, quietOf(mode)), far = mode >= 3 ? 22 * 64 + 4 : 21 * 32 + 8;
  const place = (cell) => { L.w(0x5B, 0); L.sum(0x5C, 3 * cell); };
  L.w(VID.mode, mode); L.delay(60); L.w(0x45, watchOn); stockPokes(L, 150, 21); s.step();
  // a whole redraw (a view write, or the watch going on), then 20 records written at once: they stay, as in the lab, where the view is drawn first (PLANT_RECWAIT: the walker paints over them)
  const scales = mode >= 5 ? [2, 1, 0] : mode >= 3 ? [3, 2, 0] : [1, 2, 3];
  scales.forEach((scale, k) => {
    place(far); L.w(0x5A, scale); L.fill(0x5C, 60, k + 1, 7);
    place(far); for (let i = 0; i < 60; i++) L.r(0x5C); s.step();
    // and read at once: the drawn records, not the cleared ones
    place(far); L.w(0x5A, scales[(k + 2) % 3]); for (let i = 0; i < 12; i++) L.r(0x5C); s.step();
  });
  place(far); L.w(0x45, 0); L.w(0x45, watchOn); L.fill(0x5C, 60, 9, 5); place(far); for (let i = 0; i < 60; i++) L.r(0x5C); s.step();
  // a cell marked before the frame's end, and the frame passes while the engine still owes the lab's time for a box (run is over, busy is not: the frame's sweep waits). The lab draws the cell at the frame:
  // a $5C write after it stays, and a view write after it leaves the cell's new dots at the old place (PLANT_FRWAIT)
  const wide = mode >= 3 ? 2 : 1, tall = mode >= 5 ? 2 : 1, cols = mode >= 3 ? 64 : 32;
  L.w(0x5A, mode >= 5 ? 3 : mode >= 3 ? 1 : 0); s.step();
  const late = (col, row, attr) => {
    place(row * tall * cols + col * wide);
    L.wait(); L.w(VID.pindex, 0); for (const v of boxParams(0, 0, 256, 192)) L.w(VID.pdata, v);
    L.line(250); L.w(VID.command, 4); L.poke(0x5800 + 32 * row + col, attr); L.delay(255);
  };
  late(5, 2, 0x21); L.w(0x5C, 9); L.w(0x5C, 10); s.step(); place(2 * tall * cols + 5 * wide); for (let i = 0; i < 6; i++) L.r(0x5C);
  late(1, 3, 0x32); L.w(0x58, 6); s.step(); records(L, 12);
  return L.t;
}
// ---- F-236: the view ($58-$5A). All on modes with a doubled view but for mode 2 (the engine adds the view there)
// places: from large to small (three writes back to back), then the edges, skipped runs and wraps. The old picture stays outside each view, as in the lab, so the pictures show a write that did not wait
export const R4_PLACES = [[3, 0], [0, 3], [31, 31], [32, 0], [0, 32], [63, 0], [0, 63], [64, 0], [0, 64], [255, 255], [250, 0], [0, 250], [255, 0], [0, 255], [3, 2], [0, 0]];
function r4ViewPlacesProgram(mode) {
  const L = list(), s = quietSteps(L, quietOf(mode));
  L.w(VID.mode, mode); L.delay(60);
  stockPokes(L, 250, 50 + mode); L.w(0x45, watchOn); s.step();
  // scale 3, then left, then top, then scale 0, back to back
  L.w(0x5A, 3); L.frames(3); L.w(0x58, 3); L.w(0x59, 2); L.w(0x5A, 0); s.step(); records(L, 96);
  for (const scale of [1, 2, 3]) { L.frames(3); L.w(0x5A, scale); s.step(); }
  L.r(0x5A); L.r(0x58); L.r(0x59);
  L.w(0x58, 0); L.w(0x59, 0); L.frames(3);
  for (const [left, top] of R4_PLACES) { L.frames(3); L.w(0x58, left); L.w(0x59, top); stockPokes(L, 4, left + 3 * top + mode); s.step(); }
  records(L, 192);
  return L.t;
}
// records and $5A, watch off unless said: a view write clears the drawn picture's records only (every bank of them, sums of all 9,216 bytes), the same value does nothing, a mode write during the clear
// clears both, $5A reads back its two bits; FLASH in the records (no picture step while it shows)
function r4ViewRecordsProgram() {
  const L = list();
  const both = () => { for (const p of [0, 1]) { L.w(0x47, p); L.w(0x5B, 0); L.sum(0x5C, 9216); } };
  const fillBoth = (seed) => { for (const p of [0, 1]) { L.w(0x47, p); L.w(0x5B, 0); L.fill(0x5C, 9216, seed + p, 7); } };
  L.w(VID.mode, 6); L.delay(60); L.r(0x5A);
  fillBoth(1); both();
  L.w(0x47, 1); L.w(0x5A, 0); both();                              // picture 1 cleared
  fillBoth(3); L.w(0x47, 0); L.w(0x58, 5); both();                 // picture 0 cleared
  fillBoth(5); L.w(0x47, 0); L.w(0x59, 7); L.w(0x47, 1); both();    // $47 straight after the write (not held by the clear): picture 0 is the one cleared
  fillBoth(9); L.w(0x58, 5); L.w(0x59, 7); L.w(0x5A, 0); L.w(0x5A, 0xFC); both();      // the same values: nothing happens
  L.r(0x58); L.r(0x59); L.r(0x5A);
  L.w(0x5A, 0xFF); L.r(0x5A); L.w(0x5A, 2); L.r(0x5A);
  fillBoth(11); L.w(0x58, 9); L.w(VID.mode, 6); L.delay(60); both();          // a mode write during the clear of one picture: both are cleared
  for (const m of [1, 2, 3, 4, 5, 6, 0]) { L.w(VID.mode, m); L.delay(60); L.r(0x5A); L.r(0x58); L.r(0x59); }
  // the watch on: a small view drawn into picture 0; records outside it (all banks) are cleared by the next view write, picture 1's are kept
  L.w(VID.mode, 6); L.delay(60); stockPokes(L, 120, 61); L.w(0x45, watchOn); L.frames(5); L.w(0x45, 0); fillBoth(13); L.w(0x47, 0); L.w(0x5A, 0); L.w(0x45, watchOn); L.frames(5);
  L.w(0x58, 10); L.frames(5); both(); L.w(0x45, 0);
  // FLASH and BRIGHT in the records, mode 4 (2 records a stock cell in the first row)
  L.w(0x47, 0); L.w(VID.mode, 4); L.delay(60); L.w(0x45, watchOn);
  for (let col = 0; col < 8; col++) L.poke(0x5800 + col, 0x80 | (col & 1 ? 0x40 : 0) | (col * 9 & 0x3F));
  L.frames(3); records(L, 32);
  return L.t;
}
// the run counter (P1): a whole redraw is given up by a mode write at many different moments, with cell 0 changed just before, so the next sweep must draw all of cell 0 again
function r4ViewRunProgram(mode) {
  const L = list(), s = quietSteps(L, quietOf(mode));
  L.w(VID.mode, mode); L.delay(60); stockPokes(L, 80, 70 + mode); L.w(0x45, watchOn); s.step();
  [10, 23, 37, 51, 68, 90, 130, 200, 16, 44].forEach((d, k) => {
    L.frames(2); stockCell(L, 0, 0, 900 + k, 0x07 + 8 * (k % 6)); stockCell(L, 1, 0, 950 + k, 0x30 + (k & 7));
    L.w(0x45, 0); L.w(0x45, watchOn); L.delay(40); L.delay(d); stockCell(L, 0, 0, 800 + k, 0x46 - k); L.w(VID.mode, mode); L.delay(60); s.step(); records(L, 8);
  });
  return L.t;
}
// lost (SC3, fpga/SC3_BRIEF.md): a CPU write to video memory while the engine draws lands on top of what it draws, as in JS. Video memory is seen through slot 5 ($A000: $15 = $E0, bank $48)
export const LOST_BUSY = [];                   // the result numbers of the $52 reads right after a video write beside a FILL (the test: bit 7 set)
function r4LostProgram() {
  const L = list(), s = quietSteps(L);
  let results = 0; const r = L.r, peek = L.peek; L.r = (x) => { results++; r(x); }; L.peek = (a) => { results++; peek(a); };
  LOST_BUSY.length = 0;
  let v = 0x11; const next = () => (v = (v + 0x1D) & 255);
  // the dot (x, y) of picture 0: its bank is put in the window (a register the engine does not use: no wait), -> its address
  const at = (mode, x, y) => { const a = y * (mode === 4 ? 512 : 256) + x; L.w(VID.windowBase, a >> 13); return 0xA000 + (a & 0x1FFF); };
  const params = (x, y, w, h, tx = 0, ty = 0, rows = 0) => { const p = boxParams(x, y, w, h); p[8] = tx & 255; p[9] = tx >> 8; p[10] = ty & 255; p[11] = ty >> 8; p[13] = rows; L.w(VID.pindex, 0); for (const b of p) L.w(VID.pdata, b); };
  // a command and at once, with no $52 read, single writes and an LDIR into the line y; then all read back
  const hit = (mode, cmd, y) => {
    const t = at(mode, 0, y);
    L.w(VID.command, cmd);
    // the clear's last line: the LDIR first, so that it is what meets the running command
    if (cmd === 1 && y === 191) { L.ldir(0x8000 + v, t + 32, 24); L.poke(t + 3, next()); L.poke(t + 200, next()); }
    else { L.poke(t + 3, next()); L.poke(t + 200, next()); L.ldir(0x8000 + v, t + 32, 24); }
    L.poke(t + 4, next());
    L.wait(); for (const k of [3, 4, 32, 55, 200]) L.peek(t + k);
  };
  const commands = (mode) => {
    const W = mode === 4 ? 512 : 256;
    L.w(VID.mode, mode); L.delay(60); L.w(0x15, 0xE0);
    for (const setting of [0, 2, 3]) {
      L.w(0x08, setting);
      // clear (command 1), scroll (2, one row), a copy of the upper half onto the lower one (5: it runs bottom up, so line 0 is a source line not yet read)
      for (const y of [191, 0]) { L.wait(); hit(mode, 1, y); }
      for (const y of [191, 0]) { L.wait(); params(0, 0, 0, 0, 0, 0, 1); hit(mode, 2, y); }
      for (const y of [96, 191, 0]) { L.wait(); params(0, 0, W, 96, 0, 96); hit(mode, 5, y); }
    }
  };
  L.w(0x15, 0xE0);
  commands(2);
  // mode 2 with the watch on: a stock write marks a cell and a video write goes into the same cell; then with a whole redraw running
  L.w(VID.mode, 2); L.delay(60); L.w(0x45, watchOn); s.step();
  [0, 2, 3].forEach((setting, k) => {
    L.w(0x08, setting);
    const col = 3 + 5 * k, row = 5 + k, stock = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    let t = at(2, col * 8 + 2, row * 8);
    L.poke(stock, 0xF0 ^ k); L.poke(t, next()); s.step(); L.peek(t);
    t = at(2, col * 8 + 3, row * 8 + 1);
    L.poke(0x5800 + row * 32 + col, 0x17 + k); L.poke(t, next()); s.step(); L.peek(t);
    t = at(2, 8 * (20 + k) + 1, 23 * 8 + 7);
    L.w(0x45, 0); L.w(0x45, watchOn); L.poke(t, next()); s.step(); L.peek(t);
  });
  // a FILL with a video write off its area and its maps (bank 50): the CPU is not held, $52 bit 7 is still 1; without marks, then with marked cells waiting
  [0, 2, 3].forEach((setting, k) => {
    for (const marked of [false, true]) {
      L.w(0x08, 0); L.w(0x45, 0); L.wait(); L.w(VID.command, 1); L.wait();
      L.w(0x08, setting);
      if (marked) { L.w(0x45, watchOn); L.frames(3); L.wait(); }
      L.w(VID.windowBase, 50); params(1, 100, 0, 0); L.w(VID.command, 12);
      if (marked) stockPokes(L, 6, 60 + k);
      L.poke(0xA000 + 2 * k + marked, next()); LOST_BUSY.push(results); L.r(VID.command); L.wait(); L.peek(0xA000 + 2 * k + marked);
    }
  });
  L.w(0x45, 0);
  // mode 4 last: what its last rounds leave stays to the end of the run
  commands(4);
  return L.t;
}
// lost with the watch on, modes 4 and 6 (F-236, F-234 beside longer sweeps): a stock write and then a video write into the same cell, one in each of the cell's runs, and a video write during a whole redraw
// (its wait is the redraw's time: the test prints the longest). At 1x, 4x and 8x
function r4LostWatchProgram(mode) {
  const L = list(), s = quietSteps(L, quietOf(mode));
  let v = 0x11; const next = () => (v = (v + 0x1D) & 255);
  const at = (x, y) => { const a = y * 512 + x; L.w(VID.windowBase, a >> 13); return 0xA000 + (a & 0x1FFF); };      // modes 4 and 6: 256 colours, 512 bytes a line
  L.w(VID.mode, mode); L.delay(60); L.w(0x15, 0xE0); L.w(0x45, watchOn); s.step();
  const tall = mode >= 5 ? 2 : 1;
  [0, 2, 3].forEach((setting, k) => {
    L.w(0x08, setting);
    for (let n = 0; n < 2 * tall; n++) {
      const col = 3 + 5 * k, row = 3 + 4 * k + n % 4, dx = n & 1, dy = n >> 1;
      const t = at(16 * col + 8 * dx + 1, 8 * tall * row + 8 * dy + 1);
      L.poke(stockByte(col, row, 1), 0xF0 ^ n ^ k); L.poke(t, next()); s.step(); L.peek(t);
    }
    const t = at(8 * (20 + k) + 1, 8 * tall * 23 + 7);
    L.w(0x45, 0); L.w(0x45, watchOn); L.poke(t, next()); s.step(); L.peek(t);
  });
  return L.t;
}
// basic: typed lines, run by RUN and ENTER (the trace's input events). A step is POKE 61424,n after a PAUSE, cleared before the next line draws; the end is POKE 65520,165
export const R4_BASIC = [
  '10 *MODE 2: {PRINT} {INK} 2;"O"; {INK} 4;"/": {PAUSE} 9: {POKE} 61424,1: {PAUSE} 5: {POKE} 61424,0',
  '20 {PLOT} 10,10: {DRAW} 100,50: {PAUSE} 9: {POKE} 61424,2: {PAUSE} 5: {POKE} 61424,0',
  '30 {POKE} 23692,255: {LIST}: {PAUSE} 9: {POKE} 61424,3: {PAUSE} 5: {POKE} 61424,0',
  '40 *MODE 1: {PRINT} {PAPER} 6; {BRIGHT} 1;"ONE": {PLOT} 200,100: {PAUSE} 9: {POKE} 61424,4: {PAUSE} 5: {POKE} 61424,0',
  ...[3, 4, 5, 6].map((m, i) => (42 + 2 * i) + ' *MODE ' + m + ': {PRINT} {INK} 2;"O"; {INK} 4;"/": {PLOT} 10,10: {DRAW} 100,50: {CIRCLE} 128,90,40: {PAUSE} 9: {POKE} 61424,' + (6 + i) + ': {PAUSE} 5: {POKE} 61424,0'),
  // the listing scrolls (the scroll question answered beforehand), then a clear
  '49 {POKE} 23692,255: {LIST}: {PAUSE} 20: {POKE} 61424,10: {PAUSE} 5: {POKE} 61424,0: {CLS}: {PAUSE} 20: {POKE} 61424,11: {PAUSE} 5: {POKE} 61424,0',
  '50 *MODE 0: {PRINT} "TWO": {PAUSE} 9: {POKE} 61424,5: {PAUSE} 5: {POKE} 65520,165: {PAUSE} 0',          // no report: the program still runs when the bench ends
];
export const R4_EVENTS = (() => {
  const events = new Map(); let f = 2;
  for (const names of [['R'], ['ENTER']]) { const data = new Array(8).fill(0x1F); for (const n of names) { const { row, bit } = MATRIX_KEY[n]; data[row] &= ~(1 << bit); } events.set(f, data); events.set(f + 6, new Array(8).fill(0x1F)); f += 14; }
  return events;
})();
// the machine booted, past the copyright screen, the lines typed, the added parts reset (the start-up door's effect), at the first instruction boundary after T 48 of a frame: for the trace and the reference alike
export function r4Basic(m) {
  const chord = (names) => { m.keyboard.matrix.fill(0x1F); for (const n of names) { const { row, bit } = MATRIX_KEY[n]; m.keyboard.matrix[row] &= ~(1 << bit); } };
  const press = (names, down = 6, up = 6) => { chord(names); for (let i = 0; i < down; i++) m.runFrame(); chord([]); for (let i = 0; i < up; i++) m.runFrame(); };
  for (let i = 0; i < 220; i++) m.runFrame();
  press(['ENTER'], 6, 20);
  for (const line of R4_BASIC) { for (const keys of keysFor(line)) press(keys); press(['ENTER'], 6, 90); }                                  // the listing after ENTER takes a while: longer lines lose the next key
  for (let i = 0; i < 20; i++) m.runFrame();
  for (const dev of m.bus.devices) if (typeof dev.reset === 'function' && (dev.name === 'hardware registers' || dev.name === 'added memory')) dev.reset();
  for (let n = 0; ((m.bus.ticks - m.bus.frameStart) / 8 < 48 || m.cpu.state.halted) && m.bus.ticks < m.bus.frameStart + 200 * 8; n++) m.stepInstruction();
  if (m.cpu.state.halted) throw new Error('r4-basic: the CPU is halted at the start of the trace');
  return m;
}
export const FREE_PROGRAMS = [[4, 0], [4, 1], [4, 2], [4, 3], [1, 0], [2, 1], [3, 2], [1, 3]];      // [mode, $08 setting]
export const SC4_PROGRAMS = {
  ...Object.fromEntries(FREE_PROGRAMS.map(([m, s]) => ['w1-free-' + m + '-' + s, () => freeProgram(m, s)])),
  'w1-fill-4': fillProgram, 'w1-tiny-4': tinyProgram, 'w1-mode0': mode0Program, 'w1-mode0t': mode0tProgram,
  'w1-busy-2': () => busyProgram(2), 'w1-busy-4': () => busyProgram(4),
  'r1-camera-1': () => cameraProgram(1), 'r1-camera-2': () => cameraProgram(2), 'r1-camera-3': () => cameraProgram(3), 'r1-camera-4': () => cameraProgram(4),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((m) => ['r4-watch-' + m, () => r4WatchProgram(m)])),
  'r4-speed': () => r4SpeedProgram(2), 'r4-speed-4': () => r4SpeedProgram(4), 'r4-speed-6': () => r4SpeedProgram(6), 'r4-order': () => r4OrderProgram(2), 'r4-order-6': () => r4OrderProgram(6),
  'r4-recwait-2': () => r4RecWaitProgram(2), 'r4-recwait-6': () => r4RecWaitProgram(6),
  'r4-lost': r4LostProgram, 'r4-lost-4': () => r4LostWatchProgram(4), 'r4-lost-6': () => r4LostWatchProgram(6),
  'r4-view-2': () => r4ViewPlacesProgram(2), 'r4-view-3': () => r4ViewPlacesProgram(3), 'r4-view-6': () => r4ViewPlacesProgram(6), 'r4-view-records': r4ViewRecordsProgram,
  'r4-view-run-3': () => r4ViewRunProgram(3), 'r4-view-run-6': () => r4ViewRunProgram(6),
  'r1-latch': latchProgram, 'r1-flash': flashProgram, 'r1-records': recordsProgram, 'r1-draw1': draw1Program,
  'r5-m1': () => windowsProgram(1), 'r5-m2': () => windowsProgram(2), 'r5-m4': () => windowsProgram(4), 'r5-m6': () => windowsProgram(6),
  'r2-m1': () => spriteProgram(1), 'r2-m2': () => spriteProgram(2), 'r2-m3': () => spriteProgram(3), 'r2-m4': () => spriteProgram(4), 'r2-load-1x': () => spriteLoadProgram(0), 'r2-load-4x': () => spriteLoadProgram(2), 'r2-load-8x': () => spriteLoadProgram(3),
  'r3-draw-5': () => drawProgram(5), 'r3-draw-6': () => drawProgram(6), 'r3-spr-5': () => spriteProgram(5), 'r3-spr-6': () => spriteProgram(6), 'r3-camera-5': () => cameraProgram(5), 'r3-camera-6': () => cameraProgram(6),
  'r3-load-1x': () => spriteLoadProgram(0, 6), 'r3-load-4x': () => spriteLoadProgram(2, 6), 'r3-load-8x': () => spriteLoadProgram(3, 6),
  'g-flip': flipProgram, 'g-draw-2': () => drawProgram(2), 'g-draw-4': () => drawProgram(4),
  join: joinProgram, door: doorProgram,
  'dma-a': () => dmaProgram({ mode: 4, engine: true }), 'dma-b': () => dmaProgram({ mode: 2, engine: true }), 'dma-b0': () => dmaProgram({ mode: 2, engine: false }),
  'dma-c': () => dmaProgram({ mode: 0, engine: true }), 'dma-c0': () => dmaProgram({ mode: 0, engine: false }),
  'dmav-4': () => dmaVideoProgram({ mode: 4 }), 'dmav-0': () => dmaVideoProgram({ mode: 0 }), 'dmav-6': () => dmaVideoProgram({ mode: 6 }), 'dmav-8': () => dmaVideoProgram({ mode: 6, setting: 3 }),
  'dmas-2': () => dmaShortVideoProgram(1), 'dmas-4': () => dmaShortVideoProgram(2), 'dmas-8': () => dmaShortVideoProgram(3),
  'short-1': () => shortProgram(1), 'short-2': () => shortProgram(2), 'short-3': () => shortProgram(3), 'short-4': () => shortProgram(4), 'late-4': () => lateProgram(4), 'late-2': () => lateProgram(2),
  'speed-1': () => speedProgram({ mode: 1, setting: 0 }), 'speed-2': () => speedProgram({ mode: 0, setting: 1 }), 'speed-4': () => speedProgram({ mode: 0, setting: 2 }), 'speed-m1': () => speedProgram({ mode: 1, setting: 2 }),
};
export const pattern = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11 + (i >> 8) * 5) & 255);

// Puts a program into a machine: the interpreter, its table, the DMA's source, and the start state (the CPU at $8000, interrupts off).
export function loadProgram(m, name, setState) {
  const table = SC4_PROGRAMS[name]();
  if (table.length >= RESULTS - TABLE) throw new Error('sc4-' + name + ': the table is ' + table.length + ' bytes, over ' + (RESULTS - TABLE));
  if (name.startsWith('r4-') && table.results > 0xFF00 - RESULTS - 0x40) throw new Error('sc4-' + name + ': the results are ' + table.results + ' bytes, over ' + (0xFF00 - RESULTS - 0x40));     // the stack is above
  m.memory.ram.set(interpreter(), ORG); m.memory.ram.set(table, TABLE); m.memory.ram[TABLE + table.length] = END;
  m.memory.ram.set(pattern(DMA_LEN + 64), DMA_SRC);
  setState(m, { pc: ORG, sp: 0xFF00, im: 1 });
  return m;
}
// ---- C5: the demos themselves. Their code blocks are taken from their tapes and put where the tape would (LOAD "" CODE: $8000), with CHARS set and a return address into a stop; the SPACE presses of the
// program's pauses are the scenario's inputs, the same frames on the bench and in the reference.
export const DEMO_KEYS = { modes: [120, 238, 355, 474], connect: [45], colours: [100, 160, 220], flip: [70, 200, 290, 380, 450] };           // the frames at which SPACE goes down (held 4 frames)
export const DEMO_FRAMES = { modes: 560, connect: 200, colours: 240, flip: 500 };
export function demoCode(name) {
  const tap = new Uint8Array(readFileSync(ROOT + 'demos/scld2-' + name + '.tap'));
  const blocks = []; for (let i = 0; i < tap.length;) { const n = tap[i] | (tap[i + 1] << 8); blocks.push(tap.subarray(i + 2, i + 2 + n)); i += 2 + n; }
  return blocks[3].subarray(1, blocks[3].length - 1);                            // header, BASIC, header, code: without the flag and the checksum
}
export const spaceAt = (name, frame) => {
  for (const at of DEMO_KEYS[name]) { if (frame === at) return [0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x1F, 0x1E]; if (frame === at + 4) return new Array(8).fill(0x1F); }
  return null;
};
export function loadDemo(m, name, setState) {
  const STOP = 0xFE00, SP = 0xFEFE;
  m.memory.ram.set(demoCode(name), 0x8000);
  m.memory.ram.set([0x18, 0xFE], STOP); m.memory.ram.set([STOP & 255, STOP >> 8], SP);
  m.memory.ram.set([0x00, 0x3C], 0x5C36);                                        // CHARS
  setState(m, { pc: 0x8000, sp: SP, im: 1, iy: 0x5C3A, iff1: 1, iff2: 1 });                   // interrupts on, as USR finds them (the colours demo HALTs)
  return m;
}
export function sc4Setup(name, H) {
  const { f9Machine, setState, counted } = H;
  const m = counted(f9Machine('classic-f9', {}));
  if (name === 'sc4-r4-basic') return r4Basic(m);             // the trace only gives the start state and the keys: the F9 fit has no SCLD 2 (and cannot trace its waits)
  return name.startsWith('sc4-demo-') ? loadDemo(m, name.slice(9), setState) : loadProgram(m, name.slice(4), setState);
}

// The JS reference: the F9 fit's register parts with the SCLD 2 among them, in fitNewParts' order.
export function scld2Machine(version = 3) {                  // 3: what the FPGA has (but for command 13, the string, which it does not build)
  const rom = (n) => new Uint8Array(readFileSync(ROOT + 'roms/' + n)), banks = rom('commands.bin');
  let added = null;
  const video = (scld, sound, keyboard) => {
    let ports = null;
    const sk = soundAndKeys(sound, keyboard);
    const v = createScld2(scld, { version });
    const mapper = createMapper({ banks: 224, video: v, systemBanks: 1, commandRom: banks });
    const doors = createDoors({ mapper, startup: () => { ports.reset(); sk.startup(); } });
    sk.doors(doors);
    const commands = createCommandHardware({ mapper, doors });
    const dma = createDmaPart({ scld, mapper, video: v });
    ports = createHardwarePorts([mapper, v, commands, sk.second, dma, sk.keys].filter(Boolean));
    added = { memory: mapper, video: v, commands, doors, ports, dma };
    extra.push(mapper, commands, ports, doors);
    return scld;
  };
  const extra = [];
  const m = createMachine({ homeRom: rom('ts2068-0.rom'), exRom: rom('ts2068-1.rom'), extra, video });
  m.added = added;
  return m;
}
