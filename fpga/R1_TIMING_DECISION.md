# R1 timing: the one change (F-180)

Fresh Opus, 2026-12-22, for the debug build of SCLD 2 step R1 (uncommitted, on 6e73d72). No RTL was edited, no Gowin build and no test unit was run for this.
Marks: **V** measured or read in the source or in Gowin's files; **C** worked out; **E** estimate.

**Decision:** in the SDRAM controller and its port, decoded conditions are held in registers, or left out where the job does not need them, so that no long decode stands in front of the address pins or the job latches. Five new registers. No existing register changes its value on any clock (proved, section 3). 4x stays (`TOP = 2`).

## 1. The failing paths: three, not one

The step report names one path. Gowin's list has **three** under 0.3 ns, from two decodes (V, `out/fpga/build/ts/impl/pnr/ts.tr`). Fixing only the first would leave the build at 0.024 ns.

| Slack | From | To | Through |
|---|---|---|---|
| **0.020** | `eng/jc_3` | `eng/a_5` | decode of the job counter |
| **0.024** | `u_sel_0` | `eng/k_l_1` | `slot0`, `doref0`, `kind0` |
| **0.262** | `u_sel_0` | `eng/k_l_0` | the same |
| 0.428, 0.433 | `u_sel_0` | `done_tog`, `b_l` | `slot0` |

**First path, 8.803 ns of an 8.858 ns clock:**

| Step | ns |
|---|---|
| `jc_3` out, wire | 0.232 + 0.437 |
| `n80_s2`: decode of the four `jc` bits, 13 loads | 0.555 |
| **Wire, R51C10 to R7C15, across the chip** | **4.521** |
| `a_c_5_s2`: row or column | 0.517 |
| Wire | 0.955 |
| `a_c_5_s0`: ready or start-up | 0.555 |
| Wire to the pin register at IOL17 | 1.032 |

**Cause (V, `ts_sdram.v` 37-45):** the address pins need "clock 1 of the job" or "clock 4 of the job". Both are decoded from `jc`, `ready` and `ps` in the clock that uses them. The job counter sits with the port's logic; the address pins are at the other end of the chip. Decode, long wire and choice share one clock.

**Second and third path (V, `ts_sdram_port.v` 118-140):** `u_sel_0` goes 2.332 ns out to `slot0` and 1.668 ns back, then through `doref0` and `kind0`: 7 LUTs. `kind0` asks "is this the slot's job", which it need not ask. F-165 removed the same question from the address; it stayed in `kind0` and `own0`.

**The release build has the first cause too:** its worst path, 0.734 ns, is `jc_1` through the same decode to `rcnt_7` (V). So this is not only a debug problem. R1 did not write these paths; its extra cells moved the placement.

F-166's revert rule does not apply: no path under 0.3 ns starts at or passes `free_m` or `s_pend`. The worst from `s_pend` is about 2.2 ns (C, from `ts.sdf`).

## 2. The change

One commit, two files. It is one rule applied to both decodes, because either half alone leaves the build under 0.3 ns.

| New register | Always equal to | Used for |
|---|---|---|
| `at1` | `ready && jc == 1` | row to the pins, ACTIVE or REFRESH, refresh timer |
| `at4` | `ready && jc == 4` | column to the pins, READ or WRITE, output enables, DQM |
| `at_m` | `!ready && ps == P_MRS` | the mode word at start-up |
| `idle_r` | `ready && jc == 0` | `idle` |
| `u_any` | `u_sel != 0` | `slot0` |

`kind0` and `own0` are chosen by: CPU if `c_pend`, else DMA if `d_pend`, else refresh if `ref_due`, else the slot's user. `doref0`, `do_ref` (never read) and `ref_now` (never read) go.

**Exact edit** (line numbers of the files as they are now, both unchanged by R1; apply with `git apply --unidiff-zero`; `git apply --check` accepts it, V):

