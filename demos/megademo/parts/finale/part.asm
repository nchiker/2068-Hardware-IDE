; 13 FINALE: a big lit solid in the middle of two tilted rings of dots, 64 sprites that fly a ring and gather into the
; last words, rolling bars behind; in the last bar everything falls into the middle and it goes dark. Mode 2, 60
; pictures a second. The solid and the bars are SOLIDS' (shared/3d.inc, bands.inc, its data bank).
; Each picture: the old dots are put back, the old solid's box is put back, the back halves of the rings are plotted,
; the solid is drawn over them, the front halves over the solid. The sprites are records; the bars move by palette.
; Slots: 2-6 the hidden picture's lines 0-159 (the dots); 7 the 3D tables (the frame's record for a moment).
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_SOLIDS, BANK_PATH, BANK_SHAPE
        include "at.inc"            ; AT_WORDS, AT_BARS, SHAPES

        DEFINE M3D_SOLID
MATHS   equ $E000                   ; slot 7: SOLIDS' bank (its art.mjs lays it out for $C000)
BARBASE equ MATHS+$800
PAL120  equ MATHS+$1200
MODELS  equ MATHS+$12E0
MODELAT equ $2000                   ; ... so its models are this much further up
; slot 2 is the scratch bank (the dots never reach lines 0-31, which the slot would hold): the buffers
OLD0    equ $4000                   ; 192 addresses of dots, each picture's
OLD1    equ $4200
words   equ $4400                   ; 192: the phrase's words
profs   equ $4500                   ; 256: its bars
barbuf  equ $4600                   ; 128 x 3: the next picture's bands
flashbuf equ $4800                  ; 48: the border's 16 steps
SINK    equ $6000                   ; where a picture that has no dots yet rubs out: line 32
VX      equ $3800
VY      equ $3900
VZ      equ $3A00
m3z     equ $3B00
PX      equ $3C00
PY      equ $3D00
SPANL   equ $3E00
SPANR   equ $3F00
NDOTS   equ 128
LEN     equ 12*96
DARK    equ LEN-12                  ; black from here

        org $2000
        jp init
        jp frame
        jp leave

; ---------------------------------------------------------------- init
init:   ld a,2
        call FW_MODE
        SLOT 2,BANK_SCRATCH
        ld hl,vars
        ld de,vars+1
        ld bc,vars_end-vars-1
        ld (hl),0
        ldir
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        ld a,$FF
        ld (phrase),a
        ld a,192
        ld (flimit),a
        ld hl,fullrect              ; both pictures want the whole background
        ld de,rects0+1
        ld bc,4
        ldir
        ld hl,fullrect
        ld de,rects1+1
        ld bc,4
        ldir
        ld a,1
        ld (rects0),a
        ld (rects1),a
        ld hl,barbuf
        ld de,barbuf+1
        ld bc,383
        ld (hl),0
        ldir
        ld hl,OLD0                  ; no dots yet
        ld b,0
.old:   ld (hl),SINK&255
        inc hl
        ld (hl),SINK>>8
        inc hl
        ld (hl),SINK&255
        inc hl
        ld (hl),SINK>>8
        inc hl
        djnz .old
        SLOT 2,BANK_SCRATCH
        SLOT 3,$E1
        SLOT 4,$E2
        SLOT 5,$E3
        SLOT 6,$E4
        SLOT 7,BANK_PATH
        ld hl,MATHS+AT_FLASH
        ld de,flashbuf
        ld bc,48
        ldir
        SLOT 7,BANK_SOLIDS
        ld hl,shapedma
        call FW_DMA
        REG $62,0
        REG $53,0
        ld a,1
        out ($FE),a
        call picture
        call sprites
        call FW_FLIP
        ld hl,pal0
        ld e,0
        ld bc,16
        call FW_PALETTE
        ld hl,PAL120
        ld e,120
        ld bc,72
        call FW_PALETTE
        call barsout
        SELREG $65
        in a,(DAT)
        ld (lastfr),a
        ret
fullrect: db 0,0,255,191
; the shapes from added memory to the sprites' shape memory
shapedma: db 1, 0,(BANK_SHAPE*32)&255,(BANK_SHAPE*32)>>8, 2, 0,0,6, 0,SHAPES,0, 0
; 0 black, 1 the border and the background, 8 the letters' shadow, 9-15 dots and letters
pal0:   db 0,0,0, 16,24,104, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0
        db 24,8,40, 232,72,40, 224,144,40, 96,184,240, 255,140,40, 120,230,255, 255,200,40, 255,255,240

; ---------------------------------------------------------------- a picture a frame
frame:  call clock
        ld hl,(fc)
        ld de,DARK
        or a
        sbc hl,de
        jp nc,dark
        call picture
        call FW_TICK
        call sprites
        call FW_TICK
        SELREG $66                  ; lines used since the switch at line 39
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
        call barsout
        call bodyout
count:  SELREG $65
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
dark:   ld a,(isdark)
        or a
        jr nz,.on
        inc a
        ld (isdark),a
        ld hl,blackc
        call FW_BLANK
        call FW_SPRITESOFF
.on:    call FW_WAITFR
        jr count
blackc: db 0,0,0

leave:  call FW_SPRITESOFF
        ld hl,blackc
        jp FW_BLANK

; the part's own frame, held at the last
clock:  ld hl,(F_NOW)
        ld de,(F_BEGIN)
        or a
        sbc hl,de
        ld de,START
        add hl,de
        ld de,LEN
        or a
        sbc hl,de
        add hl,de
        jr c,.in
        ld hl,LEN-1
.in:    ld (fc),hl
        ret

; a new phrase: the solid's colours turned, just after the switch
bodyout:
        ld a,(newbody)
        or a
        ret z
        xor a
        ld (newbody),a
        ld a,(phrase)
        and 3
        ld hl,MATHS+AT_BODY
        ld de,216
        inc a
        jr .n
.add:   add hl,de
.n:     dec a
        jr nz,.add
        push hl
        SLOT 7,BANK_PATH
        pop hl
        ld e,120
        ld bc,72
        call FW_PALETTE
        SLOT 7,BANK_SOLIDS
        ret

; the bars and the border's flash, just after the switch
barsout:
        REG $42,16
        SELREG $43
        ld hl,barbuf+48
        ld c,DAT
        ld b,0
        otir                        ; 256 bytes
        ld b,32
        otir                        ; and 32: 96 entries
        ld a,(kick)
        ld e,a
        add a,a
        add a,e
        ld e,a
        ld d,0
        ld hl,flashbuf
        add hl,de
        REG $42,1
        SELREG $43
        ld b,3
        ld c,DAT
        otir
        ret

; ---------------------------------------------------------------- one picture, into the hidden one
picture:
        call clock
        ; ---- this frame's record, and its phrase's words and bars when they change
        SLOT 7,BANK_PATH
        ld hl,(fc)
        add hl,hl
        add hl,hl
        ld de,MATHS
        add hl,de
        ld de,rec
        ldi
        ldi
        ldi
        ldi
        ld a,(rec+3)
        and 7
        ld hl,phrase
        cp (hl)
        jr z,.same
        ld (hl),a
        ld e,a
        ld a,1
        ld (newbody),a
        ld a,e
        add a,a
        add a,e                     ; x 3
        add a,a
        add a,a
        add a,a
        add a,a
        add a,a
        add a,a                     ; x 192, low byte
        ld l,a
        ld a,e                      ; x 192 / 256 = x 3 / 4
        add a,a
        add a,e
        srl a
        srl a
        ld h,a
        ld de,MATHS+AT_WORDS
        add hl,de
        ld de,words
        ld bc,192
        ldir
        ld a,(phrase)
        cp 4
        jr z,.same                  ; the last keeps its bars
        add a,(MATHS+AT_BARS)>>8
        ld h,a
        ld l,(MATHS+AT_BARS)&255
        ld de,profs
        ld bc,4*64
        ldir
.same:  SLOT 7,BANK_SOLIDS
        ld a,(rec+1)
        ld (kick),a
        ; ---- angles go on
        ld hl,angles
        ld de,incs
        ld b,NANG
.ang:   ld a,(de)
        add a,(hl)
        ld (hl),a
        inc hl
        inc de
        ld a,(de)
        adc a,(hl)
        ld (hl),a
        inc hl
        inc de
        djnz .ang
        ; ---- the dots that were in this picture go, then the solid's box
        ld a,(F_DRAWN)
        or a
        ld hl,OLD0
        ld ix,rects0
        jr z,.b0
        ld hl,OLD1
        ld ix,rects1
.b0:    ld (oldp),hl
        ld (rectp),ix
        ld b,NDOTS
