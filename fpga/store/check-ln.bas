REM Board check for LeapNext: LOAD "c:checkln", ENTER, then RUN. Keys: ENTER runs a check, s skips it, q goes to the results.
MODE 4
PAPER 7 : INK 0 : CLS
n = 10
quit = 0
DIM r(n + 1)
DIM t$(n + 1, 28)
t$(1) = "speed"
t$(2) = "mode 4 print and scroll"
t$(3) = "sprites in mode 6"
t$(4) = "sprites in mode 5"
t$(5) = "sprite overlap, HIT"
t$(6) = "moving sprites with HIT"
t$(7) = "windows that scroll"
t$(8) = "RAM disk m: at 1x"
t$(9) = "sound and PLAY"
t$(10) = "new keys with Shift"
PRINT "LEAPNEXT BOARD CHECK"
PRINT
PRINT n; " checks, one at a time."
PRINT " ENTER  run it"
PRINT " s      skip it"
PRINT " q      results so far"
PRINT
PRINT "Press a key."
CALL getkey()
i = 1
REPEAT main
  IF i > n THEN EXIT main
  CALL one(i)
  IF quit = 1 THEN EXIT main
  i = i + 1
END REPEAT main
REPEAT again
  CALL results()
  INPUT "Number to do again, 0 to end: "; j
  IF j = 0 THEN EXIT again
  IF j >= 1 AND j <= n THEN
    quit = 0
    CALL one(j)
  ENDIF
END REPEAT again
SPEED 8
MODE 4
CALL results()
PRINT "End."
END
PROC getkey()
  REPEAT fl
    IF INKEY$() = "" THEN EXIT fl
  END REPEAT fl
  REPEAT wk
    k$ = INKEY$()
    IF k$ <> "" THEN EXIT wk
  END REPEAT wk
ENDP
PROC yesno()
  REPEAT yn
    CALL getkey()
    IF k$ = "y" OR k$ = "n" THEN EXIT yn
  END REPEAT yn
ENDP
PROC word(v)
  SELECT ON v
    = 1 : INK 4 : PRINT "PASS"
    = 2 : INK 2 : PRINT "FAIL"
    = 3 : PRINT "SKIP"
    ELSE
      PRINT "-"
  END SELECT
  INK 0
ENDP
PROC results(; c)
  MODE 4
  PAPER 7 : INK 0 : CLS
  PRINT "RESULTS"
  PRINT
  FOR c = 1 TO n
    PRINT c; " "; t$(c);
    TAB 36
    CALL word(r(c))
  NEXT c
  PRINT
ENDP
PROC one(c; go)
  REPEAT rep
    SPEED 8
    MODE 4
    PAPER 7 : INK 0 : CLS
    PRINT "CHECK "; c; " OF "; n; ": "; t$(c)
    PRINT
    CALL tell(c)
    PRINT
    PRINT "ENTER=run  s=skip  q=results"
    go = 0
    REPEAT ch
      CALL getkey()
      IF k$ = "s" THEN
        r(c) = 3
        EXIT ch
      ENDIF
      IF k$ = "q" THEN
        quit = 1
        EXIT ch
      ENDIF
      IF CODE(k$) = 13 THEN
        go = 1
        EXIT ch
      ENDIF
    END REPEAT ch
    IF go = 0 THEN EXIT rep
    v = 2
    m$ = ""
    WHEN ERROR e, l
      CALL run1(c)
    ELSE
      v = 2
      m$ = "Stopped: run-time error " + STR$(e) + " line " + STR$(l)
    END WHEN
    r(c) = v
    SPEED 8
    MODE 4
    PAPER 7 : INK 0 : CLS
    PRINT "CHECK "; c; ": ";
    CALL word(v)
    IF m$ <> "" THEN PRINT m$
    PRINT
    PRINT "ENTER=next  r=again  q=results"
    REPEAT af
      CALL getkey()
      IF k$ = "r" OR k$ = "q" OR CODE(k$) = 13 THEN EXIT af
    END REPEAT af
    IF k$ = "q" THEN quit = 1
    IF k$ <> "r" THEN EXIT rep
  END REPEAT rep
ENDP
PROC tell(c)
  SELECT ON c
    = 1
      PRINT "Reads the top speed the board allows. It must be 8."
    = 2
      PRINT "60 lines are printed at 8x, so the screen scrolls."
      PRINT "LOOK FOR: clean text while it scrolls and after it:"
      PRINT "no missing or stray dots, nothing out of line."
    = 3, 4
      PRINT "Two screens. First: sprites standing still, each with a"
      PRINT "label saying how it must look. Second: a red L crosses the"
      PRINT "screen and 4 squares bounce: smooth, no flicker, no tearing,"
      PRINT "no trails."
    = 5
      PRINT "Shapes are moved onto each other and the machine is asked"
      PRINT "if they touch. It checks itself."
    = 6
      PRINT "16 squares bounce while HIT is asked every frame."
      PRINT "LOOK FOR: whole, steady squares. No flicker, no tearing."
    = 7
      PRINT "Two windows are filled, moved inside, then the whole screen"
      PRINT "scrolls around them. You are asked at each stop."
    = 8
      PRINT "The speed is set to 1x. A file is written to m:, copied to the"
      PRINT "card and back, and read. It erases what is on m: now."
    = 9
      PRINT "Turn the sound up. You must hear: a beep, a steady tone,"
      PRINT "then a short tune."
    = 10
      PRINT "Needs the USB keyboard. Press each key named once, some"
      PRINT "with Shift held. SPACE skips a key that does nothing."
  END SELECT
ENDP
PROC run1(c)
  SELECT ON c
    = 1 : CALL spdchk()
    = 2 : CALL scrlchk()
    = 3 : CALL sprchk(6)
    = 4 : CALL sprchk(5)
    = 5 : CALL overlap()
    = 6 : CALL moving()
    = 7 : CALL winchk()
    = 8 : CALL ramchk()
    = 9 : CALL sndchk()
    = 10 : CALL keychk()
  END SELECT
ENDP
PROC spdchk(; top)
  top = MAXSPEED()
  SPEED 8
  IF top = 8 AND SPEED() = 8 THEN
    v = 1
    m$ = "Top speed is 8 times."
  ELSE
    m$ = "Top speed is " + STR$(top) + ". Put SPEED.TXT holding 8 in ROMS/LEAPNEXT."
  ENDIF
ENDP
PROC scrlchk(; i, w, a, b, c, d, t)
  MODE 4
  PAPER 7 : INK 0 : CLS
  t = FRAMES()
  FOR i = 1 TO 60
    CALL line1(i)
    PRINT
  NEXT i
  t = FRAMES() - t
  PRINT "Reading the picture back...";
  CALL rowsum(2) : a = s
  CALL rowsum(9) : b = s
  CALL rowsum(16) : c = s
  CALL rowsum(22) : d = s
  AT 23, 0 : PRINT "Scrolled text clean? y/n  (took "; t; " frames)   ";
  CALL yesno()
  w = 0
  CLS
  AT 2, 0 : CALL line1(40)
  AT 9, 0 : CALL line1(47)
  AT 16, 0 : CALL line1(54)
  AT 22, 0 : CALL line1(60)
  CALL rowsum(2) : IF s <> a THEN w = w + 1
  CALL rowsum(9) : IF s <> b THEN w = w + 1
  CALL rowsum(16) : IF s <> c THEN w = w + 1
  CALL rowsum(22) : IF s <> d THEN w = w + 1
  IF w = 0 AND k$ = "y" THEN v = 1
  m$ = "Rows that differ from a fresh print: " + STR$(w) + " of 4. You said " + k$ + "."
ENDP
PROC line1(i)
  PRINT "row "; i; " abcdefghijklmnopqrstuvwxyz 0123456789 {}#%";
ENDP
REM s = a sum over the 8 picture lines of text row q (mode 4: 512 bytes a line, 16 lines a video bank from 256)
PROC rowsum(q; j, h, k, y, o)
  s = 0
  FOR j = 0 TO 7
    y = q * 8 + j
    o = MOD(y, 16) * 512
    FOR h = 0 TO 1
      MEMCOPY 256 + DIV(y, 16), o + h * 256, 255, 30720, 256
      FOR k = 0 TO 255
        s = s + PEEK(30720 + k) * (k + 1 + h * 256 + j)
      NEXT k
    NEXT h
  NEXT j
ENDP
PROC sprchk(md; i, x, f, ok, a, b, good)
  MODE md
  PAPER 0 : CLS
  INK 2 : BLOCK 0, 0, 15, 3 : BLOCK 0, 0, 3, 15
  INK 1 : BLOCK 12, 12, 15, 15 : GRAB 0, 0, 0 : CLS
  INK 2 : BLOCK 0, 0, 15, 15 : GRAB 1, 0, 0
  INK 1 : BLOCK 0, 0, 15, 15 : GRAB 2, 0, 0
  PAPER 7 : INK 0 : CLS
  AT 0, 0 : PRINT "MODE "; md; " SPRITES: red L with a blue dot, flips 0 to 3"
  AT 8, 2 : PRINT "L corner at: top left, top right, bottom left, bottom right"
  FOR i = 0 TO 3 : SPRITE i, 48 + i * 80, 96, 0, i : NEXT i
  INK 4 : BLOCK 360, 88, 423, 119 : INK 0
  AT 15, 40 : PRINT "green shows through"
  SPRITE 4, 384, 96, 0
  AT 22, 2 : PRINT "red square over blue"
  SPRITE 5, 64, 196, 1
  SPRITE 6, 72, 204, 2
  AT 22, 42 : PRINT "half at right edge"
  SPRITE 7, 504, 196, 1
  AT 28, 2 : PRINT "half at left edge"
  SPRITE 8, -8, 236, 1
  AT 36, 2 : PRINT "17 red squares asked for, 16 must show:"
  FOR i = 0 TO 16 : SPRITE 10 + i, 16 + i * 24, 300, 1 : NEXT i
  AT 43, 14 : PRINT "below: half a blue square, then nothing"
  SPRITE 30, 160, 360, 2
  SPRITE 31, 200, 368, 2
  PAUSE 4
  a = TOUCH(5) : b = TOUCH(0)
  AT 2, 0 : PRINT "touch test (want 1 and 0): "; a; " and "; b
  AT 46, 2 : PRINT "All as the labels say? y/n";
  CALL yesno()
  good = 1
  IF k$ = "n" THEN good = 0
  FOR i = 0 TO 63 : HIDE i : NEXT i
  CLS
  AT 0, 0 : PRINT "One red L crosses, then 4 squares bounce."
  SPRITE 0, 0, 150, 0
  FOR x = 0 TO 496 STEP 4 : MOVE 0, x, 150 : PAUSE 1 : NEXT x
  AT 2, 0 : PRINT "crossed"
  DIM u(4, 4)
  FOR i = 0 TO 3
    u(i, 0) = 40 + i * 100 : u(i, 1) = 40 + i * 70 : u(i, 2) = 5 : u(i, 3) = 3
    SPRITE 40 + i, u(i, 0), u(i, 1), 1
  NEXT i
  ok = 1
  FOR f = 1 TO 400
    MOVE u(,), 40
    FOR i = 0 TO 3
      IF u(i, 0) < 0 OR u(i, 0) > 511 OR u(i, 1) < 0 OR u(i, 1) > 383 THEN ok = 0
    NEXT i
  NEXT f
  AT 4, 0 : PRINT "Smooth, no flicker, tearing or trails? y/n"
  CALL yesno()
  IF k$ = "n" THEN good = 0
  IF good = 1 AND ok = 1 AND a = 1 AND b = 0 THEN v = 1
  m$ = "touch " + STR$(a) + "," + STR$(b) + " (want 1,0)."
  IF good = 0 THEN m$ = m$ + " You said something looked wrong."
ENDP
PROC overlap(; bad, w, g)
  MODE 4
  PAPER 0 : CLS
  INK 2 : BLOCK 0, 0, 15, 15 : GRAB 0, 0, 0 : CLS
  BLOCK 0, 0, 3, 3 : GRAB 1, 0, 0 : CLS
  BLOCK 12, 12, 15, 15 : GRAB 2, 0, 0 : CLS
  PAPER 7 : INK 0 : CLS
  bad = 0
  SPRITE 0, 50, 150, 0
  SPRITE 1, 58, 150, 0
  w = 1 : g = HIT(0, 1) : PRINT "overlap       want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  w = 1 : g = HIT(1, 0) : PRINT "swapped       want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  MOVE 1, 65, 165
  w = 1 : g = HIT(0, 1) : PRINT "one dot       want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  MOVE 1, 66, 150
  w = 0 : g = HIT(0, 1) : PRINT "edge to edge  want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  MOVE 1, 200, 150
  w = 0 : g = HIT(0, 1) : PRINT "apart         want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  SPRITE 0, 100, 150, 1
  SPRITE 1, 108, 158, 2
  w = 0 : g = HIT(0, 1) : PRINT "boxes only    want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  SPRITE 0, 112, 162, 1
  SPRITE 1, 100, 150, 2
  w = 1 : g = HIT(0, 1) : PRINT "dots meet     want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  SPRITE 0, 112, 162, 1
  SPRITE 1, 100, 150, 1, 3
  w = 1 : g = HIT(0, 1) : PRINT "flipped       want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  SPRITE 0, 50, 150, 0
  SPRITE 1, 58, 150, 0
  HIDE 1
  w = 0 : g = HIT(0, 1) : PRINT "hidden        want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  SHOW 1
  w = 1 : g = HIT(0, 1) : PRINT "shown again   want "; w; " got "; g : IF g <> w THEN bad = bad + 1
  IF bad = 0 THEN v = 1
  m$ = "Wrong answers: " + STR$(bad) + " of 10."
  PRINT m$
  PAUSE 200
ENDP
PROC moving(; i, f, bad, w, g, seen)
  MODE 4
  PAPER 0 : CLS
  INK 2 : BLOCK 0, 0, 15, 15 : GRAB 0, 0, 0 : CLS
  INK 5 : BLOCK 0, 0, 15, 15 : GRAB 1, 0, 0 : CLS
  PAPER 7 : INK 0 : CLS
  DIM p(16, 4)
  p(0, 0) = 0 : p(0, 1) = 80 : p(0, 2) = 3 : p(0, 3) = 0
  p(1, 0) = 240 : p(1, 1) = 84 : p(1, 2) = -2 : p(1, 3) = 0
  SPRITE 0, 0, 80, 0
  SPRITE 1, 240, 84, 0
  FOR i = 2 TO 15
    p(i, 0) = i * 30 : p(i, 1) = i * 9 : p(i, 2) = 2 : p(i, 3) = 1
    SPRITE i, p(i, 0), p(i, 1), 1
  NEXT i
  bad = 0
  seen = 0
  FOR f = 1 TO 600
    MOVE p(,)
    w = 0
    IF ABS(p(0, 0) - p(1, 0)) < 16 AND ABS(p(0, 1) - p(1, 1)) < 16 THEN w = 1
    g = HIT(0, 1)
    IF g <> w THEN bad = bad + 1
    seen = seen + g
  NEXT f
  AT 0, 0 : PRINT "Steady, no flicker or tearing? y/n"
  CALL yesno()
  FOR i = 0 TO 15 : HIDE i : NEXT i
  IF bad = 0 AND seen > 0 AND k$ = "y" THEN v = 1
  m$ = "HIT wrong " + STR$(bad) + " of 600, touching " + STR$(seen) + " times. You said " + k$ + "."
ENDP
PROC winchk(; i, good)
  good = 1
  MODE 4
  PAPER 7 : INK 0 : CLS
  AT 0, 0 : PRINT "WINDOWS 1: text outside stays"
  AT 12, 0 : PRINT "row 12 outside both windows"
  WINDOW 1, 2, 3, 20, 6
  WINDOW 2, 30, 3, 20, 6
  WINDOW 1 : PAPER 1 : INK 7 : CLS
  FOR i = 1 TO 10 : PRINT "line "; i : NEXT i
  WINDOW 2 : PAPER 2 : INK 7 : CLS
  AT 0, 0 : PRINT "abcdefgh"
  AT 1, 0 : PRINT "ABCDEFGH"
  AT 5, 0 : PRINT "bottom";
  WINDOW 0
  AT 15, 0 : PRINT "Blue: line 5 to line 10. Red: abcdefgh and ABCDEFGH at top,"
  PRINT "bottom on its last row. Right? y/n";
  CALL yesno()
  IF k$ = "n" THEN good = 0
  WINDOW 1 : WINDOW SCROLL 2
  WINDOW 2 : WINDOW PAN 3
  WINDOW 0
  AT 0, 0 : PRINT "WINDOWS 2: scrolled and panned"
  AT 15, 0 : PRINT "Blue: two empty rows, then line 5 to line 8.                  "
  PRINT "Red text moved 3 places right. Right? y/n";
  CALL yesno()
  IF k$ = "n" THEN good = 0
  WINDOW 1 : WINDOW SCROLL -3
  WINDOW 2 : WINDOW PAN -5
  WINDOW 0
  AT 0, 0 : PRINT "WINDOWS 3: back up and left   "
  AT 15, 0 : PRINT "Blue: line 6, 7, 8 at the top.                                "
  PRINT "Red: cdefgh, CDEFGH, ttom. Right? y/n    ";
  CALL yesno()
  IF k$ = "n" THEN good = 0
  AT 23, 0
  FOR i = 1 TO 30 : PRINT "scroll "; i : NEXT i
  PRINT "Windows unchanged? (sc at the far left is right) y/n";
  CALL yesno()
  IF k$ = "n" THEN good = 0
  WINDOW
  IF good = 1 THEN
    v = 1
  ELSE
    m$ = "You said a stop looked wrong."
  ENDIF
ENDP
PROC ramchk(; h, i, bad, a$)
  MODE 4
  PAPER 7 : INK 0 : CLS
  SPEED 1
  PRINT "speed now "; SPEED()
  RAMDISK 64
  h = OPEN("m:own.txt", "w")
  FOR i = 1 TO 20 : FPRINT h, "line " + STR$(i) : NEXT i
  CLOSE h
  PRINT "files on m:"
  FILES "m:"
  COPY "m:own.txt" TO "c:ownm.txt"
  DELETE "m:own.txt"
  COPY "c:ownm.txt" TO "m:back.txt"
  DELETE "c:ownm.txt"
  bad = 0
  i = 0
  h = OPEN("m:back.txt", "r")
  REPEAT rd
    IF FEOF(h) THEN EXIT rd
    a$ = FLINE$(h)
    i = i + 1
    IF a$ <> "line " + STR$(i) THEN bad = bad + 1
  END REPEAT rd
  CLOSE h
  DELETE "m:back.txt"
  SPEED 8
  IF bad = 0 AND i = 20 THEN v = 1
  m$ = "Lines read " + STR$(i) + " of 20, wrong " + STR$(bad) + "."
  PRINT m$
  PAUSE 200
ENDP
PROC sndchk()
  MODE 4
  PAPER 7 : INK 0 : CLS
  REPEAT sn
    PRINT "beep"
    BEEP 0.5, 0
    PAUSE 30
    PRINT "steady tone"
    SOUND 7, 62
    SOUND 0, 200
    SOUND 1, 0
    SOUND 8, 12
    PAUSE 60
    SOUND 8, 0
    PAUSE 30
    PRINT "tune"
    PLAY "T150 O5 cdefgabC", "O4 9c9g"
    PAUSE 200
    PLAY ""
    PRINT "Heard all three? y/n  r=again"
    CALL getkey()
    IF k$ = "y" OR k$ = "n" THEN EXIT sn
  END REPEAT sn
  IF k$ = "y" THEN v = 1
  m$ = "You said " + k$ + "."
ENDP
PROC keychk(; bad, sk)
  MODE 4
  PAPER 7 : INK 0 : CLS
  bad = 0
  sk = 0
  CALL want(1, "left arrow")
  CALL want(2, "down arrow")
  CALL want(3, "up arrow")
  CALL want(4, "right arrow")
  CALL want(17, "F1")
  CALL want(22, "Tab (EDIT)")
  CALL want(23, "Shift + left")
  CALL want(24, "Shift + right")
  CALL want(25, "Shift + up")
  CALL want(26, "Shift + down")
  CALL want(27, "Shift + Backspace")
  CALL want(28, "Shift + Tab")
  CALL want(29, "Shift + F1")
  IF bad = 0 AND sk = 0 THEN v = 1
  m$ = "Wrong " + STR$(bad) + ", skipped " + STR$(sk) + " of 13."
ENDP
PROC want(cd, w$; got)
  PAUSE 15
  REPEAT fl
    IF INKEY$() = "" THEN EXIT fl
  END REPEAT fl
  PRINT w$; ": ";
  REPEAT wk
    k$ = INKEY$()
    IF k$ <> "" THEN EXIT wk
  END REPEAT wk
  got = CODE(k$)
  IF k$ = " " THEN
    PRINT "skipped"
    sk = sk + 1
  ELSEIF got = cd THEN
    PRINT "ok"
  ELSE
    PRINT "got "; got; ", want "; cd
    bad = bad + 1
  ENDIF
ENDP
