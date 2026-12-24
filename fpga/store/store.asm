; Ours (storage S0), MIT. The storage program (fpga/STORAGE_BRIEF.md 10): runs in a visit, in the hidden map ($0000-$7FFF this program, $8000-$DFFF work RAM,
; $E000-$FFFF the window). Built by fpga/build/store.mjs to out/fpga/store/STORAGE.BIN. S0: the header, the entry and the exit; no work yet.
        include "ports.inc"

WORK      equ $8000
SAVE_SP   equ WORK + 0      ; 2
SAVE_R    equ WORK + 2      ; 1
STACK     equ $E000         ; the storage program's own stack, down from the top of the work area

        org 0
        db "TSST"           ; mark
        dw HDR_VERSION      ; version
        dw 0                ; reserved; the first 8 bytes are what the boot program compares
        dw 0                ; length of the whole file (patched by the builder)
        dw 0                ; 16-bit sum of the bytes from $0010 on (patched by the builder)
        ds ENTRY - $, 0

; ---------------------------------------------------------------- entry
; R: what the program had before the trap must be there again when it fetches its own instruction. Paths through a visit run different numbers of fetches,
; so R is saved first and put back last: SAVE_R = R0 + 7 (the replaced JP 1, then LD (nn),SP 2, LD SP 1, PUSH AF 1, LD A,R 2);
; after LD R,A come 5 fetches (POP AF 1, LD SP,(nn) 2, OUT 1, JP 1). So A = SAVE_R - 12.
R_FIX     equ 12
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

; ---------------------------------------------------------------- one step
WORKSTEP:
        in a,(P_CAUSE)
        ret

STORE_END:
