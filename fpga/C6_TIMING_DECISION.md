# C6 timing: the one change (F-165)

Fresh Opus, 2026-12-22, for the C6 stop in `fpga/figures/scld2-connected.md` (sources 606fad6). This spends runbook 5's one change. No RTL was edited and nothing was built or run on a board.
Marks: **V** measured or read in the source, **C** worked out, **E** estimate.

**Decision:** in `fpga/rtl/board/ts_sdram_port.v`, the address of the next SDRAM job is chosen by two flags only: CPU waiting, else DMA waiting, else the slot's user. The slot's conditions stay on the go and leave the address path. 4x stays (`TOP = 2`).

## 1. The failing path

One clk_sd period is 8.858 ns. Worst path of each build (V, `out/fpga/c6/ts_release/ts_release.tr` and `out/fpga/c6/ts/ts.tr`):

| Step | Release, 0.132 ns | Debug, 0.042 ns |
|---|---|---|
| Start register | `d_pend` | `dmode_s` |
| Wire | 2.001 | 2.280 |
| `slot0_s3`: part of "is this the slot's job" | 0.371 | 0.570 |
| Wire | 0.959 | 0.003 |
| `row0_10_s3`: the finished select, 31 loads | 0.453 | 0.555 |
| Wire | 3.662 | 4.061 |
| `col0_n`: choose the address without the 4x read | 0.549 | 0.371 |
| Wire | 0.001 | 0.247 |
| `col_n`: choose the 4x read or not (built only at `TOP = 2`) | 0.462 | 0.462 |
| End register | `eng/col_l_1` | `eng/col_l_0` |

**Cause (V, source):** `dotX` (lines 123-128) decides "is this the slot user's job" from `c_pend`, `d_pend`, `dmode_s`, `s_pend`, `ref_due` and `u_sel`. That one result then steers every address bit, so two long wires sit in series. In the debug build the select was placed at R51C2 and its loads near R7 to R13, across the chip.

All release paths under 1.69 ns, and debug paths 1, 2, 3 and 5, are this structure. It is not only a bad placement: the select is work the address does not need.

**Why it is not needed:** `row_l`, `col_l`, `lane_l` and `wb_l` load on every idle clock (F-92) but are used only inside a job. `b_l` loads only at the go. When a job starts, the source is already known from two flags:

- `c_pend` high: the CPU's job.
- otherwise `d_pend` high: the DMA's job.
- otherwise: a refresh, which uses no address, or the slot user's job.

Whether the job may start is decided by `go`, `kind` and `own`, which keep every condition.

## 2. The change

One file, `fpga/rtl/board/ts_sdram_port.v` (line numbers at 4ece81b).

**Delete lines 122-128** (the comment, `dmaX`, and both forms of `dotX` with their `ifdef`). Put this in their place:

```verilog
  // C6 (F-165): the job's address is chosen by c_pend and d_pend alone. The latches are used only after a go, and at a go without fgo the job is the CPU's if c_pend, else the DMA's if d_pend,
  // else the slot's (a refresh uses no address). The slot's conditions (dmode_s, s_pend, ref_due, u_sel, idle) belong to go, kind and own only: never put them back in these selects.
```

**Replace lines 135, 137, 139, 141 and 143:**

```verilog
  wire [1:0] bank0 /* synthesis syn_keep=1 */ = c_pend ? c_bank : d_pend ? d_b : 2'd1;
  wire [10:0] row0 /* synthesis syn_keep=1 */ = c_pend ? c_addr[20:10] : d_pend ? d_a[20:10] : u_row;
  wire [7:0] col0 /* synthesis syn_keep=1 */ = c_pend ? c_addr[9:2] : d_pend ? d_a[9:2] : u_col;
  wire [1:0] lane0 /* synthesis syn_keep=1 */ = c_pend ? c_addr[1:0] : u_lane;
  wire [7:0] wbyte0 /* synthesis syn_keep=1 */ = c_pend ? c_wd : u_wb;
```

**Leave alone:** `slot0` with its `PLANT_SPD_REFDEF` form, `dot0`, `go0`, `doref0`, `kind0`, `own0`, every `...1` wire, `fgo`, the last-level choices (lines 150-161), `ts_sdram.v`, the SCLD 2 engine and its ports, `ts.sdc`, `ts.cst` and the Gowin options.

**Same behaviour (C):** all 1,024 combinations of the ten signals involved were checked with a small script. At every go except a refresh, with and without the 4x fast go, bank, row and column are the same as today. Lane and byte are the same whenever a job reads them (the DMA uses the word mask, not the lane). No job moves by a clock, so a 2068 program sees no difference.

**What does change on the pins:** during a refresh, the address and bank pins may carry other values. An auto refresh does not use them, and `fpga/sim/sd_model.v` ignores them (V).

## 3. Why it should meet 0.3 ns

- The `dmode_s` to address path no longer exists (C).
- For `d_pend` and `c_pend`, two LUTs and the wire between them go: 1.783 ns on the release path, 1.128 ns on the debug one (V, from the reports).
- Even with both long wires left at today's length, those two paths would have about **1.9 ns** (release) and **1.2 ns** (debug) (E). One of the two wires should go as well.
- With those paths gone and nothing else moved, the next worst is 1.694 ns in release (`d_pend` to `k_l_1`) and **0.359 ns in debug** (`k_l_1` to `dq_o_8`) (V today, E after).

**The risk:** a changed netlist is placed afresh, so none of these figures is certain. Release should pass with room. Debug is less sure: it fills 87% of the slices, and its next path is only 0.059 ns over the line.

Cells: about 0 to 20 fewer (E). Registers and block RAM: no change (C).

**Later SCLD 2 parts:** the tape, display, engine and later sprites are chosen into `u_sel` and the `u_*` registers one clock earlier, so a new user does not lengthen this path.
- R2's second slot changes only `slot_m`.
- R3's bursts must follow the same rule: the burst length goes with the go, and the column count is made inside `ts_sdram.v`. It must not become a term in `row0` or `col0`.

**Not chosen**

| Option | Why not |
|---|---|
| Register the select a clock earlier | moves the DMA's or the slot's job by a clock |
| Copy `d_pend` and `dmode_s` | shortens one wire, keeps the needless logic |
| `TOP = 1` now | passes (0.479 and 0.969 ns, V) but gives up 4x; it is the fallback |
| Other seeds, placement options, a looser constraint | not allowed |

## 4. What the builder runs

1. Make the edit in one commit. Check by `grep` that nothing else reads `dotX` or `dmaX` (none today, V).
2. Once, in the capped scope: `node tests/run.mjs --all --jobs 3`. These must be among the units that run, and pass:
   - `fpga-board-sdram`, `-memmix`, `-tape`, `-top`: every byte and word against a reference, 0 model violations, refresh gap under 1,757
   - `fpga-dma-*`
   - `fpga-spd-*`, with the 4x units and `fpga-spd-top1`
   - `fpga-scld2m-*`: display and engine on the slot
   - the stock machine units the runner picks

   No new plant: a wrong select gives a wrong address, which these units compare.
3. Gowin, one at a time, under `out/.heavy.lock`, from a clean worktree of the commit: `node fpga/build/build.mjs ts --release`, then `node fpga/build/build.mjs ts`. One build each (section 6). Keep the reports in new folders beside `out/fpga/c6/`; do not overwrite today's.
4. Update `fpga/figures/scld2-connected.md`: cells, registers, slices, block RAM, worst setup and hold with their paths. Name the worst path that ends at `row_l` or `col_l`, so the effect of this change can be seen.

## 5. Pass, and what happens on a miss

A build passes with worst setup slack at least **0.3 ns** and 0 setup and 0 hold violations.

| Result | Next |
|---|---|
| Both pass | C6 is closed at 4x. Go to C7. |
| Release passes, debug misses | The fit stands at 4x. Build `--lean-report` once for C7, as the mid review says. If that misses too, C7 waits and the orchestrator reports it. |
| Release misses, and every path under 0.3 ns is a 4x path | F-164's fallback: `TOP = 1`, this change kept, one release and one debug build, same rule. The board's top becomes 2x and the owner is told. |
| Release misses on any other path, or `TOP = 1` misses, or any hold violation | The step stops: `fpga/stuck/C-fit.md` (brief section 6, outcome C). |

- A **4x path** contains a cell that `TOP = 1` does not build: `fge`, `fgo`, `f4_m`, `f4_s`, `fast_q`, `qs`, `qd`, or the last-level choice after `fgo`.
- There is no second change, no rebuild of the same source and no other stamp.
- Keep the change even if a build misses: it removes logic and changes no job.

**No Fable review is asked for now.** The cause is known, the fix is small and the release build fits. If the last row is reached, brief section 6 already makes it the trigger for the approved second Fable review.

## 6. The three identical stamps

Stamps are used because a small netlist difference gives another placement. The release build does not contain the stamp, so its three builds gave the same bitstream (V): one measurement, not three.

**Rule from now on:**
- **Release is built once, and that build must pass.** No median. This is stricter than before: a median could hide one bad stamp.
- **Debug is built once, with the commit's own stamp, and must pass to be used on the board.** It is a second placement of the same port, not part of the fit figure.
- **Do not add an unused constant or register to release to make stamps differ.** That is seed hunting, and the measured design would not be the shipped one.
- R2, R3 and RE in `fpga/SCLD2_REST_PLAN.md` ask for three stamps and medians. For release builds, read that as one build.
- Older medians (F9, F10) stand: those builds contained the stamp.

One release build cannot show how much slack moves between placements. Give its figure as "one placement", not as a typical value.
