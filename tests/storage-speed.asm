; The speed test's program (tests/storage-speed.mjs): open BIG.DAT, read it all in pieces with INIR, say how it went.
; VARIANT 3: the other way: write a 192K file (768 pieces of BUFFER) with OTIR, interrupts on.
; VARIANT 0: interrupts as the program found them (on).  1: DI around each piece.  2: DI for the whole transfer.
SELECT  equ $27
DATA    equ $2F
        include "../demos/storage.inc"
RESULT  equ $F000               ; +0 pieces (word), +2 XOR, +3 error code, +4 done flag (1)
BUFFER  equ $A000

        DEVICE ZXSPECTRUM48
        org $8000
start:  ld a,ST_HANDLE
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,ST_DATA
        out (SELECT),a
        ld hl,name
.n:     ld a,(hl)
        out (DATA),a
        inc hl
        or a
        jr nz,.n
        IF VARIANT == 3
        ld a,C_OPENW
        ELSE
        ld a,C_OPENR
        ENDIF
        call command
        ld a,ST_XOR             ; any write clears it
        out (SELECT),a
        xor a
        out (DATA),a
        ld de,0                 ; pieces
        IF VARIANT == 3
.wnext: call waitbusy
        call avail
        ld a,b
        cp 1                    ; room for a whole piece (256)?
        jr nz,.wnext
        inc de
        ld a,ST_DATA
        out (SELECT),a
        ld b,0
        ld c,DATA
        ld hl,BUFFER
        otir
        ld a,d
        cp 3                    ; 768 pieces = $0300
        jr nz,.wnext
        jp .end
        ENDIF
        IF VARIANT == 2
        di
        ENDIF
.next:  call waitbusy
        ld a,ST_STAT
        out (SELECT),a
        in a,(DATA)
        ld l,a                  ; keep the status
        ld a,ST_AVL
        out (SELECT),a
        in a,(DATA)
        ld c,a
        ld a,ST_AVH
        out (SELECT),a
        in a,(DATA)
        ld b,a
        or c
        jr nz,.piece
        bit B_EOF,l             ; nothing to read: the end of the file?
        jr z,.next
        jr .end
.piece: inc de
        ld a,ST_DATA
        out (SELECT),a
        ld b,c                  ; 256 is 0
        ld c,DATA
        ld hl,BUFFER
        IF VARIANT == 1
        di
        ENDIF
        inir
        IF VARIANT == 1
        ei
        ENDIF
        jr .next
.end:   IF VARIANT == 2
        ei
        ENDIF
        ld (RESULT),de
        ld a,ST_XOR
        out (SELECT),a
        in a,(DATA)
        ld (RESULT+2),a
        ld a,C_CLOSE
        call command
        ld a,1
        ld (RESULT+4),a
        ret

avail:  ld a,ST_AVL
        out (SELECT),a
        in a,(DATA)
        ld c,a
        ld a,ST_AVH
        out (SELECT),a
        in a,(DATA)
        ld b,a
        ret
waitbusy:
.w:     ld a,ST_STAT
        out (SELECT),a
        in a,(DATA)
        rra
        jr c,.w
        ret
command:
        ld b,a
        ld a,ST_CMD
        out (SELECT),a
        ld a,b
        out (DATA),a
        call waitbusy
        ld a,ST_ERR
        out (SELECT),a
        in a,(DATA)
        ld (RESULT+3),a
        ret
        IF VARIANT == 3
name:   db "OUT.DAT",0
        ELSE
name:   db "BIG.DAT",0
        ENDIF
        SAVEBIN "storage-speed.bin", start, $-start
