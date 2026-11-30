; The fourth command bank, for tests/commands-more.mjs only: reached by a call from bank $F2.
        DEVICE NOSLOT64K
        include "lib.inc"
NESTED    equ $F010

        BANKHEADER names, 1
names:  db 0

        ds $2100-$, $FF
; Note what arrived; call stock from here (so: bank to bank to stock and all the way back); change every register.
far:    ld (NESTED+6),hl
        push af
        pop hl
        ld (NESTED),hl
        ld (NESTED+2),bc
        ld (NESTED+4),de
        CALLSTOCK LEAVEAT
        ld hl,$A53C
        push hl
        pop af
        ld bc,$4321
        ld de,$8765
        ld hl,$CBA9
        ret

        include "gate.inc"
        ds $4000-$, $FF
        SAVEBIN "commands-probe-f3.bin", $2000, $2000
