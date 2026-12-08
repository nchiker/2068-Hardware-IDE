10 REM Network: w: is the web, n: is another 2068
100 REM ---- the lab says which part this machine plays ----
110 BORDER 1: PAPER 1: INK 7: BRIGHT 0: CLS : ON ERR GO TO 9800
120 OPEN #4,"c:netdemo": INPUT #4;LINE r$: INPUT #4;LINE w$
130 CLOSE #4: LET i=0: LET b$="                    "
140 PRINT AT 0,0; INVERSE 1;" NETWORK: w: WEB, n: A 2ND 2068 "
150 OUT 39,216: LET m=IN 47: IF m THEN GO TO 180
160 LET i=i+1: IF i>20 THEN GO TO 9800
170 PAUSE 10: GO TO 150
180 PRINT AT 2,0;"This is machine ";m;"."
190 IF r$="answer" THEN GO TO 600
200 REM ---- 1: read a file from the web ----
210 PRINT AT 4,0; INK 6; BRIGHT 1;"OPEN #5,""w:..."": INPUT #5;a$"
220 IF w$<>"" THEN GO TO 250
230 PRINT AT 5,0;"This copy of the lab is not on"
240 PRINT "the web: nothing to read.": GO TO 300
250 LET n=0: ON ERR GO TO 280
260 OPEN #5,"w:"+w$: PRINT AT 5,0;
270 INPUT #5;LINE a$: PRINT a$: LET n=n+1: IF n<3 THEN GO TO 270
280 IF NOT n THEN PRINT AT 5,0;"The web did not answer."
290 ON ERR RESET : CLOSE #5
300 REM ---- 2: wait for the second machine ----
310 ON ERR GO TO 9800
320 PRINT AT 10,0; FLASH 1;" Now press: 2nd machine "
330 PRINT AT 11,0;"(on the Machine tab)"
340 OPEN #4,"n:0": INPUT #4;LINE a$: LET o=VAL a$
350 PRINT #4;m: CLOSE #4
360 PRINT AT 10,0;"Machine ";o;" is here.        "
370 PRINT AT 11,0;b$
380 OPEN #4,"n:"+STR$ o
400 REM ---- 3: send a line, then a picture ----
410 PRINT AT 13,0; INK 6; BRIGHT 1;"PRINT #4;""Hello""": PAUSE 60
420 PRINT #4;"Hello from machine ";m;"."
430 PRINT "Sent. Look at the other window.": PAUSE 150
440 CLS : FOR i=1 TO 6: INK i+1: CIRCLE 128,100,i*10: NEXT i
450 INK 7: PRINT AT 0,3;"A picture from machine ";m
460 SAVE "n:"+STR$ o SCREEN$
500 REM ---- 4: the answer comes back ----
510 PRINT AT 19,0; INK 6; BRIGHT 1;"SAVE ""n:";o;""" SCREEN$"
520 INPUT #4;LINE a$: PRINT AT 20,0;a$: CLOSE #4
530 PRINT AT 21,0;"n: works both ways.";: GO TO 9990
600 REM ---- the second machine: say hello, then receive ----
610 PRINT AT 4,0;"I am the second 2068."
620 PRINT "Waiting for the first one..."
630 OPEN #4,"n:0": PRINT #4;m: INPUT #4;LINE a$: LET o=VAL a$
640 CLOSE #4: OPEN #4,"n:"+STR$ o
650 PRINT AT 8,0; INK 6; BRIGHT 1;"INPUT #4;LINE a$"
660 INPUT #4;LINE a$: PRINT AT 9,0;a$
670 PRINT AT 11,0; INK 6; BRIGHT 1;"LOAD ""n:";o;""" SCREEN$"
680 PAUSE 60: LOAD "n:"+STR$ o SCREEN$
700 REM ---- say it arrived ----
710 PRINT AT 20,0; INK 6; BRIGHT 1;"It came over n: from ";o;"."
720 PRINT #4;"Machine ";m;" got it. Thanks."
730 CLOSE #4: GO TO 9990
9800 REM ---- the network is off, or the other machine went ----
9810 ON ERR RESET
9820 PRINT AT 20,0;"Stopped. Is Network ticked?"
9830 PRINT AT 21,0;"Then run the demo again.";
9990 REM the end: the program runs off its last line
