; The Showcase demo's music player (docs/STEP_R_PLAN.md): six voices on the two sound chips, run by the frame interrupt, so
; the BASIC program's speed does not touch the tempo. Tested by tests/showcase-player.mjs.
;
; Chip 2 (the new one): A the tune, B the harmony, C the drums (noise). Chip 1 (stock): A the bass, B and C chords.
; RAM: this code from $F800, the vector table $FD00-$FE00 (257 x $FE, I = $FD), a JP at $FEFE. CLEAR 63487 keeps it all
; above RAMTOP. The tape block after the BASIC program loads it (LOAD ""CODE).
;
; Rules (from the plan's review by experiment):
; - the handler does only OUTs and RAM work; it saves the chosen register ($27) and puts it back, then JP $0038 (FRAMES, keys);
; - it always leaves chip 1's select ($F5) on register 7, so stock's report write to that chip cannot be diverted;
; - it writes no mixer after starting. When chip 2's register 7 reads $FF (a report: BREAK, an error, STOP, 0 OK) it sets
;   IM 1 and puts every volume to 0. It also undoes what the demo may have left: the processor's speed back to the app's
;   (register 9 to 8) and the camera to 0 (the ROM's own report path turns the sprites off).
; No LOAD, ON ERR or SOUND while it plays.
;
; From BASIC:  63488 USR: start (again: from the beginning)   63491: 1 while playing; POKE 0 stops at the next frame
;              63494: POKE 1 for a bang                        63495-63500: the six volumes   63501: 83 (loaded)
        DEVICE NOSLOT64K
SEL     equ $27                 ; hardware register select (reads back)
DAT     equ $2F                 ; hardware register data
AYSEL   equ $F5                 ; the stock AY
AYDAT   equ $F6
R2      equ $80                 ; chip 2's register r is hardware register $80+r
SPEEDR  equ $08                 ; hardware register: the processor's speed (*speed)
SPEEDAPP equ $09                ; the speed chosen in the app
OFFSETR equ $68                 ; the view offset, 4 registers (x, y; low then high)
STOCKIRQ equ $0038
TABLE   equ $FD00
JUMP    equ $FEFE
STEPF   equ 7                   ; frames a step (a sixteenth): about 128 beats a minute
STEPS   equ 128                 ; 8 bars of 16: about 15 s round
MIXER2  equ $1C                 ; chip 2: tone A, B; noise C
MIXER1  equ $38                 ; chip 1: tones A, B, C

; ---- the fixed places BASIC knows ----
        org $F800
        jp init                 ; $F800
on:     db 0                    ; $F803
ticks:  dw 0                    ; $F804
bang:   db 0                    ; $F806: 1 asks for a bang; 2 while it sounds
lvl:    ds 6                    ; $F807: tune, harmony, drum, bass, chord, chord
mark:   db 83                   ; $F80D
step:   db 0                    ; $F80E
count:  db 0
bar:    db 0
tick16: db 0                    ; step within the bar
; for each voice: the lowest volume, a mask of the frames it falls on, how much it falls
decays: db 8,3,1                ; tune
        db 6,3,1                ; harmony
drum:   db 0,0,2                ; drum (set by each hit)
        db 7,3,1                ; bass
        db 0,0,1                ; chords: short stabs
        db 0,0,1

init:   di
        ld hl,TABLE
        ld (hl),$FE
        ld de,TABLE+1
        ld bc,256
        ldir
        ld a,$C3
        ld (JUMP),a
        ld hl,irq
        ld (JUMP+1),hl
        ld hl,lvl
        ld b,6
        xor a
.z:     ld (hl),a
        inc hl
        djnz .z
        ld (bang),a
        ld (ticks),a
        ld (ticks+1),a
        ld (drum+1),a
        ld a,STEPS-1
        ld (step),a
        ld a,1
        ld (count),a
        ld (on),a
        ld bc,SEL
        in e,(c)
        push de
        ld d,R2+7
        ld a,MIXER2
        call w2
        call volumes
        pop de
        ld bc,SEL
        out (c),e
        ld d,7
        ld a,MIXER1
        call w1
        ld a,7
        out (AYSEL),a
        ld a,TABLE/256
        ld i,a
        im 2
        ei
        ret

; chip 2: hardware register D := A. Uses BC.
w2:     ld bc,SEL
        out (c),d
        ld c,DAT
        out (c),a
        ret
; chip 1: register D := A.
w1:     push af
        ld a,d
        out (AYSEL),a
        pop af
        out (AYDAT),a
        ret

; the six volumes to the two chips
volumes:
        ld hl,lvl
        ld d,R2+8
.two:   ld a,(hl)
        call w2
        inc hl
        inc d
        ld a,d
        cp R2+11
        jr nz,.two
        ld d,8
.one:   ld a,(hl)
        call w1
        inc hl
        inc d
        ld a,d
        cp 11
        jr nz,.one
        ret

irq:    push af
        push bc
        push de
        push hl
        ld bc,SEL
        in e,(c)                ; the chosen register, put back at the end
        push de
        ld a,R2+7
        out (c),a
        ld c,DAT
        in a,(c)
        inc a                   ; $FF: a report has quietened chip 2
        jp z,report
        ld a,(on)
        or a
        jp z,stop
        ld hl,(ticks)
        inc hl
        ld (ticks),hl
        ld hl,count
        dec (hl)
        jr nz,effect
        ld (hl),STEPF
        call play
effect: ld a,(bang)
        or a
        jr z,fall
        dec a
        jr nz,.going
        ld a,2                  ; start it: deep noise, slow to die
        ld (bang),a
        ld d,R2+6
        ld a,31
        call w2
        ld a,15
        ld (lvl+2),a
        ld hl,$0103             ; mask 3, falls 1
        ld (drum+1),hl
        jr fall
.going: ld a,(lvl+2)
        or a
        jr nz,fall
        ld (bang),a
fall:   ld hl,lvl
        ld de,decays
        ld b,6
.v:     ld a,(de)
        ld c,a                  ; the floor
        inc de
        ld a,(de)               ; the mask
        inc de
        push hl
        ld hl,ticks
        and (hl)
        pop hl
        jr nz,.next
        ld a,c
        cp (hl)
        jr nc,.next             ; at the floor already
        ld a,(hl)
        ex de,hl
        sub (hl)
        ex de,hl
        jr c,.floor
        cp c
        jr nc,.set
.floor: ld a,c
.set:   ld (hl),a
.next:  inc de
        inc hl
        djnz .v
        call volumes
        pop de
        jr leave

report: ld d,SPEEDAPP
        ld bc,SEL
        out (c),d
        ld c,DAT
        in a,(c)
        ld d,SPEEDR
        call w2
        ld d,OFFSETR            ; a value commits on its high byte: low, high, low, high
.cam:   xor a
        call w2
        inc d
        ld a,d
        cp OFFSETR+4
        jr nz,.cam
stop:   im 1
        xor a
        ld (on),a
        ld hl,lvl
        ld b,6
.z:     ld (hl),a
        inc hl
        djnz .z
        call volumes
        pop de
leave:  ld bc,SEL
        out (c),e               ; the chosen register as it was
        ld a,7
        out (AYSEL),a           ; chip 1's select left on the mixer
        pop hl
        pop de
        pop bc
        pop af
        jp STOCKIRQ

; ---- one step of the tune ----
play:   ld a,(step)
        inc a
        and STEPS-1
        ld (step),a
        ld c,a
        and 15
        ld (tick16),a
        ld a,c
        rrca
        rrca
        rrca
        rrca
        and 7
        ld (bar),a
        ld hl,tune
        call atstep
        or a
        jr z,.harm
        inc a
        jr z,.tuneoff
        dec a
        ld d,R2+0
        call tone2
        ld a,14
        jr .tunev
.tuneoff: xor a
.tunev: ld (lvl),a
.harm:  ld hl,harmony
        call atstep
        or a
        jr z,.bass
        ld d,R2+2
        call tone2
        ld a,11
        ld (lvl+1),a
.bass:  ld hl,basspat
        call attick
        cp 255
        jr z,.chord
        push af
        ld hl,roots
        call atbar
        pop bc
        add a,b
        ld d,0
        call tone1
        ld a,13
        ld (lvl+3),a
.chord: ld a,(tick16)
        and 3
        cp 2                    ; the off beats
        jr nz,.drum
        ld hl,chordlo
        call atbar
        ld d,2
        call tone1
        ld hl,chordhi
        call atbar
        ld d,4
        call tone1
        ld a,11
        ld (lvl+4),a
        dec a
        ld (lvl+5),a
.drum:  ld a,(bang)
        or a
        ret nz
        ld hl,beat
        ld a,(bar)
        cp 7
        jr nz,.pat
        ld hl,fill
.pat:   call attick
        or a
        ret z
        dec a
        ld c,a
        add a,a
        add a,c                 ; x 3
        ld c,a
        ld b,0
        ld hl,kit
        add hl,bc
        ld a,(hl)               ; noise period
        inc hl
        ld d,R2+6
        call w2
        ld a,(hl)               ; volume
        ld (lvl+2),a
        inc hl
        ld a,(hl)               ; how fast it dies
        ld (drum+2),a
        xor a
        ld (drum+1),a
        ret

atbar:  ld a,(bar)
        jr at
attick: ld a,(tick16)
        jr at
atstep: ld a,(step)
at:     ld c,a
        ld b,0
        add hl,bc
        ld a,(hl)
        ret

; A = note, D = the tone's first register: chip 2 (tone2) or chip 1 (tone1)
tone2:  call period
        ld a,l
        call w2
        inc d
        ld a,h
        jp w2
tone1:  call period
        ld a,l
        call w1
        inc d
        ld a,h
        jp w1
period: dec a
        add a,a
        ld c,a
        ld b,0
        ld hl,periods
        add hl,bc
        ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a
        ret

; ---- the music ----
; notes: 1 = C2, chromatic. 0: carry on. 255: stop the note.
oct3    equ 13
oct4    equ 25
oct5    equ 37
oct6    equ 49
_c      equ 0
_d      equ 2
_e      equ 4
_f      equ 5
_g      equ 7
_gs     equ 8
_a      equ 9
_b      equ 11
; periods for the sound chips' 1.764 MHz clock (clock / 16 / frequency), C2 to B6
periods:
        dw 1686,1591,1502,1417,1338,1263,1192,1125,1062,1002,946,893
        dw 843,796,751,709,669,631,596,563,531,501,473,446
        dw 421,398,375,354,334,316,298,281,265,251,237,223
        dw 211,199,188,177,167,158,149,141,133,125,118,112
        dw 105,99,94,89,84,79,74,70,66,63,59,56

; the tune, a bar a line. Am F C G, Am F G E
tune:
        db oct4+_a,0,oct5+_c,0, oct5+_e,0,0,0, oct5+_d,0,oct5+_c,0, oct4+_b,0,oct5+_c,0
        db oct4+_a,0,oct5+_c,0, oct5+_f,0,0,0, oct5+_e,0,oct5+_d,0, oct5+_c,0,oct4+_a,0
        db oct4+_g,0,oct5+_c,0, oct5+_e,0,0,0, oct5+_g,0,oct5+_e,0, oct5+_d,0,oct5+_c,0
        db oct5+_d,0,0,0, oct4+_b,0,oct5+_d,0, oct5+_g,0,oct5+_f,0, oct5+_e,0,oct5+_d,0
        db oct5+_e,0,0,oct5+_a, 0,0,oct5+_e,0, oct5+_a,0,oct5+_g,0, oct5+_e,0,oct5+_d,0
        db oct5+_f,0,0,oct5+_a, 0,0,oct5+_f,0, oct6+_c,0,oct5+_a,0, oct5+_g,0,oct5+_f,0
        db oct5+_g,0,0,oct5+_b, 0,0,oct5+_g,0, oct6+_d,0,oct5+_b,0, oct5+_a,0,oct5+_g,0
        db oct5+_gs,0,oct5+_b,0, oct6+_e,0,0,0, oct6+_d,0,oct5+_b,0, oct5+_gs,0,oct5+_e,255
harmony:
        db oct4+_e,0,oct4+_a,0, oct5+_c,0,0,0, oct4+_b,0,oct4+_a,0, oct4+_gs,0,oct4+_a,0
        db oct4+_f,0,oct4+_a,0, oct5+_c,0,0,0, oct5+_c,0,oct4+_a,0, oct4+_a,0,oct4+_f,0
        db oct4+_e,0,oct4+_g,0, oct5+_c,0,0,0, oct5+_e,0,oct5+_c,0, oct4+_b,0,oct4+_g,0
        db oct4+_b,0,0,0, oct4+_g,0,oct4+_b,0, oct5+_d,0,oct5+_d,0, oct5+_c,0,oct4+_b,0
        db oct5+_c,0,0,oct5+_e, 0,0,oct5+_c,0, oct5+_e,0,oct5+_e,0, oct5+_c,0,oct4+_b,0
        db oct5+_c,0,0,oct5+_f, 0,0,oct5+_c,0, oct5+_a,0,oct5+_f,0, oct5+_e,0,oct5+_c,0
        db oct5+_d,0,0,oct5+_g, 0,0,oct5+_d,0, oct5+_b,0,oct5+_g,0, oct5+_f,0,oct5+_d,0
        db oct5+_e,0,oct5+_gs,0, oct5+_b,0,0,0, oct5+_b,0,oct5+_gs,0, oct5+_e,0,oct4+_b,0
; the bass: what is added to the bar's root at each step (an octave jump); 255: carry on
basspat: db 0,255,12,255, 0,255,12,255, 0,255,12,255, 0,255,7,12
roots:  db _a+1,_f+1,oct3+_c,_g+1, _a+1,_f+1,_g+1,_e+1
chordlo: db oct4+_c,oct3+_a,oct4+_e,oct3+_b, oct4+_c,oct3+_a,oct3+_b,oct3+_gs
chordhi: db oct4+_e,oct4+_c,oct4+_g,oct4+_d, oct4+_e,oct4+_c,oct4+_d,oct3+_b
; drums: 1 kick, 2 snare, 3 hat
beat:   db 1,0,3,0, 2,0,3,0, 1,0,3,1, 2,0,3,3
fill:   db 1,0,2,0, 1,2,2,0, 2,1,2,2, 2,2,2,2
; noise period, volume, how much it falls each frame
kit:    db 31,15,2
        db 9,14,2
        db 2,9,3
end:
        ASSERT end <= TABLE
        SAVEBIN "showcase-player.bin",$F800,end-$F800
