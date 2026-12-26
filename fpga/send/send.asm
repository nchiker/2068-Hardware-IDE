; Ours (send from the PC, fpga/SEND.md), MIT. The program the PC's tool sends to the menu: it runs at $8000 in boot mode, takes files over the serial port (ts_send, ports $D1-$D7) and writes them to the card.
; Plain documented Z80 (no IX/IY). sjasmplus, built by fpga/build/send.mjs. RAM: this code, SBUF $B000, FBUF $B200, XBUF $B400, VBUF $B600, variables $B800, a frame $BA00, the cluster list $C000-$FFFF.
; The boot program's ROM keeps its interrupt (frames at $5F00 counts).
;
; Frames: PC: 'T','X', op, seq, length (2), payload, CRC-32 of op..payload. Here: 't','x', status, seq, length, payload, CRC-32 of status..payload.
; Ops: 1 PING, 2 BAUD [divisor], 3 LIST [skip(2)][n][n x 11 folder names], 4 BEGIN [size(4)][crc(4)][n][n x 11][11 name], 5 DATA [index(2)][1-1024 bytes], 6 COMMIT, 7 ABORT, 8 BYE.
; A file: its bytes go to free clusters nobody refers to; COMMIT reads them back against the file's CRC-32, then writes the FAT (both copies, each sector read back), then the folder entry (one sector: the switch),
; then frees the old file's clusters, then FSInfo.
        org $8000

SBUF      equ $B000
FBUF      equ $B200
XBUF      equ $B400
VBUF      equ $B600
VARS      equ $B800
PAY       equ $BA00         ; 1100 bytes: a frame's payload
STACK     equ $C000
LIST      equ $C000         ; 4096 clusters of 4 bytes
MAXCL     equ 4096
frames    equ $5F00         ; the boot ROM's frame count
MARGIN    equ 2

; status of a reply
OK        equ 0
E_FRAME   equ 1             ; a damaged frame: send again
E_NOCARD  equ 2
E_PATH    equ 3             ; no such folder
E_FULL    equ 4
E_RO      equ 5             ; this card may not be written
E_CARD    equ 6             ; a card error
E_BUSYNAME equ 7            ; a folder or a read-only file has the name
E_REQ     equ 8             ; not a request this program knows (or out of order)
E_BIG     equ 9             ; more clusters than the list holds
E_FAT     equ 10            ; the FAT's copies differ and copy 1 is not sane
E_NOTFAT  equ 11
E_VERIFY  equ 12            ; what the card gave back is not what was sent

; variables
fastb   equ VARS+0
ccs     equ VARS+1
v2      equ VARS+2
mnt     equ VARS+3
rmode   equ VARS+4
tmo     equ VARS+5          ; 2
sec     equ VARS+7          ; 4
cmdbuf  equ VARS+11         ; 6
fat_sec equ VARS+17         ; 4
part_lba equ VARS+21        ; 4
fat_start equ VARS+25       ; 4
data_start equ VARS+29      ; 4
root_cl equ VARS+33         ; 4
ncl     equ VARS+37         ; 4
spc     equ VARS+41
shift   equ VARS+42
sic     equ VARS+43
eoc     equ VARS+44
lim     equ VARS+45
isroot  equ VARS+46
f16     equ VARS+47
rootn   equ VARS+48
dptr    equ VARS+49         ; 2
cl      equ VARS+51         ; 4
tmp     equ VARS+55         ; 8
wr_r1   equ VARS+63
wr_resp equ VARS+64
crc_bad equ VARS+65
OP      equ VARS+66
SEQ     equ VARS+67
LEN     equ VARS+68         ; 2
HDR     equ VARS+70         ; 4: the CRC of a frame being sent
FDIRTY  equ VARS+74
FATSZ   equ VARS+75         ; 4
NFATS   equ VARS+79
FSINFO  equ VARS+80         ; 4 (0: none)
DEND    equ VARS+84         ; 4: first sector after the data area
CLEND   equ VARS+88         ; 4: ncl + 2
CLU     equ VARS+92         ; 4: the cluster the FAT routines work on
VAL     equ VARS+96         ; 4: a FAT entry
CUR     equ VARS+100        ; 4: where a search for a free cluster goes on
LEFT    equ VARS+104        ; 4: how many entries it may still look at
DELTA   equ VARS+108        ; 4: clusters freed less clusters taken
HINT    equ VARS+112        ; 4
DIRID   equ VARS+116        ; 4: the folder's cluster (0: the root)
CURSEC  equ VARS+120        ; 4
ENTSEC  equ VARS+124        ; 4
ENTOFF  equ VARS+128        ; 2
HAVESLOT equ VARS+130
SLOTSEC equ VARS+131        ; 4
SLOTOFF equ VARS+135        ; 2
DLAST   equ VARS+137        ; 4
NAME    equ VARS+141        ; 11: the file's name
FNAME   equ VARS+152        ; 11: a folder's name, or the name being looked for
SIZE    equ VARS+163        ; 4
WANT    equ VARS+167        ; 4: the file's CRC-32
NSECT   equ VARS+171        ; 4
NCLUS   equ VARS+175        ; 2
NBLK    equ VARS+177        ; 2
EXPECT  equ VARS+179        ; 2: the next DATA block
STATE   equ VARS+181        ; 0 nothing, 1 receiving, 2 done, 3 failed (the code is in FAILC)
FAILC   equ VARS+182
OLDCL   equ VARS+183        ; 4
NEWCL   equ VARS+187        ; 4
PARENT  equ VARS+191        ; 4
VI      equ VARS+195        ; 2
REM     equ VARS+197        ; 4
SKIP    equ VARS+201        ; 2
NENT    equ VARS+203
NCOMP   equ VARS+204
PPTR    equ VARS+205        ; 2
CNT     equ VARS+207        ; 2
SPS     equ VARS+209        ; 2: the loader's stack
TVAL    equ VARS+211        ; 4
T2      equ VARS+215        ; 4
SEEN    equ VARS+219        ; something of a frame arrived
NEWDIV  equ VARS+220
BWAIT   equ VARS+243
SWITCHED equ VARS+244       ; COMMIT has put the new file in place
WARN    equ VARS+245
CURDIV  equ VARS+246        ; the line's divisor now
JUNK    equ VARS+247        ; something has come in that was no good frame yet
LASTGOOD equ VARS+248       ; 2: the frame count when the first of it came
DECB    equ VARS+221        ; 6: a number as text

        jp AGENT
; ---------------------------------------------------------------- the screen
C_PLAIN   equ $38
two:    db 2,0,0,0
FILL:   ld (hl),a           ; (text.inc's SETATTR, not used)
        ld d,h
        ld e,l
        inc de
        ldir
        ret
FONT:
        include "font.inc"
        include "shared/text.inc"
CLS:    ld hl,$4000
        ld de,$4001
        ld bc,$17FF
        ld (hl),0
        ldir
        ld hl,$5800
        ld de,$5801
        ld bc,$02FF
        ld (hl),$38
        ldir
        ret
; A = row, HL = text: the row is cleared first
ROWMSG: push hl
        push af
        call CLRROW
        pop af
        pop hl
        jp PUTS
S_TITLE: db "FILES FROM THE PC",0
S_WAIT:  db "ANY KEY: BACK TO THE MENU",0
S_RECV:  db "RECEIVING ",0
S_SAVED: db "SAVED ",0
S_CHECK: db "CHECKING AND WRITING",0
S_FAILED:db "NOT SAVED",0
S_DOTS:  db "KB",0

; ---------------------------------------------------------------- start
AGENT:  ld (SPS),sp
        ld sp,STACK
        xor a
        ld (STATE),a
        ld (FDIRTY),a
        ld (mnt),a
        ld (BWAIT),a
        ld (SWITCHED),a
        ld (WARN),a
        ld a,245
        ld (CURDIV),a
        ld a,2
        out ($D3),a
        call CLS
        ld a,1
        ld hl,S_TITLE
        call PUTS
        ld a,20
        ld hl,S_WAIT
        call PUTS
        ld hl,PAY
        ld (hl),1               ; version
        ld a,$FF
        ld (SEQ),a
        ld de,1
        xor a
        call REPLY
MAIN:   xor a
        ld (JUNK),a
MAIN2:  ld sp,STACK
        call RXFRAME
        jr c,.bad
        ld a,(OP)
        cp 1
        jp z,OPPING
        cp 2
        jp z,OPBAUD
        cp 3
        jp z,OPLIST
        cp 4
        jp z,OPBEGIN
        cp 5
        jp z,OPDATA
        cp 6
        jp z,OPCOMMIT
        cp 7
        jp z,OPABORT
        cp 8
        jp z,OPBYE
        ld a,E_REQ
        jp FAILR
.bad:   call IDLE
        ld a,2
        out ($D3),a
        ld a,E_FRAME
        ld de,0
        call REPLY
        jr MAIN2

; back to 115,200
SLOW:   ld a,245
        ld (CURDIV),a
        out ($D5),a
        ld a,2
        out ($D3),a
        xor a
        ld (JUNK),a
        ret
; something came in: the time of the first of it (A kept)
HEARD:  push af
        ld a,(JUNK)
        or a
        jr nz,.x
        inc a
        ld (JUNK),a
        ld hl,(frames)
        ld (LASTGOOD),hl
.x:     pop af
        ret

; any key held: back to the menu
ANYKEY: ld bc,$00FE
        in a,(c)
        and $1F
        cp $1F
        ret                     ; NZ: a key
QUIT:   call ANYKEY
        jr nz,QUIT
        ld a,245
        out ($D5),a
        ld sp,(SPS)
        ret

; wait until no byte has come for 3 frames
IDLE:   ld hl,(frames)
        ld (TVAL),hl
.l:     in a,($D3)
        rra
        jr nc,.n
        in a,($D1)
        jr IDLE
.n:     ld hl,(frames)
        ld de,(TVAL)
        or a
        sbc hl,de
        ld a,l
        cp 3
        jr c,.l
        ret

; the next byte of a frame into A; CF set after 30 frames without one
GETB:   in a,($D3)
        rra
        jr nc,.w
        in a,($D1)
        or a
        ret
.w:     ld a,(frames)
        ld b,a
.w1:    in a,($D3)
        rra
        jr c,.got
        ld a,(frames)
        sub b
        cp 30
        jr c,.w1
        scf
        ret
.got:   in a,($D1)
        or a
        ret

; a frame: waits for 'T','X' (a key leaves), takes the rest, checks the CRC. CF set: damaged (OP, SEQ as far as read)
RXFRAME:
        xor a
        ld (SEQ),a
.t:     ld a,(BWAIT)            ; at a new speed only: give up after a second
        or a
        jr z,.p
        ld hl,(frames)
        ld de,(TVAL)
        or a
        sbc hl,de
        ld de,60
        or a
        sbc hl,de
        jp nc,.no
.p:     ld a,(CURDIV)           ; at the fast speed: 4 s of nothing but noise (the PC is back at 115,200) and the board is too
        cp 245
        jr z,.p2
        ld a,(JUNK)
        or a
        jr z,.p2
        ld hl,(frames)
        ld de,(LASTGOOD)
        or a
        sbc hl,de
        ld de,240
        or a
        sbc hl,de
        call nc,SLOW
.p2:    in a,($D3)
        and 5                   ; a byte, or a framing error
        jr z,.nob
        call HEARD
        rra
        jr c,.has
.nob:   call ANYKEY
        jp nz,QUIT
        jp .t
.has:   in a,($D1)
        cp 'T'
        jr nz,.t
        call GETB
        ret c
        cp 'X'
        jr nz,.t
        ld a,1
        out ($D3),a             ; CRC from 0
        call GETB
        ret c
        ld (OP),a
        call GETB
        ret c
        ld (SEQ),a
        call GETB
        ret c
        ld (LEN),a
        call GETB
        ret c
        ld (LEN+1),a
        ld hl,(LEN)
        ld de,1029
        or a
        sbc hl,de
        ccf
        ret c
        ld hl,PAY
        ld de,(LEN)
        ld a,d
        or e
        jr z,.crc
.l:     in a,($D3)              ; the payload, as fast as this processor can
        rra
        jr nc,.wait
.take:  in a,($D1)
        ld (hl),a
        inc hl
        dec de
        ld a,d
        or e
        jr nz,.l
        jr .crc
.wait:  call GETB
        ret c
        ld (hl),a
        inc hl
        dec de
        ld a,d
        or e
        jr nz,.l
.crc:   ld c,4
.c:     call GETB
        ret c
        dec c
        jr nz,.c
        ld hl,CRCOK
        ld c,4
.r:     in a,($D5)
        cp (hl)
        jr nz,.no
        inc hl
        dec c
        jr nz,.r
        or a
        ret
.no:    scf
        ret
CRCOK:  db $1C,$DF,$44,$21

; send the byte in A
TXB:    push af
.w:     in a,($D3)
        and 2
        jr nz,.w
        pop af
        out ($D1),a
        ret
; reply: A = status, DE = length, the payload at PAY, the sequence number in SEQ
REPLY:  push af
        ld a,'t'
        call TXB
        ld a,'x'
        call TXB
.w:     in a,($D3)
        and 2
        jr nz,.w
        ld a,1
        out ($D3),a
        pop af
        call TXB
        ld a,(SEQ)
        call TXB
        ld a,e
        call TXB
        ld a,d
        call TXB
        ld hl,PAY
        ld a,d
        or e
        jr z,.c
.l:     ld a,(hl)
        call TXB
        inc hl
        dec de
        ld a,d
        or e
        jr nz,.l
.c:     ld hl,HDR               ; read all four before any is sent: sending feeds the CRC
        ld c,4
.r:     in a,($D5)
        ld (hl),a
        inc hl
        dec c
        jr nz,.r
        ld hl,HDR
        ld c,4
.s:     ld a,(hl)
        call TXB
        inc hl
        dec c
        jr nz,.s
        ret
; reply OK with nothing, then back to the loop
DONE:   ld de,0
        xor a
        call REPLY
        jp MAIN
; a failure: A = status. The file in hand is given up.
FAILR:  ld sp,STACK
        push af
        ld a,(SWITCHED)     ; the file is in place already: saved, with a warning
        or a
        jr z,.fail
        ld a,1
        ld (WARN),a
        call FORGETFAT
        xor a
        ld (QUIET),a
        jp FINISH
.fail:
        ld hl,$FFFF
        ld (fat_sec),hl
        ld (fat_sec+2),hl
        xor a
        ld (FDIRTY),a
        ld a,(STATE)
        cp 1
        jr nz,.r
        ld a,3
        ld (STATE),a
        pop af
        ld (FAILC),a
        push af
        ld a,18
        ld hl,S_FAILED
        call ROWMSG
.r:     pop af
        ld b,a
        ld a,(QUIET)
        or a
        ld a,b
        ld de,0
        push af
        ld a,0
        ld (QUIET),a
        pop af
        call z,REPLY
        jp MAIN
E1:     ld a,E_NOCARD
        jr FAILR
E2:
E3:     ld a,E_CARD
        jr FAILR
E4:     ld a,E_NOTFAT
        jr FAILR
E5:
E6:     ld a,E_CARD
        jr FAILR
E_NOCRC: ld a,E_RO
        jr FAILR

OPPING: ld a,1
        ld (PAY),a
        ld de,1
        xor a
        call REPLY
        jp MAIN
OPBAUD: ld a,(PAY)
        cp 8
        ld a,E_REQ
        jp c,FAILR
        ld a,(PAY)
        ld (NEWDIV),a
        ld (CURDIV),a
        ld de,0
        xor a
        call REPLY
.tx:    in a,($D3)
        and 2
        jr nz,.tx
        halt                    ; the last byte has left the line
        halt
        ld a,(NEWDIV)
        out ($D5),a
        ld a,2
        out ($D3),a
        ld hl,(frames)          ; a PING at the new rate within a second, or back to 115,200
        ld (TVAL),hl
        ld a,1
        ld (BWAIT),a
        call RXFRAME
        push af
        xor a
        ld (BWAIT),a
        pop af
        jr c,.back
        ld a,(OP)
        cp 1
        jp z,OPPING
.back:  call SLOW
        jp MAIN
OPABORT:
        xor a
        ld (STATE),a
        jp DONE
OPBYE:  ld de,0
        xor a
        call REPLY
.tx:    in a,($D3)
        and 2
        jr nz,.tx
        halt
        halt
        jp QUIT

; ---------------------------------------------------------------- card
        include "card.inc"
        include "shared/spi.inc"
        include "shared/sdcmd.inc"
        include "shared/sector.inc"
        include "shared/math32.inc"
        include "shared/mount.inc"
        include "shared/chain.inc"
        include "shared/dir.inc"
        include "sendfat.inc"
END_OF_CODE:
