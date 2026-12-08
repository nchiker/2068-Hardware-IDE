10 REM Added memory: banks behind one slot, then a big table
20 GO TO 100
30 REM the loops sit early: BASIC finds early lines sooner
40 FOR c=1 TO 16: LET n$(8 TO 10)=e$(c): *store 0,s,n$
50 LET s=s+32: NEXT c: RETURN
60 FOR s=0 TO 8160 STEP 32: *store k,s,q$: NEXT s: RETURN
70 LET f=@FRAMES: FOR s=0 TO 3168 STEP 32: *fetch 0,s,n$
80 NEXT s: LET f=@FRAMES-f: RETURN
100 REM ---- names ----
110 CLEAR 40959: LET window=40960
120 LET select=39: LET data=47: LET slotfive=21
130 OUT select,24: LET banks=IN data
140 LET shown=banks: IF shown>16 THEN LET shown=16
150 LET where=-1
200 REM ---- the 2068 sees 64K as 8 slots (s = slot) ----
210 BORDER 1: PAPER 1: INK 7: BRIGHT 0: CLS
220 PRINT AT 0,0;INVERSE 1;"                                "
230 PRINT AT 0,1;INVERSE 1;"ADDED MEMORY: ";banks;" BANKS OF 8K"
240 LET c$="The Z80 sees 64K: 8 slots of 8K": GO SUB 9000
250 RESTORE 8010: FOR s=0 TO 7
260 READ n$
270 PRINT AT 3,4*s;PAPER 7;INK 0;" ";s;" ";AT 4,4*s;n$
280 NEXT s
290 PRINT AT 5,0;INK 6;"0K  8K  16K 24K 32K 40K 48K 56K ": PAUSE 150
300 REM ---- added memory: 16 banks of 8K (b = bank) ----
310 LET c$="Added: "+STR$ banks+" x 8K = "+STR$ (banks*8)+"K"
320 GO SUB 9000
330 FOR b=0 TO shown-1
340 LET bank=b: LET colour=0: GO SUB 9400
350 NEXT b
360 PAUSE 150
400 REM ---- slot 5 is a window on one bank ----
410 LET c$="Slot 5 is a window on one bank": GO SUB 9000
420 PRINT AT 3,20;PAPER 6;INK 0;" 5 ";AT 4,20;"RAM"
430 OUT select,slotfive: OUT data,0
440 LET bank=0: GO SUB 9100
450 PRINT AT 17,0;INK 6;"OUT 39,21: OUT 47,0": PAUSE 150
500 REM ---- a colour into every bank (b = bank) ----
510 LET c$="OUT 47,bank picks the bank": GO SUB 9000
520 FOR b=0 TO shown-1
530 OUT select,slotfive: OUT data,b
540 LET colour=2+b-6*INT (b/6): POKE window,colour
550 LET bank=b: GO SUB 9100: GO SUB 9400
560 PRINT AT 17,0;INK 6;"OUT 47,";b;"                "
570 PRINT AT 18,0;INK 6;"POKE 40960,";colour;"        "
580 PAUSE 15
590 NEXT b
600 REM ---- hold the finished banks ----
610 PAUSE 60
700 REM ---- one address, 16 different bytes (t = try) ----
710 LET c$="One address, 16 different bytes": GO SUB 9000
720 FOR t=1 TO 14
730 LET bank=INT (RND*shown)
740 OUT select,slotfive: OUT data,bank
750 LET colour=PEEK window
760 GO SUB 9100
770 GO SUB 9300: GO SUB 9500
780 PAUSE 40
790 NEXT t
800 REM ---- give slot 5 back ----
810 LET c$="OUT 47,255: the 2068 as it was": GO SUB 9000
820 OUT select,slotfive: OUT data,255
830 LET linebank=where: GO SUB 9200: LET where=-1
840 PRINT AT 3,20;PAPER 7;INK 0;" 5 ";AT 4,20;"RAM"
850 LET colour=1: GO SUB 9300
860 PRINT AT 17,0;INK 6;"OUT 47,255            "
870 PRINT AT 18,0;"slot 5 is stock RAM again  ": PAUSE 150
880 LET c$=STR$ banks+" banks of 8K behind one slot"
890 GO SUB 9000: PAUSE 200
900 REM ---- next: the banks hold a table ----
910 LET c$="Next: a table bigger than BASIC": GO SUB 9000
920 PAUSE 120
930 CLEAR PEEK 23675+256*PEEK 23676-1: REM all of BASIC's memory
1000 REM ---- BASIC keeps only the parts, and one record ----
1010 LET b$="                                "
1020 OUT 39,24: LET w=IN 47: CLS
1030 PRINT AT 0,0;INVERSE 1;"   A TABLE BIGGER THAN BASIC    "
1040 LET c$="Making the parts of the names": GO SUB 9000
1050 DIM p$(6,4): DIM m$(16,3): DIM e$(16,3)
1060 DIM k$(16,12): DIM d$(16,7): DIM n$(32): DIM t$(8,32)
1070 RESTORE 8100: FOR i=1 TO 6: READ p$(i): NEXT i
1080 FOR i=1 TO 16: READ m$(i),e$(i),k$(i),d$(i): NEXT i
1100 REM ---- why: the table does not fit in BASIC ----
1110 PRINT AT 2,0;"BASIC has ";INK 6;FREE;INK 7;" bytes free."
1120 PRINT AT 3,0;"A catalogue of 1536 stars, 32"
1130 PRINT AT 4,0;"letters each, is ";INK 6;"49152";INK 7;" bytes."
1140 FOR i=0 TO 15: LET v=0: GO SUB 9600: NEXT i
1150 PRINT AT 8,0;INK 5;"It goes in banks 0 to 5 of ";w
1160 PRINT AT 20,2;PAPER 0;" empty ";PAPER 1;"  ";
1170 PRINT PAPER 6;INK 0;" current ";PAPER 1;"  ";
1180 PRINT PAPER 4;INK 0;" filled ": PAUSE 150
1200 REM ---- bank 0: make a star in BASIC, then *store it ----
1210 LET c$="Filling: *store sends a record": GO SUB 9000
1220 PRINT AT 10,0;"DIM n$(32): one star in BASIC"
1230 PRINT AT 11,0;INK 5;"*store 0,address,n$"
1240 LET i=0: LET v=6: GO SUB 9600: LET n$( TO 4)=p$(1): LET s=0
1250 FOR b=1 TO 16: LET n$(5 TO 7)=m$(b): LET n$(13 TO 24)=k$(b)
1260 LET n$(26 TO )=d$(b): GO SUB 40
1270 PRINT AT 13,0;"star ";16*b-1
1280 PRINT AT 14,0;PAPER 0;n$;: NEXT b
1300 REM ---- the other banks: copy bank 0, change the starts ----
1310 LET v=4: LET i=0: GO SUB 9600
1320 LET c$="Copying: *dma, then *store": GO SUB 9000
1330 PRINT AT 16,0;"Banks 1-5: *dma copies bank 0,"
1340 PRINT AT 17,0;"then *store changes each name."
1350 PRINT AT 18,0;INK 5;"*store k,address,q$": PAUSE 100
1360 FOR k=1 TO 5: LET i=k: LET v=6: GO SUB 9600: LET q$=p$(k+1)
1370 *dma 0,0,k,0,8192: GO SUB 60
1380 LET i=k: LET v=4: GO SUB 9600: NEXT k
1390 LET c$="All 1536 are in added memory": GO SUB 9000: PAUSE 100
1400 REM ---- find any star: work out where it is ----
1410 FOR i=10 TO 19: PRINT AT i,0;b$: NEXT i
1420 LET c$="Ask for a star: *fetch brings it": GO SUB 9000
1430 PRINT AT 10,0;"Star r is in bank k:"
1440 PRINT AT 11,1;INK 5;"k=INT (r/256)"
1450 PRINT AT 12,1;INK 5;"*fetch k,32*(r-256*k),n$"
1460 LET old=0
1470 FOR q=1 TO 12: LET r=INT (RND*1536): LET k=INT (r/256)
1480 LET i=old: LET v=4: GO SUB 9600
1490 LET i=k: LET v=6: GO SUB 9600: LET old=k
1500 REM ---- the card: all of it came from that bank ----
1510 *fetch k,32*(r-256*k),n$
1520 PRINT AT 14,0;PAPER 0;b$;AT 14,1;PAPER 0;"star ";r;" in bank ";k
1530 PRINT AT 15,0;PAPER 0;b$;AT 15,1;PAPER 0;INK 6;n$( TO 10)
1540 PRINT AT 16,0;PAPER 0;b$;AT 16,1;PAPER 0;n$(13 TO )
1550 PAUSE 50: NEXT q
1600 REM ---- a whole page: eight records in one *fetch ----
1610 FOR i=10 TO 19: PRINT AT i,0;b$: NEXT i
1620 LET c$="DIM t$(8,32): 8 rows at once": GO SUB 9000
1640 PRINT AT 10,0;INK 5;"*fetch k,address,t$()"
1650 FOR q=1 TO 6: LET r=INT (RND*192)*8: LET k=INT (r/256)
1660 LET i=old: LET v=4: GO SUB 9600
1670 LET i=k: LET v=6: GO SUB 9600: LET old=k
1680 *fetch k,32*(r-256*k),t$()
1690 FOR i=1 TO 8: PRINT AT 10+i,0;PAPER i-2*INT (i/2);t$(i): NEXT i
1700 REM ---- hold each page long enough to read ----
1710 PAUSE 70: NEXT q
1800 REM ---- how fast from BASIC? 100 records, timed ----
1810 LET c$="Timing 100 *fetch...": GO SUB 9000
1820 GO SUB 70: LET g=INT (100*60/f)
1830 LET i=old: LET v=4: GO SUB 9600
1840 FOR i=10 TO 19: PRINT AT i,0;b$: NEXT i
1850 PRINT AT 11,0;INK 6;g;" records a second"
1860 PRINT AT 12,0;"fetched by a BASIC FOR loop."
1870 PRINT AT 14,0;"BASIC held one star at a time;"
1880 PRINT AT 15,0;"the table stayed outside it."
1900 REM ---- the end ----
1910 LET c$="Type LIST to see how": GO SUB 9000
1920 GO TO 9990
8000 REM ---- what each slot holds ----
8010 DATA "ROM","ROM","RAM","RAM","RAM","RAM","RAM","RAM"
8100 REM ---- the table: 6 starts, then 16 sets ----
8110 DATA "Vega","Mira","Atla","Rige","Capa","Dene"
8120 DATA "lon","ia","red giant","4 ly","mar","on","blue giant","12 ly"
8130 DATA "tos","us","white dwarf","25 ly","vex","ar","red dwarf","37 ly"
8140 DATA "nir","is","yellow star","48 ly","dal","a","orange star","61 ly"
8150 DATA "sul","or","supergiant","79 ly","ren","en","twin stars","90 ly"
8160 DATA "kap","ix","variable","104 ly","bel","um","neutron star","150 ly"
8170 DATA "tor","ai","brown dwarf","212 ly","mon","et","white star","300 ly"
8180 DATA "zel","ul","blue dwarf","415 ly","ari","os","new star","520 ly"
8190 DATA "oph","ys","triple star","777 ly","qua","el","old star","999 ly"
9000 REM ---- the caption c$ on row 21 ----
9010 PRINT AT 21,0;"                                ";AT 21,0;c$;
9020 RETURN
9100 REM ---- move the line from slot 5 to bank ----
9110 IF where>=0 THEN LET linebank=where: GO SUB 9200
9120 LET linebank=bank: GO SUB 9200
9130 LET where=bank
9140 RETURN
9200 REM ---- draw, or rub out, the line to bank linebank ----
9210 OVER 1: INK 6
9220 PLOT 172,127: DRAW 0,-44: DRAW 16*linebank+8-172,0: DRAW 0,-11
9230 OVER 0: INK 7
9240 RETURN
9300 REM ---- the readout box, in paper colour ----
9310 FOR r=7 TO 9
9320 PRINT AT r,0;PAPER colour;"                  "
9330 NEXT r
9340 RETURN
9400 REM ---- bank box: number in it, paper colour ----
9410 PRINT AT 13,2*bank;PAPER colour;INK 0;"  ";AT 14,2*bank;"  "
9420 PRINT AT 13,2*bank+(bank<10);PAPER colour;INK 7*(colour=0);bank
9430 RETURN
9500 REM ---- what PEEK 40960 gave, in words ----
9510 PRINT AT 8,1;PAPER colour;INK 0;"PEEK 40960 = ";colour
9520 PRINT AT 9,1;PAPER colour;INK 0;"from bank ";bank
9530 PRINT AT 17,0;INK 6;"OUT 47,";bank;"                "
9540 PRINT AT 18,0;"PEEK 40960 reads ";colour;"        "
9550 RETURN
9600 REM ---- the table's 16 banks: box i in colour v ----
9610 LET y=6+(i>7): LET x=4*i-32*(i>7)
9620 PRINT AT y,x;PAPER v;"   ";AT y,x+(i<10);INK 7*(v<4);i
9630 RETURN
9990 REM the end: the program runs off its last line
