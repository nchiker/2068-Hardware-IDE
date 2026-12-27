# R4: the stock-screen link, so BASIC's PRINT and PLOT show in the SCLD 2 modes on the board (brief, 2026-12-26)

Carries out `SCLD2_REST_PLAN.md` 12.1, brought up to the code at `601539a`. Where the two differ, this file is right. Written by reading only: nothing was built or run for it. Nothing here has been tried on a Pi 400.

Marks: **V** measured, or read in the source or a report. **C** worked out from V. **E** estimate. **U** not known.

## 1. What programs must see (from the lab: `core/scld2.js`, `core/video-rom.js`)

**`$45`** (read and write; reads back bits 0, 2, 3 only; 0 after reset): bit 0 watch, bit 2 video ROM, bit 3 hold. Turning watch from 0 to 1 draws the whole stock view.

**The watch** (bit 0, modes 1-6)
- A write to `$4000-$5AFF`, by CPU or DMA, marks its stock cell. Marked cells are redrawn from stock memory before any command or question, before `$47`, before a DMA that touches video memory, and once a frame.
- Hold (bit 3): writes are not marked at all.
- A redraw draws the cell's 8 rows in ink and paper 0-15 (BRIGHT adds 8), sets the records' ink, paper, BRIGHT and FLASH, keeps out of the cells of open windows 2-7, and charges 16, 32, 32, 64, 64, 128 slots a cell in modes 1-6.
- While a `FILL` runs, writes are only marked and nothing is flushed. A letter or pixel coming is given up. Writes of `$4B-$4F` wait for the `FILL` to end.

**The view** (`$58` left, `$59` top, `$5A` scale: bit 0 double width, bit 1 double height; all three read back)
- A mode write sets left and top 0 and the scale 0, 1 or 3 for modes 1-2, 3-4, 5-6, clears both record sets and draws the view.
- A change of any of the three clears the drawn picture's records and draws the view again. Writing the same value does nothing.
- What falls off the picture is cut.

**While the screen bank is in** (only with the video ROM)
- The register set in use is the ROM's (set 1).
- Modes 1-2: stock writes are **held**, and drawn when the bank closes, unless a letter or a copy has drawn the cell ("settled"). `$47` draws held cells into the old picture first. Modes 3-6 never hold.
- `$4B` (bit 0 = OVER), modes 1-2, watch on: the next 8 pixel bytes written to one cell, then its colour byte, are a letter in the current colours. With OVER a row is old XOR new. A write to another cell gives it up.
- `$4C` (mask; 0 cancels): the next pixel byte and colour byte are one pixel. Set: the temporary ink, which becomes the cell's ink. Not set: the recorded paper. BRIGHT and FLASH from the colour byte.
- `$4D`, `$4E`, `$4F`: the current colours, their saved copies, and "colour bytes written now are clears in the permanent colours" (`colourOp`, `fillCell`). Closing the bank ends a letter, a pixel and clears.

**The video ROM** (`$45` bit 2; off at reset and NEW)
- It is seen only when no `$F4` paging and no memory slot covers chunks 0-1: chunk 0 and chunk 1, or neither.
- A fetch at an "in" address shows the screen bank over chunk 1; at an "out" address, or at `$0055`, hides it. A command bank in chunk 1 wins over both the bank and the ROM's second half. The "in" door at `$263E` acts only with no command bank shown.
- The screen bank image is by mode: 0-2 the 32-column one, 3-4 64 columns, 5-6 64 x 48.
- Slow door: the video ROM keeps the first two HOME ranges and drops `$09ED`; each screen bank has its own pause loop (`core/slow-door.js`).

**Two steps that already help a user.** The watch alone, with the stock ROM, makes PRINT and PLOT show in every mode (`$45` = 1). The video ROM adds true colours in modes 1-2 and 64 columns in modes 3-6.

## 2. Where the rest plan is out of date

| # | The plan says | Today's code (V) | What to do |
|---|---|---|---|
| 1 | SCLD 2 runs at 1x only | `SC_TOP = 3`: every mode runs at up to 8x, and the CPU may wait (F-181, SC19) | The hook must take writes at every speed. Test at 1x, 4x and 8x. Section 6, question 3 |
| 2 | The watch's scratch is R2's RAM16 scratch in the engine | That scratch does not exist: `$84` is not built and `$83` is in `scld2_spr` | The watch brings its own: a third bank of the parameter RAM (below) |
| 3 | A new internal command 9 draws through the letter routine | Command numbers are 5 bits and 9 is free. But command 10 takes everything from parameters 16-28, so no new program is needed | Run **command 10** (letter) and **command 8** (pixel) with their parameters read from the watch's bank. No program words. F-177 to be amended |
| 4 | `$5A` is stored today | Only `$58`, `$59` are (`scld2_front`). `$45`, `$5A` read 0 | Add `$45` and `$5A` with read-back. Without `$45` read-back the screen bank's CLS and PLOT, which save and restore it, turn the watch off |
| 5 | Screen ROMs are loaded by RS | They are not: `boot.asm` and `fpga-card.mjs` know nothing of them ("wait for R4") | R4 does the loading (section 3) |
| 6 | `FIT0` bit 1 is set by R4, so sets that need SCLD2 can start | Already set (R3b) | Nothing tells a set whether the link is there (question 2) |
| 7 | The covered map shares the marks' block RAM | R5 was built with comparers (F-210) | The marks have the block to themselves |
| 8 | DMA to video may not be built | Built (F-225), with no flush | A go that touches video memory also waits for "no marked cell" |
| 9 | Nothing about `FILL` | `FILL`, `CIRCLE` and the colour rule are built | Marks wait while `FILL` runs. The watch's parameter 15 is 0, so the rule never applies to it |
| 10 | 600 cells, 16,000 or so left to spare | 16,949 cells, CLS 91% | Section 4 |

Two things not in the plan at all, both found by reading:
- **`entry` runs `ANSCLR` for every command** (`scld2_mc.uc`). An internal command must not reset the program's answer index or length: gate `ans_clr`.
- An internal start must force window 0 and the ROM's set for the box, and leave `cmd`, `eng_win`, `romset` and the `$52` status bits as the program left them.

Still right: R1-1 (`scld2_motion.v`: `got` is not cleared when the engine starts). Fix it in the first commit: `got <= 0` while `ready` is low. SC10 and SC14 stand.

## 3. What to change

| File | Change |
|---|---|
| `fpga/rtl/scld2/scld2_watch.v` (new) | Cell states in a 2K x 8 dual-port block RAM (0 none, 1 marked, 2 held, 3 settled, 4 clear), "any marked" and "any held" with first and last row; `$45`, `$5A`; the walker: clear the state, read 8 rows and the colour byte through display-RAM port B, write the parameters, start command 10 once for each picture cell (1, 2 or 4; bits doubled for scale bit 0, rows for bit 1); letter and pixel coming; settling; colour operations |
| `fpga/rtl/stock/ts_mem.v` | Hook from port A (`dp_use ? dp_we : wr_ev && is_disp`, address below `$1B00`; old byte `a_q`, new byte). Port B to the watch in phases 2, 3, 5-7 (0, 1 are the picture's, 4 the dump's). The video ROM and bank overlay |
| `fpga/rtl/stock/ts_machine.v` | Carry the hook, port B, frame start, the overlay's inputs; door events |
| `fpga/rtl/board/ts_doors.v` | "In" and "out" doors: a compare of the high byte `$05` and a 256 x 2 table (V, `roms/video-doors.json`: 46 in, all but `$263E` in `$05xx`; 48 out, all in `$05xx`), plus `$263E` and `$0055`; on the fetch itself, as `$3D00` (F-76). Not gated by `gw_on` unless the lab is. NEW turns the ROM off |
| `fpga/build/roms.mjs` | Write the door table and the three pause-loop addresses (`bankTags`) |
| `scld2_front.v` | Internal start beside the CPU's (go, command 10 or 8, window 0, set 1); CPU accesses wait while it runs, as for any command; `$46` waits only for work already started; `$4D-$4F` wait while clears are pending; views out to the watch in 8 bits; `ans_clr` gated |
| `scld2_front.v`, parameter RAM | `pm` from 64 to 128 bytes: the third bank is the watch's, read when an internal command runs |
| `scld2_conn.v` | Join the watch; `$4B`, `$4C` as registers with the wait; flush-before for commands, questions, `$47` and the DMA; `sc_busy` includes the flush |
| `scld2_motion.v` | R1-1 |
| `ts_top.v` | `bank_in` from the doors instead of `1'b0` |
| `ts_romctl.v` | `$C7` bit 3 "video ROM loaded" (bits 0, 1, 2, 4 are taken) |
| `fpga/boot/boot.asm`, `tools/fpga-card.mjs`, `tools/fpga-load.mjs` | `ROMS/CLASSIC/VIDEO.ROM` (16K, `roms/ts2068-0-video.rom`) and `SCREEN0-2.BIN` (`roms/screen-bank*.bin`) into bank 2 pages 3-7 (V: `ts_romctl` calls them reserved). Set `$C7` bit 3 only when all four loaded and the set's HOME is Classic's |
| `ts_board_mem.v` | A video ROM read is a bank-2 read at pages 3-7 |

