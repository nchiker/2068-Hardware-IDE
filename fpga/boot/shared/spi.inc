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
; HL -> 6 command bytes; returns A = R1 ($FF if none), CS left low
SDC:    call SDSEL
        ld a,$FF
        call SPIX
        ld b,6
.s:     ld a,(hl)
        inc hl
        call SPIX
        djnz .s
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
        ld b,10
.c0:    push bc
        ld hl,CMD0
        call SDCE
        pop bc
        cp 1
        jr z,.o0
        djnz .c0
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
        ret

WAITF:  ld hl,frames
        ld a,(hl)
.w:     halt
        cp (hl)
        jr z,.w
        ret

