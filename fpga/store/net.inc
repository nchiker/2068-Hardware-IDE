; Ours (network E1), MIT. The network registers $D0-$D9 done by the storage program, by visits (fpga/REMAINING_PLAN.md part E; the wire and the hardware
; this expects are in fpga/NET_WIRE.md). A port of core/net-part.js: what the lab calls the "host" is the helper board, asked over its serial line. Built only with
; -DNET: ts_net does not exist yet (step E3), so STORAGE.BIN is unchanged. Nothing here waits for the network: every question is answered at once, "pending" if need be.
; One piece of a handle is 128 bytes (the lab: 256). Work RAM from NVARS; no port, pointer or handle of the storage driver's is touched.

NVARS     equ WORK + $2000
NREC      equ NVARS          ; 4 records of 16 bytes
NADDR     equ WORK + $2100   ; 4 x 256: the address of a closed handle
NREQ      equ WORK + $2500   ; the question's data (up to 257)
NANS      equ WORK + $2700   ; the answer's: status, number, data
NTMP      equ WORK + $2800   ; 128: text being converted
NH        equ NVARS + $40    ; the handle IX points at
NSELP     equ NVARS + $41    ; the program's $D4 as last seen
NCS       equ NVARS + $42    ; this visit's causes
NHELLO    equ NVARS + $43    ; a HELLO is owed: 1 after NEW, 2 after a reset
NON       equ NVARS + $44    ; the helper answers and its switch is on
NSEQ      equ NVARS + $45
NNUM      equ NVARS + $46    ; this machine's number
NMAGIC    equ NVARS + $47    ; $4E once set up
NOP_      equ NVARS + $48    ; the question being asked
NLEN      equ NVARS + $49    ; 2: its data length
NSTART    equ NVARS + $4B    ; the frame count when it was sent
NASKED    equ NVARS + $4C    ; this visit asked the helper something
NANSLEN   equ NVARS + $4D    ; 2: the answer's length
NLINKS    equ NVARS + $4F    ; the helper links machines
NGREETED  equ NVARS + $50    ; a HELLO has been sent since the work RAM was set up

; the record
NR_STATE   equ 0              ; 0 closed, 1 opening (web), 2 reading (web), 3 link, 4 list, 5 claim
NR_ERR     equ 1
NR_FLAGS   equ 2
NR_TX      equ 3              ; 0 nothing, 1 sending, 2 closing
NR_LAST    equ 4              ; the last character given (text)
NR_ALEN    equ 5              ; the address's length
NR_WAIT    equ 6              ; the other end is full
RF_TEXT   equ 0              ; bits of NR_FLAGS
RF_ENDED  equ 1
RF_CR     equ 2              ; the last byte was a CR
RF_FILE   equ 3
RF_WANT   equ 4
RF_CFAIL  equ 5
RF_ADONE  equ 6
RF_ABAD   equ 7
ST_OPENING equ 1
ST_READ   equ 2
ST_LINK   equ 3
ST_LIST   equ 4
ST_CLAIM  equ 5

; error codes (core/net-part.js)
E_OFF     equ 1
E_REFUSED equ 3
E_TOOBIG  equ 4
E_FAILED  equ 5
E_NOHANDLE equ 6
E_UNDER   equ 7
E_STATE   equ 8
E_NOTBUILT equ 10

; the wire (fpga/NET_WIRE.md)
W_QSYNC   equ $5A
W_ASYNC   equ $A5
W_HELLO   equ $01
W_WEB     equ $02
W_OPENED  equ $03
W_READ    equ $04
W_CLOSE   equ $05
W_LINK    equ $06
W_PUSH    equ $07
W_SEND    equ $08
W_FINISH  equ $09
W_SENT    equ $0A
W_RECEIVE equ $0B
W_DROP    equ $0C
W_LIST    equ $0D
W_CLAIM   equ $0E
W_RESULT  equ $0F
W_NUMBER  equ $10
W_OK      equ 0
W_PENDING equ 1
W_END     equ 2              ; and $80 | error
NET_WIRE  equ 1              ; the wire's version
NET_FRAMES equ 30            ; no answer in half a second: asked once more, so a second in all, then no helper

; ---------------------------------------------------------------- one visit (B = the storage causes)
NETSTEP:
        in a,(P_NSST)        ; bits 7-2 are 0 in ts_net; a board built without it reads $FF here, and nothing of this runs
        and $FC
        ret nz
        ld a,(NMAGIC)
        cp $4E
        jr z,.had
        ld a,$4E
        ld (NMAGIC),a
        xor a
        ld (NGREETED),a
        jr .cold
