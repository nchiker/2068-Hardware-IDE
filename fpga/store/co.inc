; Ours (storage S3), MIT. The driver is a coroutine (fpga/STORAGE_BRIEF.md 5.1: one visit does one step): its code is written in one piece and calls YIELD between steps, which ends the visit; the next visit goes on
; after that call. WORKSTEP ends with "jp DRV_RESUME". The driver has its own stack below DSTACK; the visit's stack is above it (128 bytes). YIELD keeps AF, BC, DE, HL and IX.
DRV_SP    equ WORK + 4      ; 2
VIS_SP    equ WORK + 6      ; 2
DSTACK    equ $DF80

; HL = where the driver starts (after a reset or NEW: whatever it was doing is gone)
DRV_INIT:
        ld (DSTACK-2),hl
        ld hl,DSTACK-12     ; the five registers under it: whatever is there
        ld (DRV_SP),hl
        ret
DRV_RESUME:
        ld (VIS_SP),sp
        ld sp,(DRV_SP)
        pop ix
        pop hl
        pop de
        pop bc
        pop af
        ret
YIELD:  push af
        push bc
        push de
        push hl
        push ix
        ld (DRV_SP),sp
        ld sp,(VIS_SP)
        ret
