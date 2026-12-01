; Command bank $F1: the SCLD 2 picture. Words and commands: docs/COMMANDS.md.
;   *mode m            the screen: 0 stock, 1 = SCLD 2 256x192 in 16 colours, 2 = in 256. The screen is cleared.
;                      In modes 1 and 2 the chip follows the stock screen, and the video ROM tells it each letter in
;                      its own colours (no colour clash); BASIC works as it always does.
;   *palette c,r,g,b   colour c := red, green, blue
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "lib.inc"
        include "window.inc"

VIDEO     equ $40               ; SCLD 2 registers (docs/SCLD2.md): version, mode, palette entry, red green blue
VMODE     equ $41
VENTRY    equ $42
VRGB      equ $43
VIDEOVERSION equ 2
VLINK     equ $45               ; bit 0: watch the stock screen; bit 2: the video ROM in place of stock HOME
VWATCH    equ 1
VROM      equ 4
MODES     equ 3                 ; modes 0 to 2 are built

        BANKHEADER names, 1
names:  db "mode",0
        dw setmode
        db "palette",0
        dw setpalette
        db 0

; Carry on only if an SCLD 2 is fitted. Keeps all but A and the flags.
        MACRO NEEDVIDEO
        ld a,VIDEO
        call getreg
        cp VIDEOVERSION
        jp c,refused
        ENDM

setmode:
        NUMBER
        call ends
        TAKEBYTE
        ld c,a
        NEEDVIDEO
        ld a,c
        cp MODES
        jp nc,outofrange
        push bc
        ld c,'w'                ; windows close: their streams too (docs/STATUS.md, B2 decisions)
        FARCALL 0,CHANSHUT
        pop bc
        ld b,VMODE              ; the mode first: writing it puts the stock view back at the top left
        call setreg
        ld a,c
        or a
        jr z,.link              ; 0: watch off
        ld c,VWATCH+VROM        ; watch on, and the video ROM (docs/MACHINE_PLAN.md, 2.2)
.link:  ld b,VLINK
        call setreg
        CALLSTOCK CLS           ; stock clears its screen, and the view follows
        DONE

setpalette:
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        COMMA
        NUMBER
        call ends
        TAKEBYTE                ; the numbers come off last first: blue, green, red, entry
        push af
        TAKEBYTE
        push af
        TAKEBYTE
        push af
        TAKEBYTE
        ld c,a
        NEEDVIDEO
        ld b,VENTRY
        call setreg
        ld e,3                  ; red, green, blue: the register steps on by itself
.part:  pop af
        ld c,a
        ld b,VRGB
        call setreg
        dec e
        jr nz,.part
        DONE

        WINDOWCODE
        FAILURES
        ASSERT $ <= GATE

        include "gate.inc"
        ds $4000-$, $FF
        SAVEBIN "bank-f1.bin", $2000, $2000
