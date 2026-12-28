; Command bank $F2: windows, in the QL's style (docs/MACHINE_PLAN.md 4.4 B2; decisions in docs/STATUS.md).
;   (*window is bank F0's, bigwindow.inc, in every mode)
;   *cls #n[,part]                     clear the window: 0 all, 1 above the cursor line, 2 below it, 3 the line,
;                                      4 from the cursor to the end of the line
;   *scroll #n,rows                    move the window's contents down (up if negative); the paper fills in
;   *pan #n,columns                    move them right (left if negative)
; And one word that is not about windows (step I, docs/STEP_I_PLAN.md):
;   *sound chip,register,value[;register,value]...   chip 1 is stock's AY, chip 2 the second one
; And the DMA's word (step M, docs/STEP_M_PLAN.md):
;   *dma sbank,saddress,tbank,taddress,length   banks: 255 the 2068's memory, 0-223 added, 256-319 video, 254 fill
; And two that move one BASIC string or array, or one row of it, by the DMA (docs/STORE_FETCH_PLAN.md):
;   *store bank,address,v      *fetch bank,address,v      v: a$, a$(), a$(i), b(), b(i)
; And the sprites' word (step P, docs/STEP_P_PLAN.md):
;   *sprites s()[,f]   row i of the number array s moves and places sprite f+i-1; columns x, y or x, y, dx, dy, ...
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
names:  db "sprites",0          ; step P: first, a game calls it every frame (above the gate)
        dw spritescmd
        db "cls",0
        dw cls
        db "scroll",0
        dw scroll
        db "pan",0
        dw pan
        db "box",0
        dw boxcmd
        db "copy",0
        dw copycmd
        db "sound",0            ; step I
        dw soundcmd
        db "dma",0              ; step M
        dw dmacmd
        db "store",0
        dw storecmd
        db "fetch",0
        dw fetchcmd
        db 0

; ---- reading the statement ---------------------------------------------------------------------------------------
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
; A box in the selected window, in pixels, in its paper (box) or ink (inkbox): x E, y D, width C (0 = 256), height
; B. Keeps all but A.
inkbox: push hl
        ld h,0
        jr boxwith
box:    push hl
        ld h,1
boxwith:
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
        ld a,h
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
        call stka_sub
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
        TAKESIGNED_FAST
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

; ---- *box x,y,w,h and *copy x,y,w,h,tx,ty (step C2) -----------------------------------------------------------------
; Pixels, from the bottom left as PLOT (owner, 2026-12-01: step C decision 6), on PLOT's 176 lines; clipped at the
; edges, with no report. *box fills in the permanent INK (OVER and INVERSE ignored); *copy moves pixels (and, on whole
; cells, their colours). In modes 1 and 2 both also write stock memory, as stock's PLOT would (decision 2), so POINT
; and SCREEN$ see them; the chip draws first, then the stock writes are made with the watch held, so they are not
; drawn again in stock's colours. Mode 0: "J Invalid I/O device".
PLOTLINES equ 176
VLINK     equ $45
VHOLD     equ 8
VPARAM_PERMINK equ 29           ; the ROM's register set: permanent ink, paper (core/scld2.js, COLOURS_AT)

; Clip a box: x E, y D (from the bottom), width C, height B, to the screen. Z if nothing is left. Then D = the box's
; top line from the top of the screen (176 - y - height).
clip:   ld a,d
        cp PLOTLINES
        jr nc,.none
        ld a,c
        or a
        ret z
        ld a,b
        or a
        ret z
        ld a,e                  ; width: at most 256 - x
        add a,c
        jr nc,.wok
        jr z,.wok               ; exactly 256
        xor a
        sub e
        ld c,a
.wok:   ld a,PLOTLINES          ; height: at most 176 - y
        sub d
        cp b
        jr nc,.hok
        ld b,a
.hok:   ld a,PLOTLINES
        sub d
        sub b
        ld d,a                  ; the top line
        or 1                    ; NZ
        ret
.none:  xor a                   ; Z
        ret

; HL := the stock screen address of line A (0-191, from the top), column 0. Keeps BC, DE.
lineat: push af
        and $C0
        rrca
        rrca
        rrca
        or $40
        ld h,a
        pop af
        push af
        and 7
        or h
        ld h,a
        pop af
        push af
        and $38
        rlca
        rlca
        ld l,a
        pop af
        ret
; HL := the address of pixel x E on line A; C := its bit. Keeps B, D, E.
pixelat:
        call lineat
        ld a,e
        rrca
        rrca
        rrca
        and $1F
        or l
        ld l,a
        ld a,e
        and 7
        ld c,$80
        ret z
.shift: srl c
        dec a
        jr nz,.shift
        ret

; Hold the watch while stock memory is written: $45 as it was is left on the stack for UNHOLD. Keeps BC, DE, HL.
        MACRO HOLD
        ld a,VLINK
        call getreg
        push af
        push bc
        or VHOLD
        ld c,a
        ld b,VLINK
        call setreg
        pop bc
        ENDM
        MACRO UNHOLD
        pop af
        ld c,a
        ld b,VLINK
        call setreg
        ENDM

; Window 0's record takes the permanent colours (the ROM's register set must be in use): ink, paper, and BRIGHT and
; FLASH from ATTR_P. Keeps BC, DE, HL.
boxcolours:
        push bc
        ld bc,VPINDEX*256+VPARAM_PERMINK
        call setreg
        ld a,VPDATA
        call getreg
        ld c,a
        ld a,R_INK
        call recput
        ld a,VPDATA
        call getreg
        ld c,a
        ld a,R_PAPER
        call recput
        ld a,(ATTRP)
        rrca
        rrca
        rrca
        rrca
        and $0C                 ; FLASH to bit 3, BRIGHT to bit 2
        ld c,a
        ld a,R_FLAGS
        call recput
        pop bc
        ret

