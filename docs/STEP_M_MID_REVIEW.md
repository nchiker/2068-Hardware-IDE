# Step M mid review: part M1, the DMA part (commit 358ec42)

Reviewed 2026-12-07 against `docs/STEP_M_PLAN.md` (owner's answers: the CPU stops; memory only). Files: `core/dma.js`,
`core/hwregs.js`, `core/config.js`, `core/scld2.js` `freeAt`, `demos/dma.inc`, `tests/dma.mjs`. No code changed. Scratch
probes were run outside the repository. Only `tests/dma.mjs` was run (46 checks, 0 failed), not the full suite.

**Verdict.** No wrong bytes and no lost interrupt that the DMA itself causes. The findings are two gaps in the FPGA note,
one claim in the plan that is wrong in a corner the DMA inherits, a small visual approximation, and some weak tests. M2
can start once findings 1 and 2 are written down. Only finding 4 asks for code (tests).

## What was checked and holds
- **Bytes.** 3,000 random transfers were compared against a plain model: every source and target place, fill, lengths
  0-63, 13,000 and multiples of 4,096 ±1, starts near `$4000`, `$5B00`, `$7FC0`, `$8000` and `$FFFF`, near bank edges,
  near 196,608 and near the last byte of video memory, and overlaps of ±100 bytes. There were no wrong bytes, and every
  refusal was correct.
  Downward runs, including the last partial run of a go (`low = length - moved - i - run`), work across MORE goes. A
  64-byte run that crosses `$8000` goes byte by byte, with `beforeWrite` only below `$8000`. Same-place runs use
  `copyWithin` in the copy's direction and never overwrite a source byte that is still to be read.
- **Bounds.** On the 1,792K machine the last byte (1,835,007) can be written, and a start of 1,835,008 is error 1. Video
  memory ends at 524,288. Place 0 runs from `$4000` to `$FFFF`.
- **One stall per go.** `stallFrom` is the GO's tick (test 7b). The straddle test would catch the two-stall bug: with
  two stalls, `endFrame` would lengthen the request by only the copy time, after the request had already run out.
- **Frame interrupts.** A go whose hold crosses the frame end keeps the request (`waited` in `machine.js`). The
  request still has 256 ticks minus the rest of the `OUT` (at 1x about 24 ticks) after the stall. This holds at 1x and
  8x, and test 7a's 512K loop shows it.
- **Engine.** `freeAt` catches the beam up, draws the marked cells, charges them, and only then returns `busyUntil`. A
  video go therefore sees the drawing that came before it, and the DMA's write wins over a stale mark. Held cells
  are skipped, as `command()` skips them.
- **Reset and NEW** clear all 16 bytes, the index and the status, and leave memory as it is (test 9).
- **Paging and protection** have no effect (test 5). Fitting goes through `fitNewParts`, so `rom-compare`, `programs`
  and `rom-compare-video` run with the part fitted.
- **Speed.** The 8x test machine really runs at 8x (`clockDiv` 1). The copy time does not depend on the speed.

## Findings, ranked

### 1. Medium: the FPGA note leaves out two things the simulator gets for free
The simulator does both of these, but nothing in `dma.js`'s header or plan 6.3 asks the hardware to do them.
- **(a) The interrupt must survive the hold.** A go holds the processor for up to 16,384 ticks, and the request lasts
  256 ticks. The simulator keeps the request because `machine.js` `endFrame` lengthens it by the stall.
  `FPGA_ARCHITECTURE.md` 3.6 only stops the request's length counter "while the chip holds WAIT". A DMA built as
  plan 6.3 says ("a hold on the processor's clock enable") would let the counter run out during the hold. In test 7a's
  copy loop almost every frame end falls inside a go, so nearly every interrupt would be lost on the board while the
  simulator loses none.
  **Fix (text only, now and in M3):** in the `dma.js` header, plan 6.3 and `DMA.md`, say that the interrupt request's
  length counter stops while the DMA holds the processor, as it does for WAIT. Better still, say the DMA holds the
  processor through the same hold signal the engine wait uses, so that only one mechanism exists.
- **(b) The DMA must ask the engine to draw the marked cells, not only wait for it.** `freeAt` calls `flush()`, which
  draws the cells the watch has marked before the go. In hardware that is a request to the engine, followed by
  waiting for its busy line. Plan 6.3 lists only "a 'wait for the engine' input".
  **Fix:** add "a 'draw what is marked' request to the engine, then wait for its busy line" to the header and to 6.3
  and 8.5.

### 2. Medium-low: "none is lost" is wrong when the engine's backlog is longer than a frame
Plan section 3 says a frame end inside the hold "lengthens the request by the hold, so none is lost". It also allows an
engine wait of up to 14 + 7 ms, which is longer than a 16.6 ms frame. The scratch probe set up mode 6 with the watch on,
a whole-screen stock rewrite and a full-screen `*copy`, then made a video GO about 40,000 ticks before the frame end.
The wait was 1.27 frames, and FRAMES counted **5 in 6 frames**. A processor write to an engine register at the same
moment gives the same 5. The cause is that `endFrame` keeps one request, and the second frame end overwrites it. A board
with one INT line could not hold two requests either.
**Fix:** no code. Correct the sentence in plan section 3 and in `DMA.md`: "A wait for the engine longer than a frame (a
mode 6 copy plus a full watch redraw) loses one frame interrupt, as a processor write to an engine register does today.
The DMA adds at most 0.58 ms to it."

### 3. Low: in a go that crosses the frame end, later bytes show up to 9 lines early
`move()` stamps byte i at `start + 4i`, but all bytes are stored before `endFrame` runs. `raster.runTo` clamps to the
old frame's end. Bytes that go into `$4000-$7FFF` (or into video memory) with a stamp after the frame end are therefore
already in memory when the next frame begins. That frame shows them from its first line, up to 16,384 ticks (about 9
lines) earlier than their stamp. The processor never does this, because its writes come after `endFrame`. Only tearing
can show it. The bytes are never wrong.
The 64-byte beam catch-up for video-memory runs is an approximation of the same size.
**Fix:** none needed. List both approximations in `DMA.md` among the "simulator only" timing notes.

### 4. Low: tests that cannot fail, and two gaps
- **(a)** Test 6's "the same at 1x and 8x" writes the ports directly, so it cannot depend on the CPU speed. **Fix:** add one
  Z80 check at 1x and at 8x. Measure `bus.ticks` across `ld a,1 : out ($2F),a` for a 100-byte go: it should be the
  rounded hold plus that instruction's own time at each speed.
- **(b)** No test copies downward into the stock screen with the watch on. **Fix:** in mode 2 with the watch on, copy
  `{ from: STOCK, source: 0x4000, to: STOCK, target: 0x4001, length: 6143 }` plus an attribute fill. Run a frame and
  compare the picture with a whole-screen redraw of the same stock memory.
- **(c)** Test 2 checks exact go counts ("4,097: 2 goes"). That is a property of the simulator, which plan 8.6 says
  programs must not count on. **Fix:** keep the check, but name it as the simulator's model in its label, so that a later
  "end a go early" change is not read as a regression.
- **(d)** Optional: run the straddle test (7b) at 8x as well.

### 5. Low: state a snapshot or save would need
The project has no snapshot or save-state facility yet (none was found in `core/` or `app/`). When one comes, the DMA
needs 16 bytes, the 4-bit index and one ERROR bit. MORE is always the same as "left ≠ 0" (`go()` and `abandon()` set
both together), so `status` could be derived and not stored. A go is atomic (between two instructions nothing is in
flight), so a snapshot never needs the state of a go half done. That is a good property; say so in `DMA.md`.

### 6. Low: `dmarun` never reads BREAK
`demos/dma.inc` loops on MORE with no key check. The descriptor allows 16M, which is 4,096 goes and about 2.4 s
that cannot be stopped. BASIC's `*dma` (at most 65,535 bytes, 16 goes) and the tests are fine.
**Fix:** add one comment line: "for more than about 64K, read the keys between goes (plan section 3)".

## The builder's seven departures
1. **A byte loop between two memories.** Agreed. The most bytes it handles is 4,096 per go, and the fuzz found it right.
2. **STOP also clears ERROR and byte 12.** Agreed: STOP means "back to idle". BASIC never sends STOP. Write it in
   `DMA.md`.
3. **A descriptor write leaves ERROR and byte 12.** Agreed, as one simple rule for `DMA.md`: *ERROR and byte 12 describe
   the last GO; only GO, STOP, reset and NEW change them.* A program that reads the status between writing a new
   descriptor and GO sees the old ERROR. That is harmless, because GO checks again.
4. **Length 0 is still checked.** Agreed; this is the least surprising choice for BASIC. In M2, `*dma` checks its own
   numbers against the ranges in plan 5.1 before it writes anything, so `*dma 255,0,0,0,0` is B whatever the length.
   If the part did not check length-0 descriptors, it would differ from BASIC only for machine code, and there an
   error on a bad descriptor catches the mistake. A GO straight after reset or NEW (all zeroes) gives error 2 and moves
   nothing, which is harmless.
5. **A start of exactly the place's size is error 1, even with length 0.** Agreed. In M2, error 1 maps to J and error 2
   to B. A start in memory that is not fitted is J; a start inside it whose range runs past the end is B. For example,
   on 128K, `*dma 254,0,15,8192,0` is J, because bank 15 address 8192 is bank 16, which is not fitted. `*dma 254,0,15,8191,2`
   is B. Word `COMMANDS.md` as "J: the start is in memory that is not fitted", not "the bank is not fitted".
6. **Its own port names in `dma.inc`.** Agreed.
7. **`dma-speed` was left for M3.** Agreed. M3's checklist must add it to `tests/run.mjs` as `alone`, as plan 7 says.

## For M2 (not M1 faults)
- `*dma` must loop on MORE and then read byte 12. It must not count goes (finding 4c).
- Interrupt code that selects other registers must put `$27` back. `dmarun`'s loop reads the status through `$27`
  between goes.
- **Not tried on a Pi 400.**