.rub:   ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld a,d
        sub $40
        rrca
        and 127
        add a,16
        ld (de),a
        inc e
        ld (de),a
        dec e
        inc d
        ld a,d
        sub $40
        rrca
        and 127
        add a,16
        ld (de),a
        inc e
        ld (de),a
        djnz .rub
        ld ix,(rectp)
        call clearlist
        call m3row1
        call FW_TICK
        ; ---- the back halves, the solid, the front halves
        ld hl,(oldp)
        ld de,NDOTS*2
        add hl,de
        ld (listat),hl              ; the list is filled from its end down
        ld c,128
        call halves
        call FW_TICK
        call solid
        call FW_TICK
        SELREG $52                  ; the engine's boxes are done before we write
.busy:  in a,(DAT)
        rla
        jr c,.busy
        ld c,0
        call halves
        call FW_TICK
        jp makebars

; the two rings' halves: C = 0 the near (lower) half, 128 the far one. The rings turn opposite ways.
halves: ld a,(fc)
        ld b,a
        ld a,c
        or a
        ld a,14                     ; near: gold and ice; far: dimmer
        jr nz,.n1
        jr .n2
.n1:    ld a,10
.n2:    ld (dcol+1),a
        ld a,ringya>>8
        ld (dypage+1),a
        call half
        ld a,(fc)
        neg
        ld b,a
        ld a,c
        or a
        ld a,13
        jr z,.n3
        ld a,11
.n3:    ld (dcol+1),a
        ld a,ringyb>>8
        ld (dypage+1),a
; 32 dots, 2 x 2, in dashes of 4: angles (a + B) and 127, or C. Their addresses are pushed on the picture's list.
half:   ld a,(fc)
        add a,a
        add a,a
        ld iyl,a                    ; the wave runs
        ld (spsave),sp
        ld sp,(listat)
        ld ixl,0
hdot:   ld a,ixl
        add a,b
        and 127
        or c
        ld l,a
        ld h,ringx>>8
        ld e,(hl)
dypage: ld h,0
        ld d,(hl)
        add a,iyl
        ld l,a
        ld h,ringw>>8
        ld a,(hl)
        add a,d
        add a,$40
        ld d,a
dcol:   ld a,0
        ld (de),a
        inc e
        ld (de),a
        inc d
        ld (de),a
        dec e
        ld (de),a
        dec d
        push de
        ld a,ixl
        add a,2
        ld ixl,a
        and 15
        cp 8
        jr nz,hon
        ld a,ixl
        add a,8
        ld ixl,a
hon:    ld a,ixl
        cp 128
        jr c,hdot
        ld (listat),sp
        ld sp,(spsave)
        ret

; the solid in the middle
solid:  ld a,128
        ld (m3cx),a
        ld a,96
        ld (m3cy),a
        ld a,(angles+5)
        ld (m3ang+0),a
        ld a,(angles+7)
        ld (m3ang+1),a
        ld a,(angles+9)
        ld (m3ang+2),a
        call m3axes
        call m3lights
        ld a,(rec+3)
        rrca
        rrca
        rrca
        and 7
        ld e,a
        ld d,0
        cp 2
        ld a,0
        jr nz,.sk
        inc a                       ; the star: the spike pointing away is hidden
.sk:    ld (m3skip),a
        ld hl,which
        add hl,de
        ld a,(hl)
        add a,a
        ld e,a
        ld hl,MODELS
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld hl,MODELAT
        add hl,de
        ld a,(rec+2)
        call m3model
        ld ix,(rectp)
        jp addbox
which:  db 4,2,6                    ; gem, cube, star (solids/art.mjs's models)

; ---------------------------------------------------------------- 64 sprites: a ring, and the words
figures: db 1, 2, 3, 2, 1
sprites:
        REG $60,0
        SELREG $61
        ld a,(fc)
        ld e,a
        add a,a
        add a,e                     ; x 3
        ld (ringat),a
        ; how often the height goes round while the width goes once: a new figure each phrase
        ld a,(phrase)
        ld c,a
        ld b,0
        ld hl,figures
        add hl,bc
        ld b,(hl)
        ld a,(ringat)
        ld d,a
        xor a
.fm:    add a,d
        djnz .fm
        ld (ringy),a
        ld a,(hl)
        add a,a
        add a,a
        ld (.ys+1),a
        ld a,e
        add a,a
        add a,a
        add a,a
        ld (bobat),a
        ld iy,words
        ld b,64
.s:     ; where on the ring
        ld a,(ringat)
        ld l,a
        add a,4
        ld (ringat),a
        ld h,sprx>>8
        ld c,(hl)                   ; x
        ld a,(ringy)
        ld l,a
.ys:    add a,4
        ld (ringy),a
        ld h,spry>>8
        ld d,(hl)                   ; y
        ld a,(iy+2)                 ; its letter
        ld (shape),a
        or a
        jr nz,.aim
        ld a,(phrase)
        cp 4
        jr nz,.put
.aim:   ld a,(rec+0)                ; w, 0-64
        or a
        jr z,.put
        cp 64                       ; formed: the target itself, without the sums
        jr nz,.way
        ld a,(iy+0)
        add a,a
        ld c,a
        ld d,(iy+1)
        jr .put
.way:   push bc
        ld l,a
        ld a,c
        srl a
        ld h,a                      ; x / 2
        ld a,(iy+0)
        sub h
        push hl
        push de
        ld b,a
        ld c,l
        call smul
        sla e
        rl d
        sla e
        rl d                        ; D = (tx - x) / 2 x w / 64
        ld a,d
        pop de
        pop hl
        add a,h
        add a,a
        ld (newx),a
        ld a,d
        srl a
        ld h,a                      ; y / 2
        ld a,(iy+1)
        srl a
        sub h
        push hl
        ld b,a
        ld c,l
        call smul
        sla e
        rl d
        sla e
        rl d
        ld a,d
        pop hl
        add a,h
        add a,a
        ld d,a
        pop bc
        ld a,(newx)
        ld c,a
.put:   ; a bob, and up on the kick
        ld a,(bobat)
        ld l,a
        add a,11
        ld (bobat),a
        ld h,ringw>>8
        ld a,(kick)
        rrca
        and 7
        ld e,a
        ld a,d
        sub e
        add a,(hl)
        ld d,a
        ld a,c
        out (DAT),a
        xor a
        out (DAT),a
        ld a,d
        out (DAT),a
        xor a
        out (DAT),a
        ld a,(shape)
        out (DAT),a
        ld a,1
        out (DAT),a
        dec a
        out (DAT),a
        out (DAT),a
        inc iy
        inc iy
        inc iy
        dec b
        jp nz,.s
        REG $64,15                  ; shown on the whole picture, go, with the flip
        ret

; the next picture's 96 bands, into barbuf (16 entries of margin each side)
makebars:
        ld hl,BARBASE
        ld de,barbuf+48
        ld bc,288
        ldir
        ld b,4
        ld c,0                      ; k
.b:     push bc
        ld a,c
        add a,a
        add a,a
        add a,a
        add a,a
        add a,a                     ; 32k
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c                     ; 45k
        ld hl,angles+1
        add a,(hl)
        ld c,40
        call sinmul
        add a,44
        ld (yy),a
        pop bc
        push bc
        ld a,c
        add a,a
        add a,a
        add a,a
        ld e,a
        add a,a
        add a,a
        add a,e
        add a,c                     ; 41k
        ld hl,angles+3
        add a,(hl)
        ld c,8
        call sinmul
        ld hl,yy
        add a,(hl)                  ; the bar's middle band, -4..92
        add a,10                    ; its first of 13, in the buffer with its margin of 16
        ld l,a
        ld h,0
        ld e,l
        ld d,h
        add hl,hl
        add hl,de
        ld de,barbuf
        add hl,de
        ex de,hl
        pop bc
        push bc
        ld a,c
        rrca
        rrca                        ; k x 64
        ld l,a
        ld h,0
        push de
        ld de,profs
        add hl,de
        pop de
        ld bc,39
        ldir
        pop bc
        inc c
        djnz .b
        ret

        include "shared/bands.inc"
        include "shared/3d.inc"

; 16-bit angles (256 = 1 in the high byte = a whole turn), and what each gains a picture
NANG    equ 5
incs:   dw 344,939                  ; the bars
        dw 402,517,233              ; the solid's turns

vars:
angles: ds NANG*2
fc:     dw 0
kick:   db 0
rec:    ds 4                        ; w, kick, size, phrase and solid
phrase: db 0
isdark: db 0
rectp:  dw 0
rects0: ds 1+4*MAXRECT
rects1: ds 1+4*MAXRECT
oldp:   dw 0
listat: dw 0
spsave: dw 0
ringat: db 0
bobat:  db 0
shape:  db 0
ringy:  db 0
newbody: db 0
newx:   db 0
yy:     db 0
lastfr: db 0
vars_end:

        ALIGN 256
        include "rings.inc"         ; ringx, ringya, ringyb, ringw, sprx, spry
        ASSERT $ <= VX
        SAVEBIN "part.bin", $2000, $-$2000
