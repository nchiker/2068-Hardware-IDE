100 REM ---- names, then how many times has this run? ----
110 LET visits=0: LET b$="                                "
120 BORDER 1: PAPER 1: INK 7: BRIGHT 0: CLS
130 GO SUB 9000: ON ERR GO TO 9800
140 LET s$="OPEN #4,""c:visits""": GO SUB 9100
150 OPEN #4,"c:visits"
160 ON ERR GO TO 180
170 INPUT #4;visits
180 ON ERR RESET: CLOSE #4
190 LET visits=visits+1
200 REM ---- 1: the count is kept in a file ----
210 IF visits>6 THEN LET visits=1: ERASE "c:notes"
220 ERASE "c:visits": OPEN #4,"c:visits": PRINT #4;visits
230 CLOSE #4: PRINT AT 5,1;"This is run ";visits;" of 6."
240 PRINT AT 13,1;"VISITS.TAP keeps the count."
250 FOR i=1 TO visits: FOR r=8 TO 10
260 PRINT AT r,3*i-2;PAPER i+1;"  "
270 NEXT r: NEXT i
280 LET c$="Run "+STR$ visits+". The count is in a file."
290 IF visits=1 THEN LET c$="First run. Run me again."
300 REM ---- 2: draw a picture to keep ----
310 GO SUB 9200: PAUSE 150: GO SUB 9300
330 LET s$="SAVE ""c:rings"" SCREEN$": GO SUB 9100
340 LET c$="Drawing a picture to keep...": GO SUB 9200
350 INK 5: CIRCLE 90,100,32: INK 6: CIRCLE 128,100,32
360 INK 2: CIRCLE 166,100,32: INK 7
370 FOR i=2 TO 7: PRINT AT 16,5*i-8;PAPER i;BRIGHT 1;"     ": NEXT i
400 REM ---- 2: save it ----
420 SAVE "c:rings" SCREEN$
430 LET c$="Saved. No tape, no wait.": GO SUB 9200
440 PAUSE 150
500 REM ---- 3: clear it, load it back ----
510 CLS: GO SUB 9000: LET s$="CLS": GO SUB 9100
520 LET c$="The screen is empty.": GO SUB 9200: PAUSE 100
530 LET s$="LOAD ""c:rings"" SCREEN$": GO SUB 9100
550 LOAD "c:rings" SCREEN$
570 GO SUB 9000: GO SUB 9100
580 LET c$="Back at once. A tape: 45 s."
590 GO SUB 9200: PAUSE 200
600 REM ---- 4: what is on c: ----
610 GO SUB 9300: LET s$="CAT": GO SUB 9100
620 LET c$="CAT lists what is on c:": GO SUB 9200
630 INK 5: PRINT AT 4,0;: CAT: INK 7
640 PAUSE 250
700 REM ---- 5: add a note to a file ----
710 GO SUB 9300: LET s$="PRINT #4;""Run "+STR$ visits+" was here"""
720 LET c$="PRINT #4 adds a note to a file"
730 GO SUB 9100: GO SUB 9200
740 OPEN #4,"c:+notes": PRINT #4;"Run ";visits;" was here"
750 CLOSE #4: PRINT AT 5,1;"One more line is on NOTES.TAP."
760 PAUSE 150
800 REM ---- 6: read every note back ----
810 GO SUB 9300: LET s$="INPUT #4;a$": GO SUB 9100
820 LET c$="INPUT #4 reads every note back": GO SUB 9200
830 OPEN #4,"c:notes": PRINT AT 4,0;
840 ON ERR GO TO 870
850 FOR i=1 TO visits: INPUT #4;a$: PRINT " ";a$: NEXT i
870 ON ERR RESET: CLOSE #4: PAUSE 200
900 REM ---- 7: m: is a disk in memory ----
910 GO SUB 9300: LET s$="FORMAT ""m:"";64": GO SUB 9100
920 LET c$="m: is memory. Gone at power off.": GO SUB 9200
930 FORMAT "m:";64: PAUSE 60
940 LET s$="MOVE ""c:rings"" TO ""m:rings""": GO SUB 9100
950 MOVE "c:rings" TO "m:rings": PAUSE 60
960 LET s$="CAT ""m:""": GO SUB 9100
970 INK 5: PRINT AT 4,0;: CAT "m:": INK 7
980 PAUSE 200
1000 REM ---- 8: tidy up ----
1010 GO SUB 9300: LET s$="ERASE ""c:rings""": GO SUB 9100
1020 LET c$="Tidy. The notes stay on c:.": GO SUB 9200
1030 ERASE "c:rings": FORMAT "m:";0: PAUSE 150
1040 PRINT AT 5,1;"VISITS.TAP and NOTES.TAP stay."
1050 PAUSE 150
1060 LET c$="Run it again: it remembers.": GO SUB 9200
1070 GO TO 9990
9000 REM ---- the title bar ----
9010 PRINT AT 0,0;INVERSE 1;" FILES ON C: KEPT FOR NEXT TIME ";
9020 RETURN
9100 REM ---- the statement s$ on row 2, as you would type it ----
9110 PRINT AT 2,0;b$;
9120 PRINT AT 2,0;INK 6;BRIGHT 1;s$;
9130 RETURN
9200 REM ---- the caption c$ on row 21 ----
9210 PRINT AT 21,0;b$;AT 21,0;c$;
9220 RETURN
9300 REM ---- clear rows 3 to 19 ----
9310 FOR r=3 TO 19: PRINT AT r,0;b$;: NEXT r
9320 RETURN
9800 REM ---- no card: ON ERR comes here from the first OPEN ----
9810 ON ERR RESET
9820 LET c$="No card: turn Media on, RUN.": GO SUB 9200
9830 GO TO 9990
9990 REM the end: the program runs off its last line
