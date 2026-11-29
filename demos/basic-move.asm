; basic-move: two new BASIC commands with NO ROM change, the way the Technical Manual suggests (ON ERR):
;   MOVE "PUT",n    copy the screen into added-memory bank n
;   MOVE "GET",n    bring it back
; The stock ROM accepts these lines when entered and stops with "invalid I/O device" when it runs them. The
; BASIC error handler then calls this code, which reads the failed statement, does the work, and moves ERRS on
; one so that ON ERR CONTINUE carries on AFTER the statement instead of failing on it again.
; USR returns 1 when done; 0 when this was not our command, so BASIC can report the error.
; n can be any numeric expression (a number, a variable, a sum). The ROM's own routines read it.
; Written for TS2068 Hardware Lab (MIT).  Build: node demos/basic-tape.mjs

PROG    equ $5C53
ERRC    equ $5CB8               ; line of the failed statement
ERRS    equ $5CBA               ; its number within the line, from 1
ERRT    equ $5CBB               ; error code + 1
BADDEVICE equ $13               ; "invalid I/O device"
SLOT5   equ $15
BANKS   equ $18
WINDOW  equ $A000
SCREEN  equ $4000
SCREENBYTES equ 6912

T_MOVE  equ $D1
T_THEN  equ $CB
T_REM   equ $EA
NUMBER  equ $0E                 ; marks the 5-byte binary form after a number's digits
ENTER   equ $0D

; Stock ROM routines (Technical Manual listing; the bytes at both addresses checked against roms/ts2068-0.rom).
; They are NOT in Leap, and a changed ROM could move them.
CHADD   equ $5C5D               ; where the ROM is reading
STKEND  equ $5C65               ; top of the calculator's number stack
TEM6    equ $1BE5               ; read a numeric expression from CHADD onto that stack
FP2BC   equ $3160               ; take it off, rounded: BC = its size; NZ if negative, carry if it does not fit
TOOBIG  equ $90                 ; first byte of a stacked number this large or more: 32,768 and up

        DEVICE ZXSPECTRUM48
        org $8000

; An expression the ROM cannot read (an unknown variable, a string) raises an ordinary BASIC error while we are
; inside the handler, and the handler is then entered again with ITS OWN line in ERRC. "busy" says that happened:
; ERRC is put back to the line of the command, so the report names it, with the ROM's error code.
main:   ld a,(busy)
        or a
        jr z,.fresh
        xor a
        ld (busy),a
        ld hl,(commandline)
        ld (ERRC),hl
        jp no
.fresh: ld a,(ERRT)
        cp BADDEVICE
        jp nz,no
        call findline           ; HL = text of line ERRC
        jp nz,no
        call findstatement      ; HL = statement ERRS of it
        jp nz,no

        ld a,(hl)               ; MOVE "PUT",n  or  MOVE "GET",n
        cp T_MOVE
        jp nz,no
        inc hl
        call quote
        jp nz,no
        ld de,putword
        call word3
        ld a,0
        jr z,.known
        ld de,getword
        call word3
        ld a,1
        jp nz,no
.known: ld (direction),a
        call quote
        jp nz,no
        call spaces
        cp ','
        jp nz,no
        inc hl
        call spaces
        call number16           ; the expression after the comma; HL = what follows it
        jp nz,no
        ld a,(hl)
        cp ':'                  ; nothing may follow it in this statement
        jr z,.whole
        cp ENTER
        jp nz,no

.whole: ld c,1                  ; added memory there, and does it have this bank?
        call findpart
        jp nz,no
        ld a,BANKS
        call getreg
        ld b,a
        ld a,(bank)
        cp b
        jp nc,no

        ld a,SLOT5              ; show the bank at $A000, and put the slot back as it was
        call getreg
        push af
        ld a,(bank)
        ld c,a
        ld b,SLOT5
        call setreg
        ld hl,SCREEN
        ld de,WINDOW
        ld a,(direction)
        or a
        jr z,.copy
        ex de,hl
.copy:  ld bc,SCREENBYTES
        ldir
        pop af
        ld c,a
        ld b,SLOT5
        call setreg

        ld hl,ERRS              ; carry on with the next statement
        inc (hl)
        ld bc,1
        ret
no:     ld bc,0
        ret

; HL = the expression. Z, bank = its value (0-255) and HL = the character after it.
number16:
        ex de,hl
        ld a,1
        ld (busy),a
        ld hl,(ERRC)
        ld (commandline),hl
        ld hl,(CHADD)           ; the ROM is in the middle of reading line 900: put its place back afterwards
        push hl
        ld (CHADD),de
        exx                     ; BASIC needs HL' back when USR returns
        push hl
        exx
        rst $18                 ; A = the character at CHADD, past any spaces, as the evaluator expects
        call TEM6
        ld hl,(CHADD)
        ld (after),hl
        ld hl,(STKEND)          ; look at the result before converting it: 5 bytes below the top
        ld de,-5
        add hl,de
        ld a,(hl)
        cp TOOBIG
        push af
        call FP2BC              ; always taken off the stack
        ld d,0                  ; D <> 0: negative, or it did not fit
        jr z,.positive
        inc d
.positive:
        jr nc,.fits
        inc d
.fits:  pop af
        ccf                     ; carry now set if the first look said too big
        sbc a,a                 ; $FF if so, else 0
        or d
        or b                    ; zero only if not too big, not negative, and below 256
        ld a,c
        ld (bank),a
        exx
        pop hl
        exx
        pop hl
        ld (CHADD),hl
        push af
        xor a
        ld (busy),a
        pop af
        ld hl,(after)
        ret

; Z and HL = the text of the program line numbered ERRC.
findline:
        ld hl,(PROG)
.line:  ld a,(hl)
        and $C0                 ; past the last line: variables, or the end marker
        ret nz
        ld d,(hl)               ; line numbers are stored high byte first
        inc hl
        ld e,(hl)
        inc hl
        ld c,(hl)               ; length of the text
        inc hl
        ld b,(hl)
        inc hl
        push hl
        ld hl,(ERRC)
        or a
        sbc hl,de
        pop hl
        ret z
        add hl,bc
        jr .line

; HL = start of a line's text. Z and HL = statement number ERRS, counting ':' and THEN outside strings.
findstatement:
        ld a,(ERRS)
        ld b,a
        ld c,0                  ; 1 inside a string
.next:  ld a,b
        cp 1
        jr z,.found
        ld a,(hl)
        cp ENTER
        jr z,.fail
        cp T_REM
        jr z,.fail
        cp NUMBER
        jr nz,.text
        ld de,6
        add hl,de
        jr .next
.text:  inc hl
        cp '"'
        jr nz,.other
        ld a,c
        xor 1
        ld c,a
        jr .next
.other: bit 0,c
        jr nz,.next
        cp ':'
        jr z,.count
        cp T_THEN
        jr nz,.next
.count: dec b
        jr .next
.found: call spaces
        xor a
        ret
.fail:  or 1
        ret

; A = the next character that is not a space; HL points at it.
spaces: ld a,(hl)
        cp ' '
        ret nz
        inc hl
        jr spaces

quote:  call spaces
        cp '"'
        ret nz
        inc hl
        ret

; Z if the three letters at HL are the word at DE, in either case; HL then moves past them.
word3:  push hl
        ld b,3
.letter:
        ld a,(hl)
        and $DF
        ld c,a
        ld a,(de)
        cp c
        jr nz,.no
        inc hl
        inc de
        djnz .letter
        pop de
        xor a
        ret
.no:    pop hl
        or 1
        ret

putword:   db "PUT"
getword:   db "GET"
direction: db 0
bank:      db 0
busy:      db 0
commandline: dw 0
after:     dw 0

        include "hw.inc"
        SAVEBIN "basic-move.bin", main, $-main
