; Ours (F7 part 2), MIT. The boot program of F7_BRIEF.md 2.5 and 4: runs on the machine's own T80 from the 12K boot ROM (6 block RAMs) while the boot latch is open.
; Plain documented Z80, IM 1, no IX/IY-prefixed INC/DEC of BC or DE. sjasmplus. Built by fpga/build/boot.mjs (which writes font.inc from fpga/gen.mjs).
; RS: the stock ROM is a set on the card, ROMS/CLASSIC (row 0 of the menu); a set without HOME.ROM or EXROM.ROM takes that file from there. FIT1 bit 7 (read from $C9) says the build has the ROM in block
; RAM (--rom bram): row 0 is then that built-in Classic, as before. The program is at most 12K ($0000-$2FFF of HOME in boot mode). It pages the loaded EXROM into chunk 1 ($2000-$3FFF) to check stock's bytes at the tape door's places: the code and data used then lie below $2000 (ASSERT).
; Ports (odd, boot mode only, 2.2): C1 SPI data, C3 SPI control {CS, FAST} / status, C5 command (A5 hand-over, C0 clear counter) / FIT0 (parts fitted 1), C7 ROM map / menu_asked,
; C9 banks / FIT1 (parts fitted 2), CB name, CD bank-2 address, CF bank-2 data.
; RAM: display RAM only ($4000-$7FFF). SBUF/FBUF sector buffers, then variables.

MARGIN  equ 2               ; the menu: left margin, rows and colours
ROW_TITLE equ 1
ROW_LIST equ 3
MLIST   equ 4               ; the menu's list starts here
MSGROW  equ 16              ; the menu's one message: the countdown, LOADING or a problem; what is loaded is two rows down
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
msgrow  equ VARS+122        ; MSGROW, once the menu is drawn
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
stl     equ VARS+760        ; $10 once ROMS/STORAGE.BIN is in its place (bit 4 of the hand-over's $C7)
stsz    equ VARS+761        ; 2
stsum   equ VARS+763        ; 2
ccl     equ VARS+768         ; 4: the cluster of ROMS/CLASSIC
hasc    equ VARS+772         ; 1: that folder is there
clok    equ VARS+773         ; 1: its HOME.ROM and EXROM.ROM are there, the right sizes
clh     equ VARS+774         ; 8 (cluster, size): Classic's HOME
clx     equ VARS+782         ; 8: Classic's EXROM
builtin equ VARS+790         ; $80: the block RAM ROM is there (FIT1 bit 7)
quiet   equ VARS+791         ; 1: a silent retry of the card (no redraw unless it changes)
oldst   equ VARS+792         ; stat before the retry
htap    equ VARS+793         ; 1: the card has TAPES/*.TAP
tpage   equ VARS+794         ; the tape list's page
tcnt    equ VARS+795         ; rows on the page
tmore   equ VARS+796         ; 1: more files follow
tlong   equ VARS+797         ; 1: the file picked was over 1 MB
tskip   equ VARS+798         ; 2
tcl     equ VARS+800         ; 4: the cluster of TAPES
TENT    equ VARS+816         ; 9 x 16: name 8, cluster 4, size 4 (the page of the list, tapes or cartridges)
hcart   equ VARS+960         ; 1: the card has CARTS/*.DCK
crcl    equ VARS+962         ; 4: the cluster of CARTS
lcl     equ VARS+966         ; 4: the cluster of the folder the list page shows
lext    equ VARS+970         ; 2: the extension it lists
lkind   equ VARS+974         ; 1: the list page shows cartridges
crem    equ VARS+984         ; 4: bytes of the .DCK file not yet read
cptr    equ VARS+988         ; 2: the next of them in SBUF
chdr    equ VARS+990         ; 9: a block's head
cpass   equ VARS+999         ; 0: the check, 1: the load
cent    equ VARS+1000        ; 8 (cluster, size) of the file picked
cldg    equ VARS+1008        ; 1: pages are being loaded: a read error takes them all out
cblk    equ VARS+1009        ; 1: the file has a block
chome   equ VARS+1010        ; 1: it has HOME pages
cslot   equ VARS+1011        ; {EXROM, chunk} of the block's first page; $80: a HOME block
cdf     equ VARS+1012        ; CDATA: to the port, or passed over
f16     equ VARS+755
rootn   equ VARS+756
isroot  equ VARS+757
lim     equ VARS+758
ipos    equ VARS+748
cidx    equ VARS+749
ldg     equ VARS+750
neton   equ VARS+1024       ; the helper's HELLO: $FF not answered, else its switch (1 on)
nett    equ VARS+1025       ; frames, for asking again
nbuf    equ VARS+1026       ; 11: the last bytes from the helper
waitw   equ VARS+1040       ; the seconds before the set starts by itself
nostart equ VARS+1041       ; 1: none starts by itself
choice  equ VARS+1042       ; the Setup page's: 0-9, $FF none
dirty   equ VARS+1043       ; a save was tried
smsg    equ VARS+1044       ; 2: its message
svg     equ VARS+1046       ; 1: saving, a card failure goes back to it
svsp    equ VARS+1047       ; 2
limit   equ VARS+1049       ; 2: waitw in frames
fatsz   equ VARS+1052       ; 4
nfats   equ VARS+1056
fsinfo  equ VARS+1058       ; 2
slot    equ VARS+1060       ; 2: the directory entry in SBUF
dsec    equ VARS+1062       ; 4: its sector
tsec    equ VARS+1066       ; 4
isnew   equ VARS+1070
scl     equ VARS+1072       ; 4: the file's cluster
tlen    equ VARS+1076       ; 2
fsn     equ VARS+1078       ; 4: the FAT sector looked at
nfat    equ VARS+1082
ent     equ VARS+1084       ; 2
eptr    equ VARS+1086       ; 2
wbuf    equ VARS+1088       ; 2
rbuf    equ VARS+1090       ; 2
wr_r1   equ VARS+1092       ; shared with store/card.inc
wr_resp equ VARS+1093
crc_bad equ VARS+1094
sel     equ VARS+1095       ; the Setup page's row: 0 or 1
ochoice equ VARS+1096       ; its choices as it opened
owait   equ VARS+1097
saved   equ VARS+1098       ; 1: the menu says "Saved", once
full    equ VARS+1099       ; 1: no free cluster was found
rdst    equ VARS+1100       ; 2: RDTWICE
rtry    equ VARS+1102
vtmp    equ VARS+1104       ; 4
aleft   equ VARS+1108       ; 2
XBUF    equ $6600           ; 512: the second read of a sector during a save
SCANMAX equ 512             ; FAT sectors searched for a free cluster from the card's hint (a full card says so sooner)
        DEFINE SD_CRC_SAVE      ; shared/spi.inc: CRC7 on the commands while svg is set
        DEFINE RD_TWICE         ; shared/sector.inc: sectors read twice while svg is set
        DEFINE FONT5        ; text.inc: 5 bytes a glyph (columns), made by fpga/build/boot.mjs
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
        in a,($C9)
        and $80
        ld (builtin),a
        ld a,$FF
        ld (neton),a
        ei
SCAN:   ld a,6
        ld (waitw),a
        ld a,1
        ld (mnt),a
        xor a
        ld (htap),a
        ld (hcart),a
        ld (nostart),a
        ld (svg),a
        call SDINIT
        call MOUNT
        xor a
        ld (stat),a
        call TAPEDIR
        call FINDSETS
        call CLFILES
        call BUILD
AFTER:  xor a
        ld (mnt),a
        ld a,(quiet)
        or a
        jr z,.n
        xor a
        ld (quiet),a
        ld a,(clok)             ; a retry that found nothing new: no redraw
        or a
        jr nz,.n
        ld a,(stat)
        ld hl,oldst
        cp (hl)
        jp z,MENU.again
.n:     ld a,(masked)
        or a
        jp nz,MENU
        ld a,(stat)
        or a
        jp nz,CLASSIC
        jp MENU

; failures funnel here: A = stat code
FAIL:   ld b,a
        ld a,(svg)
        or a
        ld a,b
        jp nz,SVFAIL
        ld sp,$8000
        ld a,(ldg)
        or a
        jp nz,LOADERR
        ld a,b
        ld (stat),a
        xor a                   ; a start or mount that failed shows the Classic row only (4.5 step 3), whatever sets were found before
        ld (ncnt),a
        ld (hl_i),a
        ld (clok),a
        ld (defidx),a
        ld a,b                  ; a card that does not start or read has no tapes (one with no ROMS folder keeps them)
        cp 5
        jp nc,AFTER
        xor a
        ld (htap),a
        ld (hcart),a
        jp AFTER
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

        include "shared/spi.inc"
        include "shared/sector.inc"
        include "shared/math32.inc"
        include "shared/mount.inc"
        include "shared/chain.inc"
        include "shared/dir.inc"
; ---------------------------------------------------------------- the sets
FINDSETS:
        call ROOTOPEN
        jr ROOTR
; the root directory, ready for DIRN
ROOTOPEN:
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
        jp DIRT
.o32:   jp DIROPEN
ROOTR:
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
        ld (hasc),a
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
        ld de,S_CLASSIC         ; ROMS/CLASSIC is row 0, not one of the sets
        call CMP8K
        jr nz,.ins
        push hl
        ld de,ccl
        call ENTCP
        ld a,1
        ld (hasc),a
        pop hl
        jr .s
.ins:   call INS
        jr .s
.ne:    pop hl
        jr .s
; CMP8 that keeps HL: Z if the 8 bytes at HL are those at DE
CMP8K:  push hl
        push de
        call CMP8
        pop de
        pop hl
        ret
; ROMS/CLASSIC's HOME.ROM and EXROM.ROM: clh, clx and clok = 1 when both are there and the right sizes
CLFILES:xor a
        ld (clok),a
        ld a,(hasc)
        or a
        ret z
        ld hl,ccl
        call DIROPEN
        xor a
        ld (cidx),a             ; bit 0 HOME found, bit 1 EXROM found
.l:     call DIRN
        jr c,.done
        call ISDIR
        jr nz,.l
        ld de,PATS
        call NCMP
        jr nz,.e
        ld de,clh
        call ENTCP
        ld a,(cidx)
        or 1
        ld (cidx),a
        jr .l
.e:     ld de,PATS+11
        call NCMP
        jr nz,.l
        ld de,clx
        call ENTCP
        ld a,(cidx)
        or 2
        ld (cidx),a
        jr .l
.done:  ld a,(cidx)
        cp 3
        ret nz
        ld hl,clh+4
        ld de,SZHOME
        call CMP4
        ret nz
        ld hl,clx+4
        ld de,SZEX
        call CMP4
        ret nz
        ld a,1
        ld (clok),a
        ret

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
        jp z,.rs
        ld a,(builtin)          ; RS: no block RAM ROM: a set without HOME.ROM or EXROM.ROM takes it from ROMS/CLASSIC
        or a
        jr nz,.fb2
        ld a,(pres)
        and 1
        jr nz,.fb1
        ld a,(clok)
        or a
        ld b,7
        jp z,.rs
        ld hl,clh
        ld de,cur
        ld bc,8
        ldir
        ld hl,pres
        set 0,(hl)
.fb1:   ld a,(pres)
        and 2
        jr nz,.fb2
        ld a,(clok)
        or a
        ld b,7
        jp z,.rs
        ld hl,clx
        ld de,cur+8
        ld bc,8
        ldir
        ld hl,pres
        set 1,(hl)
.fb2:   ld a,(pres)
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
        ld a,(cur+20)           ; BANKS size: a whole number of 8192-byte banks, at least one, at most 228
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
        call GETBANKS           ; 229 to 255 banks: refused (they would lie over the cartridge's pages or the storage program; above 248 the load would wrap onto HOME)
        cp 229                  ; 228 at most: pages 236-251 of bank 2 are the cartridge's, 252-255 the storage program's (F-223)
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
        jr nz,.go
        ld a,(builtin)
        or a
        jp nz,E6
        ld a,(clok)
        or a
        jp z,E6
        jr .def
.go:    xor a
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
.def:   xor a
        ld (defidx),a
        ld hl,def
        ld c,32
        call RDFIRST
        jp z,.done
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
        jp .done
.w:     ld c,0
        push bc
        push hl
        call .secs              ; line 2: the wait
        pop hl
        pop bc
        ld de,tmp
.wl:    ld a,(hl)
        call ISSEP
        jr c,.cmp
        ld a,c
        cp 8
        jp nc,.done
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
        jr c,.nn
        jr nz,.f
.nn:    ld hl,tmp
        ld de,S_NONEW
        call CMP8
        jr nz,.done
        ld a,1
        ld (nostart),a
        jr .done
; HL, B = the text from its first word: the word is passed, then a number of 3, 10 or 30 is taken (anything else: 6 stays)
.secs:  ld a,(hl)
        call ISSEP
        jr c,.gap
        inc hl
        djnz .secs
        ret
.gap:   ld a,(hl)
        call ISSEP
        jr nc,.num
        inc hl
        djnz .gap
        ret
.num:   ld c,0
.dg:    ld a,(hl)
        sub '0'
        cp 10
        jr nc,.end
        ld d,a
        ld a,c
        cp 10
        ret nc                  ; three digits: not one of ours
        add a,a
        ld c,a
        add a,a
        add a,a
        add a,c
        add a,d
        ld c,a
        inc hl
        djnz .dg
.end:   ld a,c
        ld hl,WAITS
        ld b,4
.m:     cp (hl)
        jr z,.ok
        inc hl
        djnz .m
        ret
.ok:    ld (waitw),a
        ret
.done:  ld a,(defidx)
        ld (hl_i),a
        ret
; Z set when row 0 cannot be started (card build, no usable ROMS/CLASSIC)
NOCLASS:ld a,(builtin)
        or a
        jr z,.c
        or a                    ; NZ
        ret
.c:     ld a,(clok)
        or a
        ret
CMP8:   ld b,8
.l:     ld a,(de)
        cp (hl)
        ret nz
        inc hl
        inc de
        djnz .l
        ret

        include "shared/text.inc"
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
ENTLBL: ld hl,S_CLASSLB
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
.one:   add a,MLIST
        ret

; ---------------------------------------------------------------- tapes (RS 9.5)
; TAPES and CARTS on the card: their clusters, htap = 1 if the first holds a .TAP, hcart = 1 if the second holds a .DCK
TAPEDIR:call ROOTOPEN           ; one walk of the root for both: a card without them boots as fast as before
.r:     call DIRN
        jr c,.look
        ld de,PAT_TAPES
        call NCMP
        jr nz,.c
        call ISDIR
        jr z,.r
        ld de,tcl
        call ENTCP
        ld a,1
        ld (htap),a
        jr .r
.c:     ld de,PAT_CARTS
        call NCMP
        jr nz,.r
        call ISDIR
        jr z,.r
        ld de,crcl
        call ENTCP
        ld a,1
        ld (hcart),a
        jr .r
.look:  ld a,(htap)
        or a
        jr z,.t
        ld hl,PAT_TAP
        ld (lext),hl
        ld hl,tcl
        call HASFILE
        ld (htap),a
.t:     ld a,(hcart)
        or a
        ret z
        ld hl,PAT_DCK
        ld (lext),hl
        ld hl,crcl
        call HASFILE
        ld (hcart),a
        ret
; HL = the folder's cluster, lext set: A = 1 if it holds a file with that extension
HASFILE:call DIROPEN
.f:     call DIRN
        jr c,.none
        call ISTAP
        jr nz,.f
        ld a,1
        ret
.none:  xor a
        ret
; Z if the entry HL is a file with the extension (lext) that is not hidden. HL kept
ISTAP:  call ISDIR
        jr nz,.no
        push hl
        ld de,8
        add hl,de
        ld de,(lext)
        ld b,3
.l:     ld a,(de)
        cp (hl)
        jr nz,.x
        inc de
        inc hl
        djnz .l
        ld a,(hl)               ; the attribute byte
        and 2
.x:     pop hl
        ret
.no:    or 1
        ret
; A = entry 0-8 -> DE = TENT + 16 * A. HL kept
TPTR:   push hl
        add a,a
        add a,a
        add a,a
        add a,a
        ld l,a
        ld h,0
        ld de,TENT
        add hl,de
        ex de,hl
        pop hl
        ret
; page tpage of the list: files 9 * tpage and on -> TENT, tcnt, tmore
TLIST:  xor a
        ld (tcnt),a
        ld (tmore),a
        ld a,(tpage)
        ld l,a
        ld h,0
        ld e,a
        ld d,h
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,de
        ld (tskip),hl
        ld hl,lcl
        call DIROPEN
.l:     call DIRN
        ret c
        call ISTAP
        jr nz,.l
        ld de,(tskip)
        ld a,d
        or e
        jr z,.take
        dec de
        ld (tskip),de
        jr .l
.take:  ld a,(tcnt)
        cp 9
        jr nc,.more
        call TPTR
        push hl
        ld bc,8
        ldir
        pop hl
        call ENTCP              ; cluster, size
        ld hl,tcnt
        inc (hl)
        jr .l
.more:  ld a,1
        ld (tmore),a
        ret

CLS:    ld hl,$4000
        xor a
        ld bc,$17FF
        call FILL
        ld hl,$5800
        ld a,C_PLAIN
        ld bc,$02FF
        jp FILL
TDRAW:  call CLS
        ld a,(lkind)
        or a
        ld hl,S_TAPES
        jr z,.ti
        in a,($C7)
        and 4
        ld a,18
        ld hl,S_CNONE
        call nz,PUTS
        ld hl,S_CARTS
.ti:    ld a,ROW_TITLE
        call PUTS
        ld a,ROW_TITLE
        ld b,C_BLUE
        call SETATTR
        ld c,0
.l:     ld a,(tcnt)
        cp c
        jr z,.foot
        ld a,c
        add a,ROW_LIST
        push bc
        call ROWADDR
        pop bc
        ld a,c
        add a,'1'
        call PUTCH
        inc e
        inc e
        push bc
        ld a,c
        push de
        call TPTR
        ex de,hl
        pop de
        ld b,8
.n:     ld a,(hl)
        call PUTCH
        inc hl
        djnz .n
        pop bc
        inc c
        jr .l
.foot:  ld a,14
        ld hl,S_TPRESS
        call PUTS
        ld a,(tpage)
        ld b,a
        ld a,(tmore)
        or b
        ret z
        ld a,16
        ld hl,S_TMORE
        jp PUTS

; row MSGROW + 2: why a file was refused, else what is loaded (a tape and a cartridge take each other out)
TAPELINE:
        ld a,(tlong)
        or a
        jr z,.n
        ld hl,MSGS
        call PICK
        ld a,MSGROW+2
        call PUTS
        ld a,MSGROW+2
        ld b,C_RED
        jp SETATTR
.n:     in a,($C7)
        ld c,a
        bit 2,c
        ld hl,S_CARTC
        ld de,S_CARTIN
        ld a,MSGROW+2
        jr nz,.name
        bit 1,c
        ret z
        ld hl,S_TAPEC
        ld de,S_TAPEIN
.name:  push de
        push hl
        call ROWADDR
        pop hl
        call PRS
        ld b,8                  ; the name the controller keeps (it survives a visit to the menu), without its spaces
.nm:    in a,($CB)
        cp ' '
        call nz,PUTCH
        ld a,$62                ; the next byte comes round
        out ($C5),a
        djnz .nm
        pop hl
        jp PRS
; A = 1 and up, HL = a table of words -> HL = word A
PICK:   add a,a
        ld e,a
        ld d,0
        add hl,de
        dec hl
        ld d,(hl)
        dec hl
        ld l,(hl)
        ld h,d
        ret

; wait until no key is down
KEYUP:  call WAITF
        call GETKEY
        cp $FF
        jr nz,KEYUP
        ret

; the pages T and C: pick a tape or a cartridge, SPACE for more, 0 goes back; N on page C takes the cartridge out
CARTMENU:
        ld a,1
        jr LMENU
TAPEMENU:
        xor a
LMENU:  ld sp,$8000
        ld (lkind),a
        ld hl,tcl
        ld de,PAT_TAP
        or a
        jr z,.set0
        ld hl,crcl
        ld de,PAT_DCK
.set0:  ld (lext),de
        ld de,lcl
        ld bc,4
        ldir
        xor a
        ld (tpage),a
        ld (tlong),a
.page:  call TLIST
        call TDRAW
        call KEYUP
.k:     call WAITF
        call GETKEY
        cp 12
        jr z,.next
        cp 14
        jr z,.none
        cp 10
        jr nc,.k
        or a
        jr z,.back
        ld hl,tcnt
        cp (hl)
        jr z,.pick
        jr nc,.k
.pick:  ld b,a
        ld a,(lkind)
        or a
        ld a,b
        jr z,.tp
        call CLOAD              ; a cartridge runs only under Classic: a file taken starts it at once (a refused one, or no Classic: the menu)
        ld a,(tlong)
        or a
        jr nz,.back
        call NOCLASS
        jr z,.back
        call KEYUP
        ld a,1                  ; (a read error then goes back to a menu with no countdown)
        ld (masked),a
        call DRAWALL
        jp CLASSIC
.tp:    call TLOAD
.back:  call KEYUP
        ld a,1                  ; no countdown after a visit to this page
        ld (masked),a
        jp MENU
.none:  ld a,(lkind)
        or a
        jr z,.k
        in a,($C7)
        and 4
        jr z,.k
        call CEJECT
        jr .back
.next:  ld a,(tmore)
        or a
        jr z,.first
        ld a,(tpage)
        inc a
        jr .set
.first: xor a
.set:   ld (tpage),a
        jr .page

; LOADING on row 16 of a list page, over SPACE: MORE
LOAD16: ld a,16
        call CLRROW
        ld a,16
        ld hl,S_LOADING
        jp PUTS

; take the cartridge out: no page is there
CEJECT: ld a,$60
        out ($C5),a
        ret

; HL = a name of 8 bytes, to the name register (NAMEOUT); SETNAME: also kept as the loaded tape's or cartridge's (they exclude each other)
SETNAME:call NAMEOUT
        ld a,$61
        out ($C5),a
        ret
NAMEOUT:ld b,8
.l:     ld a,(hl)
        out ($CB),a
        inc hl
        djnz .l
        ret

; ---------------------------------------------------------------- cartridges (F-223)
; A = row 1-9 of the list: the .DCK file, checked whole first (a bad file leaves the cartridge there was), then its pages into bank 2 from page 236 and their flags. The tape comes out, row 0 is highlighted
CLOAD:  dec a
        call TPTR
        ld hl,8
        add hl,de
        push de
        ld de,cent
        ld bc,8
        ldir
        call LOAD16
        ld a,1
        ld (ldg),a
        xor a
        call CPASS
        or a
        jr nz,.bad
        call CEJECT
        ld a,1
        ld (cldg),a
        call CPASS
        or a
        jp nz,LOADERR           ; the file read differently the second time: none is left (cldg is 1)
        xor a
        ld (cldg),a
        ld (ldg),a
        ld (rmode),a
        ld (hl_i),a
        ld a,$80                ; the tape comes out: length 0
        out ($CD),a
        xor a
        out ($CD),a
        out ($CD),a
        ld a,$C2
        out ($C5),a
        pop hl
        jp SETNAME
.bad:   ld (tlong),a
        xor a
        ld (ldg),a
        pop hl
        ret

; A = 0 check, 1 load the file of (cent), as core/tsrun/dock.js reads it: blocks of a bank byte (0 DOCK, 254 EXROM, 255 HOME), eight page types (0 none, 1 RAM, 2 ROM, 3 RAM with data) and 8,192 bytes
; for each type 2 or 3. A = 0 all is well, 2 not a cartridge file, 3 it has HOME pages
CPASS:  ld (cpass),a
        ld hl,cent
        ld de,cl
        call LD32
        ld hl,(cent+4)
        ld (crem),hl
        ld hl,(cent+6)
        ld (crem+2),hl
        call RDOPEN
        ld hl,SBUF+512
        ld (cptr),hl
        xor a
        ld (cblk),a
        ld (chome),a
.blk:   ld hl,(crem)
        ld de,(crem+2)
        ld a,d
        or e
        jr nz,.head
        ld a,h
        or l
        jr z,.end
        ld bc,9
        sbc hl,bc               ; (CF is clear: or l)
        jr c,.bad
.head:  ld hl,chdr
        ld b,9
.h:     push hl
        push bc
        call CGETB
        pop bc
        pop hl
        ld (hl),a
        inc hl
        djnz .h
        ld a,(chdr)
        ld b,0
        or a
        jr z,.bank
        ld b,8
        cp 254
        jr z,.bank
        ld b,$80
        inc a
        jr nz,.bad
.bank:  ld a,b
        ld (cslot),a
        ld a,1
        ld (cblk),a
        ld hl,chdr+1
        ld b,8
.ty:    ld a,(hl)
        cp 4
        jr nc,.bad
        inc hl
        djnz .ty
        ld c,0                  ; the chunk
.pg:    ld e,c
        ld d,0
        ld hl,chdr+1
        add hl,de
        ld a,(hl)
        or a
        jr z,.nx
        ld b,a                  ; the type
        ld a,(cslot)
        rla
        jr nc,.page
        ld a,1
        ld (chome),a
.page:  push bc
        call CPAGE
        pop bc
        jr c,.bad
.nx:    inc c
        ld a,c
        cp 8
        jr nz,.pg
        jr .blk
.end:   ld a,(cblk)
        or a
        jr z,.bad
        ld a,(chome)
        or a
        ret z
        ld a,3
        ret
.bad:   ld a,2
        ret
; one page: B = its type (1-3), C = its chunk. CF set: the file ends before the page does
CPAGE:  ld a,b
        cp 1
        jr z,.size
        ld hl,(crem)
        ld de,(crem+2)
        ld a,d
        or e
        jr nz,.size
        ld a,h
        cp $20
        ret c
.size:  ld a,(cslot)
        rla
        jr c,.skip              ; a HOME page is only passed over
        ld a,(cpass)
        or a
        jr z,.skip
        ld a,(cslot)
        add a,c
        push af                 ; the slot
        add a,236               ; its page of bank 2: the address is page * 8192
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl               ; HL = the address / 256
        ld a,h
        out ($CD),a
        ld a,l
        out ($CD),a
        xor a
        out ($CD),a
        push bc
        ld a,b
        cp 1
        jr z,.zero
        ld a,1
        call CDATA
        jr .flag
.zero:  ld bc,8192
.z:     xor a
        out ($CF),a
        dec bc
        ld a,b
        or c
        jr nz,.z
.flag:  pop bc
        pop af
        ld d,a
        ld a,b
        and 1                   ; types 1 and 3 take writes
        add a,a
        add a,a
        add a,a
        add a,a
        or d
        or $40
        out ($C5),a
        or a
        ret
.skip:  ld a,b
        cp 1
        jr z,.ok
        push bc
        xor a
        call CDATA
        pop bc
.ok:    or a
        ret
; 8,192 bytes of the file: A = 1 to the bank-2 data port, 0 passed over
CDATA:  ld (cdf),a
        ld hl,8192
.l:     push hl
        call CFILL
        ld hl,SBUF+512          ; BC = what the sector still holds
        ld de,(cptr)
        or a
        sbc hl,de
        ld b,h
        ld c,l
        pop hl
        push hl
        sbc hl,bc               ; (CF is clear) less than what is wanted?
        pop hl
        jr nc,.n
        ld b,h
        ld c,l                  ; BC = min(left in the sector, wanted)
.n:     or a
        sbc hl,bc
        push hl                 ; still wanted after this piece
        push bc
        ld hl,(crem)
        sbc hl,bc               ; (CF is clear: what is wanted never passes 8,192)
        ld (crem),hl
        ld hl,(crem+2)
        ld bc,0
        sbc hl,bc
        ld (crem+2),hl
        pop de                  ; DE = the piece
        ld hl,(cptr)
        push hl
        add hl,de
        ld (cptr),hl
        pop hl
        ld a,(cdf)
        or a
        jr z,.next
        ld a,d                  ; 1 to 512 bytes: whole 256s, then the rest
        or a
        jr z,.rest
.w:     ld bc,$00CF
        otir
        dec d
        jr nz,.w
.rest:  ld a,e
        or a
        jr z,.next
        ld b,a
        ld c,$CF
        otir
.next:  pop hl
        ld a,h
        or l
        jr nz,.l
        ret
; the next sector into SBUF when the one there is used up. A chain that ends before the file does is a read error
CFILL:  ld hl,(cptr)
        ld a,h
        cp (SBUF+512)/256
        ret nz
        ld a,(eoc)
        or a
        jp nz,E3
        xor a
        ld (rmode),a
        ld hl,SBUF
        call RDNEXT
        ld hl,SBUF
        ld (cptr),hl
        ret
; A = the next byte of the file (the caller has checked that there is one)
CGETB:  call CFILL
        ld hl,(crem)
        ld a,h
        or l
        dec hl
        ld (crem),hl
        jr nz,.n
        ld hl,(crem+2)
        dec hl
        ld (crem+2),hl
.n:     ld hl,(cptr)
        ld a,(hl)
        inc hl
        ld (cptr),hl
        ret

; A = row 1-9: load that file into tape space. A file over 1,048,576 bytes is refused; the tape there was stays
TLOAD:  dec a
        call TPTR               ; DE = the entry
        ld hl,8
        add hl,de               ; cluster, size
        push hl
        push de
        ld de,tmp
        ld bc,8
        ldir
        ld hl,(tmp+4)
        ld de,(tmp+6)           ; DE:HL = the size
        ld a,d
        or a
        jr nz,.big
        ld a,e
        cp $10
        jr c,.ok
        jr nz,.big
        ld a,h
        or l
        jr nz,.big
.ok:    ld a,h
        or l
        or e
        jr nz,.load
        pop de                  ; an empty file: nothing
        pop hl
        ret
.big:   ld a,1
        ld (tlong),a
        pop de
        pop hl
        ret
.load:  call CEJECT             ; a tape takes the cartridge out, as in the lab
        xor a                   ; no tape while it loads: length 0
        call TSEL
        ld a,$C2
        out ($C5),a
        ld a,$80                ; tape space from 0
        out ($CD),a
        xor a
        out ($CD),a
        out ($CD),a
        ld hl,(tmp+4)           ; whole sectors: the size + 511
        ld bc,511
        add hl,bc
        ld (tmp+4),hl
        ld hl,(tmp+6)
        ld bc,0
        adc hl,bc
        ld (tmp+6),hl
        call LOAD16
        ld a,1
        ld (ldg),a
        ld hl,tmp
        call STREAM
        xor a
        ld (ldg),a
        pop de                  ; the entry
        pop hl                  ; its cluster and size
        push de
        ld bc,4
        add hl,bc
        ld a,(hl)
        ld c,a
        inc hl
        ld a,(hl)
        ld b,a
        inc hl
        ld a,(hl)
        out ($CD),a             ; the true length, high byte first
        ld a,b
        out ($CD),a
        ld a,c
        out ($CD),a
        ld a,$C2
        out ($C5),a
        pop hl
        jp SETNAME
; three zero bytes to the address port
TSEL:   out ($CD),a
        out ($CD),a
        out ($CD),a
        ret

; ---------------------------------------------------------------- the menu
; 32 x 24: title, the sets 0-9, "PRESS A NUMBER" and one more line (msgrow): a problem, the countdown or LOADING
DRAWALL:call DRAW0
        jp TAPELINE
DRAW0:  call CLS
        ld a,ROW_TITLE
        ld hl,S_TITLE
        call PUTS
        ld a,ROW_TITLE
        ld b,C_BLUE
        call SETATTR
        call STRIPES
        call FOOT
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
        ld b,C_PLAIN
.sa:    ld a,c
        call ENTROW
        push bc
        call SETATTR
        pop bc
        ld a,c                  ; a set that cannot start: its number in red
        or a
        jr z,.next
        ld e,c
        ld d,0
        ld hl,REFS-1
        add hl,de
        ld a,(hl)
        or a
        jr z,.next
        ld a,c
        call ENTROW
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,$5800+MARGIN
        add hl,de
        ld a,(hl)
        and $F8
        or C_RED & 7
        ld (hl),a
.next:  inc c
        ld a,(ncnt)
        cp c
        jr nc,.sl
        ld a,MSGROW
        ld (msgrow),a
        ld a,(stat)             ; a problem, if there is one: the card's own first
        or a
        jr z,.read
        cp 5
        jr nc,.read
        ld hl,S_NOCARD
        cp 1
        jp z,SAYRED
        ld hl,S_UNREAD
        jp SAYRED
.read:  ld a,(hl_i)             ; RS: row 0 needs ROMS/CLASSIC on the card
        or a
        jr nz,.st
        call NOCLASS
        jr nz,.st
        ld hl,S_PUTCARD
        jp SAYRED
.st:    ld a,(stat)
        or a
        jr z,.set
        ld hl,S_NOSETS
        jp SAYRED
.set:   ld a,(hl_i)             ; why the highlighted set cannot start
        or a
        jr z,SAYOK
        ld e,a
        ld d,0
        ld hl,REFS-1
        add hl,de
        ld a,(hl)
        or a
        jp z,SAYOK
        ld a,e
        dec a
        ld (cidx),a
        call ANALYZE
        ld a,(rsn)
        or a
        jp z,SAYOK
        ld hl,WHYS
        call PICK
SAYRED: ld a,(msgrow)
        call PUTS
        ld a,(msgrow)
        ld b,C_RED
        jp SETATTR
SAYOK:  ld a,(saved)
        or a
        ret z
        xor a                   ; once: the next redraw is without it
        ld (saved),a
        ld a,MSGROW
        ld hl,S_SAVED
        call PUTS
        ld a,MSGROW
        ld b,C_BLUE
        jp SETATTR

; ---------------------------------------------------------------- the two lines at the foot, the stripes, the helper
KEY1_AT  equ $50A2           ; row 21: the keys, at columns 2, 12 and 22
KEY2_AT  equ $50AC
KEY3_AT  equ $50B6
S1_AT    equ $50E2           ; row 23, a blank row under the keys
FOOT:   ld de,KEY1_AT
        ld hl,S_KSETUP
        call PRS
        ld a,(htap)             ; T only with tapes on the card
        or a
        ld de,KEY2_AT
        ld hl,S_KTAPE
        call nz,PRS
        in a,($C7)              ; C with cartridges on the card, or one to take out
        and 4
        ld hl,hcart
        or (hl)
        ld de,KEY3_AT
        ld hl,S_KCART
        call nz,PRS
        ld de,S1_AT
        ld hl,S_S1
        jp PRS

; two rows of slanted colour bars beside the title: each cell's lower right is the next colour (ink), the rest the one before (paper)
STRIPES:ld hl,$4017             ; row 0, from column 23
        ld bc,$5817
        call .row
        ld hl,$4036             ; row 1, from column 22: the edges go on
        ld bc,$5836
.row:   ld de,STRIPEA
.c:     ld a,(de)
        or a
        ret z
        ld (bc),a
        inc de
        inc c
        push hl
        xor a
.l:     scf
        rla
        ld (hl),a
        inc h
        cp $FF
        jr nz,.l
        pop hl
        inc l
        jr .c

; The helper board (fpga/NET_WIRE.md), by ts_net's two boot ports: $E3 the serial line, $E5 bit 0 a byte waits, bit 1 sending, the rest 0 ($FF: no such port, nothing is done).
; Never waited for: while the menu is up HELLO is asked about once a second until answered, and what has come is looked at each frame. A HELLO frees the helper's handles; none is open here.
NETPOLL:ld a,(neton)
        inc a
        jr nz,.rd
        ld hl,nett
        ld a,(hl)
        inc (hl)
        and 63
        jr nz,.rd
        ld hl,HELLOQ
        ld b,8
.w:     in a,($E5)
        ld c,a
        and $FC
        ret nz
        bit 1,c
        jr nz,.w
        ld a,(hl)
        out ($E3),a
        inc hl
        djnz .w
.rd:    ld b,16                 ; the most a frame: a noisy line cannot hold the menu
.n:     in a,($E5)
        ld c,a
        and $FC
        ret nz
        rr c
        ret nc
        push bc
        ld hl,nbuf+1
        ld de,nbuf
        ld bc,10
        ldir
        in a,($E3)
        ld (de),a
        call ANSWERQ
        pop bc
        djnz .n
        ret
; the last 11 bytes a good answer to HELLO (A5, number, 1, length 5 0, status 0, number, version 1, switch, links, check): neton = the switch
ANSWERQ:ld a,(nbuf)
        cp $A5
        ret nz
        ld hl,(nbuf+2)          ; HELLO, and 5 bytes of data
        ld de,$0501
        sbc hl,de               ; (CF is clear: the cp was equal)
        ret nz
        ld hl,nbuf+1
        ld b,10
        xor a
.s:     add a,(hl)
        inc hl
        djnz .s
        or a
        ret nz
        ld a,(nbuf+7)
        dec a
        ret nz
        ld a,(nbuf+8)
        ld (neton),a            ; (shown on the Setup page)
        ret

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
        ld bc,$FEFE             ; C
        in a,(c)
        bit 3,a
        ld a,13
        ret z
        ld bc,$7FFE             ; N
        in a,(c)
        bit 3,a
        ld a,14
        ret z
        ld bc,$FBFE             ; T
        in a,(c)
        bit 4,a
        ld a,11
        ret z
        ld bc,$FDFE             ; S
        in a,(c)
        bit 1,a
        ld a,15
        ret z
        ld bc,$7FFE             ; SPACE
        in a,(c)
        bit 0,a
        ld a,12
        ret z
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
DRAWCD: ld b,C_BLUE
        call MSGCLRB
        ld hl,S_IN              ; the highlighted row says what
        call PRS
        ld a,(cdn)
        jp PRNUM

; RS: row 0 highlighted with no ROMS/CLASSIC: every second the card is tried again (SCAN, quiet: the screen is redrawn only when something changes)
RETRYQ: ld a,(hl_i)
        or a
        ret nz
        call NOCLASS
        ret nz
        ld hl,(frames)
        ld de,60
        or a
        sbc hl,de
        ret c
        ld a,(stat)
        ld (oldst),a
        ld a,1
        ld (quiet),a
        ld sp,$8000
        jp SCAN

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
        ld a,(defidx)           ; no countdown to a Classic that is not there
        or a
        jr nz,.cd
        call NOCLASS
        jr nz,.cd
        xor a
        ld (cdon),a
.cd:    ld a,(nostart)
        or a
        jr z,.ca
        xor a
        ld (cdon),a
.ca:    ld a,(waitw)            ; limit = 60 * waitw
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        ld d,h
        ld e,l                  ; 4
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl               ; 64
        or a
        sbc hl,de
        ld (limit),hl
        ld a,$FF
        ld (cdn),a
        jr .loop
.again: ld hl,0                 ; after a silent retry: the screen stays as it is
        ld (frames),hl
.loop:  call WAITF
        call RETRYQ
        call PCQ
        call NETPOLL
        ld a,(cdon)
        or a
        jr z,.keys
        ld hl,(frames)          ; waitw seconds (6 unless Setup says otherwise, F-191)
        ld de,(limit)
        or a
        sbc hl,de
        jp nc,STARTDEF
        ld a,(waitw)            ; the number: one less for each whole 60 frames gone (16-bit: the count passes 255)
        ld b,a
        ld hl,(frames)
        ld de,60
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
        cp 15
        jp z,SETUP
        cp 13
        jr nz,.nc
        in a,($C7)              ; C: with a .DCK on the card, or a cartridge to take out
        and 4
        ld hl,hcart
        or (hl)
        jp z,.loop
        jp CARTMENU
.nc:    cp 11
        jr nz,.nt
        ld a,(htap)
        or a
        jp z,.loop
        jp TAPEMENU
.nt:    cp 10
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
        jp nc,.loop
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

; Files from the PC (fpga/SEND.md): tools/fpga-send.mjs sends its program while the menu is up: 'T','S', its length (2), the bytes, the CRC-32 of length and bytes (4; hardware's residue). It goes to $8000 and is
; called; its return is a menu without a countdown over a fresh look at the card. Ports $D1 (byte), $D3 (status; $FF: no such block), $D5 (CRC), answered only here in boot mode.
PCQ:    in a,($D3)
        and $F9
        dec a
        ret nz
        call PCB
        ret c
        cp 'T'
        jr nz,PCQ               ; anything else (an earlier try's rest) is eaten now
        call PCB
        ret c
        cp 'S'
        ret nz
        ld a,1
        out ($D3),a             ; CRC from 0
        call PCB
        ret c
        ld e,a
        call PCB
        ret c
        ld d,a
        or e
        ret z
        ld a,d
        cp $30                  ; 12K at most (fpga/build/send.mjs's limit)
        ret nc
        ld hl,$8000
.d:     call PCB
        ret c
        ld (hl),a
        inc hl
        dec de
        ld a,d
        or e
        jr nz,.d
        ld c,4
.t:     call PCB
        ret c
        dec c
        jr nz,.t
        ld hl,CRCOK
        ld c,4
.c:     in a,($D5)
        cp (hl)
        ret nz
        inc hl
        dec c
        jr nz,.c
        call $8000
        ld a,1
        ld (masked),a
        ld sp,$8000
        jp SCAN
; the next byte into A; CF set if none came in 10 frames
PCB:    ld a,(frames)
        ld b,a
.w:     in a,($D3)
        rra
        jr c,.got
        ld a,(frames)
        sub b
        cp 10
        jr c,.w
        scf
        ret
.got:   in a,($D1)
        or a
        ret
CRCOK:  db $1C,$DF,$44,$21

STARTDEF:
        ld a,(defidx)
        or a
        jp nz,STARTSET
; ---------------------------------------------------------------- hand over
CLASSIC:ld a,(builtin)
        or a
        jr z,CARDCL
        xor a
        ld (hvmap),a
        ld (hvbanks),a
        call NAMECL
HANDOVER:
        call EXCHK
        ld a,(hvmap)
        out ($C7),a
        ld a,(hvbanks)
        out ($C9),a
        ld hl,hvname
        call NAMEOUT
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

; RS: start the stock ROM from ROMS/CLASSIC. Without it: the menu again, once the key is up
CARDCL: ld a,(clok)
        or a
        jr nz,.go
        ld (hl_i),a
.up:    call WAITF
        call GETKEY
        cp $FF
        jr nz,.up
        jp MENU
.go:    call MSGCLR
        ld hl,S_LOADING
        call PRS
        call NAMECL
        ld hl,clh               ; and clx, which follows it
        ld de,cur
        ld bc,16
        ldir
        ld a,3
        ld (pres),a
        ld a,1
        ld (ldg),a
        xor a
        ld (stl),a
        ld a,$C0
        out ($C5),a
        call LOADSET
        jp HANDOVER

; the name handed over is Classic's
NAMECL: ld hl,S_CLASSIC
        ld de,hvname
        ld bc,8
        ldir
        ret

; the EXROM check (RS 9.3): with the EXROM from bank 2, page it into chunk 1 and compare stock's 28 bytes at 7 places; bit 2 of hvmap says it is stock's
EXCHK:  ld a,(hvmap)
        and 2
        ret z
        ld a,(hvmap)
        out ($C7),a
        ld a,2
        out ($F4),a
        ld a,$80
        out ($FF),a
        ld ix,EXTAB
        ld b,7
.p:     ld l,(ix+0)
        ld h,(ix+1)
        ld d,$20
        ld e,0
        add hl,de               ; the address in chunk 1
        inc ix
        inc ix
        ld c,4
.b:     ld a,(ix+0)
        cp (hl)
        jr nz,.no
        inc ix
        inc hl
        dec c
        jr nz,.b
        djnz .p
        ld a,(hvmap)
        or 4
        ld (hvmap),a
.no:    xor a
        out ($FF),a
        out ($F4),a
        ret

; A = index 1-9: load and start the set
STARTSET:
        push af
        call CEJECT             ; a cartridge stays only with the Classic ROM (app/main.js)
        pop af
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
        xor a
        ld (stl),a
        call GETBANKS           ; the storage registers exist only with command banks
        or a
        call nz,LOADST
        ld a,$C0                ; after the storage program: the counter counts the set alone
        out ($C5),a
        call LOADSET
        call SPEEDRD
        jp HANDOVER

; loads the parts in pres (HOME, EXROM, BANKS; cur) to bank 2 and sets hvmap and hvbanks
LOADSET:ld c,0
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
        ld hl,stl
        or (hl)
        ld (hvmap),a
        xor a
        ld (hvbanks),a
        call GETBANKS
        ld (hvbanks),a
        ret

; Storage (STORAGE_BRIEF.md 7): ROMS/STORAGE.BIN to bank 2 pages 252-255 ($1F8000). stl = $10 only when all of it is there, it is this version's and its sum is right; else c: is
; absent and the set starts all the same. A card that cannot be read ends the load as for a ROM file.
LOADST: ld hl,roms_cl
        call DIROPEN
.f:     call DIRN
        ret c
        ld de,PAT_STORE
        call NCMP
        jr nz,.f
        call ISDIR
        ret nz
        ld de,tmp
        call ENTCP              ; cluster, size
        ld hl,(tmp+6)
        ld a,h
        or l
        ret nz
        ld hl,(tmp+4)           ; 17 to 32,768 bytes
        ld (stsz),hl
        ld bc,17
        or a
        sbc hl,bc
        ret c
        ld bc,$7FF0
        sbc hl,bc
        ret nc
        ld hl,tmp
        ld de,cl
        call LD32
        call RDOPEN
        call STSEC
        ld hl,SBUF              ; "TSST", version 1
        ld de,STHEAD
        ld b,6
.h:     ld a,(de)
        cp (hl)
        ret nz
        inc hl
        inc de
        djnz .h
        ld hl,(SBUF+8)          ; its own length
        ld de,(stsz)
        sbc hl,de               ; (CF is clear: the last cp was equal)
        ret nz
        ld hl,(SBUF+10)
        ld (stsum),hl
        ld hl,SBUF              ; DE = minus the 16 header bytes, which the file's sum leaves out
        ld de,0
        ld b,16
.s:     ld a,e
        sub (hl)
        ld e,a
        jr nc,.s1
        dec d
.s1:    inc hl
        djnz .s
        ld a,$1F
        out ($CD),a
        ld a,$80
        out ($CD),a
        xor a
        out ($CD),a
        ld bc,(stsz)
.sec:   ld hl,SBUF
.b:     ld a,(hl)
        out ($CF),a
        add a,e
        ld e,a
        jr nc,.b1
        inc d
.b1:    inc hl
        dec bc
        ld a,b
        or c
        jr z,.done
        ld a,h
        cp (SBUF+512)/256
        jr nz,.b
        ld a,(eoc)
        or a
        ret nz                  ; the chain ends before the file does
        push bc
        push de
        call STSEC
        pop de
        pop bc
        jr .sec
.done:  ld hl,(stsum)
        sbc hl,de               ; (CF is clear: or c)
        ret nz
        ld a,$10
        ld (stl),a
        ret
STSEC:  xor a
        ld (rmode),a
        ld hl,SBUF
        jp RDNEXT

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
MSGCLR: ld b,C_PLAIN
MSGCLRB:push bc                 ; B = the colours
        ld a,(msgrow)
        call CLRROW
        pop bc
        ld a,(msgrow)
        call SETATTR
        ld a,(msgrow)
        jp ROWADDR

LOADERR:ld a,(cldg)
        or a
        call nz,CEJECT          ; a cartridge half loaded is none
        xor a
        ld (cldg),a
        ld (ldg),a
        ld (rmode),a
        ld a,1
        ld (masked),a
        call MSGCLR
        ld hl,S_RDERR
        call SAYRED
.h:     call WAITF              ; the key that asked for the file may still be down
        call GETKEY
        cp $FF
        jr nz,.h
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
        include "shared/sdcmd.inc"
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
; the EXROM check's places and bytes: core/command-hw.js EXROM_TAPE and EXROM_ARM (address, 4 bytes)
EXTAB:  dw $0068
        db $21,$E5,$00,$E5
        dw $00FC
        db $14,$08,$15,$F3
        dw $01AB
        db $3A,$74,$5C,$01
        dw $0236
        db $ED,$B0,$DD,$E5
        dw $0238
        db $DD,$E5,$D9,$21
        dw $086B
        db $AF,$11,$89,$3C
        dw $0898
        db $06,$32,$76,$10
        ASSERT $ <= $2000    ; EXCHK pages chunk 1 ($2000-$3FFF) away from the boot ROM: it and its table EXTAB must lie below
        include "setup.inc"
PAT_ROMS: db "ROMS       "
PAT_DEF:  db "DEFAULT TXT"
PAT_SPEED:db "SPEED   TXT"
PAT_STORE:db "STORAGE BIN"
PAT_TAPES:db "TAPES      "
PAT_TAP:  db "TAP"
PAT_CARTS:db "CARTS      "
PAT_DCK:  db "DCK"
MSGS:     dw S_TLONG, S_CBAD, S_CKIND     ; (tlong) 1-3
WHYS:     dw S_NOROMS, S_HOMESZ, S_EXSZ, S_BANKSSZ, S_BIG, LBUF, S_PUTCARD     ; (rsn) 1-7; 6: LBUF, the words BNEEDS has built
HELLOQ:   db $5A,0,1,2,0,1,1,$FB            ; HELLO, number 0, wire version 1, "first use" (fpga/NET_WIRE.md)
STRIPEA:  db $3A,$16,$34,$25,$29,$0F,0      ; white, red, yellow, green, cyan, blue, white
STHEAD:   db "TSST",1,0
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
S_S1:     dz "Hold S1 2 seconds for menu"
S_NEEDS:  dz "This machine lacks "
S_IN:     dz "Starts in "
S_LOADING:dz "Loading "
S_RDERR:  dz "Card read error. Press a key"
S_TPRESS: dz "Press 1-9, 0 goes back"
S_TMORE:  dz "SPACE: more"
S_TAPES:  dz "Tapes"
S_TAPEC:  dz "Tape "
S_TAPEIN: dz ": 0, then LOAD"
S_TLONG:  dz "Tape too long"
S_CBAD:   dz "Not a cartridge file"
S_CKIND:  dz "Not this kind yet"
S_CNONE:  dz "N takes it out"
S_CARTS:  dz "Cartridges"
S_CARTC:  dz "Cart "
S_CARTIN: dz ": 0 starts it"
S_KSETUP: dz "S Setup"
S_KTAPE:  dz "T Tapes"
S_KCART:  dz "C Carts"
S_CLASSIC:dz "CLASSIC "           ; 8 bytes of name for the hand-over, then the zero the list needs
S_CLASSLB:dz "Classic"            ; row 0 as listed
S_PUTCARD:dz "Card has no ROMS/CLASSIC"
S_NOCARD: dz "No card - insert one"
S_UNREAD: dz "The card cannot be read"
S_NOSETS: dz "No ROM sets on the card"
S_NOROMS: dz "No ROM files in its folder"
S_HOMESZ: dz "HOME.ROM is the wrong size"
S_EXSZ:   dz "EXROM.ROM is the wrong size"
S_BANKSSZ:dz "BANKS.BIN is the wrong size"
S_BIG:    dz "BANKS.BIN is too big"
        include "font.inc"
BOOT_END:
