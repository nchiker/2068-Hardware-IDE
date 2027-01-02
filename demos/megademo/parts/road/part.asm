; ROAD: 176 rows, each its own DMA from a road or a sky picture (the source's start is all the bend), a wheel of 60
; sprites with 64 new shapes a frame, and its shadow. Mode 2, 60 pictures a second. Data: art.mjs.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_WHEEL (24), BANK_ROADPIC, BANK_SKYPIC, BANK_TAB (3), BANK_PATH (3), BANK_SHADOW

LEN     equ 12*96
PATH    equ $8000                   ; slot 4: 512 records of 16 bytes a bank
WIG     equ $A000                   ; slot 5
TAB     equ $C000                   ; slot 6: band phases, sway pages, disc widths
BEND    equ $E000                   ; slot 7
DISCW   equ TAB+$1800
SHADOWAT equ $68000                 ; video: shapes 128-131

        org $2000
        jp init
        jp frame
        jp leave

init:   ld a,2
        call FW_MODE
        SLOT 5,BANK_TAB+1
        SLOT 6,BANK_TAB
        SLOT 7,BANK_TAB+2
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        ld a,$FF
        ld (pathbank),a
        ld (wheelset),a
        ld (night),a
        xor a
        ld (capoff),a
        REG $62,0
        ld hl,dshadow
        call FW_DMA
        ld hl,text
        ld de,$000F
        ld a,3
        call FW_CAPTION
        call picture                ; shapes, rows and records before anything is shown
        call FW_FLIP
        ld hl,257                   ; the colours below all that is seen, so that none shows half set
        call FW_LINE
        call colours
        ld hl,40                    ; and a whole frame for the first picture that follows
        call FW_LINE
        REG $64,7                   ; sprites not over the caption's lines while it shows
        SELREG $65
        in a,(DAT)
        ld (lastfr),a
        ret

frame:  call picture
        call FW_TICK
        ; lines since the switch at line 39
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
.nomax: ld a,(flags)
        and 8
        jr nz,.gold
        ld a,(flags)
        and 4
        jr nz,.held
        call FW_FLIP
        call colours
        jr .count
.held:  ld hl,39                    ; no flip: wait where the flip would have
        call FW_LINE
        call colours
        jr .count
.gold:  ld hl,goldc                 ; the last four frames: one plain colour
        call FW_BLANK
        call FW_WAITFR
.count: SELREG $65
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

; the frame's colours: the whole set at the start and when day turns to night, then only the border
colours:
        ld a,(flags)
        and 1
        ld hl,night
        cp (hl)
        jr z,.b
        ld (hl),a
        ld hl,palday
        or a
        jr z,.d
        ld hl,palnight
.d:     ld e,0
        ld bc,80
        call FW_PALETTE
        xor a
        ld (capoff),a               ; the caption's ink came back with the set
.b:     ld hl,rec+10
        ld e,1
        ld bc,1
        call FW_PALETTE
        ld a,1
        out ($FE),a
        ld a,(flags)                ; the caption goes after two bars: its ink becomes its paper
        and 2
        ret z
        ld a,(capoff)
        or a
        ret nz
        inc a
        ld (capoff),a
        REG $42,15
        SELREG $43
        xor a
        out (DAT),a
        out (DAT),a
        out (DAT),a
        ret

; one whole picture into the hidden one: the record of this frame, the shapes, the rows, the sprites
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
.in:    ld a,h                      ; 512 records a bank
        rra
        and 127
        ld e,a
        ld a,(pathbank)
        cp e
        jr z,.have
        ld a,e
        ld (pathbank),a
        push hl
        add a,BANK_PATH
        ld e,a
        ld a,4
        call FW_MAP
        pop hl
.have:  ld a,h
        and 1
        ld h,a
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        set 7,h                     ; PATH
        ld de,rec
        ld bc,16
        ldir
        ; ---- the shapes: this turn into the set that is not shown
        ld a,(flags)
        and 16                      ; on the way out the wheel keeps its turn (the disc takes the time)
        jr nz,.noshape
        ld a,(wheelset)
        inc a
        and 1
        ld (wheelset),a
        rrca
        rrca                        ; set x $40
        ld (dshape+6),a
        ld a,(rec+9)
        add a,a
        add a,BANK_WHEEL
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; bank x 32 = bits 8-23 of the address
        ld (dshape+2),hl
        ld hl,dshape
        call FW_DMA
.noshape:
        ld a,(flags)
        and 4                       ; the way out: the road stands still and the disc grows on the picture in view
        jr z,.rows
        call disc
        jp records
.rows:
        SELREG $F2
        xor a
        out (DAT),a
        SELREG $F3
        ld hl,drow
        ld bc,$0C00+DAT
        otir
        ld a,(F_DRAWN)
        or a
        jr z,.p0
        ld a,3                      ; picture 1 is at $30000
.p0:    ld (skyhi+1),a
        ld (roadhi+1),a
        ld a,(rec+1)
        ld (sway+1),a
        ld a,(rec+2)
        ld (bend+1),a
        ld a,(rec+3)
        ld (wig+1),a
        ld a,(rec+4)
        ld (phase+1),a
        ld a,(rec+5)
        ld (skyoff+1),a
        ld ixl,0                    ; y
        ld a,(rec+0)
        ld e,a                      ; E = lines over the horizon
        ld c,DAT
        ; the sky: row E of the sky picture, from the hills' offset
sky:    ld a,$F2
        out (SEL),a
        ld a,1
        out (DAT),a
        ld a,$F3
        out (SEL),a
skyoff: ld a,0
        out (DAT),a                 ; 1: source low
        ld l,e
        ld h,(TAB>>8)+5
        outi                        ; 2
        inc h
        dec l
        outi                        ; 3
        ld a,2
        out (DAT),a                 ; 4: video
        xor a
        out (DAT),a                 ; 5
        ld a,ixl
        out (DAT),a                 ; 6: line y
skyhi:  ld a,0
        out (DAT),a                 ; 7
        ld a,$F1
        out (SEL),a
        ld a,1
        out (DAT),a                 ; go
        inc ixl
        dec e
        jr nz,sky
        ; the road: row E of a band, E = lines under the horizon
road:   ld a,$F2
        out (SEL),a
        ld a,1
        out (DAT),a
        ld a,$F3
        out (SEL),a
        ld l,e
sway:   ld h,0
        ld a,(hl)
bend:   ld h,0
        add a,(hl)
wig:    ld h,0
        add a,(hl)
        add a,128
        out (DAT),a                 ; 1: where in the row we start: the bend
        ld h,TAB>>8
        ld a,(hl)
phase:  add a,0
        and $10
        rrca
        rrca
        rrca
        add a,(TAB>>8)+1
        ld h,a
        outi                        ; 2
        inc h
        dec l
        outi                        ; 3
        ld a,2
        out (DAT),a
        xor a
        out (DAT),a
        ld a,ixl
        out (DAT),a
roadhi: ld a,0
        out (DAT),a
        ld a,$F1
        out (SEL),a
        ld a,1
        out (DAT),a
        inc e
        inc ixl
        ld a,ixl
        cp 176
        jr nz,road
records:
        REG $60,0
        SELREG $61
        ld c,DAT
        ld hl,tiles
        ld b,NTILES
        ld a,(rec+6)
        ld e,a                      ; the wheel's left
        ld a,(wheelset)
        rrca
        rrca                        ; set x $40: the first shape of the set
        ld d,a
.r:     ld a,(hl)
        inc hl
        add a,e
        out (DAT),a                 ; x (never over 255)
        ld a,0
        out (DAT),a
        ld a,(rec+7)
        add a,(hl)
        inc hl
        out (DAT),a                 ; y
        ld a,(rec+8)
        adc a,0
        out (DAT),a
        ld a,(hl)
        inc hl
        add a,d
        out (DAT),a                 ; shape
        ld a,1
        out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        djnz .r
        ; the shadow, under the wheel's middle; off on the way out
        ld a,(flags)
        and 16
        xor 16
        rrca
        rrca
        rrca
        rrca
        ld d,a                      ; flags: 1 shown
        ld a,e
        add a,32
        ld e,a
        ld b,128
.s:     ld a,e
        out (DAT),a
        xor a
        out (DAT),a
        ld a,159
        out (DAT),a
        xor a
        out (DAT),a
        ld a,b
        out (DAT),a
        ld a,d
        out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        ld a,e
        add a,16
        ld e,a
        inc b
        ld a,b
        cp 132
        jr nz,.s
        ld a,(flags)
        and 4                       ; shown, go, the whole picture; with the flip unless the disc is up
        xor 4
        or 3
        ld e,a
        ld a,(flags)                ; the whole picture once the caption has gone
        and 2
        add a,a
        add a,a
        or e
        ld e,a
        REG $64,e
        ret

; the way out: a gold disc grows over the road, a fill a line, on the picture in view
disc:   ld hl,dfill
        SELREG $F2
        xor a
        out (DAT),a
        SELREG $F3
        ld bc,$0C00+DAT
        otir
        ld a,(rec+14)
        ld h,a
        ld e,176
        call mul
        ld de,DISCW
        add hl,de
        ld a,(F_DRAWN)
        or a
        ld a,3                      ; the shown picture is the one not drawn on
        jr z,.p0
        xor a
.p0:    ld (.hi+1),a
        ld e,0                      ; y
.l:     ld a,(hl)
        inc hl
        or a
        jr z,.n
        ld d,a                      ; D = half-width, 1-128
        SELREG $F2
        ld a,5
        out (DAT),a
        SELREG $F3
        ld a,128
        sub d
        out (DAT),a                 ; 5: x
        ld a,e
        out (DAT),a                 ; 6: y
.hi:    ld a,0
        out (DAT),a                 ; 7
        ld a,d
        add a,a
        out (DAT),a                 ; 8: length, 2 x half
        ld a,0
        rla
        out (DAT),a                 ; 9
        xor a
        out (DAT),a                 ; 10
        SELREG $F1
        ld a,1
        out (DAT),a
.n:     inc e
        ld a,e
        cp 176
        jr nz,.l
        ret
; HL = H x E
mul:    ld d,0
        ld l,d
        ld b,8
.m:     add hl,hl
        jr nc,.z
        add hl,de
.z:     djnz .m
        ret

leave:  ld hl,goldc
        call FW_BLANK
        jp FW_SPRITESOFF

goldc:  db $E8,$A8,$20
dshape: db 1, 0,0,0, 2, 0,0,6, 0,$40,0, 0
dshadow: db 1
        db (BANK_SHADOW*8192) & 255, ((BANK_SHADOW*8192) >> 8) & 255, (BANK_SHADOW*8192) >> 16
        db 2
        db SHADOWAT & 255, (SHADOWAT >> 8) & 255, SHADOWAT >> 16
        db 0,4,0, 0
drow:   db 1, 0,0,0, 2, 0,0,0, 0,1,0, 0
dfill:  db 4, 30,0,0, 2, 0,0,0, 0,0,0, 0
text:   db "Every row moves by itself",0
        include "pal.inc"
tiles:  ; dx, dy, shape in the set
        include "tiles.inc"
pathbank: db 0
wheelset: db 0
night:  db 0
capoff: db 0
lastfr: db 0
rec:    ds 16
flags   equ rec+13
        SAVEBIN "part.bin", $2000, $-$2000
