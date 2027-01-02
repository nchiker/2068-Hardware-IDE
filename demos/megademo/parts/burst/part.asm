; BURST (plan scene 1): out of black, 64 balls burst from the centre every second beat, each time in another figure,
; through 256 stars, with a ring of sparks; on bar 5 they rush in and build the title, which arrives a letter a beat,
; ripples row by row, turns edge-on and flies apart at the viewer; one disc fills the screen. Mode 2, 60 a second.
; A ball's place is two sines each way: a record a frame (art.mjs) gives four radii (sine pages), four start angles and
; four steps a ball. The title is a picture in added memory brought in a row at a time by the DMA.
; Slots: 2-6 the hidden picture's lines 0-159 (for the stars and sparks); 5-6 the sine pages while the balls are
; placed; 7 the stars' tracks, the records, small tables.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_SINE (2), BANK_TRACKS, BANK_TITLE (2), BANK_REC (2), BANK_BEATS, BANK_TURN, BANK_MISC, BANK_DISC

LEN     equ 768
ROW     equ 176                     ; bytes a row of the title
TROWS   equ 88
ERASE   equ $3000                   ; 2 x 384 places: what each picture has to rub out
NEW     equ $3600                   ; 384 x (place, colour)
PHASE   equ $3B00                   ; 256: how far out each star is (0-127)
SINK    equ $3FFE

        org $2000
        jp init
        jp frame
        jp leave
        include "parts/dots/b4.inc"

; ---------------------------------------------------------------- the way in
init:   ld a,2
        call FW_MODE
        xor a
        call FW_CLEAR
        call b4_initfig
        SLOT 7,BANK_MISC
        ld hl,dshapes
        call FW_DMA
        ld hl,ERASE                 ; nothing to rub out yet
        ld de,SINK
        ld bc,768
.e:     ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.e
        ld hl,PHASE
        ld a,17
.ph:    ld (hl),a
        add a,73
        and 127
        inc l
        jr nz,.ph
        xor a
        ld (wipe),a
        ld (ended),a
        ld a,2
        ld (capleft),a
        call b4_time
        ld de,192
        or a
        sbc hl,de
        jr nc,.nocap
        ld hl,text
        ld de,$000F
        ld a,3
        call FW_CAPTION
        jr .go
.nocap: xor a
        ld (capleft),a
.go:    call draw
        call FW_FLIP
        SLOT 7,BANK_MISC
        ld hl,$F020
        ld e,0
        ld bc,16
        call FW_PALETTE
        ld a,3
        out ($FE),a
        ld c,1
        jp b4_flipped

frame:  call draw
        call FW_TICK
        call b4_done
        call FW_FLIP
        ld c,1
        jp b4_flipped

leave:  ld hl,final
        jp FW_BLANK

; ---------------------------------------------------------------- one frame
draw:   call b4_time
        ld de,LEN-1
        or a
        sbc hl,de
        add hl,de
        jr c,.t
        ex de,hl
.t:     ld (now),hl
        ; ---- the records
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld a,h
        and $1F
        or $E0
        ld d,a
        ld e,l
        ld a,h
        rlca
        rlca
        rlca
        and 7
        add a,BANK_REC
        push de
        ld e,a
        ld a,7
        call FW_MAP
        pop hl
        ld de,rec
        ld bc,16
        ldir
        SLOT 7,BANK_BEATS
        ld hl,(now)
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,$E000
        add hl,de
        ld de,brec
        ld bc,8
        ldir
        ld a,(rec+15)
        cp 4
        jr nz,.on
        ; ---- the last beat: the disc, then one plain colour
        ld a,(rec+1)
        cp 19
        jr c,.on
        ld a,(ended)
        or a
        ret nz
        inc a
        ld (ended),a
        REG $64,2
        ld hl,final
        jp FW_BLANK
