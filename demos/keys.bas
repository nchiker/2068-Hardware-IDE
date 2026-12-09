10 REM Keys: the keys a 2068 never had, each read by itself
100 REM ---- names: those used every pass come first (faster) ----
110 LET x=240: LET y=200: LET a=0: LET b=0: LET c=0: LET d=0
120 LET e=1: LET z=0: LET o=0: LET p=0: LET q=0: LET r=0: LET s=1
130 LET shot=0: LET sx=0: LET n=0: LET m=0: LET w=0
140 LET g=0: LET h=0: LET kx=0: LET ky=0: LET kw=0: LET kt=0
150 LET kc=0
200 REM ---- colours: *PALETTE colour,red,green,blue ----
210 *MODE 6: *PALETTE 17,10,14,40: *PALETTE 18,46,50,68
220 *PALETTE 19,150,158,185: *PALETTE 20,36,100,214
230 *PALETTE 21,255,196,30: *PALETTE 22,236,240,255
240 *PALETTE 23,90,220,255: *PALETTE 24,255,100,50
300 REM ---- half a ship and a shot, taken by *SHAPE ----
310 BORDER 0: PAPER 0: CLS: RESTORE 8110
320 FOR i=1 TO 8: READ kx,ky,kw,kt,kc: INK kc: *BOX kx,ky,kw,kt
330 NEXT i: *SHAPE 0,0,0: INK 21: *BOX 30,4,4,8: *BOX 31,0,2,15
340 *SHAPE 1,24,0: PAPER 17: INK 22: CLS
400 REM ---- what it is ----
410 PRINT AT 0,0; PAPER 20;"  KEYS: 28 keys a 2068 "
420 PRINT AT 0,23; PAPER 20;"never had, each by itself"
430 PRINT AT 0,48; PAPER 20;"                ": *KEYS 1
440 PRINT AT 2,2;"Hold a few: they light. A PC may miss some."
450 PRINT AT 3,2; INK 23;"Arrows fly the ship. SPACE fires."
460 PRINT AT 5,2; INK 19;"On a 2068 an arrow with SPACE is BREAK."
470 PRINT AT 6,2; INK 19;"*KEYS 1 ends that. Esc still stops."
500 REM ---- the old keys, a run of neighbours at a time ----
510 RESTORE 8210: FOR i=1 TO 10
520 READ kx,ky,kw,kt,kc,t$,n: INK 18: *BOX kx,ky,kw,22
530 PRINT AT kt,kc; PAPER 18; INK 19;t$
540 INK 17: FOR j=1 TO n: READ kx: *BOX kx,ky,2,22: NEXT j
550 NEXT i
560 REM SHIFT fits between columns: moved 4 dots, then tidied
570 *COPY 376,48,40,8,372,48: INK 18: *BOX 412,48,3,8
580 INK 17: *BOX 415,48,1,8
600 REM ---- the new keys in their numbers' order, then SPACE ----
610 RESTORE 8410: FOR n=0 TO 28: READ kx,ky,kw,kt,kc,t$,m$
620 LET z=20: IF n=28 THEN LET z=18
630 INK z: *BOX kx,ky,kw,22: PRINT AT kt,kc; PAPER z; INK 22;t$
640 NEXT n
650 PRINT AT 28,2; INK 19;"Blue: new. --: spare. ENTER ends."
660 PRINT AT 44,2; INK 19;"Registers 32 to 35:  0 0 0 0"
670 PRINT AT 45,2; INK 23;"BASIC:  IF @key(0) THEN LET x=x-16"
680 INK 22: RESTORE 8810: FOR i=1 TO 12: READ kx,ky
690 PLOT kx,ky: NEXT i: *SPRITE 0,x,y,0: *SPRITE 1,x+16,y,0,1
700 REM ---- every pass: fly with @key, read all, light changes ----
710 LET x=x+16*((@key(1) AND x<480)-(@key(0) AND x>0))
720 LET y=y+12*((@key(2) AND y<284)-(@key(3) AND y>152))
730 *SPRITE 0,x,y: *SPRITE 1,x+16,y
740 OUT 39,32: LET a=IN 47: OUT 39,33: LET b=IN 47
750 OUT 39,34: LET c=IN 47: OUT 39,35: LET d=IN 47
760 LET z=IN 32766: LET e=z-2*INT (z/2)
770 IF NOT e AND NOT shot THEN LET shot=y+16: LET sx=x+8
780 IF shot THEN *SPRITE 2,sx,shot,1: LET shot=shot+24
790 IF shot>320 THEN LET shot=0: *HIDE 2
800 REM ---- anything new? ENTER ends ----
810 IF a<>o OR b<>p OR c<>q OR d<>r OR e<>s THEN GO SUB 9000
820 LET z=IN 49150: IF z-2*INT (z/2) THEN GO TO 710
900 REM ---- the end ----
910 *KEYS 0: *HIDE 0: *HIDE 1: *HIDE 2
920 PRINT AT 45,2; INK 23;"LIST: lines 710 to 820 do it all.   "
930 GO TO 9990
8000 REM ---- data ----
8100 REM ---- the ship's left half: x,y,w,h,colour ----
8110 DATA 14,10,2,6,22,12,6,4,6,22,8,4,8,4,22,0,3,10,3,22
8120 DATA 0,3,3,8,24,13,8,3,4,23,10,1,4,3,21,11,0,2,1,24
8200 REM ---- old keys: x,y,width,row,column,labels,gaps ----
8210 DATA 65,113,270,30,9,"BK  1  2  3  4  5  6  7  8  9  0",10,95,119,143,167,191,215,239,263,287,311
8220 DATA 449,113,30,30,57,"--",0
8230 DATA 113,89,238,33,15,"Q  W  E  R  T  Y  U  I  O  P",9,135,159,183,207,231,255,279,303,327
8240 DATA 121,65,214,36,16,"A  S  D  F  G  H  J  K  L",8,143,167,191,215,239,263,287,311
8250 DATA 385,65,62,36,50,"ENTER",0
8260 DATA 65,41,230,39,10,"SHIFT  Z  X  C  V  B  N  M",7,127,151,175,199,223,247,271
8270 DATA 369,41,46,39,47,"SHIFT",0
8280 DATA 449,41,30,39,57,"--",0
8290 DATA 65,17,30,42,9,"SS",0,321,17,30,42,41,"Fn",0
8400 REM ---- new keys: x,y,width,row,column,label,name ----
8410 DATA 385,17,30,42,49,"LF","left arrow"
8420 DATA 449,17,30,42,57,"RT","right arrow"
8430 DATA 417,41,30,39,53,"UP","up arrow"
8440 DATA 417,17,30,42,53,"DN","down arrow"
8450 DATA 37,113,22,30,5,"F1","F1"
8460 DATA 37,89,22,33,5,"F2","F2"
8470 DATA 37,65,22,36,5,"F3","F3"
8480 DATA 37,41,22,39,5,"F4","F4"
8490 DATA 37,17,22,42,5,"F5","F5"
8510 DATA 65,89,46,33,9,"EDIT","EDIT (Tab)"
8520 DATA 385,113,62,30,49,"DELETE","DELETE"
8530 DATA 65,65,54,36,9,"CAPS","CAPS LOCK"
8540 DATA 449,89,30,33,57,"TV","TRUE VIDEO"
8550 DATA 449,65,30,36,57,"IV","INV VIDEO"
8560 DATA 97,17,30,42,13,"GR","GRAPH"
8570 DATA 129,17,38,42,17,"EXT","left EXTEND"
8580 DATA 289,17,30,42,37,"EX","right EXTEND"
8590 DATA 353,17,30,42,45,"SS","right SYM SHIFT"
8610 DATA 337,113,22,30,43,"-","minus"
8620 DATA 361,113,22,30,46,"=","equals"
8630 DATA 353,89,22,33,45,"[","["
8640 DATA 377,89,22,33,48,"]","]"
8650 DATA 401,89,46,33,52,"\","backslash"
8660 DATA 337,65,22,36,43,";","semicolon"
8670 DATA 361,65,22,36,46,"""","quote"
8680 DATA 297,41,22,39,38,",","comma"
8690 DATA 321,41,22,39,41,".","full stop"
8710 DATA 345,41,22,39,44,"/","slash"
8720 DATA 169,17,118,42,26,"SPACE","SPACE, a stock key"
8800 REM ---- stars ----
8810 DATA 20,300,95,310,170,285,260,160,330,190,390,230
8820 DATA 450,290,500,310,60,170,150,230,285,225,465,160
9000 REM ---- find the bytes that changed ----
9010 IF a<>o THEN LET m=a: LET w=o: LET o=a: LET n=0: GO SUB 9100
9020 IF b<>p THEN LET m=b: LET w=p: LET p=b: LET n=8: GO SUB 9100
9030 IF c<>q THEN LET m=c: LET w=q: LET q=c: LET n=16: GO SUB 9100
9040 IF d<>r THEN LET m=d: LET w=r: LET r=d: LET n=24: GO SUB 9100
9050 IF e<>s THEN LET s=e: LET n=28: LET g=NOT e: GO SUB 9200
9060 PRINT AT 44,23;a;" ";b;" ";c;" ";d;"         ": RETURN
9100 REM ---- bit by bit, until the two bytes agree ----
9110 IF m=w THEN RETURN
9120 LET g=m-2*INT (m/2): IF g<>w-2*INT (w/2) THEN GO SUB 9200
9130 LET m=INT (m/2): LET w=INT (w/2): LET n=n+1: GO TO 9110
9200 REM ---- key n, g=1 held: draw it, and say which it is ----
9210 RESTORE 8410+10*(n+INT (n/9)): READ kx,ky,kw,kt,kc,t$,m$
9220 LET z=20: IF n=28 THEN LET z=18
9230 LET h=22: IF g THEN LET z=21: LET h=0
9240 INK z: *BOX kx,ky,kw,22: PRINT AT kt,kc; PAPER z; INK h;t$
9250 INK 22: IF NOT g THEN RETURN
9260 PRINT AT 28,37;"                          "
9270 IF n<28 THEN PRINT AT 28,37; INK 21;"@key(";n;") ";m$: RETURN
9280 PRINT AT 28,37; INK 21;m$: RETURN
9990 REM the end: the program runs off its last line
