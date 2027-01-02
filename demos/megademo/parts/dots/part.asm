; DOTS (plan scene 6): 512 dots in 3D that change shape every two bars (ball, ring, cube, shell, wave, 2068), swell on
; the kick, scatter on the snare, over a moving gradient; on the last beat they fall into one upright line.
; Mode 2, 60 pictures a second. The turns, swell, morph weights and sway of every frame are in the path (art.mjs);
; the Z80 builds four multiply tables from them and turns, projects and plots the dots.
; Slots: 2-6 the hidden picture's lines 0-159; 7 the perspective table (the path and the colours for a moment); 2-3 the
; shapes while they morph. Slot 1: this code, the tables, and 8 bytes a dot: x, y, z, 0, its place in each picture.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_PERSP, BANK_SHAPES (3), BANK_GRAD, BANK_PATH (3)

LEN     equ 1152
AMP     equ $2900                   ; the swell times v
CB      equ $2A00                   ; cos b, sin b (turn), then cos a, sin a times the swell (tilt) times v
SB      equ $2B00
CA      equ $2C00
SA      equ $2D00
LVL     equ $2E00                   ; by depth: the perspective table's page
COL     equ $2F00                   ; by depth: the dot's colour
REC     equ $3000

        org $2000
        jp init
        jp frame
        jp leave
        include "parts/dots/b4.inc"

; ---------------------------------------------------------------- the way in
init:   ld hl,white             ; (as the last part left it; alone it may be anything)
        call FW_BLANK
        ld a,2
        call FW_MODE
        call b4_initfig
        SLOT 7,BANK_GRAD            ; by depth: the perspective table's page and the colour
        ld hl,$E000+$1000
        ld de,LVL
        ld bc,512
        ldir
        ; the dots: the far cloud, and every old place at the top left (rubbing that out does no harm)
        SLOT 2,BANK_SHAPES+1
        ld hl,$4000+3*2048          ; shape 7
        ld de,REC
        ld bc,512
.cp:    ld a,(hl) : ld (de),a : inc hl : inc e
        ld a,(hl) : ld (de),a : inc hl : inc e
        ld a,(hl) : ld (de),a : inc hl : inc e
        xor a : ld (de),a : inc hl : inc e
        ld (de),a : inc e
        ld a,$40 : ld (de),a : inc e
        xor a : ld (de),a : inc e
        ld a,$40 : ld (de),a : inc de
        dec bc
        ld a,b
        or c
        jr nz,.cp
        ld e,$FF
        ld a,2
        call FW_MAP
        ; both pictures: line y in colour 16 + y
        ld a,0
        call fillbg
        ld a,3
        call fillbg
        xor a
        ld (quarter),a
        ld a,2
        ld (capclear),a             ; pictures whose caption strip is still to be rubbed out
        call b4_time
        ld de,192
        or a
        sbc hl,de
        jr nc,.nocap
        ld hl,text
        ld de,$000F
        ld a,3
        call FW_CAPTION
        jr .pic
.nocap: xor a
        ld (capclear),a
.pic:   ld a,1
        out ($FE),a
        call picture
        call FW_FLIP
        ; the ground stays as it is for a moment: the dots and the words get their colours
        SLOT 7,BANK_GRAD
        ld hl,$E000+1536
        ld e,208
        ld bc,8
        call FW_PALETTE
        SLOT 7,BANK_PERSP
        ld hl,white
        ld a,15
        call b4_entry
        ld c,1
        jp b4_flipped

; A = the picture's high address byte (0 or 3): lines 0-191, each its own colour
fillbg: ld (fill+7),a
        xor a
        ld (fill+6),a
        ld a,16
        ld (fill+1),a
.l:     ld hl,fill
        call FW_DMA
        ld hl,fill+1
        inc (hl)
        ld hl,fill+6
        inc (hl)
        ld a,(hl)
        cp 192
        jr nz,.l
        ret

frame:  call picture
        call FW_TICK
        call b4_done
        call FW_FLIP
        ld c,1
        jp b4_flipped

leave:  ld hl,black
        jp FW_BLANK

; ---------------------------------------------------------------- one picture, into the hidden one
picture:
        call b4_time
        ld de,LEN-1
        or a
        sbc hl,de
        add hl,de
        jr c,.t
        ex de,hl
.t:     ld (now),hl
        ; ---- its record from the path
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; x 16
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
        add a,BANK_PATH
        push de
        ld e,a
        ld a,7
        call FW_MAP
        pop hl
        ld de,rec
        ld bc,16
        ldir
        call colours
        MARK 0
        ; ---- the shapes
        ld a,(rec+13)
        or a
        jr z,.still
        dec a
        jr nz,.wave
        call morph
        jr .still
.wave:  call ripple
.still: MARK 1
        ld d,2                      ; the drawn picture's lines 0-159 in slots 2-6
.v:     ld a,d
        add a,$E0-2
        ld e,a
        ld a,d
        call FW_MAP
        inc d
        ld a,d
        cp 7
        jr nz,.v
        SLOT 7,BANK_PERSP
        ; ---- the four multiply tables
        ld hl,(rec+0)
        ld b,CB >> 8
        call mktab
        ld hl,(rec+2)
        ld b,SB >> 8
        call mktab
        ld hl,(rec+4)
        ld b,CA >> 8
        call mktab
        ld hl,(rec+6)
        ld b,SA >> 8
        call mktab
        ld a,(rec+15)
        ld l,a
        ld h,1
        ld b,AMP >> 8
        call mktab
        call FW_TICK
        MARK 2
        ; ---- the caption goes after two bars
        ld a,(capclear)
        or a
        jr z,.nc
        ld hl,(now)
        ld de,192
        or a
        sbc hl,de
        call nc,rubcap
.nc:    MARK 3
        call rubout
        MARK 4
        call plot
        MARK 5
        ret

; the background's 192 colours from a new place in the ring; the border on the beat
colours:
        ld hl,(now)
        ld de,8
        or a
        sbc hl,de
        ret c                       ; the way in: the ground stays white
        SLOT 7,BANK_GRAD
        ld hl,black
        xor a
        call b4_entry
        ld a,(rec+14)               ; the beat's frame
        and $7F
        ld e,a
        add a,a
        add a,e
        ld l,a
        ld h,0
        ld de,$E000+1600
        add hl,de
        ld a,1
        call b4_entry
        ld a,(now)
        add a,a                     ; two colours a frame
        ld l,a
        ld h,0
        ld e,l
        ld d,h
        add hl,hl
        add hl,de
        ld de,$E000
        add hl,de
        ld a,(F_VARIANT)            ; listed again: through the framework, which turns the colours
        or a
        jr z,.own
        ld e,16
        ld bc,192
        jp FW_PALETTE
.own:   REG $42,16
        SELREG $43
        ld bc,$0000+DAT
        otir                        ; 256 bytes
        otir
        ld b,64
        otir
        ret

; a quarter of the dots: x, y, z between two shapes
morph:  ld hl,(rec+10)              ; the weight of `to`, 0-256
        push hl
        ex de,hl
        ld hl,256
        or a
        sbc hl,de
        ld b,CB >> 8
        call mktab
        pop hl
        ld b,SB >> 8
        call mktab
        ld a,(rec+8)                ; from: its bank in slot 2
        push af
        rrca
        rrca
        and 3
        add a,BANK_SHAPES
        ld e,a
        ld a,2
        call FW_MAP
        ld a,(rec+9)
        rrca
        rrca
        and 3
        add a,BANK_SHAPES
        ld e,a
        ld a,3
        call FW_MAP
        ld hl,quarter
        ld a,(hl)
        add a,2                     ; 0, 2, 4 or 6: 128 dots x 4 bytes
        and 6
        ld (hl),a
        ld c,a
        pop af
        and 3
        add a,a
        add a,a
        add a,a                     ; x 2,048
        add a,$40
        add a,c
        ld h,a
        ld a,(rec+9)
        and 3
        add a,a
        add a,a
        add a,a
        add a,$60
        add a,c
        ld d,a
        ld e,0
        ld a,c
        add a,a                     ; x 2: 128 dots x 8 bytes
        add a,REC >> 8
        ld (.dst+1),a
        ld b,h
        ld c,0                      ; BC = from, DE = to
.dst:   ld h,REC >> 8
        ld l,0
        exx
        ld h,CB >> 8
        ld d,SB >> 8
        exx
        ld ixl,128
.dot:
        DUP 3
        ld a,(bc)
        exx
        ld l,a
        exx
        ld a,(de)
        exx
        ld e,a
        ld a,(de)
        add a,(hl)
        exx
        ld (hl),a
        inc c
        inc e
        inc l
        EDUP
        inc bc
        inc de
        ld a,l
        add a,5
        ld l,a
        jr nc,.nc
        inc h
.nc:    dec ixl
        jp nz,.dot
        ret

; a quarter of the dots: the wave's height, by each dot's distance from the middle
ripple: SLOT 3,BANK_SHAPES+2
        ld hl,quarter
        ld a,(hl)
        add a,2
        and 6
        ld (hl),a
        ld c,a
        rrca
        rrca
        rrca                        ; dot 0, 128, 256 or 384: its low byte
        and $80
        ld e,a
        ld a,c
        rrca
        rrca
        and 1
        add a,$60+8
        ld d,a                      ; DE = the distances
        ld a,c
        add a,a
        add a,REC >> 8
        ld ixh,a
        ld ixl,1                    ; IX = y of the first dot
        ld a,(rec+10)               ; the phase
        ld c,a
        ld h,$60+10                 ; the sine
        ld b,128
.dot:   ld a,(de)
        sub c
        ld l,a
        ld a,(hl)
        ld (ix+0),a
        inc de
        ld a,ixl
        add a,8
        ld ixl,a
        jr nc,.nc
        inc ixh
.nc:    djnz .dot
        ret

; HL = c (8.8, signed), B = page: page[v] = v x c / 256 (rounded), v signed
mktab:  ex de,hl
        ld h,d
        ld l,e
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl                   ; c x 128
        xor a
        sub l
        ld l,a
        sbc a,a
        sub h
        ld h,a                      ; -128 c
        ld a,l
        add a,128
        ld l,a
        ld a,h
        adc a,0
        ld h,a
        ld c,128
        ld ixl,32
.l:
        DUP 8
        ld a,h
        ld (bc),a
        add hl,de
        inc c
        EDUP
        dec ixl
        jr nz,.l
        ret

; the caption strip of the drawn picture back to its ground
rubcap: ld hl,capclear
        dec (hl)
        ld a,(F_DRAWN)
        or a
        jr z,.p
        ld a,3
.p:     ld (fill+7),a
        ld a,176
        ld (fill+6),a
        ld a,192
        ld (fill+1),a
.l:     ld hl,fill
        call FW_DMA
        ld hl,fill+1
        inc (hl)
        ld hl,fill+6
        inc (hl)
        ld a,(hl)
        cp 192
        jr nz,.l
        ret

; the drawn picture's old dots back to the ground (2 x 2 each: line y is colour 16 + y, and a line's address is
; $40 + y in H)
rubout: ld (sp_save),sp
        ld a,(F_DRAWN)
        add a,a
        add a,REC+4 & 255
        ld l,a
        ld h,REC >> 8
        ld sp,hl
        ld ixl,0
        ld ixh,2
.dot:   pop hl
        ld a,h
        sub $30
        ld (hl),a
        inc l
        ld (hl),a
        inc h
        inc a
        ld (hl),a
        dec l
        ld (hl),a
        pop bc
        pop bc
        pop bc
        dec ixl
        jp nz,.dot
        dec ixh
        jp nz,.dot
        ld sp,(sp_save)
        ret

; turn, project and plot all 512
plot:   ld a,(rec+12)
        ld (plot_x+1),a
        ; where each dot's place is kept: pop af, push hl, pop af, pop af for picture 0 (bytes 4-5 of its record), or
        ; pop af, pop af, push hl, pop af for picture 1 (bytes 6-7)
        ld hl,$E5F1
        ld de,$F1F1
        ld a,(F_DRAWN)
        or a
        jr z,.pz
        ld hl,$F1F1
        ld de,$F1E5
.pz:    ld (plot_keep),hl
        ld (plot_keep+2),de
        ld a,(rec+14)
        rla
        jr nc,.col
        ; the way out: all white
        ld a,215
        ld (plot_colour+1),a
        ld a,$1E                    ; ld e,215
        ld (plot_colour),a
        jr .go
.col:   ld hl,$5E24                 ; inc h : ld e,(hl)
        ld (plot_colour),hl
.go:    ld (sp_save),sp
        ld sp,REC
        ld ixl,0
        ld ixh,2
plot_dot:
        pop bc                      ; C = x, B = y
        pop de                      ; E = z
        ld h,CB >> 8
        ld l,c
        ld a,(hl)
        inc h
        ld l,e
        add a,(hl)                  ; x turned = cos b x + sin b z
        ld h,AMP >> 8
        ld l,a
        ld d,(hl)                   ; D = x swollen
        ld h,SB >> 8
        ld l,c
        ld c,(hl)
        dec h
        ld l,e
        ld a,(hl)
        sub c
        ld e,a                      ; E = z once turned = cos b z - sin b x
        ld h,CA >> 8
        ld l,b
        ld a,(hl)
        inc h
        ld l,e
        sub (hl)
        ld c,a                      ; C = y tilted = cos a y - sin a z
        ld l,b
        ld a,(hl)
        dec h
        ld l,e
        add a,(hl)                  ; A = depth = sin a y + cos a z
        ld l,a
        ld h,LVL >> 8
        ld b,(hl)
plot_colour:
        inc h
        ld e,(hl)
        ld h,b
        ld l,d
        ld a,(hl)
plot_x: add a,128
        ld d,a                      ; column
        ld l,c
        ld a,(hl)
        add a,$40+80
        ld h,a                      ; $40 + line
        ld l,d
plot_keep:
        pop af
        push hl
        pop af
        pop af
        ld (hl),e
        inc l
        ld (hl),e
        inc h
        ld (hl),e
        dec l
        ld (hl),e
        dec ixl
        jp nz,plot_dot
        dec ixh
        jp nz,plot_dot
        ld sp,(sp_save)
        ret

; ---------------------------------------------------------------- data
sp_save: dw 0
now:    dw 0
rec:    ds 16
quarter: db 0
capclear: db 0
black:  db 0,0,0
white:  db 255,255,255
fill:   db 4, 0,0,0, 2, 0,0,0, 0,1,0, 0
text:   db "512 dots in 3D",0
code_end:
        ASSERT $ <= AMP
        SAVEBIN "part.bin", $2000, code_end-$2000
