; Ours (storage S1), MIT. The card write check (fpga/STORAGE_BRIEF.md 13.1): a test boot image in place of boot.asm; today's hardware, no new RTL. Built by
; fpga/build/store.mjs (buildCheck) to out/fpga/store/card-check.bin. It writes ONLY to sectors of the file WRITE.TST (tools/fpga-write-test.mjs makes it on a PC).
;
; The locks (R2): (1) the owner gives a card that may be lost; (2) without WRITE.TST of exactly 16 MB in one unbroken run of clusters nothing is written;
; (3) before the first write to a sector it is read and must carry the mark and its own number; what is written keeps both; (4) after ANY answer that is not
; as expected the program stops and writes nothing more (stricter than checking again), and the CID is compared before every phase.
; Every write goes through PUTSEC, which limits the number to the file.
;
; Times are passes of a loop: a write busy pass is 89 T, a read delay pass 92 T, at 3.528 MHz. Shown in ms as passes/40 (under 1% out).

        DEFINE SD_CRC       ; shared/spi.inc: a right CRC7 on every command, CRC on after start-up
MARGIN  equ 2
C_PLAIN equ $38
SBUF    equ $5B00
FBUF    equ $5D00
VARS    equ $5F00
two_    equ 0
frames  equ VARS            ; 2
fastb   equ VARS+2
ccs     equ VARS+3
v2      equ VARS+4
sec     equ VARS+10         ; 4
fat_sec equ VARS+14         ; 4
part_lba equ VARS+18        ; 4
fat_start equ VARS+22       ; 4
data_start equ VARS+26      ; 4
root_cl equ VARS+30         ; 4
ncl     equ VARS+34         ; 4
spc     equ VARS+38
shift   equ VARS+39
cl      equ VARS+40         ; 4
sic     equ VARS+44
eoc     equ VARS+45
dptr    equ VARS+46         ; 2
rmode   equ VARS+48
tmo     equ VARS+49
tmp     equ VARS+66         ; 8
mnt     equ VARS+129        ; 1 while starting the card and mounting: RDSEC stops after 120 frames (4.1)
cmdbuf  equ VARS+130        ; 6
f16     equ VARS+755
rootn   equ VARS+756
isroot  equ VARS+757
lim     equ VARS+758
WBUF    equ $6200           ; 512
CID     equ $6400           ; 16
CSD     equ $6410
CID2    equ $6420
BASE    equ $6430           ; 4: first sector of WRITE.TST
row     equ $6434
fclus   equ $6436           ; 8: cluster, size of WRITE.TST
nclus   equ $6440           ; 2
prevc   equ $6442           ; 4
wr_r1   equ $6446
wr_resp equ $6447
fill_b  equ $6448
idx     equ $644A           ; 2
passid  equ $644C
k       equ $644E           ; 2
bad     equ $6450           ; 2
cnt     equ $6452           ; 2
st_busy equ $6454           ; 2: CMD13 sent while busy: R1, R2
st_a    equ $6456           ; CMD13: R1
st_e    equ $6457           ; and the second byte
crc_bad equ $6458           ; CTL_CRCBAD while PROVECRC sends its block (cleared with $4000-$7FFF at the start)
stats   equ $6500           ; the current table: min 2, max 2, n 2, over 4x2, hist 17x2
STMIN   equ 0
STMAX   equ 2
STN     equ 4
STOVER  equ 6
STHIST  equ 14
STSIZE  equ 48
RSTATS  equ stats + STSIZE  ; the read delay's table
USED    equ $6800           ; 4096: one bit a sector of the file: lock 3 done

N_SECT  equ 32768           ; 16 MB
        IFNDEF N_TEST       ; the bench builds a short run for its fault cases
N_TEST  equ 1000
        ENDIF
