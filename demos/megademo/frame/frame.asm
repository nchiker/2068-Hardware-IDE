; 2068 Leap: the framework. It sits in added memory bank 8, shown in slot 0 ($0000-$1FFF), interrupts off.
; It runs the parts in turn, plays the music by the video frame counter, and reads the keys:
; Q or Esc (CAPS SHIFT + SPACE) leaves; any other key goes to the next part.

        DEVICE NOSLOT64K
        include "frame.inc"
        include "layout.inc"

LOADER_EXIT equ $8003

        org $0000
        jp start                    ; $00
        jp tick                     ; $03
        jp mslice                   ; $06
        jp flip                     ; $09
        jp waitline                 ; $0C
        jp dmago                    ; $0F
        jp map                      ; $12
        jp fade                     ; $15
        jp caption                  ; $18
        jp spritesoff               ; $1B
        jp setmode                  ; $1E
        jp clearpics                ; $21
        jp waitframe                ; $24
        jp ring                     ; $27
        jp palette                  ; $2A
        jp blank                    ; $2D
        jp clearhid                 ; $30

; ---------------------------------------------------------------- the show
; A = the first part
start:  di
        ld sp,FW_STACKTOP
        ld (curpart),a
        xor a
        ld hl,F_NOW
        ld de,F_NOW+1
        ld bc,$FF
        ld (hl),a
        ldir
        ld hl,RESULT
        ld de,RESULT+1
        ld bc,$FF
        ld (hl),a
        ldir
        dec a
        ld (RESULT+2),a             ; the ring's margin: the fewest seen
        ld hl,F_SLOTS
        ld b,8
        ld a,$FF
.sl:    ld (hl),a
        inc hl
        djnz .sl
        xor a
        ld (F_SLOTS+0),a
        ld a,B_FRAME
        ld (F_SLOTS+0),a
        REG $08,3                   ; 8x
        REG $45,0
        REG $4A,0
        xor a
        out ($FE),a
        call quiet
        ld a,1
        ld (keyheld),a              ; the ENTER of LOAD must be let go first
        ld a,(curpart)
        call seek
.part:  call preset
        ld a,(curpart)
        call partentry              ; IX -> db code bank, variant : dw first frame
        ld a,(ix+1)
        ld (F_VARIANT),a
        ld a,(curpart)
        ld (F_PART),a
        ld l,a
        ld h,0
        add hl,hl
        ld de,skiptab
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld l,(ix+2)
        ld h,(ix+3)
        or a
        sbc hl,de                   ; a part that starts part-way through counts from before its time
        ld (F_BEGIN),hl
        ld l,(ix+6)                 ; the next entry's first frame is this one's end
        ld h,(ix+7)
        ld (F_END),hl
        ld e,(ix+0)
        ld a,e
        ld (F_SLOTS+1),a
        REG $11,e
        xor a
        ld (F_EVENT),a
        call $2000                  ; init
        call tick
.run:   ld a,(F_EVENT)
        or a
        jr nz,.stop
        ld hl,(F_NOW)
        ld de,(F_END)
        sbc hl,de
        jr nc,.stop
        call $2003                  ; frame
        call tick
        jr .run
.stop:  ld a,(F_EVENT)
        bit 1,a
        jr nz,quit
        call $2006                  ; leave
        call tick
        ld a,(F_EVENT)
        bit 1,a
        jr nz,quit
        ld a,(curpart)
        inc a
        cp NPARTS
        jr c,.nowrap
        xor a
.nowrap:
        ld (curpart),a
        ld b,a
        ld a,(F_EVENT)
        bit 0,a
        ld a,b
        jr nz,.jump                 ; a key: the music goes to the next part's start
        or a
        jp nz,.part                 ; in step already
        ld hl,RESULT+$FF            ; rounds of the show
        inc (hl)
        xor a
.jump:  call seek
        jp .part

; leave the demo: everything quiet, then the loader's exit (stock RAM at $8000 once slot 4 is stock again)
quit:   call quiet
        call spritesoff
        xor a
        call setmode
        ld a,$FF
        ld e,a
        ld b,6                      ; slots 2-7 back to stock
        ld a,2
.s:     call map
        inc a
        djnz .s
        jp LOADER_EXIT

; A -> IX = parttab + 4 A
partentry:
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        ld de,parttab
        add hl,de
        push hl
        pop ix
        ret

; what every part starts from: no sprites, no view offset, picture 0, slots 2-7 stock
preset: call spritesoff
        REG $68,0
        REG $69,0
        REG $6A,0
        REG $6B,0
        REG $62,0
        REG $63,0
        REG $53,0
        REG $46,0
        call hidden
        xor a
        out ($FE),a
        ld e,$FF
        ld b,6
        ld a,2
.s:     call map
        inc a
        djnz .s
        ret

; ---------------------------------------------------------------- the slots
; A = slot, E = bank
map:    push hl
        push de
        push af
        add a,F_SLOTS & 255
        ld l,a
        ld h,F_SLOTS >> 8
        ld (hl),e
        pop af
        push af
        add a,$10
        out (SEL),a
        ld a,e
        out (DAT),a
        pop af
        pop de
        pop hl
        ret

; ---------------------------------------------------------------- the clock, the music, the keys
; The music is a stream in banks B_MUSIC up: for each frame a count, then that many (register, value) pairs.
; Registers 0-13 are the first AY, $80-$8D the second.
tick:   push hl
        push de
        push bc
.more:  call mstep
        jr nz,.more
        pop bc
        pop de
        pop hl
        ret

mslice: push hl
        push de
        push bc
        call mstep
        pop bc
        pop de
        pop hl
        ret

; One piece of work. NZ: there may be more to do now.
mstep:  ld a,(mleft)
        or a
        jr nz,.pair
        SELREG $65
        in a,(DAT)
        ld hl,mlast
        cp (hl)
        jr z,.pend
        ld b,a
        sub (hl)                    ; frames since the last look
        ld (hl),b
        ld hl,mpend
        add a,(hl)
        ld (hl),a
        call keys
        ld a,1                      ; that is enough for one piece
        or a
        ret
.pend:  ld a,(mpend)
        or a
        ret z
        dec a
        ld (mpend),a
        ld hl,(F_NOW)
        inc hl
        ld (F_NOW),hl
        call mopen
        call mbyte
        ld (mleft),a
        jr mclose_nz
.pair:  dec a
        ld (mleft),a
        call mopen
        call mbyte
        ld c,a
        call mbyte
        ld b,a
        call mclose
        ld a,c
        bit 7,a
        jr nz,.second
        out ($F5),a
        ld a,b
        out ($F6),a
        jr .done
.second:
        out (SEL),a
        ld a,b
        out (DAT),a
.done:  or 1                        ; NZ
        ld a,1
        or a
        ret

; the stream's bank over slot 2
mopen:  ld a,$12
        out (SEL),a
        ld a,(mbank)
        out (DAT),a
        ret
mclose_nz:
        call mclose
        ld a,1
        or a
        ret
mclose: ld a,$12
        out (SEL),a
        ld a,(F_SLOTS+2)
        out (DAT),a
        ret
; the next byte of the stream (mopen before it)
mbyte:  ld hl,(mptr)
        ld a,(hl)
        inc hl
        bit 5,h                     ; $4000-$5FFF: bit 5 of H set means $6000
        jr z,.in
        ld h,$40
        push af
        ld a,(mbank)
        inc a
        ld (mbank),a
        call mopen
        pop af
.in:    ld (mptr),hl
        ret

; the music to the start of part A; the clock with it
seek:   push af
        call quiet
        pop af
        push af
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        ld de,seektab
        add hl,de
        ld a,(hl)
        ld (mbank),a
        inc hl
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld (mptr),de
        pop af
        call partentry
        ld l,(ix+2)
        ld h,(ix+3)
        ld (F_NOW),hl
        SELREG $65
        in a,(DAT)
        ld (mlast),a
        xor a
        ld (mleft),a
        ld (mpend),a
        ret

; both AY chips silent, mixers closed
quiet:  ld bc,$0B00                 ; registers 0-10
.r:     ld a,c
        out ($F5),a
        cp 7
        ld a,0
        jr nz,.v1
        ld a,$3F
.v1:    out ($F6),a
        ld a,c
        or $80
        out (SEL),a
        ld a,c
        cp 7
        ld a,0
        jr nz,.v2
        ld a,$3F
.v2:    out (DAT),a
        inc c
        djnz .r
        ret