.had:   bit 6,b              ; C_COLD
        jr z,.nc
.cold:  ld a,(NGREETED)      ; a reset empties the mailbox; the first use since power-on does not (mail may have come before it)
        or a
        ld a,2
        jr nz,.c2
        ld a,1
.c2:    ld (NHELLO),a
        jr .look
.nc:    bit 7,b              ; C_FRESH
        jr z,.look
        ld a,(NHELLO)
        cp 2
        jr z,.look
        ld a,1
        ld (NHELLO),a
.look:  in a,(P_NCAUSE)
        ld (NCS),a
        or a
        jr nz,.work
        ld a,(NHELLO)        ; a reset or NEW is told at once when the helper has been spoken to
        or a
        ret z
        ld a,(NGREETED)
        or a
        ret z
.work:  ld a,(NGREETED)      ; no helper has answered: a report is not worth a second's wait for one
        or a
        jr nz,.go
        ld a,(NCS)
        and ~64 & $FF
        ld (NCS),a
        ret z
.go:    xor a
        ld (NASKED),a
        ld a,(NHELLO)
        or a
        call nz,HELLO
        ld a,(NCS)
        bit 6,a              ; a report
        call nz,REPORTED
        ld a,(NCS)
        bit 2,a              ; the written bytes: 128 of them, or a CR
        call nz,FLUSH
        ld a,(NCS)
        bit 5,a
        call nz,BADW
        ld a,(NCS)
        bit 4,a
        call nz,BADR
        ld a,(NCS)
        bit 1,a
        call nz,USEDUP
        ld a,(NCS)
        bit 0,a
        call nz,WROTE
        ld a,(NCS)
        bit 3,a
        call nz,LOOKED
        jp PUBLISH

; A = a handle: NH, IX
SETH:   ld (NH),a
        out (P_NSEL),a
        add a,a
        add a,a
        add a,a
        add a,a
        ld e,a
        ld d,0
        ld ix,NREC
        add ix,de
        ret
; the handle of the last seen $D4: CF set when there is none
SETSEL: ld a,(NSELP)
        cp 4
        ccf
        ret c
        call SETH
        or a
        ret

; ---------------------------------------------------------------- the causes
REPORTED:                    ; BASIC reports an error: a line half written to another machine is not sent
        call SETSEL
        jr c,.all
        ld a,(ix+NR_STATE)
        cp ST_LINK
        jr nz,.all
        ld a,(ix+NR_TX)
        or a
        jr nz,.all
        out (P_NTXN),a
.all:   ld a,3
.l:     push af
        call SETH
        ld a,(ix+NR_STATE)
        cp ST_LINK
        jr nz,.n
        ld a,(ix+NR_TX)
        or a
        ld a,W_DROP
        call z,ASKH
.n:     pop af
        dec a
        jp p,.l
        ret

; the staged bytes go to where the handle wants them
FLUSH:  in a,(P_NTXN)
        or a
        ret z
        ld c,a
        xor a
        out (P_NTXN),a
        push bc
        call SETSEL
        pop bc
        ret c
        ld a,low TXBUF
        out (P_NPTRL),a
        ld a,high TXBUF
        out (P_NPTRH),a
        ld a,(ix+NR_STATE)
        cp ST_LINK
        jr z,.link
        or a
        ret nz
        ld b,c               ; a closed handle: the address
.a:     in a,(P_NBUF)
        call ADDR
        djnz .a
        ret
.link:  ld b,c
        ld hl,NREQ+1
.c:     in a,(P_NBUF)
        ld (hl),a
        inc hl
        djnz .c
        jp PUSHN             ; C bytes at NREQ+1

; C bytes at NREQ+1 into the link's message; a CR at the end of a text link's sends it
PUSHN:  res RF_WANT,(ix+NR_FLAGS)  ; writing ends a RECEIVE still waiting
        ld a,(ix+NR_ERR)
        or a
        ret nz
        ld a,(NH)
        ld (NREQ),a
        ld l,c
        ld h,0
        inc hl
        ld a,W_PUSH
        push bc
        call ASK
        pop bc
        bit 7,a
        jr z,.ok
        and $7F
        ld (ix+NR_ERR),a
        ld a,W_DROP
        jp ASKH
