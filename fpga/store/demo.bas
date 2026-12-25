10 CLEAR 32767: BORDER 1: PAPER 1: INK 7: CLS
20 PRINT "THE SD CARD AT WORK": PRINT
30 PRINT "c: is the folder FILES on the"
40 PRINT "card. SAVE and LOAD use it like"
50 PRINT "a tape, with no tape."
60 PRINT : PRINT "First, a picture is drawn and"
70 PRINT "saved as c:card.": PAUSE 300: CLS
80 FOR i=1 TO 6: INK i+1: CIRCLE 38+i*26,96,30: NEXT i
90 INK 7: PRINT AT 1,6;"DRAWN, THEN SAVED"
100 SAVE "c:card" SCREEN$
110 PRINT AT 20,2;"Saved. Clearing the screen.": PAUSE 180: CLS
120 LOAD "c:card" SCREEN$
130 PRINT AT 20,2;"Read back from the card.   ": PAUSE 300
200 REM ---- the speed test: 16K written, read and compared ----
210 CLS : PRINT "SPEED: 16384 BYTES": PRINT
220 LET s=PEEK 23672+256*PEEK 23673+65536*PEEK 23674
230 SAVE "c:speed" CODE 0,16384
240 LET w=PEEK 23672+256*PEEK 23673+65536*PEEK 23674-s
250 LET s=PEEK 23672+256*PEEK 23673+65536*PEEK 23674
260 LOAD "c:speed" CODE 32768
270 LET r=PEEK 23672+256*PEEK 23673+65536*PEEK 23674-s
280 VERIFY "c:speed" CODE 0
290 PRINT : PRINT "Write: ";w;" frames, ";INT (9600/w)/10;" K/s"
300 PRINT "Read:  ";r;" frames, ";INT (9600/r)/10;" K/s"
310 PRINT : PRINT "Compared with the original: same."
320 PRINT : PRINT "The files stay on the card."
330 PRINT "CAT shows them."
