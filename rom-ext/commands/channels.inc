; Channels (docs/MACHINE_PLAN.md 2.9; docs/CHANNELS_REVIEW.md): the part of command bank 0 that runs channels of
; ours. Written for TS2068 Hardware Lab (MIT).
;
; A channel of ours is a record of RECLEN bytes in stock's CHANS area, inserted just before the $80 that ends it:
;   +0 output address = CHOUT ($3D03), +2 input address = CHIN ($3D06): the door part brings bank 0 in there;
;   +4 its letter (never K, S or P); +5 the bank of its driver; +6 the driver's address; +8 two bytes for the driver.
; A stream holds the record's offset in CHANS plus 1, as stock's do. Records are found from CURCHL, never kept as
; addresses (CHANS moves).
; A DRIVER is called in its own bank with B = OPOUT (A = the character), OPIN or OPCLOSE, and HL = its record. It
; may change AF, BC, DE, HL (for OPOUT bank 0 puts A back and clears carry afterwards, as PRINT needs); it must
; keep IX, IY, the alternate registers (the caller's BASIC state is there), and
; must not use RST $10 or report an error while its bank is in (leave first). OPIN: carry and A = a character; no
; carry and Z = none yet; no carry and NZ = end of file. It returns with RET.

; At $3D03 and $3D06 (the doors): a character for, or from, the current channel.
; After a character out, A is as it came and carry is clear, whatever the driver did: PRINT tests carry after a colour
; item's last byte (CALL $239C : RET NC at $21C3; found with the window driver).
chanout:
        push af
        ld b,OPOUT
        ld hl,(CURCHL)
        call chandriver
        pop af
        and a
        jp leave
chanin: ld b,OPIN
chanuse:
        ld hl,(CURCHL)
        call chandriver
        jp leave                ; back to the ROM with A and the flags as the driver left them

; Call the driver of the record at HL, with A and B as they are and HL = the record. Returns what the driver returns.
chandriver:
        push hl
        ld de,RECBANK
        add hl,de
        ld c,(hl)               ; C = the driver's bank
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the driver
        pop hl
        inc c
        dec c
        jr nz,.far              ; the driver is in this bank (0): jump to it, its RET returns to our caller
        push de
        ret
.far:   PUSHC .back             ; a far call: back here, in this bank, by way of tobank
        PUSHC BANK
        PUSHC tobank
        push de
        ld e,c
        ld d,0
        push de
        jp tobank
.back:  ret

; At CLOSEENTRY, by the close door at $13CD: stock's CLOSE has found the stream's record. C = its letter, DE = the
; record + 4; under the return address, the stream's entry in STRMS.
chanclose:
        ld a,c
        cp 'K'
        jr z,.stock
        cp 'S'
        jr z,.stock
        cp 'P'
        jr z,.stock
        ex de,hl
        ld de,-RECLETTER
        add hl,de               ; HL = the record
        ld a,(hl)               ; ours only if its output address is our door; a channel some machine code made
        cp low CHOUT            ; is just closed (stock would search its table past the end: ROM_BUGS.md 33)
        jr nz,.plain
        inc hl
        ld a,(hl)
        dec hl
        cp high CHOUT
        jr nz,.plain
        call chanfree
.plain: GOSTOCK CLOSTR          ; as stock's own close: then RSTSTR closes the stream
.stock: ld hl,CSTRTA            ; what the door's bytes replaced
        GOSTOCK CLOSEGOON

; The record at HL goes: its driver is told, it is deleted from CHANS, and every stream above it moves down with
; it. The stream that used it is left for the caller.
chanfree:
        push hl
        ld b,OPCLOSE
        xor a
        call chandriver
        pop hl
        push hl
        ld bc,RECLEN
        CALLSTOCK DELREC
        pop hl
        ld de,(CHANS)
        or a
        sbc hl,de
        inc hl
        ex de,hl                ; DE = the stream value that meant this record
        ld hl,STRMS
        ld b,STREAMS
.fix:   push bc
        ld c,(hl)
        inc hl
        ld b,(hl)               ; BC = this stream's value; HL at its high byte
        bit 7,b
        jr nz,.keep             ; a Timex bank's channel (SYSCON): not in CHANS
        push hl
        ld h,b
        ld l,c
        or a
        sbc hl,de
        pop hl
        jr c,.keep
        jr z,.keep
        push hl
        ld hl,-RECLEN
        add hl,bc
        ld b,h
        ld c,l
        pop hl
        ld (hl),b
        dec hl
        ld (hl),c
        inc hl
.keep:  inc hl
        pop bc
        djnz .fix
        ret

; At CHANOPEN (a far call from any bank): put stream A (0-15) onto a new channel of ours. C = its letter, B = the
; driver's bank, DE = the driver, HL = the driver's two bytes. A stream already on a channel of ours is closed first
; (its driver is told); one on K, S or P, or on a Timex bank's channel, is refused ("J Invalid I/O device"), but stream 3 still on the printer.
chanopen:
        push hl                 ; the driver's two bytes
        push de                 ; the driver
        push bc                 ; the letter and the bank
        add a,3
        add a,a
        ld e,a
        ld d,0
        ld hl,STRMS
        add hl,de               ; HL = the stream's entry in STRMS
        push hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld a,d
        or e
        jr z,.free
        ld a,l                  ; stream 3 still on the printer: it may go to a file (step S); HL = its entry + 1
        cp low (STRMS+13)
        jr nz,.used
        ld a,e
        cp PRINTERAT
        jr nz,.used
        ld a,d
        or a
        jr z,.free
.used:  bit 7,d
        jp nz,refused
        ld hl,(CHANS)
        add hl,de
        dec hl                  ; HL = the record it uses
        push hl
        ld de,RECLETTER
        add hl,de
        ld a,(hl)
        pop hl
        cp 'K'
        jp z,refused
        cp 'S'
        jp z,refused
        cp 'P'
        jp z,refused
        call chanfree
.free:  ld hl,(PROG)
        dec hl                  ; the $80 that ends CHANS: the record goes in front of it
        ld bc,RECLEN
        CALLSTOCK INSERT        ; returns HL = one before the room made
        inc hl
        pop de                  ; DE = the stream's entry in STRMS
        push hl
        ld bc,(CHANS)
        or a
        sbc hl,bc
        inc hl
        ex de,hl
        ld (hl),e
        inc hl
        ld (hl),d               ; the stream uses the record from now on
        pop hl
        ld (hl),low CHOUT
        inc hl
        ld (hl),high CHOUT
        inc hl
        ld (hl),low CHIN
        inc hl
        ld (hl),high CHIN
        inc hl
        pop bc
        ld (hl),c               ; the letter
        inc hl
        ld (hl),b               ; the driver's bank
        inc hl
        pop de
        ld (hl),e
        inc hl
        ld (hl),d               ; the driver
        inc hl
        pop de
        ld (hl),e
        inc hl
        ld (hl),d               ; its two bytes
        ret

; At CHANSHUT (a far call from any bank): every stream on a channel of ours whose letter is C is closed: its driver is
; told, its record deleted, the stream closed (*mode closes windows this way).
chanshut:
        ld b,0                  ; B = the stream's place in STRMS, 0 up
.next:  push bc
        ld a,b
        add a,a
        ld e,a
        ld d,0
        ld hl,STRMS
        add hl,de               ; HL = its entry
        ld e,(hl)
        inc hl
        ld d,(hl)
        dec hl
        ld a,d
        or e
        jr z,.on
        bit 7,d
        jr nz,.on
        push hl
        ld hl,(CHANS)
        add hl,de
        dec hl                  ; HL = the record
        ld a,(hl)
        cp low CHOUT
        jr nz,.notours
        push hl
        ld de,RECLETTER
        add hl,de
        ld a,(hl)
        pop hl
        cp c
        jr nz,.notours
        call chanfree
        pop hl
        xor a
        ld (hl),a
        inc hl
        ld (hl),a               ; the stream is closed
        jr .on
.notours:
        pop hl
.on:    pop bc
        inc b
        ld a,b
        cp STREAMS
        jr c,.next
        ret
