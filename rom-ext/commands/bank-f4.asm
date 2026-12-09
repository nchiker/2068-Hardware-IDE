; Command bank $F4: the network (step N; docs/NETWORK.md, docs/NETWORK_PLAN.md). Written for TS2068 Hardware Lab (MIT).
; "w:host/path" is the web (read only); "n:2" is machine 2, "n:0" all of them.
;
; The doors and the words are bank F3's (the storage bank): it comes here for a "w:" or "n:" name from its OPEN door, its
; tape door (SAVE, LOAD, VERIFY, MERGE "n:"), CAT, FORMAT and MOVE. Registers $D0-$DF: core/net-part.js.
; OPEN # uses handles 0-2. MOVE and the tape door share handle 3 and free it before each use, so what stock stops (a
; "scroll?" answered N) leaves nothing that stays taken; a MOVE with "w:" or "n:" therefore forgets a received program not
; yet wholly loaded. The program's chosen handle is kept and put back. BREAK is stock's (CAPS SHIFT + SPACE) for streams,
; CAT and MOVE, and SPACE alone in the tape door, as for c:.
        DEVICE NOSLOT64K
        include "lib.inc"
        include "tapefile.inc"

NET_VER    equ $D0
NET_STAT   equ $D1
NET_CMD    equ $D2
NET_ERR    equ $D3
NET_HANDLE equ $D4
NET_AVL    equ $D5
NET_AVH    equ $D6
NET_DATA   equ $D7
NET_NUMBER equ $D8
NET_XOR    equ $D9
B_ERROR    equ 1                ; status bits
B_END      equ 2
B_OPEN     equ 5
NC_RAW     equ 1                ; commands
NC_TEXT    equ 2
NC_LINK    equ 3
NC_SEND    equ 4
NC_RECEIVE equ 5
NC_CLOSE   equ 6
NC_ABORT   equ 7
NC_LIST    equ 8
NC_DROP    equ 9
NC_FILE    equ 10
NE_NOTFOUND equ 2               ; error codes that are not J
NE_TOOBIG  equ 4
NSAVED     equ 23               ; the command hardware's bytes: the program's chosen handle, and the handle being opened
NCUR       equ 24
NCOUNT     equ 26               ; CAT "n:": how many numbers, kept from byte NLIST
NLIST      equ 64
NETLETTER  equ 'N'              ; the channel's letter
OWNH       equ 3                ; MOVE's handle and the tape door's

        BANKHEADER names, 1
        ASSERT $ == NETOPEN
        jp openweb
        ASSERT $ == NETMOPEN
        jp moveopen
        ASSERT $ == NETPIECE
        jp movepiece
        ASSERT $ == NETBYTE
        jp movebyte
        ASSERT $ == NETMSHUT
        jp moveshut
        ASSERT $ == NETDRV
        jp netdrv
        ASSERT $ == NETTAPEW
        jp tapesave
        ASSERT $ == NETTAPER
        jp tapeload
        ASSERT $ == NETCAT
        jp netcat
        ASSERT $ == NETFORMAT
        jp netformat
        ASSERT $ == NETMDOPEN
        jp movedest
        ASSERT $ == NETMPUT
        jp moveput
        ASSERT $ == NETMPUTB
        jp moveputb
        ASSERT $ == NETMSEND
        jp movesend
names:  db 0                    ; no "*" words

; ---- small things ----------------------------------------------------------------------------------------------------
; The command hardware's bytes. getvar: B = index, out A. putvar: B = index, C = value.
getvar: ld a,CMDINDEX
        out (SELECT),a
        ld a,b
        out (DATA),a
        ld a,CMDDATA
        out (SELECT),a
        in a,(DATA)
        ret
putvar: ld a,CMDINDEX
        out (SELECT),a
        ld a,b
        out (DATA),a
        ld a,CMDDATA
        out (SELECT),a
        ld a,c
        out (DATA),a
        ret
; Is the network part fitted? Z if so.
fitted: ld a,NET_VER
        call getreg
        cp 1
        ret
; The program's chosen handle kept; and put back. Lose A, BC.
nsave:  ld a,NET_HANDLE
        call getreg
        ld c,a
        ld b,NSAVED
        jp putvar
nrest:  ld b,NSAVED
        call getvar
        ld c,a
        ld b,NET_HANDLE
        jp setreg
nchoose: ld c,a                 ; choose handle A. Loses A, BC.
        ld b,NET_HANDLE
        jp setreg
ncmd:   ld c,a                  ; command A on the chosen handle. Loses A, BC.
        ld b,NET_CMD
        jp setreg
; Carry if CAPS SHIFT and SPACE are down. Loses A.
isbreak:
        ld a,$7F
        in a,($FE)
        rra
        jr c,.no
        ld a,$FE
        in a,($FE)
        rra
        jr c,.no
        scf
        ret
.no:    or a
        ret
; Wait while the chosen handle is BUSY. BREAK: carry and A = D. Else no carry.
nwait:  ld a,NET_STAT
        call getreg
        rra
        ret nc
        call isbreak
        jr nc,nwait
        ld a,REPORTD
        ret
; The chosen handle's error as a report: carry and A, or no carry. 2 not found F, 4 too big "4", the others J.
ncheck: ld a,NET_STAT
        call getreg
        and 1 << B_ERROR
        ret z
        ld a,NET_ERR
        call getreg
        cp NE_NOTFOUND
        ld a,REPORTF
        jr z,.k
        ld a,NET_ERR
        call getreg
        cp NE_TOOBIG
        ld a,REPORT4
        jr z,.k
        ld a,REPORTJ
.k:     scf
        ret
; How many bytes can be read: BC; Z if none. Loses A.
navail: ld a,NET_AVL
        call getreg
        ld c,a
        ld a,NET_AVH
        call getreg
        ld b,a
        or c
        ret
; As nwait; at BREAK a link gives up what it was sending or waiting for, and stays open.
nwaitd: call nwait
        ret nc
        ld a,NC_DROP
        call ncmd
        ld a,REPORTD
        scf
        ret
; The chosen handle's status says no error and not busy: wait, then check. Carry and A = the report.
nfinish:
        call nwaitd
        ret c
        jr ncheck
; Our handle chosen, the program's kept. Keeps DE, HL; loses A, BC.
nours:  call nsave
        ld a,OWNH
        jp nchoose
; The program's handle back, keeping A and the flags.
nback:  push af
        call nrest
        pop af
        ret
; A program of the network's that is the tape is forgotten (our handle is wanted).
forget: ld b,NETTAPE
        call getvar
        or a
        ret z
        ld b,MODE
        ld c,0
        call putvar
        ld b,NETTAPE
        jp putvar
; HL = an address (after "w:" or "n:"), C = its length (1 or more), A = the open command: open it on the chosen handle and wait.
; Out: no carry if open; else carry and A = the report. Loses BC, HL.
nopen:  push af
        push bc
        ld a,NC_ABORT           ; whatever the handle held, and any bytes of an address left over
        call ncmd
        pop bc
        ld a,NET_DATA
        out (SELECT),a
        ld b,c
        ld c,DATA
        otir
        xor a
        out (DATA),a
        pop af
        call ncmd
        call nwait
        jp nc,ncheck
        ld a,NC_ABORT           ; BREAK: given up
        call ncmd
        ld a,REPORTD
        scf
        ret

; Z if INPUT is asking: FLAGX bit 5, and the line editor's address on top of the error stack (the bit stays set after
; ON ERR has trapped an error in an input wait). Loses A, HL.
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

