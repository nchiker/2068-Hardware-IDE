; THE GATE: the same bytes at the same addresses in every command bank (the build checks). Only the gate changes
; which bank is in slot 1, and only through the command hardware's own register, never the slot registers: the instruction after the OUT that changes it comes from the new bank, at the same place.
; The macros that use it are in lib.inc. docs/COMMANDS.md.
; LEAVEAT and POPAFRET come from the build: where the stock ROM happens to hold "RET" and "POP AF : RET".
GATE      equ $2F00
HEADER    equ $2003             ; "*C", format 1, bank version, address of the name table
FORMAT1   equ 1

        org GATE
; Door 2 comes to RETURNDOOR in bank 0 and jumps straight to "tobank": the stack then holds the calling bank's
; number and the address to carry on at, and every register and flag is as the stock routine left it.
; Show the bank whose number is on top of the stack, then return to the address under it. Keeps every register and
; flag. Also the way back from a far call.
tobank: ex (sp),hl              ; L = the bank
        push af
        ld a,ROMBANK
        out (SELECT),a
        ld a,l
        out (DATA),a            ; from here on the bytes come from that bank
        pop af
        pop hl
        ret

; Door 1: the hardware's three bytes at $0008 come here by way of $2000 in bank 0. A statement did not start with
; a keyword. Ours only if it starts with "*" and a bank knows the name.
enter:  push af
        push bc
        push de
        push hl
        ld hl,10                ; at the start of a statement only "end of statement" lies under the error
        add hl,sp
        ld a,(hl)
        cp low ENDBTT
        jp nz,pass
        inc hl
        ld a,(hl)
        cp high ENDBTT
        jp nz,pass
        ld a,c                  ; the statement's first character (stock keeps it in C)
        cp '*'
        jr nz,pass
        ld a,BANKSREG
        out (SELECT),a
        in a,(DATA)             ; command banks fitted, from 0 up. A bank that is not there is never shown:
        ld c,a                  ; the gate would vanish with it
        ld b,FIRSTBANK
bank:   ld a,c
        or a
        jr z,pass               ; no bank knows it
        ld a,ROMBANK
        out (SELECT),a
        ld a,b
        out (DATA),a
        ld hl,HEADER
        ld a,(hl)
        cp '*'
        jr nz,nextbank
        inc hl
        ld a,(hl)
        cp 'C'
        jr nz,nextbank
        inc hl
        ld a,(hl)
        cp FORMAT1
        jr nz,nextbank
        ld de,(HEADER+4)        ; DE = the name table: name, 0, routine; a 0 ends the table
name:   ld a,(de)
        or a
        jr z,nextbank
        ld hl,(CHADD)           ; the first character after the "*"
letter: ld a,(hl)
        or $20                  ; capital or small
        ex de,hl
        cp (hl)
        ex de,hl
        jr nz,skip
        inc hl
        inc de
        ld a,(de)
        or a
        jr nz,letter
        ld a,(hl)               ; the typed name must end here: no further letter
        or $20
        sub 'a'
        cp 26
        jr c,tail
        inc de                  ; DE = where the routine's address is. HL = what follows the name.
        ; While a typed line is being CHECKED, it has not been stored yet: put the name in capitals, so that it lists
        ; that way. The length stays the same. A program that is running is never changed.
        bit 7,(iy+1)            ; FLAGS: running, or only checking?
        jr nz,asis
        ld b,h
        ld c,l                  ; BC = where the name ends
        ld hl,(CHADD)
capital:
        res 5,(hl)              ; a letter: small to capital
        inc hl
        ld a,l
        cp c                    ; a name is shorter than 256 letters
        jr nz,capital
asis:   ld (CHADD),hl
        ex de,hl
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the routine
        ld hl,10
        add hl,sp
        ld sp,hl                ; drop our saved registers and the error: "end of statement" is on top
        rst $18                 ; on to what follows the name, past any spaces
        push de
        ret                     ; into the command, in its bank
skip:   ld a,(de)               ; to the 0 that ends this name
        or a
        jr z,tail
        inc de
        jr skip
tail:   inc de                  ; past the 0 and the routine's address
        inc de
        inc de
        jr name
nextbank:
        inc b
        dec c
        jr bank

; Not ours: do what stock's instructions at $0008 do, with every register as it arrived, and go on in stock.
pass:   pop hl
        pop de
        pop bc
        pop af
        ld hl,(CHADD)
        ld (XPTR),hl
        push hl
        ld hl,ERRORCODE
        ex (sp),hl              ; stack: the stock handler; HL as stock would have it
        jp leave

; The command has read its arguments. The statement must end here. When the line is only being CHECKED, hand it
; back to stock and do not come back; so nothing before this may change anything.
ends:   ld hl,(CHADD)
        ld a,(hl)
        cp ':'
        jr z,.ok
        cp ENTER
        jr z,.ok
        ld hl,NONSENSE
        jr go
.ok:    bit 7,(iy+1)            ; FLAGS: running, or only checking?
        ret nz
        pop hl                  ; our caller
        pop hl                  ; "end of statement": ENDTEM wants it gone
        ld hl,ENDTEM
go:     push hl
        jp leave

; The shared code every bank uses (no bank-specific value in it): the slot and chip register helpers, and the ways to fail.
; Slot A := bank H*256 + C. The high byte goes first. Keeps C, D, E, H, L.
setslot:    push de
            ld e,a
            or HIGHREG
            out (SELECT),a
            ld a,h
            out (DATA),a
            ld a,e
            or SLOTREG
            out (SELECT),a
            ld a,c
            out (DATA),a
            pop de
            ret
; Make slot A writable while we use it. Keeps all but A.
unprotect:  push bc
            push de
            ld b,a
            inc b
            ld a,$80
.bit:       rlca
            djnz .bit               ; A = the slot's bit
            cpl
            ld e,a
            ld a,PROTECT
            call getreg
            and e
            ld c,a
            ld b,PROTECT
            call setreg
            pop de
            pop bc
            ret
; Z if the window at D*256 holds, or is near, the stack.
clash:      ld hl,-MARGIN
            add hl,sp
            ld a,h
            and $E0
            cp d
            ret z
            ld hl,MARGIN
            add hl,sp
            ld a,h
            and $E0
            cp d
            ret
setreg:     ld a,b                  ; register B := C
            out (SELECT),a
            ld a,c
            out (DATA),a
            ret
getreg:     out (SELECT),a          ; A := register A
            in a,(DATA)
            ret
; The ways to fail. Each leaves first, so stock reports with itself in place.
nonsense:   GOSTOCK NONSENSE
outofrange: GOSTOCK REPORTB
refused:    GOSTOCK IOERROR     ; "J Invalid I/O device": the command cannot be done on this machine

        ASSERT $ <= LEAVEAT-LEAVEBYTES
        ds LEAVEAT-LEAVEBYTES-$, $FF
; The way out. On top of the stack: where to go in stock. A, the flags, BC, DE and HL arrive there unchanged.
; One write puts slot 1 back and makes the chosen register what it was when we came in. The instruction after it is
; read from the stock ROM: its RET, which goes to its "POP AF : RET".
LEAVEBYTES equ 12
leave:  push af
        push hl
        ld hl,POPAFRET
        ex (sp),hl
        ld a,LEAVEREG
        out (SELECT),a
        out (DATA),a
        ASSERT $ == LEAVEAT
gateend:
