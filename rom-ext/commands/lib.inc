; What every command bank is built from. BANK (this bank's number) comes from the build.
        include "names-stock.inc"

SELECT    equ $27
DATA      equ $2F
IYDFSZ    equ $31               ; DF_SZ (23659), the lower screen's lines, from IY = 23610
ROMBANK   equ $32               ; the command hardware's switch: the command bank over slot 1, 0 up
LEAVEREG  equ $31
BANKSREG  equ $35
FIRSTBANK equ 0
RETURNDOOR equ $3D00            ; where a stock routine we call returns to: door 2
ENTER     equ $0D
; Channels (channels.inc, in bank 0). Fixed addresses in bank 0, for the hardware and for other banks.
CLOSEENTRY equ $2009            ; the close door's JP comes here (core/command-hw.js CLOSE_ENTRY)
CHANOPEN  equ $200C             ; FARCALL 0,CHANOPEN: put a stream onto a channel of ours
CHANSHUT  equ $200F             ; FARCALL 0,CHANSHUT: close every stream on a channel of ours with letter C
BOX16     equ $2012             ; FARCALL 0,BOX16 and COPY16: *box and *copy in modes 3-6 (step D3), bank F2 hands over
COPY16    equ $2015
CHOUT     equ $3D03             ; a channel record's output and input addresses: the doors (core/command-hw.js)
CHIN      equ $3D06
RECLEN    equ 10                ; a channel record of ours: out, in, letter, driver bank, driver, two bytes
RECLETTER equ 4
RECBANK   equ 5
RECDRIVER equ 6
RECDATA   equ 8
OPOUT     equ 0                 ; what a driver is asked: B on entry
OPIN      equ 1
OPCLOSE   equ 2
; The tape door's entries in bank 3 (core/command-hw.js TAPE_W_ENTRY, TAPE_R_ENTRY), and the way out of the gate that does not go through
; stock's POP AF : RET in chunk 0 (the Extension ROM may be there): the gate's "ld a,LEAVEREG" inside leave. The next fetch is stock's RET at $3045.
TAPEW     equ $2009
TAPER     equ $200C
TAPES     equ $200F
TAPEP     equ $2012
WORDSE    equ $2015             ; the plain words CAT and ERASE (core/command-hw.js WORDS_ENTRY, WORDS_CAT, WORDS_ERASE): the error entry, CAT's class 5, ERASE's class 5
WORDSC    equ $2018
WORDSR    equ $201B
PICOPEN   equ $201E             ; bank 3: a picture (*save/*load ... screen) to or from a file on c: (bank F1 far-calls these; step E4)
PICOUT    equ $2021
PICIN     equ $2024
PICCLOSE  equ $2027
PICDROP   equ $202A
CMDINDEX  equ $33               ; the command hardware's 256 bytes: index (steps itself) and data. Byte 2: 1 while a picture goes to or from a file
CMDDATA   equ $34
OPENENTRY equ $202D             ; bank 3: the OPEN door's entry (core/command-hw.js OPEN_ENTRY) and the driver of a file stream (step E5)
STRDRV    equ $2030
TOKCAT    equ $CF               ; the keyword tokens
TOKERASE  equ $D2
TOKMOVE   equ $D1
TOKFORMAT equ $D0
TOKTO     equ $CC
TOKTHEN   equ $CB
TOKREM    equ $EA
LEAVENOW  equ LEAVEAT-6
; The reports a bank raises itself (the byte after RST 8)
REPORTD   equ $0C               ; "D BREAK - CONT repeats"
REPORTO   equ $17               ; "O Invalid stream"
REPORTF   equ $0E               ; "F Invalid file name"
REPORTJ   equ $12               ; "J Invalid I/O device"
REPORT4   equ $03               ; "4 Out of memory"
REPORTR   equ $1A               ; "R Tape loading error"
STREAMS   equ 19                ; streams -3 to 15 in STRMS
PROTECT   equ $19               ; the window registers (window.inc): protection of the slots
SLOTREG   equ $10               ; + slot number: the low byte
HIGHREG   equ $38               ; + slot number: the high byte, written first
MARGIN    equ 128               ; room kept clear on each side of the stack pointer

; Push a constant, keeping HL and the flags.
        MACRO PUSHC value
        push hl
        ld hl,value
        ex (sp),hl
        ENDM
; Call a stock routine with the whole stock ROM in place. Every register and flag goes in, and comes back as the
; routine left them. An error in the routine goes to stock's handler as usual, without coming here.
        MACRO CALLSTOCK routine
        PUSHC .after
        PUSHC BANK
        PUSHC RETURNDOOR
        PUSHC routine
        jp leave
.after:
        ENDM
; Leave for a stock address.
        MACRO GOSTOCK address
        PUSHC address
        jp leave
        ENDM
; Call a routine in another command bank, which ends with RET. Every register and flag goes in and comes back.
        MACRO FARCALL bank, routine
        PUSHC .after
        PUSHC BANK
        PUSHC tobank            ; the routine returns here: back to this bank
        PUSHC routine
        PUSHC bank
        jp tobank
.after:
        ENDM
; The 8 bytes at the start of every bank. The hardware always enters bank $F0.
        MACRO BANKHEADER table, version
        org $2000
        jp enter
        db "*C", 1, version
        dw table
        ENDM
; Read a numeric expression onto the calculator's stack, with stock's reader. When checking a line it also stores
; the hidden copies of typed numbers. Loses all registers. A call to the one copy in the bank (STOCKSUBS): a
; command reads its numbers at parse time only, and the caller's return address stays under the call.
        MACRO NUMBER
        call number_sub
        ENDM
; A "," must come next; step past it.
        MACRO COMMA
        call comma_sub
        ENDM
; Take the top number off the calculator's stack into A. Reports "B Integer out of range" unless 0-255.
        MACRO TAKEBYTE
        call takebyte_sub
        ENDM
; The one copy of NUMBER, COMMA and TAKEBYTE. Put once in each bank (the stock calls need this bank's number).
        MACRO STOCKSUBS
number_sub:   CALLSTOCK TEM6
        ret
takebyte_sub: CALLSTOCK FP2A            ; carry: 256 or more. NZ: negative
        jp c,outofrange
        jp nz,outofrange
        ret
comma_sub: ld hl,(CHADD)
        ld a,(hl)
        cp ','
        jp nz,nonsense
        rst $20
        ret
        ENDM
; The command is done: on to stock's end of statement, which is on top of the stack.
        MACRO DONE
        jp leave
        ENDM

; "#" must come next; step past it.
        MACRO HASH
        ld hl,(CHADD)
        ld a,(hl)
        cp '#'
        jp nz,nonsense
        rst $20
        ENDM
; Take a whole number -255..255 off the calculator's stack: A = its size, carry if it was negative.
        MACRO TAKESIGNED
        CALLSTOCK FP2A          ; carry: 256 or more. NZ: negative
        jp c,outofrange
        scf
        jr nz,.neg
        ccf
.neg:
        ENDM
