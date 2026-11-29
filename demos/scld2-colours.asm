; scld2-colours: the demo for the SCLD 2. First 256 different colours, in four 8 x 8 blocks (red rises to the
; right, green downwards, each block has its own blue); SPACE shows 16 colours in bars; SPACE again goes back to the stock picture. Video RAM is drawn through slot 5 ($A000).
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs scld2-colours

SLOT5   equ $15
MODE    equ $41
ENTRY   equ $42
COLOUR  equ $43
WINDOW  equ $A000
FIRSTBANK equ $E0

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: new video
        call findpart
        jp nz,absent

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
        call space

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

; Entry n := n read as RRRGGGBB. Three writes an entry; the chip steps on by itself.
cube:   ld bc,ENTRY*256
        call setreg
        ld a,COLOUR
        out (SELECT),a
        ld e,0
.entry: ld a,e                  ; red: bits 5-7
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
        inc e
        jr nz,.entry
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

bank:    db 0
donemsg: db "SCLD 2 DEMO DONE",0
nomsg:   db "NO SCLD 2 FITTED",0

        include "hw.inc"
        SAVEBIN "scld2-colours.bin", main, $-main
