; Ours (storage S0). 32-bit helpers. Moved unchanged out of boot.asm (fpga/STORAGE_BRIEF.md 8); the boot image is the same byte for byte.
; The includer supplies the variables (equates) and the failure labels (E1-E5, WAITF and so on).
; ---------------------------------------------------------------- 32-bit helpers (little endian in memory)
; (HL) += (DE)
ADD32:  or a
        ld b,4
.l:     ld a,(de)
        adc a,(hl)
        ld (hl),a
        inc hl
        inc de
        djnz .l
        ret
; (HL) -= (DE)
SUB32:  or a
        ld b,4
.l:     ld a,(de)
        ld c,a
        ld a,(hl)
        sbc a,c
        ld (hl),a
        inc hl
        inc de
        djnz .l
        ret
LD32:   ld bc,4
        ldir
        ret

