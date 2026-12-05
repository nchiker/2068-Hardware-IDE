; The screen bank tells the SCLD 2 what stock's screen code has just done (docs/MACHINE_PLAN.md, 2.8; SCLD 2 steps
; B and C1). Assembled into the bank, in module b, after PLOTBC's copy (plot.asm). Written for TS2068 Hardware Lab
; (MIT). Labels paid_*: stock's own instructions, which tests charge when they give the telling code's time back.
; While the bank is in, the chip uses the ROM's register set and holds stock screen writes (they are drawn from
; stock memory when the bank closes), so only what stock memory cannot say is told: each letter in its own colours,
; and each scroll, so that lines keep their colours as they move. Every routine keeps every register and flag, and
; puts back the program's chosen register (port $27).

SELECT  equ $27
DATA    equ $2F
PINDEX  equ $50
PDATA   equ $51
COMMAND equ $52
COMING  equ $4B                 ; "a letter is coming": the chip takes it from stock's own writes
COPY    equ 5                   ; command 5: copy x, y, width, height to to-x, to-y
VMODE   equ $41
SHOWNPIC equ $46                ; step F: the picture shown, the picture drawn on
DRAWNPIC equ $47
SPRCONTROL equ $64              ; step F: sprites shown (bit 0) and go (bit 1)
PIXEL   equ $4C                 ; "a pixel is coming", with its mask
TFROMP  equ $4D                 ; temporary colours := permanent, checked against stock's ATTR_P byte
TFROMB  equ $4E                 ; temporary colours := this stock byte's (the lower lines)
COLOP   equ $4F                 ; colour operations (core/scld2.js, COLOUR_OP)
FILLOFF equ 0
PERMFROMTEMP equ 1
SAVE1   equ 2
RESTORE1 equ 3
SAVE2   equ 4
RESTORE2 equ 5
FILLON  equ 6
ERR_K   equ $13                 ; K Invalid colour
INKPARAM equ 26                 ; the ROM's register set: 26, 27 temporary ink and paper
PFLAG_INVERSE equ 2             ; PFLAG bit 2: INVERSE 1 now; bit 0: OVER 1 now

TELL_START:

; Before stock writes a letter (inserted before $06D0's LD A,(PFLAG), on its way to the TV or the printer): one
; message, "a letter is coming", with OVER. The chip takes the next 8 pixel rows written to one cell, and that cell's
; colour byte, as the letter, and draws it in its own colours (core/scld2.js). For the printer nothing is written to
; the screen, and the message lapses when the bank closes. Keeps every register and flag.
tell_coming:
        push af
        push bc
        in a,(SELECT)
        ld c,a                  ; the program's chosen register
        ld a,COMING
        out (SELECT),a
        ld a,(PFLAG)
        out (DATA),a            ; bit 0: OVER now
        ld a,c
        out (SELECT),a
        pop bc
        pop af
        ret

; Before stock moves the colour bytes in SCRLB ($0973): the bottom B character lines have moved up one line in stock
; memory. Tell the chip to move its picture of them (pixels and cell records) the same way. B: the line count.
        IF BIG == 0
tell_scroll:
        push af
        push bc
        push de
        push hl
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
        ld a,24
        sub b
        add a,a
        add a,a
        add a,a
        ld d,a
        out (c),a               ; 2-3: y, the first line moved
        xor a
        out (c),a
        out (c),a               ; 4-5: width 256
        inc a
        out (c),a
        ld a,b
        add a,a
        add a,a
        add a,a
        out (c),a               ; 6-7: height, B lines
        xor a
        out (c),a
        out (c),a               ; 8-9: to-x 0
        out (c),a
        ld a,d
        sub 8
        out (c),a               ; 10-11: to-y, one line up (below 0 when B = 24: the top line is dropped)
        sbc a,a
        out (c),a
        ld a,COMMAND
        out (SELECT),a
        ld a,COPY
        out (DATA),a
        pop af
        out (SELECT),a
        pop hl
        pop de
        pop bc
        pop af
        ret

        ELSE
; Step D2, 64 columns: the same message with 16-bit lines (a screen of 48 text lines is 384 pixel lines) and the
; mode's width (512). B lines from the bottom move up one line; the line above them is dropped.
tell_scroll:
        push af
        push bc
        push de
        push hl
        in a,(SELECT)
        push af
        ld a,ROWS
        sub b
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ex de,hl                ; DE = y, the first line moved
        ld l,b
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl               ; HL = the height, B lines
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
        out (c),e
        out (c),d               ; 2-3: y
        out (c),a
        ld a,COLS*8/256
        out (c),a               ; 4-5: the width
        out (c),l
        out (c),h               ; 6-7: the height
        xor a
        out (c),a
        out (c),a               ; 8-9: to-x 0
        ld hl,-8
        add hl,de
        out (c),l
        out (c),h               ; 10-11: to-y, one line up (below 0 when B = ROWS: the top line is dropped)
        ld a,COMMAND
        out (SELECT),a
        ld a,COPY
        out (DATA),a
        pop af
        out (SELECT),a
        pop hl
        pop de
        pop bc
        pop af
        ret
        ENDIF

; ---- step C1: colours 0-255 ------------------------------------------------------------------------------------
; Register B := C. Keeps every register and flag, and the program's chosen register.
tell_bc:
        push af
        in a,(SELECT)
        push af
        ld a,b
        out (SELECT),a
        ld a,c
        out (DATA),a
        pop af
        out (SELECT),a
        pop af
        ret

; A := the chip's mode, Z if 0. Keeps all but A and the flags.
vmode:  push bc
        in a,(SELECT)
        ld b,a
        ld a,VMODE
        out (SELECT),a
        in a,(DATA)
        ld c,a
        ld a,b
        out (SELECT),a
        ld a,c
        or a
        pop bc
        ret

; At DO_ATTS ($0888): the temporary colours become the permanent ones (main screen), or BORDCR's (lower lines).
tell_atts:
        push af
        push bc
        ld a,(TVFLAG)
        rrca
        jr c,.lower
        ld a,(ATTRP)
        ld b,TFROMP
        jr .tell
.lower: ld a,(BORDCR)
        ld b,TFROMB
.tell:  ld c,a
        call tell_bc
        pop bc
        pop af
        ret

; A colour operation, C, keeping everything.
        MACRO COLOUROP op
        push bc
        ld bc,COLOP*256+op
        call tell_bc
        pop bc
        ret
        ENDM
; $07CE/$080A: the scroll prompt saves and restores ATTR_T; $084B/$0874: the lower lines grow. Each replaces stock's
; LD, done here.
tell_save1:
paid_save1:     ld hl,(ATTRT)
                COLOUROP SAVE1
tell_restore1:
paid_restore1:  ld (ATTRT),hl
                COLOUROP RESTORE1
tell_save2:
paid_save2:     ld hl,(ATTRT)
                COLOUROP SAVE2
tell_restore2:
paid_restore2:  ld (ATTRT),hl
                COLOUROP RESTORE2
tell_fill_on:   COLOUROP FILLON         ; $08BC: CLLHS gives the old lower lines ATTR_P
tell_fill_off:  COLOUROP FILLOFF

; At CLS_B's colour bytes ($09BB): on the main screen they are ATTR_P, so drawn in the permanent colours.
tell_fill:
        push af
        ld a,(TVFLAG)
        rrca
        jr c,.lower
        push bc
        ld bc,COLOP*256+FILLON
        call tell_bc
        pop bc
.lower: pop af
        ret

; From the INK statement ($1C18, through a call-in): stock's LD HL,(ATTRT), and permanent := temporary. Then L, the
; byte stock stores in ATTR_P next, so the chip has the new permanent BRIGHT and FLASH at once, not only at the next
; DO_ATTS.
set_perm:
paid_perm:
        ld hl,(ATTRT)
        push bc
        ld bc,COLOP*256+PERMFROMTEMP
        call tell_bc
        ld b,TFROMP
        ld c,l
        call tell_bc
        pop bc
        ret

; From TEM7 and TEM9 ($1C01, $1C32, through a call-in; stock: CALL DO_ATTS). In modes 1 and 2 a colour statement
; goes to the main screen even after PRINT #n (step C decision 5): select it (SELECT ends in DO_ATTS for S).
tem_select:
        call vmode
        jp z,DO_ATTS
        ld a,$FE                ; stream -2, the main screen
        jp co_SELECT

; Colour codes for the TV (from $05AB: A = the code, 16-21; D = its value), in place of stock's TV_COL. In modes 1
; and 2 INK and PAPER take 0-15 or 0-255: ATTR_T keeps the low three bits, the mask and print flags never say "8" or
; "9", and the chip is told the full colour. Everything else, and mode 0, is stock's own code.
tv_col: cp $12
        jp nc,jo_TV_COL
        push af
        call vmode
        jr z,.stock
        rrca                    ; by the mode's colour count: modes 2, 4 and 6 have 256 colours, 1, 3 and 5 have 16
        jr nc,.any              ; 256 colours: 0-255
        ld a,d
        cp 16
        jr c,.any
        pop af
        rst $08
        db ERR_K
.stock: pop af
        jp jo_TV_COL
.any:   pop af
        cp $10
        ld a,d
        ld b,$07                ; INK: ATTR_T and MASK_T bits 0-2, PFLAG bit 4
        ld c,$10
        jr z,.store
        rlca
        rlca
        rlca
        ld b,$38                ; PAPER: bits 3-5, PFLAG bit 6
        ld c,$40
.store: ld hl,ATTRT
        xor (hl)
        and b
        xor (hl)
        ld (hl),a
        inc hl                  ; MASK_T
        ld a,b
        cpl
        and (hl)
        ld (hl),a
        inc hl                  ; PFLAG
        ld a,c
        cpl
        and (hl)
        ld (hl),a
        ld a,b
        cp $07
        ld a,INKPARAM
        jr z,.tell
        inc a
.tell:  ld b,PINDEX
        ld c,a
        call tell_bc
        ld b,PDATA
        ld c,d
        jp tell_bc

; Step F (docs/STEP_F_PLAN.md 1.3 item 10): the main loop reports ("0 OK", an error, BREAK) at $0EC8, where stock does
; LD A,$07 : OUT ($F5),A (the two instructions are done here; paid_*). In modes 1-6 the picture drawn on becomes the one
; shown, so the editor and the report are seen even after a program left the other one hidden; after a report that is not "0 OK" the
; sprites are off ($64 := 0). Mode 0 is stock's.
; Keeps every register and flag but A (stock leaves A = 7) and the flags.
report_fix:
        push bc
        in a,(SELECT)
        ld c,a                  ; the program's chosen register
        ld a,VMODE
        out (SELECT),a
        in a,(DATA)
        or a
        jr z,.out
        ld a,($5C3A)            ; ERR_NR: $FF after "0 OK". Any other report (an error, BREAK) puts the sprites off, so their records and
        inc a                   ; a stopped program's last frame do not stay over the report; they come back with the next *sprite.
        ld a,SPRCONTROL
        out (SELECT),a
        jr z,.keep              ; "0 OK": only "with flip" (bit 2) goes, so a typed *CAMERA or *SPRITE shows at the next frame
        xor a
        out (DATA),a
        jr .pics
.keep:  in a,(DATA)
        and 3
        out (DATA),a
.pics:  ld a,SHOWNPIC
        out (SELECT),a
        in a,(DATA)
        ld b,a
        ld a,DRAWNPIC
        out (SELECT),a
        in a,(DATA)
        cp b
        jr z,.out
        ld a,b
        out (DATA),a            ; drawn := shown (the chip draws what is marked into the old picture first)
.out:   ld a,c
        out (SELECT),a
        pop bc
paid_report1: ld a,$07
paid_report2: out ($F5),a
        ret

        INCLUDE "geometry.asm"
        IF BIG
        INCLUDE "text64.asm"
        ENDIF
        INCLUDE "graphics.asm"
TELL_END:
