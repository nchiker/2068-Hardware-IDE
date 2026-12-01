; SPIKE (throwaway). SCLD 2 step B, S1: the screen bank, shown in slot 1 only while a hook runs (the fallback of
; SCLD2_PLAN.md section 10, change 6). It is a command bank with no names, because the "*" gate tries every bank.
; Addresses in the second HOME come from the build: GOEND, EXITOUT (= TAIL-2), ATTBYT, LINEADDR ($09D6), POSTRET.
        DEVICE NOSLOT64K
        include "lib.inc"

LINK    equ $45                 ; SCLD 2: bit 0 watch, bit 2 second ROM, bit 3 hold
HOLD    equ 8
REGSET  equ $4A                 ; bit 0: the ROM's register set
PINDEX  equ $50
PDATA   equ $51
COMMAND equ $52
LETTER  equ 10                  ; command 10: the complete letter, parameters 16-28
COPY    equ 5                   ; command 5: copy x,y,w,h to to-x,to-y
PFLAG   equ $5C91
OFLAGS  equ 1                   ; FLAGS, from IY
PR      equ 1                   ; FLAGS bit 1: printing to the printer
STOCKBANK equ $FF

        BANKHEADER names, 1
names:  db 0

; C: which hook. On the stack: the program's chosen register (as AF), then the hook's return address.
dispatch:
        ld a,c
        or a
        jr z,pre
        dec a
        jr z,post
        dec a
        jp z,scroll
; 3, from $097B: stock has moved the lines. Let the watch draw again; stock then clears the bottom line itself.
        call holdoff
        ld b,1                  ; what $097D did
        jr exit

; 0, from $06D0, before stock writes the 8 lines. DE and HL are in use; only A and the flags may change.
pre:    bit PR,(iy+OFLAGS)
        jr nz,exit              ; the printer: nothing for the chip
        ld a,LINK
        out (SELECT),a
        in a,(DATA)
        or HOLD
        out (DATA),a
        ; fall into exit
exit:   ld a,SLOT1
        out (SELECT),a
        ld a,STOCKBANK
        jp EXITOUT

holdoff:
        ld a,LINK
        out (SELECT),a
        in a,(DATA)
        and ~HOLD & $FF
        out (DATA),a
        ret

; 1, from $0700. Stack: chosen register, 8 pattern bytes (first on top), the display file address, then stock's.
post:   pop de                  ; D = the program's chosen register
        ld a,REGSET
        out (SELECT),a
        in a,(DATA)
        ld e,a                  ; E = the program's register set
        ld a,1
        out (DATA),a
        ld a,PINDEX
        out (SELECT),a
        ld a,16
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld hl,0
        add hl,sp
        ld bc,8*256+DATA
        otir                    ; parameters 16-23: the pattern
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld sp,hl                ; pattern and address off the stack
        push de
        ld h,b
        ld l,c
        call ATTBYT             ; as stock does at $0700: A = the colour byte, HL = where it went
        ld c,a
        ld a,l
        and $1F
        out (DATA),a            ; 24: column
        add hl,hl
        add hl,hl
        add hl,hl
        ld a,h
        and $1F
        out (DATA),a            ; 25: row
        ld a,c
        and $40
        rrca
        rrca
        rrca
        ld b,a                  ; 8 with BRIGHT: colours 8-15, as the stock view shows them
        ld a,c
        and 7
        or b
        out (DATA),a            ; 26: ink
        ld a,c
        rrca
        rrca
        rrca
        and 7
        or b
        out (DATA),a            ; 27: paper
        ld a,c
        rrca
        rrca
        rrca
        rrca
        and $0C
        ld b,a                  ; flags 2 BRIGHT, 3 FLASH
        ld a,(PFLAG)
        ld h,a
        rrca
        rrca
        and 1
        or b
        ld b,a                  ; flag 0 INVERSE (PFLAG bit 2)
        ld a,h
        and 1
        add a,a
        or b
        out (DATA),a            ; 28: flags, with 1 OVER (PFLAG bit 0)
        ld a,COMMAND
        out (SELECT),a
        ld a,LETTER
        out (DATA),a
        pop de
        ld a,REGSET
        out (SELECT),a
        ld a,e
        out (DATA),a            ; the program's register set again
        call holdoff
        ld hl,POSTRET           ; on with stock at $0703
        push hl
        push de                 ; TAIL takes D: the chosen register
        jp exit

; 2, from $093B (SCRLB): scroll the bottom B lines up one. Tell the chip first, then hold while stock moves them.
; B must survive; the rest may change.
scroll: ld a,REGSET
        out (SELECT),a
        in a,(DATA)
        ld e,a
        ld a,1
        out (DATA),a
        ld a,PINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld c,DATA
        xor a
        out (c),a
        out (c),a               ; 0-1: x 0
        ld a,24
        sub b
        add a,a
        add a,a
        add a,a
        out (c),a               ; 2: y = first line moved
        ld d,a
        xor a
        out (c),a               ; 3
        out (c),a               ; 4: width 256
        inc a
        out (c),a               ; 5
        ld a,b
        add a,a
        add a,a
        add a,a
        out (c),a               ; 6: height, B lines
        xor a
        out (c),a               ; 7
        out (c),a               ; 8: to-x 0
        out (c),a               ; 9
        ld a,d
        sub 8
        out (c),a               ; 10: to-y, one line up (negative when B = 24: clipped)
        sbc a,a
        out (c),a               ; 11
        ld a,COMMAND
        out (SELECT),a
        ld a,COPY
        out (DATA),a
        ld a,REGSET
        out (SELECT),a
        ld a,e
        out (DATA),a
        ld a,LINK
        out (SELECT),a
        in a,(DATA)
        or HOLD
        out (DATA),a
        call LINEADDR           ; what $093B did
        jp exit
CODEEND:
        ASSERT $ <= GATE
        ds GATE-$, $FF
        include "gate.inc"
        ds GOEND-$, $FF
        jp dispatch
        ds EXITOUT-$, $FF
        out (DATA),a            ; the next instruction is the second HOME's TAIL
        ds $4000-$, $FF
        SAVEBIN "bank-f2.bin", $2000, $2000
