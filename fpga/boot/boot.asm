; Ours (F7 part 2), MIT. The boot program of F7_BRIEF.md 2.5 and 4: runs on the machine's own T80 from the 6K boot ROM (3 block RAMs, F-73) while the boot latch is open.
; Plain documented Z80, IM 1, no IX/IY-prefixed INC/DEC of BC or DE. sjasmplus. Built by fpga/build/boot.mjs (which writes font.inc from fpga/gen.mjs).
; Ports (odd, boot mode only, 2.2): C1 SPI data, C3 SPI control {CS, FAST} / status, C5 command (A5 hand-over, C0 clear counter) / FIT0 (parts fitted 1), C7 ROM map / menu_asked,
; C9 banks / FIT1 (parts fitted 2), CB name, CD bank-2 address, CF bank-2 data.
; RAM: display RAM only ($4000-$7FFF). SBUF/FBUF sector buffers, then variables.

MARGIN  equ 2               ; the menu: left margin, rows and colours
ROW_TITLE equ 1
ROW_LIST equ 3
C_PLAIN equ $38
C_BLUE  equ $39
C_CHOSEN equ $28
C_RED   equ $3A
SBUF    equ $5B00
FBUF    equ $5D00
VARS    equ $5F00
frames  equ VARS            ; 2
fastb   equ VARS+2
ccs     equ VARS+3
v2      equ VARS+4
masked  equ VARS+5          ; menu_asked
stat    equ VARS+6          ; 0 ok, 1 no card, 2 did not start, 3 read error, 4 not FAT32, 5 no ROMS, 6 no sets
csh     equ VARS+7
pdown   equ VARS+8
armed   equ VARS+9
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
ncnt    equ VARS+51
npt     equ VARS+52         ; 2
roms_cl equ VARS+54         ; 4
def     equ VARS+58         ; 8 (cluster, size)
tmp     equ VARS+66         ; 8
cur     equ VARS+74         ; 5 x 8 (cluster, size): HOME EXROM BANKS NAME NEEDS
pres    equ VARS+114
rsn     equ VARS+115
hl_i    equ VARS+116
defidx  equ VARS+117
cdon    equ VARS+118
cdn     equ VARS+119
unmet   equ VARS+120
nwords  equ VARS+121
lstep   equ VARS+50         ; rows from one set to the next in the list: 2 with six rows or fewer, else 1
msgrow  equ VARS+122        ; the one line under "PRESS A NUMBER": a problem, the countdown or LOADING
lpos    equ VARS+123
fit1    equ VARS+124
fit2    equ VARS+125
cutf    equ VARS+126
hvmap   equ VARS+127
hvbanks equ VARS+128
mnt     equ VARS+129        ; 1 while starting the card and mounting: RDSEC stops after 120 frames (4.1)
cmdbuf  equ VARS+130        ; 6
SETS    equ VARS+140        ; 9 x 12 (name 8, cluster 4)
REFS    equ VARS+248        ; 9
NEEDST  equ VARS+264        ; 129
LBUF    equ VARS+400        ; 40
LABELS  equ VARS+448        ; 9 x 32
hvname  equ VARS+740        ; 8
f16     equ VARS+755
rootn   equ VARS+756
isroot  equ VARS+757
lim     equ VARS+758
ipos    equ VARS+748
cidx    equ VARS+749
ldg     equ VARS+750
scnt    equ VARS+751        ; 2
wun     equ VARS+753
wq      equ VARS+754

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

; ---------------------------------------------------------------- start
START:  di
        im 1
        ld hl,$4000
        ld de,$4001
        ld bc,$3FFF
        ld (hl),0
        ldir
        ld sp,$8000
        ld a,7
        out ($FE),a
        in a,($C7)
        and 1
        ld (masked),a
        ld a,1
        ld (mnt),a
        ei
        call SDINIT
        call MOUNT
        call FINDSETS
        call BUILD
AFTER:  xor a
        ld (mnt),a
        ld a,(masked)
        or a
        jp nz,MENU
        ld a,(stat)
        or a
        jp nz,CLASSIC
        jp MENU

; failures funnel here: A = stat code
FAIL:   ld sp,$8000
        ld b,a
        ld a,(ldg)
        or a
        jp nz,LOADERR
        ld a,b
        ld (stat),a
        xor a                   ; a start or mount that failed shows the Classic row only (4.5 step 3), whatever sets were found before
        ld (ncnt),a
        ld (hl_i),a
        jr AFTER
E1:     ld a,1
        jr FAIL
E2:     ld a,2
        jr FAIL
E3:     ld a,3
        jr FAIL
E4:     ld a,4
        jr FAIL
E5:     ld a,5
        jr FAIL
E6:     ld a,6
        jr FAIL

; HL = start, A = value, BC = count - 1
FILL:   ld (hl),a
        ld d,h
        ld e,l
        inc de
        ldir
        ret

; ---------------------------------------------------------------- SPI and SD
SPIX:   out ($C1),a
.w:     in a,($C3)
        rla
        jr c,.w
        in a,($C1)
        ret
SDSEL:  ld a,(fastb)
        or 1
        out ($C3),a
        ret
SDDES:  ld a,(fastb)
        out ($C3),a
        ld a,$FF
        jr SPIX
; HL -> 6 command bytes; returns A = R1 ($FF if none), CS left low
SDC:    call SDSEL
        ld a,$FF
        call SPIX
        ld b,6
.s:     ld a,(hl)
        inc hl
        call SPIX
        djnz .s
        ld b,10
.p:     ld a,$FF
        call SPIX
        cp $80
        ret c
        djnz .p
        ret
; command and release: returns A = R1
SDCE:   call SDC
        push af
        call SDDES
        pop af
        ret

SDINIT: xor a
        ld (fastb),a
        out ($C3),a
        ld b,10
.f:     ld a,$FF
        call SPIX
        djnz .f
        ld b,10
.c0:    push bc
        ld hl,CMD0
        call SDCE
        pop bc
        cp 1
        jr z,.o0
        djnz .c0
        cp $FF
        jp z,E1
        jp E2
.o0:    ld hl,CMD8
        call SDC
        ld c,a
        ld hl,cmdbuf
        ld b,4
.r7:    ld a,$FF
        call SPIX
        ld (hl),a
        inc hl
        djnz .r7
        call SDDES
        ld a,c
        cp 1
        jr nz,.nv2
        ld hl,(cmdbuf+2)
        ld de,$AA01
        or a
        sbc hl,de
        jp nz,E2
        ld a,1
        jr .sv2
.nv2:   and $84                 ; v1: a real R1 (bit 7 clear) with bit 2 (illegal command) set; anything else did not start
        cp 4
        jp nz,E2
        xor a
.sv2:   ld (v2),a
        ld hl,0
        ld (frames),hl
.al:    ld hl,CMD55
        call SDCE
        ld hl,ACMD41V1
        ld a,(v2)
        or a
        jr z,.a1
        ld hl,ACMD41V2
.a1:    call SDCE
        or a
        jr z,.rdy
        call WAITF
        ld a,(frames)
        cp 60
        jr c,.al
        jp E2
.rdy:   xor a
        ld (ccs),a
        ld a,(v2)
        or a
        jr z,.c16
        ld hl,CMD58
        call SDC
        ld c,a
        ld hl,cmdbuf
        ld b,4
.r3:    ld a,$FF
        call SPIX
        ld (hl),a
        inc hl
        djnz .r3
        call SDDES
        ld a,c
        or a
        jp nz,E2
        ld a,(cmdbuf)
        rla
        jp nc,E2
        rla
        jr nc,.c16
        ld a,1
        ld (ccs),a
        jr .fast
.c16:   ld a,(ccs)
        or a
        jr nz,.fast
        ld hl,CMD16
        call SDCE
        or a
        jp nz,E2
.fast:  ld a,2
        ld (fastb),a
        out ($C3),a
        ret

WAITF:  ld hl,frames
        ld a,(hl)
.w:     halt
        cp (hl)
        jr z,.w
        ret

; read sector (sec) to HL (rmode 0) or to port CF (rmode 1); CF set on error
RDSEC:  push hl
        ld a,(mnt)              ; the start-up and the mount stop after 120 frames in all (4.1; frames counts from ACMD41)
        or a
        jr z,.go
        ld hl,(frames)
        ld de,120
        or a
        sbc hl,de
        jp nc,E2
.go:    ld a,(ccs)
        or a
        jr z,.byte
        ld a,(sec+3)
        ld (cmdbuf+1),a
        ld a,(sec+2)
        ld (cmdbuf+2),a
        ld a,(sec+1)
        ld (cmdbuf+3),a
        ld a,(sec)
        ld (cmdbuf+4),a
        jr .cmd
.byte:  ld a,(sec)
        add a,a
        ld (cmdbuf+3),a
        ld a,(sec+1)
        rla
        ld (cmdbuf+2),a
        ld a,(sec+2)
        rla
        ld (cmdbuf+1),a
        xor a
        ld (cmdbuf+4),a
.cmd:   ld a,$51
        ld (cmdbuf),a
        ld a,1
        ld (cmdbuf+5),a
        ld hl,cmdbuf
        call SDC
        or a
        jr nz,.bad
        ld hl,(frames)
        ld a,l
        ld (tmo),a
.t:     ld a,$FF
        call SPIX
        cp $FF
        jr nz,.got
        ld a,(frames)
        ld hl,tmo
        sub (hl)
        cp 6
        jr c,.t
        jr .bad
.got:   cp $FE
        jr nz,.bad
        pop hl
        ld c,$C1
        ld d,$FF
        ld e,2
        ld a,(rmode)
        or a
        jr nz,.pc
.m:     ld b,0
.m1:    out (c),d
        in a,(c)
        ld (hl),a
        inc hl
        djnz .m1
        dec e
        jr nz,.m
        jr .crc
.pc:    ld b,0
.p1:    out (c),d
        in a,(c)
        out ($CF),a
        djnz .p1
        dec e
        jr nz,.pc
.crc:   ld a,$FF
        call SPIX
        ld a,$FF
        call SPIX
        call SDDES
        or a
        ret
