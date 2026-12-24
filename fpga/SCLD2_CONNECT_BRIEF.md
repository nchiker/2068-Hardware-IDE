# SCLD 2 connected, first stage: the engine joined to the machine, one SCLD 2 picture on the monitor, the fit build (for the Sonnet builder)

Designer: fresh Opus, 2026-12-20. Decisions F-140 to F-149 (`fpga/DECISIONS.md`; the connected stage's block is F-140 to
F-159, runbook 7). Stage name in stuck pages and figures: **C** (`fpga/stuck/C-<n>.md`). **Brief review (fresh Opus,
2026-12-20, `fpga/SCLD2_CONNECT_BRIEF_REVIEW.md`): its fixes are in this file; the fit rule (section 6, F-148) is now graded;
three items (O1-O3 there) are the designer's before C4.** **Designer (fresh Opus, 2026-12-21, F-150 to F-157): O1-O3 settled
(3.1, 3.2); the Fable review's P-1, P-2 and P-4 are a new early part CS before C1, P-6's join rules J1-J3 are in C2 and C4 (3.5);
the limits (4) and the expected figure (5) re-set by F-156; the report counters' rule in 6 (F-152); the start list at the end.**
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
  - **Part CS (designer, 2026-12-21, F-151):** the engine savings run first in the same worktree. They edit the engine's existing
    files (`fpga/rtl/scld2/scld2_front.v`, `scld2_mc*.v`, `scld2_mc.uc`, `scld2_e2_top.v` inside its frozen ports, `fpga/sim/scld2/*`,
    `fpga/ucasm.mjs` if `ANSB` needs it, `fpga/figures/engine2-core.md`), never `tests/run.mjs`, nothing F10 edits, no file deleted
    (M4 is closed and has released the folder). The early parts' start is met (M4 closed, one builder idle; F-157).
  - **Merge parts (C4 onward) and the fit build:** only after **F10 and M4 are both closed and on `main`** and the M4 worktree
    is removed (the fixed merge point). They run in the main checkout. The fit build's figure includes F10. **The stage's
    first whole-machine Gowin build is the fit build** (runbook 7). Module-alone synthesis of the new files (as
    `engine_build.mjs` does for the engine) is allowed in the early parts under the heavy lock: it is not a machine build.
  - If M4's cleanup (M4-7) did not run, it is part C0 here, with M4-7's exact list. (It did not run. C0 also removes CS's `ONEPORT`
    parameter with the old engine, and its identity build compares against CS's references, F-151 (4).) C0 deletes files in `fpga/rtl/scld2/` and
    renames units in `tests/run.mjs`, so it is a merge part: it runs in the main checkout after the merge point, before C4
    (review).
  - **Name trap (review):** until the cleanup, `scld2_engine` is the **old** 4,348-cell engine (`scld2_engine.v`) and M4's
    joined engine is `scld2_e2_top` (F-124). C1-C3 instantiate `scld2_e2_top`; "`scld2_engine` (M4's)" below means it. A
    build that pulls in the old `scld2_engine`, `scld2_rect`, `scld2_line` or `scld2_point` is a wrong figure, not a result.
- **Edits:** early parts: new files only (`fpga/rtl/scld2/scld2_disp.v`, `scld2_regs.v`, `scld2_rec.v`, `scld2_conn.v`,
  `fpga/sim/scld2c/*`, `tests/fpga-scld2c.mjs`, `fpga/figures/src/w_scld2c.v`, `fpga/figures/src/scripts/scld2c_build.mjs`,
  `fpga/figures/scld2-connected.md`, `demos/scld2-connect.asm`/`.tap`), plus added lines in the three shared files and the
  demo's name added to `DEMOS` in `probes/build.mjs` (one added word; review). Part CS: the files of section 0's CS item (F-151). Merge parts may also edit the files listed in
  section 9; C8 also edits the docs it names (`docs/FPGA_OVERVIEW.md`, `docs/HANDOFF_FPGA.md` by the runbook's rule,
  `docs/ACCURACY.md` and `docs/PI_HARDWARE.md` for SC1-SC7, the SCLD 2 doc's "How it could be built in an FPGA" text). Never `core/`, `site/`, `~/Projects/LeapNext`, `~/2068-Leap`; never run anything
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
- (review) The DMA's video-memory place (F9 reports it "not fitted"; the JS DMA with an SCLD 2 reaches it, `core/dma.js`
  `PLACE.video`, and waits for the engine): it stays not fitted here, difference **SC6**. `$47` = 1: the engine draws its
  pixels into picture 1's memory but its records land on picture 0's (the record RAM ignores `r_addr[12]`), difference
  **SC7**; no demo of this stage writes `$47`. The video ROM (`$45` bit 2), so the engine's `bank_in` is tied 0. F-58's
  clause "from the SCLD 2 step on, `tests/leapnext.mjs` runs on the board" starts with the stage that can boot LeapNext, not
  this one (LeapNext's images must still load: C7).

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
- **The wait:** `cpu_wait` (from the front) holds the processor in the I/O cycle, and the frame interrupt is lengthened by the
  part of the wait after the frame's end, as JS's `stall` (`ts_irq`'s pause, as F9's DMA hold drives it). Resolution: whole
  T-states (JS: ticks, 8 a T-state): up to one T-state later than JS, difference **SC1**. **Review (open item O1, the
  designer's before C4):** F9's DMA hold withholds the edge *after* R3, when T80 has already taken the I/O byte; that suits
  the DMA's `OUT` but not this wait, because reads wait too (`$55` and `$57` while busy, V `scld2_front.v` `wait_busy`) and must
  return the byte of the clock `cpu_ack` is high (JS reads after `waitFree`). The hold must therefore stop the CPU **before** it
  takes the byte (a stretched I/O T-state, not F9's after-R3 hold), with `ts_irq`'s pause over the same window. F10 rewrites
  `ts_contend`/`ts_irq` in ticks (F-96), so the designer names the edge and the signal once F10 is on `main`. C1-C3 do not
  wait for it: C2's CPU model holds the access until `cpu_ack` and takes `cpu_rdata` then (the front's own contract).
  **Settled (designer, 2026-12-21, F-153):** `ts_gw` raises `cpu_req` once per I/O cycle in R2's first tick (`t0`) and holds it to
  `cpu_ack`; the front's `cpu_wait` (`sw_wait`) is a hold term in `ts_contend` at **R2's `c_last`** (the ULA port wait's place) and
  into `ts_speed`'s `hold`; the enable is given on the first tick of the T-state grid (at 1x a phase-7 tick) with `sw_wait` low (SC1);
  `ts_irq`'s `pause` = the DMA's pause OR the wait's ticks, under the same `straddle` rule; writes wait the same way. With J3,
  `scld2_conn` gives `c_rdata` from the clock after `cpu_ack`, and C2's CPU model takes it then. Four facts are read from F10's
  merged RTL before C4 (F-153 (6)); plant WAITEDGE (C4). F9's after-R3 hold is not used for this wait.
- **Reset (review):** JS's SCLD 2 `reset()` runs at the machine's reset **and at the start-up door** (`$0D31`, `NEW`: `ports.reset()`
  resets every part, V `core/doors.js`, `core/hwregs.js`, `core/scld2.js` 1068-1080): mode 0 (with the record clear and the
  window sweep), the palette's reset values, `$65` 0, `$48` 0, the entry and part 0, both register sets cleared. So the SCLD 2
  side (`scld2_e2_top`'s `rst`, `scld2_regs`, the palette loader, `scld2_rec`'s clear) is reset by the machine reset **or** F8's
  start-up door strobe, and `$42`/`$43` accesses wait while the loader runs (`x_hold`; at a door the CPU is running). Planted
  fault **DOORRST** (C4): the door does not reload the palette (a palette entry set before `NEW` reads back unchanged after it).
- `$66` is read at the access's JS device tick (R2's phase 0, as F-83's `t0`), not at T80's take.
- **The speed rule:** `mode != 0` forces 1x through the same input that tape uses in F10 (`ts_speed`). Difference **SC2** *(Ended by W1, F-181, 2026-12-22: SC2 and SC18 no longer apply.)*
  (JS runs SCLD 2 at every speed). **Review (open item O3, the designer's before C4):** the engine also works in mode 0 (JS
  draws in mode 1's shape there, `setMode`: `shapeNow = MODES[mode || 1]`), and above 1x F10 gives non-CPU jobs only the slots
  it leaves (refresh rows, holds). Either the rule becomes "mode != 0 **or** the engine busy forces 1x", or the engine's mode-0
  rate at 2x and 4x is measured on the bench and reported under SC4 with a proof that it cannot starve (a command always ends).
  **Settled (F-155):** no engine-busy term; the rule stays `mode != 0`. The engine works in mode 0 at 2x and 4x through F10's
  at-speed slots, and the SCLD 2 wait gives a slot on every tick (F10's rule (c), as the DMA hold does); C4's bench measures each kind
  at 2x and 4x and stops if a command takes more than 6 times its 1x mode-1 time. A mode write in mid-line can leave the next
  picture line unfetched: SC9.

### 3.2 SDRAM: video memory and its users (F-142)
- **Where:** bank 1, byte `$100000 + v` for video byte `v` (19 bits). Engine word `m_addr[16:0]` = `v[18:2]`.
- **Who uses the non-CPU slot** (one per T-state, F-46), in this order: **refresh, tape, display, engine**. Tape is rare and
  short; the display needs at most 128 words a line in mode 4 of about 213 slots a line left after refresh (224 a line); the
  engine takes what is left (about 85 a line in mode 4, about 180 in mode 1). The DMA (F9) uses the CPU's positions (phases 0
  and 6 while it holds the CPU), not this slot: no change.
- **Word jobs:** the engine and the display use F9's 32-bit word kinds (read; write with a 4-bit byte mask). The engine's port
  (one request at a time, writes posted, one read outstanding) maps 1:1 onto one job.
- **CPU access through `$E0-$E5`:** `ts_mapper` maps slot values `$E0+k` (k 0-5) to video bank `wb + k`, where `wb` is register
  `$48`'s value (0-58), i.e. SDRAM bank 1 byte `$100000 + (wb + k) * $2000 + a[12:0]` (at most `$17FFFF`), through the CPU's own
  job (as bank 3 now). A slot value `$E6-$FE` stays "no memory". (Review: the earlier text read "`$48 + k`", which is the
  register's number, not its value.)
- **The DMA and the slot (review, open item O2, the designer's before C4):** the DMA does not use this slot, but it is coupled
  to it: F9's movers leave out their phase-0 read whenever `slot_want` (a refresh or the second user waiting) is high
  (F-83, `ts_sdram_port.v`). If the display's and engine's requests raise `slot_want`, a DMA go in modes 1-4 or while the
  engine works loses most phase-0 reads and may land late against JS (F9's exact timing, D-F9-3); if they do not, the
  DMA's phase-0 job can take the slot's clock 10 and the display loses slots (late lines). The designer says which, and C4's
  bench adds one scenario: a DMA go (stock to added memory, 1,000 bytes) in mode 4 with the engine filling, DMA timing against
  the JS fit and 0 late lines.
- **Settled (F-154):** `slot_want` = a refresh due OR a tape job OR a display word pending; the engine never raises it. The display
  never loses, the DMA loses phase-0 reads to the display, the engine loses to all. Modes 0-3 keep F9's exact DMA timing (C); in
  mode 4 a DMA with an SDRAM source over picture lines is short of reads, so F10's DMA hold also waits for the movers' busy flag
  (`pause` covers it): **SC8**. C4's three scenarios and plant DMAWANT are in section 7. *(Amended by F-212, R3a: the display needs a quarter of the turns, so the DMA no longer gives way to it for a display-RAM target.)*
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
- **The palette:** 256 x 24, write port in clk_mach from `scld2_regs`, read port in clk_pix for the doubler, and `$43` reads in
  clk_mach. **Review: plan 2 block RAMs, not 1.** The GW2A's true dual-port mode is at most 18 bits a port (1K x 18); only the
  semi-dual-port mode reaches 36 bits, and it has one write port and one read port (I: Gowin's BSRAM guide, from memory;
  C1's module-alone synthesis shows it). A 24-bit pixel read beside a 24-bit machine-side read-write port is therefore two
  blocks (for example two semi-dual-port copies written together, one read by the doubler and one by `$43`), unless the
  designer chooses another `$43` read path. A synthesis that gives 1 block with a working `$43` read is recorded, not refused.
  Reset values: a 256-clock loader at reset (machine reset or the start-up door, 3.1) writes JS's `defaultColour(n)` (16
  entries from a table, the rest from n's bits with an 8-entry scale table); `$42`/`$43` accesses wait during those 256 clocks
  (9 microseconds; at a machine reset before any program runs, at the door through `x_hold`).

### 3.4 Record RAM (F-145)
- `scld2_rec`: 3,072 x 18 (three 1K x 18 block RAMs), the engine's `r_*` port only (`r_addr[11:0]` used; bit 12, the picture,
  ignored: picture 0). On `mode_wr`: a clear by a counter, 3,072 clocks (109 microseconds) with `r_hold` high (the front holds
  commands and `$55`). JS clears at once: difference **SC5** (a command just after a mode write waits up to 384 T-states, 3,072 / 8; the review
corrected "435").

### 3.5 The join (`scld2_conn.v`)
`scld2_e2_top` (M4's; `scld2_engine` after the cleanup), `scld2_regs`, `scld2_rec`, `scld2_disp`, the engine's SDRAM client (the F-68 port to a word job and
back: request, `m_ack` when the job is taken, `m_rvalid` with the word); covered map tied off. Its ports go to `ts_top`
(registers via `ts_gw`, SDRAM via `ts_board_mem`/`ts_sdram_port`, pixels into `ts_doubler`, counters from `ts_video` through
`ts_machine`).

**Join rules (F-150 (6), Fable P-6):** J1 the engine's request (`m_*`) goes into a `clk_mach` job register in the client before
anything crosses to `clk_sd` (never optimised into "the engine holds it anyway"); J2 `m_ack = ~job_full` and `m_rvalid` from a
flop through at most one LUT; J3 `cpu_rdata` registered once (`c_rdata`, valid from the clock after `cpu_ack`; `c_wait` falls no
earlier). The display's requests also cross only from `clk_mach` flops (C4).

## 4. Parts list and limits (F-146, by F-79)
Cells: Gowin synthesis own cells (LUT + ALU + 6 x RAM16), per-module rows. Estimates I. The engine and front are M4's measured
figures (V) when M4 ends; until then M4's estimates.

| Module | Adders (width) | Registers (flops) | RAMs | States | Estimate (I) | **Limit** |
|---|---|---|---|---|---|---|
| `scld2_engine` (M4: core, pace, front) | as M4 | as M4 | 3 block RAM (program) | as M4 | CS's V (M4's 2,416 V; with CS about 2,110-2,200, E) | **CS's measured + 100, never above 2,516 (F-156)** |
| `scld2_regs` (`$40`-`$49`, `$65-$67`, palette index/part, reset loader) | entry + 1 (8), frame + 1 (8), loader + 1 (8) | entry 8, part 2, bank 6, frame 8, held line 8, loader 9: **41** | none | loader: 2 | 50-90 (Fable E 120-180) | **210** |
| `scld2_disp` (address, fetch sequencer, line store control, unpack, mode decode) | address + 1 (17), column count (9) | address 17, word count 7, half 1, unpack word 32, pixel 8, late 8: **73** | line store 512 x 32: **1 block RAM** | fetch: 3 | 150-300 (E 220-360) | **410** |
| palette RAM and doubler changes (`ts_doubler`) | none | stock bit pipeline 2 | palette **2 block RAM** (review: 1 only if the `$43` read path allows, 3.3); line buffer stays 1 (2K x 9) | none | 15-40 (E 40-80) | **90** (read at C6) |
| `scld2_rec` (wrapper, clear counter) | count + 1 (12) | count 12, busy 1: **13** | **3 block RAM** | none | 20-40 (E 50-90) | **100** |
| SDRAM: engine and display clients, slot order (`ts_sdram_port`, `ts_board_mem`) | none | engine job 17 + 32 + 4, display job 17, flags 4: **74** | none | none new | 80-160 (E 160-300) | **the engine's client in `scld2_conn` 180 (C3); the port side 200 (C6)** |
| `ts_gw` hook, `$04` bit, `ts_mapper` window, wait (`x_hold`), 1x rule, `ts_top` wiring | bank add (6) | sel latch 1, wait 2: **3** | none | none | 60-130 (E 120-250, plus F-153/F-154) | **300** (read at C6) |
| **Skeleton total** (all rows but the engine, every register driven, the fetch order stubbed) | | about **206** (review: the rows sum to 206) | 6 block RAM (5 if the palette is 1) | | 375-760 (E 710-1,260) | **C3's new files 880; the stage's own parts 1,300 at C6 (F-156)** |
| **Stage total** (skeleton + engine) | | | **9 block RAM** (8 if the palette is 1) | | 2,555-3,240 | **the decision rule (section 6)** |

**The rule (F-79):** the skeleton's modules are synthesised alone first (part C3, `scld2c_build.mjs`, three stamps, medians),
nothing pruned (registers within about 15% of the list). A module over its limit or a total over its limit (C3's new files 880, the stage's own parts 1,300 at C6; re-set by F-156: the
old 850 sat inside Fable's re-priced range of 710-1,260, E): stuck page
`fpga/stuck/C-<n>.md`; a fresh Opus decides once. Gowin noise about ±25 a module, ±90 a total.

## 5. The expected figure (I) and its marks
| Figure | Value | Mark |
|---|---|---|
| F10's machine (F9's 11,270 median, V, plus F10's 280-570, I) | 11,550-11,840 | V + I; F10's end figure replaces it with V |
| The engine with front (M4) | 2,180-2,480 | I until M4's V |
| The rest of the stage (section 4 skeleton) | 375-760 | I |
| **The connected machine, cells** | **14,100-15,100** | I (V only from the fit build) |
| Block RAM | 30 (F9, V; F10 adds 0) + 3 program + 2 palette (review, 3.3; 1 if the `$43` path allows) + 1 line store + 3 records = **39 of 46** (38) | I |
| Slices | **83-98%** of 10,368 (cells x 0.61-0.67 slices a cell: NextNano's 0.61, M0's 0.61 and F9's 0.67, V, applied to I; the review corrected "85-94%", which these ratios do not give). Gowin packs tighter under pressure (M0: 0.61 at 86%), so the low end is the likelier, but the top of the range is near what places at all | I |
| Slack at 28.224 MHz | U (M3b's engine alone has 47.7 MHz, V; inside the machine never measured) | U |
For comparison (V): NextNano 14,363 cells, 36 block RAM, 85% slices; M0's island 14,544 placed at 86% slices. The chip (V,
`fpga/figures/nextnano.md`): GW2AR-18, 20,736 logic cells, 10,368 slices (CLS), 46 block RAM. **By these estimates the stage
lands at NextNano's size: very likely over the owner's step ceilings (12,500 cells, 80% slices), and at the top of the range near
the chip's own limit.** That is what the build exists to find out; the estimate is not a result (F-66).
**Re-set by F-156 (5) (designer, 2026-12-21, E):** as planned 14,680-15,520 cells (Fable's pricing of the stage's own parts,
710-1,260); with CS about 14,380-15,300; slices 89-96% as planned (middle about 92%, the marginal ratio 0.49-0.62 for added logic),
about 90% with CS, about 85-87% with the report counters off; block RAM 39 of 46 (I); B expected, C real, A out of reach.

## 6. The decision rule for the fit build (F-148)
The fit build is part C6: the whole machine, three stamps (the commit's own `TS_GIT` and `A1B2C3D4`, `11112222`, as F-92),
medians, read from the full build's reports (not synthesis alone), recorded in `budget-by-module.md` (F-66) with per-module
rows.
**Graded (amended by the brief review; F-148 amended).** Two different limits were mixed in the first text. The owner's step
ceilings (12,500 cells, 80% slices, the block RAM line) decide whether **another feature step may start** (owner, 2026-12-20:
"past any of them no further feature step starts"); they are not the chip's limits (the owner did not say they were; F-93 (4)
read the 11,700 ceiling the same way). The second Fable review is approved only for **a measured (V) figure that shows no fit**
(owner, 2026-12-20; F-93 (6): "a trigger only when a build fails to place or a measured figure shows the total cannot fit").
A rule that stops on the step ceilings would start the Fable review on a build that fits the chip, before a real fit or no-fit
is known. The block RAM line for this stage is **40** (the owner's ceiling answer: "30 of 46 unchanged unless a brief says
otherwise"; told to the owner, section 11).

A stamp **fails** if it does not place or route, or reports any setup or hold violation. Timing passes when the median worst
setup slack over the three stamps is ≥ **0.3 ns** at the existing constraints (clk_mach 28.224, clk_sd 112.896, clk_pix) and no
stamp fails (F-92 (4)); if it does not, runbook 5's **one Opus change** is allowed (a found structural cause, as F-92; never a
relaxed constraint, a lower clock, a seed hunt or more stamps), then the three stamps are built once more.
- **A. FIT WITH MARGIN:** no stamp fails, timing passes, and on the medians cells ≤ 12,500, slices ≤ 80%, block RAM ≤ 40. Go on
  to C7.
- **B. FITS THE CHIP, OVER A STEP CEILING (tight):** no stamp fails (or exactly one fails to place or route and the other two
  pass: marked "placement not robust"), timing passes, block RAM ≤ 46, but a median is over 12,500 cells, 80% slices or 40 block
  RAM. This is a measured fit of the stage on the chip, not a no-fit: **no Fable review**. C7 and C8 run (they finish this step;
  the owner's rule stops the *next* feature step, F11 or the next SCLD 2 stage, until the owner answers). The report puts the
  owner question: raise the ceilings, make room (the lean build, F-52's savings), or the board, with the projection below.
- **C. NO FIT (measured):** two or three stamps fail to place or route; or Gowin cannot map the design (block RAM over 46, or a
  resource overflow); or timing still fails after the one Opus change. **STOP** at once. Write `fpga/stuck/C-fit.md` with the
  three stamps' figures, the per-module rows, what failed and by how much, and the remaining SCLD 2 parts' estimates (section 1's
  NOT list, from SCLD2_FIT rows: picture 1 records +3 block RAM, covered map +1 and part K, sprites 600-1,000 cells, the stock
  link, view offset, modes 5-6). Report to the orchestrator: **this is the trigger for the owner-approved second Fable review**
  of NextNano's methods. No cuts, no seed hunting, no relaxed constraint, no lower clock, no more stamps (but see the report counters below), no board session on a
  no-fit build.
- **Every outcome** reports the projection: the stage's medians (V) plus the NOT list's estimates (I), F10's part 9 (≤ 150 cells,
  0 block RAM, I) and F11 (450-650, I), against the chip (20,736 cells, 10,368 slices, 46 block RAM, V) and the step ceilings,
  each figure marked. A B whose projection (V + I) passes 100% of slices or 46 block RAM is reported as "the stage fits; the
  whole machine, by estimate, does not": an owner question with the recommendation to run the approved Fable review, not an
  automatic start (its remainder is I, F-66).
- **Report counters (F-152, the owner's rule for this night):** the graded build is the default (counters ON). After a C and
  `C-fit.md`, the three stamps are built once more with `node fpga/build/build.mjs ts --lean-report` (define `LEAN_REPORT`: the
  report's running counters read 0, programs see nothing) and graded by this rule; A or B there: C7 and C8 run on that build; still
  C: the second Fable review starts, with both builds' figures. With A or B on the first build, one more stamp (`A1B2C3D4`,
  `--lean-report`) is reported as an ungraded projection row (F-152 (5)).
- `late_lines` 0 is a correctness check of C2 and C5 (the bench), not part of the fit rule.
- A, B and C are "the stage fits" or "the stage does not fit", never "everything fits".

## 7. Parts, in order (commit and push each when its tests pass)
### CS. The engine savings (early, first; F-150, F-151)
Fable's P-1 (one `wm` read port shared by `run`, `w_idx = k[3:0]`, `w_widx = rb`: also the s3 timing edit), P-2 (the answer store in
RAM16, `ANSW` as five `ANSB`), S5, S6, then S4 in its own commit; behind the front's `ONEPORT` parameter so the old engine's units
still pass. Units: the engine units `run.mjs --all` picks, once. The measured build of F-151 (3) (three stamps, engine with front
≤ 2,260 or ≤ 2,310 without S4, Fmax ≥ 40 MHz in every stamp); the new `ucode.hex`/`ucode_b.hex` hashes become C0's reference.
### C0. (M4-7 did not run, so C0 runs at the merge point.) The engine cleanup, M4-7's list, plus the removal of CS's `ONEPORT`
parameter; its identity build compares against CS's hashes and CS's stamp `11111111` sum (F-151 (4)).
### C1. Display and palette on the bench (early, new files)
`scld2_disp`, `scld2_regs` in `fpga/sim/scld2c/` benches (Verilator): a video memory image and palette from JS (`testPicture`
for modes 1-4, and random pictures) against `paintLine`'s pixels, line by line; the palette's `$42`/`$43` sequence and reset
values against JS. Plants NIBBLE, PALSTEP, LATE (section 7.1).
### C2. Records and the join on the bench (early, new files)
`scld2_rec`, `scld2_conn` with `scld2_engine` and an SDRAM model with the slot order (refresh, tape, display, engine) and the
CPU's T-state pattern; a scripted program (mode 4, palette, boxes, 64 letters, `$81`, `$80`, a copy, mode 1, mode 0) against JS:
final video memory, records, answers, and the displayed lines equal; 0 late lines; the engine's time vs the pace printed (SC4).
J1-J3 built here (F-150 (6)); the CPU model takes `c_rdata` the clock after `cpu_ack`; the SDRAM model's `slot_want` is refresh,
tape or display (F-154); one command in mode 0; the late-line assert skips the first line after a mode write (SC9).
Plants RECCLR, SLOTPRI, WAIT. (Review: command 10 and `$80`/`$81` are M4's parts M4-2 to M4-5; until they are on `main` the
script uses commands 1, 2, 4, 5, 7, 8 only, and the full script runs when they are. C2 is not done before the full script passes.)
### C3. The skeleton synthesised alone (early)
`w_scld2c.v` with every new module, the engine as a black box or included (both rows printed), three stamps: per-module rows
against section 4. Limits F-156 (2) (C3 total 880); the report prints the projection against 95% slices (F-156 (4)). Over a limit: stuck page.
**Then the early parts stop** until the merge point.
### C4. Into the machine (merge point passed)
`ts_gw`, `ts_mapper`, `ts_machine` (`x_hold`, counters out), `ts_speed` (the 1x rule), `ts_sdram_port`/`ts_board_mem` (the two
clients, the slot order), `ts_doubler` (9 bits, palette), `ts_top`, `fpga/gen-board.mjs` if the board's files list needs the new
files. The machine bench: stock `programs` and `rom-compare` match unchanged; the trace and frame comparisons of the F9 and F10
fits pass (SCLD 2 off); plants GWSEL, DOORRST, WAITEDGE and DMAWANT; F-154's three DMA scenarios; F-155's mode-0 runs at 2x and 4x (a stop over 6 times
the 1x mode-1 time); the `LEAN_REPORT` switch (F-152; a Verilator lint of `ts_top` in both forms, no Gowin build). O1-O3 are
settled (F-153 to F-155); first read F-153 (6)'s four facts from F10's merged RTL.
### C5. A connected program on the machine bench
`demos/scld2-connect.asm` (section 7.2) run on the machine bench at 1x: its CRC line equals JS's; `demos/scld2-colours.tap` runs
(modes 2 and 1, slot 5) with its picture equal to JS's after each key. **Mid review** (fresh Opus) here, before the fit build.
(Review: the register pair answers only with the gateway on, F-74: `gw_on` and banks loaded, so these runs, like C7, use
Classic+\* (`roms/commands.bin`). The JS reference is the F10 fit (`tests/fpga-f10-fit.mjs`) with the SCLD 2 part added
(`video: 'scld2'`), as F-81 built the F9 fit: a reference with this stage's parts; the parts this stage leaves out are not used
by either demo, and SC1-SC7 are the only allowed differences.)
### C6. The fit build (section 6)
Three stamps, medians, counters ON. A or B: the one ungraded `--lean-report` stamp (F-152 (5)), then C7 (B also puts the owner
question). C: `C-fit.md`, then the three `--lean-report` stamps graded (F-152 (4)); still C: stop and report (the Fable trigger).
### C7. Board checks (RAM load only; board lock)
0. (F-58, review) Classic+\* loaded (`tools/fpga-load.mjs --banks roms/commands.bin`, or the card's CLASSICX) for checks 2-4;
   F9's Classic+\* board checks (`demos/memory.tap`, `demos/dma.tap`) still pass; LeapNext's three images still load (LEN and
   SUM), not started.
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
| DOORRST | reset wiring | the start-up door does not reset the SCLD 2 side (a palette entry set before `NEW` reads back unchanged after it) | C4 |
| WAITEDGE | `ts_contend` | the SCLD 2 wait acts after R3 (F9's place): a `$55` read while busy returns a byte before the engine's answer | C4 |
| DMAWANT | `ts_sdram_port` | the display does not raise `slot_want`: late lines in F-154's mode-4 DMA scenario | C4 |
### 7.2 The demo `demos/scld2-connect`
Typed-or-tape machine code (built with `node probes/build.mjs scld2-connect`): mode 4; a palette of 16 named colours; a
title of 64 letters (command 10) in black bands; boxes in every colour (command 4); a copy (command 5); the letters "SCLD 2
CONNECTED" over a box with OVER; then it asks `$81` and `$80` and prints the answers in mode 0, with a CRC of the 98,304
bytes of video memory read through slot 5. It explains itself on screen (the demo rule): one line says what is drawn and how.

## 8. Known differences (reported, `core/` unchanged)
**SC1** the wait ends on a T-state (≤ 1 T-state after JS; JS's clock then stays off the 8-tick grid until its next contended
access or 1x entry lines it up, so later events may stay up to 7 ticks apart: results are compared, not timing); **SC2** SCLD 2 *(Ended by W1, F-181, 2026-12-22: SC2 and SC18 no longer apply.)*
modes run at 1x; **SC3** video memory read while the engine is busy shows partial work; **SC4** the engine is slower than the pace
when connected (figures per kind and mode); **SC5** the record clear after a mode write takes 3,072 clocks; **SC6** the DMA's
video-memory place is not fitted; **SC7** with `$47` = 1 records land on picture 0's; **SC8** (F-154, restated after the mid review) in modes 1-4 a DMA go over picture lines
may hold the CPU until its last job, later than JS (memory equal; the extra T-states printed); **SC9** (F-155) the first picture line
after a mode write may show the old line; *(F-212, R3a, 2026-12-24: SC8 no longer lengthens a go into display RAM in mode 4 at 1x: that DMA keeps the lab's time again. The movers' `late` flag now means: a byte for a display-RAM target missed its time and it was not the case of an SCLD 2 mode on in fast mode, where the stock picture is off and nothing shows it.)* **SC17** video memory is not cleared at power-on (the lab clears it): a program clears its picture itself; **SC18** `$08` reads 0 in an SCLD 2 mode (the setting is kept); plus M4's D1-D12 (D15 closed by CS's S5 if the bench's port count equals JS's charge). *(Ended by W1, F-181, 2026-12-22: SC2 and SC18 no longer apply.)*

## 9. Shared with F10 and M4, and build order (F-147)
- **Files the merge parts edit that F10 also edits:** `fpga/rtl/stock/ts_machine.v`, `ts_mem.v` (if the window needs it),
  `fpga/rtl/stock/ts_speed.v` (F10's new file), `fpga/rtl/board/ts_sdram_port.v`, `ts_board_mem.v`, `ts_gw.v`,
  `fpga/boards/tangnano20k/ts_top.v`, `fpga/gen-board.mjs`, `tests/run.mjs`, `fpga/sim/machine/*` (the machine bench). Also
  `fpga/rtl/stock/ts_mapper.v`, `fpga/rtl/board/ts_doubler.v` (not F10's). Added by the review: `fpga/rtl/stock/ts_contend.v`
  and `ts_irq.v` (the wait and its interrupt pause, O1; F10 rewrites both, F-96), `fpga/rtl/stock/ts_video.v` (the line and
  column counters out, if not already exported), `fpga/rtl/board/ts_gateway.v`/`ts_doors.v` (the start-up door strobe to the
  SCLD 2 reset, if not already exported), `fpga/sim/board/*` (the board-memory bench for the port's new clients),
  `fpga/build/build.mjs` (if the board build needs the new files listed). With M4: `fpga/rtl/scld2/` (M4's until it closes).
  That is why C4 onward waits for the merge point. An edit outside sections 0 and 9 is still a stop.
- **Gowin builds:** one at a time under the heavy lock. Order: F10's builds, M4's engine-alone builds, C3's module-alone
  synthesis (queued on the lock, any order); the **fit build C6 only after F10 and M4 are closed**. F10's 8x part 9 comes after
  C6 (the owner delegated this order, 2026-12-20: "build in whatever order makes the most sense"; review: **part 9 starts after
  C7's board checks**, so no HDL change is in flight while the C6 build is checked on the board, and after a C outcome it waits
  for the Fable review's result; its own build is then the second whole-machine V figure, and the C report carries its ≤ 150
  cells as I).
- **Board sessions:** under the board lock; never while F10's board checks run.

## 10. Reviews, time, stops
- Brief review (fresh Opus) before C1; mid review after C5; end review after C8.
- Stops: section 6's outcome C (no fit); a limit in section 4; a test failing twice; stock `programs`/`rom-compare` not
  matching; a change needed to the engine's frozen ports; slack under 0.3 ns at any build after the one Opus change (runbook 5);
  an edit outside section 0/9's files. Added by the designer (2026-12-21): CS's measured-build limits (F-151 (3)); F-155's
starvation stop; F-153 (6)'s four facts. Outcome B is not a stop of this stage (C7, C8 run); it holds the next feature step.
- Time (I): C1-C3 one or two sessions (while one builder is idle); C4-C5 two sessions; C6 about an hour (three builds); C7-C8 one
  session.

## 11. Defaults the owner may change (owner questions)
(Reworded by the brief review: 1-3 no longer hold up anything.)
1. **Block RAM line for this stage: 40** (set by this brief under the owner's "30 of 46 unchanged unless a brief says
   otherwise"; for information). The stage needs about 38-39 (I); 40 leaves little for picture 1's records, the covered map and
   sprites, which SCLD2_FIT puts at 6-9 more, so the whole set may need about 44-48 of 46 (I). Over 40 and up to 46 is outcome B
   (fits the chip, over the line), never a no-fit. Say if you want 30 kept: the outcome is then B on block RAM alone.
2. **Cells and slices (settled by the graded rule, section 6):** the step ceilings (12,500 cells, 80% slices) decide whether the
   next feature step starts, as you set them; the second Fable review starts only on a measured no-fit (outcome C), as you set
   it. The estimate (I) of 14,100-15,100 cells and 83-98% slices makes B the likely outcome: you will then be asked to raise the
   ceilings, make room, or choose the board, with measured figures.
3. **Order (delegated by the owner, 2026-12-20):** the fit build C6 before F10's 8x part 9, and part 9 after C7's board checks.
   The fit figure is the question you asked; part 9 is ≤ 150 cells and 0 block RAM (I) and has its own fallbacks (W = 3, then
   no 8x) that remove its new timing paths, so it cannot turn a measured fit into a no-fit except by those cells, which the
   report adds as I.
4. **SCLD 2 modes at 1x only** until F12 (SC2). Default: yes. *(Ended by W1, F-181, 2026-12-22: SC2 and SC18 no longer apply.)*

## Start list (designer, 2026-12-21)
Decisions F-150 to F-157. One Sonnet builder runs the parts straight through (`CLAUDE.md`'s build rules: commit and push each part
when its tests pass; impacted tests once with `node tests/run.mjs --all --jobs 3`; stop only for an owner decision, a test failing
twice, a stop of this brief, or `programs`/`rom-compare` not matching stock). Never touch `../2068-Hardware-IDE-f10`.

**Now: early parts, in a new worktree (F-157).**
0. **Setup.** `git -C /home/charlie.day/Projects/2068-Hardware-IDE fetch origin`, then
   `git -C /home/charlie.day/Projects/2068-Hardware-IDE worktree add ../2068-Hardware-IDE-c -b c-wt origin/main` (local, never pushed).
   Copy `out/tests/passed.json`, `out/tests/times.json`, `out/stock-cache/` from the main checkout into the worktree's `out/` (no
   symlink). Locks by absolute path (`/home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock`, `.plant.lock`). Push at each
   part's end: `git fetch origin && git rebase origin/main` (no tracked changes), `git push origin HEAD:main`; additions-only
   conflicts in `tests/run.mjs`, `fpga/DECISIONS.md`, `budget-by-module.md`: keep both; anything else: `git rebase --abort`, report.
1. **CS, the engine savings** (F-150, F-151; read `fpga/ENGINE2_FABLE_REVIEW.md` 1.3, 2.1, 3 and the files it names).
   a. `scld2_front`: parameter `ONEPORT` (default 0 = the present front, which the old engine still uses through `engine_top.v`).
      With 1: one read of `wm` at `run ? {eng_win, w_idx} : {win, rindex}` feeding both `w_q` and the `$55` read; a new input
      `w_widx` for the engine's write address; the answer store `ansb` as a 16 x 8 RAM16 array written one byte a clock, the
      40-bit `ans` path unused.
   b. Core: `w_idx = k[3:0]`, `w_widx = rb`; `ANSW` becomes five `ANSB` words and the length strobe (program about +8 words);
      S5 `rf_needed = (act == 8) & ~c256`; S6 ROWDONE and `rtog` removed (condition 30 reads 0).
   c. `scld2_e2_top` sets `ONEPORT(1)` and wires `w_widx`; its port list (F-124) does not change.
   d. Assemble (ucasm prints the `ucode.hex` and `ucode_b.hex` sha256), run the impacted units once, commit.
   e. S4 (F-128 (6): nibble-shared compares, one lane choice) in its own commit, the same units; if they fail twice, revert that
      commit, record it, go on without S4.
   f. The measured build: `engine_build.mjs` under the heavy lock, stamps `11111111`, `A1B2C3D4`, `5EED0003` as M4-6 ran them;
      limits (F-151 (3)): engine with front ≤ 2,260 (≤ 2,310 without S4), block RAM exactly 3, words ≤ 1,536, 0 setup and
      0 hold violations, **Fmax ≥ 40 MHz in every stamp**. Over any: `fpga/stuck/CS-<n>.md`, then go on with C1.
   g. `engine2-core.md` "CS": cells per stamp and medians, Fmax per stamp, the worst path if it moved, words, both hashes (the new
      C0 reference), the 256-colour keyed copy's port accesses a pixel (D15). One line in `budget-by-module.md`. Push.
2. **C1** as section 7 (plants NIBBLE, PALSTEP, LATE); the palette in 2 block RAMs unless synthesis gives 1 with a working `$43` read.
3. **C2** as section 7, the full script (commands 10, `$80`, `$81` are on `main`) plus one command in mode 0; `scld2_conn` with
   J1-J3 (F-150 (6)); the CPU model takes `c_rdata` the clock after `cpu_ack`; the SDRAM model's `slot_want` is refresh, tape
   or display (F-154); the late-line assert skips the first line after a mode write (SC9). Plants RECCLR, SLOTPRI, WAIT.
4. **C3** as section 7 with F-156 (2)'s limits (C3 total 880) and the projection printed against 95% slices. **Then the early parts
   stop:** report to the orchestrator, leave the worktree until the merge point.

**After the merge point (F10 closed and on `main`), main checkout:**
5. Check that every early part is on `main`, then `git worktree remove ../2068-Hardware-IDE-c` and `git branch -D c-wt`.
6. **C0:** M4-7's list (`fpga/ENGINE2_M4_BRIEF.md` 7) plus the removal of `ONEPORT` (keep the 1 path) with the old engine; the
   identity build (one stamp `11111111`): both hashes equal CS's recorded pair, block RAM exactly 3, 0 setup and 0 hold
   violations, E2_core + front within 90 of CS's `11111111` sum. If CS did not commit P-2, the reference is
   `4d2ceb9d70020aa1649471c7c1a792066cb04e859bfa82bf4fef8a2c13686a3e` and 2,359. Outside: a stop.
7. F-153 (6)'s four facts read from F10's merged RTL; any false: `fpga/stuck/C-O1.md`.
8. C4 (with F-152's switch, F-153, F-154, F-155), C5 and the mid review, C6 (F-148 with F-152), C7, C8.
