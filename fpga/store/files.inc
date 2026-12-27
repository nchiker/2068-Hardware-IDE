; Ours (storage S4), MIT. The driver (fpga/STORAGE_BRIEF.md 4, 6): commands and the handles' buffers. OPEN_READ, CLOSE, DISCARD, the refills, the refused $C7, the errors; writing is in write.inc (step C).
; Step B (STORAGE_REDESIGN.md 7): DIR and INFO, and the volume register $CD (m: is absent: error 1). A coroutine (co.inc): it yields after every step.
FSVARS    equ WORK + $40
INITED    equ WORK + 8      ; $A5 once the driver has been set up
PEND      equ WORK + 9      ; causes not yet handled
FLAGS     equ WORK + 10     ; what was last written to the flags port
MOUNTED   equ WORK + 11
JOB_SP    equ WORK + 12     ; 2
FINDPAT   equ WORK + 14     ; 2
HNUM      equ WORK + 16     ; the handle being worked on
DSKIP     equ WORK + $18    ; 2: DIR: entries still to pass over
DN        equ WORK + $1A    ; DIR: entries in the page
DMORE     equ WORK + $1B    ; DIR: a seventeenth entry exists
VOLREG    equ WORK + $70    ; $CD bit 0 as the program last wrote it (used up by the next OPEN, DIR, ERASE or INFO)
VOLUSE    equ WORK + $71    ; what this command took of it
FREEOK    equ WORK + $72    ; the free count: 0 not looked for, 1 complete, 2 being counted (forgotten when the card is started again)
FREECL    equ WORK + $73    ; 4: free clusters
FATI      equ WORK + $77    ; 4: the FAT sector to count next
LEFT      equ WORK + $7B    ; 4: FAT entries still to count
INFT0     equ WORK + $7F    ; the frame count when this INFO began
ECODE     equ WORK + $1C    ; the last command's error (0: none; $C3 then shows the chosen handle's own)
CMDH      equ WORK + $1D    ; the handle chosen when the command came: $C4 may have changed by its end
PAT       equ WORK + $80    ; 11
ENT       equ WORK + $90    ; 8: cluster and size of the entry found
NAMEBUF   equ WORK + $A0    ; 17
HREC      equ WORK + $100   ; 4 records of 64 bytes
H_MODE    equ 0             ; 0 closed, 1 open for reading, 2 a directory page (DIR), 3 open for writing
H_SIC     equ 1
H_CL      equ 2             ; 4
H_POS     equ 6             ; 4: bytes given to the buffer
H_SIZE    equ 10            ; 4
H_CACHED  equ 14            ; the sector of H_POS is in the handle's cache
H_ERR     equ 15
SBUF      equ WORK + $400   ; 512
FBUF      equ WORK + $600   ; 512
DIRPAGE   equ WORK + $200   ; 256: DIR's page while it is gathered (on a page boundary)
CACHE     equ WORK + $800   ; 4 x 512
FAT_PIECE equ 256

; HL, IX -> the record of handle (HNUM)
HREC_IX:
        ld a,(HNUM)
        rrca
        rrca                ; 0..3 -> 0, 64, 128, 192
        ld l,a
        ld h,HREC/256
        push hl
        pop ix
        ret

FS_ERR: ld sp,(JOB_SP)      ; leave the job: CF set, A = the code
        scf
        ret

SETFLAGS:                   ; A = the flags; MEDIA follows MOUNTED, the volume bit VOLREG, the visit on a write of $C4 the handles' own errors
        push bc
        and ~(F_MEDIA | F_RDONLY | F_VOL | F_C4VIS | F_MRAM) & $FF
        ld b,a
        push hl
        ld a,(HREC+H_ERR)
        ld c,a
        ld a,(HREC+64+H_ERR)
        or c
        ld c,a
        ld a,(HREC+128+H_ERR)
        or c
        ld c,a
        ld a,(HREC+192+H_ERR)
        or c
        pop hl
        jr z,.e
        set 5,b             ; F_C4VIS
.e:     ld a,(RAMKB)        ; m: exists
        ld c,a
        ld a,(RAMKB+1)
        or c
        jr z,.nr
        set 7,b             ; F_MRAM
.nr:    ld a,(VOLREG)
        or a
        jr z,.c
        set 6,b             ; F_VOL: MEDIA and READ-ONLY are then m:'s
        bit 7,b
        jr z,.put
        set 3,b
        jr .put
.c:     ld a,(WRST)
        cp 2
        jr nz,.rw
        set 4,b             ; F_RDONLY
.rw:    ld a,(MOUNTED)
        or a
        jr z,.put
        set 3,b             ; F_MEDIA
.put:   ld a,b
        ld (FLAGS),a
        out (P_FLAGS),a
        pop bc
        ret

; A = the error code (0: none)
SETERR: ld d,a
        ld (ECODE),a
        call SHOWERR
        ld a,(FLAGS)
        and ~F_ERROR & $FF
        inc d
        dec d
        jr z,.n
        or F_ERROR
.n:     jp SETFLAGS

MAIN:   ld a,$A5
        ld (INITED),a
        xor a
        ld (MOUNTED),a
        ld (PEND+0),a
        ld (WRST),a
        ld hl,HREC
        ld de,HREC+1
        ld bc,4*64-1
        ld (hl),a
        ldir
        call SETFLAGS
        call RAMSTART       ; yields: a command that comes meanwhile waits in PEND
        ld a,(FLAGS)
        call SETFLAGS
        jr .first
.idle:  ld a,(FLAGS)
        and F_ERROR
        call SETFLAGS       ; nothing runs, nothing is left
        call YIELD
.first: ld a,(PEND)
        bit 0,a             ; a command
        jr z,.nocmd
        and ~C_CMD & $FF
        ld (PEND),a
        call COMMAND
.nocmd: ld a,(PEND)
        and C_BAD
        jr z,.nobad
        ld a,(PEND)
        ld b,a
        and ~(C_BAD | C_REG) & $FF
        ld (PEND),a
        ld a,b
        call REFUSED
.nobad: ld b,0              ; handles 0-3: refill what is used up (looked at in every visit: R9)
.h:     push bc
        ld a,b
        ld (HNUM),a
        call REFILL
        pop bc
        inc b
        ld a,b
        cp 4
        jr c,.h
        ld a,(PEND)
        and C_CMD | C_BAD
        jr nz,.first
        jr .idle

; $C3 = the command's error, or with none the chosen handle's own. Keeps BC, DE, HL.
SHOWERR:
        push hl
        ld a,(ECODE)
        or a
        jr nz,.w
        in a,(P_SEL)
        cp 4
        ld a,0
        jr nc,.w
        in a,(P_SEL)
        rrca
        rrca
        add a,H_ERR
        ld l,a
        ld h,HREC/256
        ld a,(hl)
.w:     push af
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_ERR
        out (P_PTRL),a
        pop af
        out (P_BUF),a
        pop hl
        ret

; ---------------------------------------------------------------- a refused $C7 (A = the causes: C_REG with it = it was a write)
REFUSED:
        ld c,a
        in a,(P_SEL)
        cp 4
        ld a,7
        jr nc,.set
        in a,(P_SEL)
        ld (HNUM),a
        out (P_HANDLE),a
        call HREC_IX
        ld a,(ix+H_ERR)
        or a
        jr nz,.set
        ld a,(ix+H_MODE)
        or a
        ld a,10             ; a read of a closed handle, a write of one open for reading, a read of one open for writing
        jr z,.set
        bit 0,(ix+H_MODE)
        jr z,.rd
        bit 1,(ix+H_MODE)
        jr z,.rd
        bit 5,c             ; open for writing
        jr z,.set
        ld a,8              ; no room
        jr .set
.rd:    bit 5,c             ; C_REG
        jr nz,.set
        ld a,8              ; a read with nothing there
.set:   jp SETERR

; ---------------------------------------------------------------- commands
COMMAND:
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_CMD
        out (P_PTRL),a
        in a,(P_BUF)
        cp 9                ; ABORT with nothing running changes nothing, not even the error
        jp z,.done
        ld c,a
        in a,(P_SEL)
        ld (CMDH),a
        push bc
        xor a
        call SETERR
        ld a,(FLAGS)
        or F_RUN
        call SETFLAGS
        pop bc
        ld a,c
        cp 4
        jr z,.close
        cp 11
        jr z,.close
        cp 5                ; FLUSH and FORMAT leave $CD alone
        jr nz,.n5
        call FLUSHC
        jr .ran
.n5:    cp 10               ; FORMAT: of m: only
        jr nz,.n10
        call FORMATC
        jr .ran
.n10:   ld a,(VOLREG)       ; 1, 2, 3, 6, 7, 8 use the volume up
        ld (VOLUSE),a
        xor a
        ld (VOLREG),a
        ld a,(FLAGS)
        call SETFLAGS
        ld a,c
        ld hl,.ran
        push hl
        cp 1
        jp z,OPENR
        cp 2
        jp z,OPENW
        cp 3
        jp z,OPENW
        cp 6
        jp z,ERASEC
        cp 7
        jp z,DIRC
        cp 8
        jp z,INFOC
        pop hl
.not:   ld a,10             ; not built yet
        jr .err
.close: call CLOSEH
.ran:   jr nc,.name
.err:   call SETERR
.name:  ld a,(CMDH)         ; a name written for this command is used up, taken or not (R13)
        cp 4
        jr nc,.done
        ld (HNUM),a
        call HREC_IX
        ld a,(ix+H_MODE)
        or a
        jr nz,.done
        ld a,(HNUM)
        out (P_HANDLE),a
        xor a
        out (P_COUNT),a
        out (P_STATE),a
.done:  call SHOWERR
        ld a,(FLAGS)
        and ~F_RUN & $FF
        jp SETFLAGS

; the chosen handle -> HNUM, IX; CF and A = 7 when it is over 3
CHOSEN: in a,(P_SEL)
        cp 4
        jr nc,.no
        ld (HNUM),a
        out (P_HANDLE),a
        call HREC_IX
        or a
        ret
.no:    ld a,7
        scf
        ret

CLOSEH: ld a,c
        push af
        call CHOSEN
        jr c,.no
        ld a,(ix+H_MODE)
        or a
        ld a,10
        scf
        jr z,.no
        in a,(P_STATE)      ; OPEN reads 0 from here on, as in the lab (the count and S_CNT8 stay: SAVEIT takes the last bytes)
        and $3F & ~S_OPEN
        out (P_STATE),a
        ld a,(ix+H_MODE)
        cp 3
        jr nz,.rd
        pop af
        cp 4                ; CLOSE keeps the file, DISCARD drops it
        jp z,CLOSEW
        jp DISCARDW
.no:    pop bc
        ret
.rd:    pop af
        ld c,(ix+H_ERR)     ; CLOSE of a failed handle closes it and says so
        cp 4
        jr z,.cl
        ld c,0
.cl:    xor a
        ld (ix+H_MODE),a
        ld (ix+H_ERR),a
        out (P_COUNT),a
        ld a,S_XORCLR
        out (P_STATE),a
        ld a,c
        or a
        ret z
        scf
        ret

; the name in the closed handle's buffer -> PAT (11 bytes); the buffer's count goes to 0. CF set: not a name.
TAKENAME:
        in a,(P_STATE)
        and S_CNT8
        ld a,17
        jr nz,.n
        in a,(P_COUNT)
        cp 17
        jr c,.n
        ld a,17
.n:     ld c,a              ; bytes to look at
        ld a,(HNUM)
        out (P_PTRH),a
        xor a
        out (P_PTRL),a
        out (P_COUNT),a
        out (P_STATE),a
        ld hl,PAT
        ld de,PAT+1
        push bc
        ld bc,10
        ld (hl),' '
        ldir
        pop bc
        ld hl,PAT
        ld b,0              ; characters in this part
        ld d,8              ; its room
        ld e,0              ; 1 after the dot
.l:     ld a,c
        or a
        scf
        ret z               ; no 0 byte
        dec c
        in a,(P_BUF)
        or a
        jr z,.end
        cp '.'
        jr z,.dot
        cp 'a'
        jr c,.u
        cp 'z'+1
        jr nc,.u
        sub 32
.u:     cp '_'
        jr z,.ok
        cp '-'
        jr z,.ok
        cp '0'
        jr c,.bad
        cp '9'+1
        jr c,.ok
        cp 'A'
        jr c,.bad
        cp 'Z'+1
        jr nc,.bad
.ok:    ld (hl),a
        inc hl
        inc b
        ld a,d
        cp b
        jr c,.bad
        jr .l
.dot:   ld a,e
        or a
        jr nz,.bad
        ld a,b
        or a
        jr z,.bad
        ld hl,PAT+8
        ld b,0
        ld d,3
        ld e,1
        jr .l
.end:   ld a,b
        or a
        jr z,.bad           ; no name, or a dot with nothing after it
        or a
        ret
.bad:   scf
        ret

; the card answers, or it is started and mounted again (every open handle fails then: 6.5)
NEEDCARD:
        ld a,(MOUNTED)
        or a
        jr z,.start
        call CARD_STATUS
        ret nc
.start: xor a
        ld (MOUNTED),a
        ld (FREEOK),a
        ld (WRST),a
        ld hl,DELTA
        call CLR4
        ld b,4
        ld hl,HREC
        ld de,64
.f:     ld a,(hl)
        or a
        jr z,.nx
        push hl
        ld a,l
        add a,H_VOL
        ld l,a
        bit 0,(hl)          ; a handle on m: has nothing to do with the card
        pop hl
        jr nz,.nx
        ld a,(hl)
        push hl
        cp 3                ; a file being written: its chain is forgotten, nothing of it goes to the card any more
        jr nz,.r
        push hl
        push bc
        ld bc,H_FIRST
        add hl,bc
        call CLR4
        pop bc
        pop hl
.r:
        ld a,4
        sub b
        out (P_HANDLE),a
        in a,(P_STATE)
        and $1F
        or S_ERR
        out (P_STATE),a
        ld a,l
        add a,H_ERR
        ld l,a
        ld (hl),6
        pop hl
.nx:    add hl,de
        djnz .f
        ld a,(HNUM)
        out (P_HANDLE),a
        call CARD_INIT
        ld a,1
        jp c,FS_ERR
        ld a,$FF            ; no FAT sector is cached
        ld hl,fat_sec
        ld b,4
.fs:    ld (hl),a
        inc hl
        djnz .fs
        call MOUNT
        ld a,1
        ld (MOUNTED),a
        ret

PAT_FILES: db "FILES      "

OPENR:  ld (JOB_SP),sp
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
        jp nz,ROPENR
        call NEEDCARD
        call WRBUSY         ; a name that is being written is not read
        ld a,10
        scf
        ret z
        call ROOTOPEN
        ld de,PAT_FILES
        call FIND
        ld a,2
        ret c
        call ISDIR
        ld a,1              ; FILES is a file
        scf
        ret z
        ld de,ENT
        call ENTCP
        ld hl,ENT
        call DIROPEN
        ld de,PAT
        call FIND
        ld a,2
        ret c
        call ISDIR
        ld a,3
        scf
        ret nz
        ld de,ENT
        call ENTCP
        ld a,(ENT+7)        ; over 16 MB
        or a
        ld a,4
        scf
        ret nz
        call HREC_IX
        ld hl,(ENT)
        ld (ix+H_CL),l
        ld (ix+H_CL+1),h
        ld hl,(ENT+2)
        ld (ix+H_CL+2),l
        ld (ix+H_CL+3),h
        ld hl,(ENT+4)
        ld (ix+H_SIZE),l
        ld (ix+H_SIZE+1),h
        ld hl,(ENT+6)
        ld (ix+H_SIZE+2),l
        ld (ix+H_SIZE+3),h
        xor a
        ld (ix+H_POS),a
        ld (ix+H_POS+1),a
        ld (ix+H_POS+2),a
        ld (ix+H_POS+3),a
        ld (ix+H_SIC),a
        ld (ix+H_CACHED),a
        ld (ix+H_ERR),a
        ld (ix+H_VOL),a     ; before PREFETCH and LOAD, which look at it
        ld a,BUFREGS/256    ; the result: the size
        out (P_PTRH),a
        ld a,R_RES
        out (P_PTRL),a
        ld hl,ENT+4
        ld b,4
.r:     ld a,(hl)
        out (P_BUF),a
        inc hl
        djnz .r
        ld hl,(ENT+4)
        ld de,(ENT+6)
        ld a,h
        or l
        or d
        or e
        jr z,.empty         ; no cluster is asked of an empty file
        call CHECKCL
.empty: ld a,(HNUM)
        out (P_HANDLE),a
        ld a,S_XORCLR
        out (P_STATE),a
        call PREFETCH
        call LOAD
        call HREC_IX
        call SETNAME
        ld (ix+H_MODE),1    ; open only now: a failure above leaves it closed
        or a
        ret

; Z if a handle that is writing on the volume VOLUSE has the name PAT
WRBUSY: ld hl,HREC
        ld b,4
.u:     ld a,(hl)
        cp 3
        jr nz,.un
        push hl
        push bc
        ld de,H_VOL
        add hl,de
        ld a,(VOLUSE)
        cp (hl)
        jr nz,.ov
        ld de,H_NAME - H_VOL + $10000
        add hl,de
        ld de,PAT
        call NCMP
