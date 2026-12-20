# Engine 2 M4 brief: LeapNext's commands, the 1,536-word program, the complete engine and the cleanup (for the Sonnet builder)

Designer: fresh Opus, 2026-12-20. Decisions F-120 to F-127 (`fpga/DECISIONS.md`; M4's block is F-120 to F-139, runbook 7).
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
  `git worktree add ../2068-Hardware-IDE-m4 -b m4-wt origin/main` (a local branch, never pushed). Before the first test
  run copy `out/tests/passed.json`, `out/tests/times.json` and `out/stock-cache/` from the main checkout into the worktree's
  `out/` (never symlink `out/`). `--jobs 3` while both builders run. Push at part boundaries only:
  `git fetch origin && git rebase origin/main` with no tracked changes, then `git push origin HEAD:main`. A conflict that
  is only additions from both sides in `tests/run.mjs`, `fpga/DECISIONS.md` or `fpga/figures/budget-by-module.md`: keep
  both. Any other conflict: `git rebase --abort`, report.
- **M4 edits only:** `fpga/rtl/scld2/`, `fpga/sim/scld2/`, `fpga/ucasm.mjs`, `tests/fpga-engine.mjs`,
  `fpga/figures/engine2-core.md`, `fpga/figures/src/w_engine.v`, `fpga/figures/src/scripts/engine_build.mjs`, plus
  **added lines** in `tests/run.mjs`, `fpga/DECISIONS.md`, `fpga/figures/budget-by-module.md`. Never `core/`,
  `fpga/rtl/board/`, `fpga/rtl/stock/`, `fpga/boards/`, `fpga/sim/{trace,machine,board}/`, `docs/STATUS.md`, `site/`,
  `~/Projects/LeapNext`, `~/2068-Leap`. Needing one of them is a stop (report).
- **The simulator is not changed (owner, 2026-12-20: "leave the simulator as it is now, and just make note of it").**
  D7, D9 and D10 are accepted slowdowns of the hardware engine; they are noted in section 9, never "fixed" in `core/`.
  F-70 pacing stays exact. A new place where the hardware is late is a numbered difference, reported, not failed (unless
  section 6 says it is a fail).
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
- **F-126** Tests and planted faults (section 6).
- **F-127** Words: 1,536 is the stop; the LeapNext set comes before 3, 6, `$82`, so a word shortage drops Classic+\*'s
  three, never LeapNext's four.

## 3. The design
### 3.1 Program ROM and sequencer (F-121)
- `scld2_mc_rom`: array A 1,024 x 36 (2 block RAMs, as now) and array B 512 x 36 (1 block RAM); the output chosen by a
  **registered** copy of address bit 10 (the address is registered for the block RAMs; the select is registered in the same
  clock, so the mux is after the RAM outputs, no new path in front of them). Synthesis of `scld2_mc_rom` alone first:
  **exactly 3 block RAMs**, else stuck page (do not infer 1,536 x 36 as one array: Gowin may round it to 4, as `ts_rom24k`).
- `scld2_mc_seq`: PC and the two return-stack entries 11 bits. Field rules (F-87's format, unchanged fields):
  JMP/CALL target `{cond[0], K[9:0]}`: `cond[0] = 1` is now allowed with `K < 512` (targets 1,024-1,535); BT/BF stay
  page-relative `{PC[10:9], K[8:0]}` (pages 0, 1, 2); JMPD target `{K[9:4], cmd}` stays inside words 0-1,023 (the dispatch
  table lives in page 0 or 1); IDLE stays word 1,023.
- `fpga/ucasm.mjs`: the size 1,536; refuses `cond[0] = 1` with `K >= 512`, a BT/BF across a page, a JMPD table outside
  0-1,023; the old refusals stay. Golden vectors: one per new rule (accepted and refused). The present program reassembles
  to the same words 0-939 (the assembler prints the hash of the old and new hex).
- **Placement:** the present program stays where it is; the new routines go into page 1's free words (84) and page 2.

### 3.2 Command codes and the front (F-122, amends F-71)
- `$52` written with 1-8, 10, 11 starts command n (`cmd` = n). `$80`, `$81`, `$82` start a question with `cmd` = 12, 13,
  14. Anything else (0 is stop, as now): refused, as `core/scld2.js` `command()` does. Mode 0: refused, as now.
  `cmd_valid` follows this list as each command's program lands (a command without its program stays refused, so the
  bench's random sequences can be widened kind by kind).
- **Answers:** `ansb` grows from 5 to **16 bytes** (two RAM16, or 16 x 8 flops if Gowin prefers: either is within the
  front's limit). New engine port `ans_bwe`, `ans_bidx[3:0]`, `ans_bd[7:0]` writes one byte a clock. `ans_we` with
  `ans[39:0]` (the present 5-byte answer of commands 7 and 8) stays. `$57` (answer data) reads byte `aindex`, then
  `aindex := aindex + 1` (8 bits, as JS: bytes past 15 read 0). `ans_clr` unchanged.
- **Status `$52` read:** `{busy, full, 5'b0, refused}` (JS `STATUS`: busy `$80`, full `$40`, refused `$01`). The register numbers the front answers stay F-71's (`$41`, `$47`, `$4A`, `$50-$59`); `$5A`-`$5D` are outside M4.
  `full` is set
  by command 3 (engine output `st_full`, a new act, section 3.4) and cleared by any command write, as `status = 0` at the
  top of JS `command()`.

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
| act 27 | LDLC | LINK := RF[d][7:0], LPAP := RF[rb][7:0]; latches `LINV`, `LOVER` from the flags byte in RF[d][15:8] |
| act 28 | WRL | memory write: the expander's word (no OVER) or the OVER choice's word (`LOVER`), byte enables 1111 |
| act 29 | ANSB | `ans_bwe`: answer byte `ans_bidx` := source (bm selects RF byte, `ROWB`, `REC` field or IMM) |
| act 30 | GWB | shift a byte into `GW`; with K[0]: write `GW` as a word at the address in RF[d] |
| act 31 | reserved (one spare) | |
| cond 27 | KEEPB | `p[28] & 0x10` latched at the letter's start (take BRIGHT from the cell's record) |
| cond 28 | KEEPF | `p[28] & 0x20` (take FLASH from the record) |
| cond 29 | KEYHIT | the key compare matched (command 6: skip the pixel) |
| cond 30 | ROWDONE | `ROWB` has 8 bits (256 colours: the second word of the row) |
| cond 31 | reserved | |
`st_full` (command 3) is one more act or a K bit of ANSW: the builder's choice, recorded in the handoff; at most one act.
**More acts, conditions, units or fields than these are a design question (stop and report), not the builder's choice.**

### 3.5 The program (`scld2_mc.uc`)
Routines follow JS line by line, as the present ones do:
- **Command 10** (`letter`, `drawLetter`): window box clip (`col*8 >= width || row*8 >= height`: nothing, no tally), covered
  cell (`COVQ`: nothing, the tally still counted as JS: read JS for the order), old paper from the record (`RRD` to `REC`),
  shade ink and paper (`SHADE` FUNC as records use), then 8 rows: LDPAT, WRL x (2 in 256 colours, 1 in 16 colours); OVER reads
  each word first. Tally `8 * (c256 ? 4 : 2) * (over ? 2 : 1)` by SLOT with K. Record write `(ink, paper, flags & 0x0C)` with
  KEEPB/KEEPF taking the record's bits.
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
| debug | out `busy`, `slot_v[9:0]` |
The bench top `engine_top.v` instantiates `scld2_e2_top` from part M4-1 (its own tally and dumps stay in the bench).

## 5. Parts list and limits (F-123, by F-79)
Cells: Gowin synthesis own cells, LUT + ALU + 6 x RAM16, the per-module report (`engine_build.mjs --engine2`). "Now" is M3b
(V, `budget-by-module.md`). Estimates are I. **E2_core** = `scld2_mc` and everything under it, `scld2_pace` included, PnR-scaled
as before.

| Module | Adders (width) | New registers (flops) | RAMs | States | Now (V) | Added (I) | **Limit** |
|---|---|---|---|---|---|---|---|
| `scld2_mc` (top, decode of acts 26-30, conditions 27-30) | none | LINV, LOVER, KEEPB, KEEPF: 4 | none | none | 21 | 10-25 | **60** |
| `scld2_mc_seq` (PC 11, stack 2 x 11, the ROM select) | PC + 1 (11) | 3 | none | none | 100 | 5-15 | **130** |
| `scld2_mc_rom` | none | select bit 1 | **3 block RAM** (1,024 + 512 x 36) | none | 0 | 0-10 | **15, exactly 3 block RAM** |
| `scld2_mc_alu` (no change expected) | as now | none | as now | none | 449 | 0-20 | **480** |
| `scld2_mc_mem` (the GWB write, the WRL write) | as now | none | none | as now | 95 | 5-20 | **125** |
| `scld2_mc_data` (byte bus for LDPAT, PXU to the key compare) | as now | none | none | none | 367 | 10-30 | **410** |
| `scld2_mc_word` (new: PAT, LINK, LPAP, expander, word compare, OVER choice, ROWB, GW, key compare) | none (compares: 4 x 8-bit or 8 x 4-bit eq, 8-bit key eq) | PAT 8, LINK 8, LPAP 8, ROWB 8, GW 32, count 2: **66** | none | none | 0 | 150-280 | **320** |
| `scld2_pace` (unchanged) | debt (30) | | | | 107 | 0 | not in the skeleton |
| **Skeleton total** (E2_core minus pace, random program) | | about 70 new | 3 block RAM | | 1,032 | 180-400 | **1,480** |
| **E2_core complete** (PnR-scaled) | | | | | 1,144 | 300-575 | **1,800 stop; report against 1,500 and 2,200 (F-67); ALU ≤ 200; Fmax ≥ 40 MHz** |
| `scld2_front` (16 answer bytes, `full`, codes) | aindex + 1 (8, as now) | ansb 11 x 8 more, full 1: about 89 (or 2 RAM16) | none | none | 673 | 30-70 | **760** |

**The rule (F-79):** the skeleton (part M4-3) is built alone first with a random program, nothing pruned (the register count
within about 15% of the list's flops plus M3b's). A module over its limit, the skeleton over 1,480, E2_core over 1,800,
block RAM not exactly 3, or Fmax under 40 MHz, at any Gowin run: stop at that boundary with a stuck page
(`fpga/stuck/M4-<n>.md`); a fresh Opus decides once. The module limits add to more than the totals on purpose: the totals bind.
**Gowin noise:** about ±25 a module, ±90 a total (`budget-by-module.md`): figures are medians of three stamps where the brief
says three.

**Expected outcome (I):** E2_core complete 1,450-1,720 PnR-scaled (end review; middle about 1,560); with the front about
2,180-2,480. Words 1,180-1,420 of 1,536.

## 6. The bench, the units and the planted faults (F-126)
- `fpga/sim/scld2/engine-seq.mjs`: new kinds 10, 11, 3, 6 and questions 12-14 in `generate()`, each behind an option so the
  default output for seeds 1-3 stays byte-identical (hash before and after, in the report). LeapNext-shaped hand cases: a
  line of 64 letters in mode 4 (`bank4-text.asm` 829's parameters), OVER letters over a box, KEEP_BRIGHT/KEEP_FLASH both ways,
  `$81` under the cursor in 16 and 256 colours, `$80` inside and outside the box, a grab across the screen's left and top edge
  (outside pixels 0), command 3 wrapping with and without `w[8] & 0x10`.
- `fpga/sim/scld2/engine-ref.mjs`: the reference answers for the new kinds come from `core/scld2.js` (answers read through `$57`
  in full, 16 bytes, so a stale byte is caught).
- `tests/fpga-engine.mjs`: the parts `unit2`/`plant2` gain the new kinds as their programs land; the class check adds letter,
  letter-over, cell-q, point-q, grab (each at least 3 on seed 1); model A's pass rule for the present kinds stays.
- **Speed (F-125):** for each new kind and mode the bench prints the hardware's time R and the pace P (clocks). **Letters**
  (no OVER, 16 and 256 colours) target R ≤ P; a miss is reported as difference D11 with its figures, not failed; R > 2P is a
  fail (a broken loop). OVER letters, questions and grabs: reported. These figures feed LeapNext's typing speed later.
- **Planted faults (11 new, the 18 old stay):** each a Verilator build with `PLANT_<name>` (and `UCODE_HEX` for microcode),
  found at its expected command and item, and the same sequence passes clean.

| Name | Where | The fault | Part |
|---|---|---|---|
| ROMPAGE | `scld2_mc_rom` | the array select uses the unregistered bit 10 (one word early at the page boundary) | M4-2 |
| LINV | word unit | the inverse flag ignored | M4-4 |
| OVER | word unit | the 3-way choice swaps ink and paper on a match | M4-4 |
| KEEP | microcode | KEEPB takes BRIGHT from the parameter, not the record | M4-4 |
| ROWB | word unit | 256 colours: the row byte takes the second word's half first | M4-4 |
| ANS16 | front | `aindex` wraps at 8 | M4-4 |
| POINTQ | microcode | `$80` outside the box answers the pixel, not zeros | M4-4 |
| GRABOUT | microcode | outside pixels keep the memory byte, not 0 | M4-5 |
| GRAB16 | word unit | 16 colours: the unpack takes the low half for the left pixel | M4-5 |
| FULL | front | `full` not cleared by the next command write | M4-6 |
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
program reassembled (same words); `fpga-ucasm`, `fpga-engine2`, `fpga-engine2-plant` pass; plant ROMPAGE found.
### M4-3. The skeleton (stop at the limits)
3.2 to 3.4 in RTL with the acts and conditions decoded and every new register driven; random program
(`engine_build.mjs --engine2 --random`); **one Gowin synthesis, three stamps, medians**, per-module rows against section 5.
Over a limit: stuck page.
### M4-4. Command 10, `$81`, `$80` (the program)
3.5; bench as section 6; plants LINV, OVER, KEEP, ROWB, ANS16, POINTQ. **Mid review** (a fresh Opus) after this part.
### M4-5. Command 11, then the LeapNext set's measurement
Grab; plants GRABOUT, GRAB16. One Gowin build (three stamps): E2_core and the front with LeapNext's set (V), against the limits.
### M4-6. Command 3, command 6, `$82` (if room)
Only if words ≤ 1,536 and every figure is under its limit after M4-5. Plants FULL, KEY. The **final measurement** (three
stamps, medians): the complete engine's own cells, per-module rows, block RAM, Fmax (section 8). If there is no room: stop
after M4-5, report the shortfall (words or cells), and the three wait for a decision (F-127).
### M4-7. The cleanup (I5), only when `tests/run.mjs` is free
`git status tests/run.mjs` in the main checkout shows no other agent's edits (F10 closed) and the orchestrator says so. Then:
delete `scld2_engine.v` (old), `scld2_rect.v`, `scld2_line.v`, `scld2_point.v`; rename `scld2_e2_top` to `scld2_engine` (ports
unchanged); remove the `ENGINE2` ifdefs (`engine_top.v`, `w_engine.v`, the RTL, `engine_build.mjs`); `unit2`/`plant2` become
`unit`/`plant`; the units `fpga-engine2`/`fpga-engine2-plant` take the names `fpga-engine`/`fpga-engine-plant` (old units removed;
`fpga-engine-ref` kept if it still runs, else removed with its part); `m0_build.mjs` keeps a private copy of the old file list
under `fpga/figures/src/m0/` or is marked history (its build is not rerun). If `tests/run.mjs` is not free when M4-6 ends, M4
closes without M4-7 and the cleanup becomes the connected stage's part C0 (same list).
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

## 9. Known differences (counted and reported; `core/` unchanged, owner 2026-12-20)
D1-D10 as `ENGINE2_BRIEF.md` 12 and F-88 (D7, D9, D10 accepted slowdowns). New: **D11** letters later than the pace (if any,
section 6); **D12** an OVER letter writes its off pixels' old value back (same memory, more port writes; no program can see it).

## 10. Reviews, time, stops
- Brief review (fresh Opus) before M4-0; mid review after M4-4; end review after M4-6 (or M4-7). The builder fixes findings.
- Stops: a limit in section 5; words over 1,536; a test failing twice; a needed edit outside section 0's list; a change to the
  frozen port list; a needed act/condition/unit beyond 3.4. `programs`/`rom-compare` are not touched by M4 (no machine file
  changes): if either changes, stop.
- Time (I): M4-1/2 an evening; M4-3 to M4-5 one to two sessions; M4-6 one session; the Gowin runs about 10 minutes each alone.

## 11. Shared with F10 (runbook 7)
Files: `tests/run.mjs` (added lines; the cleanup's edits only when free), `fpga/DECISIONS.md` and
`fpga/figures/budget-by-module.md` (added lines). The heavy lock: one Gowin build at a time; F10's whole-machine builds and
M4's engine-alone builds queue on the same lock. F10's files (`fpga/rtl/stock`, `fpga/rtl/board`, `fpga/boards`,
`fpga/sim/{trace,machine}`) are never touched by M4.
