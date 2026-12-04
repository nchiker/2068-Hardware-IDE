; The driver of a window in every mode (step D4), in bank F0 with bigwindow.inc, whose *window puts it on the window's channel.
BD_VREGSET equ $4A
BD_VWINDOW equ $53
BD_VRINDEX equ $54
BD_VRDATA  equ $55
BD_VPINDEX equ $50
BD_VPDATA  equ $51
BD_VCOMMAND equ $52
BD_R_WAITING equ 9
BD_R_SPACE equ 11
BD_CURSORLETTER equ 3
BD_CHARS   equ $5C36
; ---- the driver of a window (bank F2 has the same, slower: it does everything but the plain letters) -----------------
; B = OPOUT (A = the character), OPIN or OPCLOSE; HL = the record. A plain letter (32-127) for a window that is not
; waiting for the values of a control code goes to the chip in one block of OUTs, with no calls: this is the whole
; cost of a letter. Anything else is bank F2's driver (a tail jump: it ends with RET for the caller).
; The block: the program's register set kept; the ROM's set and the window chosen; the "waiting" byte read; the 8 pattern
; bytes; command 3; the "after a space" byte; the chip put back (window 0, the program's set).
bigdriver:
        ld c,a
        ld a,b
        or a
        ld a,c
        jp nz,.slow             ; OPOUT is 0
        cp ' '
        jp c,.slow
        cp $80
        jp nc,.slow
        push af
        push hl
        ld de,RECDATA
        add hl,de
        ld e,(hl)               ; E = the window
        ld a,BD_VREGSET
        out (SELECT),a
        in a,(DATA)
        ld d,a                  ; D = the program's register set
        ld a,1
        out (DATA),a
        ld a,BD_VWINDOW
        out (SELECT),a
        ld a,e
        out (DATA),a
        ld a,BD_VRINDEX
        out (SELECT),a
        ld a,BD_R_WAITING
        out (DATA),a
        ld a,BD_VRDATA
        out (SELECT),a
        in a,(DATA)
        or a
        jr nz,.back             ; a control code waits for its values: bank F2's
        ld a,c
        cp ' '
        ld e,0
        jr nz,.notspace
        inc e                   ; E = 1 after a space
.notspace:
        ld l,c
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,(BD_CHARS)
        add hl,bc               ; the letter's 8 bytes in the font
        ; Slot 1 holds this bank: $3D10-$3FFF is the stock font (bank-f0.asm), $2000-$3D0F is not the font. Those
        ; glyphs (and $1F00-$1FFF, which may run into slot 1) go to bank F2's driver. A space at $3D00 (the default
        ; CHARS) is eight zero bytes: no need to go there.
        ld a,h
        cp $3D
        jr c,.below
        jr nz,.fine
        ld a,l
        cp $10
        jr nc,.fine
        ld a,e
        or a
        jr z,.back
        ld a,l
        or a
        jr nz,.back
        ld hl,bd_zeros
        jr .fine
.below: cp $1F
        jr c,.fine
        jr .back
.fine:
        ld a,BD_VPINDEX
        out (SELECT),a
        ld a,16
        out (DATA),a
        ld a,BD_VPDATA
        out (SELECT),a
        ld b,8
        ld c,DATA
        otir
        ld a,BD_VCOMMAND
        out (SELECT),a
        ld a,BD_CURSORLETTER
        out (DATA),a
        ld a,BD_VRINDEX
        out (SELECT),a
        ld a,BD_R_SPACE
        out (DATA),a
        ld a,BD_VRDATA
        out (SELECT),a
        ld a,e
        out (DATA),a
        ld a,BD_VWINDOW
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,BD_VREGSET
        out (SELECT),a
        ld a,d
        out (DATA),a
        pop hl
        pop af
        ret
.back:  ld a,BD_VWINDOW
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,BD_VREGSET
        out (SELECT),a
        ld a,d
        out (DATA),a
        pop hl
        pop af
        ld b,OPOUT
.slow:  FARCALL 2,F2_DRIVER     ; a far call, not a tail jump: chandriver calls this driver direct, so bank 0 must come back
        ret
bd_zeros: ds 8,0                ; a space's pattern