.ok:    res RF_CFAIL,(ix+NR_FLAGS)
        bit RF_FILE,(ix+NR_FLAGS)
        ret nz
        ld b,0
        ld hl,NREQ
        add hl,bc
        ld a,(hl)
        cp 13
        ret nz
        call SENDIT
        jp SETTLE0

; A = a byte of the address
ADDR:   bit RF_ADONE,(ix+NR_FLAGS)
        jr nz,.bad
        or a
        jr z,.done
        ld e,a
        ld a,(ix+NR_ALEN)
        cp 255
        jr nc,.bad
        ld l,a
        ld a,(NH)
        add a,high NADDR
        ld h,a
        ld (hl),e
        inc (ix+NR_ALEN)
        ret
.done:  set RF_ADONE,(ix+NR_FLAGS)
        ret
.bad:   set RF_ABAD,(ix+NR_FLAGS)
        ret

; a byte the hardware did not take
BADW:   call SETSEL
        ret c
        call SETTLE0
        in a,(P_NPTRL)       ; the byte
        ld b,a
        ld a,(ix+NR_STATE)
        or a
        ld a,b
        jr z,ADDR
        ld a,(ix+NR_STATE)
        cp ST_LINK
        jr nz,.state
        ld a,(ix+NR_ERR)
        or a
        ret nz
        ld a,(ix+NR_TX)
        or a
        jr nz,.state
        ld a,b
        ld (NREQ+1),a
        ld c,1
        jp PUSHN
.state: ld (ix+NR_ERR),E_STATE
        ret

; a read that got nothing
BADR:   call SETSEL
        ret c
        call READABLE
        jr nz,.state
        ld a,(ix+NR_ERR)
        or a
        jr nz,.s
        call DRAINED
        jr z,.s
        ld (ix+NR_ERR),E_UNDER
        ret
.s:     ld b,1
        jp SETTLE
.state: ld (ix+NR_ERR),E_STATE
        ret

; the last byte of the buffer was taken: a web file goes on by itself
USEDUP: call SETSEL
        ret c
        ld a,(ix+NR_STATE)
        cp ST_READ
        ret nz
        jp SETTLE0

; $D2, $D4 or $D8 written
WROTE:  call FLUSH
        in a,(P_NPTRH)       ; which
        cp 4
        jr z,.sel
        ld c,a
        push bc
        call SETSEL
        pop bc
        ret c
        push bc
        call SETTLE0
        pop bc
        in a,(P_NPTRL)
        ld b,a
        ld a,c
        cp 2
        ld a,b
        jp z,COMMAND_N
        jp CLAIM
.sel:   call SETSEL
        call nc,SETTLE0
        in a,(P_NSEL)
        ld (NSELP),a
        call SETSEL
        ret c
        jp SETTLE0

; the program looks while something is on its way (or asks for the number)
LOOKED: call SETSEL
        jr c,.num
        ld b,1
        call SETTLE
.num:   ld a,(NASKED)
        or a
        ret nz
        ld hl,0
        ld a,W_NUMBER
        jp ASK

; ---------------------------------------------------------------- the buffer (the handle is selected by SETH)
; NZ: all of it has been read (idx = len)
DRAINED: in a,(P_NSTATE)
        and N_CNT8
        ret
; A = bytes (0-128) about to be written at the buffer's end: the count, and the pointer set for them
SETLEN: ld e,a
        or a
        jr nz,.some
        in a,(P_NSTATE)
        or N_CNT8
        out (P_NSTATE),a
        xor a
        out (P_NCOUNT),a
        ret
.some:  neg
        out (P_NCOUNT),a
        in a,(P_NSTATE)
        and ~N_CNT8 & $FF
        out (P_NSTATE),a
        ld a,(NH)            ; $500 + handle * 128 + 128 - n
        ld h,a
        ld l,0
        srl h
        rr l
        ld a,128
        sub e
        add a,l
        out (P_NPTRL),a
        ld a,h
        adc a,high RXBUF
        out (P_NPTRH),a
        ret
; A = n (1-128), HL = the bytes
NPUT:    push hl
        call SETLEN
        pop hl
        ld a,e
        or a
        ret z
        ld b,a
        ld c,P_NBUF
        otir
        ret

; Z: the program may read this handle (reading, link, list)
READABLE: ld a,(ix+NR_STATE)
        cp ST_READ
        ret z
        cp ST_LINK
        ret z
        cp ST_LIST
        ret

