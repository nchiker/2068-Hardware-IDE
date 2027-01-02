; One line of text in the bottom 16 lines of the picture (they do not scroll): our own 8 x 16 letters from bank
; B_FONT. Centred. At most 32 letters in modes 1-2, 64 in modes 3-6.
; HL = text ended by 0, A = pictures (1 the shown one, 2 the other, 3 both), E = ink, D = paper.
; Uses slots 6 and 7 for the moment; both and $48 are put back.
caption:
        ld b,a
        ld a,(F_VARIANT)            ; a part listed again (MEGAMIX) says nothing
        or a
        ret nz
        ld a,b
        ld (cap_which),a
        ld (cap_text),hl
        ld a,e
        ld (cap_ink),a
        ld a,d
        ld (cap_paper),a
        ld a,(F_SLOTS+6)
        ld (cap_old6),a
        ld a,(F_SLOTS+7)
        ld (cap_old7),a
        SLOT 6,$E0
        SLOT 7,B_FONT
        ; the byte pairs of 16-colour modes: two dots a byte
        ld a,(cap_paper)
        and 15
        ld e,a
        rlca : rlca : rlca : rlca
        ld d,a
        ld a,(cap_ink)
        and 15
        ld c,a
        rlca : rlca : rlca : rlca
        ld b,a
        ld a,d : or e : ld (cap_pairs+0),a
        ld a,d : or c : ld (cap_pairs+1),a
        ld a,b : or e : ld (cap_pairs+2),a
        ld a,b : or c : ld (cap_pairs+3),a
        ; length
        ld hl,(cap_text)
        ld b,0
.len:   ld a,(hl)
        or a
        jr z,.lend
        inc hl
        inc b
        jr .len
.lend:  ld a,(F_MODE)               ; a line too long is cut: 32 letters in modes 1-2, 64 above
        cp 3
        ld a,32
        jr c,.most
        ld a,64
.most:  cp b
        jr nc,.fits
        ld b,a
.fits:  ld a,b
        ld (cap_len),a
        ld a,(cap_which)
        bit 0,a
        jr z,.other
        ld a,(F_DRAWN)
        xor 1                       ; the shown picture
        call cap_one
.other: ld a,(cap_which)
        bit 1,a
        jr z,.done
        ld a,(F_DRAWN)
        call cap_one
.done:  ld a,(F_VBASE)
        ld c,a
        REG $48,c
        ld a,(cap_old6)
        SLOT 6,a
        ld a,(cap_old7)
        ld e,a
        ld a,7
        jp map

; A = picture number
cap_one:
        or a
        jr z,.p
        ld a,24
.p:     ld c,a
        ld a,(cap_len)              ; letters still to draw on this picture
        ld (cap_left),a
        ld a,(F_MODE)
        add a,a
        add a,a
        ld l,a
        ld h,0
        ld de,capmodes-4
        add hl,de
        ld a,(hl)                   ; bank within the picture
        add a,c
        ld c,a
        REG $48,c
        inc hl
        ld e,(hl)                   ; address of the first caption line in slot 6 (high byte)
        inc hl
        ld a,(hl)                   ; bytes a line / 64: 2, 4, 8
        ld (cap_stride),a
        inc hl
        ld a,(hl)                   ; 0: 256 colours, 1: 16 colours
        ld (cap_narrow),a
        ld d,e
        ld e,0
        ld (cap_base),de
        ; the whole strip in paper first, by DMA (by the processor it took a fifth of a frame): 16 lines of stride x 64
        ; bytes at video bank C, offset D x 256
        ld a,(cap_narrow)
        or a
        ld a,(cap_paper)
        jr z,.fill
        ld a,(cap_pairs)
.fill:  ld (capdma+1),a
        ld a,c
        rrca
        rrca
        rrca
        ld e,a
        and $E0
        ld b,a
        ld a,d
        and $1F
        or b
        ld (capdma+6),a
        ld a,e
        and $1F
        ld (capdma+7),a
        ld a,(cap_stride)
        add a,a
        add a,a
        ld (capdma+9),a
        ld hl,capdma
        call dmago
        ; first dot: (32 - length) x 4, doubled in a 512 picture: in bytes
        ld a,(cap_len)
        ld b,a
        ld a,(F_MODE)
        cp 3
        ld a,32
        jr c,.w
        ld a,64
.w:     sub b
        ret c
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl                   ; x of the first letter in dots = (chars - length) x 4
        ld a,(cap_narrow)
        or a
        jr z,.x
        srl h
        rr l
.x:     ld de,(cap_base)
        add hl,de
        ld (cap_at),hl
        ld hl,(cap_text)
.char:  ld a,(cap_left)             ; only as many as fit: never past the cut
        or a
        ret z
        dec a
        ld (cap_left),a
        ld a,(hl)
        or a
        ret z
        inc hl
        push hl
        sub 32
        jr c,.blank
        cp 96
        jr c,.have
.blank: xor a
.have:  ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,$E000
        add hl,de                   ; the shape
        ld de,(cap_at)
        ld b,16
.row:   ld c,(hl)
        inc hl
        push hl
        push de
        push bc
        ld a,(cap_narrow)
        or a
        jr nz,.n
        ld b,8                      ; 256 colours: a byte a dot
.bit:   rlc c
        ld a,(cap_ink)
        jr c,.i
        ld a,(cap_paper)
.i:     ld (de),a
        inc de
        djnz .bit
        jr .nrow
.n:     ld b,4                      ; 16 colours: two dots a byte
.two:   rlc c
        rla
        rlc c
        rla
        and 3
        push hl
        ld hl,cap_pairs
        add a,l
        ld l,a
        jr nc,.nc
        inc h
.nc:    ld a,(hl)
        pop hl
        ld (de),a
        inc de
        djnz .two
.nrow:  pop bc
        pop hl                      ; the line's start
        ld a,(cap_stride)           ; down a line: stride = A x 64
        push hl
        ld l,a
        ld h,0
        add hl,hl : add hl,hl : add hl,hl : add hl,hl : add hl,hl : add hl,hl
        ex de,hl
        pop hl
        add hl,de
        ex de,hl
        pop hl
        djnz .row
        ld hl,(cap_at)
        ld de,8
        ld a,(cap_narrow)
        or a
        jr z,.adv
        ld de,4
.adv:   add hl,de
        ld (cap_at),hl
        pop hl
        jp .char

; mode: bank of line H-16 in the picture, high byte of its address in slot 6, bytes a line / 64, 16 colours
capmodes:
        db 2,$D8,2,1                ; 1: 176 x 128 = $5800
        db 5,$D0,4,0                ; 2: 176 x 256 = $B000
        db 5,$D0,4,1                ; 3
        db 11,$C0,8,0               ; 4: 176 x 512 = $16000
        db 11,$D0,4,1               ; 5: 368 x 256 = $17000
        db 23,$C0,8,0               ; 6: 368 x 512 = $2E000

capdma: db 4,0,0,0, 2,0,0,0, 0,0,0, 0
cap_which: db 0
cap_text: dw 0
cap_ink: db 0
cap_paper: db 0
cap_len: db 0
cap_left: db 0
cap_stride: db 0
cap_narrow: db 0
cap_base: dw 0
cap_at: dw 0
cap_old6: db 0
cap_old7: db 0
cap_pairs: db 0,0,0,0
