; Ours (send from the PC, fpga/SEND.md), MIT. The card writer and the operations of send.asm.
CTL_CLR   equ $10
CTL_OUT   equ $20
QUIET     equ VARS+228
VSAVE     equ VARS+239      ; 4

; ---------------------------------------------------------------- 32-bit helpers
; CF set if the number at (HL) is below that at (DE)
LT32:   or a
        ld b,4
.l:     ld a,(de)
        ld c,a
        ld a,(hl)
        sbc a,c
        inc hl
        inc de
        djnz .l
        ret
; Z if the 4 bytes at HL are 0
ZERO4:  ld a,(hl)
        inc hl
        or (hl)
        inc hl
        or (hl)
        inc hl
        or (hl)
        ret
CLR4:   ld b,4
.l:     ld (hl),0
        inc hl
        djnz .l
        ret
SET4:   ld b,4              ; four bytes of $FF at HL
.l:     ld (hl),$FF
        inc hl
        djnz .l
        ret
INC32:  inc (hl)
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
DEC32:  ld b,4
.l:     ld a,(hl)
        sub 1
        ld (hl),a
        ret nc
        inc hl
        djnz .l
        ret
; Z if the 512 bytes at HL and DE are equal
CMPSEC: ld bc,512
.l:     ld a,(de)
        cpi
        ret nz
        inc de
        jp pe,.l
        ret
; CF set unless (HL) is a cluster of this volume (2 to ncl+1)
VALIDCL:
        push hl
        ld de,two
        call LT32
        pop hl
        ret c
        ld de,CLEND
        call LT32
        ccf
        ret
FORGETFAT:
        ld hl,fat_sec
        call SET4
        xor a
        ld (FDIRTY),a
        ret

; ---------------------------------------------------------------- the card
CARDOPEN:
        xor a
        ld (QUIET),a
        inc a
        ld (mnt),a
        call SDINIT
        call MOUNT
        ld hl,part_lba
        ld de,sec
        call LD32
        call RDS
        ld a,(SBUF+$10)
        ld (NFATS),a
        ld hl,(SBUF+$16)
        ld de,0
        ld a,h
        or l
        jr nz,.fz
        ld hl,(SBUF+$24)
        ld de,(SBUF+$26)
.fz:    ld (FATSZ),hl
        ld (FATSZ+2),de
        ld hl,FSINFO
        call CLR4
        ld a,(f16)
        or a
        jr nz,.nofs
        ld hl,(SBUF+$30)
        ld a,h
        or l
        jr z,.nofs
        ld a,h
        and l
        inc a
        jr z,.nofs
        ld (FSINFO),hl
        ld hl,FSINFO
        ld de,part_lba
        call ADD32
.nofs:  ld a,(f16)          ; FAT32 with mirroring off: not written to
        or a
        jr nz,.m
        ld a,(SBUF+$28)
        and $80
        jr z,.m
        xor a
        ld (NFATS),a
.m:     ld hl,ncl
        ld de,DEND
        call LD32
        ld a,(shift)
        or a
        jr z,.ns
        ld b,a
.sh:    ld hl,DEND
        sla (hl)
        inc hl
        rl (hl)
        inc hl
        rl (hl)
        inc hl
        rl (hl)
        djnz .sh
.ns:    ld hl,DEND
        ld de,data_start
        call ADD32
        ld hl,ncl
        ld de,CLEND
        call LD32
        ld hl,CLEND
        ld de,two
        call ADD32
        ld hl,two
        ld de,HINT
        call LD32
        ld hl,DELTA
        call CLR4
        xor a
        ld (mnt),a
        call FORGETFAT
        ld hl,FSINFO
        call ZERO4
        ret z
        call RDINFO
        ret c
        ld hl,SBUF+$1EC     ; the card's own hint
        call VALIDCL
        ret c
        ld hl,SBUF+$1EC
        ld de,HINT
        jp LD32
; the FSInfo sector to SBUF; CF set (and FSINFO forgotten) when it is not one
RDINFO: ld hl,FSINFO
        ld de,sec
        call LD32
        call RDV
        ld hl,(SBUF)
        ld de,$5252
        or a
        sbc hl,de
        jr nz,.no
        ld hl,(SBUF+2)
        ld de,$4161
        or a
        sbc hl,de
        jr nz,.no
        ld hl,(SBUF+$1E4)
        ld de,$7272
        or a
        sbc hl,de
        jr nz,.no
        ld hl,(SBUF+$1E6)
        ld de,$6141
        or a
        sbc hl,de
        jr nz,.no
        or a
        ret
.no:    ld hl,FSINFO
        call CLR4
        scf
        ret
; FSInfo takes the clusters taken and freed, and the hint
FSUPD:  ld hl,DELTA
        call ZERO4
        ret z
        ld hl,FSINFO
        call ZERO4
        ret z
        call RDINFO
        ret c
        ld hl,(SBUF+$1E8)
        ld de,(SBUF+$1EA)
        ld a,h
        and l
        and d
        and e
        inc a
        jr z,.hint          ; "unknown" stays unknown
        ld hl,SBUF+$1E8
        ld de,DELTA
        call ADD32
        ld hl,ncl
        ld de,SBUF+$1E8
        call LT32
        jr nc,.hint
        ld hl,SBUF+$1E8
        call SET4
.hint:  ld hl,HINT
        ld de,SBUF+$1EC
        call LD32
        ld hl,DELTA
        call CLR4
        ld hl,SBUF
        ld a,3
        jp WRSECT

; sector (sec) to SBUF
RDS:    xor a
        ld (rmode),a
        ld hl,SBUF
        jp RDSEC
; sector (sec) to SBUF, read twice and equal (reads carry no check of their own)
RDV:    ld a,3
.t:     push af
        xor a
        ld (rmode),a
        ld hl,SBUF
        call RDSEC
        ld hl,XBUF
        call RDSEC
        ld hl,SBUF
        ld de,XBUF
        call CMPSEC
        jr z,.ok
        pop af
        dec a
        jr nz,.t
        jp E3
.ok:    pop af
        ret

; the 512 bytes at HL to sector (sec), with CRC; fails through E3
WRS:    push hl
        ld a,$58            ; CMD24
        call CMDSEC
        ld hl,cmdbuf
        call SDC
        or a
        jr nz,.bad1
        ld a,$FF
        call SPIX
        ld a,$FE            ; the data token
        call SPIX
        pop hl
        ld a,(fastb)
        or 1+CTL_CLR
        out ($C3),a
        ld bc,$00C1
        otir
        otir
        ld a,(fastb)
        or 1+CTL_OUT
        out ($C3),a
        ld a,$FF            ; the CRC (ts_spi sends its own in their place)
        call SPIX
        ld a,$FF
        call SPIX
        ld a,(fastb)
        or 1
        out ($C3),a
        ld b,8
.r:     ld a,$FF
        call SPIX
        cp $FF
        jr nz,.resp
        djnz .r
.resp:  and $1F
        cp $05
        jr nz,.bad
        call WRWAIT
        jr c,.bad
        call SDDES
        call CARDSTAT
        or e
        ret z
        jp E3
.bad1:  pop hl
.bad:   call SDDES
        jp E3

