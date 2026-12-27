; check-sc3: probes/sc3-check.asm moved to $D000, so that fpga/store/check.bas can carry it on its tape and call it with USR 53248 (CLEAR 52999). Only ORG, SAVEBIN and these
; first lines differ. Built by fpga/store/owner-check-build.mjs. The original text follows.
; sc3-check: the board check of fpga/SC3_BRIEF.md (F-234): a CPU write to video memory while the engine draws. Mode 4, 100 rounds at 1x and 100 at 8x: clear the whole window, write 16
; bytes into its last row at once, wait for $52, compare. Then a FILL with a write outside its area and its maps: $52 bit 7 must still be 1. The results go on the stock screen (mode 0).
;   "1X WRONG 00000"       bytes lost. 00000 with the fix; more than 0 on a build without it (else this program does not show the fault and must be changed)
;   "8X WRONG 00000 TOP 3" the same at 8x. TOP: register $09, the speed ceiling; 3 = 8x (set it in the boot menu). Below 3 this line was not run at 8x
;   "FILL BUSY 1 KEPT 1"   BUSY 1: the CPU was not held until the FILL's end; KEPT 1: the byte is there
; Build: node probes/build.mjs sc3-check.   Needs the register pair (Classic+* banks) and the SCLD 2. Written for TS2068 Hardware Lab (MIT).

SPEED   equ $08
CEIL    equ $09
SLOT5   equ $15
MODE    equ $41
WBASE   equ $48
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53

ROUNDS  equ 100
LASTROW equ $BE00               ; line 191 of the mode 4 picture: byte 191 x 512 = video bank 11, offset $1E00, seen through slot 5
FILLAT  equ $A000               ; video bank 50: neither picture, nor the FILL's maps (bank 56 up)

        DEVICE ZXSPECTRUM48
        org $D000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: the SCLD 2
        call findpart
        jp nz,absent
        ld bc,MODE*256+4
        call setreg
        ld bc,WSEL*256          ; window 0 is the whole screen
        call setreg
        call frames
        ld bc,SLOT5*256+$E0     ; slot 5 ($A000): video memory from bank $48
        call setreg
        ld bc,WBASE*256+11
        call setreg

        ld a,0
        call rounds
        ld (wrong1),hl
        ld a,3
        call rounds
        ld (wrong8),hl
        ld bc,SPEED*256
        call setreg

        ; FILL from (1, 100) over the cleared picture
        ld bc,CMD*256+1
        call setreg
        call idle
        ld bc,WBASE*256+50
        call setreg
        ld bc,PINDEX*256
        call setreg
        ld a,PDATA
        out (SELECT),a
        ld hl,seed
        ld bc,16*256+DATA
        otir
        ld bc,CMD*256+12
        call setreg
        ld a,$5A
        ld (FILLAT),a
        ld a,CMD
        call getreg
        rlca
        and 1
        ld (fbusy),a
        call idle
        ld a,(FILLAT)
        cp $5A
        ld a,0
        jr nz,.gone
        inc a
.gone:  ld (fkept),a

        ld bc,WBASE*256
        call setreg
        ld bc,SLOT5*256+$FF
        call setreg
        ld bc,MODE*256
        call setreg
        call frames
        call cls
        ld hl,s1
        ld de,$4000
        call print
        ld hl,(wrong1)
        call number5
        ld hl,s8
        ld de,$4040
        call print
        ld hl,(wrong8)
        call number5
        ld hl,st
        call print
        ld a,CEIL
        call getreg
        add a,'0'
        call putc
        ld hl,sf
        ld de,$4080
        call print
        ld a,(fbusy)
        add a,'0'
        call putc
        ld hl,sk
        call print
        ld a,(fkept)
        add a,'0'
        call putc
done:   pop iy
        ret

absent: ld hl,sa
        ld de,$4000
        call print
        jr done

; A: the speed setting. -> HL: the bytes that were not kept in ROUNDS rounds.
rounds: ld c,a
        ld b,SPEED
        call setreg
        ld hl,0
        ld d,ROUNDS
.round: call idle
        ld bc,CMD*256+1         ; clear the window
        call setreg
        ld a,d                  ; the value: $41 to $A4, never the paper
        add a,$40
        ld e,a
        ld bc,LASTROW
        ld a,e
        DUP 16
        ld (bc),a
        inc c
        EDUP
        call idle
        ld bc,LASTROW
.cmp:   ld a,(bc)
        cp e
        jr z,.ok
        inc hl
.ok:    inc c
        ld a,c
        cp 16
        jr nz,.cmp
        dec d
        jr nz,.round
        ret

; Wait until the engine is free ($52 bit 7).
idle:   ld a,CMD
        out (SELECT),a
.busy:  in a,(DATA)
        rla
        jr c,.busy
        ret

frames: ei
        ld b,10
.f:     halt
        djnz .f
        ret

; HL as five digits at screen address DE.
number5:
        ld bc,10000
        call .d
        ld bc,1000
        call .d
        ld bc,100
        call .d
        ld bc,10
        call .d
        ld a,l
        add a,'0'
        jp putc
.d:     ld a,'0'-1
.sub:   inc a
        or a
        sbc hl,bc
        jr nc,.sub
        add hl,bc
        jp putc

seed:   db 1,0,100,0,0,0,0,0,0,0,0,0,0,0,0,0
wrong1: dw 0
wrong8: dw 0
fbusy:  db 0
fkept:  db 0
s1:     db "1X WRONG ",0
s8:     db "8X WRONG ",0
st:     db " TOP ",0
sf:     db "FILL BUSY ",0
sk:     db " KEPT ",0
sa:     db "NO SCLD 2",0

        include "hw.inc"

        SAVEBIN "check-sc3.bin", main, $ - main
