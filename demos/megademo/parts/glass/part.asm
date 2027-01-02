; 4 GLASS: see-through cut gems spin and bounce, front and back faces mixed where they cross, 32 sparks in two rings
; passing in front and behind. Bars 1-4 one big gem, a new shape every bar; bars 5-8 two smaller ones circling each
; other. Mode 2, 30 pictures a second, the sparks at 60.
; A row of a gem is cut where its front sides and its back sides cross it; each piece is a box of the drawing engine
; in the mixed colour of the two faces. Rows go two lines at a time. The sides are walked top to bottom: two lists of
; the sides in hand, front and back, each kept in order across the picture.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_GEMS, BANK_PLUM

        DEFINE M3D_SOLID
MATHS   equ $C000                   ; slot 6: BANK_GEMS (art.mjs)
RINGS   equ MATHS+$800
PAL0    equ MATHS+$1000
PALMIX  equ MATHS+$1040
FLASHES equ MATHS+$11F0
T12     equ MATHS+$1220
SHAPEAT equ MATHS+$1230
MODELS  equ MATHS+$1330
PLUMAT  equ $E000                   ; slot 7: BANK_PLUM, BANK_PLUM+1
HEAD    equ $3400                   ; 96: the first side that begins at each row ($FF: none)
FSTATE  equ $3480                   ; 32: a face's colour 1-12, bit 7 set if it is in front
VX      equ $3500
VY      equ $3600
VZ      equ $3700
m3z     equ $3800
PX      equ $3900
PY      equ $3A00
SPANL   equ $3B00                   ; (fillface's, not used here)
SPANR   equ $3B00
FA      equ $3B00                   ; front sides in hand: 6 bytes each: x (16), step (16), colour, rows left
BA      equ $3B80                   ; back sides
FXB     equ $3C00                   ; this row's front cuts: x, colour
BXB     equ $3C40
LINES   equ $3C80                   ; the front sides' outlines: x0, y0, x1, y1 (40)
EDGES   equ $3E00                   ; 8 bytes a side: x (16), step (16), rows, front colour, back colour, next at its row
NEVER   equ $FF

        org $2000
        jp init
        jp frame
        jp leave

; ---------------------------------------------------------------- init
init:   ld a,2
        call FW_MODE
        SLOT 6,BANK_GEMS
        ld hl,vars
        ld de,vars+1
        ld bc,vars_end-vars-1
        ld (hl),0
        ldir
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        ld a,176                    ; the caption's lines are left alone
        ld (flimit),a
        ld hl,fullrect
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
        REG $48,48                  ; the spark's shape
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
        ld a,1
        out ($FE),a
        REG $53,0
        SELREG $65
        in a,(DAT)
        ld (flipfr),a
        ld (seenfr),a
        call picture
        ld hl,text
        ld a,3
        ld de,$000F
        call FW_CAPTION
        call FW_FLIP
        ld hl,PAL0
        ld e,0
        ld bc,16
        call FW_PALETTE
        ld hl,PALMIX
        ld e,112
        ld bc,144
        call FW_PALETTE
        call plumout
        SELREG $65
        in a,(DAT)
        ld (flipfr),a
        ret
fullrect: db 0,0,255,191

; ---------------------------------------------------------------- a picture
frame:  call picture
        call FW_TICK
        call pace30
        jp plumout

        include "shared/pace.inc"
preflip: ret

; the plum bands' 96 entries for this moment, and the border's flash; just after the switch
plumout:
        ld a,(phase)
        ld b,BANK_PLUM
        cp 28
        jr c,.b
        sub 28
        inc b
.b:     push af
        SLOT 7,b
        pop af
        ld l,a                      ; x 288
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; x 32
        ld e,l
        ld d,h
        add hl,hl
        add hl,hl
        add hl,hl                   ; x 256
        add hl,de
        ld de,PLUMAT
        add hl,de
        REG $42,16
        SELREG $43
        ld c,DAT
        ld b,0
        otir
        ld b,32
        otir
        ld a,(since)
        cp 16
        jr c,.s
        ld a,15
.s:     ld e,a
        ld a,15
        sub e
        ld e,a
        add a,a
        add a,e
        ld e,a
        ld d,0
        ld hl,FLASHES
        add hl,de
        REG $42,1
        SELREG $43
        ld b,3
        otir
        ret

; ---------------------------------------------------------------- where we are
clock:  ld hl,(F_NOW)
        ld de,(F_BEGIN)
        or a
        sbc hl,de
        ld de,START
        add hl,de
        ld (fc),hl
        ld hl,(F_END)
        ld de,(F_NOW)
        or a
        sbc hl,de
        ld de,START
        or a
        sbc hl,de
        ld (rem),hl
        ld hl,(fc)
        ld de,96
        or a
.m:     sbc hl,de
        jr nc,.m
        add hl,de
        ld a,l
        ld (inbar),a
        ld a,l                      ; frames since the last kick: at 0, 18, 60, 66 of the bar
        cp 18
        jr c,.k
        sub 18
        cp 42
        jr c,.k
        sub 42
        cp 6
        jr c,.k
        sub 6
.k:     ld (since),a
        cp 24
        jr c,.t
        ld a,23
.t:     ld e,a
        ld d,0
        ld hl,kicktab
        add hl,de
        ld a,(hl)
        ld (kick),a
        ret
kicktab: db 6,5,5,4,4,3,3,3,2,2,2,2,1,1,1,1,1,1,1,1,0,0,0,0

; a new frame since the sparks were last moved: move them (called from inside the long loops)
sparkpoll:
        SELREG $65
        in a,(DAT)
        ld hl,seenfr
        cp (hl)
        ret z
        ld (hl),a
        call clock
        ; (on into sparks)
; 32 sparks: 16 on each ring, about the first gem's place; those behind it and near its middle are hidden
sparks: ld a,(rem+1)
        or a
        jr nz,.on
        ld a,(rem)
        cp 12
        jp c,.none
.on:    ld a,(fc)
        ld c,a
        add a,a
        ld (.p0+1),a                ; ring A's turn
        add a,c
        neg                         ; ring B the other way
        ld (.p1+1),a
        REG $60,0
        SELREG $61
        ld b,16
        ld ix,0                     ; IXL = the spark's place on a ring
.s:
.p0:    ld a,0
        add a,ixl
        ld h,(RINGS>>8)>>2
        call .one
.p1:    ld a,0
        add a,ixl
        ld h,((RINGS+1024)>>8)>>2
        call .one
        ld a,ixl
        add a,16
        ld ixl,a
        djnz .s
        jp .go
; A = step on the ring, H = the ring's page / 4
.one:   add a,a
        rl h
        add a,a
        rl h
        ld l,a                      ; HL = ring + 4 x step
        ld a,(hl)                   ; dx
        ld e,a
        inc l
        ld a,(hl)                   ; dy
        ld d,a
        inc l
        ld a,(since)                ; the rings jump out on the kick
        cp 6
        jr nc,.nk
        ld a,e
        sra a
        sra a
        add a,e
        ld e,a
        ld a,d
        sra a
        sra a
        add a,d
        ld d,a
.nk:    ld a,(hl)                   ; behind?
        or a
        jr z,.show
        ld a,e
        add a,34
        cp 68
        jr nc,.show
        ld a,d
        add a,38
        cp 76
        jr nc,.show
        xor a                       ; hidden: a whole record of nothing
        DUP 8
        out (DAT),a
        EDUP
        ret
.show:  ld a,(sx)
        ld l,a
        ld h,0
        ld a,e
        rla
        sbc a,a
        push bc
        ld c,e
        ld b,a
        add hl,bc
        ld bc,-8
        add hl,bc
        ld a,l
        out (DAT),a
        ld a,h
        out (DAT),a
        ld a,(sy)
        ld l,a
        ld h,0
        ld a,d
        ld c,a
        rla
        sbc a,a
        ld b,a
        add hl,bc
        ld bc,-8
        add hl,bc
        pop bc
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
        ret
.none:  REG $60,0
        SELREG $61
        ld b,0
        xor a
.z:     out (DAT),a                 ; 32 records of nothing
        djnz .z
.go:    REG $64,11                  ; shown on the whole picture, go
        ret

; ---------------------------------------------------------------- one picture
picture:
        call clock
        ld hl,(fc)
        ld a,l                      ; the bands' step: fc mod 56
        ld de,56
        or a
.ph:    sbc hl,de
        jr nc,.ph
        add hl,de
        ld a,l
        ld (phase),a
        ; ---- the angles go on by the frames since the last picture
        ld hl,(fc)
        ld de,(lastfc)
        ld (lastfc),hl
        or a
        sbc hl,de
        ld a,h
        or a
        jr nz,.none
        ld a,l
        or a
        jr z,.none
        cp 8
        jr c,.n
        ld a,2
.n:     ld (steps),a
.step:  ld hl,angles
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
        ld a,(steps)
        dec a
        ld (steps),a
        jr nz,.step
.none:  ; ---- the caption goes
        ld a,(capgone)
        or a
        jr nz,.cap
        ld hl,(fc)
        ld de,192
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
.cap:   ld ix,rects0
        ld a,(F_DRAWN)
        or a
        jr z,.r0
        ld ix,rects1
.r0:    ld (rectp),ix
        call clearlist
        call sparkpoll
        call m3row1                 ; width's high byte 0, height 2
        ; ---- the size: grows in at the start, pumps on the kick, shrinks to a point in the last beat
        ld a,(angles+7)             ; the sway across and down
        ld c,34
        call sinmul
        add a,128
        ld (sx),a
        ld a,(angles+9)
        ld c,18
        call sinmul
        add a,90
        ld (sy),a
        ld a,(fc+1)
        or a
        jr z,.one
        dec a
        jr nz,.two
        ld a,(fc)
        cp 128                      ; fc >= 384: bars 5 up
        jr c,.one
.two:   ; two gems circling about the middle, the farther first
        ld a,(angles+11)
        call sine
        bit 7,a
        ld a,0
        jr z,.first                 ; gem 0 is nearer when the sine is not negative ... draw 1 first
        ld a,1
        jr .second
.first: ld a,1
.second:
        ld (which),a
        call pairgem
        ld a,(which)
        xor 1
        ld (which),a
        call pairgem
        jr .drawn
.one:   ld a,(sx)
        ld (m3cx),a
        ld a,(sy)
        ld (m3cy),a
        ld a,(kick)
        add a,a
        add a,40
        call envelope
        ld (size),a
        ld a,(angles+1)
        ld (m3ang+0),a
        ld a,(angles+3)
        ld (m3ang+1),a
        ld a,(angles+5)
        ld c,28
        call sinmul
        ld (m3ang+2),a
        ld a,(fc+1)                 ; a new shape every bar: fc / 96 and 3
        call barshape
        call gem
.drawn: ret

; gem "which" of the pair: half a turn apart on an ellipse
pairgem:
        ld a,(which)
        rrca
        ld hl,angles+11
        add a,(hl)
        add a,64
        ld c,58
        call sinmul
        ld hl,sx
        add a,(hl)
        ld (m3cx),a
        ld a,(which)
        rrca
        ld hl,angles+11
        add a,(hl)
        ld c,22
        call sinmul
        ld hl,sy
        add a,(hl)
        ld (m3cy),a
        ld a,(kick)
        add a,33
        call envelope
        ld (size),a
        ld a,(which)
        rrca
        ld e,a
        srl a
        add a,e
        ld e,a
        ld a,(angles+1)
        add a,e
        ld (m3ang+0),a
        ld a,(angles+3)
        sub e
        ld (m3ang+1),a
        ld a,(angles+5)
        add a,e
        ld c,28
        call sinmul
        ld (m3ang+2),a
        call barshape               ; cube, crystal, double: the second gem one on
        ld hl,which
        add a,(hl)
.three: sub 3
        jr nc,.three
        add a,4
        jp gem
; -> A = (fc / 96) and 3
barshape:
        ld hl,(fc)
        ld de,96
        ld b,-1
        or a
.d:     inc b
        sbc hl,de
        jr nc,.d
        ld a,b
        and 3
        ret
; A = size -> grown in over the first 24 frames, shrunk over the last 24
envelope:
        ld e,a
        ld a,(rem+1)
        or a
        jr nz,.in
        ld a,(rem)
        cp 24
        jr nc,.in
        add a,a                     ; rem x 5 / 128 ~ rem / 24
        add a,a
        ld d,a
        ld a,(rem)
        add a,d
        ld c,a
        ld b,e
        jp smul7
.in:    ld a,(fc+1)
        or a
        ld a,e
        ret nz
        ld a,(fc)
        cp 24
        ld a,e
        ret nc
        ld a,(fc)                   ; (fc + 8) x 4 / 128
        add a,8
        add a,a
        add a,a
        ld c,a
        ld b,e
        jp smul7

; A = shape; m3cx, m3cy, m3ang, size set
gem:    add a,a
        ld e,a
        ld d,0
        ld hl,MODELS
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld (model),de
        call m3axes
        call m3lights
        ; stretched on the kick: the axes across made short
        ld a,(kick)
        add a,a
        add a,a                     ; 0..24
        ld e,a
        ld a,127
        sub e
        ld (.f+1),a
        ld hl,m3unit+0
        call .squash
        ld hl,m3unit+6
        call .squash
        ld a,(size)
        ld hl,(model)
        call m3basis
        call m3verts
        push hl
        ld ix,(rectp)
        call addbox
        pop hl
        call faces
        call edges
        call sparkpoll
        call FW_TICK
        call rows
        jp outlines
.squash:
        ld b,3
.sq:    push bc
        push hl
        ld b,(hl)
.f:     ld c,0
        call smul7
        pop hl
        ld (hl),a
        inc hl
        pop bc
        djnz .sq
        ret

; ---- the faces: in front or behind, and the colour with the light on it
faces:  ld b,(hl)
        inc hl
        ld ix,FSTATE
.f:     push bc
        ld a,(hl)                   ; hue x 3 + 1
        inc hl
        ld (fhue),a
        ld de,fnorm
        ldi
        ldi
        ldi
        push hl
        push ix
        call m3front
        ld a,0
        jp m,.back
        ld a,h
        or l
        jr z,.back0
        ld a,$80
        jr .back
.back0: xor a
.back:  ld (ffront),a
        ld ix,fnorm
        call m3dot                  ; -127..127: the face's shade whichever side it is seen from
        or a
        jp p,.abs
        neg
.abs:   ld e,0
        cp 43
        jr c,.sh
        inc e
        cp 85
        jr c,.sh
        inc e
.sh:    ld a,(fhue)
        add a,e
        ld e,a
        ld a,(ffront)
        or e
        pop ix
        ld (ix+0),a
        inc ix
        pop hl
        inc hl
        inc hl
        inc hl
        pop bc
        djnz .f
        ld (edgep),hl
        ret

; ---- the sides: each that crosses a row is set up and hung on its first row; the front ones' outlines noted
edges:  ld hl,HEAD
        ld de,HEAD+1
        ld bc,95
        ld (hl),NEVER
        ldir
        xor a
        ld (nlines),a
        ld (nedge),a
        ld (rmax),a
        ld a,255
        ld (rmin),a
        ld hl,(edgep)
        ld b,(hl)
        inc hl
.e:     push bc
        ld e,(hl)                   ; corner a
        inc hl
        ld c,(hl)                   ; corner b
        inc hl
        ld a,(hl)                   ; face A
        inc hl
        ld (fa),a
        ld a,(hl)                   ; face B
        inc hl
        push hl
        ld l,a                      ; their states
        ld h,FSTATE>>8
        ld a,l
        add a,FSTATE & 255
        ld l,a
        ld a,(hl)
        ld (sb),a
        ld a,(fa)
        add a,FSTATE & 255
        ld l,a
        ld a,(hl)
        ld (sa),a
        call edge
        pop hl
        pop bc
        djnz .e
        ret

; E = corner a, C = corner b, (sa), (sb) the two faces' states
edge:   ld h,PX>>8
        ld l,e
        ld a,(hl)
        ld (xa),a
        inc h
        ld a,(hl)
        ld (ya),a
        ld l,c
        ld a,(hl)
        ld (yb),a
        dec h
        ld a,(hl)
        ld (xb),a
        ; ---- the outline, if a front face is on it
        ld a,(sa)
        ld hl,sb
        or (hl)
        jp p,.noline
        ld a,(nlines)
        add a,a
        add a,a
        add a,LINES & 255
        ld l,a
        ld h,LINES>>8
        ld de,(xa)              ; E = xa, D = ya
        ld (hl),e
        inc l
        ld (hl),d
        inc l
        ld de,(xb)
        ld (hl),e
        inc l
        ld (hl),d
        ld hl,nlines
        inc (hl)
.noline:
        ld a,(ya)
        ld b,a
        ld a,(yb)
        cp b
        ret z
        ld a,0
        jr c,.up                ; yb < ya: b is the top
        inc a                   ; goes down from a to b
        ld hl,(xa)
        ld de,(xb)
        jr .sorted
.up:    ld hl,(xb)
        ld de,(xa)
.sorted:                        ; L, H = the top's x, y; E, D = the bottom's
        ld (down),a
        ld (top),hl
        ; rows: the odd lines from the top to before the bottom
        ld a,h
        srl a
        ld (row),a
        ld b,a
        ld a,d
        srl a
        sub b
        ret z
        ld (count),a
        ld a,d
        sub h
        ld d,a                  ; dy
        ld a,e
        sub l                   ; dx, carry = negative
        ld e,a
        ld a,d                  ; (flags kept)
        call m3slope            ; DE = the step a line
        ; the record
        ld a,(nedge)
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,EDGES
        add hl,bc
        push hl
        pop ix
        ; x at the first line: top x + 0.5 + step / 2, and one step more if the top is on an even line
        ld l,e
        ld h,d
        sra h
        rr l
        ld bc,$0080
        add hl,bc
        ld a,(top+1)
        rra
        jr c,.odd
        add hl,de
.odd:   ld a,(top)
        add a,h
        ld (ix+0),l
        ld (ix+1),a
        sla e                       ; two lines a row
        rl d
        ld (ix+2),e
        ld (ix+3),d
        ld a,(count)
        ld (ix+4),a
        ; ---- colours: going down from a to b, face B is on the right of a front side; face A of a back one
        ld a,(down)
        or a
        jr nz,.gd
        ld a,(sa)                   ; going up: front's right is A, back's is B
        ld h,a
        ld a,(sb)
        ld l,a
        jr .col
.gd:    ld a,(sb)
        ld h,a
        ld a,(sa)
        ld l,a
.col:   ; H = the face right of it if it is a front side, L = if it is a back side
        ld a,h
        or l
        jp p,.nofront               ; neither is in front
        ld a,h
        or a
        jp m,.fr
        xor a                       ; the front face is on the left: front colour ends here
        jr .fw
.fr:    and $0F
        jr .fw
.nofront:
        ld a,NEVER
.fw:    ld (ix+5),a
        ld a,h
        and l
        jp m,.noback                ; both in front
        ld a,l
        or a
        jp p,.bk
        xor a
        jr .bw
.bk:    and $0F
        jr .bw
.noback:
        ld a,NEVER
.bw:    ld (ix+6),a
        ; hang it on its row
        ld a,(row)
        ld l,a
        ld h,HEAD>>8
        ld a,(hl)
        ld (ix+7),a
        ld a,(nedge)
        ld (hl),a
        inc a
        ld (nedge),a
        ld hl,rmin
        ld a,(row)
        cp (hl)
        jr nc,.n1
        ld (hl),a
.n1:    ld a,(count)
        ld e,a
        ld a,(row)
        add a,e
        ld hl,rmax
        cp (hl)
        ret c
        ld (hl),a
        ret

; ---- the rows
rows:   xor a
        ld (nfa),a
        ld (nba),a
        ld a,(flimit)
        srl a
        ld hl,rmax
        cp (hl)
        jr nc,.in
        ld (hl),a
.in:    ld a,(rmin)
        cp 255
        ret z
        ld (row),a
.row:   ld a,(row)
        ld hl,rmax
        cp (hl)
        ret nc
        add a,a
        ld iyl,a                    ; the box's line
        ; new sides
        ld a,(row)
        ld l,a
        ld h,HEAD>>8
        ld a,(hl)
.new:   cp NEVER
        jr z,.step
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,EDGES
        add hl,de
        push hl
        pop ix
        ld a,(ix+5)
        cp NEVER
        jr z,.nf
        ld hl,FA
        ld de,nfa
        call insert
.nf:    ld a,(ix+6)
        cp NEVER
        jr z,.nb
        ld hl,BA
        ld de,nba
        call insert
.nb:    ld a,(ix+7)
        jr .new
.step:  ld hl,FA
        ld de,FXB
        ld bc,nfa
        call step
        ld hl,BA
        ld de,BXB
        ld bc,nba
        call step
        call merge
        ld hl,row
        inc (hl)
        ld a,(hl)
        and 7
        call z,sparkpoll
        jr .row

; IX -> a side's record, A = its colour, HL = the list, DE -> the list's count: put in its place across
insert: ld (icol),a
        ld (ilist),hl
        ld a,(de)
        cp 12
        ret nc
        ld b,a                      ; how many
        inc a
        ld (de),a
        ; find the first whose x is past ours
        ld c,0
        ld a,b
        or a
        jr z,.at
.find:  inc l                       ; its x high
        ld a,(ix+1)
        cp (hl)
        jr c,.at0
        jr nz,.next
        dec l
        ld a,(ix+0)
        cp (hl)
        inc l
        jr c,.at0
.next:  ld a,l
        add a,5
        ld l,a
        inc c
        ld a,c
        cp b
        jr c,.find
        jr .at
.at0:   ; number C and those after go up by a record
        ld a,b
        sub c
        jr z,.at
        ld e,a
        add a,a
        add a,e
        add a,a                 ; bytes to move: 6 (B - C)
        push bc
        ld c,a
        ld a,b
        add a,a
        add a,b
        add a,a                 ; 6 B
        ld hl,(ilist)
        add a,l
        dec a
        ld l,a                  ; the list's last byte
        add a,6
        ld e,a
        ld d,h
        ld b,0
        lddr
        pop bc
.at:    ; write the record as number C
        ld a,c
        add a,a
        add a,c
        add a,a
        ld e,a
        ld hl,(ilist)
        ld a,l
        add a,e
        ld l,a
        ld a,(ix+0)
        ld (hl),a
        inc l
        ld a,(ix+1)
        ld (hl),a
        inc l
        ld a,(ix+2)
        ld (hl),a
        inc l
        ld a,(ix+3)
        ld (hl),a
        inc l
        ld a,(icol)
        ld (hl),a
        inc l
        ld a,(ix+4)
        ld (hl),a
        ret

; HL = a list, DE = the row's cuts, BC -> the count: x and colour of each side written out, each stepped on, the
; ended taken out. Two cuts at 255 end the row's.
step:   ld a,(bc)
        or a
        jr z,.end
        ld ixh,a
        ld (scount),bc
        ld a,l
        ld (ilist),a
        ld a,h
        ld (ilist+1),a
        xor a
        ld (dead),a
.s:     ld c,(hl)                   ; x low
        inc l
        ld b,(hl)                   ; x high
        ld a,b
        ld (de),a
        inc e
        inc l
        ld a,(hl)                   ; step
        add a,c
        ld c,a
        inc l
        ld a,(hl)
        adc a,b
        ld b,a
        inc l
        ld a,(hl)                   ; colour
        ld (de),a
        inc e
        inc l
        dec (hl)                    ; rows left
        jr nz,.on
        ld a,1
        ld (dead),a
.on:    ld a,l
        sub 5
        ld l,a
        ld (hl),c
        inc l
        ld (hl),b
        add a,6
        ld l,a
        dec ixh
        jr nz,.s
        ld a,(dead)
        or a
        call nz,compact
.end:   ld a,255
        ld (de),a
        inc e
        xor a
        ld (de),a
        inc e
        dec a
        ld (de),a
        inc e
        xor a
        ld (de),a
        ret
; take the ended sides (rows left 0) out of the list at (ilist), count at (scount)
compact:
        push de
        ld hl,(scount)
        ld b,(hl)
        ld c,0                      ; kept
        ld hl,(ilist)
        ld e,l
        ld d,h
.c:     push hl
        ld a,l
        add a,5
        ld l,a
        ld a,(hl)
        pop hl
        or a
        jr z,.drop
        inc c
        push bc
        ld bc,6
        ldir
        pop bc
        djnz .c
        jr .done
.drop:  ld a,l
        add a,6
        ld l,a
        djnz .c
.done:  ld hl,(scount)
        ld (hl),c
        pop de
        ret

; the row's pieces: the two lots of cuts taken together, left to right. C = where we are, IXH the front colour there,
; IXL the back colour; a box at line IYL for each piece with a colour
merge:  ld hl,FXB
        ld de,BXB
        ld c,(hl)                   ; the gem's left side (in both lots)
        ld a,(de)
        cp c
        jr nc,.l
        ld c,a
.l:     ld ixh,0
        ld ixl,0
.m:     ld a,(de)
        cp (hl)
        jr c,.b                     ; the back cut first
        ld a,(hl)
.b:     cp 255
        ret z
        cp c
        jr z,.adv
        jr c,.adv
        ld b,a                      ; a piece from C to B
        call piece
        ld c,b
.adv:   ld a,(hl)
        cp c
        jr z,.fa
        jr nc,.nof
.fa:    inc l
        ld a,(hl)
        ld ixh,a
        inc l
.nof:   ld a,(de)
        cp c
        jr z,.ba
        jr nc,.m
.ba:    inc e
        ld a,(de)
        ld ixl,a
        inc e
        jr .m

; a box from x C to x B in the colour of IXH over IXL (1-12, 0 none)
piece:  ld a,ixh
        or a
        jr nz,.f
        ld a,ixl
        or a
        ret z
.f:     push hl
        add a,T12 & 255
        ld l,a
        ld h,T12>>8
        ld a,ixl
        or a
        jr nz,.b
        ld a,ixh
.b:     add a,(hl)
        ld h,a                      ; the colour
        ld a,$54
        out (SEL),a
        ld a,6
        out (DAT),a
        ld a,$55
        out (SEL),a
        ld a,h
        out (DAT),a
        pop hl
        ld a,$50
        out (SEL),a
        xor a
        out (DAT),a
        ld a,$51
        out (SEL),a
        ld a,c
        out (DAT),a                 ; x
        xor a
        out (DAT),a
        ld a,iyl
        out (DAT),a                 ; y
        xor a
        out (DAT),a
        ld a,b
        sub c
        out (DAT),a                 ; width
        ld a,$52
        out (SEL),a
        ld a,4
        out (DAT),a
        ret

; ---- the front sides in white, by the chip's lines
outlines:
        ld a,15
        call setink
        ld a,(nlines)
        or a
        ret z
        ld b,a
        ld hl,LINES
        ld c,DAT
.l:     REG $50,0
        SELREG $51
        ld a,(hl)                   ; x0
        inc l
        out (DAT),a
        xor a
        out (DAT),a
        ld a,(hl)
        inc l
        out (DAT),a
        xor a
        out (DAT),a
        REG $50,8
        SELREG $51
        ld a,(hl)
        inc l
        out (DAT),a
        xor a
        out (DAT),a
        ld a,(hl)
        inc l
        out (DAT),a
        xor a
        out (DAT),a
        REG $52,7
        djnz .l
        ret

leave:  call FW_SPRITESOFF
        ld hl,black
        jp FW_BLANK
black:  db 0,0,0

        include "shared/3d.inc"
        include "shared/bands.inc"

; 16-bit angles, and what each gains a frame
NANG    equ 6
incs:   dw 365,521,226              ; the turns: about x, about y, the rock about z
        dw 348,469                  ; the sway across and down
        dw 300                      ; the pair's circle
text:   db "See-through 3D",0

vars:
angles: ds NANG*2
fc:     dw 0
lastfc: dw 0
rem:    dw 0
inbar:  db 0
since:  db 0
kick:   db 0
phase:  db 0
steps:  db 0
capgone: db 0
rectp:  dw 0
rects0: ds 1+4*MAXRECT
rects1: ds 1+4*MAXRECT
flipfr: db 0
seenfr: db 0
sx:     db 128
sy:     db 90
size:   db 0
which:  db 0
model:  dw 0
edgep:  dw 0
fhue:   db 0
ffront: db 0
fa:     db 0
sa:     db 0
sb:     db 0
down:   db 0
xa:     db 0
ya:     db 0
xb:     db 0
yb:     db 0
top:    dw 0
row:    db 0
count:  db 0
nedge:  db 0
nlines: db 0
rmin:   db 0
rmax:   db 0
nfa:    db 0
nba:    db 0
icol:   db 0
ilist:  dw 0
scount: dw 0
dead:   db 0
vars_end:
        ASSERT $ <= HEAD
        SAVEBIN "part.bin", $2000, $-$2000
