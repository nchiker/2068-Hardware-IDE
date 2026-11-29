; The extension ROM bank, build step 1: it does nothing but step over the statement and return to BASIC.
; Shown in slot 1 ($2000-$3FFF) only while a command runs. While it is, the HOME ROM from $2000 up is hidden:
; call nothing there.
; LEAVEAT comes from the build (rom-ext/build.mjs): an address where the STOCK ROM happens to hold a RET. The way
; out ends just before it, so the instruction after the last OUT is that RET, read from the stock ROM.
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "stub.inc"

CHADD   equ $5C5D               ; where the ROM is reading
NUMBER  equ $0E                 ; marks a number's five hidden bytes
ENTER   equ $0D

        org $2000
        ds $2000, $FF

        org WAYIN
        STUB
        jp command              ; from here on the bytes are the bank's own

        org $2700
command:
        ; Move CH_ADD to the end of the statement: the first ':' outside a string, or the end of the line.
        ld hl,(CHADD)
        ld c,0                  ; 1 inside a string
next:   ld a,(hl)
        cp ENTER
        jr z,found
        cp NUMBER
        jr nz,text
        ld de,6
        add hl,de
        jr next
text:   cp '"'
        jr nz,other
        ld a,c
        xor 1
        ld c,a
        jr step
other:  cp ':'
        jr nz,step
        bit 0,c
        jr z,found
step:   inc hl
        jr next
found:  ld (CHADD),hl
        jp leave                ; the return address on the stack is the ROM's own end of statement

        org LEAVEAT-8
leave:  ld a,SLOT1
        out (SELECT),a
        ld a,STOCKBANK
        out (DATA),a
        ASSERT $ == LEAVEAT

        SAVEBIN "extension.bin", $2000, $2000
