; SECOND SUNRISE: what a part may call and use. The jump table sits at the start of the framework bank (slot 0).
; A part is 8K of code and tables at $2000 (slot 1) that starts with:  jp init : jp frame : jp leave
;
; Rules for a part
;  - Interrupts stay off. Never EI, never HALT.
;  - init: set up hidden, then return. frame: one picture (or one video frame), then return; a part whose own loop
;    must not stop (sound) returns only when F_NOW >= F_END or F_EVENT is not 0. leave: end on a plain colour.
;  - Call FW_TICK (or FW_SLICE in pieces) at least once a frame. It keeps the music clock and reads the keys.
;    It changes the register selected at $27, A, and flags only.
;  - Map slots with FW_MAP (the framework keeps a copy of what each slot shows, and puts slot 2 back after the music).
;    Slots 2-7 are the part's. Slot 0 is the framework, slot 1 the part.
;  - The stack is the framework's (top of slot 0). A part may use SP as a data pointer if it puts it back before any CALL.
;  - The screen memory and the added memory are not cleared on the board: clear what you show.

SEL     equ $27
DAT     equ $2F

; ---- the jump table
FW_START   equ $0000            ; the framework's own entry (the loader): A = first part
FW_TICK    equ $0003            ; music, clock, keys. Keeps BC, DE, HL
FW_SLICE   equ $0006            ; one small piece of FW_TICK (at most one AY register). Keeps BC, DE, HL
FW_FLIP    equ $0009            ; show the picture that was drawn; returns when it is on the screen. DE, HL kept
FW_LINE    equ $000C            ; HL = line 0-261: wait until the beam is at its start (waits a whole frame if passed)
FW_DMA     equ $000F            ; HL = 12 bytes (demos/dma.inc). Ticks between goes. Carry: refused
FW_MAP     equ $0012            ; A = slot 2-7, E = bank ($FF stock, $E0-$E5 video). Keeps BC, DE, HL
FW_FADE    equ $0015            ; the whole palette down to black, about 16 frames
FW_CAPTION equ $0018            ; HL = text ended by 0, A = pictures (1 the shown one, 2 the drawn one, 3 both), E = ink, D = paper
FW_SPRITESOFF equ $001B         ; no sprites, blank records
FW_MODE    equ $001E            ; A = mode 0-6; waits for the record clear; fills the shown picture with colour 0, draw on the other. Changes BC, DE, HL
FW_CLEAR   equ $0021            ; A = colour byte: fill both pictures of the present mode
FW_WAITFR  equ $0024            ; wait for the next video frame, ticking
FW_RING    equ $0027            ; HL = 11,520 bytes of colours, mapped: one frame of palette-by-line (lines 38-229)
FW_PALETTE equ $002A            ; HL = colours (3 bytes each), E = first entry, BC = count of entries

; ---- the framework's variables and buffers (slot 0, above its code)
F_NOW      equ $1C00            ; (2) the music clock: frames since the show's start
F_END      equ $1C02            ; (2) this part ends when F_NOW reaches it
F_BEGIN    equ $1C04            ; (2) this part's first frame
F_EVENT    equ $1C06            ; bit 0: next part, bit 1: leave the demo
F_MODE     equ $1C07
F_DRAWN    equ $1C08            ; the picture drawn on (0 or 1)
F_VARIANT  equ $1C0A            ; which time this is, for a part listed more than once
F_VBASE    equ $1C09            ; the video bank at $E0 ($48)
F_SLOTS    equ $1C10            ; (8) what each slot shows
RESULT     equ $1D00            ; (256) figures of the proofs, read by verify.mjs and bench.mjs
PALBUF     equ $1800            ; (768) the fade's copy of the palette (free while no fade runs)
FW_STACKTOP equ $2000

        MACRO REG r, v
        ld a,r
        out (SEL),a
        ld a,v
        out (DAT),a
        ENDM
        MACRO SELREG r
        ld a,r
        out (SEL),a
        ENDM
        MACRO SLOT s, bank
        ld e,bank
        ld a,s
        call FW_MAP
        ENDM