P_SEQ   equ 1
P_SCAT  equ 2
P_ALT   equ 3
P_RESET equ 4
I_SEQ   equ 1               ; sequential: sectors 1-1000
I_SCAT  equ 8192            ; scattered: 8192 + (k * 37 mod 8192)
I_ALT_A equ 2000            ; back and forth: 2000 + k and 30000 + k
I_ALT_B equ 30000

        org 0
        jp START
        ds $38-3
IRQ:    push af
        push hl
        ld hl,(frames)
        inc hl
        ld (frames),hl
        pop hl
        pop af
        ei
        reti
        ds $66-$-0
        retn

START:  di
        im 1
        ld sp,$8000
        ld hl,$4000
        ld de,$4001
        ld bc,$3FFF
        ld (hl),0
        ldir
        ld hl,$5800
        ld de,$5801
        ld bc,$2FF
        ld (hl),C_PLAIN
        ldir
        ld a,7
        out ($FE),a
        ld a,1
        ld (mnt),a
        ei
        ld hl,S_TITLE
        call LINE
        call SDINIT
        ld hl,(frames)          ; frames count from ACMD41: the card's start-up time
        push hl
        ld hl,S_STARTUP
        call LINE
        pop hl
        call PRNUM
        ld hl,CMD10
        ld de,CID
        call READREG
        ld hl,S_NOCID
        jp c,FAILM
        ld hl,CMD9
        ld de,CSD
        call READREG
        ld hl,S_NOCID
        jp c,FAILM
        call SHOWCARD
        xor a
        ld (mnt),a
        call MOUNT
        call FINDFILE
        call CHECKCHAIN
        IFDEF PLANT_BASE    ; planted fault (bench only): the file's first sector wrong by one cluster
        ld a,(spc)
        ld hl,BASE
        add a,(hl)
        ld (hl),a
        ENDIF
        ld hl,S_FOUND
        call LINE
        call RESETSEEN
        ld hl,S_ASK
        call LINE
        push de
.ask:   call KEY_Y
        jr z,.ask
        xor a
        ld hl,USED
        ld de,USED+1
        ld bc,4095
        ld (hl),a
        ldir
        call PROVECRC
        pop de
        ld hl,S_CRCOK
        call PRS
        ; ---- the three write tests
        ld a,P_SEQ
        ld hl,S_SEQ
        call WTEST
        ld a,P_SCAT
        ld hl,S_SCAT
        call WTEST
        ld a,P_ALT
        ld hl,S_ALT
        call WTEST
        ; ---- every sector written, read back
        call READBACK
        ; ---- status
        call SAMECID
        call BUSYSTATUS
        ; ---- reset test
        ld hl,S_RESET
        call LINE
        call RESETLOOP
        ; ---- pull the card out: nothing is written after this
        ld hl,S_PULL
        call LINE
.p:     call KEY_P
        jr z,.p
        call CARDSTAT
        ld (st_a),a
        ld a,e
        ld (st_e),a
        ld hl,S_OUT
        call LINE
        call PRSTAT
        ld hl,S_BACK
        call LINE
.i:     call KEY_I
        jr z,.i
        call CARDSTAT
        ld (st_a),a
        ld a,e
        ld (st_e),a
        ld hl,S_STBACK
        call LINE
        call PRSTAT
        ld a,1
        ld (mnt),a
        ld hl,0
        ld (frames),hl
        call SDINIT
        ld hl,CMD10
        ld de,CID2
        call READREG
        ld hl,S_NOCID
        jp c,FAILM
        ld hl,S_SAME
        call CIDCMP
        jr z,.same
        ld hl,S_DIFF
.same:  call LINE
        ld hl,S_DONE
        call LINE
        jr $

; HL = start, A = value, BC = count - 1 (text.inc's SETATTR uses it)
FILL:   ld (hl),a
        ld d,h
        ld e,l
        inc de
        ldir
        ret

; ---------------------------------------------------------------- stops
E1:     ld hl,S_E1
        jr FAILM
E2:     ld hl,S_E2
        jr FAILM
E3:     ld hl,S_E3
        jr FAILM
E4:     ld hl,S_E4
        jr FAILM
E_NOCRC:ld hl,S_NOCRC
        jr FAILM
FAIL:
E5:
E6:     ld hl,S_E4
; HL = message: show it in red and stop for good; the card is deselected
FAILM:  di
        ld sp,$8000
        push hl
        call SDDES
        ld a,23
        ld (row),a
        pop hl
        call LINE
        push de
        ld a,(row)
        dec a
        ld b,$3A
        call ROWATTR
        pop de
        ld a,(wr_r1)
        call PRHEX
        ld a,(wr_resp)
        call PRHEX
        ei
        jr $

; ---------------------------------------------------------------- the card and the file
SHOWCARD:
        ld hl,S_CARD
        call LINE
        ld a,(CID)
        call PRHEX
        inc e
        ld hl,CID+3
        ld b,5
.n:     ld a,(hl)
        call PUTCH
        inc hl
        djnz .n
        inc e
        ld a,(CSD)
        and $C0
        cp $40
        jr nz,.old
        ld a,(CSD+7)            ; CSD version 2: C_SIZE, capacity (C_SIZE + 1) * 512 KB
        and $3F
        ld b,a
        ld a,(CSD+9)
        ld l,a
        ld a,(CSD+8)
        ld h,a
        inc hl
        srl b
        rr h
        rr l                    ; MB = (C_SIZE + 1) / 2 (to 65,535 MB: a bigger card shows its low 16 bits)
        call PRNUM
        ld hl,S_MB
        jp PRS
.old:   ld hl,S_SDSC
        jp PRS

FINDFILE:
        ld a,(f16)
        or a
        ld hl,root_cl
        jr z,.o32
        ld de,sec               ; FAT16: the root directory is a run of sectors
        call LD32
        xor a
        ld (sic),a
        ld (eoc),a
        inc a
        ld (isroot),a
        ld a,(rootn)
        ld (lim),a
        call DIRT
        jr .r
.o32:   call DIROPEN
.r:     call DIRN
        jr c,.none
        ld de,PAT_TST
        call NCMP
        jr nz,.r
        call ISDIR
        jr nz,.r
        ld de,fclus
        call ENTCP
        ld hl,fclus+4
        ld de,SZTST
        ld b,4
.s:     ld a,(de)
        cp (hl)
        jr nz,.bad
        inc de
        inc hl
        djnz .s
        ret
.bad:   ld hl,S_SIZE
        jp FAILM
.none:  ld hl,S_NOFILE
        jp FAILM

; the chain must be one unbroken run of 32,768 sectors, then end; BASE = its first sector
CHECKCHAIN:
        ld a,(shift)
        ld b,a
        ld hl,N_SECT
        inc b
        jr .t
.h:     srl h
        rr l
.t:     djnz .h
        ld (nclus),hl           ; clusters the file needs
        ld hl,fclus
        ld de,cl
        call LD32
        call RDOPEN
        ld hl,sec
        ld de,BASE
        call LD32
        ld hl,(nclus)
        dec hl
        ld (cnt),hl
.n:     ld hl,(cnt)
        ld a,h
        or l
        jr z,.last
        dec hl
        ld (cnt),hl
        ld hl,cl
        ld de,prevc
        call LD32
        call NEXTCL
        ld a,(eoc)
        or a
        jr nz,.broken           ; ends too soon
        ld hl,prevc             ; the next must be prev + 1
        ld b,4
        scf
.i:     ld a,(hl)
        adc a,0
        ld (hl),a
        inc hl
        djnz .i
        ld hl,prevc
        ld de,cl
        call CMP4
        jr nz,.broken
        jr .n
.last:  call NEXTCL
        ld a,(eoc)
        or a
        ret nz
.broken:
        ld hl,S_BROKEN
        jp FAILM

SAMECID:
        ld hl,CMD10
        ld de,CID2
        call READREG
        ld hl,S_NOCID
        jp c,FAILM
        call CIDCMP
        ret z
        ld hl,S_DIFF
        jp FAILM
; Z if CID2 = CID; HL kept
CIDCMP: push hl
        ld hl,CID
        ld de,CID2
        ld b,16
.l:     ld a,(de)
        cp (hl)
        jr nz,.x
        inc hl
        inc de
        djnz .l
.x:     pop hl
        ret

; ---------------------------------------------------------------- sectors of the file
; HL = number in the file: (sec) = BASE + HL. Fails for a number outside the file.
SECNUM: bit 7,h
        jr nz,.out
        ld (idx),hl
        ld de,(BASE)
        add hl,de
        ld (sec),hl
        ld hl,(BASE+2)
        ld de,0
        adc hl,de
        ld (sec+2),hl
        ret
.out:   ld hl,S_RANGE
        jp FAILM

; WBUF = what sector (idx) holds after pass (passid): the mark, the number, the pass, then a pattern (pass 4: the byte fill_b)
MAKEBUF:
        ld hl,S_MARK
        ld de,WBUF
        ld bc,8
        ldir
        ld hl,(idx)
        ld a,l
        ld (de),a
        inc de
        ld a,h
        ld (de),a
        inc de
        xor a
        ld (de),a
        inc de
        ld (de),a
        inc de
        ld a,(passid)
        ld (de),a
        inc de
        xor a
        ld (de),a
        inc de
        ld (de),a
        inc de
        ld (de),a
        inc de
        ld a,(passid)
        cp P_RESET
        jr z,.fl
        ld a,(idx)              ; byte i (16-511) = (i * 7 + number + pass) and 255
        ld b,a
        ld a,(passid)
        add a,b
        add a,112               ; 16 * 7
        ld c,a
        ld b,0                  ; 496 bytes: 256 + 240
.p1:    ld a,c
        ld (de),a
        add a,7
        ld c,a
        inc de
        djnz .p1
        ld b,240
.p2:    ld a,c
        ld (de),a
        add a,7
        ld c,a
        inc de
        djnz .p2
        ret
.fl:    ld a,(fill_b)
        ld b,0
.f1:    ld (de),a
        inc de
        djnz .f1
        ld b,240
.f2:    ld (de),a
        inc de
        djnz .f2
        ret

; lock 3: before the first write to sector (idx) it must carry the mark and its own number
LOCK3:  ld hl,(idx)
        ld a,l
        and 7
        ld b,a
        inc b
        ld a,$80
.m:     rlca
        djnz .m
        ld c,a                  ; the bit
        srl h
        rr l
        srl h
        rr l
        srl h
        rr l
        ld de,USED
        add hl,de
        ld a,(hl)
        and c
        ret nz
        push hl
        push bc
        call RDBUF
        ld hl,SBUF
        ld de,S_MARK
        ld b,8
.c:     ld a,(de)
        cp (hl)
        jr nz,.no
        inc hl
        inc de
        djnz .c
        ld de,(idx)
        ld a,(hl)
        cp e
        jr nz,.no
        inc hl
        ld a,(hl)
        cp d
        jr nz,.no
        inc hl
        ld a,(hl)
        inc hl
        or (hl)
        jr nz,.no
        pop bc
        pop hl
        ld a,(hl)
        or c
        ld (hl),a
        ret
.no:    ld hl,S_NOMARK
        jp FAILM
RDBUF:  xor a
        ld (rmode),a
        ld hl,SBUF
        jp RDSEC

; HL = sector number in the file, A = pass: the only way a sector is written. DE = the passes the card was busy.
PUTSEC: ld (passid),a
        call SECNUM
        call LOCK3
        call MAKEBUF
        ld hl,WBUF
        call WRSEC
        or a
        ld hl,S_WFAIL
        jp nz,FAILM
        di
        call WRWAIT
        ei
        ld hl,S_STUCK
        jp c,FAILM
        push de
        call SDDES
        call CARDSTAT
        or e
        ld hl,S_STATUS
        jp nz,FAILM
        pop de
        ret

; the card must refuse a block with a wrong CRC, or an unfinished write could be completed with junk and stored: sector 1 (the sequential test's first) is sent with its right bytes and a wrong CRC,
; so nothing is lost on a card that takes it
PROVECRC:
        ld a,P_SEQ
        ld (passid),a
        ld hl,I_SEQ
        call SECNUM
        call LOCK3
        call MAKEBUF
        ld a,CTL_CRCBAD
        ld (crc_bad),a
        ld hl,WBUF
        call WRSEC
        ld b,a
        xor a
        ld (crc_bad),a
        ld a,b
        cp 2                    ; the data was refused
        jr nz,.no
        ld a,(wr_resp)
        and $1F
        cp $0B                  ; for its CRC
        ret z
.no:    ld hl,S_TAKES
        ld a,b
        or a
        jr z,.f
        ld hl,S_WFAIL
.f:     jp FAILM

; ---------------------------------------------------------------- the three write tests
; A = pass, HL = name of the test
WTEST:  ld (passid),a
        push hl
        call SAMECID
        call CLRSTATS
        ld hl,0
        ld (k),hl
.l:     call NUMBER
        ld a,(passid)
        call PUTSEC
        ex de,hl
        call ADDSTAT
        ld hl,(k)
        inc hl
        ld (k),hl
        ld de,N_TEST
        or a
        sbc hl,de
        jr nz,.l
        pop hl
        jp SHOWSTATS
; HL = sector number of write k of test (passid)
NUMBER: ld a,(passid)
        ld hl,(k)
        cp P_SEQ
        jr nz,.n1
        ld de,I_SEQ
        add hl,de
        ret
.n1:    cp P_SCAT
        jr nz,.n2
        ld d,h
        ld e,l
        add hl,hl
        add hl,hl
        add hl,de               ; 5k
        add hl,hl
        add hl,hl
        add hl,hl               ; 40k
        or a
        sbc hl,de
        sbc hl,de
        sbc hl,de               ; 37k
        ld a,h
        and $1F                 ; mod 8192
        ld h,a
        ld de,I_SCAT
        add hl,de
        ret
.n2:    bit 0,l                 ; even writes: 2000 + k/2, odd: 30000 + k/2
        push af
        srl h
        rr l
        pop af
        ld de,I_ALT_A
        jr z,.e
        ld de,I_ALT_B
.e:     add hl,de
        ret

; ---------------------------------------------------------------- read back, with the delay to the data
READBACK:
        call SAMECID
        ld hl,0
        ld (bad),hl
        call CLRSTATS
        ld a,P_SEQ
        call RB1
        ld a,P_SCAT
        call RB1
        ld a,P_ALT
        call RB1
        ld hl,S_DELAY
        call SHOWSTATS
        ld hl,S_READBACK
        call LINE
        ld hl,(bad)
        jp PRNUM
RB1:    ld (passid),a
        ld hl,0
        ld (k),hl
.l:     call NUMBER
        call SECNUM
        call RDTIMED
        push de
        call MAKEBUF
        ld hl,SBUF
        ld de,WBUF
        ld bc,512
.c:     ld a,(de)
        cp (hl)
        jr nz,.bad
        inc de
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.c
        jr .nx
.bad:   ld hl,(bad)
        inc hl
        ld (bad),hl
.nx:    pop hl
        call ADDSTAT
        ld hl,(k)
        inc hl
        ld (k),hl
        ld de,N_TEST
        or a
        sbc hl,de
        jr nz,.l
        ret

; read sector (sec) to SBUF; DE = passes (92 T each) from the command's R1 to the data token
RDTIMED:
        ld a,$51
        call CMDSEC
        ld hl,cmdbuf
        call SDC
        or a
        jr nz,.bad
        di
        ld de,0
.t:     ld a,$FF
        out ($C1),a
        in a,($C3)
        rla
        jr c,.t
        in a,($C1)
        cp $FE
        jr z,.got
        cp $FF
        jr nz,.bad
        inc de
        ld a,d
        cp TMO_W/256
        jp c,.t
        jr .bad
.got:   ei
        ld hl,SBUF
        ld c,2
        ld b,0
.r:     ld a,$FF
        call SPIX
        ld (hl),a
        inc hl
        djnz .r
        dec c
        jr nz,.r
        ld a,$FF
        call SPIX
        ld a,$FF
        call SPIX
        jp SDDES
.bad:   ei
        jp E3

; ---------------------------------------------------------------- CMD13 while the card is busy
BUSYSTATUS:
        ld hl,I_SEQ
        ld a,P_SEQ
        ld (passid),a
        call SECNUM
        call MAKEBUF
        call LOCK3
        ld hl,WBUF
        call WRSEC
        or a
        ld hl,S_WFAIL
        jp nz,FAILM
        call SDDES              ; let go of the card while it is busy, then ask
        call CARDSTAT
        ld d,a
        ld (st_busy),de
        call SDSEL
        di
        call WRWAIT
        ei
        ld hl,S_STUCK
        jp c,FAILM
        call SDDES
        call CARDSTAT
        ld (st_a),a
        ld a,e
        ld (st_e),a
        ld hl,S_BUSYST
        call LINE
        ld a,(st_busy+1)
        call PRHEX
        ld a,(st_busy)
        call PRHEX
        ld hl,S_AFTER
        call PRS
; the two status bytes of R2
PRSTAT: ld a,(st_a)
        call PRHEX
        ld a,(st_e)
        jp PRHEX

; ---------------------------------------------------------------- the reset test: sector 0
RESETSEEN:
        ld hl,0
        call SECNUM
        call RDBUF
        ld hl,SBUF              ; the mark and the number (0): a sector without them was cut, whatever its pass byte says
        ld de,S_MARK
        ld b,8
.m:     ld a,(de)
        cp (hl)
        jp nz,.mix
        inc hl
        inc de
        djnz .m
        ld b,4
        xor a
.n:     or (hl)
        inc hl
        djnz .n
        or a
        jp nz,.mix
        ld a,(SBUF+12)
        cp P_RESET
        ret nz
        ld a,(SBUF+16)
        cp $55
        jr z,.u
        cp $AA
        jr nz,.mix
.u:     ld b,a
        ld hl,SBUF+16
        ld de,496
.c:     ld a,(hl)
        cp b
        jr nz,.mix
        inc hl
        dec de
        ld a,d
        or e
        jr nz,.c
        push bc
        ld hl,S_WHOLE
        call LINE
        pop bc
        ld a,b
        jp PRHEX
.mix:   ld hl,S_MIXED
        jp LINE
RESETLOOP:
        ld a,$55
        ld (fill_b),a
.l:     ld hl,0
        ld a,P_RESET
        call PUTSEC
        ld a,(fill_b)
        cpl                     ; $55 and $AA in turn
        ld (fill_b),a
        call KEY_SPACE
        jr z,.l
        ret

; ---------------------------------------------------------------- tables of passes
CLRSTATS:
        ld hl,stats
        ld de,stats+1
        ld bc,STSIZE-1
        ld (hl),0
        ldir
        ld hl,$FFFF
        ld (stats+STMIN),hl
        ret
; HL = passes
ADDSTAT:
        push hl
        ld de,(stats+STMIN)
        or a
        sbc hl,de
        pop hl
        jr nc,.nmin
        ld (stats+STMIN),hl
.nmin:  push hl
        ld de,(stats+STMAX)
        or a
        sbc hl,de
        pop hl
        jr c,.nmax
        ld (stats+STMAX),hl
.nmax:  push hl
        ld hl,(stats+STN)
        inc hl
        ld (stats+STN),hl
        pop hl
        ld ix,stats+STOVER
        ld de,79                ; 2 ms
        call .over
        ld de,396               ; 10 ms
        call .over
        ld de,1982              ; 50 ms
        call .over
        ld de,9910              ; 250 ms
        call .over
        ld b,0                  ; bucket = the number of bits of HL (0-16)
.bits:  ld a,h
        or l
        jr z,.put
        srl h
        rr l
        inc b
        jr .bits
.put:   ld a,b
        add a,a
        ld e,a
        ld d,0
        ld hl,stats+STHIST
        add hl,de
        inc (hl)
        ret nz
        inc hl
        inc (hl)
        ret
.over:  push hl
        or a
        sbc hl,de
        pop hl
        jr c,.no
        jr z,.no
        inc (ix+0)
        jr nz,.no
        inc (ix+1)
.no:    inc ix
        inc ix
        ret
; HL = name: two lines: "name MIN x TYP <y MAX z" (ms) and the counts over 2, 10, 50 and 250 ms
SHOWSTATS:
        call LINE
        ld hl,S_MIN
        call PRS
        ld hl,(stats+STMIN)
        call PRMS
        ld hl,S_TYP
        call PRS
        call MEDIAN
        call PRMS
        ld hl,S_MAX
        call PRS
        ld hl,(stats+STMAX)
        call PRMS
        ld hl,S_OVER
        call LINE
        ld hl,(stats+STOVER)
        call PRNUM
        inc e
        ld hl,(stats+STOVER+2)
        call PRNUM
        inc e
        ld hl,(stats+STOVER+4)
        call PRNUM
        inc e
        ld hl,(stats+STOVER+6)
        jp PRNUM
; HL = the upper bound of the bucket that holds the middle value. DE kept.
MEDIAN: push de
        ld hl,(stats+STN)
        srl h
        rr l
        ld b,h
        ld c,l                  ; half
        ld ix,stats+STHIST
        ld a,0
        ld hl,0                 ; the sum
.l:     push de
        ld e,(ix+0)
        ld d,(ix+1)
        add hl,de
        pop de
        push hl
        or a
        sbc hl,bc
        pop hl
        jr z,.n
        jr nc,.got
.n:     inc ix
        inc ix
        inc a
        cp 16
        jr c,.l
.got:   ld b,a                  ; bucket a holds 2^(a-1) .. 2^a - 1
        ld hl,1
        inc b
        jr .t
.s:     add hl,hl
.t:     djnz .s
        dec hl
        pop de
        ret
; HL = passes, printed as milliseconds with one decimal (passes / 40)
PRMS:   ld bc,40
        ld a,0
.d:     or a
        sbc hl,bc
        jr c,.done
        inc a
        jr nz,.d
        ld a,255                ; 255 ms or more
        jr .p
.done:  add hl,bc
        push hl
.p2:    ld l,a
        ld h,0
        call PRNUM
        ld a,'.'
        call PUTCH
        pop hl
        ld a,l
        srl a
        srl a                   ; (rest of 40) / 4 = tenths
        add a,'0'
        jp PUTCH
.p:     ld hl,0
        push hl
        ld a,255
        jr .p2

; ---------------------------------------------------------------- text
; a new line: HL = text; DE = after it
LINE:   push hl
        ld a,(row)
        ld c,a
        inc a
        ld (row),a
        ld a,c
        call ROWADDR
        pop hl
        jp PRS
ROWATTR:ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,$5800
        add hl,de
        ld c,32
.l:     ld (hl),b
        inc hl
        dec c
        jr nz,.l
        ret
; HL = number, DE = screen cell
PRNUM:  ld bc,-10000
        ld a,0
        ld ix,0                 ; ixl = a digit has been shown
        call .dg
        ld bc,-1000
        call .dg
        ld bc,-100
        call .dg
        ld bc,-10
        call .dg
        ld a,l
        add a,'0'
        jp PUTCH
.dg:    ld a,'0'-1
.i:     inc a
        add hl,bc
        jr c,.i
        sbc hl,bc
        cp '0'
        jr nz,.show
        push af
        ld a,ixl
        or a
        jr z,.skip
        pop af
.show:  ld ixl,1
        jp PUTCH
.skip:  pop af
        ret
PRHEX:  push af
        rrca
        rrca
        rrca
        rrca
        call .n
        pop af
.n:     and 15
        add a,'0'
        cp '9'+1
        jr c,.p
        add a,7
.p:     jp PUTCH

; keys: NZ if held
KEY_Y:  ld a,$DF
        ld c,$10
        jr KEY
KEY_P:  ld a,$DF
        ld c,$01
        jr KEY
KEY_I:  ld a,$DF
        ld c,$04
        jr KEY
KEY_SPACE:
        ld a,$7F
        ld c,$01
KEY:    in a,($FE)
        cpl
        and c
        ret

        include "shared/spi.inc"
        include "shared/sector.inc"
        include "shared/math32.inc"
        include "shared/mount.inc"
        include "shared/chain.inc"
        include "shared/dir.inc"
        include "shared/text.inc"
        include "card.inc"
        include "shared/sdcmd.inc"
two:    db 2,0,0,0
PAT_TST:  db "WRITE   TST"
SZTST:    db 0,0,0,1             ; 16,777,216
S_MARK:   db "WRITETST"
S_TITLE:  dz "CARD WRITE CHECK"
S_STARTUP:dz "START-UP FRAMES "
S_CARD:   dz "CARD "
S_MB:     dz "MB"
S_SDSC:   dz "SDSC"
S_FOUND:  dz "WRITE.TST OK: 16MB UNBROKEN"
S_ASK:    dz "PRESS Y TO WRITE TO IT"
S_CRCOK:  dz " CRC OK"
S_NOCRC:  dz "STOP: CARD HAS NO CRC"
S_TAKES:  dz "STOP: CARD TAKES A WRONG CRC"
S_SEQ:    dz "SEQ "
S_SCAT:   dz "SCAT "
S_ALT:    dz "ALT "
S_DELAY:  dz "READ "
S_MIN:    dz "MIN "
S_TYP:    dz " TYP<"
S_MAX:    dz " MAX "
S_OVER:   dz " OVER 2 10 50 250MS: "
S_READBACK:dz "READBACK BAD: "
S_BUSYST: dz "CMD13 BUSY "
S_AFTER:  dz " AFTER "
S_RESET:  dz "PRESS RESET; OR SPACE TO GO ON"
S_WHOLE:  dz "RESET TEST: SECTOR WHOLE "
S_MIXED:  dz "RESET TEST: SECTOR MIXED"
S_PULL:   dz "PULL CARD OUT, THEN PRESS P"
S_OUT:    dz "STATUS WHEN OUT "
S_BACK:   dz "PUT CARD BACK, THEN PRESS I"
S_STBACK: dz "STATUS WHEN BACK "
S_SAME:   dz "SAME CARD ID"
S_DIFF:   dz "OTHER CARD ID"
S_DONE:   dz "DONE. PASS IF NO RED LINE"
S_E1:     dz "STOP: NO CARD"
S_E2:     dz "STOP: CARD DID NOT START"
S_E3:     dz "STOP: CARD READ ERROR"
S_E4:     dz "STOP: CARD IS NOT FAT32/16"
S_NOFILE: dz "STOP: NO WRITE.TST"
S_SIZE:   dz "STOP: WRITE.TST NOT 16MB"
S_BROKEN: dz "STOP: WRITE.TST IN PIECES"
S_NOCID:  dz "STOP: CARD ID NOT READ"
S_NOMARK: dz "STOP: SECTOR HAS NO MARK"
S_RANGE:  dz "STOP: SECTOR OUT OF THE FILE"
S_WFAIL:  dz "STOP: WRITE REFUSED "
S_STUCK:  dz "STOP: BUSY OVER 1 S"
S_STATUS: dz "STOP: BAD STATUS "
        include "font.inc"
END_:
