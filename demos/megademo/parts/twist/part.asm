; TWIST (proof Q2 and the scene): on every one of the 262 lines a step of sampled drums (three volumes of the second
; AY); on each picture line one 128-dot row of the next picture by DMA, and a quarter of the next colours (a set of
; five, the colour behind and four faces, for every four lines: 4 bytes, 4, 4, then the one behind); on the lines outside the picture the ribbon of 48 balls, the next picture's angles and places, and the music.
; The loop starts at frame line 232 and goes round once a video frame; it returns only to end. Data: art.mjs.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_ROWS (12), BANK_TAB (2), BANK_SMP, BANK_PATH, BANK_SHAPE

LEN     equ 13*96                   ; the section's 12 bars, then MEGAMIX's bar
PATH    equ $6000                   ; slot 3: 256 records of 32 bytes a bank
VOLP    equ $C0                     ; table pages, slots 6 and 7
BACKP   equ $C3
BANDP   equ $C6
QYP     equ $C7
QINFOP  equ $C8
FACEP   equ $F8
OFFWP   equ $F9                     ; y x 1.26, y x 0.49, y x 2.44: a line's place in the wave, the sway, the rubber
OFF2P   equ $FA
OFF3P   equ $FB
ANGP    equ $3B                     ; pages in the part's own bank: each four lines' row (set and turn, the next picture's) ...
COLB    equ $3C                     ; ... its block of face colours ($3C shown, $3D next, turn about) ...
XP      equ $3E                     ; ... and each pair's left dot ($3E shown, $3F next, turn about)
FRAMES  equ RESULT+4

        org $2000
        jp init
        jp frame
        jp leave

; ------------------------------------------------------------ set-up
init:   ld a,2
        call FW_MODE
        SLOT 3,BANK_PATH
        SLOT 4,BANK_SMP
        SLOT 6,BANK_TAB
        SLOT 7,BANK_TAB+1
        ld a,(F_VARIANT)            ; listed again: the faces and the ground in turned colours, and back another time
        or a
        jr z,.v
        ld a,1
.v:     ld hl,turned
        cp (hl)
        jr z,.kept
        ld (hl),a
        ld b,1                      ; turned once ...
        or a
        jr nz,.turn
        ld b,2                      ; ... and twice more is as it was
.turn:  push bc
        call turntabs
        pop bc
        djnz .turn
.kept:
        REG $87,$3F                 ; the second AY: no tones, no noise; the volumes are the level
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+4),hl
        ld a,$FF
        ld (RESULT+2),a
        ld (pathbank),a
        xor a
        ld (clearn),a
        ld (inked),a
        ld a,176
        ld (limit+1),a
        xor a                       ; clearstep leaves the fill at half a line: whole lines again (a second run)
        ld (dfill+5),a
        ld (dfill+8),a
        inc a
        ld (dfill+9),a
        ld hl,COLB*256
        ld de,COLB*256+1
        ld bc,511
        ld (hl),$80                 ; block: set 0, no band, quarter 0
        ldir
        ld a,COLB
        ld (colcur),a
        ld a,COLB+1
        ld (colnext),a
        ld a,XP
        ld (xpcur),a
        inc a
        ld (xpnext),a
        ; both pictures: each line in its set's colour behind
        ld hl,0                     ; H = picture, L = line
.fill:  push hl
        ld a,h
        add a,a
        add a,h                     ; 0 or 3
        ld h,a
        call fillrow
        pop hl
        inc l
        ld a,l
        cp 192
        jr c,.fill
        ld l,0
        inc h
        ld a,h
        cp 2
        jr c,.fill
        ld hl,text
        ld de,$090F                 ; ink 15, paper 9
        ld a,3
        call FW_CAPTION
        ld hl,ink
        ld e,1
        ld bc,15
        call FW_PALETTE
        REG $62,0
        ld hl,dshape
        call FW_DMA
        xor a
        out ($FE),a
        ld hl,0
        call sampleat
        ld hl,0
        call load
        call prepset
        ld b,48
.p:     push bc
        call group
        pop bc
        djnz .p
        jp lastx

; red, green, blue become blue, red, green: the faces' 16 blocks of four, and the ground's three pages
turntabs:
        ld hl,FACEP*256
        ld c,16
.b:     push hl
        ld b,4
.f:     ld d,(hl)
        inc l
        ld e,(hl)
        inc l
        ld a,(hl)
        dec l
        dec l
        ld (hl),a
        inc l
        ld (hl),d
        inc l
        ld (hl),e
        inc l
        djnz .f
        pop hl
        ld de,16
        add hl,de
        dec c
        jr nz,.b
        ld hl,BACKP*256
.g:     ld d,(hl)
        inc h
        ld e,(hl)
        inc h
        ld a,(hl)
        dec h
        dec h
        ld (hl),a
        inc h
        ld (hl),d
        inc h
        ld (hl),e
        dec h
        dec h
        inc l
        jr nz,.g
        ret

; ------------------------------------------------------------ the loop, from line 232
frame:  ld hl,231
        call FW_LINE
        SELREG $65
        in a,(DAT)
        dec a                       ; as if the loop had been here a frame ago
        ld (lastfr),a
        ld ix,231
loop:   ; ---- line 232: the picture drawn last is shown from line 39; its colours' blocks are the shown ones now
        call nextline
        ld a,$65                    ; a line missed altogether costs a whole frame of waiting: one frame went by
        out (SEL),a                 ; since the last time here, and every other is counted as late
        in a,(DAT)
        ld hl,lastfr
        ld c,(hl)
        ld (hl),a
        sub c
        dec a
        jr z,.onframe
        ld c,a
        ld b,0
        ld hl,(RESULT+0)
        add hl,bc
        ld (RESULT+0),hl
.onframe:
        ld a,(F_DRAWN)
        ld c,a
        REG $46,c
        ld a,c
        xor 1
        ld (F_DRAWN),a
        ld c,a
        REG $47,c
        or a
        ld a,0
        ld c,a
        jr z,.p0
        ld a,3
        ld c,24
.p0:    ld (drawhi+1),a
        ld a,c
        ld (F_VBASE),a
        REG $48,c
        ld hl,colcur
        ld a,(hl)
        inc hl
        ld b,(hl)
        ld (hl),a
        dec hl
        ld (hl),b
        ld a,b
        ld (colp+1),a
        ld hl,xpcur
        ld a,(hl)
        inc hl
        ld b,(hl)
        ld (hl),a
        dec hl
        ld (hl),b
        ld a,b
        ld (ballx+1),a
        ld a,(rec+13)
        ld (bph+1),a
        ld hl,rec+18                ; the border
        ld e,0
        ld bc,1
        call FW_PALETTE
        REG $60,0
        ld a,(rec+14)
        ld (bally),a
        xor a
        ld (balli),a
        ld a,(rec+15)
        ld (qt+1),a
        ld a,(rec+16)
        ld (bsp+1),a
        ; ---- lines 233-256: the 48 balls, two a line
        ld a,24
        ld (count),a
.balls: call nextline
        SELREG $61
        call ball
        call ball
        ld hl,count
        dec (hl)
        jr nz,.balls
        ; ---- line 257: they go live with the flip; the record of the picture after next
        call nextline
        ld a,(rec+17)               ; the balls over the whole picture once the caption goes: until then not over it
        and 2
        add a,a
        add a,a
        or 7                        ; shown, go, with the flip; 8: the whole picture
        ld e,a
        REG $64,e
        ld hl,2
        call load
        call nextline
        call prepset
        ; ---- lines 259-261 and 0-20: its 48 fours of lines, two a line
        ld a,24
        ld (count),a
.prep:  call nextline
        call group
        call group
        ld hl,count
        dec (hl)
        jr nz,.prep
        ; ---- lines 21-32: the music; the caption goes after two bars, a line of it at a time
        call lastx
        ld a,12
        ld (count),a
.clear: call nextline
        call clearstep
        call nc,FW_SLICE            ; no fill on this line: music
        ld hl,count
        dec (hl)
        jr nz,.clear
        ; ---- lines 33-35: the first four lines' faces
        ld iy,$00FC                 ; IYL = the line whose colours are written, IYH = the row drawn
        call nextline
        call faces0
        call FW_SLICE
        call nextline
        call faces1
        call FW_SLICE
        call nextline
        call faces1
        call FW_SLICE
        ; ---- line 36: this frame's samples
        call nextline
        ld hl,0
        call sampleat
        ; ---- line 37: the row's descriptor, and the first four's colour behind
        call nextline
        call behind
        SELREG $F2
        xor a
        out (DAT),a
        SELREG $F3
        ld hl,drow
        ld bc,$0C00+DAT
        otir
        call FW_SLICE
        ; ---- lines 38, 39: colours only
        ld iy,0
        call nextline
        call faces0
        call FW_SLICE
        inc iyl
        call nextline
        call faces1
        call FW_SLICE
        inc iyl
        ; ---- lines 40-227: colours and a row, four lines a turn
        ld a,47
        ld (count),a
.pic:   call nextline
        call faces1
        call row
        inc iyl
        inc iyh
        call nextline
        call behind
        call row
        inc iyl
        inc iyh
        call nextline
        call faces0
        call row
        inc iyl
        inc iyh
        call nextline
        call faces1
        call row
        inc iyl
        inc iyh
        ld hl,count
        dec (hl)
        jp nz,.pic
        ; ---- lines 228-231: the last four rows
        call nextline
        call faces1
        call row
        inc iyl
        inc iyh
        call nextline
        call behind
        call row
        inc iyh
        call nextline
        call row
        inc iyh
        call nextline
        call row
        ld hl,(FRAMES)
        inc hl
        ld (FRAMES),hl
        ld a,(F_EVENT)
        or a
        ret nz
        ld hl,(F_NOW)
        ld de,(F_END)
        or a
        sbc hl,de
        ret nc
        jp loop

; ------------------------------------------------------------ a line: wait for it, and the sound's step
nextline:
        inc ix
        ld a,ixh
        or a
        jr z,.n
        ld a,ixl
        cp 262-256
        jr c,.n
        ld ix,0
.n:     ld e,ixl
        ld a,$66
        out (SEL),a
        in a,(DAT)
        cp e
        jr z,.late                  ; the line had started before we came for it
.w:     in a,(DAT)
        cp e
        jr nz,.w
        jr .sound
.late:  ld hl,(RESULT+0)
        inc hl
        ld (RESULT+0),hl
        ld a,l
        and 7
        add a,a
        add a,(RESULT+16)&255
        ld l,a
        ld h,RESULT>>8
        ld a,ixl
        ld (hl),a
        inc l
        ld a,ixh
        ld (hl),a
.sound: exx
        ld e,(hl)
        inc hl
        ld a,$88
        out (SEL),a
        ld d,VOLP
        ld a,(de)
        out (DAT),a
        ld a,$89
        out (SEL),a
        inc d
        ld a,(de)
        out (DAT),a
        ld a,$8A
        out (SEL),a
        inc d
        ld a,(de)
        out (DAT),a
        exx
        ret
; ------------------------------------------------------------ the colours of the four lines after line IYL's four
; their number g = IYL / 4 + 1 (of 64), their set g and 3 (entries 16 + 5 x set up). A share a line; the palette keeps
; its place (entry and colour) between them.
faces0: ld a,iyl
        rrca
        rrca
        inc a
        and $3F
        ld l,a
        and 3
        ld e,a
        add a,a
        add a,a
        add a,e
        add a,17
        ld e,a
        ld a,$42
        out (SEL),a
        ld a,e
        out (DAT),a
        ld a,$43
        out (SEL),a
        ld c,DAT
colp:   ld h,COLB
        ld l,(hl)
        ld h,FACEP
        outi
        outi
        outi
        outi
        ld (fptr),hl
        ret
faces1: ld a,$43
        out (SEL),a
        ld c,DAT
        ld hl,(fptr)
        outi
        outi
        outi
        outi
        ld (fptr),hl
        ret
; the colour behind
behind: ld a,iyl
        and $FC
        add a,4
        ld l,a                      ; the four's first line
        rrca
        rrca
        and 3
        ld e,a
        add a,a
        add a,a
        add a,e
        add a,16
        ld e,a
        ld a,$42
        out (SEL),a
        ld a,e
        out (DAT),a
        ld a,$43
        out (SEL),a
        ld c,DAT
        ld a,l
bph:    add a,0
        ld l,a
        ld h,BACKP
        outi
        inc h
        dec l
        outi
        inc h
        dec l
        outi
        ret

; ------------------------------------------------------------ row IYH of the next picture
row:    ld a,iyh
limit:  cp 176
        ret nc                      ; (the caption's lines, for two bars)
        rrca
        and $7F
        ld e,a                      ; the pair
        rrca
        and $3F
        ld d,a                      ; the four
        ld a,$F2
        out (SEL),a
        ld a,1
        out (DAT),a
        ld a,$F3
        out (SEL),a
        ld c,DAT
        ld l,d
        ld h,ANGP
        ld l,(hl)                   ; its set and turn
rowp:   ld h,0
        outi                        ; 1-3: the row's place
        inc h
        dec l
        outi
        inc h
        dec l
        outi
        ld a,2
        out (DAT),a                 ; 4: video
        ld l,e
xpd:    ld h,XP
        outi                        ; 5: x
        ld a,iyh
        out (DAT),a                 ; 6: line
drawhi: ld a,0
        out (DAT),a                 ; 7
        ld a,$F1
        out (SEL),a
        ld a,1
        out (DAT),a
        ret

; ------------------------------------------------------------ two lines of the next picture: angle, colours, place
prepset:
        ld hl,(rec+2)               ; the angle's step for two lines (8.8)
        ld (astep+1),hl
        ld de,(rec+0)
        ex de,hl
        or a
        sbc hl,de                   ; one step back: each pair adds first
        push hl
        pop iy                      ; IY = the angle (no one else uses IY until line 36)
        ld a,(rec+4)
        ld (phw+1),a
        ld a,(rec+5)
        ld (wavep+1),a
        ld a,(rec+7)
        ld (p1+1),a
        ld a,(rec+6)
        ld (sw1p+1),a
        ld a,(rec+9)
        ld (p2+1),a
        ld a,(rec+8)
        ld (sw2p+1),a
        ld a,(rec+10)
        ld (rowp+1),a
        ld a,(rec+11)
        ld (bando+1),a
        ld a,(rec+12)
        ld (base1+1),a
        ld a,(colnext)
        ld (colw+1),a
        ld a,(xpnext)
        ld (xpw+1),a
        ld (xpd+1),a
        ld (lxh+1),a
        xor a
        ld (prepy),a
        ret

; the next four lines (their number in prepy): the wave, sway and rubber are read at their first line's places from
; the offset pages; the angle and colours are theirs all four, the left dot theirs by pairs (the second half way on)
group:  ld a,(prepy)
        add a,a
        add a,a
        ld l,a                      ; L = the first line
        ld h,OFFWP
        ld a,(hl)
phw:    add a,0
        ld e,a
wavep:  ld d,0
        ld a,(de)
astep:  ld de,0
        add iy,de
        add a,iyh                   ; A = the angle of these lines: 128 to a turn
        ld c,a
        ld h,OFF2P
        ld a,(hl)
p1:     add a,0
        ld e,a
sw1p:   ld d,0
        ld a,(de)
        ld b,a
        ld h,OFF3P
        ld a,(hl)
p2:     add a,0
        ld e,a
sw2p:   ld d,0
        ld a,(de)
        add a,b
        add a,64
        ld b,a                      ; B = the column's left dot
        ld a,l
bando:  add a,0
        ld e,a
        ld d,BANDP
        ld a,(de)
base1:  xor 0
        ld e,a
        ld a,c
        rrca
        and $30                     ; the quarter, as the block's low bits
        or e
        ld e,a
        ld a,c
        and 31
        ld d,a
        ld hl,prepy
        ld l,(hl)
        ld a,l
        and 3
        rrca
        rrca
        rrca                        ; the set, x 32
        or d
        ld h,ANGP
        ld (hl),a
colw:   ld h,0
        ld (hl),e
        ld a,l
        add a,a
        ld l,a
xpw:    ld h,XP
        ld (hl),b
        dec l
        dec l
        ld a,(hl)
        add a,b
        rra
        inc l
        ld (hl),a                   ; (the first time: byte 255, not looked at)
        ld hl,prepy
        inc (hl)
        ret
; the last pair is as the one before it
lastx:
lxh:    ld h,XP
        ld l,94
        ld a,(hl)
        inc l
        ld (hl),a
        ret

; ------------------------------------------------------------ one ball of the ribbon: 8 bytes through $61
ball:   ld a,(bally)
        ld l,a
        ld h,QYP
        ld a,(hl)
qt:     sub 0
        ld l,a
        ld a,(balli)
        rrca
        and $80                     ; every other one half a turn on
        xor l
        ld l,a
        ld h,QINFOP
        ld e,(hl)                   ; E = size 1-3, 0 behind the column
bsp:    ld h,0
        ld d,(hl)                   ; D = across from the column's middle (signed)
        ld a,(bally)
        rrca
        and $7F
        ld l,a
ballx:  ld h,XP
        ld a,(hl)
        add a,56                    ; the column's middle, less half a ball
        ld l,a
        ld a,0
        adc a,a
        ld h,a
        ld a,d
        add a,a
        sbc a,a
        ld b,a                      ; D's sign
        ld a,d
        add a,l
        ld l,a
        ld a,h
        adc a,b
        ld h,a
        ld a,l
        out (DAT),a                 ; x
        ld a,h
        out (DAT),a
        ld a,(bally)
        sub 8
        out (DAT),a                 ; y
        sbc a,a
        out (DAT),a
        ld a,e
        or a
        jr z,.hid
        dec a
        out (DAT),a                 ; shape
        ld a,(rec+17)
        and 1
        xor 1
        jr .fl
.hid:   out (DAT),a
.fl:    out (DAT),a                 ; flags
        xor a
        out (DAT),a
        out (DAT),a
        ld a,(bally)
        add a,4
        jr c,.wrap
        cp 192
        jr c,.y
.wrap:  sub 192
.y:     ld (bally),a
        ld hl,balli
        inc (hl)
        ret

; ------------------------------------------------------------ the records
; HL = frames ahead of the clock -> HL = the frame of the scene
framef: ld de,(F_NOW)
        add hl,de
        ld de,(F_BEGIN)
        or a
        sbc hl,de
        ld de,SKIP
        add hl,de
        ld de,LEN
        or a
        sbc hl,de
        add hl,de
        ret c
        ld hl,LEN-1
        ret
; HL = a frame -> its record mapped, HL = its address
recat:  ld a,(pathbank)
        cp h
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
        ret
load:   call framef
        call recat
        ld de,rec
        ld bc,21
        ldir
        ret
; HL = frames ahead: HL' and slot 4 from that frame's samples
sampleat:
        call framef
        call recat
        ld de,21
        add hl,de
        ld a,(hl)
        ld (sbank),a
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        push de
        ld e,a
        ld a,4
        call FW_MAP
        inc e                       ; 262 bytes a frame never run past the next bank
        ld a,5
        call FW_MAP
        exx
        pop hl
        exx
        ret

; ------------------------------------------------------------ fills
; H = the picture's high byte (0 or 3), L = line: 256 bytes of its set's colour behind
fillrow:
        ld a,h
        ld (dfill+7),a
        ld a,l
        ld (dfill+6),a
        rrca
        rrca
        and 3
        ld e,a
        add a,a
        add a,a
        add a,e
        add a,16
        ld (dfill+1),a
        SELREG $F2
        xor a
        out (DAT),a
        SELREG $F3
        ld hl,dfill
        ld bc,$0C00+DAT
        otir
        SELREG $F1
        ld a,1
        out (DAT),a
        ret
; the caption's sixteen lines of both pictures, half a line a call (a whole one takes longer than a line), once it is
; due; then rows may go there. Carry: a fill was made.
clearstep:
        ld a,(rec+17)
        and 2
        ret z                       ; (no carry)
        ld a,(clearn)
        cp 64
        jr c,.go
        or a                        ; all done: no carry
        ret
.go:    ld e,a
        ld a,(inked)
        or a
        jr nz,.emptying
        inc a
        ld (inked),a
        call noink                  ; that is this line's work: a fill as well would not fit
        scf
        ret
.emptying: ld a,e
        inc a
        ld (clearn),a
        cp 64
        jr c,.f
        ld a,192
        ld (limit+1),a
.f:     ld a,e
        and 15
        add a,176
        ld l,a
        ld h,0
        bit 4,e
        jr z,.p
        ld h,3
.p:     ld a,e
        and 32
        add a,a
        add a,a                     ; 0 or 128
        ld (dfill+5),a
        ld a,128
        ld (dfill+8),a
        xor a
        ld (dfill+9),a
        call fillrow
        scf
        ret

; the caption goes at once (its ink becomes its paper), and the lines under it are emptied after
noink:  REG $42,15
        SELREG $43
        ld hl,ink+8*3               ; entry 9
        ld c,DAT
        outi
        outi
        outi
        ret
leave:  REG $88,0
        REG $89,0
        REG $8A,0
        ld hl,outc
        ld a,(F_VARIANT)            ; listed again: the next is DOTS, which comes in from white
        or a
        jr z,.o
        ld hl,white
.o:     call FW_BLANK
        jp FW_SPRITESOFF

outc:   db $C8,$A0,$00
white:  db 255,255,255
turned: db 0                        ; the faces' and the ground's colours are turned (kept with the code)
ink:    ; entries 1-15: the balls, the caption's paper (9) and ink (15)
        db $40,$18,$08, $90,$50,$20, $D8,$88,$30, $FF,$D0,$80, $10,$48,$40, $18,$90,$80, $40,$E0,$C8, $C8,$FF,$F0
        db 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 255,255,255
dshape: db 1
        db (BANK_SHAPE*8192) & 255, ((BANK_SHAPE*8192) >> 8) & 255, (BANK_SHAPE*8192) >> 16
        db 2
        db 0,0,6
        db 0,3,0, 0
drow:   db 1, 0,0,0, 2, 0,0,0, 128,0,0, 0
dfill:  db 4, 0,0,0, 2, 0,0,0, 0,1,0, 0
text:   db "Sampled drums, a step every line",0
colcur: db 0
colnext: db 0
xpcur:  db 0
xpnext: db 0
pathbank: db 0
lastfr: db 0
inked:  db 0                        ; the caption's ink has gone
clearn: db 0
count:  db 0
fptr:   dw 0
sbank:  db 0
prepy:  db 0
bally:  db 0
balli:  db 0
rec:    ds 32
        ASSERT $ <= ANGP*256
        SAVEBIN "part.bin", $2000, $-$2000
