// Step D2: where the 64-column screen banks differ from stock's S0 (docs/STEP_D_REVIEW.md, finding 2). Used by
// rom-video/build.mjs. The 32x24 bank is stock's S0 moved (nothing here applies to it). For the two 64-column banks
// (64x24: modes 3, 4; 64x48: modes 5, 6) every stock instruction that depends on the screen's size, or that writes
// stock screen memory, is listed here with its stock address, and the build prints the table with the address of each
// in the bank (out/rom-video/geometry.txt). A stock position is C = COLS + 1 - column, B = ROWS - line.
// Two kinds: a line (one stock instruction replaced by text) and a range (stock lines from `from` to `to`, by stock
// address, replaced by a block that defines every label the range defined and others use).
"use strict";

export const VARIANTS = [
  { id: 'text32', cols: 32, rows: 24, big: false, asm: 'bank.asm', file: 'screen-bank.bin', modes: '0-2' },
  { id: 'text64x24', cols: 64, rows: 24, big: true, asm: 'bank64x24.asm', file: 'screen-bank-64x24.bin', modes: '3, 4' },
  { id: 'text64x48', cols: 64, rows: 48, big: true, asm: 'bank64x48.asm', file: 'screen-bank-64x48.bin', modes: '5, 6' },
];

// Stock S0 instructions with a size in them that stay as they are in the 64-column banks, and why (the build checks that
// every such instruction is either here or in the table below).
export const NOT_GEOMETRY = {
  0x0517: 'CP $18: the control code TAB, not a line count',
  0x05A9: 'CP $16: the control code AT',
  0x0503: 'CP $20: the first printable character code',
  0x055C: 'a space (P_RT)',
  0x05E7: 'a space (the tab padding)',
  0x06A5: 'CP $20: the character code of a space',
  0x0709: 'the printer buffer, 32 characters (LPRINT stays 32 wide)',
  0x074C: 'SUB $1F: the token number',
  0x0754: 'a space',
  0x0774: 'a space',
  0x0789: 'CP $20: the message number is a character',
  0x07FA: 'OR $20: lower case',
  0x09F5: 'the unused key-wait snippet after A_09D6: the keyboard mask',
  0x0A16: 'K_DUMP (COPY): stock memory, 32 bytes a line (COPY prints stock memory in every mode)',
  0x09F7: 'the unused key-wait snippet after A_09D6: the keyboard mask',
  0x0A45: 'CLPRBUF: the printer position, 33 (LPRINT stays 32 wide)',
  0x0A68: 'PRSCAN: 32 printer characters',
};

