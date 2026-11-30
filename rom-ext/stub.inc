; Shared by the HOME ROM stub and the extension bank, which must hold the same bytes at the same address: when
; the last OUT here puts the bank in slot 1, the NEXT instruction is read from the bank.
SELECT     equ $27
DATA       equ $2F
SLOT1      equ $11              ; the slot register for $2000-$3FFF
EXTREG     equ $1B              ; reads EXTID when our extension ROM is there
EXTID      equ $E1              ; extension ROM, version 1. Nothing fitted reads $FF; no extension ROM reads 0
EXTBANK    equ $F0
STOCKBANK  equ $FF
PATCHFROM  equ $25DB            ; first byte changed
WAYIN      equ $25E1
PATCHEND   equ $2601            ; first byte that must stay as it is
TEM6       equ $1BE5            ; read, or when entering a line check, a numeric expression
ENDCHECK   equ $1B44            ; when entering a line: the statement must end here
IOERROR    equ $2567            ; the stock "invalid I/O device"

        MACRO STUB
        ld a,EXTREG             ; is an extension ROM of our version there? One check, to leave room for the line
        out (SELECT),a          ; check in the HOME ROM
        in a,(DATA)
        cp EXTID
        jp nz,IOERROR
        ld a,SLOT1
        out (SELECT),a
        ld a,EXTBANK
        out (DATA),a
        ENDM