.bad:   call SDDES
        pop hl
        jp E3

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
        cp $5D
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

; ---------------------------------------------------------------- the sets
FINDSETS:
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
        jp c,E5
        ld de,PAT_ROMS
        call NCMP
        jr nz,.r
        call ISDIR
        jr z,.r
        ld de,roms_cl
        call ENTCP
        ld hl,roms_cl
        call DIROPEN
        xor a
        ld (ncnt),a
        ld hl,def
        ld de,def+1
        ld bc,7
        ld (hl),a
        ldir
.s:     call DIRN
        ret c
        ld de,PAT_DEF
        call NCMP
        jr nz,.nd
        ld de,def
        call ENTCP
        jr .s
.nd:    call ISDIR
        jr z,.s
        ld a,(hl)
        cp '.'
        jr z,.s
        push hl
        ld de,8
        add hl,de
        ld b,3
.e:     ld a,(hl)
        cp ' '
        jr nz,.ne
        inc hl
        djnz .e
        pop hl
        call INS
        jr .s
.ne:    pop hl
        jr .s

; insert the set folder at HL into the sorted table
INS:    ld (npt),hl
        ld de,tmp
        call ENTCP
        ld c,0
.f:     ld a,(ncnt)
        cp c
        jr z,.found
        ld a,c
        call SETPTR
        ex de,hl
        ld hl,(npt)
        ld b,8
.c:     ld a,(de)
        cp (hl)
        jr c,.nx
        jr nz,.found
        inc de
        inc hl
        djnz .c
.nx:    inc c
        jr .f
.found: ld a,c
        cp 9
        ret nc
        ld (ipos),a
        ld a,(ncnt)
        cp 9
        jr nc,.full
        inc a
        ld (ncnt),a
        dec a
        jr .mv
.full:  ld a,8
.mv:    ld hl,ipos
        sub (hl)                ; entries to move up
        jr z,.put
        push af
        ld b,a
        ld a,(ipos)
        add a,b
        call SETPTR             ; HL = the slot after the last source slot
        dec hl
        ld de,12
        ex de,hl
        add hl,de
        ex de,hl                ; DE = HL + 12
        pop af
        ld c,a
        add a,a
        add a,c
        add a,a
        add a,a
        ld c,a
        ld b,0
        lddr
.put:   ld a,(ipos)
        call SETPTR
        ex de,hl
        ld hl,(npt)
        ld bc,8
        ldir
        ld hl,tmp
        ld bc,4
        ldir
        ret

; slot pointer: A = index -> HL = SETS + 12 * A
SETPTR: push de
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        ld d,h
        ld e,l
        add hl,hl
        add hl,de
        ld de,SETS
        add hl,de
        pop de
        ret

; HL = slot (cluster, size), C = limit: B = min(size, limit); Z if 0, else the first sector is in SBUF
RDFIRST:push bc
        ld de,cl
        call LD32
        pop bc
        ld a,(hl)
        ld e,a
        inc hl
        ld a,(hl)
        inc hl
        or (hl)
        inc hl
        or (hl)
        jr nz,.lim
        ld a,e
        cp c
        jr c,.have
.lim:   ld a,c
.have:  ld b,a
        or a
        ret z
        push bc
        call RDOPEN
        ld hl,SBUF
        xor a
        ld (rmode),a
        call RDNEXT
        pop bc
        ld a,b
        or a
        ret

; A = set index: scan its folder, read NEEDS.TXT, find why it is refused (rsn, 0 = fine)
ANALYZE:call SETPTR
        ld de,8
        add hl,de
        call DIROPEN
        ld hl,cur
        ld de,cur+1
        ld bc,39
        ld (hl),0
        ldir
        xor a
        ld (pres),a
        ld (rsn),a
.l:     call DIRN
        jr c,.done
        call ISDIR
        jr nz,.l
        ld de,PATS
        ld c,0
.p:     call NCMP
        jr z,.hit
        push hl
        ld hl,11
        add hl,de
        ex de,hl
        pop hl
        inc c
        ld a,c
        cp 5
        jr nz,.p
        jr .l
.hit:   ld a,c
        add a,a
        add a,a
        add a,a
        ld e,a
        ld d,0
        push hl
        ld hl,cur
        add hl,de
        ex de,hl
        pop hl
        push bc
        call ENTCP
        pop bc
        ld b,c
        ld a,1
        inc b
        dec b
        jr z,.sm
.r:     add a,a
        djnz .r
.sm:    ld hl,pres
        or (hl)
        ld (hl),a
        jr .l
.done:  ld hl,NEEDST
        ld de,NEEDST+1
        ld bc,128
        ld (hl),0
        ldir
        ld a,(pres)
        and $10
        jr z,.nn
        ld hl,cur+32
        ld c,128
        call RDFIRST
        jr z,.nn
        ld hl,SBUF
        ld de,NEEDST
        ld c,b
        ld b,0
        ldir
        ld hl,NEEDST
        ld b,128
.u:     ld a,(hl)
        cp 'a'
        jr c,.k
        cp '{'
        jr nc,.k
        sub $20
        ld (hl),a
.k:     inc hl
        djnz .u
.nn:    ld a,(pres)
        and 7
        ld b,1
        jr z,.rs
        ld a,(pres)
        rra
        jr nc,.ne1
        ld hl,cur+4
        ld de,SZHOME
        call CMP4
        ld b,2
        jr nz,.rs
.ne1:   ld a,(pres)
        and 2
        jr z,.ne2
        ld hl,cur+12
        ld de,SZEX
        call CMP4
        ld b,3
        jr nz,.rs
.ne2:   ld a,(pres)
        and 4
        jr z,.ne3
        ld a,(cur+20)           ; BANKS size: a whole number of 8192-byte banks, at least one, at most 248
        ld b,4
        or a
        jr nz,.rs
        ld a,(cur+21)
        and $1F
        jr nz,.rs
        ld a,(cur+21)
        ld hl,cur+22
        or (hl)
        inc hl
        or (hl)
        jr z,.rs
        ld b,5
        ld a,(cur+23)
        or a
        jr nz,.rs
        ld a,(cur+22)
        cp $20
        jr nc,.rs
        call GETBANKS           ; 249 to 255 banks: refused (the load would pass the end of bank 2 and wrap onto HOME)
        cp 249
        jr nc,.rs
.ne3:   call BNEEDS
        ld b,6
        ld a,(unmet)
        or a
        jr nz,.rs
        ld b,0
.rs:    ld a,b
        ld (rsn),a
        ret

; the number of banks of the analysed set (0 without BANKS.BIN)
GETBANKS:
        ld a,(pres)
        and 4
        ret z
        ld a,(cur+21)
        rlca
        rlca
        rlca
        and 7
        ld c,a
        ld a,(cur+22)
        add a,a
        add a,a
        add a,a
        or c
        ret

; ---------------------------------------------------------------- NEEDS.TXT
; CF set if A separates words
ISSEP:  cp ','
        jr nz,.a
        scf
        ret
.a:     cp $21
        ret
; HL = word, C = length: DE = its mask (a word that is not in the table: $8000)
FINDW:  ld de,WORDS
.e:     ld a,(de)
        or a
        jr z,.unk
        push hl
        ld b,c
.c:     ld a,(de)
        cp (hl)
        jr nz,.no
        inc de
        inc hl
        djnz .c
        ld a,(de)
        or a
        jr nz,.no
        pop hl
        inc de
        ex de,hl
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the word's bit mask (F8 fix: an `ex de,hl` here returned the table pointer instead, so every needs word read as unmet); the caller restores HL
        ret
.no:    pop hl
.sk:    ld a,(de)
        inc de
        or a
        jr nz,.sk
        inc de
        inc de
        jr .e
.unk:   ld de,$8000
        ret
; Builds "THIS MACHINE LACKS " and the words this machine lacks in LBUF (30 characters at most); unmet = 1 if any is lacking
BNEEDS: xor a
        ld (unmet),a
        ld (nwords),a
        ld (cutf),a
        ld hl,S_NEEDS
        ld de,LBUF
        ld bc,20
        ldir
        ld a,19
        ld (lpos),a
        in a,($C5)
        ld (fit1),a
        in a,($C9)
        ld (fit2),a
        ld hl,NEEDST
.nx:    ld a,(hl)
        or a
        ret z
        call ISSEP
        jr nc,.word
        inc hl
        jr .nx
.word:  ld c,0
        push hl
.wl:    ld a,(hl)
        call ISSEP
        jr c,.we
        inc hl
        inc c
        jr .wl
.we:    pop hl
        push hl
        push bc
        call FINDW
        ld a,d
        cp $80
        ld a,0
        jr nz,.k1
        inc a
.k1:    ld (wq),a
        ld a,(fit1)
        cpl
        and e
        ld e,a
        ld a,(fit2)
        and $7F
        cpl
        and d
        or e
        ld (wun),a
        or a
        jr z,.met
        ld a,1
        ld (unmet),a
.met:   pop bc
        pop hl
        ld a,(cutf)
        or a
        jr nz,.adv
        ld a,(wun)
        or a
        jr z,.adv
        ld a,(wq)
        add a,c
        ld b,a
        ld a,(nwords)
        or a
        jr z,.f1
        inc b
.f1:    ld a,(lpos)
        add a,b
        cp 31
        jr nc,.cut
        ld a,(nwords)
        or a
        jr z,.nsp
        ld a,' '
        call PUT1
.nsp:   ld a,(wq)
        or a
        jr z,.nq
        ld a,'?'
        call PUT1
.nq:    ld a,(hl)
        call PUT1
        inc hl
        dec c
        jr nz,.nq
        ld a,(nwords)
        inc a
        ld (nwords),a
        jp .nx
.cut:   ld a,1
        ld (cutf),a
.adv:   ld b,0
        add hl,bc
        jp .nx
PUT1:   push hl
        ld hl,LBUF
        ld e,a
        ld a,(lpos)
        add a,l
        ld l,a
        ld a,e
        ld (hl),a
        inc hl
        ld (hl),0
        ld hl,lpos
        inc (hl)
        pop hl
        ret

; ---------------------------------------------------------------- build the menu data
LBLPTR: push de                 ; A = set index -> HL = LABELS + 32 * A
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,LABELS
        add hl,de
        pop de
        ret
DOLABEL:ld a,(cidx)
        call LBLPTR
        ld (npt),hl
        ld b,0
        ld a,(pres)
        and 8
        jr z,.cp0
        ld hl,cur+24
        ld c,30
        call RDFIRST
.cp0:   ld hl,SBUF
        ld de,(npt)
        ld a,b
        or a
        jr z,.fin
.c:     ld a,(hl)
        cp 13
        jr z,.fin
        cp 10
        jr z,.fin
        ld (de),a
        inc hl
        inc de
        djnz .c
.fin:   xor a
        ld (de),a
        ld hl,(npt)
        ld a,(hl)
        or a
        ret nz
        ld a,(cidx)
        call SETPTR
        ld de,(npt)
        ld bc,8
        ldir
        xor a
        ld (de),a
        ret
BUILD:  ld a,(ncnt)
        or a
        jp z,E6
        xor a
        ld (cidx),a
.l:     ld a,(cidx)
        call ANALYZE
        call DOLABEL
        ld a,(cidx)
        ld e,a
        ld d,0
        ld hl,REFS
        add hl,de
        ld a,(rsn)
        ld (hl),a
        ld hl,cidx
        inc (hl)
        ld a,(hl)
        ld hl,ncnt
        cp (hl)
        jr nz,.l
        xor a
        ld (defidx),a
        ld hl,def
        ld c,16
        call RDFIRST
        jr z,.done
        push bc
        ld hl,tmp
        ld de,tmp+1
        ld bc,7
        ld (hl),' '
        ldir
        pop bc
        ld hl,SBUF
.sk:    ld a,(hl)
        call ISSEP
        jr nc,.w
        inc hl
        djnz .sk
        jr .done
.w:     ld de,tmp
        ld c,0
.wl:    ld a,(hl)
        call ISSEP
        jr c,.cmp
        ld a,c
        cp 8
        jr nc,.done
        ld a,(hl)
        cp 'a'
        jr c,.up
        cp '{'
        jr nc,.up
        sub $20
.up:    ld (de),a
        inc hl
        inc de
        inc c
        djnz .wl
.cmp:   ld hl,tmp
        ld de,S_CLASSIC
        call CMP8
        jr z,.done
        ld c,0
.f:     ld a,c
        call SETPTR
        ld de,tmp
        call CMP8
        jr nz,.nf
        ld e,c
        ld d,0
        ld hl,REFS
        add hl,de
        ld a,(hl)
        or a
        jr nz,.done
        ld a,c
        inc a
        ld (defidx),a
        jr .done
.nf:    inc c
        ld a,(ncnt)
        cp c
        jr nz,.f
.done:  ld a,(defidx)
        ld (hl_i),a
        ret
CMP8:   ld b,8
.l:     ld a,(de)
        cp (hl)
        ret nz
        inc hl
        inc de
        djnz .l
        ret

; ---------------------------------------------------------------- text
; A = character, DE = cell address (pixel line 0): draws it, DE moves one cell right; HL, BC kept
PUTCH:  push hl
        push bc
        push de
        cp 'a'
        jr c,.u
        cp '{'
        jr nc,.u
        sub $20
.u:     sub $20
        jr c,.q
        cp $40
        jr c,.g
.q:     ld a,'?'-$20
.g:     ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,FONT
        add hl,bc
        ld b,8
.l:     ld a,(hl)
        ld (de),a
        inc hl
        inc d
        djnz .l
        pop de
        inc e
        pop bc
        pop hl
        ret
PRS:    ld a,(hl)
        or a
        ret z
        call PUTCH
        inc hl
        jr PRS
; A = row -> DE = address of its first pixel line at the left margin
ROWADDR:ld c,a
        and $18
        or $40
        ld d,a
        ld a,c
        and 7
        rrca
        rrca
        rrca
        or MARGIN
        ld e,a
        ret
PUTS:   push hl
        call ROWADDR
        pop hl
        jr PRS
CLRROW: call ROWADDR
        ld a,e
        and $E0
        ld e,a
        ex de,hl
        ld b,8
.l:     push bc
        push hl
        ld d,h
        ld e,l
        inc de
        ld (hl),0
        ld bc,31
        ldir
        pop hl
        inc h
        pop bc
        djnz .l
        ret
; A = row, B = attribute; the two edge cells stay plain, so a highlighted row is a bar with a margin
SETATTR:ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,$5800
        add hl,de
        ld a,b
        ld bc,31
        call FILL
        ld (hl),C_PLAIN
        ld a,l
        and $E0
        ld l,a
        ld (hl),C_PLAIN
        ret
; HL = zero-ended text, C = most characters: a longer one ends in ".."; trailing spaces are left out. B, C used
PRCUT:  push hl
        ld b,0
.len:   ld a,(hl)
        or a
        jr z,.fit
        inc hl
        inc b
        ld a,c
        cp b
        jr nc,.len
        pop hl
        ld b,c
        dec b
        dec b
        call .out
        ld a,'.'
        call PUTCH
        ld a,'.'
        jp PUTCH
.fit:   pop hl
.out:   ld a,b
        or a
        ret z
.trim:  push hl
        ld c,b
        ld b,0
        add hl,bc
        dec hl
        ld a,(hl)
        pop hl
        ld b,c
        cp ' '
        jr nz,.pr
        djnz .trim
        ret
.pr:    ld a,(hl)
        call PUTCH
        inc hl
        djnz .pr
        ret
; A = entry 0-9 -> HL = its name as listed
ENTLBL: ld hl,S_CLASSIC
        or a
        ret z
        dec a
        jp LBLPTR

; A = entry 0-9 -> A = its row in the list. E used
ENTROW: ld e,a
        ld a,(lstep)
        dec a
        ld a,e
        jr z,.one
        add a,a
.one:   add a,ROW_LIST
        ret

; ---------------------------------------------------------------- the menu
; 32 x 24: title, the sets 0-9, "PRESS A NUMBER" and one more line (msgrow): a problem, the countdown or LOADING
DRAWALL:ld hl,$4000
        xor a
        ld bc,$17FF
        call FILL
        ld hl,$5800
        ld a,C_PLAIN
        ld bc,$02FF
        call FILL
        ld a,ROW_TITLE
        ld hl,S_TITLE
        call PUTS
        ld a,ROW_TITLE
        ld b,C_BLUE
        call SETATTR
        ld a,(ncnt)             ; six rows or fewer: a blank line between the sets
        cp 6
        ld a,1
        jr nc,.st1
        inc a
.st1:   ld (lstep),a
        ld c,0
.sl:    ld a,c
        call ENTROW
        push bc
        call ROWADDR
        pop bc
        ld a,c
        add a,'0'
        call PUTCH
        inc e
        inc e
        push bc
        ld a,c
        call ENTLBL
        ld c,26
        call PRCUT
        pop bc
        ld a,(hl_i)
        cp c
        ld b,C_CHOSEN
        jr z,.sa
        ld a,c
        or a
        ld b,C_PLAIN
        jr z,.sa
        ld e,c
        ld d,0
        ld hl,REFS-1
        add hl,de
        ld a,(hl)
        or a
        jr z,.sa
        ld b,C_RED
.sa:    ld a,c
        call ENTROW
        push bc
        call SETATTR
        pop bc
        inc c
        ld a,(ncnt)
        cp c
        jr nc,.sl
        call ENTROW             ; "PRESS A NUMBER": one blank row under a close list, two under a spaced one, so it stands apart
        ld hl,lstep
        add a,(hl)
        inc a
        push af
        ld hl,S_PRESS
        call PUTS
        pop af
        ld hl,lstep             ; the same gap again before the one line under it
        add a,(hl)
        inc a
        ld (msgrow),a
        ld a,(stat)             ; a problem, if there is one: the card's, or why the highlighted set cannot start
        or a
        jr z,.set
        ld hl,S_NOCARD
        cp 1
        jr z,SAYRED
        ld hl,S_UNREAD
        cp 5
        jr c,SAYRED
        ld hl,S_NOSETS
        jr SAYRED
.set:   ld a,(hl_i)
        or a
        ret z
        ld e,a
        ld d,0
        ld hl,REFS-1
        add hl,de
        ld a,(hl)
        or a
        ret z
        ld a,e
        dec a
        ld (cidx),a
        call ANALYZE
        ld a,(rsn)
        or a
        ret z
        ld hl,LBUF              ; 6: a part this machine lacks (BNEEDS has built the words)
        cp 6
        jr z,SAYRED
        ld hl,S_NOROMS
        cp 1
        jr z,SAYRED
        ld hl,S_HOMESZ
        cp 2
        jr z,SAYRED
        ld hl,S_EXSZ
        cp 3
        jr z,SAYRED
        ld hl,S_BANKSSZ
        cp 4
        jr z,SAYRED
        ld hl,S_BIG
SAYRED: ld a,(msgrow)
        call PUTS
        ld a,(msgrow)
        ld b,C_RED
        jp SETATTR

; poll the keys: A = digit 0-9, 10 for ENTER, $FF for none; (csh) = CAPS SHIFT down
GETKEY: ld bc,$FEFE
        in a,(c)
        cpl
        and 1
        ld (csh),a
        ld bc,$F7FE
        in a,(c)
        cpl
        and $1F
        ld hl,KT1
        call .f
        ret c
        ld bc,$EFFE
        in a,(c)
        cpl
        and $1F
        ld hl,KT2
        call .f
        ret c
        ld bc,$BFFE
        in a,(c)
        cpl
        and 1
        ld a,$FF
        ret z
        ld a,10
        ret
.f:     ld b,5
.l:     rra
        jr c,.h
        inc hl
        djnz .l
        or a
        ld a,$FF
        ret
.h:     ld a,(hl)
        scf
        ret

STOPCD: ld a,(cdon)
        or a
        ret z
        xor a
        ld (cdon),a
        ld a,(msgrow)
        jp CLRROW
DRAWCD: ld a,(msgrow)
        call CLRROW
        ld a,(msgrow)
        ld b,C_BLUE
        call SETATTR
        ld a,(msgrow)
        call ROWADDR
        ld a,(defidx)
        call ENTLBL
        ld c,17
        call PRCUT
        ld hl,S_IN
        call PRS
        ld a,(cdn)
        add a,'0'
        jp PUTCH

MENU:   ld sp,$8000
        call DRAWALL
        ld hl,0
        ld (frames),hl
        ld a,$FF
        ld (pdown),a
        ld a,1
        ld (armed),a
        ld a,(masked)
        xor 1
        ld (cdon),a
        ld a,$FF
        ld (cdn),a
.loop:  call WAITF
        ld a,(cdon)
        or a
        jr z,.keys
        ld hl,(frames)          ; 360 frames, 6 s (F-191)
        ld de,360
        or a
        sbc hl,de
        jp nc,STARTDEF
        ld hl,(frames)          ; digit 6..1: one less for each whole 60 frames gone (16-bit: the count passes 255)
        ld de,60
        ld b,6
.d:     or a
        sbc hl,de
        jr c,.n
        dec b
        jr .d
.n:     ld a,b
        ld hl,cdn
        cp (hl)
        jr z,.keys
        ld (cdn),a
        call DRAWCD
.keys:  call GETKEY
        ld c,a
        ld a,(pdown)
        ld b,a
        ld a,c
        ld (pdown),a
        cp $FF
        ld a,(csh)
        jr nz,.any
        or a
        jr z,.noany
.any:   push bc
        call STOPCD
        pop bc
.noany: ld a,c
        cp $FF
        jr nz,.dn
        ld a,1
        ld (armed),a
        jr .loop
.dn:    ld a,b
        cp $FF
        jr nz,.loop
        ld a,(armed)
        or a
        jr z,.loop
        ld a,c
        cp 10
        jr z,.enter
        ld a,(csh)
        or a
        jr nz,.cs
        ld a,c
        or a
        jp z,CLASSIC
        ld hl,ncnt
        cp (hl)
        jr z,.ok
        jr nc,.loop
.ok:    ld e,a
        ld d,0
        ld hl,REFS-1
        add hl,de
        ld a,(hl)
        or a
        jr nz,.sel
        ld a,e
        jp STARTSET
.sel:   ld a,e
        jr .mv
.enter: ld a,(hl_i)
        or a
        jp z,CLASSIC
        ld e,a
        ld d,0
        ld hl,REFS-1
        add hl,de
        ld a,(hl)
        or a
        jp nz,.loop
        ld a,e
        jp STARTSET
.cs:    ld a,c
        cp 6
        jr z,.down
        cp 7
        jp nz,.loop
        ld a,(hl_i)
        or a
        jp z,.loop
        dec a
        jr .mv
.down:  ld a,(hl_i)
        ld hl,ncnt
        cp (hl)
        jp nc,.loop
        inc a
.mv:    ld (hl_i),a
        xor a
        ld (armed),a
        call DRAWALL
        jp .loop

STARTDEF:
        ld a,(defidx)
        or a
        jp nz,STARTSET
; ---------------------------------------------------------------- hand over
CLASSIC:xor a
        ld (hvmap),a
        ld (hvbanks),a
        ld hl,S_CLASSIC
        ld de,hvname
        ld bc,8
        ldir
HANDOVER:
        ld a,(hvmap)
        out ($C7),a
        ld a,(hvbanks)
        out ($C9),a
        ld hl,hvname
        ld b,8
.n:     ld a,(hl)
        out ($CB),a
        inc hl
        djnz .n
        di
        ld hl,$4000
        ld de,$4001
        ld bc,$3FFF
        ld (hl),0
        ldir
        ld bc,0
        ld de,0
        ld hl,0
        ld ix,0
        ld iy,0
        exx
        ld bc,0
        ld de,0
        ld hl,0
        ld a,$A5
        out ($C5),a
        jr $

; A = index 1-9: load and start the set
STARTSET:
        dec a
        ld (cidx),a
        call ANALYZE
        call MSGCLR
        ld hl,S_LOADING
        call PRS
        ld a,(cidx)
        call LBLPTR
        ld c,22
        call PRCUT
        ld a,(cidx)
        call SETPTR
        ld de,hvname
        ld bc,8
        ldir
        ld a,1
        ld (ldg),a
        ld a,$C0
        out ($C5),a
        ld c,0
.f:     ld a,(pres)
        ld b,c
        inc b
.sh:    rra
        djnz .sh
        jr nc,.nx
        push bc
        ld a,c
        ld b,a
        add a,a
        add a,b
        ld e,a
        ld d,0
        ld hl,ADDRS
        add hl,de
        ld b,3
.w:     ld a,(hl)
        out ($CD),a
        inc hl
        djnz .w
        pop bc
        push bc
        ld a,c
        add a,a
        add a,a
        add a,a
        ld e,a
        ld d,0
        ld hl,cur
        add hl,de
        call STREAM
        pop bc
