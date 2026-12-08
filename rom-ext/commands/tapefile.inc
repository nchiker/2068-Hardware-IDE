; A tape file through a part's data and XOR registers: what the tape door does for a file on c: or m: (bank F3, the storage
; part) and for a program from or to another machine (bank F4, the network part). Written for TS2068 Hardware Lab (MIT).
; The bank gives: waitdata (BC = bytes that may be read, or carry and A = the report), renames (HL = the name asked for:
; Z if it is to be put into the header served), fail (report A) and failr.
HEADLEN   equ 17
MODE      equ 0                 ; the command hardware's byte: the door's mode
EXHSR     equ $F4
; The Extension ROM (the build checks these bytes: commands-build.mjs RELIED_ON_EXROM)
WBORD     equ $00E5             ; W_TAPE's return: the border, interrupts on, BREAK
WGOON     equ $0077             ; W_TAPE after its first instructions (INC DE)
RGOON     equ $00FF             ; R_TAPE after its first instructions (DI)

        MACRO GOTO where
        ld hl,where
        push hl
        jp LEAVENOW
        ENDM

        MACRO TAPEFILE datareg, xorreg
; The chosen handle's XOR register cleared; the data register left chosen.
clearxor:
        ld a,xorreg
        out (SELECT),a
        xor a
        out (DATA),a
        ld a,datareg
        out (SELECT),a
        ret
; One byte from the chosen handle: A. Carry and A = the report if it cannot. Keeps BC, DE, HL.
rdbyte: push bc
        push hl
        call waitdata
        jr c,.rbe
        ld a,datareg
        out (SELECT),a
        in a,(DATA)
        or a
.rbe:     pop hl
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
; HL = where to, DE = how many: from the handle. The same.
loadpieces:
.lpn:     ld a,d
        or e
        ret z
        call waitdata
        ret c
        ld a,c
        sub e
        ld a,b
        sbc a,d
        jr c,.lpok
        ld b,d
        ld c,e
.lpok:    push bc
        ld a,datareg
        out (SELECT),a
        ld b,c
        ld c,DATA
        inir
        pop bc
        ex de,hl
        or a
        sbc hl,bc
        ex de,hl
        jr .lpn
; The same, comparing with memory (VERIFY): a difference is R.
verifypieces:
.vpn:     ld a,d
        or e
        ret z
        call waitdata
        ret c
        ld a,c
        sub e
        ld a,b
        sbc a,d
        jr c,.vpok
        ld b,d
        ld c,e
.vpok:    push bc
        ld a,datareg
        out (SELECT),a
        ld b,c
.vpv:     in a,(DATA)
        cp (hl)
        jr nz,.vpbad
        inc hl
        djnz .vpv
        pop bc
        ex de,hl
        or a
        sbc hl,bc
        ex de,hl
        jr .vpn
.vpbad:   pop bc
        ld a,REPORTR
        scf
        ret
; HL = how many: read and throw away.
skippieces:
.spn:     ld a,h
        or l
        ret z
        call waitdata
        ret c
        ld a,c
        sub l
        ld a,b
        sbc a,h
        jr c,.spok
        ld b,h
        ld c,l
.spok:    push bc
        ld a,datareg
        out (SELECT),a
        ld b,c
.spd:     in a,(DATA)
        djnz .spd
        pop bc
        or a
        sbc hl,bc
        jr .spn

; The file's header block from the 17 bytes at IX, the name without its "c:". Out: carry and A on failure.
wrhdr:  ld a,datareg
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
        ld a,xorreg
        call getreg
        ld b,a
        ld a,datareg
        out (SELECT),a
        ld a,b
        out (DATA),a
        or a
        ret
; The next block of the file; the file's handle is chosen. In: B = flag asked for, C = 1 LOAD / 0 VERIFY, DE = how many, IX = where to.
; Out: carry = loaded (IX after the bytes, as stock leaves it); NC = not the block asked for (it was read off the file).
; Errors: jp fail. A header asked for with the bank's own kind of name (`renames`) gets that name in the header it is given, so stock sees the name it asked for.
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
        jr nz,.svskip
        push hl
        dec hl
        dec hl
        or a
        sbc hl,de               ; the bytes the file holds against the bytes asked for
        pop hl
        jr nz,.svskip
        push ix                 ; [S] the start
        push ix
        pop hl
        bit 0,c
        jr z,.svver
        call loadpieces
        jr .svgot
.svver:   call verifypieces
.svgot:   jp c,fail
        push hl                 ; [E] the end
        call rdbyte             ; the check byte
        jp c,fail
        ld a,xorreg
        call getreg             ; the flag, the bytes and the check byte XOR to 0
        or a
        jp nz,failr
        pop de                  ; [E]
        pop hl                  ; [S]
        pop bc                  ; [F]
        push de
        ld a,b
        or a
        jr nz,.svdone
        ld d,h                  ; a header: DE = its start; the name asked for is 16 before it
        ld e,l
        ld bc,-HEADLEN+1
        add hl,bc
        call renames
        jr nz,.svdone
        inc de
        ld bc,10
        ldir
.svdone:  pop hl
        push hl
        pop ix
        scf
        ret
.svskip:  dec hl                  ; not the block asked for: read it off the file
        call skippieces
        jp c,fail
        pop bc
        or a
        ret

        ENDM
