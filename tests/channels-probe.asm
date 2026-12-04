; A command bank for tests/channels.mjs only: a test channel "t" whose driver is in this bank.
;   *tchan n     stream n (0-15) onto a new channel "t"
; The driver writes each character it is given to the command hardware's 256 bytes (register $34), from 0 up, and
; "C" when it is closed. Asked for input, it gives "HI", ENTER, then end of file.
        DEVICE NOSLOT64K
        include "lib.inc"
SCRATCH   equ $34               ; the command hardware's 256 bytes: data, stepping on

        BANKHEADER names, 1
names:  db "tchan",0
        dw tchan
        db "terr",0
        dw terr
        db 0

; *terr: report "B Integer out of range" with a plain RST 8, from inside this bank (the error door must put slot 1
; and the chosen register back).
terr:   call ends
        ld a,SCRATCH            ; leave a chosen register the gate did not choose
        out (SELECT),a
        rst $08
        db $0A

tchan:  NUMBER
        call ends
        TAKEBYTE
        cp 16
        jp nc,outofrange
        ld c,'t'
        ld b,BANK
        ld de,driver
        ld hl,0
        FARCALL 0,CHANOPEN
        DONE

; B = OPOUT (A = the character), OPIN or OPCLOSE; HL = the record.
driver: ld c,a
        ld a,b
        cp OPOUT
        jr z,.out
        cp OPIN
        jr z,.in
        ld c,'C'                ; closed
.out:   ld a,SCRATCH
        out (SELECT),a
        ld a,c
        out (DATA),a
        ret
.in:    ld de,RECDATA
        add hl,de
        ld a,(hl)               ; how many characters given so far
        inc (hl)
        cp 3
        jr nc,.end
        ld e,a
        ld d,0
        ld hl,reply
        add hl,de
        ld a,(hl)
        scf                     ; a character
        ret
.end:   ld a,1
        or a                    ; no carry, NZ: end of file
        ret
reply:  db "HI",ENTER

        STOCKSUBS
        FAILURES
        ASSERT $ <= GATE
        include "gate.inc"
        ds $4000-$, $FF
        SAVEBIN "channels-probe.bin", $2000, $2000
