; The extension ROM bank. BASIC commands, with no setup in the program:
;   MOVE "put",n               copy the screen into added-memory bank n
;   MOVE "get",n               bring it back. A bank "put" has not filled stops with "End of file", changing nothing.
;   FORMAT "mode",m            the picture: 0 stock, 1 SCLD 2 in 16 colours, 2 SCLD 2 in 256 colours
;   FORMAT "colour",e,r,g,b    palette entry e := red, green, blue
;   ERASE "screen",c           fill the SCLD 2 picture with colour c (only in mode 1 or 2)
; The words and numbers can be any BASIC expressions, either case; the stock ROM's own routines read them. Every
; number is 0-255. Anything else, including CAT, ends at the stock "invalid I/O device", and so do the SCLD 2
; commands with no SCLD 2 fitted.
; Assembled with -DPROBE (tests only) it takes any of the four commands, reads one number 0-32767 and does nothing
; with it.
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
NXTCHAR equ $0020               ; move CHADD on one, then the same
; TEM6 ($1BE5, stub.inc) reads a numeric expression from CHADD onto the calculator's stack.
FP2BC   equ $3160               ; take it off, rounded: BC = its size; NZ if negative, carry if it does not fit
ENDSTMT equ $1AB9               ; the ROM's end of statement: the return address on the way in
TOOBIG  equ $90                 ; first byte of a stacked number this large or more: 32,768 and up
T_FORMAT equ $D0
T_MOVE  equ $D1
T_ERASE equ $D2
VIDEO   equ $40                 ; SCLD 2 registers (docs/SCLD2.md): version, mode, palette entry, red green blue
VMODE   equ $41
VENTRY  equ $42
VRGB    equ $43
VIDEOVERSION equ 1
VIDEOBANK equ $E0               ; the first bank of video RAM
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

; Show bank C in a free slot: slot 5, 4 or 6, whichever the stack is not in or near. Switching the stack's own
; slot would crash. BASIC's stack is normally fixed below $6200 (Technical Manual 3.3.3; CLEAR does not move it),
; or high in memory with the second display file: this guards the unusual case, such as machine code that moved it.
; Out: D = the window's high byte, H = the slot's register. C and E are kept. Leaves on the stack what RESTORE takes.
        MACRO OPENWINDOW
        ld d,$A0
        call clash
        jr nz,.chosen
        ld d,$80
        call clash
        jr nz,.chosen
        ld d,$C0                ; the stack spans at most two slots, so the third is free
.chosen:
        ld a,d
        rlca
        rlca
        rlca
        and 7                   ; slot number
        ld b,a
        ld a,1
.shift: add a,a
        djnz .shift
        ld l,a                  ; L = the slot's bit in the write-protect register
        ld a,d
        rlca
        rlca
        rlca
        and 7
        or SLOTREG
        ld h,a                  ; H = the slot's register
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

; The stack while a command is read, from the bottom: the token word (B = token; C = which command, once known),
; then a counter (D = numbers wanted, E = numbers read), or after converting, the numbers with the first on top.
; A refusal needs no tidying: the ROM resets the stack when it reports an error.
command:
        push bc
    IFDEF PROBE
        ld d,1
    ELSE
        ; Which command? The ROM has evaluated the string already: its description is the 5 bytes on top of the
        ; calculator's stack: a flag, the address of the text, its length.
        ld hl,(STKEND)
        ld de,-4
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the text
        inc hl
        ld b,(hl)               ; B = its length
        inc hl
        ld a,(hl)
        or a
        jp nz,refuse
        ld c,0                  ; C = which command
        ld hl,commands
find:   ld a,(hl)               ; the word's length; 0 ends the list
        or a
        jp z,refuse
        push hl
        cp b
        jr nz,nomatch
        inc hl
        push hl
        ld hl,5                 ; the token, under two pushes
        add hl,sp
        ld a,(hl)
        pop hl
        cp (hl)
        jr nz,nomatch
        inc hl
        inc hl                  ; past the count of numbers
        push de
        push bc
letter: ld a,(de)
        and $DF                 ; either case: the words here are all letters
        cp (hl)
        jr nz,differ
        inc hl
        inc de
        djnz letter
        pop bc
        pop de
        pop hl                  ; the entry that matched
        inc hl
        inc hl
        ld d,(hl)               ; D = numbers wanted
        pop hl                  ; the token word
        ld l,c
        push hl
        jr known
differ: pop bc
        pop de
nomatch:
        pop hl
        ld a,(hl)               ; the next entry is 3 + length further on
        add a,3
        add a,l
        ld l,a
        adc a,h
        sub l
        ld h,a
        inc c
        jr find
known:
    ENDIF
        ld e,0
        push de
        ld hl,CURCHAR
        ; Read one number. HL = the routine that brings CHADD to it; then TEM6, with the stock ROM in place. The
        ; stack is a list of where to go: each RET takes the next.
reading:
        ld bc,evaluated         ; 4: carry on here
        push bc
        ld bc,WAYBACK           ; 3: this bank again
        push bc
        ld bc,TEM6              ; 2
        push bc
        push hl                 ; 1
        jp leave

evaluated:
        pop de
        inc e
        ld a,e
        cp d
        jr z,allread
        ld hl,(CHADD)           ; another number must follow
        ld a,(hl)
        cp ','
        jp nz,refuse
        push de
        ld hl,NXTCHAR
        jr reading
allread:
        ld hl,(CHADD)           ; nothing may follow the last one in this statement
        ld a,(hl)
        cp ':'
        jr z,convert
        cp ENTER
        jp nz,refuse
        ; Take the numbers off the calculator's stack, last first. E = how many are left.
convert:
        push de
        ld hl,(STKEND)          ; look before converting: the number is the 5 bytes below the top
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
    IFDEF PROBE
        and $80                 ; through: so check the result too
    ENDIF                       ; (a command's numbers must all be 0-255)
        or e
        or d
        jp nz,refuse
        pop de                  ; the counter
        push bc                 ; the number, under the counter that goes back on
        dec e
        jr nz,convert
    IFDEF PROBE
        pop bc
got:    pop de                  ; BC = the number. D = the token.
        jp leave                ; to the ROM's end of statement
    ELSE
        ld a,d                  ; the token word is under D numbers
        add a,a
        ld l,a
        ld h,0
        add hl,sp
        ld a,(hl)               ; which command
        add a,a
        ld l,a
        ld h,0
        ld de,handlers
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        ex de,hl
        jp (hl)                 ; each one takes its numbers off, first one first, then the token word

; MOVE. Which of the two is the command's own number: 0 "put", 1 "get".
move:   pop bc                  ; C = bank
got:    ld a,BANKS              ; a bank that is fitted?
        call getreg
        ld b,a
        ld a,c
        cp b
        jp nc,refuse
        pop de                  ; E = which command. C = bank.
        OPENWINDOW
        ld a,e
        ld e,0                  ; DE = the window
        ld hl,SCREEN
        or a
        jr z,copy               ; "put": from the screen to the window
        ; "get": only from a bank that "put" has filled. Look for the marker before anything is moved.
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
        ld a,d                  ; where the copy ended: past the screen itself means this was "get"
        cp high (SCREEN+SCREENBYTES)
        jr z,finished
        ld hl,marker            ; "put": DE is just after the saved screen
        ld bc,MARKERBYTES
        ldir
finished:
        RESTORE
        jp leave                ; to the ROM's end of statement
empty:  RESTORE
        ld hl,NOTHINGSAVED      ; the stock "End of file", raised with the stock ROM in place. Nothing has moved.
        push hl
        jp leave

; FORMAT "mode",m
setmode:
        call needvideo
        pop bc
        ld a,c
        cp 3
        jp nc,refuse
        ld b,VMODE
        call setreg
        pop de                  ; the token word
        jp leave

; FORMAT "colour",e,r,g,b
setcolour:
        call needvideo
        pop bc
        ld b,VENTRY
        call setreg
        ld e,3                  ; red, green, blue: the register steps on by itself
part:   pop bc
        ld b,VRGB
        call setreg
        dec e
        jr nz,part
        pop de                  ; the token word
        jp leave

; ERASE "screen",c
erase:  call needvideo
        pop bc                  ; C = colour
        pop de                  ; the token word
        ld a,VMODE
        call getreg
        cp 2
        jr z,colours256
        cp 1
        jp nz,refuse            ; the stock picture: there is nothing of ours to erase
        ld a,c
        cp 16
        jp nc,refuse
        add a,a                 ; two pixels a byte: the colour in both halves
        add a,a
        add a,a
        add a,a
        or c
        ld e,a                  ; E = the byte to fill with
        ld c,VIDEOBANK+2        ; C = the last bank of the picture: 3 banks
        jr window
colours256:
        ld e,c
        ld c,VIDEOBANK+5        ; 6 banks
window: OPENWINDOW
nextbank:
        ld b,h
        call setreg             ; the slot := bank C
        push bc
        push de
        push hl
        ld h,d
        ld l,0
        ld (hl),e
        ld e,1
        ld bc,$1FFF
fill:   ldir
filled: pop hl
        pop de
        pop bc
        dec c
        ld a,c
        cp VIDEOBANK-1
        jr nz,nextbank
        RESTORE
        jp leave

; Back if an SCLD 2 is fitted. Keeps all but A.
needvideo:
        ld a,VIDEO
        call getreg
        cp VIDEOVERSION
        ret z
        jp refuse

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

; In the order of the handlers. Each: the word's length, the token, how many numbers, the word.
commands:
        db 3,T_MOVE,1,"PUT"
        db 3,T_MOVE,1,"GET"
        db 4,T_FORMAT,1,"MODE"
        db 6,T_FORMAT,4,"COLOUR"
        db 6,T_ERASE,1,"SCREEN"
        db 0
handlers:
        dw move,move,setmode,setcolour,erase
marker:  db "SCR1"
    ENDIF
refuse: ld hl,IOERROR           ; the stock "invalid I/O device", raised with the stock ROM in place
        push hl
        jp leave

        org LEAVEAT-8
leave:  ld a,SLOT1
        out (SELECT),a
        ld a,STOCKBANK
        out (DATA),a
        ASSERT $ == LEAVEAT

        SAVEBIN "extension.bin", $2000, $2000
