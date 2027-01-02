; 2068 Leap: what a part may call and use. The jump table sits at the start of the framework bank (slot 0).
; A part is 8K of code and tables at $2000 (slot 1) that starts with:  jp init : jp frame : jp leave
;
; Rules for a part
;  - Interrupts stay off. Never EI, never HALT.
;  - init: set up hidden, then return. frame: one picture (or one video frame), then return; a part whose own loop
;    must not stop (sound) returns only when F_NOW >= F_END or F_EVENT is not 0. leave: see "The way out".
;  - Call FW_TICK (or FW_SLICE in pieces) at least once a frame. It keeps the music clock and reads the keys.
;  - Variables are NOT reset between runs (the part's bank keeps them; a part can be run again): init sets every one.
;  - Map slots with FW_MAP (the framework keeps a copy of what each slot shows, and puts slot 2 back after the music).
;    Slots 2-7 are the part's. Slot 0 is the framework, slot 1 the part.
;  - NEVER write through a slot that shows $FF (stock): that is BASIC's memory, and the show must leave it as it was.
;  - The stack is the framework's (top of slot 0). A part may use SP as a data pointer if it puts it back before any CALL.
;  - The screen memory and the added memory are not cleared on the board: clear what you show.
;
; The way out (leave)
;    ONE PLAIN COLOUR means all 256 palette entries the same colour: call FW_BLANK with HL at that colour (12 lines;
;    nothing else can then be seen, whatever is in either picture, the sprites or the border). Blanking or clearing
;    only the shown picture is not enough: the next part's start shows picture 0 ($46 = 0), which may hold an old
;    picture. FW_FADE (16 frames) is too slow for a cut. A cut may leave the screen plain for at most 6 frames.
;    The next part: FW_MODE fills picture 0 with colour 0 (about 0.2 frame in mode 2, 0.9 in mode 6); FW_MODE and
;    FW_CLEAR together in mode 6 take about 5 frames, so use FW_CLEARHID (the hidden picture only, about 0.9) or draw
;    over the whole hidden picture. Draw hidden, FW_FLIP, then set the palette.
;
; What is set up for a part's start (preset): no sprites and blank records, view offset 0, $62 and $63 = 0, $53 = 0,
;    picture 0 shown, picture 1 drawn on ($47, $48), slots 2-7 stock, port $FE border 0. The PALETTE IS NOT RESET:
;    it is as the last part left it (one colour). A part sets every entry it uses.
;
; Registers a call changes (not listed: kept; the alternate set is never touched)
;    FW_TICK, FW_SLICE   A, flags; the register selected at $27
;    FW_MAP              flags
;    FW_FLIP             A, BC; leaves $48 at F_VBASE (the drawn picture)
;    FW_LINE             A
;    FW_DMA              A, BC, HL (carry: refused)
;    FW_RING             A, BC, DE, HL, IX
;    FW_CAPTION          A, BC, DE, HL; text must not be in slots 6-7 (they are mapped over for the call); leaves
;                        $48 at F_VBASE; slots 6 and 7 back as they were
;    (a part listed again, F_VARIANT not 0, gets its FW_PALETTE colours turned round: red, green, blue become blue,
;    red, green.)
;    FW_FADE, FW_PALETTE, FW_CLEAR, FW_CLEARHID, FW_BLANK, FW_MODE    A, BC, DE, HL
;    FW_SPRITESOFF       A, BC, D
;    FW_WAITFR           A
;
; Shared hardware
;  - The second AY's volumes $88-$8A (mixer $87): a part that plays sampled sound there says so in its spec
;    (samples: true), and the build then refuses a score that writes $87-$8A while that part plays. Otherwise they
;    are the music's and a part does not write them.
;  - The border takes palette entries 0-7 (port $FE picks one); pictures and sprites use the same palette. Each
;    scene keeps one of 0-7 for its border.
;
; FW_CAPTION does nothing for a part listed again (F_VARIANT not 0).
; Words on screen: at most 32 letters in modes 1-2, 64 in modes 3-6 (the build refuses more; the call cuts them).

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
FW_FADE    equ $0015            ; the whole palette down to black, about 16 frames (too slow for a cut)
FW_CAPTION equ $0018            ; HL = text ended by 0, A = pictures (1 the shown one, 2 the drawn one, 3 both), E = ink, D = paper
FW_SPRITESOFF equ $001B         ; no sprites, blank records
FW_MODE    equ $001E            ; A = mode 0-6; waits for the record clear; fills the shown picture with colour 0, draw on the other. Changes BC, DE, HL
FW_CLEAR   equ $0021            ; A = colour byte: fill both pictures of the present mode
FW_WAITFR  equ $0024            ; wait for the next video frame, ticking
FW_RING    equ $0027            ; HL = 11,520 bytes of colours, mapped: one frame of palette-by-line (lines 38-229)
FW_PALETTE equ $002A            ; HL = colours (3 bytes each), E = first entry, BC = count of entries
FW_BLANK   equ $002D            ; HL = 3 bytes (r,g,b): all 256 entries that colour
FW_CLEARHID equ $0030           ; A = colour byte: fill the drawn (hidden) picture only

; ---- the framework's variables and buffers (slot 0, above its code)
F_NOW      equ $1C00            ; (2) the music clock: frames since the show's start
F_END      equ $1C02            ; (2) this part ends when F_NOW reaches it
F_BEGIN    equ $1C04            ; (2) this part's first frame, less its skip (the build): F_NOW - F_BEGIN starts there
F_EVENT    equ $1C06            ; bit 0: next part, bit 1: leave the demo
F_MODE     equ $1C07
F_DRAWN    equ $1C08            ; the picture drawn on (0 or 1)
F_VARIANT  equ $1C0A            ; which time this is, for a part listed more than once
F_VBASE    equ $1C09            ; the video bank at $E0 ($48)
F_PART     equ $1C0B            ; the part's place in the show (0 up)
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
