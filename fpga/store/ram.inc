; Ours (storage: m:), MIT. The RAM disk m: (fpga/RAMDISK_HIT_DESIGN.md part 1; LeapNext RAMDISK). A small flat store of its own in SDRAM bank 0, seen 8K at a time at $E000-$FFFF
; through OUT (P_WINDOW),page. The hardware turns the window off at the start of every visit, so it is set again after every YIELD. Kept over NEW and reset, lost at power-off.
;   page 126   the block chain, 2 bytes a block: 0 free, $FFFF the last of a file, n+1: block n follows
;   page 127   256 entries of 32 bytes. Entry 0: "RMD1", size in KB (2), the complement of the sum of those 6 bytes (2). Entries 1-255: 1 used, the name (11), size (4), first block+1 (2),
;              then what a re-save is putting there: size (4), first block+1 (2), and at 24 E_PENDING while those 6 bytes are being copied over the entry's own
;   128-255    the data, 4,096 blocks of 256 bytes: one handle buffer is one block
; A used entry is never changed in place: its new size and first block go beside it, one byte (E_PENDING) makes them count, and the copy is done again at the next
; start if a reset cut it. So a reset at any byte leaves the old file or the new one.
; A handle on m: has H_VOL 1; H_FIRST, H_KEPT and H_CL then hold block+1 (0: none). The order of writes is data, chain, directory entry; a new or overwritten file takes the old one's place at FLUSH or CLOSE.
RP_CHAIN  equ 126
RP_DIR    equ 127
RP_DATA   equ 128
RM_MAXKB  equ 1024
RWINDOW   equ $E000
E_FLAG    equ 24            ; in a directory entry: E_PENDING while the 6 bytes at 18 are to go over those at 12 (0 in entries an older program wrote)
E_PENDING equ $A5
H_VOL     equ 43            ; in a handle's record: 0 c:, 1 m:
RVARS     equ WORK + $1200
RAMKB     equ RVARS + 0     ; 2: size of m: in KB; 0: there is none
NBLK      equ RVARS + 2     ; 2: its blocks (KB * 4)
RFREE     equ RVARS + 4     ; 2: free blocks
RHINT     equ RVARS + 6     ; 2: where the search for a free block starts
RSLOT     equ RVARS + 8     ; 2: a free entry
RHW       equ RVARS + 10    ; 1: the hardware has the window
RCNT      equ RVARS + 11    ; 1: the entry being looked at
ROLD      equ RVARS + 12    ; 2: the first block of the file replaced
RNEW      equ RVARS + 14    ; 2: FORMAT: the size asked for
RLEFT     equ RVARS + 16    ; 2: RGC: the blocks of the file still to mark
RNEED     equ RVARS + 18    ; 2: RGC: the blocks the file's size asks for
RPREV     equ RVARS + 20    ; 2: RGC: the last block marked
RSEEN     equ WORK + $1300  ; 512: a bit a block that some file holds

RPBYTE    equ RWINDOW + 8   ; a spare byte of the directory's head (8-31): what RPROBE writes through
RMARK:    db "RMD1"

; DE = a block: the window on the chain, HL = its entry. Keeps BC, DE.
CHAINAT:
        ld a,RP_CHAIN
        out (P_WINDOW),a
        ld l,e
        ld h,d
        add hl,hl
        ld a,h
        or RWINDOW/256
        ld h,a
        ret
; HL = what follows block DE
CHGET:  call CHAINAT
        ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a
        ret
; BC follows block DE
CHSET:  call CHAINAT
        ld (hl),c
        inc hl
        ld (hl),b
        ret
; DE = a block: the window on its data, HL = its address (L = 0). Keeps BC, DE.
BLKAT:  ld a,e
        rlca
        rlca
        rlca
        and 7
        ld l,a
        ld a,d
        add a,a
        add a,a
        add a,a
        or l
        add a,RP_DATA
        out (P_WINDOW),a
        ld a,e
        and 31
        or RWINDOW/256
        ld h,a
        ld l,0
        ret
; A = an entry: the window on the directory, HL = it
ENTAT:  ld l,a
        ld a,RP_DIR
        out (P_WINDOW),a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        ld a,h
        or RWINDOW/256
        ld h,a
        ret

; A = 1: the window is there; 0: an older bitstream, where a write to P_WINDOW does nothing and $E000 stays one page
RPROBE: xor a
        out (P_WINDOW),a
        ld a,$A5
        ld (RPBYTE),a
        ld a,RP_DIR
        out (P_WINDOW),a
        ld a,(RPBYTE)
        ld c,a
        ld a,$5A
        ld (RPBYTE),a
        xor a
        out (P_WINDOW),a
        ld a,(RPBYTE)
        cp $A5
        ld a,0
        ret nz
        ld a,RP_DIR
        out (P_WINDOW),a
        ld a,c
        ld (RPBYTE),a
        ld a,1
        ret

; DE = the complement of the sum of the head's first 6 bytes (the window on the directory). Spoils A, BC.
RSUM:   push hl
        ld hl,RWINDOW
        ld de,0
        ld b,6
.l:     ld a,(hl)
        add a,e
        ld e,a
        jr nc,.n
        inc d
.n:     inc hl
        djnz .l
        ld a,e
        cpl
        ld e,a
        ld a,d
        cpl
        ld d,a
        pop hl
        ret

; At the start (after a reset or NEW): is m: there? Yields.
RAMSTART:
        ld hl,0
        ld (RAMKB),hl
        ld (RHINT),hl
        call RPROBE
        ld (RHW),a
        or a
        ret z
    IFDEF WINPROBE          ; bench only (tests/fpga-store-load.mjs): a write through page 2, which the hardware's guard must send to work RAM, not the 2068's $C000
        ld a,2
        out (P_WINDOW),a
        ld a,$3C
        ld (RWINDOW),a
    ENDIF
        ld a,RP_DIR
        out (P_WINDOW),a
        ld hl,RWINDOW
        ld de,RMARK
        ld b,4
.m:     ld a,(de)
        cp (hl)
        ret nz
        inc hl
        inc de
        djnz .m
        call RSUM
        ld hl,(RWINDOW+6)
        or a
        sbc hl,de
        ret nz
        ld hl,(RWINDOW+4)
        ld a,h
        or l
        ret z
        ld de,RM_MAXKB+1
        push hl
        or a
        sbc hl,de
        pop hl
        ret nc
        ld (RAMKB),hl
        add hl,hl
        add hl,hl
        ld (NBLK),hl
        ld a,(FLAGS)
        call SETFLAGS
        ; fall into RGC: blocks of a file that was being written when the machine was reset are free again

; the chain map is made to agree with the directory, RFREE counted. A file keeps (size+255)/256 blocks: what an append or a write after FLUSH had linked past that (the entry was not written) is cut off,
; and a size that asks for more blocks than the chain has is cut to what is there (only a disk torn under an older program, which wrote the entry in place; this one cannot leave it)
RGC:    ld hl,RSEEN
        ld de,RSEEN+1
        ld bc,511
        ld (hl),0
        ldir
        ld a,1
        ld (RCNT),a
.f:     ld a,(RCNT)
        call ENTAT
        ld a,(hl)
        dec a
        jr nz,.nx
        push hl
        ld de,E_FLAG
        add hl,de
        ld a,(hl)
        pop hl
        cp E_PENDING        ; a reset while a re-save was being copied in
        push hl
        call z,RAPPLY
        pop hl
        ld de,12
        add hl,de
        ld a,(hl)           ; the size (under 1,048,577: its top byte is 0)
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        inc hl
        or a
        jr z,.whole
        inc bc
.whole: ld a,b
        or c
        jr z,.done          ; an empty file holds no block
        ld (RLEFT),bc
        ld (RNEED),bc
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld b,64
.w:     ld a,d
        or e
        jr z,.short
        dec de
        ld hl,(NBLK)        ; past the end ($FFFF: the last block's mark): the chain is over
        scf
        sbc hl,de
        jr c,.short
        call SEENBIT
        ld c,a
        and (hl)
        jr nz,.short
        ld a,(hl)
        or c
        ld (hl),a
        ld (RPREV),de
        ld hl,(RLEFT)
        dec hl
        ld (RLEFT),hl
        ld a,h
        or l
        jr z,.last
        call CHGET
        ex de,hl
        djnz .w
        call YIELD
        ld b,64
        jr .w
.short: call RCUT
        jr .done
.last:  ld bc,$FFFF         ; the file ends here
        call CHSET
.done:  call YIELD
.nx:    ld a,(RCNT)
        and 31
        call z,YIELD
        ld hl,RCNT
        inc (hl)
        jp nz,.f
        call YIELD
        ld hl,0
        ld (RFREE),hl
        ld de,0
.s:     call SEENBIT
        and (hl)
        jr nz,.used
        ld bc,0
        call CHSET
        ld hl,(RFREE)
        inc hl
        ld (RFREE),hl
.used:  inc de
        ld a,e
        and 63
        call z,YIELD
        ld hl,(NBLK)
        or a
        sbc hl,de
        jr nz,.s
        ret
; entry RCNT's chain has RNEED - RLEFT blocks, fewer than its size asks for: the chain ends at the last of them, the size is cut to them (none: no first block either)
RCUT:   ld hl,(RNEED)
        ld de,(RLEFT)
        or a
        sbc hl,de
        push hl
        ld a,h
        or l
        jr z,.e
        ld de,(RPREV)
        ld bc,$FFFF
        call CHSET
.e:     ld a,(RCNT)
        call ENTAT
        ld de,12
        add hl,de
        pop de              ; blocks * 256
        ld (hl),0
        inc hl
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld (hl),0
        ld a,d
        or e
        ret nz
        inc hl
        ld (hl),a
        inc hl
        ld (hl),a
        ret

; HL = an entry with E_PENDING set: the 6 bytes at 18 (size, first block) go over those at 12, then the mark is cleared. May be done any number of times. Keeps nothing.
RAPPLY: ld d,h
        ld e,l
        ld bc,18
        add hl,bc
        ex de,hl
        ld bc,12
        add hl,bc
        ex de,hl            ; HL = entry + 18, DE = entry + 12
        ld bc,6
        ldir
        ld (hl),0           ; HL = entry + E_FLAG
        ret

; DE = a block -> HL = its byte in RSEEN, A = its bit. Keeps BC, DE.
SEENBIT:
        push bc
        ld a,e
        and 7
        ld b,a
        inc b
        ld a,$80
.r:     rlca
        djnz .r
        push af
        ld l,e
        ld h,d
        srl h
        rr l
        srl h
        rr l
        srl h
        rr l
        ld bc,RSEEN
        add hl,bc
        pop af
        pop bc
        ret

; DE = a free block, marked as the last of a file. Error 4: none. Yields.
RAMALLOC:
        ld hl,(RFREE)
        ld a,h
        or l
        ld a,4
        jp z,FS_ERR
        ld de,(RHINT)
        ld bc,128
.l:     ld hl,(NBLK)
        scf
        sbc hl,de
        jr nc,.in
        ld de,0
.in:    call CHGET
        ld a,h
        or l
        jr z,.got
        inc de
        dec bc
        ld a,b
        or c
        jr nz,.l
        call YIELD
        ld bc,128
        jr .l
.got:   ld bc,$FFFF
        call CHSET
        ld hl,(RFREE)
        dec hl
        ld (RFREE),hl
        ld h,d
        ld l,e
        inc hl
        ld (RHINT),hl
        ret

; DE = block+1 (0 or $FFFF: none): it and what follows it become free. Yields.
RFREECH:
        ld b,64
.l:     ld a,d
        or e
        ret z
        dec de
        ld hl,(NBLK)
        scf
        sbc hl,de
        ret c
        call CHGET
        push hl
        push bc
        ld bc,0
        call CHSET
        pop bc
        pop de
        ld hl,(RFREE)
        inc hl
        ld (RFREE),hl
        djnz .l
        call YIELD
        jr RFREECH

; HL = 11 name bytes. CF clear: HL = its entry. CF set: HL = a free entry, 0 when there is none. Leaves the window on the directory. Yields.
RFIND:  ld d,h
        ld e,l
        ld a,RP_DIR
        out (P_WINDOW),a
        ld hl,0
        ld (RSLOT),hl
        ld hl,RWINDOW+32
        ld c,255
.l:     ld a,(hl)
        or a
        jr z,.free
        inc hl
        call NCMP
        dec hl
        ret z               ; (CF is clear: the last CP was equal)
        jr .nx
.free:  ld a,(RSLOT+1)
        or a
        jr nz,.nx
        ld (RSLOT),hl
.nx:    push de
        ld de,32
        add hl,de
        pop de
        dec c
        jr z,.none
        ld a,c
        and 63
        jr nz,.l
        call YIELD
        ld a,RP_DIR
        out (P_WINDOW),a
        jr .l
.none:  ld hl,(RSLOT)
        scf
        ret

; Z when there is no m: (A and HL spoiled)
RAMNONE:
        ld hl,(RAMKB)
        ld a,h
        or l
        ret

; ---------------------------------------------------------------- OPEN_READ (from OPENR: the handle closed and chosen, the name in PAT)
ROPENR: call RAMNONE
        ld a,1
        scf
        ret z
        call WRBUSY
        ld a,10
        scf
        ret z
        ld hl,PAT
        call RFIND
        ld a,2
        ret c
        ld bc,12
        add hl,bc
        push hl
        ld a,H_SIZE
        call IXF
        ex de,hl
        pop hl
        ld bc,4
        ldir
        ld c,(hl)           ; the first block+1
        inc hl
        ld b,(hl)
        ld (ix+H_CL),c
        ld (ix+H_CL+1),b
        xor a
        ld (ix+H_POS),a
        ld (ix+H_POS+1),a
        ld (ix+H_POS+2),a
        ld (ix+H_POS+3),a
        ld (ix+H_ERR),a
        ld (ix+H_VOL),1
        call RESSIZE
        ld a,(HNUM)
        out (P_HANDLE),a
        ld a,S_XORCLR
        out (P_STATE),a
        call LOAD
        call HREC_IX
        call SETNAME
        ld (ix+H_MODE),1
        or a
        ret

; ---------------------------------------------------------------- OPEN_WRITE and OPEN_APPEND (from OPENW; CLOSING = 2 or 3)
ROPENW: call RAMNONE
        ld a,1
        scf
        ret z
        call INUSE
        ld a,10
        scf
        ret z
        call WRITERS
        cp MAX_WRITERS
        ld a,7
        ccf
        ret c
        ld a,H_SIZE
        call IXF
        call CLR4
        ld a,H_FIRST
        call IXF
        call CLR4
        ld a,H_KEPT
        call IXF
        call CLR4
        ld a,H_CL
        call IXF
        call CLR4
        ld hl,PAT
        call RFIND
        jr nc,.found
        ld a,h              ; a new name: 255 files is all there is room for
        or l
        ld a,4
        scf
        ret z
        jr .opened
.found: ld a,(CLOSING)
        cp 3
        jr nz,.opened       ; write starts from nothing; the old file stays until FLUSH or CLOSE
        ld bc,12
        add hl,bc
        push hl
        ld a,H_SIZE
        call IXF
        ex de,hl
        pop hl
        ld bc,4
        ldir
        ld e,(hl)
        inc hl
        ld d,(hl)
        ld (ix+H_FIRST),e
        ld (ix+H_FIRST+1),d
        ld b,64             ; to its last block
.w:     ld a,d
        or e
        jr z,.opened
        ld (ix+H_CL),e
        ld (ix+H_CL+1),d
        ld (ix+H_KEPT),e
        ld (ix+H_KEPT+1),d
        dec de
        call CHGET
        ex de,hl
        ld a,d
        and e
        inc a
        jr z,.opened
        djnz .w
        call YIELD
        ld b,64
        jr .w
.opened:
        call SETNAME
        xor a
        ld (ix+H_ERR),a
        ld (ix+H_DIRTY),a
        ld (ix+H_VOL),1
        call RESSIZE
        ld a,(HNUM)
        out (P_HANDLE),a
        xor a
        out (P_COUNT),a
        ld a,S_OPEN | S_WRITE | S_FILL | S_XORCLR
        out (P_STATE),a
        ld (ix+H_MODE),3
        or a
        ret

; BC = bytes (0..256) from the start of the handle's buffer onto the end of the file (from PUT)
RPUT:   ld (PUTN),bc
        xor a
        ld (PUTI),a
.l:     ld bc,(PUTN)
        ld a,b
        or c
        ret z
        ld e,(ix+H_SIZE)    ; room in the block: 256 - (size & 255)
        ld d,0
        ld hl,256
        or a
        sbc hl,de
        push hl
        or a
        sbc hl,bc
        pop hl
        jr c,.room
        ld h,b
        ld l,c
.room:  ld (CHUNK),hl
        ld a,(ix+H_SIZE)
        or a
        jr nz,.in
        call RAMALLOC
        inc de
        ld a,(ix+H_FIRST)
        or (ix+H_FIRST+1)
        jr nz,.link
        ld (ix+H_FIRST),e
        ld (ix+H_FIRST+1),d
        jr .cur
.link:  push de
        ld b,d
        ld c,e
        ld e,(ix+H_CL)
        ld d,(ix+H_CL+1)
        dec de
        call CHSET
        pop de
.cur:   ld (ix+H_CL),e
        ld (ix+H_CL+1),d
.in:    ld e,(ix+H_CL)
        ld d,(ix+H_CL+1)
        dec de
        call BLKAT
        ld l,(ix+H_SIZE)
        ld a,(HNUM)
        out (P_PTRH),a
        ld a,(PUTI)
        out (P_PTRL),a
        ld a,(CHUNK)
        ld b,a              ; 0 = 256
        ld c,P_BUF
        inir
        ld hl,(CHUNK)
        ld a,(PUTI)
        add a,l
        ld (PUTI),a
        ld e,(ix+H_SIZE)
        ld d,(ix+H_SIZE+1)
        add hl,de
        ld (ix+H_SIZE),l
        ld (ix+H_SIZE+1),h
        jr nc,.nc
        inc (ix+H_SIZE+2)
.nc:    ld hl,(PUTN)
        ld de,(CHUNK)
        or a
        sbc hl,de
        ld (PUTN),hl
        jp .l

; FLUSH and CLOSE (from SAVEIT): what is in the buffer, then the entry. CF, A = the error.
RSAVE:  ld (JOB_SP),sp
        ld a,(ix+H_ERR)
        or a
        scf
        ret nz
        ld a,(HNUM)
        out (P_HANDLE),a
        call COUNT
        call RPUT
        call YIELD          ; the last bytes and the search for the name are a visit each
        ld a,(HNUM)
        out (P_HANDLE),a
        call RELEASE
        ld a,H_NAME
        call IXF
        call RFIND
        ld de,0
        jr c,.new
        push hl
        ld bc,16
        add hl,bc
        ld e,(hl)
        inc hl
        ld d,(hl)
        pop hl
        jr .write
.new:   ld a,h
        or l
        ld a,4
        jp z,FS_ERR
.write: ld (ROLD),de
        push hl
        inc hl
        ex de,hl
        ld a,H_NAME
        call IXF
        ld bc,11
        ldir
        pop hl
        push hl
        ld a,(hl)
        or a
        jr z,.fill          ; a new entry: straight into its place
        ld hl,6             ; an old one: beside it, at 18
        add hl,de
        ex de,hl
.fill:  ld a,H_SIZE
        call IXF
        ld bc,4
        ldir
        ld a,H_FIRST
        call IXF
        ldi
        ldi
        pop hl
        ld a,(hl)
        or a
        jr z,.fresh
        ld a,E_PENDING      ; this one byte makes the new size and first block count (DE = entry + E_FLAG)
        ld (de),a
        call RAPPLY
        jr .done
.fresh: ld (hl),1           ; used: last, so a new entry is whole when it appears
.done:  ld a,(ix+H_CL)
        ld (ix+H_KEPT),a
        ld a,(ix+H_CL+1)
        ld (ix+H_KEPT+1),a
        ld hl,(ROLD)        ; the file replaced, unless it is this one (append, a second FLUSH)
        ld e,(ix+H_FIRST)
        ld d,(ix+H_FIRST+1)
        or a
        sbc hl,de
        jr z,.ok
        ld de,(ROLD)
        call RFREECH
.ok:    or a
        ret

; DISCARD and a failed CLOSE (from DROPIT): what no entry holds goes back
RDROP:  ld e,(ix+H_KEPT)
        ld d,(ix+H_KEPT+1)
        ld a,d
        or e
        jr nz,.tail
        ld e,(ix+H_FIRST)
        ld d,(ix+H_FIRST+1)
        jp RFREECH
.tail:  dec de
        call CHGET
        ld a,h
        and l
        inc a
        ret z
        ld a,h
        or l
        ret z
        push hl
        ld bc,$FFFF
        call CHSET
        pop de
        jp RFREECH

; ---------------------------------------------------------------- ERASE (from ERASEC)
RERASE: call RAMNONE
        ld a,1
        scf
        ret z
        call INUSE
        ld a,10
        scf
        ret z
        ld hl,PAT
        call RFIND
        ld a,2
        ret c
        ld (hl),0           ; the entry first
        ld bc,16
        add hl,bc
        ld e,(hl)
        inc hl
        ld d,(hl)
        call RFREECH
        or a
        ret

; ---------------------------------------------------------------- DIR (from DIRC): the entries in their own order
RDIR:   ld a,1
        ld (RCNT),a
.l:     ld a,(RCNT)
        and 31
        call z,YIELD
        ld a,(RCNT)
        call ENTAT
        ld a,(hl)
        dec a
        jr nz,.nx
        inc hl
        call LISTNAME
        jr c,.nx
        ld bc,11
        add hl,bc           ; the size
        call DIRTAKE
        jp c,DIRSHOW
.nx:    ld hl,RCNT
        inc (hl)
        jr nz,.l
        jp DIRSHOW

; ---------------------------------------------------------------- INFO: free bytes into $C8-$CB
RINFO:  call RAMNONE
        ld a,1
        scf
        ret z
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_RES
        out (P_PTRL),a
        xor a
        out (P_BUF),a
        ld hl,(RFREE)
        ld a,l
        out (P_BUF),a
        ld a,h
        out (P_BUF),a
        xor a
        out (P_BUF),a
        or a
        ret

; ---------------------------------------------------------------- FORMAT (command 10): $C8-$CB = the size in KB; 0 removes m:. Yields.
FORMATC:
        ld (JOB_SP),sp
        ld a,(RHW)
        or a
        ld a,10             ; no hardware for it: as before m: was built
        scf
        ret z
        ld a,BUFREGS/256
        out (P_PTRH),a
        ld a,R_ARG
        out (P_PTRL),a
        in a,(P_BUF)
        ld l,a
        in a,(P_BUF)
        ld h,a
        in a,(P_BUF)
        ld e,a
        in a,(P_BUF)
        or e
        jr nz,.full
        ld de,RM_MAXKB+1
        push hl
        or a
        sbc hl,de
        pop hl
        jr nc,.full
        ld (RNEW),hl
        ld hl,HREC          ; a handle open on m: (a listing too)
        ld de,64
        ld b,4
.o:     ld a,(hl)
        or a
        jr z,.n
        push hl
        ld a,l
        add a,H_VOL
        ld l,a
        bit 0,(hl)
        pop hl
        ld a,10
        scf
        ret nz
.n:     add hl,de
        djnz .o
        ld hl,0
        ld (RAMKB),hl       ; none while it is being made
        ld (RHINT),hl
        ld a,(FLAGS)
        call SETFLAGS
        ld a,RP_DIR         ; the head first: a reset in the middle leaves no m:
        call RCLEAR
        ld a,RP_CHAIN
        call RCLEAR
        ld hl,(RNEW)
        ld a,h
        or l
        jr z,.done
        ld a,RP_DIR
        out (P_WINDOW),a
        ld hl,RMARK
        ld de,RWINDOW
        ld bc,4
        ldir
        ld hl,(RNEW)
        ld (RWINDOW+4),hl
        call RSUM
        ld (RWINDOW+6),de
        ld (RAMKB),hl
        add hl,hl
        add hl,hl
        ld (NBLK),hl
        ld (RFREE),hl
.done:  ld a,(FLAGS)
        call SETFLAGS
        or a
        ret
.full:  ld a,4
        scf
        ret
; page A is cleared, 1K a step
RCLEAR: ld hl,RWINDOW
        ld b,8
.l:     call YIELD
        out (P_WINDOW),a
        ld d,h
        ld e,l
        inc de
        ld (hl),0
        push bc
        ld bc,1023
        ldir
        pop bc
        inc hl
        djnz .l
        ret
