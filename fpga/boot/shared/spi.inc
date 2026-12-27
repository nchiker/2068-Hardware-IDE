; Ours (storage S0). SPI transfer, card select, SD command and start-up. Moved unchanged out of boot.asm (fpga/STORAGE_BRIEF.md 8); the boot image is the same byte for byte.
; The includer supplies the variables (equates) and the failure labels (E1-E5, WAITF and so on).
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
    IFDEF SD_CRC            ; a right CRC7 on every command
    DEFINE SD_CRC7
    ENDIF
    IFDEF SD_CRC_SAVE       ; only while (svg) is set: the boot program's save, which turns the card's CRC on
    DEFINE SD_CRC7
    ENDIF
; HL -> 6 command bytes; returns A = R1 ($FF if none), CS left low. With SD_CRC the sixth byte is not the table's: it is the CRC7 of the five before (a card with CRC on refuses a command without it).
SDC:    call SDSEL
        ld a,$FF
        call SPIX
    IFDEF SD_CRC_SAVE
        ld a,(svg)
        or a
        jr z,.plain
    ENDIF
    IFDEF SD_CRC7
        push bc
        push de
        ld d,0              ; the CRC7, in bits 7-1
        ld b,5
.s:     ld a,(hl)
        inc hl
        ld e,a
        xor d
        ld c,8
.i:     add a,a
        jr nc,.n
        xor $12             ; x^7 + x^3 + 1, one bit to the left
.n:     dec c
        jr nz,.i
        ld d,a
        ld a,e
        call SPIX
        djnz .s
        ld a,d
        or 1
        call SPIX
        inc hl
        pop de
        pop bc
      IFDEF SD_CRC_SAVE
        jr .sent
.plain: ld b,6
.q:     ld a,(hl)
        inc hl
        call SPIX
        djnz .q
.sent:
      ENDIF
    ELSE
        ld b,6
.s:     ld a,(hl)
        inc hl
        call SPIX
        djnz .s
    ENDIF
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
    IFNDEF PLANT_NOBUSYWAIT ; planted fault (tests): CMD0 sent to a card that is still writing
        ; a card that a reset left writing holds its data line low. CMD0 would end that write and can damage the card's data (SD 3.01, 7.2.4): wait for it, at most 60 frames. A card that is free costs one byte.
        call SDSEL
        ld a,(frames)
        ld d,a
.bz:    ld a,$FF
        call SPIX
        inc a
        jr z,.free
        ld a,(frames)
        sub d
        cp 60
        jr c,.bz
.free:  call SDDES
    ENDIF
        ld e,$FF            ; the flush's first byte: $FF, then $FE, then 0: no more
.again: ld b,10
.c0:    push bc
        ld hl,CMD0
        call SDCE
        pop bc
        cp 1
        jr z,.o0
        djnz .c0
        ld d,a              ; no answer: the card may wait for the rest of a block that a reset cut off
        ld a,e
        or a
        jr z,.none
        call SDFLUSH
        ld a,e
        cp $FF
        ld e,$FE            ; once more with $FE first (a card that had its write command and still waits for the data token)
        jr z,.again
        ld e,0
        jr .again
.none:  ld a,d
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
    IFDEF SD_CRC
        ld hl,CMD59ON       ; CRC on before anything is written: a block cut off by a reset then ends in a wrong CRC and the old sector stays
        call SDCE
        or a
        jp nz,E_NOCRC
    ELSE
        ld hl,CMD59OFF      ; a card may still have CRC on from a program that wrote to it: RDSEC sends none
        call SDCE
    ENDIF
        ret

; A card left in the middle of a write by a reset waits for the rest of its data block and takes whatever comes as data (CMD0 too: so it gets no answer). Give it E and then $FF until the block must be over, and until it lets go of its
; data line (8 x $FF in a row; a card that is still writing holds it low: up to 65,536 bytes, about 1.3 s). With CRC on the block it ends like this is refused.
SDFLUSH:
    IFDEF PLANT_NOFLUSH     ; planted fault (tests): no recovery
        ret
    ENDIF
        call SDSEL
        ld a,e
        call SPIX
        ld bc,530
.a:     ld a,$FF
        call SPIX
        dec bc
        ld a,b
        or c
        jr nz,.a
        ld d,8
        ld bc,0
.b:     ld a,$FF
        call SPIX
        cp $FF
        jr z,.f
        ld d,9
.f:     dec d
        jr z,.e
        dec bc
        ld a,b
        or c
        jr nz,.b
.e:     jp SDDES
        db 0                ; layout: keeps what follows off the DD/FD byte pair the boot build refuses
    IFDEF SD_CRC_SAVE
        db 0,0              ; (the same, with the CRC7 above)
    ENDIF

WAITF:  ld hl,frames
        ld a,(hl)
.w:     halt
        cp (hl)
        jr z,.w
        ret