; the hardware's bits for the handle at NH
HWSYNC: ld a,(ix+NR_STATE)
        or a
        ld b,N_WRITE
        jr z,.e
        ld b,0
        call READABLE
        jr nz,.e
        ld b,N_READ
        cp ST_LINK
        jr nz,.e
        ld b,N_READ | N_LINK
        ld a,(ix+NR_ERR)
        or (ix+NR_TX)
        jr nz,.e
        set 1,b              ; N_WRITE
.e:     ld a,(ix+NR_ERR)
        or a
        jr z,.o
        set 3,b              ; N_ERR
.o:     in a,(P_NSTATE)
        and N_CNT8
        or b
        out (P_NSTATE),a
        ret

; ---------------------------------------------------------------- what the registers show
PUBLISH:
        ld a,3
.h:     push af
        call SETH
        call HWSYNC
        pop af
        dec a
        jp p,.h
        ld b,0               ; B = the status, C = the error, D = busy
        ld d,0
        in a,(P_NSEL)
        ld (NSELP),a
        cp 4
        jr c,.has
        ld b,2
        ld c,E_NOHANDLE
        jp .on
.has:   call SETH
        ld c,(ix+NR_ERR)
        ld a,c
        or a
        jr z,.ne
        set 1,b
.ne:    ld a,(ix+NR_STATE)
        or a
        jr z,.on
        set 5,b              ; OPEN
        cp ST_OPENING
        jr z,.busy
        cp ST_CLAIM
        jr z,.busy
        cp ST_LINK
        jr nz,.rd
        ld a,(ix+NR_TX)
        or a
        jr z,.lw
        set 0,d
        ld a,(ix+NR_WAIT)
        or a
        jr z,.end
        set 4,b
        jr .end
.lw:    bit RF_WANT,(ix+NR_FLAGS)
        jr z,.end
.rd:    ld a,c
        or a
        jr nz,.end
        bit RF_ENDED,(ix+NR_FLAGS)
        jr nz,.end
        call DRAINED
        jr z,.end
.busy:  set 0,d
.end:   call READABLE
        jr nz,.on
        bit RF_ENDED,(ix+NR_FLAGS)
        jr z,.on
        call DRAINED
        jr z,.on
        set 2,b
.on:    ld a,(NON)
        or a
        jr z,.off
        set 3,b
.off:   ld a,d
        or b
        ld b,a               ; BUSY is bit 0
        ld a,low NREGS
        out (P_NPTRL),a
        ld a,high NREGS
        out (P_NPTRH),a
        ld a,b
        out (P_NBUF),a
        ld a,c
        out (P_NBUF),a
        ld a,(NON)
        or a
        jr z,.nn
        ld a,(NNUM)
.nn:    out (P_NBUF),a
        ld a,d
        out (P_NCAUSE),a     ; reads while BUSY bring a visit
        ret

; ---------------------------------------------------------------- settle: B = 1 the program is looking
SETTLE0: ld b,0
SETTLE: ld a,(ix+NR_STATE)
        or a
        ret z
        ld a,(NON)
        or a
        jr nz,.up
        ld a,(ix+NR_STATE)    ; the helper is gone: what waits fails, a stream stops
        cp ST_READ
        jr z,.fr
        cp ST_LINK
        jr z,.fl
        ld a,E_OFF
        jp DROPH
.fl:    ld a,(ix+NR_TX)
        cp 2
        ld a,E_OFF
        jp z,NOTDEL
        ld (ix+NR_TX),0
        res RF_WANT,(ix+NR_FLAGS)
.fr:    ld a,(ix+NR_ERR)
        or a
        ret nz
        ld (ix+NR_ERR),E_OFF
        ret
.up:    ld a,(ix+NR_STATE)
        cp ST_LINK
        jp z,SETTLEL
        cp ST_LIST
        jr z,.res
        cp ST_CLAIM
        jr z,.res
        cp ST_OPENING
        jr nz,FILL_N
        ld a,W_OPENED
        call ASKH
        cp W_PENDING
        ret z
        bit 7,a
        jr z,.opened
        and $7F
        jp DROPH
.opened: ld (ix+NR_STATE),ST_READ
        jr FILL_N
.res:   bit RF_ENDED,(ix+NR_FLAGS)
        ret nz
        ld a,W_RESULT
        call ASKH
        cp W_PENDING
        ret z
        bit 7,a
        jr z,.got
        and $7F
        jp DROPH
