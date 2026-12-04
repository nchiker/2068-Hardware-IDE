; An extra command bank, for tests/above-gate.mjs only (step E0): is code above the gate ($3046 up, ending by $3C88)
; usable? "*above" jumps into code at $3050, which runs, calls a stock routine, prints through stock, calls code
; ending at $3C88, and takes IM 2 interrupts whose handler (vector $3131) is also above the gate.
        DEVICE NOSLOT64K
        include "lib.inc"
NOTES     equ $F000             ; byte results
COUNT     equ $F020             ; interrupts handled
TABLE     equ $F100             ; IM 2 vector table, 257 bytes of $31, I = $F1

        BANKHEADER names, 1
names:  db "above",0
        dw abovecmd
        db 0

abovecmd: call ends
        jp upper

        include "gate.inc"

        org $3050
upper:  ld a,$A5
        ld (NOTES),a            ; code above the gate runs
        CALLSTOCK LEAVEAT       ; a stock call (a RET) from above the gate
        ld a,$B6
        ld (NOTES+1),a          ; and came back to the right place
        ld a,2
        CALLSTOCK CHOOSESTREAM   ; stock's stream select: stream 2, the upper screen
        ld a,'Z'
        CALLSTOCK PRINTA        ; PRINT through stock
        ld a,'Q'
        CALLSTOCK PRINTA
        call top                ; a routine that ends at the top of the area
        ld hl,TABLE
        ld de,TABLE+1
        ld bc,256
        ld (hl),$31
        ldir
        ld hl,0
        ld (COUNT),hl
        ld a,TABLE>>8
        ld i,a
        di
        im 2
        ei
        halt
        halt
        halt
        di
        im 1
        ld a,$D7
        ld (NOTES+3),a          ; back from the interrupts
        ei
        DONE

        org $3131
handler:push af
        push hl
        ld hl,(COUNT)
        inc hl
        ld (COUNT),hl
        pop hl
        pop af
        ei
        reti

        org $3C80
top:    ld a,$C7
        ld (NOTES+2),a
        nop
        nop
        nop
        ret                     ; this RET is at $3C88, the last byte allowed
topend:
        ASSERT topend <= $3C89
        ds $4000-$, $FF
        SAVEBIN "commands-probe-above.bin", $2000, $2000
