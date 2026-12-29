; scld2-colours: the demo for the SCLD 2. First 256 different colours, in four 8 x 8 blocks (red rises to the
; right, green downwards, each block has its own blue); SPACE: the same picture with the palette turning (the picture memory is not
; written again: only the 256 palette entries); SPACE shows 16 colours in bars; SPACE again goes back to the stock picture. A line of words
; at the top and the bottom of each, in black bands (letters by chip command 10, as scld2-modes does). Video RAM is drawn through slot 5 ($A000).
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs scld2-colours

SLOT5   equ $15
MODE    equ $41
ENTRY   equ $42
COLOUR  equ $43
WINDOW  equ $A000
FIRSTBANK equ $E0
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53
LETTERCMD equ 10

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: new video
        call findpart
        jp nz,absent
        xor a                   ; a black border: in the SCLD 2 modes it is this program's palette entry of the border colour
        out ($FE),a

        call cube               ; give the 256 entries 256 different colours (entry = RRRGGGBB)
        ld bc,MODE*256+2        ; 256 colours: one byte a pixel, 32 lines a bank
        call setreg
        ld e,0                  ; picture line 0-191
        ld a,FIRSTBANK
        ld (bank),a
.bank:  call showbank
        ld hl,WINDOW
.line:  ; D = this line's part of the colour: green = (line mod 96) / 12, and blue's high bit for the lower blocks
        ld a,e
        ld c,0
        cp 96
        jr c,.upper
        sub 96
        ld c,2
.upper: ld d,-1
.div:   inc d
        sub 12
        jr nc,.div
        add a,12                ; line within the square, 0-11: the last one is a black gap
        ld b,a
        ld a,d
        add a,a
        add a,a
        or c
        ld d,a
        ld a,b
        cp 11
        ld b,0                  ; 256 pixels
        jr z,.gapline
.pixel: ld a,l
        and 15
        cp 15                   ; the last pixel of a square is a black gap
        ld a,0
        jr z,.put
        ld a,l                  ; red = (x / 16) mod 8, into bits 5-7
        and $70
        add a,a
        or d
        bit 7,l                 ; the right-hand blocks have blue's low bit
        jr z,.put
        or 1
.put:   ld (hl),a
        inc hl
        djnz .pixel
        jr .done
.gapline:
        ld (hl),0
        inc hl
        djnz .gapline
.done:  inc e
        ld a,e
        and 31
        jr nz,.line
        ld a,(bank)
        inc a
        ld (bank),a
        cp FIRSTBANK+6
        jp nz,.bank
        ld bc,WSEL*256+0        ; window 0: the whole screen, for the letters
        call setreg
        ld a,255                ; white in the cube
        ld (ink),a
        ld hl,title1
        ld de,$0000             ; D = row, E = column
        call text
        ld hl,words1
        ld de,$1700
        call text
        call space

        ld hl,title2            ; the same picture, new words; then only the palette is written
        ld de,$0000
        call text
        ld hl,words2
        ld de,$1700
        call text
.up:    ld a,$7F                ; wait for SPACE to be let go
        in a,($FE)
        rra
        jr nc,.up
        xor a
        ld (rot),a
.spin:  halt
        call rotate
        ld a,(rot)
        add a,3
        ld (rot),a
        ld a,$7F
        in a,($FE)
        rra
        jr c,.spin
        call cube               ; the 256 entries as they were

        call stock16            ; entries 0-15 back to the stock colours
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
        ld a,15                 ; white in the 16
        ld (ink),a
        ld hl,title3
        ld de,$0000
        call text
        ld hl,words3
        ld de,$1700
        call text
        call space

        ld bc,MODE*256          ; the stock picture, and slot 5 back to the stock machine
        call setreg
        ld bc,SLOT5*256+$FF
        call setreg
        ld a,($5C48)            ; BASIC's border again (BORDCR)
        rrca
        rrca
        rrca
        and 7
        out ($FE),a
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

; Entry n := n read as RRRGGGBB. Three writes an entry; the chip steps on by itself.
cube:   ld bc,ENTRY*256
        call setreg
        ld a,COLOUR
        out (SELECT),a
        ld e,0
.entry: call onecolour
        inc e
        jr nz,.entry
        ret
; Entries 1-254 take the colours of the entries (rot+1)... : the palette turns, entries 0 and 255 (the black bands and the letters) stay.
rotate: ld bc,ENTRY*256+1
        call setreg
        ld a,COLOUR
        out (SELECT),a
        ld a,(rot)
        inc a
        ld e,a
        ld d,254
.entry: call onecolour
        inc e
        dec d
        jr nz,.entry
        ret
; The next entry := colour E read as RRRGGGBB (DATA is selected).
onecolour:
        ld a,e                  ; red: bits 5-7
        rlca
        rlca
        rlca
        and 7
        call eighth
        ld a,e                  ; green: bits 2-4
        rrca
        rrca
        and 7
        call eighth
        ld a,e                  ; blue: bits 0-1, steps of 85
        and 3
        ld b,a
        add a,a
        add a,a
        or b                    ; x * 5
        ld b,a
        add a,a
        add a,a
        add a,a
        add a,a
        or b                    ; x * 85
        out (DATA),a
        ret
eighth: ld hl,levels            ; write level A (0-7) of red or green
        add a,l
        ld l,a
        adc a,h
        sub l
        ld h,a
        ld a,(hl)
        out (DATA),a
        ret

stock16:
        ld bc,ENTRY*256
        call setreg
        ld a,COLOUR
        out (SELECT),a
        ld hl,stockrgb
        ld b,48
.byte:  ld a,(hl)
        out (DATA),a
        inc hl
        djnz .byte
        ret

levels:  db 0,36,73,109,146,182,219,255
stockrgb:                       ; red, green, blue of the 16 stock colours, as the lab draws them
        db 0,0,0, 0,0,205, 205,0,0, 205,0,205, 0,205,0, 0,205,205, 205,205,0, 205,205,205
        db 0,0,0, 0,0,255, 255,0,0, 255,0,255, 0,255,0, 0,255,255, 255,255,0, 255,255,255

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

; The zero-ended text at HL from column E of row D, each letter told in full (command 10), ink (ink), paper 0.
text:   ld a,(hl)
        or a
        ret z
        push hl
        push de
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,(CHARS)
        add hl,bc
        ld a,16
        call setparam
        ld b,8
        ld c,DATA
        otir
        pop de
        ld a,e
        out (DATA),a            ; 24: column
        ld a,d
        out (DATA),a            ; 25: row
        ld a,(ink)
        out (DATA),a            ; 26: ink
        xor a
        out (DATA),a            ; 27: paper
        out (DATA),a            ; 28: flags
        ld a,LETTERCMD
        ld c,a
        ld b,CMD
        call setreg
        inc e
        pop hl
        inc hl
        jr text
; The parameter index := A, then DATA is left selected.
setparam:
        push bc
        ld c,a
        ld b,PINDEX
        call setreg
        pop bc
        ld a,PDATA
        out (SELECT),a
        ret

bank:    db 0
ink:     db 0
rot:     db 0
title1:  db "256 COLOURS AT ONCE: SCLD 2     ",0
words1:  db "Mode 2: one byte a dot. SPACE   ",0
title2:  db "NOTHING IS DRAWN AGAIN          ",0
words2:  db "Only the palette turns. SPACE   ",0
title3:  db "MODE 1: 24K OF MEMORY, NOT 48K  ",0
words3:  db "Half the memory. SPACE: end    ",0
donemsg: db "SCLD 2 DEMO DONE",0
nomsg:   db "NO SCLD 2 FITTED",0

        include "hw.inc"
        SAVEBIN "scld2-colours.bin", main, $-main
