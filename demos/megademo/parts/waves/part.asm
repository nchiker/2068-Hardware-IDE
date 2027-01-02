; WAVES (proof Q8 and the scene): a new set of 20 colours on every line from two fields that slide against each other
; (P1's ring, fed from two places), a border write on every line, and letters of 4 sprites with their mirror images.
; A frame() is one video frame. The picture is still; all that moves is colour and sprites. Data: art.mjs.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_FIELD (8), BANK_PIC (6), BANK_SHAPE (8), BANK_PATH (2)
        ; text.inc: TEXTLEN, text: each letter's first shape, 255 a space

LEN     equ 16*96
PATH    equ $6000                   ; slot 3: 1024 records of 8 bytes a bank
LEFT    equ $8000                   ; slot 4
RIGHT   equ $A000                   ; slot 5
BLOWT   equ $C000                   ; slot 6
SHAPEAT equ $60000
LATE    equ RESULT+0
PICS    equ RESULT+4

        org $2000
        jp init
        jp frame
        jp leave

init:   ld a,2
        call FW_MODE
        ld hl,0
        ld (LATE),hl
        ld (PICS),hl
        ld a,$FF
        ld (pathbank),a
        ld (set),a
        SLOT 6,BANK_BLOW
        ld hl,dshape
        call FW_DMA
        ld a,(F_DRAWN)              ; the picture, on the hidden side
        or a
        ld a,3
        jr nz,.p
        xor a
.p:     ld (dpic+7),a
        ld hl,dpic
        call FW_DMA
        REG $62,0
        call record
        call newset
        call sprites
        call FW_FLIP
        ld hl,fixed                 ; entries 8-15
        ld e,8
        ld bc,8
        call FW_PALETTE
        REG $64,11                  ; sprites on the whole picture
        ret

; one video frame. The border outside the ring is written by bpump, called between the pieces of work: it gives the
; line the beam is on its stripe's colour, so the stripes there are right to within the length of a piece.
frame:  ld a,(rec+6)
        and 4
        ld hl,stripes_down
        jr z,.d
        ld hl,stripes_up
.d:     ld a,(bstart)
        ld e,a
        ld d,0
        add hl,de
        ld (border),hl              ; the colour of line 16
        ld de,22
        add hl,de
        push hl
        pop iy                      ; IY -> the colour of line 38
.top:   call bpump                  ; ---- lines up to 37: the border above
        ld a,h
        or a
        jr nz,.top
        ld a,l
        cp 37
        jr c,.top
        cp 230
        jr nc,.top
        call ring                   ; ---- lines 38-229
        ; ---- the rest: the next frame's record, colours and sprites
        ld hl,PICS
        inc (hl)
        jr nz,.n
        inc hl
        inc (hl)
.n:     call record
        call bpump
        call newset
        call bpump
        call sprites
        REG $64,11                  ; the records go live at the next frame; no flip
        ret                         ; (the framework ticks, and comes back)

; the border colour of the line the beam is on, lines 16-255. Returns HL = the line. Keeps BC, DE; leaves $27 at $61
; (the sprites' records, which carry on where they were).
bpump:  push de
        SELREG $66
        in a,(DAT)
        ld e,a
        SELREG $67
        in a,(DAT)
        and 1
        ld d,a                      ; DE = the line
        SELREG $61
        ld a,d
        or a
        jr nz,.out
        ld a,e
        sub 16
        jr c,.out
        ld hl,(border)
        add a,l
        ld l,a
        adc a,h
        sub l
        ld h,a
        ld a,(hl)
        out ($FE),a
.out:   ex de,hl
        pop de
        ret

ring:   ld hl,(leftat)
        ld c,DAT
        exx
        ld hl,(rightat)
        ld c,DAT
        exx
        ld de,$10C0                 ; D = first entry of the set, E = 192 lines
        ld ixl,38
.line:  ld a,$66
        out (SEL),a
.wait:  in a,(DAT)
        cp ixl
        jr nz,.wait
        ld a,(iy+0)
        out ($FE),a
        inc iy
        ld a,$42
        out (SEL),a
        ld a,d
        out (DAT),a
        ld a,$43
        out (SEL),a
        DUP 30
        outi
        EDUP
        exx
        DUP 30
        outi
        EDUP
        exx
        ld a,$66                    ; still in the same line?
        out (SEL),a
        in a,(DAT)
        cp ixl
        jr z,.ok
        push hl
        ld hl,(LATE)
        inc hl
        ld (LATE),hl
        pop hl
.ok:    ld a,d
        add a,20
        jr nz,.set
        ld a,16
.set:   ld d,a
        inc ixl
        dec e
        jp nz,.line
        ret

; the record of the frame now (after init: of the one to come)
record: ld hl,(F_NOW)
        ld de,(F_BEGIN)
        or a
        sbc hl,de
        ld de,SKIP+1
        add hl,de
        ld de,LEN
        or a
        sbc hl,de
        add hl,de
        jr c,.in
        ld hl,LEN-1
.in:    ld a,h                      ; 1024 records a bank
        rrca
        rrca
        and 7
        ld e,a
        ld a,(pathbank)
        cp e
        jr z,.have
        ld a,e
        ld (pathbank),a
        push hl
        add a,BANK_PATH
        ld e,a
        ld a,3
        call FW_MAP
        pop hl
.have:  ld a,h
        and 3
        ld h,a
        add hl,hl
        add hl,hl
        add hl,hl
        set 5,h
        set 6,h                     ; PATH
        ld de,rec
        ld bc,8
        ldir
        ; where the ring starts in the two fields
        ld a,(rec+4)
        call times30
        ld de,LEFT
        add hl,de
        ld (leftat),hl
        ld a,(rec+5)
        call times30
        ld de,RIGHT
        add hl,de
        ld (rightat),hl
        ; and the stripes: one further a frame, round in 56
        ld a,(bstart)
        inc a
        cp 56
        jr c,.b
        xor a
.b:     ld (bstart),a
        ret
times30:
        ld l,a
        ld h,0
        add hl,hl                   ; 2
        ld d,h
        ld e,l
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; 32
        or a
        sbc hl,de
        ret

; a new set of colours every four bars: its two fields and the border's seven
newset: ld a,(rec+6)
        and 3
        ld hl,set
        cp (hl)
        ret z
        ld (hl),a
        push af
        add a,a
        add a,BANK_FIELD
        ld e,a
        ld a,4
        call FW_MAP
        inc e
        ld a,5
        call FW_MAP
        pop af
        ld l,a                      ; x 21
        add a,a
        add a,a
        add a,l
        ld e,a
        ld a,l
        add a,a
        add a,a
        add a,a
        add a,a
        add a,e
        ld l,a
        ld h,0
        ld de,bordercol
        add hl,de
        ld e,1
        ld bc,7
        jp FW_PALETTE

; the records of the 64 sprites: up to nine letters, each four tiles and their mirror images
sprites:
        REG $60,0
        SELREG $61
        xor a
        ld (used),a
        ld a,(rec+1)
        sub 32
        ld l,a
        sbc a,a
        ld h,a
        ld (x),hl
        ld a,(rec+0)
        sub 16
        ld (index),a
        ld a,9
        ld (count),a
.letter:
        ld a,(index)
        cp TEXTLEN                  ; (a negative one is over it too)
        jr nc,.next
        ld e,a
        ld d,0
        ld hl,text
        add hl,de
        ld a,(hl)
        cp 255
        jr z,.next
        ld (shape),a
        ; y = 40 + the wave at x - the kick
        ld a,(x)
        ld hl,rec+2
        add a,(hl)
        ld l,a
        ld h,0
        ld de,wave
        add hl,de
        ld a,(hl)
        add a,40
        ld hl,rec+3
        sub (hl)
        ld (y),a
        ld a,0
        ld (tile),a
.tile:  call one
        call bpump
        ld hl,tile
        inc (hl)
        ld a,(hl)
        cp 8
        jr c,.tile
.next:  ld hl,(x)
        ld de,36
        add hl,de
        ld (x),hl
        ld hl,index
        inc (hl)
        ld hl,count
        dec (hl)
        jr nz,.letter
        ; the records not used: blank
        ld a,(used)
        ld c,a
        ld a,64
        sub c
        ret z
        ld c,a
.z:     ld b,8
        xor a
.z2:    out (DAT),a
        djnz .z2
        dec c
        jr nz,.z
        ret

; tile (0-3 the letter, 4-7 its mirror image; bit 0 the right half, bit 1 the lower)
one:    ld a,(tile)
        and 1
        rrca
        rrca
        rrca
        rrca                        ; 0 or 16
        ld e,a
        ld d,0
        ld hl,(x)
        add hl,de
        ld a,h                      ; on the screen: -15 .. 255
        or a
        jr z,.on
        inc a
        ret nz
        ld a,l
        cp $F1
        ret c
.on:    ex de,hl                    ; DE = x
        ld a,(tile)
        and 2
        add a,a
        add a,a
        add a,a                     ; 0 or 16
        ld c,a
        ld a,(tile)
        cp 4
        jr nc,.mirror
        ld a,(y)
        add a,c
        jr .y
.mirror:
        ld a,(y)                    ; 168 - y + (16 - dy)
        ld b,a
        ld a,184
        sub b
        sub c
.y:     ld l,a
        ld h,0                      ; HL = y
        ld a,(rec+7)
        or a
        call nz,blown
        ld a,e
        out (DAT),a
        ld a,d
        out (DAT),a
        ld a,l
        out (DAT),a
        ld a,h
        out (DAT),a
        ld a,(tile)
        and 3
        ld b,a
        ld a,(shape)
        add a,b
        ld b,a
        ld a,(tile)
        cp 4
        ld a,b
        jr c,.s
        add a,128
.s:     out (DAT),a
        ld a,(tile)
        cp 4
        ld a,1
        jr c,.f
        ld a,5                      ; upside down
.f:     out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        ld hl,used
        inc (hl)
        ret
; DE = x, HL = y: A frames into the blow, each sprite its own way (the table: 23 frames x 64 sprites x 4 bytes)
blown:  dec a
        add a,BLOWT>>8
        push hl
        ld h,a
        ld a,(used)
        add a,a
        add a,a
        ld l,a
        ld c,(hl)
        inc l
        ld b,(hl)
        inc l
        ex de,hl
        add hl,bc                   ; x
        ex de,hl
        ld c,(hl)
        inc l
        ld b,(hl)
        pop hl
        add hl,bc                   ; y
        ret

leave:  ld hl,black
        call FW_BLANK
        xor a
        out ($FE),a
        jp FW_SPRITESOFF

black:  db 0,0,0
dshape: db 1
        db (BANK_SHAPE*8192) & 255, ((BANK_SHAPE*8192) >> 8) & 255, (BANK_SHAPE*8192) >> 16
        db 2
        db SHAPEAT & 255, (SHAPEAT >> 8) & 255, SHAPEAT >> 16
        db 0,0,1, 0
dpic:   db 1
        db (BANK_PIC*8192) & 255, ((BANK_PIC*8192) >> 8) & 255, (BANK_PIC*8192) >> 16
        db 2, 0,0,0
        db 0,192,0, 0
        include "text.inc"
        include "tables.inc"
pathbank: db 0
set:    db 0
bstart: db 0
leftat: dw 0
rightat: dw 0
border: dw 0
rec:    ds 8
x:      dw 0
y:      db 0
index:  db 0
count:  db 0
shape:  db 0
tile:   db 0
used:   db 0
        SAVEBIN "part.bin", $2000, $-$2000
