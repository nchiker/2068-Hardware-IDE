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
        xor a
        ld (FLAGS),a
        ld (MOUNTED),a
        ld (VOLREG),a
        ld (FREEOK),a
        ld (ECODE),a
        ld (RAMKB),a        ; (SETFLAGS looks at it, maybe before MAIN has run)
        ld (RAMKB+1),a
        push bc
        ld hl,MAIN
        call DRV_INIT
        pop bc
.go:    ld a,b                ; C_REG with C_LOOK (and no C_BAD): $CD was written, P_BYTE is its value
        and C_REG | C_LOOK | C_BAD
        cp C_REG | C_LOOK
        jr nz,.nv
        in a,(P_BYTE)
        and 1
        ld (VOLREG),a
        ld a,(FLAGS)
        call SETFLAGS
        ld a,b              ; taken: a C_REG left lying would make a later refused read look like a write
        and ~(C_REG | C_LOOK) & $FF
        ld b,a
.nv:    ld a,b              ; C_REG alone: another handle was chosen while one has an error of its own
        and C_REG | C_LOOK | C_BAD
        cp C_REG
        jr nz,.ns
        call SHOWERR
        ld a,b
        and ~C_REG & $FF
        ld b,a
.ns:    ld a,(PEND)
        or b
        ld (PEND),a
        bit 0,b             ; a command: BUSY from this visit on, even when the driver is in the middle of a step
        jr z,.r
        ld a,(FLAGS)
        or F_RUN
        ld (FLAGS),a
        out (P_FLAGS),a
.r:
    IFDEF NET
        call NETSTEP        ; the network's registers (B still has C_COLD and C_FRESH)
    ENDIF
        jp DRV_RESUME

        include "co.inc"
        include "card-steps.inc"
        include "fat.inc"
        include "files.inc"
        include "write.inc"
        include "ram.inc"
    IFDEF NET
        include "net.inc"
    ENDIF
STORE_END:
