; Step D2: the screen's size, for the places outside S0 that the video ROM patches (rom-video/build.mjs, PATCHES). Each
; is reached through a call-in stub from the same jump-table entry in every screen bank image, and each does stock's own
; instructions (paid_*: tests give their time back) with the image's numbers: COLS columns, ROWS lines. In the 32x24
; image they are stock's own numbers. Written for TS2068 Hardware Lab (MIT); the instructions are stock's (Timex).

; $0E72, before every command: stock's  LD A,$19 / SUB (IY+SPOSNLIN) / LD (SCRCT),A  (8 bytes; the other 5 are NOPs).
scr_ct:
paid_scr_ct1:   ld a,ROWS+1
paid_scr_ct2:   sub (iy+OSPOSNLIN)
paid_scr_ct3:   ld (SCRCT),a
                ret

; $2254, INPUT: stock's  LD C,$21 / LD B,A  : the input line starts at the left edge.
in_col:
paid_in_col1:   ld c,COLS+1
paid_in_col2:   ld b,a
                ret

; $225B, INPUT: stock's  LD A,$19 / SUB B  (then LD (SCRCT),A).
in_ct:
paid_in_ct1:    ld a,ROWS+1
paid_in_ct2:    sub b
                ret

; $150F, LIST: stock's  LD DE,$02C0  (704 = 22 lines of 32): about how much of a program fits above the current line.
list_n:
paid_list_n:    ld de,(ROWS-2)*COLS
                ret

