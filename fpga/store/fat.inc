; Ours (storage S4), MIT. The volume and its folder, in steps: the boot program's mount, chain and directory code (fpga/boot/shared/, unchanged) over a sector read that gives the visit back.
; Every read is a visit of its own and what is done with the sector is the next one's (5.1). A failure leaves through FS_ERR (co.inc's job stack).
fat_sec   equ FSVARS + 0    ; 4
part_lba  equ FSVARS + 4    ; 4
fat_start equ FSVARS + 8    ; 4
data_start equ FSVARS + 12  ; 4
root_cl   equ FSVARS + 16   ; 4
ncl       equ FSVARS + 20   ; 4
cl        equ FSVARS + 24   ; 4
tmp       equ FSVARS + 28   ; 8
spc       equ FSVARS + 36
shift     equ FSVARS + 37
sic       equ FSVARS + 38
eoc       equ FSVARS + 39
dptr      equ FSVARS + 40   ; 2
rmode     equ FSVARS + 42
f16       equ FSVARS + 43
rootn     equ FSVARS + 44
isroot    equ FSVARS + 45
lim       equ FSVARS + 46

; the shared code's sector read: (sec) to HL
RDSEC:  call CARD_READ
        jp c,EREAD
        jp YIELD            ; CF stays clear
EREAD:  xor a               ; a read failed: the card is mounted again at the next command
        ld (MOUNTED),a
E3:     ld a,6              ; a bad chain (the shared code's jumps too): that file's trouble, the mount and the other handles stay
        jp FS_ERR
E4:     ld a,1              ; not a volume this machine reads
        jp FS_ERR
two:    db 2,0,0,0

; the root directory, ready for DIRN
ROOTOPEN:
        ld a,(f16)
        or a
        ld hl,root_cl
        jp z,DIROPEN
        ld de,sec           ; FAT16: the root directory is a run of sectors
        call LD32
        xor a
        ld (sic),a
        ld (eoc),a
        inc a
        ld (isroot),a
        ld a,(rootn)
        ld (lim),a
        jp DIRT

; DE = 11 bytes: the entry with this name in the directory that is open. HL = the entry, CF clear; CF set: none.
FIND:   ld (FINDPAT),de
.l:     call DIRN
        ret c
        ld de,(FINDPAT)
        call NCMP
        jr nz,.l
        or a
        ret

        include "shared/math32.inc"
        include "shared/mount.inc"
        include "shared/chain.inc"
        include "shared/dir.inc"
