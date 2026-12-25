; Ours (storage S0). Text on the 2068 screen. Moved unchanged out of boot.asm (fpga/STORAGE_BRIEF.md 8); the boot image is the same byte for byte.
; The includer supplies the variables (equates) and the failure labels (E1-E5, WAITF and so on).
; ---------------------------------------------------------------- text
; A = character, DE = cell address (pixel line 0): draws it, DE moves one cell right; HL, BC kept
PUTCH:  push hl
        push bc
        push de
        cp 'a'
        jr c,.u
        cp '{'
        jr nc,.u
        sub $20
.u:     sub $20
        jr c,.q
        cp $40
        jr c,.g
.q:     ld a,'?'-$20
.g:     ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,FONT
        add hl,bc
        ld b,8
.l:     ld a,(hl)
        ld (de),a
        inc hl
        inc d
        djnz .l
        pop de
        inc e
        pop bc
        pop hl
        ret
PRS:    ld a,(hl)
        or a
        ret z
        call PUTCH
        inc hl
        jr PRS
; A = row -> DE = address of its first pixel line at the left margin
ROWADDR:ld c,a
        and $18
        or $40
        ld d,a
        ld a,c
        and 7
        rrca
        rrca
        rrca
        or MARGIN
        ld e,a
        ret
PUTS:   push hl
        call ROWADDR
        pop hl
        jr PRS
CLRROW: call ROWADDR
        ld a,e
        and $E0
        ld e,a
        ex de,hl
        ld b,8
.l:     push bc
        push hl
        ld d,h
        ld e,l
        inc de
        ld (hl),0
        ld bc,31
        ldir
        pop hl
        inc h
        pop bc
        djnz .l
        ret
; A = row, B = attribute; the two edge cells stay plain, so a highlighted row is a bar with a margin
SETATTR:ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,$5800
        add hl,de
        ld a,b
        ld bc,31
        call FILL
        ld (hl),C_PLAIN
        ld a,l
        and $E0
        ld l,a
        ld (hl),C_PLAIN
        ret
