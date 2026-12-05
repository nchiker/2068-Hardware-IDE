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
        ASSERT $ == BOX16
        jp box16                ; *box in modes 3-6 (step D3)
        ASSERT $ == COPY16
        jp copy16               ; *copy in modes 3-6
names:  db "put",0
        dw put
        db "get",0
        dw get
        db "fill",0
        dw fill
        db "window",0           ; *window in every mode (bigwindow.inc; mode 0 refuses it at run time)
        dw bigwindow
        db "draw",0             ; step F, motion: the words are above the gate (docs/STEP_F_PLAN.md section 4)
        dw drawcmd
        db "show",0
        dw showcmd
        db "flip",0
        dw flipcmd
        db "camera",0
        dw cameracmd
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

; ---- *box and *copy in modes 3-6 (step D3) -----------------------------------------------------------------------------
; Bank F2 far-calls these when the SCLD 2 shows mode 3-6, with the statement read and its numbers on the calculator's
; stack. The numbers are 16 bits (any number 0-65535; report B for a negative or a bigger one). x is 0-511; y is from the
; bottom on BASIC's lines, as PLOT's (176 in modes 3 and 4, 368 in modes 5 and 6); what lies outside is left out, with no
; report. The chip draws in window 0 of the ROM's register set, as *box does in modes 1 and 2; there is no stock screen
; memory to write to in these modes. Written for TS2068 Hardware Lab (MIT).
B16_MODE   equ $41
B16_REGSET equ $4A
B16_PINDEX equ $50
B16_PDATA  equ $51
B16_COMMAND equ $52
B16_WINDOW equ $53
B16_BOXCMD equ 4
B16_COPYCMD equ 5
B16_WIDTH  equ 512

; HL := the number on top of the calculator's stack.
take16: CALLSTOCK FP2BC
        jp c,outofrange
        jp nz,outofrange
        ld h,b
        ld l,c
        ret

; HL := the number on top of the calculator's stack, signed: -32768 to 32767, else "B Integer out of range" (step F: *camera, *sprite).
; FP2BC gives NZ for a negative number and its size in BC.
signed16:
        CALLSTOCK FP2BC
        jp c,outofrange
        jr z,.pos
        ld a,b                  ; negative: the size must be 32768 or less
        cp $80
        jr c,.neg
        jp nz,outofrange
        ld a,c
        or a
        jp nz,outofrange
.neg:   ld a,c
        cpl
        ld l,a
        ld a,b
        cpl
        ld h,a
        inc hl
        ret
.pos:   bit 7,b
        jp nz,outofrange
        ld h,b
        ld l,c
        ret

; BC := the lines BASIC's graphics have: 176 (modes 3, 4) or 368 (modes 5, 6).
ylines: ld a,B16_MODE
        out (SELECT),a
        in a,(DATA)
        ld bc,176
        cp 5
        ret c
        ld bc,368
        ret

; The part of a run that is inside: HL = where it starts, DE = its size, BC = the limit. Carry if nothing is left (no size,
; or it starts at or past the limit); else DE = the size that is inside. Keeps HL, BC.
clip16: ld a,d
        or e
        jr z,.none
        push hl
        or a
        sbc hl,bc               ; start - limit: carry if the start is inside
        jr nc,.nonepop
        ld a,l
        cpl
        ld l,a
        ld a,h
        cpl
        ld h,a
        inc hl                  ; HL = the room, limit - start
        push hl
        or a
        sbc hl,de               ; room - size: carry if the size does not fit
        pop hl
        jr nc,.fits
        ex de,hl                ; DE = the room
.fits:  pop hl
        or a
        ret
.nonepop:
        pop hl
.none:  scf
        ret

; The picture line (from the top) of a run: BASIC's lines - start - size. Frame (IX): the start at +A, the size at +6.
        MACRO TOPLINE start
        ld l,(ix+start)
        ld h,(ix+start+1)
        ld e,(ix+6)
        ld d,(ix+7)
        add hl,de
        ex de,hl
        call ylines
        ld h,b
        ld l,c
        or a
        sbc hl,de
        ld (ix+start),l
        ld (ix+start+1),h
        ENDM
; Two bytes of the frame to the chip's parameters.
        MACRO OUT16 at
        ld a,(ix+at)
        out (DATA),a
        ld a,(ix+at+1)
        out (DATA),a
        ENDM
        MACRO TAKE16 at
        call take16
        ld (ix+at),l
        ld (ix+at+1),h
        ENDM
