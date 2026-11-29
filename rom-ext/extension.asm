; The extension ROM bank, build step 2: it calls stock ROM routines. For CAT, FORMAT, MOVE and ERASE written as
; CMD "text",expression it reads the expression as a whole number from 0 to 32767, then returns to BASIC. It does
; nothing with the number yet (step 3).
; Shown in slot 1 ($2000-$3FFF) only while a command runs. While it is, the HOME ROM from $2000 up is hidden:
; reach it only through the CALLROM chain below.
; LEAVEAT comes from the build (rom-ext/build.mjs): an address where the STOCK ROM happens to hold a RET. The way
; out ends just before it, so the instruction after the last OUT is that RET, read from the stock ROM.
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "stub.inc"

CHADD   equ $5C5D               ; where the ROM is reading
STKEND  equ $5C65               ; top of the calculator's number stack
ENTER   equ $0D

; Stock ROM (Technical Manual listing; the build checks the bytes at each).
CURCHAR equ $0018               ; A = the character at CHADD, past spaces
TEM6    equ $1BE5               ; read a numeric expression from CHADD onto the calculator's stack; A must be CURCHAR's
FP2BC   equ $3160               ; take it off, rounded: BC = its size; NZ if negative, carry if it does not fit
ENDSTMT equ $1AB9               ; the ROM's end of statement: the return address on the way in
TOOBIG  equ $90                 ; first byte of a stacked number this large or more: 32,768 and up

        org $2000
        ds $2000, $FF

        org WAYIN
        STUB
WAYBACK equ $-8                 ; the stub's last 8 bytes, which put this bank in slot 1: also the way back in
        jp arrive               ; from here on the bytes are the bank's own

        org $2700
; Both ways in end here. On the first, the top of the stack is the ROM's end of statement. Coming back from a ROM
; routine, it is the place in this bank to carry on at. HL and the flags the routine left are kept; A is not.
arrive: push af
        push hl
        ld hl,4
        add hl,sp
        ld a,(hl)
        cp low ENDSTMT
        jr nz,back
        inc hl
        ld a,(hl)
        cp high ENDSTMT
        jr nz,back
        pop hl
        pop af
        jp command
back:   pop hl
        pop af
        ret

command:
        push bc                 ; B: the command's token, for step 3
        ; CURCHAR then TEM6, with the stock ROM in place. The stack is a list of where to go: each RET takes the next.
        ld hl,evaluated         ; 4: carry on here
        push hl
        ld hl,WAYBACK           ; 3: this bank again
        push hl
        ld hl,TEM6              ; 2
        push hl
        ld hl,CURCHAR           ; 1
        push hl
        jp leave

evaluated:
        ld hl,(STKEND)          ; look before converting: the result is the 5 bytes below the top
        ld de,-5
        add hl,de
        ld a,(hl)
        cp TOOBIG               ; carry: small enough
        ccf
        sbc a,a                 ; $FF if too big, else 0
        ld e,a
        push de
        ld hl,converted
        push hl
        ld hl,WAYBACK
        push hl
        ld hl,FP2BC
        push hl
        jp leave

converted:                      ; flags are FP2BC's: switching back changes none
        pop de
        ld d,0                  ; D <> 0: negative, or it did not fit
        jr z,positive
        inc d
positive:
        jr nc,fits
        inc d
fits:   ld a,b                  ; the ROM keeps whole numbers up to 65535 in a short form that the first look lets
        and $80                 ; through: so check the result too
        or e
        or d
        jr nz,refuse
        ld hl,(CHADD)           ; nothing may follow the number in this statement
        ld a,(hl)
        cp ':'
        jr z,got
        cp ENTER
        jr nz,refuse
got:    pop de                  ; BC = the number. D = the token.
        jp leave                ; to the ROM's end of statement
refuse: pop de
        ld hl,IOERROR           ; the stock "invalid I/O device", raised with the stock ROM in place
        push hl
        jp leave

        org LEAVEAT-8
leave:  ld a,SLOT1
        out (SELECT),a
        ld a,STOCKBANK
        out (DATA),a
        ASSERT $ == LEAVEAT

        SAVEBIN "extension.bin", $2000, $2000
