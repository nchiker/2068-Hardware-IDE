# Engine 2 and the connected stage: Fable review before the fit build (2026-12-21)

Fable reviewer, docs only. Approved by the owner on 2026-12-21 on the case in `fpga/ENGINE2_M4_END_REVIEW.md` ("Fable review?").
No RTL, test, program or other file was edited; no build and no test was run; the board was not touched. This file is the
whole output. Its decision rows (section 7) are **proposals**: the connected stage's Opus designer adopts or refuses each in
F-150 to F-159, and updates `docs/FPGA_OVERVIEW.md` and `docs/HANDOFF_FPGA.md` then (this review decides and measures nothing).

**Marks:** **V** read in the report, log or source named; **C** calculated from V; **E** an estimate built on V figures;
**I** my estimate or opinion; **U** unknown. By F-66 nothing marked E or I here is a fit claim.

**Read:** `CLAUDE.md`, `docs/RUNBOOK_FPGA_ADVANCED.md` (4, 5, 7), `fpga/ENGINE2_M4_END_REVIEW.md`, `fpga/NEXTNANO_METHODS.md`,
`fpga/SCLD2_CONNECT_BRIEF.md` and its review, `fpga/SCLD2_FIT.md` (headings only; its figures are taken as the brief and F-137 quote them), F-46, F-52,
F-92, F-94, F-118, F-120 to F-149, `fpga/figures/budget-by-module.md`, `fpga/figures/engine2-core.md`, every file of
`fpga/rtl/scld2/` that the engine uses, `fpga/ucasm.mjs`, `scld2_mc.uc` (counted, not read line by line), `core/scld2.js`
1081-1198, `fpga/rtl/board/ts_xfer_m.v`, `fpga/rtl/ts_hdmi.v` (header and FIFO), and these existing reports:
`out/fpga/build/engine2_s3/impl/gwsynthesis/engine2_syn_rsc.xml`, `.../impl/pnr/engine2.rpt.txt`, `.../impl/pnr/engine2.tr`
(path 1), `out/fpga/build/f9stamp2/A1B2C3D4/impl/gwsynthesis/ts_syn_rsc.xml`.
**Not possible:** counting LUTs per signal. Gowin's netlist (`engine2.vg`) is encrypted (V), so every LUT split inside a
module below is I. RAM16 and register counts are V.

## 0. Verdict, in order

1. **Do not move the front's arrays to block RAM. Give each array one read port.** The window array first (S1): it costs no
   block RAM, no microcode clock and no change a program can see, saves about **95-120 cells** (E), and it **is** the timing
   change for the s3 path. Block RAM is as scarce as cells (39 of 46 now, 44-48 for the whole SCLD 2 by the brief's own
   section 11, I), and a synchronous engine read costs a clock at each of 106 `BYTE` sites, which the tight copy shapes do
   not have (section 1).
2. **Move the answer store into 2 RAM16** (S2): about **80-110 cells** and 128 flops (E). The front's 207 flops are mostly
   this (128, V).
3. **The largest saving in the machine is not in the engine:** the report's counters and its 38-slot multiplexer
   (`u_x` 527 LUT, V at F9) come down by about **650-800 cells** (E on the F6 lean build's V) with the switch that already
   exists. Programs see nothing. It needs the owner's or designer's yes, because developer report lines read 0.
4. **One timing change, made in C0 and not held back as runbook 5's one change:** the engine's window read index straight
   from K (part of S1). It removes 3 of the 4 LUT levels between the program ROM and the window RAM (V: 10.4 ns of the 26.6 ns
   path). The one Opus change then stays unspent for the machine's own paths, which are the real timing risk.
5. **The stage's own parts are priced low.** Designer 375-760 (I); my reading **710-1,260, middle about 950** (E). The 850
   skeleton limit is likely to fire at C3.
6. **Grade chances (I):** as planned A under 1%, **B about 60%, C about 40%**. With S1-S4 and the join rules of section 4:
   B about 70%, C about 30%. With the report counters off as well: **B about 87%, C about 13%**. A needs about 2,100 cells
   less than any of these and is not reachable without dropping the tape player and the second key pin.

## 1. The front's parameter and window arrays (scope 1)

### 1.1 What is there (V)
- `scld2_front.v`: `pm` 64 x 8 (2 sets x 32 parameters), `wm` 128 x 8 (8 windows x 16 bytes), one synchronous write each,
  **two asynchronous reads each**: the CPU's (`pm[{cur, pidx}]`, `wm[{win, rindex}]`) and the engine's
  (`pm[{romset, p_idx}]`, `wm[{eng_win, w_idx}]`).
- Gowin (`engine2_syn_rsc.xml`, s3): `u_front` 531 LUT, 10 ALU, 207 registers, **48 RAM16** = 829 cells. A RAM16 holds
  16 x 4 bits with one read address, so one read port of `wm` is 16 RAM16 and of `pm` 8 (C): 24 a port, 48 for two. Exact.
- Who reads when (V, `scld2_front.v` 62-71, `core/scld2.js` 1090, 1094, 1096, 1146-1147, 1177):
  - `$55` reads and writes, `$57` reads, `$50`/`$51`/`$53` writes wait while `busy`. `busy = run | (debt > 0)`
    (`scld2_pace.v`), so **`run` is never high in a clock a `$55` access is performed.**
  - `$51` **reads do not wait** (JS `read(pdata)` has no `waitFree`).
  - The engine reads `p_q` and `w_q` only in words it executes, and it executes only while `run` is high (`run_r` is set
    at the edge that ends c0, word 0 runs from c0 + 2, the DONE word clears it; `scld2_mc.v` 50-56).
  - The engine never writes `pm`. It writes `wm` (act 23, the cursor) only while it runs. The sweep runs only when `run`
    is low (a mode write waits for `run`) and commands wait for the sweep.

### 1.2 One block RAM: feasible, and not recommended
**Feasible in the GW2A-18 (I, Gowin's BSRAM modes from memory; a module-alone synthesis would show it):** both arrays fit one
block in true dual-port mode at 8 bits (256 x 8 used of 2K x 8): port A the CPU's reads and `$51` writes, port B the engine's
reads, its cursor writes and both sweeps. The two ports never write one address (the CPU writes `pm` only, port B writes
`wm` only, C on 1.1). Read-during-write never matters: a CPU read would be given one settling clock after any access, and
the engine and the CPU are never reading and writing the same byte in one clock (C on 1.1). Behaviour could be made equal to
`core/scld2.js`.

**Why not:**
1. **The engine's read becomes synchronous, and the address is in the same word as the use.** `p_idx` and `w_idx` are
   K bits of the word that consumes the byte (`scld2_mc.v` 36-37), and K of the word before is taken by its own immediate or
   branch target. So each `BYTE` operand needs one more clock (a stall) or one more word. The program has **106 `BYTE`
   operands and 9 `LDPAT`** (V, counted in `scld2_mc.uc`); a windowed box alone reads 4 window bytes and the colours 3
   (V, `r_box`, `r_cols`). `engine2-core.md` (V) records the copy's tight shapes at **1 and 0 clocks to spare** (P 259,
   R 258; P 242, R 242) and says "anything that adds clocks to the copy's set-up would fail these shapes". A stall a
   `BYTE` adds about 10-20 (E).
2. **Block RAM is not spare.** 39 of 46 after this stage; picture 1's records (+3), the covered map (+1) and sprites take
   the whole set to about 44-48 of 46 (I, `SCLD2_CONNECT_BRIEF.md` 11.1). One block for 100-170 cells is the wrong trade
   while 1.3 gives the same cells for none.
3. **The half measure** (the engine keeps its RAM16 copy, only the CPU's copy goes to a block) saves 144 cells (C: 24
   RAM16) plus about 24 LUT of read choice (I) for 1 block and a one-clock settle on `$51`/`$55` reads. It is correct and
   has no microcode cost, but S1 + S3 below reach 135-175 with no block. Keep it only as the answer if the owner later
   prefers a block to S3's hold.

### 1.3 One read port: the recommendation
**S1, the window array (do it).**
- Front: one read of `wm` at `run ? {eng_win, w_idx} : {win, rindex}`; its byte goes to both `w_q` and the `$55` read.
  A new internal port `w_widx` (the write index) feeds the write address: `wa = sweeping ? sweep : w_we ? {eng_win, w_widx} : {win, rindex}`.
- Core: `assign w_idx = k[3:0]` (no act decode) and `assign w_widx = rb`. The program and `ucode.hex` do not change
  (`WWR reg, idx` already puts the index in `rb`, V `ucasm.mjs`; 11 uses).
- `scld2_e2_top`'s frozen port list is untouched: both are wires between the front and the core inside it (F-124 freezes the
  top's ports only, V).
- **Equal to JS, with no new difference (C on 1.1):** a `$55` read is acknowledged only with `busy` low, so `run` is low
  and the port carries the CPU's address in that same clock, asynchronously as now; the engine reads only with `run` high.
  `cpu_rdata` while `cpu_wait` is high is not taken (the front's contract, brief 3.1).
- **Gain:** 16 RAM16 = **96 cells (C on V)**, plus the engine-side 8:1 read choice, about 20-30 LUT (I; the s3 report shows
  it as a LUT, a MUX2_LUT5 and a MUX2_LUT6 a bit), less 7 address LUTs counted at 3 times by F-136 (4)'s rule (21):
  **about 95-120 (E)**. Slices about 60-75 (0.61 a cell, the engine's own V ratio: 1,513 slices for 2,493 cells).
- **Risk:** low. One mux and one port; no state added.
- **Test cost:** units `fpga-engine2` and `fpga-engine2-plant` once (the bench compares every `$55` read and every window
  record with JS already; plant CURSOR covers the write index). One three-stamp engine build (45 s a stamp).

**S3, the parameter array (optional: it adds a numbered difference).**
- The same shape: one read of `pm` at `run ? {romset, p_idx} : {cur, pidx}`, and a `$51` **read** waits while `run` is
  high (`hold` gains `rd & is51 & run`), a hardware-only wait like the mode write's `wait_run` (V, line 66).
- **Values are equal to JS; timing is not:** JS answers a `$51` read at once while the engine is busy. The wait is never
  longer than a `$51` write would wait in JS at that moment (`run` implies `busy`). It would be difference **D16**. Whether
  LeapNext or Classic+\* ever reads `$51` while a command runs is U (not searched; the designer greps before adopting).
- **Gain:** 8 RAM16 = 48 (C) + about 16 LUT of read choice (I) less the address mux and the hold term at 3 times (about 24):
  **about 40-55 (E)**. It adds one LUT level to the parameter read, which today has none; the parameter path has the room
  the window path lacks (it is not among s3's reported worst, V), but the build must show Fmax at or above 40 MHz in every
  stamp.
- **Risk:** low for the hardware; the bench must excuse the new hold as it does D14's (bench only).
- If the designer refuses D16, `pm` stays as it is. Do not solve it with a block RAM.

## 2. Every other saving, ranked (scope 2)

Cells are synthesis own cells (LUT + ALU + 6 x RAM16). "Risk" is to behaviour equal to JS and to timing; "test cost" is what
must run once. Additions under 20 cells are counted at 3 times (F-136 (4)).

### 2.1 The engine and its front

| # | Saving | Cells | Mark | Risk | Test cost |
|---|---|---|---|---|---|
| S1 | `wm` one read port, read index from K (1.3) | **95-120** | 96 C, rest I | low | the two engine units, one engine build |
| S2 | Answer store `ansb` 16 x 8 from 128 flops to 2 RAM16; `ANSW` (one use, the line's answer) becomes five `ANSB` words; the 40-bit `ans` bus and the 2:1 choice on bytes 0-4 go | **80-110**, and 128 flops | E (40 C by F-123 O1 (3), 64 C by its "8 LUT4 a bit", enables about 16 I, less 12 for the RAM16 and the strobe) | low to medium: program change of about 8 words (136 free, V); the line's answer lands about 7 clocks later (lines are D7, reported not failed) | the two engine units (plants ASTALE and ANS16 stay valid); `ucode.hex` changes, so F-136 (5)'s identity build becomes the measured build of section 7 |
| S3 | `pm` one read port with a `$51` read hold while `run` (1.3) | **40-55** | 48 C, rest I | low; new difference D16 | the two engine units, the bench's excuse for the hold |
| S4 | F-128 (6) as written: nibble-shared compares (`eq8` = AND of two 4-bit compares: 12 comparators for 16, about 16 ALU fewer) and one lane choice for the expander and OVER | **40-70** | I (the designer's; not re-derived, the netlist is closed) | low | the two engine units (plants OVER, KEY, ROWB) |
| S5 | `rf_needed = ... (act == 8) & ~c256` (end review I4) | 0 | C | none found; halves the port accesses of a 256-colour keyed copy (4 to 2 a pixel after the barrier read is counted, V end review) | the two engine units; it is a bandwidth fix for SC4, not a cell saving |
| S6 | ROWDONE (condition 30) and `rtog` removed (end review N7; 0 uses in the program, V counted) | 2-4 | I | none | with any edit of `_word` |
| no | The ALU's operand and FUNC choices (`_alu` 474 V): FUNC EDGE and EDGED have 2 uses each, SHR2 8 (V, counted) | 10-30 each | I | medium: each costs program words and clocks in set-up, where the copy has none | not worth it |
| no | `scld2_pace` (107 V): narrowing the 30-bit debt | 10-20 | I | high: the negative end must stay exact for late commands | no |
| no | Block RAM for the arrays; a synchronous `BYTE` read | 100-170 | E | clocks, block RAM (1.2) | no |

**S1 to S4 together: about 255-355, middle about 300 (E). Engine with front 2,416 (V) to about 2,060-2,160 (E)**, about
155-215 slices or 1.5-2.1% of the chip, and 128 flops fewer. F-137 (5) priced the same area at "under 1%"; it missed S1 and
counted S2 as its 2:1 choice only.

### 2.2 The connected machine's own parts (V at F9: `f9stamp2/A1B2C3D4`, synthesis 11,069)

| # | Saving | Cells | Mark | Risk | Test cost |
|---|---|---|---|---|---|
| M1 | **Report counters off** (the third group of the `LEAN` switch only; tape and the second key pin stay). `u_x` is **527 LUT** (V; 38 slots x 40 bits, one LUT for about two value bits); it was 341 at F6 and 140 with 17 of 22 slots zero (V). `g_full.u_st` 136 (V), four samplers about 88 (V at F6), the SDRAM port's and engine's counters about 155 (C at F6) | **650-800** | E (670 C on V at F6; `u_x` has grown by 186 since) | low for programs (none sees it). The developer's lines RD, WR, REF, GAP, LATE, AUD, PEAK and the HD lines read 0; board checks that read them need the full build | one build; the lean build's function was never run (U, budget file "Not measured"), so one board load with the stock boot check |
| M2 | HDMI: the five parallel ECC generators made serial (the packet already leaves two bits a clock), and the 4 x 32 sample FIFO, now 32 RAM16 = 192 cells (V) read as four copies | **300-400** | I (the first Fable review's figure; the 192 is V) | medium: sound over the cable; the JS reference bench catches ECC errors | `ts_hdmi`'s unit, one build, one owner listening check |
| no | Tape player (659 V), second key pin (about 365 V at F6) | 1,020 | V | they remove functions; pin 71 is the end user's keyboard route | not a saving, an owner cut |

**Order if room is needed:** S1, S2 (before the fit build, in C0), S4, S3, then M1 (owner or designer yes), then M2 only
after a measured B over about 92% slices or a C.

## 3. The s3 timing path: one change (scope 3)

**The path (V, `engine2_s3/impl/pnr/engine2.tr` path 1):** 26.62 ns of data path, 21 levels, 37.5 MHz.

| Segment | Arrives (ns) | Cost (ns) | What |
|---|---|---|---|
| ROM array B clock to output | 7.589 | 2.26 | block RAM |
| to the window RAM's read address | 18.018 | **10.43** | **4 LUTs and 5 nets**: `u_data/dirty_s5`, `u_front/n731_s1`, `w_idx_Z_3_s2`, `w_idx_Z_2_s0`: the act-23 decode and the `w_idx` choice `(act == 23) ? rb : k[3:0]` |
| RAM16 read and its 8:1 choice | 19.914 | 1.90 | `wm` |
| operand B choice | 23.444 | 3.53 | 4 LUTs (`BYTE`, then `bm`) |
| 20-bit add | 26.763 | 3.32 | the carry chain, bits 5 to 19 |
| result choice | 29.824 | 3.06 | 4 LUTs |
| zero test into `z` | 31.950 | 2.13 | 2 LUTs |

**The change: `w_idx = k[3:0]`, with the write index on its own wire (S1).** The read address then has one LUT (the
`run` choice of S1) where it has four. Expected (E): the 10.43 ns segment falls to about 4-5 ns, the path to about 20-21 ns
(about 48 MHz), and the stamp's Fmax becomes that of the next path class, about 44 MHz as in s1 and s2 (V). If
`dirty_s5` turns out to hold the ROM's A/B output choice (I cannot see inside it), one more LUT stays and the gain is about
5 ns, not 6.

**Is it the same change as (1)?** Yes, in the one-read-port form: S1 is one edit that saves the 16 RAM16 and shortens this
path. It is **not** the block-RAM form: a registered window or parameter read would cut the path more, but costs the clock
of 1.2.

**Not chosen:** the flag `z` taken a clock later (saves about 2 ns at the end of the path, costs 20 flops or moves every
`BT Z` by a clock); one 2K-word ROM array to drop the output choice (a fourth block RAM); a registered `BYTE` read (1.2).

**When:** in C0, with S1, before the fit build, measured on three stamps with **Fmax at or above 40 MHz in every stamp**
(not the median only). It is an improvement made whatever the fit build says (as F-92 (3) was), so it does **not** spend
runbook 5's one Opus change.

## 4. The connected stage's parts, priced (scope 4)

### 4.1 The rest of the stage: designer 375-760 (I); this review 710-1,260, middle about 950 (E)
The record so far (V): F8's hooks 75-135 estimated, 217 built; F9's DMA front 170-240, then 384, then 471; `ts_xfer_m`
"about 100", 341, now 527; M4's three misses (F-136 (4)). Small glue has run 2 to 4 times low every time. Re-priced part by
part, with what the designer's row leaves out:

| Module | Designer (I) | This review (E) | What the low figure leaves out |
|---|---|---|---|
| `scld2_regs` | 50-90 | **120-180** | the read choice over about 10 registers x 8 bits (30-40); the palette loader's `defaultColour` (a 16 x 24 table and two scale tables, 30-40); entry and part stepping with the `$43` 3:1 read; the `$66`/`$67` capture |
| `scld2_disp` | 150-300 | **220-360** | NextNano's layer 2 is 146 (V) with no fetch sequencer of its own (its SDRAM wrapper holds the word); ours adds the fetch machine, two line-store address choices, the unpack for 4 modes (a 4:1 byte and an 8:1 half-byte pick), pixel doubling, the late counter |
| palette and doubler | 15-40 | **40-80** | the 24-bit stock-or-palette choice alone is 24 LUT; the 16-colour stock table stays beside it; 5 more bits through the doubler's pipeline |
| `scld2_rec` | 20-40 | **50-90** | three 1K x 18 blocks need an 18-bit 3:1 output choice (18-36) unless Gowin folds it; the address and zero-data choice for the clear (about 30) |
| SDRAM clients, slot order | 80-160 | **160-300** | a fourth and fifth requester on the port's job choice (21 address bits and 32 data bits wider), the word return, the priority; F9's port is 247 cells and 429 registers for two users (V) |
| `ts_gw` hook, mapper window, the wait, 1x rule, wiring | 60-130 | **120-250** | the wait is not designed (O1: a stretched I/O T-state before the take, with `ts_irq`'s pause); F8's hooks were 217 (V) |
| **Skeleton** | **375-760** | **710-1,260** | |

**The 850 limit is likely to fire at C3.** That is the limit doing its job, but the stage's expected figure should be stated
on these rows now, not after the stop.

### 4.2 The whole figure
| | Low | Middle | High | Mark |
|---|---|---|---|---|
| F10's machine (F9 11,270 V + 280-570 I) | 11,550 | 11,700 | 11,840 | V + I; F10 has no measured figure yet |
| Engine with front | 2,416 | 2,416 | 2,416 | V |
| The rest of the stage (4.1) | 710 | 950 | 1,260 | E |
| **As planned** | **14,680** | **15,070** | **15,520** | E |
| With S1-S4 (about 300) | 14,380 | 14,770 | 15,220 | E |
| With M1 as well (about 700) | 13,680 | 14,070 | 14,520 | E |

**Slices.** F-137's "cells x 0.61-0.67" overstates the top. The 0.67 is the F9 machine alone at 73% (7,597 / 11,270, V),
which is rich in registers. What is **added** is poor in registers and packs tighter: the engine alone is 0.61 (1,513 slices
for 2,493 cells, 690 registers, V), and M0's 5,010 added cells took about 2,460 slices, **0.49 a cell** (C: 14,544 cells at
86% = about 8,917 slices, less the F7 machine's 6,457, V; an island, so the easy case). On F9's measured 7,597 slices plus
3,370-3,800 added cells at 0.49-0.62: **about 9,250-9,950 slices, 89-96%, middle about 92% (E)**. With S1-S4: about 90%.
With M1 too: about 85-87%, the only case inside what has been seen to place (NextNano 85%, M0 86%, V).

### 4.3 Timing: the machine's paths bind, not the engine's
- The engine alone is 44 MHz (37.5 on s3, V). The machine's own `clk_mach` Fmax is already 33.3-37.1 MHz (V, F7, F8), and
  the worst slack is on the `clk_mach` to `clk_sd` crossing: 1.24 / 1.50 / 1.63 ns at 73% slices, and 0.18 ns in one stamp
  before F-92 (V). F10 adds its two 4x paths (F-118). At about 92% slices routing gets slower; a loss of 10% of an 8.86 ns
  crossing is 0.9 ns, which is the whole margin over the 0.3 ns rule (C on V; how much is lost is U).
- The stage adds **new signals to exactly that crossing**. Three join rules keep them from becoming the worst path (all C
  from the RTL):
  - **J1. The engine's memory request crosses only through `clk_mach` flops.** `m_req`, `m_addr`, `m_be` and `m_wdata`
    are combinational from the ROM word, the register file and the word unit (`m_addr = rf[d][19:3]`; `m_wdata` runs
    through the expander and OVER choice; V `scld2_mc_mem.v`, `_word.v`). The client's job register (the brief's 53 flops)
    is therefore needed for timing; it must not be optimised into "the engine holds its request anyway".
  - **J2. `m_ack` and `m_rvalid` come from `clk_mach` flops with at most one LUT.** `m_ack` runs on into `stall`, the
    sequencer's address choice and the ROM's address pins in the same clock (V `scld2_mc_mem.v` 33-35, `_seq.v` 30). The
    natural form is `m_ack = ~job_full`.
  - **J3. `cpu_rdata` is registered once in `scld2_conn` before `gw_q`**, if O1's hold gives at least one clock between
    the request and the take (at 1x a T-state is 8 clocks). The front's read is a 13-way choice behind a RAM16 read; F10's
    `rd_q` into T80's `DI_Reg` is already a thin path (F-118). 8 flops.

### 4.4 The chances (I: judgment, not arithmetic)
| Case | A | B | C | Why |
|---|---|---|---|---|
| As planned | under 1% | about 60% | about 40% | about 92% slices is past anything seen to place; C from timing after the one change about 25%, from two stamps not placing about 15% |
| S1-S4 in C0, J1-J3 in the join | under 1% | about 70% | about 30% | about 90% slices; the new crossing paths start from flops; the one change is still unspent |
| and M1 (report counters off) | under 1% | **about 87%** | **about 13%** | about 85-87% slices, beside NextNano and M0 |

**A is not reachable:** it needs 12,500 cells and 80% slices; the best case above is about 13,700. Only the full lean build
(no tape player, no second key pin) gets near, and that is a different machine.

**What moves it, in order of weight:** (1) F10's measured figure (U until its build); (2) the skeleton measured at C3
(a spread of 550 cells); (3) the crossing paths (J1-J3 and how F10's 4x paths place); (4) M1; (5) S1-S4. The engine's own
size no longer decides the grade either way, but S1-S4 are free of schedule cost and M1 is one switch.

## 5. Earlier decisions to revisit with the measured figures (scope 5)

| Decision | Finding | Recommendation |
|---|---|---|
| **F-46, the slot rule** (one non-CPU job a T-state, 12-clock jobs, the CPU never waits) | Not a cell problem. It is why the connected engine is slower than the pace (SC4: about 85 words a line in mode 4). A second job in a T-state with no CPU access would raise that, but it adds logic on the crossing that 4.3 calls the binding path | **Keep as it is for stage C.** Revisit at F12 with the burst controller, as the first Fable review said. Do S5 now: it halves the keyed copy's port use for 1 LUT |
| **Report plumbing** (`ts_xfer_m`, `ts_report`, `ts_stats`) | `u_x` 527 + `u_rep` 728 + `u_st` 136 + samplers = about 1,500 of 11,069 (V). `u_x` grows with every step's report lines (341, 467, 527) | **M1.** And at C6 build **one more stamp with the counters off** as a measured projection row, not a graded one: the owner's "make room" question then has a V figure. Stop adding 40-bit slots: a new report value shares a slot or is read through the screen dump's path |
| **F-52, our own HDMI encoder** | 1,042 + 312 for the three encoders (V) against NextNano's 956. The 32 RAM16 of the FIFO are the same mistake as the front's arrays (one array, several read addresses) | **Keep ours.** M2 only after a measured need: it costs an owner listening check |
| **The engine's design** (F-80, microcode) | Sound. 1,587 against the old 4,348 (V). The largest module is now `_word` (523 joined, V), not the ALU | **Keep.** No further ALU work. No block RAM for the front (1.2). S1-S4 are the last cheap cells in it |
| **F-136 (5), the identity build for C0** | S2 changes `ucode.hex`; S1-S4 change logic | Replace it with a **measured** three-stamp build with its own stop (section 7, P-5) |
| **F-137 (2), slices at 0.61-0.67 a cell** | The top ratio does not apply to added logic (4.2) | Quote **89-96%, middle about 92% (E)** as planned, and the M0 marginal ratio as its source |
| **F-146, the skeleton at 375-760 and 850** | Low by the pattern F-136 (4) names | Re-price on 4.1's rows before C3; limits about 15% over each top (`scld2_regs` 210, `scld2_disp` 410, palette 90, `scld2_rec` 100, SDRAM 340, hooks 290; skeleton 1,300 with the total binding) |
| **F-143 / F-146, the palette in 2 block RAMs** | The pixel side needs 24 bits in one read and `$43` reads back all 8 bits of each part (JS). An 18-bit true dual-port block would drop colour bits and differ from JS | **Keep 2 blocks.** Do not try 6-6-6 |
| **F-148, the graded rule** | Sound. Its one Opus change should not be spent on a path that is known today | S1 goes in before the fit build (section 3) |

## 6. What I am unsure of
- Every LUT split inside a module (the netlist is closed). S1's 96, S3's 48 and the flop and RAM16 counts are firm; the rest
  could be half or one and a half times what I say.
- Whether Gowin maps a 16 x 8 array with one write and one asynchronous read to exactly 2 RAM16 (it did so for `pm` and
  `wm`, V; expected, I).
- The chances in 4.4. Nothing of ours has been placed above 86% slices, and that build was an island.
- F10's figure. Everything in 4.2 moves with it.
- Whether any ROM reads `$51` during a command (S3).

## 7. Proposed decision rows (for the connected stage's designer; numbers are placeholders)

| Proposal | Text | Why |
|---|---|---|
| P-1 | **The front's window array has one read port, shared by `run`; the engine's window read index is `k[3:0]` and the write index is its own wire (`w_widx = rb`).** Inside `scld2_e2_top`; the frozen port list, the program and `ucode.hex` unchanged. No block RAM for `pm` or `wm`. No difference from JS | 16 RAM16 (96 cells, C on V) and about 20-30 LUT (I); removes 3 of the 4 LUT levels between the ROM and the window RAM on s3's worst path (V `engine2.tr`); a `$55` access is never performed while `run` is high (V) |
| P-2 | **The answer store is a 16 x 8 RAM16 array written one byte a clock; `ANSW` becomes a strobe that sets the length to 5 after five `ANSB` words; the 40-bit `ans` port between core and front is removed.** Program about +8 words | about 80-110 cells and 128 flops (E); the line's answer about 7 clocks later, inside D7 |
| P-3 | **(Optional, the designer's or owner's call.) The parameter array has one read port shared by `run`; a `$51` read waits while `run` is high: difference D16** (values equal; the wait is never longer than a `$51` write's in JS) | about 40-55 cells (E); refused if any ROM reads `$51` during a command and cares about the time |
| P-4 | **S4 (F-128 (6)), S5 (`rf_needed` for WRX only in 16 colours) and S6 (ROWDONE and `rtog` removed) are built with P-1 and P-2 in C0** | 40-70 (I), a bandwidth fix, 2-4 |
| P-5 | **C0's build is a measured build, not an identity build (amends F-136 (5)):** three stamps, medians; engine with front at or under **2,260**, or **2,220** if P-3 is adopted (expected about 2,105-2,205 without P-3 and 2,060-2,160 with it; a stop above), block RAM exactly 3, words at or under 1,536, **Fmax at or above 40 MHz in every stamp**, 0 violations; the two engine units pass once. This build does not spend runbook 5's one Opus change | the changes are logic; the limit is the measured baseline (2,416, V) less about half to two thirds of the expected saving, so it fires if the savings do not appear |
| P-6 | **Join rules J1-J3 (4.3) are part of C4's design:** the engine's request and the display's cross only through `clk_mach` flops; `m_ack` and `m_rvalid` come from flops with at most one LUT; `cpu_rdata` is registered once before `gw_q` | the machine's worst slack is on that crossing (1.24-1.63 ns at 73% slices, V) |
| P-7 | **The skeleton is re-priced before C3 at 710-1,260 (E) with the limits of section 5's F-146 row; the stage's expected figure is 14,680-15,520 cells and 89-96% slices as planned (E), about 300 cells less with P-1 to P-4** (amends F-137 (1), (2) and F-146) | the estimate pattern of F-136 (4), applied before the stop instead of after |
| P-8 | **C6 builds one more stamp with the report counters off (the third group of `LEAN`), reported as a projection row and not graded; whether the default build drops the counters is put to the owner with that figure** | the largest room-maker is in the report (`u_x` 527 LUT, V), about 650-800 cells (E), and it is a switch that exists |
| P-9 | **Not done now:** block RAM for the front's arrays, a synchronous `BYTE` read, any ALU or pace change, a second non-CPU job a T-state, the HDMI trim (M2 waits for a measured need), an 18-bit palette | sections 1.2, 2.1, 5 |