```diff
--- a/fpga/rtl/board/ts_sdram_port.v
+++ b/fpga/rtl/board/ts_sdram_port.v
@@ -104 +104 @@
-  reg [1:0] u_sel = 2'd0; reg u_we; reg [10:0] u_row; reg [7:0] u_col; reg [1:0] u_lane; reg [7:0] u_wb; reg [31:0] u_ww; reg [3:0] u_wm;
+  reg [1:0] u_sel = 2'd0; reg u_any /* synthesis syn_preserve=1 */ = 1'b0; reg u_we; reg [10:0] u_row; reg [7:0] u_col; reg [1:0] u_lane; reg [7:0] u_wb; reg [31:0] u_ww; reg [3:0] u_wm;
@@ -118 +118 @@
-  wire slot0 /* synthesis syn_keep=1 */ = !c_pend && !d_pend && s_pend && idle && (ref_due || u_sel != 2'd0);        // planted fault (bench only): the refresh is not deferred for a short piece
+  wire slot0 /* synthesis syn_keep=1 */ = !c_pend && !d_pend && s_pend && idle && (ref_due || u_any);        // planted fault (bench only): the refresh is not deferred for a short piece
@@ -120 +120 @@
-  wire slot0 /* synthesis syn_keep=1 */ = !c_pend && !d_pend && !dmode_s && s_pend && idle && (ref_due || u_sel != 2'd0);
+  wire slot0 /* synthesis syn_keep=1 */ = !c_pend && !d_pend && !dmode_s && s_pend && idle && (ref_due || u_any);
@@ -123 +123,2 @@
-  // else the slot's (a refresh uses no address). The slot's conditions (dmode_s, s_pend, ref_due, u_sel, idle) belong to go, kind and own only: never put them back in these selects.
+  // else the slot's (a refresh uses no address). The slot's conditions (dmode_s, s_pend, u_any, idle) belong to go and dot0 only: never put them back in these selects.
+  // R1 (F-180): kind0 and own0 are chosen the same way (k_l and own load only at a go): CPU if c_pend, else DMA if d_pend, else a refresh if ref_due, else the slot's user. u_any = (u_sel != 0), a register, so slot0 has one wire for "someone waits".
@@ -125 +125,0 @@
-  wire doref0 /* synthesis syn_keep=1 */ = slot0 && ref_due;
@@ -128 +128 @@
-  wire [1:0] kind0 /* synthesis syn_keep=1 */ = cpu0 ? {1'b0, c_wr} : dma0 ? (d_isw ? 2'd3 : 2'd0) : doref0 ? 2'd2 : ukind;
+  wire [1:0] kind0 /* synthesis syn_keep=1 */ = c_pend ? {1'b0, c_wr} : d_pend ? (d_isw ? 2'd3 : 2'd0) : ref_due ? 2'd2 : ukind;
@@ -140 +140 @@
-  wire [3:0] own0 /* synthesis syn_keep=1 */ = cpu0 ? (c_wr ? 4'd1 : 4'd0) : dma0 ? (d_isw ? 4'd6 : 4'd5) : doref0 ? 4'd2 : uown;
+  wire [3:0] own0 /* synthesis syn_keep=1 */ = c_pend ? (c_wr ? 4'd1 : 4'd0) : d_pend ? (d_isw ? 4'd6 : 4'd5) : ref_due ? 4'd2 : uown;
@@ -149 +148,0 @@
-  wire do_ref = !fgo && doref0;
@@ -167 +166 @@
-    u_sel <= t_pending ? 2'd1 : d_wait ? 2'd2 : e_wait ? 2'd3 : 2'd0;
+    u_sel <= t_pending ? 2'd1 : d_wait ? 2'd2 : e_wait ? 2'd3 : 2'd0; u_any <= t_pending || d_wait || e_wait;
@@ -195 +194 @@
-    if (rst) begin dtk <= sdt; etk <= set_t; u_sel <= 2'd0; end
+    if (rst) begin dtk <= sdt; etk <= set_t; u_sel <= 2'd0; u_any <= 1'b0; end
--- a/fpga/rtl/board/ts_sdram.v
+++ b/fpga/rtl/board/ts_sdram.v
@@ -27 +27,4 @@
-  assign idle = ready && jc == 4'd0;
+  // R1 (F-180): what the job counter and the start-up state decode to, held in registers loaded with them, so no decode stands in front of the pins or the go. On every clock:
+  // idle_r = ready && jc == 0, at1 = ready && jc == 1, at4 = ready && jc == 4, at_m = !ready && ps == P_MRS.
+  reg idle_r /* synthesis syn_preserve=1 */ = 1'b0; reg at1 /* synthesis syn_preserve=1 */ = 1'b0; reg at4 /* synthesis syn_preserve=1 */ = 1'b0; reg at_m /* synthesis syn_preserve=1 */ = 1'b0;
+  assign idle = idle_r;
@@ -33,2 +36 @@
-  wire ref_now = (jc == 4'd1) && (k_l == 2'd2);
-  wire wr_now = !rst && (jc == 4'd4) && (k_l[0] && !k_l[1] || k_l == 2'd3);
+  wire wr_now = !rst && at4 && k_l[0];               // kinds 1 and 3
@@ -38,6 +40,4 @@
-    a_c = 11'h400; ba_c = b_l;                         // A10 = 1: precharge all / auto-precharge by default
-    if (!ready) begin if (ps == P_MRS) begin a_c = MODE; ba_c = 2'b00; end end
-    else begin
-      if (jc == 4'd1) a_c = row_l;
-      else if (jc == 4'd4) a_c = {3'b100, col_l};      // A10 = 1: READ or WRITE with auto-precharge
-    end
+    ba_c = at_m ? 2'b00 : b_l;
+    a_c[10] = !at_m && (!at1 || row_l[10]);            // A10 = 1: precharge all / auto-precharge by default
+    a_c[9:8] = row_l[9:8] & {2{at1}};
+    a_c[7:0] = (row_l[7:0] & {8{at1}}) | (col_l & {8{at4}}) | (MODE[7:0] & {8{at_m}});      // at most one of the three is high
@@ -47 +47 @@
-    cs_n <= 1'b0; ras_n <= 1'b1; cas_n <= 1'b1; we_n <= 1'b1; rvalid <= 1'b0;
+    cs_n <= 1'b0; ras_n <= 1'b1; cas_n <= 1'b1; we_n <= 1'b1; rvalid <= 1'b0; at1 <= 1'b0; at4 <= 1'b0;
@@ -51 +51 @@
-      ps <= P_WAIT; pw <= INIT_WAIT; wc <= 4'd0; ready <= 1'b0; jc <= 4'd0; rcnt <= 12'd0; due <= 1'b0; ref_cnt <= 32'd0; gap_max <= 16'd0;
+      ps <= P_WAIT; pw <= INIT_WAIT; wc <= 4'd0; ready <= 1'b0; jc <= 4'd0; idle_r <= 1'b0; at_m <= 1'b0; rcnt <= 12'd0; due <= 1'b0; ref_cnt <= 32'd0; gap_max <= 16'd0;
@@ -57,3 +57,3 @@
-          P_REF2: if (wc != 4'd0) wc <= wc - 4'd1; else begin ras_n <= 1'b0; cas_n <= 1'b0; wc <= NOM_RFC - 4'd1; ps <= P_MRS; end
-          P_MRS:  if (wc != 4'd0) wc <= wc - 4'd1; else begin ras_n <= 1'b0; cas_n <= 1'b0; we_n <= 1'b0; wc <= NOM_MRD - 4'd1; ps <= P_DONE; end
-          default: if (wc != 4'd0) wc <= wc - 4'd1; else begin ready <= 1'b1; rcnt <= 12'd0; due <= 1'b0; end
+          P_REF2: if (wc != 4'd0) wc <= wc - 4'd1; else begin ras_n <= 1'b0; cas_n <= 1'b0; wc <= NOM_RFC - 4'd1; ps <= P_MRS; at_m <= 1'b1; end
+          P_MRS:  if (wc != 4'd0) wc <= wc - 4'd1; else begin ras_n <= 1'b0; cas_n <= 1'b0; we_n <= 1'b0; wc <= NOM_MRD - 4'd1; ps <= P_DONE; at_m <= 1'b0; end
+          default: if (wc != 4'd0) wc <= wc - 4'd1; else begin ready <= 1'b1; idle_r <= 1'b1; rcnt <= 12'd0; due <= 1'b0; end
@@ -63 +63 @@
-        if (go && jc == 4'd0) begin k_l <= kind; b_l <= bank; jc <= 4'd1; end
+        if (go && idle_r) begin k_l <= kind; b_l <= bank; jc <= 4'd1; end
@@ -65 +65,2 @@
-        if (jc == 4'd1) begin
+        idle_r <= (idle_r && !go) || jc == JOB - 4'd1; at1 <= idle_r && go; at4 <= jc == 4'd3;
+        if (at1) begin
@@ -72 +73 @@
-        if (jc == 4'd4 && k_l != 2'd2) begin cas_n <= 1'b0; we_n <= (k_l == 2'd1 || k_l == 2'd3) ? 1'b0 : 1'b1; end   // READ or WRITE with auto-precharge
+        if (at4 && k_l != 2'd2) begin cas_n <= 1'b0; we_n <= (k_l == 2'd1 || k_l == 2'd3) ? 1'b0 : 1'b1; end   // READ or WRITE with auto-precharge
```

**Leave alone:** line 62 of `ts_sdram.v` (`jc == 4'd0` there loads about 70 latches; it must not load `idle_r`), the fast go (`fge`, `fgo`, every `...1` wire), `cpu0`, `dma0`, `go0`, the address selects of F-165, `ts.sdc`, `ts.cst`, the Gowin options and everything of the SCLD 2.

## 3. Same behaviour: proved

A scratch copy of the edited files kept the old expressions beside the new ones. Yosys proved by induction, from the reset state and for every input on both clocks (V):

- the five registers equal the expressions in the table on every clock;
- the values going to the address, bank and write-enable registers equal the old ones on every clock, start-up included;
- `slot0` is the same on every clock, and `kind` and `own` are the same at every go.

`k_l` and `own` load only at a go, and nothing else in the logic changed. So **no job moves by a clock, the pins carry the same values on every clock, and a 2068 program cannot see a difference.** The proof holds for `TOP = 2`, `TOP = 1` and with `PLANT_SPD_REFDEF`. Two planted mistakes (`u_any` without the engine; `kind0` without `ref_due`) were not accepted. The proof assumes registers start at 0, as the FPGA does.

## 4. Why it should reach 0.3 ns

The first two rows of the table keep every wire at today's length.

| Path | Today | After |
|---|---|---|
| `at1` or `at4` to `a_5` | 0.020 (V) | about 1.0 with both address LUTs kept, 2.5 with one (E) |
| `u_sel` or `due` to `k_l` | 0.024 (V) | over 3 (E): no trip to `slot0` and back |
| `due` through `slot0` and the go to `b_l` | about 0.7 (C) | 0.7 or better (E): one LUT fewer |
| Release, `jc_1` to `rcnt_7` | 0.734 (V) | over 1.5 (E) |

