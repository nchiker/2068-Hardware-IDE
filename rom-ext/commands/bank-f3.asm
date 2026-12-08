; Command bank $F3: storage (step E; docs/STEP_E_PLAN.md, docs/STORAGE.md). Written for TS2068 Hardware Lab (MIT).
;
; THE TAPE DOOR (step E3). The Extension ROM's tape routines W_TAPE ($0068) and R_TAPE ($00FC) are what stock SAVE, LOAD, VERIFY and MERGE call.
; The command hardware (core/command-hw.js) shows this bank over slot 1 at a fetch there, with the Extension ROM in chunk 0 ($F4 = 1) and
; no command bank shown, and puts "JP wdoor" / "JP rdoor" over those bytes; the door's first instruction is DI. Here:
;   a name that starts "c:" (8 characters after it at most, as stock names hold 10) is a file on the storage part: "c:hi" is HI.TAP;
;   a name with a dot ("c:game.tap") is taken as it is. A file is a tape on disk: blocks of [length, 2 bytes][flag][bytes][check byte].
;   "t:" is the tape: the two letters come off the name and the call goes on to the Extension ROM; so does a name with no prefix;
;   "w:" is the web (step N): SAVE and the others are J; OPEN # and MOVE's source go on to bank F4;
;   "m:" is the RAM disk (step E6): a second volume inside the storage part. The volume register ($CD) is written from the name's prefix (volnote notes it, sendname and CAT
;   write it); everything else is as for "c:". An unformatted m: has no media: J.
; The bank works with the Extension ROM in chunk 0 ($F4 stays 1; the gate is not used, as HOME is not there). It leaves by the gate's
; LEAVENOW with the target on the stack; the next fetch is stock's RET at $3045. Reports are raised after $F4 is put back to 0 (HOME in
; chunk 0) and with interrupts on, by stock's own RAISE.
; State (the command hardware's 256 bytes, which a reset clears, so NEW does): byte 0 the mode, byte 1 the program's chosen handle.
;   mode 0 nothing   1 SAVE: the header is written, the data block comes next   2 LOAD: a file is the tape, between statements
;   3 LOAD: a file is the tape, in the middle of a statement (a header was served; the next block is asked for)
; Handle 3 is the door's. A header with any name closes what a mode left open; a "c:" LOAD opens the file anew.
; Words: *tape (eject the file that is the tape). The plain words CAT and ERASE "c:name" (owner's decision 17; below, "plain words").
        DEVICE NOSLOT64K
        include "lib.inc"
        include "storage.inc"

HANDLE    equ 3                 ; the door's handle
MODE      equ 0
SAVEDH    equ 1
HEADLEN   equ 17
VOLV      equ 22                ; the volume of the name last read (prefix): 0 c:, 1 m:
EXHSR     equ $F4
; The Extension ROM (the build checks these bytes: commands-build.mjs RELIED_ON_EXROM)
WBORD     equ $00E5             ; W_TAPE's return: the border, interrupts on, BREAK
WGOON     equ $0077             ; W_TAPE after its first instructions (INC DE)
SAVEGO    equ $088D             ; SAVE after its message and key wait
SAVEGO2   equ $089D             ; SAVE after its 1 s wait
RGOON     equ $00FF             ; R_TAPE after its first instructions (DI)

        MACRO GOTO where
        ld hl,where
        push hl
        jp LEAVENOW
        ENDM

        BANKHEADER names, 1
        ASSERT $ == TAPEW
        jp wdoor
        ASSERT $ == TAPER
        jp rdoor
        ASSERT $ == TAPES
        jp skipmsg
        ASSERT $ == TAPEP
        jp skippause
        ASSERT $ == WORDSE
        jp wordserr
        ASSERT $ == WORDSC
        jp wordscat
        ASSERT $ == WORDSR
        jp wordserase
        ASSERT $ == PICOPEN
        jp picopen
        ASSERT $ == PICOUT
        jp picout
        ASSERT $ == PICIN
        jp picin
        ASSERT $ == PICCLOSE
        jp picclose
        ASSERT $ == PICDROP
        jp picdrop
        ASSERT $ == OPENENTRY
        jp opendoor
        ASSERT $ == STRDRV
        jp strdrv
names:  db "tape",0
        dw tape
        db "speed",0            ; step H: after the hot words, which are in F0 (the search stops at the first bank with the name)
        dw speedcmd
        db 0

; Two more doors, for an armed "c:" SAVE (the command hardware: core/command-hw.js). Stock's SAVE asks "Start tape, then press any key" and waits
; for a key (EXROM $086B-$088C), and waits 50 frames between the header and the data ($0898). Neither means anything for a file: the first goes on at $088D,
; the second (the header is written: mode 1) on at $089D. Interrupts stay off until stock's W_TAPE ends (its own EI at W_BORD); no HALT comes before.
skipmsg:  di
          GOTO SAVEGO
skippause: di
          GOTO SAVEGO2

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
getmode: ld b,MODE
        jr getvar
setmode: ld c,a                 ; the mode A. Loses BC, A.
        ld b,MODE
        jr putvar

; Is the storage part fitted? Z if so.
fitted: ld a,ST_VER
        call getreg
        cp 1
        ret
; The program's chosen handle kept, then ours chosen; and put back.
usehandle:
        ld b,ST_HANDLE
        ld c,HANDLE
        jp setreg
savehandle:
        ld a,ST_HANDLE
        call getreg
        ld c,a
        ld b,SAVEDH
        call putvar
        jr usehandle
restorehandle:
        ld b,SAVEDH
        call getvar
        ld c,a
        ld b,ST_HANDLE
        jp setreg
; Wait until BUSY is 0. SPACE gives up (BREAK): ABORT, and carry with A = the report. Otherwise carry clear. Keeps BC, DE, HL.
waitbusy:
.w:     ld a,ST_STAT
        call getreg
        rra
        ret nc
        call isbreak
        jr nc,.w
; BREAK: stop waiting, nothing is aborted (ABORT drops every handle's queued work: review E3-E5, finding 6). The caller closes its own handle, which waits for the
; part to finish what it was doing (stcmdq). Carry and A = the report D.
abort:  ld a,REPORTD
        scf
        ret
; The part is told to give up everything: only when it has not answered for about a second (stcmdq).
abortall:
        push bc
        ld b,ST_CMD
        ld c,C_ABORT
        call setreg
        pop bc
        ld a,REPORTD
        scf
        ret
; Carry if BREAK is being pressed. The tape door's rule is SPACE alone (as stock's tape routines test it, BRKMODE 0); streams, CAT and MOVE use stock's BREAK,
; CAPS SHIFT and SPACE (BRKMODE 1). Keeps BC, DE, HL.
BRKMODE   equ 21
isbreak:
        push bc
        ld b,BRKMODE
        call getvar
        ld c,a
        ld a,$7F
        in a,($FE)
        rra
        jr c,.no                ; SPACE is up
        ld a,c
        or a
        jr z,.yes               ; SPACE alone is BREAK for the tape
        ld a,$FE
        in a,($FE)
        rra
        jr c,.no                ; CAPS SHIFT is up
.yes:   pop bc
        scf
        ret
.no:    pop bc
        or a
        ret
brk0:   push af
        push bc
        ld c,0
        jr brkgo
brk1:   push af
        push bc
        ld c,1
brkgo:  ld b,BRKMODE
        call putvar
        pop bc
        pop af
        ret
; Part error A (1-10) to a report, carry set. 1 no media J, 2 not found F, 3 bad name F, 4 full "4", 5 read-only J, 6 failed R, 7 J, 8 R, 9 D, 10 J.
maperr: dec a
        cp 10
        jr c,.k
        ld a,9
.k:     ld e,a
        ld d,0
        ld hl,errtab
        add hl,de
        ld a,(hl)
        scf
        ret
errtab: db REPORTJ,REPORTF,REPORTF,REPORT4,REPORTJ,REPORTR,REPORTJ,REPORTR,REPORTD,REPORTJ
; Command A on the chosen handle, then wait. Carry and A = the report if it failed. Loses DE, HL, BC.
stcmd:  call sendcmd
        call waitbusy
        ret c
stdone: ld a,ST_STAT
        call getreg
        and S_ERROR
        ret z
        ld a,ST_ERR
        call getreg
        jr maperr
sendcmd:
        ld c,a
        ld b,ST_CMD
        jp setreg
; The same, for a clean-up (a CLOSE after an error or a BREAK): SPACE does not stop it (it would drop the CLOSE), but it gives up when
; the part has not answered in 65,536 looks (about a second), with ABORT.
stcmdq: push af                 ; a command written while another runs is ignored, so wait for the part first (a BREAK leaves one running)
        ld bc,0
.w0:    ld a,ST_STAT
        call getreg
        rra
        jr nc,.go
        dec bc
        ld a,b
        or c
        jr nz,.w0
        pop af
        jp abortall
.go:    pop af
        call sendcmd
        ld bc,0
.w:     ld a,ST_STAT
        call getreg
        rra
        jr nc,stdone
        dec bc
        ld a,b
        or c
        jr nz,.w
        jp abortall
; Wait until the chosen handle has bytes to read or room to write. Out: BC = how many (1-256); or carry and A = the report: the end of the
; file (R), a failed handle, BREAK. Keeps DE, HL.
waitdata:
        call isbreak            ; BREAK, even when nothing has to be waited for (a long transfer must be stoppable)
        jp c,abort
.again: call waitbusy
        ret c
        ld a,ST_AVL
        call getreg
        ld c,a
        ld a,ST_AVH
        call getreg
        ld b,a
        ld a,ST_STAT
        call getreg
        bit B_ERROR,a
        jr nz,.err
        ld a,b
        or c
        ret nz
        ld a,ST_STAT
        call getreg
        bit B_EOF,a
        jr nz,.eof
        call isbreak
        jr nc,.again
        jp abort
.eof:   ld a,REPORTR
        scf
        ret
.err:   ld a,ST_ERR
        call getreg
        jp maperr
; Is the chosen handle at the end of its file (nothing left to read)? Z if so. Waits for a refill first.
atend:  call waitbusy
        ld a,ST_AVL
        call getreg
        ld c,a
        ld a,ST_AVH
        call getreg
        or c
        ret nz
        ld a,ST_STAT
        call getreg
        and 1 << B_EOF
        cp 1 << B_EOF
        ret
; The chosen handle's XOR register cleared; the data register left chosen.
clearxor:
        ld a,ST_XOR
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,ST_DATA
        out (SELECT),a
        ret
; The same, keeping the program's chosen handle.
dropsafe:
        call savehandle
        call dropfile
        jp restorehandle
; Close handle 3 and forget the mode.
dropfile:
        call usehandle
        ld a,C_CLOSE
        call stcmdq
        xor a
        jp setmode

; ---- names -------------------------------------------------------------------------------------------------------------
; HL = a stock name (10 bytes, or any text with at least 2). Out: A = "c", "t", "m" or "w" if it starts with that letter (capital or small) and ":", else 0. Keeps HL.
prefix: ld a,(hl)
        or $20
        cp 'c'
        jr z,.c
        cp 't'
        jr z,.c
        cp 'w'
        jr z,.c
        cp 'm'
        jr nz,.no
.c:     inc hl
        ld a,(hl)
        dec hl
        cp ':'
        jr nz,.no
        ld a,(hl)
        or $20
        jr volnote
.no:    xor a
        ret
; The volume of the name: VOLV = 1 for "m", else 0. Keeps A, BC, DE, HL.
volnote:
        push bc
        push af
        ld c,0
        cp 'm'
        jr nz,.k
        inc c
.k:     ld b,VOLV
        call putvar
        pop af
        pop bc
        ret
; The volume register from VOLV, for the next command that takes a name (OPEN, ERASE, DIR, INFO). Loses A. Keeps BC, DE, HL.
setvolreg:
        push bc
        ld b,VOLV
        call getvar
        ld c,a
        ld b,ST_VOL
        call setreg
        pop bc
        ret
; HL = a stock name that starts "t:": the two letters come off, the rest moves left, spaces fill. Loses BC, DE, HL.
strip:  ld d,h
        ld e,l
        inc hl
        inc hl
        ld bc,8
        ldir
        ex de,hl
        ld (hl),' '
        inc hl
        ld (hl),' '
        ret
; HL = the characters after "c:" in a stock name: out B = how many before the first space (8 at most). Keeps HL.
cutname:
        push hl
        ld b,0
.n:     ld a,(hl)
        cp ' '
        jr z,.d
        inc b
        inc hl
        ld a,b
        cp 8
        jr nz,.n
.d:     pop hl
        ret
; HL = characters, B = how many: write them as a name through the stream register of the chosen (closed) handle, add ".TAP" if there is no dot,
; and the zero. The part folds capitals. Loses A, BC, D, HL.
; VOLV must have been set before this: by prefix/volnote (SAVE, LOAD, ERASE, OPEN #, MOVE's mvopen), by picopen, or by CAT. No path sends a name with no prefix (checked 2026-12-04).
sendname:
        call setvolreg          ; (E6) c: or m:, for the command that takes this name
        ld a,ST_DATA
        out (SELECT),a
        ld d,0
        ld a,b
        or a
        jr z,.end
.ch:    ld a,(hl)
        cp '.'
        jr nz,.nd
        inc d
.nd:    out (DATA),a
        inc hl
        djnz .ch
.end:   ld a,d
        or a
        jr nz,.zero
        ld hl,tapext
        ld b,4
        ld c,DATA
        otir
.zero:  xor a
        out (DATA),a
        ret
tapext: db ".TAP"

; ---- bytes through the stream register -------------------------------------------------------------------------------
; One byte from the chosen handle: A. Carry and A = the report if it cannot. Keeps BC, DE, HL.
rdbyte: push bc
        push hl
        call waitdata
        jr c,.e
        ld a,ST_DATA
        out (SELECT),a
        in a,(DATA)
        or a
.e:     pop hl
        pop bc
        ret
; HL = two bytes (low first). Keeps BC, DE.
rdword: call rdbyte
        ret c
        ld l,a
        call rdbyte
        ret c
        ld h,a
        ret
; HL = where from, DE = how many: through the stream register to the chosen handle. Carry and A = the report on failure. Out: HL after the last.
writepieces:
.n:     ld a,d
        or e
        ret z
        call waitdata
        ret c
        ld a,c
        sub e
        ld a,b
        sbc a,d
        jr c,.ok
        ld b,d
        ld c,e
.ok:    push bc
        ld a,ST_DATA
        out (SELECT),a
        ld b,c                  ; 0 means 256
        ld c,DATA
        otir
        pop bc
        ex de,hl
        or a
        sbc hl,bc
        ex de,hl
        jr .n
; HL = where to, DE = how many: from the handle. The same.
loadpieces:
.n:     ld a,d
        or e
        ret z
        call waitdata
        ret c
        ld a,c
        sub e
        ld a,b
        sbc a,d
        jr c,.ok
        ld b,d
        ld c,e
.ok:    push bc
        ld a,ST_DATA
        out (SELECT),a
        ld b,c
        ld c,DATA
        inir
        pop bc
        ex de,hl
        or a
        sbc hl,bc
        ex de,hl
        jr .n
; The same, comparing with memory (VERIFY): a difference is R.
verifypieces:
.n:     ld a,d
        or e
        ret z
        call waitdata
        ret c
        ld a,c
        sub e
        ld a,b
        sbc a,d
        jr c,.ok
        ld b,d
        ld c,e
.ok:    push bc
        ld a,ST_DATA
        out (SELECT),a
        ld b,c
.v:     in a,(DATA)
        cp (hl)
        jr nz,.bad
        inc hl
        djnz .v
        pop bc
        ex de,hl
        or a
        sbc hl,bc
        ex de,hl
        jr .n
.bad:   pop bc
        ld a,REPORTR
        scf
        ret
; HL = how many: read and throw away.
skippieces:
.n:     ld a,h
        or l
        ret z
        call waitdata
        ret c
        ld a,c
        sub l
        ld a,b
        sbc a,h
        jr c,.ok
        ld b,h
        ld c,l
.ok:    push bc
        ld a,ST_DATA
        out (SELECT),a
        ld b,c
.d:     in a,(DATA)
        djnz .d
        pop bc
        or a
        sbc hl,bc
        jr .n

; ---- SAVE: W_TAPE ----------------------------------------------------------------------------------------------------
; Entry from the patched fetch at W_TAPE: A = the flag (0 a header, $FF data), DE = how many bytes, IX = where from; the return address of the
; caller is on the stack. Interrupts were on or off; off now.
wdoor:  di
        call brk0
        push af
        push bc
        push de
        push hl
        or a
        jp m,.data
        call getmode            ; a header
        ld c,a
        push ix
        pop hl
        inc hl                  ; the name
        call prefix
        cp 'w'
        jp z,webname
        cp 'c'
        jr z,.open
        cp 'm'
        jr z,.open
        cp 't'
        jr nz,.old
        call strip
.old:   ld a,c
        or a
        call nz,dropfile        ; a file left over from an earlier call (a BREAK between header and data, or a file that is the tape)
.pass:  pop hl                  ; as stock's own W_TAPE begins
        pop de
        pop bc
        pop af
        ld hl,WBORD
        push hl
        ld hl,WGOON
        push hl
        ld hl,$1F80
        bit 7,a
        jr z,.hd
        ld hl,$0C98
.hd:    ex af,af'
        jp LEAVENOW
.open:  ld a,c
        or a
        call nz,dropfile
        call fitted
        jp nz,nodev
        call savehandle
        push ix
        pop hl
        ld de,3
        add hl,de               ; the name after "c:"
        call cutname
        call sendname
        ld a,C_OPENW
        call stcmd
        jp c,fail
        ld a,1
        call setmode
        pop hl
        pop de
        pop bc
        pop af
        call wrhdr
        jp c,fail
        jr ok
.data:  call getmode
        cp 4
        jr nz,.w2
        call dropsafe           ; stale
        jr .pass
.w2:    cp 1
        jr nz,.pass
        call savehandle
        pop hl
        pop de
        pop bc
        pop af
        call wrdata
        jp c,fail
        xor a
        call setmode
ok:     call restorehandle
        scf
        GOTO WBORD
okno:   call restorehandle
        or a
        GOTO WBORD
; The file's header block from the 17 bytes at IX, the name without its "c:". Out: carry and A on failure.
wrhdr:  ld a,ST_DATA
        out (SELECT),a
        ld a,HEADLEN+2
        out (DATA),a
        xor a
        out (DATA),a
        call clearxor
        xor a
        out (DATA),a            ; the flag
        ld a,(ix+0)
        out (DATA),a            ; the type
        push ix
        pop hl
        ld de,3
        add hl,de
        ld c,DATA
        ld b,8
        otir                    ; the name, without the prefix
        ld a,' '
        out (DATA),a
        out (DATA),a
        push ix
        pop hl
        ld de,11
        add hl,de
        ld b,6
        otir                    ; length, and the two numbers
        ld a,ST_XOR
        call getreg
        ld b,a
        ld a,ST_DATA
        out (SELECT),a
        ld a,b
        out (DATA),a
        or a
        ret
; The data block of DE bytes from IX, flag A; then the file is closed. Out: carry and A on failure.
wrdata: ld c,a
        ld hl,2
        add hl,de
        jr c,.big
        ld a,ST_DATA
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
        call writepieces
        ret c
        ld a,ST_XOR
        call getreg
        push af
        call waitdata           ; room for the check byte
        jr c,.lost
        ld a,ST_DATA
        out (SELECT),a
        pop af
        out (DATA),a
        ld a,C_CLOSE
        jp stcmd
.lost:  pop de
        ret
.big:   ld a,REPORT4
        scf
        ret

; ---- LOAD, VERIFY, MERGE: R_TAPE ---------------------------------------------------------------------------------------
; Entry from the patched fetch at R_TAPE: A = the flag wanted, carry = LOAD (clear: VERIFY), DE = how many, IX = where to.
rdoor:  di
        call brk0
        push af
        push bc
        push de
        push hl
        or a
        jr nz,.data
        call getmode            ; a header: which one, and from where?
        ld c,a
        cp 3
        jp z,.take              ; in the middle of a statement (stale ones are mode 4): the next block of the file
        push ix
        pop hl
        ld de,-HEADLEN+1
        add hl,de               ; the name that was asked for
        call prefix
        cp 'w'
        jp z,webname
        cp 'c'
        jr z,.open
        cp 'm'
        jr z,.open
        cp 't'
        jr nz,.nt
        call strip
        jr .old
.nt:    ld a,c
        cp 2
        jr z,.take              ; a file is the tape
.old:   ld a,c
        cp 1
        call z,dropfile
        ld a,c
        cp 4
        call z,dropsafe         ; stale: a header or an error came between a header and its data block (the hardware says so: mode 4)
.pass:  pop hl
        pop de
        pop bc
        pop af
        inc d                   ; stock's own R_TAPE begins
        ex af,af'
        dec d
        GOTO RGOON
.open:  ld a,c
        or a
        call nz,dropfile
        call fitted
        jp nz,nodev
        call savehandle
        push ix
        pop hl
        ld de,-HEADLEN+3
        add hl,de               ; the name asked for, after "c:"
        call cutname
        call sendname
        ld a,C_OPENR
        call stcmd
        jp c,fail
        ld a,3
        call setmode
        jr .go
.data:  call getmode
        cp 4
        jr nz,.d2
        call dropsafe           ; stale: a data block with no header of ours before it is not the file's
        jr .pass
.d2:    cp 2
        jr c,.pass              ; no file is the tape
.take:  call savehandle
.go:    pop hl
        pop de
        pop bc
        pop af
        ld b,a                  ; B = the flag asked for
        ld c,0
        rl c                    ; C = 1 LOAD, 0 VERIFY
        push bc
        call serve              ; carry: it was done; NC: not this block. Errors leave by "fail".
        pop bc
        push af
        ld a,b                  ; the mode afterwards
        or a
        ld a,3
        jr z,.set               ; a header: the next block is asked for in the same statement
        call atend              ; a data block: Z if the file has ended
        ld a,2
        jr nz,.set              ; more blocks: the file stays the tape
        call dropfile           ; the end of the file: back to the tape
        jr .done
.set:   call setmode
.done:  pop af
        ld de,0
        jp c,ok
        jp okno
; The next block of the file; the file's handle is chosen. In: B = flag asked for, C = 1 LOAD / 0 VERIFY, DE = how many, IX = where to.
; Out: carry = loaded (IX after the bytes, as stock leaves it); NC = not the block asked for (it was read off the file).
; Errors: jp fail. A header asked for with a "c:" name gets that name in the header it is given, so stock sees the name it asked for.
serve:  push bc                 ; [F]
        call rdword             ; HL = the block's length
        jp c,fail
        ld a,h
        or l
        jp z,failr
        call clearxor
        call rdbyte             ; the flag
        jp c,fail
        cp b
        jr nz,.skip
        push hl
        dec hl
        dec hl
        or a
        sbc hl,de               ; the bytes the file holds against the bytes asked for
        pop hl
        jr nz,.skip
        push ix                 ; [S] the start
        push ix
        pop hl
        bit 0,c
        jr z,.ver
        call loadpieces
        jr .got
.ver:   call verifypieces
.got:   jp c,fail
        push hl                 ; [E] the end
        call rdbyte             ; the check byte
        jp c,fail
        ld a,ST_XOR
        call getreg             ; the flag, the bytes and the check byte XOR to 0
        or a
        jp nz,failr
        pop de                  ; [E]
        pop hl                  ; [S]
        pop bc                  ; [F]
        push de
        ld a,b
        or a
        jr nz,.done
        ld d,h                  ; a header: DE = its start; the name asked for is 16 before it
        ld e,l
        ld bc,-HEADLEN+1
        add hl,bc
        call prefix
        cp 'c'
        jr z,.cp
        cp 'm'
        jr nz,.done
.cp:    inc de
        ld bc,10
        ldir
.done:  pop hl
        push hl
        pop ix
        scf
        ret
.skip:  dec hl                  ; not the block asked for: read it off the file
        call skippieces
        jp c,fail
        pop bc
        or a
        ret

; ---- ways out ----------------------------------------------------------------------------------------------------------
failr:  ld a,REPORTR
; A = the report. The file is closed, the program's handle put back, HOME is paged back into chunk 0, interrupts are on, stock reports.
fail:   push af
        call dropfile
        call restorehandle
        pop af
        ld l,a
        xor a
        out (EXHSR),a
        in a,($FF)              ; and the Extension ROM's select (bit 7 of $FF) off, as stock's own switch to HOME does: the video bits stay
        res 7,a
        out ($FF),a
        ei
        GOSTOCK RAISE
nodev:  ld a,REPORTJ
        jr fail
webname: call savehandle        ; SAVE, LOAD, VERIFY, MERGE "w:...": the web is read only, and a program comes from it by MOVE
        jr nodev

; ---- *cat, *erase, *tape ----------------------------------------------------------------------------------------------
; A closed handle, 3 down to 0, chosen. Carry if none. Loses A, BC, E.
freehandle:
        ld e,3
.h:     ld b,ST_HANDLE
        ld c,e
        call setreg
        ld a,ST_STAT
        call getreg
        bit B_OPEN,a
        jr nz,.next
        or a
        ret
.next:  dec e
        jp p,.h
        scf
        ret
; A command failed (or a handle was not free): report A. The handle we chose is closed, the program's put back.
nohandle:
        call restorehandle      ; (no handle of ours was chosen: nothing is closed)
        ld l,REPORTJ
        GOSTOCK RAISE
cfail:  push af
        ld a,C_CLOSE
        call stcmdq
        call restorehandle
        pop af
        ld l,a
        GOSTOCK RAISE
; "name" for *erase, or "c:" for *cat: out DE = the text, BC = how long. Running only (call ends first).
getstring:
        ld hl,(STKEND)
        ld bc,-5
        add hl,bc
        ld (STKEND),hl
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        ret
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
; Print the text at HL up to a zero.
pstr:   ld a,(hl)
        or a
        ret z
        call pchar
        inc hl
        jr pstr
; DEHL / 10: out DEHL the quotient, A the remainder.
div10:  ld b,32
        xor a
.l:     add hl,hl
        rl e
        rl d
        rla
        cp 10
        jr c,.n
        sub 10
        inc l
.n:     djnz .l
        ret
; Print DEHL in decimal.
print32:
        ld c,0
.d:     push bc
        call div10
        pop bc
        push af
        inc c
        ld a,d
        or e
        or h
        or l
        jr nz,.d
.p:     pop af
        add a,'0'
        call pchar
        dec c
        jr nz,.p
        ret

; ---- plain words: CAT and ERASE (the command hardware: core/command-hw.js, "The plain words") --------------------------------------
; Stock's syntax table wants a comma after the first argument of CAT, FORMAT, MOVE and ERASE, so plain `CAT` and `ERASE "c:x"` are syntax errors on stock.
; The hardware noted the read of the word's table offset, and brought this bank in at stock's error entry $0008 (entry wordserr: the registers are those of the
; error, the stack holds the RST 8's return) or at CAT's or ERASE's own routine (wordscat, wordserase: the statement had a comma and a second argument).
; Then the bank reads and runs the whole statement as door 1 does for "*": it finds
;   1. the statement's end-of-statement word ENDBTT on the stack (stock pushes it at the start of every statement; the first one above the stack pointer
;      is this statement's. Searched upward word by word, 24 words at most);
;   2. the statement's start: the line is the typed line (E_LINE to WORKSP; a typed program line starts with its number, skipped) or the program line that
;      holds CH_ADD (the error's place); from the line's start the statements are walked ("lineof", "stmt": ":" and THEN end one, quotes are skipped,
;      the 6 bytes after $0E, REM to the end of the line) until the one that holds CH_ADD. It works while a line is checked and while it runs, in a typed
;      command and inside a program line, and in a line of several statements.
; If the statement's word is not CAT or ERASE (FORMAT, MOVE: E5, E6; anything else, such as PEEK 6470 read in a statement that failed) the error goes on to stock
; exactly (the gate's "pass"). Then: the stack is cut back to ENDBTT, CH_ADD is put after the word, the calculator's stack is reset, and cat or erase runs as a "*" command does.
wordserr:
        push af
        push bc
        push de
        push hl
        ld c,0                  ; the kind: 0 the error entry, else the token of the word whose routine came
        jr wordsgo
wordscat:
        push af
        push bc
        push de
        push hl
        ld c,TOKCAT
        jr wordsgo
wordserase:
        push af
        push bc
        push de
        push hl
        ld c,TOKERASE
wordsgo:
        push bc                 ; the kind in C
        ld a,c
        or a
        jr z,.scan              ; the error entry: stock refused the statement
        ; A class 5 entry: stock accepted it (a comma and a second argument). Ours only at run time and when the first argument, now on the
        ; calculator's stack, is a string that starts with a device prefix (c:, m:, t:); anything else is stock's, exactly.
        bit 7,(iy+1)            ; FLAGS: running, or only checking?
        jp z,class5pass
        bit 6,(iy+1)            ; the last expression was a number
        jp nz,class5pass
        ld hl,(STKEND)
        ld de,-5
        add hl,de
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)               ; DE = the text, BC = its length
        ld a,b
        or a
        jr nz,.long
        ld a,c
        cp 2
        jp c,class5pass
.long:  ex de,hl
        call prefix
        or a
        jp z,class5pass
        pop bc
        push bc                 ; the kind back in C
.scan:
        ld hl,10                ; past the kind and our four registers: stock's return address
        add hl,sp
        ld b,24
.up:    ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld a,e
        cp low ENDBTT
        jr nz,.no
        ld a,d
        cp high ENDBTT
        jr z,.found
.no:    djnz .up
        jp wordsfail
.found: dec hl
        dec hl                  ; HL = where ENDBTT is on the stack
        push hl
        ld de,(CHADD)           ; DE = where stock was
        call lineof
        jp c,wordslost
        call stmt
        jp c,wordslost
.sp:    ld a,(hl)               ; past spaces to the word
        cp ' '
        jr nz,.w
        inc hl
        jr .sp
.w:     inc hl
        ex de,hl                ; DE = after the word (CH_ADD stays as stock left it until the word is ours)
        pop hl                  ; ENDBTT's place
        pop bc                  ; the kind
        cp TOKCAT
        jr z,.ours
        cp TOKERASE
        jr z,.ours
        cp TOKMOVE
        jr z,.ours
        cp TOKFORMAT
        jr z,.ours
        ld a,c                  ; not ours: the error entry goes on as stock's (its four registers are on the stack); a class 5 entry cannot be here
        or a
        jp z,pass
        jp nonsense
.ours:  ld b,a
        ld a,c
        or a
        jr nz,.go
        push hl                 ; the error entry: stock refused the statement. Ours when the statement is bare, or its first argument is
        push de                 ; a literal with a device prefix, or anything not a number or a literal without one (a variable...)
        call argok
        pop de
        pop hl
        jp c,pass               ; stock's own refusal (CAT 1,2; CAT "a")
        ld a,b
        cp TOKMOVE
        jr nz,.go
        push hl                 ; MOVE needs a TO with something after it in the statement; else stock's own error (cursor and all)
        push de
        push bc
        call hasto
        pop bc
        pop de
        pop hl
        jp c,pass
.go:    ld a,b
        ld sp,hl                ; drop the error and our registers: "end of statement" is on top
        bit 7,(iy+1)
        call z,strip0e          ; a line being checked: stock has already put each number's hidden copy into it; reading again would put a second one
        ld (CHADD),de
        ld c,a
        CALLSTOCK X_CALC
        rst $18                 ; the first character after the word, past spaces
        ld a,c
        cp TOKCAT
        jp z,cat
        cp TOKMOVE
        jp z,move
        cp TOKFORMAT
        jp z,format
        jp erase
; The stack: the kind, our four registers, stock's class 5 return. Go on in stock's routine with B = the word's token, as if we were not here.
class5pass:
        pop bc
        ld b,c
        pop hl
        pop hl
        pop hl
        pop af
        GOSTOCK CLASS5GO
wordslost:
        pop hl
wordsfail:
        pop bc
        ld a,c
        or a
        jp z,pass               ; the error as stock would have it: the four registers on the stack
        jp nonsense
; FORMAT "m:";n  (E6): the RAM disk m: made empty, n KB (0 removes it, at most 1,024: 4 Out of memory past that). Nothing else is ours: FORMAT "c:" and the rest are J.
format: CALLSTOCK EXPRN
        bit 6,(iy+1)            ; a number first: nonsense
        jp nz,nonsense
        ld hl,(CHADD)
        ld a,(hl)
        cp ','                  ; the comma form is stock's: it ran into J at run time (the door sees that J), so J again
        jp z,refused
        cp ';'
        jp nz,nonsense
        rst $20
        NUMBER
        call ends
        call brk1
        CALLSTOCK FP2BC         ; BC = n; carry if over 65535, NZ if negative
        jp c,outofrange
        jp nz,outofrange
        push bc
        call getstring
        ld a,b
        or a
        jr nz,.no
        ld a,c
        cp 2
        jr nz,.no
        ld a,(de)
        or $20
        cp 'm'
        jr nz,.no
        inc de
        ld a,(de)
        cp ':'
        jr nz,.no
        call fitted
        jr nz,.no
        pop de                  ; n KB
        ld b,ST_RES
        ld c,e
        call setreg
        inc b
        ld c,d
        call setreg
        inc b
        ld c,0
        call setreg
        inc b
        call setreg
        ld a,C_FORMAT
        call stcmd
        jr c,.fail
        DONE
.fail:  ld l,a
        GOSTOCK RAISE
.no:    pop bc
        jp refused
; DE = just after the word. Out: carry if the statement is not ours (a number, or a text with no device prefix, comes first). Loses A, HL.
argok:  ex de,hl
.sp:    ld a,(hl)
        cp ' '
        jr nz,.c
        inc hl
        jr .sp
.c:     cp ENTER
        ret z
        cp ':'
        ret z
        cp '"'
        jr z,.q
        cp '.'
        jr z,.bad
        cp '0'
        jr c,.ok
        cp '9'+1
        jr nc,.ok
.bad:   scf
        ret
.ok:    or a
        ret
.q:     inc hl
        call prefix
        or a
        jr z,.bad
        ret
; DE = where stock was. Out: HL = the first character of the line's statements; carry if CH_ADD is in no line.
lineof: ld hl,(ELINE)
        or a
        sbc hl,de
        jr z,.edit
        jr nc,.prog             ; E_LINE is above: not the typed line
        ld hl,(WORKSP)
        or a
        sbc hl,de
        jr z,.prog
        jr c,.prog
.edit:  ld hl,(ELINE)           ; a typed program line starts with its number: digits, spaces, perhaps a hidden $0E number
.num:   ld a,(hl)
        cp ' '
        jr z,.skip
        cp '0'
        jr c,.done
        cp '9'+1
        jr nc,.done
.skip:  inc hl
        jr .num
.done:  or a
        ret
.prog:  ld hl,(PROG)
.line:  push hl
        ld bc,(VARS)
        or a
        sbc hl,bc
        pop hl
        jr nc,.fail             ; at the variables: the program is over
        inc hl
        inc hl                  ; past the line number
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl                  ; HL = the first character, BC = the length
        push hl
        add hl,bc
        ld b,h
        ld c,l                  ; BC = the next line
        ld h,d
        ld l,e
        or a
        sbc hl,bc               ; where stock was, less the next line
        pop hl
        jr c,.ok
        ld h,b
        ld l,c
        jr .line
.ok:    or a
        ret
.fail:  scf
        ret
; HL = the first character of a statement, DE = where stock was. Out: HL = the first character of the statement that holds DE (a statement ends at its ":",
; THEN or end of line); carry if there is none.
stmt:   push hl
        call stmtend
        push hl
        or a
        sbc hl,de
        pop hl                  ; flags kept
        jr nc,.here             ; the end is at or past stock's place: this is the statement
        ld a,(hl)
        cp ENTER
        jr z,.none
        inc hl
        pop af                  ; drop the old start
        jr stmt
.here:  pop hl
        or a
        ret
.none:  pop hl
        scf
        ret
; HL = the first character of a statement. Out: HL = the ":", THEN or ENTER that ends it. Quotes skip text, REM goes to the end of the line, $0E marks a number's hidden copy (5 bytes).
stmtend:
        ld b,0
.l:     ld a,(hl)
        cp ENTER
        ret z
        bit 0,b
        jr nz,.in
        cp '"'
        jr z,.q
        cp ':'
        ret z
        cp TOKTHEN
        ret z
        cp TOKREM
        jr z,.rem
        cp $0E
        jr nz,.n
        inc hl
        inc hl
        inc hl
        inc hl
        inc hl
.n:     inc hl
        jr .l
.in:    cp '"'
        jr nz,.n
        ld b,0
        jr .n
.q:     ld b,1
        jr .n
.rem:   inc hl
        ld a,(hl)
        cp ENTER
        jr nz,.rem
        ret

cat:    ld hl,(CHADD)
        ld a,(hl)
        cp ENTER
        jr z,.none
        cp ':'
        jr z,.none
        CALLSTOCK EXPRN
        bit 6,(iy+1)            ; FLAGS: a number is nonsense here
        jp nz,nonsense
        call ends
        call getstring
        call prefixed           ; the text must be "c:" and nothing more
        jp nz,refused
        ld a,b
        or a
        jp nz,refused
        ld a,c
        cp 2
        jp nz,refused
        jr .run
.none:  call ends
        ld b,VOLV               ; a bare CAT lists c:
        ld c,0
        call putvar

.run:   call brk1
        call fitted
        jp nz,refused
        ld a,2
        CALLSTOCK CHOOSESTREAM  ; the upper screen
        ld de,0                 ; DE = the first entry of this page
; A page is read into a buffer on the stack and its handle closed BEFORE anything is printed: printing can raise (scroll? answered N, BREAK) and
; then no handle of ours is open and the program's chosen handle is back (review E3-E5, finding 3).
.page:  push de                 ; this page's first entry
        call savehandle
        call freehandle
        jp c,nohandle
        pop de
        push de
        ld b,ST_RES
        ld c,e
        call setreg
        inc b
        ld c,d
        call setreg
        inc b
        ld c,0
        call setreg
        inc b
        call setreg
        call setvolreg
        ld a,C_DIR
        call stcmd
        jp c,cfail
        ld a,ST_AVL
        call getreg
        ld c,a
        ld a,ST_AVH
        call getreg
        ld b,a
        or c
        jr z,.empty
        ld d,b
        ld e,c
        ld hl,-256
        add hl,sp
        ld sp,hl
        ld a,ST_DATA
        out (SELECT),a
        ld b,e                  ; (256 is 0 here)
        ld c,DATA
        inir
        ld a,ST_STAT
        call getreg
        and 1 << B_EOF
        ld c,a
        srl d
        rr e
        srl d
        rr e
        srl d
        rr e
        srl d
        rr e                    ; E = the entries on this page
        ld d,c                  ; D = the end-of-list bit
        push de
        ld a,C_CLOSE
        call stcmd
        jp c,cfail
        call restorehandle
        pop de
        push de
        ld b,e
        ld hl,2
        add hl,sp
.entry: push bc
        call printentry
        pop bc
        djnz .entry
        pop de
        ld hl,256
        add hl,sp
        ld sp,hl
        pop hl
        ld a,d
        or a
        jr nz,.info
        ld de,16
        add hl,de
        ex de,hl
        jp .page
.empty: ld a,C_CLOSE
        call stcmd
        jp c,cfail
        call restorehandle
        pop de
.info:  call savehandle
        call freehandle
        jp c,nohandle
        call setvolreg
        ld a,C_INFO
        call stcmd
        jp c,cfail
        ld b,ST_RES
        call .res               ; DE:HL = the free bytes
        call restorehandle
        call print32
        ld hl,freetext
        call pstr
        DONE
.res:   ld a,b
        call getreg
        ld l,a
        inc b
        ld a,b
        call getreg
        ld h,a
        inc b
        ld a,b
        call getreg
        ld e,a
        inc b
        ld a,b
        call getreg
        ld d,a
        ret
freetext: db " bytes free",ENTER,0
; DE = text, BC = length: is it "c:..." (Z)?
prefixed:
        ld a,b
        or a
        jr nz,.ok
        ld a,c
        cp 2
        jr nc,.ok
        or 1                    ; too short: NZ
        ret
.ok:    ex de,hl
        call prefix
        ex de,hl
        cp 'm'
        ret z
        cp 'c'
        ret
; One entry of a listing: HL = its 16 bytes (12 of name, zero filled, and 4 of size), printed as a line. Out: HL = the next entry.
printentry:
        push hl
        ld b,12
        ld c,0
.n:     ld a,(hl)
        or a
        jr z,.pad
        call pchar
        inc hl
        inc c
        djnz .n
.pad:   ld a,c
        cp 13
        jr nc,.size
        ld a,' '
        call pchar
        inc c
        jr .pad
.size:  pop hl
        push hl
        ld de,12
        add hl,de
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld h,b
        ld l,c
        call print32
        ld a,ENTER
        call pchar
        pop hl
        ld de,16
        add hl,de
        ret

erase:  CALLSTOCK EXPRN
        bit 6,(iy+1)
        jp nz,nonsense
        call ends
        call getstring
        call prefixed
        jp nz,refused           ; no prefix is the tape: it cannot erase
        ld a,b
        or a
        jr nz,.bad
        ld a,c
        cp 16
        jr nc,.bad
        call fitted
        jp nz,refused
        push de
        push bc
        call savehandle
        call freehandle
        jp c,nohandle
        pop bc
        pop hl                  ; the text, after "c:"
        inc hl
        inc hl
        ld a,c
        sub 2
        ld b,a
        call sendname
        ld a,C_ERASE
        call stcmd
        jp c,cfail
        call restorehandle
        DONE
.bad:   ld l,REPORTF            ; a name that is too long
        GOSTOCK RAISE
; *speed 1|2|4|8: the CPU at that many times stock, up to the speed chosen in the app; a larger number is the app's speed (silently).
; *speed alone: back to the app's speed. Registers $08 (written) and $09 (the app's speed); 0 = 1x, 1 = 2x, 2 = 4x, 3 = 8x. Any other number: B.
SPEEDREG   equ $08
CEILINGREG equ $09
speedcmd:
        ld hl,(CHADD)
.skip:  ld a,(hl)
        cp ' '
        jr nz,.look
        inc hl
        jr .skip
.look:  cp ':'
        jr z,.alone
        cp ENTER
        jr z,.alone
        NUMBER
        call ends
        TAKEBYTE
        ld c,a
        ld b,3                  ; B = the register value for the number A: 8 -> 3, 4 -> 2, 2 -> 1, 1 -> 0
        ld a,8
.find:  cp c
        jr z,.set
        srl a
        dec b
        jp m,outofrange
        jr .find
.set:   ld c,b
.put:   ld b,SPEEDREG
        call setreg
        DONE
.alone: call ends
        ld a,CEILINGREG
        call getreg
        ld c,a
        jr .put

tape:   call ends
        call fitted
        jp nz,refused
        call savehandle
        call dropfile
        call restorehandle
        DONE

; ---- pictures to and from a file (step E4) -----------------------------------------------------------------------------------
; Bank F1's *save and *load "c:name" screen send every block through its tapecall; with the device byte (the command hardware's byte 2) set, tapecall far-calls
; these instead of the Extension ROM's routines. The file is the same blocks as the tape ([length+2][flag][data][XOR]), written and read through a closed
; handle chosen by picopen; the program's chosen handle is kept and put back. picopen and picclose: carry and A = the report on failure (F1 raises it).
; picout and picin answer as tapecall does: carry = done; no carry and A = a report (BREAK, end of file, full ...), or A = 0 (not the block asked for, or a bad one).
; picopen: A = 0 write, 1 read; HL = the name (10 bytes, the "c:" already off).
picopen:
        call brk0
        push af
        call fitted
        jr z,.fit
        pop af
        ld a,REPORTJ
        scf
        ret
.fit:   call savehandle
        call freehandle
        jr nc,.free
        pop af
        call restorehandle
        ld a,REPORTJ
        scf
        ret
.free:  ld b,2                 ; the device byte: 1 c:, 2 m:
        call getvar
        ld c,0
        cp 2
        jr nz,.nv
        inc c
.nv:    ld b,VOLV
        call putvar
        call cutname
        call sendname
        pop af
        or a
        ld a,C_OPENW
        jr z,.cmd
        ld a,C_OPENR
.cmd:   call stcmd
        ret nc
        jp picfail
picfail:
        push af
        ld a,C_CLOSE
        call stcmdq
        call restorehandle
        call devoff
        pop af
        scf
        ret
devoff: ld b,2
        ld c,0
        jp putvar
picclose:
        ld a,C_CLOSE
        call stcmd
        jr c,picfail
        call restorehandle
        call devoff
        or a
        ret
picdrop:
        push af
        ld a,C_CLOSE
        call stcmdq
        call restorehandle
        call devoff
        pop af
        ret
; A = the flag, DE = how many, IX = where from.
picout: call brk0
        ld c,a
        ld hl,2
        add hl,de
        jr c,.big
        ld a,ST_DATA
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
        call writepieces
        jr c,perr
        ld a,ST_XOR
        call getreg
        push af
        call waitdata           ; room for the check byte
        jr c,.lost
        ld a,ST_DATA
        out (SELECT),a
        pop af
        out (DATA),a
        scf
        ret
.lost:  pop bc
        jr perr
.big:   ld a,REPORT4
perr:   or a                    ; (A is never 0 here: no carry, the report in A)
        ret
; A = the flag asked for, DE = how many, IX = where to (carry set: LOAD).
picin:  call brk0
        ld b,a
        call rdword
        jr c,perr
        ld a,h
        or l
        jr z,.bad
        call clearxor
        call rdbyte
        jr c,perr
        cp b
        jr nz,.skip
        push hl
        dec hl
        dec hl
        or a
        sbc hl,de
        pop hl
        jr nz,.skip
        push ix
        pop hl
        call loadpieces
        jr c,perr
        call rdbyte
        jr c,perr
        ld a,ST_XOR
        call getreg
        or a
        jr nz,.bad
        scf
        ret
.skip:  dec hl
        call skippieces
        jr c,perr
.bad:   xor a
        ret

; ---- OPEN #n,"c:name" (step E5) -------------------------------------------------------------------------------------------------
; Stock's OPCHAN ends a name of 0 or 2 or more characters with RST 8 "J" at $146E. The command hardware (core/command-hw.js, door 7) shows bank 3 there when $146E
; follows the JR at $146C (a longer name, not a single unknown letter), with BC = the length less one, DE = the text, the stream's place in STRMS on top of the stack
; (then OPCHAN's return, $1461). A name that starts "c:" (and is free: its stream is closed) is a file: one that exists opens for reading, a new one for writing,
; "c:+name" appends; the name is as everywhere in E (8.3, .TAP added when it has no dot). Anything else goes on to stock's J. The stream gets a channel of ours (bank 0's CHANOPEN), letter F; its
; driver is strdrv below; the record's two spare bytes hold the handle and the direction (0 read, 1 write). At most 3 files at once (handles 0-2; handle 3 is the tape
; door's): the fourth is J. The program's chosen handle is kept in the command hardware's byte 3 and put back. Reports (F, J, 4, D) are raised after that.
STREAMLETTER equ 'F'
SAVEDSTR  equ 3                 ; the program's chosen handle, kept while a stream's work goes on
CURHANDLE equ 4                 ; the handle being opened
CURDIR    equ 5                 ; and its direction
FRAME     equ 14                ; opendoor's three words and the four saved registers: the stream's place is on top of them
opendoor:
        call brk1
        push af
        push bc
        push de
        push hl
        inc bc
        ld a,b
        or a
        jp nz,.pass
        ld a,c
        cp 3
        jp c,.pass              ; "c:" and shorter: stock's J
        ex de,hl
        call prefix
        cp 'm'
        jr z,.vol
        cp 'w'
        jp z,.web
        cp 'c'
        jp nz,.pass             ; t: and everything else: stock's J
.vol:
        inc hl
        inc hl
        ld a,c
        sub 2
        ld c,a
        ld d,0
        ld a,(hl)
        cp '+'
        jr nz,.noplus
        inc hl
        dec c
        ld d,1                  ; append
.noplus:
        ld a,c
        or a
        jp z,.badname
        cp 13
        jp nc,.badname
        ld b,c
        call fitted
        jp nz,.nodev
        push hl                 ; the frame: the name, its length, the append flag
        push bc
        push de
        ld hl,FRAME
        add hl,sp
        ld e,(hl)
        inc hl
        ld d,(hl)               ; DE = the stream's place in STRMS
        ex de,hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld a,d
        or e
        jp nz,.busy             ; the stream is in use (K, S or P: stock allows it, ours does not): stock's own J
        ld a,ST_HANDLE
        call getreg
        ld c,a
        ld b,SAVEDSTR
        call putvar
        ld e,0
.h:     ld b,ST_HANDLE
        ld c,e
        call setreg
        ld a,ST_STAT
        call getreg
        bit B_OPEN,a
        jr z,.got
        inc e
        ld a,e
        cp 3
        jr nz,.h
        ld a,REPORTJ            ; no free handle
        jp .fail
.got:   ld c,e
        ld b,CURHANDLE
        call putvar
        call peekname
        ld a,d
        or a
        ld a,C_OPENA
        jr nz,.go
        ld a,C_OPENR
        call opencmd
        jr nc,.read
        cp 2
        jr nz,.rawfail
        ld a,C_OPENW
.go:    call opencmd
        jr nc,.wr
.rawfail:
        cp 11
        jr nc,.fail             ; already a report (BREAK)
        call maperr
        jr .fail
.wr:    ld d,1
        jr .opened
.read:  ld d,0
.opened:
        ld c,d
        ld b,CURDIR
        call putvar
        ld hl,FRAME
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
        ld b,CURHANDLE
        call getvar
        ld l,a
        ld b,CURDIR
        call getvar
        ld h,a                  ; HL = the driver's two bytes: handle, direction
        pop af
        ld bc,3*256+STREAMLETTER ; B = the driver's bank, C = the letter
        ld de,STRDRV
        FARCALL 0,CHANOPEN
        call putback
        ld hl,FRAME
        add hl,sp
        ld sp,hl                ; the frame and the saved registers off
        pop hl                  ; the stream's place
        ld e,(hl)
        inc hl
        ld d,(hl)
        dec hl                  ; as OPCHAN leaves it for its caller at $1461
        DONE
.fail:  push af
        call putback
        pop af
        ld l,a
        GOSTOCK RAISE
.busy:  pop de                  ; (the frame)
        pop bc
        pop hl
.pass:  pop hl
        pop de
        pop bc
        pop af
        GOSTOCK IOERRAT
.badname:
        ld l,REPORTF
        GOSTOCK RAISE
.nodev: ld l,REPORTJ
        GOSTOCK RAISE
.web:   PUSHC NETOPEN           ; on to bank F4 for good, HL = the text, C = its length, the stack as it is
        PUSHC 4
        jp tobank
; The program's chosen handle back.
putback:
        ld b,SAVEDSTR
        call getvar
        ld c,a
        ld b,ST_HANDLE
        jp setreg
; HL = the name, B = its length, D = the append flag, from opendoor's frame (above this call's return address).
peeknamex:                      ; opencmd's own return address and push af are above the frame
        ld hl,7
        jr peekgo
peekname:
        ld hl,3
peekgo: add hl,sp
        ld d,(hl)
        inc hl
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a
        ret
; The name as typed (no .TAP), then the command A on the chosen handle, and wait. Out: no carry if done; else carry and A = the part's error code (1-10), or a report (BREAK, 12).
opencmd:
        push af
        call peeknamex
        call sendname
        pop af
        call sendcmd
        call waitbusy
        ret c
        ld a,ST_STAT
        call getreg
        and S_ERROR
        ret z
        ld a,ST_ERR
        call getreg
        scf
        ret

; The driver of a file stream: B = OPOUT (A = the character), OPIN or OPCLOSE, HL = the record. It keeps IX, IY and the alternate registers. A failure is raised from here
; after the program's handle is put back (the gate leaves first): J for the wrong direction, F, 4 and D from the part. A close that fails is not reported (the stream goes).
strdrv: call brk1
        ld c,a
        ld de,RECDATA
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)               ; E = the handle, D = the direction
        ld a,b
        cp OPCLOSE
        jr z,.close
        ld a,b
        cp OPIN
        jr z,.in
.out:   ld a,d
        or a
        jr nz,.write
        ld l,REPORTJ            ; PRINT # to a file open for reading
        GOSTOCK RAISE
.write: push bc                 ; C = the character
        call selecth
        call waitdata           ; room, or the end: BREAK, a failed handle (4, J...)
        jr c,.err1
        pop bc
        ld a,ST_DATA
        out (SELECT),a
        ld a,c
        out (DATA),a
        jp unselect
.err1:  pop bc
        jr strfail
.in:    ld a,d
        or a
        jr z,.rd
        ld l,REPORTJ            ; INPUT # from a file open for writing
        GOSTOCK RAISE
.rd:    call selecth
        call waitbusy
        jr c,strfail
        ld a,ST_STAT
        call getreg
        bit B_ERROR,a
        jr z,.noerr
        ld a,ST_ERR
        call getreg
        call maperr
        jr strfail
.noerr: ld a,ST_AVL
        call getreg
        ld c,a
        ld a,ST_AVH
        call getreg
        or c
        jr z,.eof
        ld a,ST_DATA
        out (SELECT),a
        in a,(DATA)
        push af
        call unselect
        pop af
        scf
        ret
.eof:   call unselect
        ld a,1
        or a                    ; no carry, not zero: the end of the file
        ret
.close: call selecth
        ld a,C_CLOSE
        call stcmdq
        jp unselect
strfail:
        push af
        call unselect
        pop af
        ld l,a
        GOSTOCK RAISE
; The program's chosen handle kept, then E chosen; and put back. Loses A, B, C.
selecth:
        ld a,ST_HANDLE
        call getreg
        ld c,a
        ld b,SAVEDSTR
        call putvar
        ld c,e
        ld b,ST_HANDLE
        jp setreg
unselect:
        ld b,SAVEDSTR
        call getvar
        ld c,a
        ld b,ST_HANDLE
        jp setreg

        STOCKSUBS
codeend:
        ASSERT $ <= GATE

        include "gate.inc"

; ---- MOVE (step E5; docs/STEP_E_FORMAT_MOVE.md) ---------------------------------------------------------------------------------
; Above the gate. A source may also be "w:address" (step N): never a destination. MOVE "c:a" TO "c:b" | MOVE "c:a" TO #n | MOVE #n TO "c:b" | MOVE #n TO #m: copy until the end of the source. Stock refuses these (its syntax
; wants a comma), so they come by the plain words' error door (wordsgo). The statement is read here: each side is #number or a string; TO between; then
; ends (a line being checked is handed back to stock). At run time the two are taken off the calculator's stack (the destination first), the source file is
; opened first (so a missing source leaves the destination alone) and then the destination (OPEN_WRITE: a file that exists is replaced when it is closed).
; Bytes go one at a time: a file by the part's data register, a stream by stock's INCH and RST $10 (the stream is chosen each time). The end of a file
; ends the copy; a stream's end (INCH: NC NZ) too. SPACE is BREAK. A failure closes what was opened and reports as the part's errors do. Tape is not an end.
; State (the command hardware's 256 bytes): per side a kind (0 file, 1 stream, 2 web) and five bytes: stream number, the name's place, its length.
MVSK      equ 6                 ; the source's kind, the destination's, then the two sides' five bytes, then the two handles opened (FF = none)
MVDK      equ 7
MVS       equ 8                 ; source: stream, text (2), length (2)
MVD       equ 13
MVSH      equ 18
MVDH      equ 19
MVWEB     equ 2                 ; the source's kind: the web (bank F4); its name's place and length as a file's
move:   call brk1
        rst $18
        call mvarg
        ld c,a
        ld b,MVSK
        call putvar
        rst $18
        cp TOKTO
        jp nz,nonsense
        rst $20
        call mvarg
        ld c,a
        ld b,MVDK
        call putvar
        call ends
        ld b,MVDK
        call getvar
        ld b,MVD
        call mvpop
        ld b,MVSK
        call getvar
        ld b,MVS
        call mvpop
        call savehandle
        ld c,$FF
        ld b,MVSH
        call putvar
        ld c,$FF
        ld b,MVDH
        call putvar
        TRAPERR mvcaught        ; a stream's error (or ours) goes by there: nothing is left open, the old destination file stays
        ld b,MVSK
        call getvar
        cp MVWEB
        jr nz,.disk
        call mvsrc
        FARCALL 4,NETMOPEN      ; the whole file is fetched before the destination is touched
        jp c,mvfail
        jr .sdone
.disk:  or a
        jr nz,.sdone
        call mvsrc
        ld a,C_OPENR
        call mvopen
        jp c,mvfail
        ld c,a
        ld b,MVSH
        call putvar
.sdone: ld b,MVDK
        call getvar
        or a
        jr nz,.loop
        ld b,MVD+1
        call get16
        push hl
        ld b,MVD+3
        call get16
        ld b,h
        ld c,l
        pop hl
        ld a,C_OPENW
        call mvopen
        jp c,mvfail
        ld c,a
        ld b,MVDH
        call putvar
        ld b,MVSK
        call getvar
        cp 1
        jr z,.loop
        call stackroom
        jr c,.loop              ; a deep stack (many GO SUBs): byte by byte, no buffer
        call copyfiles          ; file (or web) to file: a piece of up to 256 bytes at a time
        jp c,mvfail
        jr .end
.loop:  call isbreak
        ld a,REPORTD
        jp c,mvfail
        call getb
        jr c,.have
        jr z,.end
        jp mvfail
.have:  call putb
        jp c,mvfail
        jr .loop
.end:   ld b,MVDH
        call getvar
        cp $FF
        jr z,.nodst
        ld c,a
        ld b,ST_HANDLE
        call setreg
        ld a,C_CLOSE
        call stcmd
        jp c,mvfail
        ld c,$FF
        ld b,MVDH
        call putvar
.nodst: call mvcloseall
        UNTRAP
        call restorehandle
        ld a,2
        CALLSTOCK CHOOSESTREAM
        DONE
; HL = the source's name, BC = its length.
mvsrc:  ld b,MVS+1
        call get16
        push hl
        ld b,MVS+3
        call get16
        ld b,h
        ld c,l
        pop hl
        ret
; Read one side's argument: A = its first character. Out: A = 0 a string, 1 a stream number (after the #). Not what it says: Nonsense.
mvarg:  cp '#'
        jr z,.s
        CALLSTOCK EXPRN
        bit 6,(iy+1)
        jp nz,nonsense
        xor a
        ret
.s:     rst $20
        CALLSTOCK EXPRN
        bit 6,(iy+1)
        jp z,nonsense
        ld a,1
        ret
; Take one side off the calculator's stack: A = its kind, B = where its five bytes are. A stream must be 0-15 and open (B, O); a name starts "c:" (J else,
; for now) and is 1-12 characters after it (F). Raised before anything is opened.
mvpop:  push bc
        or a
        jr z,.str
        CALLSTOCK FP2A
        jr c,.range
        jr nz,.range
        cp 16
        jr nc,.range
        push af
        add a,3
        add a,a
        ld l,a
        ld h,0
        ld de,STRMS
        add hl,de
        ld a,(hl)
        inc hl
        or (hl)
        jr z,.closed
        pop af
        pop bc
        ld c,a
        jp putvar