; once a frame: Q or CAPS SHIFT + SPACE leaves; another key, when let go, goes on
keys:   ld a,$FB
        in a,($FE)
        and 1
        jr z,.quit                  ; Q
        ld a,$FE
        in a,($FE)
        rrca
        jr c,.nocaps
        ld a,$7F
        in a,($FE)
        rrca
        jr nc,.quit                 ; CAPS SHIFT + SPACE
.nocaps:
        xor a
        in a,($FE)                  ; all rows
        and $1F
        cp $1F
        jr z,.up
        ld a,(keyheld)
        or a
        ret nz
        ld a,2
        ld (keyheld),a              ; a new press
        ret
.up:    ld a,(keyheld)
        cp 2
        ld a,0
        ld (keyheld),a
        ret nz
        ld hl,F_EVENT
        set 0,(hl)
        ret
.quit:  ld hl,F_EVENT
        set 1,(hl)
        ret

; ---------------------------------------------------------------- frames, lines, flips
waitframe:
        push hl
        SELREG $65
        in a,(DAT)
        ld l,a
.w:     call tick
        SELREG $65
        in a,(DAT)
        cp l
        jr z,.w
        call tick
        pop hl
        ret

; HL = line (0-261). Reading $66 holds $67.
waitline:
        push de
.w:     SELREG $66
        in a,(DAT)
        ld e,a
        SELREG $67
        in a,(DAT)
        and 1
        cp h
        jr nz,.w
        ld a,e
        cp l
        jr nz,.w
        pop de
        ret

; show the drawn picture; draw on the other from now. Returns after the switch (line 39).
flip:   ld a,(F_DRAWN)
        ld c,a
        REG $46,c
.w:     SELREG $52
        in a,(DAT)
        and $20                     ; flip pending
        jr nz,.w
        ld a,c
        xor 1
        ld (F_DRAWN),a
        ld c,a
        REG $47,c
        ld a,c
        or a
        jr z,.v
        ld a,24                     ; picture 1 starts at video bank 24
.v:     ld (F_VBASE),a
        ld c,a
        REG $48,c
        ret

; A = mode
setmode:
        ld c,a
        ld (F_MODE),a
        SELREG $52
.b:     in a,(DAT)
        rla
        jr c,.b
        REG $41,c
        ld b,0                      ; the record clear: 3,072 clocks
.d:     djnz .d
        xor a                       ; the shown picture still holds what was in memory: colour 0 over it
        ld (cfill+1),a
        call clear0
        jp hidden

; draw on picture 1, the one not shown (after a mode write or at a part's start)
hidden: ld a,1
        ld (F_DRAWN),a
        ld a,24
        ld (F_VBASE),a
        REG $47,1
        REG $48,24
        ret

; ---------------------------------------------------------------- DMA
; HL = 12 bytes
dmago:  ld a,$F2
        out (SEL),a
        xor a
        out (DAT),a
        ld a,$F3
        out (SEL),a
        ld bc,$0C00+DAT
        otir
.go:    ld a,$F1
        out (SEL),a
        ld a,1
        out (DAT),a
        in a,(DAT)
        ld b,a
        call tick
        ld a,b
        rrca
        jr c,.go
        rrca
        ret

; A = colour byte. Both pictures of F_MODE.
clearpics:
        ld (cfill+1),a
        call clear0
        ret z
        ld a,3
        ld (cfill+7),a              ; picture 1 at $30000
        ld hl,cfill
        jp dmago
; A = colour byte: the drawn (hidden) picture of F_MODE only
clearhid:
        ld (cfill+1),a
        ld a,(F_DRAWN)
        or a
        jr z,clear0
        ld a,3                      ; picture 1 at $30000
        jr clearat
; picture 0 filled with cfill's byte. Z (nothing done) in mode 0
clear0: xor a
; A = the high byte of the picture's address
clearat:
        ld (cfill+7),a
        ld a,(F_MODE)
        or a
        ret z
        ld l,a
        ld h,0
        ld de,piclen-2
        add hl,hl
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)                   ; length / 256
        ld (cfill+9),de
        ld hl,cfill
        call dmago
        or 1                        ; NZ
        ret
piclen: dw 96,192,192,384,384,768   ; modes 1-6, in 256s
cfill:  db 4,0,0,0, 2,0,0,0, 0,0,0, 0

; ---------------------------------------------------------------- sprites
spritesoff:
        REG $64,0
        REG $60,0
        SELREG $61
        ld bc,$0000+DAT             ; 512 zeroes, 256 a turn
        ld d,2
        xor a
.z:     out (DAT),a
        djnz .z
        dec d
        jr nz,.z
        REG $64,2                   ; blank records made live, sprites hidden
        ret

; ---------------------------------------------------------------- palette
; HL = colours, E = first entry, BC = entries (1-256)
palette:
        REG $42,e
        SELREG $43
        ld a,(F_VARIANT)
        or a
        jr nz,.turn
.p:     ld e,3
.c:     ld a,(hl)
        out (DAT),a
        inc hl
        dec e
        jr nz,.c
        dec bc
        ld a,b
        or c
        jr nz,.p
        ret
.turn:  ld a,(hl)                   ; listed again: new colours, (blue, red, green)
        inc hl
        ld d,(hl)
        inc hl
        ld e,(hl)
        inc hl
        push af
        ld a,e
        out (DAT),a
        pop af
        out (DAT),a
        ld a,d
        out (DAT),a
        dec bc
        ld a,b
        or c
        jr nz,.turn
        ret

fade:   REG $42,0
        SELREG $43
        ld hl,PALBUF
        ld bc,768
.r:     in a,(DAT)
        ld (hl),a
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.r
        ld d,8
.step:  ld hl,PALBUF
        ld bc,768
.h:     srl (hl)
        inc hl
        dec bc
        ld a,b
        or c
        jr nz,.h
        call waitframe
        call waitframe
        ld hl,PALBUF
        ld e,0
        ld bc,256
        push de
        call palette
        pop de
        dec d
        jr nz,.step
        ret

; HL = 3 bytes (red, green, blue): all 256 palette entries that colour, at once (about 12 lines). The screen is then
; one plain colour whatever is in the pictures, the sprites and the border.
blank:  REG $42,0
        SELREG $43
        ld d,(hl)
        inc hl
        ld e,(hl)
        inc hl
        ld h,(hl)
        ld c,DAT
        ld b,0                      ; 256 turns
.b:     out (c),d                   ; (the port's high byte is not looked at)
        out (c),e
        out (c),h
        djnz .b
        ret

; ---------------------------------------------------------------- the ring palette
; One frame of palette-by-line. Entries 0-15 stay; entries 16-255 are a ring of 12 sets of 20. Line y shows only
; set y mod 12 (and 0-15). At frame line 38 + y this writes the 20 colours of line y, two lines before it shows:
; the set was last shown 10 lines earlier. HL = 192 x 60 bytes, mapped. Returns at the end of line 229.
; RESULT+0 (2): lines that ran over. RESULT+2: the fewest wait loops left on a line (the margin).
ring:   push hl
        ld hl,38
        call waitline
        pop hl
        ld de,$10C0                 ; D = first entry of the set, E = 192 lines
        ld ixl,38                   ; the line being written in
        jr .first
.line:  ld a,$66
        out (SEL),a
        ld c,ixl
        ld b,0                      ; waits
.wait:  inc b
        in a,(DAT)
        cp c
        jr nz,.wait
        ld a,(RESULT+2)
        cp b
        jr c,.first
        ld a,b
        ld (RESULT+2),a
.first: ld a,$42
        out (SEL),a
        ld a,d
        out (DAT),a
        ld a,$43
        out (SEL),a
        ld c,DAT
        DUP 60
        outi
        EDUP
        ld a,$66                    ; still in the same line?
        out (SEL),a
        in a,(DAT)
        cp ixl
        jr z,.ok
        push hl
        ld hl,(RESULT+0)
        inc hl
        ld (RESULT+0),hl
        pop hl
.ok:    ld a,d
        add a,20
        jr nz,.set
        ld a,16
.set:   ld d,a
        inc ixl
        dec e
        jp nz,.line
        ld a,$66                    ; let line 229 end
        out (SEL),a
.end:   in a,(DAT)
        cp 230
        jr c,.end
        ret

        include "caption.inc"
        include "show.inc"          ; NPARTS, parttab, seektab (generated)

; ---------------------------------------------------------------- variables
curpart: db 0
mbank:  db 0
mptr:   dw 0
mlast:  db 0
mpend:  db 0
mleft:  db 0
keyheld: db 0
framework_end:
        ASSERT $ <= PALBUF
        SAVEBIN "frame.bin", 0, framework_end
