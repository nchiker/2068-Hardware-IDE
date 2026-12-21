# Engine 2 M4 brief: LeapNext's commands, the 1,536-word program, the complete engine and the cleanup (for the Sonnet builder)

Designer: fresh Opus, 2026-12-20. Decisions F-120 to F-127, F-130 to F-132 (the mid review's I5, O2 and fixes) (`fpga/DECISIONS.md`; M4's block is F-120 to F-139, runbook 7).
**Reviewed 2026-12-20 (`fpga/ENGINE2_M4_BRIEF_REVIEW.md`):** the blockers are fixed in this text (marked "review"); F-121
and F-123 to F-126 are amended to match. Open item O1 (the limits) is settled (section 5, F-123 amended, 2026-12-20); O2
(command 3's status timing) is settled by F-131 (3.2), and the mid review's I5 by F-130 (3.4), 2026-12-20.
Read first: this brief, `fpga/ENGINE2_BRIEF.md` (the core as built; its sections 4 to 7 still hold unless this brief says
otherwise), `fpga/ENGINE2_END_REVIEW.md` (the later commands' table, I5, M1), `fpga/figures/engine2-core.md`,
`core/scld2.js` (read only: `drawLetter`/`letter` 664-702, `grab` 586-593, `cursorLetter` 889-901, `copyBox` keyed,
`question` 953-968, `command` 908-942), `docs/SCLD2_REGISTERS.md` ("Commands", "Questions"). LeapNext's use, read only:
`~/Projects/LeapNext` `bank4-text.asm` lines 829 (command 10), 1835 (`$81`), 453/894/932 (`$80`, `$81`), `ln_motion.inc` 274
(command 11).

**Why now (owner, 2026-12-20):** LeapNext's commands and the first connected SCLD 2 stage come before F11, to learn early
whether everything fits the Tang Nano 20K. This step gives the **complete engine's own measured size** (V); the connected
stage (`fpga/SCLD2_CONNECT_BRIEF.md`) then measures it inside the machine.

## 0. Rules for this step
- **Worktree (runbook 7, parallel builders):** M4 runs while F10's builder works in the main checkout.
  `git fetch origin && git worktree add ../2068-Hardware-IDE-m4 -b m4-wt origin/main` (a local branch, never pushed; the
  fetch first, so the brief review's commit is in it). Before the first test
  run copy `out/tests/passed.json`, `out/tests/times.json` and `out/stock-cache/` from the main checkout into the worktree's
  `out/` (never symlink `out/`). `--jobs 3` while both builders run. Push at part boundaries only:
  `git fetch origin && git rebase origin/main` with no tracked changes, then `git push origin HEAD:main`. A conflict that
  is only additions from both sides in `tests/run.mjs`, `fpga/DECISIONS.md` or `fpga/figures/budget-by-module.md`: keep
  both. Any other conflict: `git rebase --abort`, report.
- **M4 edits only:** `fpga/rtl/scld2/`, `fpga/sim/scld2/`, `fpga/ucasm.mjs`, `tests/fpga-engine.mjs`,
  `fpga/figures/engine2-core.md`, `fpga/figures/src/w_engine.v`, `fpga/figures/src/scripts/engine_build.mjs`, plus
  **added lines** in `tests/run.mjs`, `fpga/DECISIONS.md`, `fpga/figures/budget-by-module.md`; its own stuck pages
  `fpga/stuck/M4-<n>.md` and handoff/notes `fpga/ENGINE2_M4_*.md`; at M4-7 only, also
  `fpga/figures/src/scripts/m0_build.mjs`, `fpga/figures/src/scripts/engine_gowin.tcl` and a new `fpga/figures/src/m0/`
  (they name the old modules). Never `core/`,
  `fpga/rtl/board/`, `fpga/rtl/stock/`, `fpga/boards/`, `fpga/sim/{trace,machine,board}/`, `docs/STATUS.md`, `site/`,
  `~/Projects/LeapNext`, `~/2068-Leap`. Needing one of them is a stop (report). `docs/FPGA_OVERVIEW.md` and
  `docs/HANDOFF_FPGA.md` are the orchestrator's, from your report (runbook 7: one writer).
- **Until M4-7 the old engine's units run too:** `fpga-engine` and `fpga-engine-plant` depend on `fpga/rtl/scld2`, so every
  edit there reruns them, and the old `scld2_engine` shares `scld2_front`. In `engine_top.v`'s old branch tie the front's new
  inputs to 0. They must keep passing; one failing because of a front change counts as a failing test (two strikes).
- **`core/` is not changed by M4** (no FPGA step edits it). D7, D9 and D10 are hardware slowdowns. They are noted in section 9
  and never "fixed" in `core/` here. F-70 pacing stays exact. A new place where the hardware is late is a numbered difference,
  reported, not failed (unless section 6 says it is a fail). *(Brief review: the designer quoted the owner, "leave the
  simulator as it is now, and just make note of it", but that quote is not in `docs/OWNER_QUESTIONS.md`. The record there
  says 4a was accepted in the morning: "simulator follows the hardware slowdowns D7/D9/D10". The afternoon "simulator stays
  as it is" answer is about F10's 8x waits. M4's work is the same either way. The orchestrator records which answer holds
  for D7/D9/D10 (see the review, owner item 1).)*
- **`scld2_front.v` may now change** (amends F-71's "kept exactly"): answers to 16 bytes, the status bit `full`, the command
  numbers. `scld2_pace.v` stays exactly.
- **Every Gowin build:** `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock <cmd>` (absolute path,
  also in the worktree). One Gowin build at a time in the whole project. Verilator runs are not heavy.
- **No board.** M4 builds no bitstream for the board and never runs `openFPGALoader`. (Board checks of the engine come with
  the connected stage.)
- Commit with `git commit -m ... -- <your paths>`; never `git commit -a`; no force-push. End messages with the attribution
  line the orchestrator gives you.
- Only the impacted tests, once: `node tests/run.mjs --all --jobs 3`. Nobody reruns a passed test. Every first difference is
  printed (command index, parameters, item, expected, got). Two strikes (`fpga/PLAN.md` 2).
- Decision numbers F-120 to F-139 only. One STATUS line per part, in your report (the orchestrator writes `docs/STATUS.md`).

## 1. What M4 builds, and what it does not
**Builds, in this order (the order is the priority; section 7 has the parts):**
1. The program ROM at **1,536 words** (owner accepted: a 1,024-word array and a 512-word array, 3 block RAMs) and the
   sequencer's 11-bit PC.
2. The **joined engine top** (`scld2_e2_top.v`: front + core + pace, ports frozen, section 4) for the connected stage.
3. The **new fixed hardware** for the later commands (the word unit, answer bytes, conditions, acts), built alone in Gowin
   first with a random program (the skeleton, F-79).
4. **LeapNext's set:** command 10 (letter: every letter LeapNext prints), question `$81` (the cursor's cell), question `$80`
   (POINT, PIXEL()), command 11 (GRAB). Matched to `core/scld2.js` by the bench, with plants.
5. **Then, if under the limits:** command 3 (cursor letter), command 6 (keyed copy), question `$82` (screen shape). These
   are Classic+\* only. With them the engine is **complete** (every command and question of `core/scld2.js` but `$83`/`$84`,
   which are sprite logic).
6. The **final measurement**: the complete engine's own cells, three stamps, medians, per-module rows, block RAM.
7. The **cleanup** (end review I5; F-86/F-88): the old engine's four modules deleted, the `ENGINE2` ifdefs gone, the units
   renamed, `scld2_e2_top` renamed `scld2_engine`. **Needs `tests/run.mjs` free** (F10 closed): section 7 part M4-7.

**Not built:** anything outside the engine (display, palette, record RAM, covered map RAM, SDRAM port: the connected stage);
sprites (`$60-$64`, `$83`, `$84`); the watch and the stock view's redraw; the colour operations `$4C-$4F`; the record
access registers `$5B`/`$5C`; any change to `core/`; a remedy for D7, D9 or D10.

## 2. Decisions in short (full rows in `fpga/DECISIONS.md`)
- **F-120** Scope and order as section 1; the cleanup waits for `tests/run.mjs`; worktree per runbook 7.
- **F-121** ROM 1,536 = 1,024 + 512, format rules at 1,536 (section 3.1).
- **F-122** The new hardware: `scld2_mc_word` (new module), acts 26-30, conditions 27-30, front answers 16 bytes with byte
  writes, status `full`, command codes (section 3).
- **F-123** Parts list and limits (section 5).
- **F-124** The joined top `scld2_e2_top` and its frozen port list (section 4).
- **F-125** Speed: letters and questions report their time against the pace; D7/D9/D10 accepted, `core/` unchanged.
- **F-126** Tests and planted faults (section 6; 13 new plants after the review).
- **F-127** Words: 1,536 is the stop; the LeapNext set comes before 3, 6, `$82`, so a word shortage drops Classic+\*'s
  three, never LeapNext's four.

## 3. The design
### 3.1 Program ROM and sequencer (F-121)
- `scld2_mc_rom`: array A 1,024 x 36 (2 block RAMs, as now) and array B 512 x 36 (1 block RAM); the output chosen by a
  **registered** copy of address bit 10 (the address is registered for the block RAMs; the select is registered in the same
  clock, so it lines up with the word in `q`). Do not infer 1,536 x 36 as one array: Gowin may round it to 4 blocks, as
  `ts_rom24k`'s single array did. Synthesis of `scld2_mc_rom` alone first: **exactly 3 block RAMs**, else stuck page.
  *(Brief review, C:)* The 36-bit 2-way choice costs **about 36 LUTs**. Today's 1,024 x 36 needs no choice: it is two 1K x 18
  blocks side by side. A 512 x 36 block beside them does need one, so the module is no longer 0 cells (section 5). The
  choice also sits **inside** the sequencer's loop (ROM output, `ui`, next address, ROM address). That adds about one LUT
  level to the path behind M3a's 47.7 MHz. The Fmax ≥ 40 MHz limit checks it.
- **The contents are two files:** `ucode.hex` (words 0-1,023, 1,024 lines, as now) and `ucode_b.hex` (words 1,024-1,535,
  512 lines), each `$readmemh`'d into its own array. One 1,536-line file cannot be loaded into a 512-deep array that
  starts at 0. `ucasm.mjs` writes both. `engine_build.mjs` makes both paths absolute, and the bench's `UCODE_HEX` gains a
  second define. With this split, `ucode.hex`'s hash is the "same words" check below.
- `scld2_mc_seq`: PC and the two return-stack entries 11 bits. Field rules (F-87's format, unchanged fields):
  JMP/CALL target `{cond[0], K[9:0]}`: `cond[0] = 1` is now allowed with `K < 512` (targets 1,024-1,535); BT/BF stay
  page-relative `{PC[10:9], K[8:0]}` (pages 0, 1, 2); JMPD target `{K[9:4], cmd}` stays inside words 0-1,023 (the dispatch
  table lives in page 0 or 1); IDLE stays word 1,023.
- `fpga/ucasm.mjs`: the size 1,536; refuses `cond[0] = 1` with `K >= 512`, a BT/BF across a page, a JMPD table outside
  0-1,023, and a fall-through past word 1,535. The rule `COND0` changes meaning: a JMP/CALL target of 1,024-1,535 now
  encodes `cond[0] = 1`, and only a target of 1,536 or more is refused. The other old refusals stay. Unwritten words
  1,024-1,535 are IDLE words (`JMP 1023`), as now. `--random` fills all 1,536 words. Golden vectors: one per new rule
  (accepted and refused). The present program reassembles to the same words 0-939: the assembler prints the hash of the
  old and the new `ucode.hex`, and a different hash is a stop.
- **Placement:** the present program stays where it is. The new routines go into the present free words (84 of 1,024;
  where they lie is in the assembler's listing) and into page 2.

### 3.2 Command codes and the front (F-122, amends F-71)
- `$52` written with 1-8, 10, 11 starts command n (`cmd` = n). `$80`, `$81`, `$82` start a question with `cmd` = 12, 13,
  14. Anything else (0 is stop, as now): refused, as `core/scld2.js` `command()` does. Mode 0: refused, as now.
  `cmd_valid` follows this list as each command's program lands (a command without its program stays refused, so the
  bench's random sequences can be widened kind by kind).
- **Answers:** `ansb` grows from 5 to **16 bytes** (two RAM16, or 16 x 8 flops if Gowin prefers: either is within the
  front's limit). New engine port `ans_bwe`, `ans_bidx[3:0]`, `ans_bd[7:0]` writes one byte a clock. `ans_we` with
  `ans[39:0]` (the present 5-byte answer of commands 7 and 8) stays. `$57` (answer data) reads byte `aindex`, then
  `aindex := aindex + 1` (8 bits, as JS `(aindex + 1) & 0xFF`). `ans_clr` unchanged. With RAM16 (one write port), the
  5-byte `ans_we` cannot land in one clock. Flops are the simple choice.
- **The answer's length and `aindex` (brief review; JS 938 and 1096).** JS replaces `answers` with a new array at the
  question's write (3, 11 or 9 bytes; a stock-rule line 5), sets `aindex = 0` at the same write, and reads `answers[aindex] ?? 0`.
  So a byte at or past the present answer's length reads 0, never a byte left over from an earlier, longer answer. The front
  keeps a length `alen` (5 bits; 0 at reset, which replaces `aset`). `ans_we` sets it to 5. An **accepted** write of
  `$80`, `$81` or `$82` sets it to 3, 11 or 9 and sets `aindex := 0` in the same clock, in the front, not by an act. That way a
  `$56` write the CPU makes during the run stands, as in JS. `$57` gives 0 when `aindex >= alen`. The routines still write
  every byte under the length, zeros included (`$81` outside the box).
- **Status `$52` read:** `{busy, full, 5'b0, refused}` (JS `STATUS`: busy `$80`, full `$40`, refused `$01`). The register numbers the front answers stay F-71's (`$41`, `$47`, `$4A`, `$50-$59`); `$5A`-`$5D` are outside M4.
  Command 3 sets `full` and also `refused` (JS `cursorLetter`: `n < 2`, no columns or rows, and full, which is refused
  too), both through engine outputs `st_full`/`st_refused` (one act, section 3.4). Any command write clears them, as
  `status = 0` at the top of JS `command()`. **O2 settled (F-131):** JS has them at the write, the engine at its status act. A front flop `stpend`
  (set by an accepted command-3 write; cleared by the status act with K = 0, by the run's end, by any `$52` write, by reset)
  holds a `$52` read while set, and the status bits are set only while it is set (a status act after a stop does nothing).
  The core gives the front `st_act` (act 31) inside `scld2_e2_top`; the top's ports are unchanged. The program issues the
  status act first, before any write or drawing; the hold is at most 64 clocks (bench line, D14).

### 3.3 The word unit `scld2_mc_word` (new module, F-122)
One new module beside `scld2_mc_data`, so its cells are a row of their own. It works on the 32-bit word in `SW0` (the data
unit's word register) and on the record register `REC` (`{FLASH, BRIGHT, paper[7:0], ink[7:0]}`).
- **PAT[7:0]** (pattern row) loaded from the byte bus by act LDPAT; XOR with `0xFF` when the letter's inverse flag (a
  condition latched at the letter's start, `LINV`) is set.
- **LINK[7:0], LPAP[7:0]** (the letter's ink and paper after `shade`) loaded by act LDLC from RF bytes.
- **Expander** (letter word): 256 colours: lane i (bytes 0-3, little-endian, leftmost pixel in lane 0) is `PAT[7 - (4h +
  i)] ? LINK : LPAP`, h = the word's half of the cell (0 or 1, from the low bit of the word counter); 16 colours: 8 half-bytes
  (the high half is the left pixel, as JS `>> (x & 1 ? 0 : 4)`), pixel j = `PAT[7 - j] ? LINK[3:0] : LPAP[3:0]`.
- **Word compare** (OVER, `$81`): per pixel of `SW0`, `pix == REC.paper` (4 bytes x 8-bit, or 8 half-bytes x 4-bit). Gives
  `EQ[7:0]` (one bit a pixel; 256 colours use bits 3:0).
- **OVER choice** (3-way, per pixel): `on ? (EQ ? LINK : LPAP) : old`. `old` is `SW0`'s pixel (read first). Byte enables stay
  full: an off pixel writes its old value back (the word was read). JS writes nothing for an off pixel: memory content is
  identical; tallies come from the pace, not the port (F-70).
- **Row byte for `$81`:** a 1-bit-a-pixel byte `NEQ` = not `EQ`, gathered left to right: 16 colours, one word gives the whole
  row (8 bits); 256 colours, two words give 4 bits each (shifted in: `ROWB := {ROWB[3:0], NEQ[3:0]}`).
- **Byte packer for command 11:** a 32-bit `GW` shift register taking one byte a pixel (the pixel's colour, 16 colours unpacked
  to a byte 0-15, an outside pixel 0) and writing it as a whole word every 4 pixels (byte enables 1111). The shape bank is
  `SHAPE_BANK` 48 x 8K + `p[8]` x 256: word aligned, so no read-modify-write.
- **Key compare for command 6:** `pix == key` (key = `p[12] & colourMask`, 8-bit or 4-bit) for the source pixel: a skip. The
  source pixel comes from the existing pixel path (`PXU`); 256 colours need the whole byte (`MERGE`'s 8-bit path, as copies).
- **Not in this unit:** addresses (the ALU's adder and `>>3`/`<<3` as now), the record's write (`RWRF`/`RWRR` as now), the
  tally (act SLOT with a constant from K, as now).

### 3.4 Acts and conditions (F-122)
Acts 26-31 and conditions 27-31 are free (`ENGINE2_BRIEF.md` 4.4 and the M3b handoff). M4 may use:
| Code | Name | Does |
|---|---|---|
| act 26 | LDPAT | PAT := byte bus (XOR `0xFF` when `LINV`) |
| act 27 | LDLC | LINK := RF[d][7:0], LPAP := RF[rb][7:0]; latches `LINV`, `LOVER` from the flags byte in RF[d][15:8] (once a letter, F-130) |
| act 28 | WRL | memory write: the expander's word (no OVER) or the OVER choice's word (`LOVER`), byte enables 1111 |
| act 29 | ANSB | `ans_bwe`: answer byte `ans_bidx` := source. Review's encoding: `ans_bidx = K[3:0]`, source `K[6:4]` (RF[d] low byte, RF[d] high byte, `ROWB`, `REC` ink, paper, flags, 6 the pixel of RF[d]'s lane, 7 that pixel is not the cell's paper: F-129, ratified by F-130). `bm` is not reused, and a constant goes into a register first (`CONST`/`IMM`), so K never carries both an index and a value |
| act 30 | GWB | shift a byte into `GW`; with K[0]: write `GW` as a word at the address in RF[d] |
| act 31 | STAT | command 3's status: K[0] full, K[1] refused; also `st_act` to the front, which ends its `$52` hold when K = 0 (F-131) |
| cond 27 | KEEPB | the merged BRIGHT: `scld2_mc_data`'s `pbr` (`pfl[4] ? rec[16] : pfl[2]`) after `LDPFL` of `p[28] & 63` (F-130) |
| cond 28 | KEEPF | the merged FLASH: `pfl_` (`pfl[5] ? rec[17] : pfl[3]`) (F-130) |
| cond 29 | KEYHIT | the key compare matched (command 6: skip the pixel) |
| cond 30 | ROWDONE | `ROWB` has 8 bits (256 colours: the second word of the row) |
| cond 31 | reserved | |
`st_full` and `st_refused` (command 3) are act 31 (STAT) with two K bits (built at M4-3). KEEPB/KEEPF come from the data
unit's PFL, not from word-unit latches (F-130: the word unit has no KEEP flops).
**More acts, conditions, units or fields than these are a design question (stop and report), not the builder's choice.**

### 3.5 The program (`scld2_mc.uc`)
Routines follow JS line by line, as the present ones do:
- **Command 10** (`letter`, `drawLetter`): window box clip (`col*8 >= width || row*8 >= height`: nothing, no tally), covered
  cell (only when the box is clipped, JS 668 `box.clipped && covered[cell]`: **nothing, no tally, no record**, because JS
  returns before `countGfx`; corrected by the review), old paper from the record (`RRD` to `REC`). **The order matters (JS
  `letter` 683-694):** first KEEPB/KEEPF replace flags bits 2/3 with the record's (F-130: `LDPFL` of `p[28] & 63` after the `RRD`, the two
  branches, `LDPFL` of the merged bits, one LDLC after the shade). The resulting BRIGHT then shades **both**
  ink and paper (`SHADE` FUNC as records use) and goes into the record. INVERSE and OVER always come from `p[28]`. Then 8 rows:
  LDPAT, WRL x (2 in 256 colours, 1 in 16 colours); OVER reads
  each word first. Tally `8 * (c256 ? 4 : 2) * (over ? 2 : 1)` by SLOT with K. Record write `(ink, paper, flags & 0x0C)`
  with the merged flags. The stock view's held-write marks (JS 697) belong to the watch: not built, not compared.
- **`$81`** (cell question): 8 rows of read + compare + ROWB, ANSB 0-7; ink, paper, flags (ANSB 8-10); zeros if outside the box.
- **`$80`** (point question): outside the box `{0,0,0}`; else read the pixel (PXU), `{colour != paper, colour, 1}`.
- **Command 11** (grab): 16 x 16 pixels from `x = s16(p0, p1)`, `y = s16(p2, p3)`; outside pixels 0; 64 word writes by GWB; tally
  128.
- **Command 3** (cursor letter), **command 6** (keyed copy), **`$82`** (screen: 9 bytes by ANSB with IMM per mode): part M4-6.
- The word budget (end review, I): LeapNext's four 155-325 words, the three 85-155; total program about 1,180-1,420 of 1,536.

## 4. The joined top `scld2_e2_top` and its frozen port list (F-124)
The connected stage instantiates this module and builds its first parts against it **before** M4 ends (runbook 7: "after M4
commits a frozen port list"). It joins `scld2_front`, `scld2_mc` and `scld2_pace`, as `fpga/sim/scld2/engine_top.v` does
today without the bench pieces (no `dbg_tally`). It is committed in part M4-1 with this port list; **the port list does not
change after M4-1** (a change is a stop for both briefs). At the cleanup it is renamed `scld2_engine` (file and module), ports
unchanged.

| Group | Ports (direction from the module) |
|---|---|
| clock | `clk` (clk_mach, 28.224 MHz), `rst` |
| CPU registers `$41`, `$47`, `$4A`, `$50-$59` (as F-71) | in `cpu_req`, `cpu_we`, `cpu_reg[5:0]`, `cpu_wdata[7:0]`, `bank_in`; out `cpu_ack`, `cpu_wait`, `cpu_rdata[7:0]`, `cpu_hit` (the register is the front's; others are answered outside) |
| state for the display | out `mode[2:0]`, `drawn`, `mode_wr` (one clock when a mode write is performed: clears records outside) |
| records RAM (F-69) | out `r_addr[12:0]`, `r_re`, `r_we`, `r_d[17:0]`; in `r_q[17:0]`; in `r_hold` (the record RAM's clear is running: the front waits commands and `$55`, as for its window sweep) |
| covered map (F-69) | out `c_addr[11:0]`; in `c_q`, `any_cov` |
| memory (F-68) | out `m_req`, `m_we`, `m_addr[16:0]`, `m_be[3:0]`, `m_wdata[31:0]`; in `m_ack`, `m_rvalid`, `m_rdata[31:0]` |
| debug | out `busy`, `run`, `start`, `slot_v[9:0]` |
The bench top `engine_top.v` instantiates `scld2_e2_top` from part M4-1 (its own tally and dumps stay in the bench).
*(Brief review: `run` and `start` were added before the freeze. The bench's protocol checks need `dbg_run` on every clock
(`engine_bench.cpp` 133-195), and `dbg_tally` starts at `start` (`engine_top.v`). Without them, the bench would need
hierarchical references or a port change after the freeze. The machine leaves them unconnected.)* `w_engine.v` measures
`scld2_e2_top` (its own wiring cells, expected about 0, are reported as their own row). `r_hold` is tied to 0 in the
bench. Its wait is tested by the connected stage. The bench's `rootp` paths (`wm`, `refused`) gain the new level of hierarchy.

## 5. Parts list and limits (F-123, by F-79)
Cells: Gowin synthesis own cells, LUT + ALU + 6 x RAM16, the per-module report (`engine_build.mjs --engine2`). "Now" is M3b
(V, `budget-by-module.md`). Estimates are I. **E2_core** = `scld2_mc` and everything under it, `scld2_pace` included, PnR-scaled
as before.

| Module | Adders (width) | New registers (flops) | RAMs | States | Now (V) | Added (I) | **Limit** |
|---|---|---|---|---|---|---|---|
| `scld2_mc` (top, decode of acts 26-30, conditions 27-30) | none | LINV, LOVER, KEEPB, KEEPF: 4 | none | none | 21 | 10-25 | **60** |
| `scld2_mc_seq` (PC 11, stack 2 x 11, the ROM select) | PC + 1 (11) | 3 | none | none | 100 | 5-15 | **130** |
| `scld2_mc_rom` (and the 36-bit output choice, review C) | none | select bit 1 | **3 block RAM** (1,024 + 512 x 36) | none | 0 | 36-40 | **50, exactly 3 block RAM** |
| `scld2_mc_alu` (no change expected) | as now | none | as now | none | 449 | 0-20 | **480** |
| `scld2_mc_mem` (the GWB write, the WRL write) | as now | none | none | as now | 95 | 5-20 | **125** |
| `scld2_mc_data` (byte bus for LDPAT, PXU to the key compare) | as now | none | none | none | 367 | 10-30 | **410 alone; 770 joined with `_word` (F-128)**; M4-6: 412 alone accepted (F-136) |
| `scld2_mc_word` (new: PAT, LINK, LPAP, expander, word compare, OVER choice, ROWB, GW, key compare; **and the final choice of `m_wdata`/`m_be`**: `_data`'s word, WRL's word or `GW`, review) | none (compares: 4 x 8-bit or 8 x 4-bit eq, 8-bit key eq) | PAT 8, LINK 8, LPAP 8, ROWB 8, GW 32, count 2: **66** | none | none | 0 | 185-320 | **370 alone (F-133; was 360); 770 joined with `_data` (F-128)** |
| `scld2_pace` (unchanged) | debt (30) | | | | 107 | 0 | not in the skeleton |
| **Skeleton total** (E2_core minus pace, random program) | | about 70 new | 3 block RAM | | 1,032 | 251-470 | **1,550** |
| **E2_core complete** (PnR-scaled) | | | | | 1,144 | 251-470 (the skeleton's: no hardware is added after M4-3) | **stop over 1,599 synthesis own cells, median (M4-3's 1,499 V + 100; F-128, was O1's PnR-scaled + 100), never above 1,800 PnR-scaled; report against 1,500 and 2,200 (F-67); ALU ≤ 200; Fmax ≥ 40 MHz** |
| `scld2_front` (16 answer bytes, `full`, codes) | aindex + 1 (8, as now) | ansb 11 x 8 more, full 1: about 89 (or 2 RAM16) | none | none | 673 | 85-130 (O1; was 30-70) | **820** (O1; was 760); M4-6: 825 accepted (F-136) |

**The rule (F-79):** the skeleton (part M4-3) is built alone first with a random program, nothing pruned (the register count
within about 15% of the list's flops plus M3b's). A module over its limit (`_data` and `_word`: the pair over 770 in the joined build, or either over 410 / 370 alone; F-128, F-133), the skeleton over 1,550, E2_core over 1,599 synthesis (or 1,800 PnR-scaled; F-128),
block RAM not exactly 3, or Fmax under 40 MHz, at any Gowin run (cells and Fmax on the medians of three stamps, block RAM in
every stamp; O1): stop at that boundary with a stuck page
(`fpga/stuck/M4-<n>.md`); a fresh Opus decides once. The module limits add to more than the totals on purpose: the totals bind.
**Gowin noise:** about ±25 a module, ±90 a total (`budget-by-module.md`): figures are medians of three stamps where the brief
says three.

**Brief review's corrections to this table (C):**
- The ROM's 36-bit output choice: about 36 LUTs. It was in no row; the old limit of 15 would have stopped M4-2.
- The 32-bit choice into `m_wdata` (and `m_be` forced to 1111): about 32-40 LUTs. It was in no row; it is placed in
  `_word`.
- The skeleton limit keeps the designer's margin over the top estimate (+48 on 1,432, so 1,550 on 1,502).
- The E2_core row's "300-575" was the end review's figure. That figure counted the answer bytes and the status bits inside
  E2_core, and this design puts them in the front. Since no hardware is added after M4-3, E2_core complete is the skeleton
  plus the unchanged pace.
- The designer may tighten these before M4-3 (review O1).

**O1, settled by the designer (Opus, 2026-12-20; F-123 amended):**
- Skeleton **1,550 kept**. The top estimate is now 1,498 (M3b's 1,032 V, `_rom` 36 V from M4-2, the other rows 215-430 E).
  F-79's derivation from the step's stop gives about 1,585 (1,800 / 1.0043, less pace 107 V, less noise 100), so 1,550 is
  the strict side. Tighter would stop on an expected result; a stop at 1,550 is the last cheap look at `_word` before the
  program is written on it.
- E2_core complete: **stop over M4-3's E2_core (median, PnR-scaled) + 100, never above 1,800.** No hardware is added after
  M4-3, so more than noise over M4-3 means hardware was added (as F-86 and F-87 did for M2 and M3). This binds before 1,800
  (at most about 1,764), so the stop can now fire.
- `scld2_front` **820** (was 760). The +30-70 missed two items: the 2:1 choice on answer bytes 0-4 (`ans` or `ans_bd`, 40
  bits, one LUT a bit, C) and the wider read choice (16:1 against 5:1, about 8 LUT4 a bit against 3, about +40, C).
  Corrected +85-130 (E) on 673 (V, M1): 758-803; 820 keeps the brief's margin of 17. No total covers the front, so its own
  row is its stop.
- Every other limit unchanged. Cells and Fmax are read on the medians of the three stamps (M4-3, M4-5, M4-6); block RAM
  exactly 3 in every stamp.
- Room: F10's machine (11,550-11,840, V + I) leaves 660-950 under the connected stage's 12,500, less than the engine with its
  front, so no M4 figure moves that grade; these limits act on B against C (the chip). From the expected top (about 2,415
  with the front, E) to the limits (about 2,580) is about 170 cells, about 1.1% of slices (0.61-0.67 a cell, V ratios on E).

**M4-3 stop settled (Opus designer, 2026-12-20; F-128):** accept, no cut, no saving. `_word` read 481 joined (V) over 360, but 349 alone (V); Gowin packs `_data`'s write choice into `_word`'s final choice, so the joined pair (690 V) is 52 smaller than the pair alone (742 V). The joined report binds on the pair (770, the old sum); 360 and 410 bind on the modules alone, rerun once at the final measurement. E2_core complete: stop over 1,599 synthesis (1,499 V + 100), reported PnR-scaled by each build's own ratio. Every other limit unchanged. The builder may start M4-4.

**M4-5 stop settled (Opus designer, 2026-12-20; F-133):** `_word` alone 362 (V) over 360 by 2, the +13 since M4-3 being the ANSB sources 6/7 (F-129, F-130); accept, no cut; the `_word` alone line becomes **370** (362 V + 8), judged once at the final measurement; over 370 stops with no second re-base. No total changes (pair 770, E2_core 1,599). The builder may start M4-6.

**M4-6 stop settled (Opus designer, 2026-12-20; F-135, F-136, F-137):** F-134 ratified (condition 31 `WINLO`; `snib` 8 bits with `WRX` at 1 slot a pixel in 256 colours, as JS charges). The front 825 (V) over 820 and `_data` alone 412 (V) over 410 are accepted, no cut, no saving: both are ratified hardware JS needs, priced low by the designers. E2_core 1,587 and Fmax 44.27 MHz hold on the medians (one stamp 1,600; one stamp 37.5 MHz, carried to the connected stage). **M4's figures from here on (V):** E2_core 1,587, front 825, engine with front 2,416, pair 766, `_word` alone 362, `_data` alone 412, 3 block RAM, 1,399 words. No three-stamp re-measurement at M4's end and no further alone runs. **The cleanup's identity build** (M4-7 or the connected stage's C0): one stamp `11111111`, `ucode.hex` byte-identical, block RAM exactly 3, 0 setup and 0 hold violations, E2_core + front within 90 of 2,359 (V, M4-6 s1); outside that is a stop. The builder goes on to M4-7 (only if `tests/run.mjs` is free) or straight to M4-8.

**Estimate rule (F-136 (4)):** an approved change priced under 20 cells is counted at 3 times its gate count until it is measured, and a module row gets at least its noise (about 25 cells) as margin unless it is meant to fire on noise. M4's measured figures (V) replace this table's estimates: E2_core 1,587, front 825, engine with front 2,416.

**Expected outcome (I):** by this table, E2_core complete about 1,390-1,620 PnR-scaled (the end review's 1,450-1,720 put
front pieces in E2_core). With the front (758-803, O1) about 2,150-2,420. Words 1,180-1,420 of 1,536.

## 6. The bench, the units and the planted faults (F-126)
- `fpga/sim/scld2/engine-seq.mjs`: new kinds 10, 11, 3, 6 and questions 12-14 in `generate()`, each behind an option so the
  default output for seeds 1-3 stays byte-identical (hash before and after, in the report). LeapNext-shaped hand cases: a
  line of 64 letters in mode 4 (`bank4-text.asm` 829's parameters), OVER letters over a box, KEEP_BRIGHT/KEEP_FLASH both ways,
  `$81` under the cursor in 16 and 256 colours, `$80` inside and outside the box, a grab across the screen's left and top edge
  (outside pixels 0), command 3 wrapping with and without `w[8] & 0x10`. Review's additions: a letter into a covered cell
  of a clipped box (nothing drawn, tally 0); a `$81` (11 bytes) followed by a `$80` and by a stock-rule line, each read for
  16 bytes (stale bytes past the length); a command 3 that is full, then another command, then a `$52` read (FULL); a keyed
  copy in 256 colours whose key and some source pixels share their low half-byte (KEY); end review M1's tight copy with the
  destination shifted 2 bytes (its P and margin reported; if it needs a set-up change, report it, do not stop).
- `fpga/sim/scld2/engine-ref.mjs`: the reference answers for the new kinds come from `core/scld2.js` (answers read through `$57`
  in full, 16 bytes, so a stale byte is caught).
- `tests/fpga-engine.mjs`: the parts `unit2`/`plant2` gain the new kinds as their programs land; the class check adds letter,
  letter-over, cell-q, point-q, grab (each at least 3 on seed 1 **with the new kinds' options on**; the default sequences
  have none); model A's pass rule for the present kinds stays.
- **Speed (F-125, amended by the review):** for each new kind and mode the bench prints the hardware's time R and the pace P
  (clocks). **Letters** (no OVER, 16 and 256 colours): R and P printed, a miss is difference D11 with its figures, not failed.
  **D11 is expected, not "if any"** (C): a 16-colour letter's P is ceil(252·16/125) = 33 clocks, and the window box routine
  alone is 20 µIs. Add dispatch, clip, cell, record, KEEP, shade and 8 rows, and R comes to about 60-80 clocks; a
  256-colour letter, about 70-90 against P = 65. That is why model A's pass rule keeps P ≥ 256. The old "R > 2P fails" would
  have failed correct 16-colour letters, so **a fail is R > 2P + 256** (a broken loop). OVER letters, questions and grabs:
  reported. What a program sees (C): at 1x a letter's R (about 3 µs) is shorter than the CPU's next parameter writes. Only
  at 4x/8x can the next letter's first `$51` write wait on it.
- **Planted faults (13 new, the 18 old stay):** each a Verilator build with `PLANT_<name>` (and `UCODE_HEX` for microcode),
  found at its expected command and item, and the same sequence passes clean.

| Name | Where | The fault | Part |
|---|---|---|---|
| ROMPAGE | `scld2_mc_rom` | the select register is one clock late (registered twice), so the first word after a jump between the arrays comes from the wrong array. *(Review: the brief's "unregistered bit 10" is a combinational loop, ROM output to `addr` to the select to the ROM output, not a clean fault.)* It can only be found by a program that crosses arrays: at M4-2 that is a test copy of the program with one present routine assembled at 1,024 (in `fpga/sim/scld2/`), which passes the present seeds clean; from M4-4 the real program crosses | M4-2 |
| LCOVER | microcode | a letter in a covered cell of a clipped box is drawn (the covered test skipped) | M4-4 |
| ASTALE | front | `$57` past the answer's length gives the stored byte, not 0 (`alen` ignored) | M4-4 |
| LINV | word unit | the inverse flag ignored | M4-4 |
| OVER | word unit | the 3-way choice swaps ink and paper on a match | M4-4 |
| KEEP | microcode | KEEPB takes BRIGHT from the parameter, not the record (F-130: the first PFL load drops KEEP_BRIGHT; at M4-4 it was an RTL ifdef) | M4-4 |
| ROWB | word unit | 256 colours: the row byte takes the second word's half first | M4-4 |
| ANS16 | front | `aindex` wraps at 8 | M4-4 |
| POINTQ | microcode | `$80` outside the box answers the pixel, not zeros | M4-4 |
| GRABOUT | microcode | outside pixels keep the memory byte, not 0 | M4-5 |
| GRAB16 | word unit | 16 colours: the unpack takes the low half for the left pixel | M4-5 |
| FULL | front | `full` not cleared by the next command write | M4-6 |
| STOPST | front | `stpend` not cleared by a `$52` write, so a status act after a stop sets `full` (F-131) | M4-6 |
| KEY | word unit | the key compare uses 4 bits in 256 colours | M4-6 |
- Units in `tests/run.mjs` (added lines only while F10 runs): none new before the cleanup; `fpga-engine2` and
  `fpga-engine2-plant` gain the cases (their test lists already include `fpga/rtl/scld2`, `fpga/sim/scld2`, `fpga/ucasm.mjs`).
  If a new file needs a new dependency entry, that line is added, nothing changed.

## 7. Parts, in order (commit and push each when its tests pass; figures into `budget-by-module.md` in the same commit)
### M4-0. Set-up and brief-review fixes
Worktree and `out/` copies (section 0); the brief review's fixes; decision rows stay as written unless the review changes them.
### M4-1. The joined top and the frozen port list
`scld2_e2_top.v` (section 4); `engine_top.v` uses it; the unit runs (no behaviour change: same hashes, all present cases
pass). Commit and push: this is the commit the connected stage waits for. Tell the orchestrator its hash.
### M4-2. ROM 1,536 and the sequencer
3.1; `scld2_mc_rom` synthesised alone (3 block RAM exactly, under the heavy lock); the assembler's new refusals; the present
program reassembled (same words); `fpga-ucasm`, `fpga-engine2`, `fpga-engine2-plant` pass; plant ROMPAGE found with the
crossing test copy (section 6).
### M4-3. The skeleton (stop at the limits)
3.2 to 3.4 in RTL with the acts and conditions decoded and every new register driven; random program of 1,536 words
(`engine_build.mjs --engine2 --random`); **three Gowin runs (stamps), medians**, per-module rows against section 5.
Over a limit: stuck page.
### M4-4. Command 10, `$81`, `$80` (the program)
3.5; bench as section 6; plants LINV, OVER, KEEP, ROWB, ANS16, POINTQ, LCOVER, ASTALE. **Mid review** (a fresh Opus) after
this part.
### M4-5. Command 11, then the LeapNext set's measurement
Grab; plants GRABOUT, GRAB16. One Gowin build (three stamps): E2_core and the front with LeapNext's set (V), against the limits.
### M4-6. Command 3, command 6, `$82` (if room)
Only if words ≤ 1,536 and every figure is under its limit after M4-5. Plants FULL, KEY, STOPST (F-131). The **final measurement** (three
stamps, medians): the complete engine's own cells, per-module rows, block RAM, Fmax (section 8). If there is no room: stop
after M4-5, report the shortfall (words or cells), and the three wait for a decision (F-127).
### M4-7. The cleanup (I5), only when `tests/run.mjs` is free
`git status tests/run.mjs` in the main checkout shows no other agent's edits (F10 closed) and the orchestrator says so. Then:
delete `scld2_engine.v` (old), `scld2_rect.v`, `scld2_line.v`, `scld2_point.v`; rename `scld2_e2_top` to `scld2_engine` (ports
unchanged); remove the `ENGINE2` ifdefs (`engine_top.v`, `w_engine.v`, the RTL, `engine_build.mjs`); `unit2`/`plant2` become
`unit`/`plant`; the units `fpga-engine2`/`fpga-engine2-plant` take the names `fpga-engine`/`fpga-engine-plant` (old units removed;
`fpga-engine-ref` kept if it still runs, else removed with its part); `m0_build.mjs` keeps a private copy of the old file list
under `fpga/figures/src/m0/` or is marked history (its build is not rerun); `engine_gowin.tcl` drops the old modules (or
goes with the old build). Tell the orchestrator the rename commit's hash: the connected stage's worktree rebases onto it.
If `tests/run.mjs` is not free when M4-6 ends, M4 closes without M4-7 and the cleanup becomes the connected stage's part
C0 (same list). Either way it ends with the identity build of section 5 (F-136 (5)), a stop if outside it.
### M4-8. Docs, FPGA note, speed test, three forms; end review
`fpga/figures/engine2-core.md` gains "M4" (what is in the FPGA, block RAM, timing alone, throughput R vs P, what is not designed
or measured). Three forms: the simulator already has every command (unchanged); a Pi 400 runs the simulator (not tried on a Pi
400 with these demos); the FPGA engine is measured alone, not connected. Demo: `demos/scld2-modes.tap` and
`demos/scld2-colours.tap` already exercise command 10 in the simulator; the engine bench's LeapNext line of 64 letters is the
speed test (letters a second at the pace and on the bench). **End review** (a fresh Opus), then M4 closes; remove the worktree
(`git worktree remove ../2068-Hardware-IDE-m4`) once M4's commits are on `main`.

## 8. The measured output (what the orchestrator gets)
- **E2_core complete, PnR-scaled and synthesis, three stamps, medians** (V), per-module rows (`scld2_mc`, `_seq`, `_rom`, `_alu`,
  `_mem`, `_data`, `_word`, `scld2_pace`) and the front's row; block RAM (3 expected); Fmax alone; words used of 1,536.
- Into `fpga/figures/budget-by-module.md` (F-66: numbers only there) as "Engine 2 complete (M4)". The whole machine's item (1)
  is then recomputed by the orchestrator as F9/F10's measured total + E2_core + front + the connected stage's estimate (I):
  the connected stage's build replaces it with V.
- **Words:** program size and the free words; a LeapNext-only figure (after M4-5) beside the complete one.

## 9. Known differences (counted and reported; `core/` unchanged by M4; owner record: section 0's note)
D1-D10 as `ENGINE2_BRIEF.md` 12 and F-88 (D7, D9, D10 accepted slowdowns). New: **D11** letters later than the pace
(expected, section 6); **D12** an OVER letter writes its off pixels' old value back. Memory ends the same and the port
access count equals JS's charge (every word is read and written either way). The only exposure (C) is a CPU write to the
same word between the engine's read and its write (a few clocks). **D13** `$83`/`$84` are refused by the engine alone (JS
answers them; sprite logic is outside M4). **D14** (O2 took the hold, F-131): a `$52` read just after a command 3 waits
until its status is known, at most 64 clocks; the values read are JS's.

## 10. Reviews, time, stops
- Brief review (fresh Opus) before M4-0; mid review after M4-4; end review after M4-6 (or M4-7). The builder fixes findings.
- Stops: a limit in section 5; words over 1,536; a test failing twice; a needed edit outside section 0's list; a change to the
  frozen port list; a needed act/condition/unit beyond 3.4; the reassembled `ucode.hex` not equal to the present one (3.1);
  a skeleton build that prunes a new register (F-79). `programs`/`rom-compare` are not touched by M4 (no machine file
  changes): if either changes, stop.
- **Settle before the part that needs them (review):** O1 (the limits: settled 2026-12-20, section 5) and O2 (command 3's status timing:
  settled by F-131, 2026-12-20). Neither holds up M4-0 to M4-2.
- Time (I): M4-1/2 an evening; M4-3 to M4-5 one to two sessions; M4-6 one session. Engine-alone Gowin runs took 11-19 s at
  M3a/M3b (V, `budget-by-module.md`), plus any wait for the heavy lock behind F10's whole-machine builds.

## 11. Shared with F10 (runbook 7)
Files: `tests/run.mjs` (added lines; the cleanup's edits only when free), `fpga/DECISIONS.md` and
`fpga/figures/budget-by-module.md` (added lines). The heavy lock: one Gowin build at a time; F10's whole-machine builds and
M4's engine-alone builds queue on the same lock. F10's files (`fpga/rtl/stock`, `fpga/rtl/board`, `fpga/boards`,
`fpga/sim/{trace,machine}`) are never touched by M4.
