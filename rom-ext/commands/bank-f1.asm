; Command bank $F1: the SCLD 2 picture. Words and commands: docs/COMMANDS.md.
;   *mode m            the screen: 0 stock, 1 = SCLD 2 256x192 in 16 colours, 2 = in 256. The screen is cleared.
;                      In modes 1 and 2 the chip follows the stock screen, and the video ROM tells it each letter in
;                      its own colours (no colour clash); BASIC works as it always does.
;   *palette c,r,g,b   colour c := red, green, blue
;   *save "name" screen / *load "name" screen   the new picture on tape (step C3; below)
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "lib.inc"
        include "window.inc"

VIDEO     equ $40               ; SCLD 2 registers (docs/SCLD2.md): version, mode, palette entry, red green blue
VMODE     equ $41
VENTRY    equ $42
VRGB      equ $43
VIDEOVERSION equ 2
VLINK     equ $45               ; bit 0: watch the stock screen; bit 2: the video ROM in place of stock HOME
VWATCH    equ 1
VROM      equ 4
VREGSET   equ $4A               ; 1: the ROM's register set, which holds the current colours (parameters 26-30)
VPINDEX   equ $50
VPDATA    equ $51
ATTRP     equ $5C8D             ; system variables: permanent colours and mask, temporary mask, print flags
MASKP     equ $5C8E
MASKT     equ $5C90
PFLAG     equ $5C91
MODECOUNT equ 7              ; *mode takes 0 to 6 (step D2)
PICTUREMODES equ 3              ; *save and *load screen take modes 1 and 2 only, until step D4 (modes 3-6 need more
                                ; tape blocks and records than the one system bank holds: docs/STEP_D_REVIEW.md, finding 6)

        BANKHEADER names, 1
names:  db "mode",0
        dw setmode
        db "palette",0
        dw setpalette
        db "save",0
        dw savecmd
        db "load",0
        dw loadcmd
        db "window",0           ; modes 3-6 (bigwin.inc); in modes 0-2 these hand over to bank F2's
        dw bigwindow
        db "cls",0
        dw bigcls
        db "scroll",0
        dw bigscroll
        db "pan",0
        dw bigpan
        db 0

; Carry on only if an SCLD 2 is fitted. Keeps all but A and the flags.
        MACRO NEEDVIDEO
        ld a,VIDEO
        call getreg
        cp VIDEOVERSION
        jp c,refused
        ENDM

setmode:
        NUMBER
        call ends
        TAKEBYTE
        ld c,a
        NEEDVIDEO
        ld a,c
        cp MODECOUNT
        jp nc,outofrange
        call modeto
        DONE

; The screen to mode C (0-2): windows closed, the mode, the watch and video ROM, the colours, the screen cleared.
modeto: ld (iy+IYDFSZ),2         ; the lower screen back to 2 lines, as stock's main loop does: in modes 5/6 a program's
                                ; PRINT #1 may have grown it past 24 lines, and the next 24-line clear would run wild
        push bc
        ld c,'w'                ; windows close: their streams too (docs/STATUS.md, B2 decisions)
        FARCALL 0,CHANSHUT
        pop bc
        ld b,VMODE              ; the mode first: writing it puts the stock view back at the top left
        call setreg
        ld a,c
        or a
        jr z,.link              ; 0: watch off
        call colours
        ld c,VWATCH+VROM        ; watch on, and the video ROM (docs/MACHINE_PLAN.md, 2.2)
.link:  ld b,VLINK
        call setreg
        CALLSTOCK CLS           ; stock clears its screen, and the view follows
        ret

; Into mode 1 or 2: INK and PAPER 8 and 9 become plain colours, so their stock meaning ("as it was", contrast) is
; dropped from the masks and print flags; the chip's current colours start as stock's (step C).
colours:
        ld hl,MASKP
        ld a,(hl)
        and $C0
        ld (hl),a
        ld hl,MASKT
        ld a,(hl)
        and $C0
        ld (hl),a
        ld hl,PFLAG
        ld a,(hl)
        and $0F
        ld (hl),a
        ld bc,VREGSET*256+1
        call setreg
        ld bc,VPINDEX*256+26
        call setreg
        ld a,(ATTRP)
        and 7
        ld d,a                  ; D = ink
        ld a,(ATTRP)
        rrca
        rrca
        rrca
        and 7
        ld e,a                  ; E = paper
        ld a,VPDATA
        out (SELECT),a
        ld a,d
        out (DATA),a            ; 26, 27: temporary ink and paper
        ld a,e
        out (DATA),a
        xor a
        out (DATA),a            ; 28: spare
        ld a,d
        out (DATA),a            ; 29, 30: permanent ink and paper
        ld a,e
        out (DATA),a
        ld bc,VREGSET*256+0
        jp setreg

setpalette:
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call ends
        TAKEBYTE                ; the numbers come off last first: blue, green, red, entry
        push af
        TAKEBYTE
        push af
        TAKEBYTE
        push af
        TAKEBYTE
        ld c,a
        NEEDVIDEO
        ld b,VENTRY
        call setreg
        ld e,3                  ; red, green, blue: the register steps on by itself
.part:  pop af
        ld c,a
        ld b,VRGB
        call setreg
        dec e
        jr nz,.part
        DONE

; ---- *save "name" screen and *load "name" screen (step C3) -------------------------------------------------------
; The new picture on tape, as a stock loading screen (owner, 2026-12-01: these words; plain bytes). On tape: a header
; of type 4 (stock LOAD passes it by), one block with the mode, the palette and the cell records, then the picture in
; 8K blocks (3 in mode 1, 6 in mode 2), each straight from or into video memory, so a loading picture builds up as it
; comes. Header: 0 type, 1-10 name, 11-12 length of all the data, 13-14 the mode, 15-16 how many picture blocks.
; The tape routines are the Extension ROM's own (W_TAPE, R_TAPE; Technical Manual 3.2.2.4 and 4.2). An error inside
; them (BREAK) is caught, the borrowed slot is put back, and then stock reports it. *load "" takes the first picture.
; Limits: modes 1 and 2; stock screen memory is not on the tape, so after a load POINT and SCREEN$ see a clear screen.
TAPEPICTURE equ 4
R_TAPE    equ $00FC             ; Extension ROM (Technical Manual, figure 3.2.2-2)
W_TAPE    equ $0068
HDRLEN    equ 17
PALBYTES  equ 768
RECBYTES  equ 2304
INFOLEN   equ 1+PALBYTES+RECBYTES
NAMEAT    equ 20                ; in the system RAM window: the header at 0, the name asked for at 20, the info at 32
INFO      equ 32
NAMELEN   equ 10
SYSHIGH   equ $FF               ; system RAM: bank $FF00
VIDEOBANK equ $E0               ; video memory, 8K at a time
VRECINDEX equ $5B
VRECDATA  equ $5C
STKEND    equ $5C65
ERRSP     equ $5C3D
ERRNR     equ $5C3A
TVFLAG    equ $5C3C
TOKSCREEN equ $AA               ; SCREEN$
REPORTD   equ $0C               ; "D BREAK - CONT repeats"
REPORTR   equ $1A               ; "R Tape loading error"
BLOCK     equ $2000

; "name" then SCREEN (letters) or SCREEN$, then the end of the statement. Running: DE = the name, BC = its length.
nameread:
        CALLSTOCK EXPRN
        bit 6,(iy+1)            ; FLAGS: a number is nonsense here
        jp nz,nonsense
        ld hl,(CHADD)
.space: ld a,(hl)
        cp ' '
        jr nz,.word
        inc hl
        jr .space
.word:  cp TOKSCREEN
        jr z,.token
        ld de,screenword
        ld b,6
.letter:
        ld a,(hl)
        or $20                  ; small or capital
        ld c,a
        ld a,(de)
        cp c
        jp nz,nonsense
        inc hl
        inc de
        djnz .letter
        dec hl
.token: inc hl
        ld (CHADD),hl
        rst $18
        call ends               ; only checking: stock goes on, and we do not come back
        ld hl,(STKEND)          ; the string off the calculator's stack
        ld bc,-5
        add hl,bc
        ld (STKEND),hl
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        ret
screenword:
        db "screen"

; Copy the name (DE, BC long) to (HL), 10 bytes, cut or filled with spaces; an empty name is one $FF (any name).
namecopy:
        ld a,b
        or c
        jr nz,.some
        ld (hl),$FF
        ret
.some:  ld a,b
        or a
        jr nz,.cut
        ld a,c
        cp NAMELEN
        jr c,.short
.cut:   ld bc,NAMELEN
.short: push bc
        ex de,hl
        ldir
        ex de,hl
        pop bc
        ld a,NAMELEN
        sub c
        ret z
        ld b,a
.pad:   ld (hl),' '
        inc hl
        djnz .pad
        ret

; Call the Extension ROM's tape routine BC (R_TAPE or W_TAPE) with A, carry, DE and IX as it wants them, the Extension
; ROM in chunk 0 (as the Technical Manual's figure 3.2.2-2). Out: carry if it was done; otherwise A = the report of an
; error raised inside it (BREAK), or 0 if it only failed (a bad block). Other registers are lost.
tapecall:
        ex af,af'               ; its A and carry kept aside
        ld hl,(ERRSP)
        push hl
        ld hl,.caught
        push hl
        ld (ERRSP),sp           ; an error inside lands at .caught
        di
        in a,($F4)
        ld l,a
        in a,($FF)
        ld h,a
        push hl                 ; $FF and $F4 as they were
        set 7,a
        out ($FF),a             ; the Extension ROM ...
        ld a,1
        out ($F4),a             ; ... in chunk 0
        ld h,b
        ld l,c
        ex af,af'
        call .go
        ex af,af'               ; its result kept aside
        pop hl
        ld a,l
        out ($F4),a
        ld a,h
        out ($FF),a
        pop hl                  ; (.caught)
        pop hl
        ld (ERRSP),hl
        ex af,af'
        ld a,0
        ret
.go:    jp (hl)
.caught:                        ; stock's error path put HOME back and the stack here; ERR_NR holds the report
        pop hl
        ld (ERRSP),hl
        ld a,(ERRNR)
        inc a                   ; (never 0: reports here are BREAK or the like)
        dec a
        scf
        ccf
        ret

; Wait about 1 s (as stock SAVE between header and data). Interrupts are on.
second: ld b,50
.halt:  halt
        djnz .halt
        ret

; Point slot of the window (high byte D) at bank H*256 + C. Keeps BC, DE, HL.
windowbank:
        push af
        ld a,d
        rlca
        rlca
        rlca
        and 7
        call setslot
        pop af
        ret

; The picture's mode must be 1 or 2: A = it, and Z if 1.
needpicture:
        NEEDVIDEO
        ld a,VMODE
        call getreg
        or a
        jp z,refused
        cp PICTUREMODES
        jp nc,refused
        cp 1
        ret

; Report A (0: "R Tape loading error").
tapefail:
        or a
        jr nz,.raise
        ld a,REPORTR
.raise: ld l,a
        GOSTOCK RAISE

savecmd:
        call nameread
        push de
        push bc
        call needpicture
        pop bc
        pop de
        ld hl,-NAMELEN
        add hl,sp
        ld sp,hl
        call namecopy           ; the name on the stack
        ld a,$FD                ; "Start tape, then press any key." on the lower lines, as stock SAVE
        CALLSTOCK CHOOSESTREAM
        ld hl,starttape
.say:   ld a,(hl)
        or a
        jr z,.said
        push hl
        CALLSTOCK PRINTA
        pop hl
        inc hl
        jr .say
.said:  ld hl,TVFLAG
        set 5,(hl)              ; the lower lines are cleared at the next key, as stock
.keyup: xor a
        in a,($FE)
        cpl
        and $1F
        jr nz,.keyup
.keydown:
        xor a
        in a,($FE)
        cpl
        and $1F
        jr z,.keydown
        ld b,SYSHIGH
        ld c,0
        OPENBANK
        ld hl,8                 ; the name: under the 8 bytes OPENBANK left for CLOSEWINDOW
        add hl,sp
        push de                 ; D = the window
        ; the header
        ld e,0
        ld a,TAPEPICTURE
        ld (de),a
        inc e
        ld bc,NAMELEN
        ldir
        call needpicture        ; A = the mode
        ld l,a
        add a,a
        add a,l
        ld c,a                  ; blocks: 3 or 6
        ld b,0
        push bc
        ld h,c
        ld l,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl               ; blocks * 8192
        ld bc,INFOLEN
        add hl,bc
        ex de,hl                ; HL = the header, at 11
        ld (hl),e
        inc l
        ld (hl),d
        inc l
        call needpicture
        ld (hl),a
        inc l
        ld (hl),0
        inc l
        pop bc
        ld (hl),c
        inc l
        ld (hl),0
        ; the info: the mode, the palette, the cell records
        ld l,INFO
        call needpicture
        ld (hl),a
        inc hl
        ld bc,VENTRY*256+0
        call setreg
        ld a,VRGB
        out (SELECT),a
        ld bc,PALBYTES
.pal:   in a,(DATA)
        ld (hl),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.pal
        ld bc,VRECINDEX*256+0
        call setreg
        ld a,VRECDATA
        out (SELECT),a
        ld bc,RECBYTES
.rec:   in a,(DATA)
        ld (hl),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.rec
        pop de
        push de
        ld ixh,d                ; the header
        ld ixl,0
        ld de,HDRLEN
        xor a
        ld bc,W_TAPE
        call tapecall
        jp nc,.fail
        call second
        pop de
        push de
        ld ixh,d
        ld ixl,INFO
        ld de,INFOLEN
        ld a,$FF
        ld bc,W_TAPE
        call tapecall
        jp nc,.fail
        call needpicture
        ld b,a
        add a,a
        add a,b
        ld b,a                  ; blocks
        ld c,VIDEOBANK
.block: push bc
        call second
        pop bc
        pop de
        push de
        push bc
        ld h,0
        call windowbank         ; the window shows video memory, 8K at a time
        ld ixh,d
        ld ixl,0
        ld de,BLOCK
        ld a,$FF
        ld bc,W_TAPE
        call tapecall
        pop bc
        jp nc,.fail
        inc c
        djnz .block
        pop de
        CLOSEWINDOW
        ld hl,NAMELEN
        add hl,sp
        ld sp,hl
        DONE
.fail:  pop de
        ld ixl,a
        CLOSEWINDOW
        ld a,ixl
        jp tapefail
starttape:
        db "Start tape, then press any key.",0

loadcmd:
        call nameread
        push de
        push bc
        NEEDVIDEO
        pop bc
        pop de
        ld hl,-NAMELEN
        add hl,sp
        ld sp,hl
        call namecopy
        ld b,SYSHIGH
        ld c,0
        OPENBANK
        ld hl,8
        add hl,sp
        push de
        ld e,NAMEAT             ; the name asked for, into the window
        ld bc,NAMELEN
        ldir
.find:  pop de
        push de
        ld ixh,d
        ld ixl,0
        ld de,HDRLEN
        xor a
        scf
        ld bc,R_TAPE
        call tapecall
        jp c,.header
        or a
        jp z,.find              ; a bad block: look again
        jp .fail
.header:
        pop de
        push de
        ld h,d
        ld l,0
        ld a,(hl)
        cp TAPEPICTURE
        jp nz,.find
        ld l,NAMEAT
        ld a,(hl)
        cp $FF
        jp z,.found             ; any name
        ld e,1
        ld b,NAMELEN
.same:  ld a,(de)
        cp (hl)
        jp nz,.find
        inc e
        inc l
        djnz .same
.found: pop de
        push de
        ld ixh,d
        ld ixl,INFO
        ld de,INFOLEN
        ld a,$FF
        scf
        ld bc,R_TAPE
        call tapecall
        jp nc,.fail
        pop de
        push de
        ld h,d
        ld l,INFO
        ld a,(hl)               ; the picture's mode
        or a
        jp z,.bad
        cp PICTUREMODES
        jp nc,.bad
        pop de
        ld ixl,a                ; (CLOSEWINDOW takes its own from the stack)
        CLOSEWINDOW
        ld c,ixl
        call modeto             ; as *mode: windows closed, the screen cleared
        ld b,SYSHIGH
        ld c,0
        OPENBANK
        push de
        ld h,d
        ld l,INFO+1
        ld bc,VENTRY*256+0
        call setreg
        ld a,VRGB
        out (SELECT),a
        ld bc,PALBYTES
.pal:   ld a,(hl)
        out (DATA),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.pal
        ld bc,VRECINDEX*256+0
        call setreg
        ld a,VRECDATA
        out (SELECT),a
        ld bc,RECBYTES
.rec:   ld a,(hl)
        out (DATA),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.rec
        call needpicture
        ld b,a
        add a,a
        add a,b
        ld b,a
        ld c,VIDEOBANK
.block: pop de
        push de
        push bc
        ld h,0
        call windowbank
        ld ixh,d
        ld ixl,0
        ld de,BLOCK
        ld a,$FF
        scf
        ld bc,R_TAPE
        call tapecall
        pop bc
        jp nc,.fail
        inc c
        djnz .block
        pop de
        CLOSEWINDOW
        ld hl,NAMELEN
        add hl,sp
        ld sp,hl
        DONE
.bad:   xor a
.fail:  pop de
        ld ixl,a
        CLOSEWINDOW
        ld a,ixl
        jp tapefail

        include "bigwin.inc"
        WINDOWCODE
        FAILURES
        ASSERT $ <= GATE

        include "gate.inc"
        ds $4000-$, $FF
        SAVEBIN "bank-f1.bin", $2000, $2000
