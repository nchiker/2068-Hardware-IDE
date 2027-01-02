; Doubling a picture's rows by the engine's copy (command 5): each line just written is copied to the one below it,
; while the CPU writes the next. Shared by ROTOR and TUNNEL. The copy is 256 x 1, in window 0, on the drawn picture.
dbl_init:
        REG $4A,0
        REG $53,0
        REG $50,0
        SELREG $51
        ld hl,dbl_par
        ld bc,$1000+DAT
        otir
        ret
dbl_par: dw 0,0,256,1,0,0
        db 0,0,0,0

; A = the line to copy to the next one
dbl_row:
        ld e,a
        REG $50,2
        SELREG $51
        ld a,e
        out (DAT),a
        xor a
        out (DAT),a
        REG $50,10
        SELREG $51
        ld a,e
        inc a
        out (DAT),a
        xor a
        out (DAT),a
        REG $52,5
        ret

; show the drawn picture two video frames or more after the last one, calling SERVICE while waiting; returns after the
; switch. (FW_FLIP, with the service in its waits.)
        MACRO FLIP30
.w:     call service
        ld a,(lframe)
        ld hl,flipped
        sub (hl)
        jr z,.w
        ld a,(F_DRAWN)
        ld c,a
        REG $46,c
.w2:    call service
        SELREG $52
        in a,(DAT)
        and $20
        jr nz,.w2
        IFDEF FLIPBORDER            ; (the part's own: its border shows at once, so it goes first)
        call border
        ENDIF
        ld a,(F_DRAWN)
        xor 1
        ld (F_DRAWN),a
        ld c,a
        REG $47,c
        ld a,c
        or a
        jr z,.v
        ld a,24
.v:     ld (F_VBASE),a
        ld c,a
        REG $48,c
        call service
        ld a,(lframe)
        ld (flipped),a
        ENDM

; Z clear (and lframe one more) if the beam has passed line 39 since the last call: a new video frame for sprites
; and pictures. To be called more often than once a frame.
b4_newframe:
        call b4_beam                ; HL = lines since 39
        ld de,(lastrel)
        ld (lastrel),hl
        or a
        sbc hl,de
        jr c,.new
        xor a
        ret
.new:   ld hl,lframe
        inc (hl)
        or 1
        ret
lastrel: dw 0
lframe:  db 0
flipped: db 0
