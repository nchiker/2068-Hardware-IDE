; Ours (cartridges, F-223), MIT. The test cartridge: a machine-code AROS (TM 5.1.2, 6.2) that shows what each kind of cartridge page does, then times a loop over its own ROM against one over RAM.
; Built by tools/make-test-cart.mjs into demos/cart-test.dck. Pages: DOCK chunk 4 ROM (this program), chunk 5 RAM with data, chunk 6 empty RAM, chunk 7 none; EXROM bank chunk 6 ROM.
; It draws with its own letters and calls no ROM routine; the ROM's interrupt counts FRAMES (chunks 0-3 stay in the home bank). The bank switching runs from RAM at $6855.
FRAMES  equ $5C78
RESV    equ $6855             ; the 256 bytes reserved for machine code (21 + 256 asked for, TM 6.2)
VALS    equ RESV+$80          ; what the switching routine read
BASIC   equ $0E2F             ; the Home ROM's BASIC loop (TM: LED18, where initialization goes for a cartridge that does not start by itself)
CHUNKS  equ $70               ; chunks 4-6 from the DOCK
OKCOL   equ $20+$40           ; bright black on green
NOCOL   equ $10+$40+7         ; bright white on red
FRAMESN equ 60                ; how long each loop is timed

        org $8000
        db 2, 2               ; machine code, AROS
        dw START
        db $8F                ; chunks 4, 5 and 6 are the cartridge's (0 = in use)
        db 1                  ; starts by itself
        dw $0115              ; bytes reserved

START:  di
        ld a,1
        out ($FE),a
        xor a
        out ($FF),a
        ld hl,$4000           ; the screen: dots off, white on blue
        ld de,$4001
        ld bc,$17FF
        ld (hl),0
        ldir
        ld hl,$5800
        ld de,$5801
        ld bc,$02FF
        ld (hl),$0F
        ldir
        ld hl,$5800           ; the title band: black on yellow
        ld de,$5801
        ld bc,31
        ld (hl),$70
        ldir
        ld hl,T_TITLE
        ld bc,$0001           ; row 0, column 1
        call PRINT
        ld hl,T_SUB
        ld bc,$0201
        call PRINT

        ld hl,SWITCH          ; the switching routine to RAM
        ld de,RESV
        ld bc,SWEND-SWITCH
        ldir

        ; 1: a ROM page is read
        ld hl,T1
        ld bc,$0401
        call PRINT
        ld a,(MARK)
        cp $5A
        ld c,4
        call SHOW
        ; 2: a write to it does nothing
        ld hl,T2
        ld bc,$0501
        call PRINT
        ld a,$A5
        ld (MARK),a
        ld a,(MARK)
        cp $5A
        ld c,5
        call SHOW
        ; 3: a RAM page with data: its bytes are there and it takes writes
        ld hl,T3
        ld bc,$0601
        call PRINT
        ld a,($A000)
        cp $C3
        jr nz,.n3
        ld a,$3C
        ld ($A100),a
        ld a,($A100)
        cp $3C
.n3:    ld c,6
        call SHOW
        ; 4: an empty RAM page takes writes
        ld hl,T4
        ld bc,$0701
        call PRINT
        ld a,$96
        ld ($C000),a
        ld ($DFFF),a
        ld a,($C000)
        cp $96
        jr nz,.n4
        ld a,($DFFF)
        cp $96
.n4:    ld c,7
        call SHOW
        ; 5-7: through the switching routine
        call RESV
        ld hl,T5
        ld bc,$0801
        call PRINT
        ld a,(VALS)           ; DOCK chunk 7, none: $FF
        cp $FF
        ld c,8
        call SHOW
        ld hl,T6
        ld bc,$0901
        call PRINT
        ld a,(VALS+1)         ; EXROM bank chunk 6
        cp $E7
        ld c,9
        call SHOW
        ld hl,T7
        ld bc,$0A01
        call PRINT
        ld a,(VALS+2)         ; EXROM bank chunk 7, none: the machine's EXROM shows ($F3 is its first byte)
        cp $F3
        ld c,10
        call SHOW

        ; the two loops
        ld hl,T_SPEED
        ld bc,$0C01
        call PRINT
        ld hl,T_CART
        ld bc,$0E01
        call PRINT
        ld hl,T_RAM
        ld bc,$0F01
        call PRINT
        im 1
        ei
        ld hl,$8000
        call TIME
        ld bc,$0E18
        call NUMBER
        ld hl,$E000
        call TIME
        ld bc,$0F18
        call NUMBER
        ld hl,T_DONE
        ld bc,$1201
        call PRINT
        ld hl,T_KEY
        ld bc,$1401
        call PRINT
        ld a,4
        out ($FE),a

        ; any key: to BASIC. A reset would start the cartridge again, so go where the ROM goes for a cartridge that does not start by itself: the BASIC loop, with the home bank everywhere
        call KEYUP
.wait:  call KEYS
        jr z,.wait
        call KEYUP
        ld hl,$4000           ; BASIC's screen: empty, black on white, white border
        ld de,$4001
        ld bc,$17FF
        ld (hl),0
        ldir
        inc hl
        inc de
        ld bc,$02FF
        ld (hl),$38
        ldir
        ld a,7
        out ($FE),a
        di
        ld iy,$5C3A           ; ERR_NR
        res 5,(iy+1)          ; FLAGS: no key is waiting
        res 5,(iy+2)          ; TV_FLAG: the lower screen needs no clearing first, so the loop draws its cursor at once (with the bit set it waits for a key)
        ld hl,($5C3D)         ; ERR_SP: two under the stack's start
        inc hl
        inc hl
        ld sp,hl
        jp RESV+LEAVE-SWITCH

; Z: no key is down
KEYS:   halt
        xor a
        in a,($FE)
        cpl
        and $1F
        ret
KEYUP:  call KEYS
        jr nz,KEYUP
        ret

; DE = how many times 256 bytes from HL are added up in FRAMESN frames
TIME:   ld (SRC),hl
        ld de,0
        halt
        ld a,(FRAMES)
        ld c,a
.l:     ld hl,(SRC)
        ld b,0
.a:     add a,(hl)
        inc hl
        djnz .a
        inc de
        ld a,(FRAMES)
        sub c
        cp FRAMESN
        jr c,.l
        ret
SRC     equ VALS+4

; Z: OK in row C, else NO
SHOW:   ld hl,T_OK
        ld e,OKCOL
        jr z,.s
        ld hl,T_NO
        ld e,NOCOL
.s:     ld b,c
        ld c,27
        push de
        push bc
        call PRINT
        pop bc
        pop de
        ld a,b                ; the attribute of the two cells: $5800 + row * 32 + column
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,$5800+27
        add hl,bc
        ld (hl),e
        inc hl
        ld (hl),e
        ret

; DE as 5 digits at B = row, C = column
NUMBER: push bc
        ld hl,DIGITS
        ld bc,10000
        call .d
        ld bc,1000
        call .d
        ld bc,100
        call .d
        ld bc,10
        call .d
        ld bc,1
        call .d
        ld (hl),0
        pop bc
        ld hl,DIGITS
        jp PRINT
.d:     ex de,hl
        ld a,'0'-1
.s:     inc a
        or a
        sbc hl,bc
        jr nc,.s
        add hl,bc
        ex de,hl
        ld (hl),a
        inc hl
        ret
DIGITS  equ VALS+8

; the zero-ended text HL at B = row, C = column (characters 32-95)
PRINT:  ld a,(hl)
        or a
        ret z
        inc hl
        push hl
        push bc
        sub 32
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld de,FONT
        add hl,de
        ld a,b                ; the screen address of the cell's top line
        and $18
        or $40
        ld d,a
        ld a,b
        and 7
        rrca
        rrca
        rrca
        or c
        ld e,a
        ld b,8
.r:     ld a,(hl)
        ld (de),a
        inc hl
        inc d
        djnz .r
        pop bc
        pop hl
        inc c
        jr PRINT

; runs at RESV (position-independent: relative jumps and absolute addresses outside itself only). Interrupts are off, nothing is pushed while chunk 7 is not the home bank's
SWITCH: ld a,CHUNKS+$80       ; chunk 7 from the DOCK: there is no page
        out ($F4),a
        ld a,($E000)
        ld (VALS),a
        ld a,$80              ; the EXROM bank; chunk 6 is its page, chunk 7 has none
        out ($FF),a
        ld a,$C0
        out ($F4),a
        ld a,($C000)
        ld (VALS+1),a
        ld a,($E000)
        ld (VALS+2),a
        xor a
        out ($FF),a
        ld a,CHUNKS
        out ($F4),a
        ret
; (from RAM: this leaves the cartridge's own chunk)
LEAVE:  xor a
        out ($F4),a
        ei
        jp BASIC
SWEND:

MARK:   db $5A
T_TITLE: db "TS2068 TEST CARTRIDGE",0
T_SUB:   db "EACH KIND OF PAGE IT CAN HOLD",0
T1:      db "ROM PAGE IS READ",0
T2:      db "ROM PAGE IGNORES WRITES",0
T3:      db "RAM PAGE WITH DATA",0
T4:      db "EMPTY RAM PAGE",0
T5:      db "NO PAGE READS 255",0
T6:      db "EXROM BANK PAGE",0
T7:      db "NO EXROM PAGE: OWN EXROM",0
T_OK:    db "OK",0
T_NO:    db "NO",0
T_SPEED: db "256 BYTES ADDED IN 1 SECOND",0
T_CART:  db "FROM CARTRIDGE ROM",0
T_RAM:   db "FROM THE MACHINE'S RAM",0
T_DONE:  db "TAKE IT OUT IN THE MENU: C, N",0
T_KEY:   db "PRESS ANY KEY FOR BASIC",0
        include "cart-font.inc"
CODE_END:
