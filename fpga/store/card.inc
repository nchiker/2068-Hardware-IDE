; Ours (storage S1), MIT. SD card: sector write (CMD24), card status (CMD13), CID and CSD (CMD10, CMD9). Uses shared/spi.inc (SPIX, SDSEL, SDDES, SDC) and its variables
; (ccs, sec, cmdbuf). Each wait is a count of loop passes of a fixed number of T-states, so a time is read from the count (fpga/STORAGE_BRIEF.md 13.1).
; The routines are in pieces (command, data, one look at busy) so that S3 can run one piece a visit.

; A = command byte ($40 + number). cmdbuf = the command for sector (sec): a byte address on a card without block addressing.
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

; The CRC bits of $C3 (ts_spi): the card has CRC on (SDINIT), so every block is sent with its CRC16.
CTL_CRCCLR equ $10
CTL_CRCOUT equ $20
CTL_CRCBAD equ $40          ; with CTL_CRCOUT: the CRC inverted, on purpose (PROVECRC)

; write the 512 bytes at HL to sector (sec). A = 0: accepted, card busy (CS stays low: WRWAIT follows); 1: the command was refused (A = R1 in wr_r1);
; 2: the data was refused (wr_resp). Data is sent only after R1 = 0 (R1).
WRSEC:  push hl
        ld a,$58            ; CMD24
        call CMDSEC
        ld hl,cmdbuf
        call SDC
        ld (wr_r1),a
        pop hl
        or a
        jr nz,.refused
        ld a,$FF
        call SPIX
        ld a,$FE            ; the data token
        call SPIX
        ld a,(fastb)
        or 1+CTL_CRCCLR
        out ($C3),a
        ld c,2
        ld b,0
.d:     ld a,(hl)
        call SPIX
        inc hl
        djnz .d
        dec c
        jr nz,.d
        ld a,(crc_bad)      ; 0, or CTL_CRCBAD
        ld b,a
        ld a,(fastb)
        or 1+CTL_CRCOUT
        or b
        out ($C3),a
        ld a,$FF            ; the two CRC bytes (ts_spi sends its own in their place)
        call SPIX
        ld a,$FF
        call SPIX
        ld a,(fastb)
        or 1
        out ($C3),a
        ld b,8
.r:     ld a,$FF
        call SPIX
        cp $FF
        jr nz,.resp
        djnz .r
.resp:  ld (wr_resp),a
        and $1F
        cp $05              ; accepted
        ld a,0
        ret z
        call SDDES
        ld a,2
        ret
.refused:
        call SDDES
        ld a,1
        ret

; wait while the card holds its data line low. DE = passes (89 T each, 25 us at 3.528 MHz); CF set if it never let go (TMO_W passes, about 1.0 s).
WR_PASS_T equ 89
TMO_W     equ 39640
WRWAIT: ld de,0
.l:     ld a,$FF            ; 7
        out ($C1),a         ; 11
        in a,($C3)          ; 11
        rla                 ; 4
        jr c,.l             ; 7    (the SPI byte takes 4 T at this speed: never taken)
        in a,($C1)          ; 11
        cp $FF              ; 7
        jr z,.done          ; 7
        inc de              ; 6
        ld a,d              ; 4
        cp TMO_W/256        ; 7
        jp c,.l             ; 10   -> 89 T a pass
        scf
        ret
.done:  or a
        ret

; card status: A = R1, E = the second byte of R2 (0 0 = fine)
CARDSTAT:
        ld hl,CMD13
        call SDC
        ld d,a
        ld a,$FF
        call SPIX
        ld e,a
        push de
        call SDDES
        pop de
        ld a,d
        ret

; HL = CMD9 or CMD10's six bytes, DE = 16 bytes of RAM. CF set if the card did not give them.
READREG:
        push de
        call SDC
        pop de
        or a
        jr nz,.bad
        ld bc,0             ; the data token, within 65,536 bytes
.t:     ld a,$FF
        call SPIX
        cp $FE
        jr z,.got
        djnz .t
        dec c
        jr nz,.t
        jr .bad
.got:   ld b,16
.g:     ld a,$FF
        call SPIX
        ld (de),a
        inc de
        djnz .g
        ld a,$FF
        call SPIX
        ld a,$FF
        call SPIX
        call SDDES
        or a
        ret
.bad:   call SDDES
        scf
        ret

CMD9:   db $49,0,0,0,0,$01
CMD10:  db $4A,0,0,0,0,$01
CMD13:  db $4D,0,0,0,0,$01
