; Command bank $F0: the screen. Words and commands: docs/COMMANDS.md.
;   *put n     copy the screen into added-memory bank n
;   *get n     bring it back. A bank "*put" has not filled stops with "End of file", changing nothing.
;   *fill n    fill the screen's colour bytes with n (a small command the tests use)
;   @name      the functions (functions.inc, above the gate)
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
        ASSERT $ == FNENTRY
        jp fnentry              ; the function door (functions.inc)
names:  db "sprite",0           ; step G: the words a game calls every frame come first (the search costs about 250 T for each name passed)
        dw spritecmd
        db "hide",0
        dw hidecmd
        db "touch",0
        dw touchcmd
        db "hit",0
        dw hitcmd
        db "camera",0
        dw cameracmd
        db "draw",0             ; step F, motion: the words are above the gate (docs/STEP_F_PLAN.md section 4)
        dw drawcmd
        db "show",0
        dw showcmd
        db "flip",0
        dw flipcmd
        db "shape",0
        dw shapecmd
        db "put",0
        dw put
        db "get",0
        dw get
        db "fill",0
        dw fill
        db "window",0           ; *window in every mode (bigwindow.inc; mode 0 refuses it at run time)
        dw bigwindow
        db "keys",0             ; step Q
        dw keyscmd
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
        ld b,0
        call dmascreen          ; the screen to the bank
        ld a,d
        add a,high SCREENBYTES
        ld d,a
        ld e,low SCREENBYTES    ; DE = just after the saved screen, in the window
        ld hl,marker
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
        ld b,1
        call dmascreen          ; the bank to the screen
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

; *keys n: 1, the new keys press no stock key (until a report); 0, they do again.
keyscmd:
        NUMBER
        call ends
        TAKEBYTE
        cp 2
        jp nc,outofrange
        ld c,a
        ld b,KEYCONTROL
        call setreg
        DONE

marker: db "SCR1"

; The screen (the 2068's own RAM at $4000, 6,912 bytes) to (B = 0) or from (B = 1) the start of added bank C, by the
; DMA, which does not go through the slots. C is a fitted bank, so it cannot be refused. Keeps C and DE.
dmascreen:
        push de
        ld a,c
        rrca
        rrca
        rrca
        ld e,a                  ; bank x 8192: middle byte E and $E0, high byte E and $1F
        DMASTART
        bit 0,b
        jr nz,.get
        call .screen
        call .bank
        jr .length
.get:   call .bank
        call .screen
.length:
        xor a
        out (DATA),a
        ld a,high SCREENBYTES
        out (DATA),a
        ASSERT low SCREENBYTES == 0
        xor a
        out (DATA),a
        out (DATA),a            ; byte 11
        DMARUN
        pop de
        ret
.screen:
        xor a
        out (DATA),a            ; place 0
        out (DATA),a
        ld a,high SCREEN
        out (DATA),a
        xor a
        out (DATA),a
        ret
.bank:  ld a,P_ADDED
        out (DATA),a
        xor a
        out (DATA),a
        ld a,e
        and $E0
        out (DATA),a
        ld a,e
        and $1F
        out (DATA),a
        ret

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
take16: call fp2bc_sub
        jp c,outofrange
        jp nz,outofrange
        ld h,b
        ld l,c
        ret

; HL := the number on top of the calculator's stack, signed: -32768 to 32767, else "B Integer out of range" (step F: *camera, *sprite).
; FP2BC gives NZ for a negative number and its size in BC.
signed16:
        call fp2bc_sub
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
        STOCKSUBS_FAST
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
; The number after NUMBER and `ends` (the word calls `ends` itself: it drops the word's return address, so it cannot be one level down): 0 or 1, the mode: C = it.
onepicture:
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

; "With flip" off ($64 bit 2; bits 0, 1 and 3 kept): *draw and *show keep today's timing, camera and sprite changes show at the next latch. Keeps C.
noflip:
        push bc
        ld a,M_SPRCTL
        call getreg
        and 11
        ld c,a
        ld b,M_SPRCTL
        call setreg
        pop bc
        ret

; *draw p: BASIC and the stock view draw on picture p from now on. The chip draws what is marked into the old one first.
drawcmd:
        NUMBER
        call ends
        call onepicture
        call noflip
        ld b,M_DRAWN
        call setreg
        DONE
; *show p: picture p is shown from the next latch; returns after the flip, or at once if p is shown already.
showcmd:
        NUMBER
        call ends
        call onepicture
        call noflip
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
        ld a,M_SPRCTL           ; "with flip" (bit 2): camera and sprite changes wait for this flip's picture (set before $46 is written)
        call getreg
        or 4
        ld c,a
        ld b,M_SPRCTL
        call setreg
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
; ---- Sprites (step F3) ----------------------------------------------------------------------------------------------------------
; The chip's registers: $60 the sprite (resets the byte pointer), $61 its 8 bytes in turn (x lo, hi, the line of its top lo, hi, shape, flags:
; bit 0 visible, 1 mirrored, 2 upside down), $62 see-through colour, $63 background colour, $64 bit 0 shown, bit 1 go (the records go live at
; the next latch). Command 11 grabs a shape, $83 asks the touches, $84 asks if two sprites overlap.
M_SPRITE  equ $60
M_SPRDATA equ $61
M_BACK    equ $63
M_SPRCTL  equ $64
M_AINDEX  equ $56
M_ADATA   equ $57
M_GRAB    equ 11
M_TOUCHES equ $83
M_OVERLAP equ $84
LOWADDR   equ 23756             ; *touch and *hit store above the 2068's system variables (they end at STRMN, $5CCB)

; An optional ",number": when running its value goes on the calculator's stack, or 0 if it is left out. Z = left out.
optnum: ld hl,(CHADD)
        ld a,(hl)
        cp ','
        jr z,.some
        bit 7,(iy+1)
        jr z,.no
        xor a
        call stka_sub
.no:    xor a
        ret
.some:  rst $20
        NUMBER
        or 1
        ret
; HL := the picture line of the top of a 16-line shape whose bottom is at PLOT y, in HL: lines - 16 - y.
topline16:
        push hl
        call ylines
        ld hl,-16
        add hl,bc
        pop de
        or a
        sbc hl,de
        ret
; HL := an address from the stack that has 64 bytes above the system variables and below 65536 (B Integer out of range otherwise).
takeaddr:
        call take16
        ld de,LOWADDR
        or a
        sbc hl,de
        jp c,outofrange
        add hl,de
        ret
takeaddr64:
        call takeaddr
        push hl
        ld de,63
        add hl,de
        pop hl
        ret nc
        jp outofrange
; Sprite (IX+4)'s six bytes into (IX+8...); the byte pointer is left after them.
spriteread:
        ld b,M_SPRITE
        ld c,(ix+4)
        call setreg
        ld a,M_SPRDATA
        out (SELECT),a
        push ix
        pop hl
        ld de,8
        add hl,de
        ld b,6
.r:     in a,(DATA)
        ld (hl),a
        inc hl
        djnz .r
        ret

        include "sprwait.inc"   ; shared with bank F2

; *sprite n,x,y[,p[,f]]: sprite n with its bottom left pixel at SCREEN point x,y (counted like PLOT), shape p (left out: the shape and the
; mirror stay), f: 0 none, 1 mirrored, 2 upside down, 3 both. Shows the sprites. Written through the shadow records with go set, so the
; statement's sprite changes all at once at the next latch.
; Frame (IX): +0 x, +2 the line of the top, +4 n, +5 p, +6 f, +7 1 if p was given, +8 the record's six bytes.
spritecmd:
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call optnum             ; p (0 when left out)
        jr z,.nop
        call optnum             ; f
        ld a,1
        jr .k
.nop:   bit 7,(iy+1)
        jr z,.nof
        xor a
        call stka_sub           ; f = 0
.nof:   xor a
.k:     bit 7,(iy+1)
        jr z,.end
        call stka_sub           ; 1 if p was given
.end:   call ends
        ld ix,-14
        add ix,sp
        ld sp,ix
        TAKEBYTE
        ld (ix+7),a
        TAKEBYTE
        cp 4
        jp nc,outofrange
        ld (ix+6),a
        TAKEBYTE
        ld (ix+5),a
        call signed16
        call topline16
        ld (ix+2),l
        ld (ix+3),h
        call signed16
        ld (ix+0),l
        ld (ix+1),h
        TAKEBYTE
        cp 64
        jp nc,outofrange
        ld (ix+4),a
        call motionmode
        call spwait             ; a change still waiting from an earlier frame is not dropped
        call spriteread
        ld a,(ix+0)
        ld (ix+8),a
        ld a,(ix+1)
        ld (ix+9),a
        ld a,(ix+2)
        ld (ix+10),a
        ld a,(ix+3)
        ld (ix+11),a
        ld a,(ix+13)
        or 1                    ; visible
        ld c,a
        ld a,(ix+7)
        or a
        jr z,.keep
        ld a,(ix+5)
        ld (ix+12),a
        ld a,(ix+6)
        add a,a
        or 1
        ld c,a
.keep:  ld (ix+13),c
        ld a,M_SPRCTL           ; go off while the record is written: a latch at line 39 must not take half of it (step F fresh review M1)
        call getreg
        and 13                   ; shown and "with flip" as they were
        ld c,a
        ld b,M_SPRCTL
        call setreg
        ld b,M_SPRITE
        ld c,(ix+4)
        call setreg             ; the pointer back to the start
        ld a,M_SPRDATA
        out (SELECT),a
        push ix
        pop hl
        ld de,8
        add hl,de
        ld b,6
.w:     ld a,(hl)
        out (DATA),a
        inc hl
        djnz .w
        call spstamp
        ld a,M_SPRCTL
        call getreg
        and 12                   ; "with flip" as it was
        or 3                    ; shown, and go
        ld c,a
        ld b,M_SPRCTL
        call setreg
        ld hl,14
        add hl,sp
        ld sp,hl
        DONE

; *hide n: sprite n is not shown (its place, shape and mirror stay).
hidecmd:
        NUMBER
        call ends
        TAKEBYTE
        cp 64
        jp nc,outofrange
        ld d,a
        call motionmode
        call spwait
        ld b,M_SPRITE
        ld c,d
        call setreg
        ld a,M_SPRDATA
        out (SELECT),a
        ld b,5
.skip:  in a,(DATA)
        djnz .skip
        in a,(DATA)             ; the flags
        and $FE
        ld e,a
        ld a,M_SPRCTL           ; go off while the byte is written (as *sprite)
        call getreg
        and 13                   ; shown and "with flip" as they were
        ld c,a
        ld b,M_SPRCTL
        call setreg
        ld b,M_SPRITE
        ld c,d
        call setreg
        ld a,M_SPRDATA
        out (SELECT),a
        ld b,5
.skip2: in a,(DATA)             ; (a read steps the pointer; nothing is written)
        djnz .skip2
        ld a,e
        out (DATA),a
        call spstamp
        ld a,M_SPRCTL
        call getreg
        and 13
        or 2                    ; the shown and "with flip" bits as they were, and go
        ld c,a
        ld b,M_SPRCTL
        call setreg
        DONE

; HL := HL + the stock view's offset (register A: $58 columns or $59 rows, in cells of 8 pixels) in modes 1 and 2, where window 0 is the stock view
; and *box, PLOT and *copy draw through it (step F fresh review L3: *shape followed no moved view).
M_VIEWLEFT equ $58
M_VIEWTOP  equ $59
viewadd:
        ld d,a
        ld a,B16_MODE
        call getreg
        cp 3
        ret nc
        ld a,d
        call getreg
        ld e,a
        ld d,0
        ex de,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,de
        ret
; *shape p,x,y: shape p from the 16 x 16 pixels whose bottom left is PLOT point x,y of the drawn picture (chip command 11).
; Frame (IX): +0 x, +2 the line of the top, +4 p.
shapecmd:
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call ends
        ld ix,-6
        add ix,sp
        ld sp,ix
        call signed16
        call topline16
        ld a,M_VIEWTOP
        call viewadd
        ld (ix+2),l
        ld (ix+3),h
        call signed16
        ld a,M_VIEWLEFT
        call viewadd
        ld (ix+0),l
        ld (ix+1),h
        TAKEBYTE
        ld (ix+4),a
        call motionmode
        SELECTCHIP
        OUT16 0
        OUT16 2
        xor a
        out (DATA),a
        out (DATA),a
        out (DATA),a
        out (DATA),a
        ld a,(ix+4)
        out (DATA),a            ; parameter 8: the shape
        CHIPDONE M_GRAB
        ld hl,6
        add hl,sp
        ld sp,hl
        DONE

; *touch a[,b]: 64 bytes at a, one for each sprite: bit 0 = it touched a sprite, bit 1 = it touched the background, since the last asked; then
; they are cleared (the ones @touch has not asked for are in them too). With b: b is the background colour from now on.
; Frame (IX): +0 a, +2 b, +3 1 if b was given, +4 the 16 bytes of answers.
touchcmd:
        NUMBER
        call optnum
        ld a,0
        jr z,.k
        ld a,1
.k:     bit 7,(iy+1)
        jr z,.e
        call stka_sub
.e:     call ends
        ld ix,-20               ; +0 a, +2 b, +3 asked, +4 the 16 answers
        add ix,sp
        ld sp,ix
        TAKEBYTE
        ld (ix+3),a
        TAKEBYTE
        ld (ix+2),a
        call takeaddr64
        ld (ix+0),l
        ld (ix+1),h
        call motionmode
        ld a,(ix+3)
        or a
        jr z,.ask
        ld b,M_BACK
        ld c,(ix+2)
        call setreg
.ask:   ld de,4
        push ix
        pop hl
        add hl,de               ; HL = the answers' place in the frame
        call gathertouches
        ld bc,CMDINDEX*256+TOUCHMODE
        call setreg
        ld bc,CMDDATA*256+0     ; all of them are told now: none is kept
        call setreg
        ld l,(ix+0)             ; the destination (the frame is dropped through SP below); IX walks along the answers
        ld h,(ix+1)
        ld de,4
        add ix,de
        ld d,8
.grp:   ld c,(ix+0)             ; eight sprites' bits, and the eight picture bits of the same sprites
        ld b,(ix+8)
        DUP 8
        srl b
        ld a,0
        adc a,a
        srl c
        adc a,a                 ; bit 1 the picture, bit 0 a sprite
        ld (hl),a
        inc hl
        EDUP
        inc ix
        dec d
        jr nz,.grp
        ld hl,20
        add hl,sp
        ld sp,hl
        DONE

; HL = 16 bytes of room. Out: the touches since they were last told: the ones kept (TOUCHHELD) and the chip's new ones, which the chip
; then forgets; 8 bytes "touched a sprite", then 8 "touched the picture", a bit for each sprite. The caller says what is kept afterwards.
; Kept ones from another video mode do not count. Uses A, BC, DE, HL.
gathertouches:
        ld bc,CMDINDEX*256+TOUCHMODE
        call setreg
        ld a,CMDDATA
        call getreg
        ld e,a                  ; E = the mode they belong to
        ld a,B16_MODE
        call getreg
        cp e
        ld d,$FF
        jr z,.same
        ld d,0
.same:  ld bc,CMDINDEX*256+TOUCHHELD
        call setreg
        ld a,CMDDATA
        out (SELECT),a
        push hl
        ld b,16
.kept:  in a,(DATA)             ; a read of the data steps the index
        and d
        ld (hl),a
        inc hl
        djnz .kept
        pop hl
        SELECTCHIP
        CHIPDONE M_TOUCHES
        ld a,M_AINDEX           ; the answers in one pass
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,M_ADATA
        out (SELECT),a
        ld b,16
.new:   in a,(DATA)
        or (hl)
        ld (hl),a
        inc hl
        djnz .new
        ret
; Keep the 16 bytes at HL as the touches not yet told, for the mode shown. Uses A, BC, HL.
keeptouches:
        ld bc,CMDINDEX*256+TOUCHHELD
        call setreg
        ld a,CMDDATA
        out (SELECT),a
        ld b,16
.put:   ld a,(hl)
        out (DATA),a
        inc hl
        djnz .put
        ld a,B16_MODE           ; the index is at TOUCHMODE now
        call getreg
        ld c,a
        ld b,CMDDATA
        jp setreg

; *hit a,n,m: 1 at address a if sprites n and m, both shown, overlap now (their shapes' pixels, from the records as last written), else 0.
; Frame (IX): +0 a, +2 n, +3 m.
hitcmd:
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call ends
        ld ix,-4
        add ix,sp
        ld sp,ix
        TAKEBYTE
        cp 64
        jp nc,outofrange
        ld (ix+3),a
        TAKEBYTE
        cp 64
        jp nc,outofrange
        ld (ix+2),a
        call takeaddr
        ld (ix+0),l
        ld (ix+1),h
        call motionmode
        ld d,(ix+2)
        ld e,(ix+3)
        call overlapping
        ld l,(ix+0)
        ld h,(ix+1)
        ld (hl),c
        ld hl,4
        add hl,sp
        ld sp,hl
        DONE
; Do sprites D and E (0-63), both shown, overlap now? Out: C = 1 or 0 (*hit and @hit).
overlapping:
        SELECTCHIP
        ld a,d
        out (DATA),a
        ld a,e
        out (DATA),a
        CHIPDONE M_OVERLAP
        ld a,M_AINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,M_ADATA
        out (SELECT),a
        in a,(DATA)
        ld b,a                  ; 1 if they overlap
        in a,(DATA)             ; bit 0 n shown, bit 1 m shown
        ld c,0
        cp 3
        ret nz
        ld a,b
        cp 1
        ret nz
        inc c
        ret
        include "functions.inc"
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