With today's placement and the changed paths taken out, the worst left in the SDRAM port is **0.59 ns in debug** and **2.0 ns in release** (C). My figures come from `ts.sdf` and read up to about 0.2 ns lower than Gowin's. The 0.59 ns one (`run_m_1` to `scq_24`) is not in Gowin's list, which goes down to 1.436 ns, so its real slack is probably larger.

**The risk:** a changed netlist is placed afresh. In C6 and R1 the same logic moved by up to 0.7 ns between builds (V). Expected: **debug 0.6 to 1.2 ns, release 1.0 to 2.0 ns (E)**.

**Cost:** 5 registers more, cells within about 20 either way (E; the open synthesis of the port alone gives 11 LUTs fewer, V, not Gowin). No block RAM.

### As the chip fills

| Stage | Slices, release | Release slack, E |
|---|---|---|
| R1 with this change | 76% (V) | 1.0 to 2.0 ns |
| R2 | 80 to 85% (E) | 0.7 to 1.5 ns |
| R3 to R5 | 85 to 92% (E) | 0.3 to 1.0 ns: not safe to assume |

Today's debug build, at 87%, shows what the end of the plan will feel like. No change now can promise 0.3 ns at 90%.

**R2 (sprites):** the fourth waiting user makes `u_sel` 3 bits wide. Add its wait to `u_any`; `slot0` and the go do not grow. `kind0` and `own0` get it through `ukind` and `uown` only. The second slot changes `slot_m` only.

**R3 (bursts):**
- `idle_r` is set from the job's last count. Keep that count in a register loaded at the go, beside `k_l`.
- `at1` stays. `at4` stays high for the burst's clocks. The column count is a register loaded with `col_l`, not an adder in front of the pins.
- The proof's sentences in section 3 are the rule: every new condition at the pins or the go is a register first.

**Look at these first in the next builds:** `due` through `slot0` to the go; the reset `run_m_1` into the load of `scq`; `pw` to `we_n` (start-up only).

### Not chosen

| Option | Why not |
|---|---|
| Fix only `jc` to `a_5` | leaves 0.024 ns |
| Another register before the pins | moves every command and the read data by a clock |
| Drive the row on all clocks but one | no new register, but the pins would switch on idle clocks and near the read capture: more noise, not measured |
| `TOP = 1` | does not touch either cause; gives up 4x for nothing |
| Take logic out of the debug build only | hides the cause; release has it too |
| Placement limits, seeds, a looser constraint | not allowed |

## 5. What the builder runs

1. Apply the edit on top of R1. `grep` that `doref0`, `do_ref` and `ref_now` are gone.
2. Once, in the capped scope: `node tests/run.mjs --all --jobs 2`. These read the two files and must be among those that run and pass:
   - `fpga-board-sdram`, `-mem`, `-memmix`, `-tape`, `-top` (all four forms), `-boot`
   - `fpga-dma-*`; `fpga-spd-*` with the 4x units, the plants and `fpga-spd-top1`
   - `fpga-scld2m-*` and `fpga-scld2r1-*`
   - the stock machine units the runner picks

   No figure in any of them may change: not a clock count, a lost slot or a refresh gap. A changed figure is a fault in the edit, not a new reference.
3. Gowin under `out/.heavy.lock`, one at a time, from a clean worktree of the commit: `node fpga/build/build.mjs ts --release`, then `node fpga/build/build.mjs ts`. One build each. First copy today's two reports to `out/fpga/r1-before/`.
4. `node fpga/build/iobcheck.mjs out/fpga/build/ts/impl/pnr/ts.sdf`, and the same for `ts_release/impl/pnr/ts_release.sdf`: address, data, enable and DQM registers still in the I/O cells.
5. In `fpga/figures/scld2-connected.md`: both rows, and the worst path that ends at `a_*`, at `k_l_*` and at `rcnt_*`.

## 6. Pass, and what happens on a miss

A build passes with worst setup slack at least **0.3 ns** over the whole design, and 0 setup and 0 hold violations.

| Result | Next |
|---|---|
| Both pass | R1 goes on to its board check with the debug build. |
| Release passes, debug misses | **The step stops.** It is not a no-fit: fit is judged on release. Report it with section 7, so the orchestrator can decide whether `--lean-report` becomes the board build. |
| Release misses, or any hold violation | **The step stops.** Write `fpga/stuck/R1-1.md`; ask for the Fable review below. |
| A test fails twice, or a figure changes | Revert the edit; the step stops. |

- No second change, no other stamp, no rebuild of the same source.
- Keep the change if only timing misses: it removes logic and changes no clock.

**Fable review: not called for now.** The cause is known, the edit is proved and release passes even today. **It is called for if the release build misses with this change in**, because then the port's structure, not one path, is too slow for 112.9 MHz with a filling chip, and R2 and R3 add to it. The question for it would be: which jobs may give up a clock, or whether the SDRAM pins and controller should be placed as one block.

## 7. Should the debug build keep carrying everything?

**No, not from R2 on.** For this step keep it as it is: it is the build that failed, and changing it now would hide the result.

Debug carries about 3,050 cells that release does not (C, Gowin synthesis). With the plan's limits added, debug would end near 17,100 cells, 83% of the cells; slices are already 87% (V) at 14,978. It will probably not place, or not meet timing (E).

**Recommended from R2 on (the orchestrator or owner decides, since it changes what the 0.3 ns rule applies to):** the board-test build is `--lean-report`. The full debug build is made only when one of its counters is needed, and its timing no longer stops a step. Any build put on the board, and release every time, must still pass the rule.

| Leave out, in this order | Saves, cells | What is lost |
|---|---|---|
| Running counters: `--lean-report`, exists | 500-650 (E) | rates, peak, HDMI figures. **Keep LATE and GAP** in it (a few tens of cells): R2 and R3 are judged by late lines |
| Developer frames on the USB keyboard's pin 71: use release's keyboard-only reader there | 150-180 and 1 block RAM (E) | nothing: the PC uses pin 70 |
| HDMI sound: `--dvi`, exists | about 1,300 (E) | sound over the cable. Only for tests that are not about sound |
| Tape from the PC, once RS plays tapes from the card | small; the player itself (643, V) stays | loading a tape over serial |
| A shorter report | up to several hundred of 1,337 (E) | needs a redesign: only if the rest is not enough |

**Never leave out:** the screen dump, CRC, PC, FRAMES, the clock check, keys from the PC and the serial ROM route. Board checks depend on them.
