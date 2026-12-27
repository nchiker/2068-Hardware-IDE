; Ours (storage S0). One sector read. Moved unchanged out of boot.asm (fpga/STORAGE_BRIEF.md 8); the boot image is the same byte for byte.
; The includer supplies the variables (equates) and the failure labels (E1-E5, WAITF and so on).
; read sector (sec) to HL (rmode 0) or to port CF (rmode 1); CF set on error
RDSEC:
    IFDEF RD_TWICE          ; boot.asm's Setup save (setup.inc RDTWICE)
        ld a,(svg)
        or a
        jp nz,RDTWICE
RDONCE:
    ENDIF
        push hl
        ld a,(mnt)              ; the start-up and the mount stop after 120 frames in all (4.1; frames counts from ACMD41)
        or a
        jr z,.go
        ld hl,(frames)
        ld de,120
        or a
        sbc hl,de
        jp nc,E2
.go:    ld a,(ccs)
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
        jr .cmd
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
.cmd:   ld a,$51
        ld (cmdbuf),a
        ld a,1
        ld (cmdbuf+5),a
        ld hl,cmdbuf
        call SDC
        or a
        jr nz,.bad
        ld hl,(frames)
        ld a,l
        ld (tmo),a
.t:     ld a,$FF
        call SPIX
        cp $FF
        jr nz,.got
        ld a,(frames)
        ld hl,tmo
        sub (hl)
        cp 6
        jr c,.t
        jr .bad
.got:   cp $FE
        jr nz,.bad
        pop hl
        ld c,$C1
        ld d,$FF
        ld e,2
        ld a,(rmode)
        or a
        jr nz,.pc
.m:     ld b,0
.m1:    out (c),d
        in a,(c)
        ld (hl),a
        inc hl
        djnz .m1
        dec e
        jr nz,.m
        jr .crc
.pc:    ld b,0
.p1:    out (c),d
        in a,(c)
        out ($CF),a
        djnz .p1
        dec e
        jr nz,.pc
.crc:   ld a,$FF
        call SPIX
        ld a,$FF
        call SPIX
        call SDDES
        or a
        ret
.bad:   call SDDES
        pop hl
        jp E3

