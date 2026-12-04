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
        db "window",0           ; *window in modes 1-6 (bigwindow.inc): this bank is asked before bank F2, which has it for modes 0-2
        dw bigwindow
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
copy16: ld ix,-12
        add ix,sp
        ld sp,ix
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
        CHIPDONE B16_COPYCMD
c16end: ld hl,12
        add hl,sp
        ld sp,hl
        ret
        include "channels.inc"
        WINDOWCODE
        FAILURES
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
