; The only change to the HOME ROM (docs/EXTENSION_ROM.md), from $25DB. Written for TS2068 Hardware Lab (MIT);
; contains no ROM code beyond the calls it has to leave in.
;
; 1. When a CAT, FORMAT, MOVE or ERASE line is ENTERED, the stock ROM skips everything after the comma. A number
;    typed there then never gets the hidden binary copy that running it needs. So the call to "skip the line"
;    becomes a call to "check numbers with commas between them", which adds those copies, as for any other
;    statement. That check does not fit here, so it sits after the stub.
; 2. When one RUNS, the jump to "invalid I/O device", and the code that jump skips, become the way into the
;    extension bank. B holds the command's token and is left alone.
        DEVICE ZXSPECTRUM48
        include "stub.inc"

        org PATCHFROM
        call numbers            ; was: call the routine that skips the rest of the line
        call ENDCHECK           ; unchanged: when entering a line, the statement must end here
        ASSERT $ == WAYIN
        STUB
stubend:
        ; Never run on the way into the bank: by here the bank is in slot 1.
numbers:
        call TEM6
        rst $18                 ; the character after the number
        cp ','
        ret nz
        rst $20                 ; past the comma
        jr numbers
        ASSERT $ <= PATCHEND    ; it must fit what is skipped
        SAVEBIN "stub.bin", PATCHFROM, $-PATCHFROM