.ov:    pop bc
        pop hl
        ret z
.un:    ld de,64
        add hl,de
        djnz .u
        or 1
        ret

; the record's size -> $C8-$CB
RESSIZE:
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_RES
        out (P_PTRL),a
        ld a,H_SIZE
        call IXF
        ld b,4
.r:     ld a,(hl)
        out (P_BUF),a
        inc hl
        djnz .r
        ret

; the record's cluster is one the volume has
CHECKCL:
        ld l,(ix+H_CL)
        ld h,(ix+H_CL+1)
        ld (tmp),hl
        ld l,(ix+H_CL+2)
        ld h,(ix+H_CL+3)
        ld (tmp+2),hl
        ld hl,tmp
        ld de,two
        call SUB32
        jp c,E3
        ld hl,tmp
        ld de,ncl
        call SUB32
        jp nc,E3
        ret

; the sector of H_POS into the handle's cache, when a piece is still to come and it is not there
PREFETCH:
        call HREC_IX
        bit 0,(ix+H_VOL)    ; m: has no sectors
        ret nz
        bit 0,(ix+H_CACHED)
        ret nz
        call REMAIN
        ret z
        ld a,(ix+H_POS)     ; only at the start of a sector
        or a
        ret nz
        bit 0,(ix+H_POS+1)
        ret nz
        ld a,(ix+H_CL)
        ld (cl),a
        ld a,(ix+H_CL+1)
        ld (cl+1),a
        ld a,(ix+H_CL+2)
        ld (cl+2),a
        ld a,(ix+H_CL+3)
        ld (cl+3),a
        ld a,(ix+H_POS+1)
        or (ix+H_POS+2)
        or (ix+H_POS+3)
        jr z,.first
        ld a,(ix+H_SIC)
        inc a
        ld hl,spc
        cp (hl)
        jr c,.same
        xor a
        ld (eoc),a
        call NEXTCL         ; may read a FAT sector
        ld a,(eoc)
        or a
        jp nz,E3            ; the chain ends before the file does
        call HREC_IX
        ld a,(cl)
        ld (ix+H_CL),a
        ld a,(cl+1)
        ld (ix+H_CL+1),a
        ld a,(cl+2)
        ld (ix+H_CL+2),a
        ld a,(cl+3)
        ld (ix+H_CL+3),a
        xor a
.same:  ld (ix+H_SIC),a
.first: call CL2SEC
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
        ld a,(HNUM)
        add a,a
        add a,CACHE/256
        ld h,a
        ld l,0
        call CARD_READ
        jp c,EREAD
        call HREC_IX
        ld (ix+H_CACHED),1
        jp YIELD

; HL = bytes still to give, as 0..256 (more counts as 256); Z when none
REMAIN: ld l,(ix+H_SIZE)
        ld h,(ix+H_SIZE+1)
        ld e,(ix+H_POS)
        ld d,(ix+H_POS+1)
        or a
        sbc hl,de
        ex de,hl            ; DE = low half of size - pos
        ld l,(ix+H_SIZE+2)
        ld h,(ix+H_SIZE+3)
        ld c,(ix+H_POS+2)
        ld b,(ix+H_POS+3)
        sbc hl,bc
        ld a,h
        or l
        ex de,hl
        jr nz,.big
        ld a,h
        or a
        jr nz,.big
        ld a,l
        or a
        ret
.big:   ld hl,FAT_PIECE
        or h
        ret

; the next piece (from the cache) into the handle's buffer, at its end; then the handle's count and state
LOAD:   call HREC_IX
        ld a,(HNUM)
        out (P_HANDLE),a
        call REMAIN
        ld b,h
        ld c,l              ; BC = n, 0..256
        jr z,.set
        xor a
        sub c               ; 256 - n, low byte
        out (P_PTRL),a
        ld a,(HNUM)
        out (P_PTRH),a
        call PIECEAT        ; HL = the piece
        push bc
        ld a,c              ; B for OTIR (0 = 256)
        ld b,a
        ld c,P_BUF
        otir
        pop bc
        ld a,(ix+H_POS)
        add a,c
        ld (ix+H_POS),a
        ld a,(ix+H_POS+1)
        adc a,b
        ld (ix+H_POS+1),a
        ld a,(ix+H_POS+2)
        adc a,0
        ld (ix+H_POS+2),a
        ld a,(ix+H_POS+3)
        adc a,0
        ld (ix+H_POS+3),a
        bit 0,(ix+H_VOL)
        call nz,RSTEP
        bit 0,(ix+H_POS+1)
        jr nz,.set
        ld (ix+H_CACHED),0
.set:   xor a
        sub c
        out (P_COUNT),a     ; the low byte of 256 - n
        ld d,S_OPEN | S_FILL
        ld a,b
        or c
        jr nz,.nz
        set 5,d             ; S_CNT8: an empty file has nothing to take
.nz:    push de
        call REMAIN
        pop de
        jr nz,.more
        set 2,d             ; S_LAST
.more:  ld a,d
        out (P_STATE),a
        ret

; HL = where the next piece is: in the handle's cache, or on m: its block (the window is then on it). Keeps BC.
PIECEAT:
        bit 0,(ix+H_VOL)
        jr nz,.ram
        ld a,(HNUM)
        add a,a
        add a,CACHE/256
        ld d,a
        ld a,(ix+H_POS+1)
        and 1
        add a,d
        ld h,a
        ld l,0
        ret
.ram:   ld e,(ix+H_CL)
        ld d,(ix+H_CL+1)
        dec de
        jp BLKAT
; on m:, on to the next block. Keeps BC.
RSTEP:  ld e,(ix+H_CL)
        ld d,(ix+H_CL+1)
        dec de
        call CHGET
        ld (ix+H_CL),l
        ld (ix+H_CL+1),h
        ret

; handle HNUM: its buffer is used up and more is to come
REFILL: call HREC_IX
        ld a,(ix+H_MODE)
        cp 3                ; a writer's full buffer is emptied
        jr z,.wr
        cp 1                ; a directory page is never refilled
        ret nz
        ld a,(ix+H_ERR)
        or a
        ret nz
        ld a,(HNUM)
        out (P_HANDLE),a
        in a,(P_STATE)
        and S_CNT8 | S_LAST | S_ERR
        cp S_CNT8
        ret nz
        call REFILL1
        ret nc
        ld c,a              ; the handle fails and says so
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
.wr:    ld a,(ix+H_ERR)
        or a
        ret nz
        jp EMPTY
REFILL1:
        ld (JOB_SP),sp
        call PREFETCH
        call LOAD
        call PREFETCH
        or a
        ret

; ---------------------------------------------------------------- DIR (STORAGE_REDESIGN.md 5): the folder in its own order, from entry $C8-$CB, up to 16 into the handle's buffer. No sorted table: every page reads the folder again from its start.
DIRC:   ld (JOB_SP),sp
        call CHOSEN
        ret c
        bit 0,(ix+H_MODE)   ; closed, or already a listing
        ld a,10
        scf
        ret nz
        ld a,(VOLUSE)
        or a
        jr z,.card
        call RAMNONE
        ld a,1
        scf
        ret z
        jr .args
.card:  call NEEDCARD
.args:  ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_ARG
        out (P_PTRL),a
        in a,(P_BUF)
        ld l,a
        in a,(P_BUF)
        ld h,a
        in a,(P_BUF)
        ld e,a
        in a,(P_BUF)
        or e
        jr z,.low
        ld hl,$FFFF         ; more than any folder holds
.low:   ld (DSKIP),hl
        xor a
        ld (DN),a
        ld (DMORE),a
        ld hl,DIRPAGE
        ld de,DIRPAGE+1
        ld bc,255
        ld (hl),a
        ldir
        ld a,(VOLUSE)
        or a
        jp nz,RDIR
        call ROOTOPEN
        ld de,PAT_FILES
        call FIND
        jp c,DIRSHOW        ; no folder yet: nothing in it
        call ISDIR
        ld a,1              ; FILES is a file
        scf
        ret z
        ld de,ENT
        call ENTCP
        ld hl,ENT
        call DIROPEN
.l:     call DIRN
        jp c,DIRSHOW
        call ISDIR
        jr nz,.l
        call LISTNAME
        jr c,.l
        ld bc,$1C           ; the size
        add hl,bc
        call DIRTAKE
        jr nc,.l
        jr DIRSHOW

; NAMEBUF is a name of the folder, HL its size (4 bytes): passed over (DSKIP), or into the page. CF set: the page is full and there is more.
DIRTAKE:
        ld de,(DSKIP)
        ld a,d
        or e
        jr z,.take
        dec de
        ld (DSKIP),de
        ret                 ; (CF clear: the OR above)
.take:  ld a,(DN)
        cp 16
        jr c,.add
        ld a,1
        ld (DMORE),a
        scf
        ret
.add:   add a,a
        add a,a
        add a,a
        add a,a
        ld e,a
        ld d,DIRPAGE/256
        push hl
        ld hl,NAMEBUF
        ld bc,12
        ldir
        pop hl
        ld bc,4
        ldir
        ld hl,DN
        inc (hl)
        or a
        ret

; the page -> the end of the handle's buffer; a page of no entries leaves the count at 256
DIRSHOW:
        ld a,(HNUM)
        out (P_HANDLE),a
        ld a,(DN)
        add a,a
        add a,a
        add a,a
        add a,a
        ld c,a              ; the bytes (16 entries: 0, which OTIR takes as 256)
        xor a
        sub c
        ld e,a              ; the count
        out (P_PTRL),a
        ld a,(HNUM)
        out (P_PTRH),a
        ld d,S_OPEN
        ld a,(DN)
        or a
        jr nz,.some
        set 5,d             ; S_CNT8
        jr .state
.some:  ld hl,DIRPAGE
        ld b,c
        ld c,P_BUF
        otir
.state: ld a,(DMORE)
        or a
        jr nz,.more
        set 2,d             ; S_LAST
.more:  ld a,e
        out (P_COUNT),a
        ld a,d
        or S_XORCLR
        out (P_STATE),a
        call HREC_IX
        ld a,(VOLUSE)
        ld (ix+H_VOL),a
        ld (ix+H_MODE),2
        ld (ix+H_ERR),0
        or a
        ret

