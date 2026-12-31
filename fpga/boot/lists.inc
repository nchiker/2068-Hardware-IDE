; Ours, MIT. The list pages: T (tapes) and C (cartridges). Included by boot.asm above EXTAB's limit, as setup.inc is.
; Up and down (CAPS SHIFT + 7, 6) move the bar and ENTER takes it, 1-9 take a row at once, SPACE turns the page, ESC (and 0) goes back. N on page C takes the cartridge out.
; A refused file is said on row 16, and the page stays.
CARTMENU:
        ld a,1
        jr LMENU
TAPEMENU:
        xor a
LMENU:  ld sp,$8000
        ld (lkind),a
        ld hl,tcl
        ld de,PAT_TAP
        or a
        jr z,.set0
        ld hl,crcl
        ld de,PAT_DCK
.set0:  ld (lext),de
        ld de,lcl
        ld bc,4
        ldir
        xor a
        ld (tpage),a
        ld (tlong),a
.page:  call TLIST
        xor a
        ld (lbar),a
.draw:  call TDRAW
.wait:  call KEYUP
.k:     call WAITF
        call GETKEY
        cp $FF
        jr z,.k
        ld c,a
        ld a,(tlong)            ; any key takes the refusal away
        or a
        jr z,.key
        xor a
        ld (tlong),a
        push bc
        ld a,MSGROW
        call CLRROW
        ld a,MSGROW
        ld b,C_PLAIN
        call SETATTR
        pop bc
.key:   ld a,c
        cp 16
        jp z,.back
        cp 12
        jp z,.next
        cp 14
        jp z,.none
        cp 10
        jp z,.enter
        jp nc,.wait
        ld a,(csh)              ; 5 to 8 are arrows with CAPS SHIFT, never a row
        or a
        jr nz,.arrow
        ld a,c
        or a
        jp z,.back
        ld a,(tcnt)
        cp c
        jp c,.wait
        ld a,c
        dec a
        ld (lbar),a
        call LBARS
        jr .pick
.arrow: ld a,(lbar)
        ld b,a
        ld a,c
        cp 7
        jr z,.up
        cp 6
        jp nz,.wait
        inc b
        ld a,(tcnt)
        cp b
        jp c,.wait
        jp z,.wait
        jr .moved
.up:    ld a,b
        or a
        jp z,.wait
        dec b
.moved: ld a,b
        ld (lbar),a
        call LBARS
        jp .wait
.enter: ld a,(tcnt)
        or a
        jp z,.wait
.pick:  ld a,(lbar)
        inc a
        ld b,a
        ld a,(lkind)
        or a
        ld a,b                  ; 1-9
        jr z,.tp
        call CLOAD              ; a cartridge runs only under Classic: a file taken starts it at once
        ld a,(tlong)
        or a
        jp nz,.draw             ; refused: said here
        call NOCLASS
        jp z,.back
        call KEYUP
        ld a,1                  ; (a read error then goes back to a menu with no countdown)
        ld (masked),a
        call DRAWALL
        jp CLASSIC
.tp:    call TLOAD
        ld a,(tlong)
        or a
        jp nz,.draw
.back:  xor a
        ld (tlong),a
        call KEYUP
        ld a,1                  ; no countdown after a visit to this page
        ld (masked),a
        jp MENU
.none:  ld a,(lkind)
        or a
        jp z,.wait
        in a,($C7)
        and 4
        jp z,.wait
        call CEJECT
        jp .back
.next:  ld a,(tmore)
        or a
        jr z,.first
        ld a,(tpage)
        inc a
        jr .set
.first: ld a,(tpage)            ; one page: SPACE does nothing
        or a
        jp z,.wait
        xor a
.set:   ld (tpage),a
        jp .page

TDRAW:  call CLS
        ld a,(lkind)
        or a
        ld hl,S_TAPES
        jr z,.ti
        ld hl,S_CARTS
.ti:    ld a,ROW_TITLE
        call PUTS
        ld a,(tpage)
        ld b,a
        ld a,(tmore)
        or b
        jr z,.one
        ld hl,S_PAGE
        call PRS
        ld a,(tpage)
        inc a
        call PRNUM
.one:   ld a,ROW_TITLE
        ld b,C_BLUE
        call SETATTR
        ld c,0
.l:     ld a,(tcnt)
        cp c
        jr z,.foot
        ld a,c
        call LROW
        push bc
        call ROWADDR
        pop bc
        ld a,c
        add a,'1'
        call PUTCH
        inc e
        inc e
        push bc
        ld a,c
        push de
        call TPTR
        ex de,hl
        pop de
        ld b,8
.n:     ld a,(hl)
        call PUTCH
        inc hl
        djnz .n
        pop bc
        inc c
        jr .l
.foot:  call LBARS
        ld a,(tlong)
        or a
        call nz,REFUSED
        ld a,(lkind)
        or a
        jr z,.keys
        in a,($C7)              ; the cartridge that is in, and how to take it out
        and 4
        jr z,.keys
        ld a,18
        ld hl,S_CARTC
        call PUTS
        ld b,8
.nm:    in a,($CB)
        cp ' '
        call nz,PUTCH
        ld a,$62
        out ($C5),a
        djnz .nm
        inc e
        inc e
        inc e
        ld hl,S_CNONE
        call PRS
.keys:  ld a,21
        call ROWADDR
        ld a,(tcnt)
        or a
        jr z,.more
        ld a,(lkind)
        or a
        ld hl,S_LOAD
        jr z,.en
        ld hl,S_START
.en:    call PRS
        inc e
        inc e
        inc e
.more:  ld a,(tpage)
        ld b,a
        ld a,(tmore)
        or b
        ld hl,S_MORE
        call nz,PRS
        ld a,23
        ld hl,S_ESC
        jp PUTS
; why the chosen file was refused: its name and the reason, red, row 16
REFUSED:ld a,MSGROW
        call CLRROW
        ld a,MSGROW
        call ROWADDR
        push de
        ld a,(lbar)
        call TPTR
        ex de,hl
        pop de
        ld b,8
.n:     ld a,(hl)
        cp ' '
        call nz,PUTCH
        inc hl
        djnz .n
        ld a,':'
        call PUTCH
        inc e
        ld a,(tlong)
        push de
        ld hl,MSGS
        call PICK
        pop de
        call PRS
        ld a,MSGROW
        ld b,C_RED
        jp SETATTR
; A = a row of the page -> A = its screen row: a blank row between six or fewer. C kept
LROW:   ld b,a
        ld a,(tcnt)
        cp 7
        ld a,b
        jr nc,.one
        add a,a
.one:   add a,ROW_LIST
        ret
; the bar on row lbar, the other rows plain
LBARS:  ld c,0
.l:     ld a,(tcnt)
        cp c
        ret z
        ld a,(lbar)
        cp c
        ld b,C_CHOSEN
        jr z,.a
        ld b,C_PLAIN
.a:     ld a,c
        push bc
        call LROW               ; (B is taken: the colour is kept)
        pop bc
        push bc
        call SETATTR
        pop bc
        inc c
        jr .l