; The ROM's register set, window 0, the parameters ready from 0 (the program's register set is on the stack).
        MACRO SELECTCHIP
        ld a,B16_REGSET
        out (SELECT),a
        in a,(DATA)
        push af                 ; the program's register set
        ld a,1
        out (DATA),a            ; the ROM's
        ld a,B16_WINDOW
        out (SELECT),a
        xor a
        out (DATA),a            ; window 0
        ld a,B16_PINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,B16_PDATA
        out (SELECT),a
        ENDM
        MACRO CHIPDONE command
        ld a,B16_COMMAND
        out (SELECT),a
        ld a,command
        out (DATA),a
        ld a,B16_REGSET
        out (SELECT),a
        pop af
        out (DATA),a            ; back to the program's register set
        ENDM

box16:  ld ix,-8
        add ix,sp
        ld sp,ix
        TAKE16 6
        TAKE16 4
        TAKE16 2
        TAKE16 0
        call ylines
        ld l,(ix+2)
        ld h,(ix+3)
        ld e,(ix+6)
        ld d,(ix+7)
        call clip16
        jp c,b16end
        ld (ix+6),e
        ld (ix+7),d
        ld l,(ix+0)
        ld h,(ix+1)
        ld e,(ix+4)
        ld d,(ix+5)
        ld bc,B16_WIDTH
        call clip16
        jp c,b16end
        ld (ix+4),e
        ld (ix+5),d
        TOPLINE 2
        SELECTCHIP
        OUT16 0                 ; 0-1: x
        OUT16 2                 ; 2-3: the line from the top
        OUT16 4                 ; 4-5: width
        OUT16 6                 ; 6-7: height
        ld a,B16_PINDEX
        out (SELECT),a
        ld a,15
        out (DATA),a
        ld a,B16_PDATA
        out (SELECT),a
        xor a
        out (DATA),a            ; 15: in the ink
        CHIPDONE B16_BOXCMD
b16end: ld hl,8
        add hl,sp
        ld sp,hl
        ret

; *copy x,y,width,height,to-x,to-y: the destination's limits first, then the source's, as modes 1 and 2 do.
; Frame (IX): +0 x, +2 y, +4 width, +6 height, +8 to-x, +10 to-y.
copy16: ld ix,-14
        add ix,sp
        ld sp,ix
        TAKEBYTE                ; step F: the picture to copy from, 0 or 1, or 255 for the drawn one (bank F2 put it last)
        ld (ix+12),a
        TAKE16 10               ; the numbers come off last first
        TAKE16 8
        TAKE16 6
        TAKE16 4
        TAKE16 2
        TAKE16 0
        call ylines
        ld l,(ix+10)            ; the destination: its line and the height that fits
        ld h,(ix+11)
        ld e,(ix+6)
        ld d,(ix+7)
        call clip16
        jp c,c16end
        ld (ix+6),e
        ld (ix+7),d
        ld l,(ix+8)             ; its x and the width that fits
        ld h,(ix+9)
        ld e,(ix+4)
        ld d,(ix+5)
        ld bc,B16_WIDTH
        call clip16
        jp c,c16end
        ld (ix+4),e
        ld (ix+5),d
        call ylines             ; the source's line, then its x, against the sizes that fit at the destination
        ld l,(ix+2)
        ld h,(ix+3)
        ld e,(ix+6)
        ld d,(ix+7)
        call clip16
        jp c,c16end
        ld (ix+6),e
        ld (ix+7),d
        ld l,(ix+0)
        ld h,(ix+1)
        ld e,(ix+4)
        ld d,(ix+5)
        ld bc,B16_WIDTH
        call clip16
        jp c,c16end
        ld (ix+4),e
        ld (ix+5),d
        TOPLINE 2
        TOPLINE 10
        SELECTCHIP
        OUT16 0                 ; 0-1: x
        OUT16 2                 ; 2-3: its line from the top
        OUT16 4                 ; 4-5: width
        OUT16 6                 ; 6-7: height
        OUT16 8                 ; 8-9: to-x
        OUT16 10                ; 10-11: the destination's line from the top
        ld a,(ix+12)
        cp 255
        jr z,.plain
        or $80                  ; parameter 14: "copy from" and the picture. The scroll shares this command: it is put back to 0 below.
        ld b,a
        ld a,B16_PINDEX
        out (SELECT),a
        ld a,14
        out (DATA),a
        ld a,B16_PDATA
        out (SELECT),a
        ld a,b
        out (DATA),a
        ld a,B16_COMMAND
        out (SELECT),a
        ld a,B16_COPYCMD
        out (DATA),a
        ld a,B16_PINDEX         ; the write below waits for the copy: the chip is busy
        out (SELECT),a
        ld a,14
        out (DATA),a
        ld a,B16_PDATA
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,B16_REGSET
        out (SELECT),a
        pop af
        out (DATA),a            ; back to the program's register set
        jr c16end
