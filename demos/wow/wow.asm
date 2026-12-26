; AFTERGLOW: a demo for the TS2068 FPGA machine (SCLD 2 mode 2 and 4, palette, sprites, camera, box fills, two AY chips). All original.
; Build: node demos/wow/build.mjs.  Start: LOAD "c:wow" (CLASSIC + * COMMANDS).  Any other key: next part.  It loops.
; Q or Esc (CAPS SHIFT + SPACE) returns to BASIC: see save_basic and leave.
; Memory while it runs: $4000-$5FFF work buffers and stack; $6000 (slot 3) paged added memory (art, compiled font);
; $8000-$BFFF code and tables; $C000-$FFFF (slots 6, 7) the video memory window.
; Added banks: 8-54 compiled font, 55-56 BASIC's memory and palette while the demo runs, 60 up art.

        DEVICE NOSLOT64K

SEL     equ $27
DAT     equ $2F

PALBUF  equ $4000               ; 768: shadow palette
FTAB    equ $4300               ; fade table: byte -> byte at the current level
SPRBUF  equ $4400               ; 512: sprite records
YBUF    equ $4600
YRBUF   equ $4700
GBUF    equ $4800               ; 1024: a glyph, one byte a pixel
STARS   equ $4C00               ; 160 x 24: x, y, z, -, then four marks of 4 bytes (two for each picture)
CBUF    equ $4C00               ; 3072: a caption on its way (only while a part is set up)
NSTARS  equ 160
CUR     equ $5400               ; vector balls: 36 points x 3, 8.8
DELTA   equ $5520
BHEAD   equ $5640               ; 64 sort buckets
BNEXT   equ $5680               ; 48
BALLXY  equ $5700               ; 48 x 4: sx (2), sy, z
COPPER  equ $5400               ; 576 (scroller part only)
TEMP    equ $5400
EDGES   equ $5800               ; 177 lines x 4: the two sides of a face, x in 9.7
pl1     equ CBUF                ; 1K of plasma tables, while part 5 is set up
pl2     equ CBUF+256
pl3     equ CBUF+512
plp     equ CBUF+768
VERTS   equ $5B00               ; 12 x 4: x (2), y, z
FACECOL equ $5B30               ; 2 x 60: the face colours of each picture
VARS    equ $5BC0
STACK   equ $5D00
; BASIC's own memory is all of $4000-$5FFF (screen, system variables, machine stack): copied out at the start, back at exit
SAVEBANK equ 55                  ; added banks nothing else here uses: the 8K, and BASIC's palette
PALSAVE  equ 56
        ASSERT 8+GLYPHS<=SAVEBANK
MODEREG  equ $41
VECTOR  equ $5D5D
IMTAB   equ $5E00

        MACRO REG r, v
        ld a,r
        out (SEL),a
        ld a,v
        out (DAT),a
        ENDM
        MACRO SELREG r
        ld a,r
        out (SEL),a
        ENDM

        org $8000
start:  di
        jp save_basic           ; BASIC's machine first: nothing is written before it is kept
saved:
        ld sp,STACK
        ld hl,VARS
        ld de,VARS+1
        ld bc,63
        ld (hl),0
        ldir
        xor a
        out ($FE),a
        REG $64,0
        REG $45,0
        REG $08,3               ; 8x
        call black
        REG $41,2
        REG $62,0               ; sprites: colour 0 is see-through
        call params0
        ; interrupts
        ld hl,IMTAB
        ld de,IMTAB+1
        ld bc,256
        ld (hl),VECTOR/256
        ldir
        ld a,$C3
        ld (VECTOR),a
        ld hl,isr
        ld (VECTOR+1),hl
        ld a,IMTAB/256
        ld i,a
        im 2
        ld hl,$ACE1
        ld (seed),hl
        call music_init
        call compile_font
        call make_shapes
        ei
        jp main

; ---------------------------------------------------------------- the frame interrupt
isr:    push af
        push bc
        push de
        push hl
        push ix
        in a,(SEL)
        push af
        call quitkeys
        ld a,(quit)
        or a
        jr z,.play
        call silence
        jr .count
.play:  call music
        call thump
.count: ld hl,(frames)
        inc hl
        ld (frames),hl
        pop af
        out (SEL),a
        pop ix
        pop hl
        pop de
        pop bc
        pop af
        ei
        reti

; Q, or CAPS SHIFT + SPACE (BREAK, and Esc on a USB keyboard): latched, so that a short press while a part is set up counts
quitkeys:
        ld a,$FB
        in a,($FE)
        and 1
        jr z,.yes               ; Q
        ld a,$FE
        in a,($FE)
        and 1
        ret nz
        ld a,$7F
        in a,($FE)
        and 1
        ret nz
.yes:   ld a,1
        ld (quit),a
        ret
; both AY chips quiet: the three volumes, and the mixer as the reset leaves the ports (inputs)
silence:
        ld e,0
        ld a,8
        call ay1
        ld a,9
        call ay1
        ld a,10
        call ay1
        ld e,$3F
        ld a,7
        call ay1
        ld e,0
        ld a,8
        call ay2
        ld a,9
        call ay2
        ld a,10
        call ay2
        ld e,$3F
        ld a,7
        jp ay2
; the ball's bounce, over the drum voice for a few frames
thump:  ld a,(thumpn)
        or a
        ret z
        dec a
        ld (thumpn),a
        ld l,a
        ld h,0
        ld e,l
        ld d,h
        add hl,hl
        add hl,hl
        add hl,de               ; x 5
        ld de,thumptab
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        push hl
        ld a,4
        call pair1
        pop hl
        ld e,(hl)
        inc hl
        ld a,10
        call ay1
        ld e,(hl)
        inc hl
        ld a,6
        call ay1
        ld e,(hl)
        ld a,7
        jp ay1
; last frame first: period, volume, noise period, mixer
THUMPS  equ 10
thumptab:
        dw 1900
        db 0,31,$38
        dw 1800
        db 4,31,$18
        dw 1700
        db 7,31,$18
        dw 1550
        db 9,31,$18
        dw 1400
        db 11,30,$18
        dw 1200
        db 13,28,$18
        dw 1000
        db 14,24,$18
        dw 850
        db 15,20,$18
        dw 700
        db 15,16,$18
        dw 500
        db 15,12,$18

; ---------------------------------------------------------------- BASIC's machine: kept at the start, put back at exit
; the registers the demo writes; each slot's high byte comes before its low byte, which takes it
KEPTN   equ 10
keptregs: db $08,$3B,$13,$3E,$16,$3F,$17,$45,MODEREG,$48
save_basic:
        ld (oldsp),sp
        ld (oldix),ix
        ld (oldiy),iy
        exx
        ld (oldhl),hl
        ld (oldde),de
        ld (oldbc),bc
        exx
        ld a,i
        ld (oldi),a
        in a,(SEL)
        ld (oldsel),a
        ld ix,keptregs
        ld hl,keptval
        ld b,KEPTN
.r:     ld a,(ix+0)
        out (SEL),a
        in a,(DAT)
        ld (hl),a
        inc ix
        inc hl
        djnz .r
        REG $13,SAVEBANK
        ld hl,$4000
        ld de,$6000
        ld bc,$2000
        ldir
        REG $13,PALSAVE
        REG $42,0
        SELREG $43
        ld hl,$6000
        ld bc,768
.p:     in a,(DAT)
        ld (hl),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.p
        xor a
        ld (quit),a
        ld (thumpn),a
        inc a
        ld (keywas),a
        jp saved

; interrupts are on and the music quiet: wait for the keys to be let go, then put everything back and return to BASIC
leave:
        ld b,8                  ; frames in a row with no key down
.w:     halt
        xor a
        in a,($FE)
        and $1F
        cp $1F
        jr z,.up
        ld b,8
        jr .w
.up:    djnz .w
        ; sprites: blank records made live, then off
        ld hl,SPRBUF
        ld de,SPRBUF+1
        ld bc,511
        ld (hl),0
        ldir
        call sprites
        halt
        halt
        REG $64,0
        REG $62,0
        REG $68,0
        REG $69,0
        REG $6A,0
        REG $6B,0
        REG $46,0
        REG $47,0
        call params0
        di
        call silence
        ; the registers (not the stack's memory yet): speed last
        ld a,(keptval+9)
        ld e,a
        REG $48,e
        ld a,(keptval+8)
        ld e,a
        REG MODEREG,e
        ld a,(keptval+7)
        ld e,a
        REG $45,e
        REG $13,PALSAVE
        REG $42,0
        SELREG $43
        ld hl,$6000
        ld bc,768
.p:     ld a,(hl)
        out (DAT),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.p
        REG $13,SAVEBANK
        ld hl,$6000
        ld de,$4000
        ld bc,$2000
        ldir                    ; the stack at $5D00 is gone from here: no calls until SP is BASIC's
        ld ix,keptregs+1
        ld hl,keptval+1
        ld b,6
.s:     ld a,(ix+0)
        out (SEL),a
        ld a,(hl)
        out (DAT),a
        inc ix
        inc hl
        djnz .s
        ld a,(keptval)
        ld e,a
        REG $08,e
        ld sp,(oldsp)
        ld a,(oldsel)
        out (SEL),a
        ld a,($5C48)            ; BORDCR
        rrca
        rrca
        rrca
        and 7
        out ($FE),a
        exx
        ld hl,(oldhl)
        ld de,(oldde)
        ld bc,(oldbc)
        exx
        ld ix,(oldix)
        ld iy,(oldiy)
        res 5,(iy+1)            ; FLAGS: no key waiting
        ld a,(oldi)
        ld i,a
        im 1
        ld bc,0
        ei
        ret

; ---------------------------------------------------------------- the parts, one after another
main:   xor a
        ld (part),a
next:   ld a,(part)
        add a,a
        ld l,a
        add a,a
        add a,l                 ; x 6
        ld l,a
        ld h,0
        ld de,parttab
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld (.framecall+1),bc
        ld c,(hl)
        inc hl
        ld b,(hl)
        ld (duration),bc
        push de
        xor a
        ld (level),a
        ld (leaving),a
        ld (back),a
        call black
        REG $64,0
        REG $46,0               ; picture 0 shown and drawn on, the camera at home
        REG $47,0
        REG $68,0
        REG $69,0
        REG $6A,0
        REG $6B,0
        call clearpal
        ld hl,SPRBUF
        ld de,SPRBUF+1
        ld bc,511
        ld (hl),0
        ldir
        call sprites            ; the last part's are gone
        pop hl
        ld de,.inited
        push de
        jp (hl)
.inited:
        ld hl,0
        ld (ptime),hl
        call buildfade
        ld hl,(frames)
        ld (lastframe),hl
.loop:  call waitframe
        ; the fade: up at the start, down when leaving
        ld a,(leaving)
        or a
        jr nz,.down
        ld a,(level)
        cp 16
        jr z,.kept
        inc a
        jr .set
.down:  ld a,(level)
        or a
        jr z,.gone
        dec a
.set:   ld (level),a
        call buildfade
        call sendpal
.kept:
.framecall:
        call 0
        call count
        ld hl,(ptime)
        inc hl
        ld (ptime),hl
        ld de,(duration)
        or a
        sbc hl,de
        jr c,.key
        ld a,1
        ld (leaving),a
.key:   ld a,(quit)
        or a
        jr z,.any
        ld a,1
        ld (leaving),a
        jr .loop
.any:   ld bc,$00FE             ; all the key rows at once
        in a,(c)
        cpl
        and $1F
        ld hl,keywas
        ld b,(hl)
        ld (hl),a
        or a
        jr z,.loop
        ld a,b
        or a
        jr nz,.loop             ; still the same press
        ld a,1
        ld (leaving),a
        jr .loop
.gone:  ld a,(quit)
        or a
        jp nz,leave
        ld a,(part)
        inc a
        cp PARTS
        jr c,.go
        ld hl,rounds
        inc (hl)
        xor a
.go:    ld (part),a
        jp next

parttab:
        dw init1, frame1, 840
        dw init2, frame2, 2100
        dw initb, frameb, 1500
        dw init3, frame3, 1500
        dw init4, frame4, 750
        dw init5, frame5, 1200
PARTS   equ 6

; wait for the next frame interrupt; count the ones missed
waitframe:
.w:     ld hl,(frames)
        ld de,(lastframe)
        or a
        sbc hl,de
        jr nz,.new
        halt
        jr .w
.new:   ex de,hl                ; de = frames since last time
        ld hl,(frames)
        ld (lastframe),hl
        dec de
        ld a,d
        or e
        ret z
        ld a,(part)
        add a,a
        ld l,a
        ld h,0
        ld bc,drops
        add hl,bc
        ld c,(hl)
        inc hl
        ld b,(hl)
        ex de,hl
        add hl,bc
        ex de,hl
        ld (hl),d
        dec hl
        ld (hl),e
        ret
count:  ld a,(part)
        add a,a
        ld l,a
        ld h,0
        ld de,loops
        add hl,de
        inc (hl)
        ret nz
        inc hl
        inc (hl)
        ret
; wait until the picture asked for by flip is the one shown (line 39 takes it)
wait40: ld a,(late)
        ld c,a
        ld a,(frames)
        ld hl,flipped
        sub (hl)
        cp c
        jr c,wait40
        ret nz
        SELREG $66
        in a,(DAT)
        ld e,a
        SELREG $67
        in a,(DAT)
        or a
        ret nz
        ld a,e
        cp 40
        jr c,wait40
        ret

; ---------------------------------------------------------------- the chip
; 16 parameters all zero (option bytes among them)
params0:
        REG $53,0
        REG $50,0
        SELREG $51
        ld b,16
        xor a
.p:     out (DAT),a
        djnz .p
        ret
; A = colour: window 0's ink
setink: ld e,a
        REG $54,6
        SELREG $55
        ld a,e
        out (DAT),a
        ret
; HL -> x, y, width, height (words): a box in the ink
box:    REG $50,0
        SELREG $51
        ld bc,8*256+DAT
        otir
        REG $52,4
        ret
; the whole picture that is drawn on, in ink 0
clearpic:
        xor a
        call setink
        ld hl,fullbox
        jr box
fullbox: dw 0,0,512,192
; draw both pictures with the routine at HL (the engine draws on picture B; the CPU's window is B's banks)
both:   ld (.one+1),hl
        ld (.two+1),hl
        ld a,1
        call onpic
.one:   call 0
        xor a
        call onpic
.two:   jp 0
; A = picture: the engine draws there and the window shows its banks
onpic:  ld e,a
        SELREG $47
        ld a,e
        out (DAT),a
        add a,a
        add a,e
        add a,a
        add a,a
        add a,a                 ; x 24
        ld e,a
        SELREG $48
        ld a,e
        out (DAT),a
        ret
; show the picture just drawn (from line 39) and draw on the other
flip:   SELREG $66
        in a,(DAT)
        ld e,a
        SELREG $67
        in a,(DAT)
        or a
        jr nz,.late
        ld a,e
        cp 39
        ld a,0
        jr c,.mark
.late:  ld a,1                  ; written after line 39: the picture changes in the next frame
.mark:  ld (late),a
        ld a,(frames)
        ld (flipped),a
        ld a,(back)
        ld e,a
        SELREG $46
        ld a,e
        out (DAT),a
        xor 1
        ld (back),a
        ret
; A = video bank $E0-$E5 (of the window) into slot 6 or 7
map6:   ld e,a
        SELREG $16
        ld a,e
        out (DAT),a
        ret
map7:   ld e,a
        SELREG $17
        ld a,e
        out (DAT),a
        ret
; A = added bank into slot 3 ($6000)
map3:   ld e,a
        SELREG $13
        ld a,e
        out (DAT),a
        ret

; ---------------------------------------------------------------- the palette
black:  REG $42,0
        SELREG $43
        ld bc,3
        xor a
.b:     out (DAT),a
        djnz .b
        dec c
        jr nz,.b
        ret
clearpal:
        ld hl,PALBUF
        ld de,PALBUF+1
        ld bc,767
        ld (hl),0
        ldir
        ret
; HL -> runs of (first entry, count, colours), ended by count 0
loadpal:
.r:     ld e,(hl)
        inc hl
        ld a,(hl)
        inc hl
        or a
        ret z
        ld c,a
        ld d,0
        push hl
        ld l,e
        ld h,d
        add hl,hl
        add hl,de
        ld de,PALBUF
        add hl,de
        ex de,hl
        ld l,c
        ld h,0
        ld b,h
        add hl,hl
        add hl,bc
        ld b,h
        ld c,l
        pop hl
        ldir
        jr .r
buildfade:
        ld a,(level)
        ld e,a
        ld d,0
        ld hl,0
        ld bc,FTAB
.f:     ld a,l
        and $F0
        or h                    ; h < 16: (hl >> 4) is the nibbles of h and l
        rrca
        rrca
        rrca
        rrca
        ld (bc),a
        add hl,de
        inc c
        jr nz,.f
        ret
sendpal:
        ld hl,PALBUF
        xor a
        ld bc,768
; A = first entry, HL -> BC bytes: through the fade into the palette
send:   ld e,a
        SELREG $42
        ld a,e
        out (DAT),a
        SELREG $43
        ld d,FTAB/256
        srl b
        rr c
        srl b
        rr c
        ld b,c                  ; groups of 4 (1-192)
.s:     DUP 4
        ld e,(hl)
        inc hl
        ld a,(de)
        out (DAT),a
        EDUP
        djnz .s
        ret

; ---------------------------------------------------------------- small things
; HL src, DE dest: unpack (art.mjs pack)
unpack: ld a,(hl)
        inc hl
        or a
        ret z
        jp m,.match
        ld c,a
        ld b,0
        ldir
        jr unpack
.match: sub 125
        ld (.len+1),a
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        push hl
        ld h,d
        ld l,e
        or a
        sbc hl,bc
.len:   ld bc,0
        ldir
        pop hl
        jr unpack
rand:   ld hl,(seed)
        ld a,h
        rra
        ld a,l
        rra
        xor h
        ld h,a
        ld a,l
        rra
        ld a,h
        rra
        xor l
        ld l,a
        xor h
        ld h,a
        ld (seed),hl
        ret
; A * E unsigned -> HL (quarter squares). Uses A, BC.
mulu:   ld b,sqlo/256
        ld c,a
        add a,e
        ld l,a
        ld a,b
        adc a,0
        ld h,a
        ld a,c
        sub e
        jr nc,.p
        neg
.p:     ld c,a
        ld a,(bc)
        ld (.lo+1),a
        inc b
        inc b
        ld a,(bc)
        ld (.hi+1),a
        ld a,(hl)
.lo:    sub 0
        ld c,a
        inc h
        inc h
        ld a,(hl)
.hi:    sbc a,0
        ld h,a
        ld l,c
        ret
; (A * E) >> 7, both signed -> A. Keeps DE.
smul:   push de
        ld d,a
        xor e
        push af
        ld a,e
        or a
        jp p,.e
        neg
.e:     ld e,a
        ld a,d
        or a
        jp p,.a
        neg
.a:     call mulu
        add hl,hl
        pop bc
        ld a,h
        pop de
        bit 7,b
        ret z
        neg
        ret
; HL / C -> HL
udiv:   xor a
        ld b,16
.l:     add hl,hl
        rla
        jr c,.s
        cp c
        jr c,.n
.s:     sub c
        inc l
.n:     djnz .l
        ret
; write the 64 sprite records; shown from line 39
sprites:
        REG $60,0
        SELREG $61
        ld hl,SPRBUF
        ld bc,DAT
        otir
        otir
        REG $64,3
        ret
; a caption (cold bank already in slot 3): HL packed, A = palette base - 1; line 178 of the picture drawn on, 256 wide
caption:
        ld c,$E5
        ld de,$C000+18*256
; the same at DE in the video bank C
captionat:
        ld (.base+1),a
        push de
        push bc
        ld de,CBUF
        call unpack
        pop bc
        ld a,c
        call map6
        pop de
        ld hl,CBUF
        ld bc,12*256
.c:     ld a,(hl)
        or a
        jr z,.n
.base:  add a,0
        ld (de),a
.n:     inc hl
        inc de
        dec bc
        ld a,b
        or c
        jr nz,.c
        ret

; ================================================================ 1: the warp, and the chrome logo
init1:  REG $41,2
        call params0
        call .pic
        ld hl,pal1
        call loadpal
        ld b,NSTARS
        ld ix,STARS
.s:     push bc
        call newstar
        call rand
        ld a,l
        or 8
        ld (ix+2),a
        ld (ix+4),0
        ld (ix+8),0
        ld (ix+12),0
        ld (ix+16),0
        ld de,24
        add ix,de
        pop bc
        djnz .s
        ld a,1
        ld (back),a
        xor a
        jp onpic
.pic:   ld hl,.draw
        jp both
.draw:  call clearpic
        ld a,BANK_LOGO
        call map3
        ld a,$E2
        call map6
        ld a,$E3
        call map7
        ld hl,COLD_LOGO
        ld de,$C000
        call unpack
        ; classes to palette entries: lit faces get the diagonal they sweep in
        ld hl,$C000
.t:     ld a,(hl)
        or a
        jr z,.n
        cp 9
        jr c,.lit
        cp 24
        jr z,.edge
        add a,96-16
        ld (hl),a
        jr .n
.edge:  ld (hl),104
        jr .n
.lit:   dec a
        add a,a
        add a,a
        add a,a
        add a,a
        add a,128
        ld e,a
        ld a,h
        add a,l                 ; x + y (the line's 256s digit)
        rrca
        rrca
        rrca
        and 15
        or e
        ld (hl),a
.n:     inc hl
        ld a,h
        or a
        jr nz,.t
        ld a,BANK_cap1
        call map3
        ld hl,COLD_cap1
        ld a,28
        call caption
        ld a,BANK_cap0
        call map3
        ld hl,COLD_cap0
        ld a,24
        ld c,$E0
        ld de,$C000+4*256
        jp captionat
newstar:
        call rand
        ld (ix+0),l
        ld (ix+1),h
        call rand
        ld a,l
        or $C0
        ld (ix+2),a
        ret

frame1: call flip
        ; the exit keys, shown for the first six seconds
        ld hl,(ptime)
        ld de,360
        or a
        sbc hl,de
        jr nz,.hint
        ld hl,PALBUF+25*3
        ld b,12
.blank: ld (hl),0
        inc hl
        djnz .blank
        ld hl,PALBUF+25*3
        ld a,25
        ld bc,12
        call send
.hint:
        ; the chrome: 8 light levels x 16 phases, the sweep moving
        ld a,(ptime)
        rra
        and 15
        ld (phase),a
        ld ix,chrome
        ld de,PALBUF+128*3
        ld b,8
.l:     push bc
        ld a,(phase)
        neg
        and 15
        ld c,a                  ; the sweep's index for d = 0
        ld b,16
.d:     push bc
        ld a,c
        add a,a
        add a,c
        ld l,a
        ld h,0
        ld bc,sweep
        add hl,bc
        ld a,(ix+0)
        add a,(hl)
        jr nc,.r
        ld a,255
.r:     ld (de),a
        inc hl
        inc de
        ld a,(ix+1)
        add a,(hl)
        jr nc,.g
        ld a,255
.g:     ld (de),a
        inc hl
        inc de
        ld a,(ix+2)
        add a,(hl)
        jr nc,.b
        ld a,255
.b:     ld (de),a
        inc de
        pop bc
        ld a,c
        inc a
        and 15
        ld c,a
        djnz .d
        ld bc,3
        add ix,bc
        pop bc
        djnz .l
        ld hl,PALBUF+128*3
        ld a,128
        ld bc,384
        call send
        ; the speed: cruise, then warp
        ld hl,(ptime)
        ld de,600
        or a
        sbc hl,de
        ld a,2
        jr c,.sp
        ld a,h
        or a
        ld a,6
        jr nz,.sp
        ld a,l
        rrca
        rrca
        rrca
        rrca
        and 7
        add a,2
        cp 7
        jr c,.sp
        ld a,6
.sp:    ld (speed),a
        call wait40
        ld a,(back)
        call onpic
        ; which mark: this picture's, the older of its two, so every star leaves a short trail
        ld a,(ptime)
        rra
        and 1
        ld e,a
        ld a,(back)
        add a,a
        add a,e
        add a,a
        add a,a
        add a,4                 ; the mark: +0 bank, +1 high, +2 wide, +3 low
        ld (.old+2),a
        ld (.w0+2),a
        ld (.h0+2),a
        inc a
        ld (.old3+2),a
        ld (.w1+2),a
        inc a
        ld (.old4+2),a
        ld (.w2+2),a
        inc a
        ld (.old2+2),a
        ld (.w3+2),a
        ld ix,STARS
        ld b,NSTARS
.s:     push bc
.old:   ld a,(ix+4)
        or a
        jr z,.gone
        call map6
.old2:  ld l,(ix+7)
.old3:  ld h,(ix+5)
        ld (hl),0
.old4:  ld a,(ix+6)
        or a
        jr z,.gone1
        inc l
        ld (hl),0
        dec l
.gone1: ld a,h                  ; the second line of a near star
        and 31
        cp 31
        jr z,.gone
        inc h
        ld a,(hl)
        cp 9
        jr nc,.gone             ; the logo's: leave it
        ld (hl),0
.gone:  ld a,(speed)
        ld c,a
        ld a,(ix+2)
        sub c
        jr c,.again
        cp 6
        jr c,.again
        ld (ix+2),a
        jr .proj
.again: call newstar
.proj:  ld l,(ix+2)
        ld h,starpersp/256
        ld e,(hl)
        ld a,(ix+0)
        or a
        jp p,.x
        neg
.x:     call mulu
        ld a,h
        cp $20
        jp nc,.off
        add hl,hl
        add hl,hl
        ld a,h
        bit 7,(ix+0)
        jr z,.xp
        neg
.xp:    add a,128
        ld (.col+1),a
        ld l,(ix+2)
        ld h,starpersp/256
        ld e,(hl)
        ld a,(ix+1)
        or a
        jp p,.y
        neg
.y:     call mulu
        ld a,h
        cp $16
        jp nc,.off
        add hl,hl
        add hl,hl
        ld a,h
        bit 7,(ix+1)
        jr z,.yp
        neg
.yp:    add a,88
        ld c,a                  ; screen line
        rlca
        rlca
        rlca
        and 7
        or $E0
        ld d,a
        call map6
        ld a,c
        and 31
        or $C0
        ld h,a
.col:   ld l,0
        ld a,(hl)
        or a
        jr nz,.hidden           ; the logo is in front
        ld a,(ix+2)
        cpl
        rlca
        rlca
        rlca
        and 7
        inc a
        ld (hl),a
        ld e,0
        ld c,a
        ld a,(ix+2)
        cp 150
        jr nc,.one
        ld a,l
        cp 255
        jr z,.one
        inc l
        ld a,(hl)
        or a
        jr nz,.two
        ld (hl),c
        ld e,1
.two:   dec l
.one:
.w0:    ld (ix+4),d
.w1:    ld (ix+5),h
.w2:    ld (ix+6),e
.w3:    ld (ix+7),l
.near:  ld a,(ix+2)
        cp 80
        jr nc,.next
        ld a,h
        and 31
        cp 31
        jr z,.next
        inc h
        ld a,(hl)
        or a
        jr nz,.next
        ld (hl),c
        jr .next
.off:   call newstar
.hidden:
.h0:    ld (ix+4),0
.next:  ld de,24
        add ix,de
        pop bc
        dec b
        jp nz,.s
        ret

; ================================================================ 2: copper bars, sine scroller, reflection, a snake of balls
init2:  REG $41,2
        call params0
        ld hl,.pic
        call both
        ld hl,pal2
        call loadpal
        ld hl,scrolltext
        ld (sptr),hl
        xor a
        ld (scol),a
        ld (phase),a
        ld a,1
        ld (back),a
        jp copper
; every line its own palette entry: (line + 128), so that the palette paints the sky
.pic:   ld hl,linebox
        ld de,boxp
        ld bc,8
        ldir
        ld b,192
        ld c,0
.l:     push bc
        ld a,c
        add a,128
        call setink
        ld a,c
        ld (boxp+2),a
        ld hl,boxp
        call box
        pop bc
        inc c
        djnz .l
        ld a,BANK_cap2
        call map3
        ld hl,COLD_cap2
        ld a,124
        jp caption
linebox: dw 0,0,256,1

frame2: call flip
        call copper
        ld hl,COPPER
        ld a,128
        ld bc,576
        call send
        call scrollon
        ; the wave for this frame
        ld a,(phase)
        add a,3
        ld (phase),a
        ld l,a
        ld h,ysin/256
        ld de,YBUF
        ld bc,256
        ldir
        ld a,(phase)
        ld l,a
        ld h,yref/256
        ld de,YRBUF
        ld bc,256
        ldir
        call wait40
        ld a,(back)
        call onpic
        ld a,$E2
        call map6
        ld a,$E3
        call map7
        call scrollmain
        ld a,$E4
        call map7
        jp scrollrefl

scrollon:
        ld hl,(sptr)
        ld a,(scol)
        add a,2
        ld c,a
        ld e,(hl)
        ld d,0
        push hl
        ld hl,widths
        add hl,de
        ld b,(hl)
        pop hl
        ld a,c
        cp b
        jr c,.same
        sub b
        ld c,a
        inc hl
        ld a,(hl)
        cp 255
        jr nz,.set
        ld hl,scrolltext
.set:   ld (sptr),hl
.same:  ld a,c
        ld (scol),a
        ret

        MACRO SCROLLPASS table
        ld ix,(sptr)
        ld a,(scol)
        ld c,a
        ld l,0                  ; x
.glyph: ld a,(ix+0)
        cp 255
        jr nz,.have
        ld ix,scrolltext
        ld a,(ix+0)
.have:  add a,8
        ld e,a
        SELREG $13
        ld a,e
        out (DAT),a
        ld a,c
        add a,a
        add a,table
        ld e,a
        ld d,$60
        ld a,(de)
        ld (.call+1),a
        inc e
        ld a,(de)
        ld (.call+2),a
.call:  call 0                  ; draws the glyph's columns from here; back at its end, or at the screen's
        ld a,l
        or a
        ret z
        inc ix
        ld c,0
        jp .glyph
        ENDM

scrollmain: SCROLLPASS 0
scrollrefl: SCROLLPASS $40

; the sky: the gradient, five bars added where they are now, and light on the water
copper: ld hl,copbase
        ld de,COPPER
        ld bc,576
        ldir
        ld a,(ptime)
        ld c,a                  ; time
        ld ix,bars
        ld b,5
        ld e,0                  ; this bar's place in the cycle
.bar:   push bc
        push de
        ld a,c
        add a,c
        add a,e
        ld l,a
        ld h,barpath/256
        ld l,(hl)
        ld h,0
        ld d,h
        ld e,l
        add hl,hl
        add hl,de
        ld de,COPPER
        add hl,de
        ex de,hl
        push ix
        pop hl
        ld b,48
.add:   ld a,(de)
        add a,(hl)
        jr nc,.ok
        ld a,255
.ok:    ld (de),a
        inc hl
        inc de
        djnz .add
        ld de,48
        add ix,de
        pop de
        pop bc
        ld a,e
        add a,23
        ld e,a
        djnz .bar
        ; water glints: lines 132-175
        ld hl,COPPER+132*3
        ld e,0
        ld b,44
.w:     push bc
        ld a,e
        add a,e
        add a,e
        ld c,a
        ld a,(ptime)
        add a,a
        add a,a
        sub c
        sub c
        sub c
        ld c,a
        push hl
        ld l,a
        ld h,sine/256
        ld a,(hl)
        pop hl
        bit 7,a
        jr nz,.dark
        cp 90
        jr c,.dark
        ld a,(hl)
        add a,14
        ld (hl),a
        inc hl
        ld a,(hl)
        add a,34
        ld (hl),a
        inc hl
        ld a,(hl)
        add a,52
        jr nc,.w3
        ld a,255
.w3:    ld (hl),a
        inc hl
        jr .wn
.dark:  inc hl
        inc hl
        inc hl
.wn:    inc e
        pop bc
        djnz .w
        ret

; ================================================================ the bouncing ball: 25 sprites of ball, 25 of shadow, a grid behind
; Positions are 8.8. The spin is the palette: 14 light levels of 16 phases, the checker turned by rotating each level.
BALLFLOOR equ 90                 ; the ball's top when it is on the floor
BALLLEFT  equ 3
BALLRIGHT equ 170
GRAVITY equ 19
BOUNCE  equ 19*48
ACROSS  equ 320
ROLL    equ 160
initb:  REG $41,2
        call params0
        xor a
        call onpic
        ld a,$E0
        ld hl,COLD_GRID0
        ld e,BANK_GRID0
        call gridthird
        ld a,$E2
        ld hl,COLD_GRID1
        ld e,BANK_GRID1
        call gridthird
        ld a,$E4
        ld hl,COLD_GRID2
        ld e,BANK_GRID2
        call gridthird
        ld a,BANK_cap6
        call map3
        ld hl,COLD_cap6
        ld a,28
        call caption
        ld hl,40*256
        ld (ballx),hl
        ld hl,8*256
        ld (bally),hl
        ld hl,ACROSS
        ld (ballvx),hl
        ld hl,0
        ld (ballvy),hl
        ld (spin),hl
        ld hl,palb
        jp loadpal
; A = the first of two video banks, E = the cold bank, HL = 64 lines packed
gridthird:
        push hl
        push de
        ld c,a
        call map6
        ld a,c
        inc a
        call map7
        pop de
        ld a,e
        call map3
        pop hl
        ld de,$C000
        jp unpack

frameb: ; gravity
        ld hl,(ballvy)
        ld de,GRAVITY
        add hl,de
        ld (ballvy),hl
        ld de,(bally)
        add hl,de
        ld a,h
        cp BALLFLOOR
        jr c,.air
        ld hl,-BOUNCE
        ld (ballvy),hl
        ld a,THUMPS
        ld (thumpn),a
        ld hl,BALLFLOOR*256
.air:   ld (bally),hl
        ; across, and back from the walls
        ld hl,(ballx)
        ld de,(ballvx)
        add hl,de
        ld (ballx),hl
        ld a,h
        bit 7,d
        jr nz,.leftward
        cp BALLRIGHT
        jr c,.across
        ld hl,-ACROSS
        ld (ballvx),hl
        jr .across
.leftward:
        cp BALLLEFT
        jr nc,.across
        ld hl,ACROSS
        ld (ballvx),hl
.across:
        ; it rolls the way it goes
        ld de,-ROLL
        ld a,(ballvx+1)
        rla
        jr nc,.turn
        ld de,ROLL
.turn:  ld hl,(spin)
        add hl,de
        ld (spin),hl
        ; 14 levels x 16 entries, each 48 bytes from where the turn starts in its strip
        ld a,BANK_BOINGPAL
        call map3
        ld a,(spin+1)
        and 15
        ld e,a
        add a,a
        add a,e
        ld e,a
        ld d,0
        ld hl,COLD_BOINGPAL
        add hl,de
        ld a,32
.pal:   push af
        push hl
        ld bc,48
        call send
        pop hl
        ld de,96
        add hl,de
        pop af
        add a,16
        jr nz,.pal
        ; the records: ball first (on top), shadow 22 right and 6 down, on even places so that its dots stay put
        ld a,(ballx+1)
        ld c,a
        ld a,(bally+1)
        ld b,a
        ld ix,SPRBUF
        ld hl,ballshapes
        call grid5
        ld a,c
        add a,22
        and $FE
        ld c,a
        ld a,b
        add a,6
        and $FE
        ld b,a
        ld hl,shadowshapes
        call grid5
        jp sprites
; 5 x 5 sprites from x = C, y = B, shape numbers at HL
grid5:  ld e,0                  ; row offset
.row:   ld d,0                  ; column offset
.col:   ld a,c
        add a,d
        ld (ix+0),a
        ld a,0
        adc a,a
        ld (ix+1),a
        ld a,b
        add a,e
        ld (ix+2),a
        ld (ix+3),0
        ld a,(hl)
        inc hl
        ld (ix+4),a
        ld (ix+5),1
        push de
        ld de,8
        add ix,de
        pop de
        ld a,d
        add a,16
        ld d,a
        cp 80
        jr c,.col
        ld a,e
        add a,16
        ld e,a
        cp 80
        jr c,.row
        ret

; ================================================================ 3: vector balls over a moving checker floor
init3:  REG $41,2
        call params0
        xor a
        call onpic
        call clearpic
        ; the sky: 24 bands of 4 lines
        ld hl,bandbox
        ld de,boxp
        ld bc,8
        ldir
        ld b,24
        ld c,1
.sky:   push bc
        ld a,c
        call setink
        ld hl,boxp
        call box
        ld a,(boxp+2)
        add a,4
        ld (boxp+2),a
        pop bc
        inc c
        djnz .sky
        ; the floor: lines 96-175, each pixel's palette entry says depth and which square across
        ld ix,floorrows
        ld c,96
.row:   ld a,c
        rlca
        rlca
        rlca
        and 7
        or $E0
        call map6
        ld a,c
        and 31
        or $C0
        ld h,a
        ld l,0
        exx
        ld e,(ix+0)
        ld d,(ix+1)             ; step
        ld l,(ix+2)
        ld h,(ix+3)             ; position
        ld a,(ix+5)
        add a,(ix+4)
        ld c,a                  ; base + phase
        exx
.px:    exx
        add hl,de
        ld a,h
        and 1
        add a,a
        add a,a
        add a,a
        add a,a
        add a,c
        exx
        ld (hl),a
        inc l
        jr nz,.px
        ld de,6
        add ix,de
        inc c
        ld a,c
        cp 176
        jr c,.row
        ld a,BANK_cap3
        call map3
        ld hl,COLD_cap3
        ld a,28
        call caption
        ld hl,pal3
        call loadpal
        xor a
        ld (shape),a
        ld (morph),a
        ld a,BANK_POINTS
        call map3
        ld hl,COLD_POINTS
        ld de,CUR
        ld b,108
.p:     xor a
        ld (de),a
        inc de
        ld a,(hl)
        ld (de),a
        inc de
        inc hl
        djnz .p
        ret
bandbox: dw 0,0,256,4

frame3: call sprites            ; worked out in the last frame
        call floorpal
        ld hl,PALBUF+64*3
        ld a,64
        ld bc,576
        call send
        ; a new figure every 6 seconds, reached in 64 frames
        ld a,(morph)
        or a
        jr z,.still
        dec a
        ld (morph),a
        ld ix,CUR
        ld iy,DELTA
        ld b,108
.m:     ld a,(ix+0)
        add a,(iy+0)
        ld (ix+0),a
        ld a,(ix+1)
        adc a,(iy+1)
        ld (ix+1),a
        inc ix
        inc ix
        inc iy
        inc iy
        djnz .m
        jr .turn
.still: ld hl,(ptime)
        ld de,330
.mod:   or a
        sbc hl,de
        jr z,.new
        jr nc,.mod
        jr .turn
.new:   call newfigure
.turn:  ld a,(ptime)
        add a,a
        ld (angle),a
        ld l,a
        ld h,sine/256
        ld a,(hl)
        ld (sina),a
        ld a,(angle)
        add a,64
        ld l,a
        ld a,(hl)
        ld (cosa),a
        ld a,(ptime)
        ld l,a
        ld a,(hl)               ; pitch swings
        sra a
        sra a
        sra a
        sra a
        add a,44
        ld (angle),a
        ld l,a
        ld a,(hl)
        ld (sinb),a
        ld a,(angle)
        add a,64
        ld l,a
        ld a,(hl)
        ld (cosb),a
        ; the centre sways
        ld a,(ptime)
        ld l,a
        ld a,(hl)
        sra a
        sra a
        add a,128
        ld (centre),a
        ld hl,BHEAD
        ld de,BHEAD+1
        ld bc,63
        ld (hl),255
        ldir
        ld ix,CUR
        ld iy,BALLXY
        ld c,0
.pt:    push bc
        ld a,(ix+1)             ; x
        ld d,a
        ld a,(ix+5)             ; z
        ld c,a
        ld a,(cosa)
        ld e,a
        ld a,d
        push bc
        call smul
        pop bc
        ld b,a
        ld a,(sina)
        ld e,a
        ld a,c
        push bc
        call smul
        pop bc
        neg
        add a,b
        ld (rx),a
        ld a,(sina)
        ld e,a
        ld a,d
        push bc
        call smul
        pop bc
        ld b,a
        ld a,(cosa)
        ld e,a
        ld a,c
        push bc
        call smul
        pop bc
        add a,b
        ld c,a                  ; z turned once
        ld a,(ix+3)             ; y
        ld d,a
        ld a,(cosb)
        ld e,a
        ld a,d
        push bc
        call smul
        pop bc
        ld b,a
        ld a,(sinb)
        ld e,a
        ld a,c
        push bc
        call smul
        pop bc
        neg
        add a,b
        ld (ry),a
        ld a,(sinb)
        ld e,a
        ld a,d
        push bc
        call smul
        pop bc
        ld b,a
        ld a,(cosb)
        ld e,a
        ld a,c
        push bc
        call smul
        pop bc
        add a,b
        ld (iy+3),a             ; depth
        ld l,a
        ld h,persp/256
        ld e,(hl)
        ld a,(rx)
        call project
        ld a,(centre)
        sub 8
        ld c,a
        ld b,0
        add hl,bc
        ld (iy+0),l
        ld (iy+1),h
        ld a,(ry)
        call project
        ld bc,80
        add hl,bc
        ld (iy+2),l
        ; into its depth bucket (0 is nearest)
        ld a,(iy+3)
        add a,128
        rrca
        rrca
        and 63
        ld e,a
        ld d,0
        ld hl,BHEAD
        add hl,de
        pop bc
        push bc
        ld a,(hl)
        ld (hl),c
        ld e,c
        ld hl,BNEXT
        add hl,de
        ld (hl),a
        pop bc
        ld de,6
        add ix,de
        ld de,4
        add iy,de
        inc c
        ld a,c
        cp 36
        jp c,.pt
        ; records, nearest first: the lowest sprite is on top
        ld ix,SPRBUF
        ld hl,BHEAD
        ld b,64
.bk:    ld a,(hl)
.chain: cp 255
        jr z,.empty
        ld c,a
        push hl
        add a,a
        add a,a
        ld e,a
        ld d,0
        ld hl,BALLXY
        add hl,de
        ld a,(hl)
        ld (ix+0),a
        inc hl
        ld a,(hl)
        ld (ix+1),a
        inc hl
        ld a,(hl)
        ld (ix+2),a
        ld (ix+3),0
        cp 200                  ; above the top: a small negative height
        jr c,.low
        ld (ix+3),255
.low:   inc hl
        ld l,(hl)
        ld h,sizes/256
        ld a,c
        and 1
        add a,a
        add a,a
        add a,a
        add a,(hl)
        ld (ix+4),a
        ld (ix+5),1
        ld de,8
        add ix,de
        ld e,c
        ld d,0
        ld hl,BNEXT
        add hl,de
        ld a,(hl)
        pop hl
        jr .chain
.empty: inc hl
        djnz .bk
        ret
; A = a turned coordinate, E = scale in 64ths -> HL = their product / 64, signed
project:
        ld d,a
        or a
        jp p,.a
        neg
.a:     call mulu
        add hl,hl
        add hl,hl
        ld l,h
        ld h,0
        bit 7,d
        ret z
        xor a
        sub l
        ld l,a
        sbc a,a
        ld h,a
        ret
newfigure:
        ld a,BANK_POINTS
        call map3
        ld a,(shape)
        inc a
        and 3
        ld (shape),a
        add a,a
        add a,a
        add a,a
        add a,a
        ld l,a
        ld h,0
        ld e,l
        ld d,h
        add hl,hl               ; 32 a
        ld b,h
        ld c,l
        add hl,hl               ; 64 a
        add hl,bc               ; 96 a
        ld b,d
        ld c,e                  ; 16 a
        add hl,bc
        srl b
        rr c
        srl b
        rr c                    ; 4 a
        or a
        sbc hl,bc               ; x 108
        ld de,COLD_POINTS
        add hl,de
        ex de,hl                ; de -> the target
        ld ix,CUR
        ld iy,DELTA
        ld b,108
.d:     push bc
        ld a,(de)
        ld h,a
        ld l,0
        ld c,(ix+0)
        ld b,(ix+1)
        ; (target - current) / 64, keeping the sign
        ld a,h
        add a,128
        ld h,a
        ld a,b
        add a,128
        ld b,a
        or a
        sbc hl,bc
        ld a,0
        sbc a,a                 ; $FF if negative
        ld b,6
.sh:    sra a
        rr h
        rr l
        djnz .sh
        ld (iy+0),l
        ld (iy+1),h
        inc ix
        inc ix
        inc iy
        inc iy
        inc de
        pop bc
        djnz .d
        ld a,64
        ld (morph),a
        ret
; the floor comes towards you: 6 distance bands x 2 sides x 16 phases
floorpal:
        ld a,(ptime)
        and 15
        ld c,a
        ld de,PALBUF+64*3
        ld ix,floorcols
        ld b,6
.band:  push bc
        ld b,0                  ; side and phase: 0-31
.e:     ld a,b
        and 15
        add a,c
        and 8
        ld l,a
        ld a,b
        and 16
        rrca
        xor l                   ; 0 or 8: which of the two
        push ix
        pop hl
        jr z,.one
        inc hl
        inc hl
        inc hl
.one:   ld a,(hl)
        ld (de),a
        inc hl
        inc de
        ld a,(hl)
        ld (de),a
        inc hl
        inc de
        ld a,(hl)
        ld (de),a
        inc de
        inc b
        ld a,b
        cp 32
        jr c,.e
        push de
        ld de,6
        add ix,de
        pop de
        pop bc
        djnz .band
        ret

; ================================================================ 4: a solid icosahedron, 512 across, filled by the engine
init4:  REG $41,4
        call params0
        ld hl,.pic
        call both
        ld hl,pal4
        call loadpal
        ld hl,FACECOL
        ld de,FACECOL+1
        ld bc,119
        ld (hl),0
        ldir
        xor a
        call cap4
        ld a,1
        call cap4
        ld a,1
        ld (back),a
        ret
.pic:   call clearpic
        ld hl,fullback
        jp backdrop
fullback: dw 0,0,512,8
partback: dw 80,0,352,8
; 22 bands of 8 lines, inks 1-22
backdrop:
        ld de,boxp
        ld bc,8
        ldir
        ld b,22
        ld c,1
.b:     push bc
        ld a,c
        call setink
        ld hl,boxp
        call box
        ld a,(boxp+2)
        add a,8
        ld (boxp+2),a
        pop bc
        inc c
        djnz .b
        ret
; the caption into the picture drawn on: its bank 11 is the window's first when $48 is 11 higher
cap4:   ld e,a                  ; picture
        add a,a
        add a,e
        add a,a
        add a,a
        add a,a
        add a,11
        ld e,a
        SELREG $48
        ld a,e
        out (DAT),a
        ld a,$E0
        call map6
        ld a,BANK_cap4
        call map3
        ld hl,COLD_cap4
        ld de,$C000+2*512
        call unpack
        ld hl,$C000+2*512
        ld bc,12*512
.c:     ld a,(hl)
        or a
        jr z,.n
        add a,28
        ld (hl),a
.n:     inc hl
        dec bc
        ld a,b
        or c
        jr nz,.c
        ret

frame4:
.lock:  ld hl,(frames)          ; a picture is shown for two frames, never one: an even 30 a second
        ld de,(shownat)
        or a
        sbc hl,de
        ld a,h
        or a
        jr nz,.go
        ld a,l
        cp 2
        jr nc,.go
        halt
        jr .lock
.go:    ld hl,(frames)
        ld (shownat),hl
        ; the faces' colours go with the picture they were drawn in
        ld a,(back)
        call facecols
        ld a,64
        ld bc,60
        call send
        call flip
        call sparks
        call sprites
        ; turn the corners and the faces
        ld a,(ptime)
        ld l,a
        srl a
        add a,l
        ld (turns),a            ; 1.5 a picture
        ld l,a
        ld h,sine/256
        ld a,(hl)
        ld (sina),a
        ld a,l
        add a,64
        ld l,a
        ld a,(hl)
        ld (cosa),a
        ld a,(ptime)
        add a,a
        ld l,a
        ld a,(turns)
        srl a
        add a,l
        ld l,a
        ld a,(hl)
        ld (sinb),a
        ld a,l
        add a,64
        ld l,a
        ld a,(hl)
        ld (cosb),a
        call wait40
        ld a,(back)
        ld e,a
        SELREG $47
        ld a,e
        out (DAT),a
        ld hl,partback
        ld de,boxp
        ld bc,8
        ldir
        xor a
        ld (bandn),a
        ld ix,icov
        ld iy,VERTS
        ld b,12
.v:     push bc
        call band
        call turn
        ld a,(rx)
        ld l,a
        rla
        sbc a,a
        ld h,a
        add hl,hl
        ld de,256
        add hl,de
        ld (iy+0),l
        ld (iy+1),h
        ld a,(ry)
        add a,88
        ld (iy+2),a
        ld de,4
        add iy,de
        ld de,3
        add ix,de
        pop bc
        djnz .v
        ld a,(back)
        call facecols
        ld (colptr),hl
        ld ix,icon
        xor a
.f:     ld (face),a
        call band
        call turn
        call shade
        ld a,(face)
        ld l,a
        ld h,0
        ld de,vis
        add hl,de
        ld a,(rz)
        and 128                 ; towards us
        ld (hl),a
        ld de,3
        add ix,de
        ld a,(face)
        inc a
        cp 20
        jr c,.f
.rest:  call band
        ld a,(bandn)
        cp 22
        jr c,.rest
        ; box height 1 from now on
        REG $50,6
        SELREG $51
        ld a,1
        out (DAT),a
        xor a
        out (DAT),a
        ld iy,icof
        xor a
.t:     ld (face),a
        ld l,a
        ld h,0
        ld de,vis
        add hl,de
        ld a,(hl)
        or a
        jr z,.hid
        ld a,(face)
        add a,64
        call setink
        call triangle
.hid:   ld de,3
        add iy,de
        ld a,(face)
        inc a
        cp 20
        jr c,.t
        ret
; the next of the 22 bands of the background, if any is left
band:   ld a,(bandn)
        cp 22
        ret nc
        inc a
        ld (bandn),a
        call setink
        ld hl,boxp
        call box
        ld a,(boxp+2)
        add a,8
        ld (boxp+2),a
        ret
; HL = the colours kept for picture A
facecols:
        ld hl,FACECOL
        or a
        ret z
        ld hl,FACECOL+60
        ret
; turn the signed triple at IX -> rx, ry, rz
turn:   ld a,(cosa)
        ld e,a
        ld a,(ix+0)
        call smul
        ld d,a
        ld a,(sina)
        ld e,a
        ld a,(ix+2)
        call smul
        neg
        add a,d
        ld (rx),a
        ld a,(sina)
        ld e,a
        ld a,(ix+0)
        call smul
        ld d,a
        ld a,(cosa)
        ld e,a
        ld a,(ix+2)
        call smul
        add a,d
        ld c,a
        ld (tz),a
        ld a,(cosb)
        ld e,a
        ld a,(ix+1)
        call smul
        ld d,a
        ld a,(sinb)
        ld e,a
        ld a,(tz)
        call smul
        neg
        add a,d
        ld (ry),a
        ld a,(sinb)
        ld e,a
        ld a,(ix+1)
        call smul
        ld d,a
        ld a,(cosb)
        ld e,a
        ld a,(tz)
        call smul
        add a,d
        ld (rz),a
        ret
; the face's colour: a cyan light from the upper left and a red one from the lower right, added
shade:  ld a,(rx)
        ld e,-80
        call smul
        ld d,a
        ld a,(ry)
        ld e,-75
        call smul
        add a,d
        ld d,a
        ld a,(rz)
        ld e,-65
        call smul
        add a,d
        call level64
        ld de,light1
        add hl,de
        push hl
        ld a,(rx)
        ld e,105
        call smul
        ld d,a
        ld a,(ry)
        ld e,50
        call smul
        add a,d
        ld d,a
        ld a,(rz)
        ld e,-45
        call smul
        add a,d
        call level64
        ld de,light2
        add hl,de
        push hl
        ld a,(face)
        ld c,a
        add a,a
        add a,c
        ld c,a
        ld b,0
        ld hl,(colptr)
        add hl,bc
        ld (lit),hl
        pop de                  ; the red light's colour
        pop hl                  ; the cyan one's
        ld b,3
.c:     ld a,(de)
        add a,(hl)
        jr nc,.k
        ld a,255
.k:     inc hl
        inc de
        push hl
        ld hl,(lit)
        ld (hl),a
        inc hl
        ld (lit),hl
        pop hl
        djnz .c
        ret
; signed light A -> HL = 3 x (0-63)
level64:
        or a
        jp p,.p
        xor a
.p:     add a,2
        cp 128
        jr c,.q
        ld a,127
.q:     srl a
        ld l,a
        ld h,0
        ld e,l
        ld d,h
        add hl,hl
        add hl,de
        ret

; the face at IY (three corner numbers): spans by the engine
; HL' -> the table at the first line, IXH the line, IXL how many: a box a line, from one side to the other
        MACRO SPANS swapped
.l:     exx
        IF swapped
        inc hl
        inc hl
        ENDIF
        ld a,(hl)
        inc hl
        add a,a
        ld a,(hl)
        inc hl
        adc a,a
        ld e,a                  ; de = the left x
        ld a,0
        adc a,a
        ld d,a
        IF swapped
        dec hl
        dec hl
        dec hl
        dec hl
        ENDIF
        ld a,(hl)
        inc hl
        add a,a
        ld a,(hl)
        inc hl
        adc a,a
        ld c,a
        ld a,0
        adc a,a
        ld b,a                  ; bc = the right x
        IF swapped
        inc hl
        inc hl
        ENDIF
        ld a,c
        sub e
        ld c,a
        ld a,b
        sbc a,d
        ld b,a
        inc bc                  ; width
        ld a,$50
        out (SEL),a
        xor a
        out (DAT),a
        ld a,$51
        out (SEL),a
        ld a,e
        out (DAT),a
        ld a,d
        out (DAT),a
        ld a,ixh
        out (DAT),a
        xor a
        out (DAT),a
        ld a,c
        out (DAT),a
        ld a,b
        out (DAT),a
        ld a,$52
        out (SEL),a
        ld a,4
        out (DAT),a
        exx
        inc ixh
        dec ixl
        jp nz,.l
        ENDM

triangle:
        ld a,(iy+0)
        ld de,va
        call corner
        ld a,(iy+1)
        ld de,vb
        call corner
        ld a,(iy+2)
        ld de,vc
        call corner
        ; sort by y
        ld hl,va+2
        ld de,vb+2
        call order
        ld hl,vb+2
        ld de,vc+2
        call order
        ld hl,va+2
        ld de,vb+2
        call order
        ld a,(vc+2)
        ld hl,va+2
        cp (hl)
        ret z
        ; the long side into the first two bytes of each line, the short ones into the other two
        ld hl,va
        ld de,vc
        ld bc,EDGES
        call edge
        ld hl,va
        ld de,vb
        ld bc,EDGES+2
        call edge
        ld hl,vb
        ld de,vc
        ld bc,EDGES+2
        call edge
        ; which is on the left: compare them at the middle corner's line
        ld a,(vb+2)
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        ld de,EDGES+1
        add hl,de
        ld a,(hl)               ; long, high byte
        inc hl
        inc hl
        cp (hl)                 ; short, high byte
        ld a,0
        jr c,.sided             ; long is left of short
        inc a
.sided: ld (bside),a
        ld a,(va+2)
        ld ixh,a                ; line
        ld c,a
        ld a,(vc+2)
        sub c
        ld ixl,a                ; lines
        ld l,c
        ld h,0
        add hl,hl
        add hl,hl
        ld de,EDGES
        add hl,de
        push hl
        exx
        pop hl
        exx
        ld a,(bside)
        or a
        jr nz,.right
        SPANS 0
        ret
.right: SPANS 1
        ret
corner: add a,a
        add a,a
        ld l,a
        ld h,0
        ld bc,VERTS
        add hl,bc
        ld bc,3
        ldir
        ret
; HL -> y of one, DE -> y of the other (each after its x): swap the two if the first is below
order:  ld a,(de)
        cp (hl)
        ret nc
        dec hl
        dec hl
        dec de
        dec de
        ld b,3
.s:     ld a,(de)
        ld c,(hl)
        ld (hl),a
        ld a,c
        ld (de),a
        inc hl
        inc de
        djnz .s
        ret
; a side from the corner at HL to the one at DE (below), x in 10.6, into the table at BC
edge:   push bc
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        ld (ey),a
        ex de,hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld a,(hl)
        ld hl,ey
        sub (hl)
        jr z,.none
        ld (eh),a
        ex de,hl
        or a
        sbc hl,bc               ; dx
        ld a,h
        ld (esign),a
        bit 7,h
        jr z,.pos
        xor a
        sub l
        ld l,a
        sbc a,a
        sub h
        ld h,a
.pos:   add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        push bc
        ld a,(eh)
        ld c,a
        call udiv
        pop bc
        ld a,(esign)
        rla
        jr nc,.s
        xor a
        sub l
        ld l,a
        sbc a,a
        sub h
        ld h,a
.s:     ex de,hl                ; de = step
        ld h,b
        ld l,c
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl               ; x0 in 9.7
        ld bc,64
        add hl,bc
        ld b,h
        ld c,l                  ; bc = x
        ld a,(ey)
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        ex (sp),hl              ; hl = table, stack: 4 y0
        ex de,hl                ; de = table, hl = step
        ex (sp),hl              ; hl = 2 y0, stack: step
        add hl,de
        pop de                  ; de = step
        ld a,(eh)
.l:     ld (hl),c
        inc hl
        ld (hl),b
        inc hl
        inc hl
        inc hl
        ex de,hl
        push hl
        add hl,bc
        ld b,h
        ld c,l
        pop hl
        ex de,hl
        dec a
        jr nz,.l
        ld (hl),c               ; and the last point, for the bottom line
        inc hl
        ld (hl),b
        ret
.none:  pop bc
        ret

; 16 sparks on a tilted ring; those behind the solid are not shown
sparks: ld ix,SPRBUF
        ld b,16
        ld a,(ptime)
        add a,a
        add a,a
        ld c,a
.n:     push bc
        ld l,c
        ld h,sine/256
        ld a,(hl)
        ld (tz),a               ; sin: depth
        ld a,c
        add a,64
        ld l,a
        ld a,(hl)
        ld e,108
        call smul
        ld (rx),a
        ld (ix+5),1
        ld a,(tz)
        or a
        jp m,.front
        ld a,(rx)
        or a
        jp p,.abs
        neg
.abs:   cp 88
        jr nc,.front
        ld (ix+5),0
.front: ld a,(rx)
        ld l,a
        rla
        sbc a,a
        ld h,a
        add hl,hl
        ld de,248
        add hl,de
        ld (ix+0),l
        ld (ix+1),h
        ld a,(tz)
        ld e,44
        call smul
        ld d,a
        ld a,(rx)
        sra a
        sra a
        add a,d
        neg
        add a,84
        ld (ix+2),a
        ld (ix+3),0
        ld a,(tz)
        add a,128
        ld e,20
        cp 68
        jr c,.sz
        ld e,21
        cp 168
        jr c,.sz
        ld e,22
.sz:    ld (ix+4),e
        ld de,8
        add ix,de
        pop bc
        ld a,c
        add a,16
        ld c,a
        dec b
        jp nz,.n
        ret

; ================================================================ 5: palette plasma, the camera swaying, and letters made of sprites
init5:  REG $41,2
        call params0
        ld a,BANK_PLTAB
        call map3
        ld hl,COLD_PLTAB
        ld de,pl1
        ld bc,1024
        ldir
        xor a
        call onpic
        call clearpic
        ld c,0                  ; line
.row:   ld a,c
        rlca
        rlca
        rlca
        and 7
        or $E0
        call map6
        ld a,c
        and 31
        or $C0
        ld (.hi+1),a
        ld b,0
        ld hl,pl2
        add hl,bc
        ld a,(hl)
        ld (.p2+1),a
        ld (.q+1),a
        ld hl,plp
        add hl,bc
        ld a,(hl)
        ld (.p1+1),a
        push bc
        exx
.hi:    ld d,0
        ld e,0                  ; de -> the pixel
        exx
        ld e,0                  ; x
.px:    ld d,0
        ld h,pl1/256
        ld l,e
        ld a,(hl)
.p2:    add a,0                 ; + the line's own wave
        jr nc,.a
        inc d
.a:     ld b,a
        ld a,e
.p1:    add a,0
        ld l,a
        ld h,0
        ld a,b
        ld bc,pl3
        add hl,bc
        add a,(hl)
        jr nc,.b
        inc d
.b:     ld b,a
        ld a,e
        add a,a
.q:     add a,0
        ld l,a
        ld h,0
        ld a,b
        ld bc,pl3
        add hl,bc
        add a,(hl)
        jr nc,.c
        inc d
.c:     ld l,a
        ld h,d
.mod:   ld bc,-224
        add hl,bc
        jr c,.mod
        ld bc,224+32
        add hl,bc
        ld a,l
        exx
        ld (de),a
        inc e
        exx
        inc e
        jr nz,.px
        pop bc
        inc c
        ld a,c
        cp 176
        jp c,.row
        ld a,BANK_cap5
        call map3
        ld hl,COLD_cap5
        ld a,28
        call caption
        ld hl,pal5
        jp loadpal

frame5: call sprites
        ; the colours go round
        ld hl,(ptime)
        ld de,224
.m:     or a
        sbc hl,de
        jr nc,.m
        add hl,de
        ld e,l
        ld d,h
        add hl,hl
        add hl,de
        ld de,COLD_PLPAL
        add hl,de
        ld a,BANK_PLPAL
        push hl
        call map3
        pop hl
        ld a,32
        ld bc,672
        call send
        ; the camera
        ld a,(ptime)
        ld l,a
        ld h,lissa/256
        ld c,(hl)
        add a,a
        add a,40
        ld l,a
        ld h,lissb/256
        ld b,(hl)
        ld e,c
        REG $68,e
        REG $69,0
        REG $6A,b
        REG $6B,0
        jp letters

; two lines of up to 8 letters, each 2 x 2 sprites; a new message every 5 seconds
letters:
        ld hl,SPRBUF
        ld de,SPRBUF+1
        ld bc,511
        ld (hl),0
        ldir
        ld hl,(ptime)
        ld de,300
        ld b,255
.d:     inc b
        or a
        sbc hl,de
        jr nc,.d
        add hl,de               ; b = message, hl = frames into it
        ld a,b
        cp MESSAGES_N
        jr c,.m
        sub MESSAGES_N
.m:     ld (msg),a
        ; slide in from the right, out to the left
        ld de,32
        or a
        sbc hl,de
        jr nc,.mid
        ld a,l
        neg                     ; 1-32 to go
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        jr .off
.mid:   ld de,300-32-32
        or a
        sbc hl,de
        jr c,.rest
        ex de,hl
        ld hl,0
        or a
        sbc hl,de
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        jr .off
.rest:  ld hl,0
.off:   ld (slide),hl
        ld ix,SPRBUF
        ld a,(msg)
        ld l,a
        ld h,0
        add hl,hl
        ld e,l
        ld d,h
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,de               ; x 18
        ld de,messages
        add hl,de
        ld c,44
        push hl
        call mline
        pop hl
        ld de,9
        add hl,de
        ld c,108
; HL -> length, 8 codes; C = the line's height
mline:  ld b,(hl)
        inc hl
        push hl
        ; the width of the line
        push bc
        ld de,0
.w:     ld a,(hl)
        inc hl
        push hl
        ld l,a
        ld h,0
        push bc
        ld bc,widths
        add hl,bc
        pop bc
        ld a,(hl)
        pop hl
        add a,e
        ld e,a
        jr nc,.nc
        inc d
.nc:    djnz .w
        srl d
        rr e
        ld hl,128
        or a
        sbc hl,de
        ld de,(slide)
        add hl,de
        ld (linex),hl
        pop bc
        pop hl
        ld a,(ptime)
        add a,a
        add a,a
        add a,c
        ld (wob),a
.l:     push bc
        push hl
        ld l,(hl)
        ld h,0
        push hl
        ld de,widths
        add hl,de
        ld a,(hl)
        ld (cw),a
        pop hl
        ld a,l
        add a,a
        add a,a
        add a,64
        ld b,a                  ; first of its four shapes
        ld a,(wob)
        ld l,a
        add a,22
        ld (wob),a
        ld h,sine/256
        ld a,(hl)
        sra a
        sra a
        sra a
        add a,c
        ld c,a
        ld hl,(linex)
        call quad
        ld a,(cw)
        ld e,a
        ld d,0
        ld hl,(linex)
        add hl,de
        ld (linex),hl
        pop hl
        inc hl
        pop bc
        djnz .l
        ret
; four sprites at HL, line C, shapes B to B+3
quad:   ld (ix+0),l
        ld (ix+1),h
        ld (ix+2),c
        ld (ix+4),b
        ld (ix+5),1
        ld (ix+16),l
        ld (ix+17),h
        ld a,c
        add a,16
        ld (ix+18),a
        ld a,b
        add a,2
        ld (ix+20),a
        ld (ix+21),1
        ld de,16
        add hl,de
        ld (ix+8),l
        ld (ix+9),h
        ld (ix+10),c
        ld a,b
        inc a
        ld (ix+12),a
        ld (ix+13),1
        ld (ix+24),l
        ld (ix+25),h
        ld a,c
        add a,16
        ld (ix+26),a
        ld a,b
        add a,3
        ld (ix+28),a
        ld (ix+29),1
        ld de,32
        add ix,de
        ret

; ================================================================ made once, at the start
; glyph A -> GBUF, one byte a pixel (0-3)
getglyph:
        ld l,a
        ld h,0
        ld e,l
        ld d,h
        add hl,hl
        add hl,de
        ld de,glyphtab
        add hl,de
        ld a,(hl)
        inc hl
        call map3
        ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a
        ld de,TEMP
        call unpack
        ld hl,TEMP
        ld de,GBUF
        ld b,0
.p:     ld c,(hl)
        inc hl
        push bc
        ld b,4
.q:     xor a
        rl c
        rla
        rl c
        rla
        ld (de),a
        inc de
        djnz .q
        pop bc
        djnz .p
        ret
; every glyph's 32 columns become code in bank 8 + glyph: what draws the column, and what draws its reflection
compile_font:
        xor a
.g:     ld (glyph),a
        call getglyph
        ld a,(glyph)
        add a,8
        call map3
        ld a,(glyph)
        ld l,a
        ld h,0
        ld de,widths
        add hl,de
        ld a,(hl)
        ld (cols),a
        ld ix,$6000
        ld de,$6080
        xor a
.c:     ld (column),a
        ld (ix+0),e
        ld (ix+1),d
        inc ix
        inc ix
        ld hl,headmain
        ld bc,3
        ldir
        ld a,3
        call pads
        ld a,(column)
        ld l,a
        ld h,GBUF/256
        ld b,0                  ; row
.r:     ld a,(hl)
        or a
        jr z,.clear
        ld c,a
        ld a,$36                ; ld (hl),n
        ld (de),a
        inc de
        ld a,c
        cp 1
        ld a,96
        jr z,.col
        ld a,b
        srl a
        add a,64
        bit 0,c                 ; 3 solid, 2 soft
        jr nz,.col
        add a,16
.col:   ld (de),a
        inc de
        jr .inc
.clear: ld a,$74                ; ld (hl),h
        ld (de),a
        inc de
.inc:   ld a,$24                ; inc h
        ld (de),a
        inc de
        ld a,32
        add a,l
        ld l,a
        jr nc,.nc
        inc h
.nc:    inc b
        ld a,b
        cp 32
        jr c,.r
        ld a,3
        call pads
        ld a,$2C                ; inc l
        ld (de),a
        inc de
        ld a,$C8                ; ret z
        ld (de),a
        inc de
        ld a,(column)
        inc a
        ld hl,cols
        cp (hl)
        jp c,.c
        ld a,$C9
        ld (de),a
        inc de
        ; the reflection: every other row, from the bottom
        ld ix,$6040
        xor a
.cr:    ld (column),a
        ld (ix+0),e
        ld (ix+1),d
        ld hl,headrefl
        ld bc,7
        ldir
        call rpad
        call rpad
        ld a,(column)
        add a,$E0               ; row 31
        ld l,a
        ld h,GBUF/256+3
        ld b,31
.s:     ld a,(hl)
        cp 2
        jr c,.sc
        ld a,$36
        ld (de),a
        inc de
        ld a,b
        srl a
        add a,97
        ld (de),a
        inc de
        jr .si
.sc:    ld a,$71                ; ld (hl),c
        ld (de),a
        inc de
.si:    ld a,$0C                ; inc c
        ld (de),a
        inc de
        ld a,$24
        ld (de),a
        inc de
        ld a,l
        sub 64
        ld l,a
        jr nc,.nb
        dec h
.nb:    dec b
        dec b
        jp p,.s
        call rpad
        call rpad
        ld a,$2C
        ld (de),a
        inc de
        ld a,$C8
        ld (de),a
        inc de
        inc ix
        inc ix
        ld a,(column)
        inc a
        ld hl,cols
        cp (hl)
        jp c,.cr
        ld a,$C9
        ld (de),a
        ld a,(glyph)
        inc a
        cp GLYPHS
        jp c,.g
        ret
headmain: ld h,YBUF/256
        ld h,(hl)
headrefl: ld h,YRBUF/256
        ld h,(hl)
        ld a,h
        add a,32
        ld c,a
pads:   ld b,a
.p:     ld a,$74
        ld (de),a
        inc de
        ld a,$24
        ld (de),a
        inc de
        djnz .p
        ret
rpad:   ld a,$71
        ld (de),a
        inc de
        ld a,$0C
        ld (de),a
        inc de
        ld a,$24
        ld (de),a
        inc de
        ret
; sprite shapes: the balls, and the letters of the last part (four shapes a glyph, from shape 64)
make_shapes:
        ld a,48                 ; video bank 48: shape 0
        call shapewin
        ld a,BANK_BALLS
        call map3
        ld hl,COLD_BALLS
        ld de,$C000
        call unpack
        ld a,$E1                ; shapes 32-63
        call map7
        ld a,BANK_BALL
        call map3
        ld hl,COLD_BALL
        ld de,$C000+23*256
        call unpack
        ld a,BANK_SHADA
        call map3
        ld hl,COLD_SHADA
        ld de,$C000+16*256
        call unpack
        ld a,BANK_SHADB
        call map3
        ld hl,COLD_SHADB
        ld de,$C000+48*256
        call unpack
        ld a,BANK_SPARK
        call map3
        ld hl,COLD_SPARK
        ld de,$C000+20*256
        call unpack
        xor a
.g:     ld (glyph),a
        call getglyph
        ld a,(glyph)
        add a,a
        add a,a
        add a,64                ; its first shape
        ld c,a
        rlca
        rlca
        rlca
        and 7
        add a,48
        call shapewin
        ld a,c
        and 31
        or $C0
        ld d,a
        ld e,0
        ld hl,GBUF
        ld c,0                  ; row of the top pair
        call half
        ld hl,GBUF+16
        ld c,0
        call half
        ld hl,GBUF+512
        ld c,16
        call half
        ld hl,GBUF+512+16
        ld c,16
        call half
        ld a,(glyph)
        inc a
        cp GLYPHS
        jr c,.g
        REG $48,0
        ret
shapewin:
        ld e,a
        SELREG $48
        ld a,e
        out (DAT),a
        ld a,$E0
        jp map6
; 16 x 16 of GBUF from HL, row number C, coloured, to DE
half:   ld b,16
.r:     push bc
        ld b,16
.p:     ld a,(hl)
        or a
        jr z,.put
        cp 3
        jr z,.full
        cp 2
        jr z,.soft
        ld a,24
        jr .put
.soft:  ld a,c
        rrca
        rrca
        rrca
        and 3
        add a,17
        jr .put
.full:  ld a,c
        srl a
        inc a
.put:   ld (de),a
        inc hl
        inc de
        djnz .p
        ld bc,16
        add hl,bc
        pop bc
        inc c
        djnz .r
        ret

        include "player.inc"

        include "gen/tables.inc"

; ---------------------------------------------------------------- variables
frames:    dw 0
lastframe: dw 0
ptime:     dw 0
duration:  dw 0
loops:     dw 0,0,0,0,0,0
drops:     dw 0,0,0,0,0,0
quit:      db 0
thumpn:    db 0
ballx:     dw 0
bally:     dw 0
ballvx:    dw 0
ballvy:    dw 0
spin:      dw 0
oldsp:     dw 0
oldix:     dw 0
oldiy:     dw 0
oldhl:     dw 0
oldde:     dw 0
oldbc:     dw 0
oldi:      db 0
oldsel:    db 0
keptval:   ds 10
rounds:    db 0
part:      db 0
level:     db 0
leaving:   db 0
keywas:    db 1
back:      db 0
seed:      dw 0
late:      db 0
flipped:   db 0
cols:      db 0
bandn:     db 0
vis:       ds 20
lines:     db 0
bside:     db 0
shownat:   dw 0
turns:     db 0
phase:     db 0
speed:     db 0
drawnbank: db 0
sptr:      dw 0
scol:      db 0
shape:     db 0
morph:     db 0
angle:     db 0
sina:      db 0
cosa:      db 0
sinb:      db 0
cosb:      db 0
centre:    db 0
rx:        db 0
ry:        db 0
rz:        db 0
tz:        db 0
face:      db 0
colptr:    dw 0
va:        ds 3
vb:        ds 3
vc:        ds 3
ey:        db 0
eh:        db 0
esign:     db 0
glyph:     db 0
column:    db 0
msg:       db 0
slide:     dw 0
linex:        dw 0
lit:       dw 0
cw:        db 0
wob:       db 0
boxp:      dw 0,0,0,0
hot_end:
        DISPLAY "hot end ",/H,hot_end


