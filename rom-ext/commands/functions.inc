; "@name", the functions (step J; docs/STEP_J_PLAN.md). In bank 0, above the gate. Needs motionmode and overlapping (bank-f0.asm).
; The way in: the function door (core/command-hw.js). Stock's evaluator met a character it does not know and raised "Nonsense"; the
; hardware brings this bank in at $0008. CH_ADD points at the character. On the stack: RST 8's return, then the evaluator's priority word.
; The hardware does so only when the character is "@". Ours only when a name of the table below follows it; anything else goes back to $0008
; with every register and the stack as they came: the words door (CAT, ERASE...) or stock takes it from there.
; The way back: the value on the calculator's stack, FLAGS bit 6 set (a number), B = 0, on at stock's operator test (OPTEST). With B not 0
; a "(" after the function would be taken as an operator.
; While a line is only being CHECKED (a typed line, a VAL string, an INPUT answer): the same path and the arguments checked, but NOTHING
; goes on the calculator's stack (a value left there would stay under the real one inside VAL) and no hardware is asked.
; A function reads all its arguments before it asks any hardware (an argument may be a function too), and keeps no pointer into the line
; across NUMBER, which can move the line. Written for TS2068 Hardware Lab (MIT).
SPEEDINUSE equ $08              ; the register: 0-3 for 1, 2, 4, 8 times (0 while a tape plays)

fnentry:
        push af
        push bc
        push de
        push hl
        ld hl,(CHADD)
        ld a,(hl)
        cp '@'
        jr nz,fnnot
        ld de,fnnames           ; name, 0, routine; a 0 ends the table
.name:  ld a,(de)
        or a
        jr z,fnnot              ; no such function
        ld hl,(CHADD)
        inc hl                  ; the name starts straight after the "@"
.letter:
        ld a,(hl)
        or $20                  ; capital or small
        ex de,hl
        cp (hl)
        ex de,hl
        jr nz,.skip
        inc hl
        inc de
        ld a,(de)
        or a
        jr nz,.letter
        ld a,(hl)               ; the typed name must end here: no further letter
        or $20
        sub 'a'
        cp 26
        jr c,.skip
        inc de                  ; DE = where the routine's address is. HL = what follows the name.
        bit 7,(iy+1)            ; checking a line: the name in capitals, as "*" words are
        jr nz,.asis
        ld c,l                  ; where the name ends (a name is shorter than 256 letters)
        ld hl,(CHADD)
        inc hl
.capital:
        res 5,(hl)
        inc hl
        ld a,l
        cp c
        jr nz,.capital
.asis:  ld (CHADD),hl
        ex de,hl
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the routine
        ld hl,10
        add hl,sp
        ld sp,hl                ; drop our four registers and the error: the priority word is on top again
        push de
        rst $18                 ; past any spaces
        ret                     ; into the function: A = the character that follows the name
.skip:  ld a,(de)               ; past this name's 0 and its routine
        inc de
        or a
        jr nz,.skip
        inc de
        inc de
        jr .name

fnnot:  pop hl
        pop de
        pop bc
        pop af
        GOSTOCK ERRENTRY

fnnames:
        db "hit",0              ; the ones a game asks every frame first
        dw fnhit
        db "speed",0
        dw fnspeed
        db 0

; A function with no argument: "()" is stepped over. Any other "(" stays for stock, which refuses it. In: A = the character here.
fnnothing:
        cp '('
        ret nz
        ld hl,(CHADD)
        push hl
        rst $20
        cp ')'
        jr z,.empty
        pop hl
        ld (CHADD),hl
        ret
.empty: rst $20
        pop hl
        ret

; "(" before the first argument. In: A = the character here.
fnopen: cp '('
        jp nz,nonsense
        rst $20
        ret
; ")" after the last.
fnclose:
        rst $18
        cp ')'
        jp nz,nonsense
        rst $20
        ret

; @speed: the CPU speed in use, 1, 2, 4 or 8.
fnspeed:
        call fnnothing
        bit 7,(iy+1)
        jr z,fnback
        ld a,SPEEDINUSE
        call getreg
        ld b,a
        inc b
        ld a,$80
.times: rlca
        djnz .times

; A = the value (running only).
fnbyte: call stka_sub
; The value is where it belongs (or, checking, nowhere): back into the evaluator.
fnback: set 6,(iy+1)            ; FLAGS: a number
        ld bc,0
        GOSTOCK OPTEST

; @hit(n,m): 1 if sprites n and m, both shown, overlap now, else 0 (as *hit).
fnhit:  call fnopen
        NUMBER
        COMMA
        NUMBER
        call fnclose
        bit 7,(iy+1)
        jr z,fnback
        TAKEBYTE                ; m
        cp 64
        jp nc,outofrange
        push af
        TAKEBYTE                ; n
        cp 64
        jp nc,outofrange
        pop de
        ld e,d                  ; E = m
        ld d,a                  ; D = n: the chip is asked in *hit's order
        call motionmode
        call overlapping
        ld a,c
        jr fnbyte