; HL = a directory entry: its name as the 2068 writes it -> NAMEBUF (12 bytes, 0 filled). CF set: not such a name (A-Z 0-9 _ -, 8.3; a PC's "~" alias is not one). HL kept.
LISTNAME:
        push hl
        ld de,NAMEBUF
        ld b,12
        xor a
.z:     ld (de),a
        inc de
        djnz .z
        ld de,NAMEBUF
        ld b,8
        call NAMEPART
        jr c,.no
        ld a,c
        or a
        jr z,.no
        ld a,'.'
        ld (de),a
        inc de
        ld b,3
        call NAMEPART
        jr c,.no
        ld a,c
        or a
        jr nz,.ok
        dec de              ; no extension: no dot
        ld (de),a
.ok:    pop hl
        or a
        ret
.no:    pop hl
        scf
        ret
; B bytes at HL, padded with spaces, to DE; C = the characters taken. CF set: a character that is not allowed, or one after a space.
NAMEPART:
        ld c,0
.l:     ld a,(hl)
        cp ' '
        jr z,.sp
        cp '_'
        jr z,.ok
        cp '-'
        jr z,.ok
        cp '0'
        ret c
        cp '9'+1
        jr c,.ok
        cp 'A'
        ret c
        cp 'Z'+1
        ccf
        ret c
.ok:    ld (de),a
        inc de
        inc c
        inc hl
        djnz .l
        or a
        ret
.sp:    ld a,(hl)
        cp ' '
        scf
        ret nz
        inc hl
        djnz .sp
        or a
        ret

; ---------------------------------------------------------------- INFO: free bytes into $C8-$CB. FAT32: the card's FSInfo sector; without a usable one, and on FAT16, the FAT is counted, at most 60 frames a call, and the next
; INFO goes on (the answer is then what has been counted: never too much).
INFOC:  ld (JOB_SP),sp
        ld a,(VOLUSE)
        or a
        jp nz,RINFO
        call NEEDCARD
        in a,(P_FRAME)
        ld (INFT0),a
        ld a,(FREEOK)
        cp 1
        jp z,.have
        cp 2
        jp z,.count
        ld a,(f16)
        or a
        jp nz,.start
        ld hl,part_lba      ; the volume's first sector says where FSInfo is
        ld de,sec
        call LD32
        ld hl,SBUF
        call RDSEC
        ld hl,(SBUF+$30)
        ld a,h
        or l
        jp z,.start
        ld a,h
        and l
        inc a
        jp z,.start
        ld (tmp),hl
        ld hl,0
        ld (tmp+2),hl
        ld hl,part_lba
        ld de,sec
        call LD32
        ld hl,sec
        ld de,tmp
        call ADD32
        ld hl,SBUF
        call RDSEC
        ld hl,(SBUF)
        ld de,$5252
        or a
        sbc hl,de
        jp nz,.start
        ld hl,(SBUF+2)
        ld de,$4161
        or a
        sbc hl,de
        jp nz,.start
        ld hl,(SBUF+$1E4)
        ld de,$7272
        or a
        sbc hl,de
        jp nz,.start
        ld hl,(SBUF+$1E6)
        ld de,$6141
        or a
        sbc hl,de
        jp nz,.start
        ld hl,ncl           ; more free than the volume has ($FFFFFFFF = unknown): count
        ld de,tmp
        call LD32
        ld hl,tmp
        ld de,SBUF+$1E8
        call SUB32
        jp c,.start
        ld hl,SBUF+$1E8
        ld de,FREECL
        call LD32
        ld hl,FREECL        ; what has been taken or freed since FSInfo was written
        ld de,DELTA
        call ADD32
        ld a,1
        ld (FREEOK),a
        jp .have
.start: ld hl,0
        ld (FREECL),hl
        ld (FREECL+2),hl
        ld (FATI),hl
        ld (FATI+2),hl
        ld hl,ncl           ; entries 0 and 1 are never 0, so they count as used
        ld de,LEFT
        call LD32
        ld hl,LEFT
        ld de,.two32
        call ADD32
        ld a,2
        ld (FREEOK),a
.count: ld hl,fat_start
        ld de,sec
        call LD32
        ld hl,sec
        ld de,FATI
        call ADD32
        ld hl,$FFFF         ; FBUF is about to change
        ld (fat_sec),hl
        ld (fat_sec+2),hl
        ld hl,FBUF
        call RDSEC
        ld hl,sec
        ld de,fat_sec
        call LD32
        ld bc,128           ; entries in this sector: FAT32 128, FAT16 256, and no more than are left
        ld a,(f16)
        or a
        jr z,.per
        ld bc,256
.per:   ld hl,(LEFT+2)
        ld a,h
        or l
        jr nz,.all
        ld hl,(LEFT)
        or a
        sbc hl,bc
        jr nc,.all
        ld bc,(LEFT)
.all:   ld (tmp),bc         ; tmp = the entries looked at
        ld hl,0
        ld (tmp+2),hl
        ld hl,LEFT
        ld de,tmp
        call SUB32          ; spoils BC
        ld bc,(tmp)
        ld hl,FBUF
        ld de,0             ; free ones found
        ld a,(f16)
        or a
        jr nz,.e16
.e32:   ld a,(hl)
        inc hl
        or (hl)
        inc hl
        or (hl)
        inc hl
        ld ixl,a
        ld a,(hl)
        inc hl
        and $0F
        or ixl
        jr nz,.n32
        inc de
.n32:   dec bc
        ld a,b
        or c
        jr nz,.e32
        jr .sum
.e16:   ld a,(hl)
        inc hl
        or (hl)
        inc hl
        jr nz,.n16
        inc de
.n16:   dec bc
        ld a,b
        or c
        jr nz,.e16
.sum:   ld (tmp),de
        ld hl,FREECL
        ld de,tmp
        call ADD32
        ld hl,FATI
        ld de,.one32
        call ADD32
        ld hl,(LEFT)
        ld a,h
        or l
        ld hl,(LEFT+2)
        or h
        or l
        jr nz,.on
        ld a,1
        ld (FREEOK),a
        jr .have
.on:    in a,(P_FRAME)
        ld hl,INFT0
        sub (hl)
        cp 60
        jp c,.count
.have:  ld hl,FREECL        ; bytes = clusters << (shift + 9), held at $FFFFFE00
        ld de,tmp
        call LD32
        ld a,(shift)
        add a,9
        ld b,a
.sh:    ld hl,tmp
        sla (hl)
        inc hl
        rl (hl)
        inc hl
        rl (hl)
        inc hl
        rl (hl)
        jr c,.big
        djnz .sh
        jr .res
.big:   ld hl,$FE00
        ld (tmp),hl
        ld hl,$FFFF
        ld (tmp+2),hl
.res:   ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_RES
        out (P_PTRL),a
        ld hl,tmp
        ld b,4
.o:     ld a,(hl)
        out (P_BUF),a
        inc hl
        djnz .o
        or a
        ret
.one32: db 1,0,0,0
.two32: db 2,0,0,0
