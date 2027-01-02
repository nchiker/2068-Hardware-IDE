; 2068 Leap, shared 3D (with shared/3d.mjs). The part maps maths() at MATHS (a slot boundary) before any call, and
; gives three page-aligned pages: PX, PY (corners on the screen) and SPANL, SPANR (a face's two sides, by line).
; Include parts of it: M3D_MATHS is always wanted. IFDEF M3D_SOLID: models, faces and box rows.

SQLO    equ MATHS
SINTAB  equ MATHS+1024
RECLO   equ MATHS+1280
RECHI   equ MATHS+1536
PERSP   equ MATHS+1792

; DE = B x C, both signed. Changes A, B, C, HL.
smul:   ld a,b
        xor $80
        ld b,a
        ld a,c
        xor $80
        ld c,a
        add a,b
        ld l,a
        ld a,SQLO>>8
        adc a,0
        ld h,a
        ld e,(hl)
        inc h
        inc h
        ld d,(hl)
        ld a,c
        cpl
        scf
        adc a,b
        ld l,a
        ld a,SQLO>>8
        adc a,0
        ld h,a
        ld a,e
        sub (hl)
        ld e,a
        inc h
        inc h
        ld a,d
        sbc a,(hl)
        ld d,a
        ret
; A = B x C / 128
smul7:  call smul
        sla e
        rl d
        ld a,d
        ret

; A = angle -> A = its sine (127 = 1). Changes HL.
sine:   ld l,a
        ld h,SINTAB>>8
        ld a,(hl)
        ret

; A = angle, C = a length -> A = sine x length / 128. Changes B, DE, HL.
sinmul: call sine
        ld b,a
        jp smul7

; m3ang (3 angles a, b, c: about x, then y, then z) -> m3unit: the three axes turned, 127 long, axis by axis.
; With s, c for sine and cosine:  axis 0 = (cb cc, cb sc, -sb)
;   axis 1 = (sa sb cc - ca sc, sa sb sc + ca cc, sa cb)   axis 2 = (ca sb cc + sa sc, ca sb sc - sa cc, ca cb)
        MACRO M3SC ang, sv, cv
        ld a,(ang)
        ld l,a
        ld h,SINTAB>>8
        ld a,(hl)
        ld (sv),a
        ld a,l
        add a,64
        ld l,a
        ld a,(hl)
        ld (cv),a
        ENDM
        MACRO M3MUL x, y
        ld a,(x)
        ld b,a
        ld a,(y)
        ld c,a
        call smul7
        ENDM
m3axes: M3SC m3ang+0, m3sa, m3ca
        M3SC m3ang+1, m3sb, m3cb
        M3SC m3ang+2, m3sc, m3cc
        M3MUL m3cb, m3cc
        ld (m3unit+0),a
        M3MUL m3cb, m3sc
        ld (m3unit+1),a
        ld a,(m3sb)
        neg
        ld (m3unit+2),a
        M3MUL m3sa, m3cb
        ld (m3unit+5),a
        M3MUL m3ca, m3cb
        ld (m3unit+8),a
        M3MUL m3sa, m3sb
        ld (m3sasb),a
        M3MUL m3ca, m3sb
        ld (m3casb),a
        M3MUL m3sasb, m3cc
        push af
        M3MUL m3ca, m3sc
        ld e,a
        pop af
        sub e
        ld (m3unit+3),a
        M3MUL m3sasb, m3sc
        push af
        M3MUL m3ca, m3cc
        pop de
        add a,d
        ld (m3unit+4),a
        M3MUL m3casb, m3cc
        push af
        M3MUL m3sa, m3sc
        pop de
        add a,d
        ld (m3unit+6),a
        M3MUL m3casb, m3sc
        push af
        M3MUL m3sa, m3cc
        ld e,a
        pop af
        sub e
        ld (m3unit+7),a
        ret
m3unit:  ds 9                   ; axis 0 (x, y, z), axis 1, axis 2
m3ang:   ds 3
m3sa:    db 0
m3ca:    db 0
m3sb:    db 0
m3cb:    db 0
m3sc:    db 0
m3cc:    db 0
m3sasb:  db 0
m3casb:  db 0

        IFDEF M3D_SOLID
; A corner is a sum of up to three vectors: a model lists the few (axis, length) pairs its corners use, and each is
; made once, with its negative, in VX, VY, VZ (three pages, VY = VX + 256). So a corner costs only additions.
; A = size in dots (1.0 of a model), HL at the model's list: db count ; count x (axis 0-2, length, 64 = 1).
; Vector 0 is nothing, 2k+1 the k-th, 2k+2 its negative. Returns HL past the list.
m3basis:
        ld (m3sz),a
        xor a
        ld (VX),a
        ld (VY),a
        ld (VZ),a
        ld ix,m3unit            ; the three axes at this size
        ld iy,m3scaled
        ld b,9
.s:     push bc
        push hl
        ld a,(m3sz)
        ld c,a
        ld b,(ix+0)
        call smul7
        ld (iy+0),a
        pop hl
        pop bc
        inc ix
        inc iy
        djnz .s
        ld a,(hl)
        inc hl
        ld b,a
        ld iyl,1
.v:     push bc
        ld a,(hl)               ; axis
        inc hl
        ld e,a
        add a,a
        add a,e
        ld e,a
        ld d,0
        ld ix,m3scaled
        add ix,de
        ld a,(hl)               ; length
        inc hl
        ld (m3len),a
        push hl
        ld a,VX>>8
        call m3comp
        inc ix
        ld a,VY>>8
        call m3comp
        inc ix
        ld a,VZ>>8
        call m3comp
        pop hl
        pop bc
        inc iyl
        inc iyl
        djnz .v
        ret
; (IX+0) x m3len / 64 into page A at IYL, and its negative after it
m3comp: ld (.pg+1),a
        ld a,(m3len)
        ld c,a
        ld b,(ix+0)
        call smul
        ld a,e
        add a,a
        rl d
        add a,a
        rl d
.pg:    ld h,0
        ld a,iyl
        ld l,a
        ld (hl),d
        inc l
        ld a,d
        neg
        ld (hl),a
        ret
m3sz:   db 0
m3len:  db 0
m3n:    db 0
m3scaled: ds 9

; HL clamped to -127..127, in A
m3clip: ld a,h
        or a
        jr nz,.nz
        ld a,l
        cp 128
        ret c
        ld a,127
        ret
.nz:    inc a
        jr nz,.far
        ld a,l
        cp 129
        ret nc
        ld a,$81
        ret
.far:   bit 7,h
        ld a,127
        ret z
        ld a,$81
        ret

; The corners at HL (db count ; count x three vector numbers), put at (m3cx, m3cy) in perspective -> PX[n], PY[n],
; m3z[n]. The box they take is left in m3box (x0, y0, x1, y1). Returns HL past them.
m3verts:
        ld a,255
        ld (m3box+0),a
        ld (m3box+1),a
        xor a
        ld (m3box+2),a
        ld (m3box+3),a
        ld b,(hl)
        inc hl
        ld iyl,0
m3vl:   push bc
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        push hl
        ld h,VZ>>8
        ld l,e
        ld a,(hl)
        ld l,d
        add a,(hl)
        ld l,c
        add a,(hl)
        ld (m3zz),a
        ld b,a
        ld a,iyl
        ld l,a
        ld h,m3z>>8
        ld (hl),b
        ld h,VY>>8
        ld l,e
        ld a,(hl)
        ld l,d
        add a,(hl)
        ld l,c
        add a,(hl)
        ld ixl,a                ; the offset down
        dec h
        ld l,e
        ld a,(hl)
        ld l,d
        add a,(hl)
        ld l,c
        add a,(hl)
        ld de,(m3cx)            ; E = centre x
        ld d,255
        call m3place
        ld b,a
        ld a,iyl
        ld l,a
        ld h,PX>>8
        ld a,b
        ld (hl),a
        ld hl,m3box+0
        cp (hl)
        jr nc,m3nx0
        ld (hl),a
m3nx0:  ld hl,m3box+2
        cp (hl)
        jr c,m3nx1
        ld (hl),a
m3nx1:  ld a,ixl
        ld de,(m3cy)
        ld d,191
        call m3place
        ld b,a
        ld a,iyl
        ld l,a
        ld h,PY>>8
        ld a,b
        ld (hl),a
        ld hl,m3box+1
        cp (hl)
        jr nc,m3ny0
        ld (hl),a
m3ny0:  ld hl,m3box+3
        cp (hl)
        jr c,m3ny1
        ld (hl),a
m3ny1:  inc iyl
        pop hl
        pop bc
        dec b
        jp nz,m3vl
        ret
; A = offset (signed), E = centre, D = the screen's last: A = centre + offset x (1 + the perspective's gain), 0..D
m3place: push de
        ld (m3off+1),a
        ld b,a
        ld a,(m3zz)
        ld l,a
        ld h,PERSP>>8
        ld c,(hl)
        call smul7
        ld e,a
        rla
        sbc a,a
        ld d,a
