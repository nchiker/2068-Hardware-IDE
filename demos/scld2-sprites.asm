; scld2-sprites: the demo of the SCLD 2's sprites (mode 2: 256 x 192 dots, 256 colours). 64 sprites of 16 x 16 move over a picture; the caption (the two lower rows, where no sprite shows) names each step
; and the registers that do it. SPACE steps on: 1 placed in four bands ($60, $61, $64); 2 mirrored and upside down (flags); 3 in front and behind (the lower number is on top); 4 touching: a pair that
; touches turns white (question $83); 5 more than 16 on a line: the highest numbers are left out. Then the speed test: the frames that 100 rounds of "write 64 records and show them" take.
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs scld2-sprites

SLOT5   equ $15
MODE    equ $41
WBASE   equ $48
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53
RINDEX  equ $54
RDATA   equ $55
ADATA   equ $57
SSELECT equ $60
SDATA   equ $61
SSEE    equ $62
SCONTROL equ $64
BOXCMD  equ 4
LETTERCMD equ 10
TOUCHCMD equ $83
SHAPEBANK equ 48                ; video bank 48 = $60000: where the shapes are
FRAMES  equ $5C78
ROUNDS  equ 100

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: new video
        call findpart
        jp nz,absent
        ld bc,SCONTROL*256+0    ; sprites off while things are set up
        call setreg
        ld bc,MODE*256+2
        call setreg
        ld bc,WSEL*256+0
        call setreg
        ld bc,SSEE*256+0        ; see-through is colour 0
        call setreg
        call shapes
        call picture

; ---- 1: four bands of 16
        ld hl,cap1a
        ld de,cap1b
        call caption
        call bands
        ld hl,still
        call play
; ---- 2: mirrored and upside down
        ld hl,cap2a
        ld de,cap2b
        call caption
        call bands
        ld hl,turn
        call play
; ---- 3: in front and behind
        ld hl,cap3a
        ld de,cap3b
        call caption
        call pairs
        ld hl,still
        call play
; ---- 4: touching
        ld hl,cap4a
        ld de,cap4b
        call caption
        call meeting
        ld hl,touch
        call play
; ---- 5: more than 16 on a line
        ld hl,cap5a
        ld de,cap5b
        call caption
        call crowd
        ld hl,still
        call play

; ---- the speed test
        ld hl,cap6a
        ld de,cap6b
        call caption
        call bands
        ei
        halt
        ld hl,(FRAMES)
        ld (start),hl
        ld b,ROUNDS
.round: push bc
        call gowait
        call send
        call move
        pop bc
        djnz .round
        call gowait
        ld hl,(FRAMES)
        ld de,(start)
        or a
        sbc hl,de
        call count              ; -> numtext
        ld hl,cap7a
        ld de,$1600
        call text
        ld hl,numtext
        ld de,$161A
        call text
        ld hl,cap7b
        ld de,$1700
        call text
        call space

        ld bc,SCONTROL*256+0
        call setreg
        halt
        halt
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

; ---- one step: every frame the records are sent and shown, then moved; (HL) is what else happens; SPACE ends it
play:   ld (extra+1),hl
        call released
.frame: call gowait             ; the last records are live
        call send
        call move
extra:  call 0
        call pressed
        jr c,play.frame
still:  ret
; the go bit ($64 bit 1) clears when the records have been copied, at line 39
gowait: ld a,SCONTROL
        out (SELECT),a
.w:     in a,(DATA)
        and 2
        jr nz,.w
        ret
; all 512 record bytes, then "on" and "go"
send:   ld bc,SSELECT*256+0
        call setreg
        ld a,SDATA
        out (SELECT),a
        ld hl,records
        ld bc,DATA              ; B = 0: 256 bytes
        otir
        otir
        ld bc,SCONTROL*256+3
        jp setreg
; every visible record: x += its step (from the table speeds), turning at its two ends
move:   ld ix,records
        ld iy,speeds
        ld b,64
.n:     ld a,(iy+0)             ; step
        or a
        jr z,.next
        add a,(ix+0)
        ld (ix+0),a
        cp (iy+1)               ; the left end
        jr z,.back
        cp (iy+2)               ; the right end
        jr nz,.next
.back:  ld a,(iy+0)
        neg
        ld (iy+0),a
.next:  ld de,8
        add ix,de
        ld de,3
        add iy,de
        djnz .n
        ret
; step 2: flags walk through plain, mirrored, upside down, both, one step every 16 rounds
turn:   ld hl,tick
        inc (hl)
        ld a,(hl)
        and 15
        ret nz
        ld a,(hl)
        rrca
        rrca
        rrca
        rrca
        and 3
        ld c,a
        ld hl,records+5
        ld de,8
        ld b,64
.n:     ld a,c
        add a,a
        and 6                   ; bits 1 and 2: mirrored, upside down
        or 1                    ; visible
        ld (hl),a
        add hl,de
        djnz .n
        ret
; step 4: ask who touched; sprite n's shape is white (4) while its bit is set, else its own
touch:  ld bc,CMD*256+TOUCHCMD
        call setreg
        ld a,ADATA
        out (SELECT),a
        ld hl,answers
        ld b,8                  ; the first 8 bytes: sprites against sprites
