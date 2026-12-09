; Where things are in ONE HOME ROM, the stock one. Bank code uses only these names, never typed-in numbers, so
; another ROM build needs only another list like this (docs/ROM_PLAN.md, "Three versions"). The build checks the
; bytes at each routine it relies on.
ERRENTRY  equ $0008             ; the stock error entry (RST 8)
ERRORCODE equ $0053             ; the stock error handler, after the first two instructions at $0008
CLS       equ $08A6             ; the CLS statement: both parts of the screen
ENDBTT    equ $1AB9             ; end of a statement
BREAKREPORT equ $1ABE           ; "BREAK into program"
ENDTEM    equ $1B4A             ; checking a line: look for ":" or the end of the line, then carry on
NONSENSE  equ $1BED             ; "Nonsense in BASIC"
TEM6      equ $1BE5             ; read a numeric expression (when checking: also stores the number's hidden copy)
OPTEST    equ $2AD0             ; the evaluator after a value: is an operator next? Wants B = 0 and FLAGS bit 6 for the value's kind
FP2BC     equ $3160             ; take a number off the calculator's stack: BC (size); carry if over 65535, NZ if negative
FP2A      equ $3193             ; take a number off the calculator's stack: A; carry if 256 or more, NZ if negative
REPORTB   equ $1F29             ; "Integer out of range"
ENDOFFILE equ $11DF             ; "End of file"
IOERROR   equ $2567             ; "Invalid I/O device"
REPORTK   equ $23EE             ; "K Invalid colour"
STKA      equ $30E6             ; put A on the calculator's stack
EXPRN     equ $2854             ; read any expression onto the calculator's stack (FLAGS bit 6: numeric)
CHOOSESTREAM equ $1230          ; make stream A the current one ($FD: the lower lines)
INCH      equ $11E1             ; one character from the current channel: carry and A = it; NC Z = none yet; NC NZ = the end
PRINTA    equ $0010             ; print A on the current stream
X_CALC    equ $134E             ; reset the calculator's stack and memory pointers (start of every statement)
CLASS5GO  equ $25D6             ; CAT's, FORMAT's, MOVE's and ERASE's class 5 routines after LD B,token
IOERRAT   equ $146E             ; OPCHAN's RST 8 "Invalid I/O device" (the OPEN door)
RAISE     equ $0055             ; report L (stock's error handler, after it has read the number)
EDERROR   equ $0BE5             ; the line editor's error address: on top of the error stack while it waits
; Channels (docs/MACHINE_PLAN.md 2.9): bank 0's channel code.
INSERT    equ $12BB             ; make BC bytes of room at HL, moving what is there up and the pointers with it
NEXTREC   equ $1720             ; stock's RECLEN: HL = a variable (or line): DE = the next one, BC = this one's length; HL kept
DELREC    equ $1750             ; delete BC bytes at HL, moving what follows down and the pointers with it
CLOSTR    equ $140D             ; CLOSE's tail for K, S and P: POP HL : RET (back to RSTSTR, which resets the stream)
CSTRTA    equ $1407             ; CLOSE's table of letters
CLOSEGOON equ $13D0             ; CLOSE after LD HL,CSTRTA (the close door is at $13CD): look the letter up
; System variables (Technical Manual).
CHADD     equ $5C5D
LASTK     equ $5C08             ; the last key pressed
SV_FLAGS  equ $5C3B             ; bit 3: letters, not keywords; bit 5: a key has been pressed
SV_FLAGS2 equ $5C6A             ; bit 3: CAPS LOCK
KCUR      equ $5C5B             ; the editor's cursor
FLAGX     equ $5C71             ; bit 5: INPUT is running
FRAMES    equ $5C78             ; three bytes, low first: frames since start-up, counted by stock's interrupt
STKEND    equ $5C65             ; the end of the calculator's stack: the next number goes here
RAMTOP    equ $5CB2             ; the last byte of BASIC's memory (the stock room check is against it)
XPTR      equ $5C5F
STRMS     equ $5C10             ; streams -3 to 15: offsets into CHANS, plus 1; 0 = closed
CHANS     equ $5C4F             ; where the channel records start
CURCHL    equ $5C51             ; the record in use
VARS      equ $5C4B             ; the variables (the program ends before it)
ELINE     equ $5C59             ; the line being typed (E_LINE)
WORKSP    equ $5C61             ; the workspace (the typed line ends before it)
PROG      equ $5C53             ; the program; the byte before it ends CHANS ($80)
