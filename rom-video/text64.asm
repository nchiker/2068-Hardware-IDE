; Step D2: text in 64 columns (modes 3-6). In the 64-column screen banks the stock memory routines of S0 (the address
; sums, the letter, the scrolls, the clears) are replaced (rom-video/build.mjs, overrides) by messages to the SCLD 2
; (docs/STEP_D_REVIEW.md, finding 2). The print position keeps stock's form: C = COLS+1 - column, B = ROWS - line; DFCC
; and DFCCL hold the cell number (line * 64 + column) instead of a screen address. Written for TS2068 Hardware Lab (MIT).
; Every routine keeps what its caller needs, and puts back the program's chosen register (port $27).
LETTER  equ 10                  ; command 10: a letter told in full (core/scld2.js)
BOX     equ 4                   ; command 4: a box, in ink, or in paper when parameter 15 bit 0 is set
LINK    equ $45
HOLD    equ 8                   ; $45 bit 3: stock screen writes are not drawn at all
SAVECLEAR equ 7                 ; colour operations 7 and 8: save and restore the clearing colours (parameters 29-31)
RESTORECLEAR equ 8

; AND by the width of the line: 31 for the printer (32 characters), COLS-1 for the screen. Flags as AND.
geo_and:
        bit PR,(iy+OFLAGS)
        jr nz,.printer
        and COLS-1
        ret
.printer:
        and $1F
        ret

; A letter (from A_06B4's place, $06D0, when printing to the TV): DE = the 8 bytes of its shape, HL = the cell
; (line * 64 + column). Command 10 with everything told: the pattern by OTIR straight from DE, the column and line, and
; the flags (parameters 26 and 27, the current ink and paper, the chip keeps). BC and HL are on the stack: it ends in
; the stock code that pops them. Not exact: BRIGHT 8 and FLASH 8 ("as it was") draw as 0 (the picture is the chip's, not
; stock memory).
tvletter64:
        in a,(SELECT)
        push af
        ld a,PINDEX
        out (SELECT),a
        ld a,16
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ex de,hl                ; HL = the shape, DE = the cell
        ld c,DATA
        ld b,8
        otir                    ; parameters 16-23: the shape
        ld a,e
        and COLS-1
        out (c),a               ; 24: the column
        ld a,e
        rlca
        rlca
        and 3
        ld b,a
        ld a,d
        add a,a
        add a,a
        or b
        out (c),a               ; 25: the line
        ld a,PINDEX
        out (SELECT),a
        ld a,28
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld a,(PFLAG)            ; bit 0 OVER, bit 2 INVERSE: the chip's flags 1 and 0
        ld b,a
        rrca
        rrca
        and 1
        ld c,a
        ld a,b
        and 1
        add a,a
        or c
        ld c,a
        ld a,(ATTRT)            ; bit 6 BRIGHT, bit 7 FLASH: the chip's flags 2 and 3
        and $C0
        rrca
        rrca
        rrca
        rrca
        or c
        ld c,a
        ld a,(MASKT)            ; bit 6: BRIGHT 8, bit 7: FLASH 8 (keep what the cell has): the chip's flags 4 and 5
        and $C0
        rrca
        rrca
        or c
        out (DATA),a            ; 28: the flags
        ld a,COMMAND
        out (SELECT),a
        ld a,LETTER
        out (DATA),a
        pop af
        out (SELECT),a
        jp letter_done

; A box of whole lines in the permanent colours, paper only: D = the first line (0 at the top), E = how many.
clr_perm:
        in a,(SELECT)
        push af
        ld a,PINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld c,DATA
        xor a
        out (c),a
        out (c),a               ; 0-1: x 0
        ld l,d
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        out (c),l
        out (c),h               ; 2-3: y
        out (c),a
        ld a,COLS*8/256
        out (c),a               ; 4-5: the width
        ld l,e
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        out (c),l
        out (c),h               ; 6-7: the height
        ld a,PINDEX
        out (SELECT),a
        ld a,15
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld a,1
        out (c),a               ; 15: paper
        ld a,COMMAND
        out (SELECT),a
        ld a,BOX
        out (DATA),a
        pop af
        out (SELECT),a
        ret

; CLS_B's work: D = the first line, E = how many; the clearing colours are the permanent ones on the main screen and
; BORDCR's on the lower screen (they are saved, set from BORDCR with no flags, and put back). Parameters 29 and 30 are
; written directly: the temporary colours (26, 27) are left alone, because stock's auto-list clears the lower screen
; with no DO_ATTS after it and prints with them (Opus review of D2, finding 2).
clr_rows:
        bit LHS,(iy+OTVFLAG)
        jr z,clr_perm
        push bc
        ld bc,COLOP*256+SAVECLEAR
        call tell_bc
        ld bc,PINDEX*256+29
        call tell_bc
        ld a,(BORDCR)
        and 7
        ld c,a
        ld b,PDATA
        call tell_bc            ; 29: the clearing ink := BORDCR's
        ld bc,PINDEX*256+30
        call tell_bc
        ld a,(BORDCR)
        rrca
        rrca
        rrca
        and 7
        ld c,a
        ld b,PDATA
        call tell_bc            ; 30: the clearing paper := BORDCR's
        ld bc,PINDEX*256+31
        call tell_bc
        ld bc,PDATA*256
        call tell_bc            ; 31: no BRIGHT or FLASH
        call clr_perm
        ld bc,COLOP*256+RESTORECLEAR
        call tell_bc
        pop bc
        ret

; CLLHS ($08B9): the old lower lines above the last two go back to the permanent colours. B = the old size.
cllhs_upper64:
        ld a,b
        cp 3
        ret c
        ld a,ROWS
        sub b
        ld d,a
        ld a,b
        sub 2
        ld e,a
        jp clr_perm

; TVFUL's scroll ($080D): lines 1 to r move up one line and line r (the new line at the bottom of the upper screen) is
; cleared in the permanent colours; the lower lines stay where they are. r = ROWS - 1 - DFSZ. (Stock moves the lower
; lines too and swaps their colours back; with a blank lower screen the picture is the same.)
scroll_upper64:
        push bc
        ld a,ROWS-1
        sub (iy+ODFSZ)
        ld d,a
        in a,(SELECT)
        push af
        ld a,PINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld c,DATA
        xor a
        out (c),a
        out (c),a               ; 0-1: x 0
        ld a,8
        out (c),a
        xor a
        out (c),a               ; 2-3: y 8
        out (c),a
        ld a,COLS*8/256
        out (c),a               ; 4-5: the width
        ld l,d
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        out (c),l
        out (c),h               ; 6-7: r lines high
        xor a
        out (c),a
        out (c),a               ; 8-9: to-x 0
        out (c),a
        out (c),a               ; 10-11: to-y 0
        ld a,COMMAND
        out (SELECT),a
        ld a,COPY
        out (DATA),a
        pop af
        out (SELECT),a
        ld e,1
        call clr_perm
        pop bc
        ret

; CLS: stock memory is cleared too (owner, step D decision 3), with the hold on so the chip does not draw it: the
; bitmap to 0 and the colours to ATTR_P, as stock's CLS does. Keeps every register.
cls_stock:
        push af
        push bc
        push de
        push hl
        in a,(SELECT)
        push af
        ld a,LINK
        out (SELECT),a
        in a,(DATA)
        ld b,a
        or HOLD
        out (DATA),a
        push bc
        ld hl,$4000
        ld de,$4001
        ld bc,$17FF
        ld (hl),0
        ldir
        ld hl,$5800
        ld de,$5801
        ld bc,$02FF
        ld a,(ATTRP)
        ld (hl),a
        ldir
        pop bc
        ld a,LINK
        out (SELECT),a
        ld a,b
        out (DATA),a
        pop af
        out (SELECT),a
        pop hl
        pop de
        pop bc
        pop af
        ret

