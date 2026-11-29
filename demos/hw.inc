; Shared by the demos: finding the new hardware, register access, and printing straight to the screen.
CHARS   equ $5C36
SELECT  equ $27
DATA    equ $2F

; Z set if the registers are there and part bit mask C is fitted (HARDWARE_CONTROL.md).
findpart:
        xor a
        out (SELECT),a
        in a,(DATA)
        cp $4C
        ret nz
        in a,(SELECT)
        or a
        ret nz
        ld d,$35
        call echo
        ret nz
        ld d,$CA
        call echo
        ret nz
        ld a,$04
        call getreg
        and c
        cp c
        ret
; Write D to the scratch register; Z if it and its inverse read back.
echo:   ld b,$02
        ld e,c
        ld c,d
        call setreg
        ld c,e
        ld a,$02
        call getreg
        cp d
        ret nz
        ld a,$03
        call getreg
        cpl
        cp d
        ret

setreg: ld a,b                  ; register B := C
        out (SELECT),a
        ld a,c
        out (DATA),a
        ret
getreg: out (SELECT),a          ; A := register A
        in a,(DATA)
        ret

cls:    ld hl,$4000
        ld de,$4001
        ld bc,6143
        ld (hl),0
        ldir
        ld hl,$5800
        ld de,$5801
        ld bc,767
        ld (hl),$38
        ldir
        ret

; A as three digits at screen address DE.
number: ld c,100
        call digit
        ld c,10
        call digit
        add a,'0'
        jr putc
digit:  ld b,'0'-1
.sub:   inc b
        sub c
        jr nc,.sub
        add a,c
        push af
        ld a,b
        call putc
        pop af
        ret

; The zero-ended text at HL, at screen address DE (within one third of the screen).
print:  ld a,(hl)
        or a
        ret z
        call putc
        inc hl
        jr print

; Character A at DE, using the ROM's own characters; DE moves right.
putc:   push hl
        push de
        push bc
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,(CHARS)
        add hl,bc
        ld b,8
.row:   ld a,(hl)
        ld (de),a
        inc hl
        inc d
        djnz .row
        pop bc
        pop de
        pop hl
        inc de
        ret
