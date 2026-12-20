10 REM The gateway: two ports, 256 registers, and the * words
20 GO TO 100
100 REM ---- names ----
110 LET select=39: LET data=47: LET fills=500: LET stamp=0
120 BORDER 1: PAPER 1: INK 7: BRIGHT 0: CLS
130 PRINT AT 0,0;INVERSE 1;"                                "
140 PRINT AT 0,1;INVERSE 1;"THE GATEWAY: 2 PORTS, 256 REGS"
200 REM ---- page 1: the signature and the version ----
210 LET c$="Port 39 picks a register": GO SUB 9000
220 PRINT AT 3,0;"OUT 39,0 : PRINT IN 47"
230 OUT select,0: LET v=IN data
240 PRINT AT 4,0;INK 6;"  the answer is ";v;" = ";CHR$ v
250 PRINT AT 6,0;"Register 0 is a name tag: 76 = L"
260 PRINT AT 7,0;"for the Lab's gateway."
270 PAUSE 150
300 REM ---- page 2: the parts byte, in words ----
310 LET c$="Register 4 says what is fitted": GO SUB 9000
320 OUT select,4: LET p=IN data
330 PRINT AT 9,0;"OUT 39,4 : PRINT IN 47 = ";p
340 RESTORE 8010
350 REM p is the byte, b the bit, n$ the part
360 FOR b=0 TO 7
370 READ n$
380 LET f=INT (p/(2^b))-2*INT (p/(2^(b+1)))
390 PRINT AT 11+b,2;n$;
410 IF f THEN PRINT INK 4;"FITTED": GO TO 430
420 PRINT INK 2;"NOT FITTED"
430 NEXT b
440 PAUSE 250
500 REM ---- page 3: one word does the work ----
510 CLS : PRINT AT 0,0;INVERSE 1;"                                "
520 PRINT AT 0,1;INVERSE 1;"ONE WORD, ONE STATEMENT"
530 LET c$="*fill paints the screen": GO SUB 9000
540 PRINT AT 3,0;"*fill 2 paints it red."
550 PRINT AT 4,0;"BASIC sees only the word;"
560 PRINT AT 5,0;"the gateway does the rest."
570 PAUSE 100
580 REM c is the colour 0 to 7 (attribute INK 0, PAPER c)
590 FOR c=0 TO 7
610 *fill c*8
620 PAUSE 12
630 NEXT c
640 BORDER 1: PAPER 1: INK 7: CLS
700 REM ---- page 4: a word whose part is not here ----
710 PRINT AT 0,0;INVERSE 1;"                                "
720 PRINT AT 0,1;INVERSE 1;"A PART THAT IS NOT FITTED"
730 LET c$="*put needs added memory": GO SUB 9000
740 PRINT AT 3,0;"*put 1 stores a byte in memory."
750 PRINT AT 4,0;"Try it, and catch the error:"
760 ON ERR GO TO 790
770 *put 1
780 STOP
790 PRINT AT 6,0;INK 2;"Error caught: no such device."
810 PRINT AT 7,0;"Memory: NOT FITTED here."
820 PAUSE 200
900 REM ---- page 5: the speed test ----
910 CLS : PRINT AT 0,0;INVERSE 1;"                                "
920 PRINT AT 0,1;INVERSE 1;"HOW FAST IS A WORD?"
930 LET c$="PAUSE 1 first, then 500 fills": GO SUB 9000
940 PRINT AT 3,0;"PAUSE 1 lines us up with a frame"
950 PRINT AT 4,0;"so every run measures the same."
960 PAUSE 1
970 LET stamp=PEEK 23672+256*PEEK 23673
980 FOR i=1 TO fills
990 *fill 40
1010 NEXT i
1020 LET frames=PEEK 23672+256*PEEK 23673-stamp
1030 PRINT AT 7,0;INK 6;fills;" fills took ";frames;" frames"
1040 PRINT AT 9,0;"That is ";INT (frames*20/fills*10)/10;" ms each."
1050 LET c$="Done. Any key lists the program": GO SUB 9000
1060 PAUSE 0
1070 STOP
8000 REM ---- the parts, one name a bit ----
8010 DATA "BIT 0 MEMORY     ","BIT 1 VIDEO      ","BIT 2 SOUND      ","BIT 3 KEYBOARD   "
8020 DATA "BIT 4 DMA        ","BIT 5 PINS,CLOCK ","BIT 6 * COMMANDS ","BIT 7 STORAGE    "
9000 REM ---- the caption c$ on row 21 ----
9010 PRINT AT 21,0;"                                ";AT 21,0;c$;
9020 RETURN
