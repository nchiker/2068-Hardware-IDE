// Ours (storage S2), MIT. The scene of the transparency unit (tests/fpga-store-door.mjs; fpga/STORAGE_BRIEF.md 13.2): what a visit of the storage program could disturb, in a loop with interrupts (IM 2):
// short DI .. EI pieces, HALT before an ED and a CB instruction with an interrupt routine that begins with PUSH IX, prefix chains, R read into memory, EI then RET, OTIR and INIR, the stack in contended RAM,
// in ROM and at $0000, $F4 = 1, and $08 written. It runs on the F9 machine (the pair, the memory part, the DMA). The routine counts its interrupts at $A000.
"use strict";

export function storeMixSetup({ f9Machine, poke, setState, counted }) {
  const m = counted(f9Machine('classic-f9', {}));
  const loop = [
    0x31, 0x00, 0xBF,                                     // ld sp,$BF00
    0xF3, 0x21, 0x00, 0xA1, 0x34, 0x23, 0x7E, 0xFB,       // di : ld hl,$A100 : inc (hl) : inc hl : ld a,(hl) : ei
    0x76, 0xED, 0x5F, 0x32, 0x02, 0xA1,                   // halt : ld a,r : ld ($A102),a
    0x76, 0xED, 0x44, 0x32, 0x03, 0xA1,                   // halt : neg : ld ($A103),a
    0x76, 0xCB, 0x5F, 0x32, 0x08, 0xA1,                   // halt : bit 3,a : ld ($A108),a
    0xDD, 0xDD, 0x21, 0x00, 0xA3,                         // (dd) ld ix,$A300
    0xDD, 0xFD, 0x21, 0x10, 0xA3,                         // (dd) ld iy,$A310
    0xDD, 0x34, 0x01, 0xFD, 0xCB, 0x02, 0xC6,             // inc (ix+1) : set 0,(iy+2)
    0xED, 0x5F, 0x32, 0x04, 0xA1,                         // ld a,r : ld ($A104),a
    0x01, 0xFE, 0x14, 0x21, 0x00, 0x40, 0xED, 0xB3,       // ld bc,$14FE : ld hl,$4000 : otir
    0x01, 0xFE, 0x10, 0x21, 0x00, 0xA2, 0xED, 0xB2,       // ld bc,$10FE : ld hl,$A200 : inir
    0xCD, 0x00, 0x86,                                     // call $8600 (ei : ret)
    0xED, 0x5F, 0x32, 0x05, 0xA1,                         // ld a,r : ld ($A105),a
    0x31, 0x00, 0x60, 0xE5, 0xD1,                         // ld sp,$6000 : push hl : pop de (the stack in contended RAM, interrupts on)
    0xF3, 0x31, 0x00, 0x01, 0xE5, 0xD1, 0xED, 0x53, 0x06, 0xA1,      // di : ld sp,$0100 : push hl : pop de : ld ($A106),de (the stack in ROM)
    0x31, 0x00, 0x00, 0xF5, 0x31, 0x00, 0xBF,             // ld sp,0 : push af : ld sp,$BF00
    0x3E, 0x01, 0xD3, 0xF4, 0x3A, 0x00, 0x00, 0x32, 0x09, 0xA1, 0xAF, 0xD3, 0xF4, 0xFB,   // $F4 = 1 : ld a,($0000) : ld ($A109),a : $F4 = 0 : ei
    0x3E, 0x08, 0xD3, 0x27, 0x3A, 0x00, 0xA1, 0xE6, 0x03, 0xD3, 0x2F,  // $08 = the loop count and 3 (the ceiling clamps it)
    0xED, 0x5F, 0x32, 0x0A, 0xA1,                         // ld a,r : ld ($A10A),a
    0x11, 0x00, 0x04, 0x1B, 0x7A, 0xB3, 0x20, 0xFB,       // ld de,$0400 : dec de : ld a,d : or e : jr nz  (instructions for the visits to fall in; the HALTs take frames)
    0xC3, 0x03, 0x80,                                     // jp $8003
  ];
  poke(m, 0x8000, Uint8Array.from(loop));
  poke(m, 0x8600, Uint8Array.from([0xFB, 0xC9]));
  poke(m, 0x90FF, Uint8Array.from([0x00])); poke(m, 0x9100, Uint8Array.from([0x92]));          // IM 2, the bus value FF: the routine at $9200
  poke(m, 0x9200, Uint8Array.from([0xDD, 0xE5, 0xF5, 0x3A, 0x00, 0xA0, 0x3C, 0x32, 0x00, 0xA0, 0xF1, 0xDD, 0xE1, 0xFB, 0xED, 0x4D]));      // push ix : push af : ($A000)++ : pop af : pop ix : ei : reti
  setState(m, { pc: 0x8000, sp: 0xBF00, im: 2, i: 0x90, ix: 0xA300, iy: 0x5C3A });
  return m;
}

// The registers from a 2068 program, with no forced visits: chosen with OUT ($27), used at $2F. The answers go to $A000 up (tests/fpga-store-door.mjs checks them in the board's RAM; the JS machine has no storage
// registers, so nothing is compared): $04, $C0, then a command written to $C2 (the one visit it brings), $C8, and the raw ports $C0 $C1 $C2 $C8, which stay the stock machine's.
export function storeRegsSetup({ f9Machine, poke, setState, counted }) {
  const m = counted(f9Machine('classic-f9', {}));
  const read = (reg, at) => [0x3E, reg, 0xD3, 0x27, 0xDB, 0x2F, 0x32, at, 0xA0];      // ld a,reg : out ($27),a : in a,($2F) : ld ($A0at),a
  const raw = (port, at) => [0xDB, port, 0x32, at, 0xA0];                             // in a,(port) : ld ($A0at),a
  poke(m, 0x8000, Uint8Array.from([0xF3, 0x31, 0x00, 0xBF,
    ...read(0x04, 0), ...read(0xC0, 1),
    0x3E, 0xC2, 0xD3, 0x27, 0x3E, 0x08, 0xD3, 0x2F,                                   // $C2 = 8
    0x11, 0x00, 0x08, 0x1B, 0x7A, 0xB3, 0x20, 0xFB,                                   // ld de,$0800 : dec de : ld a,d : or e : jr nz
    ...read(0xC8, 2), ...raw(0xC0, 3), ...raw(0xC1, 4), ...raw(0xC2, 5), ...raw(0xC8, 6),
    0x3E, 0x5A, 0x32, 0x07, 0xA0,                                                     // the end mark
    0x18, 0xFE]));
  setState(m, { pc: 0x8000, sp: 0xBF00, iy: 0x5C3A });
  return m;
}

// The first write on the RTL (tests/fpga-store-load.mjs; code review 2): a 2068 program saves 1,300 bytes from $A000 as FILES/SAVE.BIN as the ROM words do: name, OPEN_WRITE, five OTIR of 256 and one of 20 with BUSY
// waited for before each, CLOSE. $9F00: 1 = done, $E0 = the open failed; $9F02: the error bit after CLOSE, or the open's code.
export function storeSaveSetup({ f9Machine, poke, setState, counted, assemble, Z }) {
  const m = counted(f9Machine('classic-f9', {}));
  const sel = (r) => [0x3E, r, 0xD3, 0x27];                                 // ld a,r : out ($27),a
  const out = (v) => [0x3E, v, 0xD3, 0x2F];
  const waitBusy = (label) => [sel(0xC1), label + ':', [0xDB, 0x2F, 0xE6, 0x01], { jr: 'nz', to: label }];
  const { bytes } = assemble(0x8000, [
    Z.ldSP(0x9F00), [0x3E, 0x90, 0xED, 0x47], Z.im2, Z.ei,
    sel(0xC4), out(0), sel(0xC7), ...[...'SAVE.BIN'].map((c) => out(c.charCodeAt(0))), out(0),
    sel(0xC2), out(2), ...waitBusy('w1'),
    [0xDB, 0x2F, 0xE6, 0x02], { jr: 'z', to: 'opened' }, sel(0xC3), [0xDB, 0x2F, 0x32, 0x02, 0x9F, 0x3E, 0xE0, 0x32, 0x00, 0x9F], { jr: '', to: 'end' },
    'opened:', [0x21, 0x00, 0xA0, 0x16, 0x05],                               // ld hl,$A000 : ld d,5
    'chunk:', ...waitBusy('w2'), sel(0xC7), [0x01, 0x2F, 0x00, 0xED, 0xB3, 0x15], { jr: 'nz', to: 'chunk' },      // ld bc,$002F : otir : dec d
    ...waitBusy('w3'), sel(0xC7), [0x01, 0x2F, 0x14, 0xED, 0xB3],            // the last 20
    ...waitBusy('w4'), sel(0xC2), out(4), ...waitBusy('w5'), [0xDB, 0x2F, 0xE6, 0x02, 0x32, 0x02, 0x9F, 0x3E, 0x01, 0x32, 0x00, 0x9F],
    'end:', { jr: '', to: 'end' },
  ]);
  poke(m, 0x8000, Uint8Array.from(bytes));
  poke(m, 0xA000, Uint8Array.from({ length: 1300 }, (_, i) => (i * 13 + 5 + (i >> 8) * 7) & 255));
  poke(m, 0x90FF, Uint8Array.from([0x00])); poke(m, 0x9100, Uint8Array.from([0x92]));
  poke(m, 0x9200, Uint8Array.from([0xF5, 0x3A, 0x01, 0x9F, 0x3C, 0x32, 0x01, 0x9F, 0xF1, 0xFB, 0xED, 0x4D]));      // push af : ($9F01)++ : pop af : ei : reti
  setState(m, { pc: 0x8000, sp: 0x9F00, im: 1, iy: 0x5C3A });
  return m;
}

// The one scene with the whole path (tests/fpga-store-load.mjs): a 2068 program loads FILES/HELLO.TAP through the registers as the ROM words do (name, OPEN_READ, look at BUSY, INIR of what is there, CLOSE),
// with interrupts on (IM 2, counted at $9F01). The bytes go to $A000 up; $9F00: 1 = done, $E0 = the open failed; $9F02: the error bit or code; $9F03-4: the end address. The JS machine has no storage part, so
// nothing is compared with it: the test reads the board's RAM.
export function storeLoadSetup({ f9Machine, poke, setState, counted, assemble, Z }) {
  const m = counted(f9Machine('classic-f9', {}));
  const sel = (r) => [0x3E, r, 0xD3, 0x27];                                 // ld a,r : out ($27),a
  const out = (v) => [0x3E, v, 0xD3, 0x2F];
  const get = (r) => [...sel(r), 0xDB, 0x2F];
  const waitBusy = (label) => [sel(0xC1), label + ':', [0xDB, 0x2F, 0xE6, 0x01], { jr: 'nz', to: label }];
  const { bytes } = assemble(0x8000, [
    Z.ldSP(0x9F00), [0x3E, 0x90, 0xED, 0x47], Z.im2, Z.ei,
    sel(0xC4), out(0), sel(0xC7), ...[...'HELLO.TAP'].map((c) => out(c.charCodeAt(0))), out(0),
    sel(0xC2), out(1), ...waitBusy('w1'),
    [0xDB, 0x2F, 0xE6, 0x02], { jr: 'z', to: 'opened' }, get(0xC3), [0x32, 0x02, 0x9F, 0x3E, 0xE0, 0x32, 0x00, 0x9F], { jr: '', to: 'end' },
    'opened:', [0x21, 0x00, 0xA0],                                           // ld hl,$A000
    'more:', ...waitBusy('w2'),
    get(0xC6), [0xB7], { jr: 'z', to: 'low' }, [0x06, 0x00], { jr: '', to: 'take' },      // 256 there: B = 0
    'low:', get(0xC5), [0xB7], { jr: 'z', to: 'done' }, [0x47],
    'take:', sel(0xC7), [0x0E, 0x2F, 0xED, 0xB2], { jr: '', to: 'more' },     // ld c,$2F : inir
    'done:', [0x22, 0x03, 0x9F], sel(0xC2), out(4), ...waitBusy('w3'), [0xDB, 0x2F, 0xE6, 0x02, 0x32, 0x02, 0x9F, 0x3E, 0x01, 0x32, 0x00, 0x9F],
    'end:', { jr: '', to: 'end' },
  ]);
  poke(m, 0x8000, Uint8Array.from(bytes));
  poke(m, 0x90FF, Uint8Array.from([0x00])); poke(m, 0x9100, Uint8Array.from([0x92]));
  poke(m, 0x9200, Uint8Array.from([0xF5, 0x3A, 0x01, 0x9F, 0x3C, 0x32, 0x01, 0x9F, 0xF1, 0xFB, 0xED, 0x4D]));      // push af : ($9F01)++ : pop af : ei : reti
  setState(m, { pc: 0x8000, sp: 0x9F00, im: 1, iy: 0x5C3A });
  return m;
}

// The RAM disk m: (tests/fpga-store-load.mjs): a 2068 program makes m: with 64 KB (command 10), saves 1,300 bytes from $A000 as m:X.BIN and loads them back to $B000. $C000-$FFFF holds a pattern that must
// not change. $9F00: 1 = done, $E0 = an open or FORMAT failed; $9F01 counts the interrupts; $9F02: the error bit or code.
export function storeRamSetup({ f9Machine, poke, setState, counted, assemble, Z }) {
  const m = counted(f9Machine('classic-f9', {}));
  const sel = (r) => [0x3E, r, 0xD3, 0x27];
  const out = (v) => [0x3E, v, 0xD3, 0x2F];
  const set = (r, v) => [...sel(r), ...out(v)];
  const waitBusy = (label) => [sel(0xC1), label + ':', [0xDB, 0x2F, 0xE6, 0x01], { jr: 'nz', to: label }];
  const check = () => [[0xDB, 0x2F, 0xE6, 0x02], [0xC2], { word: 'bad' }];      // jp nz
  const open = (mode, label) => [set(0xCD, 1), set(0xC4, 0), sel(0xC7), ...[...'X.BIN'].map((c) => out(c.charCodeAt(0))), out(0), set(0xC2, mode), ...waitBusy(label), ...check()];
  const { bytes } = assemble(0x8000, [
    Z.ldSP(0x9F00), [0x3E, 0x90, 0xED, 0x47], Z.im2, Z.ei,
    set(0xC8, 64), set(0xC9, 0), set(0xCA, 0), set(0xCB, 0), set(0xC2, 10), ...waitBusy('w0'), ...check(),
    ...open(2, 'w1'),
    [0x21, 0x00, 0xA0, 0x16, 0x05],                                           // ld hl,$A000 : ld d,5
    'chunk:', ...waitBusy('w2'), sel(0xC7), [0x01, 0x2F, 0x00, 0xED, 0xB3, 0x15], { jr: 'nz', to: 'chunk' },
    ...waitBusy('w3'), sel(0xC7), [0x01, 0x2F, 0x14, 0xED, 0xB3],            // the last 20
    ...waitBusy('w4'), set(0xC2, 4), ...waitBusy('w5'), ...check(),
    ...open(1, 'w6'),
    [0x21, 0x00, 0xB0],                                                       // ld hl,$B000
    'more:', ...waitBusy('w7'),
    sel(0xC6), [0xDB, 0x2F, 0xB7], { jr: 'z', to: 'low' }, [0x06, 0x00], { jr: '', to: 'take' },
    'low:', sel(0xC5), [0xDB, 0x2F, 0xB7], { jr: 'z', to: 'done' }, [0x47],
    'take:', sel(0xC7), [0x0E, 0x2F, 0xED, 0xB2], { jr: '', to: 'more' },
    'done:', set(0xC2, 4), ...waitBusy('w8'), [0xDB, 0x2F, 0xE6, 0x02, 0x32, 0x02, 0x9F, 0x3E, 0x01, 0x32, 0x00, 0x9F], { jr: '', to: 'end' },
    'bad:', sel(0xC3), [0xDB, 0x2F, 0x32, 0x02, 0x9F, 0x3E, 0xE0, 0x32, 0x00, 0x9F],
    'end:', { jr: '', to: 'end' },
  ]);
  poke(m, 0x8000, Uint8Array.from(bytes));
  poke(m, 0xA000, Uint8Array.from({ length: 1300 }, (_, i) => (i * 13 + 5 + (i >> 8) * 7) & 255));
  poke(m, 0xC000, Uint8Array.from({ length: 16384 }, (_, i) => (i * 7 + 1 + (i >> 8)) & 255));
  poke(m, 0x90FF, Uint8Array.from([0x00])); poke(m, 0x9100, Uint8Array.from([0x92]));
  poke(m, 0x9200, Uint8Array.from([0xF5, 0x3A, 0x01, 0x9F, 0x3C, 0x32, 0x01, 0x9F, 0xF1, 0xFB, 0xED, 0x4D]));      // push af : ($9F01)++ : pop af : ei : reti
  setState(m, { pc: 0x8000, sp: 0x9F00, im: 1, iy: 0x5C3A });
  return m;
}

// Network E3 (tests/fpga-net-scene.mjs): the registers $D0-$D9 from a 2068 program on the whole board, through OUT ($27) and port $2F. A line to machine 2 and its
// answer ($A000 up: $D0, status, error, error, bytes waiting, this machine's number; the answer at $A010); half a line, then a report through the stock ROM's
// error path ($A008: the bytes of the next answer; at $A020); a web page ($A009 the error; $A040). $9F00 = 1 at the end, $9F01 counts the interrupts.
// The JS machine has no network here: nothing is compared.
export function netSceneSetup({ f9Machine, poke, setState, counted, assemble, Z }) {
  const m = counted(f9Machine('classic-f9', {}));
  const sel = (r) => [0x3E, r, 0xD3, 0x27];
  const set = (r, v) => [...sel(r), 0x3E, v, 0xD3, 0x2F];
  const get = (r, at) => [...sel(r), 0xDB, 0x2F, 0x32, at & 255, at >> 8];
  const text = (s) => [...sel(0xD7), ...[...s].flatMap((c) => [0x3E, c.charCodeAt(0), 0xD3, 0x2F])];
  let n = 0;
  const wait = () => { const l = 'w' + (n++); return [sel(0xD1), [0x01, 0x00, 0x00], l + ':', [0xDB, 0x2F, 0xE6, 0x01], { jr: 'z', to: l + 'x' }, [0x0B, 0x78, 0xB1], { jr: 'nz', to: l }, l + 'x:']; };
  const take = (countAt, to) => { const l = 't' + (n++); return [[0x3A, countAt & 255, countAt >> 8, 0xB7], { jr: 'z', to: l }, [0x47], sel(0xD7), [0x0E, 0x2F, 0x21, to & 255, to >> 8, 0xED, 0xB2], l + ':']; };
  const items = [
    [0x31, 0x00, 0xBF, 0x3E, 0x90, 0xED, 0x47], Z.im2, Z.ei,
    get(0xD0, 0xA000), set(0xD4, 0), text('2\0'), set(0xD2, 3), ...wait(), get(0xD1, 0xA001), get(0xD3, 0xA002),
    text('HELLO\r'), ...wait(), get(0xD3, 0xA003),
    set(0xD2, 5), ...wait(), get(0xD5, 0xA004), get(0xD8, 0xA005), ...take(0xA004, 0xA010),
    // the report: ERR_SP points at the address to go on at
    [0x21], { word: 'after' }, [0xE5, 0xED, 0x73, 0x3D, 0x5C], text('AB'), [0xCF, 0x05],
    'after:', [0x31, 0x00, 0xBF], Z.ei,
    ...wait(), text('CD\r'), ...wait(), set(0xD2, 5), ...wait(), get(0xD5, 0xA008), ...take(0xA008, 0xA020),
    set(0xD4, 1), text('example.com/x\0'), set(0xD2, 1), ...wait(), get(0xD3, 0xA009), [0x3E, 0x10, 0x32, 0x0A, 0xA0], ...take(0xA00A, 0xA040),
    [0x3E, 0x01, 0x32, 0x00, 0x9F],
    'end:', { jr: '', to: 'end' },
  ];
  const { bytes } = assemble(0x8000, items);
  poke(m, 0x8000, Uint8Array.from(bytes));
  poke(m, 0x90FF, Uint8Array.from([0x00])); poke(m, 0x9100, Uint8Array.from([0x92]));
  poke(m, 0x9200, Uint8Array.from([0xF5, 0x3A, 0x01, 0x9F, 0x3C, 0x32, 0x01, 0x9F, 0xF1, 0xFB, 0xED, 0x4D]));
  setState(m, { pc: 0x8000, sp: 0xBF00, im: 1, iy: 0x5C3A });
  return m;
}
