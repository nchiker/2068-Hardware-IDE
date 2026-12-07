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
300 REM ---- two walls, and the three questions ----
310 INK 2: *BOX 8,40,8,80: *BOX 240,40,8,80: INK 7
320 PRINT AT 7,3; INK 6;"@touch(1) = "
330 PRINT AT 12,3; INK 6;"@touch(2) = "
340 PRINT AT 17,3; INK 5;"@hit(1,3) = "
350 DIM n$(4,8): LET n$(1)="nothing": LET n$(2)="a sprite"
360 LET n$(3)="the wall": LET n$(4)="both"
400 REM ---- the balls ----
410 LET x=40: LET d=8: LET u=200: LET v=-10
420 LET a=0: LET b=0: LET h=0: LET e=-1: LET f=-1: LET w=-1
430 *SPRITE 3,124,88,1: *SPRITE 1,x,88,0: *SPRITE 2,u,48,0
440 PRINT AT 20,2; INK 7;"The program asks, then turns."
450 PRINT AT 21,2; INK 7;"No POKE, no PEEK."
460 GO SUB 9000: LET s=@FRAMES
500 REM ---- every pass: move, ask, show ----
510 LET x=x+d: LET u=u+v: *SPRITE 1,x,88: *SPRITE 2,u,48: PAUSE 2
520 LET p=@TOUCH(1): LET q=@TOUCH(2): LET n=@HIT(1,3)
530 IF p<>e THEN LET e=p: PRINT AT 7,15; INVERSE p>0;p;" ";n$(p+1)
540 IF q<>f THEN LET f=q: PRINT AT 12,15; INVERSE q>0;q;" ";n$(q+1)
550 IF n<>w THEN LET w=n: GO SUB 9100
560 IF p>1 AND (x>128)=(d>0) THEN LET d=-d: LET a=a+1: GO SUB 9200
570 IF q>1 AND (u>128)=(v>0) THEN LET v=-v: LET b=b+1: GO SUB 9200
580 LET t=@FRAMES-s: PRINT AT 5,22; INK 7;t
590 IF t<900 THEN GO TO 510
600 REM ---- the end: both touch a wall, then leave ----
610 *SPRITE 1,60,88: *SPRITE 2,180,48: PAUSE 3: *TOUCH 60000
620 PRINT AT 7,15;"?         ": PRINT AT 12,15;"?         "
630 PRINT AT 20,0;" Both touch a wall, then leave."
640 PRINT AT 21,0;"                               "
650 *SPRITE 1,8,88: *SPRITE 2,232,48: BEEP .05,12: PAUSE 60
660 *SPRITE 1,60,88: *SPRITE 2,180,48: PAUSE 60
700 REM ---- one ask keeps the other ball's answer ----
710 PRINT AT 21,0;"  Ask about ball 1 first...    "
720 LET p=@TOUCH(1): PRINT AT 7,15; INVERSE 1;p;" ";n$(p+1)
730 PAUSE 90: PRINT AT 21,0;"  ...ball 2's answer is kept:  "
740 LET q=@TOUCH(2): PRINT AT 12,15; INVERSE 1;q;" ";n$(q+1)
750 PAUSE 90: LET r=@TOUCH(2)
760 PRINT AT 20,0;"  Asking one keeps the others. "
770 PRINT AT 21,0;"  Ball 2 again: ";r;", told once.  "
780 GO TO 9990
9000 REM ---- the counts ----
9010 PRINT AT 19,1; INK 6;"bounces ";a;" and ";b;", gem crossed ";h
9020 RETURN
9100 REM ---- the gem answer; count a crossing ----
9110 PRINT AT 17,15; INVERSE n;n;" ";("no " AND n=0)+("yes" AND n=1)
9120 IF n THEN LET h=h+1: BEEP .01,24: GO SUB 9000
9130 RETURN
9200 REM ---- a bounce: hold, so the answer can be read ----
9210 GO SUB 9000: BEEP .03,0: PAUSE 12
9220 RETURN
9990 REM the end: the program runs off its last line
