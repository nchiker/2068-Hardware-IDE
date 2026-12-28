# SCLD 2, the rest: one build plan for every part not built yet

Designer: fresh Opus, 2026-12-21, for a Sonnet builder working alone at night. No code was built, run or measured for this plan.

Marks: **V** measured or read in the source; **C** computed from V; **E** estimate; **U** unknown. For hardware facts, also **DOC** (Technical Manual) and **CON** (emulator consensus). All of SCLD 2 is invented: its rules come from `core/scld2.js`, which is the reference. By F-66 no E figure here is a claim that something fits.

**Parts, in build order**

| Part | What it adds |
|---|---|
| R0 | What must exist before the rest starts |
| R1 | Second picture, camera, FLASH |
| RS | Stock ROM, screen ROMs and tapes from the SD card |
| R2 | Sprites |
| R3 | Faster video memory; modes 5 and 6; DMA to video memory |
| R4 | Stock-screen link and screen doors |
| R5 | Extra windows and the covered map |
| RE | The finished machine: final builds, and whether the stock ROM moves back into block RAM |

## 1. Owner's answers this plan is built on (2026-12-21)

1. **Tapes load from the SD card.** The release build keeps tape playback and fills it from the card, not from PC serial (part RS).
2. **The board's speaker may go silent if space is needed.** HDMI sound stays. No other audible change is approved (section 4).
3. **The stock ROM leaves block RAM and loads from the SD card like the other ROM sets** (part RS). There is no flash route.
4. **If block RAM is spare once everything is built, the stock ROM can move back.** It stays a build option, decided once, in RE.
5. Fit is judged on the **release build**: no debug report, keyboard matrix and USB only.
6. Size ceilings are reported. They do not stop work.

## 2. Every SCLD 2 feature of the lab, and the part that covers it

"Built" = commit 79458b2. References are to `core/scld2.js` unless another file is named.

| Registers or feature | Lab behaviour | Covered by |
|---|---|---|
| `$40 $42 $43 $44 $48 $49` version, palette, bank counts, video window | read/write | built |
| `$41` modes 1-4 | `setMode` | built |
| `$41` modes 5, 6 (512 x 384) | `paint`, `second` | **R3** |
| `$45` bit 0 watch, bit 3 hold | `setLink`, `follower` | **R4** |
| `$45` bit 2 video ROM | `onRom`, `core/video-rom.js` | **R4** (images loaded by RS) |
| `$46` shown picture, latched at line 39 | `applyLatch` | **R1** |
| `$47` drawn picture | `drawOn` | register built; records and use **R1**; flush of the watch **R4** |
| `$4A` register set | `current()` | built; automatic set while the screen bank is in **R4** |
| `$4B` letter coming, `$4C` pixel coming | `takeLetter`, `takePixel` | **R4** |
| `$4D $4E $4F` current colours | `colourOp` | **R4** |
| `$50-$57` parameters, commands, windows, answers | `command` | built |
| Commands 1, 2, 4, 5, 7, 8, 10, 11 and questions `$80-$82` | | built |
| Command 3 (letter at a window's cursor), command 6 (keyed copy), copy from the other picture | `cursorLetter`, `copy` | in the engine's program and tested alone; on the machine **R1** (picture 1) and **R5** (windows) |
| Question `$83` touches, `$84` overlap | `touchPass`, `overlapOf` | **R2** |
| `$58 $59` view place, `$5A` view scale | `viewCell`, `pictureCell` | stored today; redraw and scale **R4** |
| `$5B $5C` records in turn | `recordAt` | **R1** |
| `$5D` high coordinate bits | `sets[].high` | **R1** |
| `$60-$64` sprites | `listLive`, `overlay` | **R2** |
| `$65-$67` frame and line counters | | built |
| `$68-$6B` camera | `paintLine` | **R1** |
| `$64` bit 2 "with flip" | `applyLatch` | **R1** (the gate), **R2** (sprite side) |
| `$6C-$7F` | read 0, writes ignored | built |
| Records and FLASH per cell | `paintLine` | records built for picture 0; second set and FLASH **R1** |
| Windows 0, 1 | | built |
| Windows 2-7 keep window 0 and the stock view out | `cover` | **R5** |
| DMA place 2 (video memory) | `core/dma.js` `freeAt` | **R3**, last commit (ends SC6) |
| Watch flush before a DMA to video | `freeAt` | **R4** |
| `slotCounter`, `log`, `seen`, `perPixel`, `testPicture` | lab tools | not hardware, nothing to build |
| Tile maps, copper | | not in the lab, not in this plan |
| SCLD 2 modes above 1x | the lab allows it | not built: difference SC2 stays. The slot arithmetic has no room above 1x |

## 3. Rules for the builder

**Stop only if:** the chip is full (place and route fails after section 4's list is used up); timing fails (setup slack under 0.3 ns, or any hold violation); a test fails twice; or stock 2068 behaviour changes (`programs`, `rom-compare`, `fpga-stock-*`). Then write `fpga/stuck/R<part>-<n>.md` and go on to a later part only if it does not depend on the stopped one.

- A part over its cell or block RAM limit: write "over by n" in the table and go on.
- Work order for every part: write the module, bench it alone, synthesise it alone, join it, run the impacted tests once, one Gowin build, update the table, demo, note, commit.
- Impacted tests once: `node tests/run.mjs --all --jobs 2`. Never inside `out/.plant.lock`. No `--everything`.
- Heavy runs: `systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=2G ...`. Gowin under `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock`. The board under `out/.board.lock`, RAM loads only (`openFPGALoader -b tangnano20k`), never flash. Never write an SD card.
- 45 minutes with no commit, output change or running test means something is stuck: look at it.
- **One Gowin build per part** (release, one stamp) for the table. A release build ignores the stamp (F-165), so it is built once and must pass by itself, at R2, R3 and RE too.
- Commit own paths only, never `git commit -a`. Then `git fetch origin; git rebase origin/main; git push origin HEAD:main`. End messages with `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`.
- `core/` and `site/` are not changed by this plan. Every difference is a numbered note (section 13).
- Do not edit `docs/STATUS.md`: give the line to the orchestrator. Add decisions to `fpga/DECISIONS.md` as F-170 onward (section 14).
- NextNano is read for ideas only. Copy nothing and run nothing from it.
- Code a new block replaces is removed in the same commit.
- Two Opus reviews: one after R2, one after R5.
- Every new test unit goes into `tests/run.mjs` with its inputs, and its scenario files into `writerHash` in `fpga/sim/trace/js-trace.mjs`.
- Every `PLANT_x` must be found at its expected item, and the clean build must pass.
- Nothing here has been tried on a Pi 400. Say so in every note.

## 4. If space runs out: what to do, in this order

No program can see items 1-4. The owner approved item 1's silence. Do them only when a build does not place, or slices pass 95%.

| # | Change | Saves (E) | Check |
|---|---|---|---|
| 1 | Build option `--no-speaker`: no I2S serialiser, `pa_en` 0. `smp_o` still feeds HDMI | 60-100 | `fpga-board-audio`: `smp_o` identical; `fpga-board-hdmi` |
| 2 | HDMI sample store into one block RAM; error codes made bit by bit | 300-400 | HDMI units; owner listens once |
| 3 | Tape player with one shared adder for its positions, 20-bit positions | 150-250 | `fpga-board-tape`, `-tapeplay`, edge for edge |
| 4 | DMA descriptor in RAM16, one word buffer fewer | 100-200 | `fpga-dma-*` |
| - | Any change of sound, a DMA without overlap, no tape | | **owner only: stop instead** |

**Done 2026-12-28 (F-235; 9,841 to 9,465 slices):** item 2 (with four registers and no block RAM) and item 3 (positions are **21** bits: a tape of exactly 1 MB is allowed). Item 1 is not done: the speaker stays. **Item 4 as written is unsafe, do not do it:** the descriptor's source and target are read in the go's own tick and by the adders, so RAM16's one read port would add ticks to a DMA; and the word buffers overlap on purpose (one word is used while the next waits to be written), so only `nw`, a copy of the port's `d_q`, could go.

## 5. Budget

Baseline: `fpga/NEXTNANO_GAP_REVIEW.md`. **C6's measured release build replaces the first row as soon as it exists.** The chip has 20,736 cells and 46 block RAM.

| After | Limit, cells | Limit, block RAM | Running cells | Running block RAM |
|---|---|---|---|---|
| First stage, release (C6, measured) | | | **11,512 (V)** | **36 (V)** |
| R1 | +200 | +3 | 11,712 | 39 |
| RS | +100 | +1 -12 | 11,812 | 28 |
| R2 | +850 | +5 | 12,662 | 33 |
| R3, with DMA to video | +360 | +1 | 13,022 | 34 |
| R4 | +600 | +1 | 13,622 | 35 |
| R5 | +250 | 0 | 13,872 | 35 |

All running figures are E: they are limits added up, not results. NextNano placed 14,363 cells (V) and our trial 14,544 (V); the end, about 13,870, is a little under both, and is still not a claim that it fits (end review, 2026-12-22). R2 uses 3 blocks more than the review suggested, to save cells, because RS frees 12. The second AY with new keys (500) and the storage door (300, 1 block) come later and are not in this total.

**One table, updated by every build:** `fpga/figures/scld2-connected.md`, section "The finished machine". One row a block: ours in cells and block RAM, NextNano's nearest block, V or E. Start from the review's table.

## 6. The shared SDRAM: the rule all parts use

Facts (V, `fpga/rtl/board/ts_sdram_port.v`): a T-state is 32 `clk_sd` clocks; a job is 12. At 1x a CPU read goes at clock 6 and ends at 18. A CPU write goes at 30 and ends at 42. The non-CPU slot goes at 10, so a T-state with a CPU SDRAM read loses it.

A line has 224 T-states. CPU reads are at least 3 T-states apart, so at most 75 slots are lost and **149 are left** (C). This worst case becomes normal in RS, when stock ROM fetches also come from the SDRAM.

| Need per line, worst | Words |
|---|---|
| Display, modes 1 / 2, 3 / 4 | 32 / 64 / 128 |
| Display, modes 5 / 6 (two picture lines) | 128 / 256 |
| 16 sprites, modes 1-4 / 5-6 | 64 / 128 |
| Refresh | about 11 slots |

- Mode 4 with sprites needs 128 + 64 + 11 = 203, over 149. **R2 adds a second slot at clock 18** (F-173). It goes at 18, ends at 30 and is used only when the engine is idle then. Exactly the T-states that lost clock 10 have it, so there is one slot in every T-state: 224.
- Mode 6 with sprites needs 384 words, over 224. **R3 adds bursts of up to 4 words** (F-176) at the clock-10 slot only: 15 clocks, over at 25, before a write at 30. That is 64 display bursts + 32 sprite bursts + 11 refresh = 107 of 149. The engine keeps 42 slots at clock 10 and 75 at clock 18: 117 words a line worst case (C).

R3's burst length and column count must not enter `row0` or `col0` (F-165 (7)). The worst path after C6 is the refresh timer into the job kind (0.608 ns in release): R2's second slot and R3's burst kind both land near it, so look at that path first. For SC4, R3 measures a held box and a polled box separately (F-166).

Slot order from R2 on: **refresh, tape, sprites, display, engine.** Sprites come first because a sprite row must still be composed after it arrives. All of this is at 1x only; above 1x nothing changes. CPU and DMA positions do not move, so stock timing cannot change; `fpga-stock-*` and `fpga-board-memmix` prove it.

## 7. R0: what must exist first

Check each. Build what is missing, one commit each.

1. **C5 to C8 are merged** and the tree is clean of the C5 builder's files.
2. **A release build option:** `node fpga/build/build.mjs ts --release` (define `RELEASE`). If C6 did not add it:
   - It leaves out `ts_readback` and `ts_stats`, every counter only the report reads, the pin 70 path, all developer frames, the serial image route (`LOADER_SERIAL` 0) and the screen dump.
   - It keeps the clock check, S1 (short reset, long menu), the SD boot loader, matrix keys, and USB keys on pin 71 through one `ts_uart_rx`, one keyboard-only frame reader and the key table.
   - Machine logic is the same source in both builds. Only the top and the debug blocks look at the define.
   - Test: `fpga-board-top` lints both forms. `fpga-board-keys` runs the pin 71 half on the release form.
3. **The finished-machine table** started with C6's figures.
4. **`ts_tape`'s size limit is a live fault** (V, read in the source): `FULL` is 2 MB, but video memory starts at 1 MB of the same SDRAM bank (F-141). A tape over 1 MB overwrites the pictures. Set `FULL` to 1,048,576. Test: byte 1,048,577 is refused and video memory is unchanged.

## 8. R1: second picture, camera, FLASH

**Limit 200 cells (E), 3 block RAM.** Expected 150-200.

**What the lab does**
- Picture p is 196,608 bytes from p x 196,608. Each picture has its own records (`recSets`).
- `$46` waits for the engine, then sets `shownAsked`. It takes effect at line 39 of the frame, which is tick 39 x 1,792 after the frame start (`latchTo`). A write after that waits for the next frame.
- `$68/$6A` hold low bytes; the value commits when `$69/$6B` is written. `$64` bit 2 makes offset and sprites wait for a frame that also has a new `$46`.
- The top 176 lines (368 in modes 5, 6) move and wrap; the lines below do not.
- FLASH: with stock's flash phase set and record bit FLASH set, a pixel equal to the record's paper shows its ink, and any other pixel shows its paper.
- `$5B` write: index to 0. `$5C`: ink, paper, flags of each cell of the *drawn* picture in turn, wrapping at cells x 3 (768 cells in mode 0).
- A mode write sets shown and drawn to 0, offsets to 0, clears both record sets, the `$5C` index and both `$5D` values.

**RTL**
- `scld2_rec`: six 1K x 18 blocks (three a picture), true dual port. Port A is the engine and the clear; `r_addr[12]` picks the picture (ends SC7). Both pictures clear in parallel in the same 3,072 clocks. Port B is the display's.
- New `scld2_motion.v`: `$46`, `$5B-$5D`, `$68-$6B` and the latch.
  - `$46` waits like `$47` (the front's `wait_busy` term).
  - `$5C` uses port A and is held while `run` or `r_hold` is high. A write reads the 18-bit record, merges one part and writes it back.
  - The latch is one strobe at `ts_vclock` line 39, T 0, phase 0.
  - Vertical offset: reduced modulo 176 or 368 at the `$6B` write by 8 shift-and-subtract steps of one 16-bit subtractor, then one add of the area for a negative value. If the latch falls inside those clocks, the latch and the fetch wait for it.
- `scld2_disp`: source line = y + offset, less the area if not below it (one 9-bit add, one subtract); picture 1 adds `$C000` words. The horizontal offset only changes the line-store read index: (x + offset) & (width - 1), nothing below the area. Record read one pixel ahead, at source row x columns + (x >> 3).
- FLASH phase: `ts_video`'s `frames[4]`, brought out as a new output. **Keep the pixel before FLASH beside the pixel after it: R2 needs it.** The compare uses all 8 bits of the record's paper, also in 16 colours, as the lab does.
- Stream latency grows from 2 to 4 clocks; line and column tags move with it.

**First check, before writing code:** in the bench, print the clock of the latch strobe and of the fetch trigger (`s_line` 39, `s_col` 0). If the trigger is not at least 12 clocks later, delay the trigger by a fixed count. There are 128 columns of border before the picture to spare.

**Parts list (E):** flops: shown 2, pending 1, dirty 2, offsets asked 32, live 9 + 9, low bytes 16, record index 14, `$5D` 4. Adders: 9-bit y, 9-bit wrap subtract, 9-bit x, one 16-bit subtractor. Two 8-bit compares and a 3-way pixel choice for FLASH.

**SDRAM:** no new words. Block RAM port B has only the display on it.

**Tests** (`tests/fpga-scld2r1.mjs`, units `fpga-scld2r1-*`; the lab's rules are in `tests/scld2-pictures.mjs`, `scld2-offset.mjs`, `motion-flip.mjs`)
- `latch`: `$46` written at lines 38, 39 (tick 0 and 1) and 40; with flip on and off; each complete frame equals JS.
- `camera`: x and y of 0, 1, 7, -1, 175, 176, 177, 367, 368, 32767, -32768 in modes 1-4.
- `flash`: both phases, 16 and 256 colours, with an offset, on both pictures.
- `records`: `$5B/$5C` round trip on both pictures; the wrap; a mode write clears both.
- `draw1`: the engine script of `fpga/sim/scld2/c2-script.mjs` drawn on picture 1, with command 6 and copy-from-picture.
- Plants: `PLANT_LATCH40` (latch a line late), `PLANT_FLIPGATE`, `PLANT_REC0` (picture bit ignored), `PLANT_WRAP192` (wrap at the wrong height), `PLANT_FLASHINV`.

**Commits:** (1) records for two pictures, `$5B-$5D`; (2) `$46`, latch, picture bit in the display; (3) camera; (4) FLASH; (5) build, table, demo, note.

**Demo:** `demos/scld2-flip.asm` (add to `DEMOS` in `probes/build.mjs`). A large picture scrolls smoothly under a fixed caption band; SPACE steps through: drawing seen while it happens, then hidden drawing with `$46`, then a flashing title. Each step says on screen what it shows and which registers do it.

**FPGA note:** in the FPGA: six block RAMs of records, a latch and three small adders. Outside: the SDRAM's second 192K. State what was measured. Add to `docs/COMMANDS.md`, "Motion", after the test passes.

## 9. RS: stock ROM, screen ROMs and tapes from the SD card

**Limits: 100 cells net (E); block RAM +1 (boot ROM), -12 (stock ROM).** The tape block itself stays at or under 700 cells (659 V now).

**Added to this part (owner, 2026-12-23): cartridges, `.DCK` files from the card.** Pick one from a list, its pages are copied into SDRAM, the machine resets and the ROM finds it; "remove cartridge" empties the DOCK again. Today the FPGA's DOCK is always empty (`ts_mem.v`, reads $FF). Reference: `core/tsrun/dock.js` and `insertCartridge` in `core/memory.js` (DOCK, EXROM and HOME pages, read-only and writable). Test: the five cartridges in `tests/programs/manifest.mjs`, equal to the lab. **Not designed yet, and not in the limits above:** the place in SDRAM, the page flags, the folder, the menu.

### 9.1 Where the ROM lives and how the machine starts

**Today (V):** Classic is in 12 block RAMs. Every other ROM set is copied from `ROMS/<set>/` on the card into SDRAM bank 2 by the boot program, and then read from there.

**New: the stock ROM is one of those sets.**

| File on the card | Bytes | Bank 2 page (8K each) |
|---|---|---|
| `ROMS/CLASSIC/HOME.ROM` | 16,384 | 0-1 |
| `ROMS/CLASSIC/EXROM.ROM` | 8,192 | 2 |
| `ROMS/<set>/VIDEO.ROM` (optional) | 16,384 | 3-4 |
| `ROMS/<set>/SCREEN0.BIN` to `SCREEN2.BIN` (optional) | 8,192 each | 5, 6, 7 |
| `ROMS/<set>/BANKS.BIN` | as now | 8 up |
| `TAPES/*.TAP` | up to 1,048,576 | tape space: SDRAM bank 1, from 0 |

**Start, step by step**
1. Power on. The FPGA is in boot mode; the T80 runs the boot program from its own block ROM. That program has its own font and uses only display RAM, so it needs no stock ROM.
2. It finds the card and the sets, and shows the menu with the countdown, as today.
3. It copies the chosen set. **A set without `HOME.ROM` or `EXROM.ROM` takes that file from `ROMS/CLASSIC`.** So today's Classic+* card works after adding one folder.
4. It checks the EXROM (9.3), sets the map, and hands over. The machine resets into the set.

**With no card, or no `ROMS/CLASSIC` when it is needed:** the menu stays and says `PUT IN A CARD WITH ROMS/CLASSIC`. It tries the card again every second. The machine cannot start without a card in this build; the owner accepted that.

### 9.2 Why stock timing stays equal

- The CPU gets a bank-2 byte at the same tick as a block-ROM byte at 1x, 2x and 4x (V: F-46, F-62, F-97; LeapNext's ROM already runs this way).
- Contention, the slow door's tags and the doors look at the **address and the paging**, never at where the byte came from (V: `ts_contend.v`, `ts_mem.v`, `ts_doors.v`). They need no change.
- **Proof required:** the stock scenarios of `fpga/sim/trace/scenarios.mjs` (boot, int-mix, contend, raster, paging, ay, keys, bitk1) at 1x, and `f10` at 2x and 4x, run with the ROM in bank 2. Traces must equal JS tick for tick. The report's LATE count is 0. The refresh gap stays under 1,757 clocks.
- What changes: SDRAM slots. ROM fetches now take slots from the engine and display (section 6). At 4x refresh keeps its own rule (`rslot_ev`).

### 9.3 The EXROM check (ends known difference D-F8-2)

The tape doors may open only over an EXROM with stock's 28 bytes at 7 places (`EXROM_TAPE`, `EXROM_ARM` in `core/command-hw.js`). Today only the block-RAM EXROM counts.
- The boot program is 8K, all in chunk 0. After loading it pages the EXROM into chunk 1 (`$F4` = 2, `$FF` = `$80`), compares the 28 bytes, and restores both ports.
- For this, `ts_board_mem` lets an EXROM read with `ex_sd` = 1 go to bank 2 in boot mode too.
- `$C7` bit 2 = "EXROM is stock's there" (`ex_std`, 1 flop in `ts_romctl`). In `ts_doors`, `!ex_sd` becomes `(!ex_sd || ex_std)`.
- `tools/fpga-load.mjs` does the same check with `exromProblems` and sends it as bit 2 of frame 89's map byte.

### 9.4 The boot program

It is 5,706 of 6,144 bytes today (V). The new work needs about 600-1,000 (E).
- **The boot ROM becomes 8,192 bytes in 4 block RAMs** (F-171). The address decode gets simpler: no mirrored block.
- Built-in ROM present: `FIT1` bit 7. If set, the menu's row 0 is today's built-in Classic. If clear, row 0 is the card's `ROMS/CLASSIC`.
- `$C7` bit 3 = "video ROM loaded", set only when `VIDEO.ROM` and all three `SCREEN` files loaded. R4 uses it.
- `FIT0` bit 1 (SCLD 2 fitted) is set when R4 is done. Sets whose `NEEDS.TXT` says `SCLD2` are startable from then.

### 9.5 Tapes

**What the user does:** in the start menu press `T`. A list of `TAPES/*.TAP` appears, 9 at a time, SPACE for more. Press a number. The menu returns and shows `TAPE:` and the name. Start the ROM as usual, type `LOAD ""`, and the tape plays by itself. To change the tape: hold S1 for 2 seconds and pick another.

**Loading:** the boot program streams the file to tape space.
- `$CD` with its top bit set selects tape space; `$CF` then writes SDRAM bank 1 instead of bank 2.
- The true length: write it to `$CD`, then `$C2` to `$C5`. The player takes it as `len`, so padding in the last sector is ignored.
- A file over 1,048,576 bytes shows `TAPE TOO LONG` and is not loaded.
- The tape stays in memory through a reset and a menu visit. Reading `$C7` bit 1 says a tape is in.

**Playing (F-172), in `ts_tape`:**
- **Start with stock's EXROM** (`ex_std`, or the built-in ROM): the CPU fetches `$00FF` (R_TAPE, `$00FC`, 4 bytes in) with the EXROM in chunk 0 and a tape is in. Every tape load passes it, also through the tape door (`t:`) or with a command bank in (`*load`); a load from a file never does. The compare sits in `ts_tape`, not behind `gw_on`, so plain Classic has it.
- **Start with any other EXROM:** Leap's and LeapNext's have other code, or none, at `$00FC` (V, read in `roms/`), so that address must not start a tape there. Instead: 8 listening windows in a row (9 ms) in which at least 32 reads were of the row with high address byte `$7F`, the row stock's loader reads. Whether Leap's loader reads that row is U: test it with `LOAD ""` typed in Leap. If it does not, leave this start out and say so in the note.
- **Stop:** at the end of a block's pause, if nobody is listening. The place is kept at the next block. "Listening" = at least 16 reads of an even port in the last window of 32,768 clocks. A loader's edge loop reads about 69 times a window; the keyboard scan at most 9 a frame (C).
- **A reset rewinds the tape.** At its end it is at the start again, as now.
- A tape started by the developer frame plays to its end as today, so `fpga-board-tapeplay` does not change.
- 1x while playing: as today.
- The serial byte path stays only in the debug build (parameter `SERIAL`).

**Limit to state in the note:** a program with its own loader works if it is listening when the next block starts, one second after the last one. If it starts later, the tape has stopped and only another `LOAD` starts it. With Leap, a program that reads that one key row in a tight loop could start a loaded tape.

**Cost (E):** window counter and read counter 22 flops, about 45 cells; start compares and flags 35; bank bit and length load 15; less about 40 for the serial path that is not in the release build.

### 9.6 The switch: ROM on the card or in block RAM

`node fpga/build/build.mjs ts --rom card` (**default from RS on**) or `--rom bram`.
- `--rom bram` (define `ROM_BRAM`) keeps `ts_rom24k` and sets `FIT1` bit 7. The machine then starts without a card, as today. Everything else is the same source: the card's own sets, the EXROM check and tapes work in both.
- `--ram bram` implies `--rom bram` (it has no SDRAM).
- Bench coverage of `--rom bram`: one boot scenario and `fpga-board-top`'s lint, no more.
- **It is decided once, in RE (section 12), and not before.**

### 9.7 How the test builds start

| Build | Start |
|---|---|
| HDL benches | A bench parameter starts in RUN with the map at bank 2 (`BOOT0` 0, `MAP0` 3, `ex_std` 1). `--bank2` preloads HOME and EXROM into pages 0-2. Existing scenarios then run unchanged |
| Boot bench | Card images from `fpga/sim/boot/cards.mjs`, with `ROMS/CLASSIC` added |
| Debug build on the board | `node tools/fpga-load.mjs --home roms/ts2068-0.rom --exrom roms/ts2068-1.rom` over serial, no card needed. Check the tool's option names first |
| Release build on the board | Needs a card with `ROMS/CLASSIC`. **Do not write one.** Leave this check for the owner and say so |
| Frame 87 with t = 0 | selects the 40K image VIDEO + SCREEN0-2 at page 3, so the debug build can load R4's ROMs |

`tools/fpga-card.mjs` (makes the card folder) gains `ROMS/CLASSIC`, the four screen files and `TAPES/`. Stock ROM files still are not committed or published (F-45).

### 9.8 Tests, commits, demo, note

**Tests**
- `fpga-boot` (JS bench of the boot program): Classic from the card; a set with banks only takes Classic's ROMs; no card; card without CLASSIC; card put in late; EXROM good and with one byte changed; missing SCREEN1; tape list with 0, 1, 9 and 12 files; tape too long; tape length not a multiple of 512; FAT16 and FAT32.
- `fpga-rom-map` (HDL): `$C7` bits, tape writes land in bank 1 only, and none of the ports work after the hand-over.
- `fpga-rom-stock` (new): the proof of 9.2.
- `fpga-board-tape`: automatic start at `$00FC`, stop with nobody listening, two `LOAD ""` one after the other, a wrong name skipped, a reset rewinds, a start with `*load` and `t:`, none for `c:`. Edges equal `core/tsrun/tape.js`.
- Run `fpga-board-load`, `fpga-card`, `fpga-gw-*` where impacted, `programs` and `rom-compare` (JS, must stay as stock).
- `fpga-board-tape` also covers the other EXROM's start, and a keyboard scan loop that must not start a tape.
- Plants: `PLANT_TAPEBANK` (tape bytes to bank 2), `PLANT_NOLISTEN`, `PLANT_ANYEX` (`$00FF` starts a tape with any EXROM), `PLANT_TAPE2M`.

**Commits:** (1) boot ROM 8K, HDL and builder; (2) Classic from the card, fallback rule, EXROM check, `ex_std`; (3) `--rom` switch, default card, benches preloaded, the timing proof; (4) screen files loaded; (5) tape space, length, menu page; (6) automatic start and stop; (7) `fpga-load`, `fpga-card`, build, table, note.

**Demo:** a card folder made by `node tools/fpga-card.mjs` with `ROMS/CLASSIC` and `TAPES/` holding `scld2-connect.tap` and `scld2-flip.tap`. Exact keys: `T`, `1`, `0`, then `LOAD ""`. Test those keystrokes on the bench, and look at the screens.

**FPGA note:** in the FPGA: a boot ROM of 4 block RAMs, an SPI master, a tape player. Outside: SDRAM and an SD card, which this build needs to start. Not tried: a real card with these files, start time (U).

## 10. R2: sprites

**Limit 850 cells (E), 5 block RAM.** Expected 550-800. NextNano's sprite logic is 773 cells without its line buffers (V); the method here is the same idea: one small machine takes sprites in turn and fills a line buffer.

**What the lab does**
- 64 records of 8 bytes: x, y (signed 16 bits), shape, flags (1 visible, 2 mirrored, 4 upside down), 2 spare. `$60` selects, `$61` reads and writes the shadow copy and steps.
- At the latch: `$62` (see-through colour), `$63` (background colour) and `$64` bit 0 (on) go live. If `$64` bit 1 (go) is set, all 512 bytes are copied to the live records and the bit clears itself.
- 16 x 16 shapes, one byte a pixel, at video byte `$60000` + shape x 256.
- On each picture line above 176 (368): the 16 lowest-numbered visible sprites on that line; the lowest number on top. A pixel is one *picture* pixel, so two columns in 256-wide modes.
- Touches, collected each frame. A drawn pixel on an occupied place flags both sprites. The sprite pixel that shows, over a picture pixel not equal to `$63` (low 4 bits in 16 colours; camera applied, before FLASH), flags the background touch.
- `$83`: 8 + 8 bytes, then cleared. `$84`: do sprites P0 and P1 overlap in the shadow records; answers {overlap, shown bits}; pays for the shape words it reads.
- A mode write clears both record copies, the touches and `$64`. `$62/$63` stay; a reset clears them.

**First commit: the second SDRAM slot (F-173).** In `ts_sdram_port`, at 1x `slot_m` is high after phase 1 *and* after phase 3. Nothing else changes; `slot_want` keeps its rule. A new user, sprites, sits between tape and display. Tests: `fpga-board-memmix`, `-sdram`, all `fpga-dma-*`, `fpga-stock-*`, `fpga-scld2m-dma`; worst slack no lower than 0.3 ns. If this commit fails timing, go to the stop rule; do not try seeds.

**RTL, `fpga/rtl/scld2/scld2_spr.v`**

| Block RAM | Port A | Port B |
|---|---|---|
| Shadow, 256 x 16 | `$61`: read, merge one byte, write (2 clocks) | the copy; the overlap question |
| Live, 256 x 16 | written by the copy | the scanner |
| Line buffer even, 2 lines x 512 x 18 | composer: read, then write if empty | display: read, then clear |
| Line buffer odd, the same | the same | the same |
| Touches, 1 bit wide | composer's flags | display's flags; the merge; `$83` |

A line-buffer pixel is {drawn, sprite number (6), colour (8)}. The odd buffer is used only in modes 5 and 6 (R3), but build it now: the structure does not change later.

- **Copy:** 256 clocks at the latch. `$61` is held only while it runs (difference SC12).
- **Scanner:** in the machine line before the one shown. For each sprite read word 2 (flags, shape), then y if visible, then x if on the line. At most 192 clocks. Up to 16 hits go into a 16-entry list in RAM16: {number, shape, row, mirror, x}.
- **Fetch:** 4 words for each hit, word address {3'b110, shape, row, 2 bits}. The scanner, fetch and composer overlap.
- **Composer:** one pixel every 2 clocks, so 512 clocks for 16 sprites. See-through pixels are skipped. Pixels off the picture are skipped, with no touch. On an occupied place it flags both sprites and does not write.
- **Time in a line (C):** copy 256 (line 39 only) + scan 192 + fetch 64 words at one slot in 8 clocks = 512, overlapped with 512 of composing, about 1,150 of 1,792 clocks.
- **Mixer in `scld2_disp`:** a drawn sprite pixel replaces the picture pixel after FLASH. The pixel before FLASH is compared with live `$63`.
- **Touches:** two halves by frame parity, plus the public copy. At the frame end a walker ORs the finished half into the public copy and clears it, in lines 0-10 where no sprite is drawn. `$83` waits for the walker, then copies 16 bytes into `ansb` and clears the public copy.
- **`$83`** is hardware only (it needs no dispatch entry; entry 9 is kept for R4). **`$84`** is dispatch entry 15: the front copies both shadow records and `$62` into a 32 x 8 RAM16 scratch, then the microcode compares and reads shape words through the normal memory port. The parameter port reads the scratch while an internal command runs.
- **Program words:** 1,405 of 1,536 used (V). `$84` needs about 70-90 (E). If it does not fit, extend the program ROM to 2,048 words with one more block RAM; the format allows it (F-121).

**Parts list (E):** scanner and list 170; fetch 90; composer 170; display side and mixer 80; touches 90; registers and copy 110; scratch and question 60; SDRAM user 30.

**Tests** (`tests/fpga-scld2r2.mjs`; the lab's rules: `tests/scld2-sprites.mjs`)
- `scan`: random record sets, module against `lineIds`; 17 or more on a line; y at -16, -15, -1, 175, 176; x at -16, -1, 255, 511, 512.
- `frame`: whole frames equal JS in modes 1-4 with mirror, upside down, order, see-through, camera, FLASH, and "with flip".
- `touch`: both kinds, hidden pixels, `$83` clears, two frames before a read. `$84`: 200 random pairs, answer and slot tally equal JS.
- `load`: mode 4, 16 sprites on each line of a band, CPU loop reading SDRAM every 3 T-states, engine copying. Late lines 0. Print the engine's slots a line.
- Plants: `PLANT_SLOT18` (no second slot: late lines), `PLANT_ORDER` (highest on top), `PLANT_17`, `PLANT_NOCLEAR` (buffer not cleared), `PLANT_TOUCHHID` (hidden pixel touches the picture), `PLANT_GOSTICK` (go does not clear).

**Commits:** (1) second slot and sprite user; (2) records, `$60-$64`, copy; (3) scanner, fetch, composer alone; (4) mixer joined; (5) touches and `$83`; (6) `$84`; (7) one release build, table, demo, note. Then the mid review.

**Demo:** `demos/scld2-sprites.asm`: 64 sprites in four bands move over a picture. A caption names each step: placed, mirrored, in front and behind, touching (the pair turns colour), more than 16 on a line. It also prints the speed test: frames for 64 records written and shown.

**FPGA note:** 5 block RAMs, one sequential machine, shapes in the SDRAM. NextNano keeps shapes in 8 block RAMs; ours cost 64 words a line instead.

## 11. R3: faster video memory, modes 5 and 6, DMA to video

**Limit 300 cells for memory and modes, 60 for the DMA commit (E), 1 block RAM.**

**What the lab does:** modes 5 and 6 are 512 x 384 in 16 and 256 colours. 2068 line s shows picture lines 2s and 2s+1, one on each of its two monitor lines (`paint`). The camera and sprites use 368 lines. Text is 64 x 48.

**RTL**
- **Burst (F-176), `ts_sdram`:** a new read kind of 1-4 words. READ commands on 4 clocks in a row to one open row, the last with auto-precharge; column = {col[7:2], k}. The chip's mode register is not changed. Job length 12 + (n - 1). Taken only at the clock-10 slot. Users ask for 4 aligned words: every display line and every shape row starts on a multiple of 4 (C).
- **Capture:** the returned words go into a 4 x 32 RAM16 written in `clk_sd` and read in `clk_mach` after the job's toggle: 8 RAM16, 48 cells (C). `scq` stays for the engine.
- Display and sprites use bursts in **all** modes. That gives slots back to the engine in modes 1-4.
- **Line store:** the block's other half is used: 2 halves x 256 words. In modes 5 and 6 a half holds two picture lines. Each trigger fetches 2s and 2s+1.
- **Pixels:** a column lasts 2 clocks. Modes 5 and 6 give the even line's pixel in the first and the odd line's in the second. FLASH, the record read and the mixer run twice a column. Sprites use both line buffers.
- **`ts_doubler`:** buffer 4K x 9 (2 block RAMs, one more). A flag for each half says "two different lines"; without it both monitor lines read the even one, as now. Stock modes are unchanged bit for bit.
- Camera: area 368, wrap at 368. Records: 64 x 48 = 3,072 cells, which already fit.
- **Bandwidth:** section 6. Mode 6 with 16 sprites: 107 of 149 slots at clock 10.
- **DMA place 2 (last commit):** `ts_dma` accepts place 2, size `$80000`, at bank 1 byte `$100000`. A go that touches it waits until the engine is free, as `freeAt` does; from R4 on, the watch is flushed first. If this commit misses timing or its tests fail twice, drop it, keep SC6 and go on.

**Timing risk:** the column counter and burst length are in the 113 MHz domain, where slack was 1.47 ns (V, F10). Keep them as registers set at `go`, with no new term in `idle` or `go`.

**Tests** (`tests/fpga-scld2r3.mjs`; lab rules: `tests/scld2-modes.mjs`, `scld2-draw64.mjs`, `scld2-text64.mjs`, `dma.mjs`)
- `burst`: SDRAM model checks tRCD, tRP, tRAS and that no job meets a CPU write at clock 30; every length and bank.
- `frame56`: whole 640 x 480 monitor frames equal JS in modes 5 and 6, with camera, FLASH and sprites. Mode change part way down a frame: only the first line may differ (SC9).
- `engine56`: engine script in modes 5 and 6 on both pictures.
- `load56`: the load test of R2 in mode 6. Late lines 0. Print engine slots a line, and restate SC4 with new figures.
- `stockpix`: stock frames before and after are identical at the doubler's output.
- `dmavid`: place 2 as source and target, errors at the end, engine busy.
- Plants: `PLANT_BURSTCOL`, `PLANT_ODDEVEN`, `PLANT_BURST18` (burst at clock 18 meets a write), `PLANT_AREA176`, `PLANT_DMAFREE`.

**Commits:** (1) burst in the controller and port; (2) display and sprites on bursts; (3) doubler with two lines; (4) modes 5 and 6; (5) one release build, table, demo, note; (6) DMA place 2.

**Demo:** `demos/scld2-modes.tap` (exists; shows modes 3-6, SPACE for the next). Its picture in each mode must equal the lab's. If it does not explain itself on screen, add a caption line to each step.

**FPGA note:** bursts of 4 on the same SDRAM and clock, no new chip. NextNano reads its layer through a one-word cache at 140 MHz (V); we keep 113 MHz.

## 12. R4, R5 and the end

### 12.1 R4: stock-screen link and screen doors

**Limit 600 cells (E), 1 block RAM (shared with R5).** This is the least certain estimate in the plan.

**What the lab does**
- **Built (2026-12-28, F-231 and F-236):** the watch in modes 1-6, `$58-$5A` with the view's scale, the `$5C` wait (`fpga/SCREEN_LINK_PART2.md`). Not built: the video ROM, the letter and pixel coming, the colour operations.
- With `$45` bit 0, a write to `$4000-$5AFF` marks its cell. Marked cells are redrawn from stock memory before any command or question, before `$47`, before a DMA to video, and once a frame.
- While the screen bank is in, in modes 1 and 2, writes are *held* and drawn when it closes, unless a letter or copy already drew the cell. Modes 3-6 never hold. `$45` bit 3 drops writes.
- `$4B`: the next 8 rows and colour byte of one cell are a letter in the current colours (row = new byte, or old XOR new with OVER). `$4C`: the same for one pixel. `$4D-$4F`: the current colours and their saved copies.
- `$58-$5A`: a change clears the drawn picture's records and redraws the view. A mode write sets scale 0, 1 or 3 for modes 1-2, 3-4 and 5-6.
- **Video ROM** (`core/video-rom.js`): on by `$45` bit 2, off at reset and NEW. It shows only if chunks 0 and 1 both have no `$F4` paging and no memory slot. A fetch at an "in" address shows the screen bank over chunk 1, an "out" address or `$0055` hides it.

**RTL, `scld2_watch.v`**
- **Hook:** display-RAM port A writes, by CPU or DMA. The old byte is `a_q`, already read at that address (V, `ts_dpram16k.v`).
- **State of each cell:** one byte in a 2K x 8 dual-port block RAM: 0 none, 1 marked, 2 held, 3 settled, 4 fill (draw now in the permanent colours). Flags "any marked" and "any held" with a first and last row, so an empty flush costs nothing.
- **Drawing a cell:** read its 8 rows and colour byte through display-RAM port B in phases 2, 3, 5-7 (0 and 1 are the picture's, 4 the debug dump's). Put them in R2's scratch as a letter. Start **internal command 9**: the letter routine in window 0, once for each picture cell (1, 2 or 4), with bits doubled across for scale bit 0 and rows for bit 1. Cost, records and covered cells then equal `viewCell` by construction.
  - Position: stock column x width + part, plus the view's left in modes 3-6 only. In modes 1 and 2 window 0 already starts at the view's place.
- **Letter coming:** 8 rows collected in the scratch; the colour byte starts internal command 9. The next `$4B` waits until it is taken. **Pixel coming:** internal command 8 with colours from the scratch.
- **Order:** commands, questions, `$47` and a DMA to video start a flush and wait for it. `$46` waits only for work already started, as in the lab. `$4D-$4F` wait until pending fills are drawn, because fills use the permanent colours.
- **Settling:** while the bank is in, in modes 1-2 and window 0, a record written by command 5 sets its stock cell to 3; one written by command 10 clears a 2. Stock cell = record address less the view's place.
- **Mode write, watch on, view change:** mark all 768 cells after the clear, then flush at once.
- **Colour operations:** a small byte sequencer on `pm`'s write port, 1-4 moves each, saved bytes in the scratch. Held while `run` is high.
- **Doors, in `ts_doors`:** all "in" and "out" addresses but one lie in `$0500-$05FF` (V, `roms/video-doors.json`: 45 in, 48 out). So: one compare of the high byte and a 256 x 2 table in logic, written by `fpga/build/roms.mjs` from the JSON; plus `$263E` (only with no command bank shown) and `$0055`. Same-fetch rule as `$3D00` (F-76).
- **Overlay in `ts_mem`:** chunk 0 from page 3; chunk 1 from page 4, or page 5, 6 or 7 for modes 1-2, 3-4, 5-6 when the bank is shown. The screen bank wins over a command bank there; a command bank wins over the video ROM's second half. Only if `$C7` bit 3 was set at the hand-over.
- **Slow door:** in the video ROM the range `$09ED` does not apply; the screen banks' pause loop does. Its three addresses come from `bankTags` at build time.
- `bank_in` drives the front's register set. `FIT0` bit 1 is set.

**Parts list (E):** hook and state 60; walker and flush 90; cell reader 50; scratch writer and doubling 70; letter and pixel 90; colour operations 90; settle, view, link 60; doors 50; overlay and tags 40.

**SDRAM:** all drawing is engine work, in the engine's slots. The lab charges a whole stock screen 24,576 slots in mode 2 and 98,304 in mode 6 (V). Measure the real time and restate SC4.

**Tests** (`tests/fpga-scld2r4.mjs`; lab rules: `scld2-watch`, `scld2-tell`, `scld2-colours`, `video-rom`, `video-rom-fit`, `engine-time`)
- `watch`: random stock writes in all six modes, every scale and place, hold on and off, DMA writes. Video memory and records equal JS after each flush.
- `tell`: letters with and without OVER, broken off half way; pixels; every colour operation in random order.
- `doors`: every address in the JSON, with `$F4`, memory slot and command bank set; NEW; error through `$0055`.
- `basic`: the machine bench runs stock BASIC with the video ROM: `*mode 2`, the owner's test (`O` red, `/` green), `CLS`, `LIST` with scroll, `INPUT`, `PLOT`, `DRAW`, `CIRCLE`, a report, `*mode 0`; then `*mode 6`. Type the keys; compare picture and stock screen with JS.
- `mode0`: with `$45` = 0 the stock scenarios are unchanged.
- Plants: `PLANT_NOFLUSH`, `PLANT_HOLD36`, `PLANT_XORNEW`, `PLANT_SETTLE`, `PLANT_DOORLATE`, `PLANT_VTAG`.

**Commits:** (1) states, hook, reader, command 9, modes 1-2; (2) modes 3-6, view, scale; (3) letter and pixel coming; (4) colour operations and fills; (5) video ROM overlay, doors, tags; (6) `basic` scenarios; (7) build, table, demos, note.

**If it passes 900 cells alone (E):** do not cut features. Record it and go on; section 4 gives the room.

**Demos:** the BASIC ones, unchanged: `demos/video.tap`, `motion.tap`, `christmas.tap`, `showcase.tap`, from `TAPES/`. Each must look the same as in the lab at its captions. On the board the debug build loads them by `fpga-tape.mjs`.

**FPGA note:** the chip watches a RAM port inside the FPGA; nothing outside. The video ROM uses 40K of the SDRAM.

### 12.2 R5: extra windows and the covered map

**Built 2026-12-23 before R2 to R4, with comparers in place of the map (F-210): `fpga/rtl/scld2/scld2_cover.v`, `tests/fpga-scld2r5.mjs` (`map`, `engine`, `machine`).** The map, its builder and SC15 described below were not built. No `basic` scenario and no `demos/windows`: typed BASIC windows on the board need R4. **FPGA note:** in the chip, 192 flip-flops and twelve 8-bit comparers, no block RAM, nothing outside; the answer is one clock after the engine's cell address. Measured (V, one release build): about 530 cells more than EB's build against the limit of 250, block RAM unchanged (`figures/scld2-connected.md`). Not tried on a Pi 400 (it is FPGA work; the lab is unchanged).

**Limit 250 cells (E), no block RAM.** Expected 120-200.

**What the lab does:** the cells of open windows 2-7 are kept free of window 0 and the stock view (`cover`). The map is worked out again when bytes 0-3 of a window 2-7 are written, and cleared by a mode write. Everything else about windows is in the engine's program already (V: `any_cov`, `c_q`; the engine's bench covers it).

**RTL, `scld2_cover.v`:** a `$55` write of bytes 0-3 of windows 2-7 marks the map old. The next command, question or watch flush waits while it is rebuilt: clear 384 bytes, then for each window and row OR byte masks from left to right, cut at the mode's columns and rows. At most about 4,600 clocks, 0.16 ms (C). The map sits in the marks' block RAM: R4's port B is the marks, port A the engine's map read and the builder. Cell r x columns + c is bit c & 7 of byte r x columns / 8 + (c >> 3), so rows start on a byte (C). `any_cov` = some cell set. The tie-offs in `scld2_conn` go.

**Parts list (E):** window, row and column counters 25 flops; two cuts on one shared 8-bit subtractor; two mask makers; sequencer of about 8 states.

**Tests** (`tests/fpga-scld2r5.mjs`; lab rules: `windows.mjs`, `windows-picture.mjs`, `window-input.mjs`)
- `map`: 500 random window sets in modes 1-6 against the lab's drawing (window 0 filled, then compared), with overlaps, off-screen parts and closing.
- `machine`: all commands in window 0 and in windows 2-7 with others open, and the watch redrawing round them.
- `basic`: typed `*window #4,2,2,12,6`, `PRINT #4`, `*cls #4`, `*scroll #4,1`, `*pan #4,1`, `LIST` behind it.
- Plants: `PLANT_COVOLD`, `PLANT_COVEDGE` (one column too wide), `PLANT_COVMODE`.

**Commits:** (1) builder alone; (2) joined; (3) build, table, demo, note. Then the end review.

**Demo:** `demos/windows.bas` / `.tap`, new, built as the other BASIC demos are: three windows, each with its own colours and a clock, a list and a drawing, while the main screen scrolls behind. A caption says that the chip keeps them apart, not the program.

**FPGA note:** 384 bytes of a block RAM that is already there, and a small counter machine.

### 12.3 RE: the finished machine, and where the stock ROM ends up

1. One **release** build with `--rom card` (F-165). Record it in the table; its block RAM count is the one step 3 uses. These are the figures for "does it fit".
2. One stamp of the debug build. If it does not place, say so; it does not stop anything. Use `--lean-report` for board tests then.
3. **Decide the ROM's home, once, from step 1's block RAM count:**

| Blocks used with `--rom card` | Do |
|---|---|
| 33 or fewer | Build once with `--rom bram`. If they place with slack of 0.3 ns or more and no hold violation, make `bram` the default: the machine starts without a card again. If not, keep `card` |
| 34 or more | Keep `card` |

   33 + 12 = 45, which leaves one block for the planned storage door. **The estimate is 35, two too many**, so expect the ROM to stay on the card. Two blocks can be won back in R2 without losing a feature: shadow and live records in one block (a 512-clock copy), and touches in RAM16 (about 60 cells more, E). Do that only if cells are clearly spare: under 14,000 placed. Otherwise leave it and tell the owner.
4. Tell the owner in two lines which was chosen and why. Either choice can be rebuilt later with the switch.
5. Update `fpga/README.md`, `docs/FPGA_OVERVIEW.md`, `docs/ACCURACY.md` and the handoff note. Give the orchestrator the STATUS lines.
6. Leave for the owner: a card with `ROMS/CLASSIC` and `TAPES`, S1 held for the menu, one listening check, the USB keyboard.

## 13. Differences from the lab (add to the list SC1-SC9)

| No. | Difference | Part |
|---|---|---|
| SC6 | ends if the DMA commit is kept | R3 |
| SC7 | ends | R1 |
| SC10 | `$5C` and `$4D-$4F` wait while the engine really runs; the lab does them at once | R1, R4 |
| SC11 | touches are taken as each pixel is shown; the lab takes them at the frame's end from the picture as it is then | R2 |
| SC12 | `$61` waits up to 256 clocks (9 microseconds) while the records are copied at line 39 | R2 |
| SC13 | a mode change part way down a frame: touches above it count by the old mode | R2 |
| SC14 | after a mode write or view change the stock view is redrawn from stock memory as it is when each cell is drawn, not at that instant. The end picture is the same | R4 |
| SC15 | ends: R5 was built with comparers, there is no wait after a window moves (F-210) | R5 |
| SC16 | tapes start and stop by themselves; the lab has its own tape buttons | RS |
| D-F8-2 | ends: an EXROM is judged by its bytes, as in the lab | RS |

## 14. Decisions to add to `fpga/DECISIONS.md`

| No. | Decision |
|---|---|
| F-170 | Order and limits of R0-RE; limits are reported, not stops (owner) |
| F-171 | Stock ROM from `ROMS/CLASSIC` on the card (owner); boot ROM 8K in 4 blocks; sets without a ROM file take Classic's; `--rom card/bram`, decided in RE (owner) |
| F-172 | Tapes from `TAPES/` into SDRAM bank 1, 1 MB at most; start at the `$00FF` fetch (stock's EXROM) or by listening (others), stop when nobody listens |
| F-173 | Second non-CPU slot at clock 18, 1x only; order refresh, tape, sprites, display, engine |
| F-174 | Two record sets, cleared together; display on the second port |
| F-175 | Sprites: serial scan and compose, 5 block RAMs, one sprite number a pixel |
| F-176 | Bursts of up to 4 words by repeated READ, clock-10 slot only, mode register unchanged |
| F-177 | The watch draws through the engine's letter routine as internal command 9 |
| F-178 | Marks and covered map share one block RAM; the map is rebuilt when next needed |
| F-179 | Room list of section 4; speaker silent first (owner) |

## 15. Defaults where the owner could choose otherwise

The builder takes the default and does not wait.

| Question | Default |
|---|---|
| SCLD 2 modes above 1x | stay at 1x |
| More than 9 tapes | SPACE shows the next 9 |
| Tape files other than `.TAP` | not listed |
| Change tape while a program runs | not possible; the menu resets the machine |
| Debug build too big at the end | leave out report counters, not features |
| 8x speed | not in this plan |
| A larger board | the owner's call; bring RE's figures |

## 16. Not known

- Every cell figure marked E. The engine's estimates were too low three times (F-136); expect R4 to be the next.
- Whether about 13,870 cells place and meet timing. Nothing that large has been placed.
- The clk_sd slack after the second slot and the bursts.
- Real engine speed with display and sprites running (SC4), until `load` and `load56` print it.
- Start time from a real card, and how real cards behave with these files.
- Everything on a Pi 400 and on a real monitor beyond what C7 and C8 show.

## 17. Start here

1. Read `CLAUDE.md`, the Night run section of `docs/HANDOFF_FPGA_RUN.md`, this file, and `fpga/SCLD2_CONNECT_BRIEF.md` sections 3 and 8.
2. Do R0's four checks.
3. Then R1, RS, R2 (mid review), R3, R4, R5 (end review), RE. In each part follow its commit list from top to bottom.
4. After each part, tell the orchestrator: commit, tests run, cells and block RAM against the limit, slack, new differences.
