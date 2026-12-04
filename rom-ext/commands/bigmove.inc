; *cls, *scroll and *pan in modes 3-6 (step D4), in bank F1. Needs bigchip.inc. Boxes and copies go to the chip as words.
; Parameters from index 0: BC bytes... B bytes from HL (B up to 12). Keeps nothing.
sendparams:
        ld a,VPINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,VPDATA
        out (SELECT),a
        ld c,DATA
        otir
        ret
; A box in the selected window (pixels, words on the stack, as pushed y, x last: x, y, width, height from the top),
; in its ink (A = 0) or paper (A = 1). The caller's four words are taken off.
boxrect:
        ld e,a
        ld hl,2
        add hl,sp
        ld b,8
        call sendparams
        ld a,VPINDEX
        out (SELECT),a
        ld a,15
        out (DATA),a
        ld a,VPDATA
        out (SELECT),a
        ld a,e
        out (DATA),a
        ld a,BOXCMD
        call chipcmd
        pop bc                  ; the return address
        ld hl,8
        add hl,sp
        ld sp,hl
        push bc
        ret
; A copy in the selected window: x, y, width, height, to x, to y (words, x on top).
copyrect:
        ld hl,2
        add hl,sp
        ld b,12
        call sendparams
        ld a,COPYCMD
        call chipcmd
        pop bc
        ld hl,12
        add hl,sp
        ld sp,hl
        push bc
        ret

; ---- *cls #n[,part] ----------------------------------------------------------------------------------------------
bigcls: BIGONLY F2_CLS
        HASH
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
        push af                 ; the part
        TAKEBYTE
        cp 16
        jp nc,outofrange
        FARCALL 2,F2_NEEDWIN    ; A = the window
        pop bc
        ld c,b                  ; C = the part
        call chipon             ; D = the program's register set
        ld a,c
        or a
        jr nz,.part
        ld a,CLEARCMD           ; all: and the cursor goes home
        call chipcmd
        call chipoff
        DONE
.part:  push de                 ; frame, from IX: +0 width, +2 height, +4 the cursor line's y, +6 the cursor's x, +8 part, +10 D
        ld b,0
        push bc                 ; (+8)
        ld a,R_COL
        call recpx
        push hl                 ; (+6)
        ld a,R_HEIGHT
        call recget
        ld b,a                  ; B = height in cells
        ld a,R_ROW
        call recget
        cp b
        jr c,.rowok
        ld a,b
        dec a                   ; a cursor waiting below the bottom: the last line
.rowok: ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        push hl                 ; (+4)
        ld a,R_HEIGHT
        call recpx
        push hl                 ; (+2)
        ld a,R_WIDTH
        call recpx
        push hl                 ; (+0)
        ld ix,0
        add ix,sp
        ld a,(ix+8)
        cp 1
        jr z,.above
        cp 2
        jr z,.below
        cp 3
        jr z,.line
        ; 4: from the cursor to the end of the line
        ld e,(ix+6)
        ld d,(ix+7)
        ld l,(ix+0)
        ld h,(ix+1)
        or a
        sbc hl,de
        jp z,.cleared
        jp c,.cleared           ; a cursor waiting past the end
        ld bc,8
        push bc                 ; height
        push hl                 ; width
        PUSHIX 4                ; y
        push de                 ; x
        ld a,1
        call boxrect
        jp .cleared
.line:  ld hl,8
        push hl
        PUSHIX 0
        PUSHIX 4
        ld hl,0
        push hl
        ld a,1
        call boxrect
        jp .cleared
.above: ld a,(ix+4)
        or (ix+5)
        jp z,.cleared
        PUSHIX 4                ; the lines above the cursor line: height = its y
        PUSHIX 0
        ld hl,0
        push hl
        push hl
        ld a,1
        call boxrect
        jp .cleared
.below: ld l,(ix+2)             ; the lines below it: from y + 8, height - y - 8
        ld h,(ix+3)
        ld e,(ix+4)
        ld d,(ix+5)
        or a
        sbc hl,de
        ld de,8
        or a
        sbc hl,de
        jp z,.cleared
        jp c,.cleared
        push hl                 ; height
        PUSHIX 0
        ld l,(ix+4)
        ld h,(ix+5)
        add hl,de
        push hl                 ; y
        ld hl,0
        push hl
        ld a,1
        call boxrect
.cleared:
        ld sp,ix
        pop hl
        pop hl
        pop hl
        pop hl
        pop hl
        pop de
        call chipoff
        DONE

