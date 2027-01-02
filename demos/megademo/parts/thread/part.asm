; 10 THREAD: glowing wire in 512 x 384, drawn by the chip's lines. A knot spins and ties itself into a new shape every
; bar (bars 1-4 one big knot, green; 5-8 two that chase each other, white and blue). The three pictures before stay
; as a fading trail by palette alone, and beads of light run along the wire at 60 a second.
; Each picture: the wire drawn into this buffer four turns ago is drawn over in colour 0, then the new one in this
; turn's entry (16 + picture and 7). A knot's points are turned by six tables of products made each picture.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_WIRE, BANK_KNOTS, BANK_SCRATCH

MATHS   equ $C000                   ; slot 6: BANK_WIRE (art.mjs)
TRAIL   equ MATHS+$800
FLASHES equ MATHS+$820
PAL0    equ MATHS+$880
BEADAT  equ MATHS+$900
SHAKE   equ MATHS+$B00
TINT    equ MATHS+$D00              ; the background's 16 steps, green then blue, as FLASHES
KNOTAT  equ $E000                   ; slot 7: BANK_KNOTS up, 16 frames of 483 bytes a bank
GENS    equ $A000                   ; slot 5, scratch: the wires of the last 8 pictures, 512 bytes each: the number of
                                    ; wires, then each wire's points (x, y, halved): 161 points for one, 81 each for two
TX0     equ $3000                   ; products, by pages: x and y for each of a point's three coordinates
N       equ 160

        org $2000
        jp init
        jp frame
        jp leave

; ---------------------------------------------------------------- init
init:   ld a,6
        call FW_MODE
        ; A quick way in: the first wire goes straight into picture 0, which FW_MODE has just emptied. It is the shown
        ; one, but every palette entry is the last part's one colour until the palette is set below.
        xor a
        ld (F_DRAWN),a
        ld (F_VBASE),a
        REG $47,0
        REG $48,0
        SLOT 5,BANK_SCRATCH
        SLOT 6,BANK_WIRE
        ld hl,vars
        ld de,vars+1
        ld bc,vars_end-vars-1
        ld (hl),0
        ldir
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        ld hl,GENS                  ; no wire drawn yet
        ld de,512
        ld b,8
.g:     ld (hl),0
        add hl,de
        djnz .g
        REG $48,48                  ; the beads' two shapes
        SLOT 7,$E0
        ld hl,BEADAT
        ld de,$E000
        ld bc,512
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
        ld hl,PAL0
        ld e,0
        ld bc,16
        call FW_PALETTE
        call trailout
        ld a,1                      ; draw on picture 1 from now: emptied while the first wire is seen
        ld (F_DRAWN),a
        REG $47,1
        ld a,24
        ld (F_VBASE),a
        REG $48,24
        xor a
        call FW_CLEARHID
        ld hl,text
        ld a,3
        ld de,$000F
        call FW_CAPTION
        SELREG $65
        in a,(DAT)
        ld (flipfr),a
        ret

; ---------------------------------------------------------------- a picture
frame:  call picture
        call FW_TICK
        call pace30
        jp trailout

        include "shared/pace.inc"

; the beads go to the new wire with the flip: written after line 39, they are taken up with it
preflip:
        ld a,(count)
        dec a
        ld (shown),a
        jp beads

; the trail's four entries and the border, just after the switch
trailout:
        ld a,(shown)                ; the picture now on the screen
        ld c,a
        ld hl,TRAIL
        ld a,(white)
        or a
        jr z,.g
        ld l,TRAIL+12 & 255
.g:     ld b,4
.t:     ld a,c
        and 7
        add a,16
        push bc
        ld e,a
        ld bc,1
        call FW_PALETTE             ; (turned when the part is listed again); HL goes on by 3
        pop bc
        dec c
        dec c
        djnz .t
        ld a,(since)
        cp 16
        jr c,.s
        ld a,15
.s:     ld e,a
        ld a,15
        sub e
        ld e,a
        add a,a
        add a,e                     ; x 3
        add a,FLASHES & 255
        ld l,a
        ld h,FLASHES>>8
        ld a,(white)
        or a
        jr z,.b
        ld a,l
        add a,48
        ld l,a
.b:     push hl
        ld a,l
        sub FLASHES & 255
        ld l,a
        ld h,TINT>>8
        ld e,0                      ; the background beats with the border
        ld bc,1
        call FW_PALETTE
        pop hl
        ld e,1
        ld bc,1
        jp FW_PALETTE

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
        ld b,-1
        or a
.m:     inc b
        sbc hl,de
        jr nc,.m
        add hl,de
        ld a,b
        ld (barn),a
        ld a,l
        ld (inbar),a
        ld a,b
        cp 4
        ld a,l
        jr nc,.main
        cp 60                       ; bars 1-4: kicks at 0 and 60
        jr c,.k
        sub 60
        jr .k
.main:  cp 24
        jr c,.k
        sub 24
        jr .main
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

sparkpoll:
        SELREG $65
        in a,(DAT)
        ld hl,seenfr
        cp (hl)
        ret z
        ld (hl),a
        call clock
; 32 beads of light on the points of the wire on the screen, running along it
beads:  ld a,(rem+1)
        or a
        jr nz,.on
        ld a,(rem)
        cp 24
        jp c,.none
.on:    ld a,(shown)
        call genat                  ; HL = its list
        ld a,(hl)
        or a
        jp z,.none
        inc hl
        ld (.base+1),hl
        ld a,(fc)                   ; they run: two places a frame, and jump on the kick
        add a,a
        ld b,a
        ld a,(kick)
        add a,a
        add a,a
        add a,b
.mod:   cp 160
        jr c,.in
        sub 160
        jr .mod
.in:    ld (place),a
        REG $60,0
        SELREG $61
        ld a,(white)
        ld (bshape),a
        ld b,32
.s:     ld a,(place)
        ld l,a
        ld h,0
        add hl,hl                   ; (with two wires of 81 points the second's follow the first's)
.base:  ld de,0
        add hl,de
        ld e,(hl)                   ; x, halved
        inc hl
        ld d,(hl)
        ld l,e
        ld h,0
        add hl,hl
        ld a,l
        sub 8
        out (DAT),a
        ld a,h
        sbc a,0
        out (DAT),a
        ld l,d
        ld h,0
        add hl,hl
        ld a,l
        sub 8
        out (DAT),a
        ld a,h
        sbc a,0
        out (DAT),a
        ld a,(bshape)
        out (DAT),a                 ; shape
        ld a,1
        out (DAT),a                 ; shown
        dec a
        out (DAT),a
        out (DAT),a
        ld a,(place)
        add a,5
        cp 160
        jr c,.w
        sub 160
.w:     ld (place),a
        djnz .s
        jr .go
.none:  REG $60,0
        SELREG $61
        ld b,0
        xor a
.z:     out (DAT),a
        djnz .z
.go:    ld a,(capgone)              ; not over the caption's lines while it shows
        or a
        ld a,3
        jr z,.cl
        ld a,11
.cl:    ld e,a
        REG $64,e
        ret
; A = picture -> HL = its wires' list
genat:  and 7
        add a,a
        add a,GENS>>8
        ld h,a
        ld l,0
        ret

; ---------------------------------------------------------------- one picture
picture:
        call clock
        ld hl,(fc)                  ; the angles go on by the frames since the last picture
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
.none:  ld a,(barn)
        cp 4
        ld a,0
        jr c,.w
        inc a
.w:     ld (white),a
        ; ---- the caption goes: its lines to colour 0, in both pictures
        ld hl,(fc)
        ld de,192
        sbc hl,de
        jr c,.cap
        ld a,(capgone)
        cp 2
        jr nc,.cap
        inc a
        ld (capgone),a
        xor a
        call setink
        ld hl,capbox
        ld bc,8*256+DAT
        REG $50,0
        SELREG $51
        otir
        REG $52,4
.cap:   ; ---- rub out this turn's old wires
        ld a,(count)
        call genat
        ld a,(hl)
        or a
        jr z,.new
        xor a
        call setink
        ld a,(count)
        call genat
        call drawgen
.new:   ; ---- the new points
        ld a,(count)
        call genat
        push hl
        ld a,(white)
        inc a
        ld (curn),a                 ; 1 or 2 wires
        ld c,a
        ld a,(rem+1)                ; on the way out each is drawn once, not twice: bit 7 says so for the rubbing out
        or a
        jr nz,.thickly
        ld a,(rem)
        cp 24
        jr nc,.thickly
        set 7,c
.thickly: ld (hl),c
        inc hl
        ld (dest),hl
        xor a
        ld (turnoff),a
        ld a,(barn)
        call frameof
        call wire
        ld a,(curn)
        dec a
        jr z,.draw
        ld hl,(dest)
        ld de,2*81
        add hl,de
        ld (dest),hl
        ld a,128
        ld (turnoff),a
        ld a,(barn)
        add a,2
        call frameof
        call wire
.draw:  pop hl
        push hl
        ld a,(count)
        and 7
        add a,16
        call setink
        pop hl
        call drawgen
        ld hl,count
        inc (hl)
        ret
capbox: dw 0,368,512,16

; A = bar -> the knot's frame: which (bar mod 5) x 9 + the step of its tying (a step every 5 frames, 8 at most)
frameof:
.m:     cp 5
        jr c,.q
        sub 5
        jr .m
.q:     ld e,a
        add a,a
        add a,a
        add a,a
        add a,e                     ; x 9
        ld e,a
        ld a,(inbar)
        ld d,0
.s:     sub 5
        jr c,.sd
        inc d
        jr .s
.sd:    ld a,d
        cp 8
        jr c,.ok
        ld a,8
.ok:    add a,e
        ld (kframe),a
        ret

; one wire: the turn's matrix, its six tables, then the points into (dest)
wire:   ld a,(turnoff)
        ld e,a
        ld a,(angles+1)
        add a,e
        ld (m3ang+0),a
        ld a,(angles+3)
        add a,e
        ld (m3ang+1),a
        ld a,(angles+5)
        add a,e
        ld (m3ang+2),a
        call m3axes
        ; size: one knot 87 (about 85 halved dots), two 60; kicks swell it; it grows in at the start
        ld a,(curn)
        cp 2
        ld a,84
        jr nz,.sz
        ld a,60
.sz:    ld hl,kick
        add a,(hl)
        ld e,a
        ld a,(fc+1)
        or a
        jr nz,.full
        ld a,(fc)
        cp 30
        jr nc,.full
        add a,a
        add a,a                     ; (fc) x 4 + 8
        add a,8
        ld b,a
        ld c,e
        call smul7
        ld e,a
.full:  ld a,e
        ld (size),a
        ; tables: page 2j is axis j's x, page 2j+1 its y
        ld ix,m3unit
        ld iyh,TX0>>8
        ld iyl,3
.tb:    ld b,(ix+0)
        ld a,(size)
        ld c,a
        call smul7
        ld e,a
        ld a,iyh
        ld h,a
        ld a,e
        call mktab
        ld b,(ix+1)
        ld a,(size)
        ld c,a
        call smul7
        ld e,a
        ld a,iyh
        inc a
        ld h,a
        ld a,e
        call mktab
        call sparkpoll
        inc ix
        inc ix
        inc ix
        inc iyh
        inc iyh
        dec iyl
        jr nz,.tb
        ; ---- the centre: swaying; the pair circle each other
        ld a,(curn)
        cp 2
        jr z,.two
        ld a,(angles+7)
        ld c,32
        call sinmul
        add a,128
        ld (.cx+1),a
        ld a,(angles+9)
        ld c,7
        call sinmul
        add a,92
        ld (.cy+1),a
        jr .c
.two:   ld a,(turnoff)
        ld hl,angles+11
        add a,(hl)
        push af
        add a,64
        ld c,62
        call sinmul
        add a,128
        ld (.cx+1),a
        pop af
        ld c,30
        call sinmul
        add a,92
        ld (.cy+1),a
.c:     ; ---- the knot's points
        ld a,(kframe)
        rrca
        rrca
        rrca
        rrca
        and 15
        add a,BANK_KNOTS
        ld c,a
        SLOT 7,c
        ld a,(kframe)
        and 15
        ld b,a                      ; x 483
        ld hl,KNOTAT
        ld de,483
        inc b
        jr .k1
.k0:    add hl,de
.k1:    djnz .k0
        ld a,(curn)
        cp 2
        ld de,0                     ; one wire: all 161 points
        ld b,161
        jr nz,.st
        ld de,3                     ; two: every other one
        ld b,81
.st:    ld (.skip+1),de
        ; the list is filled from its end, by the stack (interrupts are off; no call inside)
        push hl
        ld l,b
        ld h,0
        add hl,hl
        ld de,(dest)
        add hl,de
        pop de                      ; DE = the knot
        ld (savesp),sp
        ld sp,hl
        ex de,hl                    ; HL = the knot
        ld ixl,b
.skip:  ld bc,0
        ld (.sk+1),bc
.p:     ld d,TX0>>8
        ld e,(hl)
        inc hl
        ld a,(de)
        ld c,a
        inc d
        ld a,(de)
        ld b,a
        inc d
        ld e,(hl)
        inc hl
        ld a,(de)
        add a,c
        ld c,a
        inc d
        ld a,(de)
        add a,b
        ld b,a
        inc d
        ld e,(hl)
        inc hl
        ld a,(de)
        add a,c
.cx:    add a,0
        ld c,a
        inc d
        ld a,(de)
        add a,b
.cy:    add a,0
        ld b,a
        push bc
.sk:    ld bc,0
        add hl,bc
        dec ixl
        jr nz,.p
        ld sp,(savesp)
        ; ---- the last beat: the wire shakes itself to noise
        ld a,(rem+1)
        or a
        ret nz
        ld a,(rem)
        cp 24
        ret nc
        ; how hard: the noise shifted down 5, 4, then 3 places (each sra is 2 bytes of the jump's distance)
        cp 16
        ld c,0
        jr nc,.how
        cp 8
        ld c,2
        jr nc,.how
        ld c,4
.how:   ld a,c
        ld (.by+1),a
        ld a,(curn)
        cp 2
        ld b,162
        jr z,.sl
        ld b,0                      ; 256 coordinates of one wire's 322
.sl:    ld a,(fc)
        ld e,a
        ld d,SHAKE>>8
        ld hl,(dest)
.n:     ld a,(de)
        inc de
.by:    jr $+2
        sra a
        sra a
        sra a
        sra a
        sra a
        add a,(hl)
        cp 192                      ; kept on the picture
        jr nc,.out
        ld (hl),a
.out:   inc hl
        djnz .n
        ret

; A = factor, H = page: T[v] = v x factor / 128 for every signed v
mktab:  ld e,a
        rla
        sbc a,a
        ld d,a
        sla e
        rl d                        ; DE = 2 x factor
        ld bc,$0080
        ld l,0
        ld a,16
.l:     ex af,af'
        DUP 8
        ld (hl),b
        ld a,c
        add a,e
        ld c,a
        ld a,b
        adc a,d
        ld b,a
        inc l
        EDUP
        ex af,af'
        dec a
        jr nz,.l
        ld l,1                      ; and the negative half, from the positive
        ld d,h
        ld e,255
        ld b,127
.m:     ld a,(hl)
        neg
        ld (de),a
        inc l
        dec e
        djnz .m
        ret

; HL = a turn's list: its wires drawn in window 0's ink, twice, a dot apart
drawgen:
        ld a,(hl)
        inc hl
        or a
        ret z
        ld e,a
        and $80
        ld (once),a
        ld a,e
        and $7F
        dec a
        jr nz,.two
        ld b,161
        jr thick
.two:   ld b,81
        push hl
        call thick
        pop hl
        ld de,162
        add hl,de
        ld b,81
thick:  ld c,0
        push hl
        push bc
        call poly
        pop bc
        pop hl
        ld a,(once)
        or a
        ret nz
        ld c,1
; HL = points, B = how many, C = 0 or 1: dots right and down
poly:   ld a,b
        dec a
        ret z
        dec a
        ld ixl,a                    ; lines after the first
        REG $50,0
        SELREG $51
        call point
        REG $50,8
        SELREG $51
        call point
        REG $52,7
        ld a,ixl
        or a
        ret z
        ld b,0                      ; which end the next point is: 0 or 8
.l:     ld a,$50
        out (SEL),a
        ld a,b
        out (DAT),a
        xor 8
        ld b,a
        ld a,$51
        out (SEL),a
        ld a,(hl)
        inc hl
        add a,a
        ld e,a
        sbc a,a
        and 1
        ld d,a
        ld a,e
        or c
        out (DAT),a
        ld a,d
        out (DAT),a
        ld a,(hl)
        inc hl
        add a,a
        ld e,a
        sbc a,a
        and 1
        ld d,a
        ld a,e
        or c
        out (DAT),a
        ld a,d
        out (DAT),a
        ld a,$52
        out (SEL),a
        ld a,7
        out (DAT),a
        ld a,ixl
        dec a
        ld ixl,a
        ret z
        and 15
        jr nz,.l
        push bc
        push hl
        call sparkpoll
        pop hl
        pop bc
        jr .l
point:  ld a,(hl)
        inc hl
        add a,a
        ld e,a
        sbc a,a
        and 1
        ld d,a
        ld a,e
        or c
        out (DAT),a
        ld a,d
        out (DAT),a
        ld a,(hl)
        inc hl
        add a,a
        ld e,a
        sbc a,a
        and 1
        ld d,a
        ld a,e
        or c
        out (DAT),a
        ld a,d
        out (DAT),a
        ret
setink: ld e,a
        REG $54,6
        SELREG $55
        ld a,e
        out (DAT),a
        ret

leave:  call FW_SPRITESOFF
        ld hl,black
        jp FW_BLANK
black:  db 0,0,0

        include "shared/3d.inc"

; 16-bit angles, and what each gains a frame
NANG    equ 6
incs:   dw 400,296,156              ; the turns
        dw 382,539                  ; the sway across and down
        dw 417                      ; the pair's circle
text:   db "512 x 384, drawn by the chip",0

vars:
angles: ds NANG*2
fc:     dw 0
lastfc: dw 0
rem:    dw 0
barn:   db 0
inbar:  db 0
since:  db 0
kick:   db 0
steps:  db 0
white:  db 0
capgone: db 0
once:   db 0
flipfr: db 0
seenfr: db 0
count:  db 0
shown:  db 0
curn:   db 0
dest:   dw 0
turnoff: db 0
kframe: db 0
size:   db 0
savesp: dw 0
place:  db 0
bshape: db 0
vars_end:
        ASSERT $ <= TX0
        SAVEBIN "part.bin", $2000, $-$2000
