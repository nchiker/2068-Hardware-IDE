; What every command bank is built from. BANK (this bank's number) comes from the build.
        include "names-stock.inc"

SELECT    equ $27
DATA      equ $2F
; The DMA (core/dma.js, docs/DMA.md): bank F2's *dma, bank F0's *put and *get.
DMASTAT   equ $F1               ; read: bit 0 MORE; write 1: go
DMAINDEX  equ $F2
DMABYTE   equ $F3               ; 0-11 the transfer (source place, address, target place, address, length, 0), 12 the error
P_STOCK   equ 0                 ; places: the 2068's own RAM, added memory, video memory, fill
P_ADDED   equ 1
P_VIDEO   equ 2
P_FILL    equ 4
; The next bytes written to DATA are the DMA's transfer, from byte 0. Loses A.
        MACRO DMASTART
        ld a,DMAINDEX
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,DMABYTE
        out (SELECT),a
        ENDM
; Go until there is no MORE (the processor stops during each go; interrupts are served between them). Loses A.
        MACRO DMARUN
        ld a,DMASTAT
        out (SELECT),a
.go:    ld a,1
        out (DATA),a
        in a,(DATA)
        rrca
        jr c,.go
        ENDM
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
FNENTRY   equ $2018             ; bank 0: the function door's JP comes here (core/command-hw.js FN_ENTRY; functions.inc)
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
TOUCHHELD equ 32                ; bytes 32-47: touches the chip has told and no program has asked for yet (bank 0: *touch, @touch)
TOUCHMODE equ 48                ; the video mode they belong to; any other value: none count (*mode writes 0)
OPENENTRY equ $202D             ; bank 3: the OPEN door's entry (core/command-hw.js OPEN_ENTRY) and the driver of a file stream (step E5)
STRDRV    equ $2030
NETOPEN   equ $2009             ; bank 4 (the network): OPEN # "w:..." (jumped to), MOVE's source (far calls), and its streams' driver
NETMOPEN  equ $200C
NETPIECE  equ $200F
NETBYTE   equ $2012
NETMSHUT  equ $2015
NETDRV    equ $2018
NETTAPEW  equ $201B             ; SAVE and LOAD "n:" (jumped to, from the tape door), CAT "n:" and FORMAT "n:" (jumped to)
NETTAPER  equ $201E
NETCAT    equ $2021
NETFORMAT equ $2024
NETMDOPEN equ $2027             ; MOVE's destination "n:" (far calls)
NETMPUT   equ $202A
NETMPUTB  equ $202D
NETMSEND  equ $2030
NETTAPE   equ 25                ; the command hardware's byte: 1 while the tape door's file is a program of the network's
TOKCAT    equ $CF               ; the keyword tokens
TOKERASE  equ $D2
TOKMOVE   equ $D1
TOKFORMAT equ $D0
TOKTO     equ $CC
TOKTHEN   equ $CB
TOKREM    equ $EA
LEAVENOW  equ LEAVEAT-6
; The reports a bank raises itself (the byte after RST 8)
REPORT2   equ $01               ; "2 Variable not found"
REPORT3   equ $02               ; "3 Subscript wrong"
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

; Catching an error that stock raises (it never comes back to a bank by itself): ERR_SP is pointed at a frame that returns
; through door 2 (RETURNDOOR) to `recover` in this bank. TRAPERR and UNTRAP lose HL and leave 4 words on the stack between
; them. At `recover` the report is in ERR_NR and the stack holds the old ERR_SP: tidy up (the stack balanced), then RERAISE.
ERRSP     equ $5C3D
; isinput: Z if INPUT is asking the channel: FLAGX bit 5, and the line editor's address on top of the error stack (the
; bit stays set after ON ERR has trapped an error in an input wait). Loses A, HL.
        MACRO ISINPUTSUB
isinput:
        ld a,(FLAGX)
        cpl
        and $20
        ret nz
        ld hl,(ERRSP)
        ld a,(hl)
        cp low EDERROR
        ret nz
        inc hl
        ld a,(hl)
        cp high EDERROR
        ret
        ENDM
PRINTERAT equ 16                ; stream 3's value while it is on the printer (the P record's place in CHANS, plus 1)
        MACRO TRAPERR recover
        ld hl,(ERRSP)
        push hl
        ld hl,recover
        push hl
        ld hl,BANK
        push hl
        ld hl,RETURNDOOR
        push hl
        ld (ERRSP),sp
        ENDM
        MACRO UNTRAP
        pop hl
        pop hl
        pop hl
        pop hl
        ld (ERRSP),hl
        ENDM
        MACRO RERAISE
        pop hl
        ld (ERRSP),hl
        ld sp,hl                ; on top: the handler stock would have gone to
        jp leave
        ENDM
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
; The same three, and more, for the banks whose words games call every frame (F0, F2; step G, docs/STEP_G_PLAN.md): a number that is already
; a whole number is taken and stacked here, without stock's calculator (RST $28 twice or more, about 1,900 T a number instead of 200). Anything
; else (a float, a number too big for 16 bits, too little room) goes to stock's own routine as before, which also reports the errors. Banks F1 and
; F3 keep STOCKSUBS (decision of the step G review: their words are not in loops, and F3 has 232 bytes free).
; A whole number on the calculator's stack is five bytes: 0, the sign (0 or $FF), the low byte, the high byte (two's complement when negative), 0.
;
; What each caller reads after the call (audit by reading every use, F0 and F2). Stock's FP2BC, FP2A and STK_A leave HL, DE and the calculator's
; scratch byte BREG (not compared by tests/fast-numbers) as the calculator left them; no caller reads them (each loads what it needs before
; use). Stock's FP2BC returns BC = the size (the magnitude), A = its low byte, Z = positive, carry = more than 16 bits; its FP2A (so
; TAKEBYTE and takesigned_sub) also carry if 256 or more. The fast paths return the same BC, A, Z and carry.
;   TAKEBYTE      read: A (the value), flags are never read (the next instruction is a cp, ld or push). F0: BANKNUMBER, fill, onepicture, copy16,
;                 spritecmd, hitcmd and others; F2: cls (note at "pop bc": stock's FP2A did not keep C; neither reads it), boxcmd, copycmd,
;                 soundcmd (then dec a, push af, cp 16; the pushed flags land in E, which is not read).
;   take16, signed16 (F0)  read: HL (set from BC by the routine itself); error reports raised here as before. Callers: TAKE16 (box16, copy16),
;                 takeaddr, cameracmd, spritecmd.
;   stka_sub      read: nothing (the next instruction is xor a, ld a, ret or call ends). It keeps A, which stock's STK_A did not.
;   takesigned_sub (F2 *scroll, *pan)  read: A = |d|, carry = negative; as the TAKESIGNED macro. Not the same: Z is set for a negative number too (stock's macro
;                 left NZ); no caller reads it.
;   NUMBER        read: CH_ADD (next instruction is COMMA, `ends`, optnum, a ld hl,(CHADD) or, in soundcmd, bit 7,(iy+1)). Not the same: the fast path returns Z, BC = 0 and DE = the new
;                 STKEND where stock's TEM6 returns NZ and other values; no caller reads them.
; A number whose sign byte is neither 0 nor $FF (only a POKE, or *fetch into b(), makes one), a float, or too little room (RAMTOP - STKEND under 512) is stock's, as before G.
        MACRO STOCKSUBS_FAST
; Room for a few more numbers on the calculator's stack: carry if RAMTOP - STKEND is under 512, or STKEND is above RAMTOP (then stock does it, and reports "4"
; if it must: stock's own test is STKEND + the bytes + 80 against RAMTOP). Not SP: the 2068's machine stack is a fixed place below BASIC.
room_sub:     ld hl,(RAMTOP)
        ld de,(STKEND)
        or a
        sbc hl,de
        ret c
        ld a,h
        cp 2
        ret
; A number that stands in the program (or the typed line) as digits, its hidden $0E and five bytes, and then "," ":" or ENTER, read when the
; statement runs: its five bytes are copied to the stack, as stock's reader does (stock's EXPRN searches two tables and calls the calculator
; for it: about 3,270 T a number, against about 340 here). CH_ADD goes to the next character and FLAGS bit 6 says "a number", as stock leaves
; them. Everything else goes to stock's TEM6: a check pass (FLAGS bit 7 clear: it stores the hidden numbers), a sign, a variable, a bracket, an
; operator, a space after the number, a text that is not digits "." and E (a sign only just after E), a number with no $0E, too little room.
number_sub:
        bit 7,(iy+1)
        jr z,number_sub_stock
        call room_sub
        jr c,number_sub_stock
        ld hl,(CHADD)
        ld a,(hl)
        cp '.'
        jr z,.body
        sub '0'
        cp 10
        jr nc,number_sub_stock
.body:  ld d,0                  ; D = 1 when the character before was an E
.next:  inc hl
        ld a,(hl)
        cp $0E
        jr z,.found
        ld e,d
        ld d,0
        cp '.'
        jr z,.next
        cp '+'
        jr z,.sign
        cp '-'
        jr z,.sign
        cp 'E'
        jr z,.e
        cp 'e'
        jr z,.e
        sub '0'
        cp 10
        jr c,.next
        jr number_sub_stock
.e:     ld d,1
        jr .next
.sign:  ld a,e
        or a
        jr nz,.next
        jr number_sub_stock
.found: inc hl                  ; HL = the five bytes
        ld d,h
        ld e,l
        ld bc,5
        add hl,bc
        ld a,(hl)               ; what follows the number
        cp ','
        jr z,.take
        cp ':'
        jr z,.take
        cp ENTER
        jr nz,number_sub_stock
.take:  ex de,hl                ; HL = the five bytes
        ld de,(STKEND)
        ldir                    ; DE = the new end of the stack, HL = what follows the number
        ld (STKEND),de
        ld (CHADD),hl
        set 6,(iy+1)            ; a number
        ld a,(hl)               ; A = that character, as stock leaves it
        ret
number_sub_stock: CALLSTOCK TEM6
        ret
; A whole number 0-255 on the calculator's stack: A (and BC = 0:A, Z, NC), else stock's FP2A, which reports.
takebyte_sub:
        ld hl,(STKEND)
        ld bc,-5
        add hl,bc
        ld a,(hl)
        or a
        jr nz,takebyte_sub_stock
        inc hl
        ld a,(hl)
        or a
        jr nz,takebyte_sub_stock
        inc hl
        ld c,(hl)
        inc hl
        ld a,(hl)
        or a
        jr nz,takebyte_sub_stock
        dec hl
        dec hl
        dec hl
        ld (STKEND),hl
        ld a,c
        ld b,0
        ret
takebyte_sub_stock: CALLSTOCK FP2A          ; carry: 256 or more. NZ: negative
        jp c,outofrange
        jp nz,outofrange
        ret
; Stock's FP2BC with a whole number done here: BC = its size, A = its low byte, Z if positive, NC.
fp2bc_sub:
        ld hl,(STKEND)
        ld bc,-5
        add hl,bc
        ld a,(hl)
        or a
        jr nz,fp2bc_sub_stock
        inc hl
        ld a,(hl)               ; the sign byte: stock looks at its bit 7 and a POKEd number can have any; only 0 and $FF are done here
        inc a
        cp 2
        jr nc,fp2bc_sub_stock
        dec a
        dec hl
        ld (STKEND),hl
        inc hl
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        or a                    ; Z if positive; NC
        jr z,.size
        ld a,c                  ; negative: the size is the two's complement (no flag changes below)
        cpl
        ld c,a
        ld a,b
        cpl
        ld b,a
        inc bc
.size:  ld a,c
        ret
fp2bc_sub_stock: CALLSTOCK FP2BC
        ret
; A on the calculator's stack as a whole number (stock's STK_A), A kept.
stka_sub:
        push af
        call room_sub
        jr c,stka_sub_stock
        ld hl,(STKEND)
        ld (hl),0
        inc hl
        ld (hl),0
        inc hl
        pop af
        ld (hl),a
        inc hl
        ld (hl),0
        inc hl
        ld (hl),0
        inc hl
        ld (STKEND),hl
        ret
stka_sub_stock: pop af
        CALLSTOCK STKA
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
        MACRO TAKESIGNEDSUB     ; in F2 only (its *scroll and *pan call it), after STOCKSUBS_FAST
; A whole number -255..255 off the stack as TAKESIGNED does: A = its size, carry if negative; "B" for a bigger one.
takesigned_sub:
        call fp2bc_sub
        jp c,outofrange
        ld a,b
        jr nz,.neg
        or a
        jp nz,outofrange
        ld a,c
        ret                     ; positive: NC
.neg:   or a
        jp nz,outofrange
        ld a,c
        scf
        ret
        ENDM
; The same where STOCKSUBS_FAST is in the bank (F2).
        MACRO TAKESIGNED_FAST
        call takesigned_sub
        ENDM
