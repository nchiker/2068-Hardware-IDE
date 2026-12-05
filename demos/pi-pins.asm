; pi-pins: the demo for the Raspberry Pi part (docs/PI_HARDWARE.md). Written for TS2068 Hardware Lab (MIT).
; Wiring: an LED with its resistor on each of GPIO 16-23; a button from GPIO 24 to ground.
; It counts in binary on the LEDs, waits while the button is held, shows the Pi's clock and temperature, and
; stops on SPACE, leaving every pin alone again.
; Build: node probes/build.mjs pi-pins

CHARS   equ $5C36
SELECT  equ $27
DATA    equ $2F
SCRATCH equ $02
INVERT  equ $03
PARTS   equ $04
PIPART  equ 5                   ; bit in register $04
PISTAT  equ $A1
PICTL   equ $A2
DIR2    equ $A6                 ; GPIO 16-23
OUT2    equ $AA
IN3     equ $AF                 ; GPIO 24-31
UP3     equ $B3
LATCH   equ $B8
HOURS   equ $B9
TEMP    equ $BC
BUTTON  equ 0                   ; bit of IN3: GPIO 24
FRAMES_PER_STEP equ 12

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ; ---- is it there? (HARDWARE_CONTROL.md, "Finding out whether it is there") ----------------------
        xor a
        out (SELECT),a
        in a,(DATA)
        cp $4C
        jp nz,absent
        in a,(SELECT)
        or a
        jp nz,absent
        ld d,$35
        call echo
        jp nz,absent
        ld d,$CA
        call echo
        jp nz,absent
        ld a,PARTS
        call getreg
        bit PIPART,a
        jp z,absent

        ld hl,title
        ld de,$4000
        call print
        ld hl,captionmsg        ; the one line of explanation, under the title
        ld de,$4020
        call print
        ld a,PISTAT
        call getreg
        ld hl,realmsg
        bit 1,a
        jr nz,.shown
        ld hl,pretmsg
.shown: ld de,$4040
        call print

        ; ---- GPIO 16-23 out, GPIO 24 in with its pull-up, then pins on --------------------------------
        ld bc,DIR2*256+$FF
        call setreg
        ld bc,UP3*256+1
        call setreg
        ld bc,PICTL*256+1
        call setreg

        ld e,0                  ; the count
loop:   ld b,OUT2
        ld c,e
        call setreg
        ld hl,countmsg
        ld de,$4080
        call print
        ld a,(count)
        ld de,$4087
        call number

        ld bc,LATCH*256
        call setreg
        ld hl,timemsg
        ld de,$40A0
        call print
        ld a,HOURS
        ld de,$40A7
        call showtwo
        ld a,HOURS+1
        ld de,$40AA
        call showtwo
        ld a,HOURS+2
        ld de,$40AD
        call showtwo
        ld hl,tempmsg
        ld de,$40C0
        call print
        ld a,TEMP
        ld de,$40C7
        call shownum

        ld b,FRAMES_PER_STEP
.wait:  halt
        djnz .wait
        ld a,$7F                ; SPACE stops
        in a,($FE)
        rra
        jr nc,stop
        ld a,IN3
        call getreg
        bit BUTTON,a            ; low while the button is held
        ld a,(count)
        jr z,.held
        inc a
.held:  ld (count),a
        ld e,a
        jr loop

stop:   ld bc,PICTL*256         ; leave every pin alone
        call setreg
        ld hl,donemsg
        ld de,$4800
        call print
        pop iy
        ret

absent: ld hl,nomsg
        ld de,$4000
        call print
        pop iy
        ret

; Write D to the scratch register; Z if it and its inverse read back.
echo:   ld b,SCRATCH
        ld c,d
        call setreg
        ld a,SCRATCH
        call getreg
        cp d
        ret nz
        ld a,INVERT
        call getreg
        cpl
        cp d
        ret

setreg: ld a,b                  ; register B := C
        out (SELECT),a
        ld a,c
        out (DATA),a
        ret
getreg: out (SELECT),a          ; A := register A
        in a,(DATA)
        ret

cls:    ld hl,$4000
        ld de,$4001
        ld bc,6143
        ld (hl),0
        ldir
        ld hl,$5800
        ld de,$5801
        ld bc,767
        ld (hl),$38
        ldir
        ret

showtwo:                        ; register A (under 100) as two digits
        call getreg
        jr number.tens
shownum:
        call getreg
; A as three digits at screen address DE.
number: ld c,100
        call digit
.tens:  ld c,10
        call digit
        add a,'0'
        jr putc
digit:  ld b,'0'-1
.sub:   inc b
        sub c
        jr nc,.sub
        add a,c
        push af
        ld a,b
        call putc
        pop af
        ret

; The zero-ended text at HL, at screen address DE (within one third of the screen).
print:  ld a,(hl)
        or a
        ret z
        call putc
        inc hl
        jr print

; Character A at DE, using the ROM's own characters; DE moves right.
putc:   push hl
        push de
        push bc
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,(CHARS)
        add hl,bc
        ld b,8
.row:   ld a,(hl)
        ld (de),a
        inc hl
        inc d
        djnz .row
        pop bc
        pop de
        pop hl
        inc de
        ret

count:    db 0
title:    db "RASPBERRY PI PINS",0
captionmsg: db "Pins 16-23 count. SPACE stops.",0
realmsg:  db "REAL PINS",0
pretmsg:  db "PRETEND PINS",0
nomsg:    db "NO PI HARDWARE FITTED",0
countmsg: db "COUNT",0
timemsg:  db "TIME     :  :",0
tempmsg:  db "TEMP C",0
donemsg:  db "STOPPED. PINS RELEASED.",0

        SAVEBIN "pi-pins.bin", main, $-main
