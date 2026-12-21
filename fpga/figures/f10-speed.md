# F10: CPU speed (FPGA note)

## Tag sources the board does not have (not designed)

The JS machine tags more bytes for the slow door than the board's `ts_mem.v` does. These are listed here because the tag-range unit (`fpga-spd-tags`) checks that each one is named in this note:

- `VIDEO_RANGES` (core/slow-door.js): the video ROM's copy of the HOME ranges. The board has no video ROM (SCLD 2 draws the screen), so there is nothing to tag. Not designed.
- `bankTags` (core/slow-door.js): the screen banks' pause loop (the five bytes of LD BC,$9C40 / DEC BC / LD A,C / OR B / JR NZ). The board's command banks are not tagged: a screen bank's pause runs at the speed in effect. Not designed.
- A custom HOME image with an `IN A,($2F)` inside a tag range is not covered (no stock image has one; see the unit's scan). Not run.

## Known stops

- `f9-door:tapec` at 2x ends at known stop K1 (a BIT n,(HL) after a carried WZ difference; row 9,394,456). The same scenario at 1x and 4x runs to the end, so the Classic+* tape door's name copy is covered at 4x only.


## What is in the FPGA (F10, built at the board's top TOP = 1, which is 2x)

Written in part 8 (2026-12-21). **Board top: 2x.** The speed code a request gives is clamped to the top: 4x or 8x gives code 1 (2x), and `$09` reads 1.

**4x equals the JS machine in the simulation, but is not timing-clean on the board.** The benches (TOP = 2) match the JS machine row by row at 4x: Classic's boot for 300 frames (`fpga-f10-classic4x`) and `androids` for 150 frames (`fpga-f10-programs4x`). The three-stamp Gowin build at TOP = 2 failed its timing (F-162, figures in `fpga/stuck/F10-2.md`: the median worst setup was negative and two of three stamps had violations), so the board builds at TOP = 1. Whether to spend more on a 4x fix is the owner's open question; the simulation and the benches keep TOP = 2.

- **`ts_speed`** and its strobes: the speed in effect, the T-state's length L = 8 >> e in machine clocks, the tick-based CPU enable, the 1x entry of the slow door, the `$08` write at R2, tape forcing.
- **The tag comparators** (`ts_mem.v`): HOME, EXROM and the command banks' ranges of the slow door (what is not tagged is listed above).
- **Tick contention and the tick frame interrupt count**; the T80 patch 0003 (`Cyc1`, the cycle kind in T1).
- **The SDRAM fast path** (the CPU's reads one SDRAM period late, F-92) and **the DMA's speed mode** (`ts_dma_mv.v`, `ts_sdram_port.v`: movers issue jobs on any tick, two reads in flight, the refresh deferred for short pieces).
- **The ceiling register** (`ts_romctl`: never reset by the machine's reset; 0 at power-on and at the menu) and **`SPEED.TXT`**: the first character of the file 1, 2, 4 or 8 in a set's folder sets the ceiling (the boot program writes `OUT ($C5),$B0+s`); anything else or no file leaves 1x. The boot ROM image is 5,706 bytes of 6,144. **Bench images only**: the owner's card is never written, so `SPEED.TXT` on a real card was not tried.
- **The report's `SPD C c S s E e T t N nnnn` line**: ceiling, setting, speed in effect, tape forcing, a 16-bit count of the slow door's 1x entries.
- **Developer frame `57 AB 8C s`** (`tools/fpga-keys.mjs --speed s`, `tools/fpga-screen.mjs --speed s`: s is 1, 2, 4 or 8).
- **Outside parts:** none new (the MS5351 at 28.224 MHz as F-37). **Block RAM:** none added (30 of 46). **SDRAM slots at speed:** the CPU's and the movers' reads use the refresh-safe slots (refresh gap at most 903 in the benches, under F-46's 1,757; late count 0).
- **Cells and slack (V):** the F10 row of `fpga/figures/budget-by-module.md` (F-66): median 11,753 cells (three stamps), median worst setup +1.454 ns, no setup or hold violation.

## Known differences and what was not designed or measured

- **8x on this board:** not designed (F-94, F-36). What it would need is not worked out (the 4x timing problem below would come first). Not measured.
- **4x on the board:** the simulation equals JS; the board build does not meet timing (above). Not run on the board.
- **The video ROM's tags with SCLD 2** and **sound at speed judged by ear:** not designed, not measured (the board checks read counts, not sound).
- **`SPEED.TXT` on a real card:** bench images only.
- **`f9-door:tapec` at 2x** stays out of the benches: it ends at known stop K1 (above); the same scenario at 4x runs to the end.
- **The LeapNext images over serial (board check 10's first half)** were not run in part 8; Leap V2 from the card ran at 2x.
- **At 1x the board's `@frames` timing line reads one frame less than the JS machine** (102 against 101, and the DMA line 31 against 32) in three runs, while Classic's `PEEK` timing line is equal at 1x (100) and 2x (50) and the `@frames` and DMA lines are equal at 2x (51, 17). The fit has no start-offset option to separate a start phase from a fault; it is listed for the end review.
- **Which LeapNext needs F10 meets:** speed (1x to 2x on this board, `$08`/`$09`); LeapNext still needs SCLD 2 to boot.

## Three forms

Browser: built (`core/bus.js`, `hwregs.js`, `slow-door.js`; 1x to 8x). Pi 400: the lab runs there (card release 1) with its speeds; **not tried on a Pi 400** for the speed feature beyond that. FPGA: this step, 1x and 2x on the board; 4x only in the simulation.

## Board checks (2026-12-21, the TOP = 1 build, RAM load, logs in `out/f10-board/`)

1 Classic: CLOCK OK, ROM CLASSIC, `SPD C0 S0 E0 T0 N 0000`, CRC DF0E1EB8. 2 `--speed 2`, `PRINT 2+2`: 4, `SPD C1 S1 E1`. 3 `--speed 4` and `--speed 8`: `SPD C1 S1 E1` (clamped to 2x). 4 Classic loop line: 100 at 1x and 50 at 2x, equal to JS. 5 Classic+*: `GW 1`; `$09` = 1, `$08` = 1 at 2x, 0 after `OUT 47,0`; `*speed 1` reads 0, `*speed 2` reads 1. 6 `@frames` loop: 51 at 2x (JS 51), 102 at 1x (JS 101). 7 DMA line: 17 at 2x (JS 17), 31 at 1x (JS 32), `LATE 0000`. 8 `demos/memory.tap` at 2x: loaded and ran, `SPD T1` while playing. 9 Leap V2 from the card at 2x: ran, `SPD C1 S1 E1`. 11 Classic+* from the card, 4 minutes at 2x, five reads: LOST, SLIP, LATE 0; CRC unchanged. 10 (end state): menu, key 0: Classic, `SPD C0`, CRC DF0E1EB8; left loaded.
