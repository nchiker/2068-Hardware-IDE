10 CLEAR 52999: LET n=13: LET r=65000: LET cd=53248
20 IF PEEK cd<>253 OR PEEK (cd+1)<>229 THEN LOAD ""CODE
30 *tape
40 BORDER 1: PAPER 7: INK 0: CLS : *keys 0: *speed
50 IF PEEK 65020<>84 OR PEEK 65021<>67 THEN GO TO 80
60 IF PEEK 65022=1 THEN LET i=9: LET v=2: LET m$="": ON ERR GO TO 9500: GO SUB 7100: GO TO 210
70 PRINT "Results from before are here."'"Keep them? y/n": GO SUB 9100: IF k$="y" THEN GO TO 900
80 FOR j=0 TO 31: POKE r+j,0: NEXT j: POKE 65020,84: POKE 65021,67
90 CLS : PRINT "BOARD CHECK"''"13 checks, one at a time."''"At each one:"'" ENTER  run it"'" s      skip it"'" q      results so far"''"Press a key.": GO SUB 9100: LET i=1
200 REM ---- one check: tell, run, record ----
205 CLS : PRINT "CHECK ";i;" OF ";n: PRINT : GO SUB 1000+i*100: PRINT ''"ENTER=run  s=skip  q=results"
206 GO SUB 9100: IF k$="s" THEN POKE r+i,3: GO TO 230
207 IF k$="q" THEN GO TO 900
208 IF k$<>CHR$ 13 THEN GO TO 206
209 LET v=2: LET m$="": ON ERR GO TO 9500: GO SUB 2500+i*500: ON ERR RESET
210 ON ERR RESET: *mode 0
212 *keys 0: BORDER 1: PAPER 7: INK 0: FLASH 0: CLS : POKE r+i,v
215 PRINT "CHECK ";i;": ";: GO SUB 9400: PRINT : IF m$<>"" THEN PRINT 'm$
220 PRINT ''"ENTER=next  r=again  q=results"
222 GO SUB 9100: IF k$="r" THEN GO TO 205
224 IF k$="q" THEN GO TO 900
226 IF k$<>CHR$ 13 THEN GO TO 222
230 LET i=i+1: IF i<=n THEN GO TO 205
900 REM ---- results ----
905 ON ERR RESET: *mode 0
907 CLS : PRINT "RESULTS"'
910 FOR i=1 TO n: PRINT i;TAB 3;: GO SUB 9300: PRINT TAB 25;: LET v=PEEK (r+i): GO SUB 9400: PRINT : NEXT i
920 LET p=0: LET f=0: FOR i=1 TO n: LET p=p+(PEEK (r+i)=1): LET f=f+(PEEK (r+i)=2): NEXT i
930 PRINT '"Pass ";p;"  Fail ";f;"  Other ";n-p-f
940 PRINT '"Number+ENTER: do that one again"'"0 then ENTER: stop"
950 INPUT j: IF j<0 OR j>n OR j<>INT j THEN GO TO 950
960 IF j>0 THEN LET i=j: GO TO 205
970 CLS : PRINT "Done. To come back: RUN": STOP
1100 PRINT "CPU SPEED"''"Reads the top speed the board"'"allows. It must be 8 times."'"No question asked.": RETURN
1200 PRINT "MODE 1: PRINT, PLOT, DRAW"''"LOOK FOR: text, a row of red"'"dots, a green line, a blue-green"'"V through a yellow circle, and"'"blue, purple and red blocks."'"Sharp, steady, no wrong dots,"'"each thing its own colour.": RETURN
1300 PRINT "MODE 2: PRINT, PLOT, DRAW"''"LOOK FOR: the same picture as"'"in mode 1. Sharp, steady, no"'"wrong dots.": RETURN
1400 PRINT "SPRITES: FLICKER, TEARING"''"LOOK FOR: 8 squares bouncing and"'"a tall bar sweeping sideways."'"They must stay whole and steady:"'"no flicker, the bar never in"'"two pieces, nothing left behind."'"A key ends it early.": RETURN
1500 PRINT "SPRITE OVERLAP (HIT)"''"Two sprites pass each other and"'"the machine is asked if they"'"touch. It checks every answer."'"Squares move behind, to load it.": RETURN
1600 PRINT "VIDEO DMA"''"Copies to and from the picture"'"memory and checks the bytes."'"LOOK FOR: two red bands, same"'"height, one under the other.": RETURN
1700 PRINT "LOST WRITES (SC3)"''"Writes to the picture while it"'"is busy and counts lost bytes."'"Colours flash for a few seconds:"'"that is normal.": RETURN
1800 PRINT "RAM DISK m:"''"Save, list, load, copy to the"'"card and back. Checks the bytes."'"It erases what is on m: now.": RETURN
1900 PRINT "m: SURVIVES NEW"''"You will be asked to type NEW"'"and then load this program."'"It comes back here by itself.": RETURN
2000 PRINT "TWO FILES ON THE CARD"''"Writes two card files at once,"'"then reads both back.": RETURN
2100 PRINT "CARD OUT AND IN AGAIN"''"You will pull the SD card out"'"while the machine is on, then"'"push it back.": RETURN
2200 PRINT "NEW KEYS (USB keyboard)"''"Hold each key asked for, then"'"let go. SPACE skips a key that"'"does nothing.": RETURN
2300 PRINT "MODES 3 TO 6: PRINT, PLOT"''"LOOK FOR: in each mode the text"'"and drawing stretched over the"'"whole picture, right colours, no"'"missing halves or stripes. FLASH"'"flashes. In mode 6 a small copy"'"appears, moves, grows back.": RETURN
3000 REM ---- 1 speed ----
3010 OUT 39,9: LET c=IN 47: *speed
3020 IF c=3 THEN LET v=1: LET m$="Top speed is 8 times."
3030 IF c<>3 THEN LET m$="Top speed code "+STR$ c+", want 3."+CHR$ 13+"Card: put a file SPEED.TXT"+CHR$ 13+"holding 8 in ROMS/CLASSICX,"+CHR$ 13+"then start the set again."
3040 RETURN
3500 LET md=1: GO SUB 9600: RETURN
4000 LET md=2: GO SUB 9600: RETURN
4500 REM ---- 4 sprites ----
4510 *mode 2
4520 *dma 254,2,304,0,256: *dma 254,1,304,256,256
4530 PRINT AT 0,0;"8 bounce, the bar sweeps.";AT 1,0;"Any key ends it."
4540 DIM s(16,4): FOR j=1 TO 8: LET s(j,1)=j*25: LET s(j,2)=10+j*15: LET s(j,3)=1+(j>4): LET s(j,4)=1+(j>2): *sprite j-1,s(j,1),s(j,2),0: NEXT j
4550 FOR j=9 TO 16: LET s(j,1)=0: LET s(j,2)=20+(j-9)*16: LET s(j,3)=4: LET s(j,4)=0: *sprite j-1,0,s(j,2),1: NEXT j
4560 FOR t=1 TO 600: *sprites s()
4562 OUT 39,100: REM wait until the chip has taken the new places
4564 LET q=IN 47: IF q-4*INT (q/4)>1 THEN GO TO 4564
4566 IF INKEY$<>"" THEN GO TO 4580
4570 NEXT t
4580 PRINT AT 20,0;"All steady? y/n  r=again": GO SUB 9200
4590 IF k$="r" THEN GO TO 4510
4600 IF k$="y" THEN LET v=1
4610 RETURN
5000 REM ---- 5 overlap ----
5010 *mode 2
5020 *dma 254,2,304,0,256: *dma 254,1,304,256,256: *dma 254,4,304,512,128: *dma 254,0,304,640,128
5030 PRINT AT 0,0;"Sprite overlap: checking..."
5040 DIM s(8,4): FOR j=1 TO 8: LET s(j,1)=j*28: LET s(j,2)=j*4: LET s(j,3)=2: LET s(j,4)=1: *sprite j+19,s(j,1),s(j,2),1: NEXT j
5050 *sprite 0,100,80,0: *sprite 1,100,80,1: LET bad=0: LET c=0
5060 FOR x=-20 TO 20: LET y=0: LET t=INT ((x+20)/10): IF t=1 THEN LET y=5
5062 IF t=2 THEN LET y=-9
5064 IF t=3 THEN LET y=15
5070 *sprite 1,100+x,80+y,1: *hit 60000,0,1: LET c=c+1: IF PEEK 60000<>(ABS x<16 AND ABS y<16) THEN LET bad=bad+1
5080 *sprites s(),20: PRINT AT 2,0;"answers ";c;"  wrong ";bad;"  ": NEXT x
5090 FOR y=-18 TO 18: *sprite 1,100,80+y,2: *hit 60000,0,1: LET c=c+1: IF PEEK 60000<>(y>=-15 AND y<=7) THEN LET bad=bad+1
5100 *sprites s(),20: PRINT AT 2,0;"answers ";c;"  wrong ";bad;"  ": NEXT y
5110 *sprite 1,100,80,1: *hide 1: *hit 60000,0,1: LET c=c+1: IF PEEK 60000<>0 THEN LET bad=bad+1
5120 IF bad=0 THEN LET v=1
5130 LET m$=STR$ c+" answers, "+STR$ bad+" wrong."
5140 PRINT AT 4,0;m$: PAUSE 150: RETURN
5500 REM ---- 6 video DMA ----
5510 *mode 2
5520 PRINT AT 0,0;"Video DMA": LET bad=0
5530 GO SUB 9800: *dma 255,61000,300,100,256: GO SUB 9700: *dma 300,100,255,61000,256: GO SUB 9750
5540 PRINT AT 1,0;"round trip: wrong ";bad
5550 *dma 254,2,259,1024,2560
5560 *dma 259,1024,260,512,2560
5570 LET w=0: FOR j=0 TO 9: GO SUB 9700: *dma 260,512+j*256,255,61000,256: FOR k=0 TO 255 STEP 5: IF PEEK (61000+k)<>2 THEN LET w=w+1
5580 NEXT k: NEXT j
5590 PRINT AT 2,0;"copied band: wrong ";w
5600 PRINT AT 19,0;"Two red bands, same height,";AT 20,0;"one under the other? y/n r=again": GO SUB 9200
5610 IF k$="r" THEN GO TO 5510
5620 IF bad=0 AND w=0 AND k$="y" THEN LET v=1
5630 LET m$="Bytes wrong: "+STR$ (bad+w)+CHR$ 13+"You said "+k$+"."
5640 RETURN
6000 REM ---- 7 lost writes ----
6010 IF PEEK 53248<>253 THEN LET m$="Code missing: LOAD again.": RETURN
6020 CLS : RANDOMIZE USR 53248: *speed
6030 LET a$="": LET b$="": FOR j=9 TO 13: LET a$=a$+SCREEN$ (0,j): LET b$=b$+SCREEN$ (2,j): NEXT j
6040 LET t$=SCREEN$ (2,19): LET c$=SCREEN$ (4,10)+SCREEN$ (4,17)
6050 LET m$="Lost: 1x "+a$+", 8x "+b$+CHR$ 13+"top code "+t$+" (3 is 8x)"+CHR$ 13+"fill test (want 11): "+c$
6060 IF a$="00000" AND b$="00000" AND t$="3" AND c$="11" THEN LET v=1
6070 PAUSE 100: RETURN
6500 REM ---- 8 RAM disk ----
6510 CLS : PRINT "RAM disk m:": LET bad=0: GO SUB 9800
6520 FORMAT "m:";64: SAVE "m:data"CODE 61000,256
6530 PRINT '"The files on m: now:": CAT "m:"
6540 GO SUB 9700: LOAD "m:data"CODE : GO SUB 9750: PRINT "m: load: wrong ";bad
6550 MOVE "m:data" TO "c:ownchk": ERASE "m:data": MOVE "c:ownchk" TO "m:back"
6560 GO SUB 9700: LOAD "m:back"CODE 61000: GO SUB 9750: PRINT "after card and back: wrong ";bad
6570 ERASE "c:ownchk"
6580 IF bad=0 THEN LET v=1
6590 LET m$="Bytes wrong: "+STR$ bad+".": PAUSE 200: RETURN
7000 REM ---- 9 m: and NEW ----
7010 LET bad=0: GO SUB 9800: FORMAT "m:";64: SAVE "m:keep"CODE 61000,256: POKE 65022,1
7020 CLS : PRINT "A file is on m: now."''"Type this, then ENTER:"'"   NEW"''"Then this, then ENTER:"'"   LOAD ";CHR$ 34;"c:check";CHR$ 34''"The check goes on by itself."
7030 ON ERR RESET: STOP
7100 POKE 65022,0: CLS : PRINT "Back after NEW. Reading m:"
7110 LET bad=0: GO SUB 9700: LOAD "m:keep"CODE : GO SUB 9750
7120 IF bad=0 THEN LET v=1
7130 LET m$="After NEW, bytes wrong: "+STR$ bad: RETURN
7500 REM ---- 10 two files ----
7505 ON ERR GO TO 7510: ERASE "c:ownone"
7510 ON ERR GO TO 7515: ERASE "c:owntwo"
7515 ON ERR GO TO 9500: CLS : PRINT "Writing two files at once"
7520 OPEN #4,"c:ownone": OPEN #5,"c:owntwo"
7530 FOR j=1 TO 20: PRINT #4;j: PRINT #5;100+j: NEXT j
7540 CLOSE #4: CLOSE #5
7550 PRINT "Reading them back": OPEN #4,"c:ownone": OPEN #5,"c:owntwo": LET bad=0
7560 FOR j=1 TO 20: INPUT #4;a: INPUT #5;b: LET bad=bad+(a<>j)+(b<>100+j): NEXT j
7570 CLOSE #4: CLOSE #5: ERASE "c:ownone": ERASE "c:owntwo"
7580 IF bad=0 THEN LET v=1
7590 LET m$="Lines wrong: "+STR$ bad+" of 40.": PRINT m$: PAUSE 100: RETURN
8000 REM ---- 11 card out ----
8010 CLS : PRINT "Wait 3 seconds, then PULL THE"'"SD CARD OUT. Then press ENTER."'"(s = skip)"
8015 GO SUB 9100: IF k$="s" THEN LET v=3: RETURN
8017 IF k$<>CHR$ 13 THEN GO TO 8015
8020 ON ERR GO TO 8040: CAT "c:"
8030 ON ERR GO TO 9500: LET m$="No report with card out."+CHR$ 13: GO TO 8050
8040 ON ERR GO TO 9500: LET m$="": PRINT '"Card out noticed, report ";PEEK 23739
8050 PRINT '"Now PUSH THE CARD BACK IN,"'"wait 2 seconds, press ENTER."
8055 GO SUB 9100: IF k$<>CHR$ 13 THEN GO TO 8055
8060 LET try=1: GO SUB 9800
8070 ON ERR GO TO 8150: *tape
8080 SAVE "c:ownchk"CODE 61000,256: GO SUB 9700: LOAD "c:ownchk"CODE
8090 LET bad=0: GO SUB 9750: ERASE "c:ownchk"
8100 ON ERR GO TO 9500
8110 IF bad=0 AND m$="" THEN LET v=1
8120 LET m$=m$+"Card back in, try "+STR$ try+CHR$ 13+"bytes wrong: "+STR$ bad: RETURN
8150 ON ERR GO TO 9500: IF try<3 THEN LET try=try+1: PAUSE 120: GO TO 8070
8160 LET m$=m$+"Card back in: still report "+STR$ PEEK 23739+CHR$ 13+"after 3 tries.": RETURN
8500 REM ---- 12 new keys ----
8510 CLS : *keys 1: LET bad=0: LET sk=0: RESTORE 8700: PRINT "Hold the key, then let go."'"SPACE skips."
8520 FOR k=0 TO 27: READ t$: LET g=INT (k/8): LET w=1: FOR j=1 TO k-8*g: LET w=w*2: NEXT j: POKE 23692,255: PRINT k;" ";t$;": ";
8530 IF INKEY$<>"" THEN GO TO 8530
8540 IF @key(k) THEN GO TO 8570
8550 IF INKEY$=" " THEN PRINT "skipped": LET sk=sk+1: GO TO 8610
8560 GO TO 8540
8570 OUT 39,32: LET p=IN 47: OUT 39,33: LET s=IN 47: OUT 39,34: LET u=IN 47: OUT 39,35: LET c=IN 47: REM the four key registers, read at once
8580 IF p=w*(g=0) AND s=w*(g=1) AND u=w*(g=2) AND c=w*(g=3) THEN PRINT "ok": GO TO 8600
8590 PRINT "BAD, more keys: ";p;" ";s;" ";u;" ";c: LET bad=bad+1
8600 IF @key(k) THEN GO TO 8600
8610 NEXT k
8620 *keys 0: IF bad=0 AND sk=0 THEN LET v=1
8630 LET m$="Wrong "+STR$ bad+", skipped "+STR$ sk+" of 28": PAUSE 100: RETURN
8700 DATA "left arrow","right arrow","up arrow","down arrow","F1","F2","F3","F4","F5","Tab (EDIT)","Backspace","Caps Lock","Page Up","Page Down","Windows key","left Alt","right Alt","right Ctrl","minus -","equals =","left bracket [","right bracket ]","backslash","semicolon ;","quote","comma ,","full stop .","slash /"
8800 LET ln=175-py: LET nl=1: IF md>4 THEN LET ln=2*ln: LET nl=2
8810 LET w=256: LET o=px: LET c2=1: LET e=17*want: IF md=4 OR md=6 THEN LET w=512: LET o=2*px: LET c2=2: LET e=want
8820 FOR z=0 TO nl-1: LET l=ln+z: LET pl=8192/w: LET at=(l-pl*INT (l/pl))*w
8830 *dma 256+INT (l/pl),at+o,255,61000,c2
8840 FOR h=61000 TO 60999+c2: IF PEEK h<>e THEN LET bad=bad+1
8850 NEXT h: NEXT z: RETURN
9000 REM ---- 13 modes 3 to 6 ----
9005 LET bad=0: FOR d=3 TO 6: LET md=d: *mode md: GO SUB 9610
9010 LET px=20: LET py=120: LET want=2: GO SUB 8800
9015 LET px=120: LET py=100: LET want=4: GO SUB 8800
9020 LET px=20: LET py=30: LET want=1: GO SUB 8800
9025 PRINT AT 4,0;"Picture memory: ";bad;" wrong": PAUSE 150
9030 POKE 23692,255: FOR j=1 TO 30: PRINT "scrolling line ";j: NEXT j: POKE 23692,255: LIST 9600: PAUSE 100
9035 CLS : PRINT AT 0,0; FLASH 1; BRIGHT 1;"FLASH BRIGHT": PRINT AT 2,0;"after CLS": PAUSE 150
9040 NEXT d
9045 *mode 6: PRINT AT 0,0;"small view, then moved": OUT 39,90: OUT 47,0: PAUSE 100: OUT 39,88: OUT 47,16: OUT 39,89: OUT 47,12: PAUSE 150: OUT 39,90: OUT 47,3: PAUSE 100
9050 *mode 0: PRINT AT 0,0;"MODE 0: the stock screen"
9055 PRINT AT 20,0;"All looked right? y/n r=again": GO SUB 9200
9060 IF k$="r" THEN GO TO 9005
9065 IF bad=0 AND k$="y" THEN LET v=1
9070 LET m$="Dots wrong: "+STR$ bad+". You said "+k$+".": RETURN
9100 REM ---- wait for one key ----
9110 IF INKEY$<>"" THEN GO TO 9110
9120 LET k$=INKEY$: IF k$="" THEN GO TO 9120
9130 RETURN
9200 GO SUB 9100: IF k$<>"y" AND k$<>"n" AND k$<>"r" THEN GO TO 9200
9210 RETURN
9300 RESTORE 9350: FOR j=1 TO i: READ t$: NEXT j: PRINT t$;: RETURN
9350 DATA "speed","mode 1 drawing","mode 2 drawing","sprites look","sprite overlap","video DMA","lost writes SC3","RAM disk m:","m: after NEW","two card files","card out and in","new keys","modes 3 to 6"
9400 IF v=1 THEN INK 4: PRINT "PASS";
9410 IF v=2 THEN INK 2: PRINT "FAIL";
9420 IF v=3 THEN PRINT "SKIP";
9430 IF v=0 THEN PRINT "-";
9440 INK 0: RETURN
9500 REM ---- an unexpected report inside a check ----
9510 LET e=PEEK 23739: LET el=PEEK 23736+256*PEEK 23737: ON ERR RESET
9520 *keys 0: LET v=2: LET m$="Stopped with report "+STR$ e+CHR$ 13+"in line "+STR$ el: GO TO 210
9600 REM ---- the drawing picture, mode md ----
9605 *mode md
9610 PRINT AT 0,0;"MODE ";md;": text by PRINT": PRINT AT 2,0;"ABCDEFGHIJ abcdefgh 0123456789"
9620 INK 2: FOR x=20 TO 230 STEP 10: PLOT x,120: PLOT x+1,120: NEXT x
9630 INK 4: PLOT 20,100: DRAW 210,0: INK 5: PLOT 20,95: DRAW 100,-60: DRAW 100,60
9640 INK 6: CIRCLE 128,60,30
9650 INK 1: PRINT AT 18,2;CHR$ 143;CHR$ 143: INK 3: PRINT AT 18,6;CHR$ 143;CHR$ 143: INK 2: PRINT AT 18,10;CHR$ 143;CHR$ 143
9660 INK 0: PAUSE 10
9662 IF md>2 THEN RETURN
9665 LET bad=0
9670 LET px=20: LET py=120: LET want=2: GO SUB 9900
9675 LET px=120: LET py=100: LET want=4: GO SUB 9900
9680 LET px=20: LET py=30: LET want=1: GO SUB 9900
9685 IF bad=0 THEN PRINT AT 4,0;"Picture memory: PASS"
9687 IF bad>0 THEN PRINT AT 4,0;"Picture memory: FAIL ";bad
9690 PRINT AT 20,0;"Looks right? y/n  r=draw again": GO SUB 9200
9692 IF k$="r" THEN GO TO 9605
9694 IF bad=0 AND k$="y" THEN LET v=1
9696 LET m$="Dots wrong: "+STR$ bad+". You said "+k$+".": RETURN
9700 FOR q=61000 TO 61255: POKE q,0: NEXT q: RETURN
9750 FOR q=0 TO 255: LET x=q*7+3: IF PEEK (61000+q)<>x-256*INT (x/256) THEN LET bad=bad+1
9760 NEXT q: RETURN
9800 FOR q=0 TO 255: LET x=q*7+3: POKE 61000+q,x-256*INT (x/256): NEXT q: RETURN
9900 LET ln=175-py: LET w=256: IF md=1 THEN LET w=128
9910 LET pl=8192/w: LET at=(ln-pl*INT (ln/pl))*w
9920 IF md=2 THEN LET at=at+px
9930 IF md=1 THEN LET at=at+INT (px/2)
9940 *dma 256+INT (ln/pl),at,255,61000,1
9950 LET b=PEEK 61000
9960 IF md=1 THEN IF px=2*INT (px/2) THEN LET b=INT (b/16)
9970 IF md=1 THEN IF px<>2*INT (px/2) THEN LET b=b-16*INT (b/16)
9980 IF b<>want THEN LET bad=bad+1
9990 RETURN
