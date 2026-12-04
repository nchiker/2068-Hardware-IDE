; An extra command bank, for tests/e0-doors.mjs only (step E0 study; not a feature). The probe's hardware is in the test
; (the test's own door device patches three bytes "JP $2100" over stock bytes, as core/command-hw.js does).
;   $2100  the door at $146E in HOME (the end of OPCHAN: OPEN # with a name that is not K, S or P)
        DEVICE NOSLOT64K
        include "lib.inc"
SCRATCH   equ $34
OPENED    equ $F130             ; +0,1 BC and +2,3 DE as the open door met them, +4,5 the stream pointer
STRMSAT   equ $5C10

        BANKHEADER names, 1
names:  db 0

        ds $2100-$, $FF
        jp opendoor

; The $146E door: HL = the stream's entry on top of the stack, then 5's return $1461; DE = the string, BC = its length - 1.
opendoor:
        ld (OPENED),bc
        ld (OPENED+2),de
        ld hl,0
        add hl,sp
        ld a,(hl)
        ld (OPENED+4),a
        inc hl
        ld a,(hl)
        ld (OPENED+5),a
        ld a,b
        or a
        jr nz,.pass
        ld a,c
        cp 2
        jr c,.pass              ; a name of 3 or more characters
        ld a,(de)
        or $20
        cp 'c'
        jr nz,.pass
        inc de
        ld a,(de)
        cp ':'
        jr nz,.pass
        pop hl                  ; the stream's entry in STRMS; the return address is under it
        push hl
        ld bc,-STRMSAT
        add hl,bc
        srl h
        rr l
        ld a,l
        sub 3                   ; the stream number
        ld c,'q'
        ld b,BANK
        ld de,driver
        ld hl,0
        FARCALL 0,CHANOPEN
        pop hl                  ; the stream's entry
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = its new offset, which is what stock stores
        dec hl
        DONE                    ; on to $1461, which stores it
.pass:  ld bc,(OPENED)          ; stock's own error
        ld de,(OPENED+2)
        GOSTOCK $146E

; B = OPOUT (A = the character), OPIN or OPCLOSE; HL = the record.
driver: ld c,a
        ld a,b
        cp OPOUT
        jr z,.out
        cp OPIN
        jr z,.in
        ld c,'C'
.out:   ld a,SCRATCH
        out (SELECT),a
        ld a,c
        out (DATA),a
        ret
.in:    or a                    ; no input in the probe: end of file
        ld a,1
        or a
        ret

        STOCKSUBS
codeend:
        ASSERT $ <= GATE

        include "gate.inc"
        ds $4000-$, $FF
        SAVEBIN "commands-probe-doors.bin", $2000, $2000
