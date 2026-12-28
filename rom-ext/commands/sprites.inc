; *sprites s()[,f] (step P, docs/STEP_P_PLAN.md), in bank F2 above the gate. s is a number array of two dimensions, n rows
; (1-64); row i drives sprite f+i-1. Columns 2: x, y, placed only. Columns 4 or more: x, y, dx, dy (the rest are the
; program's own): dx and dy are added to x and y, the sprite bounces at the screen's edges, x, y, dx, dy are written back
; and the sprite is placed. x, y as *sprite has them (bottom left, as PLOT). A fraction is rounded as *sprite rounds
; it (stock's FP2BC: floor(v + 0.5), so -2.5 gives -2). Every
; row is checked before anything is written. The records go through $60/$61 with go off, set once at
; the end, so all the sprites change in the same frame. Shape, mirroring and "hidden" stay as they were.
; Written for TS2068 Hardware Lab (MIT).
SP_SPRITE  equ $60
SP_DATA    equ $61
SP_CONTROL equ $64
SP_MAX     equ 64
SP_LINE    equ $66              ; the line being displayed: $66 low, $67 high
SP_LATCH   equ 39               ; the line at whose start the chip takes a change

; The frame, from IX.
SPF_ROW    equ 0                ; word: the row being done
SPF_STRIDE equ 2                ; word: bytes in a row
SPF_DATA   equ 4                ; word: the first row
SPF_ROWS   equ 6
SPF_MOVES  equ 7                ; 0: columns x, y; else 4 or more
SPF_FIRST  equ 8
SPF_LEFT   equ 9                ; rows still to do
SPF_XMAX   equ 10               ; word: the screen's width less 16
SPF_YMAX   equ 12               ; word: PLOT's lines less 16
SPF_BYTES  equ 14

spritescmd:
        ld hl,(CHADD)
        ld a,(hl)
        or $20
        sub 'a'
        cp 26
        jp nc,nonsense
        inc a                   ; the letter as the variables hold it, 1-26
        push af
        rst $20
        cp '('
        jp nz,nonsense
        rst $20
        cp ')'
        jp nz,nonsense
        rst $20
        cp ','
        jr nz,.nofirst
        rst $20
        NUMBER
        jr .got
.nofirst:
        bit 7,(iy+1)            ; running: f, 0, on the calculator's stack (checking: nothing)
        jr z,.got
        xor a
        call stka_sub
.got:   pop de                  ; D = the letter
        bit 7,(iy+1)
        jr z,.read
        ld a,d
        call stka_sub           ; the letter on top of f
.read:  call ends
        TAKEBYTE                ; the letter
        push af
        TAKEBYTE                ; f
        cp SP_MAX
        jp nc,outofrange
        push af
        ld a,VMODE
        call getreg
        or a
        jp z,refused
        pop de                  ; D = f
        pop af                  ; the letter: findvar's tag for a number array, whole
        push de
        call findvar            ; DE = the data; IX at the dimensions ("2 Variable not found")
        pop bc                  ; B = f
        ld a,(ix-1)
        cp 2
        jp nz,wrongsub
        ld a,(ix+1)             ; rows: 1-64, and f+n at most 64
        or a
        jp nz,wrongsub
        ld a,(ix+0)
        cp SP_MAX+1
        jp nc,wrongsub
        ld c,a                  ; C = n
        add a,b
        cp SP_MAX+1
        jp nc,wrongsub
        ld l,(ix+2)
        ld h,(ix+3)             ; HL = the columns
        ld a,h
        or a
        ld a,l
        jr nz,.moves
        cp 2
        ld a,0
        jr z,.sized
        ld a,l
        cp 4
        jp c,wrongsub
.moves: ld a,1
.sized: ld ix,-SPF_BYTES
        add ix,sp
        ld sp,ix
        ld (ix+SPF_MOVES),a
        ld (ix+SPF_FIRST),b
        ld (ix+SPF_ROWS),c
        ld (ix+SPF_DATA),e
        ld (ix+SPF_DATA+1),d
        ld e,l
        ld d,h
        add hl,hl
        add hl,hl
        add hl,de               ; 5 bytes a column
        ld (ix+SPF_STRIDE),l
        ld (ix+SPF_STRIDE+1),h
        ; the edges, by the mode
        ld a,VMODE
        call getreg
        ld hl,256-16
        cp 3
        jr c,.narrow
        ld hl,512-16
.narrow:
        ld (ix+SPF_XMAX),l
        ld (ix+SPF_XMAX+1),h
        ld hl,176-16
        cp 5
        jr c,.short
        ld hl,368-16
.short: ld (ix+SPF_YMAX),l
        ld (ix+SPF_YMAX+1),h
        ; First pass: every number of every row, before anything is written.
        ld l,(ix+SPF_DATA)
        ld h,(ix+SPF_DATA+1)
        ld b,(ix+SPF_ROWS)
.check: push hl
        call spgetnum
        call spgetnum
        ld a,(ix+SPF_MOVES)
        or a
        jr z,.checked
        call spgetdelta
        call spgetdelta
.checked:
        pop hl
        ld e,(ix+SPF_STRIDE)
        ld d,(ix+SPF_STRIDE+1)
        add hl,de
        djnz .check
        ; Second pass: compute, write back, place.
        ; Go is off while the records are written, which would drop a change the chip has not taken yet: a loop with PAUSE 1,
        ; starting before line 39 every pass, would then never show one. So while a change waits and line 39 is still to come,
        ; wait for it. Not "with flip": that change waits for *flip. After line 39 nothing is waited for (two tables go out
        ; together).
.taken: ld a,SP_CONTROL
        call getreg
        and 6                   ; go, "with flip"
        cp 2
        jr nz,.free
        ld a,SP_LINE
        call getreg             ; (reading the low byte holds the high one)
        ld c,a
        ld a,SP_LINE+1
        call getreg
        or a
        jr nz,.free
        ld a,c
        cp SP_LATCH
        jr c,.taken
.free:  ld a,SP_CONTROL         ; go off while the records are written (as *sprite)
        call getreg
        and 5                   ; shown and "with flip" as they were
        ld c,a
        ld b,SP_CONTROL
        call setreg
        ld a,(ix+SPF_ROWS)
        ld (ix+SPF_LEFT),a
        ld l,(ix+SPF_DATA)
        ld h,(ix+SPF_DATA+1)
.row:   ld (ix+SPF_ROW),l
        ld (ix+SPF_ROW+1),h
        ld a,(ix+SPF_MOVES)
        or a
        jr z,.place
        ld c,(ix+SPF_XMAX)
        ld b,(ix+SPF_XMAX+1)
        call spaxis             ; DE = the new x
        push de
        ld l,(ix+SPF_ROW)
        ld h,(ix+SPF_ROW+1)
        ld de,5
        add hl,de
        ld c,(ix+SPF_YMAX)
        ld b,(ix+SPF_YMAX+1)
        call spaxis             ; DE = the new y
        jr .yout
.place: call spgetnum           ; x
        push de
        call spgetnum           ; y
.yout:  ld l,(ix+SPF_YMAX)      ; the line of the top, from the top: lines - 16 - y
        ld h,(ix+SPF_YMAX+1)
        or a
        sbc hl,de
        ; The sprite and the data register are chosen again for each row, and the record written at once: interrupt
        ; code that chooses another register between two rows cannot take the writes elsewhere.
        ld a,SP_SPRITE
        out (SELECT),a
        ld a,(ix+SPF_FIRST)
        add a,(ix+SPF_ROWS)
        sub (ix+SPF_LEFT)
        out (DATA),a
        ld a,SP_DATA
        out (SELECT),a
        pop de                  ; x
        ld a,e
        out (DATA),a
        ld a,d
        out (DATA),a
        ld a,l
        out (DATA),a
        ld a,h
        out (DATA),a
        in a,(DATA)             ; shape, flags and the two spare bytes stay: read past them to the next sprite
        in a,(DATA)
        in a,(DATA)
        in a,(DATA)
        ld l,(ix+SPF_ROW)
        ld h,(ix+SPF_ROW+1)
        ld e,(ix+SPF_STRIDE)
        ld d,(ix+SPF_STRIDE+1)
        add hl,de
        dec (ix+SPF_LEFT)
        jr nz,.row
        ld a,SP_CONTROL
        call getreg
        and 4                   ; "with flip" as it was
        or 3                    ; shown, and go
        ld c,a
        ld b,SP_CONTROL
        call setreg
        ld hl,SPF_BYTES
        add hl,sp
        ld sp,hl
        DONE

; One axis of a moving row: the position's five bytes at HL, its change two numbers (10 bytes) further on, BC = the high
; edge. Both are written back. Out: DE = the new position.
spaxis: push hl                 ; the position's address
        call spgetnum
        push de                 ; the position
        ld de,5
        add hl,de
        call spgetnum           ; DE = the change
        pop hl                  ; HL = the position
        call spbounce
        ex (sp),hl              ; HL = the address; the new position waits
        ld c,e
        ld b,d                  ; BC = the new change
        pop de                  ; DE = the new position
        push de
        call spputnum
        ld de,5
        add hl,de
        ld e,c
        ld d,b
        call spputnum
        pop de
        ret

; Move: HL = the position, DE = the change, BC = the high edge (the low edge is 0). Out: HL = the new position, DE = the
; new change. Past an edge: the edge, and the change turned away from it. On an edge is not past it.
spbounce:
        or a
        adc hl,de
        jp pe,.over
        jp m,.low
        ld a,c
        sub l
        ld a,b
        sbc a,h
        ret nc                  ; 0 to the high edge
.high:  ld h,b
        ld l,c
        bit 7,d
        ret nz                  ; already going down
        jr .turn
.over:  jp m,.high              ; past 32767 the sum reads as negative
.low:   ld hl,0
        bit 7,d
        ret z                   ; already going up
.turn:  ld a,e
        cpl
        ld e,a
        ld a,d
        cpl
        ld d,a
        inc de
        ret

; The number whose five bytes are at HL, as a whole number -32768 to 32767: DE, and HL past it. "B Integer out of range".
; A whole number is held as 0, the sign (0 or $FF), low, high, 0; any other as the exponent (128 + the bits before the
; point), then 32 bits of mantissa whose top bit, always 1, holds the sign instead. Stock's calculator is not called. Keeps BC.
spgetnum:
        ld a,(hl)
        or a
        jr nz,spfraction
        inc hl
        ld a,(hl)               ; the sign
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        inc hl
        xor d                   ; the sign and the high byte's top bit must agree
        jp m,outofrange
        ret
; The other form, A = its exponent: floor(v + 0.5), as stock's FP2BC, which *sprite uses.
spfraction:
        push bc
        sub 128                 ; the bits before the point
        jr c,.nought            ; under a half
        cp 17
        jp nc,outofrange        ; 65536 or more
        ld b,a
        ld a,23
        sub b
        ld b,a                  ; B = how far the top 24 bits move down to leave the whole part and the half bit (7 to 23)
        inc hl
        ld c,(hl)               ; C:DE = the mantissa's top 24 bits
        inc hl
        ld d,(hl)
        inc hl
        ld e,(hl)
        inc hl
        ld a,(hl)               ; and its last 8
        inc hl
        push hl
        ld l,a                  ; L: not zero when anything is below the half bit
        ld h,c                  ; H: bit 7 the sign
        set 7,c
.bytes: ld a,b
        cp 8
        jr c,.bits
        sub 8
        ld b,a
        ld a,l
        or e
        ld l,a
        ld e,d
        ld d,c
        ld c,0
        jr .bytes
.bits:  or a
        jr z,.half
.bit:   srl c
        rr d
        rr e
        jr nc,.next
        set 0,l
.next:  djnz .bit
.half:  srl c
        rr d
        rr e                    ; DE = the whole part, carry = the half bit
        jr nc,.sized
        bit 7,h
        jr z,.up
        ld a,l                  ; negative: only more than a half goes away from nought
        or a
        jr z,.sized
.up:    inc de
        ld a,d
        or e
        jp z,outofrange
.sized: bit 7,h
        jr nz,.negative
        bit 7,d
        jp nz,outofrange
.out:   pop hl
        pop bc
        ret
.negative:
        ld a,d
        or e
        jr z,.out
        ld a,e
        cpl
        ld e,a
        ld a,d
        cpl
        ld d,a
        inc de
        bit 7,d
        jr nz,.out
        jp outofrange           ; under -32768
.nought:
        ld bc,5
        add hl,bc
        ld de,0
        pop bc
        ret

; The same for dx and dy: -255 to 255.
spgetdelta:
        call spgetnum
        ld a,d
        or a
        ret z
        inc a
        jp nz,outofrange
        ld a,e
        or a
        ret nz
        jp outofrange           ; -256
; DE as a whole number into the five bytes at HL (zero is stock's plain zero), HL past it. Keeps BC, DE.
spputnum:
        ld (hl),0
        inc hl
        ld a,d
        add a,a
        sbc a,a                 ; $FF if negative
        ld (hl),a
        inc hl
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld (hl),0
        inc hl
        ret
