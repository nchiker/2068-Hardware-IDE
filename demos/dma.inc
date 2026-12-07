; The DMA's registers and the whole use of it (docs/STEP_M_PLAN.md section 1). Used by tests/dma.mjs.
DMA_SELECT equ $27              ; the new hardware's port pair
DMA_PORT   equ $2F
DMA_VER    equ $F0
DMA_STAT   equ $F1              ; read: bit 0 MORE, bit 1 ERROR; write: 1 go, 0 stop
DMA_INDEX  equ $F2
DMA_BYTE   equ $F3              ; the 16 bytes behind the index
P_STOCK    equ 0                ; places: the 2068's own RAM ($4000-$FFFF),
P_ADDED    equ 1                ; added memory (bank n starts at n x 8192),
P_VIDEO    equ 2                ; video memory,
P_FILL     equ 4                ; fill (source only: the address's low byte is the value)

; HL = 12 bytes: source place, source address (3), target place, target address (3), length (3), 0.
; Copies it all, a go at a time. Carry set if it was refused (byte 12 says why). Changes A, B, C, HL, F and leaves $27
; at DMA_STAT. Do not call it from interrupt code, and do not put EI just before it. It does not look at the keys: for
; more than about 64K, read them between goes yourself (docs/STEP_M_PLAN.md section 3).
dmarun:
        ld a,DMA_INDEX : out (DMA_SELECT),a
        xor a : out (DMA_PORT),a                ; index 0
        ld a,DMA_BYTE : out (DMA_SELECT),a
        ld bc,$0C00+DMA_PORT : otir             ; the 12 bytes
        ld a,DMA_STAT : out (DMA_SELECT),a
.go:    ld a,1 : out (DMA_PORT),a
        in a,(DMA_PORT) : rrca : jr c,.go       ; MORE
        rrca                                    ; ERROR to carry
        ret
