REM APPDEMO - the sample app for the card (FILES/DEMO.APP).
REM It was compiled on a PC; the board only loads it and runs it.
REM Any key stops the colours.
SPEED MAXSPEED()
MODE 2
BORDER 0 : PAPER 0 : INK 7 : CLS
DIM sn(64)
FOR i = 0 TO 63
  sn(i) = SIN(i * 360 / 64)
NEXT i
FOR i = 0 TO 63
  CALL hue(i, 0)
NEXT i
AT 0, 9 : PRINT "THIS IS AN APP"
AT 1, 2 : PRINT "No editor. Already compiled."
REM each ring twice, one dot apart, so that no holes are left
FOR r = 52 TO 1 STEP -1
  INK 80 + MOD(r, 64)
  CIRCLE 128, 80, r
  CIRCLE 129, 80, r
NEXT r
INK 7
AT 17, 0 : PRINT "256 colours: the rings are drawn"
AT 18, 0 : PRINT "once, only the palette changes."
AT 19, 0 : PRINT "Three voices: the sound chip."
PLAY "T120 O5 V12 3cegCbgdgaceagecg))", "O3 V10 7c7g7a7e))", "O4 V8 7e7d7c7c))"
REM a file on c: (the card's FILES folder) keeps the count
h = OPEN("APPRUNS.TXT", "a")
FPRINT h, "run"
CLOSE h
n = 0
h = OPEN("APPRUNS.TXT", "r")
REPEAT rd
  IF FEOF(h) THEN EXIT rd
  a$ = FLINE$(h)
  n = n + 1
END REPEAT rd
CLOSE h
AT 20, 0 : PRINT "A file on c: says this is run "; n
AT 22, 0 : PRINT "Any key: stop."
k$ = INKEY$()
t0 = FRAMES()
p = 0
REPEAT spin
  p = p + 1
  FOR i = 0 TO 63
    CALL hue(i, p)
  NEXT i
  IF INKEY$() <> "" THEN EXIT spin
  IF MOD(FRAMES() - t0 + 65536, 65536) > 900 THEN EXIT spin
END REPEAT spin
PLAY ""
AT 22, 0 : PRINT "The end. Any key: run it again. ";
AT 23, 0 : PRINT "BREAK (Esc): list of apps.";

PROC hue(i, p; a)
  a = MOD(i + p, 64)
  PALETTE 80 + i, 128 + 127 * sn(a), 128 + 127 * sn(MOD(a + 21, 64)), 128 + 127 * sn(MOD(a + 42, 64))
ENDP
