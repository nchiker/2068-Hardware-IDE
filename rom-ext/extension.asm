; The extension ROM bank. BASIC commands, with no setup in the program:
;   MOVE "PUT",n    copy the screen into added-memory bank n
;   MOVE "GET",n    bring it back. A bank PUT has not filled stops with "End of file" and changes nothing.
; "PUT", "GET" and n can be any BASIC expressions; the stock ROM's own routines read them. Anything else, including
; CAT, FORMAT and ERASE, ends at the stock "invalid I/O device".
; Assembled with -DPROBE (tests only) it takes any of the four commands, reads n and does nothing with it.
; Shown in slot 1 ($2000-$3FFF) only while a command runs. While it is, the HOME ROM from $2000 up is hidden:
; reach it only through the CALLROM chain below.
; LEAVEAT comes from the build (rom-ext/build.mjs): an address where the STOCK ROM happens to hold a RET. The way
; out ends just before it, so the instruction after the last OUT is that RET, read from the stock ROM.
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "stub.inc"

CHADD   equ $5C5D               ; where the ROM is reading
STKEND  equ $5C65               ; top of the calculator's number stack
ENTER   equ $0D

; Stock ROM (Technical Manual listing; the build checks the bytes at each).
CURCHAR equ $0018               ; A = the character at CHADD, past spaces
; TEM6 ($1BE5, stub.inc) reads a numeric expression from CHADD onto the calculator's stack.
FP2BC   equ $3160               ; take it off, rounded: BC = its size; NZ if negative, carry if it does not fit
ENDSTMT equ $1AB9               ; the ROM's end of statement: the return address on the way in
TOOBIG  equ $90                 ; first byte of a stacked number this large or more: 32,768 and up
T_MOVE  equ $D1
BANKS   equ $18                 ; registers (docs/HARDWARE_CONTROL.md)
PROTECT equ $19
SLOTREG equ $10                 ; + slot number
SCREEN  equ $4000
SCREENBYTES equ 6912
MARKERBYTES equ 4               ; after a saved screen: says PUT filled this bank
NOTHINGSAVED equ $11DF          ; the stock "End of file"
MARGIN  equ 128                 ; room kept clear on each side of the stack pointer

; Put the slot and the write protection back. Takes off the stack: what the slot showed (high byte), the slot's
; register (high byte), the protection as it was.
        MACRO RESTORE
        pop bc                  ; B = what the slot showed
        pop hl                  ; H = its register
        ld c,b
        ld b,h
        call setreg
        pop af                  ; the protection as it was
        ld c,a
        ld b,PROTECT
        call setreg
        ENDM

        org $2000
        ds $2000, $FF

        org WAYIN
        STUB
WAYBACK equ $-8                 ; the stub's last 8 bytes, which put this bank in slot 1: also the way back in
        jp arrive               ; from here on the bytes are the bank's own

        org $2700
; Both ways in end here. On the first, the top of the stack is the ROM's end of statement. Coming back from a ROM
; routine, it is the place in this bank to carry on at. HL and the flags the routine left are kept; A is not.
arrive: push af
        push hl
        ld hl,4
        add hl,sp
        ld a,(hl)
        cp low ENDSTMT
        jr nz,back
        inc hl
        ld a,(hl)
        cp high ENDSTMT
        jr nz,back
        pop hl
        pop af
        jp command
back:   pop hl
        pop af
        ret

command:
    IFDEF PROBE
        push bc                 ; B: the command's token
    ELSE
        ; C := 0 for "PUT", 1 for "GET". The ROM has evaluated the string already: its description is the 5 bytes
        ; on top of the calculator's stack: a flag, the address of the text, its length.
        ld c,0
        push bc                 ; B: token, C: direction. Every way out below takes this off.
        ld a,b
        cp T_MOVE
        jp nz,refuse
        ld hl,(STKEND)
        ld de,-4
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the text
        inc hl
        ld a,(hl)
        cp 3
        jp nz,refuse
        inc hl
        ld a,(hl)
        or a
        jp nz,refuse
        ex de,hl                ; HL = the text
        ld de,putword
        call word3
        jr z,known
        ld de,getword
        call word3
        jp nz,refuse
        pop bc
        inc c
        push bc
known:
    ENDIF
        ; CURCHAR then TEM6, with the stock ROM in place. The stack is a list of where to go: each RET takes the next.
        ld hl,evaluated         ; 4: carry on here
        push hl
        ld hl,WAYBACK           ; 3: this bank again
        push hl
        ld hl,TEM6              ; 2
        push hl
        ld hl,CURCHAR           ; 1
        push hl
        jp leave

evaluated:
        ld hl,(STKEND)          ; look before converting: the result is the 5 bytes below the top
        ld de,-5
        add hl,de
        ld a,(hl)
        cp TOOBIG               ; carry: small enough
        ccf
        sbc a,a                 ; $FF if too big, else 0
        ld e,a
        push de
        ld hl,converted
        push hl
        ld hl,WAYBACK
        push hl
        ld hl,FP2BC
        push hl
        jp leave

