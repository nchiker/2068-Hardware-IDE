; scld2-colours: the demo for the SCLD 2. First all 256 colours, 16 across by 16 down; SPACE shows 16 colours
; in bars; SPACE again goes back to the stock picture. Video RAM is drawn through slot 5 ($A000).
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs scld2-colours

SLOT5   equ $15
MODE    equ $41
WINDOW  equ $A000
FIRSTBANK equ $E0

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: new video
        call findpart
        jp nz,absent

        ld bc,MODE*256+2        ; 256 colours: one byte a pixel, 32 lines a bank
        call setreg
        ld e,0                  ; picture line 0-191
        ld a,FIRSTBANK
        ld (bank),a
.bank:  call showbank
        ld hl,WINDOW
.line:  ld a,e                  ; the row of the grid is line / 12; its colours start at row * 16
        ld d,-1
.div:   inc d
        sub 12
        jr nc,.div
        ld a,d
        add a,a
        add a,a
        add a,a
        add a,a
        ld d,a
        ld b,0                  ; 256 pixels: colour = row start + x / 16
.pixel: ld a,l
        rrca
        rrca
        rrca
        rrca
        and 15
        or d
        ld (hl),a
        inc hl
        djnz .pixel
        inc e
        ld a,e
        and 31
        jr nz,.line
        ld a,(bank)
        inc a
        ld (bank),a
        cp FIRSTBANK+6
        jr nz,.bank
        call space

        ld bc,MODE*256+1        ; 16 colours: two pixels a byte, 128 bytes a line, 3 banks
        call setreg
        ld a,FIRSTBANK
        ld (bank),a
.bars:  call showbank
        ld hl,WINDOW
.byte:  ld a,l                  ; 16 bars, 8 bytes wide: colour (low 7 bits of the address) / 8, in both halves
        and $7F
        rrca
        rrca
        rrca
        and 15
        ld d,a
        add a,a
        add a,a
        add a,a
        add a,a
        or d
        ld (hl),a
        inc hl
        ld a,h
        cp WINDOW/256+$20
        jr nz,.byte
        ld a,(bank)
        inc a
        ld (bank),a
        cp FIRSTBANK+3
        jr nz,.bars
        call space

        ld bc,MODE*256          ; the stock picture, and slot 5 back to the stock machine
        call setreg
        ld bc,SLOT5*256+$FF
        call setreg
        ld hl,donemsg
        ld de,$4000
        call print
        pop iy
        ret

absent: ld hl,nomsg
        ld de,$4000
        call print
        pop iy
        ret

showbank:
        ld a,(bank)
        ld c,a
        ld b,SLOT5
        jp setreg

space:  ld a,$7F                ; wait for SPACE to be let go, then pressed
        in a,($FE)
        rra
        jr nc,space
.down:  halt
        ld a,$7F
        in a,($FE)
        rra
        jr c,.down
        ret

bank:    db 0
donemsg: db "SCLD 2 DEMO DONE",0
nomsg:   db "NO SCLD 2 FITTED",0

        include "hw.inc"
        SAVEBIN "scld2-colours.bin", main, $-main