.on:    ; ---- colours
        ld hl,brec+2
        ld a,3
        call b4_entry
        call caption
        MARK 0
        call video
        call rubout
        MARK 1
        SLOT 5,BANK_SINE
        SLOT 6,BANK_SINE+1
        call balls
        call sparks                 ; their places, for this picture
        MARK 2
        SLOT 5,$E3
        SLOT 6,$E4
        call plot
        MARK 3
        ld a,(rec+15)
        dec a
        jr z,.title
        dec a
        jr z,.turn
        dec a
        jr z,.flight
        dec a
        jr z,.disc
        jr .stars
.title: ld a,2
        ld (wipe),a
        call title
        jr .stars
.turn:  ld a,2
        ld (wipe),a
        call turning
        jr .stars
.flight:
        ld a,(wipe)
        or a
        call nz,wipeit
        jr .stars
.disc:  call disc
        jr .done                    ; (no stars on the disc)
.stars: MARK 4
        call stars
        MARK 5
.done:  REG $64,3
        ret

; slots 2-6: lines 0-159 of the drawn picture
video:  ld d,2
.v:     ld a,d
        add a,$E0-2
        ld e,a
        ld a,d
        call FW_MAP
        inc d
        ld a,d
        cp 7
        jr nz,.v
        ret

caption:
        ld a,(capleft)
        or a
        ret z
        ld hl,(now)
        ld de,192
        or a
        sbc hl,de
        ret c
        ld hl,capleft
        dec (hl)
        ld a,(F_DRAWN)
        or a
        jr z,.p
        ld a,3
.p:     ld (dstrip+7),a
        ld hl,dstrip
        jp FW_DMA

; ---------------------------------------------------------------- the stars: each moves out along its track, plotted at
; once (the tracks in slot 7, the picture in slots 2-6); where each went is kept for this picture's rubbing out
stars:  SLOT 7,BANK_TRACKS
        ld hl,(now)
        ld de,384
        or a
        sbc hl,de
        ld a,1
        jr c,.sp
        inc a                       ; twice as fast from bar 5
.sp:    ld (.step+1),a
        call elist
        ex de,hl                    ; DE = where the places are kept
        ld bc,PHASE                 ; C also counts the tracks: 0-63, $E000 + track x 128
.s:     ld a,(bc)
.step:  add a,1
        and 127
        ld (bc),a
        ld ixl,a
        and $7E
        ld l,a
        ld a,c
        and 63
        rra                         ; carry: the odd track of the pair
        jr nc,.ev
        set 7,l
.ev:    add a,$E0
        ld h,a
        ld a,(hl)
        ld (de),a
        inc de
        inc l
        ld h,(hl)
        ld l,a
        ld a,h
        ld (de),a
        inc de
        ld a,ixl
        cp 88
        jr nc,.near
        cp 44
        ld (hl),1
        jr c,.next
        ld (hl),2
        jr .next
.near:  ld (hl),11                  ; two dots wide
        inc l
        ld (hl),11
.next:  inc c
        jr nz,.s
        ret

; ---------------------------------------------------------------- the balls' records
balls:  ld a,(rec+15)
        dec a
        jp z,arriving
        dec a
        dec a
        jp z,flying
        dec a
        jp z,flying
        ; ---- a figure
        ld a,(rec+0)
        ld (fig.x1+1),a
        ld a,(rec+1)
        ld (fig.x2+1),a
        ld a,(rec+2)
        ld (fig.y1+1),a
        ld a,(rec+3)
        ld (fig.y2+1),a
        ld a,(rec+8)
        ld (fig.kx1+1),a
        ld a,(rec+9)
        ld (fig.kx2+1),a
        ld a,(rec+10)
        ld (fig.ky1+1),a
        ld a,(rec+11)
        ld (fig.ky2+1),a
        ld a,(rec+12)
        ld (fig.cx+1),a
        ld a,(rec+13)
        ld (fig.cy+1),a
        ld a,(rec+14)
        ld (fig.sh+1),a
        ld a,(rec+4)
        ld e,a
        ld a,(rec+5)
        ld c,a
        ld a,(rec+6)
        ld d,a
        ld a,(rec+7)
        ld b,a
        ld ixl,64
        call sprfirst
fig:    ld a,e
.kx1:   add a,0
        ld e,a
        ld a,c
.kx2:   add a,0
        ld c,a
        ld a,d
.ky1:   add a,0
        ld d,a
        ld a,b
.ky2:   add a,0
        ld b,a
.x1:    ld h,$A0
        ld l,e
        ld a,(hl)
.x2:    ld h,$A0
        ld l,c
        add a,(hl)
        ld l,a
        rla
        sbc a,a
        ld h,a
        ld a,l
.cx:    add a,0
        out (DAT),a
        ld a,h
        adc a,0
        out (DAT),a
.y1:    ld h,$A0
        ld l,d
        ld a,(hl)
.y2:    ld h,$A0
        ld l,b
        add a,(hl)
        ld l,a
        rla
        sbc a,a
        ld h,a
        ld a,l
.cy:    add a,0
        out (DAT),a
        ld a,h
        adc a,0
        out (DAT),a
        ld a,ixl
        and 4                       ; four orange, four white hot
.sh:    add a,0
        out (DAT),a
        ld a,1
        out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        dec ixl
        jp nz,fig
        ret

; the records from the first sprite
sprfirst:
        REG $60,0
        SELREG $61
        ret

; 40 balls rushing in to where the next letter's blocks will be, and a ring of 24 round it all
arriving:
        ld a,(rec+0)
        ld (.x1+1),a
        ld a,(rec+1)
        ld (.x2+1),a
        ld a,(rec+2)
        ld (.y1+1),a
        ld a,(rec+3)
        ld (.y2+1),a
        ld a,(rec+14)               ; 5: the rushing balls are shown; 4: they have landed
        and 1
        ld (.on+1),a
        SLOT 7,BANK_MISC
        call group                  ; A = the letter, 0-7
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; x 16
        ld d,h
        ld e,l
        add hl,hl
        add hl,hl                   ; x 64
        add hl,de                   ; x 80
        ld de,$E000+2048
        add hl,de
        push hl
        pop iy                      ; the 40 targets
        ld a,(rec+4)
        ld e,a
        ld a,(rec+6)
        ld d,a
        ld ixl,40
        call sprfirst                  ; (after the mapping: that changes the selected register)
.r:     ld a,e
        add a,37
        ld e,a
        ld a,d
        add a,37
        ld d,a
.x1:    ld h,$A0
        ld l,e
        ld c,(iy+0)                 ; target x from the middle, signed
        ld a,(hl)
        call .put120
.y1:    ld h,$A0
        ld l,d
        ld c,(iy+1)
        ld a,(hl)
        call .put88
        ld a,5
        out (DAT),a
.on:    ld a,1
        out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        inc iy
        inc iy
        dec ixl
        jr nz,.r
        ; the ring
        ld a,(rec+5)
        ld e,a
        ld a,(rec+7)
        ld d,a
        ld ixl,24
.o:     ld a,e
        add a,11
        ld e,a
        ld a,d
        add a,11
        ld d,a
.x2:    ld h,$A0
        ld l,e
        ld a,(hl)
        ld c,0
        call .put120
.y2:    ld h,$A0
        ld l,d
        ld a,(hl)
        ld b,a
        ld c,0
        call .put88
        ld a,b
        rlca
        and 1
        xor 1
        inc a                       ; nearer ones (below) are bigger
        out (DAT),a
        ld a,1
        out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        dec ixl
        jr nz,.o
        ret
; A + C (both signed) + the middle, as 16 bits to the port: (A + 128) + (C + 128) + middle - 256
.put120:
        call .sum
        ld a,l
        add a,120
        jr .put
.put88: call .sum
        ld a,l
        add a,88
.put:   out (DAT),a
        ld a,h
        adc a,$FF
        out (DAT),a
        ret
.sum:   add a,128
        ld l,a
        ld a,c
        add a,128
        add a,l
        ld l,a
        ld a,0
        adc a,0
        ld h,a
        ret

; A = the letter that is arriving (0-7)
group:  ld hl,(now)
        ld de,-384
        add hl,de
        ld a,0
        ld de,-24
.d:     add hl,de
        ret nc
        inc a
        jr .d

; 64 balls from where the title was, coming at us, round and round: each ball's two sine angles give its x and y when
; the sine page (the radius) is the one for its depth
flying: SLOT 7,BANK_MISC
        call sprfirst
        ld ix,$E000+3072
        ld a,(rec+0)
        ld c,a                      ; the clock
        ld b,64
.f:     ld a,(ix+2)
        add a,c
        ld (.z+1),a                 ; the depth
        ld l,a
        ld h,$ED
        ld d,(hl)                   ; the sine page
        ld h,d
        ld l,(ix+0)
        ld a,(hl)
        ld l,a
        rla
        sbc a,a
        ld h,a
        ld a,l
        add a,120
        out (DAT),a
        ld a,h
        adc a,0
        out (DAT),a
        ld h,d
        ld l,(ix+1)
        ld a,(hl)
        ld l,a
        rla
        sbc a,a
        ld h,a
        ld a,l
        add a,88
        out (DAT),a
        ld a,h
        adc a,0
        out (DAT),a
.z:     ld a,0
        ld l,a
        ld h,$EE
        ld a,b
        and 2                       ; some are white hot
        add a,a
        add a,(hl)
        out (DAT),a
        ld a,1
        out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        ld de,4
        add ix,de
        djnz .f
        ret

; ---------------------------------------------------------------- 128 sparks: a dotted ring; its places go straight
; into this picture's rubbing-out list (after the stars'), and are plotted from there
sparks: call elist
        inc h
        inc h                       ; +512: after the 256 stars
        ex de,hl
        ld a,(brec+0)               ; the radius, even; 0: none
        or a
        jr z,.none
        srl a
        ld c,a
        add a,$A0
        ld (.px+1),a
        ld a,c
        srl a
        srl a
        ld b,a
        ld a,c
        sub b                       ; three quarters
        add a,$A0
        ld (.py+1),a
        ld a,(brec+5)
        ld c,a                      ; the angle
        ld b,128
.s:     ld a,c
        add a,64
        ld l,a
.px:    ld h,$A0
        ld a,(hl)
        add a,128
        ld (de),a
        inc de
        ld l,c
.py:    ld h,$A0
        ld a,(hl)
        add a,$40+88
        ld (de),a
        inc de
        inc c
        inc c
        djnz .s
        ret
.none:  ld b,128
.n:     ld a,SINK & 255
        ld (de),a
        inc de
        ld a,SINK >> 8
        ld (de),a
        inc de
        djnz .n
        ret

; ---------------------------------------------------------------- rub out, plot
; HL = this picture's list of places
elist:  ld hl,ERASE
        ld a,(F_DRAWN)
        or a
        ret z
        ld hl,ERASE+768
        ret

rubout: call elist
        ld (sp_save),sp
        ld sp,hl
        xor a
        ld b,96                     ; 384 places
.r:
        DUP 4
        pop hl
        ld (hl),a
        inc l
        ld (hl),a
        EDUP
        djnz .r
        ld sp,(sp_save)
        ret

; the sparks
plot:   call elist
        inc h
        inc h
        ld a,(brec+1)
        ld c,a
        ld (sp_save),sp
        ld sp,hl
        ld b,32
.p:
        DUP 4
        pop hl
        ld (hl),c
        EDUP
        djnz .p
        ld sp,(sp_save)
        ret

; ---------------------------------------------------------------- the title, a row at a time
; how many letters show: the arriving one from six tenths of its beat
title:  SLOT 7,BANK_MISC
        ; its colours turn every 8 frames
        ld a,(now)
        rrca
        rrca
        rrca
        and 31
        call mul48
        REG $42,16
        SELREG $43
        ld bc,48*256+DAT
        otir
        call group
        ld c,a                      ; letters before the arriving one
        ld a,(rec+14)
        cp 4
        jr nz,.sh
        inc c                       ; it has landed
.sh:    ld a,c
        cp 5
        jr c,.one
        ld c,4
.one:   ld (n1),a                   ; (all that show)
        ld a,c
        ld (first),a
        ld a,(now)
        add a,a
        ld e,a
        add a,a
        add a,e                     ; t x 6
        ld (wavea),a
        SLOT 5,BANK_SINE
        call .lines
        SLOT 5,$E3
        ret
.lines: ; line 1: rows 0-34
        ld a,(first)
        call widthof
        ld a,0
        ld b,35
        call nz,waved
        ; line 2: rows 50-84
        ld a,(n1)
        sub 4
        ret c
        ret z
        call widthof
        ld a,50
        ld b,35
        jp waved

; HL = $E000+3456 + (A mod 6) x 48
mul48:
.m:     cp 6
        jr c,.k
        sub 6
        jr .m
.k:     add a,a
        add a,a
        add a,a
        add a,a                     ; x 16
        ld e,a
        add a,a                     ; x 32
        add a,e
        ld l,a
        ld h,0
        ld de,$EF00
        add hl,de
        ret

; A = letters (0-4): the row copy's length; Z if none
widthof:
        or a
        ret z
        add a,a
        add a,a
        add a,a
        add a,a
        add a,a                     ; x 32
        add a,16
        cp 144                      ; four letters: the whole 140
        jr c,.l
        ld a,140
.l:     ld (dcopy+8),a
        or 1
        ret

; rows A to A+B-1 of the title, each shifted by the ripple
waved:  ld c,a
        push bc
        call dmaset
        pop bc
.r:     push bc
        ld a,c
        add a,a
        add a,a
        ld hl,wavea
        add a,(hl)
        ld l,a
        ld h,$A0+2                  ; sine x 4
        ld e,(hl)                   ; -4 to 4
        ld a,18
        sub e                       ; the row's first column
        ld e,c
        call rowcopy
        pop bc
        inc c
        djnz .r
        ret

; row C of the title (88: a blank one), from column A, to screen line 52 + E of the drawn picture. dmaset first
rowcopy:
        ld l,c
        ld h,0
        add hl,hl
        ld bc,rowsrc
        add hl,bc
        ld c,(hl)
        inc hl
        ld b,(hl)
        ld l,a
        ld h,0
        add hl,bc                   ; the place in the title
        ld bc,BANK_TITLE*8192-BANK_TITLE/8*65536
        add hl,bc
        ld a,BANK_TITLE/8
        adc a,0
        ld b,a
        REG $F2,1
        SELREG $F3
        ld a,l
        out (DAT),a
        ld a,h
        out (DAT),a
        ld a,b
        out (DAT),a
        REG $F2,6
        SELREG $F3
        ld a,e
        add a,52
        out (DAT),a
        SELREG $F1
.go:    ld a,1
        out (DAT),a
        in a,(DAT)
        rrca
        jr c,.go
        ret

; the whole description, for the drawn picture
dmaset: ld a,(F_DRAWN)
        or a
        jr z,.p
        ld a,3
.p:     ld (dcopy+7),a
        REG $F2,0
        SELREG $F3
        ld hl,dcopy
        ld bc,$0C00+DAT
        otir
        ret

; the title turning over: each line shows another of its rows (or the blank one)
turning:
        SLOT 7,BANK_TURN
        ld hl,(now)
        ld de,-576
        add hl,de                   ; 0-71
        add hl,hl
        add hl,hl
        add hl,hl                   ; x 8
        ld d,h
        ld e,l
        add hl,hl
        ld b,h
        ld c,l                      ; x 16
        add hl,hl
        add hl,hl                   ; x 64
        add hl,de
        add hl,bc                   ; x 88
        ld de,$E000
        add hl,de
        ld a,140
        ld (dcopy+8),a
        push hl
        call dmaset
        pop hl
        ld e,0
.r:     ld c,(hl)
        inc hl
        push hl
        push de
        ld a,18
        call rowcopy
        pop de
        pop hl
        inc e
        ld a,e
        cp TROWS
        jr nz,.r
        ret

; the title's lines back to black, in the drawn picture (twice, once for each picture)
wipeit: ld hl,wipe
        dec (hl)
        ld a,(F_DRAWN)
        or a
        jr z,.p
        ld a,3
.p:     ld (dwipe+7),a
        ld hl,dwipe
        jp FW_DMA

; the disc: on each line, the two pieces that this picture has not got yet (it had the width of two frames ago). The
; DMA's description is written once; for each piece only its place and length change
disc:   SLOT 7,BANK_DISC
        ld a,(F_DRAWN)
        or a
        jr z,.p
        ld a,3
.p:     ld (dfill+7),a
        REG $F2,0
        SELREG $F3
        ld hl,dfill
        ld bc,$0C00+DAT
        otir
        ld a,(rec+1)                ; the frame of the last beat
        ld b,a
        add a,$E0
        ld h,a
        ld a,b
        sub 2
        jr nc,.o
        xor a
.o:     add a,$E0
        ld d,a
        ld a,b
        cp 2
        sbc a,a
        cpl                         ; 0 for the first two frames, else $FF
        ld (.mask+1),a
        ld l,0
        ld e,0                      ; HL = the widths now, DE = those this picture has
.line:  ld a,(de)
.mask:  and $FF
        ld c,a
        ld a,(hl)
        sub c
        jr z,.next
        jr c,.next
        ld b,a                      ; the piece's length
        ld a,128
        sub (hl)
        call .piece                 ; from 128 - width
        ld a,128
        add a,c
        call .piece                 ; from 128 + old width
.next:  inc e
        inc l
        ld a,l
        cp 192
        jr nz,.line
        ret
; A = column, L = line, B = length
.piece: ex af,af'
        REG $F2,5
        SELREG $F3
        ex af,af'
        out (DAT),a                 ; target: column
        ld a,l
        out (DAT),a                 ; line
        REG $F2,8
        SELREG $F3
        ld a,b
        out (DAT),a
        REG $F1,1
        ret

; ---------------------------------------------------------------- data
rec:    ds 16
brec:   ds 8
now:    dw 0
sp_save: dw 0
wipe:   db 0
ended:  db 0
capleft: db 0
n1:     db 0
first:  db 0
wavea:  db 0
        include "final.inc"
; 2,048 bytes of ball shapes from added memory into the shape memory
dshapes: db 1
        db (BANK_MISC*8192) & 255, ((BANK_MISC*8192) >> 8) & 255, (BANK_MISC*8192) >> 16
        db 2, 0,0,6, 0,8,0, 0
dcopy:  db 1, 0,0,0, 2, 58,0,0, 140,0,0, 0
dfill:  db 4, 11,0,0, 2, 0,0,0, 1,0,0, 0
dwipe:  db 4, 0,0,0, 2, 0,52,0, 0,TROWS,0, 0
dstrip: db 4, 0,0,0, 2, 0,176,0, 0,16,0, 0
text:   db "64 sprites, 60 times a second",0
rown = 0
rowsrc:
        DUP TROWS+1
        dw rown*ROW
rown = rown+1
        EDUP
code_end:
        ASSERT $ <= ERASE
        SAVEBIN "part.bin", $2000, code_end-$2000
