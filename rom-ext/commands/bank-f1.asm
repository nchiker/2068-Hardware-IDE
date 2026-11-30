; Command bank $F1: the SCLD 2 picture. Words and commands: docs/COMMANDS.md.
;   *mode m            the picture: 0 stock, 1 SCLD 2 in 16 colours, 2 SCLD 2 in 256 colours
;   *colour e,r,g,b    palette entry e := red, green, blue
;   *erase c           fill the SCLD 2 picture with colour c (only in mode 1 or 2). BREAK stops it between banks.
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "lib.inc"
        include "window.inc"

VIDEO     equ $40               ; SCLD 2 registers (docs/SCLD2.md): version, mode, palette entry, red green blue
VMODE     equ $41
VENTRY    equ $42
VRGB      equ $43
VIDEOVERSION equ 1
VIDEOBANK equ $E0               ; the first bank of video RAM
KEYPORT   equ $FE
CAPSROW   equ $FE               ; the keyboard row with CAPS SHIFT in bit 0
SPACEROW  equ $7F               ; the row with SPACE in bit 0

        BANKHEADER names, 1
names:  db "mode",0
        dw setmode
        db "colour",0
        dw setcolour
        db "erase",0
        dw erase
        db 0

; Carry on only if an SCLD 2 is fitted. Keeps all but A and the flags.
        MACRO NEEDVIDEO
        ld a,VIDEO
        call getreg
        cp VIDEOVERSION
        jp nz,refused
        ENDM

setmode:
        NUMBER
        call ends
        TAKEBYTE
        ld c,a
        NEEDVIDEO
        ld a,c
        cp 3
        jp nc,outofrange
        ld b,VMODE
        call setreg
        DONE

setcolour:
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

erase:  NUMBER
        call ends
        TAKEBYTE
        ld e,a                  ; E = the colour
        NEEDVIDEO
        ld a,VMODE
        call getreg
        cp 2
        jr z,.colours256
        cp 1
        jp nz,refused           ; the stock picture: there is nothing of ours to erase
        ld a,e
        cp 16
        jp nc,outofrange
        add a,a                 ; two pixels a byte: the colour in both halves
        add a,a
        add a,a
        add a,a
        or e
        ld e,a                  ; E = the byte to fill with
        ld c,VIDEOBANK+2        ; C = the last bank of the picture: 3 banks
        jr .window
.colours256:
        ld c,VIDEOBANK+5        ; 6 banks
.window:
        ld h,0
        OPENWINDOW
        ld a,d
        rlca
        rlca
        rlca
        and 7
        ld l,a                  ; L = the slot
fillnext:
        ; BREAK (CAPS SHIFT and SPACE), read from the keys: no stock call is allowed while a window is open.
        ld a,CAPSROW
        in a,(KEYPORT)
        ld b,a
        ld a,SPACEROW
        in a,(KEYPORT)
        or b
        rra                     ; carry unless both keys are down
        jr nc,broken
        ld a,l
        ld h,0
        call setslot            ; the slot := bank C
        push bc
        push de
        push hl
        ld h,d
        ld l,0
        ld (hl),e
        ld e,1
        ld bc,$1FFF
fillbank:
        ldir
filled: pop hl
        pop de
        pop bc
        dec c
        ld a,c
        cp VIDEOBANK-1
        jr nz,fillnext
        CLOSEWINDOW
        DONE
broken: CLOSEWINDOW
        GOSTOCK BREAKREPORT

        WINDOWCODE
        FAILURES
        ASSERT $ <= GATE

        include "gate.inc"
        ds $4000-$, $FF
        SAVEBIN "bank-f1.bin", $2000, $2000
