; Ours, MIT. F8 board check 5: the first read-back of the command banks (bank 2 of the SDRAM) through the gateway, with interrupts off.
; For n = 0 to the bank count ($35, one past the last bank) it shows bank n over slot 1 ($2000-$3FFF) with $32, adds the 8,192 bytes into a 16-bit sum
; (mod 65,536) kept at TABLE + 2n, then shows no bank ($32 = $FF) and returns to BASIC. DI: the frame interrupt's IM 1 routine must not run with a bank over $2000-$3FFF.
        DEVICE ZXSPECTRUM48
        ORG 32768
TABLE   EQU 36864
start:  di
        ld a,$35
        out ($27),a
        in a,($2F)
        ld (cnt),a
        xor a
        ld (n),a
loop:   ld a,$32
        out ($27),a
        ld a,(n)
        out ($2F),a
        ld hl,$2000
        ld de,0
sum:    ld a,(hl)
        add a,e
        ld e,a
        adc a,d
        sub e
        ld d,a
        inc hl
        ld a,h
        cp $40
        jr nz,sum
        ld hl,TABLE
        ld a,(n)
        add a,a
        ld c,a
        ld b,0
        add hl,bc
        ld (hl),e
        inc hl
        ld (hl),d
        ld a,(n)
        inc a
        ld (n),a
        ld b,a
        ld a,(cnt)
        inc a
        cp b
        jr nz,loop
        ld a,$32
        out ($27),a
        ld a,$FF
        out ($2F),a
        ei
        ret
cnt:    db 0
n:      db 0
        SAVEBIN "gateway-readback.bin", start, $-start
