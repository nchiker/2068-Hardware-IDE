100 REM ---- names: those used every pass come first (faster) ----
110 CLEAR 59999: *MODE 2: BORDER 0: PAPER 0: INK 7: CLS
120 LET k$="": LET planey=100: LET c=0
130 LET starx=256: LET stary=100: LET touched=0: LET score=0
140 LET turn=0: LET steps=0: DIM h(16): LET u=0: LET w=0
150 LET b$="                                "
200 REM ---- colours: *PALETTE colour,red,green,blue ----
210 *PALETTE 17,40,60,130: *PALETTE 18,70,90,140
220 *PALETTE 19,40,130,60: *PALETTE 20,250,240,200
230 *PALETTE 21,120,110,90: *PALETTE 22,150,80,40
240 *PALETTE 23,255,230,60: *PALETTE 24,230,230,240
250 *PALETTE 25,80,200,240: *PALETTE 26,30,100,40
300 REM ---- a title card on picture 0, shown while we draw ----
310 PAPER 17: INK 6: CLS
320 PRINT AT 8,13;INK 7;"MOTION"
330 PRINT AT 10,3;"a game drawn out of sight"
340 LET ax=120: LET ay=130: GO SUB 9160
350 INK 24: *BOX 60,58,136,12: INK 0: *BOX 62,60,132,8
360 LET c$="MOTION": LET d$="Drawing the world out of sight"
370 GO SUB 9000
400 REM ---- two sprites: drawn on picture 1, taken by *SHAPE ----
410 *DRAW 1: PAPER 0: CLS
420 LET ax=20: LET ay=20: GO SUB 9160
430 *SHAPE 0,20,20
440 INK 23: *BOX 59,20,2,14: *BOX 53,26,14,2: *BOX 56,23,8,8
450 *SHAPE 1,52,20: GO SUB 7200
460 PAPER 17: CLS
500 REM ---- the world, drawn on picture 1 ----
510 GO SUB 9100: LET centrex=200: LET centrey=140
520 LET radius=9: INK 20: GO SUB 9700
530 INK 21: CIRCLE 200,140,13: GO SUB 9100
540 GO SUB 9800: GO SUB 9100
550 RESTORE 8010: LET shade=18: GO SUB 9300
560 LET shade=19: GO SUB 9300: GO SUB 9100
570 LET turn=0: LET bladeink=22: GO SUB 9600
580 GO SUB 9400: GO SUB 9100: GO SUB 9500
600 REM ---- picture 1 is finished ----
610 *DRAW 0: INK 23: *BOX 62,60,130,8: *DRAW 1
620 LET c$="MOTION": LET d$="*SHOW: all of it at once"
630 GO SUB 9000
640 *SHOW 1: PAUSE 150
700 REM ---- copy it to picture 0 and change the copy ----
710 *DRAW 0: *COPY 0,0,128,176,0,0,1: *COPY 128,0,128,176,128,0,1
720 LET bladeink=17: LET turn=0: GO SUB 9600
730 GO SUB 9400
740 LET bladeink=22: LET turn=1: GO SUB 9600
750 GO SUB 9850
760 LET c$="MOTION": LET d$="Two pictures: sails, stars"
770 GO SUB 9000: *SHOW 0: PAUSE 100
780 LET c$="@touch(0): what met the plane?"
790 LET d$="1 star: score. 2 scenery: crash": GO SUB 9950
800 REM ---- the game starts: the text on both pictures ----
810 LET planey=100: LET score=0: LET starx=256
820 LET stary=100
830 GO SUB 9900
840 LET c$="Q up  A down       Score 0"
850 LET d$="Miss the hills. Catch stars."
860 GO SUB 9000: *DRAW 1: GO SUB 9000: *DRAW 0
870 *SPRITE 0,60,planey,0: *SPRITE 1,starx,stary,1
880 *TOUCH 60000,17: PAUSE 10: LET touched=@TOUCH(0): PAUSE 5
1000 REM ---- every pass: c is the camera, 3 dots a pass ----
1010 FOR c=0 TO 32000 STEP 3: LET k$=INKEY$
1020 LET planey=planey+4*(k$="q")-4*(k$="a")
1030 *SPRITE 0,60,planey: *CAMERA c,0
1040 LET starx=starx-5: IF starx<-16 THEN GO SUB 9040
1050 *SPRITE 1,starx,stary: *FLIP
1060 LET touched=@TOUCH(0): IF touched THEN GO SUB 9200
1070 NEXT c
1200 REM ---- the plane hit the scenery: the sky flashes ----
1210 *PALETTE 17,200,30,30: PAUSE 10: GO SUB 9900
1220 LET c$="Crash! Score "+STR$ score
1230 LET d$="Q: again. Other key: end."
1240 GO SUB 9000: *DRAW 1: GO SUB 9000: *DRAW 0
1250 PAUSE 20: LET k$=INKEY$
1260 IF k$="" THEN GO TO 1250
1270 IF k$="q" THEN GO TO 800
1300 REM ---- the end ----
1310 *HIDE 0: *HIDE 1: *CAMERA 0,0
1320 LET score=0: GO SUB 9900
1330 LET c$="MOTION": LET d$="Run it again any time."
1340 GO SUB 9000: *DRAW 1: GO SUB 9000: *DRAW 0
1350 GO TO 9990
7000 REM ---- 64 balls, one statement: *SPRITES s() ----
7010 *DRAW 1: LET c$="64 balls: a row each in s(64,4)"
7020 LET d$="x, y, and a step: dx, dy"
7030 GO SUB 9000: DIM s(64,4): LET i=0
7040 FOR u=1 TO 8: FOR w=1 TO 8: LET i=i+1
7050 LET s(i,3)=u: LET s(i,4)=w
7060 *SPRITE i-1,0,0,2+i-4*INT (i/4)
7070 IF i=INT (i/4)*4 THEN *SPRITES s()
7080 IF INKEY$<>"" THEN GO TO 7150
7090 NEXT w: NEXT u: LET c$="One statement: *SPRITES s()"
7100 REM ---- the loop: one statement a pass ----
7110 LET d$="bounces all 64. Key: the game": GO SUB 9000
7120 FOR p=1 TO 28: *SPRITES s()
7130 IF INKEY$<>"" THEN LET p=28
7140 NEXT p
7150 FOR i=0 TO 63: *HIDE i: NEXT i
7160 IF INKEY$<>"" THEN GO TO 7160
7170 *DRAW 0: RETURN
7200 REM ---- four ball shapes, 2 to 5 ----
7210 *PALETTE 27,255,110,150: RESTORE 8510: FOR i=0 TO 3
7220 READ shade: INK shade: LET ax=80+i*20: LET ay=20
7230 *BOX ax+5,ay+1,6,14: *BOX ax+3,ay+2,10,12
7240 *BOX ax+2,ay+3,12,10: *BOX ax+1,ay+5,14,6
7250 INK 7: *BOX ax+4,ay+9,3,3
7260 *SHAPE 2+i,ax,ay: NEXT i: RETURN
8000 REM ---- hill heights: far, then near; 16 points ----
8010 DATA 28,34,42,46,40,32,26,24,30,40,46,42,34,28,24,26
8020 DATA 8,14,22,26,20,14,8,6,10,18,26,22,14,8,6,8
8100 REM ---- stars: x, y ----
8110 DATA 14,150,40,166,76,132,112,158,140,128
8120 DATA 170,166,236,150,250,170,98,172,60,124
8300 REM ---- trees: x ----
8310 DATA 40,100,220
8400 REM ---- the names the title card says ----
8410 DATA "the moon","the stars","the hills","the windmill","the trees"
8500 REM ---- the balls' colours ----
8510 DATA 23,25,27,24
9000 REM ---- the lower screen, 2 lines: c$ and d$ ----
9010 PRINT #1;AT 0,0;b$;AT 0,0;c$;
9020 PRINT #1;AT 1,0;b$;AT 1,0;d$;
9030 RETURN
9040 REM a new star, off the right edge
9050 LET starx=256+INT (RND*100): LET stary=86+INT (RND*40)
9060 RETURN
9100 REM ---- progress on the title card (picture 0), then back ----
9110 *DRAW 0: LET steps=steps+1
9120 RESTORE 8410: FOR i=1 TO steps: READ w$: NEXT i
9130 PRINT #1;AT 1,0;b$;AT 1,0;"Drawing: ";w$;
9140 INK 23: *BOX 62,60,steps*20,8
9150 *DRAW 1: RETURN
9160 REM the plane, from the corner ax,ay
9170 INK 24: *BOX ax,ay+6,14,6: *BOX ax+5,ay+2,6,4: *BOX ax,ay+12,4,4
9180 INK 25: *BOX ax+8,ay+12,5,3
9190 RETURN
9200 REM ---- touched: the picture ends the loop, a star scores ----
9210 IF touched>1 THEN LET c=32000: RETURN
9220 LET score=score+1: GO SUB 9040
9230 *SPRITE 1,starx,stary: LET touched=@TOUCH(0)
9240 IF INT (score/5)*5=score THEN GO SUB 9900
9250 LET c$="Q up  A down       Score "+STR$ score
9260 LET d$="Miss the hills. Catch stars."
9270 GO SUB 9000: *FLIP: GO SUB 9000: RETURN
9300 REM ---- a layer of hills: 16 heights, columns 4 wide ----
9310 FOR i=1 TO 16: READ h(i): NEXT i
9320 FOR x=0 TO 252 STEP 4
9330 LET slot=INT (x/16)+1: LET next=slot+1
9340 IF next>16 THEN LET next=1
9350 LET high=h(slot)+(h(next)-h(slot))*(x-(slot-1)*16)/16
9360 INK shade: *BOX x,0,4,INT high
9370 NEXT x
9380 RETURN
9400 REM ---- the windmill tower ----
9410 INK 22: *BOX 148,10,8,60
9420 INK 21: *BOX 146,66,12,6
9430 RETURN
9500 REM ---- three trees ----
9510 RESTORE 8310: FOR t=1 TO 3
9520 READ treex
9530 INK 21: *BOX treex,0,3,34
9540 INK 26: LET centrex=treex+1: LET centrey=42: LET radius=9
9550 GO SUB 9700
9560 NEXT t
9570 RETURN
9600 REM ---- the mill sails: 0 is a plus, 1 is a cross ----
9610 INK bladeink
9620 IF turn=0 THEN PLOT 138,70: DRAW 28,0: PLOT 152,56: DRAW 0,28
9630 IF turn=1 THEN PLOT 142,60: DRAW 20,20: PLOT 142,80: DRAW 20,-20
9640 RETURN
9700 REM ---- a disc from stacked boxes: centre, radius ----
9710 FOR r=-radius TO radius
9720 LET half=INT (SQR (radius*radius-r*r))
9730 *BOX centrex-half,centrey+r,half*2+1,1
9740 NEXT r
9750 RETURN
9800 REM ---- the stars: two dots each ----
9810 RESTORE 8110: FOR i=1 TO 10: READ sx,sy
9820 PLOT INK 7;sx,sy: PLOT INK 7;sx+1,sy
9830 NEXT i
9840 RETURN
9850 REM on picture 0 each star moves one dot up
9860 RESTORE 8110: FOR i=1 TO 10: READ sx,sy
9870 PLOT INK 17;sx,sy: PLOT INK 17;sx+1,sy
9880 PLOT INK 7;sx,sy+1: PLOT INK 7;sx+1,sy+1
9890 NEXT i: RETURN
9900 REM ---- the sky gets darker every 5 points ----
9910 LET dark=INT (score/5)
9920 IF dark>9 THEN LET dark=9
9930 *PALETTE 17,40-dark*4,60-dark*5,130-dark*10
9940 RETURN
9950 REM show the card, hold it, back to picture 1
9960 GO SUB 9000: PAUSE 200: *SHOW 1: GO SUB 7000: RETURN
9990 REM the end: the program runs off its last line
