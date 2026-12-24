# R3a: decisions on the three planted faults, and end review (Opus, 2026-12-24)

Read: `R3A_BRIEF.md`, `DESIGN_REVIEW_BEFORE_R2.md` 1.5, the diffs `4b5bcc4` and `163e0b0`, and the sources they touch. Ran: about 45 short machine-bench runs in a scratch copy (Verilator; no Gowin build, no board, not tried on a Pi 400). No file of the
worktree was changed but this one. Marks: **V** measured here or read in the source, **C** worked out, **I** estimate.

## Result
| Planted fault | Is the rule still needed? | Decision |
|---|---|---|
| `PLANT_M4TDISP` | **No** in modes 1-4 | Remove the rule. Replace the plant by a load test, which has its own proof that it can fail |
| `PLANT_WAIT_MVHOLD0` | **Yes, and at 1x only this rule protects** | New program `w1-mode0t`, plant run at 1x: 8 wrong result bytes, 23 holds ended early (V) |
| `PLANT_EJIDLE` | **Yes** (wrong bytes at 1x) | Keep the test at 1x by bytes. Add a bench count that sees the fault itself at every speed |

**The R3a RTL has no blocking fault.** One finding outside it: the movers' `late` flag is wrong as an error above 1x in SCLD 2 modes (section 1).

## 1. PLANT_M4TDISP: remove the rule
**What it did.** In mode 4 a DMA read for a display RAM target left out its turn when the display wanted memory. At 1x a DMA read at clock 6 takes the slot at clock 10.

**Why it can go (C).** A display RAM target takes one byte every 4 ticks, so one word every 16 ticks: one read in every 2 T-states. 112 of a line's 224 slots stay free, whatever the length. The CPU is held then, so it takes none. Between short goes the CPU
takes at most one slot in 3, which is less. Needed in mode 4: display 32 + refresh about 11 = 43; with 16 sprites (16 jobs) 59.

**Measured (V),** `late-4` at 1x, rule off, with extra reads on the tape's port, which goes *before* the display (so harder than sprites or a tape):

| Extra jobs a line (served) | Late lines | Longest fetch of a line (a line is 1,792 ticks) |
|---|---|---|
| 0 | 0 | 582 ticks |
| 48 (asked) | 0 | 1,070 |
| **63** | **0** | 1,414 |
| **79** | **51** | not usable |
| 95 | 57 | not usable |

