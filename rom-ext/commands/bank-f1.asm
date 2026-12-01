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
VREGSET   equ $4A               ; 1: the ROM's register set, which holds the current colours (parameters 26-30)
VPINDEX   equ $50
VPDATA    equ $51
ATTRP     equ $5C8D             ; system variables: permanent colours and mask, temporary mask, print flags
MASKP     equ $5C8E
MASKT     equ $5C90
PFLAG     equ $5C91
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
        call colours
        ld c,VWATCH+VROM        ; watch on, and the video ROM (docs/MACHINE_PLAN.md, 2.2)
.link:  ld b,VLINK
        call setreg
        CALLSTOCK CLS           ; stock clears its screen, and the view follows
        DONE

; Into mode 1 or 2: INK and PAPER 8 and 9 become plain colours, so their stock meaning ("as it was", contrast) is
; dropped from the masks and print flags; the chip's current colours start as stock's (step C).
colours:
        ld hl,MASKP
        ld a,(hl)
        and $C0
        ld (hl),a
        ld hl,MASKT
        ld a,(hl)
        and $C0
        ld (hl),a
        ld hl,PFLAG
        ld a,(hl)
        and $0F
        ld (hl),a
        ld bc,VREGSET*256+1
        call setreg
        ld bc,VPINDEX*256+26
        call setreg
        ld a,(ATTRP)
        and 7
        ld d,a                  ; D = ink
        ld a,(ATTRP)
        rrca
        rrca
        rrca
        and 7
        ld e,a                  ; E = paper
        ld a,VPDATA
        out (SELECT),a
        ld a,d
        out (DATA),a            ; 26, 27: temporary ink and paper
        ld a,e
        out (DATA),a
        xor a
        out (DATA),a            ; 28: spare
        ld a,d
        out (DATA),a            ; 29, 30: permanent ink and paper
        ld a,e
        out (DATA),a
        ld bc,VREGSET*256+0
        jp setreg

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
