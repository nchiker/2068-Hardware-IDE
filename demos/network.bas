10 REM Network: w: is the web, n: is another 2068
100 REM ---- the lab says which part this machine plays ----
110 BORDER 1: PAPER 1: INK 7: BRIGHT 0: CLS : ON ERR GO TO 9800
120 OPEN #4,"c:netdemo": INPUT #4;LINE w$: CLOSE #4
130 LET i=0
140 PRINT AT 0,0; INVERSE 1;" NETWORK: w: WEB, n: A 2ND 2068 "
150 OUT 39,216: LET m=IN 47: IF m THEN GO TO 180
160 LET i=i+1: IF i>20 THEN GO TO 9800
170 PAUSE 10: GO TO 150
180 PRINT AT 2,0;"This is machine ";m;"."
200 REM ---- 1: read a file from the web ----
210 PRINT AT 4,0; INK 6; BRIGHT 1;"OPEN #5,""w:"": INPUT #5;LINE a$"
220 LET n=0: ON ERR GO TO 250
230 OPEN #5,"w:"+w$: PRINT AT 5,0;
240 INPUT #5;LINE a$: PRINT a$: LET n=n+1: IF n<3 THEN GO TO 240
250 IF NOT n THEN PRINT AT 5,0;"The web did not answer."
260 ON ERR RESET : CLOSE #5: ON ERR GO TO 9800
300 REM ---- 2: find the other 2068, whichever started first ----
310 PRINT AT 10,0; FLASH 1;" Looking for a 2nd 2068... "
320 PRINT AT 11,0;"Run Network on another one, or"
330 PRINT AT 12,0;"press 2nd machine (Machine tab)"
340 RANDOMIZE : LET t=10001+INT (RND*49999): LET e=10000
350 OPEN #4,"n:0": GO SUB 8000
360 INPUT #4;LINE a$: IF LEN a$<11 THEN GO TO 360
370 LET o=VAL a$(11 TO ): LET e=VAL a$( TO 5)
380 IF VAL a$(6 TO 10)<>t THEN GO SUB 8000: GO TO 360
390 GO SUB 8000: CLOSE #4: GO SUB 8100: IF o<m THEN GO TO 600
400 REM ---- 3: send a line, then a picture ----
410 PRINT AT 13,0; INK 6; BRIGHT 1;"PRINT #4;""Hello""": PAUSE 60
420 PRINT #4;"Hello from machine ";m;"."
430 PRINT "Sent. Look at the other window.": PAUSE 150
440 CLS : FOR i=1 TO 6: INK i+1: CIRCLE 128,100,i*10: NEXT i
450 INK 7: PRINT AT 0,3;"A picture from machine ";m
460 SAVE "n:"+STR$ o SCREEN$
500 REM ---- 4: the answer comes back ----
510 PRINT AT 19,0; INK 6; BRIGHT 1;"SAVE ""n:";o;""" SCREEN$"
520 INPUT #4;LINE a$: PRINT AT 20,0;a$
530 PRINT AT 21,0;"n: works both ways.";
540 ON ERR GO TO 560: REM read the other's goodbye
550 INPUT #4;LINE a$
560 ON ERR RESET : CLOSE #4: GO TO 9990
600 REM ---- the other part: receive, then answer ----
610 PRINT AT 13,0;"Machine ";o;" sends to me."
650 PRINT AT 14,0; INK 6; BRIGHT 1;"INPUT #4;LINE a$"
660 INPUT #4;LINE a$: PRINT AT 15,0;a$
670 PRINT AT 17,0; INK 6; BRIGHT 1;"LOAD ""n:";o;""" SCREEN$"
680 PAUSE 250: LOAD "n:"+STR$ o SCREEN$
700 REM ---- say it arrived ----
710 PRINT AT 20,0; INK 6; BRIGHT 1;"It came over n: from ";o;"."
720 PRINT #4;"Machine ";m;" got it. Thanks."
730 CLOSE #4: OPEN #4,"n:"+STR$ o: ON ERR GO TO 750
740 INPUT #4;LINE a$: REM read the other's goodbye
750 ON ERR RESET : CLOSE #4: GO TO 9990
8000 REM ---- hello: my token, the one I heard, my number ----
8010 FOR i=1 TO 3: PRINT #4;t;e;m: NEXT i: RETURN
8100 REM ---- found it: say so, open a line to it ----
8110 OPEN #4,"n:"+STR$ o
8120 PRINT AT 10,0;"Machine ";o;" is here.         "
8130 FOR i=11 TO 12: PRINT AT i,0,,: NEXT i: RETURN
9800 REM ---- the network is off, or the other machine went ----
9810 ON ERR RESET
9820 PRINT AT 20,0;"Stopped. Is the network on?"
9830 PRINT AT 21,0;"Then run the demo again.";
9990 REM the end: the program runs off its last line
