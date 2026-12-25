; Ours (storage S0), MIT. The visit's entry and exit, at $0010: every register is saved, WORKSTEP is called (it may spoil any register of both sets, with an even number of EXX and
; of EX AF,AF'), everything is put back and the program returns through EXIT and JP 0. Shared by the storage program (store.asm) and the S2 stub (stub.asm).
; ---------------------------------------------------------------- entry
; R: what the program had before the trap must be there again when it fetches its own instruction. Paths through a visit run different numbers of fetches,
; so R is saved first and put back last: SAVE_R = R0 + 7 (the replaced JP 1, then LD (nn),SP 2, LD SP 1, PUSH AF 1, LD A,R 2);
; after LD R,A come 5 fetches (POP AF 1, LD SP,(nn) 2, OUT 1, JP 1). So A = SAVE_R - 12.
    IFDEF PLANT_ST_R
R_FIX     equ 11            ; planted fault (tests): R not corrected
    ELSE
R_FIX     equ 12
    ENDIF
        ld (SAVE_SP),sp
        ld sp,STACK
        push af
        ld a,r
        ld (SAVE_R),a
        push bc
        push de
        push hl
        push ix
        push iy
        ex af,af'
        push af
        exx
        push bc
        push de
        push hl

        call WORKSTEP

; ---------------------------------------------------------------- exit
        pop hl
        pop de
        pop bc
        exx
        pop af
        ex af,af'
        ld a,(SAVE_R)
        ld b,a
        sub R_FIX
        and $7F
        ld c,a
        ld a,b
        and $80             ; bit 7 does not count
        or c
        pop iy
        pop ix
        pop hl
        pop de
        pop bc
        ld r,a
        pop af
        ld sp,(SAVE_SP)
        out (P_EXIT),a      ; no register or flag changes
        jp 0                ; the hardware puts the address of the replaced instruction here