`core/`, `site/` and `scld2_mc.uc` are not changed. Order in the overlay: a memory slot or `$F4` over chunks 0-1 hides the ROM; the screen bank wins over a command bank; a command bank wins over the ROM's second half.

**How it could be built in an FPGA:** the chip watches a RAM port of its own; the video ROM is 40K of the SDRAM already on the board. One block RAM, small logic, nothing outside. Not designed: the cycle-level order of hook, walker and port B above 1x. Not measured: anything.

## 4. Size

Latest release figures (V, `figures/scld2-connected.md`, R3b after the merge of main, 2026-12-26, one placement): **16,949 cells** of 20,736, 6,952 registers, **CLS 9,378 of 10,368 (91%)**, **38 of 46 block RAM**, worst setup slack 1.065 ns (`clk_sd`); `clk_mach` 29.2 MHz against 28.2 needed (C: about 1.2 ns).

| Part | Cells | Mark |
|---|---|---|
| Hook and cell states | 60-90 | E |
| Walker, flush, ordering | 90-150 | E |
| Internal start and its gates | 40-80 | E |
| Cell reader | 50-80 | E |
| Parameter writes, doubling, third bank (RAM16 4 to 8, so 24 cells: C) | 70-120 | E |
| Letter and pixel coming | 90-150 | E |
| Colour operations | 90-130 | E |
| Settle, view, `$45`, `$5A` | 80-120 | E |
| Doors | 50-80 | E |
| Overlay, tags, `$C7` | 40-90 | E |
| **R4 together** | **660-1,090** | E (plan: 600) |

| After R4 | Figure | Mark |
|---|---|---|
| Cells | 17,600-18,050, of 20,736 | C from V and E |
| CLS | about 9,750-9,950 (94-96%), at today's cells per CLS | E |
| Block RAM | 39 of 46 (+1; the video ROM and door table take none) | E |
| Program words | +0 (2,187 of 2,560 used, V, `figures/scroll-mode4.md`, 2026-12-24) | E |

**The risk is slices and `clk_mach`, not block RAM.** Earlier SCLD 2 parts overran their estimates by 1.8 to 2.1 times (R1, R5, V). If the build does not place, or CLS passes 95% and timing misses, use the room list (rest plan, section 4, items 1-4) in order. A timing miss is fixed by finding the path. The new paths to watch: the overlay into `ext_addr`, and the door compare on the fetch.

## 5. Order of work

One Sonnet builder, part after part, committing and pushing each when its tests pass. For each: module, its bench, join, impacted tests once (`node tests/run.mjs --all --jobs N`), Gowin release build under `out/.heavy.lock`, commit. Keep the release figures in `figures/scld2-connected.md`.

| Part | Content | What then works on the board |
|---|---|---|
| 1 | R1-1; `$45` with read-back; hook, states, walker, internal command 10; modes 1-2; flush before commands, `$47`, DMA, and each frame | **PRINT and PLOT show in modes 1-2.** Board check A |
| 2 | Modes 3-6, `$58-$5A`, scale, mode write and view change redraw; `FILL` rule | The same in all six modes. Board check A again. Opus review (mid) |
| 3 | Video ROM: card files, boot load, `$C7`, overlay, doors, tags, `bank_in`, register set, hold and settle | 64 columns from stock PRINT and LIST. Board check B |
| 4 | `$4B`, `$4C` | Letters and PLOT in current colours, OVER |
| 5 | `$4D-$4F`, clears | 16 and 256 colours, CLS and scroll. Board check C. Opus review (end) |
| 6 | STATUS lines, `DECISIONS.md`, `LEAPNEXT_CHANGES.md` and a message to LeapNext, FPGA note, SC numbers | |

Part 3 comes before 4 and 5 (the plan had it fifth) because letters and pixels act only with the screen bank in.

Stop only for: an owner decision, a test failing twice, `programs` or `rom-compare` no longer matching stock, or a chip still full after the room list.

## 6. Tests

New `tests/fpga-scld2r4.mjs`, listed in `tests/run.mjs` with its inputs; its scenario files go into `writerHash` in `fpga/sim/trace/js-trace.mjs`. Lab rules it follows: `scld2-watch`, `scld2-tell`, `scld2-colours`, `video-rom`, `video-rom-fit`, `engine-time`.

| Unit | What it compares with JS |
|---|---|
| `watch` | random stock writes, all modes, scales and places, hold on and off, DMA writes, a `FILL` running, windows 2-7 open: video memory and records after each flush |
| `speed` | the same at 4x and 8x, with LDIR over the screen and a DMA: no write lost (end picture equal) |
| `tell` | letters with and without OVER, broken off half way; pixels; colour operations in random order |
| `order` | a command, a question, `$47`, `$46`, `$5C` and a DMA each right after a stock write; the program's answer index survives a flush |
| `doors` | every address in the JSON, with `$F4`, a memory slot and a command bank set; NEW; an error through `$0055` |
| `basic` | stock BASIC typed: `*mode 2`, `O` red and `/` green, `CLS`, `LIST` with scroll, `INPUT`, `PLOT`, `DRAW`, `CIRCLE`, a report, `*mode 0`; then `*mode 6`. Picture and stock screen |
| `mode0` | with `$45` = 0 the stock scenarios are unchanged |

Planted faults, each found at its item, the clean run passing: `PLANT_NOFLUSH`, `PLANT_HOLD36`, `PLANT_XORNEW`, `PLANT_SETTLE`, `PLANT_DOORLATE`, `PLANT_VTAG`, `PLANT_ANSCLR`.

## 7. Board check

RAM load only, under `out/.board.lock`; never flash. The card must be made with the new `fpga-card.mjs` (the owner or orchestrator writes it). Whether a debug build still places at this size is **U**: plan on the release build, keys and eyes, and a small program that prints a CRC of video memory, equal to the lab's (as C7 did).

- **A** (parts 1, 2; stock ROM): type `OUT 39,65: OUT 47,2`, `OUT 39,69: OUT 47,1`; `PRINT INK 2;"O"; INK 4;"/"`, `PLOT 10,10: DRAW 100,50`, `LIST`; CRC; the same in mode 6; mode 0 again.
- **B** (part 3; set `CLASSIC + *`): `*mode 4`, `PRINT`, `LIST` past a screen, `CLS`, `NEW`, an error report.
- **C** (part 5): the owner's test (`O` red, `/` green) in `*mode 2`, then `demos/video.tap`, `motion.tap`, `christmas.tap`, `showcase.tap` at 1x and 4x, each as in the lab at its captions. Time a whole redraw in modes 2 and 6 (lab: 24,576 and 98,304 slots, V) and restate SC4.

Rehearse the typed lines in the lab first, from a fresh load. The exact port lines for A are E until rehearsed.

## 8. Open questions

For the owner (each has a default the builder takes without waiting):

| # | Question | Default |
|---|---|---|
| 1 | Should the video ROM work with other sets than Classic? It replaces HOME, so under Leap V2 or LeapNext it would show stock BASIC | Classic-based sets only; the watch works with every set |
| 2 | Should a set be able to ask for the link in `NEEDS.TXT` (a new word and fit bit)? Ask LeapNext whether it uses `$45` | No new bit; ask LeapNext |
| 3 | First load on the board after part 1, or wait for all of R4? | After part 1 |

For the builder to settle on the bench:
1. Above 1x, is `a_q` the old byte when `wr_ev` comes? It matters only for `$4B` with OVER. If not, register it a tick earlier.
2. Port B's free phases above 1x, and a write meeting the walker's read (`ts_dpram16k` has no collision rule). Clear the state before reading, so the write marks the cell again.
3. Can the hook keep up with the fastest DMA into the screen (a read and a write of the state RAM each)? Assert it.
4. How long a whole redraw takes: 768 to 3,072 internal commands. It may pass one frame; writes meanwhile must not stall it.
5. Where "once a frame" is taken: the lab flushes at the frame's start. The default is `frame_start`.
6. Does command 8 with INVERSE for "not set" give `takePixel`'s record in every case? By reading `drawPoint` it does (C).
7. In modes 1-2 the engine takes 5 bits of `$58`, `$59`; a value of 32 or more draws nothing in the lab. The walker must cut such cells itself, and likewise columns that pass 8 bits in modes 3-6.
