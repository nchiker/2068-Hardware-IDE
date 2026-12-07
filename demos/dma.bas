10 REM Block copy: *dma copies and fills memory by itself
20 GO TO 100
30 REM the two loops sit early: BASIC finds early lines sooner
40 FOR y=first TO final STEP dy: REM roll the tall picture
50 *dma 0,y*256,256+24*d,0,45056: *flip: LET d=1-d
60 NEXT y: RETURN
70 LET f=@FRAMES: FOR i=1 TO 50: REM 50 copies, timed
80 *dma 0,45056,256+24*d,0,45056
90 NEXT i: LET f=@FRAMES-f: RETURN
100 REM ---- the roll's names first (faster), a bright screen ----
110 LET y=0: LET d=0: LET x=0: LET t$="BLOCK COPY: *DMA"
120 BORDER 0: PAPER 0: INK 7: BRIGHT 1: CLS
130 LET b$="                                "
140 FOR i=0 TO 7: READ v: POKE USR "a"+i,v: NEXT i
150 LET p$="": FOR i=1 TO 32: LET p$=p$+CHR$ 144: NEXT i
160 PRINT AT 0,0;INVERSE 1;"        BLOCK COPY: *DMA        "
170 FOR r=2 TO 8: READ v: PRINT AT r,0;INK v;p$;: NEXT r
200 REM ---- BASIC copies one row down, a byte at a time ----
210 LET c$="BASIC copies a byte at a time": GO SUB 9000
220 PRINT AT 11,1;"PEEK a byte, POKE it lower down"
230 PRINT AT 15,0;INK 6;b$;
240 FOR y=0 TO 7: REM y = one of the row's 8 lines of dots
250 LET from=16544+y*256: LET dest=18656+y*256
260 FOR x=0 TO 31: POKE dest+x,PEEK (from+x): NEXT x
270 NEXT y
280 PRINT AT 17,1;INK 6;"256 bytes. A screen has 6912."
290 PAUSE 150
300 REM ---- *dma keeps the screen, then brings it back ----
310 PRINT AT 11,0;b$;AT 11,1;"The whole screen, 6912 bytes:"
320 PRINT AT 15,0;b$;AT 17,0;b$
330 PRINT AT 13,1;INK 5;"*dma 255,16384,0,0,6912"
340 PRINT AT 14,1;"keeps it in memory bank 0."
350 PRINT AT 16,1;INK 6;"*dma 0,0,255,16384,6912"
360 PRINT AT 17,1;"brings it back, at once."
370 LET c$="*dma: the whole screen at once": GO SUB 9000
380 PAUSE 150: *dma 255,16384,0,0,6912
390 FOR k=1 TO 3: REM three times, so it can be seen
400 REM ---- CLS, then one statement puts all of it back ----
410 CLS : PRINT AT 11,3;"CLS: the screen is empty."
420 PAUSE 50: *dma 0,0,255,16384,6912
430 PAUSE 70: NEXT k
500 REM ---- mode 2: a night sky, drawn once ----
510 *MODE 2: RANDOMIZE 5
520 *PALETTE 16,6,6,28: *PALETTE 17,12,14,48
530 *PALETTE 18,20,24,72: *PALETTE 19,32,38,98
540 *PALETTE 20,55,48,118: *PALETTE 21,95,58,122
550 *PALETTE 22,160,74,112: *PALETTE 23,232,122,80
560 *PALETTE 24,14,12,30: *PALETTE 25,255,216,96
570 *PALETTE 26,10,34,72: *PALETTE 27,56,112,160
580 *PALETTE 28,250,244,208: *PALETTE 29,216,208,170
590 *PALETTE 30,150,164,224: PAPER 16: INK 7: CLS
600 REM ---- the sky: four shades, then stars and the moon ----
610 LET c$="Drawn once, kept in memory": GO SUB 9100
620 RESTORE 8100: FOR i=1 TO 3: READ y,h,v: GO SUB 9200: NEXT i
630 RESTORE 8100: FOR i=1 TO 3: READ y,h,v: GO SUB 9600: NEXT i
640 FOR i=1 TO 60: PLOT INK 30;INT (RND*256),INT (RND*176): NEXT i
650 FOR i=1 TO 25: PLOT INK 7;INT (RND*256),INT (RND*176): NEXT i
660 INK 7: FOR i=1 TO 12
670 *BOX INT (RND*250),30+INT (RND*140),2,2
680 NEXT i
690 INK 28: LET cx=190: LET cy=126: LET radius=24: GO SUB 9300
700 REM ---- craters; keep the sky: video bank 256 to bank 0 ----
710 INK 29: LET cx=182: LET cy=134: LET radius=6: GO SUB 9300
720 LET cx=200: LET cy=118: LET radius=4: GO SUB 9300
730 LET cx=196: LET cy=138: LET radius=2: GO SUB 9300
740 PAUSE 60: *dma 256,0,0,0,45056
800 REM ---- the town by the sea ----
810 PAPER 19: CLS : GO SUB 9100
820 RESTORE 8200: FOR i=1 TO 5: READ y,h,v: GO SUB 9200: NEXT i
830 RESTORE 8200: FOR i=1 TO 5: READ y,h,v: GO SUB 9600: NEXT i
840 FOR i=1 TO 14: PLOT INK 30;RND*255,150+INT (RND*25): NEXT i
850 RESTORE 8300: FOR i=1 TO 9: READ left,w,h: GO SUB 9400: NEXT i
860 LET y=0: LET h=48: LET v=26: GO SUB 9200
870 INK 27: FOR i=1 TO 50
880 *BOX INT (RND*240),INT (RND*44),4+INT (RND*10),1: NEXT i
890 INK 28: FOR k=2 TO 42 STEP 4: *BOX 184,k,8+RND*16,2: NEXT k
900 REM ---- keep the town after the sky: two screens tall ----
910 *dma 256,0,0,45056,45056: PAUSE 90
1000 REM ---- rise from the sea to the stars and back, twice ----
1010 LET t$="Each step: 45K copied, *flip"
1020 LET c$="Two screens tall: *dma, *flip": GO SUB 9100
1030 *DRAW 1: GO SUB 9100: LET d=1
1040 FOR n=1 TO 2
1050 LET first=176: LET final=0: LET dy=-2: GO SUB 40: PAUSE 60
1060 LET first=0: LET final=176: LET dy=2: GO SUB 40: PAUSE 30
1070 NEXT n
1100 REM ---- how fast? 50 copies from BASIC, timed ----
1110 GO SUB 70: LET r=INT (50*60/f)
1120 REM the copy alone: 4 ticks a byte, 28224 ticks a ms
1130 LET m=INT (45056*4/28224+.5)
1140 LET t$="Copy alone: "+STR$ m+" ms (simulator)"
1150 LET c$="*dma from BASIC: "+STR$ r+" a second"
1160 *flip: LET d=1-d: GO SUB 9100: *DRAW 1-d: GO SUB 9100: *DRAW d
1170 PAUSE 250
1200 REM ---- the end ----
1210 LET c$="Type LIST to see how"
1220 GO SUB 9100: *SHOW d: PRINT AT 21,0;PAPER 26;INK 7;c$;
1230 GO TO 9990
8000 REM ---- the diamond, and the 7 rows' inks ----
8010 DATA 24,60,126,255,255,126,60,24
8020 DATA 2,6,4,5,1,3,2
8100 REM ---- sky shades: bottom, height, colour ----
8110 DATA 0,44,19, 44,44,18, 88,44,17
8200 REM ---- dusk shades: bottom, height, colour ----
8210 DATA 118,22,20, 98,20,21, 82,16,22, 70,12,23, 48,22,23
8300 REM ---- houses: left, width, height ----
8310 DATA 4,22,34, 28,18,58, 48,26,42, 76,16,70, 94,30,30
8320 DATA 126,20,52, 148,14,80, 164,28,36, 214,26,46
9000 REM ---- the caption c$ on row 21 ----
9010 PRINT AT 21,0;b$;AT 21,0;c$;
9020 RETURN
9100 REM ---- title and caption on the two lower lines ----
9110 PRINT #1;AT 0,0;b$( TO 31);AT 0,0;t$;
9120 PRINT #1;AT 1,0;b$( TO 31);AT 1,0;c$;
9130 RETURN
9200 REM ---- a band across: bottom y, height h, colour v ----
9210 INK v: *BOX 0,y,128,h: *BOX 128,y,128,h
9220 RETURN
9300 REM ---- a disc from stacked boxes: centre cx,cy ----
9310 FOR y=-radius TO radius
9320 LET h=INT (SQR (radius*radius-y*y))
9330 *BOX cx-h,cy+y,h*2+1,1
9340 NEXT y: RETURN
9400 REM ---- a house: at left, w wide, h high, lit windows ----
9410 INK 24: *BOX left,48,w,h
9420 FOR y=53 TO 40+h STEP 9: FOR x=left+3 TO left+w-6 STEP 7
9430 IF RND<.55 THEN INK 25: *BOX x,y,3,4
9440 NEXT x: NEXT y
9450 RETURN
9600 REM ---- thin lines soften the step above a band ----
9610 INK v: FOR k=1 TO 7 STEP 3
9620 *BOX 0,y+h+k,128,1: *BOX 128,y+h+k,128,1
9630 NEXT k: RETURN
9990 REM the end: the program runs off its last line
