100 REM ---- the code for classic MOVE ----
110 CLEAR 32767: LOAD ""CODE
200 REM ---- set up: the 8 corners v of a cube, a b c = -1 or 1 ----
210 LET pages=6: LET turns=8: LET gets=32: LET slow=5
220 LET tilt=.5: LET costilt=COS tilt: LET sintilt=SIN tilt
230 DIM a(8): DIM b(8): DIM c(8): DIM x(8): DIM y(8)
240 LET b$="                                "
250 FOR v=1 TO 8
260 LET a(v)=2*(v-1-2*INT ((v-1)/2))-1
270 LET b(v)=2*(INT ((v-1)/2)-2*INT ((v-1)/4))-1
280 LET c(v)=2*INT ((v-1)/4)-1
290 NEXT v
300 REM ---- draw the pages, each kept with *PUT (p = page) ----
310 FOR p=1 TO pages
320 GO SUB 9300
330 LET c$="Drawing page "+STR$ p+" of "+STR$ pages: GO SUB 9100
340 PRINT AT 1,1;INK 7;"PAGE ";p
350 LET angle=(p-1)*PI/2/pages
360 LET sine=SIN angle: LET cosine=COS angle
370 GO SUB 9200
380 RESTORE 8010
400 REM ---- the 6 faces: draw the ones that face us (f = face) ----
410 FOR f=1 TO 6
420 READ c1,c2,c3,c4,nx,ny,nz,face
430 GO SUB 9400
440 IF facing THEN GO SUB 9500
450 NEXT f
460 INK 7
500 REM ---- keep the page twice, with a caption each ----
510 LET c$="*GET, held so you can see them": GO SUB 9100
520 *PUT p-1
530 LET c$="Classic BASIC: MOVE ""GET"",n": GO SUB 9100
540 *PUT p+7
550 NEXT p
600 REM ---- turn slowly with *GET: PAUSE 4 on each page ----
610 PAUSE 60
620 FOR t=1 TO slow: FOR p=0 TO pages-1
630 *GET p: PAUSE 4
640 NEXT p: NEXT t
650 REM a new caption on each page, for the timed run
660 FOR p=0 TO pages-1: *GET p
670 LET c$="*GET flat out: being timed": GO SUB 9100
680 *PUT p: NEXT p
700 REM ---- play from memory with *GET, no pauses ----
710 *GET 0: PAUSE 90
720 LET start=@FRAMES
730 FOR t=1 TO gets
740 FOR p=0 TO pages-1
750 *GET p
760 NEXT p
770 NEXT t
780 LET frames=@FRAMES-start
790 LET rateget=INT (pages*gets*60/frames)
800 REM ---- play with classic MOVE (no new word) ----
810 PRINT AT 16,1;"Flat out, with no pauses:"
820 PRINT AT 17,1;"*GET: ";rateget;" pages a second   "
830 PAUSE 120: ON ERR GO TO 9900
840 MOVE "GET",8: PAUSE 90
850 LET start=@FRAMES
860 FOR t=1 TO turns
870 FOR p=8 TO 8+pages-1
880 MOVE "GET",p
890 NEXT p: NEXT t
900 REM ---- the end: both rates on the dark ground ----
910 LET frames=@FRAMES-start
920 LET ratemove=INT (pages*turns*60/frames)
930 ON ERR RESET: PRINT AT 19,1;"Timed by @frames: 60 a second"
940 PRINT AT 16,1;"Flat out, with no pauses:"
950 PRINT AT 17,1;"*GET: ";rateget;" pages a second   "
960 PRINT AT 18,1;"MOVE ""GET"": ";ratemove;" pages a second   "
970 LET c$="Drawn once. Played from memory.": GO SUB 9100
980 GO TO 9990
8000 REM ---- the 6 faces: 4 corners, the way it points, its ink ----
8010 DATA 1,3,7,5,-1,0,0,2, 2,4,8,6,1,0,0,4, 1,2,6,5,0,-1,0,3
8020 DATA 3,4,8,7,0,1,0,6, 1,2,4,3,0,0,-1,5, 5,6,8,7,0,0,1,7
9000 REM ---- the title bar ----
9010 PRINT AT 0,0;INVERSE 1;" FLIP BOOK: DRAW ONCE, PLAY FAST";
9020 RETURN
9100 REM ---- the caption c$ on row 21 ----
9110 PRINT AT 21,0;b$;AT 21,0;c$;
9120 RETURN
9200 REM ---- turn and place the 8 corners ----
9210 FOR v=1 TO 8
9220 LET turnx=a(v)*cosine+c(v)*sine
9230 LET turnz=c(v)*cosine-a(v)*sine
9240 LET x(v)=INT (128+turnx*34)
9250 LET y(v)=INT (107+(b(v)*costilt+turnz*sintilt)*34)
9260 NEXT v
9270 RETURN
9300 REM ---- the backdrop: sunset bands, dark ground ----
9310 BORDER 0: PAPER 0: INK 7: BRIGHT 0: CLS
9320 FOR r=1 TO 14
9330 PRINT AT r,0;PAPER 1;BRIGHT r>8;b$;
9340 NEXT r
9350 GO SUB 9000
9360 RETURN
9400 REM ---- does face f point at us? ----
9410 LET turnx=nx*cosine+nz*sine
9420 LET turnz=nz*cosine-nx*sine
9430 LET facing=turnz*costilt-ny*sintilt<0
9440 LET hatches=7
9450 RETURN
9500 REM ---- hatch the face: lines from one side to the other ----
9510 LET px1=x(c1): LET py1=y(c1): LET px2=x(c2): LET py2=y(c2)
9520 LET px3=x(c3): LET py3=y(c3): LET px4=x(c4): LET py4=y(c4)
9530 LET hx=px1: LET hy=py1: LET ex=px4: LET ey=py4
9540 LET ax=(px2-px1)/hatches: LET ay=(py2-py1)/hatches
9550 LET bx=(px3-px4)/hatches: LET by=(py3-py4)/hatches
9560 INK face: FOR k=0 TO hatches
9570 PLOT INT hx,INT hy: DRAW INT ex-INT hx,INT ey-INT hy
9580 LET hx=hx+ax: LET hy=hy+ay: LET ex=ex+bx: LET ey=ey+by
9590 NEXT k
9600 REM ---- the outline ----
9610 PLOT px1,py1: DRAW px2-px1,py2-py1: DRAW px3-px2,py3-py2
9620 DRAW px4-px3,py4-py3: DRAW px1-px4,py1-py4
9630 RETURN
9900 REM ---- ON ERR comes here: the MOVE code ----
9910 IF USR 32768=1 THEN ON ERR CONTINUE
9920 ON ERR RESET: PRINT "ERROR ";PEEK 23739
9930 PRINT "IN LINE ";PEEK 23736+256*PEEK 23737: STOP
9990 REM the end: the program runs off its last line
