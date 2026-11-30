; Shared by the HOME ROM stub and the extension bank, which must hold the same bytes at the same address: when
; the last OUT here puts the bank in slot 1, the NEXT instruction is read from the bank.
SELECT     equ $27
DATA       equ $2F
SLOT1      equ $11              ; the slot register for $2000-$3FFF
EXTREG     equ $1B              ; extension ROM version
EXTVERSION equ 1
EXTBANK    equ $F0
STOCKBANK  equ $FF
PATCHFROM  equ $25DB            ; first byte changed
WAYIN      equ $25E1
PATCHEND   equ $2601            ; first byte that must stay as it is
TEM6       equ $1BE5            ; read, or when entering a line check, a numeric expression
ENDCHECK   equ $1B44            ; when entering a line: the statement must end here
IOERROR    equ $2567            ; the stock "invalid I/O device"

        MACRO STUB
        xor a                   ; are the registers there? register $00 must read $4C
        out (SELECT),a
        in a,(DATA)
        cp $4C
        jp nz,IOERROR
        ld a,EXTREG             ; and an extension ROM of our version?
        out (SELECT),a
        in a,(DATA)
        cp EXTVERSION
        jp nz,IOERROR
        ld a,SLOT1
        out (SELECT),a
        ld a,EXTBANK
        out (DATA),a
        ENDM
