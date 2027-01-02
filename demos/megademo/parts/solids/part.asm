; 2 SOLIDS: three filled solids swing round each other over rolling bars (bars 1-4 cubes, 5-8 pyramids and gems),
; then a huge eight-pointed star that punches on the kick (bars 9-12), with two gems round it. Sparks on the snare.
; Mode 2, 60 pictures a second. 3D by the processor (shared/3d.inc), every row a box of the drawing engine.
; The background is 96 bands of two lines, entries 16-111: the bars move by palette alone, and what a solid covered is
; put back as boxes in the band's entry.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_SOLIDS, BANK_GEMS

        DEFINE M3D_SOLID
MATHS   equ $C000                   ; slot 6: this part's one bank (art.mjs)
BARBASE equ MATHS+$800
BARPROF equ MATHS+$A00
FLASHES equ MATHS+$B00
SPARKS  equ MATHS+$C00
PAL0    equ MATHS+$1180
PAL120  equ MATHS+$1200
MODELS  equ MATHS+$12E0
SHAPEAT equ MATHS+$1F00
VX      equ $3800
VY      equ $3900
VZ      equ $3A00
m3z     equ $3B00
PX      equ $3C00
PY      equ $3D00
SPANL   equ $3E00
SPANR   equ $3F00
BEAT    equ 24
CAPEND  equ 192

        org $2000
        jp init
        jp frame
        jp leave

; ---------------------------------------------------------------- init
init:   ld a,2
        call FW_MODE
        SLOT 6,BANK_SOLIDS
        ld hl,vars
        ld de,vars+1
        ld bc,vars_end-vars-1
        ld (hl),0
        ldir
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        ld a,192
        ld (flimit),a
        ld a,176                    ; the caption's lines are left alone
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
        ; the spark's shape: video bank 48
        REG $48,48
        SLOT 7,$E0
        ld hl,SHAPEAT
        ld de,$E000
        ld bc,256
        ldir
        SLOT 7,$FF
        ld a,(F_VBASE)
        ld c,a
        REG $48,c
        REG $62,0
        ld hl,gemdma                ; the small gems' 72 shapes, from shape 1 up
        call FW_DMA
        ld a,1
        out ($FE),a
        REG $53,0
        call picture
        ld hl,text
        ld a,3
        ld de,$000F
        call FW_CAPTION
        call FW_FLIP
        ld hl,257                   ; the colours below all that is seen, so that none shows half set
        call FW_LINE
        ld hl,PAL0
        ld e,0
        ld bc,16
        call FW_PALETTE
        ld hl,PAL120
        ld e,120
        ld bc,72
        call FW_PALETTE
        call barsout
        ld hl,40                    ; and a whole frame for the first picture that follows
        call FW_LINE
        SELREG $65
        in a,(DAT)
        ld (lastfr),a
        ret
fullrect: db 0,0,255,191
gemdma: db 1, 0,(BANK_GEMS*32)&255,(BANK_GEMS*32)>>8, 2, 0,$01,6, 0,$48,0, 0

; ---------------------------------------------------------------- a picture a frame
frame:  call picture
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
.same:  ld (RESULT+6),hl
        ld de,(RESULT+0)
        or a
        sbc hl,de
        jr c,.nomax
        add hl,de
        ld (RESULT+0),hl
.nomax: call FW_FLIP
        call barsout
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

; the bars and the border's flash, just after the switch
barsout:
        ld a,(F_VARIANT)            ; listed again: through the framework, which turns the colours
        or a
        jr z,.own
        ld hl,barbuf+48
        ld e,16
        ld bc,96
        call FW_PALETTE
        jr .border
.own:   REG $42,16
        SELREG $43
        ld hl,barbuf+48
        ld c,DAT
        ld b,0
        otir                        ; 256 bytes
        ld b,32
        otir                        ; and 32: 96 entries
.border: ld a,(since)
        cp 16
        jr c,.s
        ld a,15
.s:     ld e,a
        ld a,15
        sub e                       ; 15 on the beat
        ld e,a
        add a,a
        add a,e
        ld e,a
        ld d,0
        ld hl,FLASHES
        add hl,de
        ld e,1
        ld bc,1
        jp FW_PALETTE

; ---------------------------------------------------------------- one picture, into the hidden one
picture:
        ; ---- where we are
        ld hl,(F_NOW)
        ld de,(F_BEGIN)
        or a
        sbc hl,de
        ld de,START
        add hl,de
        ld (fc),hl
        ex de,hl
        ld hl,(F_END)
        ld bc,(F_NOW)
        or a
        sbc hl,bc
        ld bc,START
        or a
        sbc hl,bc
        ld (rem),hl
        ex de,hl                    ; HL = fc
        ld bc,96
        or a
.mod:   sbc hl,bc
        jr nc,.mod
        add hl,bc
        ld a,l                      ; 0..95 in the bar
        ld (inbar),a
.beat:  cp BEAT
        jr c,.bt
        sub BEAT
        jr .beat
.bt:    ld (since),a
        ld e,a                      ; kick: 255 / e^(since/8) as a size: kicktab
        ld d,0
        ld hl,kicktab
        add hl,de
        ld a,(hl)
        ld (kick),a
        ; ---- the angles go on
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
        ; ---- the caption goes
        ld a,(capgone)
        or a
        jr nz,.cap
        ld hl,(fc)
        ld de,CAPEND
        sbc hl,de
        jr c,.cap
        ld a,1
        ld (capgone),a
        ld a,192
        ld (flimit),a
        ld ix,rects0
        call addcap
        ld ix,rects1
        call addcap
.cap:   ; ---- put the background back where the last picture in this buffer had solids
        ld ix,rects0
        ld a,(F_DRAWN)
        or a
        jr z,.r0
        ld ix,rects1
.r0:    ld (rectp),ix
        call clearlist
        call m3row1
        call FW_TICK
        ; ---- the solids
        ld hl,(fc)
        ld de,768
        or a
        sbc hl,de
        jp nc,star
        ld hl,(fc)
        ld de,384
        sbc hl,de                   ; (carry clear: fc >= 384)
        ld a,0
        jr c,.first
        ld a,3
.first: ld (set),a
        call three
        jp after

; three solids round each other, farthest first
three:  ld b,0
.pre:   push bc
        ld a,b
        add a,a
        add a,b                     ; x 3
        ld e,a
        ld d,0
        ld ix,obj
        add ix,de
        ld a,b
        add a,a
        add a,a
        add a,a
        add a,a                     ; x 16
        ld c,a
        ld a,b
        add a,a
        add a,a
        add a,b                     ; x 5
        add a,c
        add a,a
        add a,a
        add a,b                     ; x 85 (a third of a turn)
        ld (phase),a
        ld hl,angles+1              ; the orbit
        add a,(hl)
        ld (orb),a
        call sine
        add a,128
        ld (ix+0),a                 ; depth, unsigned
        ld a,(orb)
        add a,64
        ld c,70
        call sinmul
        add a,128
        ld (ix+1),a                 ; x
        pop bc
        push bc
        ld a,b
        add a,a
        add a,a
        add a,a
        add a,a
        add a,b
        add a,a
        add a,b
        add a,b
        add a,b
        add a,b
        add a,b
        add a,b                     ; x 40 (the second sway's phase)
        ld hl,angles+3
        add a,(hl)
        ld c,24
        call sinmul
        add a,96
        ld (yy),a
        ld a,(orb)
        ld c,8
        call sinmul
        ld hl,yy
        add a,(hl)
        ld (ix+2),a                 ; y
        pop bc
        inc b
        ld a,b
        cp 3
        jr nz,.pre
        ; ---- draw: the largest depth first
        ld a,3
        ld (count3),a
.next:  ld hl,obj
        ld a,(hl)
        ld b,0                      ; best
        ld c,a
        ld a,(obj+3)
        cp c
        jr c,.n1
        ld c,a
        ld b,1
.n1:    ld a,(obj+6)
        cp c
        jr c,.n2
        ld b,2
.n2:    ld a,b
        ld (which),a
        call draw1
        ld a,(which)
        ld e,a
        add a,a
        add a,e
        ld e,a
        ld d,0
        ld hl,obj
        add hl,de
        ld (hl),0                   ; done
        ld a,(count3)
        dec a
        ld (count3),a
        jr nz,.next
        ret

; object "which" of the three: its place, turn and size, then drawn
draw1:  ld a,(which)
        ld e,a
        add a,a
        add a,e
        ld e,a
        ld d,0
        ld ix,obj
        add ix,de
        ld a,(ix+1)
        ld (m3cx),a
        ld a,(ix+2)
        ld (m3cy),a
        ; size: 32 - depth x 8 + kick x 6, growing in over the first 24 frames
        ld a,(which)
        add a,a
        add a,a
        ld e,a
        add a,a
        add a,a
        add a,a
        add a,a                     ; x 64 ...
        add a,e
        add a,e
        add a,e
        add a,e
        add a,e
        ld e,a                      ; x 84: the orbit's phase again
        ld a,(angles+1)
        add a,e
        call sine
        sra a
        sra a
        sra a
        sra a                       ; -8..7
        ld e,a
        ld a,32
        sub e
        ld hl,kick
        add a,(hl)
        call grow
        call m3size_pre
        ; turns: about x, y, z
        ld a,(which)
        add a,a
        ld e,a
        ld d,0
        ld hl,angles+5              ; ax0, ax1, ax2 (high bytes)
        add hl,de
        ld a,(hl)
        ld (m3ang+0),a
        ld hl,angles+11             ; ay0..
        add hl,de
        ld a,(hl)
        ld (m3ang+1),a
        ld a,(which)
        add a,a
        add a,a
        add a,a
        ld e,a
        add a,a
        add a,a
        add a,e                     ; x 40
        ld hl,angles+17
        add a,(hl)
        ld (m3ang+2),a
        ld a,(set)
        ld hl,which
        add a,(hl)
        jp drawm

; A = size so far: grown in at the start of the part
grow:   ld e,a
        ld hl,(fc)
        ld a,h
        or a
        ld a,e
        ret nz
        ld a,l
        cp 24
        ld a,e
        ret nc
        ld a,l                      ; size x (fc + 1) / 24, about (fc+1) x 5 / 128
        inc a
        ld c,a
        add a,a
        add a,a
        add a,c
        ld c,a
        ld b,e
        jp smul7
m3size_pre:
        ld (wantsize),a
        ret

; A = model number; m3cx, m3cy, m3ang and wantsize set. Draws it and remembers its box.
drawm:  add a,a
        ld e,a
        ld d,0
        ld hl,MODELS
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        push de
        call m3axes
        call m3lights
        pop hl
        ld a,(wantsize)
        call m3model
        ld ix,(rectp)
        call addbox
        jp FW_TICK

; ---------------------------------------------------------------- bars 9-12: the star
star:
        ; the star
        ld a,(angles+19)            ; sx
        ld c,30
        call sinmul
        add a,128
        ld (m3cx),a
        ld a,(angles+21)            ; sy
        ld c,10
        call sinmul
        add a,94
        ld (m3cy),a
        ; size: 45 + kick x 3.5, growing from 24 over 32 frames, then the punch at the viewer in the last beat
        ld a,(kick)
        ld e,a
        add a,a
        add a,e
        srl a
        add a,e
        add a,e
        add a,45                    ; 45 + kick x 3.5: the star's tips are 1.25 x this
        ld e,a
        ld hl,(fc)
        ld bc,768
        or a
        sbc hl,bc
        ld a,h
        or a
        jr nz,.full
        ld a,l
        cp 32
        jr nc,.full
        add a,24
        cp e
        jr c,.gr
.full:  ld a,e
.gr:    ld e,a
        ld a,(rem+1)
        or a
        jr nz,.nz
        ld a,(rem)
        cp BEAT
        jr nc,.nz
        ld d,a
        ld a,BEAT
        sub d                       ; 1..24
        ld d,a
        ld b,d
        ld c,d
        push de
        call smul                   ; DE = out x out
        ld a,e
        srl d
        rra
        srl d
        rra                         ; / 4: 0..144
        pop de
        add a,e
        jr c,.max
        cp 100
        jr c,.sz
.max:   ld a,100
.sz:    ld e,a
        ld a,128
        ld (m3cx),a
        ld a,96
        ld (m3cy),a
.nz:    ld a,e
        ld (wantsize),a
        ld a,(angles+23)
        ld (m3ang+0),a
        ld a,(angles+25)
        ld (m3ang+1),a
        ld a,(angles+27)
        ld (m3ang+2),a
        ld a,(m3cx)
        ld (obj+1),a
        ld a,(m3cy)
        ld (obj+2),a
        ld a,1                      ; the spike pointing away is behind the others
        ld (m3skip),a
        ld a,6
        call drawm
        jp after

; The two small gems of the star's bars are sprites (records 32-49): they circle the star, and one going round the back
; is not shown where the star would cover it. Called with the sprite record index at 32.
gemsprites:
        ld a,(fc+1)
        cp 3                        ; bars 9-12 only
        ret c
        ld a,(rem+1)
        or a
        jr nz,.on
        ld a,(rem)
        cp BEAT
        jr c,.off
.on:    xor a
        call .one
        ld a,128
        call .one
        ret
.off:   ld b,18*8
        xor a
.z:     out (DAT),a
        djnz .z
        ret
; A = 0 or 128: which gem, half a turn apart
.one:   ld e,a
        ld hl,angles+29
        add a,(hl)
        ld (orb),a
        ld a,e
        rlca
        rlca
        rlca                        ; 0 or 4: its own step of the turn
        ld (phase),a
        ld a,(orb)
        add a,64
        ld c,92
        call sinmul
        ld (yy),a                   ; across from the star
        ld a,(orb)
        ld c,52
        call sinmul
        ld (which),a                ; down from the star
        ld a,(orb)                  ; behind (the sine below 0) and near the star: not shown
        call sine
        or a
        jp p,.show
        ld a,(yy)
        add a,58
        cp 116
        jr nc,.show
        ld b,9*8
        xor a
.h:     out (DAT),a
        djnz .h
        ret
.show:  ld a,(yy)
        ld l,a
        rla
        sbc a,a
        ld h,a
        ld a,(m3cx)
        ld e,a
        ld d,0
        add hl,de
        ld de,-24
        add hl,de
        ld (gx),hl
        ld a,(which)
        ld l,a
        rla
        sbc a,a
        ld h,a
        ld a,(m3cy)
        ld e,a
        ld d,0
        add hl,de
        ld de,-24
        add hl,de
        ld (gy),hl
        ld a,(fc)                   ; the turn: a step every 3 frames
        ld b,-1
.d3:    inc b
        sub 3
        jr nc,.d3
        ld a,(phase)
        add a,b
        and 7
        ld e,a
        add a,a
        add a,a
        add a,a
        add a,e
        inc a                       ; 1 + 9 x step: its first shape
        ld e,a
        ld hl,(gy)
        ld d,3
.row:   ld bc,(gx)
        ld ixl,3
.col:   ld a,c
        out (DAT),a
        ld a,b
        out (DAT),a
        ld a,l
        out (DAT),a
        ld a,h
        out (DAT),a
        ld a,e
        out (DAT),a                 ; shape
        ld a,1
        out (DAT),a                 ; shown
        dec a
        out (DAT),a
        out (DAT),a
        inc e
        ld a,c
        add a,16
        ld c,a
        jr nc,.nc
        inc b
.nc:    dec ixl
        jr nz,.col
        ld bc,16
        add hl,bc
        dec d
        jr nz,.row
        ret

; ---------------------------------------------------------------- after the solids: sparks, the next bars
after:  call FW_TICK
        call sparks
        call FW_TICK
        jp makebars

; 32 sparks fly from the solids for 22 frames after each snare (beats 2 and 4)
sparks: ld a,(rem+1)
        or a
        jr nz,.live
        ld a,(rem)
        cp BEAT
        jp c,.none
.live:  ld a,(inbar)
        cp 48
        jr c,.h
        sub 48
.h:     sub 24
        jp c,.none
        cp 22
        jp nc,.none
        ld l,0
        ld h,a                      ; x 256
        srl h
        rr l
        srl h
        rr l                        ; x 64
        ld de,SPARKS
        add hl,de
        push hl
        pop ix
        REG $60,0
        SELREG $61
        ld iy,obj
        ld b,32
        ld c,3
.s:     ld a,(iy+1)                 ; the centre's x
        ld l,a
        ld h,0
        ld a,(ix+0)
        ld e,a
        rla
        sbc a,a
        ld d,a
        add hl,de
        add hl,de
        ld de,-8
        add hl,de
        ld a,l
        out (DAT),a
        ld a,h
        out (DAT),a
        ld a,(iy+2)
        ld l,a
        ld h,0
        ld a,(ix+1)
        ld e,a
        rla
        sbc a,a
        ld d,a
        add hl,de
        add hl,de
        ld de,-8
        add hl,de
        ld a,l
        out (DAT),a
        ld a,h
        out (DAT),a
        xor a
        out (DAT),a                 ; shape 0
        inc a
        out (DAT),a                 ; shown
        dec a
        out (DAT),a
        out (DAT),a
        inc ix
        inc ix
        ld a,(fc+1)
        cp 3                        ; the star's bars (768 up): one centre
        jr nc,.one
        ld de,3
        add iy,de
        dec c
        jr nz,.one
        ld iy,obj
        ld c,3
.one:   djnz .s
        jr .go
.none:  REG $60,0
        SELREG $61
        ld b,0                      ; 256 bytes: 32 records of nothing
        xor a
.z:     out (DAT),a
        djnz .z
.go:    call gemsprites
        ld a,(capgone)              ; the whole picture once the caption has gone: until then not over its lines
        or a
        ld a,7                      ; shown, go, with the flip
        jr z,.cl
        ld a,15
.cl:    ld e,a
        REG $64,e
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
        ld e,a                      ; 4k
        add a,a
        add a,a
        add a,a                     ; 32k
        add a,e
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c
        add a,c                     ; 45k
        ld hl,angles+35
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
        ld hl,angles+37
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
        ld h,BARPROF>>8
        ld bc,39
        ldir
        pop bc
        inc c
        djnz .b
        ret

        include "shared/bands.inc"

leave:  call FW_SPRITESOFF
        ld hl,white
        jp FW_BLANK
white:  db 150,240,232

        include "shared/3d.inc"

; how much bigger on the beat, by frames since it: 6 x e^(-n/8)
kicktab: db 6,5,5,4,4,3,3,3,2,2,2,2,1,1,1,1,1,1,1,1,0,0,0,0
; 16-bit angles (256 = 1 in the high byte = a whole turn), and what each gains a picture
NANG    equ 19
incs:   dw 365,475                  ; orbit, second sway
        dw 296,365,435              ; each solid about x
        dw 400,348,295              ; ... about y
        dw 122                      ; about z
        dw 382,539                  ; the star's sway
        dw 330,417,139              ; the star's turns
        dw 521,695,521              ; the gems: orbit
        dw 344,939                  ; the bars
text:   db "Solid 3D, 60 pictures a second",0

vars:
angles: ds NANG*2
fc:     dw 0
rem:    dw 0
inbar:  db 0
since:  db 0
kick:   db 0
capgone: db 0
rectp:  dw 0
rects0: ds 1+4*MAXRECT
rects1: ds 1+4*MAXRECT
obj:    ds 9                        ; three of: depth, x, y
set:    db 0
which:  db 0
count3: db 0
phase:  db 0
orb:    db 0
yy:     db 0
wantsize: db 0
gx:     dw 0
gy:     dw 0
lastfr: db 0
vars_end:
barbuf: ds 128*3
        ASSERT $ <= VX
        SAVEBIN "part.bin", $2000, $-$2000
