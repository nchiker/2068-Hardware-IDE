10 REM Speed: *speed n and the slow door
20 BORDER 0: PAPER 0: INK 7: CLS
100 REM ---- what the panel allows ----
110 LET t=@MAX: LET t=(t>1)+(t>2)+(t>4)
120 PRINT "SPEED: *speed 1, 2, 4 or 8"
130 PRINT : PRINT "@frames times a loop: 60 a sec."
140 PRINT "Fewer frames = faster."
150 PRINT "@max says top speed: ";@MAX;"x"
160 IF t>0 THEN GO TO 200
170 PRINT AT 6,0;"The top speed here is 1x."
180 PRINT AT 8,0;"In the browser lab you can set"
190 PRINT AT 9,0;"Processor to 8x and run again.": GO TO 700
200 REM ---- the same loop at each speed ----
210 LET m=1
220 FOR s=0 TO t
230 *speed m: FOR i=1 TO 1: NEXT i: REM i is made before f
240 LET f=@FRAMES
250 FOR i=1 TO 300: NEXT i
260 LET f=@FRAMES-f
270 INK 7: PRINT AT 6+s*2,0;m;"x"; AT 6+s*2,14;f;" frames"
280 INK 2+s: LET m=m*2
290 FOR k=0 TO 3: PLOT 24,122-s*16+k: DRAW f*.7,0: NEXT k: NEXT s
400 REM ---- the same BEEP at each speed ----
410 INK 7: PRINT AT 15,0;"BEEP 0.3,0 at each speed:"
420 LET m=1
430 FOR s=0 TO t
440 *speed m
450 PRINT AT 16,s*8;m;"x": BEEP .3,0
460 LET m=m*2
470 NEXT s
500 REM ---- why it sounds the same ----
510 *speed
520 PRINT AT 18,0;"The note is the same: the ROM's"
530 PRINT AT 19,0;"BEEP loop runs at 1x (the slow"
540 PRINT AT 20,0;"door), and so does tape SAVE."
550 PRINT AT 21,0;"Your own loops run fast."
700 REM ---- end ----
710 *speed
