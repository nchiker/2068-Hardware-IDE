; 2068 Leap, shared by the scenes at 30 pictures a second: the lines a picture took, then the flip, not before the
; second frame. The part gives: flipfr (db: $65 when the last picture was shown; init sets it), and sparkpoll (moves
; what runs at 60 when a new frame has begun), and preflip (called just before the flip). RESULT: +0 most lines, +2 frames missed, +4 pictures.
pace30: SELREG $66                  ; lines used since the switch at line 39: whole frames by $65, and the line
        in a,(DAT)
        ld l,a
        SELREG $67
        in a,(DAT)
        and 1
        ld h,a
        SELREG $65
        in a,(DAT)
        ld de,flipfr
        ex de,hl
        sub (hl)
        ex de,hl
        ld de,-39
        add hl,de
        or a
        jr z,.have
        ld de,262
.add:   add hl,de
        dec a
        jr nz,.add
.have:  bit 7,h                     ; (the frame count and the line read on two sides of a frame's start)
        jr nz,.nomax
        ld de,(RESULT+0)
        or a
        sbc hl,de
        jr c,.nomax
        add hl,de
        ld (RESULT+0),hl
.nomax:
.wait:  call sparkpoll
        SELREG $65
        in a,(DAT)
        ld hl,flipfr
        sub (hl)
        jr z,.wait
        cp 1
        jr nz,.flip
        SELREG $67
        in a,(DAT)
        and 1
        jr nz,.flip
        SELREG $66
        in a,(DAT)
        cp 45
        jr c,.wait
.flip:  call preflip             ; (what must be shown with the new picture)
        call FW_FLIP
        SELREG $65
        in a,(DAT)
        ld hl,flipfr
        ld b,(hl)
        ld (hl),a
        sub b
        sub 2                       ; frames missed
        jr c,.none
        ld e,a
        ld d,0
        ld hl,(RESULT+2)
        add hl,de
        ld (RESULT+2),hl
.none:  ld hl,(RESULT+4)
        inc hl
        ld (RESULT+4),hl
        ret
