; What every command bank is built from. BANK (this bank's number) comes from the build.
        include "names-stock.inc"

SELECT    equ $27
DATA      equ $2F
ROMBANK   equ $32               ; the command hardware's switch: the command bank over slot 1, 0 up
LEAVEREG  equ $31
BANKSREG  equ $35
FIRSTBANK equ 0
RETURNDOOR equ $3D00            ; where a stock routine we call returns to: door 2
ENTER     equ $0D

; Push a constant, keeping HL and the flags.
        MACRO PUSHC value
        push hl
        ld hl,value
        ex (sp),hl
        ENDM
; Call a stock routine with the whole stock ROM in place. Every register and flag goes in, and comes back as the
; routine left them. An error in the routine goes to stock's handler as usual, without coming here.
        MACRO CALLSTOCK routine
        PUSHC .after
        PUSHC BANK
        PUSHC RETURNDOOR
        PUSHC routine
        jp leave
.after:
        ENDM
; Leave for a stock address.
        MACRO GOSTOCK address
        PUSHC address
        jp leave
        ENDM
; Call a routine in another command bank, which ends with RET. Every register and flag goes in and comes back.
        MACRO FARCALL bank, routine
        PUSHC .after
        PUSHC BANK
        PUSHC tobank            ; the routine returns here: back to this bank
        PUSHC routine
        PUSHC bank
        jp tobank
.after:
        ENDM
; The 8 bytes at the start of every bank. The hardware always enters bank $F0.
        MACRO BANKHEADER table, version
        org $2000
        jp enter
        db "*C", 1, version
        dw table
        ENDM
; Read a numeric expression onto the calculator's stack, with stock's reader. When checking a line it also stores
; the hidden copies of typed numbers. Loses all registers.
        MACRO NUMBER
        CALLSTOCK TEM6
        ENDM
; A "," must come next; step past it.
        MACRO COMMA
        ld hl,(CHADD)
        ld a,(hl)
        cp ','
        jp nz,nonsense
        rst $20
        ENDM
; Take the top number off the calculator's stack into A. Reports "B Integer out of range" unless 0-255.
        MACRO TAKEBYTE
        CALLSTOCK FP2A          ; carry: 256 or more. NZ: negative
        jp c,outofrange
        jp nz,outofrange
        ENDM
; The ways to fail. Each leaves first, so stock reports with itself in place. Put once in each bank.
        MACRO FAILURES
nonsense:   GOSTOCK NONSENSE
outofrange: GOSTOCK REPORTB
refused:    GOSTOCK IOERROR     ; "J Invalid I/O device": the command cannot be done on this machine
        ENDM
; The command is done: on to stock's end of statement, which is on top of the stack.
        MACRO DONE
        jp leave
        ENDM
