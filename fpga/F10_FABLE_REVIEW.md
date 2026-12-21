# F10 4x read path: Fable review after F-119 failed (2026-12-21)

Fable reviewer, docs only. Approved by the owner's standing rule (a Fable review when an Opus review makes the case); the case is
in `fpga/stuck/F10-2.md` ("Fable review if the change fails") and its condition is met (F-119 built as decided, three stamps fail).
No RTL, test or other file was edited; no build and no test was run; the board was not touched. This file is the whole output.
Its recommendations are **proposals**: a fresh Opus designer adopts or refuses each as a decision row, and the owner answers what
section 4 sends to the owner.

**Marks:** **V** read in the report, log or source named; **C** calculated from V; **E** estimate built on V; **I** my inference;
**U** unknown. Nothing marked E or I is a fit or timing claim (F-66); only three stamps decide.

**Read:** `CLAUDE.md`; runbook 5-7; `fpga/stuck/F10-2.md`, `F10-3.md`; `F10_BRIEF.md` (2, 8, 12, 14), `F10_MID_REVIEW.md`,
`F10_8X_PLAN.md` (5), `F10_CACHED8X_PLAN.md` (rule rows); F-94 to F-119; the f10 tree's `ts_machine.v`, `ts_doors.v`,
`ts_sdram_port.v`, `ts_board_mem.v`, `ts_mem.v`, `ts_speed.v`, T80 patch 0003; the three timing reports that exist
(`out/fpga/build/ts/impl/pnr/ts.tr`, `out/fpga/build/f10stamp/A1B2C3D4/...`, `.../11112222/...` in the f10 tree).
**Not possible:** re-reading the TOP=2 reports. All three report folders now hold the **TOP=1 trial** (V: each folder's
`ts_machine.v` line 76 says `.TOP(1)`, files dated 02:44 to 02:47); the TOP=2 reports were overwritten. The TOP=2 figures below
are the stuck note's (V there); the path geometry is read from the TOP=1 reports, which hold the same paths.

## 0. Verdict, in order

1. **4x can be kept. The cause is wire length, not logic, and one small change removes it:** the doors store the **raw byte**
   in their own registers at the take tick and decode it **after** the register ("capture first, decode later"). Every doors
   register still loads on the same tick as today, so nothing moves in time at any speed. Cost **+20 registers, 0 to +10
   cells** (E). Expected slack on the doors' endpoints **+1.9 ns or better** (I, from T80's `DI_Reg`, the same shape, V
   +1.92 / +1.96 / +2.57); expected whole-design worst setup about **+0.8 to +1.5 ns per stamp, median about +1.3** (I), set
   by other paths. U until three stamps are built.
2. **The 2x fallback as built is incomplete, and that is why TOP=1 failed.** `TOP` reaches only `ts_speed`; the port's `f4_m`,
   the fast go and `fq_on` stay in the netlist, so Gowin still times the 4x path. Give the port the same parameter
   (`f4_m <= (TOP >= 2) && eff == 2'd2`): at TOP=1 the path is gone by construction. Expected: back to F9's kind of figure
   (+1.2 to +1.6, I). No constraint is relaxed.
3. **By the rule, the change in 1 is not the builder's or an Opus designer's to start tonight** (section 4): F-118's one change
   is spent. Item 2 completes the fallback F-94 and F-118 already decided, and lets parts 5 to 8 go on at 2x on the board
   while the benches keep running 4x. The 4x change goes to the owner as question 1 with this file as the case.
4. **FQPAT:** one scenario closes it with no new JS trace: `f9-cmd` at 4x with HOME read from SDRAM bank 2 (section 3).
5. **Cells:** the change is inside the noise; F10 is on course to end about 30 cells over its 600 budget (E), which is a
   runbook 5 decision to take now, not a surprise at part 7 (section 5).

## 1. What limits the doors path, and the smallest change

### 1.1 What the reports show (V, the TOP=1 builds; same paths as TOP=2)

