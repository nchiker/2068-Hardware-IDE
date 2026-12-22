; scld2-speed: the speed test of the connected SCLD 2 (mode 4, 512 x 192 dots in 256 colours, 1x): 2,048 letters (command 10) and 32 boxes over the whole picture (command 4), each timed in frames by the chip's own
; frame counter (register $65), then the two counts on the stock screen. Run it in the simulator and on the hardware and compare the frames: fewer is faster.  Written for TS2068 Hardware Lab (MIT).
; Build: node probes/build.mjs scld2-speed.   Needs the register pair switched on (Classic+* banks) and the SCLD 2.

MODE    equ $41
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53
RINDEX  equ $54
RDATA   equ $55
FRAMES  equ $65

LETTERS equ 2048
FILLS   equ 32

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: the SCLD 2
        call findpart
        jp nz,absent
        ld bc,MODE*256+4
        call setreg
        ld bc,WSEL*256          ; window 0 is the whole screen
        call setreg
        ld bc,RINDEX*256+6      ; its ink: colour 5
        call setreg
        ld bc,RDATA*256+5
        call setreg

        call idle
        ld a,FRAMES
        call getreg
        ld (t0),a
        ld hl,LETTERS
        ld de,0                 ; D = row, E = column
.letter:
        push hl
        push de
        ld bc,PINDEX*256+16
        call setreg
        ld a,PDATA
        out (SELECT),a
        ld hl,pattern
        ld bc,8*256+DATA
        otir
        pop de
        ld a,e
        out (DATA),a            ; 24: column
        ld a,d
        out (DATA),a            ; 25: row
        ld a,15
        out (DATA),a            ; 26: ink
        xor a
        out (DATA),a            ; 27: paper
        out (DATA),a            ; 28: flags
        ld bc,CMD*256+10
        call setreg
        inc e
        ld a,e
        cp 64
        jr c,.same
        ld e,0
        inc d
        ld a,d
        cp 24
        jr c,.same
        ld d,0
.same:  pop hl
        dec hl
        ld a,h
        or l
        jr nz,.letter
        call idle
        ld a,FRAMES
        call getreg
        ld hl,t0
        sub (hl)
        ld (letterf),a

        ld a,FRAMES
        call getreg
        ld (t0),a
        ld a,FILLS
.fill:  push af
        ld bc,PINDEX*256
        call setreg
        ld a,PDATA
        out (SELECT),a
        ld hl,whole
        ld bc,16*256+DATA
        otir
        ld bc,CMD*256+4
        call setreg
        pop af
        dec a
        jr nz,.fill
        call idle
        ld a,FRAMES
        call getreg
        ld hl,t0
        sub (hl)
        ld (fillf),a

        ld bc,MODE*256          ; the stock screen
        call setreg
        call cls
        ld hl,s1
        ld de,$4000
        call print
        ld hl,s2
        ld de,$4040
        call print
        ld a,(letterf)
        ld de,$4054
        call number
        ld hl,s3
        ld de,$4060
        call print
        ld a,(fillf)
        ld de,$4074
        call number
        ld hl,s4
        ld de,$40A0
        call print
        pop iy
        ret

absent: ld hl,nomsg
        ld de,$4000
        call print
        pop iy
        ret

idle:   ld a,CMD
        out (SELECT),a
.busy:  in a,(DATA)
        and $80
        jr nz,.busy
        ret

pattern: db $3C,$42,$A5,$81,$A5,$99,$42,$3C
whole:   dw 0,0,512,192,0,0,0,0
s1:      db "SCLD 2 SPEED, MODE 4, AT 1X",0
s2:      db "2048 LETTERS, FRAMES",0
s3:      db "32 FULL BOXES,FRAMES",0
s4:      db "A FRAME IS 1/60 SECOND.",0
nomsg:   db "NO SCLD 2 FITTED",0

t0:      db 0
letterf: db 0
fillf:   db 0

        include "hw.inc"
        SAVEBIN "scld2-speed.bin", main, $-main
