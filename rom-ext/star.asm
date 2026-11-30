; Step 2b of docs/ROM_PLAN.md: one made-up command, "*fill n", reached with the stock ROM UNCHANGED.
;   *fill n      fill the screen's colour bytes with n (0-255). For the proof only: not a planned command.
; The name is the letters after the "*", capital or small. It ends at the first byte that is not a letter, so
; "*fill40" is "*fill 40" and "*filla" is another name. Spaces may stand after the "*", not inside the name.
; The invented hardware (core/star-hook.js) shows this bank at $2000-$3FFF and answers $0008-$000A with
; "JP $2000" when a statement started with something that is not a keyword, or when this bank asked for it
; (register CATCH). So two things arrive here: such a statement, and a stock routine we called, "returning" to
; $0008 or ending in an error. Stock refuses "*fill 5" as nonsense, both when the line is checked and when it
; runs. A name we know is taken over; anything else goes on to the stock handler exactly as stock's own first
; instructions would.
; LEAVEAT and POPAFRET come from the build: where the stock ROM happens to hold "RET" and "POP AF : RET".
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "names-stock.inc"

SELECT    equ $27
DATA      equ $2F
SLOT1     equ $11               ; the slot register for $2000-$3FFF
CATCH     equ $1C               ; 1 = bring this bank in at the next fetch at $0008
STOCKBANK equ $FF
BACK      equ $0002             ; marks "a routine we called has returned". RST 8 cannot leave this: no stock
                                ; byte at $0001 is RST 8 (the build checks)
ATTRS     equ $5800
ATTRBYTES equ 768
ENTER     equ $0D

; Call a stock routine with the whole stock ROM in place, then carry on after the macro. A, flags, HL and BC
; are not passed in. What the routine returns in registers and flags arrives unchanged. The stack is a list of where to
; go: each RET takes the next.
        MACRO CALLSTOCK routine
        ld a,CATCH
        out (SELECT),a
        ld a,1
        out (DATA),a
        ld hl,.after
        push hl
        ld hl,BACK
        push hl
        ld hl,$0008             ; where the routine returns: the hardware brings this bank back
        push hl
        ld hl,routine
        push hl
        jp leave
.after:
        ENDM

; Leave for a stock address with the whole stock ROM in place.
        MACRO GOSTOCK address
        ld hl,address
        push hl
        jp leave
        ENDM

        org $2000
entry:  push af
        push bc
        push de
        push hl
        ld hl,8
        add hl,sp
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = what was on top of the stack
        ld hl,BACK
        and a
        sbc hl,de
        jr nz,error
        pop hl
        pop de
        pop bc
        pop af
        inc sp                  ; drop the mark; INC SP keeps the flags
        inc sp
        ret                     ; carry on in this bank

; An error. DE = the address after the RST 8. Ours only if ALL of these hold. (An error inside a routine we
; called also comes here; it fails check 2, because our way back is what lies under it.)
error:  ld hl,NONSENSE+1        ; 1. the stock "Nonsense in BASIC"
        and a
        sbc hl,de
        jp nz,pass
        ld hl,10                ; 2. at the start of a statement: under it lies only "end of statement"
        add hl,sp
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld hl,ENDBTT
        and a
        sbc hl,de
        jp nz,pass
        ld a,c                  ; 3. the statement's first character (stock keeps it in C)
        cp '*'
        jp nz,pass
        ld hl,(CHADD)           ; 4. a name we know. CHADD is at the first character after the "*"
        ld de,NAME
letter: ld a,(hl)
        or $20                  ; capital or small
        ex de,hl
        cp (hl)
        ex de,hl
        jp nz,pass
        inc hl
        inc de
        ld a,(de)
        and a
        jr nz,letter
        ld a,(hl)               ; the name must end here: no further letter
        or $20
        sub 'a'
        cp 26
        jp c,pass
        ld (CHADD),hl           ; ours
        ld hl,10
        add hl,sp
        ld sp,hl                ; drop our saved registers and the error: "end of statement" is on top

        rst $18                 ; on to what follows the name, past any spaces
        CALLSTOCK TEM6
        ld hl,(CHADD)           ; the statement must end here
        ld a,(hl)
        cp ':'
        jr z,ended
        cp ENTER
        jr z,ended
        GOSTOCK NONSENSE
ended:  bit 7,(iy+1)            ; FLAGS: running, or only checking the line?
        jr nz,running
        pop hl                  ; checking: ENDTEM wants "end of statement" gone from the stack
        GOSTOCK ENDTEM          ; stock accepts the line and carries on
running:
        CALLSTOCK FP2A          ; carry: 256 or more. NZ: negative
        jr c,range
        jr z,fill
range:  GOSTOCK REPORTB
fill:   ld hl,ATTRS
        ld de,ATTRS+1
        ld bc,ATTRBYTES-1
        ld (hl),a
        ldir
        jp leave                ; to stock's end of statement, which is on top of the stack

; Not ours: do what the stock instructions at $0008 do, with every register as it arrived, and go on in stock.
pass:   pop hl
        pop de
        pop bc
        pop af
        ld hl,(CHADD)
        ld (XPTR),hl
        push hl
        ld hl,ERRORCODE
        ex (sp),hl              ; stack: the stock handler; HL as stock would have it
        jp leave

NAME:   db "fill",0

        ds LEAVEAT-14-$, $FF
; The way out. On top of the stack: where to go. A, the flags, BC, DE and HL arrive there unchanged.
; The instruction after the last OUT is read from the stock ROM: its RET, which goes to its "POP AF : RET".
        org LEAVEAT-14
leave:  push af
        push hl
        ld hl,POPAFRET
        ex (sp),hl
        ld a,SLOT1
        out (SELECT),a
        ld a,STOCKBANK
        out (DATA),a
        ASSERT $ == LEAVEAT
        ds $4000-$, $FF
        SAVEBIN "star.bin", $2000, $2000