This agrees with the arithmetic: 112 - 43 = 69. So the margin after sprites is about 47 jobs a line.
- **Above 1x** the display gets the next job after every CPU or DMA job (`yld`), and such a DMA uses 12 of every 64 SDRAM clocks. `late-4` with the rule off at 2x, 4x, 8x, and with 64 extra jobs at 4x and 8x: 0 late lines, results equal (V).
- **Storage** adds no memory user: its hidden maps are ordinary CPU reads and writes (`STORAGE_BRIEF.md`), and the CPU is held during a DMA.
- **Gain (V):** the 12 goes of `late-4` hold the CPU 196,704 ticks, the lab's time and no more than 96 over; with the rule 217,312.
- **Keep** the give-way rule for SDRAM targets (`!tdisp`): such a DMA can read in every T-state. `PLANT_DMAWANT` still finds it (7 late lines, V, builder's log).
- **R3b must look again.** Mode 6 with 16 sprites needs 64 + 32 + 11 = 107 of the 112 (C). That is the 63-job case above: it just passes. Measure it there; if it is late, bring the rule back for modes 5 and 6 alone.

**The `late` flag.** With the rule off and the flag no longer masked, 1x is clean in mode 4 (0, also with 63 extra jobs). Above 1x it reads 1 in mode 4 at 4x and, with extra jobs, at 8x; **mode 2 at 4x gives 1 as well, where the rule never acted, so the committed RTL does it too** (V; nothing tests that
today). The first word waits behind a display job. It does no harm: in an SCLD 2 mode the hold waits for the movers (`mvh`), results were equal and no hold ended early (V). So the flag is an error at 1x in every mode, and above 1x in mode 0 only.

### Build
1. `ts_dma_mv.v`: delete the `PLANT_M4TDISP` block; `wire gives_way = !tdisp;`. Input `m4` becomes `sc_on` (an SCLD 2 mode is on), used only for the flag: `if (run && tdisp && !(sc_on && sf) && nb != 13'd0 && due == 15'd0 && !cs) late <= 1'b1;`.
   Carry the new name through `ts_dma.v` and `ts_gateway.v` (`sc_m4`), and give it `sc_mode != 3'd0` in `ts_top.v` and `board_machine_top.v`. Correct the comments.
2. `board_machine_top.v`: the load of section 4 (`BENCH_LOAD` with `LOAD64` or `LOAD80`).
3. `tests/fpga-scld2m.mjs`, part `short`: in place of the plant, run `late-4` on `BENCH_LOAD,LOAD64`: equal to JS, 0 late lines, `mvLate` and `mvBad` 0, at least 60 jobs a line served. Then on `BENCH_LOAD,LOAD80`: late lines **must** appear (this shows that the load and the
   late count work). On the clean `late-4` run add: `mvLate` 0 and `hold.dma` at most 197,000 ticks.
4. `tests/fpga-wait.mjs`: add `late-2` (`lateProgram` with mode 2) to the names of `scld-2x`, `scld-4x`, `scld-8x`: no test sends a DMA to display RAM in modes 1-3 at speed.

## 2. PLANT_WAIT_MVHOLD0: the rule is needed; test it at 1x
**The rule:** after a switch to mode 0 the DMA's hold still waits for the movers while the display's last fetch runs (`mvh`, `d_act`).

**Why it is needed.** The display finishes the line it has begun. A DMA to an SDRAM target stops after 2 words until then, but its hold has a fixed length. Above 1x `mvf` and `mv_left` cover the same case. **At 1x `mvf` is off, so this rule is the only guard.**
R3a made the left-over fetch shorter (about 400 ticks from the line's start at 1x, 140 above), so `w1-mode0`, whose go comes 80 to 110 T-states into the line, now misses it.

**The program that shows it:** the mode write near the start of a line and the go 27 T-states after it (section 4). Measured (V):

| `w1-mode0t` | Results differ from the lab | Holds ended early | `mv_bad` |
|---|---|---|---|
| clean, 1x | 0 | 0 (the hold is extended 432 ticks in all) | 0 |
| clean, 2x, 4x, 8x | 0 | 0 | 0 |
| `PLANT_WAIT_MVHOLD0`, 1x | **8 bytes** | **23** | **1** |
| `PLANT_WAIT_MVHOLD0`, 8x | 0 | 0 | 0 |

### Build
5. `scenarios-scld2.mjs`: the operation `tight0` and the program `w1-mode0t` (section 4). Keep `w1-mode0`.
6. `fpga-wait.mjs`, part `plants`: first the clean bench on `w1-mode0t` at **1x**: equal, `early` 0, `mv` 0 0. Then `PLANT_WAIT_MVHOLD0` on it at **1x** with the pass rule as it is now: results differ **and** `early` is not 0. The loop runs every plant at 4: give this one its own speed.

## 3. PLANT_EJIDLE: the rule is needed; count the fault itself
**The rule:** `$52` says busy until the engine's last write has its turn in the SDRAM. Without it the CPU reads an old byte, or the engine's older write lands on a newer CPU write.

**What R3a changed (V).** At 1x the plant still gives wrong bytes (16 reads and 3 writes). Above 1x `$52` still goes free too early, but the write now lands before the quickest program can look: a poll loop of 14 T-states also reads right bytes at 2x, 4x and 8x.
The rule does not depend on the speed, and other jobs before the engine's (sprites) lengthen the wait. So it stays, and the test must see the early "free", not only its result.

**The count:** at the tick where the SCLD 2's `busy` falls, a write is still in `scld2_ebuf` or not yet taken by the port. It is worked out from those registers, not from `m_idle`. Measured (V):

| Bench, program | 1x | 2x | 4x | 8x |
|---|---|---|---|---|
| `PLANT_EJIDLE`: early "free" of all | 368 of 597 (the 14 T poll) | 9 of 802 | 12 of 830 | 20 of 818 |
| clean | 0 | 0 (14 T poll) | 0 | 0 (14 T poll) |

(2x to 8x of the plant and 4x of the clean bench: `w1-free-4-1` to `-3`.)

### Build
7. `board_machine_top.v`: the count of section 4 as output `wk_free` (0 without the SCLD 2 or with `RAM_BRAM`); `machine_build.mjs` prints it at the end of the `WCHK` line (`free N`); `figures()` in `fpga-wait.mjs` reads it.
8. `fpga-wait.mjs`: in **every** run of `free` and `scld-Nx` the count must be 0 (a new check of the clean machine). In `plants`, `PLANT_EJIDLE` must give a count above 0 at all four speeds, **and** wrong bytes at 1x as now.

This is not a weaker test: the 1x byte check stays, and the count finds the fault where bytes cannot.

## 4. Texts, as run
**Load** (`board_machine_top.v`, before `\`ifdef BENCH_TAPE`, which becomes `\`elsif`): LN reads a line on the tape's port.
```verilog
`ifdef BENCH_LOAD
`ifdef LOAD80
  localparam integer LN = 80;
`else
  localparam integer LN = 64;
`endif
  reg bt_req = 1'b0; reg [15:0] bt_c = 16'd0; reg bt_w = 1'b0, bt_d = 1'b0; integer bt_s = 0, bt_t = 0;
  always @(posedge clk) begin
    bt_d <= t_done; bt_req <= 1'b0; if (ready_m) bt_t <= bt_t + 1;
    if (ready_m && t_done != bt_d) begin bt_w <= 1'b0; bt_s <= bt_s + 1; if (bt_s % 1000 == 999) $display("LOAD %0d a line", (bt_s + 1) * 1792 / bt_t); end
    if (bt_c + LN >= 1792 && !bt_w && ready_m) begin bt_req <= 1'b1; bt_w <= 1'b1; bt_c <= bt_c + LN - 1792; end
    else if (bt_c < 1792) bt_c <= bt_c + LN;
  end
```
**The count** (in the `SCLD2_SIM` part):
```verilog
  reg bz_d = 1'b0; reg [31:0] unl = 32'd0; assign wk_free = unl;
  always @(posedge clk) begin
    bz_d <= u_sc.busy;
    if (!u_sc.busy && bz_d && (u_sc.u_ebuf.jv || u_sc.u_ebuf.wo || u_sc.u_ebuf.wq != 2'd0 || (ej_t != ej_tk && ej_we))) unl <= unl + 32'd1;
  end
```
**`tight0`** (operation 16; list builder: `tight0: (line, n, a) => { t.push(TIGHT0, line & 255, n, a & 255, a >> 8); }`; `opspinw` is the chain's last entry today, so it needs its own `dec a / jp z` first; write `\$` in the template string):
```
optigh0: push de                ; the line, the delay, the byte's address: mode 0 near the start of the next line, the go 27 T-states later, the byte read at once
        ld e,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        inc hl
        push hl
        ld h,(hl)
        ld l,a
        ld a,$66
        out ($27),a
t0a:    in a,($2F)
        cp e
        jr nz,t0a
        ld a,$41
        out ($27),a
        ld c,$27
        ld d,$F1
        xor a
t0b:    djnz t0b
        out ($2F),a             ; mode 0
        out (c),d
        inc a
        out ($2F),a             ; the go
        ld a,(hl)
        pop hl
        inc hl
        pop de
        ld (de),a
        inc de
        jp next
```
```js
function mode0tProgram() {      // 'w1-mode0t'
  const L = list(), pat = pattern(DMA_LEN + 64);
  for (let k = 0; k < 48; k++) {
    const len = [12, 16, 12, 24][k & 3], tgt = 0xD000 + (k % 8) * 256, last = tgt + len - 1;
    L.w(VID.mode, 4); L.delay(60); L.frames(1);
    L.poke(last, pat[(k % 40) + len - 1] ^ 0xFF);
    L.w(0xF2, 0); for (const b of [0, ...le3(DMA_SRC + (k % 40)), 0, ...le3(tgt), ...le3(len), 0]) L.w(0xF3, b);
    L.delay((k * 7) % 30 + 1);
    L.tight0(40 + (k * 5) % 130, 13, last);      // 13: at 1x the go falls inside the left-over fetch in more than half of the goes
  }
  L.wait();
  return L.t;
}
```

## 5. End review of the R3a RTL (`ts_sdram_port.v`)
Checked by reading, clock by clock, with `ts_sdram.v` and `scld2_disp.v`. The builder's tests (all display words compared, four clock edges, 1x to 8x, three plants) were read, not rerun.

| Point | Result |
|---|---|
| **Capture** | Right. A burst's fourth word is written in the clock after the next job's go. Owner (`rb_o`) and buffer (`rb_bn`) follow the go by two clocks, so they still name the old job. `dc_t` toggles on the edge that writes that word, and the machine side reads the buffer a machine clock later at the earliest |
| **Overflow** | Not possible. Lines are posted 4 ticks or more apart, and only when the one before has been taken; bursts end 3 ticks apart at the nearest and a buffer empties in 4. At most 3 of 4 are in use (C) |
| **Order** | Right. One job waits at a time, its address and buffer number stand until it is taken, and buffers are emptied in the order posted |
| **The aligned group** | Right for every use today: all lines start on a multiple of 32 words, picture 1 too. Words 1 to 3 are taken without a look at their address. **A later user must keep to this** |
| **Reset** | Right. A machine reset is far longer than a job. The start-up door resets the SCLD 2 **without** resetting the port: up to a few words come back later, and `scld2_disp` ignores them (`fbusy` 0, mode 0). A new fetch needs a mode write and a line start, long after |
| **Deadlines** | 0 late lines in every run. Longest fetch in mode 4 at 1x: 398 ticks with the CPU running, 582 beside a DMA, of a line's 1,792 (V) |
| **1x stock** | Unchanged: without the SCLD 2 nothing asks for the display or the engine, so `d_wait`, `e_wait` and `u_bl` stay 0 and the slot, the go and the job fields are as before. The stock units passed (`R3A_BRIEF.md`, not rerun) |
| **Engine's words** | Right: `sd_rwe` only for the engine's own, by the same delayed owner |

Low, no test needed: (a) `diss` needs 2 bits, not 3; (b) add to the reset comment that the start-up door resets the display alone and why that is safe.

## 6. For the next steps
- **R2:** `bo` / `rb_o` is one bit for two owners. Sprites are a third: make it two bits, delayed the same way, with their own buffers. Do not let them share the display's.
- **R2:** R3a replaces the second slot (F-173; `LEAPNEXT_WINDOWS_ANSWER.md`). `PLANT_SLOT18` would then not be found: take it out of the plan. The `load` test also needs a DMA into display RAM with 16 sprites on every line: 0 late lines, 0 unfinished sprite lines.
- **R3b:** the check of mode 6 in section 1.
- Not measured, not blocking: the engine's speed at 1x with R3a (`figures/src/scroll-mode4.mjs`).

## 7. When R3a passes
Items 1 to 8 in one commit; the impacted tests once (`node tests/run.mjs --all`; `ts_dma_mv.v` changed, so the DMA units run too); one release build, slack 0.3 ns or more and 0 violations. In the same commit: `LEAPNEXT_CHANGES.md` row 20 (status; a DMA into display RAM in mode 4 at 1x takes the
lab's time again), SC8 in `SCLD2_CONNECT_BRIEF.md` section 8 (it no longer lengthens those goes; the `late` flag's new meaning), a decision line in `DECISIONS.md` that amends F-154, and the result in `R3A_BRIEF.md`. If a test here fails twice, stop and report.