converted:                      ; flags are FP2BC's: switching back changes none
        pop de
        ld d,0                  ; D <> 0: negative, or it did not fit
        jr z,positive
        inc d
positive:
        jr nc,fits
        inc d
fits:   ld a,b                  ; the ROM keeps whole numbers up to 65535 in a short form that the first look lets
        and $80                 ; through: so check the result too
        or e
        or d
        jp nz,refuse
        ld hl,(CHADD)           ; nothing may follow the number in this statement
        ld a,(hl)
        cp ':'
        jr z,got
        cp ENTER
        jp nz,refuse
got:
    IFDEF PROBE
        pop de                  ; BC = the number. D = the token.
        jp leave                ; to the ROM's end of statement
    ELSE
        ld a,b                  ; a bank that is fitted?
        or a
        jp nz,refuse
        ld a,BANKS
        call getreg
        ld b,a
        ld a,c
        cp b
        jp nc,refuse
        pop de                  ; E = direction. C = bank.

        ; A window for the bank: slot 5, 4 or 6, whichever the stack is not in or near. Switching the stack's own
        ; slot would crash. BASIC's stack is normally fixed below $6200 (Technical Manual 3.3.3; CLEAR does not
        ; move it), or high in memory with the second display file: this guards the unusual case, such as machine
        ; code that moved it.
        ld d,$A0                ; D = the window's high byte
        call clash
        jr nz,chosen
        ld d,$80
        call clash
        jr nz,chosen
        ld d,$C0                ; the stack spans at most two slots, so the third is free
chosen: ld a,d
        rlca
        rlca
        rlca
        and 7                   ; slot number
        ld b,a
        ld a,1
shift:  add a,a
        djnz shift
        ld l,a                  ; L = the slot's bit in the write-protect register
        ld a,d
        rlca
        rlca
        rlca
        and 7
        or SLOTREG
        ld h,a                  ; H = the slot's register
        ld a,h
        call getreg
        ld b,a                  ; B = what the slot showed
        ld a,PROTECT
        call getreg             ; A = the protection as it was
        push af
        push hl
        push bc
        ld b,a
        ld a,l
        cpl
        and b                   ; this slot writable while we use it
        push de
        push bc
        ld c,a
        ld b,PROTECT
        call setreg
        pop bc
        pop de
        ld b,h
        call setreg             ; the slot := bank C

        ld a,e
        ld e,0                  ; DE = the window
        ld hl,SCREEN
        or a
        jr z,copy               ; PUT: from the screen to the window
        ; GET: only from a bank that PUT has filled. Look for the marker before anything is moved.
        push de
        ld a,d
        add a,high SCREENBYTES
        ld h,a
        ld l,low SCREENBYTES    ; HL = just after the saved screen
        ld de,marker
        ld b,MARKERBYTES
look:   ld a,(de)
        cp (hl)
        jr nz,unmarked
        inc hl
        inc de
        djnz look
unmarked:
        pop de
        jr nz,empty             ; flags: from the last compare (INC and DJNZ leave Z alone)
        ld hl,SCREEN
        ex de,hl                ; from the window to the screen
copy:   ld bc,SCREENBYTES
        ldir
copied:
        ld a,d                  ; where the copy ended: past the screen itself means this was GET
        cp high (SCREEN+SCREENBYTES)
        jr z,finished
        ld hl,marker            ; PUT: DE is just after the saved screen
        ld bc,MARKERBYTES
        ldir
finished:
        RESTORE
        jp leave                ; to the ROM's end of statement
empty:  RESTORE
        ld hl,NOTHINGSAVED      ; the stock "End of file", raised with the stock ROM in place. Nothing has moved.
        push hl
        jp leave

; Z if the window at D*256 holds, or is near, the stack.
clash:  ld hl,-MARGIN
        add hl,sp
        ld a,h
        and $E0
        cp d
        ret z
        ld hl,MARGIN
        add hl,sp
        ld a,h
        and $E0
        cp d
        ret

setreg: ld a,b                  ; register B := C
        out (SELECT),a
        ld a,c
        out (DATA),a
        ret
getreg: out (SELECT),a          ; A := register A
        in a,(DATA)
        ret

; Z if the three letters at HL are the word at DE, in either case. HL is kept.
word3:  push hl
        ld b,3
letter: ld a,(hl)
        and $DF
        ld c,a
        ld a,(de)
        cp c
        jr nz,differ
        inc hl
        inc de
        djnz letter
differ: pop hl
        ret

putword: db "PUT"
getword: db "GET"
marker:  db "SCR1"
    ENDIF
refuse: pop de
        ld hl,IOERROR           ; the stock "invalid I/O device", raised with the stock ROM in place
        push hl
        jp leave

        org LEAVEAT-8
leave:  ld a,SLOT1
        out (SELECT),a
        ld a,STOCKBANK
        out (DATA),a
        ASSERT $ == LEAVEAT

        SAVEBIN "extension.bin", $2000, $2000