.got:   ld a,(ix+NR_STATE)
        cp ST_CLAIM
        ld a,0
        jp z,DROPH
        ld a,(NANSLEN)
        sub 2
        cp 129               ; more than the buffer
        ld b,a
        ld a,E_FAILED
        jp nc,DROPH
        ld a,b
        ld hl,NANS+2
        call NPUT
        set RF_ENDED,(ix+NR_FLAGS)
        ret

; a web file: the next piece when the last one is used up
FILL_N: ld a,(ix+NR_ERR)
        or a
        ret nz
        bit RF_ENDED,(ix+NR_FLAGS)
        ret nz
        call DRAINED
        ret z
        ld a,W_READ
        call ASKPIECE
        cp W_PENDING
        ret z
        cp W_END
        jr z,.end
        bit 7,a
        jr z,.data
        and $7F
        ld (ix+NR_ERR),a
        ret
.data:  ld a,(NANSLEN)
        sub 2
        jr z,.bad            ; no bytes and not the end
        cp 129
        jr nc,.bad
        bit RF_TEXT,(ix+NR_FLAGS)
        ld hl,NANS+2
        jp z,NPUT
        ld c,0
        call ASTEXT
        or a
        jr z,FILL_N
        ld hl,NTMP
        jp NPUT
.bad:   ld (ix+NR_ERR),E_FAILED
        ret
.end:   set RF_ENDED,(ix+NR_FLAGS)
        bit RF_TEXT,(ix+NR_FLAGS)
        ret z
        ld a,(ix+NR_LAST)     ; a last line with no end gets one (0: nothing was given)
        or a
        ret z
        cp 13
        ret z
        ld (ix+NR_LAST),13
        ld a,13
        ld (NTMP),a
        ld a,1
        ld hl,NTMP
        jp NPUT

; A = bytes at NANS+2, C = 1 from another 2068 -> A = characters at NTMP (never more)
ASTEXT: ld b,a
        ld hl,NANS+2
        ld de,NTMP
.l:     ld a,(hl)
        inc hl
        cp 10
        jr nz,.nlf
        bit RF_CR,(ix+NR_FLAGS)
        res RF_CR,(ix+NR_FLAGS)
        jr nz,.next
        ld a,13
        jr .put
.nlf:   res RF_CR,(ix+NR_FLAGS)
        cp 13
        jr nz,.ncr
        set RF_CR,(ix+NR_FLAGS)
        jr .put
.ncr:   cp 9
        jr z,.sp
        cp 6                 ; the comma of PRINT
        jr nz,.nc
        bit 0,c
        jr nz,.sp
.nc:    cp 32
        jr c,.q
        cp 128
        jr c,.put
        bit 0,c
        jr nz,.put
.q:     ld a,'?'
        jr .put
.sp:    ld a,' '
.put:   ld (de),a
        inc de
        ld (ix+NR_LAST),a
.next:  djnz .l
        ld a,e
        sub low NTMP
        ret
        ASSERT low NTMP == 0

SETTLEL:
        ld a,(ix+NR_TX)
        or a
        jr z,.rx
        ld a,W_SENT
        push bc
        call ASKH
        pop bc
        cp W_PENDING
        jr nz,.done
        ld a,(NANS+2)
        ld (ix+NR_WAIT),a
        ret
.done:  bit 7,a
        jr z,.ok
        and $7F
        jr .x
.ok:    xor a
.x:     ld c,a               ; the error
        ld (ix+NR_WAIT),0
        ld a,(ix+NR_TX)
        cp 2
        jr nz,.sent
        ld a,c
        or a
        jp nz,NOTDEL
        jp DROPH
.sent:  ld (ix+NR_TX),0
        ld a,c
        or a
        ret z
        ld (ix+NR_ERR),a
        ld a,W_DROP
        jp ASKH
.rx:    bit 0,b
        ret z
.more:  bit RF_WANT,(ix+NR_FLAGS)
        ret z
        ld a,(ix+NR_ERR)
        or a
        ret nz
        bit RF_ENDED,(ix+NR_FLAGS)
        ret nz
        call DRAINED
        ret z
        ld a,W_RECEIVE
        call ASKPIECE
        cp W_PENDING
        ret z
        cp W_END
        jr nz,.n
        set RF_ENDED,(ix+NR_FLAGS)
        res RF_WANT,(ix+NR_FLAGS)
        ret
.n:     bit 7,a
        jr z,.data
        and $7F
        ld (ix+NR_ERR),a
        ret
.data:  ld a,(NANSLEN)
        sub 2
        ret z
        cp 129
        ret nc
        bit RF_FILE,(ix+NR_FLAGS)
        ld hl,NANS+2
        jp nz,NPUT
        ld c,1
        call ASTEXT
        or a
        jr z,.more
        res RF_WANT,(ix+NR_FLAGS)  ; a line's next piece is asked for again
        ld hl,NTMP
        jp NPUT

; CLOSE could not deliver (A = the error): the handle stays the link's
NOTDEL: ld (ix+NR_ERR),a
        ld (ix+NR_TX),0
        res RF_WANT,(ix+NR_FLAGS)
        set RF_CFAIL,(ix+NR_FLAGS)
        ld a,W_DROP
        jp ASKH

; the handle goes back to closed; A = the error that stays to be read
DROPH:  push af
        ld a,(ix+NR_STATE)
        or a
        ld a,W_CLOSE
        call nz,ASKH
        call CLEARREC
        pop af
        ld (ix+NR_ERR),a
        ret
CLEARREC:
        push ix
        pop hl
        ld b,16
        xor a
.z:     ld (hl),a
        inc hl
        djnz .z
        call SETLEN          ; A = 0: empty
        ld a,N_XORCLR | N_WRITE
        ld b,a
        in a,(P_NSTATE)
        and N_CNT8
        or b
        out (P_NSTATE),a
        ret

; ---------------------------------------------------------------- commands (A = the command, IX = the chosen handle)
COMMAND_N:
        cp 7                 ; ABORT
        jr nz,.n7
        xor a
        jp DROPH
.n7:    cp 9                 ; DROP: a link only
        jr nz,.n9
        ld a,(ix+NR_STATE)
        cp ST_LINK
        ret nz
        ld a,W_DROP
        call ASKH
        ld a,(ix+NR_TX)
        cp 2
        jr nz,.d
        set RF_CFAIL,(ix+NR_FLAGS)
.d:     ld (ix+NR_TX),0
        res RF_WANT,(ix+NR_FLAGS)
        ld (ix+NR_ERR),0
        ret
.n9:    ld (ix+NR_ERR),0
        ld hl,.after
        push hl
        cp 1
        ld c,0
        jp z,OPENWEB
        cp 2
        ld c,1
        jp z,OPENWEB
        cp 3
        ld c,0
        jp z,OPENLINK
        cp 10
        ld c,1
        jp z,OPENLINK
        cp 4
        jp z,.send
        cp 5
        jp z,.receive
        cp 6
        jp z,.close
        cp 8
        jp z,LISTC
        ld (ix+NR_ERR),E_STATE
        ret
.after: ld (ix+NR_ALEN),0     ; an address waits for the one command that takes it
        res RF_ADONE,(ix+NR_FLAGS)
        res RF_ABAD,(ix+NR_FLAGS)
        jp SETTLE0
.send:  ld a,(ix+NR_STATE)
        cp ST_LINK
        jr nz,.state
        ld a,(ix+NR_TX)
        or a
        jr nz,.state
        jp SENDIT
.state: ld (ix+NR_ERR),E_STATE
        ret
.receive: ld a,(ix+NR_STATE)
        cp ST_READ
        ret z                ; a web file comes by itself
        cp ST_LINK
        jr nz,.state
        set RF_WANT,(ix+NR_FLAGS)
        bit RF_FILE,(ix+NR_FLAGS)
        ret nz
        res RF_ENDED,(ix+NR_FLAGS)
        ret
.close: ld a,(ix+NR_STATE)
        or a
        jr z,.state
        cp ST_LINK
        jr nz,.drop
        bit RF_CFAIL,(ix+NR_FLAGS)
        jr nz,.drop
        ld a,(NON)
        or a
        ld a,E_OFF           ; (flags kept)
        jp z,NOTDEL          ; it cannot be delivered; the next CLOSE closes
        ld a,(ix+NR_TX)
        cp 2
        ret z
        or a
        ld a,W_DROP
        call nz,ASKH
        ld a,W_FINISH
        call ASKH
        ld (ix+NR_TX),2
        res RF_WANT,(ix+NR_FLAGS)
        ret
.drop:  xor a
        jp DROPH

SENDIT: ld a,W_SEND
        call ASKH
        ld (ix+NR_TX),1
        ld (ix+NR_WAIT),0
        res RF_WANT,(ix+NR_FLAGS)
        ret

; C = 1 text
OPENWEB: ld a,(ix+NR_STATE)
        or a
        jp nz,ESTATE
        ld a,(NON)
        or a
        jp z,EOFF
        call ADDRESS         ; -> NREQ+1.., HL = the length + 1
        jp c,EREF
        push bc
        ld a,W_WEB
        call ASK
        pop bc
        bit 7,a
        jp nz,EANS
        ld (ix+NR_STATE),ST_OPENING
        bit 0,c
        ret z
        set RF_TEXT,(ix+NR_FLAGS)
        ret

; C = 1 a program
OPENLINK: ld a,(ix+NR_STATE)
        or a
        jp nz,ESTATE
        ld a,(NLINKS)        ; 10 comes before "off", as in the lab
        or a
        jr nz,.has
        ld a,(NGREETED)      ; no helper has answered: "off", not "not built"
        or a
        jr nz,.nolink
        jp EOFF
.has:   ld a,(NON)
        or a
        jp z,EOFF
        call ADDRESS
        jp c,EREF
        dec hl               ; L = 1 or 2 digits
        ld a,l
        cp 3
        jp nc,EREF
        ld b,a
        ld hl,NREQ+1
        ld d,0
.n:     ld a,(hl)
        sub '0'
        cp 10
        jp nc,EREF
        ld e,a
        ld a,d
        add a,a
        add a,a
        add a,d
        add a,a
        add a,e
        ld d,a
        inc hl
        djnz .n
        cp 65
        jp nc,EREF
        or a
        jr nz,.to
        bit 0,c
        jp nz,EREF           ; a program cannot go to all
.to:    ld (NREQ+1),a
        ld a,c
        ld (NREQ+2),a
        ld hl,3
        ld a,W_LINK
        push bc
        call ASK
        pop bc
        bit 7,a
        jr nz,EANS
        ld (ix+NR_STATE),ST_LINK
        bit 0,c
        ret z
        set RF_FILE,(ix+NR_FLAGS)
        ret
.nolink: ld (ix+NR_ERR),E_NOTBUILT
        ret

LISTC:  ld a,(ix+NR_STATE)
        or a
        jr nz,ESTATE
        ld a,(NON)
        or a
        jr z,EOFF
        ld a,W_LIST
        call ASKH
        bit 7,a
        jr nz,EANS
        ld (ix+NR_STATE),ST_LIST
        ret

; $D8 written: A = the number wanted, IX = the chosen handle
CLAIM:  ld c,a
        ld (ix+NR_ERR),0
        ld a,(ix+NR_STATE)
        or a
        jr nz,ESTATE
        ld a,(NON)
        or a
        jr z,EOFF
        ld a,c
        dec a
        cp 64
        jr nc,EREF
        ld a,c
        ld (NREQ+1),a
        ld a,(NH)
        ld (NREQ),a
        ld hl,2
        ld a,W_CLAIM
        call ASK
        bit 7,a
        jr nz,EANS
        ld (ix+NR_STATE),ST_CLAIM
        ret

EANS:   and $7F
        ld (ix+NR_ERR),a
        ret
ESTATE: ld (ix+NR_ERR),E_STATE
        ret
EOFF:   ld (ix+NR_ERR),E_OFF
        ret
EREF:   ld (ix+NR_ERR),E_REFUSED
        ret

; the handle's address -> NREQ = handle, address; HL = its length + 1. CF set: there is none that may be used. Keeps C.
ADDRESS: bit RF_ADONE,(ix+NR_FLAGS)
        jr z,.no
        bit RF_ABAD,(ix+NR_FLAGS)
        jr nz,.no
        ld a,(ix+NR_ALEN)
        or a
        jr z,.no
        ld a,(NH)
        ld (NREQ),a
        add a,high NADDR
        ld h,a
        ld l,0
        ld de,NREQ+1
        push bc
        ld c,(ix+NR_ALEN)
        ld b,0
        ldir
        pop bc
        ld l,(ix+NR_ALEN)
        ld h,0
        inc hl
        or a
        ret
.no:    scf
        ret

; ---------------------------------------------------------------- after a reset or NEW: every handle closed, the helper told
HELLO:  ld a,3
.h:     push af
        call SETH
        call CLEARREC
        pop af
        dec a
        jp p,.h
        xor a
        out (P_NTXN),a
        ld (NNUM),a
        ld (NSELP),a         ; the hardware's $D4 is 0 after a reset; a write of it brings a visit of its own
        ld (NLINKS),a
        inc a
        ld (NON),a           ; so that ASK asks
        dec a
        ld (NGREETED),a      ; until it answers
        ld a,NET_WIRE
        ld (NREQ),a
        ld a,(NHELLO)
        ld (NREQ+1),a
        ld hl,2
        ld a,W_HELLO
        call ASK
        ld b,0
        bit 7,a
        jr nz,.x
        ld a,1
        ld (NGREETED),a
        ld a,(NANS+2)        ; its wire must be ours
        cp NET_WIRE
        jr nz,.x
        ld a,(NANS+4)        ; links
        ld (NLINKS),a
        ld a,(NANS+3)        ; the switch
        ld b,a
.x:     ld a,b
        ld (NON),a
        xor a
        ld (NHELLO),a
        ret

; ---------------------------------------------------------------- the wire
; a question about the handle alone (A = the question) -> A = the status
ASKH:   ld e,a
        ld a,(NH)
        ld (NREQ),a
        ld a,e
        ld hl,1
        jr ASK
; ... and how much is wanted: a piece
ASKPIECE:
        ld e,a
        ld a,(NH)
        ld (NREQ),a
        ld a,128
        ld (NREQ+1),a
        ld a,e
        ld hl,2
; A = the question, HL = the bytes of its data at NREQ -> A = the status ($80 | 1 when there is no helper). Keeps IX.
ASK:    ld (NOP_),a
        ld (NLEN),hl
        ld a,1
        ld (NASKED),a
        ld a,(NON)
        or a
        jr z,.gone
        ld a,(NSEQ)
        inc a
        ld (NSEQ),a
        call ONCE
        jr nc,.ok
        call ONCE            ; the same number: the helper answers a repeat without doing it again
        jr nc,.ok
        xor a
        ld (NON),a
.gone:  ld a,$80 | E_OFF
        ret
.ok:    ld a,(NANS+1)
        ld (NNUM),a
        ld a,(NANS)
        ret

; send and receive: CF set when no good answer came
ONCE:   out (P_NSST),a       ; nothing old is left
        in a,(P_FRAME)
        ld (NSTART),a
        ld a,W_QSYNC
        call NTXB
        ld d,0               ; D = the sum
        ld a,(NSEQ)
        call NTXS
        ld a,(NOP_)
        call NTXS
        ld a,(NLEN)
        call NTXS
        ld a,(NLEN+1)
        call NTXS
        ld bc,(NLEN)
        ld hl,NREQ
.s:     ld a,b
        or c
        jr z,.sum
        ld a,(hl)
        inc hl
        dec bc
        call NTXS
        jr .s
.sum:   xor a
        sub d
        call NTXB
        in a,(P_FRAME)
        ld (NSTART),a
.sync:  call NRXB
        ret c
        cp W_ASYNC
        jr nz,.sync
        ld d,0
        call NRXS
        ret c
        ld hl,NSEQ
        cp (hl)
        jr nz,.sync
        call NRXS
        ret c
        ld hl,NOP_
        cp (hl)
        jr nz,.sync
        call NRXS
        ret c
        ld c,a
        call NRXS
        ret c
        ld b,a
        or a
        scf
        ret nz               ; no answer is that long
        ld a,c
        cp 2
        ret c
        cp 160
        ccf
        ret c
        ld (NANSLEN),bc
        ld hl,NANS
.r:     call NRXS
        ret c
        ld (hl),a
        inc hl
        dec c
        jr nz,.r
        call NRXS             ; the check byte: the sum is then 0
        ret c
        ld a,d
        or a
        ret z
        scf
        ret

NTXS:    ld e,a
        add a,d
        ld d,a
        ld a,e
NTXB:    push af
.w:     in a,(P_NSST)
        bit 1,a
        jr nz,.w
        pop af
        out (P_NSER),a
        ret
NRXS:    call NRXB
        ret c
        ld e,a
        add a,d
        ld d,a
        ld a,e
        or a
        ret
NRXB:    push hl
.w:     in a,(P_NSST)
        bit 0,a
        jr nz,.got
        in a,(P_FRAME)
        ld hl,NSTART
        sub (hl)
        cp NET_FRAMES
        jr c,.w
        pop hl
        scf
        ret
.got:   in a,(P_NSER)
        pop hl
        or a
        ret
