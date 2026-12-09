10 REM Showcase. SPACE: next scene. BREAK: stop
20 GO TO 100
30 LET f=@frames: FOR i=1 TO 6: LET e=PEEK (63494+i)*7
40 IF e>v(i) THEN INK k(i): *BOX x(i),30+v(i),40,e-v(i)
50 IF e<v(i) THEN INK 90: *BOX x(i),30+e,40,v(i)-e
60 LET v(i)=e: NEXT i: IF NOT PEEK 63491 THEN GO SUB 9200
70 IF m<7 THEN IF f>t+m*50 THEN GO SUB 5800
80 IF INKEY$="" AND ABS (@frames-t)<720 THEN GO TO 30
90 GO SUB 9400: GO TO 1000
100 REM ---- SHOWCASE. Busy loops low down: BASIC finds them ----
110 CLEAR 63487: BORDER 0: PAPER 0: INK 0: CLS
120 IF PEEK 63501=83 AND PEEK 63488=195 THEN GO TO 140
130 CLEAR 53247: LOAD ""CODE : *DMA 255,53248,0,0,8480: CLEAR 63487
140 REM names used every pass come first: BASIC finds them sooner
150 LET n=0: LET f=0: LET e=0: LET t=0: LET k=0: LET q=0: LET p=0
160 LET x=60: LET y=90: LET c=0: LET o=0: LET m=0: LET g=0: LET h=0
170 LET done=0: LET tree=0: LET wide=8: LET tall=176: LET want=0
180 DIM b$(31): DIM e$(63): LET wave=0: LET glint=0
200 REM ---- the music: a player run by the frame interrupt ----
210 *TAPE: *SPEED @MAX: RANDOMIZE USR 63488
230 DIM c(32,3): RESTORE 8100: FOR i=1 TO 32
240 READ c(i,1),c(i,2),c(i,3): NEXT i
250 GO TO 1000
300 REM ---- the title: one new colour a pass, and a glint ----
310 LET f=@frames-t: GO SUB 340: IF NOT PEEK 63491 THEN GO SUB 9200
320 IF INKEY$="" AND ABS f<480 THEN PAUSE 2-(@frames-t>f): GO TO 310
330 GO TO 2000
340 LET wave=wave+1: IF wave>32 THEN LET wave=1
350 *PALETTE 31+wave-16*(wave>16),c(wave,1),c(wave,2),c(wave,3)
360 LET glint=glint+1: IF glint>11 THEN LET glint=0
370 IF glint<7 THEN *PALETTE 48+glint,255,255,255
380 LET w=glint: IF w=0 OR w>7 THEN RETURN
390 *PALETTE 47+w,255,267-w*22,204-w*24: RETURN
400 REM ---- the swarm: one *SPRITES a pass, a look every 8th ----
410 *SPRITES s(): LET p=p+1: IF g=4 THEN PAUSE 1
420 IF p<8 THEN IF INKEY$="" THEN GO TO 410
430 LET e=@frames-t: GO SUB 6300
440 IF g=0 AND e>150 THEN LET want=16: LET g=1: GO SUB 6000
450 IF g=1 AND e>300 THEN LET want=32: LET g=2: GO SUB 6000
460 IF g=2 AND e>450 THEN LET want=64: LET g=3: GO SUB 6000
470 IF g=3 AND e>720 THEN *SPEED @MAX: LET g=4: LET m=@frames
480 IF INKEY$="" AND ABS e<1080 THEN GO TO 410
490 GO TO 3000
500 REM ---- the flight: camera, ship, pines, then *FLIP ----
510 FOR j=0 TO 30000: LET c=c+4: IF c>255 THEN LET c=c-256
520 *CAMERA c,0: LET k=IN 47: IF k THEN GO SUB 630
530 LET y=y+a: IF y>126 OR y<78 THEN GO SUB 680
540 *SPRITE 0,x,y: *SPRITE 1,x+16,y: LET w=13-w
550 *SPRITE 2,x-12,y,w: LET tree=tree-8
560 IF tree<-16 THEN LET tree=tree+128
570 *SPRITE 3,tree+128,0: *SPRITE 4,tree,4
580 LET m=m-1: IF NOT m THEN GO SUB 710
590 *FLIP: IF INKEY$="" THEN NEXT j
600 REM ---- out of the flight; then the arrows, which fly it ----
610 *DRAW 0: *SHOW 0: GO TO 4000
630 IF @key(0) AND x>16 THEN LET x=x-8
640 IF @key(1) AND x<200 THEN LET x=x+8
650 IF @key(2) AND y<146 THEN LET y=y+6
660 IF @key(3) AND y>40 THEN LET y=y-6
670 LET a=0: RETURN
680 IF a THEN LET a=2*SGN (102-y)
690 RETURN
700 REM ---- every 8th pass: the moon, the stars, the time ----
710 LET m=8: LET o=o-1: LET n=n+9: IF n>127 THEN LET n=n-128
720 *SPRITE 6,o,140: *SPRITE 7,o+16,140
730 *SPRITE 8,o,124: *SPRITE 9,o+16,124
740 *PALETTE 29,120+n,130,200: *PALETTE 30,250-n,240,200
750 IF NOT a THEN LET a=2*SGN (102.5-y)
760 IF ABS (@frames-t)>1200 THEN LET j=30000
770 IF NOT PEEK 63491 THEN GO SUB 9200
780 RETURN
800 REM ---- fireworks: p and q count each burst's 40 passes ----
810 LET f=@frames: LET p=p+1: IF p=40 THEN LET p=0
820 LET q=q+1: IF q=40 THEN LET q=0
830 IF p=0 THEN LET m=m+1-3*(m=2): *SPRITES z(),0
840 IF q=0 THEN LET o=o+1-3*(o=2): *SPRITES z(),15
850 IF p<8 THEN *SPRITE 30,r(m+1,1),r(m+1,2)*p/8,15
860 IF q>=0 AND q<8 THEN *SPRITE 31,r(o+1,1),r(o+1,2)*q/8,15
870 IF p=8 THEN *HIDE 30: GO SUB 4800
880 IF q=8 THEN *HIDE 31: GO SUB 4800
890 IF p=10 OR q=10 THEN *PALETTE 84,6,6,26
900 REM ---- a new table of places and speeds every 4th pass ----
910 IF p<8 THEN GO TO 940
920 LET k=p/4-2: IF k=INT k THEN *FETCH 0,(m*8+k)*300,a()
930 *SPRITES a(),0: IF k=INT k THEN *PALETTE 81,255,250-k*26,90
940 IF q<8 THEN GO TO 970
950 LET k=q/4-2: IF k=INT k THEN *FETCH 0,(o*8+k)*300,d()
960 *SPRITES d(),15: IF k=INT k THEN *PALETTE 82,99+k*9,255-k*26,255
970 PAUSE 2-(@frames>f): IF NOT PEEK 63491 THEN GO SUB 9200
980 IF INKEY$="" AND ABS (@frames-t)<720 THEN GO TO 810
990 GO TO 5000
1000 REM ---- 1: the title, over 16 colours that flow ----
1010 *MODE 2: PAPER 0: INK 7: CLS: GO SUB 9200
1020 LET wide=8: LET tall=176: FOR i=0 TO 15
1030 *PALETTE 32+i,c(i+1,1),c(i+1,2),c(i+1,3): NEXT i
1040 FOR i=0 TO 43: INK 32+i-16*INT (i/16)
1050 *BOX 0,i*4,128,4: *BOX 128,i*4,128,4: NEXT i
1060 RESTORE 8300: FOR i=1 TO 55: READ n,f,e,t: *PALETTE n,f,e,t
1070 NEXT i: INK 88: *BOX 12,74,232,76: *BOX 16,6,224,58
1080 INK 86: *BOX 12,150,232,2: *BOX 12,72,232,2
1090 LET c$="256 colours, moved by *PALETTE": LET d$="": GO SUB 9000
1100 REM ---- the big 2068, a stripe at a time, with a shadow ----
1110 LET wave=0: LET glint=0: LET t=@frames: RESTORE 8200
1120 FOR i=1 TO 39: READ x,y,w: LET x=20+x*8: LET h=136-y*9
1130 INK 0: *BOX x+3,h-3,w*8,8: INK 48+y: *BOX x,h,w*8,8
1140 IF i=INT (i/3)*3 THEN GO SUB 340
1150 NEXT i
1160 PRINT AT 15,9; INK 31; PAPER 88;"HARDWARE  LAB"
1170 PRINT AT 17,4; INK 86; PAPER 88;"a TS2068 with new chips,"
1180 PRINT AT 19,4; INK 78; PAPER 88;"every scene of it BASIC"
1190 LET d$="SPACE: next scene": GO SUB 9000
1200 REM ---- while the title shows, the shapes are drawn ----
1210 IF NOT done THEN GO SUB 7000: LET done=1
1220 GO TO 310
2000 REM ---- 2: a swarm of 64 balls, one statement ----
2010 GO SUB 9400: *MODE 6: PAPER 90: INK 31: CLS: GO SUB 9200
2020 LET wide=16: LET tall=368: PRINT AT 8,26;"2: THE SWARM"
2030 PRINT AT 11,14; INK 86;"balls, all moved by one statement"
2040 REM the four big numbers, copied in as balls join
2050 RESTORE 8500: FOR i=1 TO 35: READ x,y,w,h: INK 89
2060 *BOX x,y,w,h: NEXT i
2070 *DRAW 1: PAPER 90: CLS
2080 INK 89: FOR i=0 TO 6: *BOX 0,i*i*2+i*4,512,1: NEXT i
2090 FOR i=-4 TO 4: PLOT 256+i*20,96: DRAW i*43,-96: NEXT i
2100 REM ---- shown, then balls join: 8, 16, 32, 64 at 1x ----
2110 DIM s(64,4): *FETCH 0,7200,s()
2120 LET c$="*SPRITES s(): one statement moves every ball"
2130 LET d$="": GO SUB 9050: *SHOW 1: *SPEED 1
2140 LET n=0: LET g=0: LET want=8: LET t=@frames: GO SUB 6000
2150 GO TO 410
3000 REM ---- 3: night flight: the picture scrolls, sprites ride ----
3010 GO SUB 9400: *SPEED @MAX: *MODE 2: PAPER 0: INK 31: CLS
3020 GO SUB 9200: LET wide=8: LET tall=176: PRINT AT 8,10;"3: FLIGHT"
3030 PRINT AT 11,3; INK 86;"a world 256 wide, going round"
3040 INK 89: *BOX 64,60,128,6: LET c$="": LET d$="Painting the sky"
3050 GO SUB 9000: *DRAW 1: PAPER 0: CLS
3060 RESTORE 8400: FOR i=16 TO 23: READ y,h: INK i
3070 *BOX 0,y,128,h: *BOX 128,y,128,h: NEXT i
3080 RESTORE 8650: FOR i=1 TO 36: READ x,y
3090 PLOT INK 29+i-3*INT (i/3);x,y: NEXT i
3100 REM ---- two ranges of hills that join at the wrap ----
3110 LET d$="Far mountains": LET g=32: GO SUB 9500
3120 DIM h(17): RESTORE 8610: FOR i=1 TO 16: READ h(i): NEXT i
3130 LET h(17)=h(1): FOR i=0 TO 63: LET x=INT (i/4)+1
3140 LET y=h(x)+(h(x+1)-h(x))*(i/4-x+1): INK 24: *BOX i*4,0,4,y
3150 NEXT i
3160 LET d$="Near hills": LET g=64: GO SUB 9500
3170 RESTORE 8620: FOR i=1 TO 16: READ h(i): NEXT i: LET h(17)=h(1)
3180 FOR i=0 TO 63: LET x=INT (i/4)+1
3190 LET y=INT (h(x)+(h(x+1)-h(x))*(i/4-x+1))
3200 REM ---- grass along the top of each ----
3210 INK 25: *BOX i*4,0,4,y: INK 26: *BOX i*4,y,4,2: NEXT i
3220 LET d$="A second copy, to flip to": LET g=96: GO SUB 9500
3230 *DRAW 0: *COPY 0,0,128,176,0,0,1: *COPY 128,0,128,176,128,0,1
3240 LET c$="*CAMERA scrolls the whole world"
3250 LET d$="Arrows fly it. *FLIP: no tear": GO SUB 9000
3260 *DRAW 1: GO SUB 9000
3300 REM ---- moon, ship, flame and near pines are sprites ----
3310 FOR i=0 TO 1: *SPRITE i,-32,0,4+i: NEXT i: *SPRITE 2,-32,0,6
3320 FOR i=3 TO 4: *SPRITE i,-32,0,12: NEXT i
3330 FOR i=0 TO 3: *SPRITE 6+i,-32,0,8+i: NEXT i
3340 LET x=56: LET y=96: LET c=0: LET o=200: LET tree=0: LET n=0
3350 LET w=6: LET a=2: LET m=1: OUT 39,32: *FLIP: LET t=@frames
3360 GO TO 510
4000 REM ---- 4: fireworks over a town ----
4010 GO SUB 9400: *CAMERA 0,0: *MODE 2: PAPER 0: INK 31: CLS
4020 GO SUB 9200: PRINT AT 8,10;"4: FIREWORKS"
4030 PRINT AT 11,2; INK 86;"sparks played out of added RAM"
4040 INK 89: *BOX 64,60,128,6: LET c$="": LET d$="Building the town"
4050 GO SUB 9000: *DRAW 1: PAPER 84: CLS
4060 FOR i=1 TO 24: PLOT INK 29+i-3*INT (i/3);RND*255,70+RND*104
4070 NEXT i: LET g=32: GO SUB 9500
4080 RESTORE 8700: FOR i=1 TO 13: READ x,h,y: INK 85: *BOX x,0,h,y
4090 INK 86: FOR j=6 TO y-8 STEP 10
4100 REM ---- two lit windows a floor ----
4110 *BOX x+3,j,3,4: IF h>14 THEN *BOX x+h-6,j,3,4
4120 NEXT j: IF i=INT (i/4)*4 THEN LET g=g+32: GO SUB 9500
4130 NEXT i
4140 LET c$="Sparks fly from *FETCH tables"
4160 LET d$="The bang is the same player": GO SUB 9000
4200 REM ---- two bursts at a time, half a turn apart ----
4210 DIM a(15,4): DIM d(15,4): DIM z(15,2)
4220 FOR i=1 TO 15: LET z(i,2)=-32: NEXT i
4230 FOR i=0 TO 14: *SPRITE i,0,-32,13: *SPRITE 15+i,0,-32,14: NEXT i
4240 *SHOW 1: LET p=-1: LET q=-21: LET m=0: LET o=0: LET h=1
4250 LET t=@frames: RESTORE 8800: DIM r(3,2): FOR i=1 TO 3
4260 READ r(i,1),r(i,2): NEXT i
4270 GO TO 810
4800 REM ---- bang: noise from the player, the sky flashes ----
4810 POKE 63494,1: *PALETTE 84,60,44,90: RETURN
5000 REM ---- 5: what you saw, with the six voices as bars ----
5010 GO SUB 9400: *MODE 6: PAPER 90: INK 31: CLS: GO SUB 9200
5020 PRINT AT 2,20; INK 70;"WHAT YOU HAVE JUST SEEN"
5030 LET wide=16: LET tall=368: INK 89: *BOX 144,336,224,2
5040 RESTORE 8900: LET m=0: LET t=@frames: LET n=0
5050 DIM v(6): DIM l$(6,8): DIM k(6): DIM x(6)
5060 FOR i=1 TO 6: READ l$(i),k(i): LET x(i)=i*72-20: NEXT i
5070 FOR i=1 TO 6: PRINT AT 43,i*9-3; INK 86;l$(i)
5080 INK k(i): *BOX x(i),28,40,2: NEXT i
5090 PRINT AT 27,18; INK 23;"the six voices, as they play"
5100 REM ---- the last words, then the bars ----
5110 LET c$="The scenes: BASIC. The music: an interrupt player"
5120 LET d$="SPACE: again. BREAK, then LIST": GO SUB 9050
5130 GO TO 30
5800 REM ---- one line of the list ----
5810 READ a$,c$: PRINT AT 6+m*3,5; INK 31;a$;AT 6+m*3,44; INK 86;c$
5820 LET m=m+1: RETURN
6000 REM ---- balls up to want, and the big number ----
6010 *COPY 40+120*g,190,80,72,216,232,0
6020 FOR i=n+1 TO want: *SPRITE i-1,s(i,1),s(i,2),i-4*INT (i/4)
6030 IF i=INT (i/4)*4 THEN *SPRITES s()
6040 NEXT i: LET n=want: PRINT AT 18,29; INK 86;"BALLS"
6050 LET p=0: LET m=@frames: RETURN
6300 REM ---- moves a second, by @frames ----
6310 LET r=@frames-m: LET m=@frames: IF r<1 THEN RETURN
6320 PRINT #1;AT 1,0; INK 86;"Processor at ";@speed;"x: ";
6330 PRINT #1; INK 31;INT (p*60/r+.5);" moves a second  ";
6340 LET p=0: IF NOT PEEK 63491 THEN GO SUB 9200
6350 RETURN
7000 REM ---- sprite shapes, drawn on picture 1, out of sight ----
7010 *DRAW 1: PAPER 0: CLS
7020 FOR i=0 TO 3: LET x=i*20: LET g=56+i*4: GO SUB 7100
7030 *SHAPE i,x,0: GO SUB 340: NEXT i
7040 RESTORE 8960: FOR i=1 TO 34: READ x,y,w,h,g: INK g
7050 *BOX x,y,w,h: IF i=INT (i/4)*4 THEN GO SUB 340
7060 NEXT i: *SHAPE 4,0,40: *SHAPE 5,16,40
7070 *SHAPE 6,40,40: *SHAPE 7,60,40: *SHAPE 12,80,40
7080 *SHAPE 13,100,40: *SHAPE 14,120,40: *SHAPE 15,140,40
7090 GO SUB 7200: *DRAW 0: RETURN
7100 REM ---- a shaded ball: three discs and a glint ----
7110 INK g: *BOX x+5,0,6,16: *BOX x+3,1,10,14: *BOX x+1,3,14,10
7120 *BOX x,5,16,6
7130 INK g+1: *BOX x+5,3,4,12: *BOX x+3,4,8,10: *BOX x+2,5,10,8
7140 *BOX x+1,7,12,4
7150 INK g+2: *BOX x+4,7,4,7: *BOX x+3,8,6,5: *BOX x+2,9,8,3
7160 INK g+3: *BOX x+4,10,3,2: RETURN
7200 REM ---- the moon, 32 x 32: four shapes ----
7210 RESTORE 8630: FOR i=0 TO 15: READ w
7220 INK 73: *BOX 16-w,96+i,w*2,1: *BOX 16-w,95-i,w*2,1
7230 IF i=INT (i/4)*4 THEN GO SUB 340
7240 NEXT i: INK 74: *BOX 6,92,14,16: *BOX 4,95,18,10
7250 *BOX 9,89,9,22: INK 72: *BOX 9,99,5,4: *BOX 18,88,6,5
7260 *BOX 8,87,3,3: *BOX 19,103,4,3: *BOX 24,95,3,4
7270 *SHAPE 8,0,96: *SHAPE 9,16,96: *SHAPE 10,0,80: *SHAPE 11,16,80
7280 DIM u(64,2): FOR i=1 TO 64: LET u(i,2)=-32: NEXT i
7290 RETURN
8000 REM ---- data ----
8100 REM ---- the 32 colours that flow ----
8110 DATA 20,10,60,30,12,80,44,14,100,62,16,118,84,18,132,110,22,140
8120 DATA 138,26,142,166,32,136,192,40,124,214,52,108,232,68,90,244,88,72
8130 DATA 252,110,56,255,134,44,255,158,40,255,180,48,252,168,60,240,140,72
8140 DATA 222,112,88,200,88,106,174,70,124,146,56,142,118,48,158,90,46,170
8150 DATA 64,50,176,44,56,176,28,60,168,18,56,150,14,48,128,14,38,106
8160 DATA 16,28,88,18,18,72
8200 REM ---- 2068 in stripes: column, row, length ----
8210 DATA 0,0,5, 8,0,4, 15,0,4, 22,0,4, 4,1,2, 7,1,2
8220 DATA 11,1,2, 14,1,2, 21,1,2, 25,1,2, 4,2,2, 7,2,2
8230 DATA 11,2,2, 14,2,2, 21,2,2, 25,2,2, 1,3,4, 7,3,2
8240 DATA 11,3,2, 14,3,5, 22,3,4, 0,4,2, 7,4,2, 11,4,2
8250 DATA 14,4,2, 18,4,2, 21,4,2, 25,4,2, 0,5,2, 7,5,2
8260 DATA 11,5,2, 14,5,2, 18,5,2, 21,5,2, 25,5,2, 0,6,6
8270 DATA 8,6,4, 15,6,4, 22,6,4
8300 REM ---- colours: number, red, green, blue ----
8310 DATA 16,6,6,28,17,12,10,44,18,22,14,60,19,38,20,76,20,62,26,88,21,98,34,92,22,146,50,90,23,206,88,78,24,48,30,78,25,14,42,62
8320 DATA 26,60,150,110,29,150,150,220,30,220,220,200,31,250,250,255,48,255,245,180,49,255,223,156,50,255,201,132,51,255,179,108
8330 DATA 52,255,157,84,53,255,135,60,54,255,113,36,56,90,10,34,57,196,30,56,58,255,96,96,59,255,230,230
8340 DATA 60,8,66,34,61,28,156,66,62,112,232,112,63,230,255,230,64,14,28,106,65,38,92,218,66,104,184,255,67,230,242,255
8350 DATA 68,112,58,0,69,212,138,10,70,255,212,52,71,255,250,205,85,22,18,46,86,255,196,90,87,255,240,200
8360 DATA 27,34,104,74,72,150,148,165,73,196,196,206,74,236,236,226
8370 DATA 88,8,5,20,89,92,56,156,90,10,8,30,76,90,100,130,77,214,222,236,78,60,230,255,79,255,120,20
8380 DATA 80,255,230,80,81,255,224,90,82,140,255,255,84,6,6,26
8400 REM ---- the sky: bottom and height of colours 16 to 23 ----
8410 DATA 150,26,128,22,108,20,90,18,74,16,62,12,50,12,0,50
8500 REM ---- 8, 16, 32, 64 as boxes ----
8510 DATA 64,246,32,8, 88,218,8,36, 88,190,8,36, 64,190,32,8
8520 DATA 64,190,8,36, 64,218,8,36, 64,218,32,8, 188,218,8,36
8530 DATA 188,190,8,36, 204,246,32,8, 204,218,8,36, 204,218,32,8
8540 DATA 204,190,8,36, 228,190,8,36, 204,190,32,8, 284,246,32,8
8550 DATA 308,218,8,36, 284,218,32,8, 308,190,8,36, 284,190,32,8
8560 DATA 324,246,32,8, 348,218,8,36, 324,218,32,8, 324,190,8,36
8570 DATA 324,190,32,8, 404,246,32,8, 404,218,8,36, 404,218,32,8
8580 DATA 404,190,8,36, 428,190,8,36, 404,190,32,8, 444,218,8,36
8590 DATA 444,218,32,8, 468,218,8,36, 468,190,8,36
8600 REM ---- hill heights, 16 points round: far, near ----
8610 DATA 52,64,80,66,52,58,74,92,72,56,48,60,78,64,52,46
8620 DATA 20,26,34,30,22,16,20,30,40,32,24,18,24,36,28,22
8630 DATA 16,16,16,15,15,15,14,14,13,12,11,10,9,7,5,3
8650 DATA 8,168,31,150,52,172,70,140,95,162,118,152,140,170,163,134
8660 DATA 180,158,204,168,226,146,246,164,20,128,60,118,88,126,130,120
8670 DATA 154,106,196,122,236,114,44,98,112,100,214,96,76,170,170,174
8680 DATA 4,108,100,138,148,148,188,138,250,130,34,166,124,174,218,128
8690 DATA 58,152,160,170,240,174,12,146
8700 REM ---- the town: x, width, height ----
8710 DATA 0,22,34,22,16,52,38,24,28,62,14,44,76,26,22,102,18,60
8720 DATA 120,22,36,142,14,50,156,28,26,184,16,46,200,20,32
8730 DATA 220,14,56,234,22,30
8800 REM ---- three bursts: x, y ----
8810 DATA 58,104,176,112,116,96
8900 REM ---- the six voices, then what was seen ----
8910 DATA "tune",58,"harmony",62,"drums",31,"bass",66,"chord",70,"chord",51
8920 DATA "256 colours that move","*PALETTE","64 balls from one statement","*SPRITES s()"
8930 DATA "A world that scrolls","*CAMERA","Frames with no tear","*FLIP","Keys a 2068 never had","@key(n)"
8940 DATA "Fireworks out of added memory","*FETCH","Six voices on two chips","interrupt music"
8950 REM ship, flames, pine, sparks, rocket: x,y,w,h,colour
8960 DATA 6,46,20,5,77, 4,45,18,2,76, 26,47,4,3,77, 30,48,2,1,77, 18,50,7,3,78, 20,53,3,1,78, 6,51,5,4,76, 6,53,2,3,77, 10,42,10,3,76, 8,40,7,2,76, 3,46,3,5,76, 8,48,16,1,79
8970 DATA 48,47,8,3,80, 44,48,4,1,79, 70,47,6,3,80, 64,48,6,1,79, 87,40,2,3,72, 81,43,14,2,27, 83,45,10,2,27, 84,47,8,2,27, 85,49,6,2,27, 86,51,4,2,27, 87,53,2,3,27, 83,43,4,2,26
8980 DATA 107,43,2,10,81, 103,47,10,2,81, 106,46,4,4,31, 127,43,2,10,82, 123,47,10,2,82, 126,46,4,4,31, 147,46,2,8,87, 146,50,4,3,87, 147,40,2,4,79, 147,44,2,2,80
9000 REM ---- two lines at the bottom: c$ and d$ ----
9010 PRINT #1;AT 0,0;b$;AT 0,0; INK 31;c$;
9020 PRINT #1;AT 1,0;b$;AT 1,0; INK 86;d$;: RETURN
9050 PRINT #1;AT 0,0;e$;AT 0,0; INK 31;c$;
9060 PRINT #1;AT 1,0;e$;AT 1,0; INK 86;d$;: RETURN
9200 REM ---- every scene: music, speed, keys, no key held ----
9210 IF NOT PEEK 63491 THEN RANDOMIZE USR 63488
9220 *KEYS 1
9230 IF INKEY$<>"" THEN GO TO 9230
9240 RETURN
9400 REM ---- a curtain closes from both sides ----
9410 *SPRITES u(),0: INK 0: FOR i=0 TO 15
9420 *BOX i*wide,0,wide,tall: *BOX (31-i)*wide,0,wide,tall
9430 PAUSE 1: NEXT i: PRINT #1;AT 0,0;b$;AT 1,0;b$;
9440 IF wide=16 THEN PRINT #1;AT 0,0;e$;AT 1,0;e$;
9450 RETURN
9500 REM ---- progress on the card, then back out of sight ----
9510 *DRAW 0: INK 86: *BOX 64,60,g,6
9520 PRINT #1;AT 1,0;b$;AT 1,0; INK 86;d$;
9530 *DRAW 1: RETURN
