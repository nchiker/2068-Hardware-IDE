; mouse: the demo of the mouse, the border through the palette and sprites over the whole picture (SCLD 2 mode 2: 256 x 192 dots, 256 colours). A sprite pointer follows the mouse, over the two
; text rows too ($64 bit 3). The LEFT button gives the next border colour (port $FE: in this mode the border is palette entry 1-7, shown as seven blocks); holding the RIGHT button turns that entry's
; colour (the border and its block change together: only the palette is written). The three mouse ports and their values are on the screen. With no mouse it says so. SPACE: the speed test, then end.
; Mouse ports: $FBDF x, $FFDF y (grows as the mouse moves up; never 255 with a mouse, so 255 means none), $FADF buttons (0 = held: bit 1 left, bit 0 right).
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs mouse

SLOT5   equ $15
MODE    equ $41
ENTRY   equ $42
COLOUR  equ $43
WBASE   equ $48
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53
RINDEX  equ $54
RDATA   equ $55
SSELECT equ $60
SDATA   equ $61
SSEE    equ $62
SCONTROL equ $64
BOXCMD  equ 4
LETTERCMD equ 10
SHAPEBANK equ 48                ; video bank 48: where the shapes are
MOUSEX  equ $FBDF
MOUSEY  equ $FFDF
MOUSEB  equ $FADF
SHOWN   equ 11                  ; $64: sprites shown, go, and on the whole picture
FRAMES  equ $5C78
BORDCR  equ $5C48
READINGS equ 10000

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: the SCLD 2
        call findpart
        jp nz,absent
        ld bc,MODE*256+2        ; (a mode write clears $64: bit 3 is set after it)
        call setreg
        ld bc,WSEL*256+0
        call setreg
        ld bc,SSEE*256+0        ; see-through is colour 0
        call setreg
        call shapes
        ld hl,ground            ; the whole picture first: video memory holds anything at power-on
        ld a,$25
        call box
        ld bc,ENTRY*256+1       ; entries 1-7: the seven border colours
        call setreg
        ld hl,start7
        ld b,21
        call colours
        ld a,1
        call setborder
        call swatches
        ld hl,lines
        call pages
        ei

; ---- once a frame: the ports, the pointer, the buttons, the sprite record
frame:  halt
        ld bc,MOUSEY
        in a,(c)
        ld (my),a
        cp $FF                  ; a mouse never reads 255 here
        jp z,nomouse
        ld bc,MOUSEX
        in a,(c)
        ld (mx),a
        ld bc,MOUSEB
        in a,(c)
        ld (mb),a
        ld a,(have)
        or a
        jr nz,.move
        ld a,1                  ; a mouse just appeared: take its place, do not jump
        ld (have),a
        ld hl,noline            ; take the "no mouse" line away
        ld a,$25
        call box
        jr .base
.move:  ld a,(mx)               ; x: the change as a signed byte, kept on the screen
        ld hl,lastx
        sub (hl)
        call signed
        ld hl,(px)
        add hl,de
        ld bc,255
        call clamp
        ld (px),hl
        ld a,(my)               ; y grows upwards, the screen downwards
        ld hl,lasty
        sub (hl)
        neg
        call signed
        ld hl,(py)
        add hl,de
        ld bc,191
        call clamp
        ld (py),hl
.base:  ld a,(mx)
        ld (lastx),a
        ld a,(my)
        ld (lasty),a
        call buttons
        jr show
nomouse:
        ld a,(have)
        or a
        jr z,.said
        xor a
        ld (have),a
.said:  ld a,255
        ld (mx),a
        ld (mb),a
        ld hl,msgnone
        ld de,$0C00
        call text
show:   call send
        call values
        ld a,$7F                ; SPACE ends
        in a,($FE)
        rra
        jp c,frame

; ---- the speed test: what reading the three ports costs
        xor a                   ; no pointer while it runs
        ld (have),a
        call send
        ld hl,msgtest
        ld de,$0D00
        call text
        halt
        ld hl,(FRAMES)
        ld (began),hl
        ld de,READINGS
.read:  ld bc,MOUSEX
        in a,(c)
        ld bc,MOUSEY
        in a,(c)
        ld bc,MOUSEB
        in a,(c)
        dec de
        ld a,d
        or e
        jr nz,.read
        ld hl,(FRAMES)
        ld de,(began)
        or a
        sbc hl,de
        call count
        ld hl,msgtook
        ld de,$0E00
        call text
        ld hl,numtext
        ld de,$0E06
        call text
        ld hl,msgend
        ld de,$0F00
        call text
        call space

        ld bc,SCONTROL*256+0
        call setreg
        halt
        halt
        ld bc,MODE*256          ; the stock picture
        call setreg
        ld bc,ENTRY*256+1       ; entries 1-7 as after a reset
        call setreg
        ld hl,stock7
        ld b,21
        call colours
        ld a,(BORDCR)           ; BASIC's border again
        rrca
        rrca
        rrca
        and 7
        out ($FE),a
        ld hl,donemsg
        ld de,$4000
        call print
        pop iy
        ret

absent: ld hl,nomsg
        ld de,$4000
        call print
        pop iy
        ret

; A = a change (two's complement) -> DE
signed: ld e,a
        add a,a
        sbc a,a
        ld d,a
        ret
; HL kept in 0..BC
clamp:  bit 7,h
        jr z,.high
        ld hl,0
        ret
.high:  or a
        sbc hl,bc
        add hl,bc
        ret c
        ld h,b
        ld l,c
        ret

; the buttons (mb, 0 = held): a new LEFT press gives the next border colour; RIGHT held turns that colour
buttons:
        ld a,(mb)
        cpl
        and 3
        ld c,a
        ld hl,held
        ld a,(hl)
        cpl
        and c                   ; newly down
        ld (hl),c
        bit 1,a
        jr z,.right
        ld a,(border)
        inc a
        cp 8
        jr c,.set
        ld a,1
.set:   call setborder
.right: ld a,(mb)
        bit 0,a
        ret nz
        ld hl,tick
        inc (hl)
        ld a,(hl)
        and 3                   ; a new colour every 4 frames
        ret nz
        ld a,(hue)
        inc a
        and 15
        ld (hue),a
        ld c,a
        add a,a
        add a,c
        ld e,a
        ld d,0
        ld hl,hues
        add hl,de
        push hl
        ld a,(border)
        ld c,a
        ld b,ENTRY
        call setreg
        pop hl
        ld b,3
        jr colours

; B bytes at HL to the palette, from the entry chosen
colours:
        ld a,COLOUR
        out (SELECT),a
        ld c,DATA
        otir
        ret

; the border colour number A: out to port $FE, and said on the screen
setborder:
        ld (border),a
        out ($FE),a
        add a,"0"
        ld (msgentry),a
        ld hl,msgentry
        ld de,$0B1C
        jp text

; the pointer's record, then "shown, go, whole picture". With no mouse the sprite is hidden.
send:   ld a,(px)
        ld (record),a
        ld a,(py)
        ld (record+2),a
        ld a,(have)
        ld (record+5),a         ; flags bit 0: visible
        ld bc,SSELECT*256+0
        call setreg
        ld a,SDATA
        out (SELECT),a
        ld hl,record
        ld bc,8*256+DATA
        otir
        ld bc,SCONTROL*256+SHOWN
        jp setreg

; the three ports' values beside their names
values: ld a,(mx)
        ld de,$0714
        call three
        ld a,(my)
        ld de,$0814
        call three
        ld a,(mb)
        ld de,$0914
; A as three digits at column E of row D
three:  ld l,a
        ld h,0
        push de
        call count
        pop de
        ld hl,numtext
        jp text

; the pointer's shape: 16 x 16 bytes, into the shape banks through slot 5
shapes: ld bc,WBASE*256+SHAPEBANK
        call setreg
        ld bc,SLOT5*256+$E0
        call setreg
        ld hl,arrow
        ld de,$A000
        ld bc,256
        ldir
        ld bc,SLOT5*256+$FF
        call setreg
        ld bc,WBASE*256+0
        jp setreg

; seven blocks, entry n in block n, with its number under it
swatches:
        ld a,1
.n:     ld (blockno),a
        add a,a                 ; x = n * 32
        add a,a
        add a,a
        add a,a
        add a,a
        ld (block),a
        ld hl,block
        ld a,(blockno)
        call box
        ld a,(blockno)
        inc a
        cp 8
        jr c,.n
        ret

; a box in colour A: HL -> x, y, width, height (two bytes each)
box:    push hl
        push af
        ld bc,RINDEX*256+6      ; window 0's ink
        call setreg
        pop af
        ld c,a
        ld b,RDATA
        call setreg
        ld bc,PINDEX*256+0
        call setreg
        ld a,PDATA
        out (SELECT),a
        pop hl
        ld bc,8*256+DATA
        otir
        ld bc,PINDEX*256+15     ; byte 15 = 0: the window's ink
        call setreg
        ld bc,PDATA*256+0
        call setreg
        ld bc,CMD*256+BOXCMD
        jp setreg

; HL as three digits into numtext (to 999)
count:  ld de,numtext
        ld bc,-100
        call place
        ld bc,-10
        call place
        ld bc,-1
place:  ld a,"0"-1
.n:     inc a
        add hl,bc
        jr c,.n
        sbc hl,bc
        ld (de),a
        inc de
        ret

; the lines of words: row, column, text, 0 ... 255 ends
pages:  ld a,(hl)
        cp 255
        ret z
        ld d,a
        inc hl
        ld e,(hl)
        inc hl
        push hl
        call text
        pop hl
.end:   ld a,(hl)
        inc hl
        or a
        jr nz,.end
        jr pages

; The zero-ended text at HL from column E of row D (command 10), ink 255, paper 0.
text:   ld a,(hl)
        or a
        ret z
        push hl
        push de
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,(CHARS)
        add hl,bc
        push hl
        ld bc,PINDEX*256+16
        call setreg
        ld a,PDATA
        out (SELECT),a
        pop hl
        ld bc,8*256+DATA
        otir
        pop de
        ld a,e
        out (DATA),a            ; 24: column
        ld a,d
        out (DATA),a            ; 25: row
        ld a,255
        out (DATA),a            ; 26: ink
        xor a
        out (DATA),a            ; 27: paper
        out (DATA),a            ; 28: flags
        ld bc,CMD*256+LETTERCMD
        call setreg
        inc e
        pop hl
        inc hl
        jr text

space:  ld a,$7F                ; wait for SPACE to be let go, then pressed
        in a,($FE)
        rra
        jr nc,space
.down:  halt
        ld a,$7F
        in a,($FE)
        rra
        jr c,.down
        ret

lines:  db 0,0,"MOUSE: the pointer is a sprite.",0
        db 1,0,"It goes over every line.",0
        db 3,0,"LEFT button: next border colour.",0
        db 4,0,"Hold RIGHT: that colour turns.",0
        db 5,0,"(In the lab, click the screen.)",0
        db 7,0,"x      port $FBDF =",0
        db 8,0,"y      port $FFDF =",0
        db 9,0,"buttons     $FADF =",0
        db 11,0,"The border is palette entry",0
        db 19,0,"     1   2   3   4   5   6   7",0
        db 22,0,"The pointer comes down here too.",0
        db 23,0,"SPACE: speed test, then end.",0
        db 255
msgentry: db "1",0
msgnone:  db "NO MOUSE: plug one in.          ",0
msgtest:  db "Reading the ports 10000 times...",0
msgtook:  db "took      frames (60 a second). ",0
msgend:   db "SPACE: end.",0
donemsg:  db "MOUSE DEMO DONE",0
nomsg:    db "NO SCLD 2 FITTED",0

ground: dw 0, 0, 256, 192
noline: dw 0, 96, 256, 8
block:  dw 32, 128, 24, 20
blockno: db 0
start7: db 0,0,200, 220,30,30, 200,0,200, 0,170,0, 0,190,190, 230,200,0, 210,210,210
stock7: db 0,0,205, 205,0,0, 205,0,205, 0,205,0, 0,205,205, 205,205,0, 205,205,205
hues:   db 255,0,0, 255,90,0, 255,170,0, 255,255,0, 170,255,0, 60,255,0, 0,255,60, 0,255,170
        db 0,255,255, 0,170,255, 0,80,255, 60,0,255, 150,0,255, 255,0,255, 255,0,170, 255,0,80
; the arrow: 0 see-through, 10 its edge (bright red), 15 its middle (bright white)
O       equ 10
F       equ 15
arrow:  db O,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
        db O,O,0,0,0,0,0,0,0,0,0,0,0,0,0,0
        db O,F,O,0,0,0,0,0,0,0,0,0,0,0,0,0
        db O,F,F,O,0,0,0,0,0,0,0,0,0,0,0,0
        db O,F,F,F,O,0,0,0,0,0,0,0,0,0,0,0
        db O,F,F,F,F,O,0,0,0,0,0,0,0,0,0,0
        db O,F,F,F,F,F,O,0,0,0,0,0,0,0,0,0
        db O,F,F,F,F,F,F,O,0,0,0,0,0,0,0,0
        db O,F,F,F,F,F,F,F,O,0,0,0,0,0,0,0
        db O,F,F,F,F,F,F,F,F,O,0,0,0,0,0,0
        db O,F,F,F,F,F,O,O,O,O,O,0,0,0,0,0
        db O,F,F,O,F,F,O,0,0,0,0,0,0,0,0,0
        db O,F,O,0,O,F,F,O,0,0,0,0,0,0,0,0
        db O,O,0,0,O,F,F,O,0,0,0,0,0,0,0,0
        db O,0,0,0,0,O,F,F,O,0,0,0,0,0,0,0
        db 0,0,0,0,0,O,O,O,O,0,0,0,0,0,0,0
record: db 0,0, 0,0, 0, 0, 0,0  ; x, y, shape 0, flags
px:     dw 128
py:     dw 96
have:   db 0
mx:     db 0
my:     db 0
mb:     db 255
lastx:  db 0
lasty:  db 0
held:   db 0
border: db 1
hue:    db 0
tick:   db 0
began:  dw 0
numtext: db "000",0

        include "hw.inc"

        SAVEBIN "mouse.bin",main,$-main
