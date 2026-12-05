100 REM ---- the code for classic MOVE ----
110 CLEAR 32767: LOAD ""CODE
200 REM ---- set up: the 8 corners of a cube ----
210 LET pages=8: LET turns=6
220 BORDER 1: PAPER 1: INK 7: BRIGHT 1: CLS
230 DIM a(8): DIM b(8): DIM c(8): DIM x(8): DIM y(8)
240 REM v = corner 1 to 8; a, b, c = its place, -1 or 1
250 FOR v=1 TO 8
260 LET a(v)=2*(v-1-2*INT ((v-1)/2))-1
270 LET b(v)=2*(INT ((v-1)/2)-2*INT ((v-1)/4))-1
280 LET c(v)=2*INT ((v-1)/4)-1
290 NEXT v
300 REM ---- draw 8 pages, each kept with *PUT (p = page) ----
310 FOR p=1 TO pages
320 CLS: GO SUB 9000
330 LET c$="Drawing page "+STR$ p+" of 8": GO SUB 9100
340 PRINT AT 2,1;"PAGE ";p
350 LET angle=(p-1)*PI/2/pages
360 LET sine=SIN angle: LET cosine=COS angle
370 REM v = corner: turn it, tilt it, put it on the screen
380 GO SUB 9200
400 REM ---- join the corners with 12 lines (e = edge) ----
410 RESTORE 8000
420 FOR e=1 TO 12
430 READ edgefrom,edgeto
440 PLOT x(edgefrom),y(edgefrom)
450 DRAW x(edgeto)-x(edgefrom),y(edgeto)-y(edgefrom)
460 NEXT e
500 REM ---- keep the page twice, with a caption each ----
510 LET c$="*GET: pages from memory": GO SUB 9100
520 *PUT p-1
530 LET c$="Classic BASIC: MOVE ""GET"",n": GO SUB 9100
540 *PUT p+7
550 NEXT p
600 REM ---- play from memory with *GET ----
610 PAUSE 60: *GET 0: PAUSE 90
620 LET start=PEEK 23672+256*PEEK 23673
630 FOR t=1 TO turns
640 FOR p=0 TO pages-1
650 *GET p
660 NEXT p
670 NEXT t
680 LET frames=PEEK 23672+256*PEEK 23673-start
690 LET rateget=INT (pages*turns*60/frames)
700 REM ---- play with classic MOVE (no new word) ----
710 PRINT AT 20,0;"*GET: ";rateget;" pages a second   "
720 PAUSE 120: ON ERR GO TO 9900
730 MOVE "GET",8: PAUSE 90
740 LET start=PEEK 23672+256*PEEK 23673
750 FOR t=1 TO turns
760 FOR p=8 TO 8+pages-1
770 MOVE "GET",p
780 NEXT p
790 NEXT t
800 REM ---- the end ----
810 LET frames=PEEK 23672+256*PEEK 23673-start
820 LET ratemove=INT (pages*turns*60/frames)
830 ON ERR RESET
840 PRINT AT 19,0;"*GET: ";rateget;" pages a second   "
850 PRINT AT 20,0;"MOVE ""GET"": ";ratemove;" pages a second   "
860 LET c$="Drawn once. Played from memory.": GO SUB 9100
870 STOP
8000 REM ---- the 12 edges: two corners each ----
8010 DATA 1,2,2,4,4,3,3,1,5,6,6,8,8,7,7,5,1,5,2,6,3,7,4,8
9000 REM ---- the title bar ----
9010 PRINT AT 0,0;INVERSE 1;" FLIP BOOK: DRAW ONCE, PLAY FAST";
9020 RETURN
9100 REM ---- the caption c$ on row 21 ----
9110 PRINT AT 21,0;"                                ";AT 21,0;c$;
9120 RETURN
9200 REM ---- turn, tilt and place the 8 corners ----
9210 FOR v=1 TO 8
9220 LET turnx=a(v)*cosine+c(v)*sine
9230 LET turnz=c(v)*cosine-a(v)*sine
9240 LET tiltz=turnz*.92+b(v)*.39
9250 LET depth=1+tiltz*.12
9260 LET x(v)=INT (128+turnx*38/depth)
9270 LET y(v)=INT (96+(b(v)*.92-turnz*.39)*38/depth)
9280 NEXT v
9290 RETURN
9900 REM ---- ON ERR comes here: the MOVE code ----
9910 IF USR 32768=1 THEN ON ERR CONTINUE
9920 ON ERR RESET: PRINT "ERROR ";PEEK 23739
9930 PRINT "IN LINE ";PEEK 23736+256*PEEK 23737: STOP
