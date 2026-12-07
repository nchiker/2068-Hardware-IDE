10 REM Two chips: SOUND and *sound
100 REM ---- the tune, and a blank row ----
110 DIM m(32): FOR i=1 TO 32: READ m(i): NEXT i
120 DIM p(5): FOR i=1 TO 5: READ p(i): NEXT i
130 LET h$="CGCGCGCC": LET b$="                                "
200 REM ---- the screen ----
210 BORDER 0: PAPER 0: INK 7: BRIGHT 0: CLS
220 PRINT INVERSE 1;"   TWO CHIPS: six voices        "
230 PRINT AT 2,0;"A stock 2068 has one: 3 voices."
240 PRINT AT 4,0; INK 6;"CHIP 2, new: tune and drum"
250 PRINT AT 12,0; INK 5;"CHIP 1, stock: chords"
300 REM ---- chip 1 alone ----
310 LET one=1: LET two=0: LET n=16
320 LET c$="Chip 1 alone, played by SOUND.": GO SUB 9000
330 GO SUB 9100
400 REM ---- chip 2 alone ----
410 LET one=0: LET two=1
420 LET c$="Chip 2 alone, by *sound 2,...": GO SUB 9000
430 GO SUB 9100
500 REM ---- both together ----
510 LET one=1: LET two=1: LET n=32
520 LET c$="Both at once: six voices.": GO SUB 9000
530 GO SUB 9100
600 REM ---- what you heard ----
610 LET c$="*sound 1 or 2, register, value": GO SUB 9000
620 PRINT AT 20,0;"Both go quiet when this ends."
630 PAUSE 150
640 GO TO 9990
8000 REM ---- the melody: 1=C to 5=G, 0=hold ----
8010 DATA 3,3,4,5,5,4,3,2,1,1,2,3,3,2,2,0
8020 DATA 3,3,4,5,5,4,3,2,1,1,2,3,2,1,1,0
8030 DATA 211,188,167,158,141
9000 REM ---- the caption ----
9010 PRINT AT 21,0;b$;AT 21,0;c$
9020 RETURN
9100 REM ---- play n beats ----
9110 GO SUB 9300
9120 FOR b=1 TO n
9130 IF one THEN GO SUB 9400
9140 IF two THEN GO SUB 9600
9150 PAUSE 12
9160 NEXT b
9170 SOUND 8,0;9,0;10,0: *sound 2,8,0;9,0;10,0
9180 PAUSE 30: RETURN
9300 REM ---- clear the score, set up both chips ----
9310 FOR r=5 TO 10: PRINT AT r,0;b$: NEXT r
9320 FOR r=13 TO 19: PRINT AT r,0;b$: NEXT r
9330 SOUND 7,56;8,0;9,0;10,0
9340 *sound 2,7,28;8,0;9,0;10,0;1,0;3,0
9350 *sound 2,6,6;11,0;12,4
9360 RETURN
9400 REM ---- chip 1, beat b: a chord each bar ----
9410 LET k=INT ((b-1)/4): IF b-1<>k*4 THEN GO TO 9470
9420 IF h$(k+1)="C" THEN SOUND 0,75;1,3;2,78;3,1;4,25;5,1
9430 IF h$(k+1)="G" THEN SOUND 0,101;1,4;2,191;3,1;4,119;5,1
9440 LET x=13: LET y=14: LET z=18
9450 IF h$(k+1)="G" THEN LET x=16: LET y=15: LET z=19
9460 SOUND 8,11;9,9;10,9
9470 PRINT AT x,b-1; PAPER 5;" ";AT y,b-1;" ";AT z,b-1;" "
9480 RETURN
9600 REM ---- chip 2, beat b: tune, echo, drum ----
9610 LET v=m(b): IF v=0 THEN LET v=m(b-1): GO TO 9630
9620 *sound 2,0,p(v);2,p(v)/2;8,13;9,6
9630 PRINT AT 10-v,b-1; PAPER 6;" "
9640 *sound 2,10,16;13,0
9650 PRINT AT 10,b-1; INK 3;"*"
9660 RETURN
9990 REM the end: the program runs off its last line
