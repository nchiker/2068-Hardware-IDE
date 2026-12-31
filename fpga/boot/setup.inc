; Ours, MIT. The Setup page (key S) and the saving of its choices. Included by boot.asm above EXTAB's limit: nothing here runs while EXCHK has chunk 1 paged away.
; The choices are ROMS/DEFAULT.TXT: line 1 the ROM set that starts by itself (its folder's name, CLASSIC, or NONE), line 2 the seconds to wait (3, 6, 10 or 30). An older boot program reads the
; first word only, so the file works with it; a file with no second line waits 6 s. Saving starts the card again (it may have been taken out or changed), then writes, each block read back:
; an existing DEFAULT.TXT of one sector or less: its first sector and its directory entry. No file (or an empty one): first a free cluster, marked as the end of a chain in every FAT, then the
; data, then the entry in a free place of ROMS. A power cut can leave a cluster marked and unused, or the old file; no other file's sector is written.
; The card's CRC is on for a save (CMD59; a card that refuses it is not written to), so a block cut off by a reset is refused by the card. Every sector read during a save is read twice and compared
; (RDTWICE), so one bad read is never written back.

; ---------------------------------------------------------------- the page
; Two rows, one of them selected: up and down choose it, left and right change it (CAPS SHIFT + 7, 6, 5, 8). ENTER saves and goes back, 0 goes back without.
SETUP:  ld sp,$8000
        xor a
        ld (cdon),a
        ld (dirty),a
        ld (saved),a
        ld (sel),a
        ld (smsg),a
        ld (smsg+1),a
        ld a,(nostart)
        or a
        ld a,$FF
        jr nz,.c
        ld a,(defidx)
.c:     ld (choice),a
        ld (ochoice),a
        ld a,(waitw)
        ld (owait),a
        call SDRAW
.loop:  call KEYUP
.k:     call WAITF
        call PCQ                ; a file from the PC is taken here too
        call GETKEY
        cp 10
        jr z,.save
        cp 16
        jp z,.cancel            ; ESC
        or a
        jp z,.cancel            ; and 0, as before
        ld c,a
        ld a,(csh)              ; 5 to 8 are arrows only with CAPS SHIFT
        or a
        jr z,.k
        ld a,c
        cp 7
        ld b,0
        jr z,.row
        cp 6
        ld b,1
        jr z,.row
        cp 5
        ld b,1                  ; left: B = 1
        jr z,.change
        cp 8
        ld b,0
        jr z,.change
        jr .k
.row:   ld a,b
        ld (sel),a
        jr .redraw
.change:ld a,(sel)
        or a
        jr nz,.wait
        ld a,b
        or a
        ld a,(choice)
        jr nz,.back
        call NEXT
        jr .set
.back:  call PREV
.set:   ld (choice),a
        jr .redraw
.wait:  ld a,(choice)           ; nothing starts by itself: there is no wait to choose
        cp $FF
        jp z,.k
        ld a,b                  ; four values: three steps on is one back
        or a
        ld b,1
        jr z,.w
        ld b,3
.w:     push bc
        call NEXTW
        pop bc
        djnz .w
.redraw:ld hl,0
        ld (smsg),hl
        call SROWS
        ld a,18
        call CLRROW
        ld a,18
        ld b,C_PLAIN
        call SETATTR
        jp .loop
.save:  ld a,(dirty)
        or a
        jr nz,.do
        ld a,(choice)
        ld hl,ochoice
        cp (hl)
        jr nz,.do
        ld a,(waitw)
        ld hl,owait
        cp (hl)
        jr z,.leave             ; nothing changed: nothing is written
.do:    ld a,18
        call CLRROW
        ld a,18
        ld hl,S_SAVING
        call PUTS
        ld a,18
        ld b,C_BLUE
        call SETATTR
        call SAVE               ; HL = what to say
        ld de,S_SAVED
        push hl
        or a
        sbc hl,de
        pop hl
        jr nz,.failed
        ld a,1
        ld (saved),a
        ld (dirty),a
        jr .leave
.failed:ld (smsg),hl
        ld a,1
        ld (dirty),a
        call SERR
        jp .loop
.cancel:ld a,(owait)
        ld (waitw),a
.leave: call KEYUP              ; (an ENTER still down would start a set)
        ld a,1                  ; no countdown after a visit to this page
        ld (masked),a
        ld a,(dirty)
        or a
        jp z,MENU
        jp SCAN                 ; the card is read again: the menu shows what it now holds

; A = a choice -> A = the next: none ($FF), Classic (when it can start), each set that can start, none ...
NEXT:   inc a
.try:   or a
        jr nz,.n0
        call NOCLASS
        ld a,0
        ret nz
        inc a
.n0:    ld c,a
        ld a,(ncnt)
        cp c
        ld a,$FF
        ret c
        ld e,c
        ld d,0
        ld hl,REFS-1
        add hl,de
        ld a,(hl)
        or a
        ld a,c
        ret z
        inc a
        jr .try
; A = a choice -> A = the one before. It ends from any choice, also one that cannot start (Classic without its files)
PREV:   cp $FF
        jr nz,.step
        ld a,(ncnt)
        inc a
.step:  dec a
.try:   cp $FF
        ret z
        or a
        jr nz,.set
        call NOCLASS
        ld a,0
        ret nz
        dec a
        ret
.set:   ld e,a
        ld d,0
        ld hl,REFS-1
        add hl,de
        ld a,(hl)
        or a
        ld a,e
        ret z
        jr .step
; the next wait after waitw
NEXTW:  ld a,(waitw)
        ld hl,WAITS
        ld b,3
.w:     cp (hl)
        inc hl
        jr z,.got
        djnz .w
        ld hl,WAITS             ; after 30 (and after anything else): 3
.got:   ld a,(hl)
        ld (waitw),a
        ret

SDRAW:  call CLS
        ld a,ROW_TITLE
        ld hl,S_SETUP
        call PUTS
        ld a,ROW_TITLE
        ld b,C_BLUE
        call SETATTR
        call SROWS
        ld a,11
        ld hl,S_CARD
        call PUTS
        ld a,11
        call VALUE
        ld a,(stat)             ; 0, 5, 6: the card itself is read
        ld hl,S_OK
        or a
        jr z,.c
        cp 5
        jr nc,.c
        ld hl,S_NONE
        dec a
        jr z,.c
        ld hl,S_BAD
.c:     call PRS
        ld a,13
        ld hl,S_NET
        call PUTS
        ld a,13
        call VALUE
        ld a,(neton)            ; $FF: no helper answered
        cp $FF
        ld hl,S_NONE
        jr z,.n
        dec a
        ld hl,S_ON
        jr z,.n
        ld hl,S_OFF
.n:     call PRS
        ld a,15
        ld hl,S_BUILT
        call PUTS
        ld a,15
        call VALUE
        ld hl,S_DATE
        call PRS
        ld a,21
        ld hl,S_SKEYS
        call PUTS
        ld a,23
        ld hl,S_SKEYS2
        jp PUTS
; DE = column 13 of row A
VALUE:  call ROWADDR
        ld a,e
        add a,11
        ld e,a
        ret
; why the save failed
SERR:   ld a,18
        call CLRROW
        ld a,18
        ld hl,(smsg)
        call PUTS
        ld a,18
        ld b,C_RED
        jp SETATTR

; the two settings, rows 4 and 6
SROWS:  ld a,4
        call CLRROW
        ld a,4
        ld hl,S_SSTART
        call PUTS
        ld a,4
        call VALUE
        ld a,(choice)
        cp $FF
        ld hl,S_SNONE
        jr z,.pr
        push de
        call ENTLBL
        pop de
.pr:    ld c,16
        call PRCUT
        ld a,4
        ld c,0
        call MARKS
        ld a,6
        call CLRROW
        ld a,6
        ld hl,S_SWAIT
        call PUTS
        ld a,6
        call VALUE
        ld a,(choice)
        cp $FF
        ld a,'-'
        jr z,.dash
        ld a,(waitw)
        call PRNUM
        ld hl,S_SECS
        call PRS
        jr .shown
.dash:  call PUTCH
.shown:
        ld a,6
        ld c,1
; row A is setting C: the selected one has the bar and < >
MARKS:  push af
        ld a,(sel)
        cp c
        ld b,C_PLAIN
        jr nz,.a
        pop af
        push af
        call ROWADDR
        ld a,e
        add a,9
        ld e,a
        ld a,'<'
        call PUTCH
        pop af
        push af
        call ROWADDR
        ld a,e
        add a,28
        ld e,a
        ld a,'>'
        call PUTCH
        ld b,C_CHOSEN
.a:     pop af
        jp SETATTR
; A = 0 to 99, in decimal
PRNUM:  ld b,'0'-1
.t:     inc b
        sub 10
        jr nc,.t
        add a,10+'0'
        push af
        ld a,b
        cp '0'
        call nz,PUTCH
        pop af
        jp PUTCH

; ---------------------------------------------------------------- saving
; HL = S_SAVED, or what went wrong. A card that does not answer or read comes back through FAIL (svg), with its code.
SAVE:   ld (svsp),sp
        xor a
        ld (full),a
        inc a
        ld (svg),a
        ld (mnt),a
        call SDINIT
        ld hl,CMD59ON           ; CRC on: what a reset cuts off is then refused, not stored
        call SDCE
        or a
        ld hl,S_NOSAVE
        jp nz,SVEND
        call MOUNT
        ld hl,SBUF+$24          ; MOUNT leaves the volume's boot sector: the FAT's size, the number of FATs, FSInfo's place
        ld de,fatsz
        ld bc,4
        ldir
        ld a,(SBUF+$10)
        ld (nfats),a
        ld hl,(SBUF+$30)
        ld (fsinfo),hl
        xor a
        ld (mnt),a
        call WRITEDEF
        ld hl,S_SAVED
        jr nc,SVEND
        ld a,(full)
        or a
        ld hl,S_NOSAVE
        jr z,SVEND
        ld hl,S_FULL
        jr SVEND
; A = FAIL's code
SVFAIL: ld sp,(svsp)
        ld hl,S_NOCARD
        dec a
        jr z,SVEND
        ld hl,S_UNREAD
SVEND:  xor a
        ld (svg),a
        ld (mnt),a
        ld (rmode),a
        jp FATOFF               ; (the card's CRC stays on until SDINIT: leaving Setup after a save, tried or done, reads the card again)

; CF set: nothing (or no more) could be written
WRITEDEF:
        call ROOTOPEN
.r:     call DIRN
        ret c
        ld de,PAT_ROMS
        call NCMP
        jr nz,.r
        call ISDIR
        jr z,.r
        ld de,tmp
        call ENTCP
        ld hl,tmp
        call VALIDCL
        ret c
        ld hl,tmp
        ld de,cl
        call LD32
        call RDOPEN
        ld hl,0
        ld (slot),hl            ; a free place: its address in SBUF, 0 none
.sec:   ld a,(eoc)
        or a
        jr nz,.absent
        ld hl,sec
        ld de,tsec
        call LD32
        ld hl,SBUF
        xor a
        ld (rmode),a
        call RDNEXT
        ld hl,SBUF
        ld b,16
.e:     ld a,(hl)
        or a
        jr z,.free
        cp $E5
        jr z,.free
        ld de,PAT_DEF
        push bc
        call NCMP               ; (B used)
        pop bc
        jr nz,.nx
        push hl
        ld de,11
        add hl,de
        ld a,(hl)
        pop hl
        and $18                 ; a folder, a volume label or a long name's piece is not the file
        jr z,.found
.nx:    ld de,32
        add hl,de
        djnz .e
        jr .sec
.free:  ld de,(slot)
        ld a,d
        or e
        jr nz,.old
        ld (slot),hl
        push hl
        push bc
        ld hl,tsec
        ld de,dsec
        call LD32
        pop bc
        pop hl
.old:   ld a,(hl)
        or a
        jr nz,.nx               ; deleted: the file may still follow
.absent:ld hl,(slot)
        ld a,h
        or l
        scf
        ret z                   ; ROMS has no free place
        ld a,1
        ld (isnew),a
        jr .alloc
.found: ld (slot),hl
        push hl
        ld hl,tsec
        ld de,dsec
        call LD32
        pop hl
        xor a
        ld (isnew),a
        ld de,11
        push hl
        add hl,de
        ld a,(hl)
        pop hl
        and 1                   ; read only: left alone
        scf
        ret nz
        ld de,tmp
        call ENTCP              ; cluster, size
        ld hl,(tmp+6)
        ld a,h
        or l
        scf
        ret nz
        ld hl,(tmp+4)
        ld de,513
        or a
        sbc hl,de
        ccf
        ret c                   ; over one sector: not ours to cut
        ld hl,(tmp)             ; cluster 0: an empty file, it needs one. Any other must be of this volume
        ld a,h
        or l
        ld hl,(tmp+2)
        or h
        or l
        jr z,.alloc
        ld hl,tmp
        call VALIDCL
        ret c
        ld hl,tmp
        ld de,scl
        call LD32
        jr .data
.alloc: call ALLOC
        ret c
; the data: the text in a cleared sector
.data:  ld hl,SBUF
        ld de,SBUF+1
        ld bc,511
        ld (hl),0
        ldir
        call TEXT               ; DE = behind the last byte
        ld hl,-SBUF
        add hl,de
        ld (tlen),hl
        ld hl,scl
        ld de,cl
        call LD32
        call CL2SEC
        ld hl,SBUF
        ld de,FBUF
        call WVER
        ret c
; the directory entry
        ld hl,dsec
        ld de,sec
        call LD32
        ld hl,SBUF
        xor a
        ld (rmode),a
        call RDSEC
        ld a,(isnew)
        or a
        jr z,.upd
        ld hl,(slot)
        push hl
        ld d,h
        ld e,l
        inc de
        ld bc,31
        ld (hl),0
        ldir
        pop de
        push de
        ld hl,PAT_DEF
        ld bc,11
        ldir
        ld a,$20                ; attribute: archive
        ld (de),a
        pop hl
        ld de,16                ; the dates: 1 January 1980 (there is no clock)
        add hl,de
        ld (hl),$21
        inc hl
        inc hl
        ld (hl),$21
        ld de,6
        add hl,de
        ld (hl),$21
.upd:   ld hl,(slot)
        ld de,$14
        add hl,de
        ld de,(scl+2)
        ld (hl),e
        inc hl
        ld (hl),d
        ld de,5
        add hl,de               ; $1A: cluster, low; $1C: size
        ld de,(scl)
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld de,(tlen)
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld (hl),0
        inc hl
        ld (hl),0
        ld hl,SBUF
        ld de,FBUF
        jp WVER

; the file's text to SBUF: DE = behind it
TEXT:   ld de,SBUF
        ld a,(choice)
        ld hl,S_NONEW
        cp $FF
        jr z,.n
        ld hl,S_CLASSIC
        or a
        jr z,.n
        dec a
        call SETPTR
.n:     ld b,8
.c:     ld a,(hl)
        cp ' '+1
        jr c,.end
        ld (de),a
        inc hl
        inc de
        djnz .c
.end:   call .nl
        ld a,(waitw)
        ld b,'0'-1
.t:     inc b
        sub 10
        jr nc,.t
        add a,10+'0'
        ld c,a
        ld a,b
        cp '0'
        jr z,.one
        ld (de),a
        inc de
.one:   ld a,c
        ld (de),a
        inc de
.nl:    ld a,13
        ld (de),a
        inc de
        ld a,10
        ld (de),a
        inc de
        ret

; CF set if the 32 bits at HL are less than those at DE
CMP32LT:ld b,4
        or a
.l:     ld a,(de)
        ld c,a
        ld a,(hl)
        sbc a,c
        inc hl
        inc de
        djnz .l
        ret

; CF set unless the cluster at HL is one of this volume (2 to ncl + 1)
VALIDCL:ld de,vtmp
        call LD32
        ld hl,vtmp
        ld de,two
        call SUB32
        ret c
        ld hl,vtmp
        ld de,ncl
        call CMP32LT
        ccf
        ret

; RDSEC during a save (shared/sector.inc): the sector read twice to the same bytes, three tries
RDTWICE:ld (rdst),hl
        ld a,3
        ld (rtry),a
.t:     ld hl,(rdst)
        call RDONCE
        ld hl,XBUF
        call RDONCE
        ld hl,(rdst)
        ld de,XBUF
        ld bc,512
.c:     ld a,(de)
        cpi
        jr nz,.ne
        inc de
        jp pe,.c
        or a                    ; HL is behind the sector, as RDSEC leaves it
        ret
.ne:    ld hl,rtry
        dec (hl)
        jr nz,.t
        jp E3

; write the sector at HL to (sec), read it back to DE and compare. CF set: it did not take
WVER:   ld (wbuf),hl
        ld (rbuf),de
        xor a
        ld (crc_bad),a
        call WRSEC
        or a
        scf
        ret nz
        call WRWAIT
        push af
        call SDDES
        pop af
        ret c
        call CARDSTAT
        or e
        scf
        ret nz
        ld hl,(rbuf)
        xor a
        ld (rmode),a
        call RDSEC
        ld hl,(wbuf)
        ld de,(rbuf)
        ld bc,512
.c:     ld a,(de)
        cp (hl)
        scf
        ret nz
        inc de
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.c
        ret                     ; (CF clear: or c)

; the FAT32 cache of NEXTCL holds nothing (FBUF was used for something else). HL kept
FATOFF: ld a,$FF
        ld (fat_sec),a
        ld (fat_sec+1),a
        ld (fat_sec+2),a
        ld (fat_sec+3),a
        ret

; a free cluster: scl; marked as a chain's end in every FAT. CF set: none, or the FATs do not agree, or a write did not take
ALLOC:  ld hl,0                 ; from the card's own hint (FAT32), round the end, at most SCANMAX sectors of the FAT
        ld (fsn),hl
        ld (fsn+2),hl
        ld hl,(fatsz+2)
        ld a,h
        or l
        jr nz,.max
        ld hl,(fatsz)
        ld de,SCANMAX
        or a
        sbc hl,de
        add hl,de
        jr c,.n1
.max:   ld hl,SCANMAX
.n1:    ld (aleft),hl
        call FSREAD
        jr c,.s
        ld hl,(FBUF+488)        ; no free cluster, the card says
        ld a,h
        or l
        ld hl,(FBUF+490)
        or h
        or l
        jp z,.isfull
        ld hl,FBUF+492
        call VALIDCL
        jr c,.s
        ld hl,FBUF+492
        ld de,fsn
        call LD32
        ld b,7
.sr:    ld hl,fsn+3
        srl (hl)
        dec hl
        rr (hl)
        dec hl
        rr (hl)
        dec hl
        rr (hl)
        djnz .sr
.s:     call FATSEC
        xor a
        ld (nfat),a
        ld (rmode),a
        ld hl,FBUF
        call RDONCE             ; (the search only: what is changed is read again, twice, at .mark and .w)
        ld hl,FBUF
        ld bc,0                 ; BC = the entry in this sector
.e:     call ISFREE
        jr z,.cand
.nx:    inc bc
        ld a,(f16)
        or a
        jr z,.n32
        ld a,b
        or a
        jr z,.e                 ; 256 entries of 2 bytes
        jr .nsec
.n32:   ld a,c
        cp 128
        jr nz,.e
.nsec:  ld hl,fsn
        inc (hl)
        jr nz,.n2
        inc hl
        inc (hl)
        jr nz,.n2
        inc hl
        inc (hl)
.n2:    ld hl,fsn
        ld de,fatsz
        call CMP32LT
        jr c,.in
        ld hl,0
        ld (fsn),hl
        ld (fsn+2),hl
.in:    ld hl,(aleft)
        dec hl
        ld (aleft),hl
        ld a,h
        or l
        jr nz,.s
.isfull:ld a,1
        ld (full),a
        scf
        ret
.cand:  ld (ent),bc             ; the cluster: (sector * entries a sector) + entry; 2 or more, below ncl + 2
        ld (eptr),hl
        ld hl,fsn
        ld de,scl
        call LD32
        ld b,7
        ld a,(f16)
        or a
        jr z,.sh
        inc b
.sh:    ld hl,scl
        sla (hl)
        inc hl
        rl (hl)
        inc hl
        rl (hl)
        inc hl
        rl (hl)
        djnz .sh
        ld hl,(ent)
        ld (tmp),hl
        ld hl,0
        ld (tmp+2),hl
        ld hl,scl
        ld de,tmp
        call ADD32
        ld hl,scl
        ld de,two
        call CMP32LT
        jp c,.no
        ld hl,scl
        ld de,tmp
        call LD32
        ld hl,tmp
        ld de,two
        call SUB32
        ld hl,tmp
        ld de,ncl
        call CMP32LT
        jp nc,.nsec             ; past the volume's end, as are the rest of this sector's
.mark:  call FATREAD              ; this FAT's sector (the first one is there already: read again, it costs little)
        ld hl,(eptr)
        call ISFREE
        scf
        ret nz                  ; a second FAT that says otherwise: nothing is written
        ld a,(nfat)
        inc a
        ld (nfat),a
        ld hl,nfats
        cp (hl)
        jr z,.put
        ld hl,sec
        ld de,fatsz
        call ADD32
        jr .mark
.put:   call FATSEC
        xor a
        ld (nfat),a
.w:     call FATREAD
        ld hl,(eptr)
        ld (hl),$FF
        inc hl
        ld (hl),$FF
        ld a,(f16)
        or a
        jr nz,.wr
        inc hl
        ld (hl),$FF
        inc hl
        ld a,(hl)
        or $0F
        ld (hl),a
.wr:    ld hl,FBUF
        ld de,SBUF
        call WVER
        ret c
        ld a,(nfat)
        inc a
        ld (nfat),a
        ld hl,nfats
        cp (hl)
        jr z,.info
        ld hl,sec
        ld de,fatsz
        call ADD32
        jr .w
.no:    scf                     ; entry 0 or 1 marked free: not a FAT to write to
        ret
; FAT32: FSInfo's count of free clusters becomes "not known", which the next computer to use the card works out
.info:  call FSREAD
        jr c,.ok
        ld hl,$FFFF
        ld (FBUF+488),hl
        ld (FBUF+490),hl
        ld hl,scl               ; and where the next search begins
        ld de,FBUF+492
        call LD32
        ld hl,FBUF
        ld de,SBUF
        jp WVER
.ok:    or a
        ret
FATREAD:ld hl,FBUF
        xor a
        ld (rmode),a
        jp RDSEC
; FAT32's FSInfo sector to FBUF, sec = it. CF set: there is none
FSREAD: ld a,(f16)
        or a
        scf
        ret nz
        ld hl,(fsinfo)
        ld a,h
        or l
        scf
        ret z
        ld a,h
        and l
        inc a
        scf
        ret z
        ld (sec),hl
        ld hl,0
        ld (sec+2),hl
        ld hl,sec
        ld de,part_lba
        call ADD32
        call FATREAD
        ld hl,(FBUF)
        ld de,$5252             ; "RRaA"
        or a
        sbc hl,de
        scf
        ret nz
        ld hl,(FBUF+484)
        ld de,$7272             ; "rrAa"
        or a
        sbc hl,de
        scf
        ret nz
        or a
        ret
; sec = the FAT's sector number fsn of the first FAT
FATSEC: ld hl,fsn
        ld de,sec
        call LD32
        ld hl,sec
        ld de,fat_start
        jp ADD32
; Z if the FAT entry at HL is free. HL moves past it only when it is not (the caller counts)
ISFREE: push hl
        ld a,(hl)
        inc hl
        or (hl)
        inc hl
        ld e,a
        ld a,(f16)
        or a
        jr nz,.s
        ld a,e
        or (hl)
        inc hl
        ld e,a
        ld a,(hl)
        and $0F
        or e
        ld e,a
        inc hl
.s:     ld a,e
        or a
        jr z,.free
        pop de
        ret                     ; NZ, HL at the next entry
.free:  pop hl
        ret

        include "../store/card.inc"

WAITS:  db 3,6,10,30
S_SETUP:  dz "Setup"
S_SSTART: dz "At start"
S_SNONE:  dz "Stay in menu"
S_SWAIT:  dz "Wait"
S_SECS:   dz " seconds"
S_CARD:   dz "Card"
S_NET:    dz "Network"
S_BUILT:  dz "Built"
S_OK:     dz "OK"
S_NONE:   dz "None"
S_BAD:    dz "Bad"
S_ON:     dz "On"
S_OFF:    dz "Off"
S_SKEYS:  dz "Arrows change   ENTER Save"
S_SKEYS2: dz "ESC Cancel"
S_SAVED:  dz "Saved"
S_SAVING: dz "Saving..."
S_FULL:   dz "Not saved: the card is full"
S_NOSAVE: dz "Not saved: card not written"
S_NONEW:  db "NONE     "
