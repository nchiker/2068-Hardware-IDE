; Ours (storage S3), MIT. The card layer in steps (fpga/STORAGE_BRIEF.md 5, 8): start-up, read a sector, write a sector, in visits. It uses co.inc's YIELD and ports.inc. The SD sequence is that of
; shared/spi.inc and card.inc (S1), which stay as they are for the boot program and the card check: here nothing may HALT or wait longer than one step.
; A look at a busy card polls SD_POLLS times (at least 3,000 T: 5.4) before the visit is given back. A sector moves in a visit that did little else: INIR with auto-read, OTIR (21 T a byte).
; CF set on any failure (no card, a refused command, a time-out in frames): the card is then deselected. Variables: work RAM from CARDVARS.
CARDVARS  equ WORK + $20
sec       equ CARDVARS      ; 4: the sector
cmdbuf    equ CARDVARS + 4  ; 6
ccs       equ CARDVARS + 10 ; 1: block addresses
v2        equ CARDVARS + 11
SD_FAST   equ CARDVARS + 12 ; the control byte without CS
SD_T0     equ CARDVARS + 13 ; the frame count at the start of a wait
SD_BUF    equ CARDVARS + 14 ; 2
SD_TRIES  equ CARDVARS + 16

SD_POLLS  equ 32
SD_EARLY  equ 24            ; the data token within the first 32 - 24 = 8 polls: the sector moves in the same visit
TMO_INIT  equ 60            ; frames
TMO_READ  equ 10
TMO_WRITE equ 40
    IFDEF CARD_X2
SD_RUN    equ SPI_FAST | SPI_X2
    ELSE
SD_RUN    equ SPI_FAST
    ENDIF

SPIX:   out (P_SPID),a
.w:     in a,(P_SPIC)
        rla
        jr c,.w
        in a,(P_SPID)
        ret
SPIFF:  ld a,$FF
        jr SPIX
SPIWAIT:                    ; keeps A
        push af
.w:     in a,(P_SPIC)
        rla
        jr c,.w
        pop af
        ret
SD_SEL: ld a,(SD_FAST)
        or SPI_CS
        out (P_SPIC),a
        ret
SD_DES: ld a,(SD_FAST)
        out (P_SPIC),a
        jr SPIFF
; HL -> 6 command bytes; A = R1 ($FF if none), CS left low
SD_CMD: call SD_SEL
        call SPIFF
        ld b,6
.s:     ld a,(hl)
        inc hl
        call SPIX
        djnz .s
        ld b,10
.p:     call SPIFF
        cp $80
        ret c
        djnz .p
        ret
SD_CMDE:                    ; command and release
        call SD_CMD
        push af
        call SD_DES
        pop af
        ret
; frames since SD_T0 at least A: CF clear
SD_LATE:
        ld c,a
        ld a,(SD_T0)
        ld b,a
        in a,(P_FRAME)
        sub b
        cp c
        ret
SD_STAMP:
        in a,(P_FRAME)
        ld (SD_T0),a
        ret
SD_FAIL:
        call SD_DES
        scf
        ret

; four bytes of an R3 or R7 answer into cmdbuf
SD_R4:  ld hl,cmdbuf
        ld b,4
.l:     call SPIFF
        ld (hl),a
        inc hl
        djnz .l
        ret

CARD_INIT:
        call YIELD
        xor a
        ld (SD_FAST),a
        ld (ccs),a
        out (P_SPIC),a      ; slow, CS high
        ld b,10
.f:     call SPIFF
        djnz .f
        ld a,10
        ld (SD_TRIES),a
.c0:    call YIELD          ; one try a visit (slow SPI)
        ld hl,CMD0
        call SD_CMDE
        cp 1
        jr z,.o0
        ld hl,SD_TRIES
        dec (hl)
        jr nz,.c0
        scf
        ret
.o0:    ld hl,CMD8
        call SD_CMD
        ld e,a
        call SD_R4
        call SD_DES
        ld a,e
        cp 1
        jr nz,.nv2
        ld hl,(cmdbuf+2)
        ld de,$AA01
        or a
        sbc hl,de
        jr nz,.bad
        ld a,1
        jr .sv2
.nv2:   and $84             ; v1: a real R1 with "illegal command"
        cp 4
        jr nz,.bad
        xor a
.sv2:   ld (v2),a
        call SD_STAMP
.al:    call YIELD          ; one try a visit
        ld hl,CMD55
        call SD_CMDE
        ld a,(v2)
        or a
        ld hl,ACMD41V1
        jr z,.a1
        ld hl,ACMD41V2
.a1:    call SD_CMDE
        or a
        jr z,.rdy
        ld a,TMO_INIT
        call SD_LATE
        jr c,.al
        jr .bad
.rdy:   ld a,(v2)
        or a
        jr z,.c16
        ld hl,CMD58
        call SD_CMD
        ld e,a
        call SD_R4
        call SD_DES
        ld a,e
        or a
        jr nz,.bad
        ld a,(cmdbuf)
        bit 7,a
        jr z,.bad
        bit 6,a
        jr z,.c16
        ld a,1
        ld (ccs),a
        jr .fast
.c16:   ld hl,CMD16
        call SD_CMDE
        or a
        jr nz,.bad
.fast:  ld a,SD_RUN
        ld (SD_FAST),a
        out (P_SPIC),a
        or a
        ret
.bad:   scf
        ret

; sector (sec) into the 512 bytes at HL
CARD_READ:
        ld (SD_BUF),hl
        call YIELD
        ld a,$51            ; CMD17
        call CMDSEC
        ld hl,cmdbuf
        call SD_CMD
        or a
        jp nz,SD_FAIL
        call SD_STAMP
        ld e,0              ; 0: still in the command's visit
.look:  ld d,SD_POLLS
.p:     call SPIFF
        cp $FE
        jr z,.got
        cp $FF
        jp nz,SD_FAIL       ; an error token
        dec d
        jr nz,.p
        ld a,TMO_READ
        call SD_LATE
        jp nc,SD_FAIL
        call YIELD
        ld e,1
        jr .look
.got:   ld a,d
        cp SD_EARLY+1
        call c,YIELD        ; the token came late in this visit: the data has a visit of its own (the card waits for the clock)
        ld a,(SD_FAST)
        or SPI_CS | SPI_AUTO
        out (P_SPIC),a
        ld hl,(SD_BUF)
        ld bc,P_SPID        ; B = 0: 256
        ld a,$FF
        out (P_SPID),a      ; byte 0 under way; each read starts the next
        call SPIWAIT
        inir
        inir
        call SPIWAIT        ; the first CRC byte is under way
        ld a,(SD_FAST)
        or SPI_CS
        out (P_SPIC),a
        call SPIFF          ; the second
        call SD_DES
        or a
        ret

; the 512 bytes at HL to sector (sec); it returns when the card has written it and says it is well
CARD_WRITE:
        ld (SD_BUF),hl
        call YIELD
        ld a,$58            ; CMD24
        call CMDSEC
        ld hl,cmdbuf
        call SD_CMD
        or a
        jp nz,SD_FAIL
        call SPIFF
        ld a,$FE
        call SPIX
        ld hl,(SD_BUF)
        ld bc,P_SPID
        otir
        otir
        call SPIWAIT
        call SPIFF          ; CRC
        call SPIFF
        ld d,8
.r:     call SPIFF
        cp $FF
        jr nz,.resp
        dec d
        jr nz,.r
.resp:  and $1F
        cp $05
        jp nz,SD_FAIL
        call SD_STAMP
.wait:  call YIELD          ; the looks have visits of their own: the data's visit is full
.look:  ld d,SD_POLLS
.p:     call SPIFF
        cp $FF
        jr z,.done
        dec d
        jr nz,.p
        ld a,TMO_WRITE
        call SD_LATE
        jp nc,SD_FAIL
        jr .wait
.done:  call SD_DES
        ld hl,CMD13
        call SD_CMD
        ld e,a
        call SPIFF
        or e
        jp nz,SD_FAIL
        call SD_DES
        or a
        ret

; the card's status (CMD13): CF set unless both bytes are 0. A card that lost its power does not answer as ready.
CARD_STATUS:
        ld hl,CMD13
        call SD_CMD
        ld e,a
        call SPIFF
        or e
        jp nz,SD_FAIL
        call SD_DES
        or a
        ret

; A = command byte. cmdbuf = the command for sector (sec): a byte address on a card without block addressing.
CMDSEC: ld (cmdbuf),a
        ld a,(ccs)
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
        jr .end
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
.end:   ld a,1
        ld (cmdbuf+5),a
        ret

CMD0:     db $40,0,0,0,0,$95
CMD8:     db $48,0,0,1,$AA,$87
CMD16:    db $50,0,0,2,0,$01
CMD55:    db $77,0,0,0,0,$01
ACMD41V1: db $69,0,0,0,0,$01
ACMD41V2: db $69,$40,0,0,0,$01
CMD58:    db $7A,0,0,0,0,$01
CMD13:    db $4D,0,0,0,0,$01
