REM LEAPSHOW - a tour of LeapNext BASIC on the TS2068 FPGA machine
REM Any key: next part.   BREAK (Esc on the board): stop.
REM Each part is one PROC. Change a number, type run, look.
SPEED MAXSPEED()
DIM wr(64) : DIM wg(64) : DIM wb(64)
DIM sn(256) : DIM lx(256) : DIM ly(256)
DIM ball(32, 4) : DIM path(24, 2) : DIM bird(5, 2)
DIM vx(12) : DIM vy(12) : DIM vz(12)
DIM ea(30) : DIM eb(30)
DIM qx(36, 12) : DIM qy(36, 12) : DIM qz(12) : DIM ec(36, 30)
DIM rgb(224, 3)
DIM ax(12) : DIM ay(12) : DIM bx(12) : DIM by(12)
skip = 0 : t0 = 0 : limit = 0 : segs = 0 : gg$ = ""
CALL prepare()
REPEAT tour
  CALL title()
  CALL strings()
  CALL tunnel()
  CALL sprites()
  CALL solid()
  CALL land()
  CALL windows()
  CALL photo()
  CALL machine()
  CALL ending()
END REPEAT tour

REM ---- helpers ---------------------------------------------------
PROC begin(n, seconds; k$)
  HIDE 0
  PICTURE 0, 0
  MODE 2
  BORDER 0
  PAPER 0 : INK 7 : CLS
  POKE 31000, n
  k$ = INKEY$()
  skip = 0 : t0 = FRAMES() : limit = seconds * 60
ENDP

PROC tick()
  IF INKEY$() <> "" THEN skip = 1
  IF MOD(FRAMES() - t0 + 65536, 65536) > limit THEN skip = 1
ENDP

PROC caption(a$, b$)
  REM the bottom 16 dots: CAMERA leaves them still
  INK 241 : BLOCK 0, 176, 255, 191
  PAPER 241
  INK 242 : AT 22, 0 : PRINT a$;
  INK 240 : AT 23, 0 : PRINT b$;
  PAPER 0
ENDP

PROC gradient(top, bottom, first, count; y)
  FOR y = top TO bottom
    INK first + INT((y - top) * count / (bottom - top + 1))
    LINE 0, y TO 255, y
  NEXT y
ENDP

PROC blend(first, count, r0, g0, b0, r1, g1, b1; i, f)
  FOR i = 0 TO count - 1
    f = i / (count - 1)
    PALETTE first + i, r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f
  NEXT i
ENDP

REM ---- once, at the start ----------------------------------------
PROC prepare(; i)
  MODE 2 : BORDER 0 : PAPER 0 : INK 7 : CLS
  PALETTE 240, 255, 255, 255
  PALETTE 241, 18, 14, 44
  PALETTE 242, 255, 200, 70
  INK 240 : AT 10, 4 : PRINT "LEAPSHOW is getting ready"
  REM a sine table and 64 colours round the rainbow
  FOR i = 0 TO 255
    sn(i) = SIN(i * 360 / 256)
    lx(i) = INT(120 + 112 * sn(i))
    ly(i) = INT(76 + 72 * sn(i))
  NEXT i
  FOR i = 0 TO 63
    wr(i) = INT(128 + 127 * sn(i * 4))
    wg(i) = INT(128 + 127 * sn(MOD(i * 4 + 85, 256)))
    wb(i) = INT(128 + 127 * sn(MOD(i * 4 + 170, 256)))
  NEXT i
  AT 12, 4 : PRINT "making a bolder font..."
  CALL boldfont()
  AT 14, 4 : PRINT "working out a 3-D solid..."
  CALL turns()
ENDP

PROC boldfont(; c, x, y, b, w, on, was)
  REM FONT: print each built-in letter, read it back with POINT,
  REM make it one dot wider, and give the 768 bytes to FONT
  FOR c = 33 TO 126
    INK 240 : AT 12, 29 : PRINT CHR$(c)
    FOR y = 0 TO 7
      b = 0 : w = 128 : was = 0
      FOR x = 232 TO 239
        on = POINT(x, y + 96)
        IF on OR was THEN b = b + w
        was = on : w = w / 2
      NEXT x
      POKE 30000 + (c - 32) * 8 + y, b
    NEXT y
  NEXT c
  FOR y = 0 TO 7
    POKE 30000 + y, 0
  NEXT y
  FONT 30000
ENDP

REM ---- music: three voices; )) makes each go round ---------------
PROC tunemain()
  PLAY "T112NO5V13N7b3g3a5b7C5b3a3g5d5g5b5D7a3#f3a5d))", "O3V11N3e3b3E3b3e3b3E3b3c3g3C3g3c3g3C3g3d3g3D3g3d3g3D3g3d3a3D3a3d3a3D3a))", "O4V9N7g7b7e7g7d7b7#f7a))"
ENDP

PROC tunefast()
  PLAY "T150NO5V13N3a3a3E3a3D3a3C3b3a3a3F3a3E3a3D3C3g3g3E3g3D3g3C3b3g3g3D3g3b3D5G))", "O3V12N3a3A3a3A3a3A3a3A3f3F3f3F3f3F3f3F3c3C3c3C3c3C3c3C3g3G3g3G3g3G3g3G))", "O4V9N3&3e3&3c3&3e3&3c3&3f3&3c3&3f3&3c3&3e3&3g3&3e3&3g3&3d3&3g3&3d3&3b))"
ENDP

PROC tunecalm()
  PLAY "T92NO5V12N5a5C7F5b5D7G5g5b7E9e))", "O3V10N3f3a3C3a3f3a3C3a3g3b3D3b3g3b3D3b3e3g3b3g3e3g3b3g3a3C3E3C3a3C3E3C))", "O4V8N9a9b9g9a))"
ENDP

REM ---- big letters made of thick LINEs ---------------------------
PROC glyph(c$)
  REM strokes as x0 y0 x1 y1 on a grid 4 wide and 8 high
  gg$ = ""
  SELECT ON CODE(c$)
    = 65 : gg$ = "08020220204242480545"
    = 69 : gg$ = "0008004004340848"
    = 73 : gg$ = "103020281838"
    = 76 : gg$ = "00080848"
    = 77 : gg$ = "0800002424404048"
    = 78 : gg$ = "080000484840"
    = 80 : gg$ = "000800303041414343343404"
    = 83 : gg$ = "401010010103031414343445454747383808"
    = 84 : gg$ = "00402028"
    = 88 : gg$ = "00484008"
  END SELECT
ENDP

PROC neon(word$, left, top, sc, gap; k, i, j, r, layer, ox, oy)
  FOR k = 0 TO LEN(word$) - 1
    CALL glyph(MID$(word$, k + 1, 1))
    segs = DIV(LEN(gg$), 4)
    FOR i = 0 TO segs - 1
      j = i * 4 + 1
      ax(i) = left + k * gap + (CODE(MID$(gg$, j, 1)) - 48) * sc
      ay(i) = top + (CODE(MID$(gg$, j + 1, 1)) - 48) * sc
      bx(i) = left + k * gap + (CODE(MID$(gg$, j + 2, 1)) - 48) * sc
      by(i) = top + (CODE(MID$(gg$, j + 3, 1)) - 48) * sc
    NEXT i
    REM wide and dim first, then narrow and bright on top
    FOR layer = 0 TO 2
      r = 3 - layer
      IF layer = 2 THEN r = 0
      INK 144 + k * 3 + layer
      FOR ox = -r TO r
        FOR oy = -r TO r
          IF ox * ox + oy * oy <= r * r + 1 THEN
            FOR i = 0 TO segs - 1
              LINE ax(i) + ox, ay(i) + oy TO bx(i) + ox, by(i) + oy
            NEXT i
          ENDIF
        NEXT oy
      NEXT ox
    NEXT layer
  NEXT k
ENDP

PROC neonfine(word$, left, top, sc, gap; k, i, j, r, layer, o)
  REM the same letters for 512 x 384: each stroke widened across its own direction
  FOR k = 0 TO LEN(word$) - 1
    CALL glyph(MID$(word$, k + 1, 1))
    segs = DIV(LEN(gg$), 4)
    FOR layer = 0 TO 2
      r = 6 - layer * 2
      IF layer = 2 THEN r = 1
      INK 144 + k * 3 + layer
      FOR i = 0 TO segs - 1
        j = i * 4 + 1
        x0 = left + k * gap + (CODE(MID$(gg$, j, 1)) - 48) * sc
        y0 = top + (CODE(MID$(gg$, j + 1, 1)) - 48) * sc
        x1 = left + k * gap + (CODE(MID$(gg$, j + 2, 1)) - 48) * sc
        y1 = top + (CODE(MID$(gg$, j + 3, 1)) - 48) * sc
        FOR o = -r TO r
          IF ABS(x1 - x0) > ABS(y1 - y0) THEN
            LINE x0, y0 + o TO x1, y1 + o
          ELSE
            LINE x0 + o, y0 TO x1 + o, y1
          ENDIF
        NEXT o
        o = INT(r * 0.7)
        BLOCK x0 - o, y0 - o, x0 + o, y0 + o
        BLOCK x1 - o, y1 - o, x1 + o, y1 + o
      NEXT i
    NEXT layer
  NEXT k
ENDP

PROC glow(k, level)
  REM letter k at brightness level, 0 to 1
  PALETTE 144 + k * 3, 90 * level, 10, 70 + 80 * level
  PALETTE 145 + k * 3, 150 + 105 * level, 40 + 80 * level, 210
  PALETTE 146 + k * 3, 255, 200 + 55 * level, 255
ENDP

REM ---- 1: title --------------------------------------------------
PROC title(; i, y, w, k, ph, d, c)
  CALL begin(1, 24)
  MODE 6 : BORDER 0 : PAPER 0 : INK 7 : CLS
  CALL tunemain()
  CALL blend(16, 32, 4, 2, 24, 60, 10, 90)
  CALL blend(48, 32, 60, 10, 90, 255, 110, 60)
  CALL blend(80, 8, 255, 240, 90, 255, 40, 140)
  REM the sky, drawn at 512 x 384: 64 bands of 4 lines
  FOR i = 0 TO 63
    INK 16 + i : BLOCK 0, i * 4, 511, i * 4 + 3
  NEXT i
  RANDOMISE 7
  FOR i = 0 TO 90
    INK 96 + MOD(i, 4)
    PALETTE 96 + MOD(i, 4), 220, 220, 255
    PLOT RND(512), RND(160)
  NEXT i
  REM the sun: chords of a circle, with gaps in the lower half
  FOR y = -80 TO 35
    w = INT(SQR(6400 - y * y))
    IF y < -16 OR MOD(y + 80, 14) > 4 THEN
      INK 80 + INT((y + 80) / 16)
      LINE 256 - w, 220 + y TO 256 + w, 220 + y
    ENDIF
  NEXT y
  REM the floor: one colour per band, moved later by PALETTE
  FOR y = 256 TO 351
    INK 88 + MOD(INT(1000 / (y - 240)), 8)
    IF y < 272 THEN INK 101
    LINE 0, y TO 511, y
  NEXT y
  CALL blend(88, 8, 20, 0, 40, 20, 0, 40)
  PALETTE 100, 60, 200, 255 : PALETTE 101, 24, 0, 46
  INK 100
  LINE 0, 256 TO 511, 256
  FOR i = -3 TO 3
    LINE 256 + i * 10, 256 TO 256 + i * 80, 351
  NEXT i
  FOR i = 4 TO 9
    LINE 256 + i * 10, 256 TO 511, 256 + INT(94 * 127 / (i * 35))
    LINE 256 - i * 10, 256 TO 0, 256 + INT(94 * 128 / (i * 35))
  NEXT i
  INK 241 : BLOCK 0, 352, 511, 383
  PAPER 241
  INK 242 : AT 44, 1 : PRINT "LEAPNEXT  a BASIC for the 2068";
  INK 240 : AT 46, 1 : PRINT "MODE 6 PALETTE BLOCK LINE PLOT RND";
  PAPER 0
  FOR k = 0 TO 7
    CALL glow(k, 0.4)
  NEXT k
  CALL neonfine("LEAPNEXT", 24, 32, 10, 60)
  ph = 0
  REPEAT anim
    ph = ph + 1
    c = 88 + MOD(ph, 8)
    PALETTE c, 130, 20, 140
    PALETTE 88 + MOD(ph + 2, 8), 20, 0, 40
    k = MOD(ph, 8)
    CALL glow(k, 0.5 + 0.5 * sn(MOD(ph * 6 + k * 32, 256)))
    k = MOD(ph, 4)
    w = 140 + 115 * sn(MOD(ph * 5 + k * 64, 256))
    PALETTE 96 + k, w, w, 255
    PAUSE 2
    CALL tick()
    IF skip THEN EXIT anim
  END REPEAT anim
ENDP

REM ---- 2: string art that turns by itself ------------------------
PROC strings(; i, j, k, m, a, b, round)
  CALL begin(2, 18)
  CALL tunefast()
  FOR i = 0 TO 63
    PALETTE 80 + i, wr(i), wg(i), wb(i)
  NEXT i
  CALL caption("LINE SIN and 64 PALETTE entries", "the picture is drawn only once")
  k = 0 : round = 0
  REPEAT pattern
    round = round + 1
    IF round = 1 THEN m = 3
    IF round = 2 THEN m = 7
    INK 0 : BLOCK 0, 0, 255, 175
    FOR i = 0 TO 255 STEP 3
      INK 80 + MOD(i / 3, 64)
      a = MOD(i + 64, 256) : b = MOD(i * m, 256)
      LINE 128 + 86 * sn(a), 88 + 86 * sn(i) TO 128 + 86 * sn(b), 88 + 86 * sn(MOD(b + 64, 256))
    NEXT i
    FOR j = 1 TO 150
      k = k + 1
      FOR i = 0 TO 63 STEP 2
        a = MOD(i + k, 64)
        PALETTE 80 + i, wr(a), wg(a), wb(a)
        PALETTE 81 + i, wr(a), wg(a), wb(a)
      NEXT i
      CALL tick()
      IF skip THEN EXIT pattern
    NEXT j
    IF round = 2 THEN EXIT pattern
  END REPEAT pattern
ENDP

REM ---- 3: a tunnel made of FRAME ---------------------------------
PROC tunnel(; k, i, ph, a, f)
  CALL begin(3, 12)
  FOR i = 0 TO 31
    PALETTE 80 + i, 0, 0, 0
  NEXT i
  FOR k = 87 TO 1 STEP -1
    INK 80 + MOD(INT(k / 2), 32)
    FRAME 128 - k - 40, 88 - k, 128 + k + 40, 87 + k
  NEXT k
  INK 80 : BLOCK 88, 88, 168, 87
  CALL caption("FRAME makes the rings once", "PALETTE alone makes you fly")
  ph = 0
  REPEAT fly
    ph = ph + 1
    FOR i = 0 TO 31
      a = MOD(i + 32 - MOD(ph, 32), 32)
      f = 0.5 + 0.5 * sn(MOD(a * 16, 256))
      k = MOD(ph, 64)
      PALETTE 80 + i, f * f * wr(k), f * f * wg(k), f * wb(k)
    NEXT i
    CALL tick()
    IF skip THEN EXIT fly
  END REPEAT fly
ENDP

REM ---- 4: sprites ------------------------------------------------
PROC disc(cx, cy, r; y, w)
  FOR y = -r TO r
    w = INT(SQR(r * r - y * y) + 0.3)
    LINE cx - w, cy + y TO cx + w, cy + y
  NEXT y
ENDP

PROC shapes(; s)
  REM four shaded balls, drawn big to small, then GRABbed
  CALL blend(100, 4, 90, 0, 20, 255, 190, 180)
  CALL blend(104, 4, 0, 60, 20, 190, 255, 190)
  CALL blend(108, 4, 10, 20, 120, 180, 220, 255)
  CALL blend(112, 4, 120, 60, 0, 255, 250, 170)
  FOR s = 0 TO 3
    INK 100 + s * 4 : CALL disc(s * 16 + 7, 7, 7)
    INK 101 + s * 4 : CALL disc(s * 16 + 6, 6, 5)
    INK 102 + s * 4 : CALL disc(s * 16 + 5, 5, 3)
    INK 103 + s * 4 : CALL disc(s * 16 + 4, 4, 1)
    GRAB s, s * 16, 0
  NEXT s
ENDP

PROC sprites(; i, ph, s, half)
  CALL begin(4, 24)
  CALL shapes()
  CALL blend(16, 32, 0, 0, 12, 10, 30, 80)
  CALL blend(48, 32, 10, 30, 80, 40, 110, 130)
  CALL gradient(0, 175, 16, 64)
  RANDOMISE 11
  INK 240
  FOR i = 0 TO 60
    PLOT RND(256), RND(120)
  NEXT i
  CALL caption("GRAB, SPRITE and one MOVE", "moves all 32 balls at once")
  FOR i = 0 TO 31
    ball(i, 0) = RND(232) : ball(i, 1) = RND(150)
    ball(i, 2) = RND(3) + 1 : ball(i, 3) = RND(2) + 1
    IF RND(2) = 0 THEN ball(i, 2) = -ball(i, 2)
    SPRITE i, ball(i, 0), ball(i, 1), MOD(i, 4)
  NEXT i
  half = FRAMES()
  REPEAT bounce
    MOVE ball(,)
    CALL tick()
    IF skip OR MOD(FRAMES() - half + 65536, 65536) > 720 THEN EXIT bounce
  END REPEAT bounce
  CALL caption("the same MOVE, x,y from SIN", "24 sprites on one curve")
  FOR i = 24 TO 31
    HIDE i
  NEXT i
  ph = 0
  REPEAT snake
    ph = ph + 3
    FOR i = 0 TO 23
      path(i, 0) = lx(MOD(ph + i * 7, 256))
      path(i, 1) = ly(MOD(ph * 2 + i * 11, 256))
    NEXT i
    MOVE path(,)
    CALL tick()
    IF skip THEN EXIT snake
  END REPEAT snake
ENDP

REM ---- 5: a solid, FLIPped ---------------------------------------
PROC turns(; i, j, n, a)
  REM a solid with 12 corners, turned to 36 positions in advance
  f = 1.618034
  FOR i = 0 TO 3
    u = 1 : IF MOD(i, 2) = 1 THEN u = -1
    v = f : IF i > 1 THEN v = -f
    vx(i) = 0 : vy(i) = u : vz(i) = v
    vx(i + 4) = u : vy(i + 4) = v : vz(i + 4) = 0
    vx(i + 8) = v : vy(i + 8) = 0 : vz(i + 8) = u
  NEXT i
  REM the edges join every pair of corners 2 apart
  n = 0
  FOR i = 0 TO 10
    FOR j = i + 1 TO 11
      x = vx(i) - vx(j) : y = vy(i) - vy(j) : z = vz(i) - vz(j)
      IF ABS(x * x + y * y + z * z - 4) < 0.1 THEN ea(n) = i : eb(n) = j : n = n + 1
    NEXT j
  NEXT i
  FOR a = 0 TO 35
    c = COS(a * 10) : s = SIN(a * 10)
    c2 = COS(a * 20) : s2 = SIN(a * 20)
    FOR i = 0 TO 11
      x = vx(i) * c + vz(i) * s
      z = vz(i) * c - vx(i) * s
      y = vy(i) * c2 - z * s2
      z = z * c2 + vy(i) * s2
      u = 225 / (z + 5.5)
      qx(a, i) = INT(128 + x * u)
      qy(a, i) = INT(88 + y * u)
      qz(i) = z
    NEXT i
    FOR n = 0 TO 29
      ec(a, n) = 103 - INT((qz(ea(n)) + qz(eb(n))) * 1.05)
    NEXT n
  NEXT a
ENDP

PROC solid(; i, a, p, q, ph)
  CALL begin(5, 18)
  CALL tunemain()
  CALL blend(100, 8, 40, 60, 140, 150, 255, 255)
  CALL caption("PICTURE and FLIP: no flicker", "30 LINEs, turned by the BASIC")
  PICTURE 1, 1 : CALL caption("PICTURE and FLIP: no flicker", "30 LINEs, turned by the BASIC")
  PICTURE 1, 0
  ph = 0
  REPEAT spin
    ph = ph + 1
    a = MOD(ph, 36)
    INK 0 : BLOCK 0, 0, 255, 175
    INK 240
    FOR i = 0 TO 29
      p = ea(i) : q = eb(i)
      INK ec(a, i)
      LINE qx(a, p), qy(a, p) TO qx(a, q), qy(a, q)
    NEXT i
    INK 242
    FOR i = 0 TO 11
      p = qx(a, i) : q = qy(a, i)
      BLOCK p - 1, q - 1, p + 1, q + 1
    NEXT i
    FLIP
    CALL tick()
    IF skip THEN EXIT spin
  END REPEAT spin
ENDP

REM ---- 6: a landscape wider than the screen ----------------------
PROC land(; i, x, y, h, w, ph, a, f)
  CALL begin(6, 22)
  CALL tunecalm()
  CALL blend(16, 32, 30, 40, 110, 150, 110, 180)
  CALL blend(48, 32, 150, 110, 180, 255, 210, 150)
  CALL gradient(0, 127, 16, 64)
  PALETTE 116, 255, 245, 200
  INK 116 : CALL disc(184, 58, 17)
  CALL blend(117, 1 + 1, 110, 80, 150, 110, 80, 150)
  PALETTE 118, 50, 44, 100
  PALETTE 119, 22, 40, 52
  PALETTE 120, 12, 14, 26
  FOR x = 0 TO 255
    h = 92 - 20 * sn(MOD(x * 2, 256)) - 9 * sn(MOD(x * 5 + 50, 256))
    INK 117 : LINE x, h TO x, 127
    h = 114 - 11 * sn(MOD(x * 3 + 90, 256)) - 5 * sn(MOD(x * 7, 256))
    INK 118 : LINE x, h TO x, 127
  NEXT x
  CALL blend(80, 8, 70, 60, 130, 130, 110, 180)
  FOR y = 128 TO 175
    INK 80 + MOD(INT(900 / (y - 118)), 8)
    LINE 0, y TO 255, y
  NEXT y
  REM a shore with fir trees
  RANDOMISE 5
  INK 119
  FOR i = 0 TO 17
    x = i * 14 + RND(8) + 3
    h = 10 + RND(14)
    FOR y = 0 TO h
      w = INT(y / 4) + MOD(y, 4)
      INK 119 : LINE x - w, 134 - h + y TO x + w, 134 - h + y
    NEXT y
  NEXT i
  INK 119 : BLOCK 0, 132, 255, 137
  REM two bird shapes: wings up, wings down
  INK 0 : BLOCK 0, 0, 31, 15
  INK 120
  LINE 1, 3 TO 7, 8 : LINE 7, 8 TO 13, 3 : LINE 1, 4 TO 7, 9 : LINE 7, 9 TO 13, 4
  LINE 17, 10 TO 23, 7 : LINE 23, 7 TO 29, 10 : LINE 17, 11 TO 23, 8 : LINE 23, 8 TO 29, 11
  GRAB 8, 0, 0 : GRAB 9, 16, 0
  REM put the sky back where the shapes were drawn
  CALL gradient(0, 15, 16, 8)
  CALL caption("CAMERA scrolls the whole view", "SPRITE birds fly on their own")
  FOR i = 0 TO 4
    bird(i, 0) = 40 + i * 22 + MOD(i, 2) * 9 : bird(i, 1) = 24 + MOD(i * 23, 40)
    SPRITE i, bird(i, 0), bird(i, 1), 8
  NEXT i
  ph = 0 : x = 0
  REPEAT scroll
    ph = ph + 1 : x = x + 1
    CAMERA x, 0
    i = MOD(ph, 5)
    bird(i, 0) = bird(i, 0) + 3
    IF bird(i, 0) > 255 THEN bird(i, 0) = -16
    SPRITE i, bird(i, 0), bird(i, 1), 8 + MOD(INT(ph / 10) + i, 2)
    IF MOD(ph, 6) = 0 THEN
      a = MOD(ph / 6, 8)
      PALETTE 80 + a, 170, 150, 215
      PALETTE 80 + MOD(a + 7, 8), 70 + 8 * a, 60 + 7 * a, 140
    ENDIF
    PAUSE 1
    CALL tick()
    IF skip THEN EXIT scroll
  END REPEAT scroll
  CAMERA 0, 0
ENDP

REM ---- 7: windows, and this program reading itself ----------------
PROC windows(; h, ph, m$, a$, n, frames0, col)
  CALL begin(7, 24)
  MODE 4
  PALETTE 243, 14, 20, 60
  PALETTE 244, 60, 16, 60
  PALETTE 245, 10, 56, 56
  PALETTE 246, 130, 230, 255
  PALETTE 247, 180, 255, 180
  WINDOW 1, 0, 2, 45, 19
  WINDOW 2, 46, 2, 18, 9
  WINDOW 3, 46, 12, 18, 9
  WINDOW 4, 0, 0, 64, 1
  WINDOW 1 : PAPER 243 : INK 246 : CLS
  WINDOW 2 : PAPER 244 : INK 242 : CLS
  WINDOW 3 : PAPER 245 : INK 240 : CLS
  WINDOW 4 : PAPER 241 : INK 242 : CLS
  WINDOW 2
  PRINT " IN THE LANGUAGE"
  PRINT " PROC CALL REPEAT"
  PRINT " SELECT ON"
  PRINT " WHEN ERROR"
  PRINT " OPEN FLINE$"
  PRINT " SPRITE MOVE FLIP"
  PRINT " PLAY in 3 voices"
  PRINT " WINDOW FONT"
  WINDOW 0
  PAPER 0 : INK 247 : AT 22, 1 : PRINT "Left: this demo's own source, read from the card as it runs";
  WINDOW 0
  CALL caption4()
  m$ = "   LeapNext: no line numbers ... a full screen editor ... about 465K free ... WINDOW PAN moves this strip ...   "
  h = -1
  WHEN ERROR
    h = OPEN("leapshow.bas", "r")
  ELSE
    h = -1
  END WHEN
  ph = 0 : n = 0
  REPEAT reading
    ph = ph + 1
    IF MOD(ph, 3) = 1 THEN
      a$ = "(the file is not on c:)"
      IF h >= 0 THEN
        IF FEOF(h) THEN
          CLOSE h
          h = OPEN("leapshow.bas", "r")
        ENDIF
        a$ = FLINE$(h)
        n = n + 1
      ENDIF
      WINDOW 1
      PRINT
      PRINT LEFT$(a$, 44);
    ENDIF
    WINDOW 4
    WINDOW PAN -1
    AT 0, 63 : PRINT MID$(m$, MOD(ph, LEN(m$)) + 1, 1);
    IF MOD(ph, 10) = 1 THEN
      WINDOW 3
      AT 1, 1 : PRINT "SPEED  "; SPEED(); "x  "
      AT 3, 1 : PRINT "FREE   "; INT(FREE() / 1024); "K  "
      AT 5, 1 : PRINT "line   "; n; "  "
      AT 7, 1 : PRINT "frame  "; FRAMES(); "  "
    ENDIF
    PAUSE 2
    CALL tick()
    IF skip THEN EXIT reading
  END REPEAT reading
  IF h >= 0 THEN CLOSE h
  WINDOW
ENDP

PROC caption4()
  PAPER 0 : INK 242 : AT 23, 1 : PRINT "WINDOW, WINDOW PAN, OPEN, FLINE$, FREE, SPEED";
ENDP

REM ---- 8: a photograph -------------------------------------------
PROC photo(; h, i, j, a$, ok)
  CALL begin(8, 60)
  MODE 6
  INK 240 : AT 23, 22 : PRINT "loading a photograph";
  ok = 0
  WHEN ERROR
    REM its 224 colours, 28 to a line, 3 digits each
    h = OPEN("earth.pal", "r")
    FOR i = 0 TO 223
      IF MOD(i, 28) = 0 THEN a$ = FLINE$(h)
      j = MOD(i, 28) * 9
      rgb(i, 0) = VAL(MID$(a$, j + 1, 3))
      rgb(i, 1) = VAL(MID$(a$, j + 4, 3))
      rgb(i, 2) = VAL(MID$(a$, j + 7, 3))
    NEXT i
    CLOSE h
    REM load it into the picture that is not on show
    PICTURE 1, 0
    LOAD "earth" PICTURE
    ok = 1
  END WHEN
  IF ok = 0 THEN
    PICTURE 0, 0 : INK 240
    AT 23, 15 : PRINT "copy EARTH.TAP and EARTH.PAL to c:";
  ELSE
    FOR i = 0 TO 223
      PALETTE 16 + i, 0, 0, 0
    NEXT i
    INK 242
    AT 1, 0 : PRINT "THE BLUE";
    AT 2, 0 : PRINT "MARBLE";
    AT 1, 55 : PRINT "Apollo 17";
    AT 2, 54 : PRINT "7 Dec 1972";
    INK 240
    AT 45, 0 : PRINT "MODE 6";
    AT 46, 0 : PRINT "LOAD PICTURE";
    AT 45, 53 : PRINT "Photo: NASA";
    AT 46, 53 : PRINT "AS17-148";
    PICTURE 1, 1
    REM brightest colours first: clouds, then land and sea
    FOR i = 0 TO 223
      PALETTE 16 + i, rgb(i, 0), rgb(i, 1), rgb(i, 2)
      IF MOD(i, 2) = 0 THEN PAUSE 1
    NEXT i
  ENDIF
  t0 = FRAMES() : limit = 12 * 60
  REPEAT look
    PAUSE 2
    CALL tick()
    IF skip THEN EXIT look
  END REPEAT look
ENDP

REM ---- 10: the computer it all copies ----------------------------
PROC machine()
  CALL begin(10, 60)
  MODE 6
  INK 240 : AT 23, 24 : PRINT "loading a photograph";
  WHEN ERROR
    PICTURE 1, 0
    LOAD "ts2068" PICTURE
    PAPER 241
    INK 242 : AT 1, 1 : PRINT " TIMEX SINCLAIR 2068, 1983 ";
    INK 240 : AT 46, 1 : PRINT " Photo: Thomas Conte, CC BY-SA 2.0 ";
    PAPER 0
    PICTURE 1, 1
  ELSE
    PICTURE 0, 0 : INK 240 : AT 23, 18 : PRINT "copy TS2068.TAP to c:";
  END WHEN
  t0 = FRAMES() : limit = 10 * 60
  REPEAT admire
    PAUSE 2
    CALL tick()
    IF skip THEN EXIT admire
  END REPEAT admire
ENDP

REM ---- 9: how to get at it ---------------------------------------
PROC ending(; i, k, ph)
  CALL begin(9, 12)
  CALL tunemain()
  CALL blend(16, 64, 30, 0, 60, 0, 10, 30)
  CALL gradient(0, 175, 16, 64)
  FOR k = 0 TO 6
    CALL glow(k, 0.6)
  NEXT k
  CALL caption("Esc (BREAK) stops. Then: LIST", "any key: start again")
  CALL neon("LIST ME", 16, 40, 5, 35)
  PAPER 241 : INK 240
  AT 14, 3 : PRINT " It is all BASIC. Change "
  AT 15, 3 : PRINT " a number and type: run  "
  PAPER 0
  ph = 0
  REPEAT wait
    ph = ph + 1
    k = MOD(ph, 7)
    CALL glow(k, 0.5 + 0.5 * sn(MOD(ph * 8 + k * 36, 256)))
    PAUSE 2
    CALL tick()
    IF skip THEN EXIT wait
  END REPEAT wait
  PLAY ""
ENDP
