; Proof P1: a new set of 20 colours every line (FW_RING) in a 256-colour picture with sprites, the border through
; the palette, and where in its line a border write lands. MODE is 6 (512 x 384) or 4 (512 x 192).
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_PIC, BANK_STREAM, BANK_SHAPE, BANK_FIXED

        IF MODE == 6
PICLEN  equ 196608
        ELSE
PICLEN  equ 98304
        ENDIF
SHAPEAT equ $60000                  ; video: where sprite shapes are

        org $2000
        jp init
        jp frame
        jp leave

init:   ld a,MODE
        call FW_MODE
        ; the ring's entries black, the fixed 16
        REG $42,16
        SELREG $43
        ld b,240
.k:     xor a
        out (DAT),a
        out (DAT),a
        out (DAT),a
        djnz .k
        SLOT 4,BANK_FIXED
        ld hl,$8000
        ld e,0
        ld bc,16
        call FW_PALETTE
        ld hl,dshape
        call FW_DMA
        ld hl,dpic
        call FW_DMA
        ; eight birds
        REG $62,0
        REG $60,0
        SELREG $61
        ld hl,birds
        ld bc,64*256+DAT
        otir
        REG $64,3
        ld hl,text                  ; drawn on the picture in hand, which is shown next
        ld de,$000F
        ld a,2                      ; the drawn picture
        call FW_CAPTION
        SLOT 4,BANK_STREAM
        SLOT 5,BANK_STREAM+1
        xor a
        ld (RESULT+0),a
        ld (RESULT+1),a
        jp FW_FLIP

frame:  ; the border test: a write as soon as $66 has the new number, on six lines of the top border. The poll is
        ; tight (about 30 T a turn), so the write is made in the 150 T before the line's first visible dot
        ld hl,19
        call FW_LINE
        SELREG $66
        ld e,20
        ld b,6
        ld c,2
.t:     in a,(DAT)
        cp e
        jr nz,.t
        ld a,c
        out ($FE),a
        xor 3                       ; 2, 1, 2, ...
        ld c,a
        inc e
        inc e
        djnz .t
.u:     in a,(DAT)
        cp e
        jr nz,.u
        xor a
        out ($FE),a
        ld hl,$8000
        call FW_RING
        ld hl,(RESULT+4)            ; frames of the ring done
        inc hl
        ld (RESULT+4),hl
        ret

leave:  call FW_FADE
        jp FW_SPRITESOFF

dshape: db 1
        db (BANK_SHAPE*8192) & 255, ((BANK_SHAPE*8192) >> 8) & 255, (BANK_SHAPE*8192) >> 16
        db 2
        db SHAPEAT & 255, (SHAPEAT >> 8) & 255, SHAPEAT >> 16
        db 0, 2, 0, 0
dpic:   db 1
        db (BANK_PIC*8192) & 255, ((BANK_PIC*8192) >> 8) & 255, (BANK_PIC*8192) >> 16
        db 2
        db 196608 & 255, (196608 >> 8) & 255, 196608 >> 16
        db PICLEN & 255, (PICLEN >> 8) & 255, PICLEN >> 16, 0

        MACRO BIRD x, y, f
        db x & 255, x >> 8, y & 255, y >> 8, f, 1, 0, 0
        ENDM
        IF MODE == 6
birds:  BIRD 60,60,0
        BIRD 96,76,1
        BIRD 130,54,0
        BIRD 380,90,1
        BIRD 412,72,0
        BIRD 452,96,1
        BIRD 300,40,0
        BIRD 200,100,1
text:   db "P1  Mode 6: 512 x 384, 20 new colours every line, 8 sprites",0
        ELSE
birds:  BIRD 60,30,0
        BIRD 96,38,1
        BIRD 130,27,0
        BIRD 380,45,1
        BIRD 412,36,0
        BIRD 452,48,1
        BIRD 300,20,0
        BIRD 200,50,1
text:   db "P1b  Mode 4: 512 x 192, 20 new colours every line, 8 sprites",0
        ENDIF
        SAVEBIN "part.bin", $2000, $-$2000
