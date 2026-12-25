# SCLD 2 drawing commands: one design for LeapNext and our hardware

Design brief, 2026-12-22 (Opus designer). **LeapNext has checked it the same day** (`docs/FPGA_DRAWING_BRIEF_CHECK.md` there): accepted with three changes, all in
this text now and marked **(LN)**. **The owner agreed to every choice of section 15 as recommended (2026-12-23); decisions F-193 to F-202.** Not built yet. Marks: **V** read in code or a document, **C** worked out (some by a small script, not by the lab), **I**
estimate, **U** unknown. Times "at 1x" use 1 slot = 0.252 T (C). Not tried in the lab, on a Pi 400 or in an FPGA.

## 1. The design on one page
| # | What | Where | In one line |
|---|---|---|---|
| 1 | Colour rule ("clash") | parameter 15 bit 1 | with commands 4, 7, 8, 12, 14: a cell that gets a dot takes the command's ink, paper, BRIGHT, FLASH |
| 1b | Box operations | parameter 15 bits 2-3, 4 | command 4: set, OVER, or FLIP by the record; bit 4: outline only |
| 2 | FILL | **command 12** | two bit maps, a "waiting" bit a row and **no run list**, so no list can be full; stops at once for BREAK |
| 3 | String | **command 13** and register **$5E** | start it, then OTIR the codes; each write draws one letter |
| 4 | CIRCLE | **command 14** | Leap's circle, each dot by command 8's rule |
| 5 | Flip pending | $52 bit 5 | 1 from a write of $46 until the picture changes |
| 6 | Version | $40 reads **3** | nothing more: no question per command (owner) |
| 7 | Scaled column | **command 15**, kept | a number and a parameter list only |

**Use of the version (owner's decision).** LeapNext changes to these commands when the lab, the Pi 400 and the FPGA all have them. It
carries one version only. For information: a version 2 chip refuses commands 12-14 ($52 bit 0, nothing drawn), ignores parameter 15
bits 1-7 (so an OVER or outline box is drawn as a plain full box), ignores writes to $5E, and reads $52 bit 5 as 0 (V, core/scld2.js).

**Where this departs from the request**
| Asked | Here | Why |
|---|---|---|
| A visited map and a run list | two maps and one bit a row, no list | a list needs a "full" case; this has none, and the bad pictures tried still finish within 0.47 s (C, 5.5) |
| FILL's answer with the touched box | finished or stopped only | the box was for LeapNext's colour copy, which goes |
| String from a buffer or by OTIR | OTIR into $5E | no buffer, no pointer, any RAM address works |
| FRAME as four commands | one box with "outline only" | each dot is touched once, so OVER is right at the corners |
| INVERT "by the record" | FLIP, and OVER beside it | LeapNext's answers and its present code differ here (4.4); it chooses |

## 2. Free places used, and why old programs do not change
| Place | Proof that it is free and ignored today |
|---|---|
| Commands 12, 13, 14, 15 | command() refuses every number not in its list (V). F-177's internal command 9 is not touched |
| Parameter 15 bits 1-7, command 4 | the code reads only p[15] & 1 (V) |
| Parameter 15, commands 7 and 8 | not read at all: 7 reads 0-3, 8-14; 8 reads 0-3 (V) |
| $5E | reads 0, a write does nothing; the register list keeps it for nothing else (V) |
| $52 bit 5 | bits 7, 6 and 0 are the only ones made (V) |
| Parameters 16-19 for command 13 | read only by commands 3 and 10, as the letter's shape (V) |

- **The risk is a program that leaves other bits in parameter 15.** Writers found (V): LeapNext's boxes (0 and 1) (LN), rom-video/text64.asm (1),
  demos/scld2-flip.asm (0), demos/scld2-connect.asm (16-byte tables ending in 0),
  rom-ext bank-f0 (0), bank-f2 and bigmove.inc (0 or 1). Parameter 15 is 0 after a reset. Part L1 greps again before it changes anything.
- **$52 readers found** (V): our demos use AND $80, LeapNext tests bit 7 by RLCA. No reader of the whole byte was found.
- **$40:** tests/added.mjs checks for 2 and changes to 3 in part L4. One program compares it: LeapNext's `rom-ext/commands/bank-f1.asm` (`cp 2`, `jp c`): it takes 2 or more, so 3 is fine (V).

## 3. The colour rule
### 3.1 The rule
It is on when **parameter 15 bit 1 = 1** and the command is 4 (operations 0 and 1), 7, 8, 12 or 14. Other commands ignore the bit.
**The command's four values, "want":**

| Command | Ink | Paper | BRIGHT, FLASH |
|---|---|---|---|
| 4, 12 | window record byte 6; or parameter 29 | byte 7; or 30 | byte 8 bits 2, 3; or 31 |
| 7, 8, 14 | byte 6; or parameter 26 | **byte 7; or 27** (new: these commands had no paper) | byte 8; or 28 |

"Or" is the present BASIC case: window 0, modes 3-6, the ROM's register set in use ($4A = 1) (V, basicInks). Every other case,
including modes 1 and 2 with either register set, uses the selected window's record. Ink and paper are shaded by BRIGHT as today
(0-7 become 8-15) and cut to the mode's colours.

**For each dot the command would draw, in this order:**
1. Clip: outside the window's box (command 7 also: the area of parameters 12-13): nothing at all, the cell too is left alone. **Commands 8 and 14 read no area,
   as command 8 does today (V, `point()`) (LN):** LeapNext leaves 256 there after a scroll.
2. The cell is covered by an open window 2-7 and the selected window is 0: nothing, as today.
3. "BRIGHT 8" and "FLASH 8" (parameter 28 bits 4, 5), where the command obeys them today: want's flag := the cell's own.
4. **If the cell's record is not equal to want** (ink, paper, BRIGHT, FLASH): redraw all 64 dots: a dot that is not the *recorded*
   paper becomes want's ink, any other becomes want's paper. Then record := want.
5. The dot by the present point rule, against the new paper: set to ink; INVERSE: to paper; OVER: turned over; OVER with INVERSE: left.

After the command every touched cell's record is exactly want, also where only paper dots were drawn. No other cell changes.

### 3.2 Edges and special cases
- Step 4 changes the whole cell, also its dots outside the box or below the area. Windows and areas in use start and end on cells (V).
- Ink equal to paper: the cell's old shape is lost for good, as in LeapNext today (C). A stock 2068 keeps it in its bitmap.
- **A cell whose record already equals want is not redrawn.** If it holds dots of a third colour, they stay. LeapNext's line path does the
  same today (it skips a cell whose copy is equal, V). To check: 14.1.
- The second picture has its own records, so the rule works on it too. LeapNext does not colour that picture this way today: 14.8.
- All six modes: the same rule. In 256 colours a cell then holds two colours, which is the point of the option; without the bit nothing changes.
- The watch ($45): held stock cells are drawn before the command, as for every command (V). LeapNext does not need the watch.

### 3.3 Time charge
A cell that is redrawn: 8 rows of whole words, read and written: **64 slots in 256 colours, 32 in 16**. A cell that matches: 0. Then the
dot as today (write 1, or 2 in 16 colours; read 1 with OVER). A line of 256 dots over 32 new cells in mode 2: about 2,300 slots, 580 T (C).

## 4. Command 4: box operations
### 4.1 Parameter 15 for command 4
| Bits | Meaning |
|---|---|
| 0 | 1: the box is paper, not ink (as today). Only for operation 0 |
| 1 | the colour rule (operations 0 and 1; ignored by 2) |
| 2-3 | operation: 0 set, 1 OVER, 2 FLIP, **3 refused** ($52 bit 0, nothing drawn) |
| 4 | outline only |
| 5 | used by FILL; ignored here |
| 6-7 | kept, write 0 |

### 4.2 The operations, on each cell the clipped box touches (M = the box's dots in the cell)
| Operation | Without the colour rule | With it |
|---|---|---|
| 0 set | as today, bit for bit: dots of M in ink (or paper); records change only when x, y, width and height are all multiples of 8 | step 4 of 3.1, then the dots of M in want's ink (or paper). Record = want |
| 1 OVER | in M: a dot of the recorded paper becomes the command's ink, any other becomes the cell's paper. Record: ink := the command's ink, paper kept, BRIGHT and FLASH := the command's | step 4, then the dots of M turned over between want's ink and paper. Record = want |
| 2 FLIP | in M: a dot of the recorded paper becomes the **cell's own** recorded ink, any other becomes the recorded paper. **The record does not change** | the same |

- OVER without the rule is what LeapNext's B5_WXOR does today through command 10 (V), but for BRIGHT 1: there the letter also brightens the cell's paper; here the paper stays, which
  LeapNext finds better (LN).
- FLIP twice gives back the same picture if the cell holds only its two recorded colours. A dot of a third colour becomes paper, then ink (C).
- Window byte 8's INVERSE and OVER bits stay ignored by command 4, as today (V). Programs swap the colours for INVERSE, as LeapNext does.

### 4.3 Outline only (bit 4)
Width or height 0 or less draws nothing. Else up to four boxes one dot thick: the top row; the bottom row if height > 1; the left column between
them; the right column between them if width > 1. **Each is clipped by itself:** an edge off the window is not drawn. No dot is drawn twice.
Without the colour rule and with operation 0 no record changes, even if a side happens to be 8 dots long and in line.

### 4.4 Which operation for INVERT
LeapNext's answers say the paper becomes *its* ink, the cell's. The code today uses the *print* ink (V, B5_WXOR). They differ on a cell drawn in
another ink. **Recommended: FLIP in modes 3-6** (it is what the answers ask, and twice gives the picture back), and OVER with the colour rule in
modes 1-2 with colours 0-7 (what LeapNext does there now); FLIP for colours above 7 there too (LN). If it must stay as it is now: OVER, bits = 4.
`OVER 1 : BLOCK` gives today's INVERT in every case, so nothing is lost with FLIP (LN).

### 4.5 Charge and calls
A cell wholly inside, operation 0: 32 slots (256 colours) or 16. Any other touched cell: 64 or 32. Outline: each cell once a side.

| Statement | Parameter 15 | Slots, mode 2 whole screen | T at 1x (C) | Today (V) |
|---|---|---|---|---|
| BLOCK, modes 1-2 | 2 (with OVER: 6) | 24,576 | 6,200 | 331,000 |
| FRAME | 18 (with OVER: 22) | about 7,000 | 1,800 | 243,000 |
| INVERT, modes 1-2 / 3-6 | 6 / 8 | 49,152 (mode 4: 98,304) | 12,400 (24,800) | 480,000 (375,000) |

Example, on LeapNext's own box routine: B5_BOX4 takes the value for parameter 15 in A in place of XOR A. **About 3 bytes more, and one
LD A,n (2 bytes) in each statement** (C).

## 5. FILL (command 12)
### 5.1 Parameters
| Place | Meaning |
|---|---|
| 0-1, 2-3 | the seed x, y, signed 16 bits, from the top left of the **drawn picture** ($47) |
| 15 bit 0 | 1: paint in paper, not ink |
| 15 bit 1 | the colour rule |
| 15 bit 5 | 0: **rule A**, 1: **rule B** |
| 15 bits 2-4 | not used, write 0 |

Colours as command 4 (3.1). OVER and INVERSE do nothing. The selected window gives colours only: **the place is the whole picture, no window,
no area, the view offset ignored.** LeapNext uses: modes 1-2 with colours 0-7 parameter 15 = 2 (above 7: 0) (LN); modes 3-6 = 32.

### 5.2 Which dots
- **Rule A:** a dot is "set" when it is not its cell's recorded paper, by the picture and records **as they were when the command began**. The
  fill goes over dots that are set as the seed is, or not set as the seed is.
- **Rule B:** the fill goes over dots of exactly the seed's colour number.
- Neighbours are left, right, up and down. Cells covered by open windows 2-7 are walls and are never painted.
- Seed off the picture, or in a covered cell: nothing is drawn and the answer is "finished".

### 5.3 The method: look, spread, paint
Two maps of one bit a dot, **W** ("may be filled, not reached") and **P**. Together: W1 P0 waiting ground; W1 P1 reached, not yet spread;
W0 P1 done; W0 P0 wall. The lab builds these same steps, so that the FPGA can be compared with it.
1. **Look at a row** when it is first needed: read the row's dots, write W by 5.2, clear P. Looked-at rows are always one unbroken range.
2. Set P at the seed. **Keep one "waiting" bit a row (384 bits) (LN):** set when a row gets a reached dot, cleared when the row is spread. Set the seed row's.
3. **Spread a row** (32 dots at a time, left to right): the reached dots, and a dot coming from the word before, grow sideways through W until they
   stop. Clear those bits in W, set them in P. In the row above and below (looked at first if new) set P where W is set under them, and that row's waiting bit. If growth
   reaches the word's left edge and the next dot left is open, set its P bit and mark "again". If marked, go over the row once from right to left.
4. Go down over the **waiting** rows, then up, then down, until none waits. A row that does not wait costs no memory slot.
5. **Paint**, cell rows from the top, cells left to right. M = P in the cell. **The maps are never cleared beforehand: they hold anything at power-on, and what the last FILL left.** A row that was never looked at (step 1) counts as empty in this step: the looked-at rows are one unbroken range, so its first and last row and a compare are enough; the charge does not change. With the colour rule: step 4 of 3.1, then the dots of M in ink
   (or paper), record = want. This one rule serves both seeds: when the seed was set, the dots of M were ink already, so only colours change. Without
   the rule: only the dots of M in the colour; the record becomes the command's **only if all 64 dots are painted**, as LeapNext's boxes give today.

Nothing has to be remembered except the maps and the row bits, so **there is no "full" and no part is ever left out**. It always ends: each spread clears bits in W.
Ink equal to the seed's colour needs no special case. A script of steps 1-4 gave exactly the same dots as a plain flood fill in 32 cases: blank,
small box, checkerboard, two combs, serpentine rows, spiral and random, each in four picture sizes (C).

### 5.4 BREAK, waiting, and other events
- $52 bit 7 stays 1 until the last write. Reading $52 never waits. Interrupts run as long as the program only polls $52.
- **Stop: write 0 to $52.** During look and spread the picture is unchanged. During paint, the cell in work is finished and no other is begun, so
  every cell is wholly old or wholly new, with the right record. Bit 7 goes to 0 after that cell.
- **Answer** ($56, $57): byte 0 = **1 finished, 2 stopped**. Read it when bit 7 is 0; an earlier read waits, as all answers do.
- **Do not start another command or write a parameter while FILL runs:** those writes wait, the Z80 stops, and frames are lost. Poll first.
- $46 and $47 writes, **writes of $4B to $4F** (so a letter, pixel or clear told during a FILL keeps its colours; a letter or pixel begun before the FILL is given up and drawn from stock memory), writes of $53, reads and writes of $55, a read of $57, a read of $5C on the board, and DMA to video memory also wait for the end. After any of them no stop can follow: **while a FILL runs, touch only $52, and stop first.** A program that writes picture memory or records by hand during a FILL gets an
  undefined picture. The watch's cells are drawn after the FILL.
- A mode write, a reset: FILL ends; the picture may be part painted. NEW is software: stop first, then wait for bit 7.
- **A frame interrupt may, during a FILL** (LeapNext's PLAY, checked against `core/` 2026-12-24): read `$27` and select it again afterwards; write `$32` (paging) and restore it; write and read `$80`-`$8D` (second AY). None of these is a SCLD 2 register, so none waits and none ends the FILL's stop. Lab, read in the code; on the board FILL and the second AY are not built.
- **In the lab** the fill is worked out at once and its time charged, as for all commands. It keeps the old contents of painted cells with each cell's
  finishing time until the FILL is over; a stop puts back the cells not yet reached. So the lab can show the finished fill early, never a wrong end.
  A saved machine does not keep this list; a stop just after loading then leaves the fill finished.

### 5.5 Work space and time
The maps lie from $70000 (bank 56): W, then P (section 10).

| Picture | One map | Both | Spread and paint a blank screen, colour rule on | Worst picture tried |
|---|---|---|---|---|
| 256 x 192 | 6,144 | 12K | 116,000 slots, 8.3 ms, half a frame (mode 2) | 1.04 M slots, 74 ms |
| 512 x 192 | 12,288 | 24K | 233,000, 16.6 ms (mode 4) | 3.26 M, 233 ms |
| 512 x 384 | 24,576 | 48K | 319,000, 22.8 ms (mode 5); 466,000, 33 ms (mode 6) | 6.53 M, **467 ms** |

(C, charge rule below.) LeapNext's 6K and 24K are right for one map; its 16K run list is not needed.

| Picture, 512 x 384 in 256 colours | Slots | Time |
|---|---|---|
| every other dot set (checkerboard), seed on one dot | 1,258 | 0.1 ms |
| comb: every other column open, joined at the bottom | 484,000 | 35 ms |
| snake of columns, joined top and bottom in turn | 6,532,000 | **467 ms, 28 frames** (the worst tried) |
| snake of rows | 418,000 | 30 ms |
| zigzag path 3 rows high, band under band, seed in the middle band (LN) | 3,499,000 | 250 ms. **Without the waiting bits 76,085,000, 5.4 s** (LeapNext's own count: 10.8 s) |
| spiral, one dot wide | 2,450,000 | 175 ms |
| box of 20 x 20 | 10,110 | 0.7 ms (256 x 192: 5,502; 0.4 ms) |

A worse picture than the snake of columns may exist (U). BREAK works in all of them. Today: blank 58.6 M T in mode 2 and 242.6 M T in mode 5,
the 20 x 20 box 1.82 M T (V); here about 29,000, 80,000 and 1,400 T at 1x (C).

**Charge:** every 32-bit word of a map read or written: 2 slots, in the order of 5.3; looking at a row: its whole width, plus the row of both maps;
a painted cell: 64 or 32 slots. Records are free, as today.

### 5.6 Example
```
fill:   ld a,$50 : out (SEL),a : xor a : out (DAT),a      ; parameter 0
        ld a,$51 : out (SEL),a
        ld hl,SEED : ld bc,4*256+DAT : otir               ; x, y
        ld a,$50 : out (SEL),a : ld a,15 : out (DAT),a
        ld a,$51 : out (SEL),a : ld a,2 : out (DAT),a     ; rule A, colour rule
        ld a,$52 : out (SEL),a : ld a,12 : out (DAT),a
.wait:  in a,(DAT) : rlca : jr nc,.done
        call BREAKKEY : jr c,.wait                        ; must leave $27 at $52
        xor a : out (DAT),a                               ; stop
.last:  in a,(DAT) : rlca : jr c,.last
.done:  ld a,$56 : out (SEL),a : xor a : out (DAT),a
        ld a,$57 : out (SEL),a : in a,(DAT) : dec a : ret ; Z finished, NZ stopped
```
**About 76 bytes** (C, by hand), plus the colours, which B5_WCOL sends today, plus LeapNext's idle wait before it (9). LeapNext expected 100-150.

## 6. A string (command 13 and $5E)
### 6.1 The rule
| Place | Meaning |
|---|---|
| 16 | font 0-7 (low three bits), section 10 |
| 17, 18 | first and last code allowed (LeapNext: 32, 126) |
| 19 bit 0 | bold: each row := row OR (row shifted right one) |
| 19 bit 1 | use the selected window's cursor (6.3) |
| 24, 25 | column and row of the first letter, in the selected window |
| 26, 27, 28 | ink, paper, flags, exactly as command 10, with INVERSE, OVER and "BRIGHT 8", "FLASH 8" |

1. **Command 13** draws nothing. It sets the count and the reason to 0 and opens the string. The answer index goes to 0.
2. **Each write to $5E** is one code. It waits while the chip is busy, like $51. Then: string not open: ignored. Code outside first..last: reason 2,
   closed. Column (24) + count outside the window, or row (25) outside: reason 1, closed. Else the letter is drawn as command 10 would draw it at that
   column, and count + 1. The shape is 8 bytes at font + 8 x code. Order: bold, then INVERSE.
3. After it is closed every further write is ignored, at no cost. So OTIR may run to its end.
4. **Answers:** byte 0 the count of letters done, byte 1 the reason: 0 none yet, 1 right edge, 2 code, 3 window full. They can be read at any time;
   the read waits for the last letter.
5. A letter in a cell covered by an open window is counted but not drawn, as command 10 (V).
6. Parameters are read at each letter, from the register set in use, and none is changed. So ink may be changed in mid-string.
7. Any other command (also 0), a mode write or a reset closes the string. The records of drawn cells are those of command 10.

There are no control codes in the chip. Codes 128-164 stay with command 10, as LeapNext wants.

### 6.2 Meanwhile, and the charge
Interrupt code may run between letters if it puts $27 back, as LeapNext's does (V). A letter: as command 10, plus 4 slots for the shape: **36 slots in
256 colours, 20 in 16; 68 and 36 with OVER.** 36 slots are 9 T at 1x and 73 T at 8x. OTIR takes 21 T, so at 1x and 2x the string never waits;
at 4x and 8x each letter waits a little, as F-181 allows (C).

### 6.3 With the window's cursor (option)
Window 2-7, open; else command 13 is refused, as command 3 is. Place, colours, wrap and scroll are command 3's, letter by letter; 24-28 are not used.
A window full without scroll: $52 bit 6 as command 3, reason 3, closed. LeapNext does not need this; our window words do. It is built last in
part L3 and can be left out without changing the rest.

### 6.4 Example
With parameters 16-28 as 13 bytes in RAM (20-23 any value), HL = the text, B = its length, up to 64:
```
        push hl : push bc
        ld a,$50 : out (SEL),a : ld a,16 : out (DAT),a
        ld a,$51 : out (SEL),a
        ld hl,TXBLOCK : ld bc,13*256+DAT : otir
        ld a,$52 : out (SEL),a : ld a,13 : out (DAT),a
        ld a,$5E : out (SEL),a
        pop bc : pop hl : ld c,DAT : otir
        ld a,$57 : out (SEL),a : in a,(DAT) : ret         ; A = letters drawn
```
**47 bytes** (C, by hand). About 600 T to set up and 21 T a letter at 1x (C, no wait states counted); today 627 T and 432 to 1,076 T a letter (V).

## 7. CIRCLE (command 14)
| Place | Meaning |
|---|---|
| 0-1, 2-3 | centre x, y, signed 16 bits, in the selected window |
| 4-5 | radius; negative draws nothing |
| 15 bit 1 | the colour rule |

Dots, in this order, with x = 0, y = r, d = 1 - r: radius 0: the centre only. Else (0, r), (0, -r), (r, 0), (-r, 0). Then repeat: x := x + 1; if d < 0 then
d := d + 2x + 1, else y := y - 1 and d := d + 2(x - y) + 1; stop if x > y; draw the four points (+-x, +-y) and, if x is not y, the four (+-y, +-x).
Each is one dot by command 8's rule: colours, INVERSE, OVER, clip and cover. **No dot comes twice** for radius 1 to 2047 (C, by script), so OVER is right.
No answers, and the last position is not changed. Charge: as command 8 for each dot inside, plus the redrawn cells. Radius 20 (112 dots): 112 slots without the colour rule,
up to about 1,400 with it over cells of other colours (V in the lab); at most about 400 T at 1x, against 214,443 T (C, V). A very large radius costs the FPGA time off the screen that the lab does not charge; LeapNext's clamp to 2047 keeps that small.
Call: as 5.6 with 6 bytes and no wait: **about 44 bytes** (C).

## 8. Flip pending ($52 bit 5)
- A write of $46 sets it when the write is accepted (after any wait for the engine), **also if the picture asked for is the one shown**.
- It goes to 0 when the chip changes the picture at line 39, or by a mode write or a reset. Reading $52 does not clear it. Command 0 does not touch it.
- The lab must bring the latch up to date (latchTo(tick)) before it gives the byte. It works in modes 1-6.
- Wait for the flip: LD A,$52; OUT; loop IN A,(DAT); AND $20; JR NZ: **10 bytes** (C) against LeapNext's 62 now, of which it expects to save 40 (V).
- For the picture *after* the one now being drawn: the write may have come after line 39. The bit then stays 1 until the next frame's line 39, which is right.

## 9. Scaled column (command 15): kept, not built
**Kept:** command number 15 and this order, so that nothing else takes them: 0-1 x; 2-3 top, signed; 4 width 1, 2, 4 or 8; 5 flags (bit 0 see-through);
6-7 height; 8-10 texture address; 11 see-through colour; 12-13 area height; 14 shade; 16-18 step down the texture for each line, 8.16 fixed point.
Textures lie in section 10's free places. Until it is built, command 15 is refused. It has its own brief later (F-192).

## 10. One map of video memory
| Banks | Address | Use |
|---|---|---|
| 0-23, 24-47 | $00000, $30000 | the two pictures. Mode 2 uses the first 6 banks of each, mode 4 the first 12, so **the rest is free for textures** (144K and 96K a picture) |
| 48-55 | $60000 | sprite shapes; free for textures if a program uses few sprites |
| **56-61** | $70000-$7BFFF | **FILL's two maps.** A FILL destroys: 56 and half of 57 in modes 1-2; 56-58 in modes 3-4; 56-61 in modes 5-6 |
| **62-63** | $7C000-$7FFFF | **eight fonts of 2K, 256 codes of 8 bytes. No FILL ever touches them** |

- The font's address is $7C000 + 2,048 x font + 8 x code. Codes 32-126 of font 0 are $7C100-$7C3F7: 760 bytes, LeapNext's figure (C).
- **Loading:** by MEMCOPY into video banks 62-63 (LeapNext's 318-319), or at $E0 with $48 = 58. Mode writes, reset and NEW do not clear them. After power-up
  they hold rubbish: the ROM loads its font once at start.
- The replacement shapes kept at $6C-$6F would use one of these fonts too. Mode 1-6 pictures at 512 x 384 in 256 colours fill both pictures, and still all of this fits.
- **Free after all this:** 58-61 for programs that stay in modes 1-2, 59-61 in modes 3-4. In modes 5-6 a program that fills must not keep data in 56-61.

## 11. The FPGA form
### 11.1 How each is done
| Item | In the engine's program |
|---|---|
| Colour rule | the record cache compares record and want; the row comparator that serves question $81 gives each row's "not paper" bits; the letter expander writes them back in two colours. A box joins its mask to those bits first (set, clear, turn over) |
| FILL | byte steps on the maps through a small spread unit; look uses the same comparator, with the seed's colour in place of the paper for rule B; paint is the colour rule's cell routine |
| String | a write to $5E starts one letter: the code gives the address, eight bytes go to the expander, then command 10's routine |
| CIRCLE | command 8's dot routine called 4 or 8 times a step, on the one adder |

### 11.2 New hardware, one list (all I)
| Part | Cells |
|---|---|
| Letter expander fed from memory or from the row comparator; bold; mask set, clear, turn over | 50-75 |
| Spread unit, 8 dots, with the edges in and out | 25-35 |
| 384 waiting bits in the chip's small RAM (6 RAM16), and the step to the next waiting row (LN) | 15-25 |
| A memory byte or a comparator byte into the register file (today there is no path, F-134) | 15-25 |
| Seed colour into the comparator; "record equals want" as a condition | 15-30 |
| "Stop asked" flag and its condition (30 is free, V) | 3-5 |
| $5E: one-code latch, count, open flag, reason; the wait | 20-35 |
| $52 bit 5, version 3 | 2-3 |
| **Sum** | **145-235** |

**No new block RAM** for data: the maps and fonts are in the SDRAM. R1 came out at 1.79 times its estimate (V), so plan with **260-420 cells**.

### 11.3 Program words (I)
| Colour rule and boxes | Lines and points | FILL | String | CIRCLE | Sum |
|---|---|---|---|---|---|
| 90-130 | 30-45 | 190-250 | 50-70 | 60-90 | **420-585** |

### 11.4 Against the room
| | After R2-R5, with second AY and storage | This brief | Limit |
|---|---|---|---|
| Cells | about 14,830 (I) | 260-420 | 20,736 |
| Block RAM | 36-38 (I) | 0, or 1 | 46 |
| Program words | about 1,500-1,540 (I; 1,405 used today, V) | 420-585 | 2,048 after review item S4 (**508-548 free**) |

**The program store is the tight place, not the chip.** The way out is known: a fifth block and a 12-bit program address. JMP and CALL have three unused
condition bits, one of which can carry the twelfth address bit; BT and BF stay in their page (V for the format, C for the use). Decide it when R2's words are counted, and
place the words of commands 12-15 so that nothing older moves. The scaled column's 50-80 words need that fifth block.
Also needed: the 5-bit command number (review item S5), since the 16 entries are all promised.

### 11.5 Speed
The lab charges memory slots only. The engine also spends clocks between them, and the board's engine is slower than the lab's rate while the CPU polls $52 (V, SC4).
A FILL is mostly small steps, so it is the likeliest to be slower than the charge: **U, by how much**. Programs must poll, never count frames. F-192 sets the order: lab
first; the FPGA parts last, after RE; speed charged again from the engine's real rate then.

### 11.6 The three forms
| | Simulator | Pi 400 | FPGA |
|---|---|---|---|
| All of this brief | core/scld2.js | the same program; **not tried on a Pi 400** | engine program and 11.2; not designed further, not measured |

A worst FILL is worked out in the lab in one go. On a Pi 400 that may show as a short stop of the emulator (U): part L2 measures its host time and part L5 lists it for the Pi check.

### 11.7 Notes for part G3 (from the review after L2)
- **Paint needs a place for part of P.** The lab reads a cell row of the maps and then paints. An engine would read 8 words, paint 4 cells, and go on: 256 bits held. 11.2 has no line for them yet. The sum of slots is the same; a stop may fall a few cells differently.
- **The paint step needs P only** (M = P): W need not be read there. The lab charges it, as the figures of 5.5 do, so the estimate errs on the safe side.
- **Rows never looked at are empty** (5.3 step 5): a first and a last looked-at row and a compare. Without it a FILL paints what an earlier one left.
- **The register set and the window are fixed when the command starts:** $4A does not wait, and a FILL is long enough for a program to change it.
- **$4B to $4F wait while a FILL runs** (SC10 of fpga/SCLD2_REST_PLAN.md says the same).

## 12. Tests and demo
Node units in a new tests/scld2-draw.mjs; small pictures checked against a plain model written separately in the test, not against the device's own code.

| Part | Checks | Planted faults, each must be found |
|---|---|---|
| Colour rule | commands 4, 7, 8 and 14 with OVER and INVERSE, modes 1-6, both register sets, window 0 and 3, covered cells, area height; every touched record = want, no other record or dot changes | paper not taken; the redraw uses the new paper to test old dots; one flag left out of the compare; a clipped dot touches its cell |
| Boxes | operations 0-3, outline 1 x 1, 1 x n, n x 1, each edge off the screen; **parameter 15 = 0 and 1 equal to the old code on 500 random boxes** | a corner drawn twice; FLIP changes the record |
| FILL | rules A and B, both seeds, colour rule on and off, all pictures of 5.5 (the zigzag with its slot count) at small and full size against a plain fill; open windows; a stop at 20 times; interrupts counted while polling; fonts unchanged | no pass from right to left; stops after the second sweep; the waiting bits not used (the zigzag's count tells); a stop leaves half a cell; the maps one byte too long into bank 62 |
| String | equal to command 10 letter by letter; edges; codes 31, 32, 126, 127; bold with INVERSE; OTIR longer than the row; 8x | bold after INVERSE; the count includes the refused code |
| CIRCLE | against the rule in 7 for radius 0-50 and 383; half off each side; OVER twice gives back the picture | a pole drawn twice |
| Flip bit | before and after line 39; the same picture; mode write; read twice | cleared by reading |
| Old behaviour | the existing SCLD 2 units and the demos' pictures unchanged; $40 = 3 | |

**Demo, demos/scld2-draw.asm** (one file, SPACE goes on). Each page has a title, one sentence that says what to look at, and the time by the chip's own line counter:
1. "Two ways to colour": the same lines and boxes over coloured letters, left without the rule, right with it.
2. "Turn over": FLIP over a coloured picture and back. 3. "Fill": a room, a spiral, a comb, then a fill stopped by a key, with "finished" or "stopped" printed.
4. "A row in one go": a screen of text by command 10, then by the string, both times shown. 5. "Circles": a target in clash colours, and OVER circles that vanish.
6. **Speed page:** boxes, fills, letters, circles a second, at the present CPU speed, with "charged by the lab's rule" under it. The owner looks at it and types a test in LeapNext later.

## 13. What LeapNext can take out, and answers to its questions
| With | LeapNext can remove (its own figures, V) | New code (C) |
|---|---|---|
| Colour rule, lines and points | about 950 bytes in bank 4 (PX_WALK 574 of them) | about 16 |
| Colour rule, boxes, FLIP | about 900 in bank 5 (571 from B5_CELLS to B5_WXOR) | about 20 |
| Both | the colour copy, 768 bytes of RAM at $E800 | 0 |
| FILL | 1,773 in bank 5, 38 in bank 0, about 110 of F5_TCH, 32K of scratch banks | about 85 |
| String | about 200 (B5_PRINT); 760 + 100 in slot 0 if every letter uses the chip's font | 47 and the font load |
| CIRCLE | about 400 | about 44 |
| Flip pending | about 40 of 62 | 10, inside that figure |

**"New code" counts the port writes only (LN).** With the choice of parameter 15, limits, colours and counting the text LeapNext expects: lines and points 20-30, boxes 60-80, FILL 115-135,
CIRCLE 45-60, the string 110-130 for each print path. Net, its estimate: about 900 bytes in bank 4, 3,000 in bank 5, and 768 of RAM.
FRAME must send its box uncut (at most one dot outside the screen), BLOCK a cut one; a width above 32,767 counts as negative (LN).

The colour copy can go only when **everything** that reads it is changed: see 14.3. The lists overlap a little (cell routines used by FILL and boxes), so do not add them up.

**Answers (LeapNext's answers document, section 7)**
1. Rule A with the colour rule in FILL: **yes**, command 12, parameter 15 = 2.
2. How a program asks: **it does not.** $40 reads 3 when the commands are in; you change over once, when all three forms have them (owner).
3. One option for FILL and drawing: **yes**, the same bit. The touched-cells box: **left out**, since the copy goes.
4. A board reset: **added RAM keeps its contents**; at power-up they are not cleared (V, F-82).
5. The board's DMA: **places 0 and 1 are in, both ways, and fills to both** (V, F-83 and ts_dma.v; the bench ran a *dma loop, not every pair).

**(section 8)**
1. The rule in commands 4, 7, 8 and FILL: **yes**, and in CIRCLE. With it the copy can go.
2. String stops at a code outside the range, with the count: **yes**, also at the right edge.
3. A font safe from FILL: **banks 62-63**, video address $7C000 on, eight fonts.

## 14. To check by LeapNext
**All 11 answered, 2026-12-22 (`docs/FPGA_DRAWING_BRIEF_CHECK.md` section 2):** agreed, but for the points marked (LN) above. From item 5: LeapNext writes parameter 15 before every line and point.
From item 11: its texts end in 0, so it counts first; code 127 prints as a space.

1. A cell whose record already equals the print colours but holds dots of a third colour keeps them (3.2). Can that happen in modes 1-2, and does it matter?
2. INVERT in modes 3-6: FLIP (the cell's own ink) or OVER (the print ink, as the code does now)? (4.4)
3. What else reads or writes the colour copy: ATTR, scroll, COPY, screen load and save, the editor? Question $81 and $5C give the records instead.
4. PX_INK sends the paper from the attribute's three bits. In modes 3-6 with colours above 7 it must send the real paper **if** you turn the rule on there. Do you?
5. Parameter 15 now matters to commands 7 and 8. Is it written before each of them, or once and never changed? A box and a line share it.
6. FILL without the rule: a record changes only for a wholly painted cell. Your boxes give the same today: right for all six modes?
7. Banks 56-61: may a BASIC user have data there by MEMCOPY (312-317)? A FILL destroys it. This needs a line in your manual.
8. With the rule in the chip, a second picture in modes 1-2 follows it too. Do you want that (your owner's decision)?
9. The BREAK loop of 5.6 leaves $27 at $52, and your interrupt puts it back. Is any other code run there?
10. The circle's steps in section 7 against your routine, dot for dot, also with the clamp.
11. String: first code 32, last 126, bold as a flag, 13 bytes at once from RAM. Does your print state fit that block? Is the pound sign (96) or (c) (127) treated apart?

## 15. For the owner
**Answered 2026-12-23: yes to all six as recommended.**

| Choice | What you would see | Recommended |
|---|---|---|
| A. A long FILL | nothing changes for up to about half a second in the worst picture tried, then it is painted from the top down. An ordinary fill looks instant | yes; showing the growth would need a second way of working and would leave half-coloured cells at BREAK |
| B. BREAK in a FILL | the part already painted stays, in whole cells; it is not undone | yes, as a stock program would leave it |
| C. INVERT in modes 3-6 | over text of several colours: each letter keeps its own colour (FLIP), or all take the present INK (as now) | **FLIP**: doing it twice gives the picture back |
| D1. A second picture drawn on in modes 1-2 | drawing there gets the 8 x 8 colour rule, like the first picture | yes: one rule for both, and faster PRINT |
| D2. After LOAD of a picture in modes 1-2 (LN) | with the rule, a line across a 256-colour picture turns each 8 x 8 cell it crosses into two colours | **no rule, as today** |
| E. Memory behind FILL | a FILL overwrites video banks 56-61 (fewer in small pictures); fonts are safe | yes |

## 16. Build order
Lab first. Each part is one Sonnet builder's work, with its tests and register-list text, committed when it passes.

| Part | Contents |
|---|---|
| L1 | $52 bit 5, parameter 15 for commands 4, 7, 8 (sections 3, 4, 8). Grep of parameter 15 writers first. Correct SCLD2_REGISTERS.md, which says points obey the area. LEAPNEXT_CHANGES.md |
| L2 | FILL (5), with the stop, the maps in banks 56-61, the host time of the worst picture |
| L3 | String and fonts (6, 10); the window option last |
| L4 | CIRCLE (7); $40 = 3 |
| L5 | The demo, its speed page, COMMANDS and PI_HARDWARE lines, the Pi 400 check list |
| Then | LeapNext tries them in the lab on a branch; the Pi 400 is tried; the FPGA parts after RE: **G1** store and dispatch (S4, S5) with the flip bit; **G2** colour rule and boxes; **G3** FILL; **G4** string and CIRCLE. Release build after each |

**$40 becomes 3 in L4, when all commands are in the lab (LN),** not in L1.
**The FPGA stays at version 2 until the G parts, and its tests compare it with core/scld2.js.** So L1 gives the lab's chip one start option, version 2 or 3
(3 by default); version 2 turns off everything in this brief, and the FPGA comparisons use it. Part G4 removes the option.
Reviews: one Opus review after L2, one after L5.

## 17. What a reviewer should attack
1. **Program words** (11.3): the least certain figure, and the one with least room. FILL's 190-250 has not been written out.
2. The proof that nobody leaves other bits in parameter 15 (section 2): it is a search, not a proof about programs we have not seen.
3. FILL's third step: is one pass each way enough for every row? The script says yes for 32 pictures, LeapNext's for 3,000 random ones (LN); an argument is that growth in the second pass always enters from the right (C).
4. A stop in the lab: putting cells back must also be right with a frame flush, a DMA or a save in between.
5. FLIP and OVER on cells of more than two colours (4.2).
6. The real speed of FILL on the board (11.5), and whether a worse picture than the snake of columns exists.
7. $5E while the CPU runs at 8x and an interrupt comes between letters: the wait must be the same as $51's.

## 18. Proposed decision rows (entered in DECISIONS.md, 2026-12-23; the text there wins)
| Row | Text |
|---|---|
| F-193 | The colour rule is parameter 15 bit 1, for commands 4, 7, 8, 12, 14; lines, points and circles take their paper from window byte 7 or parameter 27. |
| F-194 | Command 4: parameter 15 bits 2-3 set, OVER, FLIP (3 refused); bit 4 outline only. Values 0 and 1 behave as version 2. |
| F-195 | FILL is command 12: rules A and B, two maps, a waiting bit a row, no run list, whole drawn picture, stop by command 0 with whole cells; answer 1 finished, 2 stopped. |
| F-196 | Video banks 56-61 are FILL's; 62-63 are eight 2K fonts that no command writes. |
| F-197 | A string is command 13, then codes to $5E; it stops at the right edge or a code outside a range and gives count and reason. |
| F-198 | CIRCLE is command 14, Leap's midpoint circle, each dot by command 8's rule. |
| F-199 | $52 bit 5 is "flip pending", not cleared by reading. |
| F-200 | $40 reads 3; there is no question per command (owner, 2026-12-22). |
| F-201 | Command 15 and its parameter list are kept for the scaled column (F-192). |
| F-202 | Lab parts L1 to L5, then the FPGA parts G1 to G4 after RE; a fifth program block is allowed if the words need it. |
