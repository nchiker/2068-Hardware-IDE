; Before go ($64 bit 1) is turned off, by *sprite, *hide (bank F0) and *sprites (bank F2). Turning it off drops a change the
; chip has not taken yet, so a loop whose statement starts before line 39 and ends after it could drop every pass's change.
; spwait: while go is set by an earlier frame's statement and line 39 (where the chip takes it) is still to come, wait.
; "With flip" too: *flip returns before line 39. At most 39 lines. A change made in this frame is not waited for: the
; statements of one pass share it and are shown together. spstamp, with go off, notes the frame for the go that follows,
; in the spare byte 6 of sprite 63's record ($61 keeps it; *sprite and *hide on 63 leave it).
SPW_SPRITE equ $60
SPW_DATA   equ $61
SPW_CONTROL equ $64
SPW_FRAME  equ $65
SPW_LINE   equ $66              ; the line being displayed: $66 low, $67 high
SPW_LATCH  equ 39               ; the line at whose start the chip takes a change
SPW_AT     equ 63               ; the sprite whose record holds the frame

; Keeps BC, DE, HL. Chooses a sprite: call it before choosing the one to write.
spwait: push bc
        ld a,SPW_CONTROL
        call getreg
        bit 1,a
        jr z,.done
        call spstampat
        in a,(DATA)             ; the frame go was set in
        ld c,a
        ld a,SPW_FRAME
        call getreg
        cp c
        jr z,.done
.line:  ld a,SPW_LINE
        call getreg             ; (reading the low byte holds the high one)
        ld c,a
        ld a,SPW_LINE+1
        call getreg
        or a
        jr nz,.done
        ld a,c
        cp SPW_LATCH
        jr c,.line
.done:  pop bc
        ret

; Keeps BC, DE, HL.
spstamp:
        push bc
        ld a,SPW_FRAME
        call getreg
        ld c,a
        call spstampat
        ld a,c
        out (DATA),a
        pop bc
        ret

; The data register at byte 6 of the stamp's record. Uses A, B.
spstampat:
        ld a,SPW_SPRITE
        out (SELECT),a
        ld a,SPW_AT
        out (DATA),a
        ld a,SPW_DATA
        out (SELECT),a
        ld b,6
.skip:  in a,(DATA)
        djnz .skip
        ret