.plain: CHIPDONE B16_COPYCMD
c16end: ld hl,14
        add hl,sp
        ld sp,hl
        ret
        include "channels.inc"
        STOCKSUBS
VMODE     equ $41
VREGSET   equ $4A
VPINDEX   equ $50
VPDATA    equ $51
ATTRP     equ $5C8D
        include "bigchip.inc"
        include "bigwindow.inc"
        include "bigdrv.inc"
codeend:
        ASSERT $ <= GATE

        include "gate.inc"

; ---- Motion (step F): *draw p, *show p, *flip ---------------------------------------------------------------------------------
; Above the gate. The chip's registers: $46 the picture shown (takes effect at line 39 of the frame), $47 the picture drawn on, $65
; the frame counter. Every motion word needs mode 1-6 ("J Invalid I/O device" in mode 0 or without an SCLD 2).
M_SHOWN   equ $46
M_DRAWN   equ $47
M_FRAME   equ $65

; Mode 1-6, or J.
motionmode:
        ld a,VMODE
        call getreg
        or a
        jp z,refused
        ret
; One number 0 or 1, the statement's end, the mode: C = it.
onepicture:
        NUMBER
        call ends
        TAKEBYTE
        cp 2
        jp nc,outofrange
        ld c,a
        call motionmode
        ret
; Wait for a frame to pass: read the frame counter, then wait until it changes (it works with interrupts off). Uses A, E.
waitframe:
        ld a,M_FRAME
        call getreg
        ld e,a
.again: ld a,M_FRAME
        call getreg
        cp e
        jr z,.again
        ret

; *draw p: BASIC and the stock view draw on picture p from now on. The chip draws what is marked into the old one first.
drawcmd:
        call onepicture
        ld b,M_DRAWN
        call setreg
        DONE
; *show p: picture p is shown from the next latch; returns after the flip, or at once if p is shown already.
showcmd:
        call onepicture
        ld a,M_SHOWN
        call getreg
        cp c
        jr z,.done
        ld b,M_SHOWN
        call setreg
        call waitframe
.done:  DONE
; *flip: show the drawn picture and draw the other from now on; returns after the flip. Drawn = shown: only switches drawing.
flipcmd:
        call ends
        call motionmode
        ld a,M_DRAWN
        call getreg
        ld d,a                  ; D = drawn
        ld a,M_SHOWN
        call getreg
        cp d
        jr z,.only              ; the drawn picture is the one shown
        ld c,d
        ld b,M_SHOWN
        call setreg
        ld a,M_FRAME
        call getreg
        ld e,a
        ld a,d
        xor 1
        ld c,a
        ld b,M_DRAWN
        call setreg
.wait:  ld a,M_FRAME
        call getreg
        cp e
        jr z,.wait
        DONE
.only:  ld a,d
        xor 1
        ld c,a
        ld b,M_DRAWN
        call setreg
        DONE
; *camera x,y: the view moves; the bottom left of BASIC's area shows picture point x,y (counted like PLOT), wrapping; the lower screen stays.
; The chip's registers: $68-$69 x (signed 16 bits, taken modulo the width), $6A-$6B the top line, which is the negative of PLOT's y (taken modulo
; 176 or 368). Each value commits when its high byte is written; both go live at line 39 of a frame.
M_XLOW    equ $68
M_YLOW    equ $6A
cameracmd:
        NUMBER
        COMMA
        NUMBER
        call ends
        call signed16           ; y
        ld a,h                  ; -32768 has no negative in 16 bits (it would land 64 lines off): y is -32767 to 32767
        xor $80
        or l
        jp z,outofrange
        ld a,l
        cpl
        ld l,a
        ld a,h
        cpl
        ld h,a
        inc hl                  ; -y
        push hl
        call signed16           ; x
        call motionmode
        ld b,M_XLOW
        ld c,l
        call setreg
        inc b
        ld c,h
        call setreg
        pop hl
        ld b,M_YLOW
        ld c,l
        call setreg
        inc b
        ld c,h
        call setreg
        DONE
motionend:
        ds RETURNDOOR-$, $FF
        jp tobank               ; door 2 (only bank $F0 is ever entered)
        ASSERT $ == CHOUT
        jp chanout              ; a channel of ours: a character out (channels.inc)
        ASSERT $ == CHIN
        jp chanin               ; and in
        ASSERT $ <= $3D10
        ds $3D10-$, $FF
        INCBIN "../../roms/ts2068-0.rom", $3D10, $2F0   ; the stock font from $3D10, where the home ROM has it: slot 1 reads
        ASSERT $ == $4000                               ; of the font (bigdrv.inc) give the stock bytes; $3D00-$3D0F are the doors
        SAVEBIN "bank-f0.bin", $2000, $2000
