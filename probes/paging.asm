; paging: on a real TS2068, prove that EXROM / DOCK are really paged into $4000 while they are timed.
; For each setting it records, in the SAME paged state:
;   - 8 bytes read at $4000, before and again after the timing
;   - ports $F4 and $FF read back
;   - whether a write to $4008 reached the HOME RAM underneath
;   - loop passes in FRAMES frames, for three loop lengths; each pass reads $4000 (or $8000) once
; Interrupts use our own IM 2 handler: the ROM's would read its variables in the paged-away chunk.
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs

CHARS   equ $5C36               ; ROM variable: font address less 256
HSR     equ $F4                 ; bit n set: chunk n comes from DOCK or EXROM
DEC     equ $FF                 ; bit 7: 1 = EXROM, 0 = DOCK
VECTORS equ $9000               ; 257 bytes of $91
ISR     equ $9191
STACK   equ $9600
TARGET  equ $4000
POKEAT  equ $4008               ; HOME byte that a paged write must not reach
MARK    equ $5A                 ; HOME value there
POKE    equ $11                 ; what is written while paged
FRAMES  equ 8
SETS    equ 5
NPADS   equ 3
; one record per setting
R_BEFORE equ 0                  ; 8 bytes
R_AFTER  equ 8                  ; 8 bytes
R_F4     equ 16
R_FF     equ 17
R_HIT    equ 18                 ; 1: the write reached HOME
R_COUNT  equ 19                 ; NPADS words
RECLEN   equ 25

        DEVICE ZXSPECTRUM48
        org $8000
start:  jp main

main:   di
        push iy
        push ix
        ld (oldsp),sp
        ld sp,STACK
        ld a,i
        ld (oldi),a
        ld hl,VECTORS
        ld de,VECTORS+1
        ld bc,256
        ld (hl),high ISR
        ldir
        ld a,high VECTORS
        ld i,a
        im 2
        ld hl,$4000             ; clear the picture
        ld de,$4001
        ld bc,6143
        ld (hl),0
        ldir
        ld hl,$5800             ; black on white
        ld de,$5801
        ld bc,767
        ld (hl),$38
        ldir
        ld hl,pattern           ; a known marker at $4000-$4007 in HOME (top left of the screen)
        ld de,TARGET
        ld bc,8
        ldir

        ld ix,results
        ld iy,settings
        ld b,SETS
each:   push bc
        call measure
        ld de,RECLEN
        add ix,de
        ld de,5
        add iy,de
        pop bc
        djnz each

        ld hl,$4000             ; clear the marker before printing
        ld b,16
wipe:   ld (hl),0
        inc l
        djnz wipe
        call report

        di
        im 1
        ld a,(oldi)
        ld i,a
        ld sp,(oldsp)
        pop ix
        pop iy
        ei
        ret

; settings: HSR, DEC, address to read, label index
settings:
        db 0,   0    : dw $8000 : db 0     ; reference: upper RAM
        db 0,   0    : dw $4000 : db 1     ; HOME screen RAM
        db $04, $80  : dw $4000 : db 2     ; EXROM in chunk 2
        db $04, 0    : dw $4000 : db 3     ; DOCK in chunk 2
        db $40, $80  : dw $C000 : db 4     ; EXROM in chunk 6: what the EXROM holds, read another way

; page in / out; only A is used
pagein: ld a,(iy+1)
        out (DEC),a
        ld a,(iy+0)
        out (HSR),a
        ret
pageout:
        xor a
        out (HSR),a
        out (DEC),a
        ret

measure:
        ld a,MARK
        ld (POKEAT),a
        call pagein
        in a,(HSR)
        ld (ix+R_F4),a
        in a,(DEC)
        ld (ix+R_FF),a
        ld l,(iy+2)             ; HL = the address this setting reads
        ld h,(iy+3)
        push ix
        pop de                  ; DE = record + R_BEFORE
        ld bc,8
        ldir
        ld a,(iy+3)             ; try the write in every setting that reads $4000 (HOME is the control)
        cp $40
        jr nz,nopoke
        ld a,POKE
        ld (POKEAT),a
nopoke: call pageout
        ld (ix+R_HIT),0
        ld a,(POKEAT)
        cp MARK
        jr z,timing
        ld (ix+R_HIT),1

timing: ld c,0                  ; pad number
tnext:  ld a,c
        add a,a
        ld e,a
        ld d,0
        ld hl,loops
        add hl,de
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld (go+1),de
        push bc
        call pagein
        ld l,(iy+2)
        ld h,(iy+3)
        ld de,0
        ei
        halt                    ; start on a frame boundary
        ld a,FRAMES
        ld (flag),a
go:     call 0
        di
        call pageout
        pop bc
        push ix
        pop hl
        ld a,c
        add a,a
        add a,R_COUNT
        add a,l
        ld l,a
        jr nc,store
        inc h
store:  ld (hl),e
        inc hl
        ld (hl),d
        inc c
        ld a,c
        cp NPADS
        jr c,tnext

        call pagein             ; the same bytes again, after the timing
        ld l,(iy+2)
        ld h,(iy+3)
        push ix
        pop de
        ld a,e
        add a,R_AFTER
        ld e,a
        jr nc,again
        inc d
again:  ld bc,8
        ldir
        jp pageout

; Three loops of 45, 47 and 51 T-states. All odd, so each walks through every position of an 8 T-state
; delay pattern and its count does not depend on where it started. The pads must leave the flags alone
; ("jp nz" tests the "or a"); "ret c" is 5 T-states and never taken, as "or a" clears the carry.
loops:  dw loop0, loop1, loop2

loop0:  ld a,(hl)
        inc de
        ld a,(flag)
        or a
        ret c
        jp nz,loop0
        ret
loop1:  ld a,(hl)
        inc de
        ld a,(flag)
        or a
        ld a,0
        jp nz,loop1
        ret
loop2:  ld a,(hl)
        inc de
        ld a,(flag)
        or a
        ld a,0
        nop
        jp nz,loop2
        ret

; ---- the report --------------------------------------------------------

report: ld bc,$0000 : ld hl,s_title : call textat
        ld bc,$0200 : ld hl,s_bytes : call textat
        ld ix,results+RECLEN    ; HOME, EXROM, DOCK, EX@C000
        ld b,3
        ld c,1
        ld a,4
rb:     push af
        push bc
        ld c,0
        call locate
        pop bc
        push bc
        ld a,c
        call label
        push ix
        pop hl
        ld b,8
rb1:    ld a,(hl)
        inc hl
        call hex
        djnz rb1
        pop bc
        push bc                 ; "changed" mark if the bytes differ after the timing
        push ix
        pop hl
        call held
        ld hl,s_chg
        call nz,pstr
        pop bc
        ld de,RECLEN
        add ix,de
        inc b
        inc c
        pop af
        dec a
        jr nz,rb

        ld bc,$0800 : ld hl,s_ports : call textat
        ld ix,results+RECLEN
        ld b,9
        ld c,1
        ld a,3
rp:     push af
        push bc
        ld c,0
        call locate
        pop bc
        push bc
        ld a,c
        call label
        ld a,(ix+R_F4)
        call hex
        call space
        ld a,(ix+R_FF)
        call hex
        ld hl,s_no
        ld a,(ix+R_HIT)
        or a
        jr z,rp1
        ld hl,s_yes
rp1:    call pstr
        ld a,c
        cp 1
        ld hl,s_ctl
        call z,pstr
        pop bc
        ld de,RECLEN
        add ix,de
        inc b
        inc c
        pop af
        dec a
        jr nz,rp

        ld bc,$0D00 : ld hl,s_counts : call textat
        ld ix,results
        ld b,14
        ld c,0
rc:     push bc
        ld c,0
        call locate
        pop bc
        push bc
        ld a,c
        call label
        ld l,(ix+R_COUNT+0) : ld h,(ix+R_COUNT+1) : call dec5
        ld l,(ix+R_COUNT+2) : ld h,(ix+R_COUNT+3) : call dec5
        ld l,(ix+R_COUNT+4) : ld h,(ix+R_COUNT+5) : call dec5
        pop bc
        ld de,RECLEN
        add ix,de
        inc b
        inc c
        ld a,c
        cp 4
        jr c,rc

        ld bc,$1200             ; verdicts for EXROM and DOCK
        ld iy,results+2*RECLEN
        ld a,2
        call verdict
        ld bc,$1400
        ld iy,results+3*RECLEN
        ld a,3
        call verdict
        ret

; A = label index, IY = its record, BC = position (two lines)
verdict:
        push af
        call locate
        pop af
        call label
        push iy                 ; switched: bytes differ from the HOME marker, held, and the write was blocked
        pop hl
        ld de,pattern
        call same8
        jr z,notsw
        ld a,(iy+R_HIT)
        or a
        jr nz,notsw
        push iy
        pop hl
        call held
        jr nz,notsw
        ld hl,s_switched
        call pstr
        jr speed
notsw:  ld hl,s_notshown
        call pstr
speed:  inc b
        ld c,6
        call locate
        ld ix,results           ; total distance from the 8000 counts and from the 4000 counts
        call distance
        ld (dref),hl
        ld ix,results+RECLEN
        call distance
        ld (dhome),hl
        ld ix,results           ; can the test tell the two apart at all?
        push iy
        ld iy,results+RECLEN
        call distance
        pop iy
        ld de,12
        or a
        sbc hl,de
        ld hl,s_blind
        jp c,pstr
        ld hl,(dhome)
        ld de,7
        or a
        sbc hl,de
        ld hl,s_like4
        jp c,pstr
        ld hl,(dref)
        ld de,7
        or a
        sbc hl,de
        ld hl,s_like8
        jp c,pstr
        ld hl,s_other
        jp pstr

; HL = sum over the pads of |count at IY - count at IX|
distance:
        push bc
        ld hl,0
        ld (sum),hl
        ld b,NPADS
        push ix
        pop hl
        ld de,R_COUNT
        add hl,de
        push hl
        push iy
        pop hl
        add hl,de
        ex de,hl                ; DE -> IY counts
        pop hl                  ; HL -> IX counts
d1:     push bc
        ld c,(hl) : inc hl : ld b,(hl) : inc hl
        push hl
        ex de,hl
        ld e,(hl) : inc hl : ld d,(hl) : inc hl
        push hl
        ex de,hl                ; HL = IY count, BC = IX count
        or a
        sbc hl,bc
        jr nc,d2
        ex de,hl
        ld hl,0
        or a
        sbc hl,de
d2:     ld de,(sum)
        add hl,de
        ld (sum),hl
        pop de
        pop hl
        pop bc
        djnz d1
        ld hl,(sum)
        pop bc
        ret

; held: HL = a record; Z if the bytes read after the timing equal those read before it
held:   ld d,h
        ld a,l
        add a,R_AFTER
        ld e,a
        jr nc,same8
        inc d
; same8: Z if the 8 bytes at HL and DE are equal
same8:  push bc
        ld b,8
s1:     ld a,(de)
        cp (hl)
        jr nz,s2
        inc hl
        inc de
        djnz s1
s2:     pop bc
        ret

; print label A (0-4), 6 characters
label:  push hl
        push de
        ld l,a
        add a,a
        add a,l
        add a,a                 ; * 6
        ld e,a
        ld d,0
        ld hl,names
        add hl,de
        ld e,6
l1:     ld a,(hl)
        inc hl
        call pchar
        dec e
        jr nz,l1
        pop de
        pop hl
        ret

; B = row, C = column
locate: push af
        ld a,b
        and $18
        or $40
        ld (pos+1),a
        ld a,b
        and 7
        rrca : rrca : rrca
        or c
        ld (pos),a
        pop af
        ret

textat: call locate
pstr:   push af
ps1:    ld a,(hl)
        inc hl
        or a
        jr z,ps2
        call pchar
        jr ps1
ps2:    pop af                  ; flags kept, so "call nz,pstr" can be chained
        ret

pchar:  push af
        push bc
        push de
        push hl
        ld l,a
        ld h,0
        add hl,hl : add hl,hl : add hl,hl
        ld de,(CHARS)
        add hl,de
        ld de,(pos)
        ld b,8
pc1:    ld a,(hl)
        ld (de),a
        inc hl
        inc d
        djnz pc1
        ld hl,pos
        inc (hl)
        pop hl
        pop de
        pop bc
        pop af
        ret

space:  ld a,' '
        jp pchar

hex:    push af
        rrca : rrca : rrca : rrca
        call nibble
        pop af
nibble: and 15
        add a,'0'
        cp '9'+1
        jr c,pchar
        add a,7
        jp pchar

; HL in decimal, right aligned in 6 columns
dec5:   push bc
        push de
        call space
        ld b,0                  ; set once a digit has been printed
        ld de,10000 : call digit
        ld de,1000  : call digit
        ld de,100   : call digit
        ld de,10    : call digit
        ld a,l
        add a,'0'
        call pchar
        pop de
        pop bc
        ret
digit:  ld c,'0'-1
dg1:    inc c
        or a
        sbc hl,de
        jr nc,dg1
        add hl,de
        ld a,c
        cp '0'
        jr nz,dg2
        ld a,b
        or a
        jp z,space
dg2:    ld b,1
        ld a,c
        jp pchar

s_title:    db "HW LAB PAGING CHECK 1",0
s_bytes:    db "8 BYTES AT $4000 (C000 LAST)",0
s_chg:      db " CHG",0
s_ports:    db "      F4 FF  WRITE HIT HOME?",0
s_no:       db "  NO",0
s_yes:      db "  YES",0
s_ctl:      db " (CONTROL)",0
s_counts:   db "COUNTS, 8 FRAMES, 3 LOOPS",0
s_switched: db "SWITCHED",0
s_notshown: db "SWITCH NOT SHOWN",0
s_like4:    db "TIMES LIKE 4000 (SLOW)",0
s_like8:    db "TIMES LIKE 8000 (FAST)",0
s_other:    db "TIMES LIKE NEITHER",0
s_blind:    db "TIMING CANNOT TELL",0
names:      db "8000  HOME  EXROM DOCK  EXC000"
pattern:    db $A5,$5A,$C3,$3C,$96,$69,$0F,$F0
flag:       db 0
oldsp:      dw 0
oldi:       db 0
pos:        dw 0
dref:       dw 0
dhome:      dw 0
sum:        dw 0
            align 256
results:    ds SETS*RECLEN
            assert $ <= VECTORS

        org ISR                 ; count frames down
        push af
        ld a,(flag)
        dec a
        ld (flag),a
        pop af
        ei
        ret
codeend:
        assert codeend <= STACK-64
        savebin "paging.bin",$8000,codeend-$8000
