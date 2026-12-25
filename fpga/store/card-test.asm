; Ours (storage S3), MIT. The storage program with nothing but the card layer in steps: a driver for tests/fpga-store-steps.mjs (and the board's check of S3, later). Built by fpga/build/store.mjs.
; A write to $C2: 1 start the card, 2 read sector ($C8-$CB) into SBUF, 3 write SBUF to it. BUSY while it runs; then $C3 is 0 or 6 and ERROR with it.
        include "ports.inc"

WORK      equ $8000
SAVE_SP   equ WORK + 0
SAVE_R    equ WORK + 2
CAUSES    equ WORK + 3
STACK     equ $E000
SBUF      equ WORK + $200   ; 512

        org 0
        db "TSST"
        dw HDR_VERSION
        dw 0
        dw 0
        dw 0
        ds ENTRY - $, 0

        include "entry.inc"

WORKSTEP:
        in a,(P_CAUSE)
        ld (CAUSES),a
        and C_COLD | C_FRESH
        ld hl,MAIN
        call nz,DRV_INIT
        jp DRV_RESUME

MAIN:   ld a,(CAUSES)
        and C_CMD
        jr nz,.cmd
        call YIELD
        jr MAIN
.cmd:   xor a
        ld (CAUSES),a
        ld a,F_RUN | F_MEDIA
        out (P_FLAGS),a
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_ARG
        out (P_PTRL),a
        ld hl,sec
        ld b,4
.arg:   in a,(P_BUF)
        ld (hl),a
        inc hl
        djnz .arg
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_CMD
        out (P_PTRL),a
        in a,(P_BUF)
        cp 1
        jr nz,.n1
        call CARD_INIT
        jr .end
.n1:    ld hl,SBUF
        cp 2
        jr nz,.n2
        call CARD_READ
        jr .end
.n2:    call CARD_WRITE
.end:   ld a,0
        ld e,F_MEDIA
        jr nc,.ok
        ld a,6
        ld e,F_ERROR
.ok:    ld d,a
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_ERR
        out (P_PTRL),a
        ld a,d
        out (P_BUF),a
        ld a,e
        out (P_FLAGS),a
        jr MAIN

        include "co.inc"
    IFDEF PLANT_NOFLUSH
        db 0                ; layout: without the flush CMDSEC lands on $xxFD, and a call to it makes the DD/FD byte pair the build refuses
    ENDIF
        include "card-steps.inc"
STORE_END:
