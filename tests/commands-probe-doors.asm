; An extra command bank, for tests/e0-doors.mjs only (step E0 studies; not a feature). The probes' hardware is in the test
; (the test's own door device patches three bytes "JP $2100/$2103/$2106" over stock bytes, as core/command-hw.js does).
;   $2100  the door at W_TAPE ($0068 in the EXROM, which is in chunk 0)
;   $2103  the door at R_TAPE ($00FC in the EXROM)
;   $2106  the door at $146E in HOME (the end of OPCHAN: OPEN # with a name that is not K, S or P)
; MODE ($F030): 0 pass the call on to the EXROM's own tape code, 1 take it (as a file would)
        DEVICE NOSLOT64K
        include "lib.inc"
NOTES     equ $F000
MODE      equ $F030
LOG       equ $F040             ; +0 writes, +1 reads, +2 f4 as met, +3 f4 while paged back, +4 flag of the last write,
                                ; +5 flag of the last read, +6,7 length of the last write, +8 the stack word at the open door
HDR       equ $F100             ; the last header written (17 bytes)
DATA1     equ $F120             ; the first 10 bytes of the last data block written
OPENED    equ $F130             ; +0,1 BC and +2,3 DE as the open door met them, +4,5 the stream pointer
SCRATCH   equ $34
HSR       equ $F4
WBORD     equ $00E5             ; the EXROM's border and BREAK code, where W_TAPE and R_TAPE return to
STRMSAT   equ $5C10

        BANKHEADER names, 1
names:  db 0

        ds $2100-$, $FF
        jp exwrite
        jp exread
        jp opendoor

; Page HOME back into chunk 0 (so that the gate works), keeping the old $F4 in LOG+2. Keeps all but A.
        MACRO HOMEBACK
        in a,(HSR)
        ld (LOG+2),a
        and $FE
        out (HSR),a
        ld (LOG+3),a
        ENDM
        MACRO EXROMBACK
        ld a,(LOG+2)
        out (HSR),a
        ENDM
; Leave without the gate's POP AF: the next instruction is stock's RET at LEAVEAT, which goes to what is on top.
        MACRO GOTO where
        ld hl,where
        push hl
        jp LEAVEAT-6
        ENDM

exwrite:
        di
        push af
        ld a,(MODE)
        or a
        jr nz,.take
        pop af                  ; not taken: do stock's first instructions (return to W_BORD; the count of half cycles)
        ld hl,WBORD
        push hl
        ld hl,$0077             ; and go on at $0077, after the EX AF,AF'
        push hl
        ld hl,$1F80
        bit 7,a
        jr z,.hdr
        ld hl,$0C98
.hdr:   ex af,af'
        jp LEAVEAT-6
.take:  pop af
        push af
        push bc
        push de
        push hl
        ld hl,LOG
        inc (hl)
        ld (LOG+4),a
        ld (LOG+6),de
        HOMEBACK
        CALLSTOCK LEAVEAT       ; the gate works from here: a stock call, with HOME in chunk 0
        pop hl
        pop de
        pop bc
        pop af
        push af
        push bc
        push de
        push hl
        or a
        push ix
        pop hl
        jr nz,.data
        ld de,HDR
        ld bc,17
        ldir
        jr .done
.data:  ld de,DATA1
        ld bc,10
        ldir
.done:  EXROMBACK
        pop hl
        pop de
        pop bc
        pop af
        scf
        GOTO WBORD

exread:
        di
        push af
        ld a,(MODE)
        or a
        jr nz,.take
        pop af                  ; not taken: stock's INC D, EX AF,AF', DEC D; go on at $00FF
        inc d
        ex af,af'
        dec d
        GOTO $00FF
.take:  pop af
        push bc
        push de
        push hl
        push af
        ld hl,LOG+1
        inc (hl)
        ld (LOG+5),a
        HOMEBACK
        CALLSTOCK LEAVEAT
        pop af
        or a
        jr nz,.data
        push ix                 ; a header: the wanted one is the 17 bytes before the buffer; give it back, 10 long
        pop hl
        ld de,-17
        add hl,de
        push ix
        pop de
        ld bc,17
        ldir
        ld (ix+11),10
        ld (ix+12),0
        ld (ix+13),$40
        ld (ix+14),$9C          ; 40000
        jr .done
.data:  push ix                 ; a data block: DE bytes, 1, 2, 3 ...
        pop hl
        ld a,1
.fill:  ld (hl),a
        inc hl
        inc a
        dec de
        ld b,a
        ld a,d
        or e
        ld a,b
        jr nz,.fill
.done:  EXROMBACK
        pop hl
        pop de
        pop bc
        scf
        GOTO WBORD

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
