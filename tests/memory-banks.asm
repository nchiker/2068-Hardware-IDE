; memory-banks: the test program for added memory (the lab's Added memory demo is BASIC, demos/memory.bas). Every bank gets its own mark through slot 5 ($A000), then all are
; read back, so two numbers sharing one bank would show. Slot 5 is the one safe under both ROMs (Leap's is
; reported, not verified). Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs memory-banks (tests/memory-banks.tap)

SLOT5   equ $15
BANKS   equ $18
WINDOW  equ $A000

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,1                  ; part bit 0: memory
        call findpart
        jr nz,absent
        ld a,BANKS
        call getreg
        or a
        jr z,absent
        ld (banks),a
        ld hl,title
        ld de,$4000
        call print
        ld hl,banksmsg
        ld de,$4040
        call print
        ld a,(banks)
        ld de,$4047
        call number

        ld e,0                  ; write every bank's number at both ends of it
.write: call choose
        ld a,e
        ld (WINDOW),a
        cpl
        ld (WINDOW+$1FFF),a
        inc e
        ld a,(banks)
        cp e
        jr nz,.write

        ld e,0                  ; then check them all
        ld l,0                  ; good ones
.check: call choose
        ld a,(WINDOW)
        cp e
        jr nz,.bad
        cpl
        ld h,a
        ld a,(WINDOW+$1FFF)
        cp h
        jr nz,.bad
        inc l
.bad:   inc e
        ld a,(banks)
        cp e
        jr nz,.check

        ld a,l
        push af
        ld hl,goodmsg
        ld de,$4060
        call print
        pop af
        ld de,$4067
        call number
        ld bc,SLOT5*256+$FF     ; slot 5 back to the stock machine
        call setreg
        pop iy
        ret

absent: ld hl,nomsg
        ld de,$4000
        call print
        pop iy
        ret

choose: ld b,SLOT5              ; show bank E in slot 5
        ld c,e
        jp setreg

banks:    db 0
title:    db "ADDED MEMORY, 8K BANKS",0
banksmsg: db "BANKS",0
goodmsg:  db "GOOD",0
nomsg:    db "NO ADDED MEMORY FITTED",0

        include "hw.inc"
        SAVEBIN "memory-banks.bin", main, $-main