.a:     in a,(DATA)
        ld (hl),a
        inc hl
        djnz .a
        ld hl,answers
        ld ix,records
        ld b,2                  ; 16 sprites are on the screen: two bytes
        ld c,0                  ; n
.byte:  ld d,(hl)
        inc hl
        ld e,8
.bit:   ld a,c
        and 1                   ; its own colour: 0 or 1
        rr d
        jr nc,.set
        ld a,4                  ; white
.set:   ld (ix+4),a
        push de
        ld de,8
        add ix,de
        pop de
        inc c
        dec e
        jr nz,.bit
        djnz .byte
        ret

; ---- the arrangements: records (x, y, shape, flags) and speeds (step, left, right)
wipe:   ld hl,records
        ld de,records+1
        ld bc,511
        ld (hl),0
        ldir
        ld hl,speeds
        ld de,speeds+1
        ld bc,191
        ld (hl),0
        ldir
        ld ix,records
        ld iy,speeds
        ret
; as add1, but the sprite never turns: x wraps at 256 (odd ends, which an even x never meets)
addw:   call add1
        ld (iy-2),1
        ld (iy-1),1
        ret
; A = x, C = y, D = shape; step E between 0 and 240
add1:   ld (ix+0),a
        ld (ix+2),c
        ld (ix+4),d
        ld (ix+5),1
        ld (iy+0),e
        ld (iy+1),0
        ld (iy+2),240
        push de
        ld de,8
        add ix,de
        ld de,3
        add iy,de
        pop de
        ret
; 64 sprites: band b (0-3) at y = 8 + 44 b, 16 sprites 16 dots apart or more, moving together
bands:  call wipe
        ld c,8
        ld d,0                  ; shape = band
.band:  ld b,16
        ld h,0                  ; x
.s:     call dir
        ld a,h
        call addw
        ld a,h
        add a,16
        ld h,a
        djnz .s
        inc d
        ld a,c
        add a,44
        ld c,a
        cp 180
        jr c,.band
        ret
; E = +2 for even bands, -2 for odd ones
dir:    ld e,2
        bit 0,d
        ret z
        ld e,-2
        ret
; 8 pairs: a red and a yellow ball crossing each other, the lower number on top
pairs:  call wipe
        ld b,8
        ld c,12
.p:     ld d,0
        ld e,2
        ld a,c
        add a,a                 ; each row crosses at its own place
        and $FE
        cp 120
        jr c,.ok
        sub 120
.ok:    ld h,a
        call add1
        ld d,1
        ld e,-2
        ld a,240
        sub h
        call add1
        ld a,c
        add a,20
        ld c,a
        djnz .p
        ret
; 8 pairs that meet and part
meeting:
        call wipe
        ld b,8
        ld c,12
        ld h,40
.p:     ld d,0
        ld e,2
        ld a,h
        call add1
        ld d,1
        ld e,-2
        ld a,240
        sub h
        call add1
        ld a,c
        add a,20
        ld c,a
        ld a,h
        add a,6
        ld h,a
        djnz .p
        ret
; 24 sprites on one row: 16 to 23 are left out. Two more rows move under it
crowd:  call wipe
        ld b,24
        ld h,8
        ld c,40
.s:     ld d,3
        ld e,0
        ld a,h
        call add1
        ld a,h
        add a,10
        ld h,a
        djnz .s
        ld b,8
        ld h,0
        ld c,100
.t:     ld d,2
        ld e,2
        ld a,h
        call add1
        ld a,h
        add a,28
        ld h,a
        djnz .t
        ret

; ---- shapes: five masks of 16 rows, one colour each, written to video memory through slot 5
shapes: ld bc,WBASE*256+SHAPEBANK
        call setreg
        ld bc,SLOT5*256+$E0
        call setreg
        ld hl,shapetab
        ld de,$A000
        ld b,5
.shape: push bc
        ld c,(hl)               ; the colour
        inc hl
        ld b,16
.row:   push bc
        ld a,(hl)
        inc hl
        call eight
        ld a,(hl)
        inc hl
        call eight
        pop bc
        djnz .row
        pop bc
        djnz .shape
        ld bc,SLOT5*256+$FF
        call setreg
        ld bc,WBASE*256+0
        jp setreg
eight:  ld b,8
.d:     add a,a
        jr c,.on
        ex af,af'
        xor a
        ld (de),a
        ex af,af'
        jr .n
.on:    ex af,af'
        ld a,c
        ld (de),a
        ex af,af'
.n:     inc de
        djnz .d
        ret

; ---- the picture behind: a dark blue ground and boxes
picture:
        ld hl,ground
        call box
        ld hl,stripes
        ld b,7
.n:     push bc
        push hl
        call box
        pop hl
        ld de,6
        add hl,de
        pop bc
        djnz .n
        ret
; a box: x, y, width, height (a byte each but width: two), colour
box:    push hl
        ld de,5
        add hl,de
        ld a,(hl)               ; the colour: window 0's ink (record byte 6)
        push af
        ld bc,RINDEX*256+6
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
        ld a,(hl)               ; x
        inc hl
        out (DATA),a
        xor a
        out (DATA),a
        ld a,(hl)               ; y
        inc hl
        out (DATA),a
        xor a
        out (DATA),a
        ld a,(hl)               ; width
        inc hl
        out (DATA),a
        ld a,(hl)
        inc hl
        out (DATA),a
        ld a,(hl)               ; height
        out (DATA),a
        xor a
        out (DATA),a
        ld bc,PINDEX*256+15
        call setreg
        ld bc,PDATA*256+0
        call setreg
        ld bc,CMD*256+BOXCMD
        jp setreg

; HL, DE: the two caption lines
caption:
        push de
        ld de,$1600
        call text
        pop hl
        ld de,$1700
        jp text
; HL as three digits into numtext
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
        ld b,8
        ld c,DATA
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

ground: db 0, 0 : dw 256 : db 176, 1
stripes:
        db 16, 30 : dw 40 : db 120, $49
        db 76, 60 : dw 24 : db 100, $6D
        db 120, 20 : dw 56 : db 50, $25
        db 120, 100 : dw 56 : db 60, $92
        db 196, 44 : dw 32 : db 90, $49
        db 0, 160 : dw 256 : db 16, $68
        db 208, 8 : dw 24 : db 24, $FC
; colour, then 16 rows, the left 8 dots first
        macro row bits
        db high bits, low bits
        endm
shapetab:
        db $E0                  ; 0: a red ball
        row %0000001111000000 : row %0000111111110000 : row %0001111111111000 : row %0011001111111100
        row %0110001111111110 : row %0110011111111110 : row %1111111111111111 : row %1111111111111111
        row %1111111111111111 : row %1111111111111111 : row %0111111111111110 : row %0111111111111110
        row %0011111111111100 : row %0001111111111000 : row %0000111111110000 : row %0000001111000000
        db $FC                  ; 1: a yellow ball
        row %0000001111000000 : row %0000111111110000 : row %0001111111111000 : row %0011001111111100
        row %0110001111111110 : row %0110011111111110 : row %1111111111111111 : row %1111111111111111
        row %1111111111111111 : row %1111111111111111 : row %0111111111111110 : row %0111111111111110
        row %0011111111111100 : row %0001111111111000 : row %0000111111110000 : row %0000001111000000
        db $1C                  ; 2: a green flag, so that mirrored and upside down show
        row %1100000000000000 : row %1111110000000000 : row %1111111111000000 : row %1111111111111100
        row %1111111111111111 : row %1111111111111000 : row %1111111110000000 : row %1111100000000000
        row %1100000000000000 : row %1100000000000000 : row %1100000000000000 : row %1100000000000000
        row %1100000000000000 : row %1100000000000000 : row %1111000000000000 : row %1111110000000000
        db $1F                  ; 3: a cyan corner
        row %1111111111111111 : row %1111111111111110 : row %1111111111111100 : row %1111111111111000
        row %1111111111110000 : row %1111111111100000 : row %1111111111000000 : row %1111111110000000
        row %1111111100000000 : row %1111111000000000 : row %1111110000000000 : row %1111100000000000
        row %1111000000000000 : row %1110000000000000 : row %1100000000000000 : row %1000000000000000
        db $FF                  ; 4: a white ball: touching
        row %0000001111000000 : row %0000111111110000 : row %0001111111111000 : row %0011111111111100
        row %0111111111111110 : row %0111111111111110 : row %1111111111111111 : row %1111111111111111
        row %1111111111111111 : row %1111111111111111 : row %0111111111111110 : row %0111111111111110
        row %0011111111111100 : row %0001111111111000 : row %0000111111110000 : row %0000001111000000

tick:   db 0
start:  dw 0
answers: ds 8
numtext: db "000",0
cap1a:  db "64 SPRITES PLACED, IN 4 BANDS   ",0
cap1b:  db "$60 $61 write, $64 shows. SPACE ",0
cap2a:  db "MIRRORED AND UPSIDE DOWN        ",0
cap2b:  db "Two flag bits, no redraw. SPACE ",0
cap3a:  db "IN FRONT AND BEHIND             ",0
cap3b:  db "The lower number is on top.SPACE",0
cap4a:  db "TOUCHING TURNS A PAIR WHITE     ",0
cap4b:  db "The chip tells: $83.      SPACE ",0
cap5a:  db "24 ON A LINE: ONLY 16 SHOW      ",0
cap5b:  db "The highest numbers drop. SPACE ",0
cap6a:  db "SPEED TEST                      ",0
cap6b:  db "100 x 64 records, written, shown",0
cap7a:  db "FRAMES FOR 100 ROUNDS:          ",0
cap7b:  db "100 = one a frame.        SPACE ",0
donemsg: db "SCLD 2 DEMO DONE",0
nomsg:   db "NO SCLD 2 FITTED",0
records: ds 512
speeds:  ds 192

        include "hw.inc"
        SAVEBIN "scld2-sprites.bin", main, $-main
