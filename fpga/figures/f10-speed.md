# F10: CPU speed (FPGA note)

## Tag sources the board does not have (not designed)

The JS machine tags more bytes for the slow door than the board's `ts_mem.v` does. These are listed here because the tag-range unit (`fpga-spd-tags`) checks that each one is named in this note:

- `VIDEO_RANGES` (core/slow-door.js): the video ROM's copy of the HOME ranges. The board has no video ROM (SCLD 2 draws the screen), so there is nothing to tag. Not designed.
- `bankTags` (core/slow-door.js): the screen banks' pause loop (the five bytes of LD BC,$9C40 / DEC BC / LD A,C / OR B / JR NZ). The board's command banks are not tagged: a screen bank's pause runs at the speed in effect. Not designed.
- A custom HOME image with an `IN A,($2F)` inside a tag range is not covered (no stock image has one; see the unit's scan). Not run.

## Known stops

- `f9-door:tapec` at 2x ends at known stop K1 (a BIT n,(HL) after a carried WZ difference; row 9,394,456). The same scenario at 1x and 4x runs to the end, so the Classic+* tape door's name copy is covered at 4x only.


## What is in the FPGA (F10, built at the board's top TOP = 2, which is 4x; TOP = 1 (2x) is the fallback)

Written in part 8 (2026-12-21), updated after the 4x merge (F-164). **Board top: 4x.** The speed code a request gives is clamped to the top: an 8x request gives code 2 (4x), and `$09` reads 2. The board checks of part 8 were run at 2x on the earlier `TOP = 1` build; **the 4x build has not run on the board.**

**4x equals the JS machine in the simulation, and the merged build passes timing.** The benches (TOP = 2) match the JS machine row by row at 4x: Classic's boot for 300 frames (`fpga-f10-classic4x`) and `androids` for 150 frames (`fpga-f10-programs4x`). F-162's try (doors only) failed the every-stamp rule (median +1.500 ns, stamp A1B2C3D4 with 3 violations of -0.514 ns; `fpga/stuck/F10-2.md`). Fable's fix (`fpga/stuck/F10-4x.md`: a copy of `rd_q` and a multiplexer for each reader of the late byte, the fast go joined at the last level) is merged, with the idle-free job selects (the small remedy for the `jc_0` to `row_l_1` path, no behaviour change). **Three stamps at TOP = 2 on the merged tree** (`out/fpga/build/f10stamp/top2m/`, own / A1B2C3D4 / 11112222; own is commit-built from a clean tree): worst setup +1.563 / +1.472 / +0.675 ns, median +1.472 (limit 0.3), 0 setup and 0 hold violations in every stamp; cells 12,250 / 11,959 / 11,947, median **11,959** against the owner's line of 12,150 (F-164; F-160's 11,970 is replaced); registers 6,062; slices 8,038 / 7,946 / 7,902 of 10,368 (78% / 77% / 76%, limit 80%); 30 of 46 BSRAM; clk_mach Fmax 34.755 MHz (own). Smallest setup path now `eng/pw_0` to `eng/ras_n` (+0.675 in stamp 11112222), inside the SDRAM engine's clock, not a crossing. **Not run on the board; not tried on a Pi 400 as an F10 feature.**

- **`ts_speed`** and its strobes: the speed in effect, the T-state's length L = 8 >> e in machine clocks, the tick-based CPU enable, the 1x entry of the slow door, the `$08` write at R2, tape forcing.
- **The tag comparators** (`ts_mem.v`): HOME, EXROM and the command banks' ranges of the slow door (what is not tagged is listed above).
- **Tick contention and the tick frame interrupt count**; the T80 patch 0003 (`Cyc1`, the cycle kind in T1).
- **The CPU read path:** at TOP = 2 (the board) the 4x fast go and the copies of `rd_q` (F10-4x.md); at TOP = 1 (the 2x fallback) the 2x read (a read starts in T1 and `ram_r` loads on arrival). The 4x fast go and `fast_q` (the CPU's reads one SDRAM period late, F-92) are folded away at TOP = 1 (F-160); the benches and the board build have them at TOP = 2. **The DMA's speed mode:** **the DMA's speed mode** (`ts_dma_mv.v`, `ts_sdram_port.v`: movers issue jobs on any tick, two reads in flight, the refresh deferred for short pieces).
- **The ceiling register** (`ts_romctl`: never reset by the machine's reset; 0 at power-on and at the menu) and **`SPEED.TXT`**: the first character of the file 1, 2, 4 or 8 in a set's folder sets the ceiling (the boot program writes `OUT ($C5),$B0+s`); anything else or no file leaves 1x. The boot ROM image is 5,706 bytes of 6,144. **Bench images only**: the owner's card is never written, so `SPEED.TXT` on a real card was not tried.
- **The report's `SPD C c S s E e T t N nnnn` line**: ceiling, setting, speed in effect, tape forcing, a 16-bit count of the slow door's 1x entries.
- **Developer frame `57 AB 8C s`** (`tools/fpga-keys.mjs --speed s`, `tools/fpga-screen.mjs --speed s`: s is 1, 2, 4 or 8).
- **Outside parts:** none new (the MS5351 at 28.224 MHz as F-37). **Block RAM:** none added (30 of 46). **SDRAM slots at speed:** the CPU's and the movers' reads use the refresh-safe slots (refresh gap at most 903 in the benches, under F-46's 1,757; late count 0).
- **Cells and slack (V):** the F10 row of `fpga/figures/budget-by-module.md` (F-66): median 11,753 cells (three stamps), median worst setup +1.454 ns, no setup or hold violation.

## Known differences and what was not designed or measured

- **8x:** designed on paper twice (`fpga/F10_8X_PLAN.md`, `fpga/F10_CACHED8X_PLAN.md`, F-103 to F-115), on top of the 4x read path; not built. With the board at 2x it needs 4x on the board first and the replan of F-118 (5) and F-160 (4). The owner wants 8x kept on the table. Not measured.
- **4x on the board:** the simulation equals JS and the three stamps pass (above). **The board checks 4, 6 and 7 (written for 4x) must be run at 4x before 4x counts as board-checked**; the checks passed so far were at 1x and 2x. A 4x board is about 12,000 cells, so the earlier M3 note (about 12,060 against 11,970) is now read against the 12,150 line.
- **Tape forcing at a contended entry (end review I2):** scenarios `f10-tape-lo0` to `f10-tape-lo3` run `f10-tape`'s loop at `$6000` and start the tape at a boundary after an `INC L` (the next T1 is a contention point) at video phase 0 in the contention window; they match the JS at 2x and 4x, and `PLANT_SPD_ATE` (the `at_e` line before the mid review's fix) is found at 2x on all four. **Gap: at 4x the plant is not found** (the scenarios match with and without it at 4x; not investigated, the board's top is 2x).
- **Recorded gaps (end review):** `PLANT_SPD_TAGPAT` may test nothing (M2: no scenario has a tag and a door patch together with the gate on; a scan by name in `fpga-spd-tags` is not built); a 4x board's cell line (M3, above); a read request arriving while a CPU write is pending in `ts_sdram_port.v` is not counted (N2; safe at 2x by the schedule); an empty `SPEED.TXT` is not covered.
- **Which board checks to run at 4x:** the brief's checks 4, 6 and 7 were written for 4x; part 8 ran them at 1x and 2x. The 4x board runs them again at 4x (not done yet).
- **The video ROM's tags with SCLD 2** and **sound at speed judged by ear:** not designed, not measured (the board checks read counts, not sound).
- **`SPEED.TXT` on a real card:** bench images only.
- **`f9-door:tapec` at 2x** stays out of the benches: it ends at known stop K1 (above); the same scenario at 4x runs to the end.
- **The LeapNext images over serial (board check 10's first half)** were not run in part 8; Leap V2 from the card ran at 2x.
- **1x timing lines (end review I1, settled 2026-12-21):** the board's `@frames` loop line read one frame MORE than JS at 1x (102 against 101) and the DMA line one less (31 against 32); at 2x both equal JS (51, 17) and Classic's `PEEK` line is equal at both (100, 50). Board runs, same line typed with `--hold` 60 / 120 / 240 ms: the loop reads 101 / 101 / 102 at ceiling 1x and the same at ceiling 2x with `*speed 1`, so the loop line follows how long ENTER is held (an input effect, C; JS holds ENTER 6 frames and gives 101 for holds of 2 to 20 frames). The DMA line reads 31 at every hold and at ceiling 1x too (`SPD C0`), against JS 32 for holds of 2 to 20 frames. The bench replays (units `fpga-spd-1x-under-2x`: `f9-door:loop1x`, 150 frames, and `f9-door:dma1x`, 100 frames, each `*SPEED 1` under a ceiling of 2x) are **equal to JS row by row**, so the HDL equals JS for those inputs; what differs on the board is the typed input (the key stream's timing, immediate-mode lines), not found to be a fault. JS figures are reproducible with `tools/f10-boardfig.mjs`; board logs `out/f10-board/i1.log`. The DMA line's board figure is not explained further; it stays recorded as open input-side difference (C).
- **Which LeapNext needs F10 meets:** speed (1x to 2x on this board, `$08`/`$09`); LeapNext still needs SCLD 2 to boot.

## Three forms

Browser: built (`core/bus.js`, `hwregs.js`, `slow-door.js`; 1x to 8x). Pi 400: the lab runs there (card release 1) with its speeds; **not tried on a Pi 400** for the speed feature beyond that. FPGA: this step, 1x and 2x on the board; 4x only in the simulation.

## Board checks (2026-12-21, the TOP = 1 build, RAM load, logs in `out/f10-board/`)

**Check 6 is not fully met at 1x:** its criterion is the JS figure, and at 1x the loop line follows the key hold and the DMA line is one frame off (above). At 2x every figure equals JS. Check 7's screens were compared once at 2x (`fpga-screen.mjs --compare-js classic-f10 --speed 2`, bank 0 filled by the line's first `*dma`): display files, `$FF` and border equal, figure 17, `LATE 0000` (`out/f10-board/check7-m1.log`); the movers' own late/bad counters are not on the report line.

1 Classic: CLOCK OK, ROM CLASSIC, `SPD C0 S0 E0 T0 N 0000`, CRC DF0E1EB8. 2 `--speed 2`, `PRINT 2+2`: 4, `SPD C1 S1 E1`. 3 `--speed 4` and `--speed 8`: `SPD C1 S1 E1` (clamped to 2x). 4 Classic loop line: `LOOP -156` at 1x (the low byte of FRAMES, 100 mod 256) and 50 at 2x, equal to JS. 5 Classic+*: `GW 1`; `$09` = 1, `$08` = 1 at 2x, 0 after `OUT 47,0`; `*speed 1` reads 0, `*speed 2` reads 1. 6 `@frames` loop: 51 at 2x (JS 51); at 1x 101 or 102 following the key hold (JS 101). 7 DMA line: 17 at 2x (JS 17, screens equal), 31 at 1x (JS 32), `LATE 0000`. 8 `demos/memory.tap` at 2x: loaded and ran, `SPD T1` while playing. 9 Leap V2 from the card at 2x: ran, `SPD C1 S1 E1`. 11 Classic+* from the card, 4 minutes at 2x, five reads: LOST, SLIP, LATE 0; CRC unchanged. 10 (end state): menu, key 0: Classic, `SPD C0`, CRC DF0E1EB8; left loaded.