// g: { cols, rows }. Returns the list of overrides.
export function overrides(g) {
  const W1 = g.cols + 1, R1 = g.rows + 1;
  const L = [];
  const line = (at, expect, what, text) => L.push({ at, expect, what, text });
  const range = (from, to, what, text) => L.push({ from, to, what, text });

  // The blocks below are longer than stock's code, so this short jump no longer reaches.
  line(0x0515, /JR C ?,A_0580/, 'JR out of reach: the bigger blocks below move A_0580 away', 'JP C,A_0580');
  // ---- cursor, new line, comma, AT and TAB ----------------------------------------------------------------------
  range(0x053A, 0x0551, 'P_LFT: the right edge ($22), the top line ($19), the new line ($21)', `P_LFT:  INC C
        LD A,$22                ; the printer: 34
        BIT PR,(IY+OFLAGS)
        JR NZ,geo_053b
        LD A,${W1 + 1}
geo_053b:
        CP C
        JR NZ,A_0551
        BIT PR,(IY+OFLAGS)
        JR NZ,A_054F
        INC B
        LD C,$02
        LD A,${R1}
        CP B
        JR NZ,A_0551
        DEC B
        LD C,${W1}
        JR A_0551
A_054F: LD C,$21                ; the printer: 33
A_0551: JP STTVC`);
  line(0x056D, /LD C,\$21/, 'P_NL: start of the new line (the printer leaves for DUMPPTR first)', `LD C,${W1}`);
  range(0x0576, 0x057E, 'PRINT comma: the next tab stop, every 16 columns', `QM0A5F: CALL LDTVCU
        BIT PR,(IY+OFLAGS)
        JR Z,geo_0576
        LD A,C                  ; the printer: stock's 16-column stops in 32
        DEC A
        DEC A
        AND $10
        JR A_05DA
geo_0576:
        LD A,${W1}              ; the screen: the next multiple of 16 after the column
        SUB C
        OR $0F
        INC A
        JR A_05DA`);
  line(0x05B2, /LD A,\$1F/, 'AT: the last column ($1F; the printer keeps 31)', `BIT PR,(IY+OFLAGS)
        LD A,${g.cols - 1}
        JR Z,geo_05b2
        LD A,$1F
geo_05b2:`);
  line(0x05C0, /LD A,\$16/, 'AT: the last line of the upper screen ($16 = 22)', `LD A,${g.rows - 2}`);
  line(0x05DF, /AND \$1F/, 'TAB and comma: the line width mask (the printer keeps $1F)', 'CALL geo_and');
  // ---- the letter ------------------------------------------------------------------------------------------------
  line(0x06B6, /LD A,\$21/, 'a letter: the column after the end of a line, start of the next', `LD A,${W1}`);
  line(0x06D0, /LD A,\(PFLAG\)/, 'a letter on the TV goes to the chip (text64.asm, tvletter64); the stock loop is the printer\'s', `BIT PR,(IY+OFLAGS)
        JP Z,tvletter64
        LD A,(PFLAG)`);
  line(0x0703, /POP HL/, 'where tvletter64 rejoins stock', 'letter_done: POP HL');
  // ---- scroll, "scroll?", the lower screen --------------------------------------------------------------------------
  line(0x07C8, /LD A,\$18/, 'TVFUL: the screen has 24 lines ($18): SCR_CT := lines - B', `LD A,${g.rows}`);
  range(0x080D, 0x0832, 'TVFUL: scroll one line, the new line, swap the colours of the lower lines', `A_080D: CALL scroll_upper64
        LD B,(IY+ODFSZ)
        INC B
        LD C,${W1}
        RET`);
  line(0x0844, /SUB \$19/, 'the lower screen may grow to lines + 1 ($19)', `SUB ${R1}`);
  line(0x0866, /LD B,\$18/, 'the lower screen grows: all the lines move up ($18)', `LD B,${g.rows}`);
  range(0x08B9, 0x08C9, 'CLLHS: the old lower lines above the last two get ATTR_P ($5AC0, 32 bytes a line)', 'CALL cllhs_upper64');
  line(0x08E5, /LD BC,\$1721/, 'the lower screen\'s first line: line 23 ($17), start of line ($21)', `LD BC,${(g.rows - 1) * 256 + W1}`);
  line(0x08ED, /LD \(XCOORD\),HL/, 'CLS puts COORDS at 0,0: the high bits of its x and y ($5D, step D3) too', `LD (XCOORD),HL
        XOR A
        CALL gfx_setx`)
  line(0x08FF, /LD B,\$18/, 'CLS: 24 lines ($18); stock memory is cleared too', `CALL cls_stock
        LD B,${g.rows}`);
  line(0x0911, /LD BC,\$1821/, 'CLS: the top left corner: line 24 ($18), start of line ($21)', `LD BC,${g.rows * 256 + W1}`);
  range(0x0914, 0x0936, 'STTVC: the print position to the cell (line * 64 + column) or to the printer buffer', `STTVC:  LD HL,PRBUF
        BIT PR,(IY+OFLAGS)
        JR NZ,A_092F
        LD A,B
        BIT LHS,(IY+OTVFLAG)
        JR Z,A_0929
        ADD A,(IY+ODFSZ)
        SUB ${g.rows}
A_0929: PUSH BC
        LD B,A
        CALL A_09D6
        POP BC
        LD A,${W1}
        JR geo_0931
A_092F: LD A,$21                ; the printer: 33
geo_0931:
        SUB C
        LD E,A
        LD D,$00
        ADD HL,DE
        JP STTVCU`);
  range(0x0939, 0x09E6, 'SCRL1, SCRLB, CLS_B, A_09D6: the scrolls and clears are messages to the chip (text64.asm)', `SCRL1:  LD B,${g.rows - 1}
SCRLB:  CALL tell_scroll
        LD B,$01
CLS_B:  PUSH BC
        LD A,${g.rows}
        SUB B
        LD D,A
        LD E,B
        CALL clr_rows
        POP BC
        LD C,${W1}
        RET
A_09D6: LD A,${g.rows}
        SUB B
        LD H,A
        LD L,$00
        SRL H
        RR L
        SRL H
        RR L
        RET`);
  return L;
}

// Chunk-0 and chunk-1 places outside S0 that depend on the size (all four go through call-in stubs in every bank).
export const SIZE_PATCHES = [
  { at: 0x0E72, size: 8, bank: 'scr_ct', what: 'SCR_CT := lines + 1 - line, before every command ($19)' },
  { at: 0x2254, size: 3, bank: 'in_col', what: 'INPUT: the input column is the left edge ($21)' },
  { at: 0x225B, size: 3, bank: 'in_ct', what: 'INPUT: SCR_CT := lines + 1 - line ($19)' },
  { at: 0x150F, size: 3, bank: 'list_n', what: 'LIST: characters that fit above the current line (704 = 22 x 32)' },
];