m3off:   ld a,0
        ld l,a
        rla
        sbc a,a
        ld h,a
        add hl,de
        pop de
        ld a,e
        add a,l
        ld l,a
        ld a,h
        adc a,0
        jr nz,m3out
        ld a,l
        cp d
        ret c
        ld a,d
        ret
m3out:   rla                     ; negative: 0; past 255: the last
        ld a,0
        ret c
        ld a,d
        ret
m3cx:   db 128
m3cy:   db 96
m3zz:   db 0
m3box:  ds 4

; The face at HL (a model's face record): drawn if it looks at the viewer, shaded by m3light (the light in the
; object's own axes). Returns HL at the next face.
m3face: ld a,(hl)
        inc hl
        ld (fcnt),a
        ld a,(hl)
        inc hl
        ld (fbase),a
        ld de,fnorm
        ldi
        ldi
        ldi
        ld (fverts),hl
        ld a,(fcnt)
        ld e,a
        ld d,0
        add hl,de
        push hl
        call .face
        pop hl
        ret
.face:  ld hl,(fverts)
        call m3front
        ret m
        ld a,h
        or l
        ret z
        ; ---- the shade: dot(n, light) / 128 = 0..127 -> 4..22
        ld ix,fnorm
        call m3dot
        or a
        jp p,.lit
        xor a
.lit:   srl a
        srl a
        srl a                   ; /8: 0..15
        ld d,a
        srl a
        srl a                   ; /32: 0..3
        add a,d
        add a,4                 ; 4..22
        ld hl,fbase
        add a,(hl)
        call setink
        jp fillface
x0:
        sub 0                   ; (patched: x0) -> (x - x0) / 2, signed
        jr halve
y0:
        sub 0
halve:  rra                     ; the carry is the ninth bit: the sign
        ret
; HL -> three corner numbers of a face: HL = (x1-x0)(y2-y0) - (y1-y0)(x2-x0), differences halved, flags set:
; positive = it looks at the viewer
m3front:
        ld c,(hl)
        inc hl
        ld e,(hl)
        inc hl
        ld a,(hl)
        ld (m3v2),a
        ld b,PX>>8
        ld a,(bc)
        ld (x0+1),a
        inc b                   ; PY
        ld a,(bc)
        ld (y0+1),a
        ld c,e
        ld a,(bc)
        call y0
        ld (dy1),a
        dec b
        ld a,(bc)
        call x0
        ld (dx1),a
        ld a,(m3v2)
        ld c,a
        ld a,(bc)
        call x0
        ld (dx2),a
        inc b
        ld a,(bc)
        call y0
        ld c,a                  ; dy2
        ld a,(dx1)
        ld b,a
        call smul
        push de
        ld a,(dy1)
        ld b,a
        ld a,(dx2)
        ld c,a
        call smul
        pop hl
        or a
        sbc hl,de
        ret
; IX -> a normal (127 = 1): A = its dot with m3light, / 128 (signed)
m3dot:  ld hl,0
        ld (fsum),hl
        ld iy,m3light
        ld a,3
.l:     ld (m3n),a
        ld b,(ix+0)
        ld c,(iy+0)
        call smul
        ld hl,(fsum)
        add hl,de
        ld (fsum),hl
        inc ix
        inc iy
        ld a,(m3n)
        dec a
        jr nz,.l
        ld hl,(fsum)
        add hl,hl
        ld a,h
        ret
m3v2:   db 0
fcnt:   db 0
fbase:  db 0
fnorm:  ds 3
fsum:   dw 0
fverts: dw 0
dx1:    db 0
dx2:    db 0
dy1:    db 0
m3light: ds 3

; the light (towards it, 127 = 1) into the object's axes: m3light[j] = axis j . light. After m3axes.
M3LX    equ -60
M3LY    equ -84
M3LZ    equ -73
m3lights:
        ld ix,m3unit
        ld hl,m3light
        ld a,3
.a:     ld (m3n),a
        push hl
        ld b,(ix+0)
        ld c,M3LX
        call smul
        push de
        ld b,(ix+1)
        ld c,M3LY
        call smul
        push de
        ld b,(ix+2)
        ld c,M3LZ
        call smul
        pop hl
        add hl,de
        pop de
        add hl,de
        add hl,hl
        ld a,h
        pop hl
        ld (hl),a
        inc hl
        ld de,3
        add ix,de
        ld a,(m3n)
        dec a
        jr nz,.a
        ret

; A = colour: window 0's ink (waits for the engine)
setink: ld e,a
        REG $54,6
        SELREG $55
        ld a,e
        out (DAT),a
        ret

; The face whose corners are at (fverts), fcnt of them, clockwise, in window 0's ink: its sides into SPANL and SPANR
; (an edge going down is a right side), then a box a line. m3row1 must have been called since the last other box.
fillface:
        ld a,255
        ld (ftop),a
        xor a
        ld (fbot),a
        ld a,(fcnt)
        ld (fleft),a
        ld hl,(fverts)
        ld (fptr),hl
.e:     ld hl,(fptr)
        ld c,(hl)               ; corner a
        inc hl
        ld (fptr),hl
        ld a,(fleft)
        cp 1
        jr nz,.nx
        ld hl,(fverts)
.nx:    ld e,(hl)               ; corner b
        ld b,PY>>8
        ld a,(bc)
        ld hl,ftop
        cp (hl)
        jr nc,.nt
        ld (hl),a
.nt:    ld hl,fbot
        cp (hl)
        jr c,.nb
        ld (hl),a
.nb:    ld d,a                  ; ya
        push bc
        ld c,e
        ld a,(bc)               ; yb
        pop bc
        cp d
        jp z,.next
        ld h,SPANR>>8
        jr nc,.down             ; yb > ya
        ld h,SPANL>>8           ; going up: walk it from b down to a
        ld b,c
        ld c,e
        ld e,b
        ld b,PY>>8
        ld a,d
        ld d,0
        push af
        ld a,(bc)
        ld d,a                  ; ya = the upper end's
        pop af
.down:  ; C = upper corner, E = lower, D = upper y, A = lower y, H = the buffer
        sub d
        ld (.dy+1),a
        ld a,h
        ld (.buf+1),a
        ld a,d
        ld (.top+1),a
        dec b                   ; PX
        ld a,(bc)
        ld (.xa+1),a
        ld l,a
        ld c,e
        ld a,(bc)               ; xb
        sub l                   ; dx
        ld e,a
.dy:    ld a,0
        call m3slope
        ; x at the middle of the first line: xa + 0.5 + step / 2
        ld l,e
        ld h,d
        sra h
        rr l
        ld bc,$0080
        add hl,bc
.xa:    ld a,0
        add a,h
        ld h,a
.top:   ld c,0
.buf:   ld b,0
        ld a,(.dy+1)
.w:     ex af,af'
        ld a,h
        ld (bc),a
        inc c
        add hl,de
        ex af,af'
        dec a
        jr nz,.w
.next:  ld hl,fleft
        dec (hl)
        jp nz,.e
        ; ---- the rows
        ld a,(flimit)
        ld hl,fbot
        cp (hl)
        jr nc,.in
        ld (hl),a
        ; boxes two lines high at even lines, each as wide as the face is on the box's lower line: every face takes
        ; the same line for the same box, so shared sides leave no slits
.in:    ld a,(ftop)
        ld l,a
        srl a
        ld b,a
        ld a,(fbot)
        srl a
        sub b
        ret c
        ret z
        ld ixl,a
        set 0,l
        ld h,SPANL>>8
        ld bc,DAT               ; B = 0
.r:     ld e,(hl)
        inc h
        ld a,(hl)
        dec h
        sub e
        jr c,.skip
        jr z,.skip
        ld d,a
        ld a,$50
        out (SEL),a
        out (c),b               ; index 0
        ld a,$51
        out (SEL),a
        out (c),e               ; x
        out (c),b
        ld a,l
        dec a
        out (DAT),a             ; y
        out (c),b
        out (c),d               ; width
        ld a,$52
        out (SEL),a
        ld a,4
        out (DAT),a
.skip:  inc l
        inc l
        dec ixl
        jr nz,.r
        ret
ftop:   db 0
fbot:   db 0
flimit: db 192                  ; no rows from this line down
fleft:  db 0
fptr:   dw 0

; box parameters a face's rows leave alone: width's high byte 0, height 2
m3row1: REG $50,5
        SELREG $51
        xor a
        out (DAT),a
        ld a,2
        out (DAT),a
        xor a
        out (DAT),a
        ret
        ENDIF

        IFDEF M3D_SOLID
; The model at HL, whole, A = its size: its vectors, its corners, then its groups, the one whose key corner is
; farthest first. m3axes (and m3lights) first.
m3model:
        call m3basis
        call m3verts
        ld a,(hl)
        inc hl
        cp 1
        jr nz,.many
        jr .group
.many:  ld (ng),a
        ld (nleft),a
        ld de,glist             ; 3 bytes a group: depth, address
        push de
        pop ix
.g:     ld e,(hl)               ; the key corner
        ld d,m3z>>8
        ld a,(de)
        add a,128
        ld (ix+0),a
        ld (ix+1),l
        ld (ix+2),h
        ld de,3
        add ix,de
        inc hl
        ld b,(hl)               ; faces
        inc hl
.f:     ld a,(hl)
        add a,5
        add a,l
        ld l,a
        adc a,h
        sub l
        ld h,a
        djnz .f
        ld a,(nleft)
        dec a
        ld (nleft),a
        jr nz,.g
        ; farthest first: pick the largest depth left, as many times as there are
        ld a,(ng)
        ld (nleft),a
.pick:  ld ix,glist
        ld a,(ng)
        ld b,a
        ld c,0                  ; the best so far
        ld de,3
.s:     ld a,(ix+0)
        cp c
        jr c,.no
        ld c,a
        ld l,(ix+1)
        ld h,(ix+2)
        push ix
        pop iy
.no:    add ix,de
        djnz .s
        ld (iy+0),0             ; taken (a depth of 0 does not occur: a corner is never that near)
        ld a,(m3skip)           ; the farthest m3skip groups are left out (hidden behind the rest)
        or a
        jr z,.draw
        dec a
        ld (m3skip),a
        jr .drawn
.draw:  call .group
.drawn:
        ld a,(nleft)
        dec a
        ld (nleft),a
        jp nz,.pick
        ret
.group: inc hl                  ; past the key
        ld a,(hl)
        inc hl
.gf:    push af
        call m3face
        pop af
        dec a
        jr nz,.gf
        ret
m3skip: db 0
ng:     db 0
nleft:  db 0
glist:  ds 3*8
        ENDIF

        IFDEF M3D_SOLID
; The step of a side a line, 8.8: E = |dx|, carry set if dx is negative (as left by "sub"), A = dy (1-191) -> DE.
; Changes A, BC, HL.
m3slope:
        ld l,a
        ld a,e
        jr nc,.pos
        neg
        scf
.pos:   ld e,a
        sbc a,a
        ld (.sign+1),a
        ld h,RECLO>>8
        ld c,(hl)
        inc h
        ld b,(hl)               ; BC = 65536 / dy
        ld hl,0                 ; A:HL = E x BC
        xor a
        DUP 8
        add hl,hl
        rla
        sla e
        jr nc,$+5
        add hl,bc
        adc a,0
        EDUP
        ld e,h
        ld d,a
.sign:  ld a,0
        or a
        ret z
        ld hl,0
        or a
        sbc hl,de
        ex de,hl
        ret
        ENDIF
