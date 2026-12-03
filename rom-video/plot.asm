; PLOTBC ($263E), copied into the screen bank at its own address (docs/STEP_C_REVIEW.md, finding 2). A door shows the
; bank at $263E, so PLOT, DRAW and CIRCLE (and EXROM's table) reach this copy in modes 1 and 2 and stock's own
; otherwise. It is stock's code, with "a pixel is coming" told before the write, so the chip draws the pixel in its own
; ink with no colour clash; stock still chooses every pixel. SCRMBL is copied too (stock's is in chunk 1, under the
; bank). Assembled into module b at $263E. Written for TS2068 Hardware Lab (MIT); the instructions are stock's (Timex).
; Between PLOT_FREE_START and PLOT_FREE_END only paid_* instructions are stock's (tests give the rest's time back).
        ASSERT $ == $263E
PLOTBC_COPY:
        ld (XCOORD),bc
        IF BIG
        jp gfx_plotbc           ; step D3: in 64 columns the point is the chip's (graphics.asm)
        ENDIF
        call scrmbl
        ld b,a
        inc b
        ld a,$FE
.rot:   rrca
        djnz .rot
        ld b,a
        ld a,(hl)
        ld c,(iy+OPFLAG)
        bit 0,c
        jr nz,.over
        and b
.over:  bit 2,c
        jr nz,.inverse
        xor b
        cpl
.inverse:
PLOT_FREE_START:
        push af                 ; "a pixel is coming" (core/scld2.js): the mask has a 1 where B has its 0. DE is
        in a,(SELECT)           ; free: stock's ATTBYT loads it
        ld e,a                  ; the program's chosen register
        ld a,PIXEL
        out (SELECT),a
        ld a,b
        cpl
        out (DATA),a
        ld a,e
        out (SELECT),a
        pop af
paid_plot:
        ld (hl),a
        push hl                 ; ATTBYT returns through the out door, which hides the bank
        ld hl,od
        ex (sp),hl
PLOT_FREE_END:
        jp ATTBYT

; SCRMBL ($2603), stock's: B = y, C = x; HL = the byte's address, A = the bit (0 = left). y above 175 is report B.
scrmbl: ld a,$AF
        sub b
        jr c,.range
        ld b,a
        and a
        rra
        scf
        rra
        and a
        rra
        xor b
        and $F8
        xor b
        ld h,a
        ld a,c
        rlca
        rlca
        rlca
        xor b
        and $C7
        xor b
        rlca
        rlca
        ld l,a
        ld a,c
        and $07
        ret
.range: rst $08
        db $0A
