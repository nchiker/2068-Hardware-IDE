; Command bank $F0: the screen. Words and commands: docs/COMMANDS.md.
;   *put n     copy the screen into added-memory bank n
;   *get n     bring it back. A bank "*put" has not filled stops with "End of file", changing nothing.
;   *fill n    fill the screen's colour bytes with n (a small command the tests use)
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "lib.inc"
        include "window.inc"

SCREEN      equ $4000
SCREENBYTES equ 6912
MARKERBYTES equ 4               ; after a saved screen: says "*put" filled this bank
ATTRS       equ $5800
ATTRBYTES   equ 768

        BANKHEADER names, 1
        ASSERT $ == CLOSEENTRY
        jp chanclose            ; the close door (channels.inc)
        ASSERT $ == CHANOPEN
        jp chanopen             ; for other banks
        ASSERT $ == CHANSHUT
        jp chanshut
names:  db "put",0
        dw put
        db "get",0
        dw get
        db "fill",0
        dw fill
        db 0

; Read one number, end the statement, check that n is a fitted bank. Out: C = n.
        MACRO BANKNUMBER
        NUMBER
        call ends
        TAKEBYTE
        ld c,a
        ld a,BANKS
        call getreg
        ld b,a
        ld a,c
        cp b
        jp nc,refused
        ENDM

put:    BANKNUMBER
        ld h,0
        OPENWINDOW
        ld e,0                  ; DE = the window
        ld hl,SCREEN
        ld bc,SCREENBYTES
        ldir
copied: ld hl,marker            ; DE is just after the saved screen
        ld bc,MARKERBYTES
        ldir
        CLOSEWINDOW
        DONE

get:    BANKNUMBER
        ld h,0
        OPENWINDOW
        ld e,0
        ; Only from a bank that "*put" has filled. Look for the marker before anything is moved.
        push de
        ld a,d
        add a,high SCREENBYTES
        ld h,a
        ld l,low SCREENBYTES    ; HL = just after the saved screen
        ld de,marker
        ld b,MARKERBYTES
.look:  ld a,(de)
        cp (hl)
        jr nz,.done
        inc hl
        inc de
        djnz .look
.done:  pop de
        jr nz,empty             ; flags: from the last compare (INC and DJNZ leave Z alone)
        ld hl,SCREEN
        ex de,hl                ; from the window to the screen
        ld bc,SCREENBYTES
        ldir
        CLOSEWINDOW
        DONE
empty:  CLOSEWINDOW
        GOSTOCK ENDOFFILE       ; nothing has moved

fill:   NUMBER
        call ends
        TAKEBYTE
        ld hl,ATTRS
        ld de,ATTRS+1
        ld bc,ATTRBYTES-1
        ld (hl),a
        ldir
        DONE

marker: db "SCR1"
        include "channels.inc"
        WINDOWCODE
        FAILURES
        ASSERT $ <= GATE

        include "gate.inc"
        ds RETURNDOOR-$, $FF
        jp tobank               ; door 2 (only bank $F0 is ever entered)
        ASSERT $ == CHOUT
        jp chanout              ; a channel of ours: a character out (channels.inc)
        ASSERT $ == CHIN
        jp chanin               ; and in
        ds $4000-$, $FF
        SAVEBIN "bank-f0.bin", $2000, $2000
