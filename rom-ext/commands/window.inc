; Borrowing a slot as a window onto another bank, and the registers. Rules (docs/COMMANDS.md): while a window is
; open, no stock calls and nothing that can report an error.
BANKS     equ $18
PROTECT   equ $19
SLOTREG   equ $10               ; + slot number: the low byte
HIGHREG   equ $38               ; + slot number: the high byte, written first
MARGIN    equ 128               ; room kept clear on each side of the stack pointer

; Show bank C (high byte 0) in a free slot: slot 5, 4 or 6, whichever the stack is not in or near. Switching the
; stack's own slot would crash. BASIC's stack is normally fixed below $6200 (Technical Manual 3.3.3), or high in
; memory with the second display file: this guards the unusual case. Out: D = the window's high address byte.
; C and E are kept. Leaves on the stack what CLOSEWINDOW takes.
        MACRO OPENWINDOW
        ld b,0
        OPENBANK
        ENDM
; The same for bank B*256 + C (B: the high byte, e.g. $FF for system RAM). Keeps C and E.
        MACRO OPENBANK
        ld d,$A0
        call clash
        jr nz,.chosen
        ld d,$80
        call clash
        jr nz,.chosen
        ld d,$C0                ; the stack spans at most two slots, so the third is free
.chosen:
        ld a,d
        rlca
        rlca
        rlca
        and 7
        ld l,a                  ; L = the slot
        ld a,PROTECT
        call getreg
        push af                 ; the write protection as it was
        ld a,l
        or HIGHREG
        call getreg
        ld h,a
        ld a,l
        or SLOTREG
        call getreg
        push hl                 ; the slot (L)
        push af                 ; the low byte it showed (A)
        ld a,h
        push af                 ; the high byte it showed (A)
        ld a,l
        call unprotect
        ld a,l
        ld h,b
        call setslot            ; slot A := bank H*256 + C
        ENDM

; Put the slot and the write protection back.
        MACRO CLOSEWINDOW
        pop af
        ld h,a                  ; H = the high byte it showed
        pop af                  ; A = the low byte
        pop de                  ; E = the slot
        push bc
        ld c,a
        ld a,e
        call setslot
        pop bc
        pop af                  ; the protection as it was
        ld c,a
        ld b,PROTECT
        call setreg
        ENDM

        MACRO WINDOWCODE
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
        ENDM
