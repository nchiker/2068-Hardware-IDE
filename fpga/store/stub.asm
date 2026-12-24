; Ours (storage S2), MIT. The stub storage program (fpga/STORAGE_BRIEF.md 13 S2): a visit that spoils every register of both sets, uses the work area and the window, takes a different time each visit,
; and returns. The program it interrupted must not be able to tell (tests/fpga-store-door.mjs). So that a 2068 program can see that it ran: after a command ($C2) the command is at $C8 and the number of
; visits so far (low byte) at $C9. Built by fpga/build/store.mjs ({ source: stub.asm, name: 'STUB' }).
        include "ports.inc"

WORK      equ $8000
SAVE_SP   equ WORK + 0      ; 2
SAVE_R    equ WORK + 2      ; 1
VISITS    equ WORK + 4      ; 1: not set at reset; only its changes matter
WIN       equ $E000
STACK     equ $E000

        org 0
        db "TSST"
        dw HDR_VERSION
        dw 0
        dw 0                ; length (patched)
        dw 0                ; sum (patched)
        ds ENTRY - $, 0

        include "entry.inc"

; ---------------------------------------------------------------- one step
WORKSTEP:
        ld a,$76            ; a write into the program's own pages must do nothing (PLANT_ST_WRLOW: the HALT stays and the visit never ends)
        ld (.self),a
        call .self
        ld hl,VISITS
        inc (hl)
        ld a,(hl)
        ld (WIN),a
        ld a,(WIN + $1FFF)
        ld (WIN + $1FFF),a
        in a,(P_CAUSE)
        and C_CMD
        jr z,.spoil
        ld a,low (BUFREGS + R_RES)
        out (P_PTRL),a
        ld a,high (BUFREGS + R_RES)
        out (P_PTRH),a
        in a,(P_BYTE)
        out (P_BUF),a       ; $C8: the command
        ld a,(VISITS)
        out (P_BUF),a       ; $C9: the visits
.spoil: ld hl,$4000         ; reads in the chunk the stock machine contends: a visit is never delayed there (PLANT_ST_CONT)
        ld b,16
.cont:  ld a,(hl)
        inc hl
        djnz .cont
        ld a,(VISITS)
        and $1F
        inc a
        ld b,a
.wait:  push ix             ; 0 to 31 rounds more: visits of different lengths
        pop ix
        djnz .wait
        ld a,(VISITS)
        ld bc,$A5C3
        add a,c
        ld d,a
        ld e,b
        ld h,d
        ld l,c
        push hl
        pop ix
        push de
        pop iy
        push bc
        pop af              ; every flag
        ex af,af'
        push hl
        pop af
        ex af,af'
        exx
        ld bc,$5A3C
        ld de,$C35A
        ld hl,$3CC3
        exx
        ret
.self:  ret

STORE_END:
