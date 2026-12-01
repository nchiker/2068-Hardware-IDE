; SPIKE (throwaway). SCLD 2 step B, S1: the part of the hooks that must live in the second HOME ROM itself.
; Assembled into the movable stock source at $3CDC (the 36 free bytes, chunk 1), inside MODULE h.
; The rest is in the screen bank (bank-f2.asm), which slot 1 shows only while it runs.
;
; Paging in: GOBANK's last OUT shows the screen bank in slot 1; the next instruction comes from the bank at GOEND.
; Paging out: the bank's last OUT (at TAIL-2 in the bank) shows stock again; the next instruction is TAIL here.
; C says which hook: 0 letter before, 1 letter after, 2 scroll before, 3 scroll after.

SPK_SLOT1 equ $11               ; added memory: what slot 1 shows
SPK_BANK  equ $F2               ; the screen bank (third bank of the command ROM)
SPK_SEL   equ $27
SPK_DATA  equ $2F

; Called at $06D0 in place of LD A,(PFLAG), for the TV and the printer. B and C are free there.
H_PRE:  ld c,0
GOBANK: in a,(SPK_SEL)
        push af                 ; the program's chosen register: TAIL puts it back
        ld a,SPK_SLOT1
        out (SPK_SEL),a
        ld a,SPK_BANK
        out (SPK_DATA),a        ; from here the bytes come from the screen bank
GOEND:
; Entered by JP Z at $0700 (TV only) after stock has written the 8 lines. HL = the cell's last line in the
; display file, DE = the pattern + 8. The pattern may be in slot 1 (the font), so it goes on the stack first.
H_POST: push hl
        ex de,hl
        ld b,4
.copy:  dec hl
        ld d,(hl)
        dec hl
        ld e,(hl)
        push de
        djnz .copy
        ld c,1
        jr GOBANK
TAIL:   pop af
        out (SPK_SEL),a
        ld a,(PFLAG)            ; what $06D0 did, for H_PRE's caller; the others do not use A
        ret
SPK_HOMEEND:
