; *window in modes 1-6 (step D4), in bank F0. Needs bigchip.inc.
; ---- *window #n,left,top,width,height ----------------------------------------------------------------------------
; Every mode reads the statement here; mode 0 then reports "J Invalid I/O device" (bank F2 no longer has *window). The
; window's channel has this bank's driver (bigdrv.inc), which is cheaper for a plain letter than bank F2's.
R_INK     equ 6
R_PAPER   equ 7
R_FLAGS   equ 8
R_WAITING equ 9
R_SPACE   equ 11
SCROLLS   equ $10
FIRSTWIN  equ 2
LASTWIN   equ 7
LETTER_W  equ 'w'
bigwindow:
        HASH
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call ends
        TAKEBYTE
        push af                 ; height
        TAKEBYTE
        push af                 ; width
        TAKEBYTE
        push af                 ; top
        TAKEBYTE
        push af                 ; left
        TAKEBYTE                ; the stream
        cp 4
        jp c,refused            ; 0-3 are stock's
        cp 16
        jp nc,outofrange
        ld c,a
        ld a,VMODE
        call getreg
        or a
        jp z,refused            ; mode 0 has no windows: "J Invalid I/O device", after the statement was read
        pop af
        ld l,a                  ; L = left
        pop af
        ld h,a                  ; H = top
        pop af
        ld e,a                  ; E = width
        pop af
        ld d,a                  ; D = height
        ; The place: 1 cell at least, inside the picture: 32 columns (modes 1, 2) or 64; 24 rows or 48 (modes 5, 6).
        ld a,VMODE
        call getreg
        cp 3
        ld b,32+1
        jr c,.cols
        ld b,BIGCOLS+1
.cols:  ld a,e
        or a
        jp z,outofrange
        add a,l
        jp c,outofrange
        cp b
        jp nc,outofrange
        ld a,VMODE
        call getreg
        cp 5
        ld b,SMALLROWS+1
        jr c,.rows
        ld b,SMALLROWS*2+1
.rows:  ld a,d
        or a
        jp z,outofrange
        add a,h
        jp c,outofrange
        cp b
        jp nc,outofrange
        push hl                 ; left, top
        push de                 ; width, height
        ; Which window: the stream's own if it is one already, else the first closed one.
        ld a,c
        push bc
        FARCALL 2,F2_STREAMREC
        pop bc
        jr z,.have
        ld b,FIRSTWIN
.find:  ld a,b
        push de
        call chipon
        ld a,R_WIDTH
        call recget
        push af
        call chipoff
        pop af
        pop de
        or a
        jr z,.found
        inc b
        ld a,b
        cp LASTWIN+1
        jr c,.find
        jp refused              ; all six in use
.found: ld a,b
.have:  ; A = the window, C = the stream. Put the stream on a channel "w" of this bank's driver, the window in its record.
        push af
        ld l,a
        ld h,0
        ld a,c
        ld c,LETTER_W
        ld b,BANK
        ld de,bigdriver
        call CHANOPEN      ; a stream already a window: its old channel closed first (its window freed)
        pop af
        call chipon             ; D = the program's register set
        pop hl                  ; L = width, H = height
        pop bc                  ; C = left, B = top
        push de
        ld a,R_LEFT
        call recput
        ld c,b
        ld a,R_TOP
        call recput
        ld c,l
        ld a,R_WIDTH
        call recput
        ld c,h
        ld a,R_HEIGHT
        call recput
        ld a,(ATTRP)            ; its colours to start with: the permanent ones
        and 7
        ld c,a
        ld a,R_INK
        call recput
        ld a,(ATTRP)
        rrca
        rrca
        rrca
        and 7
        ld c,a
        ld a,R_PAPER
        call recput
        ld c,SCROLLS
        ld a,R_FLAGS
        call recput
        ld c,0
        ld a,R_WAITING
        call recput
        ld a,R_SPACE
        call recput
        ld a,CLEARCMD           ; cleared to its paper, cursor at the top left
        call chipcmd
        pop de
        call chipoff
        DONE
; Byte A of the selected window's record := C. Keeps BC, DE, HL.
recput: push bc
        ld b,VRINDEX
        ld c,a
        call setreg
        pop bc
        push bc
        ld b,VRDATA
        call setreg
        pop bc
        ret

