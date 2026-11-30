; Where things are in ONE HOME ROM, the stock one. Bank code uses only these names, never typed-in numbers, so
; another ROM build needs only another list like this (docs/ROM_PLAN.md, "Three versions"). The build checks the
; bytes at each routine it relies on.
ERRORCODE equ $0053             ; the stock error handler, after the first two instructions at $0008
CLS       equ $08A6             ; the CLS statement: both parts of the screen
ENDBTT    equ $1AB9             ; end of a statement
BREAKREPORT equ $1ABE           ; "BREAK into program"
ENDTEM    equ $1B4A             ; checking a line: look for ":" or the end of the line, then carry on
NONSENSE  equ $1BED             ; "Nonsense in BASIC"
TEM6      equ $1BE5             ; read a numeric expression (when checking: also stores the number's hidden copy)
FP2A      equ $3193             ; take a number off the calculator's stack: A; carry if 256 or more, NZ if negative
REPORTB   equ $1F29             ; "Integer out of range"
ENDOFFILE equ $11DF             ; "End of file"
IOERROR   equ $2567             ; "Invalid I/O device"
; System variables (Technical Manual).
CHADD     equ $5C5D
XPTR      equ $5C5F
