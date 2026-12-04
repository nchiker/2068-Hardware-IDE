; Windows in modes 3-6 (step D4): what bank F0's *window and bank F1's *cls, *scroll and *pan share: the chip's names and
; its register set, window and window records, as in bank F2 (which is full). The names of F0 and F1 come before F2's (the first
; bank with a name wins); modes 0-2 are handed over to bank F2's own commands, untouched (a jump through the gate; F2_WINDOW
; and so on come from the build). The including bank defines VMODE, VREGSET, VPINDEX, VPDATA and ATTRP. In modes 3-6 a window is up to 64 x 24 or 64 x 48 cells, so sizes in pixels need 16 bits.
VCOMMAND  equ $52
VWINDOW   equ $53
VRINDEX   equ $54
VRDATA    equ $55
CLEARCMD  equ 1
BOXCMD    equ 4
COPYCMD   equ 5
R_LEFT    equ 0                 ; window record bytes (as bank F2)
R_TOP     equ 1
R_WIDTH   equ 2
R_HEIGHT  equ 3
R_COL     equ 4
R_ROW     equ 5
BIGCOLS   equ 64
SMALLROWS equ 24                ; modes 3 and 4; modes 5 and 6 have 48

; Modes 0-2: on to bank F2's command (a tail jump: it ends the statement). Modes 3-6: carry on here.
        MACRO BIGONLY f2entry
        ld a,VMODE
        call getreg
        cp 3
        jr nc,.big
        PUSHC f2entry
        PUSHC 2
        jp tobank
.big:
        ENDM
; Push the word at (IX+off), keeping HL's use: it loads HL.
        MACRO PUSHIX off
        ld l,(ix+off)
        ld h,(ix+off+1)
        push hl
        ENDM

; ---- the chip, as in bank F2 -----------------------------------------------------------------------------------------
; Use the ROM's register set, window A. Out: D = the program's register set, for chipoff. Keeps E, H, L.
chipon: push bc
        ld c,a
        ld a,VREGSET
        call getreg
        ld d,a
        push bc
        ld bc,VREGSET*256+1
        call setreg
        pop bc
        ld b,VWINDOW
        call setreg
        pop bc
        ret
chipoff:
        push bc
        ld bc,VWINDOW*256+0
        call setreg
        ld b,VREGSET
        ld c,d
        call setreg
        pop bc
        ret
; A := byte A of the selected window's record. Keeps BC, DE, HL.
recget: push bc
        ld b,VRINDEX
        ld c,a
        call setreg
        ld a,VRDATA
        call getreg
        pop bc
        ret
; A := record byte A times 8, in HL. Keeps BC, DE.
recpx:  call recget
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ret
; Command A for the selected window. Keeps BC, DE, HL.
chipcmd:
        push bc
        ld b,VCOMMAND
        ld c,a
        call setreg
        pop bc
        ret
