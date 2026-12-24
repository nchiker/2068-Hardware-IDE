; Ours (storage S4), MIT. The driver (fpga/STORAGE_BRIEF.md 4, 6): commands and the handles' buffers. Built so far: OPEN_READ, CLOSE, DISCARD, the refills, the refused $C7, the errors. The other commands answer
; error 10 (not built yet). A coroutine (co.inc): it yields after every step.
FSVARS    equ WORK + $40
INITED    equ WORK + 8      ; $A5 once the driver has been set up
PEND      equ WORK + 9      ; causes not yet handled
FLAGS     equ WORK + 10     ; what was last written to the flags port
MOUNTED   equ WORK + 11
JOB_SP    equ WORK + 12     ; 2
FINDPAT   equ WORK + 14     ; 2
HNUM      equ WORK + 16     ; the handle being worked on
PAT       equ WORK + $80    ; 11
ENT       equ WORK + $90    ; 8: cluster and size of the entry found
NAMEBUF   equ WORK + $A0    ; 17
HREC      equ WORK + $100   ; 4 records of 32 bytes
H_MODE    equ 0             ; 0 closed, 1 open for reading
H_SIC     equ 1
H_CL      equ 2             ; 4
H_POS     equ 6             ; 4: bytes given to the buffer
H_SIZE    equ 10            ; 4
H_CACHED  equ 14            ; the sector of H_POS is in the handle's cache
H_ERR     equ 15
SBUF      equ WORK + $400   ; 512
FBUF      equ WORK + $600   ; 512
CACHE     equ WORK + $800   ; 4 x 512
FAT_PIECE equ 256

; HL, IX -> the record of handle (HNUM)
HREC_IX:
        ld a,(HNUM)
        add a,a
        add a,a
        add a,a
        add a,a
        add a,a
        ld l,a
        ld h,HREC/256
        push hl
        pop ix
        ret

FS_ERR: ld sp,(JOB_SP)      ; leave the job: CF set, A = the code
        scf
        ret

SETFLAGS:                   ; A = the flags; MEDIA follows MOUNTED
        push bc
        ld b,a
        ld a,(MOUNTED)
        or a
        ld a,b
        jr z,.n
        or F_MEDIA
.n:     ld (FLAGS),a
        out (P_FLAGS),a
        pop bc
        ret

; A = the error code (0: none)
SETERR: ld d,a
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_ERR
        out (P_PTRL),a
        ld a,d
        out (P_BUF),a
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
        ld hl,HREC
        ld de,HREC+1
        ld bc,4*32-1
        ld (hl),a
        ldir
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
        ld a,10             ; a read of a closed handle, or a write of one open for reading
        jr z,.set
        bit 5,c             ; C_REG
        jr nz,.set
        ld a,8              ; a read with nothing there
.set:   jp SETERR

; ---------------------------------------------------------------- commands
COMMAND:
        xor a
        call SETERR
        ld a,(FLAGS)
        or F_RUN | F_WORK
        call SETFLAGS
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_CMD
        out (P_PTRL),a
        in a,(P_BUF)
        ld c,a
        cp 9                ; ABORT with nothing running changes nothing
        jr z,.done
        cp 1
        jr z,.open
        cp 4
        jr z,.close
        cp 11
        jr z,.close
        ld a,10             ; not built yet
        jr .err
.close: call CLOSEH
        jr c,.err
        jr .done
.open:  call OPENR
        jr c,.err
        jr .done
.err:   call SETERR
.done:  ld a,(FLAGS)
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

CLOSEH: call CHOSEN
        ret c
        ld a,(ix+H_MODE)
        or a
        ld a,10
        scf
        ret z
        xor a
        ld (ix+H_MODE),a
        ld (ix+H_ERR),a
        out (P_COUNT),a
        ld a,S_XORCLR
        out (P_STATE),a
        or a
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
        ld b,4
        ld hl,HREC
        ld de,32
.f:     ld a,(hl)
        or a
        jr z,.nx
        push hl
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
        call NEEDCARD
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
        ld (ix+H_MODE),1    ; open only now: a failure above leaves it closed
        or a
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
        jp c,E3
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
        ld a,(HNUM)
        add a,a
        add a,CACHE/256
        ld d,a
        ld a,(ix+H_POS+1)
        and 1
        add a,d
        ld h,a
        ld l,0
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

; handle HNUM: its buffer is used up and more is to come
REFILL: call HREC_IX
        ld a,(ix+H_MODE)
        or a
        ret z
        ld a,(ix+H_ERR)
        or a
        ret nz
        ld a,(HNUM)
        out (P_HANDLE),a
        in a,(P_STATE)
        and S_CNT8 | S_LAST | S_ERR
        cp S_CNT8
        ret nz
        ld a,(FLAGS)
        or F_WORK
        call SETFLAGS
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
        xor a
        ld (MOUNTED),a
        ld a,c
        jp SETERR
REFILL1:
        ld (JOB_SP),sp
        call PREFETCH
        call LOAD
        call PREFETCH
        or a
        ret
