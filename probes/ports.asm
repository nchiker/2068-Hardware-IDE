; ports: does anything on a real TS2068 answer or react to the two ports proposed for new hardware,
; $27 and $2F? (docs/HARDWARE_CONTROL.md). With nothing plugged in, we expect nothing.
; For each port it shows:
;   - what reads return with four different high address bytes, read before anything is written;
;   - whether a written value reads back (something there is storing it);
;   - whether writing disturbed: ports $F4 and $FF, a sound chip register, or RAM and the screen.
; A control first runs the same read-back test on the sound chip, which DOES store values, to show the test can
; tell. The border, sounds and a printer cannot be checked by the program: watch and listen.
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs ports

CHARS   equ $5C36
AYSEL   equ $F5
AYDAT   equ $F6
        IFDEF SECOND            ; node probes/build.mjs ports2: two spare candidates (2026-12-01)
SELECT  equ $37
DATA    equ $6F
        ELSE
SELECT  equ $27
DATA    equ $2F
        ENDIF
SUMFROM equ $4000               ; screen and system area summed before and after (nothing is printed between)
SUMLEN  equ $2000
AYREG   equ 0                   ; tone period: changing it is silent with the channel's volume at 0
AYMARK  equ $5A

        DEVICE ZXSPECTRUM48
        org $8000

main:   di
        push iy
        push ix
        ld (oldsp),sp
        ld sp,$9600
        ld hl,$4000             ; clear the picture
        ld de,$4001
        ld bc,6143
        ld (hl),0
        ldir
        ld hl,$5800
        ld de,$5801
        ld bc,767
        ld (hl),$38
        ldir

        ; ---- control: the sound chip stores what is written ------------------------------------------
        ld a,AYREG
        out (AYSEL),a
        ld c,AYDAT
        call echotest
        ld (control),a

        ; ---- the two candidate ports -------------------------------------------------------------------
        ld c,SELECT
        ld ix,rec0
        call probe
        ld c,DATA
        ld ix,rec1
        call probe

        call report
        ld sp,(oldsp)
        pop ix
        pop iy
        ei
        ret

; record: 4 reads, echo, f4ok, ffok, ayok, ramok
R_READS equ 0
R_ECHO  equ 4
R_F4    equ 5
R_FF    equ 6
R_AY    equ 7
R_RAM   equ 8
RECLEN  equ 9

; C = port, IX = record
probe:  ld hl,highs             ; read first, with high address bytes 00 40 80 FF
        push ix
        pop de
        ld b,4
pr1:    push bc
        ld b,(hl)
        in a,(c)
        ld (de),a
        pop bc
        inc hl
        inc de
        djnz pr1

        in a,($F4)
        ld (was_f4),a
        in a,($FF)
        ld (was_ff),a
        ld a,AYREG              ; leave the sound chip with a known register chosen and a known value in it
        out (AYSEL),a
        ld a,AYMARK
        out (AYDAT),a
        push bc
        call sum
        ld (was_sum),hl
        pop bc

        call echotest           ; writes 55 AA 00 FF to the port and reads each back
        ld (ix+R_ECHO),a
        ld hl,values            ; and again with high address bytes, in case the high byte matters to something
        ld b,4
pr2:    push bc
        ld a,(hl)
        ld b,a
        out (c),a
        pop bc
        inc hl
        djnz pr2

        push bc
        call sum
        ld de,(was_sum)
        or a
        sbc hl,de
        pop bc
        ld a,0
        jr nz,pr3
        inc a
pr3:    ld (ix+R_RAM),a
        in a,($F4)
        ld hl,was_f4
        call same
        ld (ix+R_F4),a
        in a,($FF)
        ld hl,was_ff
        call same
        ld (ix+R_FF),a
        in a,(AYDAT)            ; same register still chosen, same value still in it?
        ld hl,aymark
        call same
        ld (ix+R_AY),a
        ret

; A = 1 if A equals (HL)
same:   cp (hl)
        ld a,1
        ret z
        xor a
        ret

; Write each of 55 AA 33 CC to port C (high byte 0) and read it back. A = how many came back as written.
; (No 00 or FF: a port with nothing on it can read as either.)
echotest:
        push bc
        ld hl,values
        ld d,4
        ld e,0
et1:    ld b,0
        ld a,(hl)
        out (c),a
        in a,(c)
        cp (hl)
        jr nz,et2
        inc e
et2:    inc hl
        dec d
        jr nz,et1
        ld a,e
        pop bc
        ret

sum:    ld hl,0
        ld de,SUMFROM
        ld bc,SUMLEN
su1:    ld a,(de)
        add a,l
        ld l,a
        jr nc,su2
        inc h
su2:    inc de
        dec bc
        ld a,b
        or c
        jr nz,su1
        ret

; ---- the report -------------------------------------------------------------------------------------
report: ld bc,$0000 : ld hl,s_title : call textat
        ld bc,$0200 : ld hl,s_control : call textat
        ld a,(control)
        add a,'0'
        call pchar
        ld hl,s_of4
        call pstr
        ld a,(control)          ; the chip keeps only 8 bits of register 0, so all four must come back
        cp 4
        ld hl,s_canTell
        jr z,rp0
        ld hl,s_cannot
rp0:    ld bc,$0300
        call textat
        ld ix,rec0
        ld b,5
        ld hl,s_port27
        call block
        ld ix,rec1
        ld b,13
        ld hl,s_port2f
        call block
        ld bc,$1500
        ld hl,s_watch
        call textat
        ret

; B = first row, HL = heading, IX = record
block:  ld c,0
        call textat
        inc b
        ld c,0
        ld hl,s_reads
        call textat
        ld l,(ix+0) : ld a,l : call hexsp
        ld a,(ix+1) : call hexsp
        ld a,(ix+2) : call hexsp
        ld a,(ix+3) : call hexsp
        inc b
        ld c,0
        ld hl,s_echo
        call textat
        ld a,(ix+R_ECHO)
        add a,'0'
        call pchar
        ld hl,s_of4
        call pstr
        inc b
        ld hl,s_f4
        ld a,(ix+R_F4)
        call line
        ld hl,s_ff
        ld a,(ix+R_FF)
        call line
        ld hl,s_ay
        ld a,(ix+R_AY)
        call line
        ld hl,s_ram
        ld a,(ix+R_RAM)
line:   ld c,0
        push af
        call textat
        pop af
        or a
        ld hl,s_same
        jr nz,ln1
        ld hl,s_changed
ln1:    call pstr
        inc b
        ret

locate: push af
        ld a,b
        and $18
        or $40
        ld (pos+1),a
        ld a,b
        and 7
        rrca : rrca : rrca
        or c
        ld (pos),a
        pop af
        ret
textat: call locate
pstr:   ld a,(hl)
        inc hl
        or a
        ret z
        call pchar
        jr pstr
pchar:  push af
        push bc
        push de
        push hl
        ld l,a
        ld h,0
        add hl,hl : add hl,hl : add hl,hl
        ld de,(CHARS)
        add hl,de
        ld de,(pos)
        ld b,8
pc1:    ld a,(hl)
        ld (de),a
        inc hl
        inc d
        djnz pc1
        ld hl,pos
        inc (hl)
        pop hl
        pop de
        pop bc
        pop af
        ret
hexsp:  push af
        rrca : rrca : rrca : rrca
        call nibble
        pop af
        call nibble
        ld a,' '
        jp pchar
nibble: push af
        and 15
        add a,'0'
        cp '9'+1
        jr c,nb1
        add a,7
nb1:    call pchar
        pop af
        ret

highs:  db $00,$40,$80,$FF
values: db $55,$AA,$33,$CC
aymark: db AYMARK
        IFDEF SECOND
s_title:   db "HW LAB PORT CHECK 2",0
        ELSE
s_title:   db "HW LAB PORT CHECK 1",0
        ENDIF
s_control: db "CONTROL, SOUND CHIP  ",0
s_of4:     db " OF 4",0
s_canTell: db "THE TEST CAN SEE A STORE",0
s_cannot:  db "CONTROL FAILED - DO NOT TRUST",0
        IFDEF SECOND
s_port27:  db "PORT $37",0
s_port2f:  db "PORT $6F",0
        ELSE
s_port27:  db "PORT $27",0
s_port2f:  db "PORT $2F",0
        ENDIF
s_reads:   db " READS     ",0
s_echo:    db " READBACK  ",0
s_f4:      db " PORT F4   ",0
s_ff:      db " PORT FF   ",0
s_ay:      db " SOUND REG ",0
s_ram:     db " MEMORY    ",0
s_same:    db "UNCHANGED",0
s_changed: db "CHANGED",0
s_watch:   db "BORDER OR SOUND CHANGE? SAY SO",0
control:   db 0
rec0:      ds RECLEN
rec1:      ds RECLEN
was_f4:    db 0
was_ff:    db 0
was_sum:   dw 0
oldsp:     dw 0
pos:       dw 0
codeend:
        assert codeend < $9400
        savebin "ports.bin",$8000,codeend-$8000
