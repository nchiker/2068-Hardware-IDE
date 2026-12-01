; Command bank $F2: windows, in the QL's style (docs/MACHINE_PLAN.md 4.4 B2; decisions in docs/STATUS.md).
;   *window #n,left,top,width,height   stream n (4-15) onto a window of the SCLD 2 (cells; modes 1 and 2)
;   *cls #n[,part]                     clear the window: 0 all, 1 above the cursor line, 2 below it, 3 the line,
;                                      4 from the cursor to the end of the line
;   *scroll #n,rows                    move the window's contents down (up if negative); the paper fills in
;   *pan #n,columns                    move them right (left if negative)
; PRINT #n carries INK, PAPER, FLASH, BRIGHT, INVERSE, OVER, AT, TAB, "," and ENTER; a window keeps its colours.
; A full window scrolls silently, the new line waiting for the next letter (as the QL). INPUT #n: "J Invalid I/O
; device" (window input is not built). The chip keeps each window's place, cursor and colours (its window records);
; bytes 9-12 of a record are this driver's: 9 a control code waiting for its values, 10 the first value, 11 1 when
; the last thing printed was a space. Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "lib.inc"
        include "window.inc"

VMODE     equ $41               ; SCLD 2 registers (docs/SCLD2_REGISTERS.md)
VREGSET   equ $4A
VPINDEX   equ $50
VPDATA    equ $51
VCOMMAND  equ $52
VWINDOW   equ $53
VRINDEX   equ $54
VRDATA    equ $55
CLEARCMD  equ 1
CURSORLETTER equ 3
BOXCMD    equ 4
COPYCMD   equ 5
R_LEFT    equ 0                 ; window record bytes
R_TOP     equ 1
R_WIDTH   equ 2
R_HEIGHT  equ 3
R_COL     equ 4
R_ROW     equ 5
R_INK     equ 6
R_PAPER   equ 7
R_FLAGS   equ 8                 ; 0 INVERSE, 1 OVER, 2 BRIGHT, 3 FLASH, 4 scrolls by itself
R_WAITING equ 9
R_FIRST   equ 10
R_SPACE   equ 11
SCROLLS   equ $10
FIRSTWIN  equ 2
LASTWIN   equ 7
LETTER_W  equ 'w'
ATTRP     equ $5C8D             ; system variables
CHARS     equ $5C36
UDG       equ $5C7B
FLAGS     equ $5C3B
TOKENS    equ $0098             ; stock's keyword table, in chunk 0 (in view while this bank is in)

        BANKHEADER names, 1
names:  db "window",0
        dw window
        db "cls",0
        dw cls
        db "scroll",0
        dw scroll
        db "pan",0
        dw pan
        db 0

; ---- reading the statement ---------------------------------------------------------------------------------------
; "#" must come next; step past it.
        MACRO HASH
        ld hl,(CHADD)
        ld a,(hl)
        cp '#'
        jp nz,nonsense
        rst $20
        ENDM
; Take a whole number -255..255 off the calculator's stack: A = its size, carry if it was negative.
        MACRO TAKESIGNED
        CALLSTOCK FP2A          ; carry: 256 or more. NZ: negative
        jp c,outofrange
        scf
        jr nz,.neg
        ccf
.neg:
        ENDM

; ---- the chip ----------------------------------------------------------------------------------------------------
; Use the ROM's register set, window A. Out: D = the program's register set, for chipoff. Keeps E, H, L.
chipon: push bc
        ld c,a
        ld a,VREGSET
        call getreg
        ld d,a
        push bc
        ld bc,VREGSET*256+1
        call setreg
        pop bc
        ld b,VWINDOW
        call setreg
        pop bc
        ret
; Back to the program's register set (D); the ROM's set is left on window 0 (the stock view), as the screen bank
; expects. Keeps everything but A.
chipoff:
        push bc
        ld bc,VWINDOW*256+0
        call setreg
        ld b,VREGSET
        ld c,d
        call setreg
        pop bc
        ret
; A := byte A of the selected window's record. Keeps BC, DE, HL.
recget: push bc
        ld b,VRINDEX
        ld c,a
        call setreg
        ld a,VRDATA
        call getreg
        pop bc
        ret
; Byte A of the record := C. Keeps BC, DE, HL.
recput: push bc
        ld b,VRINDEX
        push bc
        ld c,a
        call setreg
        pop bc
        pop bc
        push bc
        ld b,VRDATA
        call setreg
        pop bc
        ret
; Command A for the selected window. Keeps BC, DE, HL.
command:
        push bc
        ld b,VCOMMAND
        ld c,a
        call setreg
        pop bc
        ret
; A box in the selected window, in pixels, in its paper: x E, y D, width C (0 = 256), height B. Keeps all but A.
box:    push hl
        push bc
        ld a,VPINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,VPDATA
        out (SELECT),a
        ld a,e
        out (DATA),a            ; 0-1: x
        xor a
        out (DATA),a
        ld a,d
        out (DATA),a            ; 2-3: y
        xor a
        out (DATA),a
        ld a,c
        out (DATA),a            ; 4: width, low byte
        or a
        ld a,0
        jr nz,.wide
        inc a
.wide:  out (DATA),a            ; 5: width, high byte (1 when the width is 256)
        ld a,b
        out (DATA),a            ; 6-7: height
        xor a
        out (DATA),a
        ld a,VPINDEX
        out (SELECT),a
        ld a,15
        out (DATA),a
        ld a,VPDATA
        out (SELECT),a
        ld a,1
        out (DATA),a            ; 15: bit 0, in the paper
        ld a,BOXCMD
        call command
        pop bc
        pop hl
        ret
; Copy, in the selected window, in pixels: from x E, y D, width C, height B, to x L, y H. Keeps everything but A.
copybox:
        push bc
        ld a,VPINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,VPDATA
        out (SELECT),a
        ld a,e
        out (DATA),a
        xor a
        out (DATA),a
        ld a,d
        out (DATA),a
        xor a
        out (DATA),a
        ld a,c
        out (DATA),a            ; width, low byte
        or a
        ld a,0
        jr nz,.wide
        inc a                   ; 0 means 256
.wide:  out (DATA),a
        ld a,b
        out (DATA),a
        xor a
        out (DATA),a
        ld a,l
        out (DATA),a
        xor a
        out (DATA),a
        ld a,h
        out (DATA),a
        xor a
        out (DATA),a
        ld a,COPYCMD
        call command
        pop bc
        ret

; ---- finding a window from a stream ------------------------------------------------------------------------------
; Stream A (0-15): HL = its record, Z if it is a window of ours (then A = its window number), NZ if not.
streamrec:
        add a,3
        add a,a
        ld e,a
        ld d,0
        ld hl,STRMS
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld a,d
        or e
        jr z,.no
        bit 7,d
        jr nz,.no
        ld hl,(CHANS)
        add hl,de
        dec hl
        ld a,(hl)
        cp low CHOUT
        jr nz,.no
        push hl
        ld de,RECLETTER
        add hl,de
        ld a,(hl)
        pop hl
        cp LETTER_W
        ret nz
        push hl
        ld de,RECDATA
        add hl,de
        ld a,(hl)
        pop hl
        cp a                    ; Z
        ret
.no:    or 1                    ; NZ
        ret
; Stream A must be a window of ours: A = its window number. Otherwise "J Invalid I/O device".
needwin:
        call streamrec
        jp nz,refused
        ret
; The SCLD 2 must show mode 1 or 2.
needmode:
        ld a,VMODE
        call getreg
        or a
        jp z,refused
        cp 3
        jp nc,refused
        ret

; ---- *window #n,left,top,width,height -------------------------------------------------------------------------------
window: HASH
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
        call needmode
        ; The place: 1 cell at least, inside the 32 x 24 picture.
        pop af
        ld l,a                  ; L = left
        pop af
        ld h,a                  ; H = top
        pop af
        ld e,a                  ; E = width
        pop af
        ld d,a                  ; D = height
        ld a,e
        or a
        jp z,outofrange
        add a,l
        jp c,outofrange
        cp 33
        jp nc,outofrange
        ld a,d
        or a
        jp z,outofrange
        add a,h
        jp c,outofrange
        cp 25
        jp nc,outofrange
        push hl                 ; left, top
        push de                 ; width, height
        ; Which window: the stream's own if it is one already, else the first closed one.
        ld a,c
        push bc
        call streamrec
        pop bc
        jr z,.have
        ld b,FIRSTWIN
.find:  ld a,b
        push de
        call chipon
        ld a,R_WIDTH
        call recget
        push af
        call chipoff            ; (it does not keep A)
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
.have:  ; A = the window, C = the stream. Put the stream on a channel "w" of this bank, the window in its record.
        push af
        ld l,a
        ld h,0
        ld a,c
        ld c,LETTER_W
        ld b,BANK
        ld de,driver
        FARCALL 0,CHANOPEN      ; a stream already a window: its old channel closed first (its window freed)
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
        ld a,CLEARCMD
        call command            ; cleared to its paper, cursor at the top left
        pop de
        call chipoff
        DONE

; ---- *cls #n[,part] ------------------------------------------------------------------------------------------------
cls:    HASH
        NUMBER
        ld hl,(CHADD)
        ld a,(hl)
        cp ','
        jr nz,.nopart
        rst $20
        NUMBER
        jr .read
.nopart:
        bit 7,(iy+1)            ; running: put the part, 0, on the calculator's stack (checking: nothing)
        jr z,.read
        xor a
        CALLSTOCK STKA
.read:  call ends
        TAKEBYTE
        cp 5
        jp nc,outofrange
        push af                 ; the part (stock's FP2A, for the next number, does not keep C)
        TAKEBYTE
        cp 16
        jp nc,outofrange
        call needwin
        pop bc
        ld c,b                  ; C = the part
        call chipon
        ld a,c
        or a
        jr nz,.part
        ld a,CLEARCMD           ; all: and the cursor goes home
        call command
        jr .done
.part:  push de                 ; the program's register set
        ld b,c                  ; B = the part
        ld a,R_HEIGHT
        call recget
        ld h,a                  ; H = height in cells
        ld a,R_ROW
        call recget
        cp h
        jr c,.rowok
        ld a,h
        dec a                   ; a cursor waiting below the bottom: the last line
.rowok: add a,a
        add a,a
        add a,a
        ld d,a                  ; D = the cursor line's y
        ld a,R_COL
        call recget
        add a,a
        add a,a
        add a,a
        ld l,a                  ; L = the cursor's x
        ld a,R_WIDTH
        call recget
        add a,a
        add a,a
        add a,a
        ld c,a                  ; C = width in pixels (0 = 256)
        ld e,0                  ; x
        ld a,b
        cp 1
        jr z,.above
        cp 2
        jr z,.below
        cp 3
        jr z,.line
        ld e,l                  ; 4: from the cursor to the end of the line
        ld a,c
        sub l
        ld c,a
.line:  ld b,8
        call box
        jr .parted
.above: ld b,d                  ; 1: the lines above the cursor line
        ld d,0
        ld a,b
        or a
        call nz,box
        jr .parted
.below: ld a,h                  ; 2: the lines below it
        add a,a
        add a,a
        add a,a
        sub d
        sub 8
        jr z,.parted
        ld b,a
        ld a,d
        add a,8
        ld d,a
        call box
.parted:
        pop de
.done:  call chipoff
        DONE

; ---- *scroll #n,rows and *pan #n,columns ----------------------------------------------------------------------------
; "#n,d" for *scroll and *pan, read where `ends` can work (in the command itself). Out: the window selected (chipon),
; the program's register set pushed; C = the window's width in pixels (0 = 256), B = its height in pixels, E = |d| * 8
; (at most 248), carry if d was negative.
        MACRO MOVEARGS
        HASH
        NUMBER
        COMMA
        NUMBER
        call ends
        TAKESIGNED
        push af                 ; |d|, carry: negative
        TAKEBYTE
        cp 16
        jp nc,outofrange
        call needwin
        call chipon             ; D = the program's register set
        pop af
        push de                 ; for "moved"
        call movesize
        ENDM
scroll: MOVEARGS
        ; C = width in pixels (0 = 256), B = height in pixels, E = rows in pixels; carry: up
        jr c,.up
        ld a,e                  ; down: the top fills with paper
        cp b
        jr nc,.all
        push de
        ld a,b
        sub e
        ld b,a                  ; height moved
        ld h,e                  ; to y = d
        ld l,0
        ld d,0
        ld e,0
        call copybox
        pop de
        ld b,e                  ; the top d lines
        ld d,0
        ld e,0
        call box
        jp moved
.up:    ld a,e
        cp b
        jr nc,.all
        push de
        ld a,b
        sub e
        push af                 ; height moved
        ld d,e                  ; from y = d
        ld b,a
        ld hl,0                 ; to 0, 0
        ld e,0
        call copybox
        pop af
        pop de
        ld d,a                  ; the bottom d lines, from y = height - d
        ld b,e
        ld e,0
        call box
        jp moved
.all:   ld d,0                  ; all of it
        ld e,0
        call box
        jp moved

pan:    MOVEARGS
        ; E = columns in pixels; carry: left
        jr c,.left
        ld a,e
        or a
        jr z,moved
        cp c
        jr nc,.all
        ld a,c
        sub e
        ld c,a                  ; width moved
        ld l,e                  ; to x = d
        ld h,0
        push de
        ld d,0
        ld e,0
        call copybox
        pop de
        ld c,e                  ; the left d columns
        ld d,0
        ld e,0
        call box
        jp moved
.left:  ld a,e
        cp c
        jr nc,.all
        ld a,c
        sub e
        push af                 ; width moved
        ld c,a
        ld d,0                  ; from x = d
        ld hl,0
        call copybox
        pop af
        ld d,0
        ld c,e                  ; the right d columns, from x = width - d
        ld e,a
        call box
        jp moved
.all:   ld d,0
        ld e,0
        call box
moved:  pop de                  ; the program's register set
        call chipoff
        DONE

movesize:
        push af
        ld a,R_WIDTH
        call recget
        add a,a
        add a,a
        add a,a
        ld c,a
        ld a,R_HEIGHT
        call recget
        add a,a
        add a,a
        add a,a
        ld b,a
        pop af
        push af
        cp 32
        jr c,.small
        ld a,31                 ; more than any window: all of it
.small: add a,a
        add a,a
        add a,a
        ld e,a
        pop af                  ; carry as read
        ret

; ---- the driver ----------------------------------------------------------------------------------------------------
; B = OPOUT (A = the character), OPIN or OPCLOSE; HL = the record (its two bytes: the window number).
driver: ld c,a
        ld a,b
        cp OPIN
        jp z,refused            ; window input is not built
        ld de,RECDATA
        add hl,de
        ld a,(hl)               ; the window
        call chipon             ; D = the program's register set
        ld a,b
        cp OPCLOSE
        jr z,.close
        ld a,c
        push af                 ; PRINT's colour items use A after each RST $10: it comes back as it went
        call wchar              ; may report an error: it puts the chip back first
        call chipoff
        pop af
        ret
.close: ld c,0
        ld a,R_WIDTH
        call recput             ; the window is free; its pixels stay (as the QL)
        ld a,R_WAITING
        call recput
        call chipoff
        ret

; Report an error from inside the driver: the waiting code forgotten, the chip put back first. HL = the report.
        MACRO DRIVERERROR report
        ld c,0
        ld a,R_WAITING
        call recput
        call chipoff
        GOSTOCK report
        ENDM
colourerror:
        DRIVERERROR REPORTK
rangeerror:
        DRIVERERROR REPORTB

; Colour E as INK or PAPER: 0-15 in 16 colours, 0-255 in 256 (8 and 9 are plain colours here); else report K.
colourok:
        ld a,VMODE
        call getreg
        cp 2
        ret nc
        ld a,e
        cp 16
        ret c
        jp colourerror

; A character for the selected window.
wchar:  ld e,a                  ; E = the character
        ld a,R_WAITING
        call recget
        or a
        jp nz,value
        ld a,e
        cp ' '
        jp nc,printable
        cp 6
        jp z,comma
        cp 8
        jp z,left
        cp 9
        jp z,right
        cp ENTER
        jp z,newline
        cp 16
        jr c,question
        cp 24
        jr nc,question
        ld c,a                  ; 16-23: a code that waits for its values
        ld a,R_WAITING
        jp recput
question:
        ld e,'?'
        jp printable

; A value for a waiting code (in A), the value in E.
value:  cp 22
        jr nc,.two
        push af
        ld c,0
        ld a,R_WAITING
        call recput             ; one value: the code is done with
        pop af
        cp 16
        jr z,.ink
        cp 17
        jr z,.paper
        ld b,a                  ; 18 FLASH, 19 BRIGHT, 20 INVERSE, 21 OVER: 0 or 1
        ld a,e
        cp 2
        jr c,.flagok
        cp 8                    ; FLASH and BRIGHT 8: "as it was", so the window's flag stays (step C decision)
        jp nz,colourerror
        ld a,b
        cp 20
        jp nc,colourerror
        ret
.flagok:
        ld a,b
        ld c,1
        cp 20
        jr z,.flag              ; INVERSE: bit 0
        ld c,2
        cp 21
        jr z,.flag              ; OVER: bit 1
        ld c,8
        cp 18
        jr z,.flag              ; FLASH: bit 3
        ld c,4                  ; BRIGHT: bit 2
.flag:  ld a,R_FLAGS
        call recget
        ld b,a
        ld a,c
        cpl
        and b
        bit 0,e
        jr z,.store
        or c
.store: ld c,a
        ld a,R_FLAGS
        jp recput
.ink:   call colourok
        ld c,e
        ld a,R_INK
        jp recput
.paper: call colourok
        ld c,e
        ld a,R_PAPER
        jp recput

.two:   bit 7,a                 ; 22 AT, 23 TAB: bit 7 set once the first value has come
        jr nz,.second
        or $80
        ld c,a
        ld a,R_WAITING
        call recput
        ld c,e
        ld a,R_FIRST
        jp recput
.second:
        and $7F
        ld b,a                  ; B = the code
        ld a,R_FIRST
        call recget
        ld c,a                  ; C = the first value, E = the second
        push bc
        ld c,0
        ld a,R_WAITING
        call recput
        pop bc
        ld a,b
        cp 22
        jr z,.at
        ld a,R_WIDTH            ; TAB: column = the low byte modulo the width; spaces up to it
        call recget
        ld b,a
        ld a,c
.mod:   cp b
        jr c,.tab
        sub b
        jr .mod
.tab:   ld c,a                  ; C = the column wanted
        ld a,R_COL
        call recget
        cp c
        ret z
        jr c,.spaces
        push bc
        call newline            ; behind the cursor: on the next line
        pop bc
.spaces:
        ld a,R_COL
        call recget
        cp c
        ret nc
        push bc
        ld e,' '
        call printable
        pop bc
        jr .spaces
.at:    ld a,R_HEIGHT           ; AT row C, column E: inside the window, else "B Integer out of range"
        call recget
        ld b,a
        ld a,c
        cp b
        jp nc,rangeerror
        ld a,R_WIDTH
        call recget
        ld b,a
        ld a,e
        cp b
        jp nc,rangeerror
        ld a,R_ROW
        call recput
        ld c,e
        ld a,R_COL
        jp recput

comma:  ld e,' '                ; spaces to the next multiple of 16 columns
        call printable
        ld a,R_COL
        call recget
        and 15
        jr nz,comma
        ret
left:   ld a,R_COL
        call recget
        or a
        jr z,.up
        dec a
        ld c,a
        ld a,R_COL
        jp recput
.up:    ld a,R_ROW
        call recget
        or a
        ret z
        dec a
        ld c,a
        ld a,R_ROW
        call recput
        ld a,R_WIDTH
        call recget
        dec a
        ld c,a
        ld a,R_COL
        jp recput
right:  ld a,R_COL
        call recget
        inc a
        ld c,a
        ld a,R_COL
        jp recput
newline:
        ld c,0
        ld a,R_COL
        call recput
        ld a,R_ROW
        call recget
        inc a                   ; at the bottom it waits: the chip scrolls before the next letter
        ld c,a
        ld a,R_ROW
        jp recput

; A character 32-255 (E): its 8 pattern bytes to parameters 16-23, then command 3.
printable:
        ld a,e
        cp $A5
        jp nc,keyword
        push de
        cp $90
        jr nc,.udg
        cp $80
        jr nc,.block
        ld l,a                  ; 32-127: from CHARS (the stock font is in this bank at its stock address)
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,(CHARS)
        add hl,de
        jr .send
.udg:   sub $90
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,(UDG)
        add hl,de
.send:  ld a,VPINDEX
        out (SELECT),a
        ld a,16
        out (DATA),a
        ld a,VPDATA
        out (SELECT),a
        ld bc,8*256+DATA
        otir
        jr .draw
.block: ; $80-$8F: four quarters; bit 0 top right, 1 top left, 2 bottom right, 3 bottom left
        ld a,VPINDEX
        out (SELECT),a
        ld a,16
        out (DATA),a
        ld a,VPDATA
        out (SELECT),a
        ld a,e
        call .half              ; top: bits 1, 0
        ld a,e
        rrca
        rrca
        call .half              ; bottom: bits 3, 2
        jr .draw
.half:  ld b,0
        bit 1,a
        jr z,.nl
        ld b,$F0
.nl:    bit 0,a
        jr z,.nr
        ld c,a
        ld a,b
        or $0F
        ld b,a
.nr:    ld a,b
        ld b,4
.rows:  out (DATA),a
        djnz .rows
        ret
.draw:  ld a,CURSORLETTER
        call command
        pop de
        ld a,e
        sub ' '
        jr z,.space
        ld a,1
.space: xor 1                   ; 1 after a space
        ld c,a
        ld a,R_SPACE
        jp recput

; A keyword (E = $A5-$FF): its letters from stock's table, with a space before it unless one was just printed, and one
; after it when it ends in a letter.
keyword:
        sub $A5
        inc a
        ld b,a                  ; the table starts with one entry before the first keyword
        ld hl,TOKENS
.skip:  bit 7,(hl)
        inc hl
        jr z,.skip
        djnz .skip
        ld a,R_SPACE
        call recget
        or a
        jr nz,.letters
        ld a,(hl)
        and $7F
        cp 'A'
        jr c,.letters
        push hl
        ld e,' '
        call printable
        pop hl
.letters:
        ld a,(hl)
        and $7F
        ld e,a
        push hl
        call printable
        pop hl
        bit 7,(hl)
        inc hl
        jr z,.letters
        ld a,e
        cp 'A'
        ret c
        ld e,' '
        jp printable

        WINDOWCODE
        FAILURES
        ASSERT $ <= GATE

        include "gate.inc"
        ds $3D00-$, $FF
        INCBIN "../../roms/ts2068-0.rom", $3D00, $300   ; the stock font, at its stock address (CHARS + 256)
        SAVEBIN "bank-f2.bin", $2000, $2000
