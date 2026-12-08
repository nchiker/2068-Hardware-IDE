; Command bank $F4: the network (step N; docs/NETWORK.md, docs/NETWORK_PLAN.md). Written for TS2068 Hardware Lab (MIT).
; Built: the web, read only ("w:host/path"). The link between machines ("n:", step N3) is not.
;
; The doors and the words are bank F3's (the storage bank): its OPEN door jumps here for a "w:" name, and its MOVE far-calls
; here for a "w:" source. The other words with "w:" are refused where they are read (J). Registers $D0-$DF: core/net-part.js.
; OPEN # uses handles 0-2, MOVE uses handle 3 and frees it before each use, so a MOVE that stock stops (a "scroll?"
; answered N) leaves nothing that stays taken. The program's chosen handle is kept and put back. BREAK is stock's
; (CAPS SHIFT + SPACE): D, and an open that was waiting is given up.
        DEVICE NOSLOT64K
        include "lib.inc"

NET_VER    equ $D0
NET_STAT   equ $D1
NET_CMD    equ $D2
NET_ERR    equ $D3
NET_HANDLE equ $D4
NET_AVL    equ $D5
NET_AVH    equ $D6
NET_DATA   equ $D7
B_ERROR    equ 1                ; status bits
B_OPEN     equ 5
NC_RAW     equ 1                ; commands
NC_TEXT    equ 2
NC_CLOSE   equ 6
NC_ABORT   equ 7
NE_NOTFOUND equ 2               ; error codes that are not J
NE_TOOBIG  equ 4
NSAVED     equ 23               ; the command hardware's bytes: the program's chosen handle, and the handle being opened
NCUR       equ 24
NETLETTER  equ 'N'              ; the channel's letter
MOVEH      equ 3                ; MOVE's handle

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
; HL = an address (after "w:"), C = its length (1 or more), A = the open command: open it on the chosen handle and wait.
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
        jr nc,ncheck
        ld a,NC_ABORT           ; BREAK: given up
        call ncmd
        ld a,REPORTD
        scf
        ret

; ---- OPEN #n,"w:address" ----------------------------------------------------------------------------------------------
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
        ld a,(hl)
        inc hl
        or (hl)
        pop hl
        jp nz,.stock
        call fitted
        jp nz,.nodev
        inc hl
        inc hl
        dec c
        dec c
        push hl
        push bc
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
        cp MOVEH
        jr nz,.find
        ld a,REPORTJ
        jr .fail
.got:   ld c,e
        ld b,NCUR
        call putvar
        pop bc
        pop hl
        ld a,NC_TEXT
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
.stock: pop hl
        pop de
        pop bc
        pop af
        GOSTOCK IOERRAT

; The driver of a web stream (bank 0's channels.inc): B = OPOUT, OPIN or OPCLOSE, HL = the record. PRINT # is J.
netdrv: ld de,RECDATA
        add hl,de
        ld e,(hl)               ; E = the handle
        ld a,b
        cp OPCLOSE
        jr z,.close
        cp OPIN
        jr z,.in
        ld l,REPORTJ
        GOSTOCK RAISE
.close: call nsave
        ld a,e
        call nchoose
        ld a,NC_CLOSE
        call ncmd
        jp nrest
.in:    call nsave
        ld a,e
        call nchoose
        call nwait
        jr c,.fail
        call ncheck
        jr c,.fail
        call navail
        jr z,.eof
        ld a,NET_DATA
        out (SELECT),a
        in a,(DATA)
        push af
        call nrest
        pop af
        scf
        ret
.eof:   call nrest
        ld a,1
        or a                    ; no carry, not zero: the end of the file
        ret
.fail:  push af
        call nrest
        pop af
        ld l,a
        GOSTOCK RAISE

; ---- MOVE's source (far calls from bank F3) ----------------------------------------------------------------------------
; HL = the text, "w:" included, C = its length (3 or more). The file as it is. Out: no carry if open; else carry, A = report.
moveopen:
        push hl
        push bc
        call fitted
        jr nz,.no
        call nsave
        ld a,MOVEH
        call nchoose
        pop bc
        pop hl
        inc hl
        inc hl
        dec c
        dec c
        ld a,NC_RAW
        call nopen
        push af
        call nrest
        pop af
        ret
.no:    pop bc
        pop hl
        ld a,REPORTJ
        scf
        ret
; HL = room for 256 bytes. Out: carry and A = the report; or Z = the end of the file; or NZ and BC = how many were put there.
movepiece:
        push hl
        call nsave
        ld a,MOVEH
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
        ld a,MOVEH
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
        ld a,MOVEH
        call nchoose
        ld a,NC_ABORT
        call ncmd
        jp nrest

codeend:
        ASSERT $ <= GATE

        include "gate.inc"
        ASSERT $ <= $3C89
        ds $4000-$, $FF
        SAVEBIN "bank-f4.bin", $2000, $2000
