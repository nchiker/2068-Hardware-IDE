; Ours (F7 part 3), MIT. A bench-only boot image for the unit fpga-rom-map (F7_BRIEF.md part 3, test 1). Not a product: it stands in for the boot program.
; In boot mode (the boot ROM): marker reads across the blocks and the mirror of $2000 at $3000, a read of every claimed boot port, then a known pattern through $CD/$CF into bank 2
; (pages 0-2 and page 8), the ROM map 3, banks 1, the name "MAPTEST ", BC DE HL IX IY and the alternates zeroed, and the hand-over. The machine restarts at 0 reading page 0 of bank 2:
; the program P0 (assembled as if at 0 with DISP, stored in the pattern) tries every write it can in RUN and stores what it read.
; Results go to display RAM: $6000-$6005 the marker reads, $6010-$6014 the claimed ports, $6100-$6107 the ports $C1-$CF read in RUN.
        org 0
START:  di
        ld sp,$7F00
        ld a,($0FFF) : ld ($6000),a
        ld a,($1000) : ld ($6001),a
        ld a,($17FF) : ld ($6002),a
        ld a,($1800) : ld ($6003),a      ; block 3
        ld a,($2000) : ld ($6004),a      ; block 4
        ld a,($3FFF) : ld ($6005),a      ; = $2FFF (the mirror), block 5
        in a,($C1) : ld ($6010),a
        in a,($C3) : ld ($6011),a
        in a,($C5) : ld ($6012),a
        in a,($C7) : ld ($6013),a
        in a,($C9) : ld ($6014),a
        in a,($CB) : ld ($6015),a        ; the loaded tape's or cartridge's name, none yet: a space
        ; the pattern: P0 at 0, SEG1 at $2000, SEG2 at $4000, SEG3 at $10000
        ld a,0 : ld b,0 : ld c,0 : call SETA
        ld hl,P0IMG : ld bc,P0LEN : call COPY
        ld a,0 : ld b,$20 : ld c,0 : call SETA
        ld hl,SEG1 : ld bc,256 : call COPY
        ld a,0 : ld b,$40 : ld c,0 : call SETA
        ld hl,SEG2 : ld bc,256 : call COPY
        ld a,1 : ld b,0 : ld c,0 : call SETA
        ld hl,SEG3 : ld bc,256 : call COPY
        ld a,3 : out ($C7),a
        ld a,1 : out ($C9),a
        ld hl,NAME : ld b,8
.nm:    ld a,(hl) : out ($CB),a : inc hl : djnz .nm
        exx : ld bc,0 : ld de,0 : ld hl,0 : exx
        ld bc,0 : ld de,0 : ld hl,0 : ld ix,0 : ld iy,0
        ld a,$A5 : out ($C5),a
        jr $                              ; the reset comes
SETA:   out ($CD),a                       ; A = bits 20:16, B = bits 15:8, C = bits 7:0
        ld a,b : out ($CD),a
        ld a,c : out ($CD),a
        ret
COPY:   ld a,(hl) : out ($CF),a
        inc hl : dec bc
        ld a,b : or c : jr nz,COPY
        ret
NAME:   db "MAPTEST "
; ---- the program of page 0 (runs after the hand-over, from bank 2)
P0IMG:  disp 0
P0:     xor a                             ; not $F3: the boot image's first byte is DI
        ld sp,$7F00
        ld a,$5A
        out ($CD),a : out ($CD),a : out ($CD),a      ; the three address writes, then a data write at 0
        out ($CF),a
        ld a,0 : out ($C7),a              ; the map
        ld a,9 : out ($C9),a              ; banks
        ld a,'X' : out ($CB),a            ; name
        ld a,3 : out ($C3),a              ; SPI control
        ld a,$A5 : out ($C1),a            ; SPI data
        out ($C5),a                       ; the hand-over command again
        ld a,$C0 : out ($C5),a            ; clear the image counter
        ld a,$5A
        ld ($0000),a                      ; HOME is ROM
        ld ($2000),a
        ld ($3FFF),a
        ld a,$80 : out ($FF),a            ; EXROM select
        out ($F4),a                       ; chunk 7 ($E000-$FFFF) shows the EXROM (this program sits in chunk 0)
        ld a,$5A
        ld ($E000),a                      ; EXROM is ROM too
        ld ($FFFF),a
        ld a,0 : out ($F4),a : out ($FF),a
        in a,($C1) : ld ($6100),a
        in a,($C3) : ld ($6101),a
        in a,($C5) : ld ($6102),a
        in a,($C7) : ld ($6103),a
        in a,($C9) : ld ($6104),a
        in a,($CB) : ld ($6105),a
        in a,($CD) : ld ($6106),a
        in a,($CF) : ld ($6107),a
        di
        halt
P0END:
        ent
P0LEN   equ P0END-P0
; the data segments of the pattern
SEG1:
N       = 0
        dup 256
        db (N*3+1)&255
N       = N+1
        edup
SEG2:
N       = 0
        dup 256
        db N^$5A
N       = N+1
        edup
SEG3:
N       = 0
        dup 256
        db 255-N
N       = N+1
        edup
END:
        ; the markers: $0FFF, $1000, $17FF
        ds $0FFF-$
        db $A1
        db $B2
        ds $17FF-$
        db $C3
