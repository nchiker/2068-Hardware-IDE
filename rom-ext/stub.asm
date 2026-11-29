; The only change to the HOME ROM: bytes from $25E1, replacing the jump that sends CAT, FORMAT, MOVE and ERASE to
; "invalid I/O device" and the code that jump skips (docs/EXTENSION_ROM.md). B holds the command's token and is
; left alone. Written for TS2068 Hardware Lab (MIT); contains no ROM code.
        DEVICE ZXSPECTRUM48
        include "stub.inc"

        org WAYIN
        STUB
        ASSERT $ <= PATCHEND    ; it must fit what is skipped
        SAVEBIN "stub.bin", WAYIN, $-WAYIN