; Modes 3-6 (step D3): carry clear. The 16-bit *box and *copy are in bank F0.
bigmode:
        ld a,VMODE
        call getreg
        cp 3
        ret
boxbig: FARCALL 0,BOX16
        DONE
copybig:
        FARCALL 0,COPY16
        DONE

boxcmd: NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call ends
        call bigmode
        jp nc,boxbig            ; modes 3-6: bank F0, with 16-bit numbers (step D3)
        TAKEBYTE
        push af                 ; height
        TAKEBYTE
        push af                 ; width
        TAKEBYTE
        push af                 ; y
        TAKEBYTE
        ld e,a                  ; x
        pop af
        ld d,a
        pop af
        ld c,a
        pop af
        ld b,a
        push bc
        push de
        call needmode
        pop de
        pop bc
        call clip
        jr z,.done
        push bc
        push de
        xor a
        call chipon             ; window 0, the stock view; D = the program's register set
        ld a,d
        pop de
        pop bc
        push af
        call boxcolours
        call inkbox             ; the chip first: it draws what is marked before it draws the box
        pop af
        push de
        ld d,a
        call chipoff
        pop de
        HOLD
        call setpixels
        UNHOLD
.done:  DONE

; Set stock pixels on lines D .. D+B-1 (from the top), x E .. E+C-1 (C at least 1).
setpixels:
.line:  push bc
        push de
        ld a,c
        push af                 ; the width
        ld a,d
        call pixelat            ; HL, C = the first pixel
        pop af
        ld b,a
.pixel: ld a,c                  ; at a byte's first pixel with 8 or more to go: the whole byte
        cp $80
        jr nz,.one
        ld a,b
        cp 8
        jr c,.one
        ld (hl),$FF
        inc l
        sub 8
        ld b,a
        jr nz,.pixel
        jr .lined
.one:   ld a,(hl)
        or c
        ld (hl),a
        rrc c
        jr nc,.same
        inc l
.same:  djnz .pixel
.lined:
        pop de
        pop bc
        inc d
        djnz .line
        ret

; An optional ",p" after *copy's sixth number (step F: copy from picture p, 0 or 1). When running, the calculator's stack gets p (checked
; here), or 255 if it was left out, so both ways have seven numbers; while a line is only being checked nothing is put there.
copyfrom:
        ld hl,(CHADD)
        ld a,(hl)
        cp ','
        jr z,.some
        bit 7,(iy+1)
        ret z
        ld a,255
        call stka_sub
        ret
.some:  rst $20
        NUMBER
        bit 7,(iy+1)
        ret z
        TAKEBYTE
        cp 2
        jp nc,outofrange
        call stka_sub
        ret
; The chip's parameter 14 (the ROM's register set is chosen): A.
parm14: push bc
        ld b,a
        ld a,VPINDEX
        out (SELECT),a
        ld a,14
        out (DATA),a
        ld a,VPDATA
        out (SELECT),a
        ld a,b
        out (DATA),a
        pop bc
        ret

copycmd:
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call copyfrom
        call ends
        call bigmode
        jp nc,copybig
        TAKEBYTE
        ld ixh,a                ; the picture to copy from, or 255 (IX is kept by the stock routines and the chip's calls)
        cp 255
        jr z,.nopic
        ld a,$47                ; the drawn picture: the plain copy (stock memory holds it, so POINT sees the copy too)
        call getreg
        cp ixh
        jr nz,.nopic
        ld a,255
        ld ixh,a
.nopic:
        TAKEBYTE
        push af                 ; ty
        TAKEBYTE
        push af                 ; tx
        TAKEBYTE
        push af                 ; height
        TAKEBYTE
        push af                 ; width
        TAKEBYTE
        push af                 ; y
        TAKEBYTE
        ld e,a                  ; x
        pop af
        ld d,a
        pop af
        ld c,a
        pop af
        ld b,a
        pop af
        ld l,a
        pop af
        ld h,a
        push hl
        push bc
        push de
        call needmode
        pop de
        pop bc
        pop hl
        ld a,h                  ; the destination's limits first
        cp PLOTLINES
        jp nc,.done
        ld a,l                  ; width: at most 256 - tx
        add a,c
        jr nc,.wok
        jr z,.wok
        xor a
        sub l
        ld c,a
.wok:   ld a,PLOTLINES          ; height: at most 176 - ty
        sub h
        cp b
        jr nc,.hok
        ld b,a
.hok:   call clip               ; then the source's; D = the source's top line
        jp z,.done
        ld a,PLOTLINES
        sub h
        sub b
        ld h,a                  ; the destination's top line
        push hl
        push bc
        push de
        xor a
        call chipon             ; window 0; D = the program's register set
        ld a,d
        pop de
        pop bc
        pop hl
        push af
        ld a,ixh
        cp 255
        jr z,.here
        or $80                  ; copy from picture p: the chip reads it (stock memory holds the drawn picture only: the stock copy is left out)
        call parm14
.here:  call copybox            ; the chip first
        ld a,ixh
        cp 255
        jr z,.plain
        xor a
        call parm14             ; the ROM's scroll copies from the drawn picture: parameter 14 back to 0
        pop af
        push de
        ld d,a
        call chipoff
        pop de
        DONE
.plain: pop af
        push de
        ld d,a
        call chipoff
        pop de
        HOLD
        call stockcopy
        UNHOLD
.done:  DONE

; Copy stock pixels: from x E, line D (from the top), width C, height B, to x L, line H. Overlaps come out right. When
; x, to-x and the width are whole bytes, a byte at a time; when the lines are whole cells too, the colour bytes go
; with them. Frame (IX): +0 the pixel count, +1 whole bytes (1/0), +2 width, +3 height, +4 x, +5 line, +6 to-x,
; +7 to-line.
stockcopy:
        push ix
        push hl
        push de
        push bc
        ld a,e
        or l
        or c
        and 7
        ld a,0
        jr nz,.bits
        inc a
.bits:  push af                 ; +1: whole bytes
        ld ix,0
        add ix,sp
        ld c,1                  ; lines in order from the top, unless the destination is lower
        ld a,(ix+5)
        ld d,a
        ld a,(ix+7)
        ld e,a
        cp d
        jr c,.order
        jr z,.order
        ld c,-1                 ; from the bottom
        ld a,(ix+3)
        dec a
        ld b,a
        add a,d
        ld d,a
        ld a,b
        add a,e
        ld e,a
.order: ld b,(ix+3)
.row:   push bc
        push de
        call copyrow
        pop de
        pop bc
        ld a,d
        add a,c
        ld d,a
        ld a,e
        add a,c
        ld e,a
        djnz .row
        ld a,(ix+1)             ; the colour bytes, when the copy is of whole cells
        or a
        jr z,.end
        ld a,(ix+3)
        or (ix+5)
        or (ix+7)
        and 7
        jr nz,.end
        call copycells
.end:   pop af
        pop bc
        pop de
        pop hl
        pop ix
        ret

; One line: from line D to line E. B, C, D, E, H, L are lost.
copyrow:
        ld a,(ix+1)
        or a
        jr z,.bits
        ld a,d                  ; whole bytes
        push af
        ld a,e
        ld e,(ix+6)
        call pixelat
        ex de,hl                ; DE = the destination
        pop af
        push de
        ld e,(ix+4)
        call pixelat            ; HL = the source
        pop de
        ld a,(ix+2)
        rrca
        rrca
        rrca
        and $1F
        ld c,a
        ld b,0
        ld a,(ix+4)
        cp (ix+6)
        jr nc,.ldir             ; to the left (or the same place): from the left
        dec c
        add hl,bc
        ex de,hl
        add hl,bc
        ex de,hl
        inc c
        lddr
        ret
.ldir:  ldir
        ret
.bits:  ld a,(ix+2)
        ld (ix+0),a             ; the pixel count
        ld a,(ix+4)
        cp (ix+6)
        jr c,.right
        ld l,(ix+4)             ; to the left: pixel by pixel from the left
        ld h,(ix+6)
        call twopixels
.r:     ld a,(hl)
        and c
        ld a,(de)
        jr z,.r0
        or b
        jr .r1
.r0:    call clearbit
.r1:    ld (de),a
        rrc c
        jr nc,.r2
        inc l
.r2:    rrc b
        jr nc,.r3
        inc e
.r3:    dec (ix+0)
        jr nz,.r
        ret
.right: ld a,(ix+2)             ; to the right: pixel by pixel from the right
        dec a
        ld b,a
        add a,(ix+4)
        ld l,a
        ld a,b
        add a,(ix+6)
        ld h,a
        call twopixels
.l:     ld a,(hl)
        and c
        ld a,(de)
        jr z,.l0
        or b
        jr .l1
.l0:    call clearbit
.l1:    ld (de),a
        rlc c
        jr nc,.l2
        dec l
.l2:    rlc b
        jr nc,.l3
        dec e
.l3:    dec (ix+0)
        jr nz,.l
        ret
; A := A with the bit B clear. Keeps the rest.
clearbit:
        push bc
        ld c,a
        ld a,b
        cpl
        and c
        pop bc
        ret
; From source x L on line D to destination x H on line E: HL = the source byte, C its bit; DE = the destination
; byte, B its bit.
twopixels:
        push hl                 ; the two x
        push de                 ; the two lines
        ld a,e
        ld e,h
        call pixelat            ; the destination: HL, C
        ld b,c
        pop de                  ; D = the source line
        ex (sp),hl              ; the destination's byte kept; L = the source x
        ld e,l
        ld a,d
        call pixelat            ; the source: HL, C (B kept)
        pop de
        ret

; The colour bytes of whole cells: (ix+3)/8 rows, from row (ix+5)/8 to (ix+7)/8, columns (ix+4)/8 to (ix+6)/8.
copycells:
        ld a,(ix+3)
        rrca
        rrca
        rrca
        and $1F
        ld b,a                  ; rows
        ld a,(ix+5)
        rrca
        rrca
        rrca
        and $1F
        ld d,a                  ; source row
        ld a,(ix+7)
        rrca
        rrca
        rrca
        and $1F
        ld e,a                  ; destination row
        ld c,1
        cp d
        jr c,.go
        jr z,.go
        ld c,-1                 ; destination lower: from the bottom row
        ld a,b
        dec a
        push af
        add a,d
        ld d,a
        pop af
        add a,e
        ld e,a
.go:    push bc
        push de
        ld a,d
        ld h,(ix+4)
        call cellat
        push hl
        ld a,e
        ld h,(ix+6)
        call cellat
        ex de,hl                ; DE = destination
        pop hl
        ld a,(ix+2)
        rrca
        rrca
        rrca
        and $1F
        ld c,a
        ld b,0
        ld a,(ix+4)
        cp (ix+6)
        jr nc,.ldir
        dec c
        add hl,bc
        ex de,hl
        add hl,bc
        ex de,hl
        inc c
        lddr
        jr .next
.ldir:  ldir
.next:  pop de
        pop bc
        ld a,d
        add a,c
        ld d,a
        ld a,e
        add a,c
        ld e,a
        djnz .go
        ret
; HL := the colour byte of cell row A, pixel column H (a multiple of 8). Keeps BC, DE.
cellat: push de
        ld l,a
        ld a,h
        rrca
        rrca
        rrca
        and $1F
        ld e,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl               ; row * 32
        ld d,$58
        add hl,de
        pop de
        ret

; ---- the driver ----------------------------------------------------------------------------------------------------
; B = OPOUT (A = the character), OPIN or OPCLOSE; HL = the record (its two bytes: the window number, and winput.inc's).
driver: ld c,a
        ld a,b
        cp OPIN
        jp z,winin              ; winput.inc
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
        or a
        jr z,.sixteen           ; mode 0: 0-15
        and 1                   ; by the mode's colour count: 2, 4 and 6 have 256 colours, 1, 3 and 5 have 16
        ret z                   ; (modes 3-6 are not reached from BASIC until step D2)
.sixteen:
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

; ---- *sound (step I) ---------------------------------------------------------------------------------------------
; *sound chip,register,value[;register,value]...   The pairs are SOUND's, and are done as they are read, as SOUND does
; them. Chip 1 is stock's AY ($F5, $F6); chip 2 is the second AY, whose registers are hardware registers $80-$8F.
; Chip 1 or 2, register 0-15, value 0-255, else "B Integer out of range". The chip (0 or 1 here) waits on the machine
; stack while the pairs are read; it is off again before "ends".
AY_SELECT equ $F5
AY_DATA   equ $F6
AY2REGS   equ $80
soundcmd:
        NUMBER
        bit 7,(iy+1)            ; checking: there is no number to take
        jr z,.chip
        TAKEBYTE
        dec a
        cp 2
        jp nc,outofrange
.chip:  push af
        COMMA
.pair:  NUMBER                  ; the register
        COMMA
        NUMBER                  ; the value
        bit 7,(iy+1)
        jr z,.next
        TAKEBYTE
        push af
        TAKEBYTE
        cp 16
        jp nc,outofrange
        pop de                  ; D = the value
        pop bc                  ; B = the chip
        push bc
        dec b
        jr z,.second
        out (AY_SELECT),a
        ld a,d
        out (AY_DATA),a
        jr .next
.second:
        add a,AY2REGS
        ld b,a
        ld c,d
        call setreg
.next:  ld hl,(CHADD)
        ld a,(hl)
        cp ';'
        jr nz,.done
        rst $20
        jr .pair
.done:  pop af
        call ends
        DONE

; ---- *dma sbank,saddress,tbank,taddress,length (step M) ----------------------------------------------------------
; All five numbers are read and checked before the part is written. "B" a number or bank code out of range, or (the
; part's error 2) a range past the end; "J" (its error 1) the start is in memory that is not fitted.
dmacmd: NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call ends
        call take16
        push bc                 ; the length
        call take16
        push bc                 ; the target address
        call take16             ; BC = the target bank
        pop de
        call dmaplace
        cp P_FILL
        jp z,outofrange         ; fill is a source only
        push de                 ; the target's low 16 bits
        ld b,a
        push bc                 ; B its place, C its high byte
        call take16
        push bc                 ; the source address
        call take16             ; BC = the source bank
        pop de
        call dmaplace
        ld b,a                  ; B the source's place, C its high byte, DE its low 16 bits
        DMASTART
        call dmaout             ; bytes 0-3
        pop bc
        pop de
        call dmaout             ; bytes 4-7
        pop de                  ; the length
; The transfer's bytes 0-7 are written: DE = the length. Write the rest, copy, and end the statement; "B" or "J" if the part
; refuses (it checks everything before anything moves).
dmago:  ld a,e
        out (DATA),a
        ld a,d
        out (DATA),a
        xor a
        out (DATA),a
        out (DATA),a            ; byte 11
        DMARUN
        ld a,DMAINDEX
        out (SELECT),a
        ld a,12
        out (DATA),a
        ld a,DMABYTE
        call getreg             ; the error code
        or a
        jr z,.done
        cp 2
        jp z,outofrange
        jp refused
.done:  DONE
; A whole number 0-65535 off the calculator's stack into BC, else "B".
take16: call fp2bc_sub
        jp c,outofrange
        jp nz,outofrange
        ret
; Bank code BC and address DE: A = the DMA's place, C and DE = its 24-bit address (C the high byte). "B" if the code, an
; address in the 2068's memory below 16384 or a fill value over 255 is out of range. Loses HL.
dmaplace:
        ld a,b
        or a
        jr z,.byte
        dec a                   ; 256-319: video bank C
        jp nz,outofrange
        ld a,c
        cp 64
        jp nc,outofrange
        ld h,P_VIDEO
        jr .banked
.byte:  ld a,c
        cp 255
        jr z,.own
        cp 254
        jr z,.fill
        cp 224
        jp nc,outofrange
        ld h,P_ADDED
.banked:                        ; C x 8192 + DE
        ld a,c
        rrca
        rrca
        rrca
        ld c,a
        and $1F
        ld l,a                  ; the high byte
        ld a,c
        and $E0
        add a,d
        ld d,a
        ld a,l
        adc a,0
        ld c,a
        ld a,h
        ret
.own:   ld a,d
        cp $40
        jp c,outofrange
        ld c,0
        ld a,P_STOCK
        ret
.fill:  ld a,d
        or a
        jp nz,outofrange
        ld c,0
        ld a,P_FILL
        ret
; Four bytes of the transfer: place B, address C:DE, low byte first. Loses A.
dmaout: ld a,b
        out (DATA),a
        ld a,e
        out (DATA),a
        ld a,d
        out (DATA),a
        ld a,c
        out (DATA),a
        ret

; ---- *store bank,address,v and *fetch bank,address,v (docs/STORE_FETCH_PLAN.md) --------------------------------------
; v is a$, a$(), a$(i), b() or b(i). While running, the calculator's stack holds the bank, the address, the subscript if
; there is one, and on top a tag: bits 0-4 the letter, 5 *fetch, 6 a subscript, 7 a string. The variable is looked for
; only when running. A copy is always between the variable's own bytes and the place named, never past either end.
T_FETCH   equ $20
storecmd:
        xor a
        jr varword
fetchcmd:
        ld a,T_FETCH
varword:
        push af                 ; the direction
        NUMBER
        COMMA
        NUMBER
        COMMA
        pop de                  ; D = the direction
        ld hl,(CHADD)
        ld a,(hl)
        or $20
        sub 'a'
        cp 26
        jp nc,nonsense
        inc a                   ; the letter as the variables hold it, 1-26
        or d
        ld e,a                  ; E = the tag
        rst $20
        cp '$'
        jr nz,.number
        set 7,e
        rst $20
        cp '('
        jr nz,.tagged
        jr .open
.number:
        cp '('                  ; a number's name alone is not taken
        jp nz,nonsense
.open:  rst $20
        cp ')'
        jr z,.close
        set 6,e
        push de
        NUMBER                  ; the subscript
        pop de
        ld hl,(CHADD)
        ld a,(hl)
        cp ')'
        jp nz,nonsense
.close: rst $20
.tagged:
        bit 7,(iy+1)            ; running: the tag on top of the numbers (checking: nothing)
        jr z,.read
        ld a,e
        call stka_sub
.read:  call ends
        TAKEBYTE                ; the tag
        push af
        bit 6,a
        call nz,take16          ; BC = the subscript, if there is one
        pop de                  ; D = the tag
        push de
        push bc
        call take16
        push bc                 ; the address
        call take16             ; BC = the bank
        pop de
        call dmaplace
        ld b,a                  ; B the place, C its high byte, DE its low 16 bits
        pop hl                  ; the subscript
        pop af                  ; the tag
        bit 5,a
        jr nz,.place
        bit 2,b                 ; P_FILL: a source only
        jp nz,outofrange
.place: push de
        push bc
        push af
        call findvar            ; DE = the variable's bytes, HL = how many
        DMASTART
        pop af                  ; the tag
        pop bc
        ex (sp),hl              ; HL = the place's low 16 bits; the length waits
        ex de,hl                ; HL = the variable, DE = the place
        bit 5,a
        jr nz,.fetch
        call varout             ; bytes 0-3, the source: the variable
        call dmaout             ; bytes 4-7
        jr .go
.fetch: call dmaout             ; bytes 0-3, the source: the place
        call varout
.go:    pop de                  ; the length
        jp dmago
; Four bytes of the transfer for address HL in the 2068's own memory. Keeps the flags.
varout: ld a,P_STOCK
        out (DATA),a
        ld a,l
        out (DATA),a
        ld a,h
        out (DATA),a
        ld a,0
        out (DATA),a
        ret
; The variable of tag A (above), subscript HL: DE = where its bytes are, HL = how many. "2 Variable not found";
; "3 Subscript wrong" for a subscript of 0, past the first dimension, or on a simple string. A search of our own, stepping
; with stock's RECLEN (stock's own search is under this bank). Loses A, BC; for an array IX points at its dimensions.
findvar:
        push hl                 ; the subscript
        ld b,a                  ; B = the tag
        and $1F
        ld c,a                  ; C = the letter
        ld hl,(VARS)
.look:  ld a,(hl)
        cp $80                  ; the end of the variables
        jr z,.none
        and $1F
        cp c
        jr nz,.next
        ld a,(hl)
        and $E0                 ; the kind: $40 a string, $C0 a character array, $80 a number array
        bit 7,b
        jr z,.numbers
        cp $40
        jr z,.found
        cp $C0
        jr z,.found
        jr .next
.numbers:
        cp $80
        jr z,.found
.next:  push bc
        ; A direct call, not CALLSTOCK: RECLEN ($1720-$174C) is all in chunk 0, which is stock's HOME while this bank is over
        ; slot 1, and it calls and reads nothing else (only the record at HL). The build checks every byte of it.
        call NEXTREC            ; DE = the next one
        pop bc
        ex de,hl
        jr .look
.none:  ld l,REPORT2
        GOSTOCK RAISE
.found: inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the length of what follows
        inc hl
        push bc                 ; the tag
        cp $40
        jr nz,.array
        ex de,hl                ; DE = the text, HL = its length
        pop af
        bit 6,a
        jr nz,wrongsub
        jr .whole
.array: ld a,(hl)               ; the number of dimensions
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)               ; BC = the first dimension
        dec hl
        push hl
        pop ix                  ; for *sprites: IX-1 the number of dimensions, IX+0 the first, IX+2 the second
        push bc
        ld c,a
        ld b,0
        add hl,bc
        add hl,bc               ; HL = the data
        ex de,hl
        scf
        sbc hl,bc
        or a
        sbc hl,bc               ; HL = the data's length: less the count byte and the dimensions
        pop bc
        pop af                  ; the tag
        bit 6,a
        jr nz,.part
.whole: pop bc                  ; the subscript, not used
        ret
.part:  ex (sp),hl              ; HL = the subscript i; the length waits
        ld a,h
        or l
        jr z,wrongsub
        dec hl                  ; i - 1
        sbc hl,bc               ; (carry is clear from OR L) under the first dimension?
        jr nc,wrongsub
        add hl,bc
        ex (sp),hl              ; HL = the length; i - 1 waits
        push de                 ; the data
        call divide             ; HL = the length of one part
        ex de,hl
        pop hl
        pop bc                  ; i - 1
        push hl
        push de
        call multiply           ; HL = (i - 1) parts
        pop de
        pop bc
        add hl,bc
        ex de,hl                ; DE = the part, HL = its length
        ret
wrongsub:
        ld l,REPORT3
        GOSTOCK RAISE
; HL := HL / BC (BC at least 1). Loses A, DE.
divide: ld de,0
        ld a,16
.bit:   add hl,hl
        ex de,hl
        adc hl,hl               ; the remainder: never past the dividend's top bits, so no carry
        sbc hl,bc
        jr nc,.one
        add hl,bc
        ex de,hl
        jr .next
.one:   ex de,hl
        inc l
.next:  dec a
        jr nz,.bit
        ret
; HL := BC * DE, low 16 bits. Loses A, DE.
multiply:
        ld hl,0
        ld a,16
.bit:   add hl,hl
        sla e
        rl d
        jr nc,.next
        add hl,bc
.next:  dec a
        jr nz,.bit
        ret

        STOCKSUBS_FAST
        TAKESIGNEDSUB
codeend:
        ASSERT $ <= GATE

        include "gate.inc"
        include "sprwait.inc"   ; shared with bank F0
        include "sprites.inc"   ; above the gate (the build checks the limit, $3C88)
        include "winput.inc"    ; and this
        ASSERT $ <= $3C89
        ds $3D00-$, $FF
        INCBIN "../../roms/ts2068-0.rom", $3D00, $300   ; the stock font, at its stock address (CHARS + 256)
        SAVEBIN "bank-f2.bin", $2000, $2000
