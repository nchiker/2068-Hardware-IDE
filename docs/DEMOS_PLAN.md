# Demos plan: the remake of the lab's demos

Drafted 2026-12-04 (Fable, the owner approved a large model). A plan only: nothing is built, no other file is changed.
It is the step after step G (`STEP_G_PLAN.md`). Marks: **V** = measured or seen in this study, **I** = estimated.
Everything here is **not tried on a Pi 400**. No new hardware and no new `*` word is needed, so there is no new FPGA note.

## 0. The owner's words, and what was looked at
"All of the demos are rather boring and some like added memory - no explanation. Screens and Move - look basically the
same. New color looks impressive. Bigger Screen - isn't bad. Video from BASIC - is mostly ugly. Files on c - not really
well explained - Motion uses none of the graphics - just sprites and windows but not really well." And: "make the program
listings in the demos easier to read."

Each demo tape was loaded as the lab loads it and its frames were looked at (V; scratch scripts, not in the repo):

| Demo now | What the screen shows (V) | The trouble |
|---|---|---|
| Added memory | Three lines of text: `BANKS 016`, `GOOD 016`, then a STOP report | No picture of a bank, no reason to care |
| Screens in memory | The words PICTURE ONE / PICTURE TWO swapping, then a time | Two near-empty screens |
| MOVE in classic BASIC | The same two words swapping | Looks the same as the one above |
| New colours | The 256-colour chart, then 16 bars | Good. No words on the screen |
| Bigger screens | A fan of lines, colour boxes, a ruler of digits, "THE LAST ROW" | Fair. Reads as a test card |
| Video from BASIC | 13 unrelated test screens: dotted lines, a cross, `#` signs, "POINT 1" on brown | Test patterns, no design, no story |
| Files on c: | Text scrolling by: "FILE DEMO 0-15", a CAT, log lines | Says what ran, not what it is for |
| Motion | Black screen, flat boxes as ship and mines, a striped wall, a blue gauge | No drawn scenery; the pictures only hold a gauge |
| Pi pins | A count, the clock, a temperature | Not named by the owner; left almost alone |

## 1. The new list (eight demos, was nine)
| # | Name | Kind | One line |
|---|---|---|---|
| 1 | Added memory | BASIC, stock ROM | A drawn map: 8 slots, 16 banks, a line from slot 5 to the bank chosen; one address gives 16 answers |
| 2 | Flip book (merges Screens + MOVE) | BASIC + the MOVE code | 8 pages of a turning box are drawn slowly, kept with `*PUT`, played with `*GET`, then played again by classic `MOVE` |
| 3 | New colours | machine code (kept) | The same chart, with a title and captions, and a new stage: the palette moves, the picture does not |
| 4 | Bigger screens | machine code (kept) | The same four modes, with plain captions in place of the ruler and "THE LAST ROW" |
| 5 | Video from BASIC | BASIC | Rings that clash, then do not; a town at sunset that turns to night by palette alone; a 64-column page |
| 6 | Files on c: | BASIC | It counts its own runs in a file, saves and loads a picture in a blink, keeps notes, shows `m:` |
| 7 | Motion | BASIC | A small game: fly over drawn hills that scroll, catch stars; the hills you see are the hills you hit |
| 8 | Pi pins | machine code (kept) | One caption line added |

## 2. Rules for every demo
**Captions on the 2068 screen.** Few words, sentence case, at most 32 letters (64 in modes 3-6).
- Row 0: the title, as an inverse bar, there for the whole demo.
- Row 21 (row 45 in modes 5-6): one caption for each stage. One subroutine prints it and clears the rest of the row.
- Motion only: title and caption are the two lines of the lower screen (`PRINT #1`), because the camera moves the picture.
- A stage waits with `PAUSE n`, so **any key moves on** at once. No demo needs a key except Motion (and SPACE in the two machine-code ones, as now).
- Every demo ends with a last caption and `STOP`, so `LIST` works straight away.

**Listings easy to read.**
- Sections start at 100, 200, 300... Each starts with a `REM ---- heading ----` line. Lines step by 10.
- One idea a line. A line is at most 64 characters (two rows of a 32-column listing). `DATA` lines may be longer.
- Long names in small letters for plain numbers (`shipy`, `camx`, `score`); keywords stay capitals.
- **BASIC's own rule (V):** a `FOR` counter, an array and a string have one-letter names. `FOR band=...` is "C Nonsense". Each loop says what its letter means in a `REM` or on the `FOR` line's neighbour.
- Subroutines at 9000 up (caption at 9000), `DATA` at 8000 up.
- A `REM` line costs 0.3 ms when run (V), a long name costs nothing measurable (`LET camx=camx+2` 5.5 ms, `LET x=x+2` 5.8 ms; V). So headings may stand in a loop, but keep a game's loop to one.
- Variables used in a loop are made first in the program (BASIC searches them in the order they were made; I).
- **The source is a text file for each demo**, `demos/<name>.bas`, one BASIC line a line, read by `demos/basic-tape.mjs`. The demo arrays in `basic-tape.mjs` (`SCREENS_DEMO`, `VIDEO_DEMO`, `FILES_DEMO`, `MOTION_DEMO`, `DEMO`) are deleted in the part that replaces each.

**The Demos list.** Name, then one line: "Fits ..." and what it shows, at most 80 letters with the keys (two lines of about 40, as now). Eight rows instead of nine, so the panel still fits at 1024x600.

## 3. What was measured for this plan (V, scratch; mode 2; a program with 12 long-named variables)
Time added to one pass of an empty `FOR`/`NEXT` (6.3 ms), FRAMES over 100 passes.

| Statement | Before G | G in progress (uncommitted ROM, 22:26) |
|---|---|---|
| `LET camx=camx+2` | 5.5 ms | 5.7 |
| `LET k$=INKEY$` | 6.0 | |
| `IF k$="q" THEN ...` (not taken) | 4.8 | |
| `LET x(n)=x(n)-6` (array) | 13.6 | |
| `LET n=1+INT (RND*3)` | 23.3 | |
| `*SPRITE 0,shipx,shipy` | 12.3 | 8.3 |
| `*SPRITE 0,60,shipy` | | 7.2 |
| `*SPRITE n,x(n),y(n)` (arrays) | 22.0 | |
| `*CAMERA camx,0` | 5.8 | 5.0 |
| `*TOUCH 60000` | 7.0 | 4.8 |
| `*FLIP` (with its wait for the frame) | 10.5 | 10.3 |
| `*BOX 10,10,20,20` | 17.8 | 16.0 |
| `*PALETTE 40,100,150,200` | 8.3 | 8.3 (bank F1 keeps stock's routines) |
| `*PALETTE 40,x*4,150-x,200` | 13.6 | |
| `INK 5` | 2.7 | |
| `PLOT 50,50: DRAW 20,10` | 12.1 | |
| `CIRCLE 100,80,10` | 513 | stock's code: G does not change it |
| `PRINT #1;AT 1,6;score` | 11.1 | |
| `*GET p` in a loop | 71 (14 a second) | about the same (I; 52 a second in the Flip book since step M, by the DMA) |
| `MOVE "GET",p` by ON ERR | 125 (8 a second) | the same |

- These are higher than the brief's figures (a `LET` 2.2 ms, `*sprite` 4 ms) because a real line has a sum and a variable or two. **Plan with this table.**
- Rules of thumb from it: no arrays and no `RND` in a game loop; a literal is cheaper than a variable; a `CIRCLE` belongs in setup, never in a loop.
- The "G in progress" column must be measured again when step G is committed.
- **Loading (V):** a demo tape plays at real tape speed. From `LOAD ""` to the first statement: 19 s for today's Motion (2,280 bytes), 32 s for a 4,143-byte tape. About 4 s plus 6.8 s for each 1,000 bytes. Readable listings are longer. See question 1.

Other facts found (V):
- Bank switching works from classic BASIC on both ROMs: `OUT 39,21: OUT 47,b` puts bank b at 40960 (after `CLEAR 40959`); `OUT 39,24: IN 47` gives 16.
- Classic `MOVE "GET",n` reads the pages `*PUT n` wrote, and the MOVE code runs under the `*` commands ROM. One tape can show both.
- `*BOX` in modes 1-2 takes 0-255: a band the full width is two boxes of 128.
- **The lower screen belongs to each picture.** Text printed there with picture 0 drawn is gone when picture 1 shows. A score line must be printed on both.
- `ON ERR GO TO` catches the file errors (an `INPUT #` on a new file), so a demo can tell "first run" and "no card".
- **`demos/basic-tape.mjs` stores `.5` as 5 and `2.5` as 2 then nonsense** (it reads digits only). It also lacks `GO SUB`, `RETURN`, `DATA`, `READ`, `RESTORE`, `INT`, `RND`, `SIN`, `COS`, `SQR`, `PI`, `IN`, `BRIGHT`, `INVERSE`, `AND`, `NOT`, `TAB`. Part 0 fixes both.

## 4. The demos

### 4.1 Added memory
**Must show:** 128K is 16 banks of 8K, and one slot of the 2068's 64K is a window that can look at any of them. That is the whole idea of added memory, and the picture says it.

| Stage | Caption (row 21) | Drawn | Time |
|---|---|---|---|
| 1 | `The Z80 sees 64K: 8 slots of 8K` | Row of 8 white boxes across the screen, numbered 0-7, labelled ROM, ROM, SCREEN, BASIC...; outlined with `DRAW` | 3 s |
| 2 | `Added: 16 banks of 8K = 128K` | Row of 16 black boxes lower down, numbered 0-15 | 3 s |
| 3 | `Slot 5 is a window on one bank` | Slot 5 turns bright yellow; a line is drawn from it to bank 0 | 3 s |
| 4 | `OUT 39,21: OUT 47,bank picks it` | The line steps from bank to bank; each bank gets a colour as `POKE 40960,colour` writes into it | 6 s |
| 5 | `One address, 16 different bytes` | The line jumps at random; a big box under slot 5 takes the colour that `PEEK 40960` reads, with "bank n" in it | 8 s |
| 6 | `OUT 47,255: the 2068 as it was` | The line goes; slot 5 turns white again | end |

- Blue paper, white ink, the stock screen. The line is drawn and rubbed out with `OVER 1`.
- With more than 16 banks fitted (224) the title bar says so and the picture shows the first 16.
- **Needs:** added memory only (`withMemory`). The stock ROM. **List:** "Fits memory. BASIC: 16 banks behind one slot of the 2068."
- **BASIC, about 55 lines.** A scratch version ran on the stock ROM and on the `*` commands ROM (V). Speed does not matter: about 25 s in all (I).
- **Second part (owner, 2026-12-08):** a table of 1,536 stars, 32 letters each, kept in banks 0-5 by `*store`, `*dma` and `*fetch`
  (`STORE_FETCH_PLAN.md`). It needs the `*` commands; the memory needed is still 128K. The whole demo is now about 2 minutes.
```
100 REM ---- names ----
110 CLEAR 40959: LET window=40960
120 LET select=39: LET data=47: LET slotfive=21
400 REM ---- a colour into every bank (b = bank) ----
420 FOR b=0 TO banks-1
430 OUT select,slotfive: OUT data,b
440 LET colour=1+b-7*INT (b/7): POKE window,colour
450 GO SUB 9100: REM the line to bank b
470 NEXT b
```
- **Test:** the eight slot boxes and 16 bank boxes are there (pixel counts by row); after stage 4 each bank's first byte holds its colour (read through the mapper) and the 16 boxes show 7 different colours; in stage 5 the big box's colour equals the bank's byte in at least 5 frames sampled; captions 1-6 seen in order; slot 5 register is `$FF` at the end; `9 STOP statement`; BASIC still runs a typed `PRINT 1`. On 128K and on 1,792K.
- The old machine-code check (every bank good, 16 and 224) stays as a test: `demos/memory-banks.asm` moves to `tests/` with `tests/added.mjs` (question 4).

### 4.2 Flip book
**Must show:** a picture that takes a second to draw comes back from added memory in a fifteenth of a second, so memory makes animation possible in BASIC. And the same pages can be reached from classic BASIC with no ROM change.

| Stage | Caption | Drawn | Time |
|---|---|---|---|
| 1 | `Drawing page 3 of 8` (counts) | A wire box turned a little more on each page, white on blue, drawn line by line while you watch; `*PUT p` after each | about 8 s (I; 14 s in the scratch, which worked each corner out twice) |
| 2 | `*GET plays them: 14 a second` (number measured by the program; 52 since step M, by the DMA) | The box turns smoothly, 10 turns. Each page carries its own "page n" mark, so the count spins too | 6 s |
| 3 | `Classic BASIC: MOVE "GET",n` | The same pages, played by `MOVE` through `ON ERR` | 5 s |
| 4 | `Same banks, stock ROM: 8 a sec` then `Drawn once. Played from memory.` | The last page stays | end |

- The scratch version ran as written: `*GET` 14 a second, `MOVE "GET"` 8 a second, on one tape (V). After step G `*GET` is about the same: its time is the 6,912-byte copy (I). Since step M the copy is the DMA's: 52 a second.
- **Needs:** `rom: 'stock-commands'` and memory. **List:** "Fits * commands, memory. BASIC: 8 pages drawn, then played. *PUT, *GET, MOVE."
- **BASIC, about 50 lines, plus the MOVE code** (`demos/basic-move.asm`, unchanged, loaded by line 10).
```
200 REM ---- draw 8 pages (p = page, c = corner) ----
210 FOR p=0 TO pages-1
220 CLS : GO SUB 9200: REM title and page number
230 LET turn=p*PI/2/pages
240 FOR c=0 TO 3
250 LET x1=128+60*COS (turn+c*PI/2)
...
290 PLOT x1,y1: DRAW x2-x1,y2-y1: DRAW 0,60
300 NEXT c
310 *PUT p
320 NEXT p
400 REM ---- play with *GET ----
500 REM ---- play with classic MOVE ----
900 REM ---- ON ERR comes here: the MOVE code ----
```
- **Test:** tape equals source; 8 banks hold 8 different screens after stage 1 (bank bytes differ); in stage 2 at least 6 different page marks are seen in 60 frames (a frame may catch a copy half done, so the test reads the page mark and does not compare whole screens); stage 3 the same, with no `*` bank shown while `MOVE` runs; both rates printed and within 10-20 and 5-12; all captions; no "ERROR" text; `9 STOP statement`; all slots stock.
- Gone in this part: `commands-screens.tap`, `basic-move.tap`, `SCREENS_DEMO`, `DEMO`, the two list entries; `tests/commands-more.mjs`, `tests/basic.mjs` and `tests/page.mjs` use the new tape.

### 4.3 New colours (kept, machine code)
**Must show:** 256 colours at once, which the owner already likes; now it says so.
| Stage | Caption (bottom line) | Drawn | Keys |
|---|---|---|---|
| 1 | `256 colours at once. SPACE` | The chart as now, 11 lines a cell in place of 12, so a title line and a caption line fit in black bands | SPACE |
| 2 | `The palette turns. Nothing is redrawn.` | New: the 256 palette entries rotate for as long as you watch; the picture memory is not written | SPACE |
| 3 | `Mode 1: 16 colours, half the memory` | The 16 bars as now | SPACE |
| end | `SCLD 2 DEMO DONE` on the stock screen, as now | | |
- Letters by chip command 10, as `scld2-modes.asm` does. About 80 more lines of assembly.
- **Needs / list:** as now. "Fits the SCLD 2. Machine code: 256 colours. SPACE moves on."
- **Test (in `tests/scld2-colours.mjs` or the new demos test):** 256 different colours in the stage-1 frame; in stage 2 two frames 30 apart differ while video RAM is byte for byte the same; captions' pixels present in the two bands; SPACE steps; stock picture at the end.
- "Half the memory" is 24K against 48K (I from `screenCost`; the builder checks `MODES`).

### 4.4 Bigger screens (kept, machine code)
**Must show:** four bigger screens, each said in plain words. Only the words change.
- Line 0 as now: `MODE 3: 512 X 192, 16 COLOURS`.
- Line 1, in place of the ruler of digits, one sentence 64 letters wide, which is itself the proof of 64 columns: mode 3 `This line is 64 letters long: twice as many as a stock 2068 has.`; mode 4 the same in 256 colours; modes 5-6 `48 lines of 64 letters. The fan below is drawn 512 x 384.`
- The last row, in place of "THE LAST ROW": `SPACE: next mode` (mode 6: `SPACE: back to the stock screen`).
- The fan, the colour boxes and the band stay. About 30 lines of assembly changed.
- **Needs / list:** as now. **Test:** `tests/scld2-modes.mjs`'s demo section, with the new texts.

### 4.5 Video from BASIC
**Must show:** from plain BASIC you get colour without clash, 256 colours you can change under a finished picture, and a 64-column page with windows. Three designed screens, not thirteen test cards.

| Stage | Caption | Drawn | Time (I, after G) |
|---|---|---|---|
| 1 | `Stock screen: colours clash` | Black screen, five linked rings (`CIRCLE`) in cyan, white, red, yellow, green. Where two cross, the cell takes one colour: the clash is seen as it happens | 5 s + 2 |
| 2 | `*MODE 2: each dot its own colour` | The same five rings, same lines of BASIC (one `GO SUB`), now clean (seen in the scratch, V) | 5 s + 3 |
| 3 | `A town, drawn with *BOX` | Sunset: 22 sky bands from pale green down to red (colours 32-53 set by `*PALETTE`), a sun of stacked boxes, a purple-to-blue sea with the sun's path on it, nine dark houses with rows of dark windows | 6 s (9 s today, V) + 2 |
| 4 | `Dusk: only *PALETTE runs` | Nothing is drawn. The sky bands turn deep blue one by one, the sun turns pink, the windows light up yellow | 4 s (see below) |
| 5 | `Nothing was drawn again` | The night town stays | 3 s |
| 6 | (row 45, 64 columns) `*MODE 5: 512 x 384 dots, 64 letters a line` | A page: yellow title bar, a framed graph with two fine sine curves on the left (`DRAW`), two text windows on the right, white and red | 8 s |
| 7 | `*WINDOW: each window scrolls on its own` | Lines run through both windows; the graph and the caption do not move | 5 s |
| 8 | `Type LIST: this program, 64 columns wide` | `STOP` in mode 5 | end |

- The scratch version of stages 1-3 and 6-7 was run and looked at (V): the sunset reads as a picture, the gradient is smooth, the mode-5 page is sharp.
- Stage 4 took 18 s in the scratch: 192 `*PALETTE` statements at about 87 ms each, because every number was a product and a quotient (V). Plan: 12 sky colours and 6 steps, one multiplication a number, the lit windows in one statement: about 75 statements of 45 ms, **4 s (I)**. `*PALETTE` is in bank F1, which step G leaves on stock's routines, so G does not help here.
- Total about 50 s. **Needs:** `*` commands, SCLD 2, memory, as now. **List:** "Fits * commands, SCLD 2. BASIC: no clash, a town at dusk, 64 columns."
- **BASIC, about 100 lines.**
```
100 REM ---- stock screen: colours clash ----
200 REM ---- mode 2: the same rings, no clash ----
300 REM ---- the sky: 22 bands, colours 32 to 53 (b = band) ----
320 FOR b=0 TO 21
330 *PALETTE 32+b,255-b*4,60+b*8,40+b*6
340 INK 32+b
350 *BOX 0,88+b*4,128,4: *BOX 128,88+b*4,128,4
360 NEXT b
400 REM ---- the sun (r = row of the disc) ----
500 REM ---- the sea ----
600 REM ---- the town: colour 70 walls, 71 windows (h = house) ----
700 REM ---- dusk: the palette only (d = step) ----
800 REM ---- mode 5: a page ----
8000 DATA 0,30,40: REM a house: left, wide, high
9000 REM ---- caption c$ on the bottom row ----
9300 REM ---- five rings ----
```
- **Test:** tape equals source; modes 0, 2 and 5 are seen in that order. Stage 1: some ring cell holds pixels of two rings in one colour (clash), stage 2: the same cell shows two colours. Stage 3: at least 22 different colours down one sky column, sun colour over 300 pixels, house colour over 4,000. Stage 4: video RAM the same before and after, the frame different, window colour now bright over 300 pixels. Stage 6-7: both windows hold text (cell records), the graph's pixels are the same before and after the windows scroll. Captions seen (stock screen text in modes 0-2; cell records in mode 5, as `tests/scld2-text64.mjs` reads them). Ends in mode 5 with `9 STOP statement`; a typed `LIST` shows a line wider than 32 columns.

### 4.6 Files on c:
**Must show:** `c:` is storage that remembers after power-off and needs no tape and no waiting; you use it with the words you know. The proof is a number that goes up each time you run the demo.

Screen: row 0 title, **row 2 the statement being run, bright, exactly as you would type it**, rows 4-19 what it did, row 21 the caption in plain words.

| Stage | Row 2 (what is typed) | Caption (row 21) | Result area |
|---|---|---|---|
| 1 | `OPEN #4,"c:visits"` | `Run 3. The count is in a file.` (first time: `First run. Run me again later.`) | A big run number |
| 2 | `SAVE "c:town" SCREEN$` | `Saved in 0.1 s. No tape, no wait.` (time measured) | A small picture is drawn first: three rings and coloured bars (2 s) |
| 3 | `CLS` then `LOAD "c:town" SCREEN$` | `Back in 0.1 s. A tape: 50 s.` | Blank for a second, then the picture is back |
| 4 | `CAT` | `CAT lists what is on c:` | The list: TOWN, VISITS, NOTES, bytes free |
| 5 | `PRINT #4;"Run 3 was here"` | `PRINT #4 adds a note to a file` | |
| 6 | `INPUT #4;a$` | `INPUT #4 reads every note back` | One note for each run so far (the file grows; after six runs both files start again) |
| 7 | `FORMAT "m:";64` / `MOVE "c:town" TO "m:town"` / `CAT "m:"` | `m: is a disk in memory. Gone at power off.` | The `m:` list |
| 8 | `ERASE "c:town"` | `Tidy. The notes stay on c:.` | |
| end | | `Run it again: it remembers.` | |

- Media off or no card: `ON ERR` catches it and the caption says `No card. Turn Media on, then RUN.` (to try in part 3; I).
- Measured in the scratch (V): the run counter with `ON ERR`, `OPEN #`, `INPUT #`, `ERASE` works run after run; `SAVE ... SCREEN$` took 2 frames and `LOAD` 6. "A tape: 50 s" is an estimate from 48K in 294 s (I); the builder measures it once and writes the figure.
- It leaves `VISITS.TAP` and `NOTES.TAP` on `c:` on purpose (question 3). They show in the Media tab, which is part of the explanation.
- **Needs:** `*` commands and memory, as now; the stock screen. **List:** "Fits * commands. BASIC: save, load, notes. Run it twice: it remembers."
- **BASIC, about 80 lines.** Speed does not matter: about 35 s.
```
100 REM ---- how many times has this run? ----
110 LET visits=0: ON ERR GO TO 150
120 OPEN #4,"c:visits"
130 INPUT #4;visits
150 ON ERR RESET : CLOSE #4
160 LET visits=visits+1
170 ERASE "c:visits"
180 OPEN #4,"c:visits": PRINT #4;visits: CLOSE #4
```
- **Test (replaces section 8 of `tests/tape-door.mjs`):** first run says "First run"; `RUN` typed again on the same machine says run 2, and a new machine on the same disk host says run 3; notes read back equal the runs; the loaded picture equals the saved one byte for byte; no "Start tape" prompt, no key needed; at the end the host holds exactly VISITS.TAP and NOTES.TAP, `m:` is removed, the part is idle and stock is back; with media off the "No card" caption and no crash; the seventh run starts the count again.

### 4.7 Motion
**Must show:** a game screen in BASIC where the new video does the work: drawn scenery in the palette's colours, a camera that scrolls it, two pictures that animate it and hide the drawing, sprites over it, and touches against the drawing itself.

**The scene (mode 2).** Dusk-blue sky, one flat colour: that colour is "air" for `*TOUCH`. A top strip with a moon (stacked boxes and a `CIRCLE` halo) and stars (`PLOT`). Far hills in grey-blue and near hills in green, as `*BOX` columns 4 wide, joining at the left and right edges because the camera wraps. A windmill and three trees (`DRAW`). Colours 17-24 set with `*PALETTE`. The plane and a star are sprites, drawn with `*BOX`, `PLOT` and `CIRCLE` and taken with `*SHAPE`. A scratch version of this scene ran with the camera and sprites (V; looked at).

| Stage | Lower screen (2 lines) | What happens | Time |
|---|---|---|---|
| 1 | `MOTION` / `Drawing the world out of sight` | Picture 0 shows a title card. The whole world is drawn on picture 1, unseen (`*DRAW 1`) | about 5 s (I; 25 s in the scratch with `SIN` hills, so heights come from `DATA` and a slope) |
| 2 | `MOTION` / `*SHOW: all of it at once` | `*SHOW 1`: the finished world appears in one frame. Then it is copied to picture 0 (`*COPY ...,1`) and changed there: sails turned, stars moved a dot | 2 s |
| 3 | `Q up  A down       Score 0` / `Miss the hills. Catch the stars.` | The loop, below | until a crash |
| 4 | `Hit the hills. Score 7.` / `Q: again. Other key: end.` | The sky flashes red and back: one `*PALETTE` each way | |

**The loop, and what each new thing does in it:**
- `*CAMERA camx,0` each pass: the hills scroll under the plane. The plane's x never changes.
- `*FLIP` each pass: the two pictures are the two phases of the world, so the sails turn and the stars twinkle with nothing drawn in the loop. It also keeps time with the frame.
- `*TOUCH 60000` with the sky as the background colour: bit 1 for the plane means it is over hill, tree, mill, moon or star pixels. No `IF` keeps the plane on the screen: the drawing is the boundary.
- Every 5 points the sky gets darker with one `*PALETTE` (in the score subroutine, not the loop).
- Left alone the plane flies level above the hills for ever and catches a star now and then.
```
500 REM ---- every pass ----
510 LET k$=INKEY$
520 IF k$="q" THEN LET shipy=shipy+4
530 IF k$="a" THEN LET shipy=shipy-4
540 *SPRITE 0,60,shipy
550 LET camx=camx+speed
560 *CAMERA camx,0
570 LET starx=starx-5
580 IF starx<-16 THEN GO SUB 1000: REM a new star
590 *SPRITE 1,starx,stary
600 *FLIP
610 *TOUCH 60000
620 IF PEEK 60000>1 THEN GO TO 700: REM hit the picture
630 IF PEEK 60000=1 THEN GO SUB 1100: REM caught the star
640 GO TO 510
```
**Honest speed.** With the table in section 3: before G this pass is about 93 ms, six frames, **10 passes a second**. With the G-in-progress ROM about 81 ms, five frames, **12 a second (I, summed from V parts)**. G saves 12 ms of it; the rest is stock BASIC (`INKEY$`, five `IF`s, three `LET`s: 48 ms) and the frame wait in `*FLIP`. 15 a second is not reachable in BASIC with this loop. At 3 dots a pass the land moves 36 dots a second, which reads as smooth scrolling (I; to be looked at).
- The score line is printed on both pictures (section 3). A `*TOUCH` answer is up to two frames late, so the star subroutine moves the star away and asks `*TOUCH` once more to clear it.
- **Needs:** `*` commands, SCLD 2, memory. **List:** "Fits * commands, SCLD 2. BASIC game: fly over drawn hills. Q up, A down."
- **BASIC, about 110 lines** (4,000 bytes or more: see question 1).
- **Test (`tests/motion.mjs`, rewritten):** tape equals source. During stage 1 the frame shown is the title card and does not change while picture 1's memory does. After `*SHOW` the frame has sky over half the game area, both hill colours over 2,000 pixels each in the lower third, moon colour over 200. The two pictures are equal outside the mill and star boxes and differ inside. 120 frames: at least 15 camera offsets, at least 8 flips, the score line the same pixels in every frame. Left alone 2,000 frames: no report, sprites on. Holding A: the plane goes down, then the "Hit the hills" caption, the sky colour entry changes and comes back. Holding Q moves it up. A star put on the plane (typed `LET` after BREAK, short lines, as now) raises the score on the lower screen. BREAK leaves a report with sprites off. Captions of stages 1-4 seen. PNGs to `out/motion/` and looked at.

### 4.8 Pi pins (kept)
One caption line under the title: `LEDs on pins 16-23 count. SPACE stops.` Nothing else. `tests/pi.mjs` and `tests/page.mjs` check `PRETEND PINS` as now.

## 5. One test for all of them
- New `tests/demos-lib.mjs`: load a demo as the lab does (its `needs` applied to stock slots), wait for a caption, count colours in a box, save a PNG to `out/demos/`.
- New `tests/demo-listings.mjs`: for each `.bas` file: line numbers are multiples of 10; a `REM ----` heading at each multiple of 100 that starts a section; no line over 64 characters but `DATA`; every caption 32 letters or fewer (64 where the mode allows); every keyword known to the tape builder; no decimal the builder cannot store; the shipped `.tap` equals the source; the tape's size printed with its load time.
- Each demo's own checks are listed above. They live where that hardware's tests are now (`motion`, `tape-door`, `commands-more`, `added`, `scld2-modes`, `scld2-colours`) or in a new `tests/demos.mjs`; the builder picks one home for each and deletes the old check.
- Tests that name a demo and must follow: `lab.mjs` (list), `page.mjs` (`#demo-memory` waits for `GOOD 016`, `#demo-screens`, `#demo-video-basic` waits for `5 SCREENS OF TEXT`), `ui-layout.mjs` (the panel at 1024x600), `basic.mjs`, `commands-more.mjs`, `tape-door.mjs`, `added.mjs`, `run.mjs` (file lists).
- Kept from the project's rules: the owner's typed test with real keys (each demo run from the Demos tab by a click, Motion played with Q and A), screens looked at, the full suite before a push.

## 6. Order, parts and rough sizes
One Sonnet builder straight through, a commit for each part, never pushing. Opus reviews after part 3 and at the end.

| Part | What | Size (I) |
|---|---|---|
| 0 | Tape builder: reads `.bas` files, the missing keywords, decimals stored right or refused; the caption and listing rules as `tests/demo-listings.mjs`; `tests/demos-lib.mjs` | 150 lines of JS, 120 of test |
| 1 | Flip book; the two old demos, tapes and arrays deleted | 50 BASIC lines, 80 of test |
| 2 | Added memory in BASIC; the bank check moved to `tests/` | 55 BASIC, 60 test |
| 3 | Files on c: | 80 BASIC, 90 test |
| 4 | Video from BASIC | 100 BASIC, 110 test |
| 5 | Motion (after step G is committed and section 3 is measured again) | 110 BASIC, 130 test |
| 6 | New colours, Bigger screens, Pi pins: captions and the palette stage | 120 lines of assembly, 40 test |
| 7 | The list in `app/lab.js` (names, lines, ids `memory`, `flipbook`, `colours`, `modes`, `video-basic`, `files`, `motion`, `pi`), `page`/`ui-layout`/`lab` tests, manual and `COMMANDS.md` mentions, STATUS, the full suite | 60 lines |

Parts 1-3 come first because they do not depend on step G's speed. Motion is last of the BASIC ones because it does.

## 7. Questions for the owner (recommendation first)
1. **Loading time.** Readable listings are longer, and a tape loads at tape speed: Motion would go from 19 s to about 32 s before anything shows (V for today, I for the new size). Recommended: **accept it for now**, hold each BASIC demo under 4,200 bytes, and print the load time in the listing test. Alternatives: (a) the lab's tape deck plays a demo tape faster than real time (the deck is not part of the 2068, so no machine hardware is invented; but a real deck cannot); (b) BASIC demos are put on `c:` and loaded with `LOAD "c:name"` (a machine feature, under a second, but then every BASIC demo needs the `*` commands ROM).
2. **Motion at 12 passes a second**, with Q and A only (the plane does not move left or right, which saves 10 ms a pass). Recommended: yes. More speed would mean fewer things in the loop, or machine code.
3. **Files on c: leaves two small files** (`VISITS.TAP`, `NOTES.TAP`) so that the second run can remember. Today's demo erases everything. Recommended: yes.
4. **Added memory moves from machine code to BASIC** (bank switching with `OUT` from classic BASIC, which is itself worth showing). Its old every-bank check moves to `tests/`. Recommended: yes.
5. **New colours and Bigger screens stay machine code**, with captions and one new palette stage. Recommended: yes (the owner liked them; they show the chip without any new ROM).
6. **A new `*` word or hardware: none wanted.** One small wish, not needed: `*BOX` and `*COPY` take a width of 256 in modes 1-2 (now "B"; a full-width band is two statements). Recommended: leave it; ask again only if the listings look clumsy.
7. **Pi pins:** a caption line only. Recommended: yes.

## 8. Risks
- **Speed figures are from a ROM in the middle of step G.** Part 5 measures section 3 again first and corrects the "12 a second".
- **Load time** (question 1). The listing test prints it so it cannot grow unseen.
- **`CIRCLE` is slow in mode 2** (0.5 s for radius 10, V). The ring stages may run longer than the 5 s estimated; the fallback is three rings.
- **The dusk stage** depends on `*PALETTE` at 8 ms plus the sums. If it runs over 6 s, use fewer colours, not fewer steps.
- **The lower screen is per picture**, and a long typed line after BREAK still blanks the picture's bottom row (a stated limit in `COMMANDS.md`). Motion keeps nothing important in that row.
- **A touch is up to two frames late**, so a star may count twice or a crash show a moment late. The star subroutine clears the answer; the test checks one star gives one point.
- **`ON ERR` for "no card"** in Files is tried only for the first-run case so far.
- **The tape builder's decimal fault** would give wrong numbers silently; part 0 closes it before any new listing is written.
- **Hills from `DATA` may look blocky** at 4 dots a column. The scratch scene used `SIN` and looked right but took 25 s to draw. The fallback is 2-dot columns under the title card (about 5 s more).
- **Pi 400:** not tried. The BASIC demos use no Pi-only thing; their speed there is not known.
- The scratch programs behind this plan are in the session's scratch folder and are not kept. The listings' key lines are in this file.

## Decided (owner, 2026-12-04)
- **Loading: demos load from `c:`**, not from a tape at real speed. The lab does the setup itself (the app's rule): it fits the storage
  part, puts the demo's file on `c:` and types `LOAD "c:name"` (about a second). A demo's `needs` gains the storage part. The listing
  size limit of 4,200 bytes is dropped; keep listings readable first. Tapes of the demos may stay as downloads.
- **Motion:** yes, about 12 passes a second after step G, Q and A only.
- **Files on c::** yes, it leaves `VISITS.TAP` and `NOTES.TAP` so a second run remembers.
- **The rest as recommended:** Added memory becomes BASIC with a drawn map (the every-bank check moves to `tests/`); New colours and
  Bigger screens stay machine code with captions and one palette stage; Pi pins gets a caption line; no new `*` word or hardware.
- Built as a step after step G. Not tried on a Pi 400.
