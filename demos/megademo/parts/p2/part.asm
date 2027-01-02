; Proof P2: one sound step on every one of the 262 lines (three volume registers of the second AY), with a new set of
; 16 colours and a background colour on each of the 192 picture lines and the music player running.
        DEVICE NOSLOT64K
        include "frame.inc"
        include "data.inc"          ; BANK_RIBBON (2 banks), BANK_TAB, BANK_PIC, BANK_SAMPLE (16)

TAB     equ $C000                   ; slot 6
VOL     equ TAB                     ; three pages
SINE    equ TAB+$300
ROWLO   equ TAB+$400
ROWHI   equ TAB+$500
BACK    equ TAB+$600
OFFS    equ $E000                   ; slot 7: 192 words, the ribbon row of each line (the next frame's)
        org $2000
        jp init
        jp frame
        jp leave

init:   ld a,192                    ; a part's variables are not reset between runs
        ld (todo),a
        xor a
        ld (turn),a
        ld (spin),a
        ld a,2
        call FW_MODE
        ld hl,black
        ld e,0
        ld bc,1
        call FW_PALETTE
        SLOT 2,BANK_RIBBON
        SLOT 3,BANK_RIBBON+1
        SLOT 6,BANK_TAB
        SLOT 7,BANK_SCRATCH
        ld hl,dpic
        call FW_DMA
        ld hl,OFFS                  ; every line on row 0 until the first frame has computed them
        ld b,192
.o:     ld (hl),0
        inc l
        ld (hl),$40
        inc hl
        djnz .o
        xor a
        ld (sbank),a
        SLOT 4,BANK_SAMPLE
        ld hl,$8000
        ld (sptr),hl
        ld hl,0
        ld (RESULT+0),hl
        ld (RESULT+4),hl
        ld a,$FF
        ld (RESULT+2),a
        REG $87,$3F                 ; the second AY: no tones, no noise; the volumes are the level
        ld hl,ink
        ld e,15
        ld bc,1
        call FW_PALETTE
        ld hl,text
        ld de,$000F
        ld a,2
        call FW_CAPTION
        jp FW_FLIP

; The part's own loop: it returns only to end. E = the line's low byte, IX = the line (0-261).
frame:  ld hl,229
        call FW_LINE
        ld ix,230
        exx
        ld hl,(sptr)
        exx
line:   ld e,ixl
        ld a,$66
        out (SEL),a
        in a,(DAT)
        cp e
        jr z,late                   ; the line had started before we came for it
        ld b,0
.w:     inc b
        in a,(DAT)
        cp e
        jr nz,.w
        ld a,(RESULT+2)
        cp b
        jr c,sound
        ld a,b
        ld (RESULT+2),a
        jr sound
late:   ld hl,(RESULT+0)
        inc hl
        ld (RESULT+0),hl
        ld a,l                      ; which lines: the last eight, at RESULT+16
        and 7
        add a,a
        add a,(RESULT+16)&255
        ld l,a
        ld h,RESULT>>8
        ld a,ixl
        ld (hl),a
        inc l
        ld a,ixh
        ld (hl),a
sound:  exx
        ld e,(hl)
        inc hl
        ld a,$88
        out (SEL),a
        ld d,VOL>>8
        ld a,(de)
        out (DAT),a
        ld a,$89
        out (SEL),a
        inc d
        ld a,(de)
        out (DAT),a
        ld a,$8A
        out (SEL),a
        inc d
        ld a,(de)
        out (DAT),a
        ld a,h
        cp $A0
        call z,nextbank
        exx
        ; which kind of line
        ld a,ixh
        or a
        jp nz,blank
        ld a,ixl
        sub 38
        jp c,blank
        cp 192
        jp nc,blank
        ; ---- a picture line: A = the picture line written for (shown two lines on)
        ld d,a                      ; D = y
        and 3
        add a,a
        add a,a
        add a,a
        add a,a
        add a,64
        ld e,a                      ; the set's first entry
        ld a,$42
        out (SEL),a
        ld a,e
        out (DAT),a
        ld l,d
        ld h,0
        add hl,hl
        ld bc,OFFS
        add hl,bc
        ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a                      ; HL = the row's 48 bytes
        ld a,$43
        out (SEL),a
        ld c,DAT
        DUP 48
        outi
        EDUP
        ld a,$42                    ; the background
        out (SEL),a
        xor a
        out (DAT),a
        ld a,$43
        out (SEL),a
        ld l,d
        ld h,0
        ld b,h
        ld c,l
        add hl,hl
        add hl,bc
        ld bc,BACK
        add hl,bc
        ld c,DAT
        outi
        outi
        outi
        jp next
        ; ---- a line outside the picture: a piece of the music, and three lines of the next frame's twist
blank:  call FW_SLICE
        ld a,ixh                    ; line 230: the next frame's twist is begun
        or a
        jr nz,.go
        ld a,ixl
        cp 230
        jr nz,.go
        xor a
        ld (todo),a
        ld hl,turn
        inc (hl)
        ld hl,spin
        inc (hl)
        inc (hl)
        ld hl,(RESULT+4)
        inc hl
        ld (RESULT+4),hl
.go:    ld a,(todo)
        cp 192
        jr nc,.none
        ld d,a                      ; D = y
        add a,3
        ld (todo),a
        ld b,3
.l:     ld a,d
        add a,a
        ld hl,turn
        add a,(hl)
        ld l,a
        ld h,SINE>>8
        ld a,(hl)                   ; a slow wave down the column ...
        add a,d
        ld hl,spin
        add a,(hl)                  ; ... that turns
        ld l,a
        ld h,ROWLO>>8
        ld c,(hl)
        inc h
        ld a,(hl)
        ld l,d
        ld h,OFFS>>9
        add hl,hl
        ld (hl),c
        inc hl
        ld (hl),a
        inc d
        djnz .l
        jr next
.none:  ld a,ixl                    ; once a frame, at line 36: has the part ended?
        cp 36
        jr nz,next
        ld a,ixh
        or a
        jr nz,next
        ld a,(F_EVENT)
        or a
        jr nz,done
        ld hl,(F_NOW)
        ld de,(F_END)
        or a
        sbc hl,de
        jr nc,done
next:   inc ix
        ld a,ixh
        or a
        jp z,line
        ld a,ixl
        cp 262-256
        jp c,line
        ld ix,0                     ; a new frame
        jp line
done:   exx
        ld (sptr),hl
        exx
        ret

; HL' has run off the bank: the next of the sixteen, round and round
nextbank:
        ld a,(sbank)
        inc a
        and 15
        ld (sbank),a
        add a,BANK_SAMPLE
        ld e,a
        ld a,4
        call FW_MAP
        ld hl,$8000
        ret

leave:  REG $88,0
        REG $89,0
        REG $8A,0
        jp FW_FADE

black:  db 0,0,0
ink:    db 255,244,214
dpic:   db 1
        db (BANK_PIC*8192) & 255, ((BANK_PIC*8192) >> 8) & 255, (BANK_PIC*8192) >> 16
        db 2
        db 196608 & 255, (196608 >> 8) & 255, 196608 >> 16
        db 49152 & 255, 49152 >> 8, 0, 0
text:   db "P2  A sample a line",0
todo:   db 192
turn:   db 0
spin:   db 0
sbank:  db 0
sptr:   dw 0
        SAVEBIN "part.bin", $2000, $-$2000
