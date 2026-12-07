# Step M end review: `*dma`, `*put`/`*get` by the DMA, the demo, the notes (commits 90a5ddf, cf3fd7c, 941c65e)

Reviewed 2026-12-07 on branch `dma` against `docs/STEP_M_PLAN.md` (owner's answers at the top) and
`docs/STEP_M_MID_REVIEW.md`. No code changed. Scratch probes ran outside the repository. Tests run one at a time (not
the full suite): `dma` 51, `dma-words` 20, `commands-more` 49, `demos dma flipbook` 20, `demo-listings` 42,
`dma-speed` 15. All passed. The `dma-speed` numbers match `DMA.md`. The browser tests were not re-run; the builder's
logs show `ui-layout` 173, `demos-page` 35, `ui-behaviour` 55, `page` 114 and `lab` 38 passing.
**Not tried on a Pi 400.**

## The owner's typed test (short; real keys)
In the lab: **Machine** tab, ROM **Classic + * commands**, Memory **+128K**. (Without added memory the first line is
**J**.) `*` is SYMBOL SHIFT B. Type each line, then ENTER:

| Type | You should see |
|---|---|
| `PRINT "KEPT": *dma 255,16384,0,0,6912` | `KEPT`, `0 OK` (the screen is kept in bank 0) |
| `*dma 0,0,255,16384,6912` | the screen clears for the command, then `KEPT` comes back at the top |
| `*dma 254,255,255,16384,2048` | the top third turns solid black |
| `*dma 254,0,0,0,100000` | `B Integer out of range` |
| `*dma 255,0,0,0,1` | `B Integer out of range` |

Then on the **Demos** tab: watch **Block copy** to its end (is the roll smooth? do the captions explain it?). Watch the
**Flip book** `*GET` stretch: it now plays at 55 pages a second (finding 8).

## Verdict
The Z80 code is right, and `*put`/`*get` behave as before apart from speed. Nothing found loses bytes, interrupts or
`$27`. The findings are about words: one FPGA claim pointed the wrong way, Demos-tab lines that no longer say what
they fit, a demo caption that credits the DMA with BASIC's time, and small doc slips. No code fix is needed apart
from the demo and `app/lab.js` text.

## What was checked and holds
- **`*dma` in bank F2.** The stack is balanced: three pushes and five pops on the good path, and the error paths
  leave through the error door, which resets SP. The five numbers are taken in reverse order. `dmaplace` turns
  bank x 8192 + address into a 24-bit address correctly (`rrca` x3, carry into the high byte). It refuses bank 1xx
  above 319, codes 224-253, an own address below 16384 and a fill byte over 255. The part's error 1 maps to J and
  error 2 to B. Nothing is written before all five numbers are checked.
- **`*put`/`*get` in bank F0.** `dmascreen` keeps C and DE, as `CLOSEWINDOW` needs. `*get` compares the marker
  before anything moves. The window (slot `$80`, `$A0` or `$C0`) now carries only the marker. The bank is below
  `BANKS`, so the DMA cannot refuse it.
- **`$27`.** It is put back after `*dma` (`dma-words`). In a probe it was also put back after `*put`, after `*get`,
  and after `*get` of an empty bank (8 End of file).
- **Interrupts.** No `DI`/`EI` is near any GO (bank F0, F2, `lib.inc`, `window.inc`). A probe ran 400 x `*dma` of
  65,535 bytes in a `FOR` loop: FRAMES counted 459 in 459 frames. Each statement is at most 16 goes (9.3 ms).
- **BREAK.** Pressed during a 4,000-pass `*dma` loop, it gives `L BREAK into program`. No statement is long enough
  to need its own BREAK test.
- **ON ERR.** `ON ERR GO TO` catches `*dma`'s B (code 11), and `$27` is as the program set it.
  `ON ERR CONTINUE` retries the failing statement, as it does for stock `POKE 70000,1` and for `*sound`. That is the
  2068's own behaviour. The calculator stack did not grow.
- **Without the hardware.** With no added memory, `*dma` gives J, and `*put`/`*get` give J before the DMA is touched.
  With no SCLD 2, a video bank gives J. Every machine with the `*` commands has the part (`config.js` `fitNewParts`).
  System RAM is a separate array, so place 1 cannot reach it.
- **`*put`/`*get` copy the 2068's own RAM at `$4000`, not what is paged there.** A user cannot see this change.
  Slot 2 (`$4000-$5FFF`) holds the system variables (`$5C00`), so BASIC cannot run with anything paged over the
  screen. `*put` and `*get` are BASIC statements only, and the window is never slot 2. The DMA copies the RAM the
  display shows, which is what "the screen" means. The only other visible change is speed: about 42 ms becomes
  1 ms. The Flip book is the only demo or probe that uses `*put`/`*get`, and it was adjusted.
- **`HARDWARE_CONTROL.md` bit 4.** The correction is right. `REGISTER_MAP[4]` had no entry before step M, and no code
  reads `$04` bit 4 as speed (searched `rom-ext/`, `demos/`, `probes/`, `app/`). Speed is `$08`/`$09`.
- **The demo.** I looked at all eleven PNGs in `out/demos/dma-*`. They look good: the bold stripes, the screen kept
  and brought back, the night sky with its moon, the town by the sea, and the roll's middle with the dusk seam
  matching. `*flip` waits for the flip, so the roll cannot tear. The test sees 89 views, with 0 to 176 and back
  twice. `LIST` works at the end, because drawn = shown.
- **README** "twelve demos" is right (it said "ten" when there were eleven).

## Findings, ranked

### 1. Medium: the FPGA memory note says the DMA is new demand in the worst corner; it is not
`FPGA_ARCHITECTURE.md` 2.6 item 5 says "asks for far more than the CPU does: new demand". Plan 6.3 adds that the
engine "gets less during a go in the worst corner", and `DMA.md` says "new demand". The DMA stands in for the held
CPU. At 4 ticks a byte it takes 448 16-bit slots a line. The CPU's budget is 75 / 150 / 299 / **598** at
1x / 2x / 4x / 8x (2.5's table). So:
- At **8x**, the worst corner, a go asks *less* than the CPU it replaces. The worst line in 2.5 does not get worse.
- At **1x** a go does cut the engine's share. 949 - (448 - 75) = 576 slots, so 65% of its rate instead of 107% (C).
  At 2x it is the same, 874 - (448 - 150) = 576 slots, 65% (C).
- On **8-bit RAM, one slot a tick**, the go needs 896 byte slots. That does not fit at any speed during a go. It was
  already out at 4x and 8x.

**Fix (text):** rewrite 2.6 item 5 and the `DMA.md` "Memory" bullet: "During a go the DMA takes 448 16-bit slots a
line in the CPU's place. That is more than the CPU at 1x-4x (75-299) and less than at 8x (598), so the worst line in
2.5 is unchanged. At 1x the engine's share during a go falls to about 65% (C). On 8-bit RAM with one slot a tick, a go
does not fit." Correct the plan's 6.3 sentence, or mark it superseded.

### 2. Medium-low: the Demos tab lines no longer say what each demo fits
The trim made the descriptions wrong, not only short. **Block copy** says "Fits * commands" but also fits the SCLD 2
(`needs` sets `video: 'scld2'`), and "fast copies" does not say what it shows. **Ask the machine** dropped
"* commands", which it still fits. **Flip book** "6 pages" lost "drawn, then played". `DEMOS_PLAN.md` 2 says each
line gives "Fits ..." and what the demo shows. The panel is exactly full at 1024x600 (`ui-layout`: "552 in 552").
**Fix:** keep the fit facts and cut elsewhere:
- Block copy: `Fits * commands, SCLD 2. BASIC: a tall picture.`
- Ask the machine: `Fits * commands, SCLD 2. BASIC: @ words.`
- Flip book: `Fits * commands. BASIC: 6 pages, played back.`
- For room, shorten the long ones instead, for example Video from BASIC `Fits * commands, SCLD 2. BASIC: a town,
  64 columns.` and Motion `Fits * commands, SCLD 2. BASIC game. Q up, A down.`

Then re-run `ui-layout`, `ui-behaviour` and `demos-page`.

### 3. Medium-low: "45K, copied 37 times a second" credits the DMA with BASIC's time
The 45K copy itself is 11 goes, 6.4 ms. Each pass of the timing loop takes about 27 ms. Most of that is BASIC: line
1130 is about 100 lines into the program, and `NEXT` finds its line by searching from the start. A probe ran the same
loop at line 10 and got 47 a second (64 frames for 50). The DMA alone would give about 155 a second. A viewer reads
"37" as the DMA's speed. The demo test's bound (30-70) would still hold after a fix.
**Fix (`demos/dma.bas`):** either
- (a) move the timing loop low, beside the roll at line 30-70 (the program already does this for the roll), or
- (b) word the caption as the whole statement's rate, `*dma from BASIC: 37 a second` (32 letters at most), and
  use the title line for `The copy itself: 6 ms`, computed as 45056 x 4 / 28224 ms.

(b) explains more and is closer to the owner's "demos must explain".

### 4. Low: stage 4 does not say what is happening
"Two screens tall: *dma, *flip" names the words but not what they do. **Fix:** at line 1010, put an explanation in
the title line (the lower screen's top line), for example `Each step: 45K copied, *flip` (29 letters), and keep the
caption.

### 5. Low: `DMA.md` speed table puts `*get` in the "processor or engine" column
`*get` copies by the DMA too, so "`*get` 9.7 / 2.2 against `*dma` 11.6 / 2.5" compares two DMA statements. The gap is
statement reading. **Fix:** move this row under the table, for example: "From BASIC in a `FOR` loop: `*get n`
9.7 / 2.2 ms, `*dma 0,0,255,16384,6912` 11.6 / 2.5 ms. Both copy by the DMA (1 ms). The rest is BASIC reading the
statement."

### 6. Low: "whatever is paged over it" reads as the opposite
`COMMANDS.md` (`*dma` table, bank 255), the `DMA.md` places table and plan section 1 say place 0 is "the 2068's own
RAM, whatever is paged over it". The phrase means "regardless of paging", but it reads as "what is paged over it".
**Fix:** "the 2068's own RAM (not what is paged over it)".

### 7. Low: small doc slips
- `MACHINE_PLAN.md` step 4 now says "built ... after storage" and still says "designed before storage". Change to
  "planned to be designed before storage; built after it (step M), with register room kept for storage".
- `HARDWARE_CONTROL.md` `$04` line (edited in M3) omits bit 7, storage (`STORAGE_PART_BIT = 7`). Add it.
- `FPGA_ARCHITECTURE.md` 4.1: the DMA row went from 300-500 to 400-800, but the sum was not updated (+100 to 300).
  Update it, or note that it is inside the stated error.
- `manual/index.html` `*GET`: "60 `*GET` ... about 0.55 s". Measured: 9.7 ms each, so 0.58 s. Say "about 0.6 s".
- `DMA.md` and `PI_HARDWARE.md`: "Simulating a 192K copy took under 1 ms". That was video to video (0.18 ms). Copies
  into `$4000-$7FFF` go byte by byte through the beam catch-up: 16K took 0.27 ms (mode 0) and 0.47 ms (mode 2) in a
  probe. Say "video to video", or give both.
- `DEMOS_PLAN.md` lines 82, 136 and 140 still say `*GET` plays 14 a second. Add "(55 since step M, by the DMA)".

### 8. Low, to look at: the Flip book at 55 pages a second
The change is honest: 32 turns instead of 8 keeps the stretch at about 3.5 s, and the end screen measures and prints
the rate. At 55 pages a second the cube makes about 9 quarter turns a second. That is near the 60 Hz frame rate:
each page is on screen for about one frame. I could not watch it move (PNG only). If the owner finds it a blur
rather than a turn, `PAUSE 1` after each `*GET` would show every page for a whole frame. That would slow the
measured rate, so the rate would then need its own unpaused loop. No change is needed unless the owner says so.

### 9. Low, cosmetic: the end screen's black bar
Line 1220 prints `Type LIST to see how` with `PAPER 0` on row 21, over the water. That leaves a black strip as wide
as the text (`dma-end.png`). It is readable. `PAPER 26`, the sea colour, would blend in.

## Not findings
- **The demo's stage 1** crawls for 268 frames (4.5 s) and ends with "256 bytes. A screen has 6912.", which explains
  the point well.
- **`*dma` refuses 254 as a target with B**, where the part's own code for it is error 1. That is right for BASIC: 254
  is a number outside the table.
