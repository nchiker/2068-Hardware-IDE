; 2068 Leap, shared by the 3D scenes: a background of 96 bands of two lines (line y in entry 16 + y/2, moved by palette
; alone), and what was drawn over it put back as boxes. Each picture has a list of rectangles: db count, then
; x0, y0, x1, y1. Needs 3d.inc (setink, flimit).
MAXRECT equ 6

; IX -> a list: the caption's sixteen lines are added to it
addcap: ld a,(ix+0)
        cp MAXRECT
        ret nc
        inc (ix+0)
        add a,a
        add a,a
        inc a
        ld e,a
        ld d,0
        add ix,de
        ld (ix+0),0
        ld (ix+1),176
        ld (ix+2),255
        ld (ix+3),191
        ret
; IX -> the list: its bounding box (m3box) is added
addbox: ld a,(ix+0)
        cp MAXRECT
        ret nc
        inc (ix+0)
        add a,a
        add a,a
        inc a
        ld e,a
        ld d,0
        add ix,de
        ld a,(m3box+0)
        ld (ix+0),a
        ld a,(m3box+1)
        ld (ix+1),a
        ld a,(m3box+2)
        ld (ix+2),a
        ld a,(m3box+3)
        ld (ix+3),a
        ret
; IX -> a list: every rectangle put back, and the list emptied
clearlist:
        ld a,(ix+0)
        ld (ix+0),0
        or a
        ret z
        inc ix
.r:     push af
        call clearrect
        pop af
        ld de,4
        add ix,de
        dec a
        jr nz,.r
        ret
; IX -> x0, y0, x1, y1: its bands, two lines each, down to flimit
clearrect:
        ld a,(flimit)
        dec a
        cp (ix+3)
        jr c,.cut
        ld a,(ix+3)
.cut:   ld (cy1),a
        ld a,(ix+2)
        sub (ix+0)
        ret c
        ld l,a
        ld h,0
        inc hl
        ld (cw),hl
        ld a,(ix+1)
        and $FE
        ld (cy),a
        ld hl,cy1
        cp (hl)
        jr c,.first
        ret nz
.first: ld b,a
        REG $50,0
        SELREG $51
        ld c,DAT
        xor a
        ld e,a
        ld a,(ix+0)
        out (DAT),a             ; x
        out (c),e
        out (c),b               ; y
        out (c),e
        ld hl,(cw)
        out (c),l               ; width
        out (c),h
        ld a,2
        out (DAT),a             ; height
        out (c),e
.box:   ld a,(cy)
        srl a
        add a,16
        call setink
        REG $52,4
        ld a,(cy)
        add a,2
        ld (cy),a
        ld hl,cy1
        cp (hl)
        jr c,.next
        ret nz
.next:  ld b,a
        REG $50,2               ; only the line changes
        SELREG $51
        ld a,b
        out (DAT),a
        jr .box
cy:     db 0
cy1:    db 0
cw:     dw 0
