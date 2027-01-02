; POUR (proof Q6 and the scene): every row of the picture is the row above it (a DMA copy in video memory) with two
; 24-dot bars pushed over it, one the mirror of the other about the middle and in another metal, so the bars pour down
; as two twined ropes. Row 0 starts from the backdrop. The name bounces in sprite letters in front. Mode 2, 60
; pictures a second. Data: art.mjs.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_TAB, BANK_SHAPE, BANK_PATH (3)

LEN     equ 8*96
ROWS    equ 176
LIMIT   equ 209                     ; a rope's left dot is below this
PATH    equ $6000                   ; slot 3: 256 records of 32 bytes a bank
TAB     equ $8000                   ; slot 4: the tables' pages $80-$9A
OFF1P   equ $92
OFF2P   equ $94
WAVEC   equ TAB+24*256
METALS  equ TAB+25*256
SHAPEAT equ $60000
ROW     equ $C000                   ; slot 6: the row's video bank

        org $2000
        jp init
        jp frame
        jp leave

init:   ld a,2
        call FW_MODE
        SLOT 4,BANK_TAB
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        ld a,$FF
        ld (pathbank),a
        ld (metal),a
        xor a
        ld (capoff),a
        REG $62,0
        ld hl,dshape
        call FW_DMA
        ld hl,dblack                ; the 16 lines under the ropes, both pictures
        call FW_DMA
        ld a,3
        ld (dblack+7),a
        ld hl,dblack
        call FW_DMA
        xor a
        ld (dblack+7),a
        ld hl,text
        ld de,$000D
        ld a,3
        call FW_CAPTION
        ld a,1
        ld (full),a
        call picture
        call FW_FLIP
        call FW_WAITFR
        call picture
        call FW_FLIP
        xor a
        ld (full),a
        ld hl,lowpal                ; entries 0-15
        ld e,0
        ld bc,16
        call FW_PALETTE
        call colours
        SELREG $65
        in a,(DAT)
        ld (lastfr),a
        ret

frame:  call picture
        call FW_TICK
        ld a,(rec+15)
        and 4
        jr nz,.black                ; (no picture: nothing to measure)
        SELREG $66
        in a,(DAT)
        ld l,a
        SELREG $67
        in a,(DAT)
        and 1
        ld h,a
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
        call colours
        jr .count
.black: ld hl,blackc
        call FW_BLANK
        call FW_WAITFR
.count: SELREG $65
        in a,(DAT)
        ld hl,lastfr
        ld b,(hl)
        ld (hl),a
        sub b
        dec a
        ld e,a
        ld d,0
        ld hl,(RESULT+2)
        add hl,de
        ld (RESULT+2),hl
        ld hl,(RESULT+4)
        inc hl
        ld (RESULT+4),hl
        ret

; the wave behind goes round, the metals change every two bars, the border beats
colours:
        ld a,(rec+10)
        ld l,a
        add a,a
        add a,l
        ld l,a
        ld h,0
        ld de,WAVEC
        add hl,de
        ld e,96
        ld bc,32
        call FW_PALETTE
        ld a,(rec+11)
        ld hl,metal
        cp (hl)
        jr z,.m
        ld (hl),a
        ld l,a
        ld h,0
        add a,a                     ; metal x 72 (144 at most)
        add a,a
        add a,a
        add a,l
        add a,a
        add a,a
        add a,a
        ld l,a
        ld de,METALS                ; the first rope's 24 colours, then the next metal's for the second
        add hl,de
        push hl
        ld e,32
        ld bc,24
        call FW_PALETTE
        pop hl
        ld de,72
        add hl,de
        ld e,64
        ld bc,24
        call FW_PALETTE
.m:     ld hl,rec+12
        ld e,7
        ld bc,1
        call FW_PALETTE
        ld a,7
        out ($FE),a
        ld a,(rec+15)               ; the caption goes after two bars: its ink becomes its paper
        and 1
        ret z
        ld a,(capoff)
        or a
        ret nz
        inc a
        ld (capoff),a
        REG $42,13
        SELREG $43
        xor a
        out (DAT),a
        out (DAT),a
        out (DAT),a
        ret

; one whole picture into the hidden one
picture:
        ld hl,(F_NOW)
        ld de,(F_BEGIN)
        or a
        sbc hl,de
        ld de,SKIP
        add hl,de
        ld de,LEN
        or a
        sbc hl,de
        add hl,de
        jr c,.in
        ld hl,LEN-1
.in:    ld a,(pathbank)
        cp h                        ; 256 records a bank
        jr z,.have
        ld a,h
        ld (pathbank),a
        push hl
        add a,BANK_PATH
        ld e,a
        ld a,3
        call FW_MAP
        pop hl
.have:  ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        set 5,h
        set 6,h                     ; PATH
        ld de,rec
        ld bc,32
        ldir
        ld a,(rec+15)
        and 4
        ret nz
        ; the rows' constants
        ld a,(rec+4)
        ld (a1+1),a
        ld a,(rec+5)
        ld (a2+1),a
        ld a,(rec+8)
        add a,TAB>>8
        ld (a1s+1),a
        ld a,(rec+9)
        add a,TAB>>8
        ld (a2s+1),a
        ld hl,(rec+0)
        ld (ac+1),hl
        ld (ac2+1),hl
        ld a,(rec+2)
        ld hl,full
        bit 0,(hl)
        jr z,.x0
        xor a
.x0:    ld (x1+1),a
        ld (x2+1),a
        add a,a
        neg
        ld (drow+8),a               ; 256 - 2x
        ld a,0
        jr nz,.wide
        inc a
.wide:  ld (drow+9),a
        ld a,(F_DRAWN)
        or a
        jr z,.p0
        ld a,3
.p0:    ld (shi+1),a
        ld (thi+1),a
        ld (dfirst+7),a
        ld hl,dfirst                ; row 0: the backdrop
        call FW_DMA
        SELREG $F2                  ; the copy of a row: video to video, 256 bytes
        xor a
        out (DAT),a
        SELREG $F3
        ld hl,drow
        ld bc,$0C00+DAT
        otir
        ld iyl,0                    ; y
        ld (spsave),sp
        ld a,$E0
        ld (vbank),a
rowbank:  ld a,(vbank)
        ld e,a
        ld a,6
        call FW_MAP
        ld c,32                     ; rows of this bank
        ld a,ROW>>8
        ld (rowhi),a
rowloop:   ld a,iyl
        or a
        jr z,rowbars
        ld a,$F2
        out (SEL),a
        ld a,1
        out (DAT),a
        ld a,$F3
        out (SEL),a
x1:     ld a,0
        out (DAT),a                 ; 1: from x
        ld a,iyl
        dec a
        out (DAT),a                 ; 2: the row above
shi:    ld a,0
        out (DAT),a                 ; 3
        ld a,2
        out (DAT),a                 ; 4: video
x2:     ld a,0
        out (DAT),a                 ; 5
        ld a,iyl
        out (DAT),a                 ; 6
thi:    ld a,0
        out (DAT),a                 ; 7
        ld a,$F1
        out (SEL),a
        ld a,1
        out (DAT),a
rowbars:  ; ---- the first rope: its left dot = centre + slow swing + quick swing
        ld a,iyl
        ld l,a
        ld h,OFF1P
        ld a,(hl)
a1:     add a,0
        ld e,a
a1s:    ld d,TAB>>8
        ld h,OFF2P
        ld a,(hl)
a2:     add a,0
        ld l,a
a2s:    ld h,TAB>>8
        ld a,(de)
        add a,(hl)
        ld e,a
        add a,a
        sbc a,a
        ld d,a                      ; DE = how far from the middle
ac2:    ld hl,0                     ; the second rope: the mirror
        or a
        sbc hl,de
        ld a,h
        or a
        jr nz,.off
        ld a,l
        cp LIMIT
        jr c,.on
.off:   ld a,255
.on:    ld (x2b+1),a
ac:     ld hl,0
        add hl,de                   ; the first rope's left dot
        ld a,h
        or a
        jr nz,second                ; off the screen (only on the way out)
        ld a,l
        cp LIMIT                    ; past what is copied
        jr nc,second
        ld a,(rowhi)
        ld h,a
        ld de,24
        add hl,de
        ld sp,hl                    ; (interrupts are off)
K = 11
        DUP 12
        ld de,(33+2*K)*256+(32+2*K)
        push de
K = K-1
        EDUP
        ld sp,(spsave)
second: ld a,(rowhi)
        ld h,a
x2b:    ld a,0
        cp 255
        jr z,rowend
        ld l,a
        ld de,24
        add hl,de
        ld sp,hl
K = 11
        DUP 12
        ld de,(65+2*K)*256+(64+2*K)
        push de
K = K-1
        EDUP
        ld sp,(spsave)
rowend:    ld hl,rowhi
        inc (hl)
        inc iyl
        ld a,iyl
        cp ROWS
        jr z,letters
        dec c
        jp nz,rowloop
        ld hl,vbank
        inc (hl)
        jp rowbank
letters:
        ; ---- the records: 8 letters of 4 sprites
        REG $60,0
        SELREG $61
        ld hl,rec+16
        ld d,0                      ; shape
.l:     ld e,(hl)                   ; x
        inc hl
        ld a,(hl)                   ; y + 64
        inc hl
        push hl
        sub 64
        ld l,a
        ld a,0
        sbc a,a
        ld h,a                      ; HL = y
        ld b,0                      ; tile
.t:     ld a,b
        and 1
        rrca
        rrca
        rrca
        rrca
        add a,e
        out (DAT),a                 ; x
        ld a,0
        adc a,a
        out (DAT),a
        ld a,b
        and 2
        add a,a
        add a,a
        add a,a
        add a,l
        out (DAT),a                 ; y
        ld a,h
        adc a,0
        out (DAT),a
        ld a,d
        out (DAT),a                 ; shape
        ld a,1
        out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        inc d
        inc b
        ld a,b
        cp 4
        jr c,.t
        pop hl
        ld a,d
        cp 32
        jr c,.l
        ld a,(capoff)               ; the whole picture once the caption has gone: until then not over its lines
        or a
        ld a,7                      ; shown, go, with the flip
        jr z,.cl
        ld a,15
.cl:    ld e,a
        REG $64,e
        ret

leave:  ld hl,blackc
        call FW_BLANK
        jp FW_SPRITESOFF

blackc: db 0,0,0
lowpal: ; entries 0-15: black, the letters' ramp 1-6, border 7, the letters' edge 14, white 15
        db 0,0,0, $FF,$F0,$90, $F9,$CD,$83, $F3,$AA,$76, $ED,$86,$6A, $E6,$63,$5D, $E0,$40,$50, $10,$08,$28
        db 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 255,255,255, $10,$08,$18, 255,255,255
dshape: db 1
        db (BANK_SHAPE*8192) & 255, ((BANK_SHAPE*8192) >> 8) & 255, (BANK_SHAPE*8192) >> 16
        db 2
        db 0,0,6
        db 0,32,0, 0
dblack: db 4, 0,0,0, 2, 0,176,0, 0,16,0, 0
dfirst: db 1
        db (BANK_TAB*8192+23*256) & 255, ((BANK_TAB*8192+23*256) >> 8) & 255, (BANK_TAB*8192+23*256) >> 16
        db 2, 0,0,0
        db 0,1,0, 0
drow:   db 2, 0,0,0, 2, 0,0,0, 0,1,0, 0
text:   db "Each row: the one above + 2 bars",0
pathbank: db 0
metal:  db 0
capoff: db 0
lastfr: db 0
vbank:  db 0
rowhi:  db 0
rec:    ds 32
spsave: dw 0
full:   db 0
        SAVEBIN "part.bin", $2000, $-$2000
