; Ours (storage S0). Directory walk. Moved unchanged out of boot.asm (fpga/STORAGE_BRIEF.md 8); the boot image is the same byte for byte.
; The includer supplies the variables (equates) and the failure labels (E1-E5, WAITF and so on).
; HL -> 4 bytes of cluster: open a directory
DIROPEN:ld de,cl
        call LD32
        call RDOPEN
DIRT:   ld hl,SBUF+512
        ld (dptr),hl
        xor a
        ld (rmode),a
        ret
; next used entry: HL = entry, CF clear; CF set at the end
DIRN:   ld hl,(dptr)
        ld a,h
        cp (SBUF+512)/256
        jr nz,.have
        ld a,(eoc)
        or a
        jr nz,.end
        ld hl,SBUF
        call RDNEXT
        ld hl,SBUF
.have:  ld a,(hl)
        or a
        jr z,.end
        ld de,32
        add hl,de
        ld (dptr),hl
        and a
        sbc hl,de
        cp $E5
        jr z,DIRN
        push hl
        ld de,11
        add hl,de
        ld a,(hl)
        pop hl
        cp $0F
        jr z,DIRN
        and 8
        jr nz,DIRN
        or a
        ret
.end:   scf
        ret
; Z clear if the entry HL is a directory
ISDIR:  push hl
        ld de,11
        add hl,de
        ld a,(hl)
        pop hl
        and $10
        ret

; HL = entry, DE = pattern: Z if the 11 name bytes are equal; HL and DE kept, B used
NCMP:   push hl
        push de
        ld b,11
.l:     ld a,(de)
        cp (hl)
        jr nz,.x
        inc de
        inc hl
        djnz .l
.x:     pop de
        pop hl
        ret

; copy cluster and size of the entry HL to DE (8 bytes)
ENTCP:  push hl
        ld bc,$1A
        add hl,bc
        ldi
        ldi
        pop hl
        push hl
        ld bc,$14
        add hl,bc
        ldi
        ldi
        pop hl
        ld bc,$1C
        add hl,bc
        ld bc,4
        ldir
        ret