; ---- OPEN #n,"w:address" and "n:number" ---------------------------------------------------------------------------------
; From bank F3's OPEN door: HL = the text, C = its length (3 or more); on the stack the four registers the door saved,
; then the stream's place in STRMS. A stream already in use: stock's O (its own OPEN # report). A fourth web stream: J.
openweb:
        push hl
        ld hl,10                ; past this and the four registers
        add hl,sp
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the stream's place
        ex de,hl
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = its value, HL = its entry + 1
        ld a,d
        or e
        jr z,.isfree
        ld a,l                  ; stream 3 still on the printer takes "n:" (step S: LPRINT to another machine)
        cp low (STRMS+13)
        jp nz,.stockp
        ld a,e
        cp PRINTERAT
        jp nz,.stockp
        ld a,d
        or a
        jp nz,.stockp
        pop hl
        ld a,(hl)
        or $20
        cp 'n'
        jp nz,.stock
        push hl
.isfree: pop hl
        call fitted
        jp nz,.nodev
        ld a,(hl)
        or $20
        cp 'n'
        ld d,NC_LINK
        jr z,.kind
        ld d,NC_TEXT
.kind:  inc hl
        inc hl
        dec c
        dec c
        push hl
        push bc
        push de
        call nsave
        ld e,0
.find:  ld a,e
        call nchoose
        ld a,NET_STAT
        call getreg
        bit B_OPEN,a
        jr z,.got
        inc e
        ld a,e
        cp OWNH
        jr nz,.find
        pop de
        ld a,REPORTJ
        jr .fail
.got:   ld c,e
        ld b,NCUR
        call putvar
        pop de
        pop bc
        pop hl
        ld a,d
        call nopen
        jr c,.fail
        TRAPERR .nochan         ; no room for the channel ("4"): the handle is given up
        ld hl,16                ; the stream's place, past the trap and the four registers
        add hl,sp
        ld e,(hl)
        inc hl
        ld d,(hl)
        ex de,hl
        ld de,STRMS
        or a
        sbc hl,de               ; 2 * (stream + 3)
        ld a,l
        srl a
        sub 3                   ; the stream, 0-15
        push af
        ld b,NCUR
        call getvar
        ld l,a
        ld h,0                  ; HL = the driver's two bytes: the handle
        pop af
        ld bc,BANK*256+NETLETTER
        ld de,NETDRV
        FARCALL 0,CHANOPEN
        UNTRAP
        call nrest
        ld hl,8
        add hl,sp
        ld sp,hl                ; the four registers off
        pop hl                  ; the stream's place
        ld e,(hl)
        inc hl
        ld d,(hl)
        dec hl                  ; as OPCHAN leaves it for its caller at $1461
        DONE
.fail:  push af
        call nrest
        pop af
        ld l,a
        GOSTOCK RAISE
.nochan:
        ld b,NCUR
        call getvar
        call nchoose
        ld a,NC_ABORT
        call ncmd
        call nrest
        RERAISE
.nodev: ld l,REPORTJ
        GOSTOCK RAISE
.stockp: pop hl
.stock: pop hl
        pop de
        pop bc
        pop af
        GOSTOCK IOERRAT

; The driver of a web or link stream (bank 0's channels.inc): B = OPOUT (A = the character), OPIN or OPCLOSE, HL = the record.
netdrv: ld c,a
        ld de,RECDATA
        add hl,de
        ld e,(hl)               ; E = the handle
        ld d,c                  ; D = the character
        ld a,b
        cp OPCLOSE
        jr z,.close
        cp OPIN
        jr z,.in
        call nsave              ; PRINT #: a byte; ENTER sends a link's line, which is waited for (to the web: J)
        ld a,e
        call nchoose
        ld a,NET_DATA
        out (SELECT),a
        ld a,d
        out (DATA),a
        call nfinish
        jp c,.fail
        jp nrest
.close: call nsave              ; a link sends what is left and its end mark. Not delivered (J), or BREAK (D): the
        ld a,e                  ; report, and the stream stays; CLOSE # again closes it without a word
        call nchoose
        ld a,NET_STAT
        call getreg
        bit B_OPEN,a
        jr z,.shut
        ld a,NC_CLOSE
        call ncmd
        call nfinish
        jr c,.fail
.shut:  jp nrest
.in:    call nsave
        ld a,e
        call nchoose
        call isinput
        jr nz,.look             ; INKEY$ and MOVE: what is there now, or "none yet" (step S)
.more:  call nwaitd
        jr c,.fail
        call ncheck
        jr c,.fail
        call navail
        jr nz,.have
        ld a,NET_STAT
        call getreg
        bit B_END,a
        jr nz,.eof
        ld a,NC_RECEIVE         ; a link: ask for what has come
        call ncmd
        jr .more
; Not INPUT. No waiting for BUSY: a RECEIVE with nothing there yet keeps the handle BUSY until something comes, and
; what comes is found by the next ask. The part ends such a RECEIVE when the program writes to the handle or closes it.
.look:  call .got
        ld a,NC_RECEIVE
        call ncmd
        call .got
        call nrest
        xor a                   ; no carry, zero: none yet
        ret
; Anything to give? Goes to .have, .eof or .fail with this call's return dropped; else returns.
.got:   call ncheck
        jr c,.gfail
        call navail
        jr nz,.ghave
        ld a,NET_STAT
        call getreg
        bit B_END,a
        ret z
        pop hl
        jr .eof
.ghave: pop hl
        jr .have
.gfail: pop hl
        jr .fail
.have:  ld a,NET_DATA
        out (SELECT),a
        in a,(DATA)
        push af
        call nrest
        pop af
        scf
        ret
.eof:   ld a,NC_RECEIVE         ; a link's end mark is used up: the next INPUT # waits for more (the web: no change)
        call ncmd
        call nrest
        ld a,1
        or a                    ; no carry, not zero: the end of the file
        ret
.fail:  push af
        ld a,NC_DROP            ; a link: the error and the unsent line are gone, the stream stays
        call ncmd
        call nrest
        pop af
        ld l,a
        GOSTOCK RAISE

; ---- MOVE (far calls from bank F3) -------------------------------------------------------------------------------------
; The source "w:address" (the file as it is), or the destination "n:number" (a whole program). HL = the text, the two letters
; included, C = its length (3 or more). Out: no carry if open; else carry, A = the report.
moveopen:
        ld d,NC_RAW
        jr mopen
movedest:
        ld d,NC_FILE
mopen:  push hl
        push bc
        call forget
        call fitted
        jr nz,.no
        call nours
        pop bc
        pop hl
        inc hl
        inc hl
        dec c
        dec c
        ld a,d
        call nopen
        jp nback
.no:    pop bc
        pop hl
        ld a,REPORTJ
        scf
        ret
; HL = bytes, DE = how many (1-256): into the message.
moveput:
        push de
        push hl
        call nours
        pop hl
        pop de
        ld a,NET_DATA
        out (SELECT),a
        ld b,e                  ; 0 means 256
        ld c,DATA
        otir
        call ncheck
        jp nback
; The byte A into the message.
moveputb:
        ld e,a
        call nours
        ld a,NET_DATA
        out (SELECT),a
        ld a,e
        out (DATA),a
        call ncheck
        jp nback
; The message is complete: send it and wait until it has arrived.
movesend:
        call nours
        ld a,NC_SEND
        call ncmd
        call nfinish
        jp nback
; HL = room for 256 bytes. Out: carry and A = the report; or Z = the end of the file; or NZ and BC = how many were put there.
movepiece:
        push hl
        call nsave
        ld a,OWNH
        call nchoose
        pop hl
        call isbreak
        ld a,REPORTD
        jr c,.done
        call nwait
        jr c,.done
        call ncheck
        jr c,.done
        call navail
        jr z,.end
        push bc
        ld a,NET_DATA
        out (SELECT),a
        ld b,c                  ; 0 means 256
        ld c,DATA
        inir
        call nrest
        pop bc
        ld a,b
        or c
        ret
.end:   call nrest
        xor a
        ret
.done:  push af
        call nrest
        pop af
        ret
; One byte. Out: carry and A = the byte; NC and Z = the end; NC and NZ = a failure, A = the report.
movebyte:
        call nsave
        ld a,OWNH
        call nchoose
        call isbreak
        ld a,REPORTD
        jr c,.fail
        call nwait
        jr c,.fail
        call ncheck
        jr c,.fail
        call navail
        jr z,.end
        ld a,NET_DATA
        out (SELECT),a
        in a,(DATA)
        push af
        call nrest
        pop af
        scf
        ret
.end:   call nrest
        xor a
        ret
.fail:  push af
        call nrest
        pop bc
        ld a,b
        or a
        ret
; MOVE is over: its handle is freed.
moveshut:
        call nsave
        ld a,OWNH
        call nchoose
        ld a,NC_ABORT
        call ncmd
        jp nrest

; ---- SAVE, LOAD, VERIFY, MERGE "n:number" --------------------------------------------------------------------------------
; From the tape door (bank F3), with the door's four registers still on the stack: A = the flag, DE = how many, IX = where;
; the Extension ROM is in chunk 0 and interrupts are off. The program travels as a tape file does (tapefile.inc).
        TAPEFILE NET_DATA, NET_XOR
tapesave:
        pop hl
        pop de
        pop bc
        pop af
        or a
        jp m,.data
        push af
        call fitted
        jp nz,tnodev
        call nours
        push ix
        pop hl
        inc hl
        inc hl
        inc hl                  ; the number after "n:"
        call digits
        ld a,NC_FILE
        call nopen
        jp c,fail
        ld b,NETTAPE
        ld c,1
        call putvar
        ld b,MODE
        call putvar
        pop af
        call wrhdr
        call ncheck
        jp c,fail
        jr tok
.data:  push af
        ld b,MODE
        call getvar
        cp 1
        jr nz,.pass
        call nours
        pop af
        ld c,a                  ; the flag
        ld hl,2
        add hl,de
        jr c,.big
        ld a,NET_DATA
        out (SELECT),a
        ld a,l
        out (DATA),a
        ld a,h
        out (DATA),a
        call clearxor
        ld a,c
        out (DATA),a
        push ix
        pop hl
        ld c,DATA
.p:     ld a,d
        or a
        jr z,.rest
        ld b,0
        otir
        dec d
        jr .p
.rest:  ld a,e
        or a
        jr z,.sum
        ld b,e
        otir
.sum:   ld a,NET_XOR
        call getreg
        ld b,a
        ld a,NET_DATA
        out (SELECT),a
        ld a,b
        out (DATA),a
        call ncheck
        jp c,fail
        ld a,NC_SEND
        call ncmd
        call twait
        jp c,fail
        call ncheck
        jp c,fail
        call tdrop
        jr tok
.big:   ld a,REPORT4
        jp fail
.pass:  call forget             ; a data block with no header of ours before it
        pop af
        ld hl,WBORD
        push hl
        ld hl,WGOON
        push hl
        ld hl,$0C98
        ex af,af'
        jp LEAVENOW
tok:    call nrest
        scf
        GOTO WBORD

tapeload:
        pop hl
        pop de
        pop bc
        pop af                  ; A = the flag wanted, carry = LOAD (clear: VERIFY)
        push af
        or a
        jr nz,.take
        ld b,MODE
        call getvar
        or a
        jr nz,.take             ; a header, with a program in hand
        call fitted
        jp nz,tnodev
        call nours
        push de
        push ix
        pop hl
        ld de,-HEADLEN+3
        add hl,de               ; the name asked for, after "n:"
        call digits
        ld a,NC_FILE
        call nopen
        jp c,fail
        ld a,NC_RECEIVE         ; wait for a program from that machine (SPACE ends the wait)
        call ncmd
        call twait
        jp c,fail
        call ncheck
        jp c,fail
        pop de
        ld b,NETTAPE
        ld c,1
        call putvar
        ld b,MODE
        ld c,3
        call putvar
        jr .go
.take:  ld b,MODE
        call getvar
        cp 2
        jr c,.pass
        call nours
.go:    pop af
        ld b,a                  ; B = the flag asked for
        ld c,0
        rl c                    ; C = 1 LOAD, 0 VERIFY
        push bc
        call serve              ; carry: it was done; NC: not this block
        pop bc
        push af
        ld a,b
        or a
        jr z,.header
        call navail             ; after a data block: is the program used up?
        jr nz,.more
        ld a,NET_STAT
        call getreg
        bit B_END,a
        jr z,.more
        call tdrop
        jr .done
.more:  ld c,2
        jr .set
.header: ld c,3
.set:   ld b,MODE
        call putvar
.done:  pop af
        ld de,0
        jp c,tok
        call nrest
        or a
        GOTO WBORD
.pass:  call forget
        pop af
        inc d                   ; stock's own R_TAPE begins
        ex af,af'
        dec d
        GOTO RGOON

; HL = the text of the number in a stock name: C = its length, up to the first space (8 at most). Keeps DE, HL.
digits: push hl
        ld c,0
.n:     ld a,(hl)
        cp ' '
        jr z,.d
        inc c
        inc hl
        ld a,c
        cp 8
        jr nz,.n
.d:     pop hl
        ld a,c
        or a
        ret nz
        ld c,1                  ; "n:" alone: one space, which is no number
        ret
; The name asked for starts "n:": it goes into the header served, so that stock sees the name it asked for. Keeps DE, HL.
renames:
        ld a,(hl)
        or $20
        cp 'n'
        ret nz
        inc hl
        ld a,(hl)
        dec hl
        cp ':'
        ret
; Carry if SPACE is down: BREAK in the tape door. Loses A.
isspace:
        ld a,$7F
        in a,($FE)
        rra
        ccf
        ret
; Wait while our handle is BUSY. SPACE: carry and A = D.
twait:  ld a,NET_STAT
        call getreg
        rra
        ret nc
        call isspace
        jr nc,twait
        ld a,REPORTD
        ret
; For tapefile.inc: BC = the bytes that may be read; or carry and A = the report. Keeps DE, HL.
waitdata:
        call isspace
        jr c,.break
.again: ld a,NET_STAT
        call getreg
        bit B_ERROR,a
        jp nz,ncheck
        call navail
        ret nz
        ld a,NET_STAT
        call getreg
        bit B_END,a
        jr nz,.end
        call isspace
        jr nc,.again
.break: ld a,REPORTD
        scf
        ret
.end:   ld a,REPORTR
        scf
        ret
; Our handle given up, and the door's mode with it.
tdrop:  ld a,NC_ABORT
        call ncmd
        ld b,MODE
        ld c,0
        call putvar
        ld b,NETTAPE
        jp putvar
tnodev: ld a,REPORTJ
        jr fail
failr:  ld a,REPORTR
; A = the report: as bank F3's way out of the tape door.
fail:   push af
        call tdrop
        call nrest
        pop af
        ld l,a
        xor a
        out (EXHSR),a
        in a,($FF)
        res 7,a
        out ($FF),a
        ei
        GOSTOCK RAISE

; ---- CAT "n:" and FORMAT "n:";number --------------------------------------------------------------------------------------
; Who is there (a second of listening). The numbers are taken off the handle before anything is printed.
netcat: call fitted
        jp nz,refused
        call forget
        call nours
        ld a,NC_ABORT
        call ncmd
        ld a,NC_LIST
        call ncmd
        call nwait
        jp c,nbreak
        call ncheck
        jp c,nfail
        ld e,0
.read:  call navail
        jr z,.all
        ld a,NET_DATA
        out (SELECT),a
        in a,(DATA)
        ld d,a
        ld a,e
        add a,NLIST
        ld b,a
        ld c,d
        call putvar
        inc e
        ld a,e
        cp 64
        jr c,.read
.all:   ld b,NCOUNT
        ld c,e
        call putvar
        ld a,NC_ABORT
        call ncmd
        call nrest
        ld a,2
        CALLSTOCK CHOOSESTREAM
        ld e,0
.line:  ld b,NCOUNT
        call getvar
        cp e
        jr z,.end
        ld a,'n'
        call pchar
        ld a,':'
        call pchar
        ld a,e
        add a,NLIST
        ld b,a
        call getvar
        ld d,'0'-1
.tens:  inc d
        sub 10
        jr nc,.tens
        add a,10+'0'
        ld c,a
        ld a,d
        cp '0'
        call nz,pchar
        ld a,c
        call pchar
        ld a,e
        or a
        jr nz,.cr
        ld hl,thisone
.text:  ld a,(hl)
        call pchar
        inc hl
        ld a,(hl)
        or a
        jr nz,.text
.cr:    ld a,ENTER
        call pchar
        inc e
        jr .line
.end:   DONE
thisone: db "  this machine",0
; Print the character A, keeping every register.
pchar:  push af
        push bc
        push de
        push hl
        push ix
        CALLSTOCK PRINTA
        pop ix
        pop hl
        pop de
        pop bc
        pop af
        ret
nbreak: ld a,NC_ABORT
        call ncmd
        ld a,REPORTD
nfail:  call nback
        ld l,a
        GOSTOCK RAISE
; BC = the number wanted.
netformat:
        ld a,b
        or a
        jp nz,outofrange
        ld a,c
        or a
        jp z,outofrange
        cp 65
        jp nc,outofrange
        ld e,c
        call fitted
        jp nz,refused
        call forget
        call nours
        ld a,NC_ABORT
        call ncmd
        ld b,NET_NUMBER
        ld c,e
        call setreg
        call nwait
        jr c,nbreak
        call ncheck
        jr c,nfail
        call nrest
        DONE

codeend:
        ASSERT $ <= GATE

        include "gate.inc"
        ASSERT $ <= $3C89
        ds $4000-$, $FF
        SAVEBIN "bank-f4.bin", $2000, $2000
