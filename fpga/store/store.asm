; Ours (storage S0), MIT. The storage program (fpga/STORAGE_BRIEF.md 10): runs in a visit, in the hidden map ($0000-$7FFF this program, $8000-$DFFF work RAM,
; $E000-$FFFF the window). Built by fpga/build/store.mjs to out/fpga/store/STORAGE.BIN. S0: the header, the entry and the exit; no work yet.
        include "ports.inc"

WORK      equ $8000
SAVE_SP   equ WORK + 0      ; 2
SAVE_R    equ WORK + 2      ; 1
STACK     equ $E000         ; the visit's stack, down from the top of the work area (the driver has its own below it: co.inc)

        org 0
        db "TSST"           ; mark
        dw HDR_VERSION      ; version
        dw 0                ; reserved; the first 8 bytes are what the boot program compares
        dw 0                ; length of the whole file (patched by the builder)
        dw 0                ; 16-bit sum of the bytes from $0010 on (patched by the builder)
        ds ENTRY - $, 0

        include "entry.inc"

; ---------------------------------------------------------------- one step
WORKSTEP:
        in a,(P_CAUSE)
        ld b,a
        ld a,(INITED)
        cp $A5
        jr nz,.new
        ld a,b
        and C_COLD | C_FRESH
        jr z,.go
.new:   xor a
        ld (PEND),a
        ld a,$A5
        ld (INITED),a
        push bc
        ld hl,MAIN
        call DRV_INIT
        pop bc
.go:    ld a,(PEND)
        or b
        ld (PEND),a
        bit 0,b             ; a command: BUSY from this visit on, even when the driver is in the middle of a step
        jr z,.r
        ld a,(FLAGS)
        or F_RUN | F_WORK
        ld (FLAGS),a
        out (P_FLAGS),a
.r:     jp DRV_RESUME

        include "co.inc"
        include "card-steps.inc"
        include "fat.inc"
        include "files.inc"
STORE_END:
