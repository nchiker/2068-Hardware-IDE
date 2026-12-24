; Ours (storage S0). Cluster chains: cluster to sector, next cluster, sequential read. Moved unchanged out of boot.asm (fpga/STORAGE_BRIEF.md 8); the boot image is the same byte for byte.
; The includer supplies the variables (equates) and the failure labels (E1-E5, WAITF and so on).
; ---------------------------------------------------------------- cluster chains and directories
CL2SEC: ld hl,(cl)
        ld de,(cl+2)
        ld bc,2
        or a
        sbc hl,bc
        ex de,hl
        ld bc,0
        sbc hl,bc
        ex de,hl
        ld a,(shift)
        or a
        jr z,.s
        ld b,a
.sh:    add hl,hl
        rl e
        rl d
        djnz .sh
.s:     ld bc,(data_start)
        add hl,bc
        ex de,hl
        ld bc,(data_start+2)
        adc hl,bc
        ex de,hl
        ld (sec),hl
        ld (sec+2),de
        ret


; next cluster of (cl) from the FAT; sets eoc at the end of a chain
NEXTCL: ld hl,(cl)
        ld de,(cl+2)
        ld a,(f16)
        or a
        jr z,.s32
        ld a,h                  ; FAT16: the sector is cl >> 8
        ld (tmp),a
        xor a
        ld (tmp+1),a
        ld (tmp+2),a
        jr .s3
.s32:   ld a,l
        add a,a
        ld a,h
        rla
        ld (tmp),a
        ld a,e
        rla
        ld (tmp+1),a
        ld a,d
        rla
        ld (tmp+2),a
        xor a
.s3:    ld (tmp+3),a
        ld hl,tmp
        ld de,fat_start
        call ADD32              ; tmp = the FAT sector
        ld hl,tmp
        ld de,fat_sec
        call CMP4
        jr z,.have
        ld hl,tmp
        ld de,sec
        call LD32
        ld hl,FBUF
        xor a
        ld (rmode),a
        call RDSEC              ; a read error leaves here (E3): the cache below still names the sector FBUF holds
        ld hl,tmp
        ld de,fat_sec
        call LD32
.have:  ld a,(cl)
        ld c,$7F
        ld b,2
        ld de,FBUF
        ld hl,f16
        bit 0,(hl)
        jr z,.e32
        ld c,$FF                ; FAT16: 2-byte entries, 256 to a sector
        ld b,1
.e32:   and c
        ld l,a
        ld h,0
        add hl,hl
        dec b
        jr z,.e1
        add hl,hl
.e1:    add hl,de
        ld de,tmp
        ld bc,4
        ldir
        ld a,(f16)
        or a
        jr z,.m32
        ld hl,0                 ; FAT16: the value is the first two bytes; 0FFF8 or more becomes 0FFFFFF8 or more
        ld (tmp+2),hl
        ld a,(tmp+1)
        cp $FF
        jr nz,.val
        ld a,(tmp)
        cp $F8
        jr c,.val
        ld hl,$0FFF
        ld (tmp+2),hl
.m32:   ld a,(tmp+3)
        and $0F
        ld (tmp+3),a
        cp $0F                  ; end of chain: 0FFFFFF8 or more
        jr nz,.val
        ld a,(tmp+2)
        cp $FF
        jr nz,.val
        ld a,(tmp+1)
        cp $FF
        jr nz,.val
        ld a,(tmp)
        cp $F8
        jr c,.val
        ld a,1
        ld (eoc),a
        ret
.val:   ld hl,tmp               ; value - 2 must exist, and be below the cluster count
        ld de,tmp+4
        call LD32
        ld hl,tmp+4
        ld de,two
        call SUB32
        jp c,E3
        ld hl,tmp+4
        ld de,ncl
        call SUB32
        jp nc,E3
        ld hl,tmp
        ld de,cl
        jp LD32
CMP4:   ld b,4
.l:     ld a,(de)
        cp (hl)
        ret nz
        inc de
        inc hl
        djnz .l
        ret

; cluster in (cl); prepare to read it
RDOPEN: xor a
        ld (sic),a
        ld (eoc),a
        ld (isroot),a
        ld a,(spc)
        ld (lim),a
        jp CL2SEC

; read the sector (sec) to HL (see rmode); step to the next
RDNEXT: call RDSEC
        ld a,(sic)
        inc a
        ld (sic),a
        ld hl,lim
        cp (hl)
        jr z,.cls
        ld hl,sec
        inc (hl)
        ret nz
        inc hl
        inc (hl)
        ret nz
        inc hl
        inc (hl)
        ret nz
        inc hl
        inc (hl)
        ret
.cls:   xor a
        ld (sic),a
        ld a,(isroot)
        or a
        jr z,.cn
        inc a                   ; the FAT16 root directory ends after its sectors
        ld (eoc),a
        ret
.cn:    call NEXTCL
        ld a,(eoc)
        or a
        ret nz
        jp CL2SEC

