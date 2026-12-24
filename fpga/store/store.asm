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

        include "entry.inc"

; ---------------------------------------------------------------- one step
WORKSTEP:
        in a,(P_CAUSE)
        ret

STORE_END:
