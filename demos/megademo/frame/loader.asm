; SECOND SUNRISE: the loader (stock RAM, $8000). LOAD "c:sunrise" brings it in; it reads the .DAT files into added
; memory, starts the framework, and is also the way back: the show's quit ends at $8003.
; Nothing of BASIC's memory is written but the screen (the BASIC line clears it at the end); the palette is kept in
; bank B_SAVEPAL and put back.

        DEVICE NOSLOT64K
        include "storage.inc"
        include "layout.inc"
        include "loadlist.inc"      ; FILES, BANKS, KB, SHOWTIME, datname, barlen (generated)

PARTMASK equ $97                    ; memory, video, the second AY, DMA, storage
        MACRO LREG r, v
        ld a,r
        out (SELECT),a
        ld a,v
        out (DATA),a
        ENDM

        org $8000
        jp main                     ; $8000  RANDOMIZE USR 32768
        jp leave                    ; $8003  the show is over
        jp show                     ; $8006  A = first part (bench.mjs starts here, with the banks in place)

main:   ld (oldiy),iy
        ld (oldsp),sp
        exx
        ld (oldhl),hl
        ld (oldde),de
        ld (oldbc),bc
        exx
        in a,(SELECT)
        ld (oldsel),a
        ld c,PARTMASK
        call findpart
        jp nz,nohw
        ld a,$09                    ; the speed ceiling: on the board 1x unless the set's SPEED.TXT says more
        call getreg
        cp 3
        jp c,slow
        ld a,$08
        call getreg
        ld (oldspeed),a
        LREG $08,3
        ld a,$41
        call getreg
        ld (oldmode),a
        ld a,$48
        call getreg
        ld (oldvbank),a
        ; the palette, kept
        LREG $15,B_SAVEPAL          ; slot 5
        LREG $42,0
        ld a,$43
        out (SELECT),a
        ld hl,$A000
        ld bc,768
.p:     in a,(DATA)
        ld (hl),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.p
        LREG $15,$FF
        LREG $41,0
        LREG $64,0
        ld a,1
        ld (saved),a
        call screen
        ; ---- the files
        xor a
        ld (fileno),a
        ld (bankno),a
        ld hl,0
        ld (frames),hl
        ld a,$65
        call getreg
        ld (lastfr),a
.file:  ld a,(fileno)
        add a,'1'
        ld (datname+DIGIT),a
        ld (badname+DIGIT),a
        LREG $C4,0
        LREG $CD,0
        LREG $C2,C_ABORT            ; a file left open (by a run that was broken off) is let go: ABORT, then
        call idle                   ; CLOSE, which the board ignores while BUSY
        LREG $C2,C_CLOSE
        call idle
        LREG $C4,0
        ld a,ST_DATA
        out (SELECT),a
        ld hl,datname
.n:     ld a,(hl)
        out (DATA),a
        inc hl
        or a
        jr nz,.n
        LREG $C2,C_OPENR
        call ready
        jp c,bad
        ld hl,header
        ld de,256
        call recv
        jp c,bad
        ld hl,(header)
        ld de,"U"*256+"S"
        or a
        sbc hl,de
        jp nz,bad
        ld a,(header+4)
        or a
        jr z,.closed
        ld (left),a
        ld ix,header+5
.bank:  ld a,$15
        out (SELECT),a
        ld a,(ix+0)
        out (DATA),a
        LREG $CC,0
        ld hl,$A000
        ld de,8192
        call recv
        jp c,bad
        ld a,ST_XOR
        call getreg
        cp (ix+1)
        jp nz,bad
        call clockadd
        call bar
        inc ix
        inc ix
        call breakkey
        jp z,quitload
        ld hl,left
        dec (hl)
        jr nz,.bank
.closed:
        LREG $C2,C_CLOSE
        call idle
        ld a,(fileno)
        inc a
        ld (fileno),a
        cp FILES
        jp c,.file
        LREG $15,$FF
        call clockadd
        IF SHOWTIME
        call report
        ENDIF
        xor a
show:   di
        ld c,a
        LREG $41,0
        LREG $10,B_FRAME
        ld a,c
        jp 0

; ---- one bank or the header: DE bytes to HL from the open file. Carry: the file ended or failed
recv:
.next:  ld a,d
        or e
        ret z
        call ready
        ret c
        ld a,ST_AVL
        call getreg
        ld c,a
        ld a,ST_AVH
        call getreg
        ld b,a                      ; BC = what may be read now
        or c
        jr nz,.have
        ld a,ST_STAT
        call getreg
        bit B_EOF,a
        jr z,.next
        scf                         ; shorter than it says
        ret
.have:  ld a,c
        sub e
        ld a,b
        sbc a,d
        jr c,.ok
        ld b,d
        ld c,e
.ok:    push bc
        ld a,ST_DATA
        out (SELECT),a
        ld b,c
        ld c,DATA
        inir
        pop bc
        ld a,e
        sub c
        ld e,a
        ld a,d
        sbc a,b
        ld d,a
        jr .next
; wait while BUSY; carry: ERROR. Q or Esc leaves the demo.
ready:  ld a,ST_STAT
        call getreg
        bit B_ERROR,a
        scf
        ret nz
        bit B_BUSY,a
        jr z,.ok
        call breakkey
        jp z,quitload
        jr ready
.ok:    or a
        ret
; Z: Q, or CAPS SHIFT + SPACE
breakkey:
        ld a,$FB
        in a,($FE)
        and 1
        ret z
        ld a,$FE
        in a,($FE)
        and 1
        ret nz
        ld a,$7F
        in a,($FE)
        and 1
        ret

; frames gone by, added up (the counter wraps at 256: one bank takes far less)
clockadd:
        ld a,$65
        call getreg
        ld b,a
        ld hl,lastfr
        sub (hl)
        ld (hl),b
        ld e,a
        ld d,0
        ld hl,(frames)
        add hl,de
        ld (frames),hl
        ret

; ---- the screen: black, the name, and the horizon that grows as the banks come in
screen: xor a
        out ($FE),a
        ld hl,$4000
        ld de,$4001
        ld bc,6143
        ld (hl),0
        ldir
        ld hl,$5800
        ld de,$5801
        ld bc,767
        ld (hl),$07
        ldir
        ld hl,title
        ld de,$4809                 ; middle third, row 0, column 9
        jp print
; the horizon: pixel rows 4 and 5 of character row 12, from the left
bar:    ld a,(bankno)
        ld l,a
        ld h,0
        inc a
        ld (bankno),a
        ld de,barlen
        add hl,de
        ld a,(hl)                   ; columns lit after this bank, 0-32
        or a
        ret z
        ld b,a
        ld hl,$4880+$400
.c:     ld (hl),$FF
        inc h
        ld (hl),$FF
        dec h
        inc l
        djnz .c
        ld hl,$5980
        ld b,32
.a:     ld (hl),$46                 ; bright yellow
        inc hl
        djnz .a
        ret

        IF SHOWTIME
; "nnnn KB in nnn.n s"  (60.11 frames a second)
report: ld hl,KB
        ld de,$5004
        call number4
        ld hl,kbin
        call print
        push de
        ld hl,(frames)
        ld de,0                     ; tenths = frames x 10 / 60: frames / 6
        ld bc,6
        call divide
        ld h,d
        ld l,e                      ; HL = tenths
        pop de
        ld bc,1000
        call digit4
        ld bc,100
        call digit4
        ld bc,10
        call digit4
        ld a,'.'
        call putc
        ld a,l
        add a,'0'
        call putc
        ld hl,secs
        call print
        ld b,180
.w:     call frame1
        djnz .w
        ret
; HL / BC -> DE (by subtraction)
divide: ld de,0
.d:     or a
        sbc hl,bc
        ret c
        inc de
        jr .d
number4:
        ld bc,1000
        call digit4
        ld bc,100
        call digit4
        ld bc,10
        call digit4
        ld a,l
        add a,'0'
        jp putc
digit4: ld a,'0'-1
.s:     inc a
        or a
        sbc hl,bc
        jr nc,.s
        add hl,bc
        jp putc
frame1: ld a,$65
        call getreg
        ld c,a
.f:     ld a,$65
        call getreg
        cp c
        jr z,.f
        ret
kbin:   db " KB IN ",0
secs:   db " SECONDS",0
        ENDIF

; ---- the troubles
bad:    call letgo
        LREG $15,$FF
        ld hl,badname
        ld de,$5001
        call print
        ld hl,badmsg
        call print
        jr waitkey
slow:   ld hl,slowmsg
        ld de,$5000
        call print
        jr waitkey
nohw:   ld hl,nohwmsg
        ld de,$5000
        call print
waitkey:
        ld hl,pressmsg
        ld de,$5040
        call print
        call keysup
.d:     xor a
        in a,($FE)
        and $1F
        cp $1F
        jr z,.d
        ; and back

; Q while loading: let go of the file, and back
quitload:
        ld sp,(oldsp)
        call letgo
; ---- back to BASIC
leave:  ld sp,(oldsp)
        di
        ld a,(saved)
        or a
        jp z,.plain
        LREG $10,$FF
        LREG $11,$FF
        LREG $12,$FF
        LREG $13,$FF
        LREG $14,$FF
        LREG $16,$FF
        LREG $17,$FF
        LREG $15,B_SAVEPAL
        LREG $42,0
        ld a,$43
        out (SELECT),a
        ld hl,$A000
        ld bc,768
.p:     ld a,(hl)
        out (DATA),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.p
        LREG $15,$FF
        ld a,(oldmode)
        ld e,a
        LREG $41,e
        ld a,(oldvbank)
        ld e,a
        LREG $48,e
        call keysup                 ; (at 8x: before the speed goes back, so that it does not take seconds)
        ld a,(oldspeed)
        ld e,a
        LREG $08,e
        jr .keys
.plain: call keysup
.keys:  ld a,($5C48)                ; BORDCR
        rrca
        rrca
        rrca
        and 7
        out ($FE),a
        ld a,(oldsel)
        out (SELECT),a
        exx
        ld hl,(oldhl)
        ld de,(oldde)
        ld bc,(oldbc)
        exx
        ld iy,(oldiy)
        im 1
        ei
        ret
; the open file let go: ABORT, wait, CLOSE, wait. No key is looked at here (the Q may still be down)
letgo:  LREG $C4,0
        LREG $C2,C_ABORT
        call idle
        LREG $C2,C_CLOSE
; wait while BUSY
idle:   ld a,ST_STAT
        call getreg
        bit B_BUSY,a
        jr nz,idle
        ret
; no key down for a while (a bounce or the key that ended the show must not reach BASIC)
keysup: ld bc,0
        ld d,3
.w:     xor a
        in a,($FE)
        and $1F
        cp $1F
        jr nz,keysup
        dec bc
        ld a,b
        or c
        jr nz,.w
        dec d
        jr nz,.w
        ret

title:  db "SECOND SUNRISE",0
badmsg: db " is missing or damaged",0
pressmsg: db "Press a key",0
nohwmsg: db "This needs the TS2068 FPGA",0
slowmsg: db "Put 8 in ROMS/CLASSICX/SPEED.TXT",0

oldsp:  dw 0
oldiy:  dw 0
oldhl:  dw 0
oldde:  dw 0
oldbc:  dw 0
oldsel: db 0
oldspeed: db 0
oldmode: db 0
oldvbank: db 0
saved:  db 0
fileno: db 0
bankno: db 0
left:   db 0
lastfr: db 0
frames: dw 0
header: ds 256
        include "loaddata.inc"

        include "hw.inc"
loader_end:
        ASSERT $ <= $A000
        SAVEBIN "loader.bin", $8000, loader_end-$8000
