// Programs for the trial (the plan's list; LeapNext has no DATA statement).
"use strict";
const fill = (n) => Array.from({ length: n }, () => 'f = f + 1');

export const CASES = [
  { name: 'arrays-strings', expect: '2870 hello abcd 42', lines: ['DIM a(21)', 'DIM s$(5,10)', 's$(2) = "hello"', 't = 0', 'FOR i = 1 TO 20', 'a(i) = i * i', 't = t + a(i)', 'NEXT i', 'CALL p(7)', 'x$ = "ab" + "cd"', 'PRINT t; " "; s$(2); " "; x$; " "; r', 'END', 'PROC p(n):', 'r = n * 6', 'ENDP'] },
  { name: 'many-banks', expect: 'j 3600', lines: ['f = 0', 'GOTO a1', ...fill(1800), 'a1:', ...fill(1800), 'PRINT "j "; f + 1800'] },
  { name: 'recursion', expect: 'd 2000', lines: ['d = 0', 'CALL r(2000)', 'PRINT "d "; d', 'END', 'PROC r(n):', 'IF n > 0 THEN', 'CALL r(n - 1)', 'd = d + 1', 'ENDIF', 'ENDP'] },
  { name: 'float-fn', expect: 'v', lines: ['DEF FN d(x) = x * 2.5', 'y = FN d(3) + SQR(2) + SIN(1)', 'PRINT "v "; y', 'RANDOMISE 5', 'PRINT RND(6) + 1; " "; RND(6) + 1'] },
  { name: 'graphics', lines: ['PALETTE 2, 255, 128, 0', 'INK 2 : CIRCLE 128, 96, 50', 'INK 5 : FILL 128, 96', 'INK 2 : BLOCK 0, 0, 7, 15 : GRAB 0, 0, 0', 'SPRITE 0, 60, 80, 0', 'SPRITE 1, 100, 80, 0, 1', 'PRINT "g"'] },
  { name: 'play', expect: 'played', lines: ['PLAY "T150 O5 cdefgabC", "O4 9c9g"', 'PAUSE 30', 'PLAY ""', 'PRINT "played"'] },
  { name: 'file', expect: 'hello', lines: ['h = OPEN("log.txt", "w")', 'FPRINT h, "hello"', 'CLOSE h', 'h = OPEN("log.txt", "r")', 'PRINT FLINE$(h)', 'CLOSE h'] },
  { name: 'when-error', expect: 'error 5', lines: ['WHEN ERROR c, n', 'x = 1 / 0', 'ELSE', 'PRINT "error "; c; " line "; n', 'END WHEN'] },
  { name: 'font', lines: ['FOR i = 0 TO 767', 'POKE 30000 + i, 170', 'NEXT i', 'FONT 30000', 'PRINT "abc"'] },
  { name: 'big-arrays', expect: 'big 2999 ok', lines: ['DIM a(3000)', 'DIM w$(600, 32)', 'FOR i = 0 TO 2999', 'a(i) = i', 'NEXT i', 'w$(599) = "ok"', 'PRINT "big "; a(2999); " "; w$(599)'] },
  { name: 'picture-file', expect: 'back', lines: ['CIRCLE 100, 100, 40', 'SAVE "shot" PICTURE', 'CLS', 'LOAD "shot" PICTURE', 'PRINT "back"'] },
  { name: 'unset', lines: ['DIM a(5)', 'DIM s$(3, 8)', 'PRINT "["; q; "]["; z$; "]["; a(3); "]["; s$(1); "]"', 'q = 1', 'z$ = "x"'] },
  { name: 'error-line', expect: 'ERROR 5 LINE 3', lines: ['a = 1', 'b = 0', 'PRINT a / b'] },
];
