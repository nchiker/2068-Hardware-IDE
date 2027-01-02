; Proof P3: an object of 128 x 128 that turns in full colour (64 sprite shapes brought in by the DMA every frame, their
; records rewritten), over a sea redrawn every frame as 176 DMA rows, each with its own shift. Mode 2.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_RING (48), BANK_SEA, BANK_WAVES, BANK_PAL

WAVES   equ $C000                   ; slot 6
ROWS    equ WAVES+2048
SINE    equ WAVES+2816

        org $2000
        jp init
        jp frame
        jp leave

init:   ld a,2
        call FW_MODE
        SLOT 6,BANK_PAL
        ld hl,$C000
        ld e,0
        ld bc,256
        call FW_PALETTE
        SLOT 6,BANK_WAVES
        xor a
        ld (t),a
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        REG $62,0
        ld hl,text                  ; the caption on both pictures: the rows stop above it
        ld de,$000F
        ld a,3
        call FW_CAPTION
        call picture                ; the first picture, shapes and records before anything is shown
        call FW_FLIP
        SELREG $65
        in a,(DAT)
        ld (lastfr),a
        ret

frame:  call picture
        call FW_TICK
        ; lines used since the switch at line 39
        SELREG $66
        in a,(DAT)
        ld l,a
        SELREG $67
        in a,(DAT)
        and 1
        ld h,a                      ; HL = the line
        ld de,-39
        add hl,de
        jr c,.same
        ld de,262
        add hl,de
.same:  ld de,(RESULT+0)
        or a
        sbc hl,de
        jr c,.nomax
        add hl,de
        ld (RESULT+0),hl
.nomax: call FW_FLIP
        SELREG $65
        in a,(DAT)
        ld hl,lastfr
        ld b,(hl)
        ld (hl),a
        sub b
        dec a                       ; frames missed
        ld e,a
        ld d,0
        ld hl,(RESULT+2)
        add hl,de
        ld (RESULT+2),hl
        ld hl,(RESULT+4)
        inc hl
        ld (RESULT+4),hl
        ret

; one whole picture: shapes, sea, records (live at the next flip)
picture:
        ld hl,t
        inc (hl)
        ; ---- the shapes: turn t mod 24, into set t mod 4
        ld a,(turn)
        inc a
        cp 24
        jr c,.tt
        xor a
.tt:    ld (turn),a
        add a,a
        add a,BANK_RING             ; its first bank
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; bank x 32 = bits 8-23 of the address
        ld (dshape+2),hl
        ld a,(t)
        and 3
        rrca
        rrca                        ; set x $40
        ld (dshape+6),a
        ld hl,dshape
        call FW_DMA
        ; ---- the sea: 176 rows of 256 bytes from the 512-wide picture, into the hidden picture
        ld a,$F2                    ; the descriptor once: 256 bytes from added to video
        out (SEL),a
        xor a
        out (DAT),a
        ld a,$F3
        out (SEL),a
        ld hl,drow
        ld bc,$0C00+DAT
        otir
        ld a,(F_DRAWN)
        or a
        jr z,.p0
        ld a,3                      ; picture 1 is at $30000
.p0:    ld (.tgthi+1),a
        ld hl,ROWS
        ld c,DAT
        ld ixl,0                    ; y
        ld a,(t)
        ld ixh,a
.row:   ld a,(hl)                   ; phase
        inc hl
        add a,ixh
        ld e,a
        ld d,(hl)                   ; the wave's page (0-7)
        inc hl
        set 7,d
        set 6,d                     ; ... in slot 6
        ld a,$F2
        out (SEL),a
        ld a,1
        out (DAT),a
        ld a,$F3
        out (SEL),a
        ld a,(de)
        out (DAT),a                 ; 1: source low = the row's shift
        outi                        ; 2
        outi                        ; 3
        ld a,2
        out (DAT),a                 ; 4: video
        xor a
        out (DAT),a                 ; 5
        ld a,ixl
        out (DAT),a                 ; 6: line y
.tgthi: ld a,0
        out (DAT),a                 ; 7
        ld a,$F1
        out (SEL),a
        ld a,1
        out (DAT),a                 ; go: the CPU waits for the 256 bytes
        inc ixl
        ld a,ixl
        cp 176
        jr nz,.row
        ; ---- the records: 8 x 8 shapes of the set, where the object is now
        ld a,(t)
        ld l,a
        ld h,SINE>>8
        ld a,(hl)                   ; 0-127
        ld (ox),a
        ld a,(t)
        add a,a
        add a,64
        ld l,a
        ld a,(hl)
        srl a
        srl a                       ; 0-31
        add a,8
        ld (oy),a
        ld a,(t)
        and 3
        rrca
        rrca
        ld d,a                      ; the shape number
        REG $60,0
        SELREG $61
        ld c,DAT
        ld a,(oy)
        ld e,a
        ld h,8
.gy:    ld a,(ox)
        ld l,a
        ld b,8
.gx:    out (c),l                   ; x
        xor a
        out (DAT),a
        out (c),e                   ; y
        out (DAT),a
        out (c),d                   ; shape
        inc a
        out (DAT),a                 ; flags: shown
        dec a
        out (DAT),a
        out (DAT),a
        inc d
        ld a,l
        add a,16
        ld l,a
        djnz .gx
        ld a,e
        add a,16
        ld e,a
        dec h
        jr nz,.gy
        REG $64,7                   ; shown, go, with the flip
        ret

leave:  call FW_FADE
        jp FW_SPRITESOFF

; 16K of shapes: source bytes 1-2 are filled in (the low byte is 0), target $60000 + set x $4000
dshape: db 1, 0,0,0, 2, 0,0,6, 0,$40,0, 0
drow:   db 1, 0,0,0, 2, 0,0,0, 0,1,0, 0
text:   db "P3  New shapes every frame",0
t:      db 0
turn:   db 0
ox:     db 0
oy:     db 0
lastfr: db 0
        SAVEBIN "part.bin", $2000, $-$2000
