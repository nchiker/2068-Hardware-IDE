; What B4's scenes (DOTS, ROTOR, TUNNEL, BURST) share: the part's time, the figures, small helpers.
; Figures: RESULT+0 (2) the most lines a picture took from its flip's frame (line 39), RESULT+2 (2) frames missed,
; RESULT+4 (2) pictures.
; Include after the part's three jumps. T0 (frames, default 0) starts the scene later, for the bench's later pictures.

        IFNDEF T0
        DEFINE T0 0
        ENDIF

; HL = frames since the part began (+T0), never past LAST
b4_time:
        ld hl,(F_NOW)
        ld de,(F_BEGIN)
        or a
        sbc hl,de
        ld de,T0
        add hl,de
        ret

; A = the frame counter, HL = lines since line 39 (0-261). Keeps BC, DE.
b4_beam:
        SELREG $66
        in a,(DAT)
        ld l,a
        SELREG $67
        in a,(DAT)
        and 1
        ld h,a
        push de
        ld de,-39
        add hl,de
        jr c,.same
        ld de,262
        add hl,de
.same:  pop de
        SELREG $65
        in a,(DAT)
        ret

b4_initfig:
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+2),hl
        ld (RESULT+4),hl
        xor a
        ld (b4_seen),a
        SELREG $65
        in a,(DAT)
        ld (b4_f0),a
        ret

; before the flip: the lines this picture took
b4_done:
        ld a,(b4_seen)
        cp 3
        ret c                       ; the first pictures are the way in
        call b4_beam                ; A frame, HL lines
        ld de,(b4_f0)
        sub e                       ; whole frames since the flip's
        ld b,a
        ld de,223                   ; a line before 39 counts in the frame before
        push hl
        or a
        sbc hl,de
        pop hl
        jr c,.mul
        ld a,b
        or a
        jr z,.mul
        dec b
.mul:   ld de,262
        inc b
        jr .in
.add:   add hl,de
.in:    djnz .add
        ld de,(RESULT+0)
        or a
        sbc hl,de
        ret c
        add hl,de
        ld (RESULT+0),hl
        ret

; after FW_FLIP; C = frames a picture should take
b4_flipped:
        call b4_beam
        ld hl,b4_f0
        ld b,(hl)
        ld (hl),a
        sub b
        ld b,a                      ; frames since the last flip
        ld hl,(RESULT+4)
        inc hl
        ld (RESULT+4),hl
        ld a,(b4_seen)
        cp 3
        jr nc,.count
        inc a
        ld (b4_seen),a
        ret
.count: ld a,b
        sub c
        ret c
        ret z
        ld e,a
        ld d,0
        ld hl,(RESULT+2)
        add hl,de
        ld (RESULT+2),hl
        ret

b4_f0:   db 0,0
b4_seen: db 0

; PROFILE: the line since 39 at a stage, into RESULT+8+2n
        MACRO MARK n
        IFDEF PROFILE
        push af
        push hl
        call b4_beam
        ld (RESULT+8+2*n),hl
        pop hl
        pop af
        ENDIF
        ENDM

; HL = first of 3 bytes (red, green, blue), A = entry
b4_entry:
        push af
        SELREG $42
        pop af
        out (DAT),a
        SELREG $43
        ld c,DAT
        outi
        outi
        outi
        ret
