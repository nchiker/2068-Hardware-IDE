; Throwaway (docs/APP_FILES_PLAN.md step 1b). Restores a saved program from c:APP.APP and jumps to the entry point.
; File: "APP1", banks fitted (1), code banks n (1), build (4), cells ($1800 bytes), then n x { bank (1), 8,192 bytes }.
; Runs from $C000. That is inside the run-time tables' region: good enough here only because the trial's programs have
; small tables (z80.mjs checks); the app build must run its loader from a bank.
; Refused: A = why, HALT. 1-4 write nothing; 5 (failed part way) leaves memory partly written.
; ENTRY, CARVE and BUILD0..3 come from the command line.
SELECT  equ $27
DATA    equ $2F
CELLS   equ $E000
CELLLEN equ $1800
WINDOW  equ $4000               ; slot 2: the bank being filled is shown here
SLOT2   equ $12
HDRLEN  equ 10
TOPBANK equ 217
        include "storage.inc"
        org $C000

start:  di
        ld hl,fname
        call putname
        ld a,C_OPENR
        call putcmd
        call ready
        ld a,1                  ; 1: no such file
        jp c,refuse
        ld hl,header
        ld de,HDRLEN
        call recv
        ld a,2                  ; 2: not an app file, or cut short
        jp c,refuse
        ld hl,header
        ld de,magic
        ld b,4
.mg:    ld a,(de)
        cp (hl)
        ld a,2
        jp nz,refuse
        inc hl
        inc de
        djnz .mg
        ld a,$18                ; banks fitted here
        call getreg
        ld hl,header+4
        cp (hl)
        ld a,3                  ; 3: made for another memory size
        jp nz,refuse
        ld hl,header+6
        ld de,build
        ld b,4
.bd:    ld a,(de)
        cp (hl)
        ld a,4                  ; 4: made with another build
        jp nz,refuse
        inc hl
        inc de
        djnz .bd
        ; the size must be HDRLEN + CELLLEN + n * 8,193 before anything is written
        ld hl,HDRLEN+CELLLEN
        ld e,0                  ; E:HL = the size wanted
        ld a,(header+5)
        ld b,a
.sz:    push bc
        ld bc,8193
        add hl,bc
        jr nc,.nc
        inc e
.nc:    pop bc
        djnz .sz
        ld a,ST_RES
        call getreg
        cp l
        jr nz,.short
        ld a,ST_RES+1
        call getreg
        cp h
        jr nz,.short
        ld a,ST_RES+2
        call getreg
        cp e
        jr z,.load
.short: ld a,2
        jp refuse
.load:  ld a,SLOT2
        call getreg
        ld (old2),a
        ld hl,CELLS
        ld de,CELLLEN
        call recv
        ld a,5                  ; 5: the read failed part way
        jp c,refuse
        ld a,(header+5)
        ld (left),a
.bank:  ld hl,num
        ld de,1
        call recv
        ld a,5
        jp c,refuse
        ld a,(num)
        cp TOPBANK              ; never the data windows, the shim's copy or above
        ld a,5
        jp nc,refuse
        ld a,SLOT2
        out (SELECT),a
        ld a,(num)
        out (DATA),a
        ld hl,WINDOW
        ld de,$2000
        call recv
        ld a,5
        jp c,refuse
        ld hl,left
        dec (hl)
        jr nz,.bank
        ld a,SLOT2
        out (SELECT),a
        ld a,(old2)
        out (DATA),a
        ld a,C_CLOSE
        call putcmd
        call ready
        call CARVE              ; the run-time tables are not in the file and must start at zero
        ei
        jp ENTRY

refuse: halt                    ; A says why
        jr refuse

; A = register -> A = its value
getreg: out (SELECT),a
        in a,(DATA)
        ret
putcmd: push af
        ld a,ST_CMD
        out (SELECT),a
        pop af
        out (DATA),a
        ret
putname:ld a,ST_DATA
        out (SELECT),a
.c:     ld a,(hl)
        out (DATA),a
        inc hl
        or a
        jr nz,.c
        ret
; wait while BUSY; carry if ERROR
ready:  ld a,ST_STAT
        call getreg
        bit B_BUSY,a
        jr nz,ready
        and S_ERROR
        ret z
        scf
        ret
; read DE bytes to HL; carry if the file ends or fails first
recv:   ld a,d
        or e
        ret z
        call ready
        ret c
        ld a,ST_AVL
        call getreg
        ld c,a
        ld a,ST_AVH
        call getreg
        ld b,a                  ; BC = AVAIL, 0-256
        or c
        scf
        ret z
        ld a,d                  ; BC = the smaller of AVAIL and DE
        cp b
        jr c,.de
        jr nz,.go
        ld a,e
        cp c
        jr nc,.go
.de:    ld b,d
        ld c,e
.go:    ld a,e
        sub c
        ld e,a
        ld a,d
        sbc a,b
        ld d,a
        ld a,ST_DATA
        out (SELECT),a
        ld b,c                  ; 256 becomes 0, which INIR takes as 256
        ld c,DATA
        inir
        jr recv

magic:  db "APP1"
build:  db BUILD0,BUILD1,BUILD2,BUILD3
fname:  db "APP.APP",0
header: ds HDRLEN
old2:   db 0
left:   db 0
num:    db 0
