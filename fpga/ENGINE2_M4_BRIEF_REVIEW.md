# Engine 2 M4 brief review (before the M4 builder starts)

Fresh Opus reviewer, 2026-12-20. I read `fpga/ENGINE2_M4_BRIEF.md` and F-120 to F-127 (commit c43d795) against these
sources:
- `core/scld2.js` (read only): `command` 908-942, `drawLetter`/`letter` 664-698, `grab` 586-593, `cursorLetter` 883-897,
  `question` 953-968, the register reads 1082-1100, and the `COMMAND`/`QUESTION`/`STATUS`/`KEEP_*` constants.
- `fpga/rtl/scld2/`: `scld2_front.v`, `scld2_mc.v`, `_seq.v`, `_rom.v`, `scld2_pace.v` (header), and the `r_box` routine
  in `scld2_mc.uc`.
- `fpga/ucasm.mjs` (the format, `COND0`, `SIZE`, `PAGE`, `--random`).
- `fpga/sim/scld2/engine_top.v`, `engine_bench.cpp` (protocol checks, `canWait`, the read compare), and `engine-seq.mjs`
  (the status read 12 clocks after a command; `tightShapes`).
- `fpga/figures/src/scripts/engine_build.mjs` and `fpga/figures/src/w_engine.v`.
- `fpga/ENGINE2_END_REVIEW.md`, the M3a/M3b sections of `budget-by-module.md`, `engine2-core.md`, and
  `tangnano20k.md` (the `ts_rom24k` split).
- `docs/RUNBOOK_FPGA_ADVANCED.md` 7, `docs/OWNER_QUESTIONS.md`, `fpga/SCLD2_CONNECT_BRIEF.md` (its use of the port list),
  and `tests/run.mjs` (the scld2 units' dependencies).
- LeapNext at e72258b, read only: `bank4-text.asm` 453/829/894/932/1835 and `ln_motion.inc` 274. All six citations are
  right.

Marks: **V** read in the file named or measured before, **C** argued from it, **I** opinion. Nothing was built or run. The
board was not touched.

**Verdict: the builder may start (M4-0 to M4-2) with the fixes below, which are in this commit.** There were six
blockers. All are fixed in the brief, and F-121 and F-123 to F-126 are amended. Two items are the designer's: O1, the
limits, before M4-3; O2, command 3's status timing, before M4-6. One record question goes to the owner (item 1 at the
end). None of them holds up the start.

## 1. What holds
- **The command and question codes match JS** (V, `COMMAND`, `QUESTION`, `STATUS`):
  - letter 10, grab 11, cursor letter 3, keyed copy 6; `$80` point, `$81` cell, `$82` screen;
  - status bits busy `$80`, full `$40`, refused `$01`;
  - KEEP_BRIGHT `$10`, KEEP_FLASH `$20` in `p[28]`;
  - 0 is stop; mode 0 and unknown codes are refused, and `status = 0` at every command write.
  - The front's `cmd` is 4 bits, so codes 12 to 14 fit the 16-entry dispatch table at words 16 to 31. `cmd_valid` already
    compares all 8 bits.
- **The bench replay against JS for 10, `$81`, `$80`, 11, 3, 6 and `$82`.** With B6's corrections, the brief's
  descriptions are JS line by line:
  - `$81`: `s16` column and row, the negative and box tests, 8 rows of `!= recPaper`, then ink, paper, flags.
  - `$80`: `s16` x and y, outside gives `{0, 0, 0}`, else `{colour != recPaper, colour, 1}`.
  - Grab: the whole picture, not the window box. Bases `SHAPE_BANK·8K + p[8]·256` are word aligned, and outside pixels
    are 0. The tally is 128 although the pixel reads are not charged, so R will exceed P (reported, as the brief says).
    The reach is 0x6FFFF bytes at most, inside the 17-bit word port.
  - Command 3: `n < 2`, the clipped columns and rows, the wrap, a scroll when `w[8] & $10`, else full and refused. Colours
    and flags come from the window record; KEEP does not apply.
  - Command 6: the key is `p[12] & colourMask`, and no records are copied.
  - `$82`: 9 bytes.
- **1,536 = 1,024 + 512 in exactly 3 block RAMs is real** (V for 2, C for 3):
  - Today's `reg [35:0] mem[0:1023]` measured 2 blocks alone. That is two 1K x 18 blocks side by side, so there is no
    output choice.
  - A 512 x 36 array is one GW2A block in its 512 x 36 shape.
  - One 1,536-deep array may round up to 4. `ts_rom24k`'s single 24K array rounded up to 32K, and the split with a
    registered select fixed it (V, `tangnano20k.md`).
  - The 3 is checked by M4-2's ROM-alone run. **What the brief missed is the cost of the choice** (B1).
- **The sequencer's field rules are sound** (V, `_seq.v`, `ucasm.mjs`):
  - JMP/CALL ignore `cond` today, and `MOVC` is already refused with JMP, CALL and JMPD.
  - BT/BF's `{PC[10:9], K[8:0]}` gives pages 0 to 2. The JMPD table and IDLE stay in 0 to 1,023.
  - `--random` fills `ROM_WORDS` words and checks field coverage, so it grows with the size.
- **The worktree rules follow runbook 7:** the local branch is never pushed; `passed.json`, `times.json` and `stock-cache`
  are copied, never symlinked; the lock path is absolute; `--jobs 3`; pushes come at part boundaries with a rebase on a
  clean tree; conflicts in the three shared files are resolved by keeping both sides. The scope limits are respected: no
  board, no stock RTL, no trace or machine benches, no STATUS.md.
- **The cleanup is gated correctly:** `tests/run.mjs` must be free and the orchestrator must say so, or the cleanup goes to
  the connected stage's C0. Its file list was short by two scripts (I7).
- **Labels:** "Now" is V (M3b's per-module rows add to 1,032; E2_core is 1,144 scaled). Estimates are marked I. Nothing
  estimated is called measured, except the time per Gowin run (M1).
- **D7, D9 and D10** are carried as known differences, with no remedy and `core/` unchanged. That is right for an FPGA step.
  The owner record behind it is item 1.

## 2. Blockers (all fixed in the brief)
**B1. The ROM's output choice is about 36 LUTs and was costed at 0-10, with a limit of 15** (C):
- A 512 x 36 block beside the 1K x 18 pair needs a 36-bit 2-way choice. That is at least one LUT4 a bit, and with the
  module's hierarchy kept, nothing downstream can absorb it.
- M4-2's ROM-alone synthesis would have stopped at once.
- The choice also sits inside the sequencer's loop (ROM output, `ui`, next address, ROM address), which the brief described
  as "no new path". The Fmax ≥ 40 MHz limit still covers it.
- **Fixed:** the `_rom` row now reads 36-40, limit 50. The skeleton's limit carries the designer's margin: 1,550 (B2).

**B2. The final 32-bit choice into `m_wdata` (and `m_be` forced to 1111) was in no row** (C):
- WRL's word and GWB's `GW` must reach the memory port beside `_data`'s word, which is about 32-40 LUTs.
- `_data`'s limit (410, 43 over today) could not take it, and neither could `scld2_mc`'s 60.
- **Fixed:** the choice is placed in `_word` (estimate 185-320, limit 360).
- The skeleton's top estimate is now 1,502, with limit 1,550.
- The E2_core row's "300-575" was the end review's figure, which counted the answer bytes and the status bits inside E2_core;
  this design puts them in the front. Since no hardware is added after M4-3, E2_core complete is the skeleton plus the pace:
  about **1,390-1,620** scaled by the brief's own table, and about 2,090-2,360 with the front (I).

**B3. The frozen port list had no `run` or `start`** (V, `engine_bench.cpp` 133-195, `engine_top.v`):
- The bench checks on every clock that memory and record requests happen only while `dbg_run` is high, and that run rises
  the clock after the write.
- `dbg_tally` starts at `start`.
- Without them, M4-1 would have needed hierarchical references, or a port change after the freeze, which is a stop for
  both briefs.
- **Fixed:** the debug group is `busy`, `run`, `start`, `slot_v`. Also fixed: the bench's `rootp` paths gain a level, and
  `r_hold` is tied to 0 in the bench.

**B4. The ROM's contents, `COND0`, and the ROMPAGE plant.**
- **Contents:** `$readmemh` of one 1,536-line file cannot fill a 512-deep array that starts at 0. **Fixed:** two files,
  `ucode.hex` (unchanged, so its hash is the "same words" check) and `ucode_b.hex`, with both paths made absolute.
- **`COND0`:** the brief said "the old refusals stay", but `COND0` today refuses exactly the targets M4 now allows.
  **Fixed:** it refuses only 1,536 or more. A fall-through past 1,535 is refused, and a changed hash is a stop.
- **ROMPAGE:** the plant "the select uses the unregistered bit 10" makes a combinational loop (ROM output, `addr`, select,
  ROM output), not a clean fault. And at M4-2 no program crosses into page 2, so no plant there could be found. **Fixed:**
  the select is now one clock late. At M4-2 it is found with a test copy of the present program that has one routine
  assembled at 1,024. From M4-4 the real program crosses.

**B5. "Letters target R ≤ P; R > 2P fails" would fail correct 16-colour letters** (C):
- A 16-colour letter's P is ceil(252·16/125) = 33 clocks.
- `r_box` alone is 20 µIs. With dispatch, clip, cell, record read, KEEP, two shades, 8 rows of LDPAT and WRL, the record
  write and DONE, R comes to about 60-80 clocks, at or over 2P = 66. A 256-colour letter comes to about 70-90 against
  P = 65.
- That is why model A's pass rule keeps P ≥ 256.
- **Fixed (F-125):** D11 is expected, and a letter fails only at R > 2P + 256.
- What a program sees: at 1x a letter (about 3 µs) is shorter than the CPU's next parameter writes. Only at 4x/8x can the
  next letter's first `$51` wait on it (C).

**B6. Three places where the brief's text differed from JS** (V, line numbers above):
- (a) **A letter in a covered cell of a clipped box:** JS returns *before* `countGfx`, so there is no tally and no record.
  The brief said "the tally still counted".
- (b) **KEEP's order:** the record's BRIGHT, once merged in, shades **both** ink and paper, not only the record's flag bits.
- (c) **Answers:** JS replaces `answers` at the question's write, sets `aindex = 0` there, and reads `?? 0` past the
  length. A 16-byte store would otherwise show bytes left over from an earlier `$81` after a `$80` or a stock-rule line.
  `aindex` must also be reset at the write, in the front, not by an act, or a CPU `$56` write during the run would be
  lost.
- **Fixed:** 3.5 (a, b). 3.2 (c): the length `alen`, with `aindex := 0` at an accepted question write. New plants LCOVER
  and ASTALE, and hand cases for both.

## 3. Important
- **I1 = O2 (designer, before M4-6): when command 3's `full`/`refused` must be readable.**
  - JS sets them at the write. The engine knows them some tens of clocks later.
  - `engine-seq.mjs` reads `$52` 12 clocks after a write, and compares every bit but busy.
  - At 8x a program's `IN` can follow its `OUT` within about 11 clocks.
  - Choices:
    - (a) **Recommended:** the front holds a `$52` read while `run & cmd == 3` until the status act has fired (one flop,
      a few LUTs). The bench's `canWait` and a D14 cover it.
    - (b) Specify the bits as valid only when busy reads 0, and relax the bench's compare of bits 6 and 0 while the RTL is
      busy. Free in hardware, but a program that reads once without polling sees the wrong value.
  - The brief now says st_full and st_refused (command 3 also refuses for `n < 2` and for an empty window).
- **I2 = O1 (designer, before M4-3): the limits.** The reviewer's numbers keep the designer's margins over the corrected
  estimates. Two points:
  - E2_core's 1,800 stop can only fire if hardware is added after M4-3. The skeleton limit is the real stop.
  - The skeleton is 48 cells over its top estimate, against Gowin noise of about ±90, so a stop is likely if the
    estimates run high. M1's skeleton was 60 over its limit.
  - Keep, tighten or widen; either way, record it in F-123.
- **I3. ANSB's encoding was underdefined:** `bm` was overloaded, and K would carry both an index and an IMM value.
  **Fixed** with a recommended encoding: `ans_bidx = K[3:0]`, source `K[6:4]`, constants through a register.
- **I4. The old engine's units rerun on every `fpga/rtl/scld2` edit until M4-7, through the shared front** (V,
  `tests/run.mjs` 328/331). **Fixed:** the new front inputs are tied in `engine_top.v`'s old branch, and a failure there
  counts as a failing test.
- **I5. End review M1's shifted tight copy** was listed for this step and missing. **Added**, reported, not a stop.
- **I6. The class check:** "each at least 3 on seed 1" cannot hold with the default sequences, which are byte-identical and
  have none of the new kinds. **Fixed:** with the options on.
- **I7. Edit-list gaps:**
  - stuck pages and the M4 notes;
  - at M4-7 only, `m0_build.mjs`, `engine_gowin.tcl` (it names the old modules, V) and `fpga/figures/src/m0/`.
  - **Fixed.** Also added: `docs/FPGA_OVERVIEW.md`/`HANDOFF_FPGA.md` are the orchestrator's; the worktree is made after a
    fetch; the rename commit's hash goes to the orchestrator for the connected stage's worktree.

## 4. Minor
- **M1.** "Gowin runs about 10 minutes each": engine-alone builds took 11-19 s at M3a/M3b (V). Fixed; only the wait for
  the heavy lock is long.
- **M2.** "Page 1's free words (84)": 84 is the total free; where they lie was not checked. Fixed: "in the listing".
- **M3.** KEEPB/KEEPF and `LINV`/`LOVER` could be FL4/FL5 and FL0/FL1 after `LDFL` of `BYTE[P28]`, saving two conditions
  and four flops, if `fl[0]`'s uses in `_mem`/`_data` allow it. A suggestion, recorded in the brief.
- **M4.** D12's "no program can see it" holds except for a CPU write landing between the engine's read and write of the same
  word. Noted. D13 added: `$83`/`$84` are refused by the engine alone; JS answers them.
- **M5.** Letter's held-write marks (JS 697) belong to the watch, which is not built. Noted in 3.5.
- **M6.** The frozen list has no `view_left`/`view_top`/`$5A` out. The display needs none of them in the connected stage,
  but the later stock view will. That is outside these two briefs' freeze; it is noted here for whoever designs it.
- **M7.** An existing race, not M4's: a stock-rule line's `ANSCLR` act resets `aindex` during the run, so a CPU `$56` write
  between the command write and that act is lost (JS resets at the write). The bench steers round it (it reads 400 clocks
  later). M4's questions avoid it by B6(c). The line could take the same front reset later.

## 5. For the owner
1. **Record question (not blocking):** do the simulator's engine times later follow D7, D9 and D10, or stay as they are?
   - `docs/OWNER_QUESTIONS.md` records 4a as accepted ("simulator follows the hardware slowdowns D7/D9/D10").
   - The brief quotes the owner as "leave the simulator as it is now, and just make note of it". That quote is in no doc;
     the similar afternoon answer is about F10's 8x waits.
   - M4 changes nothing in `core/` either way. The orchestrator should record which answer holds.

## Changed by this review
- `fpga/ENGINE2_M4_BRIEF.md`: header, 0, 2, 3.1, 3.2, 3.4, 3.5, 4, 5, 6, 7 (M4-2, M4-3, M4-4, M4-7), 9, 10; marked "review".
- `fpga/DECISIONS.md`: F-121 and F-123 to F-126 amended (appended text; the original wording kept).
