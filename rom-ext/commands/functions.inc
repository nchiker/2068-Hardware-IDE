; "@name", the functions (step J; docs/STEP_J_PLAN.md). In bank 0, above the gate. Needs motionmode, overlapping, gathertouches and
; keeptouches (bank-f0.asm).
;   @key(n)    1 while new key n (0-30) is held, else 0 (step Q; core/keyboard.js, registers $20-$23)
;   @touch(n)  sprite n (0-63): 0 none, 1 it touched a sprite, 2 the picture, 3 both, since last asked. The others' are kept.
;   @hit(n,m)  1 if sprites n and m, both shown, overlap now, else 0
;   @frames    stock's frame counter, all 24 bits
;   @speed     the CPU speed in use: 1, 2, 4 or 8        @max  the highest: the speed chosen in the app
;   @banks     added 8K memory banks fitted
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
SPEEDMOST  equ $09              ; the same, for the speed chosen in the app
BANKSLOW   equ $1D              ; added 8K banks fitted, two registers (0 with no added memory)
BANKSHIGH  equ $1E
KEYSFIRST  equ $20              ; the new keys, a bit each: key n is bit (n and 7) of register $20 + n/8
KEYCONTROL equ $24              ; bit 0: the new keys press no stock key (*keys)
NEWKEYS    equ 31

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
        db "key",0              ; the ones a game asks every frame first
        dw fnkey
        db "touch",0
        dw fntouch
        db "hit",0
        dw fnhit
        db "frames",0
        dw fnframes
        db "speed",0
        dw fnspeed
        db "max",0
        dw fnmax
        db "banks",0
        dw fnbanks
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

;  A := 1 shifted left B-1 times (B 1-8). Uses B.
fnbit:  ld a,$80
.up:    rlca
        djnz .up
        ret

; @speed and @max.
fnspeed:
        call fnnothing
        ld c,SPEEDINUSE
        jr fntimes
fnmax:  call fnnothing
        ld c,SPEEDMOST
fntimes:
        bit 7,(iy+1)
        jr z,fnback
        ld a,c
        call getreg
        ld b,a
        inc b
        call fnbit

; A = the value (running only).
fnbyte: call stka_sub
; The value is where it belongs (or, checking, nowhere): back into the evaluator.
fnback: set 6,(iy+1)            ; FLAGS: a number
        ld bc,0
        GOSTOCK OPTEST

; @banks: 0, 16 (128K added) ... up to the mapper's count.
fnbanks:
        call fnnothing
        bit 7,(iy+1)
        jr z,fnback
        ld a,BANKSLOW
        call getreg
        ld l,a
        ld a,BANKSHIGH
        call getreg
        ld h,a
        ld e,0
        jr fnlong

; @frames. The interrupt counts the low two bytes, then the third on a carry: read the third before and after, and again if it moved.
; No DI: a function must not turn a program's interrupts on.
fnframes:
        call fnnothing
        bit 7,(iy+1)
        jr z,fnback
.again: ld a,(FRAMES+2)
        ld e,a
        ld hl,(FRAMES)
        ld a,(FRAMES+2)
        cp e
        jr nz,.again

; E:HL (24 bits, running only) on the calculator's stack: a whole number up to 65535 in stock's short form (0, 0, low, high, 0), a bigger
; one as a floating point number (exponent, then four mantissa bytes with the sign in the top bit). A 0 is stacked first: that makes the room.
fnlong: push de
        push hl
        xor a
        call stka_sub
        pop hl
        pop de
        ld a,e
        or a
        jr z,.short
        ld b,$98                ; the exponent of a 24-bit number whose top bit is set
.up:    bit 7,e
        jr nz,.top
        add hl,hl
        rl e
        dec b
        jr .up
.top:   res 7,e                 ; positive
        ld c,l
        ld a,h
        ld hl,(STKEND)
        dec hl
        ld (hl),0
        dec hl
        ld (hl),c
        dec hl
        ld (hl),a
        dec hl
        ld (hl),e
        dec hl
        ld (hl),b
        jr fnback
.short: ld c,l
        ld a,h
        ld hl,(STKEND)
        dec hl
        dec hl
        ld (hl),a
        dec hl
        ld (hl),c
        jr fnback

; @touch(n): sprite n's two bits of the touches not yet told; they are told now, the other sprites' stay.
fntouch:
        call fnopen
        NUMBER
        call fnclose
        bit 7,(iy+1)
        jp z,fnback
        TAKEBYTE
        cp 64
        jp nc,outofrange
        ld c,a
        call motionmode
        ld a,CMDINDEX           ; a function runs inside a statement: the program's index into the command hardware's bytes is
        call getreg             ; put back below (the only function that moves it)
        push af
        push bc                 ; C = n
        ld hl,-16
        add hl,sp
        ld sp,hl
        call gathertouches      ; into the 16 bytes at SP
        ld hl,16
        add hl,sp
        ld c,(hl)
        ld a,c
        and 7
        inc a
        ld b,a
        call fnbit
        ld e,a                  ; E = n's bit in its byte
        ld a,c
        rrca
        rrca
        rrca
        and 7
        ld l,a
        ld h,0
        add hl,sp               ; HL = its byte of "touched a sprite"
        ld d,0                  ; D = the answer
        ld a,(hl)
        and e
        jr z,.nosprite
        set 0,d
.nosprite:
        ld a,e
        cpl
        and (hl)
        ld (hl),a
        ld bc,8
        add hl,bc               ; and of "touched the picture"
        ld a,(hl)
        and e
        jr z,.nopicture
        set 1,d
.nopicture:
        ld a,e
        cpl
        and (hl)
        ld (hl),a
        ld hl,0
        add hl,sp
        push de
        call keeptouches
        pop de
        ld hl,18
        add hl,sp
        ld sp,hl
        pop af
        ld c,a
        ld b,CMDINDEX
        call setreg
        ld a,d
        jp fnbyte

; @key(n): 1 while new key n is held.
fnkey:  call fnopen
        NUMBER
        call fnclose
        bit 7,(iy+1)
        jp z,fnback
        TAKEBYTE
        cp NEWKEYS
        jp nc,outofrange
        ld c,a
        rrca
        rrca
        rrca
        and 3
        add a,KEYSFIRST
        call getreg
        ld e,a                  ; E = the byte with its bit
        ld a,c
        and 7
        inc a
        ld b,a
        call fnbit
        and e
        jp z,fnbyte             ; A = 0
        ld a,1
        jp fnbyte

; @hit(n,m): 1 if sprites n and m, both shown, overlap now, else 0 (as *hit).
fnhit:  call fnopen
        NUMBER
        COMMA
        NUMBER
        call fnclose
        bit 7,(iy+1)
        jp z,fnback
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
        jp fnbyte
