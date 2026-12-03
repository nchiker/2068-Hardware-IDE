; Step D3: PLOT, DRAW, CIRCLE, POINT, ATTR and SCREEN$ in modes 3-6 (docs/STEP_D_RUNBOOK.md, D3; docs/STEP_D_REVIEW.md,
; findings 4 and 5). Thirteen places in chunk 1 call into these routines through call-in stubs (rom-video/build.mjs,
; PATCHES), each from the same jump-table entry in every screen bank image. In the 32x24 image (modes 1 and 2) each
; entry just does stock's own call (a call-out), so those modes are stock's. In the 64-column images the numbers are
; 9 bits (x 0-511, y 0-175 in modes 3 and 4, 0-367 in modes 5 and 6, from the bottom; the low byte is stock's
; COORDS, bit 8 of x and y is in the chip's register $5D: bit 0 x, bit 1 y) and the picture is the chip's: a point is
; command 8, a line command 7, and POINT, ATTR and SCREEN$ ask the chip (questions $80 and $81, y turned round).
; The stack at a site: [return to the stub's RET] [return into stock's routine]. A routine that does stock's whole job
; drops the second one (GFX_DROP), so stock's own code after the call is not run. Written for TS2068 Hardware Lab (MIT).
; Registers: every routine here may lose any register the stock call it replaces loses. The program's chosen register
; (port $27) is put back.
GX_AINDEX equ $56
GX_ADATA  equ $57
GX_HIGH   equ $5D               ; bit 0: bit 8 of COORDS' x; bit 1: bit 8 of its y
GX_LINE   equ 7
GX_POINT  equ 8
GX_ASK_POINT equ $80
GX_ASK_CELL  equ $81
GX_STOCK_RULE equ 1             ; parameter 14 bit 0: the line stops where stock's DRAW does (core/scld2.js, line)

GFX_START:
        IF BIG == 0
gfx_point:
gfx_plot:
gfx_draw:
gfx_scrn:
gfx_attr:
        jp co_GET_XY
gfx_circ_x:
gfx_circ_y:
        jp co_INS_U1
gfx_stk_x:
gfx_stk_y:
        jp co_STK_A
        ELSE
YMAX    equ ROWS*8-17           ; the top line of BASIC's graphics: 175 (24 lines) or 367 (48 lines)

; "B Integer out of range".
gfx_range_pop:
        pop af
gfx_range:
        rst $08
        db $0A

; The top of the calculator stack, to HL: its size 0-511 (as stock's GET_XY, the sign does not count: NZ if it was
; negative). Anything bigger is report B.
gfx_take:
        call co_FP2BC           ; BC = the size, carry: too big, Z: not negative
        jr c,gfx_range
        push af
        ld a,b
        cp 2
        jr nc,gfx_range_pop
        ld h,b
        ld l,c
        pop af
        ret

; Two numbers, as stock's GET_XY takes them. HL = the one on top (stock's B), DE = the one under it (stock's C).
; B bit 0: the first was negative, bit 1: the second.
gfx_two:
        call gfx_take
        push hl
        push af
        call gfx_take
        ex de,hl
        ld b,0
        jr z,.second
        ld b,2
.second:
        pop af
        jr z,.first
        inc b
.first: pop hl
        ret

; HL := -HL. Keeps B, DE.
gfx_neg:
        ld a,l
        cpl
        ld l,a
        ld a,h
        cpl
        ld h,a
        inc hl
        ret

; HL := the picture line of the line HL from the bottom (YMAX - HL). Loses A, DE.
gfx_flip:
        call gfx_neg
        ld de,YMAX
        add hl,de
        ret

; $5D := A (the high bits of the coordinates). Keeps BC and the program's chosen register.
gfx_setx:
        push bc
        ld b,a
        in a,(SELECT)
        ld c,a
        ld a,GX_HIGH
        out (SELECT),a
        ld a,b
        out (DATA),a
        ld a,c
        out (SELECT),a
        pop bc
        ret

; A := $5D. Keeps BC, DE, HL.
gfx_getx:
        push bc
        in a,(SELECT)
        ld c,a
        ld a,GX_HIGH
        out (SELECT),a
        in a,(DATA)
        ld b,a
        ld a,c
        out (SELECT),a
        ld a,b
        pop bc
        ret

; Parameter 28 (the flags of a point or a line) for PFLAG and ATTR_T: bit 0 INVERSE, 1 OVER, 2 BRIGHT, 3 FLASH, 4 and
; 5: BRIGHT 8, FLASH 8 (the cell keeps its own). As tvletter64 makes them. Keeps all but A.
gfx_flags:
        push bc
        ld a,(PFLAG)            ; bit 0 OVER, bit 2 INVERSE
        ld b,a
        rrca
        rrca
        and 1
        ld c,a
        ld a,b
        and 1
        add a,a
        or c
        ld c,a
        ld a,(ATTRT)            ; bit 6 BRIGHT, bit 7 FLASH
        and $C0
        rrca
        rrca
        rrca
        rrca
        or c
        ld c,a
        ld a,(MASKT)            ; bit 6: BRIGHT 8, bit 7: FLASH 8
        and $C0
        rrca
        rrca
        or c
        pop bc
        ret

; Parameters 0-3 := HL, DE (x, y or column, row). Leaves the chip pointing at the data register of parameters.
gfx_p0123:
        ld a,PINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld a,l
        out (DATA),a
        ld a,h
        out (DATA),a
        ld a,e
        out (DATA),a
        ld a,d
        out (DATA),a
        ret

; Parameter 28 := the flags.
gfx_p28:
        ld a,PINDEX
        out (SELECT),a
        ld a,28
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        call gfx_flags
        out (DATA),a
        ret

; Command A.
gfx_cmd:
        ld b,a
        ld a,COMMAND
        out (SELECT),a
        ld a,b
        out (DATA),a
        ret

; Drop the return address into stock's routine (the stub's return stays), so stock's own code after the call is not run.
        MACRO GFX_DROP
        pop hl
        pop de
        push hl
        ENDM

; A point (command 8) at x HL, picture line DE, in the temporary ink and PFLAG's OVER and INVERSE.
gfx_plot_at:
        in a,(SELECT)
        push af
        call gfx_p0123
        call gfx_p28
        ld a,GX_POINT
        call gfx_cmd
        pop af
        out (SELECT),a
        ret

; PLOT x,y ($2635): stock's GET_XY with 9-bit numbers. B = y, C = x (the low bytes), $5D the high bits. PLOTBC (the
; bank's copy, plot.asm, which comes here) draws the point and says B for a y above the graphics area.
gfx_plot:
        call gfx_two            ; HL = y, DE = x
        ld a,h
        add a,a
        or d
        call gfx_setx
        ld b,l
        ld c,e
        ret

; PLOTBC's work in 64 columns (from plot.asm, with COORDS just written): B = y low, C = x low, $5D the high bits.
; Like stock, y above the area is report B after COORDS is written.
gfx_plotbc:
        call gfx_getx
        ld d,a
        ld l,b
        rrca
        and 1
        ld h,a                  ; HL = y
        ld a,d
        and 1
        ld d,a
        ld e,c                  ; DE = x
        push hl
        ld bc,YMAX+1
        or a
        sbc hl,bc
        pop hl
        jp nc,gfx_range
        push de
        call gfx_flip           ; HL = the picture line
        ex de,hl                ; DE = the picture line
        pop hl                  ; HL = x
        call gfx_plot_at
        jp od

; POINT (x,y) ($2624): the chip answers (question $80).
gfx_point:
        GFX_DROP
        call gfx_two            ; HL = y, DE = x
        push hl
        ld bc,YMAX+1
        or a
        sbc hl,bc
        pop hl
        jp nc,gfx_range
        push de
        call gfx_flip
        ex de,hl                ; DE = the picture line
        pop hl                  ; HL = x
        in a,(SELECT)
        push af
        call gfx_p0123
        ld a,GX_ASK_POINT
        call gfx_cmd
        ld a,GX_ADATA
        out (SELECT),a
        in a,(DATA)             ; 1 if the pixel is not its cell's paper
        ld c,a
        pop af
        out (SELECT),a
        ld a,c
        jp co_STK_A

; ATTR and SCREEN$ take (line, column): HL = the column, DE = the line must be inside the cells, else report B.
gfx_cell_check:
        ld a,h
        or a
        jp nz,gfx_range
        ld a,l
        cp COLS
        jp nc,gfx_range
        ld a,d
        or a
        jp nz,gfx_range
        ld a,e
        cp ROWS
        jp nc,gfx_range
        ret

; ATTR (line,column) ($28D7): stock's byte from the cell's record: ink and paper (low 3 bits), BRIGHT 64, FLASH 128.
gfx_attr:
        GFX_DROP
        call gfx_two
        call gfx_cell_check
        in a,(SELECT)
        push af
        call gfx_p0123
        ld a,GX_ASK_CELL
        call gfx_cmd
        ld a,GX_AINDEX
        out (SELECT),a
        ld a,8
        out (DATA),a
        ld a,GX_ADATA
        out (SELECT),a
        in a,(DATA)             ; 8: the ink
        and 7
        ld b,a
        in a,(DATA)             ; 9: the paper
        and 7
        rlca
        rlca
        rlca
        or b
        ld b,a
        in a,(DATA)             ; 10: the flags: bit 2 BRIGHT, bit 3 FLASH
        and $0C
        rlca
        rlca
        rlca
        rlca
        or b
        ld c,a
        pop af
        out (SELECT),a
        ld a,c
        jp co_STK_A

; SCREEN$ (line,column) ($288E): the cell's 8 pixel rows (a 1 where the pixel is not the cell's paper), matched against
; the character set as stock does ($28A8): a row that is the shape or its opposite throughout. Returns stock's string.
gfx_scrn:
        GFX_DROP
        call gfx_two
        call gfx_cell_check
        in a,(SELECT)
        push af
        call gfx_p0123
        ld a,GX_ASK_CELL
        call gfx_cmd
        ld a,GX_ADATA
        out (SELECT),a
        ld hl,-8
        add hl,sp
        ld sp,hl                ; 8 bytes of room on the stack
        ld b,8
.get:   in a,(DATA)
        ld (hl),a
        inc hl
        djnz .get
        ld ix,0
        add ix,sp
        ld hl,(CHARS)
        ld de,$0100
        add hl,de
        ld b,$60
.next:  push bc
        push hl
        push ix
        pop de
        ld a,(de)
        xor (hl)
        jr z,.same
        inc a
        jr nz,.no
        dec a                   ; $FF: the opposite
.same:  ld c,a
        ld b,7
.cmp:   inc de
        inc hl
        ld a,(de)
        xor (hl)
        xor c
        jr nz,.no
        djnz .cmp
        pop hl
        pop bc
        ld a,$80
        sub b                   ; the character's code
        ld bc,1
        call co_rst30           ; stock's BC_SPACES: DE = the new space
        ld (de),a
        jr .done
.no:    pop hl
        ld de,8
        add hl,de
        pop bc
        djnz .next
        ld bc,0                 ; not found: the empty string
.done:  ld hl,8
        add hl,sp
        ld sp,hl
        pop af
        out (SELECT),a
        ret

; CIRCLE's centre ($26CA, $26CF): stock's INS_U1 with 9-bit numbers, the first on top is x, the next y. A = the low byte;
; bit 8 goes to $5D. A negative number is report B, as INS_U1.
gfx_circ_x:
        call gfx_take
        jp nz,gfx_range
        push hl
        call gfx_getx
        and 2
        pop hl
        or h
        push hl
        call gfx_setx
        pop hl
        ld a,l
        ret
gfx_circ_y:
        call gfx_take
        jp nz,gfx_range
        push hl
        call gfx_getx
        and 1
        pop hl
        ld c,a
        ld a,h
        add a,a
        or c
        push hl
        call gfx_setx
        pop hl
        ld a,l
        ret

; The six places in DRAW and CIRCLE that put COORDS on the calculator's stack: A = the low byte; add 256 times the
; high bit. ($27xx: STK_A after LD A,(XCOORD) or (YCOORD).)
gfx_stk_x:
        ld c,a
        call gfx_getx
        and 1
        ld b,a
        jp co_STK_BC
gfx_stk_y:
        ld c,a
        call gfx_getx
        rrca
        and 1
        ld b,a
        jp co_STK_BC

; DRAW dx,dy ($2810): a line from COORDS, the whole of it by command 7 with stock's rule. The part on the screen is
; drawn; COORDS is left where stock's DRAWLN leaves it (x, y of the last point; when y is outside, that point: 9 bits,
; wrapping at 512), and then report B. Returns B = C = 0, so stock's DRAWLN returns at once. The picture lines are
; from the top: YMAX - y. A start at 511 (one below the bottom) is -1, so a line from there that comes back is drawn
; as stock draws it from 255. Frame on the stack (IX): +0 x, +2 y, +4 dx, +6 dy.
gfx_draw:
        call gfx_two            ; HL = |dy|, DE = |dx|, B = the signs
        ld ix,-8
        add ix,sp
        ld sp,ix
        bit 0,b
        call nz,gfx_neg
        ld (ix+6),l
        ld (ix+7),h
        ex de,hl
        bit 1,b
        call nz,gfx_neg
        ld (ix+4),l
        ld (ix+5),h
        call gfx_getx
        ld c,a
        ld a,(XCOORD)
        ld l,a
        ld a,c
        and 1
        ld h,a
        ld (ix+0),l
        ld (ix+1),h             ; x
        ld a,(YCOORD)
        ld l,a
        ld a,c
        rrca
        and 1
        ld h,a
        inc hl
        ld a,h
        cp 2
        jr nz,.y0
        ld hl,0                 ; y was 511: -1
.y0:    dec hl
        ld (ix+2),l
        ld (ix+3),h             ; y
        in a,(SELECT)
        push af
        ld a,PINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld a,(ix+0)
        out (DATA),a
        ld a,(ix+1)
        out (DATA),a            ; 0-1: x
        ld l,(ix+2)
        ld h,(ix+3)
        call gfx_flip
        ld a,l
        out (DATA),a
        ld a,h
        out (DATA),a            ; 2-3: the picture line
        ld a,PINDEX
        out (SELECT),a
        ld a,8
        out (DATA),a
        ld a,PDATA
        out (SELECT),a
        ld l,(ix+0)
        ld h,(ix+1)
        ld e,(ix+4)
        ld d,(ix+5)
        add hl,de
        ld a,l
        out (DATA),a
        ld a,h
        out (DATA),a            ; 8-9: to-x
        ld l,(ix+2)
        ld h,(ix+3)
        ld e,(ix+6)
        ld d,(ix+7)
        add hl,de
        call gfx_flip
        ld a,l
        out (DATA),a
        ld a,h
        out (DATA),a            ; 10-11: to picture line
        ld a,low (YMAX+1)
        out (DATA),a
        ld a,high (YMAX+1)
        out (DATA),a            ; 12-13: the area's height
        ld a,GX_STOCK_RULE
        out (DATA),a            ; 14: stock's rule
        call gfx_p28
        ld a,GX_LINE
        call gfx_cmd
        ld a,GX_AINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,GX_ADATA
        out (SELECT),a
        in a,(DATA)
        ld c,a                  ; C = 1 if it stopped early
        in a,(DATA)
        ld (XCOORD),a           ; the last point's x
        in a,(DATA)
        and 1
        ld b,a                  ; B = x bit 8
        in a,(DATA)
        ld l,a
        in a,(DATA)
        ld h,a                  ; HL = its picture line
        call gfx_flip           ; HL = y (-1 is 511)
        ld a,l
        ld (YCOORD),a
        ld a,h
        and 1
        add a,a
        or b
        call gfx_setx
        pop af
        out (SELECT),a
        ld hl,8
        add hl,sp
        ld sp,hl
        ld a,c
        or a
        jp nz,gfx_range
        ld bc,0
        ret
        ENDIF
GFX_END:
