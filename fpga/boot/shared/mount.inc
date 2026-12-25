; Ours (storage S0). Volume mount (FAT16 and FAT32). Moved unchanged out of boot.asm (fpga/STORAGE_BRIEF.md 8); the boot image is the same byte for byte.
; The includer supplies the variables (equates) and the failure labels (E1-E5, WAITF and so on).
; ---------------------------------------------------------------- mount
RS:     ld hl,SBUF
        xor a
        ld (rmode),a
        jp RDSEC

; the boot sector at SBUF: CF set if it is not a plausible volume; sets spc, shift
CHKVBR: ld hl,(SBUF+$0B)
        ld de,$0200
        or a
        sbc hl,de
        jr nz,.no
        ld a,(SBUF+$0D)
        ld (spc),a
        or a
        jr z,.no
        ld b,0
.l:     srl a
        jr c,.one
        inc b
        jr .l
.one:   or a
        jr nz,.no
        ld a,b
        ld (shift),a
        ld hl,(SBUF+$0E)
        ld a,h
        or l
        jr z,.no
        ld a,(SBUF+$10)
        dec a
        cp 2
        jr nc,.no
        or a
        ret
.no:    scf
        ret

MOUNT:  ld hl,sec
        ld (hl),0
        ld de,sec+1
        ld bc,3
        ldir
        ld hl,fat_sec
        ld a,$FF
        ld b,4
.fs:    ld (hl),a
        inc hl
        djnz .fs
        ld hl,part_lba
        ld de,part_lba+1
        ld bc,3
        ld (hl),0
        ldir
        call RS
        ld a,(SBUF)
        cp $EB
        jr z,.v0
        cp $E9
        jr nz,.mbr
.v0:    call CHKVBR             ; sector 0 is a volume only if its BPB passes (4.4); else it must be an MBR (some MBR code starts with EB)
        jr nc,.vok
.mbr:   ld hl,(SBUF+510)
        ld de,$AA55
        or a
        sbc hl,de
        jp nz,E4
        ld a,(SBUF+$1C2)
        cp $0B
        jr z,.t
        cp $0C
        jr z,.t
        cp 4
        jr z,.t
        cp 6
        jr z,.t
        cp $0E
        jp nz,E4
.t:     ld hl,SBUF+$1C6
        ld de,part_lba
        call LD32
        ld hl,SBUF+$1C6
        ld de,sec
        call LD32
        call RS
        call CHKVBR
        jp c,E4
.vok:   xor a
        ld (f16),a
        ld hl,(SBUF+$16)
        ld a,h
        or l
        jr z,.f32
        ld a,1                  ; FAT16: the fat size and total sectors move to the FAT32 places
        ld (f16),a
        ld (SBUF+$24),hl
        ld hl,0
        ld (SBUF+$26),hl
        ld hl,(SBUF+$13)
        ld a,h
        or l
        jr z,.go
        ld (SBUF+$20),hl
        ld hl,0
        ld (SBUF+$22),hl
        jr .go
.f32:   ld hl,(SBUF+$11)
        ld a,h
        or l
        jp nz,E4
        ld hl,(SBUF+$13)
        ld a,h
        or l
        jp nz,E4
.go:    ; data_start = reserved + fat size (+ fat size)
        ld hl,(SBUF+$0E)
        ld (data_start),hl
        ld hl,0
        ld (data_start+2),hl
        ld hl,data_start
        ld de,SBUF+$24
        call ADD32
        ld a,(SBUF+$10)
        cp 2
        jr nz,.one
        ld hl,data_start
        ld de,SBUF+$24
        call ADD32
.one:   ld a,(f16)             ; FAT16: the root directory comes first, its sectors before the data
        or a
        jr z,.fz
        ld hl,data_start
        ld de,root_cl
        call LD32
        ld hl,(SBUF+$11)
        ld b,4
.rs4:   srl h
        rr l
        djnz .rs4
        ld a,l
        ld (rootn),a
        ld de,(data_start)
        add hl,de
        ld (data_start),hl
        jr nc,.fz
        ld hl,data_start+2
        inc (hl)
.fz:    ; ncl = total - data_start
        ld hl,SBUF+$20
        ld de,ncl
        call LD32
        ld hl,ncl
        ld de,data_start
        call SUB32
        ld a,(shift)
        or a
        jr z,.nsh
        ld b,a
.sr:    ld hl,ncl+3
        srl (hl)
        dec hl
        rr (hl)
        dec hl
        rr (hl)
        dec hl
        rr (hl)
        djnz .sr
.nsh:   ld a,(f16)             ; FAT16 has 4085 to 65524 clusters
        or a
        jr z,.c32
        ld hl,(ncl+2)
        ld a,h
        or l
        jp nz,E4
        ld hl,(ncl)
        ld de,4085
        or a
        sbc hl,de
        jp c,E4
        ld hl,(ncl)
        ld de,65525
        or a
        sbc hl,de
        jp nc,E4
        jr .big
.c32:   ; FAT32 needs 65525 clusters or more
        ld hl,(ncl+2)
        ld a,h
        or l
        jr nz,.big
        ld hl,(ncl)
        ld de,65525
        or a
        sbc hl,de
        jp c,E4
.big:   ld a,(f16)
        or a
        jr nz,.fs0
        ld hl,SBUF+$2C
        ld de,root_cl
        call LD32
.fs0:   ; fat_start = part_lba + reserved ; data_start += part_lba
        ld hl,(SBUF+$0E)
        ld (fat_start),hl
        ld hl,0
        ld (fat_start+2),hl
        ld hl,fat_start
        ld de,part_lba
        call ADD32
        ld hl,data_start
        ld de,part_lba
        call ADD32
        ld a,(f16)
        or a
        ret z
        ld hl,root_cl           ; FAT16: the root directory's first sector
        ld de,part_lba
        jp ADD32