; A = kind (0 a file's data, 1 FAT, 2 folder, 3 FSInfo), HL = 512 bytes, (sec) = where: only inside the kind's range; all but data are read back and compared
WRSECT: ld (CNT),hl
        cp 1
        jr z,.fat
        cp 3
        jp z,.info
        ld (SEEN),a
        ld hl,sec
        ld de,data_start
        call LT32
        jr nc,.data
        ld a,(SEEN)
        cp 2
        jp nz,.no
        ld a,(f16)
        or a
        jp z,.no
        ld hl,sec           ; FAT16: the root directory
        ld de,root_cl
        call LT32
        jr c,.no
        ld a,(rootn)
        ld c,a
        ld b,0
        ld hl,(root_cl)
        add hl,bc
        ld (T2),hl
        ld hl,(root_cl+2)
        ld bc,0
        adc hl,bc
        ld (T2+2),hl
        ld hl,sec
        ld de,T2
        call LT32
        jr c,.go
        jr .no
.data:  ld hl,sec
        ld de,DEND
        call LT32
        jr c,.go
        jr .no
.fat:   ld (SEEN),a
        ld hl,sec
        ld de,fat_start
        call LT32
        jr c,.no
        ld hl,FATSZ
        ld de,T2
        call LD32
        ld hl,T2
        ld de,FATSZ
        call ADD32
        ld hl,T2
        ld de,fat_start
        call ADD32
        ld hl,sec
        ld de,T2
        call LT32
        jr c,.go
        jr .no
.info:  ld (SEEN),a
        ld hl,FSINFO
        call ZERO4
        jr z,.no
        ld hl,sec
        ld de,FSINFO
        call CMP4
        jr z,.go
.no:    jp E3
.go:    ld a,(SEEN)
        or a
        jr nz,.meta
        ld hl,(CNT)
        jp WRS
.meta:  ld a,3
.t:     push af
        ld hl,(CNT)
        call WRS
        xor a
        ld (rmode),a
        ld hl,VBUF
        call RDSEC
        ld hl,(CNT)
        ld de,VBUF
        call CMPSEC
        jr z,.ok
        pop af
        dec a
        jr nz,.t
        jp E3
.ok:    pop af
        ret

; ---------------------------------------------------------------- the FAT
; the sector of (CLU)'s entry to FBUF, HL = the entry
FATAT:  ld a,(f16)
        or a
        jr z,.s32
        ld a,(CLU+1)
        ld (T2),a
        xor a
        ld (T2+1),a
        ld (T2+2),a
        jr .top
.s32:   ld a,(CLU)
        add a,a
        ld a,(CLU+1)
        rla
        ld (T2),a
        ld a,(CLU+2)
        rla
        ld (T2+1),a
        ld a,(CLU+3)
        rla
        ld (T2+2),a
        xor a
.top:   ld (T2+3),a
        ld hl,T2
        ld de,fat_start
        call ADD32
        ld hl,T2
        ld de,fat_sec
        call CMP4
        call nz,FATLOAD
        ld a,(CLU)
        ld l,a
        ld h,0
        ld a,(f16)
        or a
        jr nz,.e16
        res 7,l
        add hl,hl
.e16:   add hl,hl
        ld de,FBUF
        add hl,de
        ret
; the FAT sector T2 to FBUF. Copy 2 equal: good (and two reads agree). Unequal: copy 1 read twice; if it is sane it wins (F-218), else the card waits for a PC.
FATLOAD:
        ld hl,T2
        ld de,TVAL
        call LD32
        call FATFLUSH
        ld hl,fat_sec
        call SET4
        ld a,3
.t:     push af
        ld hl,TVAL
        ld de,sec
        call LD32
        xor a
        ld (rmode),a
        ld hl,FBUF
        call RDSEC
        ld hl,sec
        ld de,FATSZ
        call ADD32
        ld hl,XBUF
        call RDSEC
        ld hl,FBUF
        ld de,XBUF
        call CMPSEC
        jr z,.ok
        ld hl,TVAL
        ld de,sec
        call LD32
        ld hl,XBUF
        call RDSEC
        ld hl,FBUF
        ld de,XBUF
        call CMPSEC
        jr z,.differ
        pop af
        dec a
        jr nz,.t
        jp E3
.differ:
        ld hl,VAL           ; FATSET's value is still in VAL: keep it over the look
        ld de,VSAVE
        call LD32
        call FATSANE
        ld a,E_FAT
        jp c,FAILR
        ld hl,VSAVE
        ld de,VAL
        call LD32
.ok:    pop af
        ld hl,TVAL
        ld de,fat_sec
        jp LD32
; CF set unless every entry of FBUF (sector TVAL) is free, a cluster of this volume, bad or a chain's end
FATSANE:
        ld hl,TVAL
        ld de,fat_start
        call CMP4
        ld hl,FBUF
        ld b,128
        ld c,4
        ld a,(f16)
        jr z,.first
        or a
        jr z,.e
        ld b,0
        ld c,2
        jr .e
.first: or a                ; entries 0 and 1 are no clusters
        ld hl,FBUF+8
        ld b,126
        jr z,.e
        ld hl,FBUF+4
        ld b,254
        ld c,2
.e:     push hl
        push bc
        call FATGETAT
        ld hl,VAL
        call ZERO4
        jr z,.fine
        ld hl,VAL
        call VALIDCL
        jr nc,.fine
        ld hl,VAL
        ld de,BADV
        call LT32
        jr nc,.fine
        pop bc
        pop hl
        scf
        ret
.fine:  pop bc
        pop hl
        ld a,c
        add a,l
        ld l,a
        jr nc,.k
        inc h
.k:     djnz .e
        or a
        ret
BADV:   db $F7,$FF,$FF,$0F
EOCV:   db $F8,$FF,$FF,$0F
; the entry at HL -> VAL (FAT16: its bad mark and chain end widened; FAT32: without the top 4 bits)
FATGETAT:
        ld de,VAL
        ldi
        ldi
        ld a,(f16)
        or a
        jr nz,.s
        ldi
        ld a,(hl)
        and $0F
        ld (de),a
        ret
.s:     ld hl,(VAL)
        ld de,$FFF7
        or a
        sbc hl,de
        ld hl,0
        jr c,.z
        ld hl,$0FFF
        ld a,(VAL+1)
        cp $FF
        jr z,.z
        ld hl,0
.z:     ld (VAL+2),hl
        ret
; (CLU)'s entry -> VAL
FATGET: call FATAT
        jr FATGETAT
; VAL -> (CLU)'s entry (the top 4 bits of a FAT32 entry kept); marks the sector to be written
FATSET: call FATAT
        ex de,hl
        ld hl,VAL
        ldi
        ldi
        ld a,1
        ld (FDIRTY),a
        ld a,(f16)
        or a
        ret nz
        ldi
        ld a,(de)
        and $F0
        ld b,a
        ld a,(hl)
        and $0F
        or b
        ld (de),a
        ret
; the FBUF sector to both copies, if it was changed
FATFLUSH:
        ld a,(FDIRTY)
        or a
        ret z
        ld hl,fat_sec
        ld de,sec
        call LD32
        ld hl,FBUF
        ld a,1
        call WRSECT
        ld hl,fat_sec
        ld de,sec
        call LD32
        ld hl,sec
        ld de,FATSZ
        call ADD32
        ld hl,FBUF
        ld a,1
        call WRSECT
        xor a
        ld (FDIRTY),a
        ret
SETEOC: ld hl,$FFFF
        ld (VAL),hl
        ld hl,$0FFF         ; (FAT16 writes two bytes: $FFFF)
        ld (VAL+2),hl
        ret

; ---------------------------------------------------------------- free clusters
SCANINIT:
        ld hl,HINT
        call VALIDCL
        jr nc,.h
        ld hl,two
        ld de,HINT
        call LD32
.h:     ld hl,HINT
        ld de,CUR
        call LD32
        ld hl,ncl
        ld de,LEFT
        jp LD32
; CLU = the next free cluster from CUR on (round the end); none left: E_FULL
NEXTFREE:
        ld hl,LEFT
        call ZERO4
        ld a,E_FULL
        jp z,FAILR
        ld hl,LEFT
        call DEC32
        ld hl,CUR
        ld de,CLU
        call LD32
        ld hl,CUR
        call INC32
        ld hl,CUR
        ld de,CLEND
        call LT32
        jr c,.in
        ld hl,two
        ld de,CUR
        call LD32
.in:    call FATGET
        ld hl,VAL
        call ZERO4
        jr nz,NEXTFREE
        ret
; CLU = a free cluster, marked as a chain's end
ALLOC1: call SCANINIT
        call NEXTFREE
        call SETEOC
        call FATSET
        call FATFLUSH
        ld hl,DELTA
        call DEC32
        ld hl,CUR
        ld de,HINT
        jp LD32
; (sec) = the first sector of CLU
CLUSEC: ld hl,CLU
        ld de,cl
        call LD32
        jp CL2SEC
ZEROX:  ld hl,XBUF
        ld de,XBUF+1
        ld bc,511
        ld (hl),0
        ldir
        ret
; the sectors of cluster CLU from sector A on are written from XBUF (spc - A of them), XBUF's content as it is
FILLCL: push af
        call CLUSEC
        pop af
        ld c,a
        ld a,(spc)
        sub c
        ret z
        ld b,a
        ld a,c
        ld hl,sec
        add a,(hl)
        ld (hl),a
        jr nc,.l
        inc hl
        inc (hl)
        jr nz,.l
        inc hl
        inc (hl)
        jr nz,.l
        inc hl
        inc (hl)
.l:     push bc
        ld hl,XBUF
        ld a,2
        call WRSECT
        ld hl,sec
        call INC32
        pop bc
        djnz .l
        ret

; ---------------------------------------------------------------- folders
DIRBEGIN:
        ld hl,DIRID
        call ZERO4
        jr nz,.sub
        ld a,(f16)
        or a
        ld hl,root_cl
        jp z,DIROPEN
        ld de,sec           ; FAT16: the root directory is a run of sectors
        call LD32
        xor a
        ld (sic),a
        ld (eoc),a
        inc a
        ld (isroot),a
        ld a,(rootn)
        ld (lim),a
        jp DIRT
.sub:   ld hl,DIRID
        jp DIROPEN
; the folder DIRID is looked through for FNAME. Found: CF clear, HL = the entry in SBUF (sector CURSEC). Not: CF set; HAVESLOT and SLOTSEC/SLOTOFF a free place, DLAST the last cluster.
DIRSCAN:
        call FATFLUSH
        xor a
        ld (HAVESLOT),a
        call DIRBEGIN
.sec:   ld a,(eoc)
        or a
        jp nz,.end
        ld hl,cl
        ld de,DLAST
        call LD32
        ld hl,sec
        ld de,CURSEC
        call LD32
        call CHECKNEXT
        ld hl,SBUF
        call RDNEXT
        ld hl,sec           ; the sector once more: a read carries no check of its own
        ld de,TVAL
        call LD32
        ld hl,CURSEC
        ld de,sec
        call LD32
        ld hl,XBUF
        call RDSEC
        ld hl,TVAL
        ld de,sec
        call LD32
        ld hl,SBUF
        ld de,XBUF
        call CMPSEC
        jp nz,E3
        ld hl,SBUF
.e:     ld a,(hl)
        or a
        jr z,.zero
        cp $E5
        jr nz,.used
        call .slot
        jr .next
.used:  push hl
        ld de,11
        add hl,de
        ld a,(hl)
        pop hl
        cp $0F
        jr z,.next
        and 8
        jr nz,.next
        ld de,FNAME
        call NCMP
        jr nz,.next
        push hl
        call FORGETFAT
        pop hl
        or a
        ret
.next:  ld de,32
        add hl,de
        ld a,h
        cp (SBUF+512)/256
        jr nz,.e
        jp .sec
.zero:  call .slot
.end:   call FORGETFAT
        scf
        ret
.slot:  ld a,(HAVESLOT)
        or a
        ret nz
        inc a
        ld (HAVESLOT),a
        push hl
        ld de,SBUF
        or a
        sbc hl,de
        ld (SLOTOFF),hl
        ld hl,CURSEC
        ld de,SLOTSEC
        call LD32
        pop hl
        ret

; before the walk leaves a cluster: its FAT sector is loaded and checked against the second copy (NEXTCL then reads it from FBUF: a single bad read cannot end a folder early)
CHECKNEXT:
        ld a,(isroot)
        or a
        ret nz
        ld a,(sic)
        inc a
        ld hl,lim
        cp (hl)
        ret nz
        ld hl,cl
        ld de,CLU
        call LD32
        call FATAT
        ld hl,CURSEC
        ld de,sec
        jp LD32

; HL = 32 bytes, DE = the name, A = attribute, the cluster in VAL, the size in T2
NEWENT: push af
        push hl
        push de
        ld d,h
        ld e,l
        inc de
        ld (hl),0
        ld bc,31
        ldir
        pop de
        pop hl
        push hl
        ex de,hl
        ld bc,11
        ldir
        pop hl
        pop af
        push hl
        ld bc,11
        add hl,bc
        ld (hl),a
        ld bc,5
        add hl,bc           ; +16, +18, +24: 1980-01-01 (no clock)
        ld (hl),$21
        inc hl
        inc hl
        ld (hl),$21
        ld bc,6
        add hl,bc
        ld (hl),$21
        pop hl
; HL = an entry: its cluster from VAL, its size from T2
SETENT: push hl
        ld bc,20
        add hl,bc
        ld a,(VAL+2)
        ld (hl),a
        inc hl
        ld a,(VAL+3)
        ld (hl),a
        ld bc,5
        add hl,bc           ; +26
        ld a,(VAL)
        ld (hl),a
        inc hl
        ld a,(VAL+1)
        ld (hl),a
        inc hl
        ex de,hl
        ld hl,T2
        ld bc,4
        ldir
        pop hl
        ret

; a new entry in folder DIRID: name FNAME, A = attribute, cluster NEWCL, size T2SZ. A full folder grows by a cluster.
ADDENTRY:
        ld (NENT),a
        call DIRSCAN
        jp nc,E3            ; the name is there after all: something was read wrong
        ld a,(HAVESLOT)
        or a
        jr nz,.have
        ld a,(isroot)
        or a
        ld a,E_FULL
        jp nz,FAILR
        ld hl,DLAST         ; only a cluster that ends its chain is linked on
        ld de,CLU
        call LD32
        call FATGET
        ld hl,VAL
        ld de,EOCV
        call LT32
        jp c,E3
        call ALLOC1         ; CLU: cleared before it is linked
        ld hl,CLU
        ld de,TVAL2
        call LD32
        call ZEROX
        xor a
        call FILLCL
        ld hl,DLAST
        ld de,CLU
        call LD32
        ld hl,TVAL2
        ld de,VAL
        call LD32
        call FATSET
        call FATFLUSH
        ld hl,TVAL2
        ld de,CLU
        call LD32
        call CLUSEC
        ld hl,sec
        ld de,SLOTSEC
        call LD32
        ld hl,0
        ld (SLOTOFF),hl
.have:  ld hl,SLOTSEC
        ld de,sec
        call LD32
        call RDV
        ld hl,NEWCL
        ld de,VAL
        call LD32
        ld hl,T2SZ
        ld de,T2
        call LD32
        ld hl,(SLOTOFF)
        ld de,SBUF
        add hl,de
        ld de,FNAME
        ld a,(NENT)
        call NEWENT
        ld hl,SBUF
        ld a,2
        jp WRSECT
TVAL2   equ VARS+229        ; 4
T2SZ    equ VARS+233        ; 4

; folder FNAME is made in DIRID, which becomes it
MKDIR:  ld hl,DIRID
        ld de,PARENT
        call LD32
        call ALLOC1
        ld hl,CLU
        ld de,NEWCL
        call LD32
        call ZEROX
        ld hl,T2
        call CLR4
        ld hl,NEWCL
        ld de,VAL
        call LD32
        ld hl,XBUF
        ld de,DOTNAME
        ld a,$10
        call NEWENT
        ld hl,PARENT
        ld de,VAL
        call LD32
        ld hl,XBUF+32
        ld de,DOTNAME+11
        ld a,$10
        call NEWENT
        ld hl,NEWCL
        ld de,CLU
        call LD32
        call CLUSEC
        ld hl,XBUF
        ld a,2
        call WRSECT
        call ZEROX
        ld a,1
        call FILLCL
        ld hl,PARENT
        ld de,DIRID
        call LD32
        ld hl,T2SZ
        call CLR4
        ld a,$10
        call ADDENTRY
        ld hl,NEWCL
        ld de,DIRID
        jp LD32
DOTNAME: db ".          ..         "

; DIRID = the folder that NCOMP names at PPTR lead to from the root; A = 1: what is missing is made
WALK:   ld (SEEN),a
        ld (NEWDIV),a
        ld hl,DIRID
        call CLR4
.c:     ld a,(NCOMP)
        or a
        ret z
        dec a
        ld (NCOMP),a
        ld hl,(PPTR)
        ld de,FNAME
        ld bc,11
        ldir
        ld (PPTR),hl
        call DIRSCAN
        jr c,.miss
        call ISDIR
        ld a,E_BUSYNAME
        jp z,FAILR
        ld de,VAL
        call ENTCP8
        ld hl,VAL
        ld de,DIRID
        call LD32
        jr .c
.miss:  ld a,(NEWDIV)
        or a
        ld a,E_PATH
        jp z,FAILR
        call MKDIR
        call FSUPD          ; (a send refused after this keeps the card's free count right)
        jp .c
; HL = an entry: DE = its cluster (4 bytes)
ENTCP8: push hl
        ld bc,$1A
        add hl,bc
        ldi
        ldi
        pop hl
        ld bc,$14
        add hl,bc
        ldi
        ldi
        ret

; ---------------------------------------------------------------- screen helpers
; the file's name at NAME, "12345678.123" at DE
PRNAME: ld hl,NAME
        ld b,8
.n:     ld a,(hl)
        inc hl
        cp ' '
        call nz,PUTCH
        djnz .n
        ld a,(hl)
        cp ' '
        ret z
        ld a,'.'
        call PUTCH
        ld b,3
.x:     ld a,(hl)
        inc hl
        cp ' '
        call nz,PUTCH
        djnz .x
        ret
; row A: the text at HL and the name
SHOWNAME:
        push hl
        push af
        call CLRROW
        pop af
        call ROWADDR
        pop hl
        call PRS
        jr PRNAME
; HL as a decimal number of 5 places at DE
PRDEC:  ld bc,-10000
        call .d
        ld bc,-1000
        call .d
        ld bc,-100
        call .d
        ld bc,-10
        call .d
        ld bc,-1
.d:     ld a,'0'-1
.l:     inc a
        add hl,bc
        jr c,.l
        sbc hl,bc
        jp PUTCH

; ---------------------------------------------------------------- BEGIN
OPBEGIN:
        xor a
        ld (STATE),a
        ld hl,(LEN)
        ld de,20
        or a
        sbc hl,de
        ld a,E_REQ
        jp c,FAILR
        ld a,(PAY+8)
        cp 5
        ld a,E_REQ
        jp nc,FAILR
        ld a,(PAY+3)        ; 16 MB at most
        or a
        ld a,E_BIG
        jp nz,FAILR
        ld hl,PAY
        ld de,SIZE
        ld bc,4
        ldir
        ld hl,PAY+4
        ld de,WANT
        ld bc,4
        ldir
        ld a,(PAY+8)
        ld (NCOMP),a
        ld hl,PAY+9
        ld (PPTR),hl
        ld l,a
        ld h,0
        ld d,h
        ld e,l
        add hl,hl
        add hl,hl
        add hl,de           ; 5n
        add hl,hl           ; 10n
        add hl,de           ; 11n
        ld de,PAY+9
        add hl,de
        ld de,NAME
        ld bc,11
        ldir
        call CARDOPEN
        ld a,(NFATS)
        cp 2
        ld a,E_RO
        jp nz,FAILR
        ld a,1
        call WALK
        ld hl,NAME
        ld de,FNAME
        ld bc,11
        ldir
        call DIRSCAN
        jr c,.free
        ld de,11
        add hl,de
        ld a,(hl)
        and $11             ; a folder or read-only
        ld a,E_BUSYNAME
        jp nz,FAILR
.free:  ld hl,(SIZE)        ; NSECT = (size + 511) >> 9
        ld a,(SIZE+2)
        ld de,511
        add hl,de
        adc a,0
        ld l,h
        ld h,a
        srl h
        rr l
        ld (NSECT),hl
        inc hl              ; NBLK = (NSECT + 1) / 2
        srl h
        rr l
        ld (NBLK),hl
        ld hl,(NSECT)       ; NCLUS = (NSECT + spc - 1) >> shift
        ld a,(spc)
        dec a
        ld e,a
        ld d,0
        add hl,de
        ld a,(shift)
        or a
        jr z,.ns
.sh:    srl h
        rr l
        dec a
        jr nz,.sh
.ns:    ld (NCLUS),hl
        ld de,MAXCL+1
        or a
        sbc hl,de
        ld a,E_BIG
        jp nc,FAILR
        call FORGETFAT
        call SCANINIT
        ld hl,LIST
        ld (PPTR),hl
        ld bc,(NCLUS)
.al:    ld a,b
        or c
        jr z,.done
        push bc
        call NEXTFREE
        ld de,(PPTR)
        ld hl,CLU
        call LD32
        ld (PPTR),de
        pop bc
        dec bc
        jr .al
.done:  ld hl,CUR
        ld de,HINT
        call LD32
        ld hl,0
        ld (EXPECT),hl
        ld a,1
        ld (STATE),a
        ld hl,S_RECV
        ld a,4
        call SHOWNAME
        jp DONE

; ---------------------------------------------------------------- DATA
; A = what STATE says to a request that needs a file in hand
NEEDFILE:
        ld a,(STATE)
        cp 1
        ret z
        cp 3
        ld a,(FAILC)
        jp z,FAILR
        ld a,E_REQ
        jp FAILR
OPDATA: call NEEDFILE
        ld hl,(PAY)         ; the block
        ld de,(EXPECT)
        inc hl
        or a
        sbc hl,de
        jp z,DONE           ; the last one again: its reply was lost
        ld hl,(PAY)
        or a
        sbc hl,de
        ld a,E_REQ
        jp nz,.no
        ld hl,(NBLK)
        ld de,(EXPECT)
        or a
        sbc hl,de
        jp z,.no
        ; its length: 1024, or what is left
        dec hl
        ld a,h
        or l
        ld hl,1024
        jr nz,.len
        ld hl,(SIZE)
        ld a,h
        and 3
        ld h,a
        or l
        jr nz,.len
        ld hl,1024
.len:   inc hl
        inc hl
        ld de,(LEN)
        or a
        sbc hl,de
        ld a,E_REQ
        jr nz,.no
        ld de,0
        xor a
        call REPLY          ; before the write: the PC sends the next block meanwhile
        ld a,1
        ld (QUIET),a
        ld hl,(LEN)         ; what follows the file's end is zeros
        ld de,PAY
        add hl,de
        ex de,hl
        ld hl,PAY+1026
        or a
        sbc hl,de
        jr z,.w
        jr c,.w
        ld b,h
        ld c,l
        ld h,d
        ld l,e
        ld (hl),0
        dec bc
        ld a,b
        or c
        jr z,.w
        inc de
        ldir
.w:     ld hl,(EXPECT)
        add hl,hl
        ld (VI),hl
        call .one
        ld hl,(VI)
        inc hl
        ld (VI),hl
        ld de,(NSECT)
        or a
        sbc hl,de
        jr nc,.next
        ld hl,PAY+514
        call .sec
.next:  ld hl,(EXPECT)
        inc hl
        ld (EXPECT),hl
        ld a,6
        call CLRROW
        ld a,6
        call ROWADDR
        ld hl,(EXPECT)
        call PRDEC
        ld hl,S_DOTS
        call PRS
        xor a
        ld (QUIET),a
        jp MAIN
.no:    jp FAILR
.one:   ld hl,PAY+2
; HL = 512 bytes to file sector VI
.sec:   ld (PPTR),hl
        call FILESEC
        ld hl,(PPTR)
        xor a
        jp WRSECT
; (sec) = sector VI of the file
FILESEC:
        ld hl,(VI)
        ld a,(shift)
        or a
        jr z,.ci
.sh:    srl h
        rr l
        dec a
        jr nz,.sh
.ci:    add hl,hl
        add hl,hl
        ld de,LIST
        add hl,de
        ld de,cl
        call LD32
        call CL2SEC
        ld a,(spc)
        dec a
        ld hl,VI
        and (hl)
        ld hl,sec
        add a,(hl)
        ld (hl),a
        ld b,3
.c:     inc hl
        ld a,(hl)
        adc a,0
        ld (hl),a
        djnz .c
        ret

; ---------------------------------------------------------------- COMMIT
OPCOMMIT:
        ld a,(STATE)
        cp 2
        jp z,SAVEDR
        call NEEDFILE
        xor a
        ld (WARN),a
        ld (SWITCHED),a
        ld hl,(NBLK)
        ld de,(EXPECT)
        or a
        sbc hl,de
        ld a,E_REQ
        jp nz,FAILR
        ld hl,S_CHECK
        ld a,8
        call ROWMSG
        ; every sector read back, the file's bytes into the CRC
        ld a,1
        out ($D3),a
        ld hl,(SIZE)
        ld (REM),hl
        ld a,(SIZE+2)
        ld (REM+2),a
        ld hl,0
        ld (VI),hl
.v:     ld hl,(VI)
        ld de,(NSECT)
        or a
        sbc hl,de
        jr nc,.ve
        call FILESEC
        call RDFAST
        ld hl,(REM)
        ld a,(REM+2)
        or a
        jr nz,.full
        ld de,513
        push hl
        or a
        sbc hl,de
        pop hl
        jr c,.part
.full:  ld hl,512
.part:  push hl
        ex de,hl
        ld hl,(REM)
        ld a,(REM+2)
        or a
        sbc hl,de
        sbc a,0
        ld (REM),hl
        ld (REM+2),a
        pop de              ; bytes of this sector
        ld hl,VBUF
        ld c,$D7
        ld a,d              ; 512, 256+n or n
        cp 2
        jr nz,.n2
        ld b,0
        otir
        otir
        jr .nx
.n2:    or a
        jr z,.n1
        ld b,0
        otir
.n1:    ld b,e
        ld a,e
        or a
        jr z,.nx
        otir
.nx:    ld hl,(VI)
        inc hl
        ld (VI),hl
        jr .v
.ve:    ld hl,WANT
        ld c,4
.cr:    in a,($D5)
        cp (hl)
        ld a,E_VERIFY
        jp nz,FAILR
        inc hl
        dec c
        jr nz,.cr
        ; the chain
        call FORGETFAT
        ld hl,(NCLUS)
        ld a,h
        or l
        jr z,.dir
        ld (CNT2),hl
        ld hl,LIST
        ld (PPTR),hl
.ch:    ld hl,(PPTR)
        ld de,CLU
        call LD32
        ld (PPTR),hl
        ld hl,(CNT2)
        dec hl
        ld (CNT2),hl
        ld a,h
        or l
        jr z,.last
        ld hl,(PPTR)
        ld de,VAL
        call LD32
        jr .put
.last:  call SETEOC
.put:   call FATSET
        ld hl,(CNT2)
        ld a,h
        or l
        jr nz,.ch
        call FATFLUSH
        ld hl,(NCLUS)       ; DELTA -= NCLUS
        ld (T2),hl
        ld hl,0
        ld (T2+2),hl
        ld hl,DELTA
        ld de,T2
        call SUB32
.dir:   ld hl,NEWCL
        call CLR4
        ld hl,(NCLUS)
        ld a,h
        or l
        jr z,.nc
        ld hl,LIST
        ld de,NEWCL
        call LD32
.nc:    ld hl,SIZE
        ld de,T2SZ
        call LD32
        ld hl,OLDCL
        call CLR4
        ld hl,NAME
        ld de,FNAME
        ld bc,11
        ldir
        call DIRSCAN
        jr c,.new
        push hl
        ld de,11
        add hl,de
        ld a,(hl)
        and $11
        pop hl
        ld a,E_BUSYNAME
        jp nz,FAILR
        ld de,OLDCL
        push hl
        call ENTCP8
        pop hl
        ld de,SBUF
        or a
        sbc hl,de
        ld (ENTOFF),hl
        ld hl,CURSEC
        ld de,sec
        call LD32
        call RDV
        ld hl,(ENTOFF)
        ld de,SBUF
        add hl,de
        push hl
        ld de,FNAME
        call NCMP
        pop hl
        jp nz,E3
        push hl
        ld hl,NEWCL
        ld de,VAL
        call LD32
        ld hl,T2SZ
        ld de,T2
        call LD32
        pop hl
        call SETENT
        ld de,11
        add hl,de
        set 5,(hl)
        ld hl,SBUF
        ld a,2
        call WRSECT         ; from here the file is the new one
        jr .old
.new:   ld a,$20
        call ADDENTRY
.old:   ld a,1
        ld (SWITCHED),a     ; a failure from here on: saved, with a warning
        ld hl,OLDCL
        call VALIDCL
        call nc,FREECHAIN
        call FSUPD
FINISH: xor a
        ld (SWITCHED),a
        ld a,2
        ld (STATE),a
        ld a,8
        call CLRROW
        ld hl,S_SAVED
        ld a,4
        call SHOWNAME
; the answer to COMMIT: one byte, 1 = saved but the old copy's space or the free count may be wrong
SAVEDR: ld a,(WARN)
        ld (PAY),a
        ld de,1
        xor a
        call REPLY
        jp MAIN
CNT2    equ VARS+237        ; 2
; the old file's clusters from OLDCL are free
FREECHAIN:
        ld hl,OLDCL
        ld de,CLU
        call LD32
        ld hl,ncl
        ld de,LEFT
        call LD32
.l:     call FATGET
        ld hl,VAL
        ld de,TVAL2
        call LD32
        ld hl,VAL
        call CLR4
        call FATSET
        ld hl,DELTA
        call INC32
        ld hl,LEFT
        call DEC32
        ld hl,LEFT
        call ZERO4
        jr z,.end
        ld hl,TVAL2
        call VALIDCL
        jr c,.end
        ld hl,TVAL2
        ld de,CLU
        call LD32
        jr .l
.end:   jp FATFLUSH

; sector (sec) to VBUF with the automatic read (21 T a byte); fails through E3
RDFAST: ld a,$51            ; CMD17
        call CMDSEC
        ld hl,cmdbuf
        call SDC
        or a
        jr nz,.bad
        ld hl,(frames)
        ld (tmo),hl
.t:     ld a,$FF
        call SPIX
        cp $FE
        jr z,.got
        cp $FF
        jr nz,.bad
        ld hl,(frames)
        ld de,(tmo)
        or a
        sbc hl,de
        ld a,l
        cp 12
        jr c,.t
        jr .bad
.got:   ld a,(fastb)
        or 1+8
        out ($C3),a
        ld a,$FF
        out ($C1),a         ; byte 0 under way; each read starts the next
.w:     in a,($C3)
        rla
        jr c,.w
        ld hl,VBUF
        ld bc,$00C1
        inir
        inir
.w2:    in a,($C3)          ; the first CRC byte is under way
        rla
        jr c,.w2
        ld a,(fastb)
        or 1
        out ($C3),a
        ld a,$FF
        call SPIX
        jp SDDES
.bad:   call SDDES
        jp E3

; ---------------------------------------------------------------- LIST
OPLIST: ld hl,(PAY)
        ld (SKIP),hl
        ld a,(PAY+2)
        cp 5
        ld a,E_REQ
        jp nc,FAILR
        ld a,(PAY+2)
        ld (NCOMP),a
        ld hl,PAY+3
        ld (PPTR),hl
        call CARDOPEN
        xor a
        call WALK
        call FORGETFAT
        call DIRBEGIN
        xor a
        ld (NENT),a
        ld (PAY),a
        ld hl,PAY+2
        ld (PPTR),hl
.l:     call DIRN
        jr c,.end
        ld a,(hl)
        cp '.'
        jr z,.l
        ld de,(SKIP)
        ld a,d
        or e
        jr z,.take
        dec de
        ld (SKIP),de
        jr .l
.take:  ld a,(NENT)
        cp 60
        jr nc,.more
        inc a
        ld (NENT),a
        ld de,(PPTR)
        push hl
        ld bc,12            ; name and attribute
        ldir
        pop hl
        ld bc,28
        add hl,bc
        ld bc,4
        ldir
        ld (PPTR),de
        jr .l
.more:  ld a,1
        ld (PAY),a
.end:   ld a,(NENT)
        ld (PAY+1),a
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        inc hl
        inc hl
        ex de,hl
        call FORGETFAT
        xor a
        call REPLY
        jp MAIN
