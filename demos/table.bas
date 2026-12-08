10 REM Big table: *store and *fetch keep a table in added memory
20 GO TO 100
30 REM the loops sit early: BASIC finds early lines sooner
40 FOR c=1 TO 16: LET n$(8 TO 10)=e$(c): *store 0,s,n$
50 LET s=s+32: NEXT c: RETURN
60 FOR s=0 TO 8160 STEP 32: *store k,s,q$: NEXT s: RETURN
70 LET f=@FRAMES: FOR s=0 TO 3168 STEP 32: *fetch 0,s,n$
80 NEXT s: LET f=@FRAMES-f: RETURN
100 REM ---- the screen ----
110 BORDER 0: PAPER 0: INK 7: BRIGHT 1: CLS
120 LET b$="                                "
130 PRINT AT 0,0;INVERSE 1;"   A TABLE BIGGER THAN BASIC    "
140 LET c$="Making the parts of the names": GO SUB 9000
200 REM ---- BASIC keeps only the parts, and one record ----
210 DIM p$(6,4): DIM m$(16,3): DIM e$(16,3)
220 DIM k$(16,12): DIM d$(16,7): DIM n$(32): DIM t$(8,32)
230 RESTORE 8000: FOR i=1 TO 6: READ p$(i): NEXT i
240 FOR i=1 TO 16: READ m$(i),e$(i),k$(i),d$(i): NEXT i
300 REM ---- why: the table does not fit ----
310 PRINT AT 2,0;"BASIC has ";INK 6;FREE;INK 7;" bytes free."
320 PRINT AT 3,0;"A catalogue of 1536 stars, 32"
330 PRINT AT 4,0;"letters each, is ";INK 6;"49152";INK 7;" bytes."
340 FOR i=0 TO 5: LET v=1: GO SUB 9200: NEXT i
350 PRINT AT 8,0;INK 5;"6 banks of added memory, 8K each"
360 PRINT AT 20,2;PAPER 1;" empty ";PAPER 0;"  ";
370 PRINT PAPER 6;INK 0;" current ";PAPER 0;"  ";
380 PRINT PAPER 4;INK 0;" filled ": PAUSE 150
400 REM ---- bank 0: make a star in BASIC, then *store it ----
410 LET c$="Filling: *store sends a record": GO SUB 9000
420 PRINT AT 10,0;"DIM n$(32): one star in BASIC"
430 PRINT AT 11,0;INK 5;"*store 0,address,n$"
440 LET i=0: LET v=6: GO SUB 9200: LET n$( TO 4)=p$(1): LET s=0
450 FOR b=1 TO 16: LET n$(5 TO 7)=m$(b): LET n$(13 TO 24)=k$(b)
460 LET n$(26 TO )=d$(b): GO SUB 40
470 PRINT AT 13,0;"star ";16*b-1
480 PRINT AT 14,0;PAPER 1;n$;: NEXT b
500 REM ---- the other banks: copy bank 0, change the starts ----
510 LET v=4: LET i=0: GO SUB 9200
520 LET c$="Copying: *dma, then *store": GO SUB 9000
530 PRINT AT 16,0;"Banks 1-5: *dma copies bank 0,"
540 PRINT AT 17,0;"then *store changes each name."
550 PRINT AT 18,0;INK 5;"*store k,address,q$": PAUSE 100
560 FOR k=1 TO 5: LET i=k: LET v=6: GO SUB 9200: LET q$=p$(k+1)
570 *dma 0,0,k,0,8192: GO SUB 60
580 LET i=k: LET v=4: GO SUB 9200: NEXT k
590 LET c$="All 1536 are in added memory": GO SUB 9000: PAUSE 100
600 REM ---- find any star: work out where it is ----
610 FOR i=10 TO 19: PRINT AT i,0;b$: NEXT i
620 LET c$="Ask for a star: *fetch brings it": GO SUB 9000
630 PRINT AT 10,0;"Star r is in bank k:"
640 PRINT AT 11,1;INK 5;"k=INT (r/256)"
650 PRINT AT 12,1;INK 5;"*fetch k,32*(r-256*k),n$"
660 LET old=0
670 FOR q=1 TO 12: LET r=INT (RND*1536): LET k=INT (r/256)
680 LET i=old: LET v=4: GO SUB 9200
690 LET i=k: LET v=6: GO SUB 9200: LET old=k
700 REM ---- the card: all of it came from that bank ----
710 *fetch k,32*(r-256*k),n$
720 PRINT AT 14,0;PAPER 1;b$;AT 14,1;PAPER 1;"star ";r;" in bank ";k
730 PRINT AT 15,0;PAPER 1;b$;AT 15,1;PAPER 1;INK 6;n$( TO 10)
740 PRINT AT 16,0;PAPER 1;b$;AT 16,1;PAPER 1;n$(13 TO )
750 PAUSE 50: NEXT q
800 REM ---- a whole page: eight records in one *fetch ----
810 FOR i=10 TO 19: PRINT AT i,0;b$: NEXT i
820 LET c$="t$() takes 8 rows at once": GO SUB 9000
830 PRINT AT 10,0;"DIM t$(8,32), then"
840 PRINT AT 11,0;INK 5;"*fetch k,address,t$()"
850 FOR q=1 TO 6: LET r=INT (RND*192)*8: LET k=INT (r/256)
860 LET i=old: LET v=4: GO SUB 9200
870 LET i=k: LET v=6: GO SUB 9200: LET old=k
880 *fetch k,32*(r-256*k),t$()
890 FOR i=1 TO 8: PRINT AT 11+i,0;PAPER i-2*INT (i/2);t$(i): NEXT i
900 REM ---- hold each page long enough to read ----
910 PAUSE 70: NEXT q
1000 REM ---- how fast from BASIC? 100 records, timed ----
1010 LET c$="Timing 100 *fetch...": GO SUB 9000
1020 GO SUB 70
1030 LET g=INT (100*60/f)
1060 LET i=old: LET v=4: GO SUB 9200
1070 FOR i=10 TO 19: PRINT AT i,0;b$: NEXT i
1080 PRINT AT 11,0;INK 6;g;" records a second"
1090 PRINT AT 12,0;"fetched by a BASIC FOR loop."
1100 REM ---- what it showed ----
1110 PRINT AT 14,0;"BASIC held one star at a time;"
1120 PRINT AT 15,0;"the table stayed outside it."
1200 REM ---- the end ----
1210 LET c$="Type LIST to see how": GO SUB 9000
1220 GO TO 9990
8000 REM ---- the names: 6 starts, then 16 sets ----
8010 DATA "Vega","Mira","Atla","Rige","Capa","Dene"
8020 DATA "lon","ia","red giant","4 ly","mar","on","blue giant","12 ly"
8030 DATA "tos","us","white dwarf","25 ly","vex","ar","red dwarf","37 ly"
8040 DATA "nir","is","yellow star","48 ly","dal","a","orange star","61 ly"
8050 DATA "sul","or","supergiant","79 ly","ren","en","twin stars","90 ly"
8060 DATA "kap","ix","variable","104 ly","bel","um","neutron star","150 ly"
8070 DATA "tor","ai","brown dwarf","212 ly","mon","et","white star","300 ly"
8080 DATA "zel","ul","blue dwarf","415 ly","ari","os","new star","520 ly"
8090 DATA "oph","ys","triple star","777 ly","qua","el","old star","999 ly"
9000 REM ---- the caption c$ on row 21 ----
9010 PRINT AT 21,0;b$;AT 21,0;c$;
9020 RETURN
9200 REM ---- bank box i in colour v ----
9210 PRINT AT 6,5*i+1;PAPER v;INK 7*(v<4);" ";i;"  "
9220 RETURN
9990 REM the end: the program runs off its last line
