; A dummy part: stripes of one family of colours that scroll past, and a caption that stays. VARIANT 1 or 2.
        DEVICE NOSLOT64K
        include "frame.inc"

        org $2000
        jp init
        jp frame
        jp leave

init:   ld hl,0
        ld (RESULT+4),hl
        ld a,2
        call FW_MODE
        ld a,(F_VARIANT)            ; listed a second time: a border of another colour
        add a,a
        out ($FE),a
        ld hl,fixed
        ld e,0
        ld bc,16
        call FW_PALETTE
        ; 64 colours from 16 up: a ramp there and back
        REG $42,16
        SELREG $43
        ld b,64
        ld c,0
.col:   ld a,c
        cp 32
        jr c,.up
        ld a,63
        sub c
.up:    add a,a
        add a,a                     ; 0..124
        ld e,a
        IF VARIANT == 1
        add a,a
        out (DAT),a                 ; red up fast
        ld a,e
        srl a
        add a,20
        out (DAT),a
        ld a,e
        add a,60
        out (DAT),a
        ELSE
        srl a
        out (DAT),a
        ld a,e
        add a,a
        out (DAT),a
        ld a,e
        add a,40
        out (DAT),a
        ENDIF
        inc c
        djnz .col
        ; the picture, drawn where it is not seen: 192 lines, colour 16 + ((x + 2y) / 4) and 63. One ramp of 512 bytes
        ; in video bank 56, then each line is 256 of them by DMA from 2y (VARIANT 2: -2y): quick, so the cut is short
        REG $48,56
        SLOT 7,$E0
        ld hl,$E000
.ramp:  ld a,l
        rrca
        rrca
        and 63
        add a,16
        ld (hl),a
        inc hl
        ld a,h
        cp $E2
        jr nz,.ramp
        SLOT 7,$FF
        REG $48,24
        ld b,0                      ; y
.line:  ld a,b
        add a,a
        IF VARIANT == 2
        neg
        ENDIF
        ld (row+1),a
        ld a,b
        ld (row+6),a
        ld hl,row
        push bc
        call FW_DMA
        pop bc
        inc b
        ld a,b
        cp 192
        jr nz,.line
        ld hl,text
        ld a,3
        ld de,$000F
        call FW_CAPTION
        call FW_FLIP
        xor a
        ld (offset),a
        ret

frame:  call FW_WAITFR
        ld hl,(RESULT+4)            ; pictures
        inc hl
        ld (RESULT+4),hl
        ld a,(offset)
        add a,VARIANT
        ld (offset),a
        ld c,a
        REG $68,c
        REG $69,0
        ret

leave:  ld hl,fixed                 ; one plain colour at once: the cut is short
        jp FW_BLANK

offset: db 0
; 256 bytes from video $70000 + start, to line y of picture 1 ($30000 + y x 256)
row:    db 2, 0,0,7, 2, 0,0,3, 0,1,0, 0
fixed:  db 0,0,0, 20,16,40, 60,20,30, 120,60,40, 20,60,90, 40,120,60, 180,150,40, 200,200,200
        db 90,90,100, 255,120,60, 255,60,60, 60,200,255, 120,255,160, 255,220,90, 180,200,255, 255,244,214
        IF VARIANT == 1
text:   db "Part one. Any key: next. Q: out",0
        ELSE
text:   db "Part two. Any key: next. Q: out",0
        ENDIF
        SAVEBIN "part.bin", $2000, $-$2000