| path | data delay | wire | cells | levels | where |
|---|---|---|---|---|---|
| `rd_q_1` -> `doors/flet_0` (own stamp, -0.698) | 9.486 | 7.872 (83%) | 1.382 | 4 | `rd_q` R11C40 -> `di_take` multiplexer R50C13 (3.027 ns) -> doors R6C4 (4.844 ns) |
| `rd_q_5` -> `doors/armed_2` (A1B2C3D4, -0.299) | 9.087 | 7.009 | 1.846 | 5 | R12C35 -> R44C18 (2.991) -> R8C14 (3.349) -> R8C10 |
| `rd_q_2` -> T80 `DI_Reg_2` (own stamp, +1.924) | 6.864 | 6.077 (89%) | 0.555 | 2 | R9C43 -> R50C14 (3.478) -> R22C14 (2.598) |
| `rd_q_2` -> snoop `cnt_1` (own stamp, +2.216) | 6.572 | 4.154 | 2.186 | 5 | R9C43 -> R50C14 -> R50C13 -> R50C16 (all local after the multiplexer) |

- **The limit is two long wires in series, not the doors' logic.** `rd_q` sits by the SDRAM pins (rows 9-12, columns 35-43).
  F-119's one multiplexer is placed at rows 44-50 beside the snoop and T80, the loads that pull hardest. The doors sit at
  rows 6-8, columns 4-14. So the byte crosses the chip down to the multiplexer (3.0 to 3.5 ns) and crosses it again up to the
  doors (3.3 to 4.8 ns), and only then meets 2 to 3 LUTs (1.0 to 1.5 ns). The stuck note's "5-LUT cone, about 7 ns" is right
  in total, but 83% of it is wire (V).
- **Stamp spread on this one path is 2.9 ns** (V: `armed` +1.711 own stamp, -1.163 in 11112222 at TOP=2). No fix that leaves
  the second long wire inside the one-period path is safe under "0 violations in every stamp".
- The path is a true one-period path at 4x (byte in `rd_q` at SDRAM clock 15, take at 16; F-119 (2), V). No multicycle rule
  is true. At TOP=1 it can never be exercised, but Gowin cannot know that (section 2.2).
- **After the doors, the next sinks are fine but not rich** (V, TOP=1 stamps): the snoop and `pfx` +2.216 / +2.746 / +0.805;
  T80 `DI_Reg`/`IR` +1.924 / +1.959 / +1.488. Other clocks' worst paths: `run_m` -> `dq_oen` +1.323 / +1.801 / +2.405,
  the engine +1.652 / +2.665 / +2.369.

### 1.2 Ranked options

| # | Option | Late-byte path after it | Cells / registers (E) | Equal to JS and stock | Verdict |
|---|---|---|---|---|---|
| **1** | **Capture first, decode later:** the doors keep three raw bytes (`at_b`, `fl_b`, `ar_b`), loaded with `di_take` under exactly today's conditions; `atSign`, `flet`, `armed` become wires decoded from them | `rd_q` -> one multiplexer LUT -> a register that the placer may put beside that LUT (T80's `DI_Reg` shape; the second long wire moves into `clk_mach`'s 35.4 ns) | 0 to +10 cells; **+20 registers** (24 new, `atSign` 1 and `flet` 3 go; `armed` stays 3 as `armed_v`) | **Yes by construction:** every register loads on the same tick with the same enable; the decode is the same function moved behind the register. No tick moves at 1x, 2x, 4x or 8x | **Do this** |
| 2 | A private copy of the `fq_on` multiplexer for the doors (`syn_keep`), nothing else | `rd_q` -> own multiplexer by the doors -> 2 to 3 LUTs -> `armed`/`flet` | +8 cells, 0 registers | Yes (wiring only) | Second. Removes the detour (I: about +1 to +2.5 ns) but leaves 4 to 5 levels and one long wire in the one-period path; with 2.9 ns of stamp spread it can fail one stamp |
| 3 | One shared taken-byte register and the doors act one tick later, with bypasses for readers in the tick between | one LUT, 8 registers | +15 to +25 cells, +11 registers | Only with bypasses on `atSign`, `armed`, `flet` and a priority rule against `go` and `forget` in the next tick; at 4x and 8x the next T1 **is** the next tick | No: more logic than option 1 and a new way to be one tick off |
| 4 | The doors ignore the SDRAM byte at 4x | none | saves a few | **No.** A name or an `@` above `$8000` or in mapped memory is read from SDRAM; JS arms on it. Ordinary BASIC keeps these bytes in the display RAM (block RAM), so most programs would not notice, which makes it a hidden difference | Refused |
| 5 | Use the 1x/2x slot's spare clock | - | - | - | Nothing to use: at 1x and 2x the doors already see `ram_r` (machine domain). Only the 4x cone fails, and it is in the netlist at every speed |
| 6 | Decode from an earlier bus byte | - | - | - | Not possible: the byte does not exist before SDRAM clock 15 (F-119 (2)) |
| 7 | Slow door or an extra tick while `taking`/`char_next` | - | - | No: a wait JS does not have (F-94, F-118) | Refused |
| 8 | Placement constraints, a multicycle rule, more stamps | - | - | - | Refused by F-118 |

### 1.3 Option 1, exactly (for the designer; `fpga/rtl/board/ts_doors.v` only)

```verilog
reg [7:0] at_b = 8'd0, fl_b = 8'd0, ar_b = 8'd0; reg [2:0] armed_v = 3'd0;      // replace: atSign, flet, armed
wire atSign = at_b == 8'h40;
wire [2:0] flet  = letter_of(fl_b);                       // today's letter decode (with PLANT_GW_ARM's variant), on fl_b
wire [2:0] armed = (ar_b == 8'h3A) ? armed_v : 3'd0;
// every statement stays where it is in the always block, so the priorities are today's:
//   atSign <= di_take == 8'h40        becomes  at_b <= di_take          (also in the PLANT_GW_ATSIGN line)
//   atSign <= 1'b0  (rst, forget)     becomes  at_b <= 8'd0
//   flet <= letter                    becomes  fl_b <= di_take          (rst: fl_b <= 8'd0; forget leaves it, as today)
//   armed <= (di_take == 8'h3A) ? flet : 3'd0   becomes  ar_b <= di_take; armed_v <= flet;
//   armed <= 3'd0  (rst, forget, h_01ab, e_tw || e_tr)   becomes  armed_v <= 3'd0
```

- **Why it is equal (C):** `0 != $40`, the letter of `0` is 0, and `armed_v` = 0 gives `armed` = 0 whatever `ar_b` holds, so
  every reset value is today's. Each new register is written by the same statement, in the same place, under the same
  condition as the register it replaces; the three wires are then today's registers' values on every tick. `count`, `taking`
  and `char_next` never depended on the byte and do not change.
- **No rd_q after the registers:** `flet` into `armed_v`, and all readers of `atSign` and `armed`, are machine-domain.
- **The one thing it lengthens:** `armed` (now a compare of `ar_b`) feeds `tape_ok` and `e_sm`, so the `enter_ev` cone gains 1
  to 2 LUT levels on `clk_mach`. Room there (V): `clk_mach` Fmax 31.2 to 35.7 MHz against 28.22, that is 3.4 to 7.4 ns (C).
  If a stamp shows `ar_b` on `clk_mach`'s worst path under 1 ns, that is a finding to report, not to tune.
- **Hold (I):** unchanged in kind from `DI_Reg` (a register, one LUT, two nets; worst hold today +0.205 to +0.213 elsewhere, V).
- **Do not touch** the snoop, `pfx`, T80, the port, the engine, the clocks or the constraint file.

### 1.4 Reserve, not part of the change: the snoop
The snoop (`cnt`, `ed`, `cb`, `xy`, `pfx`) is the next `rd_q` sink (lowest +0.805, V). The same idea works there (keep the
opcode byte and the flags as they were before the take, decode behind), **but** `cnt` feeds `io_t1`, `fast_c`, `nodelay1` and so
the CPU's clock enable; a decode behind the register adds about 3 LUT levels to that cone on `clk_mach` (I). It is not free
and it is not needed by any measured figure. Leave it; if a later build (the connected stage) fails there, this is the known
answer and it then needs its own decision.

## 2. Can 4x be kept; the fallback; 8x; the honest claim

### 2.1 4x
Yes, I expect so (I): after option 1 no `rd_q` endpoint has more than one long wire plus local logic, and the measured ones of
that shape are +0.8 to +2.7 in every stamp (V). It is still U until three stamps pass F-118's reading (median at least 0.3 ns,
0 setup and 0 hold violations in each).

### 2.2 The fallback is 2x, and it must be built so that the path is gone
- There is no speed between 2x and 4x (codes 0-3 are 1x, 2x, 4x, 8x). If 4x's take fails, the board's top is **2x** (`TOP=1`).
- **Why the TOP=1 trial failed (V, RTL):** `TOP` is a parameter of `ts_speed` only (`ts_machine.v` 76). `ts_sdram_port` sets
  `f4_m <= eff == 2'd2` from a 2-bit bus; Gowin cannot prove `eff` never holds 2, so `f4_m`, `f4_s`, `fgo`, `ext_fsel` and
  `fq_on` stay, and `rd_q` -> doors is timed as before (-0.698 / -0.299 / -0.224, V). The hardware would in fact be safe (the
  path cannot be used at 2x), but a false-path rule is refused by F-118, rightly: remove the logic instead.
- **The completion (2 lines and wiring):** `ts_machine` gets `parameter TOP = 2` and passes it to `ts_speed`;
  `ts_board_mem` and `ts_sdram_port` get the same parameter and `f4_m <= (TOP >= 2) && eff == 2'd2`. The board top passes
  one value to both. At TOP=1 synthesis folds `f4_m` to 0 and the fast go, `f4_s`, `ext_fsel`, `fq_on` and every one-period
  `rd_q` path except `rd_q` -> `ram_r` (F9's) go. Benches keep the default 2, so every 4x unit still runs against the JS
  tick trace. Expected at TOP=1: worst setup back near F9's +1.241 / +1.498 / +1.634 (I); cells about 100 under TOP=2 (V:
  medians 11,595 against 11,712, inside the noise).
- **Report hygiene:** the TOP=1 trial overwrote the TOP=2 reports. Build folders should carry the top in the name
  (`out/fpga/build/f10stamp/top<N>/<stamp>/`) so both sets stay readable.

### 2.3 8x
- Both 8x plans take the read byte on **this same path** (`rd_q` at clock 15, T80 at 16; F-104, F-111; `F10_8X_PLAN.md` 5).
  Option 1 is tick-exact at L = 1 (it moves nothing in time), so if 4x passes with it, 8x inherits the doors' fix unchanged.
  The cached plan's hit byte is a machine-domain source on the `di_slow` side (C-H3); it does not meet `rd_q`.
- If the top stays 2x, 8x has no fast take: `F10_8X_PLAN.md` 5 already says that is an Opus replan with the owner told
  (byte from `ram_q` at the next machine edge, W = 3 or 4, and "4x with 1 wait" by the same simulator rule). I would not
  start that replan before option 1 has been measured: it is the cheaper way to the same end.
- 8x's own new paths (`rq_wr` in the fast go, `wd_m` into the engine) are U as before; nothing here changes them.

### 2.4 What may honestly be said today
- **1x and 2x:** equal to the JS tick trace in simulation (V units). On the board, F10 has no timing-clean build yet (V: TOP=2
  and TOP=1 both fail), so no F10 speed is a board claim. F9's machine (1x) is the last clean build (+1.498 median, V).
- **4x:** equal to the JS tick trace in simulation (V: 14 scenarios, the long boots, the plants but FQPAT). **Not** timing-clean
  on the Tang Nano 20K: 2 of 3 stamps fail by 0.3 and 1.2 ns (V). One stamp passing (+1.458) is not a claim.
- **8x:** planned, not built.
- Not tried on a Pi 400 at these speeds as an F10 feature.

## 3. Closing the FQPAT gap with a real scenario

**The gap (V, F10-3):** the patch places are ROM addresses and every F8/F9 scenario reads ROM from block RAM (`ext_fsel` 0).
**The scenario: `f9-cmd-b2` at 4x** = `f9-cmd`'s own program and keys, but with HOME served from SDRAM bank 2.
- Bench: `--map 1` (`home_sd`, V `machine_build.mjs` 33: bit 0 HOME from bank 2) with `--banks 5 --mem 1 --dma 1 --speed 4`
  and a bank-2 image that is **the stock HOME ROM at offset 0** plus `roms/commands.bin` at `$10000` as today (HOME is read
  at `{6'b0, ext_addr[14:0]}`, the command pages at page 8: no overlap, V `ts_board_mem.v`, `fpga-spd.mjs` 145).
- **Reference: the existing JS `f9-cmd` tick trace, unchanged.** Where the ROM's bytes are stored is not part of the JS
  machine and 4x has no waits, so the trace must be identical (C). No new JS scenario, and `core/` is untouched.
- EXROM stays stock (`ex_sd` 0), so `exrom_ok` and the tape doors behave as in `f9-cmd`; `H16` does not look at `home_sd` (V).
- **Prove it is reached with a number, not only by the plant:** the bench counts ticks with `pat_hit && ext_fsel && mem_rd`
  and the doors' `ent`; the unit fails if either is 0. Then `PLANT_SPD_FQPAT` goes into the 4x plant list on `f9-cmd-b2` and
  must be found (kind din: `$C3` and the target against the ROM's bytes at the patch place). If `f9-cmd` enters no door with
  a patch (U: I did not run it), use the scenario of `fpga-gw` that does (`leave` or `tape-C`) at 4x with `--map 1`.
- The same run is the first 4x coverage of **opcode fetches from SDRAM ROM** on the fast path (the snoop, `pfx` and the slow
  door's tag with HOME in SDRAM); `boot-leap` at 4x covers it for Leap V2 only.

**With option 1, add coverage of the doors' own late byte** (today no scenario puts a name or an `@` above `$8000`; in ordinary
BASIC they are in the display RAM): two 4x scenarios, `fpga-gw`'s `fn` and `tape-C` with the byte that is read placed at
`$8000` or above (the character pointer or the name header pointing there). `PLANT_GW_ATSIGN` and `PLANT_GW_ARM` must be
found on them at 4x, and one new plant, `PLANT_SPD_DCAP` (the three captures load `di_slow` instead of `di_take`), must be
found by both. Their JS traces are new scenario traces of the unchanged core.

## 4. Is F-118's one change spent, and what the rule allows next

- **Spent (V).** F-118: the two 4x paths "share one Opus change, once in the step". F-119 is headed "F10's one 4x timing change
  (F-118)" and was built as decided (V, F10-2: the old chain is gone). It failed F-118's reading. F-118 then says: `TOP=1`, 4x
  joins owner question 1, no strike; "any failure there stops the step". The TOP=1 build failed, so **the step is stopped**
  (runbook 5: "if timing still fails, the step stops").
- **Completing the fallback (section 2.2) is inside the rule (I, my reading).** F-94 and F-118 define `TOP=1` as the build
  that "drops both paths". The trial did not drop them; making the parameter reach the port is building the decided
  fallback, not a second attempt to pass 4x. Because the step is stopped, a fresh Opus designer should write it as a decision
  row before the builder touches anything; it needs no owner answer. Its three stamps are read by the same rule, and a
  failure there is a real stop.
- **Option 1 (4x back) is a second 4x change in the step. The rule does not allow it on an agent's authority.** F-118 names
  the end of that road (owner question 1) and F-119 (7) says this review is "a plan for a later step, after `TOP=1`, changing
  nothing in F10". The owner's standing words about implementing a Fable review's changes were said about fit (cells), not
  about this timing rule, so I do not read them as consent here. **It goes to the owner**, in plain words:
  *"4x fails timing by a small, understood cause (a long wire to the doors). One small change is expected to fix it and
  changes nothing a program can see. Try it once (three builds, about 6 minutes), or stay at 2x on this board?
  Recommended: try it."* If yes: one decision row amending F-118 for exactly this change, the builder builds section 1.3 and
  the tests of section 3, three stamps at TOP=2 by F-118's reading. If it fails, 2x stands and the question of 4x and 8x
  moves to the replan in 2.3; no third change.
- **Why this is not seed hunting (for the owner's answer):** F-119 cured the endpoints it named (T80's own inputs, V:
  -1.568 before, +1.9 to +2.6 after). What still fails is a different endpoint with a measured, structural cause (two chip
  crossings in series, 83% wire), and the change removes that cause instead of re-rolling the placement.
- **What can go on tonight without the owner:** the fallback's completion and its three stamps; then parts 5 to 8 at board
  top 2x with the 4x benches kept (all of it is needed whatever the owner answers); the FQPAT scenario `f9-cmd-b2` (tests
  only, a coverage gap, not a timing change).

## 5. Cells

- **Now (V):** median 11,712 = +442 over F9's 11,270; step budget 600 (line 11,870); room 158. Stamps: 11,548 / 11,712 /
  12,152, a spread of 604, larger than F10's whole delta, so only the median means anything. Slices 7,741 to 8,008 of 10,368
  = 74.7% to 77.2% (C); registers 5,999 of 15,552 (39%), so registers are not the scarce thing and +20 is free.
- **Option 1:** 0 to +10 cells (E). By F-136's rule an unmeasured small change counts three times: book **30**.
  **The fallback's parameter:** 0 at TOP=2; about -100 at TOP=1 (V medians, inside the noise).
- **Still to come in F10 (E, F-117):** the DMA's any-tick movers up to 90 and the `SPD` line up to 70 = 160. So
  442 + 30 + 160 = **632, about 30 over 600** (E), with a build noise of about ±90 (V). A cell stop at part 7 is more likely
  than not. Runbook 5 gives a fresh Opus one decision there (a cut, a saving, or accept). **Take it now, with the fallback's
  decision row, not at part 7:** I would accept up to +700 (line 11,970), because the overrun comes from the skeleton having
  landed at its limit (+335 of 440, V) and no F10 item is cuttable without losing a decided function, and count it against
  the room after F10.
- **Room after F10 under the 12,500 ceiling:** about 530 to 630 (C on E). Part 9 (8x fixed) 35 to 110 (I, limit 150).
  The connected stage's projection (14,582 cells, 81.9% to 85.8% of slices, E) is above that ceiling by its own definition
  and is the owner's and its designer's question, not changed by anything here: this review adds about 30 cells to it and
  removes none.
- **Timing at the connected stage (I):** at 82% to 86% of slices the placer has less freedom, and every one-period `rd_q`
  path left (T80's inputs, the snoop) is a wire-length path. That is the reason to prefer option 1 over option 2 now, and to
  keep section 1.4 written down. The connected stage's first fit build should list the worst `rd_q` path per stamp as
  F-119 step 4 did.

## 6. For the orchestrator, in order

1. Fresh Opus designer, one row: complete the 2x fallback by parameter (2.2); decide the cell line (5). Builder: build it,
   impacted tests once, three stamps at TOP=1 in folders named by top.
2. Builder (tests only): scenario `f9-cmd-b2` at 4x with the reach counters; `PLANT_SPD_FQPAT` into the 4x list (3).
3. Parts 5 to 8 at board top 2x, benches at 4x.
4. Owner, morning: the question in section 4. On yes: section 1.3 and its two scenarios, three stamps at TOP=2.
