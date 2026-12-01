; The screen bank tells the SCLD 2 what stock's screen code has just done (docs/MACHINE_PLAN.md, 2.8; SCLD 2 step
; B). Assembled into the bank, in module b, after the moved S0 code. Written for TS2068 Hardware Lab (MIT).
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

TELL_END:
