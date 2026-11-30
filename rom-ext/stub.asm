; The only change to the HOME ROM (docs/EXTENSION_ROM.md), from $25DB. Written for TS2068 Hardware Lab (MIT);
; contains no ROM code beyond the one call it has to leave in the middle.
;
; 1. When a CAT, FORMAT, MOVE or ERASE line is ENTERED, the stock ROM skips everything after the comma. A number
;    typed there then never gets the hidden binary copy that running it needs. So the call to "skip the line"
;    becomes a call to "check a numeric expression", which adds those copies, as for any other statement.
; 2. When one RUNS, the jump to "invalid I/O device", and the code that jump skips, become the way into the
;    extension bank. B holds the command's token and is left alone.
        DEVICE ZXSPECTRUM48
        include "stub.inc"

        org PATCHFROM
        call TEM6               ; was: call the routine that skips the rest of the line
        call ENDCHECK           ; unchanged: when entering a line, the statement must end here
        ASSERT $ == WAYIN
        STUB
        ASSERT $ <= PATCHEND    ; it must fit what is skipped
        SAVEBIN "stub.bin", PATCHFROM, $-PATCHFROM
