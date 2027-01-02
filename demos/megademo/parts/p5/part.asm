; Proof P5: a landscape from a real height map, 128 columns of 48 steps, front to back, into 88 rows of mode 1 (every
; second line of the picture); the engine copies each row onto the line below; then the flip. SP reads the ray's
; offsets. Alternate set: C = the highest row drawn in the column, DE = the byte above it, HL/B scratch.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_RAYS (6), BANK_MAP (2)

COLPAGE equ $2C
ROWPAGE equ $2D
SCREEN  equ $6000                   ; slots 3-5: the hidden picture, a row of ours every 256 bytes
DIRS    equ 510
PERBANK equ 85

        org $2000
        jp init
        jp frame
        jp leave

init:   ld a,1
        call FW_MODE
        ld hl,pal
        ld e,0
        ld bc,16
        call FW_PALETTE
        SLOT 6,BANK_MAP
        SLOT 7,BANK_MAP+1
        ld a,0
        call FW_CLEAR
        ld hl,text
        ld de,$0001
        ld a,3
        call FW_CAPTION
        ld hl,0
        ld (pos),hl
        ld (dir),hl
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        ret

frame:  call now
        ld (start),hl
        ld (startf),a
        ; the picture to draw in, over slots 3-5
        SLOT 3,$E0
        SLOT 4,$E1
        SLOT 5,$E2
        ; where the first ray is: bank dir / 85, byte (dir % 85) x 96
        ld hl,(dir)
        ld b,0
        ld de,-PERBANK
.div:   ld a,h
        or a
        jr nz,.more
        ld a,l
        cp PERBANK
        jr c,.got
.more:  add hl,de
        inc b
        jr .div
.got:   ld a,b
        ld (bank),a
        ld a,PERBANK
        sub l
        ld (left),a                 ; rays left in this bank
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; x 32
        ld d,h
        ld e,l
        add hl,hl
        add hl,de                   ; x 96
        ld de,$4000
        add hl,de
        ld (ray),hl
        call mapbank
        xor a
        ld (column),a
        ld (spsave),sp
        ld sp,(ray)
        ld bc,(pos)
        exx
        ld de,SCREEN+$5700          ; row 87, column 0
        ld c,88
        exx
col:
        include "steps.inc"
        ; ---- the sky above what was drawn
        exx
        ld a,c
        or a
        jr z,.nosky
        ld b,a
        ld hl,skyrow-1
        add a,l
        ld l,a
        jr nc,.s
        inc h
.s:     ld a,(hl)
        ld (de),a
        dec hl
        dec d
        djnz .s
.nosky: ld d,(SCREEN>>8)+87
        inc e
        ld c,88
        exx
        ; ---- the next ray
        ld hl,left
        dec (hl)
        jr nz,.same
        ld (hl),PERBANK
        ld sp,(spsave)
        ld hl,bank
        ld a,(hl)
        inc a
        cp 6
        jr c,.b
        xor a
.b:     ld (hl),a
        call mapbank
        ld sp,$4000
.same:  ld hl,column
        inc (hl)
        bit 7,(hl)
        jp nz,drawn
        ld a,(hl)
        and 31
        jp nz,col
        ld (ray),sp                 ; four times a picture: the music
        ld sp,(spsave)
        call FW_TICK
        ld sp,(ray)
        jp col

drawn:  ld sp,(spsave)
        ; ---- each row onto the line below it: command 5, 256 x 1
        ld hl,rowpar
        ld b,12
        ld d,0
.par:   ld a,$50
        out (SEL),a
        ld a,d
        out (DAT),a
        ld a,$51
        out (SEL),a
        ld a,(hl)
        out (DAT),a
        inc hl
        inc d
        djnz .par
        ld d,0                      ; y
        ld b,88
.rows:  REG $50,2
        SELREG $51
        ld a,d
        out (DAT),a
        REG $50,10
        SELREG $51
        ld a,d
        inc a
        out (DAT),a
        REG $52,5
        inc d
        inc d
        djnz .rows
.busy:  SELREG $52
        in a,(DAT)
        rla
        jr c,.busy
        ; ---- the figures: lines from the start of the drawing to here
        call now                    ; HL = line, A = frame
        ld de,(start)
        or a
        sbc hl,de
        ld de,262
        ld b,a
        ld a,(startf)
        ld c,a
        ld a,b
        sub c
        jr z,.have
.fr:    add hl,de
        dec a
        jr nz,.fr
.have:  ld (RESULT+0),hl
        ld de,(RESULT+2)
        or a
        sbc hl,de
        jr c,.nm
        add hl,de
        ld (RESULT+2),hl
.nm:    call FW_FLIP
        ld hl,(RESULT+4)
        inc hl
        ld (RESULT+4),hl
        ; ---- fly on: turn a little, and one step forward
        ld hl,(dir)
        inc hl
        inc hl
        ld de,DIRS
        or a
        sbc hl,de
        jr nc,.w
        add hl,de
.w:     ld (dir),hl
        ld hl,(pos)
        ld de,128+1
        add hl,de
        ld (pos),hl
        ret

; HL = the line, A = the frame counter
now:    SELREG $66
        in a,(DAT)
        ld l,a
        SELREG $67
        in a,(DAT)
        and 1
        ld h,a
        SELREG $65
        in a,(DAT)
        ret

mapbank:
        ld a,(bank)
        add a,BANK_RAYS
        ld e,a
        ld a,2
        jp FW_MAP

leave:  jp FW_FADE

pal:
        include "pal.inc"
        include "sky.inc"
; command 5's parameters: x 0, y, width 256, height 1, to x 0, to y
rowpar: dw 0, 0, 256, 1, 0, 1
text:   db "P5  A landscape from a map",0
pos:    dw 0
dir:    dw 0
ray:    dw 0
spsave: dw 0
start:  dw 0
startf: db 0
bank:   db 0
left:   db 0
column: db 0

        ASSERT $ <= $2C00
        org $2C00
        incbin "tables.bin"
        SAVEBIN "part.bin", $2000, $2000