; ---- *scroll #n,rows and *pan #n,columns ---------------------------------------------------------------------------
; "#n,d", the window selected, then a frame from IX: +0 width, +2 height, +4 |d| in pixels, +6 the flags (bit 0: d was
; negative), +8 the program's register set. Words in pixels.
        MACRO BIGARGS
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
        FARCALL 2,F2_NEEDWIN
        call chipon             ; D = the program's register set
        pop bc                  ; B = |d|, C = the flags (carry as the low bit of F is in the pushed F: C)
        push de                 ; (+8)
        push bc                 ; (+6): C = F of the pushed AF
        ld l,b                  ; |d| up to 255: 8 times it fits in 16 bits; "width - d <= 0" makes it all
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        push hl                 ; (+4)
        ld a,R_HEIGHT
        call recpx
        push hl                 ; (+2)
        ld a,R_WIDTH
        call recpx
        push hl                 ; (+0)
        ld ix,0
        add ix,sp
        ENDM
; Take the frame off, put the chip back, end.
bigmoved:
        ld sp,ix
        pop hl
        pop hl
        pop hl
        pop hl
        pop de
        call chipoff
        DONE
; A box over the whole window, in paper, and out.
bigall: PUSHIX 2
        PUSHIX 0
        ld hl,0
        push hl
        push hl
        ld a,1
        call boxrect
        jp bigmoved

bigscroll:
        BIGONLY F2_SCROLL
        BIGARGS
        ld a,(ix+4)
        or (ix+5)
        jp z,bigmoved
        ld l,(ix+2)             ; height - d
        ld h,(ix+3)
        ld e,(ix+4)
        ld d,(ix+5)
        or a
        sbc hl,de
        jp z,bigall
        jp c,bigall
        bit 0,(ix+6)
        jr nz,.up
        ; down: copy 0,0 to 0,d, then the top d lines
        push de                 ; to y
        ld bc,0
        push bc                 ; to x
        push hl                 ; height moved
        PUSHIX 0
        push bc                 ; y
        push bc                 ; x
        call copyrect
        PUSHIX 4                ; the top d lines
        PUSHIX 0
        ld hl,0
        push hl
        push hl
        ld a,1
        call boxrect
        jp bigmoved
.up:    ld bc,0                 ; up: copy 0,d to 0,0, then the bottom d lines from y = height - d
        push bc                 ; to y
        push bc                 ; to x
        push hl                 ; height moved
        PUSHIX 0
        push de                 ; from y = d
        push bc                 ; x
        call copyrect
        PUSHIX 4
        PUSHIX 0
        ld l,(ix+2)
        ld h,(ix+3)
        ld e,(ix+4)
        ld d,(ix+5)
        or a
        sbc hl,de
        push hl                 ; y = height - d
        ld hl,0
        push hl
        ld a,1
        call boxrect
        jp bigmoved

bigpan:
        BIGONLY F2_PAN
        BIGARGS
        ld a,(ix+4)
        or (ix+5)
        jp z,bigmoved
        ld l,(ix+0)             ; width - d
        ld h,(ix+1)
        ld e,(ix+4)
        ld d,(ix+5)
        or a
        sbc hl,de
        jp z,bigall
        jp c,bigall
        bit 0,(ix+6)
        jr nz,.left
        ; right: copy 0,0 to d,0, then the left d columns
        ld bc,0
        push bc                 ; to y
        push de                 ; to x
        PUSHIX 2                ; height (this loads HL: width - d again)
        ld l,(ix+0)
        ld h,(ix+1)
        or a
        sbc hl,de
        push hl                 ; width moved
        push bc                 ; y
        push bc                 ; x
        call copyrect
        PUSHIX 2
        PUSHIX 4
        ld hl,0
        push hl
        push hl
        ld a,1
        call boxrect
        jp bigmoved
.left:  ld bc,0                 ; left: copy d,0 to 0,0, then the right d columns from x = width - d
        push bc                 ; to y
        push bc                 ; to x
        PUSHIX 2                ; height (this loads HL: width - d again)
        ld l,(ix+0)
        ld h,(ix+1)
        or a
        sbc hl,de
        push hl                 ; width moved
        push bc                 ; y
        push de                 ; from x = d
        call copyrect
        PUSHIX 2
        PUSHIX 4
        ld hl,0
        push hl                 ; y
        ld l,(ix+0)
        ld h,(ix+1)
        ld e,(ix+4)
        ld d,(ix+5)
        or a
        sbc hl,de
        push hl                 ; x = width - d
        ld a,1
        call boxrect
        jp bigmoved
