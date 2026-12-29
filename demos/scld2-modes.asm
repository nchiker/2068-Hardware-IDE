; scld2-modes: the demo for the SCLD 2's bigger screens (step D1). Modes 3, 4, 5 and 6, one after the other, SPACE for
; the next: 64 columns of text (command 10), a fan of lines (command 7, stock DRAW's pixels), every colour as boxes
; (command 4), a band at the bottom written straight into video memory through slot 5, reaching its last bank with
; register $48, and a point in each corner (command 8). Then the stock picture again. From BASIC: "Video from BASIC".
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs scld2-modes

SLOT5   equ $15
MODE    equ $41
ENTRY   equ $42
COLOUR  equ $43
WBASE   equ $48                 ; the first video memory bank seen at $E0
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53
RINDEX  equ $54
RDATA   equ $55
WINDOW  equ $A000
FIRSTBANK equ $E0

CLEARCMD  equ 1
BOXCMD    equ 4
LINECMD   equ 7
POINTCMD  equ 8
LETTERCMD equ 10

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: new video
        call findpart
        jp nz,absent
        xor a                   ; a black border: in the SCLD 2 modes it is this program's palette entry of the border colour
        out ($FE),a
        ld bc,WSEL*256+0        ; window 0: the whole screen
        call setreg
        ld bc,SLOT5*256+FIRSTBANK
        call setreg

        ld hl,mode3
        call show
        ld hl,mode4
        call show
        ld hl,mode5
        call show
        ld hl,mode6
        call show

        ld bc,MODE*256          ; the stock picture
        call setreg
        ld bc,SLOT5*256+$FF     ; slot 5 back to the stock machine
        call setreg
        call stock16            ; entries 0-15 back: with the cube's 16-255 that is the palette Reset gives
        ld a,($5C48)            ; BASIC's border again (BORDCR)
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

; What differs between the modes: mode, scale (picture lines for each of 192: 1 or 2), 1 if 256 colours, the last
; video memory bank of the picture, the last text row, the title.
; then three zero-ended texts: row 0, row 1 (64 letters wide: it is itself the proof of 64 columns), the last row.
mode3:  db 3,1,0,5,23
        db "MODE 3: 512 X 192, 16 COLOURS",0
        db "This line is 64 letters long: twice as many as a stock 2068 has.",0
        db "SPACE: next mode",0
mode4:  db 4,1,1,11,23
        db "MODE 4: 512 X 192, 256 COLOURS",0
        db "The same 64 letters a line, now with 256 colours at once.",0
        db "SPACE: next mode",0
mode5:  db 5,2,0,11,47
        db "MODE 5: 512 X 384, 16 COLOURS",0
        db "48 lines of 64 letters. The fan below is drawn 512 x 384.",0
        db "SPACE: next mode",0
mode6:  db 6,2,1,23,47
        db "MODE 6: 512 X 384, 256 COLOURS",0
        db "48 lines of 64 letters, 256 colours. The fan is 512 x 384.",0
        db "SPACE: back to the stock screen",0

; Draw the picture of the mode described at HL, then wait for SPACE.
show:   ld de,this
        ld bc,5
        ldir
        push hl                 ; the title
        ld a,(this.full)
        or a
        jr nz,.cube
        call stock16
        ld a,15                 ; the text's colour: bright white
        jr .pal
.cube:  call cube
        ld a,255
.pal:   ld (ink),a
        ld a,(this.mode)
        ld c,a
        ld b,MODE
        call setreg
        xor a                   ; clear: paper 0
        call setink
        ld bc,RINDEX*256+7
        call setreg
        ld bc,RDATA*256+0       ; paper
        call setreg
        ld bc,RDATA*256+0       ; flags
        call setreg
        ld a,CLEARCMD
        call command
.clear: ld a,CMD                ; wait for the clear ($52 bit 7, busy): the band is written into video memory by the
        call getreg             ; processor, and on the hardware a clear still running would wipe its start
        rla
        jr c,.clear

        call band
        call boxes
        call fan
        call corners

        pop hl                  ; the three texts: row 0, row 1, the last row (text leaves HL on each one's end)
        ld de,$0000             ; D = row, E = column
        call text
        inc hl
        ld de,$0100
        call text
        inc hl
        ld a,(this.rows)
        ld d,a
        ld e,0
        call text
        jp space

; The picture's last 8K bank, written through slot 5: $48 says which bank the window's first one is. In 256 colours
; the two halves of each 512-byte line run through all the colours; in 16, bars, from colour 15 down to 0.
band:   ld a,(this.bank)
        ld c,a
        ld b,WBASE
        call setreg
        ld hl,WINDOW
.byte:  ld a,(this.full)
        or a
        ld a,l
        jr nz,.put
        cpl                     ; 16 colours: bars in the opposite order to the boxes above, so the band shows
        and $F0                 ; both halves of the byte the same
        ld c,a
        rrca
        rrca
        rrca
        rrca
        or c
.put:   ld (hl),a
        inc hl
        ld a,h
        cp WINDOW/256+$20
        jr nz,.byte
        ld bc,WBASE*256+0
        jp setreg

; Every colour as a box, 32 pixels wide. 16 colours: one row of 16, 64 lines high (times the scale). 256 colours:
; 16 rows of 16, 4 lines each (times the scale). They start at line 96 (times the scale).
boxes:  xor a
        ld (number8),a
.next:  ld a,(number8)
        call setink
        ld a,(number8)
        and 15                  ; x = (n and 15) * 32
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld (x0),hl
        ld a,(this.full)
        or a
        ld a,64                 ; 16 colours: the height, and no rows
        ld e,0
        jr z,.row
        ld a,(number8)
        and $F0                 ; 256 colours: y = row * 4
        rrca
        rrca
        ld e,a
        ld a,4
.row:   call scaled             ; HL = A * scale
        ld (high0),hl
        ld a,e
        add a,96
        call scaled
        ld (y0),hl
        ld hl,32
        ld (wide0),hl
        xor a
        call setparam           ; parameters 0-7: x, y, width, height
        ld hl,x0
        ld b,8
        call send
        ld a,BOXCMD
        call command
        ld hl,number8
        inc (hl)
        ld a,(this.full)
        or a
        jr nz,.all
        ld a,(hl)
        cp 16
        jr nz,.next
        ret
.all:   ld a,(hl)
        or a
        jr nz,.next
        ret

; A fan of lines from the middle of line 24 down to line 87 (times the scale), every 16th pixel along it, in colours
; that change from line to line.
fan:    ld hl,0
        ld (x1),hl
        ld a,87
        call scaled
        ld (y1),hl
        ld hl,256
        ld (x0),hl
        ld hl,24
        ld (y0),hl
        ld a,1
        ld (number8),a
.line:  ld a,(number8)
        call setink
        xor a
        call setparam           ; 0-3: x, y
        ld hl,x0
        ld b,4
        call send
        ld a,8
        call setparam           ; 8-11: to-x, to-y
        ld hl,x1
        ld b,4
        call send
        ld a,LINECMD
        call command
        ld a,(this.full)        ; the next colour: 7 on in 256 colours, 1 to 14 in turn in 16
        or a
        ld a,(number8)
        jr z,.few
        add a,7
        jr .keep
.few:   inc a
        cp 15
        jr c,.keep
        ld a,1
.keep:  ld (number8),a
        ld hl,(x1)
        ld de,16
        add hl,de
        ld (x1),hl
        ld a,h
        cp 2                    ; up to x = 512, which is just off the screen: it is clipped
        jr nz,.line
        ld a,l
        cp 16
        jr nz,.line
        ret

; A point in each corner of the screen (command 8).
corners:
        ld a,(ink)
        call setink
        ld hl,0
        ld (x0),hl
        ld (y0),hl
        call .point
        ld hl,511
        ld (x0),hl
        call .point
        ld a,192
        call scaled
        dec hl
        ld (y0),hl
        call .point
        ld hl,0
        ld (x0),hl
.point: xor a
        call setparam
        ld hl,x0
        ld b,4
        call send
        ld a,POINTCMD
        jp command

; HL = A * the mode's scale (1 or 2). Keeps BC, DE.
scaled: ld l,a
        ld h,0
        ld a,(this.scale)
        cp 2
        ret nz
        add hl,hl
        ret

; The zero-ended text at HL from column E of row D, each letter told in full (command 10): its 8 pattern bytes from
; the ROM's characters with one OTIR, then column, row, ink, paper, flags.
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
        ld a,16
        call setparam
        ld b,8
        call send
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
        ld a,LETTERCMD
        call command
        inc e
        pop hl
        inc hl
        jr text

; The parameter index := A, then DATA is left selected.
setparam:
        push bc
        ld c,a
        ld b,PINDEX
        call setreg
        pop bc
        ld a,PDATA
        out (SELECT),a
        ret
; B bytes from HL to the parameters.
send:   ld c,DATA
        otir
        ret
command:
        push bc
        ld c,a
        ld b,CMD
        call setreg
        pop bc
        ret
; Window 0's ink := A (the colour of boxes, lines and points here).
setink: push af
        ld bc,RINDEX*256+6
        call setreg
        pop af
        ld c,a
        ld b,RDATA
        jp setreg

; Entry n := n read as RRRGGGBB. Three writes an entry; the chip steps on by itself.
cube:   ld bc,ENTRY*256
        call setreg
        ld a,COLOUR
        out (SELECT),a
        ld e,0
.entry: ld a,e                  ; red: bits 5-7
        rlca
        rlca
        rlca
        and 7
        call eighth
        ld a,e                  ; green: bits 2-4
        rrca
        rrca
        and 7
        call eighth
        ld a,e                  ; blue: bits 0-1, steps of 85
        and 3
        ld b,a
        add a,a
        add a,a
        or b                    ; x * 5
        ld b,a
        add a,a
        add a,a
        add a,a
        add a,a
        or b                    ; x * 85
        out (DATA),a
        inc e
        jr nz,.entry
        ret
eighth: ld hl,levels            ; write level A (0-7) of red or green
        add a,l
        ld l,a
        adc a,h
        sub l
        ld h,a
        ld a,(hl)
        out (DATA),a
        ret

stock16:
        ld bc,ENTRY*256
        call setreg
        ld a,COLOUR
        out (SELECT),a
        ld hl,stockrgb
        ld b,48
.byte:  ld a,(hl)
        out (DATA),a
        inc hl
        djnz .byte
        ret

levels:  db 0,36,73,109,146,182,219,255
stockrgb:                       ; red, green, blue of the 16 stock colours, as the lab draws them
        db 0,0,0, 0,0,205, 205,0,0, 205,0,205, 0,205,0, 0,205,205, 205,205,0, 205,205,205
        db 0,0,0, 0,0,255, 255,0,0, 255,0,255, 0,255,0, 0,255,255, 255,255,0, 255,255,255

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

; This mode's five bytes.
this:
.mode:  db 0
.scale: db 0
.full:  db 0                    ; 1: 256 colours
.bank:  db 0                    ; the picture's last video memory bank
.rows:  db 0                    ; the last text row
ink:    db 0
number8: db 0
; Parameter bytes, in the chip's order: x, y, width, height; and to-x, to-y.
x0:     dw 0
y0:     dw 0
wide0:  dw 0
high0:  dw 0
x1:     dw 0
y1:     dw 0

donemsg: db "SCLD 2 DEMO DONE",0
nomsg:   db "NO SCLD 2 FITTED",0

        include "hw.inc"
        SAVEBIN "scld2-modes.bin", main, $-main
