; The music: 6 voices on two AY chips, once a frame, from the interrupt. Voices: bass, arpeggio, drums (first chip, $F5/$F6);
; lead, its echo, pad (second chip, registers $80-$8F). A pattern is 32 rows of one voice; a byte a row: 0 hold, 1 off, else a note.

music_init:
        ld hl,mvars
        ld de,mvars+1
        ld bc,mvars_end-mvars-1
        ld (hl),0
        ldir
        ld a,$38                ; tones on, noise off
        ld e,a
        ld a,$87
        out (SEL),a
        ld a,e
        out (DAT),a
        ret

music:  ld a,(mtick)
        or a
        call z,newrow
        call voices
        ld a,(mtick)
        inc a
        cp 6
        jr c,.t
        ld a,(mrow)
        inc a
        and 31
        ld (mrow),a
        jr nz,.r
        ld a,(mord)
        inc a
        cp ORDER_N
        jr c,.o
        ld a,ORDER_LOOP
.o:     ld (mord),a
.r:     xor a
.t:     ld (mtick),a
        ret

newrow: ld a,(mord)
        ld l,a
        ld h,0
        ld e,l
        ld d,h
        add hl,hl
        add hl,hl
        add hl,de               ; x 5
        ld de,songorder
        add hl,de
        ld ix,notes
        ld b,5
.v:     push hl
        ld l,(hl)
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld a,(mrow)
        ld e,a
        ld d,0
        add hl,de
        ld de,patterns
        add hl,de
        ld a,(hl)
        pop hl
        inc hl
        or a
        jr z,.n
        cp 1
        jr nz,.on
        ld (ix+0),0
        jr .n
.on:    ld (ix+0),a
        ld (ix+1),0
.n:     inc ix
        inc ix
        djnz .v
        ret

; A = note -> DE = period
period: add a,a
        ld l,a
        ld h,0
        ld de,periods
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        ret
; step the age of the voice at HL (note, age): A = the age before, held at 255
older:  inc hl
        ld a,(hl)
        cp 255
        ret z
        inc (hl)
        ret
; HL = envelope table of 32, A = age -> A = volume
envel:  cp 31
        jr c,.a
        ld a,31
.a:     ld e,a
        ld d,0
        add hl,de
        ld a,(hl)
        ret
; first chip: register A := E
ay1:    out ($F5),a
        ld a,e
        out ($F6),a
        ret
; second chip: register A := E
ay2:    or $80
        out (SEL),a
        ld a,e
        out (DAT),a
        ret
pair1:  push af                 ; registers A, A+1 := DE
        call ay1
        pop af
        inc a
        ld e,d
        jr ay1
pair2:  push af
        call ay2
        pop af
        inc a
        ld e,d
        jr ay2

voices:
; bass
        ld a,(notes+0)
        or a
        jr z,.bass0
        call period
        xor a
        call pair1
        ld hl,notes+0
        call older
        ld hl,bassenv
        call envel
        jr .bassv
.bass0: xor a
.bassv: ld e,a
        ld a,8
        call ay1
; arpeggio: root, third, fifth, a new one each tick
        ld a,(notes+2)
        or a
        jr z,.arp0
        ld c,a
        ld a,(arpstep)
        inc a
        cp 3
        jr c,.a1
        xor a
.a1:    ld (arpstep),a
        or a
        jr z,.root
        dec a
        jr nz,.fifth
        ld a,4
        bit 7,c
        jr z,.add
        dec a
        jr .add
.fifth: ld a,7
        jr .add
.root:  xor a
.add:   ld b,a
        ld a,c
        and 127
        add a,b
        call period
        ld a,2
        call pair1
        ld hl,notes+2
        call older
        ld hl,arpenv
        call envel
        jr .arpv
.arp0:  xor a
.arpv:  ld e,a
        ld a,9
        call ay1
; drums: each a list of (period, volume, noise period, mixer)
        ld a,(notes+4)
        or a
        jr z,.nodrum
        sub 2
        ld l,a
        ld h,0
        add hl,hl
        ld de,drumtab
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld a,(notes+5)
        ld l,a
        ld h,0
        ld c,l
        ld b,h
        add hl,hl
        add hl,hl
        add hl,bc               ; x 5
        add hl,de
        ld a,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld e,a                  ; period
        push hl
        ld a,4
        call pair1
        pop hl
        ld c,(hl)               ; volume
        inc hl
        ld e,(hl)
        inc hl
        push hl
        ld a,6
        call ay1
        pop hl
        ld e,(hl)
        ld a,7
        call ay1
        ld e,c
        ld a,10
        call ay1
        ld a,c
        or a
        jr z,.dend
        ld hl,notes+5
        inc (hl)
        jr .lead
.dend:  ld (notes+4),a
        jr .lead
.nodrum:
        ld e,$38
        ld a,7
        call ay1
        ld e,0
        ld a,10
        call ay1
; lead, with vibrato once a note has sounded a while
.lead:  ld a,(notes+6)
        ld de,0
        ld c,0
        or a
        jr z,.leadv
        call period
        ld hl,notes+6
        call older
        ld b,a
        ld hl,leadenv
        push de
        call envel
        pop de
        ld c,a
        ld a,b
        cp 12
        jr c,.leadv
        and 7
        ld l,a
        ld h,0
        push de
        ld de,vibrato
        add hl,de
        pop de
        ld a,(hl)
        ld l,a
        rla
        sbc a,a
        ld h,a
        add hl,de
        ex de,hl
.leadv: push de
        push bc
        xor a
        call pair2
        pop bc
        pop de
        ; keep it for the echo
        ld a,(echopos)
        inc a
        and 31
        ld (echopos),a
        ld l,a
        ld h,0
        push de
        ld e,l
        ld d,h
        add hl,hl
        add hl,de
        ld de,echo
        add hl,de
        pop de
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld (hl),c
        ld e,c
        ld a,8
        call ay2
; the echo: the lead, 3 rows (18 ticks) late and softer
        ld a,(echopos)
        sub 18
        and 31
        ld l,a
        ld h,0
        ld e,l
        ld d,h
        add hl,hl
        add hl,de
        ld de,echo
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld a,(hl)
        push af
        ld a,2
        call pair2
        pop af
        ld l,a
        ld h,0
        ld de,softer
        add hl,de
        ld e,(hl)
        ld a,9
        call ay2
; pad: slow to come, a little out of tune with the others
        ld a,(notes+8)
        or a
        jr z,.pad0
        call period
        inc de
        inc de
        ld a,4
        call pair2
        ld hl,notes+8
        call older
        rrca
        rrca
        and 63
        ld hl,padenv
        call envel
        jr .padv
.pad0:  xor a
.padv:  ld e,a
        ld a,10
        jp ay2

bassenv: db 14,14,13,12,12,11,11,10,10,9,8,7,6,5,4,3,2,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0
arpenv:  db 10,10,9,8,8,7,7,6,6,5,5,4,4,3,3,3,2,2,2,2,1,1,1,1,0,0,0,0,0,0,0,0
leadenv: db 10,13,13,12,12,12,11,11,11,11,11,11,10,10,10,10,10,10,10,10,9,9,9,9,9,9,9,8,8,8,8,7
padenv:  db 2,3,4,5,6,6,7,7,7,7,7,7,7,7,6,6,6,6,6,6,6,6,6,6,6,6,5,5,5,5,5,5
softer:  db 0,0,1,2,2,3,3,4,5,5,6,6,7,7,8,8
vibrato: db 0,1,2,1,0,-1,-2,-1
drumtab: dw kick, snare, hat, openhat
; period (word), volume, noise period, mixer
kick:    db 170,0,15,1,$38, 44,1,15,1,$38, 224,1,14,1,$38, 188,2,12,1,$38, 132,3,10,1,$38, 76,4,7,1,$38, 76,4,0,1,$38
snare:   db 4,1,15,8,$18, 44,1,13,8,$18, 80,1,11,10,$1C, 80,1,9,10,$1C, 80,1,7,10,$1C, 80,1,5,10,$1C, 80,1,3,10,$1C, 80,1,0,10,$38
hat:     db 0,1,9,2,$1C, 0,1,4,2,$1C, 0,1,0,2,$38
openhat: db 0,1,9,3,$1C, 0,1,8,3,$1C, 0,1,7,3,$1C, 0,1,6,3,$1C, 0,1,5,3,$1C, 0,1,3,3,$1C, 0,1,0,3,$38

mvars:
mtick:   db 0
mrow:    db 0
mord:    db 0
arpstep: db 0
echopos: db 0
notes:   ds 10                   ; 5 x (note, age)
echo:    ds 96                   ; 32 x (period, volume)
mvars_end:
