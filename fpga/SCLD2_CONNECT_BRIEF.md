# SCLD 2 connected, first stage: the engine joined to the machine, one SCLD 2 picture on the monitor, the fit build (for the Sonnet builder)

Designer: fresh Opus, 2026-12-20. Decisions F-140 to F-149 (`fpga/DECISIONS.md`; the connected stage's block is F-140 to
F-159, runbook 7). Stage name in stuck pages and figures: **C** (`fpga/stuck/C-<n>.md`).
Read first: this brief; `fpga/ENGINE2_M4_BRIEF.md` 4 (the frozen port list of `scld2_e2_top` / `scld2_engine`);
`fpga/SCLD2_FIT.md` (sections 1-6: LeapNext's needs, rows A-K, block RAM, SDRAM bandwidth); `fpga/NEXTNANO_METHODS.md`
(display Next-style); `fpga/F9_BRIEF.md` 2.3 (the DMA, its hold and its SDRAM word jobs); `fpga/F10_BRIEF.md` 2.4 (SDRAM at
speed) and its files list; `docs/SCLD2_REGISTERS.md` (`$40-$4A`, `$65-$67`, "General rules"); `core/scld2.js` (read only:
`paintLine` 471-503, the palette 455-465 and 1086, `setMode` 1015-1030, `MODES` 123); `core/bus.js` `stall` (74-80).

**Why (owner, 2026-12-20: "at what point will we know if everything is going to fit?"):** this stage is the **first
measurement that can say fit or no-fit**: one Gowin build of the whole machine with SCLD 2's engine, front, pace, display,
palette and record RAM in it, giving cells, block RAM, slices and slack together. It is kept as small as that.

## 0. Rules for this stage
- **When it may start (runbook 7):**
  - **Early parts (C1-C3):** only after M4 has committed the frozen port list (M4 part M4-1; the orchestrator gives the
    hash) and only while one of the two builders (F10, M4) is idle (in end review). New files only, in their own worktree:
    `git worktree add ../2068-Hardware-IDE-c -b c-wt origin/main` (local, never pushed); copy `out/tests/passed.json`,
    `out/tests/times.json`, `out/stock-cache/` into its `out/` first; `--jobs 3`. Push at part boundaries with
    `git fetch origin && git rebase origin/main`, then `git push origin HEAD:main`. Additions-only conflicts in
    `tests/run.mjs`, `fpga/DECISIONS.md`, `fpga/figures/budget-by-module.md`: keep both; anything else: abort, report.
  - **Merge parts (C4 onward) and the fit build:** only after **F10 and M4 are both closed and on `main`** and the M4 worktree
    is removed (the fixed merge point). They run in the main checkout. The fit build's figure includes F10. **The stage's
    first whole-machine Gowin build is the fit build** (runbook 7). Module-alone synthesis of the new files (as
    `engine_build.mjs` does for the engine) is allowed in the early parts under the heavy lock: it is not a machine build.
  - If M4's cleanup (M4-7) did not run, it is part C0 here, first, with M4-7's exact list.
- **Edits:** early parts: new files only (`fpga/rtl/scld2/scld2_disp.v`, `scld2_regs.v`, `scld2_rec.v`, `scld2_conn.v`,
  `fpga/sim/scld2c/*`, `tests/fpga-scld2c.mjs`, `fpga/figures/src/w_scld2c.v`, `fpga/figures/src/scripts/scld2c_build.mjs`,
  `fpga/figures/scld2-connected.md`, `demos/scld2-connect.asm`/`.tap`), plus added lines in the three shared files. Merge parts
  may also edit the files listed in section 9. Never `core/`, `site/`, `~/Projects/LeapNext`, `~/2068-Leap`; never run anything
  from `~/fpga-src`.
- **The simulator is not changed** (owner: notes only). Where the connected hardware is slower or differs, it is a numbered
  difference (section 8), never a `core/` change.
- **Every Gowin build:** `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock <cmd>`. One Gowin build
  at a time in the whole project; never during F10's or M4's builds (the lock does this).
- **Board: RAM loads only.** Every board session under
  `flock -w 1800 /home/charlie.day/Projects/2068-Hardware-IDE/out/.board.lock <cmd>`; load with
  `openFPGALoader -b tangnano20k <file>.fs` only. Never flash (`-f`), never the BL616 console or its clock commands, never
  write an SD card. SCLD 2 needs no ROM image of LeapNext or Classic+\* in the bitstream (F-57 stands).
- Commit `git commit -m ... -- <your paths>`; never `git commit -a`; no force-push. Impacted tests only, once:
  `node tests/run.mjs --all --jobs 4` (`--jobs 3` while another builder runs). Two strikes. **Stock `programs` and
  `rom-compare` must still match** (runbook stop): SCLD 2 is off at reset (mode 0) and changes no stock timing.

## 1. What the stage builds, and what it does not (F-140)
**Builds (the minimum for one connected SCLD 2 picture drawn by a program):**
1. **The register path:** `$40-$7F` through the gateway's register pair (`$27` select, `$2F` data), as JS's chip registers
   `[0x40, 0x7F]` with part bit 1 (`VIDEO_PART_BIT`); `$04` (parts) bit 1 reads 1. The front's registers go to
   `scld2_engine`; `$40` (version 2), `$42`/`$43` (palette), `$44` (6), `$48` (video bank at `$E0`), `$49` (64), `$65`
   (frames), `$66`/`$67` (line) go to the new `scld2_regs`; every other register reads 0 and ignores writes (as
   "General rules").
2. **The CPU wait:** the front's `cpu_wait` holds the processor as JS's `bus.stall` does (the access completes when the
   engine is free; a frame interrupt is lengthened by the part of the wait after the frame's end).
3. **Video memory, 512K, in SDRAM** (bank 1, byte addresses `$100000-$17FFFF`, the fit study's upper part of the tape's bank;
   the tape keeps `$000000-$0FFFFF`). The engine's memory port (F-68) and the display reach it through the SDRAM port's
   non-CPU slot; the CPU reaches it through the memory part's slots `$E0-$E5` (bank `$48` + 0..5), as the demos do.
4. **The display, modes 1-4** (all 192-line modes: 256 or 512 across, 16 or 256 colours): addresses from the stock video
   counters (NextNano's method), one line fetched ahead into a line store, pixels unpacked into the doubler, which now carries
   8 bits plus a "stock" bit; the palette (256 x 24, `$42`/`$43`, reset values as JS `defaultColour`) on the doubler's output
   side. Mode 0 is the stock picture exactly as now (the stock colours, not the palette, as JS).
5. **Record RAM, picture 0** (3,072 x 18 bits, the engine's port only) with the clear on a mode write.
6. **Speed rule:** while the mode is not 0 the machine runs at 1x (as tape forces 1x in F10).
7. **The fit build** (three stamps), the board checks (section 7), a demo, the FPGA note.

**Deliberately NOT in this stage** (each costs cells, block RAM or both later; the fit build reports their estimates, I):
- Modes 5 and 6 on the monitor (384 lines; mode 6 needs 256 words a line, more than the slot rule gives: F12). The engine still
  draws them into memory; the monitor shows the border colour in their picture area.
- Picture 1, `$46` (shown) beyond reading 0, `$47`'s second picture (the engine's `drawn` is tied 0 at the record RAM: commands
  draw on picture 0), the line-39 latch.
- The covered map and part K (windows 2-7 covering cells): `any_cov` tied 0, `c_q` 0. `$53` windows still work (the front's).
- The stock link `$45` (watch, second ROM, hold), the stock view and its redraw, `$5A`.
- FLASH from records in the display, the view offset `$68-$6B`, sprites `$60-$64`/`$83`/`$84`, record access `$5B`/`$5C`,
  colour operations `$4C-$4F`, the register set `$4A` beyond the front's bit.
- A burst SDRAM controller or a second SDRAM clock (F12). LeapNext itself (needs the register set, slot registers and
  more: SCLD2_FIT 1). Any speed above 1x with SCLD 2 on.

## 2. Spec facts used (V: `core/scld2.js` and `docs/SCLD2_REGISTERS.md`; marks as `docs/ACCURACY.md`)
- `MODES`: 1 = 256x192x16 (128 bytes a line), 2 = 256x192x256 (256), 3 = 512x192x16 (256), 4 = 512x192x256 (512).
  Lines are `lineBytes` apart from address 0 of the picture (picture 0 at video byte 0). 16 colours: the high half-byte is the
  left pixel. A 256-wide pixel is two monitor columns; a 512-wide pixel one (`paintLine`). Invented hardware: marked
  "documented (ours)" in `ACCURACY.md` terms.
- Palette: `$42` sets the entry and the part to red; `$43` writes or reads red, green, blue in turn, then the next entry. Reset:
  entries 0-15 the stock colours, n from 16 as RRRGGGBB scaled `round(v * 255 / 7)` (red, green) and `b * 85` (blue).
- A mode write (`setMode`): stops the engine, resets windows, clears both pictures' records, sets shown and drawn to 0, offsets
  0 (the parts of it this stage has: the front's sweep, the record clear).
- `$65`: frames since reset 0-255, counted by the chip's tick (also with interrupts off). `$66`/`$67`: the line of 262; reading
  `$66` holds `$67`.
- `bus.stall(until)`: the processor waits until tick `until`; the frame interrupt request is lengthened by the part of the
  wait after the frame's end.

## 3. The design (F-141 to F-145)
### 3.1 Registers and the wait (F-144)
- `ts_gw`: with the video part on (a parameter `HAS_SCLD2`, 1 in this build), a `$2F` access with `sel` in `$40-$7F` becomes
  `cpu_req` (`cpu_reg = sel[5:0]`, `cpu_we`, `cpu_wdata`) to `scld2_conn`; its `cpu_rdata` answers through `gw_q`. `$2F`'s
  index stepping (data registers step their own index, as JS) is inside the SCLD 2 side; the pair's `sel` does not step.
  `$04` bit 1 = 1.
- `scld2_regs`: `$40`, `$42`/`$43` (entry 8 bits, part 2 bits; the RGB write goes to the palette RAM's write port), `$44`,
  `$48` (6 bits, 0-58, a larger write ignored, reset 0), `$49`, `$65` (8-bit count at the frame's start), `$66`/`$67` (from
  `ts_video`'s line counter, `$67` held on reading `$66`). `cpu_hit` from the engine decides who answers.
- **The wait:** `cpu_wait` (from the front) holds the processor in the I/O cycle through the same path F9's DMA hold uses to
  stop the T-state schedule (an OR input `x_hold`, read F9's `dma_h`/`ts_irq` count), so the frame interrupt is lengthened the
  same way. Resolution: whole T-states (JS: ticks, 8 a T-state): up to one T-state later than JS, difference **SC1**.
- **The speed rule:** `mode != 0` forces 1x through the same input that tape uses in F10 (`ts_speed`). Difference **SC2**
  (JS runs SCLD 2 at every speed).

### 3.2 SDRAM: video memory and its users (F-142)
- **Where:** bank 1, byte `$100000 + v` for video byte `v` (19 bits). Engine word `m_addr[16:0]` = `v[18:2]`.
- **Who uses the non-CPU slot** (one per T-state, F-46), in this order: **refresh, tape, display, engine**. Tape is rare and
  short; the display needs at most 128 words a line in mode 4 of about 213 slots a line left after refresh (224 a line); the
  engine takes what is left (about 85 a line in mode 4, about 180 in mode 1). The DMA (F9) uses the CPU's positions (phases 0
  and 6 while it holds the CPU), not this slot: no change.
- **Word jobs:** the engine and the display use F9's 32-bit word kinds (read; write with a 4-bit byte mask). The engine's port
  (one request at a time, writes posted, one read outstanding) maps 1:1 onto one job.
- **CPU access through `$E0-$E5`:** `ts_mapper` maps slot values `$E0+k` (k 0-5) to video bank `$48 + k`, i.e. SDRAM bank 1 byte
  `$100000 + ($48 + k) * $2000 + a[12:0]`, through the CPU's own job (as bank 3 now). A slot value `$E6-$FE` stays "no memory".
- **Coherence:** the CPU sees video memory as the engine has written it so far; JS's memory is final at the command write.
  Programs that wait for `busy` (all our demos, LeapNext) see the same bytes. Difference **SC3** (reading video memory while
  the engine is busy).
- **Engine speed connected:** at 1x the engine gets at most one word a T-state (8 clocks), less in mode 4: it is slower than
  the pace (F-70 is the simulator's time; busy is max(pace, work)). Difference **SC4**, reported per kind with the bench's
  figures; F12's burst controller is the remedy, not this stage.

### 3.3 The display (F-143)
- `scld2_disp` (machine clock): from `ts_video`'s line and column counters it computes, for picture line y = line − first
  picture line (0-191), the word address `(y * lineBytes) >> 2` and fetches the line's words for the **next** line into a line
  store of 2 x 128 words x 32 bits (**one block RAM**, 512 x 32 dual-port; the fetch fills one half while the other is read).
- **The pixel stream:** for each monitor column of the 640-column window (`pix_col` 64-703, `pix_line` 16-255 as the doubler
  uses), inside the 192-line picture: the pixel index (8 bits; 16 colours give 0-15) and `stock = 0`; outside the picture or in
  mode 0: `ts_video`'s 4-bit colour with `stock = 1`. 256-wide modes repeat each pixel for 2 columns.
- **A late line** (the line store not full when its first pixel is due) is counted (`late_lines`, a report counter) and shows the
  old line's pixels; the bench asserts 0 late lines at 1x with the CPU and the engine at their heaviest.
- **The doubler** (`ts_doubler`): the line buffer from 2048 x 4 to 2048 x 9 (`{stock, index[7:0]}`); still one block RAM (2K x
  9 is one 18-Kbit block). On the output side: `stock ? the present fixed 16-colour table : palette[index]`.
- **The palette:** 256 x 24 in one block RAM (512 x 36 shape, half used), write port in clk_mach from `scld2_regs`, read port
  in clk_pix for the doubler. `$43` reads come from a clk_mach read: the RAM's machine-side port is read-write (one access a
  clock is enough: the CPU touches it at most once a T-state). Reset values: a 256-clock loader at machine reset writes JS's
  `defaultColour(n)` (16 entries from a table, the rest from n's bits with an 8-entry scale table); `$42`/`$43` writes wait
  during those 256 clocks (9 microseconds, before any program can run).

### 3.4 Record RAM (F-145)
- `scld2_rec`: 3,072 x 18 (three 1K x 18 block RAMs), the engine's `r_*` port only (`r_addr[11:0]` used; bit 12, the picture,
  ignored: picture 0). On `mode_wr`: a clear by a counter, 3,072 clocks (109 microseconds) with `r_hold` high (the front holds
  commands and `$55`). JS clears at once: difference **SC5** (a command just after a mode write waits up to 435 T-states).

### 3.5 The join (`scld2_conn.v`)
`scld2_engine` (M4's), `scld2_regs`, `scld2_rec`, `scld2_disp`, the engine's SDRAM client (the F-68 port to a word job and
back: request, `m_ack` when the job is taken, `m_rvalid` with the word); covered map tied off. Its ports go to `ts_top`
(registers via `ts_gw`, SDRAM via `ts_board_mem`/`ts_sdram_port`, pixels into `ts_doubler`, counters from `ts_video` through
`ts_machine`).

## 4. Parts list and limits (F-146, by F-79)
Cells: Gowin synthesis own cells (LUT + ALU + 6 x RAM16), per-module rows. Estimates I. The engine and front are M4's measured
figures (V) when M4 ends; until then M4's estimates.

| Module | Adders (width) | Registers (flops) | RAMs | States | Estimate (I) | **Limit** |
|---|---|---|---|---|---|---|
| `scld2_engine` (M4: core, pace, front) | as M4 | as M4 | 3 block RAM (program) | as M4 | M4's V (I: 2,180-2,480) | **M4's measured + 50** |
| `scld2_regs` (`$40`-`$49`, `$65-$67`, palette index/part, reset loader) | entry + 1 (8), frame + 1 (8), loader + 1 (8) | entry 8, part 2, bank 6, frame 8, held line 8, loader 9: **41** | none | loader: 2 | 50-90 | **110** |
| `scld2_disp` (address, fetch sequencer, line store control, unpack, mode decode) | address + 1 (17), column count (9) | address 17, word count 7, half 1, unpack word 32, pixel 8, late 8: **73** | line store 512 x 32: **1 block RAM** | fetch: 3 | 150-300 | **340** |
| palette RAM and doubler changes (`ts_doubler`) | none | stock bit pipeline 2 | palette **1 block RAM**; line buffer stays 1 (2K x 9) | none | 15-40 | **60** |
| `scld2_rec` (wrapper, clear counter) | count + 1 (12) | count 12, busy 1: **13** | **3 block RAM** | none | 20-40 | **50** |
| SDRAM: engine and display clients, slot order (`ts_sdram_port`, `ts_board_mem`) | none | engine job 17 + 32 + 4, display job 17, flags 4: **74** | none | none new | 80-160 | **190** |
| `ts_gw` hook, `$04` bit, `ts_mapper` window, wait (`x_hold`), 1x rule, `ts_top` wiring | bank add (6) | sel latch 1, wait 2: **3** | none | none | 60-130 | **150** |
| **Skeleton total** (all rows but the engine, every register driven, the fetch order stubbed) | | about **204** | 5 block RAM | | 375-760 | **850** |
| **Stage total** (skeleton + engine) | | | **8 block RAM** | | 2,555-3,240 | **the decision rule (section 6)** |

**The rule (F-79):** the skeleton's modules are synthesised alone first (part C3, `scld2c_build.mjs`, three stamps, medians),
nothing pruned (registers within about 15% of the list). A module over its limit or the skeleton over 850: stuck page
`fpga/stuck/C-<n>.md`; a fresh Opus decides once. Gowin noise about ±25 a module, ±90 a total.

## 5. The expected figure (I) and its marks
| Figure | Value | Mark |
|---|---|---|
| F10's machine (F9's 11,270 median, V, plus F10's 280-570, I) | 11,550-11,840 | V + I; F10's end figure replaces it with V |
| The engine with front (M4) | 2,180-2,480 | I until M4's V |
| The rest of the stage (section 4 skeleton) | 375-760 | I |
| **The connected machine, cells** | **14,100-15,100** | I (V only from the fit build) |
| Block RAM | 30 (F9, V; F10 adds 0) + 3 program + 1 palette + 1 line store + 3 records = **38 of 46** | I |
| Slices | 85-94% (cells x 0.61-0.67 slices a cell: NextNano's ratio and F9's, V, applied to I) | I |
| Slack at 28.224 MHz | U (the engine alone has 47.7 MHz, V; inside the machine never measured) | U |
For comparison (V): NextNano 14,363 cells, 36 block RAM, 85% slices; M0's island 14,544 placed. **By these estimates the stage
lands at NextNano's size and is very likely over the 12,500 ceiling and the 80% slices line.** That is what the build exists to
find out; the estimate is not a result (F-66).

## 6. The decision rule for the fit build (F-148)
The fit build is part C6: the whole machine, three stamps (the commit's own `TS_GIT` and `A1B2C3D4`, `11112222`, as F-92),
medians, read from the full build's reports (not synthesis alone), recorded in `budget-by-module.md` (F-66) with per-module
rows.
- **FIT** when every line holds on the medians: cells ≤ **12,500**; block RAM ≤ **30** unless the owner has raised it before
  the build (owner question 1; the designer's proposal is 40); slices ≤ **80%**; worst setup slack ≥ **0.3 ns** at the existing
  constraints (clk_mach 28.224, clk_sd 112.896, clk_pix), with 0 setup and 0 hold violations in each stamp; `late_lines` 0 in the
  bench.
- **NO FIT** when any line misses: **STOP** at once. Write `fpga/stuck/C-fit.md` with the three stamps' figures, the
  per-module rows, which lines missed and by how much, and the remaining SCLD 2 parts' estimates (section 1's NOT list, from
  SCLD2_FIT rows: picture 1 records +3 block RAM, covered map +1 and part K, sprites 600-1,000 cells, the stock link, view offset,
  modes 5-6). Report to the orchestrator: the owner has approved **a second Fable review** of NextNano's methods for this case.
  No cuts, no seed hunting, no relaxed constraint, no lower clock, no more stamps, no board session on a no-fit build.
- A FIT is "the stage fits", not "everything fits": the report always gives the projection with the NOT list (V + I) against
  the chip (20,736 cells, 10,368 slices, 46 block RAM) and the ceilings, marked.

## 7. Parts, in order (commit and push each when its tests pass)
### C0. (Only if M4-7 did not run.) The engine cleanup, M4-7's list.
### C1. Display and palette on the bench (early, new files)
`scld2_disp`, `scld2_regs` in `fpga/sim/scld2c/` benches (Verilator): a video memory image and palette from JS (`testPicture`
for modes 1-4, and random pictures) against `paintLine`'s pixels, line by line; the palette's `$42`/`$43` sequence and reset
values against JS. Plants NIBBLE, PALSTEP, LATE (section 7.1).
### C2. Records and the join on the bench (early, new files)
`scld2_rec`, `scld2_conn` with `scld2_engine` and an SDRAM model with the slot order (refresh, tape, display, engine) and the
CPU's T-state pattern; a scripted program (mode 4, palette, boxes, 64 letters, `$81`, `$80`, a copy, mode 1, mode 0) against JS:
final video memory, records, answers, and the displayed lines equal; 0 late lines; the engine's time vs the pace printed (SC4).
Plants RECCLR, SLOTPRI, WAIT.
### C3. The skeleton synthesised alone (early)
`w_scld2c.v` with every new module, the engine as a black box or included (both rows printed), three stamps: per-module rows
against section 4. Over a limit: stuck page. **Then the early parts stop** until the merge point.
### C4. Into the machine (merge point passed)
`ts_gw`, `ts_mapper`, `ts_machine` (`x_hold`, counters out), `ts_speed` (the 1x rule), `ts_sdram_port`/`ts_board_mem` (the two
clients, the slot order), `ts_doubler` (9 bits, palette), `ts_top`, `fpga/gen-board.mjs` if the board's files list needs the new
files. The machine bench: stock `programs` and `rom-compare` match unchanged; the trace and frame comparisons of the F9 and F10
fits pass (SCLD 2 off); plant GWSEL.
### C5. A connected program on the machine bench
`demos/scld2-connect.asm` (section 7.2) run on the machine bench at 1x: its CRC line equals JS's; `demos/scld2-colours.tap` runs
(modes 2 and 1, slot 5) with its picture equal to JS's after each key. **Mid review** (fresh Opus) here, before the fit build.
### C6. The fit build (section 6)
Three stamps, medians. FIT: go on to C7. NO FIT: stop and report.
### C7. Board checks (RAM load only; board lock)
1. Stock boot and `fpga-board-programs` unchanged (stock unaffected).
2. `scld2-connect.tap` loaded by the tape path: the CRC printed on the stock screen equals JS's (read with `tools/fpga-screen.mjs`
   as now); the owner looks at the monitor for the mode 4 picture (a photo in the report is welcome, not needed).
3. `scld2-colours.tap`: the colour chart and the turning palette on the monitor; the CRC check of its memory through slot 5.
4. `$65` counts 50 frames in a second's wait (the program prints the difference).
### C8. Docs, FPGA note, demo, speed test, end review
`fpga/figures/scld2-connected.md`: what is in the FPGA, outside parts (SDRAM: 512K of bank 1), block RAM, timing, the slot
sharing and its figures, what is NOT designed or measured. Speed test: letters a second and box fills a second in mode 4 at 1x on
the board (by `$65`) against the simulator's (SC4 in numbers). Three forms: the simulator has all of it (unchanged); a
Pi 400 runs the simulator (not tried on a Pi 400 with this demo); the FPGA as measured. **End review** (fresh Opus).

### 7.1 Planted faults (each found at its expected item; the clean build passes the same sequence)
| Name | Where | The fault | Part |
|---|---|---|---|
| NIBBLE | `scld2_disp` | 16 colours: the low half-byte shown as the left pixel | C1 |
| PALSTEP | `scld2_regs` | `$43` steps the entry after green | C1 |
| LATE | `scld2_disp` | the fetch starts one line late (the bench's late-line check fires) | C1 |
| RECCLR | `scld2_rec` | a mode write does not clear (an OVER letter after it differs) | C2 |
| SLOTPRI | SDRAM model and client | the engine ahead of the display (late lines in mode 4) | C2 |
| WAIT | `scld2_conn` | `cpu_wait` not passed on (a parameter written during a command lands in the wrong set) | C2 |
| GWSEL | `ts_gw` | `$7F` not forwarded (reads `$FF` in place of 0) | C4 |
### 7.2 The demo `demos/scld2-connect`
Typed-or-tape machine code (built with `node probes/build.mjs scld2-connect`): mode 4; a palette of 16 named colours; a
title of 64 letters (command 10) in black bands; boxes in every colour (command 4); a copy (command 5); the letters "SCLD 2
CONNECTED" over a box with OVER; then it asks `$81` and `$80` and prints the answers in mode 0, with a CRC of the 98,304
bytes of video memory read through slot 5. It explains itself on screen (the demo rule): one line says what is drawn and how.

## 8. Known differences (reported, `core/` unchanged)
**SC1** the wait ends on a T-state (≤ 1 T-state after JS); **SC2** SCLD 2 modes run at 1x; **SC3** video memory read while the
engine is busy shows partial work; **SC4** the engine is slower than the pace when connected (figures per kind and mode);
**SC5** the record clear after a mode write takes 3,072 clocks; plus M4's D1-D12.

## 9. Shared with F10 and M4, and build order (F-147)
- **Files the merge parts edit that F10 also edits:** `fpga/rtl/stock/ts_machine.v`, `ts_mem.v` (if the window needs it),
  `fpga/rtl/stock/ts_speed.v` (F10's new file), `fpga/rtl/board/ts_sdram_port.v`, `ts_board_mem.v`, `ts_gw.v`,
  `fpga/boards/tangnano20k/ts_top.v`, `fpga/gen-board.mjs`, `tests/run.mjs`, `fpga/sim/machine/*` (the machine bench). Also
  `fpga/rtl/stock/ts_mapper.v`, `fpga/rtl/board/ts_doubler.v` (not F10's). With M4: `fpga/rtl/scld2/` (M4's until it closes).
  That is why C4 onward waits for the merge point.
- **Gowin builds:** one at a time under the heavy lock. Order: F10's builds, M4's engine-alone builds, C3's module-alone
  synthesis (queued on the lock, any order); the **fit build C6 only after F10 and M4 are closed**. F10's 8x part 9 comes after
  C6 (owner question 3; it changes the SDRAM schedule this stage measures).
- **Board sessions:** under the board lock; never while F10's board checks run.

## 10. Reviews, time, stops
- Brief review (fresh Opus) before C1; mid review after C5; end review after C8.
- Stops: section 6 (no fit); a limit in section 4; a test failing twice; stock `programs`/`rom-compare` not matching; a change
  needed to the engine's frozen ports; slack under 0.3 ns at any build (runbook); an edit outside section 0/9's files.
- Time (I): C1-C3 one or two sessions (while one builder is idle); C4-C5 two sessions; C6 about an hour (three builds); C7-C8 one
  session.

## 11. Defaults the owner may change (owner questions)
1. **Block RAM line for the fit build:** 30 of 46 binds unless raised; this stage needs about 38 (I). Proposal: **40** for this
   stage (leaves 6 for picture 1's records, the covered map and sprites, which SCLD2_FIT puts at 6-9 more: the whole set may
   still need about 44-47). Default with no answer: 30, so the build reports "no fit" on block RAM alone.
2. **Cells and slices:** the estimate (I) is 14,100-15,100 cells and 85-94% slices: over 12,500 and 80% unless the estimate is
   wrong. The rule as given makes the likely outcome a stop and the second Fable review. Keep it (default), or judge this stage on
   the chip's real limits (slices, timing, block RAM) and report cells against 12,500 as information?
3. **Order:** the fit build C6 before F10's 8x part 9 (recommended: part 9 changes the SDRAM schedule). Default: yes.
4. **SCLD 2 modes at 1x only** until F12 (SC2). Default: yes.
