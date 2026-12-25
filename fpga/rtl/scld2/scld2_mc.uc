# Ours (Engine 2, fpga/ENGINE2_BRIEF.md 5 and 8 M2), MIT. The microprogram of scld2_mc, assembled by fpga/ucasm.mjs into out/fpga/engine2/ucode.hex.
# M2 scope: ENTRY, dispatch, the box (window 0 and windows 1 to 7), the clear colours, fills (commands 1 and 4) with their records, whole-path copies (command 5)
# with their records, 256 colours, no covered cells (the LOOK branch is M3). Commands 2, 7, 8 and the 16-colour paths are M3: their dispatch entries are DONE.
# Format: one microinstruction a line, `label: OP d, B ; ACT ; SEQ cond, target`. Registers are named per routine (.reg); a routine's names are valid from their .reg to the next.
# Flags: BACK = FL0 = the funnel's descending direction (tx > x), DOWN = FL1 (ty > y: rows run bottom to top).
# Units: HA = half-byte address (256 colours: 2 per pixel); `<<c` doubles in 256 colours; words of 4 bytes = 8 HA.

.flag BACK 0
.flag DOWN 1
.flag SCR 2
.flag RECF 3
.flag VERT 4
.flag STOCK 5
.flag AODD 4
.flag STOPPED 7
.flag HIT 3
.reg P14 13

.routine r_entry
entry: MOV P14, BYTE[P14] ; ANSCLR
       JMPD disp
.end

.org 16
# ---- the box: L TP BW BH (pixels, from the picture's corner), window 0 or window n of the front -------------------------------------------------------------------------------
.reg L 0
.reg TP 1
.reg BW 2
.reg BH 3
.reg T 11
.routine r_box
box:   BF WIN0, boxn
       MOV BW, CONST WIDTH
       MOV BH, CONST HEIGHT
       MOV L, IMM 0
       BF SMALL, boxz ; MOV TP, L
       MOV L, CONST VL8
       MOV TP, CONST VT8
       SUB BW, L
       SUB BH, TP ; RET
boxz:  NOP ; RET
boxn:  MOV T, BYTE[W0]
       MOV L, T<<3
       MOV BW, CONST COLS
       SUB BW, T
       MOV T, BYTE[W2]
       CMP T, BW
       MOVC.LE BW, T
       CMP BW, IMM 0
       MOVC.N BW, IMM 0
       MOV BW, BW<<3
       MOV T, BYTE[W1]
       MOV TP, T<<3
       MOV BH, CONST ROWS
       SUB BH, T
       MOV T, BYTE[W3]
       CMP T, BH
       MOVC.LE BH, T
       CMP BH, IMM 0
       MOVC.N BH, IMM 0
       MOV BH, BH<<3 ; RET
.end

# ---- the clear colours: INK PAP FLG, and PFL from the flags (BASIC: the permanent colours p29 to p31) -----------------------------------------------------------------------
.reg INK 8
.reg PAP 9
.reg FLG 10
.routine r_cols
cols:  BT BASIC, colb
       MOV INK, BYTE[W6]
       MOV PAP, BYTE[W7]
       MOV FLG, BYTE[W8] ; LDPFL ; RET
colb:  MOV INK, BYTE[P29]
       MOV PAP, BYTE[P30]
       MOV FLG, BYTE[P31] ; LDPFL ; RET
.end

# ---- FREC: the fill's record {flash, bright, shaded paper, shaded ink}; the ink's shade has its own word (the RECORD plant replaces only it) ---------------------------------
.reg A 12
.reg B 13
.routine r_frec
frec:  MOV A, F.SHADE(INK) ;@PLANT RECORD: MOV A, INK
       MOV B, F.SHADE(PAP)
       MOV B, F.SHL8(B)
       ADD B, A ; LDREC ; RET
.end

# ---- fill: X Y W H (box-relative pixels: x, y, x + w, y + h) are clipped, then the rows of words -----------------------------------------------------------------------------
.reg X 4
.reg Y 5
.reg W 6
.reg H 7
.reg PB 2
.reg ROWS 8
.reg CV 9
.reg RH 10
.reg DA 14
.reg S8 15
.routine r_fill
fill:  CMP X, IMM 0
       MOVC.N X, IMM 0
       CMP Y, IMM 0
       MOVC.N Y, IMM 0
       CMP W, BW
       MOVC.GT W, BW
       CMP H, BH
       MOVC.GT H, BH
       CMP W, X
       BT LE, fend ; CMP H, Y
       BT LE, fend ; SUB PB, PB
       BF DRAWN, fpb ; LDFL BACK            # N is 0 after SUB PB, PB: BACK (FL0, the funnel direction) is 0 for every fill
       MOV PB, CONST PIC1
fpb:   MOV ROWS, H
       SUB ROWS, Y
       MOV S8, IMM 8
       MOV A, X<<c
       ADD A, L<<c ; LDFM
       MOV B, W<<c
       ADD B, L<<c
       SUB B, IMM 1 ; LDLM ;@PLANT CLIP: ADD B, IMM 1 ; LDLM
       MOV CV, B>>3
       SUB CV, A>>3
       ADD CV, IMM 1
       MOV RH, TP
       ADD RH, Y
       MOV RH, F.ROWHA(RH)
       ADD RH, A
       # covered cells in the window (LOOK): the loop that asks the map for every cell, with its own rows
       BT LOOK, flk ; ADD RH, PB ;@PLANT COVER: ADD RH, PB
prow:  MOV DA, RH
       MOV CV, CV ; LDCNT
pw:    WRF DA ; ADD DA, S8 ; BF LAST, pw
       ADD RH, CONST LB2
       SUB ROWS, IMM 1
       BT NZ, prow
fend:  NOP ; RET
# LOOK: one query a cell (a word in 16 colours, two words in 256), a covered cell skipped by DECN (its words counted, so LAST stays right); a skipped first word restores FM to all ones,
# since FIRSTF stays set until a word is written. RY is the picture row, CA the cell, FONE a 1.
.reg RY 3
.reg FONE 12
.reg CA 13
flk:   CALL fvr                              # the box's cells are asked once first: with none covered, the fast loop below runs (HIT, FL3)
       BF HIT, prow
       MOV FONE, IMM 1
       MOV RY, TP
       ADD RY, Y
       MOV T, RH
       AND T, IMM 8
       MOV CA, IMM 0
       SUB CA, T
       LDFL AODD                           # the first word is the second of its cell (256 colours): the same for every row
frw:   MOV CV, CV ; LDCNT
       MOV DA, RH ; LDFM
       MOV CA, F.CROW(RY)
       ADD CA, L>>3
       BF C256, a16 ; ADD CA, X>>3
       BT AODD, aa
ab:    COVQ CA ; ADD CA, FONE
       BT COV, sa
       WRF DA ; ADD DA, S8 ; BF LAST, bb
       ADD RH, CONST LB2
       SUB ROWS, IMM 1
       BT NZ, frw ; ADD RY, FONE
       RET
bb:    WRF DA ; ADD DA, S8 ; BF LAST, ab
       ADD RH, CONST LB2
       SUB ROWS, IMM 1
       BT NZ, frw ; ADD RY, FONE
       RET
aa:    COVQ CA ; ADD CA, FONE
       BT COV, sb2
       WRF DA ; ADD DA, S8 ; BF LAST, ab
       JMP rdn
sa:    MOV T, IMM 0 ; LDFM
       DECN ; ADD DA, S8 ; BF LAST, sb
       JMP rdn
sb:    DECN ; ADD DA, S8 ; BF LAST, ab
       JMP rdn
sb2:   MOV T, IMM 0 ; LDFM
       DECN ; ADD DA, S8 ; BF LAST, ab
       JMP rdn
a16:   COVQ CA ; ADD CA, FONE
       BT COV, s16
       WRF DA ; ADD DA, S8 ; BF LAST, a16
       ADD RH, CONST LB2
       SUB ROWS, IMM 1
       BT NZ, frw ; ADD RY, FONE
       RET
s16:   MOV T, IMM 0 ; LDFM
       DECN ; ADD DA, S8 ; BF LAST, a16
rdn:   ADD RH, CONST LB2
       SUB ROWS, IMM 1
       BT NZ, frw ; ADD RY, FONE
       RET
.end

# ---- the fill's records (cells of the clipped box, written FREC) --------------------------------------------------------------------------------------------------------
.reg CW 9
.reg RR 13
.reg RS 10
.reg RA 12
.reg ONE 15
.reg CB 14
.routine r_frecs
frecs: MOV CW, W                          # the clipped widths are tested before the shift (brief 4.3: logical shifts only on values not under 0; mid review B1)
       SUB CW, X
       BT LE, rend ; MOV RR, H
       SUB RR, Y
       BT LE, rend ; MOV CW, CW>>3
       MOV RR, RR>>3
       MOV CB, PB>>3
       MOV CB, F.SHR2(CB)
       MOV RS, TP
       ADD RS, Y
       MOV RS, F.CROW(RS)
       MOV T, L
       ADD T, X
       ADD RS, T>>3
       ADD RS, CB
       MOV ONE, IMM 1
rrow:  BT LOOK, rlk ; MOV RA, RS
       MOV CW, CW ; LDCNT
rc:    RWRF RA ; ADD RA, ONE ; BF LAST, rc
rnx:   ADD RS, CONST COLS
       SUB RR, IMM 1
       BT NZ, rrow
rend:  NOP ; RET
rlk:   MOV CW, CW ; LDCNT
       BF HIT, rc
rl2:   COVQ RA
       BT COV, rsk
       RWRF RA ; ADD RA, ONE ; BF LAST, rl2
       JMP rnx
rsk:   DECN ; ADD RA, ONE ; BF LAST, rl2
       JMP rnx
.end

# ---- command 1: clear (the whole box in shaded paper; the cursor goes to 0, 0 even when the box is empty) ----------------------------------------------------------------
.reg S 14
.routine r_clear
c1:    CALL box
       CALL cols
       CALL frec
       MOV S, F.SHADE(PAP) ; LDFCOL
       MOV X, IMM 0
       MOV Y, IMM 0
       MOV W, BW
       MOV H, BH
       CALL fill
       CALL frecs
       MOV T, IMM 0
       WWR T, 4
       WWR T, 5 ; DONE
.end

# ---- command 4: box (x y w h from the parameters; ink, or paper when p15 bit 0; records only when x, y, w, h are all multiples of 8) ----------------------------------------
.routine r_boxfill
c4:    CALL box
       CALL cols
       CALL frec
       MOV S, INK
       MOV T, BYTE[P15]
       AND T, IMM 1
       MOVC.NZ S, PAP
       MOV S, F.SHADE(S) ; LDFCOL
       MOV X, BYTE[P0]
       ADD X, BYTE[PH1]
       MOV Y, BYTE[P2]
       ADD Y, BYTE[PH3]
       MOV W, BYTE[P4]
       ADD W, BYTE[PH5]
       MOV H, BYTE[P6]
       ADD H, BYTE[PH7]
       ADD W, X
       ADD H, Y
       CALL fill
       MOV T, BYTE[P0]
       OR T, BYTE[P2]
       OR T, BYTE[P4]
       OR T, BYTE[P6]
       AND T, IMM 7
       BT NZ, c4e
       CALL frecs
c4e:   DONE
.end

# ---- command 5 and 2 (scroll's copy): after the clips the live registers are: PSC (r4) and PDC (r5) the pixel columns of the first source and destination byte (box left added),
# LX (r7) the length, RSR (r8) and RDR (r9) the pixel rows of the first row of each (the last row when DOWN), LY (r13) the number of rows, SB (r14) and DB (r15) the picture bases in HA.
.reg X 4
.reg TX 5
.reg NX 6
.reg LX 7
.reg Y 8
.reg TY 9
.reg NY 10
.reg LY 13
.reg PSC 4
.reg PDC 5
.reg RSR 8
.reg RDR 9
.reg CS 0
.reg CD 1
.reg E 3
.reg CV 6
.reg LUMP 10
.reg OS 12
.reg OD 2
.reg LBS 3
.reg ROWS 11
.reg SA 0
.reg DA 1
.reg TT 12
.reg CW 0
.reg RR 1
.reg SC 3
.reg DC 6
.reg SP 10
.reg DP 11
.reg CSTEP 12
.reg RSTEP 13
.reg U 12
.reg SB 14
.reg DB 15
.routine r_copy
c5:    CALL box
       SUB DB, DB
       BF DRAWN, d0 ; LDFL SCR                  # N is 0 after SUB DB, DB: SCR (FL2) is 0 for a copy; packed, so the set-up gains no clock (mid review I2)
       MOV DB, CONST PIC1
d0:    MOV SB, DB
       MOV T, P14
       AND T, IMM 128
       BT Z, sbd
       SUB SB, SB
       MOV T, P14
       AND T, IMM 1
       BT Z, sbd
       MOV SB, CONST PIC1
sbd:   MOV X, BYTE[P0]
       ADD X, BYTE[PH1]
       MOV TX, BYTE[P8]
       ADD TX, BYTE[PH9]
       MOV LX, BYTE[P4]
       ADD LX, BYTE[PH5]
       MOV Y, BYTE[P2]
       ADD Y, BYTE[PH3]
       MOV TY, BYTE[P10]
       ADD TY, BYTE[PH11]
       MOV LY, BYTE[P6]
       ADD LY, BYTE[PH7]
cpx:   MOV NX, X
       MOV T, TX
       CMP X, TX
       MOVC.GT NX, TX
       MOVC.GT T, X
       LDFL BACK
       CMP NX, IMM 0
       MOVC.GT NX, IMM 0
       MOV U, BW
       SUB U, T
       CMP LX, U
       MOVC.GT LX, U
       ADD LX, NX
       BT LE, cendx ; ADD X, L
       SUB X, NX
       ADD TX, L
       SUB TX, NX
       MOV NY, Y
       MOV T, TY
       CMP Y, TY
       MOVC.GT NY, TY
       MOVC.GT T, Y
       LDFL DOWN
       CMP NY, IMM 0
       MOVC.GT NY, IMM 0
       MOV U, BH
       SUB U, T
       CMP LY, U
       MOVC.GT LY, U
       ADD LY, NY
       BT LE, cendx ; ADD Y, TP
       SUB Y, NY
       ADD TY, TP
       SUB TY, NY
       BF DOWN, nd
       MOV T, LY
       SUB T, IMM 1
       ADD Y, T
       ADD TY, T
nd:    BT C256, nd1 ; MOV CS, X<<c               # the 16-colour whole/pixel test sits behind this branch: 256 colours do not run it (I2)
       MOV T, X
       OR T, TX
       OR T, LX
       AND T, IMM 1
       BT NZ, pix
nd1:   BT LOOK, lkj ; MOV CD, TX<<c ; LDFM
nd2:   MOV E, LX<<c
       ADD E, CD
       SUB E, IMM 1 ; LDLM                  # E = the destination's last unit offset (odd)
       MOV CV, E>>3
       SUB CV, CD>>3
       ADD CV, IMM 1                        # words a row
       MOV LUMP, LX<<c
       ADD LUMP, CS
       SUB LUMP, IMM 2
       MOV LUMP, F.SHR2(LUMP)
       SUB LUMP, F.SHR2(CS)
       ADD LUMP, IMM 1                      # the row's source slots, Wd(S, E)
       BT BACK, dsc
       MOV T, CD
       AND T, IMM 6
       MOV OS, CS
       SUB OS, T ; LDR
       MOV OD, CD
       SUB OD, IMM 8
join:  MOV LBS, CONST LB2
       BF DOWN, lb1
       MOV LBS, IMM 0
       SUB LBS, CONST LB2
lb1:   MOV T, F.ROWHA(RSR)
       ADD OS, T
       ADD OS, SB
       MOV T, F.ROWHA(RDR)
       ADD OD, T
       ADD OD, DB
       MOV ROWS, LY
       # the DIR plant: the row loop runs ascending while the set-up is descending (a bare 'DESC forced 0' still passes the DIR sequence: a shift of up to 4 bytes is overlap-safe ascending; 5 or more is not, mid review hand case)
       BT BACK, drow ;@PLANT DIR: NOP
arow:  MOV SA, OS
       MOV DA, OD
       MOV CV, CV ; LDCNT
       MOV LUMP, LUMP ; SLOT
       RDS SA ; ADD SA, IMM 8
ac:    RDS SA ; ADD SA, IMM 8
       ADD DA, IMM 8
       WRC DA ; BF LAST, ac
       ADD OS, LBS
       ADD OD, LBS
       SUB ROWS, IMM 1
       BT NZ, arow
       BF SCR, post                         # a scroll's copy always runs here (rows ascending, columns ascending)
       SUB T, T ; JMP spost
dsc:   MOV OD, E
       SUB OD, IMM 1
       MOV T, OD
       AND T, IMM 6
       MOV OS, CS
       ADD OS, OD
       SUB OS, CD
       SUB OS, T
       ADD OS, IMM 8 ; LDR
       ADD OD, IMM 8
       JMP join
drow:  MOV SA, OS
       MOV DA, OD
       MOV CV, CV ; LDCNT
       MOV LUMP, LUMP ; SLOT
       RDS SA ; ADD SA, IMM -8
dc:    RDS SA ; ADD SA, IMM -8
       ADD DA, IMM -8
       WRC DA ; BF LAST, dc
       ADD OS, LBS
       ADD OD, LBS
       SUB ROWS, IMM 1
       BT NZ, drow
post:  MOV TT, BYTE[P6]
       AND TT, IMM 7
       BT NZ, cend
       MOV TT, BYTE[P4]
       OR TT, BYTE[P0]
       OR TT, BYTE[P2]
       OR TT, BYTE[P8]
       OR TT, BYTE[P10]
       AND TT, IMM 7
spost: BT NZ, cend ; MOV CW, LX>>3
       MOV RR, LY>>3
       MOV SC, F.CROW(RSR)
       ADD SC, PSC>>3
       MOV SP, SB>>3
       MOV SP, F.SHR2(SP)
       ADD SC, SP
       MOV DC, F.CROW(RDR)
       ADD DC, PDC>>3
       MOV DP, DB>>3
       MOV DP, F.SHR2(DP)
       ADD DC, DP
       MOV CSTEP, IMM 1
       BF BACK, rc1
       MOV CSTEP, IMM -1 ;@PLANT RECCOPY: MOV CSTEP, IMM 1
       ADD SC, CW
       SUB SC, IMM 1
       ADD DC, CW
       SUB DC, IMM 1
rc1:   MOV RSTEP, CONST COLS
       BF DOWN, rr1
       MOV RSTEP, IMM 0
       SUB RSTEP, CONST COLS
rr1:
rrw:   MOV SP, SC
       BT LOOK, rlj ; MOV DP, DC
       MOV CW, CW ; LDCNT
rcl:   RRD SP ; ADD SP, CSTEP
       DECN
       RWRR DP ; ADD DP, CSTEP ; BF CZ, rcl
rrn:   ADD SC, RSTEP
       ADD DC, RSTEP
       SUB RR, IMM 1
       BT NZ, rrw
cend2: BT SCR, sct
cend:  DONE
cendx: BT SCR, sct
       DONE
lkj:   CALL cov2
       BT HIT, lkh
       JMP nd2
lkh:   JMP lk5                              # the page's stubs: BT reaches only its own 512-word page
pxj:   CALL cov2
       BT HIT, pxh
       JMP pix1
pxh:   JMP pxl
rlj:   MOV CW, CW ; LDCNT
       BF HIT, rcl
       JMP rll
# ---- the pixel path (16 colours, an odd start, end or length; no covered cell): source pixel, then destination read and merged write, 3 slots a pixel
.reg ST 3
.reg RST 6
.reg RN 10
.reg RS1 11
.reg RD1 12
.reg OFS 2
pix:   BT LOOK, pxj
pix1:  MOV ST, IMM 1
       MOV OFS, IMM 0
       BF BACK, px0
       MOV ST, IMM -1
       MOV OFS, LX
       SUB OFS, IMM 1
px0:   MOV RST, IMM 1
       BF DOWN, px1
       MOV RST, IMM -1
px1:   MOV RS1, RSR
       MOV RD1, RDR
       MOV RN, LY
pxr:   MOV SA, LX ; LDCNT
       MOV SA, F.ROWHA(RS1)
       ADD SA, SB
       ADD SA, PSC
       ADD SA, OFS
       MOV DA, F.ROWHA(RD1)
       ADD DA, DB
       ADD DA, PDC
       ADD DA, OFS
xp:    RDS1 SA ; ADD SA, ST
       WRX DA ; ADD DA, ST ; BF LAST, xp
       ADD RS1, RST
       ADD RD1, RST
       SUB RN, IMM 1
       BT NZ, pxr
       JMP post
.end

# ---- command 2: scroll (the copy of rows by.. up, then the bottom cleared; the cursor row falls by p13 when it is at or past it) ----------------------------------------------
.reg LH 13
.routine r_scroll
c2:    CALL box
       SUB DB, DB
       BF DRAWN, e0 ; LDFL STOCK           # N is 0 after SUB DB, DB: STOCK (FL5) is 0 for a scroll command; command 3's scroll sets it (m6sc)
       MOV DB, CONST PIC1
e0:    MOV SB, DB
       MOV T, BH>>3
       MOV LY, BYTE[P13]
e1:    CMP LY, T                           # command 3's scroll comes in here (m6sc) with LY = the rows to scroll
       MOVC.GT LY, T
       MOV Y, LY<<3
       MOV LY, BH
       SUB LY, Y
       MOV X, IMM 0
       MOV TX, IMM 0
       MOV TY, IMM 0
       MOV LX, BW
       MOV T, IMM -1
       LDFL SCR
       JMP cpx
# the fill's registers again (X 4, Y 5, W 6, H 7)
.reg Y 5
sct:   CALL box
       CALL cols
       CALL frec
       MOV S, F.SHADE(PAP) ; LDFCOL
       MOV T, BH>>3
       BT STOCK, sy3                       # command 3's scroll (the flag STOCK, set by m6sc): rows to scroll = its cursor row - the window's rows + 1
       MOV Y, BYTE[P13]
sy4:   CMP Y, T
       MOVC.GT Y, T
       MOV W, Y<<3
       MOV Y, BH
       SUB Y, W
       MOV H, BH
       MOV W, BW
       MOV X, IMM 0
       CALL fill
       CALL frecs
       BT STOCK, c3j                       # command 3 goes on to draw its letter
       MOV T, BYTE[W5]
       CMP T, BYTE[P13]
       BT N, c2d
       SUB T, BYTE[P13]
       WWR T, 5 ;@PLANT CURSOR: NOP
c2d:   DONE
sy3:   MOV Y, BYTE[W5]
       SUB Y, T
       ADD Y, IMM 1
       JMP sy4
c3j:   JMP m6k
.end

.org 512
# ---- lines and points. Registers: PX PY the point (box pixels, signed), PBW PBH the box (BH is the line's area), SX SY the steps, LNG SHT SUM the line's long side, short side and error,
# HB the picture's half-byte address of the box corner, CB the covered-map and record address of the corner cell (with 4,096 for picture 1), TA UA temporaries, CC the cached cell.
.reg PX 0
.reg PY 1
.reg PBW 2
.reg PBH 3
.reg SX 4
.reg SY 5
.reg LNG 6
.reg SHT 7
.reg SUM 8
.reg HB 9
.reg CB 10
.reg TA 11
.reg UA 12
.reg CC 13
# the draw colours: ink raw in FCOL, the flags (6 bits when BASIC, else the window's four) in PFL
.routine r_pcols
pcols: BT BASIC, pcb
       MOV TA, BYTE[W6] ; LDFCOL
       MOV TA, BYTE[W8]
       AND TA, IMM 15 ; LDPFL ; RET
pcb:   MOV TA, BYTE[P26] ; LDFCOL
       MOV TA, BYTE[P28] ; LDPFL ; RET
.end

# the corner of the box: HB = picture base + row of the top + left (units), CB = cell of the corner (+ 4,096 for picture 1)
.routine r_pbases
pbases: MOV HB, F.ROWHA(TP)
       ADD HB, L<<c
       BF DRAWN, pb0
       ADD HB, CONST PIC1
pb0:   MOV CB, F.CROW(TP)
       ADD CB, L>>3
       BF DRAWN, pb1
       MOV TA, IMM 16
       MOV TA, F.SHL8(TA)
       ADD CB, TA
pb1:   RET
.end

# one point at PX, PY (JS drawPoint): out of the box or in a covered cell, nothing (DECN keeps a line's count); else the record of its cell through the one-entry cache, then WRP
.routine r_ptb
ptb:   CMP PX, IMM 0
       BT N, pskip
       CMP PY, IMM 0
       BT N, pskip ; CMP PX, PBW
       BT NN, pskip ; CMP PY, PBH
       BT NN, pskip
       MOV UA, F.ROWHA(PY)
       MOV TA, F.CROW(PY)
       ADD UA, PX<<c
       ADD UA, HB
       ADD TA, PX>>3
       ADD TA, CB
       BF LOOK, pc0
       COVQ TA
       BT COV, pskip
pc0:   BF CV, miss
       CMP TA, CC
       BT Z, wr
miss:  BF DIRTY, ld
       RWRR CC
ld:    RRD TA
       MOV CC, TA
wr:    WRP UA ; RET
pskip: DECN ; RET
.end

# command 8: one point
.routine r_point
c8:    CALL box
       CALL pcols
       CALL pbases
       MOV PX, BYTE[P0]
       ADD PX, BYTE[PH1]
       MOV PY, BYTE[P2]
       ADD PY, BYTE[PH3]
       CALL ptb
       BF DIRTY, c8e
       RWRR CC ;@PLANT CACHE: NOP
c8e:   DONE
.end

# command 7: a line (JS line). The long side counts down in CNT, one for each step (WRP's completion or DECN of a skipped step)
.routine r_line
c7:    CALL box
       MOV TA, BYTE[P12]                 # the area: lines = p12 | p13 << 8, taken when it is above 0 and under the box height (a negative high byte is 32,768 or more: not under it)
       ADD TA, BYTE[PH13]
       CMP TA, IMM 0
       BT LE, c7a ; CMP TA, PBH
       MOVC.N PBH, TA
c7a:   CALL pcols
       CALL pbases
       MOV TA, P14
       AND TA, IMM 1
       MOV UA, IMM 0
       SUB UA, TA
       LDFL STOCK
       SUB UA, UA
       LDFL STOPPED
       MOV PX, BYTE[P0]
       ADD PX, BYTE[PH1]
       MOV PY, BYTE[P2]
       ADD PY, BYTE[PH3]
       MOV TA, BYTE[P8]
       ADD TA, BYTE[PH9]
       SUB TA, PX
       MOV UA, BYTE[P10]
       ADD UA, BYTE[PH11]
       SUB UA, PY
       MOV SX, IMM 0
       CMP TA, IMM 0
       MOVC.GT SX, IMM 1
       MOVC.N SX, IMM -1
       MOV SY, IMM 0
       CMP UA, IMM 0
       MOVC.GT SY, IMM 1
       MOVC.N SY, IMM -1
       MOV LNG, IMM 0
       SUB LNG, TA
       CMP TA, IMM 0
       MOVC.GT LNG, TA
       MOV SHT, IMM 0
       SUB SHT, UA
       CMP UA, IMM 0
       MOVC.GT SHT, UA
       CMP LNG, SHT
       LDFL VERT
       BF VERT, nsw
       MOV TA, LNG
       MOV LNG, SHT
       MOV SHT, TA
nsw:   MOV SUM, LNG
       ADD SUM, LNG
       MOV SUM, F.SHR2(SUM)
       # the LINE plant: the error starts at the long side, not at half of it (the old RTL's PLANT_LINE; the brief's 'plus 1' would differ only in the row where the picture first differs)
       NOP ;@PLANT LINE: MOV SUM, LNG
       MOV TA, LNG ; LDCNT
       BT CZ, lend
lstep: ADD SUM, SHT
       MOV TA, PX
       MOV UA, PY
       CMP SUM, LNG
       BT N, nowrap
       SUB SUM, LNG
       ADD TA, SX
       ADD UA, SY
       JMP lchk
nowrap: BT VERT, nwy
       ADD TA, SX
       JMP lchk
nwy:   ADD UA, SY
lchk:  BF STOCK, lcom
       CMP TA, IMM 0
       BT N, lstopx
       CMP TA, PBW
       BT NN, lstopx
       CMP UA, IMM 0
       BT N, lstopy
       CMP UA, PBH
       BT NN, lstopy
lcom:  MOV PX, TA
       MOV PY, UA
       CALL ptb
       BF CZ, lstep
       JMP lend
lstopy: MOV PX, TA ;@PLANT STOCK: NOP
       MOV PY, UA ;@PLANT STOCK: NOP
lstopx: MOV TA, IMM -1
       LDFL STOPPED
lend:  BF STOCK, lfl
       NOP ; ANSB STOPPED, 0               # CS P-2: the five answer bytes of the line, one ANSB word each, then the length strobe ANSW
       NOP ; ANSB PX, 1
       NOP ; ANSB H.PX, 2
       NOP ; ANSB PY, 3
       NOP ; ANSB H.PY, 4
       ANSW                                # the length strobe
lfl:   BF DIRTY, ldn
       RWRR CC ;@PLANT CACHE: NOP
ldn:   DONE
.end

# ---- covered cells: copies with LOOK (window 0 and a covered cell somewhere) ------------------------------------------------------------------------------------------------
# A copy row is cut into segments at every cell edge of the source and of the destination (EDGE, EDGED); a segment whose two cells are free is kept, adjacent kept segments merge into one
# piece, and each piece is one funnel run (`emit`). The scan runs in the move direction (ascending, or descending when BACK), so the pieces go in JS's order. State: SX and DX the
# source and destination column of the next segment (its upper end when descending), REM the columns left, PP the open piece's first column (its end when descending), OPEN (FL6) a piece
# is open. RSR and RDR step in place a row at a time (DOWN) and are restored at the end; post needs them as they were.
.reg SX 0
.reg DX 1
.reg REM 2
.reg PP 3
.reg LN 6
.reg RC 10
.reg TQ 11
.reg TU 12
.flag OPEN 6
.routine r_look
lk5:   MOV RC, LY
lkr:   SUB TQ, TQ
       LDFL OPEN
       BT BACK, scd
       MOV SX, PSC
       MOV DX, PDC
       MOV REM, LX
sag:   MOV LN, F.EDGE(SX)
       MOV TQ, F.EDGE(DX)
       CMP LN, TQ
       MOVC.GT LN, TQ
       CMP LN, REM
       MOVC.GT LN, REM
       MOV TU, F.CROW(RSR)
       ADD TU, SX>>3
       COVQ TU
       BT COV, sax
       MOV TU, F.CROW(RDR)
       ADD TU, DX>>3
       COVQ TU
       BT COV, sax
       BT OPEN, sad
       MOV PP, SX
       MOV TQ, IMM -1
       LDFL OPEN
sad:   ADD SX, LN
       ADD DX, LN
       SUB REM, LN
scn:   CMP REM, IMM 0
       BT NZ, sag
       BF OPEN, lkn
       MOV TQ, PP
       MOV TU, SX
       SUB TU, PP
       CALL emit
       JMP lkn
sax:   BF OPEN, sad
       MOV TQ, PP
       MOV TU, SX
       SUB TU, PP
       ADD SX, LN
       ADD DX, LN
       SUB REM, LN
       CALL emit
       SUB TQ, TQ
       LDFL OPEN
       JMP scn
scd:   MOV SX, PSC
       ADD SX, LX
       MOV DX, PDC
       ADD DX, LX
       MOV REM, LX
sdg:   MOV LN, F.EDGED(SX)
       MOV TQ, F.EDGED(DX)
       CMP LN, TQ
       MOVC.GT LN, TQ
       CMP LN, REM
       MOVC.GT LN, REM
       MOV TU, SX
       SUB TU, IMM 1
       MOV TU, TU>>3
       ADD TU, F.CROW(RSR)
       COVQ TU
       BT COV, sdx
       MOV TU, DX
       SUB TU, IMM 1
       MOV TU, TU>>3
       ADD TU, F.CROW(RDR)
       COVQ TU
       BT COV, sdx
       BT OPEN, sdd
       MOV PP, SX
       MOV TQ, IMM -1
       LDFL OPEN ;@PLANT MERGE: JMP pmg
sdd:   SUB SX, LN
       SUB DX, LN
       SUB REM, LN
sdn:   CMP REM, IMM 0
       BT NZ, sdg
       BF OPEN, lkn
       MOV TQ, SX
       MOV TU, PP
       SUB TU, SX
       CALL emit
       JMP lkn
sdx:   BF OPEN, sdd
       MOV TQ, SX
       MOV TU, PP
       SUB TU, SX
       SUB SX, LN
       SUB DX, LN
       SUB REM, LN
       CALL emit
       SUB TQ, TQ
       LDFL OPEN
       JMP sdn
# a block that only the MERGE plant uses (the clean program never jumps here): every kept segment of a descending scan is moved on its own, the pieces not merged
pmg:   NOP ;@PLANT MERGE: MOV TQ, SX
       NOP ;@PLANT MERGE: SUB TQ, LN
       NOP ;@PLANT MERGE: MOV TU, LN
       NOP ;@PLANT MERGE: SUB SX, LN
       NOP ;@PLANT MERGE: SUB DX, LN
       NOP ;@PLANT MERGE: SUB REM, LN
       NOP ;@PLANT MERGE: CALL emit
       NOP ;@PLANT MERGE: JMP sdn
lkn:   BT DOWN, lkd
       ADD RSR, IMM 1
       ADD RDR, IMM 1
       JMP lkc
lkd:   SUB RSR, IMM 1
       SUB RDR, IMM 1
lkc:   SUB RC, IMM 1
       BT NZ, lkr
       BT DOWN, lke
       SUB RSR, LY
       SUB RDR, LY
       JMP lkx
lke:   ADD RSR, LY
       ADD RDR, LY
lkx:   BT SCR, lks
       JMP post
lks:   SUB T, T
       JMP spost
.end

# one piece: the source columns TQ.. for TU columns (absolute), the destination TQ + PDC - PSC; the row is RSR / RDR. The funnel set-up of `nd` for one row, in the registers PP, LN, TQ, TU.
.routine r_emit
emit:  MOV PP, TQ<<c                          # the source's first unit
       MOV LN, TQ
       ADD LN, PDC
       SUB LN, PSC
       MOV LN, LN<<c ; LDFM                   # the destination's first unit
       MOV TQ, TU<<c
       MOV TU, TQ
       ADD TU, PP
       SUB TU, IMM 2
       MOV TU, F.SHR2(TU)
       SUB TU, F.SHR2(PP)
       ADD TU, IMM 1 ; SLOT                   # the piece's source slots
       ADD TQ, LN
       SUB TQ, IMM 1 ; LDLM
       MOV TU, TQ>>3
       SUB TU, LN>>3
       ADD TU, IMM 1 ; LDCNT
       BT BACK, edsc
       MOV TU, LN
       AND TU, IMM 6
       SUB PP, TU ; LDR
       SUB LN, IMM 8
       MOV TU, F.ROWHA(RSR)
       ADD PP, TU
       ADD PP, SB
       MOV TU, F.ROWHA(RDR)
       ADD LN, TU
       ADD LN, DB
       RDS PP ; ADD PP, IMM 8
eac:   RDS PP ; ADD PP, IMM 8
       ADD LN, IMM 8
       WRC LN ; BF LAST, eac
       RET
edsc:  MOV TU, TQ
       SUB TU, IMM 1
       MOV TQ, TU
       AND TQ, IMM 6
       ADD PP, TU
       SUB PP, LN
       SUB PP, TQ
       ADD PP, IMM 8 ; LDR
       MOV LN, TU
       ADD LN, IMM 8
       MOV TU, F.ROWHA(RSR)
       ADD PP, TU
       ADD PP, SB
       MOV TU, F.ROWHA(RDR)
       ADD LN, TU
       ADD LN, DB
       RDS PP ; ADD PP, IMM -8
edc:   RDS PP ; ADD PP, IMM -8
       ADD LN, IMM -8
       WRC LN ; BF LAST, edc
       RET
.end

# the pixel path with covered cells: each pixel asks for its source cell and its destination cell, a pixel with either covered is skipped (DECN keeps the row's count)
.reg SA 0
.reg DA 1
.reg ST 6
.reg XS 2
.reg CA 3
.reg OFS 11
.reg RN 10
.routine r_pixl
pxl:   MOV ST, IMM 1
       MOV OFS, IMM 0
       BF BACK, pl0
       MOV ST, IMM -1
       MOV OFS, LX
       SUB OFS, IMM 1
pl0:   MOV RN, LY
pl1:   MOV SA, LX ; LDCNT
       MOV SA, F.ROWHA(RSR)
       ADD SA, SB
       ADD SA, PSC
       ADD SA, OFS
       MOV DA, F.ROWHA(RDR)
       ADD DA, DB
       ADD DA, PDC
       ADD DA, OFS
       MOV XS, PSC
       ADD XS, OFS
plp:   MOV CA, XS>>3
       ADD CA, F.CROW(RSR)
       COVQ CA
       BT COV, pls
       MOV CA, XS
       ADD CA, PDC
       SUB CA, PSC
       MOV CA, CA>>3
       ADD CA, F.CROW(RDR)
       COVQ CA
       BT COV, pls
       RDS1 SA ; ADD SA, ST
       WRX DA ; ADD DA, ST
       ADD XS, ST ; BF CZ, plp
       JMP pln
pls:   DECN ; ADD SA, ST
       ADD DA, ST
       ADD XS, ST ; BF CZ, plp
pln:   BT DOWN, pld
       ADD RSR, IMM 1
       ADD RDR, IMM 1
       JMP plc
pld:   SUB RSR, IMM 1
       SUB RDR, IMM 1
plc:   SUB RN, IMM 1
       BT NZ, pl1
       BT DOWN, ple
       SUB RSR, LY
       SUB RDR, LY
       JMP post
ple:   ADD RSR, LY
       ADD RDR, LY
       JMP post
.end

# the copy's records with covered cells: both cells asked, either covered skips the cell
.routine r_recl
rll:   COVQ SP
       BT COV, rks
       COVQ DP
       BT COV, rks
       RRD SP ; ADD SP, CSTEP
       DECN
       RWRR DP ; ADD DP, CSTEP ; BF CZ, rll
       JMP rrn
rks:   DECN ; ADD SP, CSTEP
       ADD DP, CSTEP ; BF CZ, rll
       JMP rrn
.end

# ---- LOOK with no covered cell in the copy's rectangles (kinds 2 and 5): the per-cell loops are slower than the stock pace, so the two rectangles (source and destination, absolute pixels, DOWN-adjusted) are asked once, a cell
# a query, and a copy that touches no covered cell keeps the fast loops. HIT (FL3) is set when any cell is covered. cvr: the rectangle at column CPC and row CPR, LX wide and LY high. -----------------------------------
.reg CX 4
.reg CTX 5
.reg CLX 7
.reg CY 8
.reg CTY 9
.reg CLY 13
.reg CPC 2
.reg CPR 6
.reg CCL 3
.reg CNC 11
.reg CNR 12
.reg ONEC 2
.routine r_cov2
cov2:  MOV CPC, CX
       MOV CPR, CY
       BF DOWN, c2a
       SUB CPR, CLY
       ADD CPR, IMM 1
c2a:   CALL cvr
       BT HIT, c2x
       MOV CPC, CTX
       MOV CPR, CTY
       BF DOWN, c2b
       SUB CPR, CLY
       ADD CPR, IMM 1
c2b:   CALL cvr
c2x:   RET
.end
.routine r_cvr
cvr:   MOV CCL, F.CROW(CPR)
       MOV CNR, CPR
       ADD CNR, CLY
       SUB CNR, IMM 1
       MOV CNR, CNR>>3
       SUB CNR, CPR>>3
       ADD CNR, IMM 1
       MOV CNC, CPC
       ADD CNC, CLX
       SUB CNC, IMM 1
       MOV CNC, CNC>>3
       SUB CNC, CPC>>3
       ADD CNC, IMM 1
       ADD CCL, CPC>>3
       MOV ONEC, IMM 1
cv1:   MOV CNC, CNC ; LDCNT
cv2:   COVQ CCL ; ADD CCL, ONEC
       BT COV, cvh
       DECN ; BF LAST, cv2
       ADD CCL, CONST COLS
       SUB CCL, CNC
       SUB CNR, ONEC
       BT NZ, cv1
       LDFL HIT
       RET
cvh:   MOV CNR, IMM -1
       LDFL HIT
       RET
.end

# ---- LOOK with no covered cell in the fill's box: the fill's registers are X 4, Y 5, W 6 (right edge), H 7 (lower edge), L 0, TP 1; r3, r11, r12, r13 are free here -------------------------------------------------
.reg FX 4
.reg FY 5
.reg FW 6
.reg FH 7
.reg FL 0
.reg FTP 1
.reg VC 3
.reg VN 11
.reg VR 12
.reg VO 13
.routine r_fvr
fvr:   MOV VO, FTP
       ADD VO, FY
       MOV VC, F.CROW(VO)
       MOV VO, VO>>3
       MOV VR, FTP
       ADD VR, FH
       SUB VR, IMM 1
       MOV VR, VR>>3
       SUB VR, VO
       ADD VR, IMM 1
       MOV VN, FW
       ADD VN, FL
       SUB VN, IMM 1
       MOV VN, VN>>3
       MOV VO, FX
       ADD VO, FL
       MOV VO, VO>>3
       SUB VN, VO
       ADD VN, IMM 1
       ADD VC, VO
       MOV VO, IMM 1
fv1:   MOV VN, VN ; LDCNT
fv2:   COVQ VC ; ADD VC, VO
       BT COV, fvh
       DECN ; BF LAST, fv2
       ADD VC, CONST COLS
       SUB VC, VN
       SUB VR, VO
       BT NZ, fv1
       LDFL HIT
       RET
fvh:   MOV VR, IMM -1
       LDFL HIT
       RET
.end

# ============================================================================================================================================================================================
# M4-4 (fpga/ENGINE2_M4_BRIEF.md 3.5, F-122, F-129): command 10 (a letter), question $81 (the cell under a position) and $80 (a point), in array B of the program ROM (word 1,024 on). JS: drawLetter, letter,
# question. Registers: LL LTP LBW LBH the box (r_box), LX LY the position in box pixels, LF the flags byte (p28 and 63), LE LT LS LP temporaries, HB CB the corner (r_pbases), TA the record cell, UA the
# half-byte address of the word, UB the row's base, SM the row step less 8, LZ a zero.
# ---- the dispatch table: 31 entries at a multiple of 32 (G1: the command number is 5 bits); it lies here because page 0 is full; command 31 does not exist, so word 1,023 stays IDLE
.org 992
disp:  DONE                       # 0: stop (never reaches the engine)
       JMP c1                     # 1: clear
       JMP c2                     # 2: scroll
       JMP c3                     # 3: cursor letter (M4-6)
       JMP c4                     # 4: box
       JMP c5                     # 5: copy
       JMP c6                     # 6: keyed copy (M4-6)
       JMP c7                     # 7: line
       JMP c8                     # 8: point
       DONE                       # 9: no program
       JMP c10                    # 10: letter (M4-4)
       JMP c11                    # 11: grab (M4-5)
       DONE                       # 12: no program
       DONE                       # 13: no program
       DONE                       # 14: no program
       DONE                       # 15: no program
       JMP cq80                   # 16: $80: the point question (M4-4)
       JMP cq81                   # 17: $81: the cell question (M4-4)
       JMP cq82                   # 18: $82: the screen question (M4-6)
       DONE                       # 19: no program
       DONE                       # 20: no program
       DONE                       # 21: no program
       DONE                       # 22: no program
       DONE                       # 23: no program
       DONE                       # 24: no program
       DONE                       # 25: no program
       DONE                       # 26: no program
       DONE                       # 27: no program
       DONE                       # 28: no program
       DONE                       # 29: no program
       DONE                       # 30: no program


# ============================================================================================================================================================================================
.org 1024
.reg LL 0
.reg LTP 1
.reg LBW 2
.reg LBH 3
.reg LX 4
.reg LY 5
.reg LF 6
.reg LE 7
.reg LP 8
.reg HB 9
.reg CB 10
.reg TA 11
.reg UA 12
.reg UB 13
.reg LT 14
.reg LS 15
.reg SM 6
.reg LZ 7
.flag OVN 2
# one row of the letter: UB is the row's base; with OVER the words are read first; 16 colours one word, 256 colours two (the word unit counts the half)
.routine r_wrow
m4wrow:  MOV UA, UB
       BT OVN, m4wr1
       RD UA
m4wr1:   WRL UA ; ADD UA, IMM 8
       BF C256, m4wr3
       BT OVN, m4wr2
       RD UA
m4wr2:   WRL UA
m4wr3:   ADD UB, CONST LB2 ; RET
.end
# command 10: a letter. Everything from the parameters: column p24, row p25, pattern p16-23, ink p26, paper p27, flags p28 (0 INVERSE, 1 OVER, 2 BRIGHT, 3 FLASH, 4 and 5 keep the cell's BRIGHT and FLASH)
.routine r_letter
c10:   CALL box
       MOV LX, BYTE[P24]
       MOV LY, BYTE[P25]
       MOV LX, LX<<3
       MOV LY, LY<<3
       MOV LF, BYTE[P28]
       MOV LE, BYTE[P26]
       MOV LP, BYTE[P27]
       CALL m4cc
       DONE
.end
# the letter itself (command 10 and command 3): LX LY the cell's pixel position, LF the flags byte, LE ink and LP paper (raw), LL LTP LBW LBH the box; returns (a clipped or covered cell draws nothing)

.routine r_lcore
m4cc:  CMP LX, LBW
       BT NN, m4ldn ; CMP LY, LBH
       BT NN, m4ldn
       CALL pbases
       MOV UA, F.ROWHA(LY)
       MOV TA, F.CROW(LY)
       ADD UA, LX<<c
       ADD UA, HB
       ADD TA, LX>>3
       ADD TA, CB
       BF LOOK, m4ld1
       COVQ TA
       BT COV, m4ldn ;@PLANT LCOVER: NOP
m4ld1:   RRD TA
       AND LF, IMM 63 ; LDPFL ;@PLANT KEEP: AND LF, IMM 47 ; LDPFL
       MOV LS, LF
       AND LS, IMM 3
       BF KEEPB, m4ld2
       ADD LS, IMM 4
m4ld2:   BF KEEPF, m4ld3
       ADD LS, IMM 8
m4ld3:   MOV LT, LS ; LDPFL
       MOV LT, F.SHADE(LE)
       MOV LS, F.SHADE(LP)
       MOV UB, F.SHL8(LS)
       ADD UB, LT ; LDREC
       MOV LE, F.SHL8(LF)
       ADD LE, LT
       NOP ; LDLC LE, LS
       MOV LT, LF
       AND LT, IMM 2
       SUB LT, IMM 1
       NOP ; LDFL OVN
       MOV LT, IMM 16
       MOVC.C256 LT, IMM 32
       BT OVN, m4ld4
       ADD LT, LT
m4ld4:   ADD LT, IMM 0 ; SLOT
       MOV UB, UA
       NOP ; LDPAT 16
       CALL m4wrow
       NOP ; LDPAT 17
       CALL m4wrow
       NOP ; LDPAT 18
       CALL m4wrow
       NOP ; LDPAT 19
       CALL m4wrow
       NOP ; LDPAT 20
       CALL m4wrow
       NOP ; LDPAT 21
       CALL m4wrow
       NOP ; LDPAT 22
       CALL m4wrow
       NOP ; LDPAT 23
       CALL m4wrow
       RWRF TA
m4ldn:   RET
.end
# the answers when the position is outside the box: eleven zeros ($81), three ($80); both run to DONE
.routine r_qzero
m4z81:   MOV LZ, IMM 0
       NOP ; ANSB LZ, 3
       NOP ; ANSB LZ, 4
       NOP ; ANSB LZ, 5
       NOP ; ANSB LZ, 6
       NOP ; ANSB LZ, 7
       NOP ; ANSB LZ, 8
       NOP ; ANSB LZ, 9
       NOP ; ANSB LZ, 10
       JMP m4z80b
m4z80:   MOV LZ, IMM 0
m4z80b:  NOP ; ANSB LZ, 0
       NOP ; ANSB LZ, 1
       NOP ; ANSB LZ, 2
       DONE
.end
# the position of a question (p0-p3, signed 16 bit) checked against the box: left in LX, LY; $81 takes cells (times 8), $80 pixels; outside is zero. The cell's address in UA, its record's in TA
.routine r_q81
cq81:   CALL box
       MOV LZ, IMM 0
       MOV LX, BYTE[P0]
       ADD LX, BYTE[PH1]
       MOV LY, BYTE[P2]
       ADD LY, BYTE[PH3]
       CMP LX, IMM 0
       BT N, m4z81 ; CMP LY, LZ
       BT N, m4z81 ; MOV LX, LX<<3
       MOV LY, LY<<3
       CMP LX, LBW
       BT NN, m4z81 ; CMP LY, LBH
       BT NN, m4z81
       CALL pbases
       MOV UA, F.ROWHA(LY)
       MOV TA, F.CROW(LY)
       ADD UA, LX<<c
       ADD UA, HB
       ADD TA, LX>>3
       ADD TA, CB
       RRD TA
       MOV SM, CONST LB2
       SUB SM, IMM 8
       RD UA ; ADD UA, IMM 8
       BF C256, m4qa0
       RD UA
m4qa0:   ADD UA, SM
       RD UA ; ADD UA, IMM 8
       NOP ; ANSB ROWB, 0
       BF C256, m4qa1
       RD UA
m4qa1:   ADD UA, SM
       RD UA ; ADD UA, IMM 8
       NOP ; ANSB ROWB, 1
       BF C256, m4qa2
       RD UA
m4qa2:   ADD UA, SM
       RD UA ; ADD UA, IMM 8
       NOP ; ANSB ROWB, 2
       BF C256, m4qa3
       RD UA
m4qa3:   ADD UA, SM
       RD UA ; ADD UA, IMM 8
       NOP ; ANSB ROWB, 3
       BF C256, m4qa4
       RD UA
m4qa4:   ADD UA, SM
       RD UA ; ADD UA, IMM 8
       NOP ; ANSB ROWB, 4
       BF C256, m4qa5
       RD UA
m4qa5:   ADD UA, SM
       RD UA ; ADD UA, IMM 8
       NOP ; ANSB ROWB, 5
       BF C256, m4qa6
       RD UA
m4qa6:   ADD UA, SM
       RD UA ; ADD UA, IMM 8
       NOP ; ANSB ROWB, 6
       BF C256, m4qa7
       RD UA
m4qa7:   ADD UA, SM
       RD UA
       NOP ; ANSB ROWB, 7
       NOP ; ANSB INK, 8
       NOP ; ANSB PAPER, 9
       NOP ; ANSB FLAGS, 10
       MOV LT, IMM 64 ; SLOT
       DONE
.end
.routine r_q80
cq80:   CALL box
       MOV LZ, IMM 0
       MOV LX, BYTE[P0]
       ADD LX, BYTE[PH1]
       MOV LY, BYTE[P2]
       ADD LY, BYTE[PH3]
       CMP LX, IMM 0
       BT N, m4z80 ; CMP LY, LZ
       BT N, m4z80 ; CMP LX, LBW
       BT NN, m4z80 ; CMP LY, LBH
       BT NN, m4z80 ;@PLANT POINTQ: NOP
       CALL pbases
       MOV UA, F.ROWHA(LY)
       MOV TA, F.CROW(LY)
       ADD UA, LX<<c
       ADD UA, HB
       ADD TA, LX>>3
       ADD TA, CB
       RRD TA
       RD UA
       RD UA
       NOP ; ANSB PIXEL, 1, UA
       NOP ; ANSB NEQ, 0, UA
       MOV LT, IMM 1
       NOP ; ANSB LT, 2
       ADD LT, IMM 0 ; SLOT
       DONE
.end

# ============================================================================================================================================================================================
# M4-5: command 11, the grab (JS grab): the 16 x 16 pixels at x = s16(p0, p1), y = s16(p2, p3) of the drawn picture (not the window: the picture's own edges) become the shape p8 in video memory (one byte a pixel,
# an outside pixel 0), written as 64 whole words by the packer GW: three bytes shifted in, then the fourth with the word's write. A pixel is read twice (the second read waits for the first's data, so the byte the
# packer takes is the pixel's). The 4th byte's lane comes from the low three bits of WA = the word's address + the pixel's lane (the write ignores them). Tally 128 + the pixels inside the picture (JS counts each getPixel).
# Registers: LZ zero, ONE, EIGHT, GX0 the row's first x, GY the row's y, GX the pixel's x, GW GH the picture's size, GB the drawn picture's base, PA the pixel's half-byte address, WA, SA the shape's word address, GN the pixels inside, GRN rows left, GWD words left.
# ============================================================================================================================================================================================
.reg GZ 0
.reg GONE 1
.reg GEIGHT 2
.reg GX0 3
.reg GY 4
.reg GX 5
.reg GW 6
.reg GH 7
.reg GB 8
.reg GPA 9
.reg GWA 10
.reg GSA 11
.reg GN 12
.reg GRN 13
.reg GWD 14
.reg GT 15
# one pixel to shift in (the first three of a word); GX advances
.routine r_gp
gp:    CMP GX, GZ
       BT N, gpo ; CMP GX, GW
       BT NN, gpo ; CMP GY, GZ
       BT N, gpo ; CMP GY, GH
       BT NN, gpo
       MOV GPA, F.ROWHA(GY)
       ADD GPA, GX<<c
       ADD GPA, GB
       ADD GN, GONE
       RD GPA
       RD GPA
       NOP ; GWB GPA, 0
       ADD GX, GONE ; RET
gpo:   NOP ; GWB GZ, 2, GZ ;@PLANT GRABOUT: NOP ; GWB GPA, 0
       ADD GX, GONE ; RET
.end
# the fourth pixel of a word and the word's write
.routine r_gq
gq:    CMP GX, GZ
       BT N, gqo ; CMP GX, GW
       BT NN, gqo ; CMP GY, GZ
       BT N, gqo ; CMP GY, GH
       BT NN, gqo
       MOV GPA, F.ROWHA(GY)
       ADD GPA, GX<<c
       ADD GPA, GB
       ADD GN, GONE
       MOV GWA, GPA
       AND GWA, IMM 7
       ADD GWA, GSA
       RD GPA
       RD GPA
       NOP ; GWB GWA, 1
       ADD GX, GONE ; RET
gqo:   NOP ; GWB GSA, 3, GZ
       ADD GX, GONE ; RET
.end
.routine r_grab
c11:   MOV GZ, IMM 0
       MOV GONE, IMM 1
       MOV GEIGHT, IMM 8
       MOV GX0, BYTE[P0]
       ADD GX0, BYTE[PH1]
       MOV GY, BYTE[P2]
       ADD GY, BYTE[PH3]
       MOV GW, CONST WIDTH
       MOV GH, CONST HEIGHT
       MOV GB, IMM 0
       BF DRAWN, m5g1
       MOV GB, CONST PIC1
m5g1:  MOV GT, IMM 12
       MOV GT, F.SHL8(GT)
       MOV GSA, F.SHL8(GT)
       MOV GT, BYTE[P8]
       MOV GT, F.SHL8(GT)
       ADD GT, GT
       ADD GSA, GT
       MOV GN, IMM 0
       MOV GRN, IMM 16
m5rw:  MOV GX, GX0
       MOV GWD, IMM 4
m5wd:  CALL gp
       CALL gp
       CALL gp
       CALL gq
       ADD GSA, GEIGHT
       SUB GWD, GONE
       BF Z, m5wd
       ADD GY, GONE
       SUB GRN, GONE
       BF Z, m5rw
       ADD GN, IMM 128 ; SLOT
       DONE
.end

# ============================================================================================================================================================================================
# M4-6: command 3, the cursor letter (JS cursorLetter). A letter at window n's cursor, which then moves on; a cursor past the right edge goes to the next row; past the bottom the window scrolls first if
# bit 4 of its flags says so, else "window full" and nothing is drawn. The status act is the first decision (F-131): K = 0 drawing, K = 3 full (and refused), K = 2 refused; before any window write, scroll or drawing.
# The window number is tested by WINLO (condition 31, F-134: windows 0 and 1, JS "n < 2"). Registers as the letter's (LL LTP LBW LBH the box, LX LY the cursor, LT LS temporaries); the scroll is command 2's
# routine (e1, sct) entered with the rows to scroll in LY and the flag STOCK set, which sct and the cursor write-back test (c3j goes on to m6k).
# ============================================================================================================================================================================================

.reg DB 15
.reg SB 14
.reg T 11
.reg BH 3
.reg SLY 13                         # command 2's LY: the rows to scroll, as e1 takes them
.routine r_c3
c3:    CALL box
       BT WINLO, m6r
       CMP LBW, IMM 0
       BT LE, m6r
       CMP LBH, IMM 0
       BT LE, m6r
       MOV LX, BYTE[W4]
       MOV LY, BYTE[W5]
       MOV LT, LBW>>3
       CMP LX, LT
       BT N, m6n
       MOV LX, IMM 0
       ADD LY, IMM 1
       AND LY, IMM 255
m6n:   MOV LT, LBH>>3
       CMP LY, LT
       BT N, m6ok
       MOV LS, BYTE[W8]
       AND LS, IMM 16
       BT Z, m6f
       NOP ; STAT 0
       WWR LX, 4
       WWR LY, 5
       MOV LT, IMM -1
       NOP ; LDFL STOCK
       SUB DB, DB
       BF DRAWN, m6s0
       MOV DB, CONST PIC1
m6s0:  MOV SB, DB
       MOV T, BH>>3
       MOV SLY, BYTE[W5]
       SUB SLY, T
       ADD SLY, IMM 1
       JMP e1
m6ok:  NOP ; STAT 0
       WWR LX, 4
       WWR LY, 5
m6dr:  MOV LX, BYTE[W4]
       MOV LY, BYTE[W5]
       MOV LX, LX<<3
       MOV LY, LY<<3
       MOV LF, BYTE[W8]
       AND LF, IMM 15
       MOV LE, BYTE[W6]
       MOV LP, BYTE[W7]
       CALL m4cc
       MOV LX, BYTE[W4]
       ADD LX, IMM 1
       WWR LX, 4
       DONE
m6f:   NOP ; STAT 3
       WWR LX, 4
       WWR LY, 5
       DONE
m6r:   NOP ; STAT 2
       DONE
# after the scroll (sct's c3j): the cursor row becomes the window's last row, then the letter
m6k:   CALL box
       MOV LY, LBH>>3
       SUB LY, IMM 1
       WWR LY, 5
       JMP m6dr
.end

# ============================================================================================================================================================================================
# M4-6: command 6, the keyed copy (JS copyBox with keying): the source pixels of colour p12 (and the mode's colour mask) are skipped; a pixel at a time, in 16 and in 256 colours, no cell records (JS 833). The set-up is
# command 5's (the same clips, DOWN and BACK); a pixel: RDS1 (1 slot), RD of the same word (it waits for the data: no slot), the key compare KEYHIT (the lane of SA), then WRX (2 slots in 16 colours, 1 in 256), a key hit or a
# covered cell (window 0, LOOK) writes nothing (DECN). LDLC with RF[d] bit 8 clear first, so LDPAT takes the key as it is (a letter before may have left LINV set).
# ============================================================================================================================================================================================
.reg L 0
.reg TP 1
.reg BW 2
.reg BH 3
.reg X 4
.reg TX 5
.reg NX 6
.reg LX 7
.reg Y 8
.reg TY 9
.reg NY 10
.reg T 11
.reg U 12
.reg LY 13
.reg P14 13
.reg SB 14
.reg DB 15
.routine r_c6
c6:    CALL box
       SUB DB, DB
       BF DRAWN, k6d0 ; LDFL SCR                  # N is 0 after SUB DB, DB: SCR (FL2) is 0 for a copy; packed, so the set-up gains no clock (mid review I2)
       MOV DB, CONST PIC1
k6d0:    MOV SB, DB
       MOV T, P14
       AND T, IMM 128
       BT Z, k6sb
       SUB SB, SB
       MOV T, P14
       AND T, IMM 1
       BT Z, k6sb
       MOV SB, CONST PIC1
k6sb:   MOV X, BYTE[P0]
       ADD X, BYTE[PH1]
       MOV TX, BYTE[P8]
       ADD TX, BYTE[PH9]
       MOV LX, BYTE[P4]
       ADD LX, BYTE[PH5]
       MOV Y, BYTE[P2]
       ADD Y, BYTE[PH3]
       MOV TY, BYTE[P10]
       ADD TY, BYTE[PH11]
       MOV LY, BYTE[P6]
       ADD LY, BYTE[PH7]
k6cx:   MOV NX, X
       MOV T, TX
       CMP X, TX
       MOVC.GT NX, TX
       MOVC.GT T, X
       LDFL BACK
       CMP NX, IMM 0
       MOVC.GT NX, IMM 0
       MOV U, BW
       SUB U, T
       CMP LX, U
       MOVC.GT LX, U
       ADD LX, NX
       BT LE, k6e ; ADD X, L
       SUB X, NX
       ADD TX, L
       SUB TX, NX
       MOV NY, Y
       MOV T, TY
       CMP Y, TY
       MOVC.GT NY, TY
       MOVC.GT T, Y
       LDFL DOWN
       CMP NY, IMM 0
       MOVC.GT NY, IMM 0
       MOV U, BH
       SUB U, T
       CMP LY, U
       MOVC.GT LY, U
       ADD LY, NY
       BT LE, k6e ; ADD Y, TP
       SUB Y, NY
       ADD TY, TP
       SUB TY, NY
       BF DOWN, k6nd
       MOV T, LY
       SUB T, IMM 1
       ADD Y, T
       ADD TY, T
# the loop's registers (the set-up's are free by now: the box, NX, NY, T, U)
.reg SA 0
.reg DA 1
.reg XS 2
.reg CA 3
.reg ST 6
.reg RN 10
.reg OFS 11
.reg HST 12
k6nd:  MOV T, IMM 0
       NOP ; LDLC T, T
       NOP ; LDPAT 12
       MOV ST, IMM 1
       MOV HST, IMM 1
       MOV OFS, IMM 0
       BF BACK, k6a
       MOV ST, IMM -1
       MOV OFS, LX
       SUB OFS, IMM 1
k6a:   MOV HST, ST<<c
       MOV RN, LY
k6r:   MOV XS, X
       ADD XS, OFS
       MOV SA, LX ; LDCNT
       MOV SA, F.ROWHA(Y)
       ADD SA, SB
       ADD SA, XS<<c
       MOV CA, XS
       ADD CA, TX
       SUB CA, X
       MOV DA, F.ROWHA(TY)
       ADD DA, DB
       ADD DA, CA<<c
k6p:   BF LOOK, k6q
       MOV CA, XS>>3
       ADD CA, F.CROW(Y)
       COVQ CA
       BT COV, k6s
       MOV CA, XS
       ADD CA, TX
       SUB CA, X
       MOV CA, CA>>3
       ADD CA, F.CROW(TY)
       COVQ CA
       BT COV, k6s
k6q:   RDS1 SA
       RD SA
       MOV SA, SA ; BT KEYHIT, k6s
       WRX DA
k6n:   ADD SA, HST
       ADD DA, HST
       ADD XS, ST ; BF CZ, k6p
       BT DOWN, k6dn
       ADD Y, IMM 1
       ADD TY, IMM 1
       JMP k6c
k6dn:  SUB Y, IMM 1
       SUB TY, IMM 1
k6c:   SUB RN, IMM 1
       BT NZ, k6r
k6e:   DONE
k6s:   DECN
       JMP k6n
.end

# ---- $82: the screen question: 9 bytes, width and height (two bytes each), columns, rows, colours (two bytes), 2; no read, no tally ------------------------------------------------------------------
.reg T 11
.routine r_q82
cq82:   MOV T, CONST WIDTH
       NOP ; ANSB T, 0
       NOP ; ANSB H.T, 1
       MOV T, CONST HEIGHT
       NOP ; ANSB T, 2
       NOP ; ANSB H.T, 3
       MOV T, CONST COLS
       NOP ; ANSB T, 4
       MOV T, CONST ROWS
       NOP ; ANSB T, 5
       MOV T, IMM 16
       MOVC.C256 T, IMM 0
       NOP ; ANSB T, 6
       MOV T, IMM 0
       MOVC.C256 T, IMM 1
       NOP ; ANSB T, 7
       MOV T, IMM 2
       NOP ; ANSB T, 8
       DONE
.end
