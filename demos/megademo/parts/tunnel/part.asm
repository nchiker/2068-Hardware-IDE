; TUNNEL (plan scene 5): a twisting, ribbed tunnel we fall down, its far end swinging, light running towards us on the
; beat, and a tumbling spiked mine of 36 sprites. 128 x ROWS doubled, 30 pictures a second. Mode 2.
; Each dot: pop its place in the wall's texture and its brightness from a field of 160 x 120 (the picture is a window of
; it, which sways), add the travel and spin, read the material, add the brightness, write two dots; the engine copies
; each row to the line below. Palette: 4 materials x 24 brightnesses, a ready set for each picture.
; Slots: 2-4 half of the hidden picture, 5-6 the texture, 7 the field (the path, palettes for a moment).
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_FIELD, BANK_TEX (2), BANK_MINE, BANK_PAL, BANK_CAM (2), BANK_FIXED

LEN     equ 1152

        org $2000
        jp init
        jp frame
        jp leave
        include "parts/dots/b4.inc"
        include "parts/rotor/dbl.inc"

service:
        jp b4_newframe

; ---------------------------------------------------------------- the way in
init:   ld a,2
        call FW_MODE
        xor a
        call FW_CLEAR
        call b4_initfig
        call dbl_init
        xor a
        ld (set36),a
        ld a,2
        ld (capleft),a
        call b4_time
        ld de,192
        or a
        sbc hl,de
        jr nc,.nocap
        ld hl,text
        ld de,$000F
        ld a,3
        call FW_CAPTION
        jr .go
.nocap: xor a
        ld (capleft),a
.go:    call draw
        FLIP30
        call palette
        SLOT 7,BANK_FIXED
        ld hl,$E000
        ld e,2
        ld bc,14
        call FW_PALETTE
        ld hl,black
        xor a
        call b4_entry
        ld a,1
        out ($FE),a
        ld c,2
        jp b4_flipped

frame:  call draw
        call FW_TICK
        call b4_done
        FLIP30
        call palette
        ld c,2
        jp b4_flipped

leave:  ld hl,white
        jp FW_BLANK

; this picture's palette and border, once it is shown
palette:
        ld a,(cam+4)                ; the set
        ld e,BANK_PAL
.b:     cp 28
        jr c,.in
        sub 28
        inc e
        jr .b
.in:    push af
        ld a,7
        call FW_MAP
        pop af
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; x 32
        ld d,h
        ld e,l
        add hl,hl
        add hl,hl
        add hl,hl                   ; x 256
        add hl,de                   ; x 288
        ld de,$E000
        add hl,de
        ld d,32                     ; the material's first entry
.m:     ld a,(F_VARIANT)            ; listed again: through the framework, which turns the colours
        or a
        jr z,.own
        ld e,d
        push de
        ld bc,24
        call FW_PALETTE
        pop de
        jr .next
.own:   REG $42,d
        SELREG $43
        ld bc,72*256+DAT
        otir
.next:  ld a,d
        add a,32
        ld d,a
        cp 160
        jr nz,.m
        ld a,(cam+4)
        cp 48
        jr c,.edge
        ld hl,cam+11                ; going white: the strip under the picture too
        xor a
        call b4_entry
.edge:  ld hl,cam+11
        ld a,1
        jp b4_entry

; ---------------------------------------------------------------- one picture
draw:   call b4_time
        ld de,LEN-1
        or a
        sbc hl,de
        add hl,de
        jr c,.t
        ex de,hl
.t:     srl h
        rr l
        push hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld a,h
        and $1F
        or $E0
        ld d,a
        ld e,l
        ld a,h
        rlca
        rlca
        rlca
        and 7
        add a,BANK_CAM
        push de
        ld e,a
        ld a,7
        call FW_MAP
        pop hl
        ld de,cam
        ld bc,16
        ldir
        pop hl
        ; the caption goes after two bars
        ld a,(capleft)
        or a
        jr z,.nc
        ld de,96
        or a
        sbc hl,de
        jr c,.nc
        ld hl,capleft
        dec (hl)
        ld hl,empty
        ld de,$000F
        ld a,2
        call FW_CAPTION
.nc:    call mine
        SLOT 5,BANK_TEX
        SLOT 6,BANK_TEX+1
        MARK 0
        ; ---- where the window starts in the field
        ld a,(cam+1)                ; its first row
        ld e,BANK_FIELD
.bk:    cp 12
        jr c,.row
        sub 12
        inc e
        jr .bk
.row:   ld (trow),a
        ld a,e
        ld (tbank),a
        push af
        ld a,(trow)
        ld e,a                      ; the row x 640 = x 128 x 5
        ld d,0
        ld h,e
        ld l,d                      ; x 256
        srl h
        rr l                        ; x 128
        ld d,h
        ld e,l
        add hl,hl
        add hl,hl
        add hl,de                   ; x 640
        ld a,(cam+0)                ; the window's x, times 4
        ld e,a
        ld d,0
        add hl,de
        ld de,$E000
        add hl,de
        ld (tptr),hl
        pop af
        ld e,a
        ld a,7
        call FW_MAP
        xor a
        ld (drow),a
        ld a,$E0
        call half
        ld b,48
        call rows
        ld a,$E3
        call half
        ld b,ROWS-48
        call rows
        MARK 1
        ret

; slots 2-4 show three banks of the drawn picture, from window bank A
half:   ld e,a
        ld a,2
        call FW_MAP
        inc e
        ld a,3
        call FW_MAP
        inc e
        ld a,4
        call FW_MAP
        ld a,$40
        ld (line),a
        ret

rows:   push bc
        ld a,(drow)
        and 3
        call z,service
        ld a,(line)
        ld d,a
        ld e,0
        ld ix,.back
        ld bc,(cam+2)               ; C = spin, B = travel
        ld (sp_save),sp
        ld sp,(tptr)
        jp texrow
.back:  ld sp,(sp_save)
        ld a,(drow)
        add a,a
        call dbl_row
        ld hl,line
        inc (hl)
        inc (hl)
        ld hl,drow
        inc (hl)
        ; the field's next row
        ld hl,(tptr)
        ld de,640
        add hl,de
        ld (tptr),hl
        ld hl,trow
        inc (hl)
        ld a,(hl)
        cp 12
        jr nz,.same
        ld (hl),0
        ld hl,(tptr)
        ld de,-12*640
        add hl,de
        ld (tptr),hl
        ld hl,tbank
        inc (hl)
        ld e,(hl)
        ld a,7
        call FW_MAP
.same:  pop bc
        djnz rows
        ret

; one row of 128: SP on the field, DE on the line, BC the travel and spin; leaves by jp (ix)
texrow:
        DUP 128
        pop hl
        add hl,bc
        pop af
        add a,(hl)
        ld (de),a
        inc e
        ld (de),a
        inc e
        EDUP
        jp (ix)

; ---------------------------------------------------------------- the mine: its shapes (the set not shown) and records
mine:   ld a,(set36)
        xor 36
        ld (set36),a
        ; source: BANK_MINE x 8192 + frame x 9216, in 256s: BANK_MINE x 32 + frame x 36
        ld a,(cam+5)
        add a,a
        add a,a
        ld e,a                      ; frame x 4
        add a,a
        add a,a
        add a,a                     ; frame x 32
        add a,e                     ; frame x 36 (8 frames: 252 at most)
        ld e,a
        ld d,0
        ld hl,BANK_MINE*32
        add hl,de
        ld (dmine+2),hl
        ld a,(set36)                ; target: $60000 + set x 9216
        ld (dmine+6),a
        ld hl,dmine
        call FW_DMA
        REG $60,0
        SELREG $61
        ld c,DAT
        ld a,(set36)
        ld d,a                      ; the shape
        ld hl,(cam+8)               ; top
        ld b,6
.gy:    push bc
        push hl
        ld hl,(cam+6)               ; left
        ld b,6
.gx:    out (c),l
        out (c),h
        ex (sp),hl
        out (c),l
        out (c),h
        ex (sp),hl
        out (c),d
        inc d
        ld a,1
        out (DAT),a
        xor a
        out (DAT),a
        out (DAT),a
        ld a,l
        add a,16
        ld l,a
        jr nc,.nx
        inc h
.nx:    djnz .gx
        pop hl
        ld a,l
        add a,16
        ld l,a
        jr nc,.ny
        inc h
.ny:    pop bc
        djnz .gy
        ld a,(cam+10)
        or a
        ld a,7                      ; shown, go, with the flip
        jr z,.s
        dec a
.s:     ld e,a
        REG $64,e
        ret

; ---------------------------------------------------------------- data
cam:    ds 16
sp_save: dw 0
tptr:   dw 0
trow:   db 0
tbank:  db 0
drow:   db 0
line:   db 0
set36:  db 0
capleft: db 0
black:  db 0,0,0
white:  db 255,255,255
; 9,216 bytes from added memory into the shape memory (the set's half of source and target are filled in)
dmine:  db 1, 0, 0,0, 2, 0,0,6, 0,$24,0, 0
text:   db "11,000 texture dots, 30 a second",0
empty:  db 0
code_end:
        ASSERT $ <= $4000
        SAVEBIN "part.bin", $2000, code_end-$2000
