; The speed test's program (tests/storage-speed.mjs): open BIG.DAT, read it all in pieces with INIR, say how it went.
; VARIANT 0: interrupts as the program found them (on).  1: DI around each piece.  2: DI for the whole transfer.
SELECT  equ $27
DATA    equ $2F
ST_STAT equ $C1
ST_CMD  equ $C2
ST_ERR  equ $C3
ST_HANDLE equ $C4
ST_AVL  equ $C5
ST_AVH  equ $C6
ST_DATA equ $C7
ST_XOR  equ $CC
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
        ld a,1                  ; OPEN_READ
        call command
        ld a,ST_XOR             ; any write clears it
        out (SELECT),a
        xor a
        out (DATA),a
        ld de,0                 ; pieces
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
        bit 2,l                 ; nothing to read: the end of the file?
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
        ld a,4                  ; CLOSE
        call command
        ld a,1
        ld (RESULT+4),a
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
name:   db "BIG.DAT",0
        SAVEBIN "storage-speed.bin", start, $-start
