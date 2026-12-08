; A third command bank, for tests/commands-more.mjs only: does the gate keep every register through a stock call and
; a call to another bank (which calls stock again)? And which bank wins a name two banks have?
        DEVICE NOSLOT64K
        include "lib.inc"
FARENTRY  equ $2100             ; the routine in the bank after the standard ones (bank 5: commands-probe-f3.asm)
SEEN      equ $F000             ; where the registers are written, 8 bytes each time

        BANKHEADER names, 1
names:  db "probe",0
        dw probe
        db "put",0              ; bank $F0 has this name too: it must win
        dw probe
        db 0

        MACRO PATTERN
        ld hl,$5AC3             ; A and the flags
        push hl
        pop af
        ld bc,$1234
        ld de,$5678
        ld hl,$9ABC
        ENDM
        MACRO NOTE where
        ld (where+6),hl
        push af
        pop hl
        ld (where),hl
        ld (where+2),bc
        ld (where+4),de
        ENDM

probe:  call ends
        PATTERN
        CALLSTOCK LEAVEAT       ; a stock RET: it changes nothing
        NOTE SEEN
        PATTERN
        FARCALL 5, FARENTRY      ; bank 5: the next probe
        NOTE SEEN+8
        DONE

        include "gate.inc"
        ds $4000-$, $FF
        SAVEBIN "commands-probe-f2.bin", $2000, $2000
