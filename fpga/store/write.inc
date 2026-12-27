; Ours (storage step C), MIT. Writing c: (fpga/STORAGE_REDESIGN.md 5 and 7; fpga/STORAGE_BRIEF.md 6.3, 6.4): OPEN_WRITE, OPEN_APPEND, the full buffer, FLUSH, CLOSE, DISCARD, ERASE.
; Order: data, the FAT (both copies), the directory, FSInfo, then the old clusters. Every write goes through WRSECT, which checks the sector against its kind's range.
; FAT changes are written at once (memory and card never differ), so a cluster is taken from the moment it is marked and every writer sees it (F-216). A new chain is in no
; directory until FLUSH or CLOSE: a cut leaves the old file, whole, and lost clusters at most. Everything about an unfinished file is in its handle's record.
MAX_WRITERS equ 4           ; F-216, REMAINING_PLAN.md A: every handle may write. The one limit is the four handles. 1 to 4 (below 4 the next writer gets error 7).
K_DATA    equ 0
K_FAT     equ 1
K_DIR     equ 2
K_INFO    equ 3

H_NAME    equ 16            ; 11 (also set for a read handle: a name in use is not opened for writing)
H_FIRST   equ 28            ; 4: first cluster of the file being written (0: none yet)
H_KEPT    equ 32            ; 4: the last cluster of what the folder already holds (0: none of the chain); DISCARD frees what comes after it
H_ENTS    equ 36            ; 4: sector of the folder entry (0: not placed yet)
H_ENTO    equ 40            ; 2: its offset
H_DIRTY   equ 42            ; the cache holds bytes the card does not

WVARS     equ WORK + $300
WRST      equ WVARS + 0     ; writing to this card: 0 not looked at, 1 yes, 2 no
NFATS     equ WVARS + 1
FATSZ     equ WVARS + 2     ; 4
FATVER    equ WVARS + 6     ; 4: the FAT sector whose two copies were found equal
FSINFO    equ WVARS + 10    ; 4: its sector (0: none)
HINT      equ WVARS + 14    ; 4: where the search for a free cluster starts
DELTA     equ WVARS + 18    ; 4: clusters freed less clusters taken since FSInfo was last written
DEND      equ WVARS + 22    ; 4: first sector after the data area
CLU       equ WVARS + 26    ; 4: the cluster the FAT routines work on
VAL       equ WVARS + 30    ; 4: a FAT entry
PREV      equ WVARS + 34    ; 4: ALLOC: link the new cluster behind this one (0: none)
NEWC      equ WVARS + 38    ; 4: the cluster ALLOC gave
CLEND     equ WVARS + 42    ; 4: ncl + 2
SCANN     equ WVARS + 46    ; 4: entries ALLOC has still to look at
TA        equ WVARS + 50    ; 4: scratch
CURSEC    equ WVARS + 54    ; 4: the folder sector in SBUF
SLOTSEC   equ WVARS + 58    ; 4: a free place in the folder
SLOTOFF   equ WVARS + 62    ; 2
HAVESLOT  equ WVARS + 64
DLAST     equ WVARS + 65    ; 4: the folder's last cluster
LFNN      equ WVARS + 69    ; sectors the long-name entries before this entry lie in (0: none)
LFNOFF    equ WVARS + 70    ; 2
LFNSEC    equ WVARS + 72    ; 3 x 4
FCL       equ WVARS + 84    ; 4: the FILES folder's cluster
ENTSEC    equ WVARS + 88    ; 4
ENTOFF    equ WVARS + 92    ; 2
OLDCL     equ WVARS + 94    ; 4
PUTN      equ WVARS + 98    ; 2
PUTI      equ WVARS + 100
ISNEW     equ WVARS + 101
CLOSING   equ WVARS + 102   ; OPENW: the command, 2 or 3
SKIPN     equ WVARS + 104   ; 4
YCNT      equ WVARS + 108
CHUNK     equ WVARS + 110   ; 2
ALN       equ WVARS + 112   ; 2: ALLOC: the entries looked at in this sector
XBUF      equ WORK + $1000  ; 512: the second FAT copy, and clearing a new folder cluster

; ---------------------------------------------------------------- small helpers
; HL -> IX + A (the records lie on 64-byte boundaries)
IXF:    push ix
        pop hl
        add a,l
        ld l,a
        ret
; CF set if the 32-bit number at (HL) is below that at (DE)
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
; CF set unless (HL) is a cluster of this volume: 2 to ncl+1. Uses TA.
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

; ---------------------------------------------------------------- the one routine that writes: A = the kind, HL = 512 bytes, (sec) = where
WRSECT: ld (TA),hl
        ld c,a
        ld a,(WRST)
        cp 1
        ld a,5
        jp nz,FS_ERR
        ld a,c
        cp K_FAT
        jr z,.fat
        cp K_INFO
        jp z,.info
        cp K_DIR
        jr nz,.data
        ld a,(f16)
        or a
        jr z,.data
        ld hl,sec           ; FAT16: a folder sector may be in the root directory
        ld de,data_start
        call LT32
        jr nc,.data
        ld hl,sec
        ld de,root_cl
        call LT32
        jp c,.no
        ld a,(rootn)
        ld c,a
        ld b,0
        ld hl,(root_cl)
        add hl,bc
        ld (SKIPN),hl
        ld hl,(root_cl+2)
        ld bc,0
        adc hl,bc
        ld (SKIPN+2),hl
        ld hl,sec
        ld de,SKIPN
        call LT32
        jp c,.go
        jp .no
.data:  ld hl,sec
        ld de,data_start
        call LT32
        jp c,.no
        ld hl,sec
        ld de,DEND
        call LT32
        jp c,.go
        jp .no
.fat:   ld hl,sec
        ld de,fat_start
        call LT32
        jp c,.no
        ld hl,(FATSZ)
        ld (SKIPN),hl
        ld hl,(FATSZ+2)
        ld (SKIPN+2),hl
        ld hl,SKIPN
        ld de,FATSZ
        call ADD32
        ld hl,SKIPN
        ld de,fat_start
        call ADD32
        ld hl,sec
        ld de,SKIPN
        call LT32
        jp c,.go
        jp .no
.info:  ld hl,FSINFO
        call ZERO4
        jp z,.no
        ld hl,sec
        ld de,FSINFO
        call CMP4
        jp z,.go
.no:    ld a,6
        jr .bad
.go:    ld hl,(TA)
        call CARD_WRITE
        ret nc
        ld a,(SD_RO)        ; the card takes a wrong CRC, or refused CRC: it is not written to
        or a
        ld a,6
        jr z,.bad
        ld a,2              ; the card stays started: another start would forget this and write again
        ld (WRST),a
        call .nofat
        ld a,(FLAGS)
        call SETFLAGS
        ld a,5
        jp FS_ERR
.bad:   push af
        xor a
        ld (MOUNTED),a
        call .nofat
        pop af
        jp FS_ERR
.nofat: ld hl,$FFFF         ; FBUF may not be what the card holds
        ld (fat_sec),hl
        ld (fat_sec+2),hl
        ret

; ---------------------------------------------------------------- may this card be written? (once after each start of the card)
WRNEED: ld a,(WRST)
        or a
        call z,WRPREP
        ld a,(WRST)
        cp 1
        ret z
        ld a,5
        jp FS_ERR
WRPREP: ld hl,part_lba
        ld de,sec
        call LD32
        ld hl,SBUF
        call RDSEC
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
        ld a,(SBUF+$28)
        and $80             ; FAT32 with mirroring off: read only
        jp nz,.ro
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
.nofs:  ld a,(NFATS)
        cp 2
        jp nz,.ro
        ld hl,ncl           ; DEND = data_start + (ncl << shift); CLEND = ncl + 2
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
        ld hl,$FFFF
        ld (FATVER),hl
        ld (FATVER+2),hl
        ld hl,DELTA
        call CLR4
        ld hl,two
        ld de,HINT
        call LD32
        ld hl,FSINFO
        call ZERO4
        jr z,.ok
        call RDINFO
        jr c,.ok
        ld hl,SBUF+$1E8     ; the card's own count says full (the PC that filled it wrote it): ALLOC does not search
        call ZERO4
        jr nz,.nz
        call CLR4ALL
.nz:    ld hl,SBUF+$1EC     ; the card's own hint
        call VALIDCL
        jr c,.ok
        ld hl,SBUF+$1EC
        ld de,HINT
        call LD32
.ok:    ld a,(SD_RO)
        or a
        jr nz,.ro
        ld a,1
        ld (WRST),a
        ret
.ro:    ld a,2
        ld (WRST),a
        ld a,(FLAGS)
        jp SETFLAGS

; the free count is complete and 0
CLR4ALL:
        ld hl,FREECL
        call CLR4
        ld a,1
        ld (FREEOK),a
        ret

; the FSInfo sector to SBUF; CF set (and FSINFO forgotten) when it is not one
RDINFO: ld hl,FSINFO
        ld de,sec
        call LD32
        ld hl,SBUF
        call RDSEC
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

; FSInfo takes the clusters taken and freed since it was last written, and the hint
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
        ld hl,$FFFF
        ld (SBUF+$1E8),hl
        ld (SBUF+$1EA),hl
.hint:  ld hl,HINT
        ld de,SBUF+$1EC
        call LD32
        ld hl,DELTA
        call CLR4
        ld hl,SBUF
        ld a,K_INFO
        jp WRSECT

; ---------------------------------------------------------------- the FAT
; (CLU) -> its FAT sector in FBUF, HL = the entry
FATAT:  call FATSECOF       ; TA = the sector
        ld hl,TA
        ld de,fat_sec
        call CMP4
        jr z,.have
        ld hl,TA
        ld de,sec
        call LD32
        ld hl,$FFFF         ; FBUF is about to change
        ld (fat_sec),hl
        ld (fat_sec+2),hl
        ld hl,FBUF
        call RDSEC
        ld hl,sec
        ld de,fat_sec
        call LD32
.have:  ld a,(CLU)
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
FATSECOF:
        ld a,(f16)
        or a
        jr z,.s32
        ld a,(CLU+1)
        ld (TA),a
        xor a
        ld (TA+1),a
        ld (TA+2),a
        jr .top
.s32:   ld a,(CLU)
        add a,a
        ld a,(CLU+1)
        rla
        ld (TA),a
        ld a,(CLU+2)
        rla
        ld (TA+1),a
        ld a,(CLU+3)
        rla
        ld (TA+2),a
        xor a
.top:   ld (TA+3),a
        ld hl,TA
        ld de,fat_start
        jp ADD32
; Z if the clusters (CLU) and (HL) are in the same FAT sector
SAMESEC:
        ld a,(f16)
        or a
        jr nz,.s16
        ld a,(CLU)
        xor (hl)
        and $80
        ret nz
.s16:   inc hl
        ld a,(CLU+1)
        cp (hl)
        ret nz
        inc hl
        ld a,(CLU+2)
        cp (hl)
        ret nz
        inc hl
        ld a,(CLU+3)
        cp (hl)
        ret
; before the sector in FBUF (copy 1) is changed, the two copies are made sure equal. They differ when a command was stopped between the two writes (copy 1 is always written first, so it is the newer): copy 1 then
; goes over copy 2, as fsck.fat does, if every entry in it is possible (F-218). Else the card is read only until a PC has repaired it. Keeps nothing but the stack; yields.
FATPREP:
        ld hl,fat_sec
        ld de,FATVER
        call CMP4
        ret z
        ld hl,fat_sec
        ld de,sec
        call LD32
        ld hl,sec
        ld de,FATSZ
        call ADD32
        ld hl,XBUF
        call RDSEC
        ld hl,FBUF
        ld de,XBUF
        ld bc,512
.c:     ld a,(de)
        cpi
        jr nz,.differ
        inc de
        jp pe,.c
        ld a,(SD_PROVED)    ; the card's first write proves its CRC check: let it be copy 2 with its own contents, so a card that takes a wrong CRC is left with equal copies
        or a
        ld hl,XBUF
        call z,FATCOPY2
.same:  ld hl,fat_sec
        ld de,FATVER
        jp LD32
.differ:
        call FATSANE
        jr c,.bad
        ld hl,FBUF
        call FATCOPY2
        jr .same
.bad:   ld a,2
        ld (WRST),a
        ld a,(FLAGS)
        call SETFLAGS
        ld a,5
        jp FS_ERR
; the 512 bytes at HL to copy 2 of the sector in FBUF
FATCOPY2:
        push hl
        ld hl,fat_sec
        ld de,sec
        call LD32
        ld hl,sec
        ld de,FATSZ
        call ADD32
        pop hl
        ld a,K_FAT
        jp WRSECT
; CF set unless every entry of FBUF is one a FAT can hold: free, a cluster of this volume, bad, or a chain's end. Entries 0 and 1 of the FAT are not clusters and are not looked at.
FATSANE:
        ld hl,fat_sec
        ld de,fat_start
        call CMP4
        ld hl,FBUF
        ld b,128
        ld c,4              ; bytes an entry
        ld a,(f16)
        jr z,.first
        or a
        jr z,.e
        ld b,0              ; 256
        ld c,2
        jr .e
.first: or a
        ld hl,FBUF+8
        ld b,126
        jr z,.e
        ld hl,FBUF+4
        ld b,254
        ld c,2
.e:     ld a,b
        and 15
        call z,YIELD
        push hl
        push bc
        call FATGET         ; VAL = the entry
        ld hl,VAL
        call ZERO4
        jr z,.fine
        ld hl,VAL
        call VALIDCL
        jr nc,.fine
        ld a,(VAL+3)        ; bad ($0FFFFFF7, $FFF7) or a chain's end (to $0FFFFFFF, $FFFF)
        ld c,a
        ld a,(VAL+2)
        ld b,a
        ld a,(f16)
        or a
        jr nz,.w16
        ld a,c
        cp $0F
        jr nz,.no
        inc b
        jr nz,.no
.w16:   ld a,(VAL+1)
        inc a
        jr nz,.no
        ld a,(VAL)
        cp $F7
        jr c,.no
.fine:  pop bc
        pop hl
        ld a,c
        call ADDHL
        djnz .e
        or a
        ret
.no:    pop bc
        pop hl
        scf
        ret
ADDHL:  add a,l
        ld l,a
        ret nc
        inc h
        ret
; FBUF to both copies
FATFLUSH:
        ld hl,fat_sec
        ld de,sec
        call LD32
        ld hl,FBUF
        ld a,K_FAT
        call WRSECT
        ld hl,fat_sec
        ld de,sec
        call LD32
        ld hl,sec
        ld de,FATSZ
        call ADD32
        ld hl,FBUF
        ld a,K_FAT
        jp WRSECT
; the entry at HL -> VAL (the top 4 bits of a FAT32 entry are not part of it)
FATGET: ld de,VAL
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
.s:     xor a
        ld (de),a
        inc de
        ld (de),a
        ret
; VAL -> the entry at HL (the top 4 bits of a FAT32 entry are kept)
FATPUT: ld de,VAL
        ex de,hl
        ldi
        ldi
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
SETEOC: ld hl,$FFFF
        ld (VAL),hl
        ld hl,$0FFF
        ld a,(f16)
        or a
        jr z,.s
        ld hl,0
.s:     ld (VAL+2),hl
        ret

; BC = the smaller of BC and the 32-bit number at (HL)
MINBC:  inc hl
        inc hl
        ld a,(hl)
        inc hl
        or (hl)
        ret nz
        dec hl
        dec hl
        ld d,(hl)
        dec hl
        ld e,(hl)
        ex de,hl
        or a
        sbc hl,bc
        ret nc
        add hl,bc
        ld b,h
        ld c,l
        ret

; ---------------------------------------------------------------- the one routine that gives out clusters: NEWC = a free one, marked as the end of a chain, linked behind (PREV) if that is not 0. A = 4: none.
ALLOC:  ld a,(FREEOK)       ; a free count known to be 0: full at once (a search of a large card takes seconds)
        cp 1
        jr nz,.go
        ld hl,FREECL
        call ZERO4
        ld a,4
        jp z,FS_ERR
.go:    ld hl,HINT
        call VALIDCL
        jr nc,.h
        ld hl,two
        ld de,HINT
        call LD32
.h:     ld hl,HINT
        ld de,CLU
        call LD32
        ld hl,ncl
        ld de,SCANN
        call LD32
        ; one FAT sector a step, in a tight loop (under 13,000 T)
.sec:   call YIELD
        call FATAT          ; HL = the entry of CLU
        push hl
        ld hl,CLEND         ; TA = the clusters from CLU to the last
        ld de,TA
        call LD32
        ld hl,TA
        ld de,CLU
        call SUB32
        ld a,(CLU)          ; BC = the entries from CLU to the sector's end
        ld c,a
        ld b,0
        ld a,(f16)
        or a
        jr nz,.n16
        res 7,c
        ld a,128
        sub c
        ld c,a
        jr .lim
.n16:   xor a
        sub c
        ld c,a
        jr nz,.lim
        inc b
.lim:   ld hl,TA            ; ... and no more than are left, or than have still to be looked at
        call MINBC
        ld hl,SCANN
        call MINBC
        ld (ALN),bc
        pop hl
        ld b,c              ; (256 is 0, which DJNZ takes as 256)
        ld a,(f16)
        or a
        jr nz,.s16
.s32:   ld a,(hl)
        inc hl
        or (hl)
        inc hl
        or (hl)
        jr nz,.u32
        inc hl
        ld a,(hl)
        and $0F             ; the top 4 bits are not part of the entry
        dec hl
        jr z,.f32
.u32:   inc hl
        inc hl
        djnz .s32
        jr .none
.s16:   ld a,(hl)
        inc hl
        or (hl)
        jr z,.f16
        inc hl
        djnz .s16
        jr .none
.f32:   dec hl
.f16:   dec hl              ; HL = the free entry; CLU + the entries passed over
        ld a,(ALN)
        sub b
        ld (TA),a
        xor a
        ld (TA+1),a
        ld (TA+2),a
        ld (TA+3),a
        push hl
        ld hl,CLU
        ld de,TA
        call ADD32
        pop hl
        jr .found
.none:  ld bc,(ALN)
        ld (TA),bc
        ld hl,0
        ld (TA+2),hl
        ld hl,SCANN
        ld de,TA
        call SUB32
        ld hl,SCANN
        call ZERO4
        jr z,.full
        ld hl,CLU
        ld de,TA
        call ADD32
        ld hl,CLU
        ld de,CLEND
        call LT32
        jp c,.sec
        ld hl,two
        ld de,CLU
        call LD32
        jp .sec
.full:  ld hl,FREECL        ; every entry looked at: the count is known now
        call CLR4
        ld a,1
        ld (FREEOK),a
        ld a,4
        jp FS_ERR
.found: push hl
        call FATPREP
        call SETEOC
        pop hl
        call FATPUT
        ld hl,CLU
        ld de,NEWC
        call LD32
        ld hl,PREV
        call ZERO4
        jr z,.one
        ld hl,PREV
        call SAMESEC
        jr nz,.two2
        ld hl,PREV          ; both in this sector: one write
        ld de,CLU
        call LD32
        call FATAT
        push hl
        ld hl,NEWC
        ld de,VAL
        call LD32
        pop hl
        call FATPUT
.one:   call FATFLUSH
        jr .done
.two2:  call FATFLUSH       ; the new cluster's mark first: a cut leaves a lost cluster, never a chain into a free one
        ld hl,PREV
        ld de,CLU
        call LD32
        call FATAT
        push hl
        call FATPREP
        ld hl,NEWC
        ld de,VAL
        call LD32
        pop hl
        call FATPUT
        call FATFLUSH
.done:  ld hl,NEWC
        ld de,HINT
        call LD32
        ld hl,DELTA
        call DEC32
        ld a,(FREEOK)
        cp 2
        jr nz,.nc
        xor a
        ld (FREEOK),a
.nc:    cp 1
        ret nz
        ld hl,FREECL
        jp DEC32

; (CLU) and what follows it in its chain become free. One read and one write of each FAT sector concerned.
FREECHAIN:
        ld hl,CLU
        call VALIDCL
        ret c
        call YIELD
        call FATAT
        push hl
        call FATPREP
        call YIELD          ; the compare was most of a step
        pop hl
        ld a,8
        ld (YCNT),a
.e:     push hl
        call FATGET         ; VAL = the next
        pop hl
        ld (hl),0
        inc hl
        ld (hl),0
        inc hl
        ld a,(f16)
        or a
        jr nz,.z
        ld (hl),0
        inc hl
        ld a,(hl)
        and $F0
        ld (hl),a
.z:     ld hl,DELTA
        call INC32
        ld a,(FREEOK)
        cp 2
        jr nz,.nc
        xor a
        ld (FREEOK),a
.nc:    cp 1
        jr nz,.nf
        ld hl,FREECL
        call INC32
.nf:    ld hl,VAL
        call VALIDCL
        jr c,.end
        ld hl,VAL
        call SAMESEC
        jr nz,.other
        ld hl,VAL
        ld de,CLU
        call LD32
        ld hl,YCNT
        dec (hl)
        jr nz,.same
        call YIELD
        ld a,8
        ld (YCNT),a
.same:  call FATAT          ; the sector is here
        jr .e
.other: ld hl,VAL           ; VAL stays over the writes: keep it in PREV
        ld de,PREV
        call LD32
        call FATFLUSH
        ld hl,PREV
        ld de,CLU
        call LD32
        jp FREECHAIN
.end:   jp FATFLUSH

; ---------------------------------------------------------------- the folder
; the open folder (DIROPEN, ROOTOPEN) is looked through for the 11 bytes at (FINDPAT). Found: CF clear, SBUF holds sector CURSEC, HL = the entry. Not found: CF set, HAVESLOT and
; SLOTSEC/SLOTOFF name a free place if there is one, DLAST the last cluster. LFNN, LFNSEC, LFNOFF: the long-name entries in front of the one found.
DIRSCAN:
        xor a
        ld (HAVESLOT),a
        ld (LFNN),a
.sec:   ld a,(eoc)
        or a
        jr nz,.end
        ld hl,sec
        ld de,CURSEC
        call LD32
        ld hl,SBUF
        call RDNEXT
        ld hl,SBUF
.e:     ld a,(hl)
        or a
        jr z,.zero
        cp $E5
        jr nz,.used
        call .slot
        jr .drop
.used:  push hl
        ld de,11
        add hl,de
        ld a,(hl)
        pop hl
        cp $0F
        jr z,.lfn
        and 8
        jr nz,.drop
        ld de,(FINDPAT)
        call NCMP
        jr nz,.drop
        or a
        ret
.drop:  xor a
        ld (LFNN),a
.next:  ld de,32
        add hl,de
        ld a,h
        cp (SBUF+512)/256
        jr nz,.e
        jr .sec
.zero:  call .slot
.end:   ld hl,cl
        ld de,DLAST
        call LD32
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
.lfn:   ld a,(LFNN)
        or a
        jr nz,.more
        push hl
        ld de,SBUF
        or a
        sbc hl,de
        ld (LFNOFF),hl
        ld hl,CURSEC
        ld de,LFNSEC
        call LD32
        pop hl
        ld a,1
        ld (LFNN),a
        jr .next
.more:  push hl
        call LFNPTR         ; DE = the last sector noted
        ld hl,CURSEC
        call CMP4
        jr z,.same
        ld a,(LFNN)
        cp 3
        jr nc,.same
        inc a
        ld (LFNN),a
        call LFNPTR
        ld hl,CURSEC
        call LD32
.same:  pop hl
        jr .next
LFNPTR: ld a,(LFNN)         ; DE = LFNSEC + 4 * (LFNN - 1)
        dec a
        add a,a
        add a,a
        ld e,a
        ld d,0
        ld hl,LFNSEC
        add hl,de
        ex de,hl
        ret

; a cluster of the folder is cleared, sector by sector (NEWC); (sec) is left after it
CLEARCL:
        call ZEROX
        call SECNEW
        ld a,(spc)
.l:     push af
        ld hl,XBUF
        ld a,K_DIR
        call WRSECT
        ld hl,sec
        call INC32
        pop af
        dec a
        jr nz,.l
        ret
ZEROX:  ld hl,XBUF
        ld de,XBUF+1
        ld bc,511
        ld (hl),0
        ldir
        ret
SECNEW: ld hl,NEWC          ; (sec) = the first sector of NEWC
        ld de,cl
        call LD32
        jp CL2SEC

; a free place in the folder that DIRSCAN has just looked through: SLOTSEC, SLOTOFF. A full folder grows by one cluster, cleared before it is linked (FAT16's root cannot: error 4).
DIRSLOT:
        ld a,(HAVESLOT)
        or a
        ret nz
        ld a,(isroot)
        or a
        ld a,4
        jp nz,FS_ERR
        ld hl,PREV
        call CLR4
        call ALLOC
        call CLEARCL
        ld hl,DLAST
        ld de,CLU
        call LD32
        call FATAT
        push hl
        call FATPREP
        ld hl,NEWC
        ld de,VAL
        call LD32
        pop hl
        call FATPUT
        call FATFLUSH
        call SECNEW
        ld hl,sec
        ld de,SLOTSEC
        call LD32
        ld hl,0
        ld (SLOTOFF),hl
        ret

; the fields of a new entry: DE = 32 bytes, HL = the name
NEWENT: push de
        ld bc,11
        ldir
        ld a,$20            ; archive
        ld (de),a
        inc de
        ld b,20
        xor a
.z:     ld (de),a
        inc de
        djnz .z
        pop hl
        ld de,16            ; dates: 1980-01-01 (this machine has no clock)
        add hl,de
        ld (hl),$21
        inc hl
        inc hl
        ld (hl),$21
        ld de,6
        add hl,de
        ld (hl),$21
        ret

; CF set: there is no FILES folder (A = 0). A = 1 asks for one to be made first. FILES as a file: error 1. Leaves FCL.
FILESDIR:
        ld (ISNEW),a
        call ROOTOPEN
        ld hl,PAT_FILES
        ld (FINDPAT),hl
        call DIRSCAN
        jr c,.none
        call ISDIR
        ld a,1
        jp z,FS_ERR
        ld de,ENT
        call ENTCP
        ld hl,ENT
        ld de,FCL
        call LD32
        or a
        ret
.none:  ld a,(ISNEW)
        or a
        scf
        ret z
        ; make it: the cluster with "." and "..", then the entry in the root directory
        ld hl,PREV
        call CLR4
        call ALLOC
        ld hl,NEWC
        ld de,FCL
        call LD32
        call CLEARCL
        ld de,XBUF
        ld hl,DOTNAME
        call NEWENT
        ld de,XBUF+32
        ld hl,DOTNAME+11
        call NEWENT
        ld a,$10
        ld (XBUF+11),a
        ld (XBUF+32+11),a
        ld hl,(FCL)
        ld (XBUF+26),hl
        ld hl,(FCL+2)
        ld (XBUF+20),hl
        call SECNEW
        ld hl,XBUF
        ld a,K_DIR
        call WRSECT
        call DIRSLOT
        ld hl,SLOTSEC
        ld de,sec
        call LD32
        ld hl,SBUF
        call RDSEC
        ld hl,(SLOTOFF)
        ld de,SBUF
        add hl,de
        push hl
        ex de,hl
        ld hl,PAT_FILES
        call NEWENT
        pop hl
        ld de,11
        add hl,de
        ld (hl),$10
        ld de,9
        add hl,de           ; +20: cluster, high
        ld de,(FCL+2)
        ld (hl),e
        inc hl
        ld (hl),d
        ld de,5
        add hl,de           ; +26: low
        ld de,(FCL)
        ld (hl),e
        inc hl
        ld (hl),d
        ld hl,SLOTSEC
        ld de,sec
        call LD32
        ld hl,SBUF
        ld a,K_DIR
        call WRSECT
        or a
        ret
DOTNAME: db ".          ..         "

; the file named at (FINDPAT) in FILES, whose cluster is FCL: as DIRSCAN
FILESCAN:
        ld hl,FCL
        call DIROPEN
        jp DIRSCAN

; ENT = cluster and size of the entry HL; a folder is error 3, a file marked read-only error 5
ENTOK:  call ISDIR
        ld a,3
        jp nz,FS_ERR
        push hl
        ld de,11
        add hl,de
        bit 0,(hl)
        pop hl
        ld a,5
        jp nz,FS_ERR
        ld de,ENT
        push hl
        call ENTCP
        pop hl
        ret

; ---------------------------------------------------------------- the handle's data
; IX = the record of (HNUM); HL = its cache
CACHEH: ld a,(HNUM)
        add a,a
        add a,CACHE/256
        ld h,a
        ld l,0
        ret

; the sector being filled goes to the card; a cluster is taken for it first if it has none
WRCACHE:
        ld a,H_FIRST
        call IXF
        call ZERO4
        jr z,.new
        ld a,(ix+H_SIC)
        ld hl,spc
        cp (hl)
        jr c,.have
        ld a,H_CL
        call IXF
        ld de,PREV
        call LD32
        jr .al
.new:   ld hl,PREV
        call CLR4
.al:    call ALLOC
        ld a,H_FIRST
        call IXF
        call ZERO4
        jr nz,.nf
        ld a,H_FIRST
        call IXF
        ex de,hl
        ld hl,NEWC
        call LD32
.nf:    ld a,H_CL
        call IXF
        ex de,hl
        ld hl,NEWC
        call LD32
        ld (ix+H_SIC),0
.have:  ld a,H_CL
        call IXF
        ld de,cl
        call LD32
        call CL2SEC
        ld a,(ix+H_SIC)
        ld hl,sec
        add a,(hl)
        ld (hl),a
        ld b,3
.c:     inc hl
        ld a,(hl)
        adc a,0
        ld (hl),a
        djnz .c
        call CACHEH
        ld a,K_DATA
        jp WRSECT

; BC = bytes (0..256) from the start of the handle's buffer onto the end of the file. A full sector is written.
PUT:    bit 0,(ix+H_VOL)
        jp nz,RPUT
        ld (PUTN),bc
        xor a
        ld (PUTI),a
.l:     ld bc,(PUTN)
        ld a,b
        or c
        ret z
        ld l,(ix+H_SIZE)    ; room in the sector: 512 - (size & 511)
        ld a,(ix+H_SIZE+1)
        and 1
        ld h,a
        ex de,hl            ; DE = the offset
        ld hl,512
        or a
        sbc hl,de
        ld a,h
        cp b
        jr c,.room
        jr nz,.all
        ld a,l
        cp c
        jr c,.room
.all:   ld h,b
        ld l,c
.room:  ld (CHUNK),hl
        ld c,(ix+H_SIZE+2)  ; over 16 MB: error 4
        ld b,(ix+H_SIZE+3)
        ld e,(ix+H_SIZE)
        ld d,(ix+H_SIZE+1)
        add hl,de
        jr nc,.nc
        inc bc
.nc:    ld a,b
        or a
        jr z,.fits
        dec a
        or c
        or h
        or l
        jr z,.fits          ; exactly 16 MB
.big:   ld a,4
        jp FS_ERR
.fits:  push bc             ; the new size
        push hl
        call CACHEH
        ld e,(ix+H_SIZE)
        ld a,(ix+H_SIZE+1)
        and 1
        ld d,a
        add hl,de           ; HL = where in the cache
        ld a,(HNUM)
        out (P_PTRH),a
        ld a,(PUTI)
        out (P_PTRL),a
        ld a,(CHUNK)
        ld b,a              ; 0 = 256
        ld c,P_BUF
        inir
        pop hl
        ld (ix+H_SIZE),l
        ld (ix+H_SIZE+1),h
        pop bc
        ld (ix+H_SIZE+2),c
        ld (ix+H_SIZE+3),b
        ld (ix+H_DIRTY),1
        ld hl,(CHUNK)
        ld a,(PUTI)
        add a,l
        ld (PUTI),a
        ex de,hl
        ld hl,(PUTN)
        or a
        sbc hl,de
        ld (PUTN),hl
        ld a,(ix+H_SIZE)
        or a
        jp nz,.l
        bit 0,(ix+H_SIZE+1)
        jp nz,.l
        call WRCACHE
        inc (ix+H_SIC)
        ld (ix+H_DIRTY),0
        jp .l

; BC = the bytes in the chosen handle's buffer
COUNT:  in a,(P_STATE)
        and S_CNT8
        ld b,0
        jr z,.lo
        inc b
.lo:    in a,(P_COUNT)
        ld c,a
        ret
; the buffer is the program's again (OPEN stays as it is: 0 while CLOSE runs)
RELEASE:
        xor a
        out (P_COUNT),a
        in a,(P_STATE)
        and S_OPEN
        or S_WRITE | S_FILL
        out (P_STATE),a
        ret

; a writer's full buffer (from the main loop)
EMPTY:  ld a,(HNUM)
        out (P_HANDLE),a
        in a,(P_STATE)
        and S_CNT8 | S_ERR
        cp S_CNT8
        ret nz
        call .job
        ret nc
        ld c,a
        call HREC_IX
        ld (ix+H_ERR),c
        ld a,(HNUM)
        out (P_HANDLE),a
        in a,(P_STATE)
        and $1F
        or S_ERR | S_CNT8
        out (P_STATE),a
        ld a,c
        jp SETERR
.job:   ld (JOB_SP),sp
        bit 0,(ix+H_VOL)
        jr nz,.put
        ld a,(MOUNTED)
        or a
        ld a,6
        jp z,FS_ERR
.put:   ld bc,256
        call PUT
        ld a,(HNUM)
        out (P_HANDLE),a
        call RELEASE
        or a
        ret

; ---------------------------------------------------------------- FLUSH and CLOSE: what is in the buffer, then the folder
; CF, A = the error
SAVEIT: bit 0,(ix+H_VOL)
        jp nz,RSAVE
        ld (JOB_SP),sp
        call NEEDCARD
        ld a,(ix+H_ERR)     ; the card was started again: this file is lost
        or a
        scf
        ret nz
        call WRNEED
        ld a,(HNUM)
        out (P_HANDLE),a
        call COUNT
        call PUT
        ld a,(HNUM)
        out (P_HANDLE),a
        call RELEASE
        ld a,(ix+H_DIRTY)
        or a
        jr z,.clean
        call CACHEH         ; zeros behind the last byte
        ld e,(ix+H_SIZE)
        ld a,(ix+H_SIZE+1)
        and 1
        ld d,a
        add hl,de
        push hl
        ld hl,512
        or a
        sbc hl,de
        ld b,h
        ld c,l
        pop hl
.zz:    ld (hl),0
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.zz
        call WRCACHE
        ld (ix+H_DIRTY),0
.clean: xor a
        ld (ISNEW),a
        ld a,H_ENTS
        call IXF
        call ZERO4
        jr nz,.placed
        ld a,1
        call FILESDIR
        ld a,H_NAME
        call IXF
        ld (FINDPAT),hl
        call FILESCAN
        jr c,.fresh
        call ENTOK
        xor a
        ld (ISNEW),a
        ld de,SBUF
        or a
        sbc hl,de
        ld (ENTOFF),hl
        ld hl,CURSEC
        ld de,ENTSEC
        call LD32
        jr .write
.fresh: call DIRSLOT
        ld a,1
        ld (ISNEW),a
        ld hl,(SLOTOFF)
        ld (ENTOFF),hl
        ld hl,SLOTSEC
        ld de,ENTSEC
        call LD32
        jr .write
.placed:
        ld a,H_ENTS
        call IXF
        ld de,ENTSEC
        call LD32
        ld a,H_ENTO
        call IXF
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld (ENTOFF),de
.write: ld hl,ENTSEC
        ld de,sec
        call LD32
        ld hl,SBUF
        call RDSEC
        ld hl,OLDCL
        call CLR4
        ld hl,(ENTOFF)
        ld de,SBUF
        add hl,de
        ld a,(ISNEW)
        or a
        jr z,.old
        push hl
        ex de,hl
        ld a,H_NAME
        call IXF
        call NEWENT
        pop hl
        jr .set
.old:   push hl
        ld a,H_NAME
        call IXF
        ex de,hl
        pop hl
        push hl
        call NCMP           ; the entry is still this file's
        ld a,6
        jp nz,FS_ERR
        ld de,ENT
        call ENTCP
        ld hl,ENT
        ld de,OLDCL
        call LD32
        pop hl
.set:   ld de,11
        add hl,de
        set 5,(hl)
        ld de,9
        add hl,de           ; +20
        ld a,(ix+H_FIRST+2)
        ld (hl),a
        inc hl
        ld a,(ix+H_FIRST+3)
        ld (hl),a
        ld de,5
        add hl,de           ; +26
        ld a,(ix+H_FIRST)
        ld (hl),a
        inc hl
        ld a,(ix+H_FIRST+1)
        ld (hl),a
        inc hl              ; +28: the size
        ex de,hl
        ld a,H_SIZE
        call IXF
        ld bc,4
        ldir
        ld hl,ENTSEC
        ld de,sec
        call LD32
        ld hl,SBUF
        ld a,K_DIR
        call WRSECT         ; from here the file is the new one
        ld a,H_ENTS
        call IXF
        ex de,hl
        ld hl,ENTSEC
        call LD32
        ld hl,(ENTOFF)
        ld (ix+H_ENTO),l
        ld (ix+H_ENTO+1),h
        ld a,H_KEPT
        call IXF
        call CLR4
        ld a,H_FIRST
        call IXF
        call ZERO4
        jr z,.fs
        ld a,H_KEPT
        call IXF
        ex de,hl
        ld a,H_CL
        call IXF
        call LD32
.fs:    call FSUPD          ; at FLUSH too: a program that never closes leaves a card a disk check finds clean
        ld hl,OLDCL         ; the old file's clusters, unless they are this file's (append)
        call ZERO4
        jr z,.ok
        ld a,H_FIRST
        call IXF
        ld de,OLDCL
        call CMP4
        jr z,.ok
        ld hl,OLDCL
        ld de,CLU
        call LD32
        call FREECHAIN
        call FSUPD
.ok:    or a
        ret

; what was taken for this file and is in no folder goes back. Never fails: what cannot be freed stays as lost clusters.
DROPIT: ld (JOB_SP),sp
        bit 0,(ix+H_VOL)
        jp nz,RDROP
        ld a,H_FIRST
        call IXF
        call ZERO4
        ret z
        call NEEDCARD       ; a restart of the card forgets the chain (H_FIRST = 0)
        ld a,H_FIRST
        call IXF
        call ZERO4
        ret z
        call WRNEED
        ld a,H_KEPT
        call IXF
        call ZERO4
        jr nz,.tail
        ld a,H_FIRST
        call IXF
        ld de,CLU
        call LD32
        call FREECHAIN
        jp FSUPD
.tail:  ld de,CLU
        ld a,H_KEPT
        call IXF
        call LD32
        call FATAT
        push hl
        call FATPREP
        pop hl
        push hl
        call FATGET         ; VAL = the first cluster past what is kept
        ld hl,VAL
        ld de,OLDCL
        call LD32
        ld hl,OLDCL
        call VALIDCL
        pop hl
        jp c,FSUPD          ; the chain ends there already
        push hl
        call SETEOC
        pop hl
        call FATPUT
        call FATFLUSH
        ld hl,OLDCL
        ld de,CLU
        call LD32
        call FREECHAIN
        jp FSUPD

; the handle is closed
SHUT:   ld a,(HNUM)
        out (P_HANDLE),a
        xor a
        ld (ix+H_MODE),a
        ld (ix+H_ERR),a
        out (P_COUNT),a
        ld a,S_XORCLR
        out (P_STATE),a
        ret
; CLOSE of a handle open for writing: it is closed whatever happens; a failed one says so and leaves the old file
CLOSEW: ld a,(ix+H_ERR)
        or a
        jr nz,.failed
        call SAVEIT
        jr c,.failed
        call SHUT
        or a
        ret
.failed:
        push af
        call DROPIT
        call SHUT
        pop af
        scf
        ret
DISCARDW:
        call DROPIT
        call SHUT
        or a
        ret
FLUSHC: call CHOSEN
        ret c
        ld a,(ix+H_MODE)
        cp 3
        ld a,10
        scf
        ret nz
        ld a,(ix+H_ERR)
        or a
        scf
        ret nz
        call SAVEIT
        ret nc
        push af             ; the handle fails and says so
        ld (ix+H_ERR),a
        ld a,(HNUM)
        out (P_HANDLE),a
        in a,(P_STATE)
        and $1F
        or S_ERR
        out (P_STATE),a
        pop af
        scf
        ret

; ---------------------------------------------------------------- the names in use
; Z if an open handle holds the name PAT
INUSE:  ld hl,HREC
        ld b,4
.l:     ld a,(hl)
        bit 0,a             ; 1 reading, 3 writing (2 is a listing)
        jr z,.nx
        push hl
        push bc
        ld de,H_VOL
        add hl,de
        ld a,(VOLUSE)
        cp (hl)
        jr nz,.ov           ; the same name on the other volume is another file
        ld de,H_NAME - H_VOL + $10000
        add hl,de
        ld de,PAT
        call NCMP
.ov:    pop bc
        pop hl
        ret z
.nx:    ld de,64
        add hl,de
        djnz .l
        or 1
        ret
; A = handles open for writing
WRITERS:
        ld hl,HREC
        ld de,64
        ld bc,$0400
.l:     ld a,(hl)
        cp 3
        jr nz,.nx
        inc c
.nx:    add hl,de
        djnz .l
        ld a,c
        ret
SETNAME:                    ; the record takes PAT
        ld a,H_NAME
        call IXF
        ex de,hl
        ld hl,PAT
        ld bc,11
        ldir
        ret

; ---------------------------------------------------------------- OPEN_WRITE (A = 2), OPEN_APPEND (A = 3)
OPENW:  ld (CLOSING),a      ; the mode, kept
        ld (JOB_SP),sp
        call CHOSEN
        ret c
        ld a,(ix+H_MODE)
        or a
        ld a,10
        scf
        ret nz
        call TAKENAME
        ld a,3
        ret c
        ld a,(VOLUSE)
        or a
        jp nz,ROPENW
        call NEEDCARD
        call INUSE
        ld a,10
        scf
        ret z
        call WRITERS
        cp MAX_WRITERS
        ld a,7
        ccf
        ret c
        call WRNEED
        ld hl,ENT
        ld de,ENT+1
        ld bc,7
        ld (hl),0
        ldir
        xor a
        call FILESDIR
        jr c,.zero          ; no folder yet: a new file
        ld hl,PAT
        ld (FINDPAT),hl
        call FILESCAN
        jr c,.zero
        call ENTOK
        ld a,(CLOSING)
        cp 3
        jr z,.none          ; append keeps ENT; write starts from nothing
.zero:  ld hl,ENT
        ld de,ENT+1
        ld bc,7
        ld (hl),0
        ldir
.none:  call HREC_IX
        call SETNAME
        xor a
        ld (ix+H_SIC),a
        ld (ix+H_ERR),a
        ld (ix+H_DIRTY),a
        ld (ix+H_CACHED),a
        ld a,H_ENTS
        call IXF
        call CLR4
        ld a,H_KEPT
        call IXF
        call CLR4
        ld a,H_CL
        call IXF
        call CLR4
        ld a,H_FIRST
        call IXF
        ex de,hl
        ld hl,ENT           ; the old file's first cluster (append), or 0
        call LD32
        ld a,H_SIZE
        call IXF
        ex de,hl
        ld hl,ENT+4
        call LD32
        ld a,(ENT+7)
        or a
        ld a,4
        scf
        ret nz
        ld a,H_FIRST
        call IXF
        call ZERO4
        jr nz,.chain
        ld a,H_SIZE
        call IXF
        call ZERO4
        ld a,6
        scf
        ret nz              ; bytes but no cluster: a broken card
        jp .done
.chain: ld a,H_FIRST
        call IXF
        call VALIDCL
        jp c,E3
        ld a,H_FIRST
        call IXF
        ld de,cl
        call LD32
        ld a,H_SIZE
        call IXF
        call ZERO4
        jr z,.last          ; an empty file with a cluster: it is filled from its start
        ld a,H_SIZE         ; clusters to step over: (size - 1) >> (9 + shift)
        call IXF
        ld de,TA
        call LD32
        ld hl,TA
        call DEC32
        ld a,(TA+1)         ; the sector in its cluster: ((size-1) >> 9) & (spc-1)
        ld l,a
        ld a,(TA+2)
        rra
        ld a,l
        rra
        ld hl,spc
        ld c,(hl)
        dec c
        and c
        ld (ix+H_SIC),a
        ld a,(ix+H_SIZE)    ; a full last sector: the next byte goes into the sector after it
        or a
        jr nz,.part
        bit 0,(ix+H_SIZE+1)
        jr nz,.part
        inc (ix+H_SIC)
.part:  ld a,(shift)
        add a,9
        ld b,a
.sh:    ld hl,TA+3
        srl (hl)
        dec hl
        rr (hl)
        dec hl
        rr (hl)
        dec hl
        rr (hl)
        djnz .sh
        ld hl,TA
        ld de,SKIPN
        call LD32
.walk:  ld hl,SKIPN
        call ZERO4
        jr z,.last
        xor a
        ld (eoc),a
        call NEXTCL
        ld a,(eoc)
        or a
        jp nz,E3
        ld hl,SKIPN
        call DEC32
        ld a,(SKIPN)
        and 15
        call z,YIELD
        jr .walk
.last:  ld a,H_CL
        call IXF
        ex de,hl
        ld hl,cl
        call LD32
        ld a,H_KEPT
        call IXF
        ex de,hl
        ld hl,cl
        call LD32
        ld a,(ix+H_SIZE)    ; the last sector is filled up in place
        or a
        jr nz,.load
        bit 0,(ix+H_SIZE+1)
        jr z,.done
.load:  call CL2SEC
        ld a,(ix+H_SIC)
        ld hl,sec
        add a,(hl)
        ld (hl),a
        ld b,3
.c:     inc hl
        ld a,(hl)
        adc a,0
        ld (hl),a
        djnz .c
        call CACHEH
        call CARD_READ
        jp c,EREAD
.done:  ld (ix+H_VOL),0
        call RESSIZE        ; the result: the size
        ld a,(HNUM)
        out (P_HANDLE),a
        xor a
        out (P_COUNT),a
        ld a,S_OPEN | S_WRITE | S_FILL | S_XORCLR
        out (P_STATE),a
        ld (ix+H_MODE),3
        or a
        ret

; ---------------------------------------------------------------- ERASE: the entry first (with its long-name entries), the clusters after
ERASEC: ld (JOB_SP),sp
        call CHOSEN
        ret c
        ld a,(ix+H_MODE)
        or a
        ld a,10
        scf
        ret nz
        call TAKENAME
        ld a,3
        ret c
        ld a,(VOLUSE)
        or a
        jp nz,RERASE
        call NEEDCARD
        call INUSE
        ld a,10
        scf
        ret z
        call WRNEED
        xor a
        call FILESDIR
        ld a,2
        ret c
        ld hl,PAT
        ld (FINDPAT),hl
        call FILESCAN
        ld a,2
        ret c
        call ENTOK
        push hl
        ld hl,ENT
        ld de,OLDCL
        call LD32
        pop hl
        ld de,SBUF
        or a
        sbc hl,de
        ld (ENTOFF),hl
        ld a,(LFNN)         ; from where in this sector
        or a
        jr z,.one
        ld hl,LFNSEC
        ld de,CURSEC
        call CMP4
        ld hl,0
        jr nz,.from
        ld hl,(LFNOFF)
        jr .from
.one:   ld hl,(ENTOFF)
.from:  ex de,hl            ; DE = first offset
        ld hl,(ENTOFF)
        call MARKE5
        ld hl,CURSEC
        ld de,sec
        call LD32
        ld hl,SBUF
        ld a,K_DIR
        call WRSECT
        xor a
        ld (YCNT),a         ; the long-name entries in earlier sectors
.more:  ld a,(LFNN)
        ld hl,YCNT
        cp (hl)
        jr z,.free
        ld a,(hl)
        add a,a
        add a,a
        ld e,a
        ld d,0
        ld hl,LFNSEC
        add hl,de
        push hl
        ld de,CURSEC
        call CMP4
        pop hl
        jr z,.next
        ld de,sec
        call LD32
        ld hl,SBUF
        call RDSEC
        ld de,0
        ld a,(YCNT)
        or a
        jr nz,.all
        ld de,(LFNOFF)
.all:   ld hl,480
        call MARKE5
        ld hl,YCNT
        ld a,(hl)
        add a,a
        add a,a
        ld e,a
        ld d,0
        ld hl,LFNSEC
        add hl,de
        ld de,sec
        call LD32
        ld hl,SBUF
        ld a,K_DIR
        call WRSECT
.next:  ld hl,YCNT
        inc (hl)
        jr .more
.free:  ld hl,OLDCL
        ld de,CLU
        call LD32
        call FREECHAIN
        call FSUPD
        or a
        ret
; the entries of SBUF from offset DE to offset HL (both in) are marked deleted
MARKE5:
.l:     push hl
        ld hl,SBUF
        add hl,de
        ld (hl),$E5
        pop hl
        push hl
        or a
        sbc hl,de
        pop hl
        ret z
        push hl
        ld hl,32
        add hl,de
        ex de,hl
        pop hl
        jr .l
