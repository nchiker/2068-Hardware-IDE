10 REM Ask the machine: the @ functions
100 REM ---- two shapes: a ball and a gem ----
110 CLEAR 59999: *MODE 2: BORDER 0: PAPER 0: INK 7: CLS
120 INK 6: *BOX 20,20,8,16: *BOX 18,22,12,12: *BOX 16,24,16,8
130 *SHAPE 0,16,20
140 INK 5: *BOX 46,20,4,16: *BOX 40,26,16,4: *BOX 44,24,8,8
150 *SHAPE 1,40,20
160 *TOUCH 60000,0: CLS
200 REM ---- what the machine says about itself ----
210 PRINT AT 0,0; INVERSE 1;"  ASK THE MACHINE: @ words      "
220 PRINT AT 2,0; INK 5;"@max     "; INK 7;"top speed:   ";@MAX;"x"
230 PRINT AT 3,0;INK 5;"@speed   "; INK 7;"speed now:   ";@SPEED;"x"
240 PRINT AT 4,0; INK 5;"@banks   "; INK 7;"added banks: ";@BANKS
250 PRINT AT 5,0; INK 5;"@frames  "; INK 7;"60 a second: "
300 REM ---- two walls, and what each ball asks ----
310 INK 2: *BOX 8,40,8,80: *BOX 240,40,8,80
320 PRINT AT 7,3; INK 6;"@touch(1): ball 1, a wall?"
330 PRINT AT 12,3; INK 6;"@touch(2): ball 2, a wall?"
340 PRINT AT 17,3; INK 5;"@hit(1,3): on the gem?"
400 REM ---- the balls ----
410 LET x=40: LET d=8: LET u=200: LET v=-10
420 LET a=0: LET b=0: LET h=0: LET w=0: LET y=-1
430 *SPRITE 3,124,88,1: *SPRITE 1,x,88,0: *SPRITE 2,u,48,0
440 PRINT AT 21,2; INK 7;"Each ball asks about itself."
450 LET s=@FRAMES
500 REM ---- every pass: move, then ask ----
510 LET x=x+d: LET u=u+v: *SPRITE 1,x,88: *SPRITE 2,u,48: PAUSE 2
520 IF @TOUCH(1)>1 AND (x>128)=(d>0) THEN LET d=-d: LET a=a+1
530 IF @TOUCH(2)>1 AND (u>128)=(v>0) THEN LET v=-v: LET b=b+1
540 LET n=@HIT(1,3): IF n>w THEN LET h=h+1: BEEP .01,24
550 LET w=n: LET t=@FRAMES-s: PRINT AT 5,22; INK 7;t
560 IF a+b+h<>y THEN GO SUB 9000
570 IF t<900 THEN GO TO 510
600 REM ---- the end ----
610 *HIDE 1: *HIDE 2: *HIDE 3
620 PRINT AT 20,2; INK 7;"Asking one keeps the others."
630 PRINT AT 21,2; INK 5;"@name: no POKE, no PEEK.    "
640 GO TO 9990
9000 REM ---- the counts, when one changes ----
9010 LET y=a+b+h
9020 PRINT AT 19,3; INK 6;"walls ";a;" and ";b;"   gem ";h
9030 RETURN
9990 REM the end: the program runs off its last line
