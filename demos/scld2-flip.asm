; scld2-flip: the demo of the SCLD 2's second picture, its camera and FLASH (mode 2: 256 x 192 dots, 256 colours). A caption band (the lower two rows, which the camera never moves) says on every
; screen what it shows and which registers do it; SPACE steps on: 1 a picture scrolls smoothly (registers $68-$6B); 2 the same kind of picture drawn while you watch; 3 drawn in the other picture and
; shown in one go ($47 draws there, $46 shows it), then a box moves with no flicker; 4 a flashing title (the records, $5B and $5C); SPACE: back to the stock picture. Both pictures are cleared first:
; nothing clears video memory at power-on. Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs scld2-flip

MODE    equ $41
SHOWN   equ $46
DRAWN   equ $47
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53
RINDEX  equ $54
RDATA   equ $55
RECIDX  equ $5B
RECDATA equ $5C
FRAMEC  equ $65
XLOW    equ $68
XHIGH   equ $69
YLOW    equ $6A
YHIGH   equ $6B
BOXCMD  equ 4
LETTERCMD equ 10
BOXES   equ 40

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: new video
        call findpart
        jp nz,absent
        ld bc,MODE*256+2
        call setreg
        ld bc,WSEL*256+0        ; window 0: the whole screen
        call setreg
        ld a,1                  ; both pictures: all black
        call onpic
        call clearall
        xor a
        call onpic
        call clearall

; ---- 1: the camera
        ld hl,rows1
        call scene
        ld hl,cap1a
        ld de,$1600
        call text
        ld hl,cap1b
        ld de,$1700
        call text
        ld hl,0
        ld (camx),hl
        ld (camy),hl
        call released
.roll:  halt
        ld hl,(camx)
        inc hl
        ld (camx),hl
        ld hl,(camy)
        inc hl
        ld a,l
        cp 176                  ; the picture is 176 lines above the caption
        jr c,.ys
        ld hl,0
.ys:    ld (camy),hl
        call camera
        call pressed
        jr c,.roll
        ld hl,0
        ld (camx),hl
        ld (camy),hl
        call camera

; ---- 2: drawn while you watch (the picture that is shown)
        ld hl,cap2a
        ld de,$1600
        call text
        ld hl,cap2b
        ld de,$1700
        call text
        call cleartop
        ld hl,rows2
        ld b,BOXES
.slow:  push bc
        push hl
        call onebox
        pop hl
        ld de,3
        add hl,de
        halt
        halt
        pop bc
        djnz .slow
        call space

; ---- 3: the other picture
        ld a,1                  ; draw there; picture 0 is still shown
        call onpic
        ld hl,cap3a
        ld de,$1600
        call text
        ld hl,cap3b
        ld de,$1700
        call text
        ld hl,rows1
        call scene
        ld bc,SHOWN*256+1       ; shown from line 39: whole, at once
        call setreg
        call space
        xor a                   ; a clean start in both pictures for the moving box
        call onpic
        ld hl,cap3c
        ld de,$1600
        call text
        ld hl,cap3d
        ld de,$1700
        call text
        call cleartop
        ld a,1
        call onpic
        ld hl,cap3c
        ld de,$1600
        call text
        ld hl,cap3d
        ld de,$1700
        call text
        call cleartop
        xor a
        ld (hide),a             ; 1 is shown now, so 0 is hidden
        ld (bx),a
        ld (by),a
        ld a,3
        ld (dx),a
        ld (dy),a
        ld hl,$0000
        ld (old),hl
        ld (old+2),hl
        call released
.move:  ld a,(hide)
        call onpic
        ld a,(hide)             ; rub out the box this picture holds, two flips old
        add a,a
        ld l,a
        ld h,0
        ld de,old
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        push hl
        ld c,0                  ; black
        call square
        pop hl
        call step
        ld de,(bx)              ; E = x, D = y (bx, by follow each other)
        ld (hl),d
        dec hl
        ld (hl),e
        ld c,$FC                ; yellow
        call square
        ld a,(hide)
        ld c,a
        ld b,SHOWN
        call setreg
        halt                    ; the latch is at line 39 of the frame that starts here: a second frame and the other picture is free
        halt
        ld a,(hide)
        xor 1
        ld (hide),a
        call pressed
        jr c,.move

; ---- 4: FLASH by the records
        xor a
        call onpic
        ld bc,SHOWN*256+0
        call setreg
        halt
        halt
        call cleartop
        ld hl,cap4a
        ld de,$1600
        call text
        ld hl,cap4b
        ld de,$1700
        call text
        ld a,$1F                ; yellow letters on black
        ld (ink),a
        ld hl,title
        ld de,$0A04
        call text
        ld a,255
        ld (ink),a
        ld bc,RECIDX*256+0      ; records in turn, from cell 0: ink, paper, flags
        call setreg
        ld a,RECDATA
        out (SELECT),a
        ld hl,(10*32+4)*3       ; reading steps over the cells before the title
.skip:  in a,(DATA)
        dec hl
        ld a,h
        or l
        jr nz,.skip
        ld b,24
.cell:  ld a,$1F
        out (DATA),a            ; ink
        xor a
        out (DATA),a            ; paper: the letters' background
        ld a,8
        out (DATA),a            ; flags: FLASH
        djnz .cell
        call space

        ld bc,MODE*256          ; the stock picture
        call setreg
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

; ---- helpers
onpic:  ld c,a                  ; draw into picture A
        ld b,DRAWN
        jp setreg
camera: ld bc,XLOW*256
        ld a,(camx)
        ld c,a
        call setreg
        ld a,(camx+1)
        ld c,a
        ld b,XHIGH
        call setreg
        ld a,(camy)
        ld c,a
        ld b,YLOW
        call setreg
        ld a,(camy+1)
        ld c,a
        ld b,YHIGH
        jp setreg
; A := window 0's ink (record byte 6)
setink: push af
        ld bc,RINDEX*256+6
        call setreg
        pop af
        ld c,a
        ld b,RDATA
        jp setreg
; a box in colour (ink): x = (boxp), y = (boxp+1), width = (boxp+2), height = (boxp+3)
box:    ld a,(colour)
        call setink
        ld bc,PINDEX*256+0
        call setreg
        ld a,PDATA
        out (SELECT),a
        ld a,(boxx)             ; 0,1: x
        out (DATA),a
        xor a
        out (DATA),a
        ld a,(boxy)             ; 2,3: y
        out (DATA),a
        xor a
        out (DATA),a
        ld a,(boxw)             ; 4,5: width
        out (DATA),a
        ld a,(boxw+1)
        out (DATA),a
        ld a,(boxh)             ; 6,7: height
        out (DATA),a
        xor a
        out (DATA),a
        ld bc,PINDEX*256+15     ; 15: 0 = the ink
        call setreg
        ld bc,PDATA*256+0
        call setreg
        ld bc,CMD*256+BOXCMD
        jp setreg
clearall:
        ld a,192
        jr clear
cleartop:
        ld a,176
clear:  ld (boxh),a
        xor a
        ld (boxx),a
        ld (boxy),a
        ld (colour),a
        ld hl,256
        ld (boxw),hl
        jr box
; E = x, D = y, C = colour: a 24 x 24 box
square: ld a,c
        ld (colour),a
        ld a,e
        ld (boxx),a
        ld a,d
        ld (boxy),a
        ld a,24
        ld (boxh),a
        ld hl,24
        ld (boxw),hl
        push de
        call box
        pop de
        ret
; the box at (HL): x, y, colour; 28 x 20
onebox: ld a,(hl)
        ld (boxx),a
        inc hl
        ld a,(hl)
        ld (boxy),a
        inc hl
        ld a,(hl)
        ld (colour),a
        ld a,20
        ld (boxh),a
        push hl
        ld hl,28
        ld (boxw),hl
        call box
        pop hl
        ret
; BOXES boxes from the table at HL, on a dark blue ground
scene:  push hl
        xor a
        ld (boxx),a
        ld (boxy),a
        ld a,2                  ; dark blue
        ld (colour),a
        ld a,176
        ld (boxh),a
        ld hl,256
        ld (boxw),hl
        call box
        pop hl
        ld b,BOXES
.next:  push bc
        push hl
        call onebox
        pop hl
        ld de,3
        add hl,de
        pop bc
        djnz .next
        ret
; the moving box's next place
step:   push hl
        ld a,(bx)
        ld b,a
        ld a,(dx)
        add a,b
        cp 232
        jr c,.xok
        ld a,(dx)
        neg
        ld (dx),a
        ld a,b
.xok:   ld (bx),a
        ld a,(by)
        ld b,a
        ld a,(dy)
        add a,b
        cp 152
        jr c,.yok
        ld a,(dy)
        neg
        ld (dy),a
        ld a,b
.yok:   ld (by),a
        pop hl
        ret
pressed: ld a,$7F               ; carry clear: SPACE is down
        in a,($FE)
        rra
        ret
released:
        call pressed
        jr nc,released
        ret
space:  call released
.down:  halt
        call pressed
        jr c,.down
        ret
; The zero-ended text at HL from column E of row D, each letter told in full (command 10), ink (ink), paper 0.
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
        ld b,8
        ld c,DATA
        otir
        pop de
        ld a,e
        out (DATA),a            ; 24: column
        ld a,d
        out (DATA),a            ; 25: row
        ld a,(ink)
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

camx:   dw 0
camy:   dw 0
boxx:   db 0
boxy:   db 0
boxw:   dw 0
boxh:   db 0
colour: db 0
ink:    db 255
hide:   db 0
bx:     db 0                    ; bx, by together
by:     db 0
dx:     db 0
dy:     db 0
old:    dw 0, 0                 ; where each picture holds the moving box (x, y)
; BOXES boxes: x, y, colour
rows1:
        dup BOXES, i
        db ((i*53+9)&$FF) mod 228, (i*37+5) mod 156, ((i*41+40)&$FF)|$20
        edup
rows2:
        dup BOXES, i
        db (i mod 8)*32+2, (i/8)*34+4, ((i*29+70)&$FF)|$40
        edup
cap1a:  db "THE CAMERA MOVES THE PICTURE    ",0
cap1b:  db "$68-$6B. This band stays. SPACE ",0
cap2a:  db "DRAWN WHILE YOU WATCH           ",0
cap2b:  db "In the shown picture. SPACE     ",0
cap3a:  db "DRAWN UNSEEN, THEN SHOWN        ",0
cap3b:  db "$47 draws, $46 shows it. SPACE  ",0
cap3c:  db "TWO PICTURES: NO FLICKER        ",0
cap3d:  db "$46 swaps them. SPACE           ",0
cap4a:  db "FLASH IN 256 COLOURS            ",0
cap4b:  db "Records, $5B and $5C. SPACE: end",0
title:  db "THE CHIP FLASHES ME :-) ",0
donemsg: db "SCLD 2 DEMO DONE",0
nomsg:   db "NO SCLD 2 FITTED",0

        include "hw.inc"
        SAVEBIN "scld2-flip.bin", main, $-main