.range: GOSTOCK REPORTB
.closed: ld l,REPORTO
        GOSTOCK RAISE
.str:   call getstring
        call prefixed
        jr z,.disk
        cp 'w'
        jp nz,refused
        pop hl                  ; H = where the five bytes are: only the source may be the web
        ld a,h
        cp MVS
        jp nz,refused
        ld a,b
        or a
        jp nz,refused           ; over 255 characters
        ld a,c
        cp 3
        jp c,refused            ; "w:" and nothing
        push bc
        ld b,MVSK
        ld c,MVWEB
        call putvar
        ex de,hl                ; HL = the text
        ld b,MVS+1
        jr .keep
.disk:  ld a,b
        or a
        jr nz,.bad
        ld a,c
        cp 15
        jr nc,.bad
        cp 3
        jr c,.bad
        pop hl                  ; H = where the five bytes are
        ld a,h
        ex de,hl                ; HL = the text
        push bc                 ; the length
        ld b,a
        inc b
.keep:  call put16              ; the text's place, then (B is two on) the length
        pop hl
        inc b
        jp put16
.bad:   ld l,REPORTF
        GOSTOCK RAISE
; HL stored at the vars B and B+1 (B moves on by one). Loses A, C.
put16:  ld c,l
        call putvar
        inc b
        ld c,h
        jp putvar
; HL = the vars B and B+1. Loses A.
get16:  call getvar
        ld l,a
        inc b
        call getvar
        ld h,a
        ret
; A file named by HL (the "c:" included), BC long, opened with the command A on a closed handle. Out: NC and A = the handle; or carry and A = the report.
mvopen: push af
        push hl
        push bc
        call freehandle
        pop bc
        pop hl
        jr nc,.have
        pop af
        ld a,REPORTJ
        scf
        ret
.have:  ld a,(hl)
        or $20
        call volnote            ; this side's volume
        inc hl
        inc hl
        ld a,c
        sub 2
        ld b,a
        call sendname
        pop af
        call stcmd
        jr c,.fail
        ld a,ST_HANDLE
        call getreg
        or a
        ret
.fail:  push af
        ld a,C_CLOSE
        call stcmdq
        pop af
        scf
        ret
; Close the handles MOVE has open (a clean-up: SPACE does not stop it).
mvcloseall:
        ld b,MVSK
        call getvar
        cp MVWEB
        jr nz,.files
        FARCALL 4,NETMSHUT
.files: ld b,MVSH
        ld a,C_CLOSE
        call .one
        ld b,MVDH
        ld a,C_DISCARD          ; still open here only when MOVE failed: the file stays what it was
.one:   push af
        call getvar
        cp $FF
        jr z,.none
        push bc
        ld c,a
        ld b,ST_HANDLE
        call setreg
        pop bc
        pop af
        push bc
        call stcmdq
        pop bc
        ld c,$FF
        jp putvar
.none:  pop af
        ret
; The report A. Raising it comes to mvcaught, as an error of stock's own inside MOVE does.
mvfail: ld l,a
        GOSTOCK RAISE
; MOVE failed: what was opened is closed or discarded, the program's handle is back, and stock goes on reporting.
mvcaught:
        call mvcloseall
        call restorehandle
        ld a,2
        CALLSTOCK CHOOSESTREAM
        RERAISE
; Carry if the machine stack has no room for copyfiles' 256-byte buffer. It has 512 bytes below MSTBOT (Technical Manual
; 3.3.3), only 256 with the second display file (VIDMOD not 0); 64 bytes are kept under the buffer.
MSTBOT    equ $5CC0
VIDMOD    equ $5CC2
stackroom:
        ld a,(VIDMOD)
        or a
        scf
        ret nz
        ld hl,(MSTBOT)
        ld de,-(512-256-64)
        add hl,de
        ex de,hl                ; DE = the lowest SP that will do
        ld hl,0
        add hl,sp
        or a
        sbc hl,de
        ret
; DE = just after the word: is there a TO (outside quotes) in this statement with something after it? Out: carry if not. Loses A, BC, HL.
hasto:  ex de,hl
        ld b,0                  ; B = inside quotes
.l:     ld a,(hl)
        cp ENTER
        jr z,.no
        cp '"'
        jr nz,.q
        ld a,b
        xor 1
        ld b,a
        jr .nx
.q:     ld a,b
        or a
        jr nz,.nx
        ld a,(hl)
        cp ':'
        jr z,.no
        cp $0E
        jr nz,.t
        ld de,5
        add hl,de
        jr .nx
.t:     cp TOKTO
        jr z,.found
.nx:    inc hl
        jr .l
.found: inc hl
.s:     ld a,(hl)
        cp ' '
        jr nz,.c
        inc hl
        jr .s
.c:     cp ENTER
        jr z,.no
        cp ':'
        jr z,.no
        or a
        ret
.no:    scf
        ret
; DE = just after the word, (CH_ADD) = where stock stopped. Takes out each number's hidden copy ($0E and five bytes, outside quotes) from DE up to there, so that
; our own reading of the argument puts them back once. Keeps DE (what is taken out is above it), AF, BC, HL.
QUOTE     equ 20
strip0e: push af
        push bc
        push hl
        push de
        ld b,QUOTE
        ld c,0
        call putvar
.l:     ld hl,(CHADD)
        or a
        sbc hl,de
        jr z,.done
        jr c,.done
        ld a,(de)
        cp '"'
        jr nz,.q
        ld b,QUOTE
        call getvar
        xor 1
        ld c,a
        call putvar
        jr .next
.q:     cp $0E
        jr nz,.next
        ld b,QUOTE
        call getvar
        or a
        jr nz,.next
        push de
        ld h,d
        ld l,e
        ld bc,6
        CALLSTOCK DELREC
        pop de
        jr .l
.next:  inc de
        jr .l
.done:  pop de
        pop hl
        pop bc
        pop af
        ret
; File to file in pieces: up to 256 bytes (the part's buffer) read to the stack, then written, until the end of the source. Out: carry and A = the report if it failed.
copyfiles:
.next:  ld b,MVSK
        call getvar
        cp MVWEB
        jr z,.web
        ld b,MVSH
        call getvar
        ld c,a
        ld b,ST_HANDLE
        call setreg
        call waitdata
        jr nc,.got
        push af
        ld a,ST_STAT
        call getreg
        and (1 << B_ERROR) | (1 << B_EOF)
        cp 1 << B_EOF
        jr z,.eof               ; the end, no failure
        pop af
        scf
        ret
.eof:   pop af
        or a
        ret
.got:   ld d,b
        ld e,c                  ; DE = the bytes to copy (1-256)
        ld hl,-256
        add hl,sp
        ld sp,hl
        ld a,ST_DATA
        out (SELECT),a
        ld b,e                  ; (256 is 0 here)
        ld c,DATA
        inir
.out:   ld hl,0
        add hl,sp
.w:     push hl
        ld b,MVDH
        call getvar
        ld c,a
        ld b,ST_HANDLE
        call setreg
        pop hl
        call waitdata           ; BC = the room
        jr c,.werr
        push hl
        ld h,b
        ld l,c
        or a
        sbc hl,de
        pop hl
        jr nc,.all              ; room for all that is left
        ld a,ST_DATA
        out (SELECT),a
        ld b,c
        ld c,DATA
        push bc
        otir
        pop bc
        ld a,e
        sub b
        ld e,a
        jr nc,.w
        dec d
        jr .w
.all:   ld a,ST_DATA
        out (SELECT),a
        ld b,e
        ld c,DATA
        otir
        ld hl,256
        add hl,sp
        ld sp,hl
        jr .next
.web:   ld hl,-256
        add hl,sp
        ld sp,hl
        FARCALL 4,NETPIECE
        jr c,.werr
        jr z,.webend
        ld d,b
        ld e,c
        jr .out
.webend: ld hl,256
        add hl,sp
        ld sp,hl
        or a
        ret
.werr:  ld hl,256
        add hl,sp
        ld sp,hl
        scf
        ret
; The next byte from the source. Out: carry and A = the byte; NC and Z = the end; NC and NZ = a failure, A = the report.
getb:   ld b,MVSK
        call getvar
        cp MVWEB
        jr z,.web
        or a
        jr nz,.stream
        ld b,MVSH
        call getvar
        ld c,a
        ld b,ST_HANDLE
        call setreg
.again: call waitbusy
        jr c,.err
        ld a,ST_STAT
        call getreg
        bit B_ERROR,a
        jr z,.ne
        ld a,ST_ERR
        call getreg
        call maperr
        jr .err
.ne:    ld a,ST_AVL
        call getreg
        ld c,a
        ld a,ST_AVH
        call getreg
        or c
        jr z,.eof
        ld a,ST_DATA
        out (SELECT),a
        in a,(DATA)
        scf
        ret
.eof:   ld a,ST_STAT
        call getreg
        bit B_EOF,a
        jr nz,.end
        call isbreak
        jr nc,.again
        call abort
.err:   or a
        ret
.end:   xor a
        ret
.web:   FARCALL 4,NETBYTE
        ret
.stream: ld b,MVS
        call getvar
        CALLSTOCK CHOOSESTREAM
.try:   CALLSTOCK INCH
        ret c
        jr z,.wait
        xor a
        ret
.wait:  call isbreak
        jr nc,.try
        ld a,REPORTD
        or a
        ret
; The byte A to the destination. Out: carry and A = the report if it failed.
putb:   push af
        ld b,MVDK
        call getvar
        or a
        jr nz,.stream
        ld b,MVDH
        call getvar
        ld c,a
        ld b,ST_HANDLE
        call setreg
        call waitdata
        jr c,.err
        ld a,ST_DATA
        out (SELECT),a
        pop af
        out (DATA),a
        or a
        ret
.err:   pop bc
        scf
        ret
.stream: ld b,MVD
        call getvar
        CALLSTOCK CHOOSESTREAM
        pop af
        CALLSTOCK PRINTA
        or a
        ret
mvend:
        ASSERT $ <= $3C89
        ds $4000-$, $FF
        SAVEBIN "bank-f3.bin", $2000, $2000
