; storage-hw: the demo for the storage part (docs/STORAGE.md). Written for TS2068 Hardware Lab (MIT).
; It draws a test picture, saves the whole screen (6,912 bytes) to the file SCREEN.SCR, clears the screen, reads the
; file back onto it, and says whether the bytes are the same. With no card (the Media control off) it says so and shows
; the error the part gives. SPACE gives up on a wait (ABORT). Everything goes through the registers $C0-$CF and
; the stream register $C7 with OTIR and INIR, 256 bytes to a piece.
; Build: node probes/build.mjs storage-hw        Run: LOAD "" then ENTER (the tape starts it), or RANDOMIZE USR 32768 once loaded.

ST_PART  equ $80                ; part bit 7 (mask for findpart)
        include "storage.inc"
SCREEN   equ $4000
SIZE     equ 6912
COPY     equ $A000              ; the picture as it was, to compare with what comes back

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        ld (savesp),sp
        call cls
        ld c,ST_PART
        call findpart
        jp nz,absent
        ld a,ST_VER
        call getreg
        cp 1
        jp nz,absent
        call picture
        ld hl,title
        ld de,$4000
        call printline
        ld a,ST_STAT
        call getreg
        bit B_MEDIA,a
        jp z,nocard

        ; ---- save the screen ---------------------------------------------------------------------------
        ld hl,saving
        ld de,$4040
        call printline
        ld hl,fname
        call putname
        ld a,C_OPENW
        call command
        jp c,fail
        ld hl,SCREEN
        ld de,SIZE
        call sendblock
        ld a,C_CLOSE
        call command
        jp c,fail
        ld hl,SCREEN            ; keep the picture to compare with
        ld de,COPY
        ld bc,SIZE
        ldir

        ; ---- clear the screen, read the file back onto it -----------------------------------------------
        call cls
        ld hl,fname
        call putname
        ld a,C_OPENR
        call command
        jp c,fail
        ld a,ST_RES             ; the size (low 16 bits: the file is under 64K)
        call getreg
        ld l,a
        ld a,ST_RES+1
        call getreg
        ld h,a
        ld (filesize),hl
        ld de,SIZE
        or a
        sbc hl,de
        jp nz,wrongsize
        ld hl,SCREEN
        ld de,SIZE
        call recvblock
        ld a,C_CLOSE
        call command
        jp c,fail

        ; ---- the same? ----------------------------------------------------------------------------------
        ld hl,SCREEN
        ld de,COPY
        ld bc,SIZE
.cmp:   ld a,(de)
        cpi
        jr nz,.diff
        inc de
        jp pe,.cmp
        ld hl,samemsg
        jr .say
.diff:  ld hl,diffmsg
.say:   push hl
        ld hl,savedmsg
        ld de,$5040
        call printline
        ld hl,(filesize)
        ld de,$504F
        call number16
        ld hl,readmsg
        ld de,$5060
        call printline
        pop hl
        ld de,$5080
        call printline
        jp quit

nocard: ld hl,nocardmsg
        ld de,$4040
        call printline
        ld hl,fname
        call putname
        ld a,C_OPENW
        call command            ; carry and the error code, as for any command
        ld hl,errmsg
        ld de,$4060
        call printline
        ld a,ST_ERR
        call getreg
        ld de,$4067
        call number
        jp quit

wrongsize:
        ld hl,sizemsg
        ld de,$5040
        call printline
        jp quit
fail:   push af
        ld hl,errmsg
        ld de,$5040
        call printline
        pop af
        ld de,$5047
        call number
        jp quit
absent: ld hl,nomsg
        ld de,$4000
        call printline
quit:   ld sp,(savesp)
        pop iy
        ret

; ---- the storage interface ------------------------------------------------------------------------------
; Wait until BUSY (bit 0 of the status) is 0. SPACE gives up: ABORT, then end.
waitbusy:
.w:     ld a,ST_STAT
        out (SELECT),a
        in a,(DATA)
        rra
        ret nc
        ld a,$7F
        in a,($FE)
        rra
        jr c,.w
        jr giveup

; SPACE gives up: ABORT, then end. (Called when the part has nothing to give and is not busy: no wait for BUSY would end it.)
spacecheck:
        ld a,$7F
        in a,($FE)
        rra
        ret c
giveup: ld a,ST_CMD
        out (SELECT),a
        ld a,C_ABORT
        out (DATA),a
        ld hl,abortmsg
        ld de,$5040
        call printline
        jp quit

; Command A, then wait. Carry set (and A = the error code) if the part says ERROR.
command:
        ld b,a
        ld a,ST_CMD
        out (SELECT),a
        ld a,b
        out (DATA),a
        call waitbusy
        ld a,ST_STAT
        out (SELECT),a
        in a,(DATA)
        and S_ERROR
        ret z                   ; carry is clear
        ld a,ST_ERR
        out (SELECT),a
        in a,(DATA)
        scf
        ret

; Choose handle 0 and write the zero-ended name at HL through the stream register.
putname:
        ld a,ST_HANDLE
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,ST_DATA
        out (SELECT),a
.n:     ld a,(hl)
        out (DATA),a
        inc hl
        or a
        jr nz,.n
        ret

; BC = how many bytes may be read or written right now (0-256).
avail:  ld a,ST_AVL
        out (SELECT),a
        in a,(DATA)
        ld c,a
        ld a,ST_AVH
        out (SELECT),a
        in a,(DATA)
        ld b,a
        ret

; Send DE bytes from HL: wait for room, send that much (at most 256), until none are left.
sendblock:
.next:  ld a,d
        or e
        ret z
        call waitbusy
        ld a,ST_STAT            ; ERROR (a card pulled, a full disk): stop, do not wait for what will not come
        out (SELECT),a
        in a,(DATA)
        and S_ERROR
        jr z,.fine
        ld a,ST_ERR
        out (SELECT),a
        in a,(DATA)
        jp fail
.fine:  call avail
        ld a,b
        or c
        jr nz,.have
        call spacecheck
        jr .next
.have:
        ld a,c                  ; BC = the smaller of AVAIL and what is left
        sub e
        ld a,b
        sbc a,d
        jr c,.ok
        ld b,d
        ld c,e
.ok:    push bc
        ld a,ST_DATA
        out (SELECT),a
        ld b,c                  ; the piece's count in B (0 means 256)
        ld c,DATA
        otir
        pop bc
        ld a,e
        sub c
        ld e,a
        ld a,d
        sbc a,b
        ld d,a
        jr .next

; Fetch DE bytes to HL, the same way.
recvblock:
.next:  ld a,d
        or e
        ret z
        call waitbusy
        ld a,ST_STAT            ; ERROR (a card pulled, a full disk): stop, do not wait for what will not come
        out (SELECT),a
        in a,(DATA)
        and S_ERROR
        jr z,.fine
        ld a,ST_ERR
        out (SELECT),a
        in a,(DATA)
        jp fail
.fine:  call avail
        ld a,b
        or c
        jr nz,.have
        call spacecheck
        jr .next
.have:
        ld a,c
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

; ---- the picture: diagonal stripes in the pixels, bands of colour in the attributes ---------------------------
picture:
        ld hl,SCREEN            ; stripes in character rows 4-15 only; the rest stays blank so the text is easy to read
.p:     ld a,l
        rlca
        rlca
        rlca
        and 7
        ld b,a                  ; row in the third
        ld a,h
        and $18                 ; third * 8
        add a,b
        sub 4
        cp 12
        jr nc,.skip
        ld a,l
        add a,h
        and $0F
        cp 8
        sbc a,a                 ; $FF for 8 of every 16, else 0
        xor l
        and $F0
        ld (hl),a
.skip:  inc hl
        ld a,h
        cp $58
        jr nz,.p
        ld hl,$5800             ; attributes: plain ($38) outside rows 4-15; inside, paper by row (black, blue, red, magenta), ink white, bright
        ld c,0                  ; row
.r:     ld a,c
        sub 4
        cp 12
        ld a,$38
        jr nc,.set
        ld a,c
        and 3
        add a,a
        add a,a
        add a,a
        or $47
.set:   ld b,32
.c:     ld (hl),a
        inc hl
        djnz .c
        inc c
        ld a,c
        cp 24
        jr nz,.r
        ret

; Print the text at HL, then spaces to the end of the line (so the picture does not show through).
printline:
        call print
.pad:   ld a,e
        and $1F
        ret z
        ld a,' '
        call putc
        jr .pad

; HL as five digits at screen address DE.
number16:
        ld bc,10000
        call .d
        ld bc,1000
        call .d
        ld bc,100
        call .d
        ld bc,10
        call .d
        ld a,l
        add a,'0'
        jp putc
.d:     ld a,'0'-1
.s:     inc a
        or a
        sbc hl,bc
        jr nc,.s
        add hl,bc
        jp putc

title:  db "STORAGE DEMO: SAVE THE SCREEN",0
saving: db "SAVING SCREEN.SCR ...",0
fname:  db "SCREEN.SCR",0
savedmsg: db "SAVED AND READ 00000 BYTES",0
readmsg: db "(THE SCREEN WAS CLEARED FIRST)",0
samemsg: db "THE PICTURE IS THE SAME",0
diffmsg: db "THE PICTURE DIFFERS",0
sizemsg: db "FILE SIZE IS NOT 6912",0
nocardmsg: db "NO CARD: MEDIA IS OFF",0
errmsg: db "ERROR ",0
abortmsg: db "ABORTED",0
nomsg:  db "NO STORAGE FITTED",0
savesp: dw 0
filesize: dw 0

        include "hw.inc"
        SAVEBIN "storage-hw.bin", main, $-main
