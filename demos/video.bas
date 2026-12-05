100 REM ---- names ----
110 LET b$="                                ": LET horizon=88
120 LET c$="Stock screen: colours clash": LET sixty4=0
200 REM ---- stage 1: the stock screen, five rings that clash ----
210 BORDER 0: PAPER 0: INK 7: CLS
220 GO SUB 9300
230 GO SUB 9000: PAUSE 250
300 REM ---- stage 2: mode 2, the same rings, no clash ----
310 *MODE 2: PAPER 0: INK 7: CLS
320 LET c$="*MODE 2: each dot its own colour"
330 GO SUB 9300
340 GO SUB 9000: PAUSE 250
400 REM ---- stage 3: the sky, 12 bands, colours 32 to 43 ----
410 CLS: LET c$="A town, drawn with *BOX": GO SUB 9000
420 FOR b=0 TO 11
430 *PALETTE 32+b,255-b*8,70+b*15,40+b*12
440 INK 32+b
450 *BOX 0,horizon+b*8,128,8: *BOX 128,horizon+b*8,128,8
460 NEXT b
500 REM ---- the sun and the sea ----
510 *PALETTE 61,255,200,60: *PALETTE 60,60,40,140
520 INK 60: *BOX 0,20,128,horizon-20: *BOX 128,20,128,horizon-20
530 INK 61
540 FOR r=0 TO 9
550 LET half=INT (SQR (100-r*r)*3)
560 *BOX 128-half,horizon+r*2,half*2,2
570 NEXT r
580 FOR r=0 TO 7: *BOX 118-r*3,horizon-4-r*8,20+r*6,3: NEXT r
600 REM ---- the town: colour 70 walls, 71 windows (h = house) ----
610 *PALETTE 70,20,20,40: *PALETTE 71,50,50,70
620 RESTORE 8010
630 FOR h=1 TO 9
640 READ left,wide,high
650 INK 70: *BOX left,horizon,wide,high
660 INK 71: GO SUB 9400
670 NEXT h
680 PAUSE 150
700 REM ---- stage 4: dusk, only *PALETTE runs (d = step) ----
710 LET c$="Dusk: only *PALETTE runs": GO SUB 9000
720 FOR d=1 TO 6
730 LET fade=(6-d)/6
740 FOR b=0 TO 11
750 *PALETTE 32+b,(255-b*8)*fade,(70+b*15)*fade,(40+b*12)*fade+d*8
760 NEXT b
770 *PALETTE 61,255,200-d*14,60+d*20
780 NEXT d
790 *PALETTE 71,255,220,60
800 REM ---- the windows light up; the town stays ----
810 LET c$="Nothing was drawn again": GO SUB 9000: PAUSE 250
900 REM ---- stage 6: mode 5, a page of 64 columns ----
910 *MODE 5: LET sixty4=1: PAPER 1: INK 7: CLS
920 PRINT AT 0,0;PAPER 6;INK 0;b$;b$
930 PRINT AT 0,1;PAPER 6;INK 0;"VIDEO FROM BASIC: 512 x 384 dots"
940 GO SUB 9500
950 PRINT AT 23,2;"Window one: counting"
960 PRINT AT 23,33;"Window two: what is new"
970 *WINDOW #4,2,25,28,18: *WINDOW #5,33,25,28,18
980 GO SUB 9600
990 LET c$="*MODE 5: 512 x 384 dots, 64 letters a line": GO SUB 9000
1000 REM ---- stage 7: each window scrolls on its own ----
1010 PAUSE 150: LET c$="*WINDOW: each window scrolls on its own"
1020 GO SUB 9000: RESTORE 8210
1030 FOR i=1 TO 24
1040 LET w$=STR$ i+" squared is "+STR$ (i*i)
1050 PRINT #4;PAPER 7;INK 0;(w$+b$)( TO 28)
1060 READ w$: PRINT #5;PAPER 2;INK 7;(w$+b$)( TO 28)
1070 PAUSE 8: IF i=8 OR i=16 THEN RESTORE 8210
1080 NEXT i
1100 REM ---- the end: the last caption ----
1110 CLOSE #4: CLOSE #5
1120 LET c$="Type LIST: this program, 64 columns wide"
1130 GO SUB 9000
1140 GO TO 9990
8000 REM ---- the houses: left, wide, high; then the ring inks ----
8010 DATA 4,22,26, 30,18,40, 52,26,22, 82,16,48, 102,24,30
8020 DATA 130,20,36, 154,26,24, 184,18,44, 206,28,32
8030 DATA 5,7,2,6,4
8200 REM ---- what is new, for window two ----
8210 DATA "*MODE 2: 256 colours","*PALETTE: change a colour","*BOX: fill a rectangle","*WINDOW: its own text"
8220 DATA "64 columns, 48 lines","PLOT, DRAW, CIRCLE: 512 dots","Code and BASIC: as ever","Type LIST to read this"
9000 REM ---- the caption c$ on the bottom row ----
9010 IF sixty4 THEN GO TO 9050
9020 PRINT AT 21,0;INK 7;b$;AT 21,0;c$;
9030 RETURN
9050 PRINT AT 45,0;INK 7;PAPER 1;b$;b$;AT 45,0;c$;
9060 RETURN
9300 REM ---- five rings, linked ----
9310 RESTORE 8030: FOR i=0 TO 4: READ shade
9320 CIRCLE INK shade;60+i*34,100,30
9330 NEXT i
9340 RETURN
9400 REM ---- two rows of windows in house h ----
9410 FOR r=1 TO INT (high/10)
9420 *BOX left+4,horizon+r*10-4,4,4
9430 *BOX left+wide-8,horizon+r*10-4,4,4
9440 NEXT r
9450 RETURN
9500 REM ---- the graph: a frame and two sine curves ----
9510 PLOT 8,200: DRAW 495,0: DRAW 0,160: DRAW -495,0: DRAW 0,-160
9520 PRINT AT 3,2;"two curves: PLOT and DRAW"
9530 LET lastone=0: LET lasttwo=0: FOR x=8 TO 488 STEP 8
9540 LET nextone=INT (60*SIN (x/40)): LET nexttwo=INT (40*SIN (x/24))
9550 PLOT INK 6;x,280+lastone: DRAW INK 6;8,nextone-lastone
9560 PLOT INK 5;x,280+lasttwo: DRAW INK 5;8,nexttwo-lasttwo
9570 LET lastone=nextone: LET lasttwo=nexttwo
9580 NEXT x
9590 RETURN
9600 REM ---- each window gets its paper first: a clean box ----
9610 FOR r=0 TO 17
9620 PRINT #4;AT r,0;PAPER 7;INK 0;b$( TO 28);
9630 PRINT #5;AT r,0;PAPER 2;INK 7;b$( TO 28);
9640 NEXT r
9650 PLOT 14,22: DRAW 228,0: DRAW 0,148: DRAW -228,0: DRAW 0,-148
9660 PLOT 262,22: DRAW 228,0: DRAW 0,148: DRAW -228,0: DRAW 0,-148
9670 RETURN
9990 REM the end: the program runs off its last line
