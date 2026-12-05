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
890 GO SUB 9000: GO TO 9990
8000 REM ---- what each slot holds ----
8010 DATA "ROM","ROM","RAM","RAM","RAM","RAM","RAM","RAM"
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
9990 REM the end: the program runs off its last line
