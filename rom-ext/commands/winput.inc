; Step S2 (docs/STEP_S_PLAN.md): input from a window. Above the gate in bank F2, called only by the window driver.
; INPUT #n: stock's own editor keeps the line; this gives it one key at a time and shows the typing in the window, with
; "_" as the cursor. Only codes 32-127, DELETE, ENTER and STOP (on an empty line) reach the editor: a cursor key, EDIT or
; a keyword would put bytes in the line that the window does not show. INKEY$ #n: the last key pressed, nothing shown.
; In: HL = the record (its two bytes: the window number, and 1 while the cursor is shown). Out: as any channel's input.
CODE_STOPKEY equ $E2            ; STOP's one code (SYMBOL SHIFT and A)
CODE_LOCK    equ 6              ; CAPS SHIFT and 2
CODE_DOWN    equ 10             ; the editor's STOP during INPUT
CODE_DELETE  equ 12
winin:  ld de,RECDATA
        add hl,de               ; HL = the record's two bytes
        ld a,(SV_FLAGS)
        set 3,a                 ; letters, not keywords
        ld (SV_FLAGS),a
        push hl
        call isinput
        pop hl
        jr z,.input
        inc hl
        ld (hl),0
        jp winkey
.input: inc hl
        ld a,(hl)
        ld (hl),1
        dec hl
        or a
        call z,wcursor
        call winkey
        ret nc                  ; none yet (Z)
        cp ENTER
        jr z,.enter
        cp CODE_DELETE
        jr z,.delete
        cp CODE_STOPKEY
        jr z,.stop
        cp ' '
        jr c,.none
        cp $80
        jr nc,.none
        cp '"'
        jr nz,.char
        ld a,(FLAGX)
        and $C0                 ; a string without LINE already has its quote marks
        jr z,.none
        ld a,'"'
.char:  push af
        call wemit
        call wcursor
        pop af
        scf
        ret
.delete:
        call atstart
        jr z,.none              ; nothing of ours to delete: the editor would damage the line's quote marks
        call wunshow
        ld a,8
        call wemit
        call wcursor
        ld a,CODE_DELETE
        scf
        ret
.enter: call wunshow
        ld a,ENTER
        call wemit
        inc hl
        ld (hl),0
        ld a,ENTER
        scf
        ret
.stop:  call atstart
        jr nz,.none
        call wunshow
        inc hl
        ld (hl),0
        ld a,CODE_DOWN
        scf
        ret
.none:  xor a
        ret

; The last key, if one has been pressed since it was last taken: carry and A; else no carry, Z. CAPS LOCK is done here.
winkey: ld a,(SV_FLAGS)
        bit 5,a
        jr z,.none
        res 5,a
        ld (SV_FLAGS),a
        ld a,(LASTK)
        cp CODE_LOCK
        jr z,.lock
        scf
        ret
.lock:  ld a,(SV_FLAGS2)
        xor 8
        ld (SV_FLAGS2),a
.none:  xor a
        ret
; Z if the editor's cursor is at the start of what is typed (a string without LINE starts after its first quote mark).
atstart:
        push hl
        ld a,(FLAGX)
        and $C0
        ld hl,(WORKSP)
        jr nz,.cmp
        inc hl
.cmp:   ld de,(KCUR)
        or a
        sbc hl,de
        pop hl
        ret
; The cursor: "_", and back onto it. Taken away: a space, and back. HL = the window's byte; kept.
wcursor:
        ld a,'_'
        jr wmark
wunshow:
        ld a,' '
wmark:  call wemit
        ld a,8
; The character A in the window whose number is at HL. A code that PRINT left waiting for its value is forgotten. Keeps HL.
wemit:  push hl
        ld e,a
        ld a,(hl)
        push de
        call chipon             ; D = the program's register set
        ld c,0
        ld a,R_WAITING
        call recput
        pop bc                  ; C = the character
        ld a,c
        push de
        call wchar
        pop de
        call chipoff
        pop hl
        ret
        ISINPUTSUB