.nx:    inc c
        ld a,c
        cp 3
        jr nz,.f
        ld a,(pres)
        and 3
        ld (hvmap),a
        xor a
        ld (hvbanks),a
        call GETBANKS
        ld (hvbanks),a
        call SPEEDRD
        jp HANDOVER

; F10 (F-101): SPEED.TXT in the set's folder: its first character 1, 2, 4 or 8 sets the ceiling (OUT ($C5),$B0+s, s = 0-3); missing or anything else leaves it. The setting stays at 1x until the hand-over.
SPEEDRD:ld a,(cidx)
        call SETPTR
        ld de,8
        add hl,de
        call DIROPEN
.l:     call DIRN
        ret c
        call ISDIR
        jr nz,.l
        ld de,PAT_SPEED
        call NCMP
        jr nz,.l
        ld de,tmp
        call ENTCP
        ld hl,tmp
        ld c,1
        call RDFIRST
        ret z
        ld a,(SBUF)
        ld b,0
        cp '1'
        jr z,.go
        inc b
        cp '2'
        jr z,.go
        inc b
        cp '4'
        jr z,.go
        inc b
        cp '8'
        ret nz
.go:    ld a,$B0
        add a,b
        out ($C5),a
        ret

; stream the file of the slot HL (cluster, size) to the bank-2 data port, whole sectors
STREAM: ld de,cl
        call LD32
        inc hl                  ; size bytes 1 and 2 give the sector count: size / 512
        ld a,(hl)
        inc hl
        ld b,(hl)
        srl b
        rra
        ld l,a
        ld h,b
        ld (scnt),hl
        call RDOPEN
.l:     ld a,(eoc)
        or a
        jp nz,E3
        ld a,1
        ld (rmode),a
        call RDNEXT
        ld hl,(scnt)
        dec hl
        ld (scnt),hl
        ld a,h
        or l
        jr nz,.l
        xor a
        ld (rmode),a
        ret

; the message line emptied, plain colours; DE = its first cell
MSGCLR: ld a,(msgrow)
        call CLRROW
        ld a,(msgrow)
        ld b,C_PLAIN
        call SETATTR
        ld a,(msgrow)
        jp ROWADDR

LOADERR:xor a
        ld (ldg),a
        ld (rmode),a
        ld a,1
        ld (masked),a
        call MSGCLR
        ld hl,S_RDERR
        call SAYRED
.w:     call WAITF
        call GETKEY
        cp $FF
        jr z,.w
.r:     call WAITF
        call GETKEY
        cp $FF
        jr nz,.r
        jp MENU

; ---------------------------------------------------------------- data
CMD0:   db $40,0,0,0,0,$95
CMD8:   db $48,0,0,1,$AA,$87
CMD55:  db $77,0,0,0,0,$65
ACMD41V2: db $69,$40,0,0,0,$77
ACMD41V1: db $69,0,0,0,0,$E5
CMD58:  db $7A,0,0,0,0,$FD
CMD16:  db $50,0,0,2,0,$15
two:    db 2,0,0,0
SZHOME: db 0,$40,0,0
SZEX:   db 0,$20,0,0
ADDRS:  db 0,0,0, 0,$40,0, 1,0,0
KT1:    db 1,2,3,4,5
KT2:    db 0,9,8,7,6
PATS:   db "HOME    ROM"
        db "EXROM   ROM"
        db "BANKS   BIN"
        db "NAME    TXT"
        db "NEEDS   TXT"
PAT_ROMS: db "ROMS       "
PAT_DEF:  db "DEFAULT TXT"
PAT_SPEED:db "SPEED   TXT"
WORDS:  db "MEMORY",0
        dw $0001
        db "512K",0
        dw $0001
        db "SCLD2",0
        dw $0002
        db "AY2",0
        dw $0004
        db "KEYS2",0
        dw $0008
        db "DMA",0
        dw $0010
        db "PI",0
        dw $0020
        db "COMMANDS",0
        dw $0040
        db "STORAGE",0
        dw $0080
        db "NETWORK",0
        dw $0100
        db "SPEED",0
        dw $0200
        db 0
S_TITLE:  dz "TS2068"
S_PRESS:  dz "PRESS A NUMBER"
S_NEEDS:  dz "THIS MACHINE LACKS "
S_IN:     dz " STARTS IN "
S_LOADING:dz "LOADING "
S_RDERR:  dz "CARD READ ERROR. PRESS A KEY"
S_CLASSIC:dz "CLASSIC "           ; 8 bytes of name for the hand-over, then the zero the list needs
S_NOCARD: dz "NO CARD"
S_UNREAD: dz "THE CARD CANNOT BE READ"
S_NOSETS: dz "NO ROM SETS ON THE CARD"
S_NOROMS: dz "NO ROM FILES IN ITS FOLDER"
S_HOMESZ: dz "HOME.ROM IS THE WRONG SIZE"
S_EXSZ:   dz "EXROM.ROM IS THE WRONG SIZE"
S_BANKSSZ:dz "BANKS.BIN IS THE WRONG SIZE"
S_BIG:    dz "BANKS.BIN IS TOO BIG"
        include "font.inc"
BOOT_END:
