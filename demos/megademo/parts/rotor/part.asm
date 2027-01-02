; ROTOR (plan scene 8): a floor that spins, zooms and lurches, 128 x 88 doubled, 30 pictures a second, under 64 glass
; balls flying in formation at 60. Mode 2.
; The floor: for each picture the CPU writes its own row code from the camera's du, dv (every row steps through the
; texture the same way), calls it for each of 88 rows, and the engine copies each row to the line below. A row whose
; v would go down is walked from the right, so v only rises and wraps with one RES. The balls: once a video frame
; (between rows and while waiting for the flip) 64 points are turned by multiply tables, projected, sorted into 16
; depths and written as sprite records.
; Slots: 2-4 half of the hidden picture, 5 the swarm's path, 6 the floor texture, 7 perspective, forms, colours (the
; camera path for a moment).
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_FLOOR (8), BANK_ART, BANK_CAM (2), BANK_SWARM (3), BANK_TILT (2), BANK_WEIGHT

LEN     equ 1152
CB      equ $2800                   ; cos b, sin b, cos a, sin a times v
SB      equ $2900
PTS     equ $2E00                   ; 64 x (x, y, z, 0)
SPR     equ $2F00                   ; 64 x (x, y) as sprite records want them
NEXT    equ $3000                   ; the depth lists: 64 links, 64 sizes, 16 heads
SIZE    equ $3040
HEAD    equ $3080
ROWCODE equ $3100
FORMS   equ $F000
COLS    equ $F800
LVL     equ $FC00

        org $2000
        jp init
        jp frame
        jp leave
        include "parts/dots/b4.inc"
        DEFINE FLIPBORDER
        include "parts/rotor/dbl.inc"

; ---------------------------------------------------------------- the way in
init:   ld a,2
        call FW_MODE
        xor a
        call FW_CLEAR
        call b4_initfig
        call dbl_init
        SLOT 7,BANK_ART
        ld hl,dshape                ; the three balls into the shape memory
        call FW_DMA
        ld a,255
        ld (hasform),a
        ld (late),a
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
.go:    call swarm
        call floor
        FLIP30
        ; the colours, now that there is a picture to see
        SLOT 7,BANK_ART
        ld hl,black
        xor a
        call b4_entry
        ld hl,white
        ld a,15
        call b4_entry
        call colours
        ld a,1
        out ($FE),a
        ld c,2
        jp b4_flipped

frame:  call floor
        call FW_TICK
        call b4_done
        FLIP30
        call colours
        ld c,2
        jp b4_flipped

leave:  ld a,(late)
        or a
        ld hl,yellow
        jr z,.b
        ld hl,pink
.b:     jp FW_BLANK

; ---------------------------------------------------------------- the swarm's turn, once a video frame
service:
        call b4_newframe
        ret z
        jp swarm

; the border on the beat: first thing after the switch (FLIP30), as it shows at once
border:
        ld a,(F_SLOTS+7)            ; (the swarm's slot is left as it was)
        push af
        SLOT 7,BANK_ART
        ld a,(cam+13)
        ld e,a
        add a,a
        add a,e                     ; x 3
        ld l,a
        ld h,0
        ld de,COLS+128
        ld a,(cam+12)               ; (the floor of the picture now shown)
        and 2
        jr z,.n
        ld de,COLS+128+72
.n:     add hl,de
        ld a,1
        call b4_entry
        pop af
        SLOT 7,a
        ret

; the floor's and the balls' colours, when the floor changes
colours:
        SLOT 7,BANK_ART
        ld a,(cam+12)
        rra
        and 1
        ld hl,late
        cp (hl)
        ret z
        ld (hl),a
        ld hl,COLS
        ld de,COLS+36
        or a
        jr z,.p
        ld hl,COLS+18
        ld de,COLS+36+12
.p:     push de
        ld e,2
        ld bc,6
        call FW_PALETTE
        pop hl
        ld e,16
        ld bc,4
        call FW_PALETTE
        ret

; ---------------------------------------------------------------- one floor picture
floor:  call b4_time
        ld de,LEN-1
        or a
        sbc hl,de
        add hl,de
        jr c,.t
        ex de,hl
.t:     srl h
        rr l                        ; the picture's number
        push hl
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
        add a,BANK_CAM
        push de
        ld e,a
        ld a,7
        call FW_MAP
        pop hl
        ld de,cam
        ld bc,16
        ldir
        SLOT 7,BANK_ART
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
.nc:    ld a,(cam+12)
        and 7
        add a,BANK_FLOOR            ; eight floors: upside down, maze, turned over
        ld e,a
        ld a,6
        call FW_MAP
        MARK 0
        call gen
        MARK 1
        ; ---- the rows
        ld hl,(cam+4)               ; the row's start and its steps live in the loop's own instructions
        ld (rows.u+1),hl
        ld hl,(cam+6)
        ld (rows.v+1),hl
        ld hl,(cam+8)
        ld (rows.ru+1),hl
        ld hl,(cam+10)
        ld (rows.rv+1),hl
        xor a
        ld (row),a
        ld a,$E0
        call half
        ld b,48
        call rows
        ld a,$E3
        call half
        ld b,40
        call rows
        MARK 2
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
        ld (line+1),a
        ret
line:   db 0,$40                    ; (+1: the page of the line to write)

rows:   push bc
        ld a,(row)
        and 3
        call z,service
        ld a,(line+1)
        inc a
        ld (.sp+2),a
        ld ix,.back
        ld (sp_save),sp
.u:     ld hl,0
.v:     ld bc,0
        ld a,b
        and $1F
        or $C0
        ld b,a
        ld l,h
        ld h,b
.sp:    ld sp,$4100                 ; the line's end: pushes walk to its start
        jp ROWCODE
.back:  ld sp,(sp_save)
        ld a,(row)
        add a,a
        call dbl_row
        ld hl,(.u+1)
.ru:    ld de,0
        add hl,de
        ld (.u+1),hl
        ld hl,(.v+1)
.rv:    ld de,0
        add hl,de
        ld (.v+1),hl
        ld hl,line+1
        inc (hl)
        inc (hl)
        ld hl,row
        inc (hl)
        pop bc
        djnz rows
        ret

; ---------------------------------------------------------------- the row code
; 128 times: the steps from the last texel (inc l / dec l; inc h, res 5,h), then ld a,(hl) : ld d,a : ld e,a :
; push de; then jp (ix).
gen:    ld a,(cam+0)
        ld (.dul+1),a
        ld a,(cam+1)
        ld (.duh+1),a
        ld a,(cam+2)
        ld (.dvl+1),a
        ld a,(cam+3)
        ld (.dvh+1),a
        ld de,ROWCODE
        ld bc,$8080                 ; the fractions of u (C) and v (B)
        ld ixl,128
        jr .texel
.next:  ld a,c
.dul:   add a,0
        ld c,a
.duh:   ld a,0
        adc a,0
        jr z,.nou
        ld h,$2C                    ; inc l
        jp p,.up
        neg
        ld h,$2D                    ; dec l
.up:    ld l,a
        ld a,h
.u:     ld (de),a
        inc de
        dec l
        jr nz,.u
.nou:   ld a,b
.dvl:   add a,0
        ld b,a
.dvh:   ld a,0
        adc a,0
        jr z,.texel
        ld l,a
.v:     ld a,$24                    ; inc h
        ld (de),a
        inc de
        ld a,$CB                    ; res 5,h
        ld (de),a
        inc de
        ld a,$AC
        ld (de),a
        inc de
        dec l
        jr nz,.v
.texel: ld a,$7E
        ld (de),a
        inc de
        ld a,$57
        ld (de),a
        inc de
        ld a,$5F
        ld (de),a
        inc de
        ld a,$D5
        ld (de),a
        inc de
        dec ixl
        jp nz,.next
        ld a,$DD
        ld (de),a
        inc de
        ld a,$E9
        ld (de),a
        ret

; ---------------------------------------------------------------- the swarm
swarm:  ld a,(F_SLOTS+7)
        push af
        call FW_TICK
        call b4_time
        ld de,LEN-1
        or a
        sbc hl,de
        add hl,de
        jr c,.t
        ex de,hl
.t:     add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld a,h
        and $1F
        or $A0
        ld d,a
        ld e,l
        ld a,h
        rlca
        rlca
        rlca
        and 7
        add a,BANK_SWARM
        push de
        ld e,a
        ld a,5
        call FW_MAP
        pop hl
        ld de,srec
        ld bc,16
        ldir
        SLOT 7,BANK_ART
        ld a,(srec+14)
        or a
        jr z,.fly
        REG $64,2                   ; hidden
        jr .out
.fly:   ld hl,(srec+10)             ; the weight of `to`
        ld a,h
        or a
        jr nz,.whole
        call morph
        jr .turn
.whole: ld a,(srec+9)
        ld hl,hasform
        cp (hl)
        jr z,.turn
        ld (hl),a
        add a,FORMS >> 8
        ld h,a
        ld l,0
        ld de,PTS
        ld bc,256
        ldir
.turn:  ld hl,(srec+0)
        ld b,CB >> 8
        call mktab
        ld hl,(srec+2)
        ld b,SB >> 8
        call mktab
        ld a,(srec+4)               ; the tilt: its two tables, ready made, in slot 5
        ld c,a
        and 15
        add a,a
        or $A0
        ld (project.tilt+1),a
        ld a,c
        rrca
        rrca
        rrca
        rrca
        and 1
        add a,BANK_TILT
        ld e,a
        ld a,5
        call FW_MAP
        call project
        call records
        REG $64,3
.out:   pop af
        ld e,a
        ld a,7
        jp FW_MAP

; the points between two formations, by the ready weight pages (slot 5); HL = the weight of `to`, 0-255
morph:  ld a,255
        ld (hasform),a
        ld a,l
        add a,8
        rra                         ; (the carry is the ninth bit)
        rrca
        rrca
        rrca
        and 31                      ; 0-16
        ld l,a
        add a,$A0
        ld (.wb+1),a
        ld a,$A0+16
        sub l
        ld (.wa+1),a
        SLOT 5,BANK_WEIGHT
        ld a,(srec+8)
        add a,FORMS >> 8
        ld d,a
        ld e,0                      ; DE = from
        ld a,(srec+9)
        add a,FORMS >> 8
        ld b,a
        ld c,0                      ; BC = to
        ld hl,PTS
        exx
.wa:    ld h,0
.wb:    ld d,0
        exx
        ld ixl,64
.dot:
        DUP 3
        ld a,(de)
        exx
        ld l,a
        exx
        ld a,(bc)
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
        inc c
        inc e
        inc l
        dec ixl
        jr nz,.dot
        ret

; turn and project the 64; each into its depth's list
project:
        ld hl,HEAD
        ld b,16
        ld a,255
.h:     ld (hl),a
        inc l
        djnz .h
        ld a,(srec+12)
        ld (.cx+1),a
        ld a,(srec+13)
        ld (.cy+1),a
        ld (sp_save),sp
        ld sp,PTS
        ld ix,SPR
        xor a
        ld (.ball+1),a
.dot:   pop bc                      ; C = x, B = y
        pop de                      ; E = z
        ld h,CB >> 8
        ld l,c
        ld a,(hl)
        inc h
        ld l,e
        add a,(hl)
        ld d,a                      ; x turned
        ld l,c
        ld c,(hl)
        dec h
        ld l,e
        ld a,(hl)
        sub c
        ld e,a                      ; z once turned
.tilt:  ld h,$A0
        ld l,b
        ld a,(hl)
        inc h
        ld l,e
        sub (hl)
        ld c,a                      ; y tilted
        ld l,b
        ld a,(hl)
        dec h
        ld l,e
        add a,(hl)                  ; depth
        ld l,a
        ld h,LVL >> 8
        ld h,(hl)                   ; the perspective page: $E0 (nearest) to $EF
        ld b,h
        ld l,d
        ld e,(hl)                   ; x from the middle
        ld l,c
        ld c,(hl)                   ; y from the middle
        ld a,e
        rla
        sbc a,a
        ld l,a                      ; the sign of x from the middle
        ld a,e
.cx:    add a,120
        ld (ix+0),a
        ld a,l
        adc a,0
        ld (ix+1),a
        ld a,c
        rla
        sbc a,a
        ld l,a
        ld a,c
.cy:    add a,80
        ld (ix+2),a
        ld a,l
        adc a,0
        ld (ix+3),a
        ; the list of its depth, and its size
        ld a,b
        and 15
        add a,HEAD & 255
        ld l,a
        ld h,HEAD >> 8
.ball:  ld c,0
        ld a,(hl)
        ld (hl),c
        ld l,c
        ld (hl),a                   ; NEXT[ball] = the head it had
        ld a,c
        add a,SIZE & 255
        ld l,a
        ld a,b
        cp $E0+5
        ld (hl),2
        jr c,.sz
        cp $E0+11
        ld (hl),1
        jr c,.sz
        ld (hl),0
.sz:    ld de,4
        add ix,de
        ld a,c
        inc a
        ld (.ball+1),a
        cp 64
        jp nz,.dot
        ld sp,(sp_save)
        ret

; the records, the nearest first (they lie on top)
records:
        REG $60,0
        SELREG $61
        ld c,DAT
        ld de,HEAD
.level: ld a,(de)
.ball:  cp 255
        jr z,.nl
        ld ixl,a
        add a,a
        add a,a
        ld l,a
        ld h,SPR >> 8
        outi                        ; x
        outi
        outi                        ; y
        outi
        ld a,ixl
        add a,SIZE & 255
        ld l,a
        ld h,SIZE >> 8
        outi                        ; shape
        ld a,1
        out (DAT),a                 ; shown
        xor a
        out (DAT),a
        out (DAT),a
        ld a,ixl
        ld l,a
        ld h,NEXT >> 8
        ld a,(hl)
        jr .ball
.nl:    inc e
        ld a,e
        cp (HEAD+16) & 255
        jr nz,.level
        ret

; HL = c (8.8, signed), B = page: page[v] = v x c / 256 (rounded), for v = -72 to 71 (no point lies further out)
mktab:  ex de,hl
        ld h,d
        ld l,e
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,de                   ; c x 9
        add hl,hl
        add hl,hl
        add hl,hl                   ; c x 72
        xor a
        sub l
        ld l,a
        sbc a,a
        sub h
        ld h,a
        ld a,l
        add a,128
        ld l,a
        ld a,h
        adc a,0
        ld h,a
        ld c,184
        ld ixl,18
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

; ---------------------------------------------------------------- data
cam:    ds 16
srec:   ds 16
row:    db 0
sp_save: dw 0
hasform: db 0
late:   db 0
capleft: db 0
black:  db 0,0,0
white:  db 255,255,255
yellow: db $F8,$C8,0
pink:   db $FF,$70,$B0
dshape: db 1
        db (BANK_ART*8192+5376) & 255, ((BANK_ART*8192+5376) >> 8) & 255, (BANK_ART*8192+5376) >> 16
        db 2, 0,0,6, 0,3,0, 0
text:   db "CPU spin and zoom, 64 sprites",0
empty:  db 0
code_end:
        ASSERT $ <= CB
        SAVEBIN "part.bin", $2000, code_end-$2000
