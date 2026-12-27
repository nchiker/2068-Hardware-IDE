# The engine's memory: 4-word jobs and a small buffer (step EB)

Design brief (Opus, 2026-12-23). Paper: no RTL written, nothing built. A Sonnet builder can follow it.
Marks: **V** measured or read in a source; **C** worked out from V figures; **E** estimate or scratch model; **U** unknown.

## 1. The answer
| | |
|---|---|
| Fault | The engine moves one 32-bit word per SDRAM job, and waits for each job to come back before it asks for the next (V, `figures/scroll-mode4.md`) |
| Change | The engine's SDRAM client moves **aligned groups of 4 words** ("lines") through a small buffer, and asks for the next line early. The job stays 12 clocks long |
| Where | New `scld2_ebuf.v` in place of the client in `scld2_conn.v`; a burst kind in `ts_sdram.v`; the engine's user in `ts_sdram_port.v` |
| Not changed | The engine core, its frozen ports, its program, the pace, the lab, every CPU and DMA position, the slot order |
| Result | Every command with rows of 8 words or more is at the lab's pace at 2x, 4x, 8x and in a hold at 1x |
| When | A step of its own **after W3 is merged and before storage**. It is R3's first commit, done early |
| Owner decisions | None |

Scroll in mode 4, in ticks (a frame is 469,504):
| | Now (V) | After: engine's work (E) | After: what a program sees (E) | Lab (V) |
|---|---|---|---|---|
| 1x, CPU polls `$52` | 1,211,703 | 303,000 | **about 300,000 to 330,000** | 194,053 |
| 1x, CPU held | 334,432 | 91,000 | **about 195,000** | 194,053 |
| 2x, 4x | 319,000, 317,000 | 91,000 | **about 195,000** | 194,053 |
| 8x | not measured | 91,000 | **about 195,000** | 194,053 |

`busy` is never shorter than the lab's charge (`scld2_pace`, V), so spare speed is margin: it is not seen as a faster scroll.
The owner's test at 4x (1,000 PRINTs): 46 to 52 frames fewer, from 251 to about 199 to 205; lab 178 (C). The other 11 to 25 frames were not explained by the scroll measurement, and this step does not claim them.

**Where the E figures come from.** A scratch model, clock by clock: the core's loops, the client, the slot rules, display, refresh and a polling CPU. Checked against today's measurements:
| Scroll today | Measured (V) | Model | |
|---|---|---|---|
| 4x | 316,691 | 320,711 | +1% |
| 1x held | 334,432 | 318,919 | -5% |
| 1x polled | 1,211,703 | 1,155,575 | -5% |
| Jobs | 48,312 | 48,312 | equal |

It is a model, not RTL: the bench decides. It has no DMA, no tape, no 8x CPU traffic.

## 2. Options
Engine's work in ticks, mode 4, picture on (E, same model). **Bold** = over the lab.
| At 4x | Lab | Now | A: one word, asked early | B: lines of 4 | **C: lines of 4, asked early** | D: lines of 8, asked early |
|---|---|---|---|---|---|---|
| Scroll | 194,053 | **320,711** | 182,672 | 133,196 | **91,161 (chosen)** | 90,039 |
| Clear the screen | 99,091 | 93,314 | 93,527 | 33,232 | 33,232 | 32,789 |
| Box fill 64 x 64 | 4,129 | 4,120 | **4,182** | 1,803 | 1,803 | 1,684 |
| Letter | 65 | **221** | **225** | **223** | **223** | **223** |
| Copy 64 x 64, up or down | 8,258 | **15,576** | **9,482** | 7,350 | 5,234 | 5,265 |
| Copy 64 x 64, 8 dots left | 8,258 | **15,576** | **9,482** | 8,027 | 5,624 | 5,252 |
| Copy 64 x 64, 3 dots right | 8,387 | **16,585** | **10,602** | 8,031 | 6,112 | 6,280 |
| Copy 32 x 64 (8 words a row), worst | 4,258 | not run | not run | **5,188** | **4,314 (1.01)** | not run |
| 16 colours, 63 x 64 dots, 1 dot left | 24,386 | **87,635** | **26,988** | 23,106 | 23,010 | 23,112 |
| Scroll, 1x polled | 194,053 | **1,155,575** | **1,149,877** | **359,266** | **303,205** | **209,538** |

(A and D ran with a flush at the exact end of a command and 15 and 19 clock jobs; B and C as designed below. The differences are small.)

| Option | Verdict |
|---|---|
| A. The next request waits at the port, second read early | No. Passes on the scroll by 6%, fails on boxes. Nothing at 1x polled, because the number of jobs stays |
| B. Lines of 4 | The core of the change. Rows of 8 to 12 words are still up to 22% late |
| **C. B with the early read** | **Recommended.** All shapes at the pace |
| D. Lines of 8 | No. Gains only at 1x polled; the job is longer than 12 clocks, so CPU waits and slots move |

**A letter does not get faster.** It is 8 rows of 2 words with set-up between them; the core's own work is over the lab's 65 ticks whatever the memory does (V, `engine2-core.md`). It takes about 8 microseconds, and the lab-only check showed that letters add no frames (V).

**NextNano (V).** No bursts either: BL 1, one word a job (`ram_wrapper.sv`). It wins by requests that wait in a mailbox while the other port's job runs, and by a small cache on the CPU's port. This design takes both ideas and adds the burst.

**Order that must hold, and what keeps it**
| Case | Kept by |
|---|---|
| Overlapping copies, any distance | rules 3 to 6 in 3.3: a read always sees every earlier write |
| Letters with OVER, half-word edges, 16-colour dots (read then write one word) | the same |
| `$52` not free before the last write has gone (`LEAPNEXT_CHANGES.md` row 8) | `m_idle`, rule 8 |
| SPACE's stop (command 0) | drops nothing: accepted writes go out, `busy` = `run` until then, as now |
| CPU or DMA writes video memory between two commands | the read lines are emptied at every `start`, rule 7 |
| CPU reads or writes video memory **while** the engine runs | difference SC3, as today; an engine read can now be up to one line old |

## 3. The design
### 3.1 Parts
| File | Change |
|---|---|
| `fpga/rtl/scld2/scld2_ebuf.v` | new: the buffer and its rules, `clk_mach`; two small RAMs with a `clk_sd` side |
| `scld2_conn.v` | the J1, J2 block goes; `scld2_ebuf` in its place |
| `ts_sdram_port.v` | the engine's job registers (`sea seb sew sewe erd_out ej_rv ej_rd u_ww u_wm`) go; the lines below come |
| `ts_sdram.v` | input `burst` |
| `ts_board_mem.v`, `ts_top.v`, `board_machine_top.v`, `buf_top.v`, `c2_top.v`, `c2_bench.cpp`, `buf_bench.cpp`, `figures/src/w_scld2c.v` | the new wires (these are all the users of `ej_*`, V) |

**Core side:** as the engine has it: `m_req m_we m_addr[16:0] m_be[3:0] m_wdata[31:0]` in; `m_ack m_idle m_rvalid m_rdata[31:0]` out. Also `start`.

**Port side:**
| Signal | From, clock | Meaning |
|---|---|---|
| `ej_t` | ebuf, mach | toggles for a new job; the next three stand until the job is taken |
| `ej_we`, `ej_h`, `ej_line[14:0]` | ebuf, mach | write or read; which half of the RAM; word address / 4 |
| `ej_tk` | port, sd | set equal to `ej_t` at the job's go (today's `etk`) |
| `er_t` | port, sd | toggles when all 4 words of a read are in the RAM |
| `sd_wa[2:0]`; `sd_wq[31:0]`, `sd_wm[3:0]` | port; ebuf | write line: {half, word}; its data and byte enables, registered in ebuf on `clk_sd`: they answer a clock later (F-232) |
| `sd_rwe`, `sd_ra[2:0]`, `sd_rd[31:0]` | port, sd | a returned word goes into the read line {half, word} |

**RAM:** RAM16, no block RAM. Write lines: 4 arrays of 8 bits (one write enable a byte), written on `clk_mach`. Read lines: 32 bits, written on `clk_sd`. Both use 8 of 16 places. The 32 byte enables are flops, because they are cleared together.

### 3.2 The 4-word job in 12 clocks (C; the numbers count edges of `clk_sd` from the go, as in `ts_sdram.v`)
| After edge | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Command at the pins | | ACT | | | RD/WR 0 | 1 | 2 | 3 +AP | | | | | | next ACT |
| Read: `dq_r` | | | | | | | | | w0 | w1 | w2 | w3 | | |
| Read: `rdata` | | | | | | | | | | w0 | w1 | w2 | w3 | |
| Read: in the RAM | | | | | | | | | | | w0 | w1 | w2 | w3, `er_t` |
| Write: `sd_wa` word | | 0 | 1 | 2 | 3 | | | | | | | | | |
| Write: `sd_wq`, `sd_wm` | | | w0 | w1 | w2 | w3 | | | | | | | | |
| Write: `wd_r`, `wm_r` | | | | w0 | w1 | w2 | w3 | | | | | | | |
| Write: `dq_o`, `dqm`, `dq_oen` | | | | | w0 | w1 | w2 | w3 | | | | | | |
| Next go possible | | | | | | | | | | | | | yes | |

| Rule of the chip, nominal counts (V) | Read | Write |
|---|---|---|
| tRCD 3 | 1 to 4 | 1 to 4 |
| tRAS 6 | 1 to 8 | 1 to 10 |
| tWR 3, from the last word | | 7 to 10 |
| tRP 3, before the next ACT at 13 | 8 to 11: 2 spare | 10 to 13: **0 spare** |

The nominal counts ran on the board (V); tWR 3 with 0 spare is still 1 clock over the two comparable chips' figure of 2 (C, F-34). So **the job stays 12 clocks**: no slot, no CPU position at 1x and no CPU wait above 1x changes. (F-176 has 12 + (n - 1) clocks and only the clock-10 slot. That is safe but not needed for n = 4; it also fits R2's slot at clock 18, over at 30.)

**In `ts_sdram.v`** (all new decodes are registers, loaded one clock ahead as `at4` is):
| What | Rule |
|---|---|
| `burst` | loaded into `bl_l` at the go, with `k_l` |
| `rw_r` | high for `jc` 4 to 7 in a burst, for `jc` 4 otherwise. It takes `at4`'s place for the command, column and `wr_now` |
| column | `{col_l[7:2], bl_l ? jc[1:0] : col_l[1:0]}` (`jc` 4..7 gives words 0..3) |
| A10 | 0 for `jc` 4 to 6 of a burst, from a register; else as now. The last command has auto-precharge |
| `wm_r` | new register beside `wd_r`: the byte mask of the word (burst `sd_wm`, kind 3 `wm_l`, kind 1 the lane). `dqm` loads `~wm_r` |
| `wd_r` | burst: `sd_wq`; else as now |
| `rvalid` | stays low in a burst read. New `rb_v`, `rb_k[1:0]`: high with each of the 4 words |
| Mode register | unchanged (BL 1, single writes) |

A word with no byte enabled is written with all four DQM high: harmless.

**In `ts_sdram_port.v`:**
| What | Rule |
|---|---|
| `e_wait` | `ej_t != ej_tk` |
| `u_row`, `u_col` for the engine | `{2'b10, ej_line[14:6]}`, `{ej_line[5:0], 2'b00}` |
| `u_bl` | register, loaded with `u_sel`: the user is the engine |
| `burst` to the controller | `!c_pend && !d_pend && !rsel && u_bl`, and 0 in the fast go. Beside `kind0` with its own `syn_keep`. **Never in `row0`, `col0`, `idle` or `go`** (F-165, F-180) |
| At the engine's go | `ej_tk <= ej_t`; `eh <= ej_h` |
| Read words | `rb_h <= eh` **every clock**, loaded beside `rdata`; `sd_rwe = rb_v`, `sd_ra = {rb_h, rb_k}`. Do not use `own` or `eh` here: the last word lands one clock after the next job's go |
| `er_t` | toggles at the edge that writes word 3 |
| `slot_want` | unchanged: the engine never raises it (F-154) |

### 3.3 The buffer's rules (`clk_mach`)
**State**
| Name | What |
|---|---|
| `jv ja jbe jwd` | the job register: the last write accepted |
| `w[0..1]`: tag, `be`[16], `wb` | write lines. `wb`: closed, not yet taken by the SDRAM side. `c`: the current one, `wo`: it is open |
| `r[0..1]`: tag, `tv`, `here`, `ok`[4], `np` | read lines. `here`: the data has arrived; `ok`: the word is still true; `np`: no early read made from it yet |
| `rp`, `rz` | a read is waiting, its word address |
| `fs` 0 / 1 / 2, `fl fk fd` | the fetch: none / wanted / under way; its line, the half it goes to, `fd` = the core waits for it (not an early one) |
| `lr` | address of the last word read |
| `qc` | ticks since the last accepted request; stays 0 while `rp` |

**Rules**
| | |
|---|---|
| 1. Accept | `m_ack = !jv \| can_move`. `can_move`: the open line is J's line, or the line J would open has `wb` 0. From registers only; never from `m_req` |
| 2. Write | Same word as J: merge bytes in J. Otherwise J moves into its write line and the new write takes J |
| 3. J moves | Its bytes go into the write line and set `be`. If a read line holds that word, its `ok` bit is cleared |
| 4. Close | The open line closes (`wb` 1, `c` changes) when all 16 bytes are in, when J goes to another line, or on a flush |
| 5. Read | Looked up in the tick it is accepted. **Hit** (`tv`, tag, `here` or arriving now, `ok`): the word, **with J's bytes laid over it if J is that word**, goes to `m_rdata` and `m_rvalid` at the end of the tick. **Miss**: `rp` 1, and a fetch of the line is wanted: into the half that has that tag, else into the half not read last |
| 6. Fetch waits | A wanted fetch is not sent while J or the open write line belongs to its line (that forces a flush), nor while any closed write line has not been sent. **Closed lines go first, the older before the newer.** Jobs reach the SDRAM in the order they are sent |
| 7. Start | `start` clears both `tv` and a wanted fetch. A fetch under way ends and is not used |
| 8. Idle | `m_idle = !jv & !wo & !wb[0] & !wb[1]`. `wb` falls when `ej_tk` has caught up, so a CPU access made after it comes after the write |
| 9. Flush | When `qc` reaches 4, or by rule 6: J moves, then the open line closes. The core stops at DONE until `m_idle`; the buffer cannot see DONE, so it goes by the silence |
| 10. Early read | On a hit where the last read was the word beside it in the same line: the next line in that direction is wanted, into the other half, once per line (`np`). A miss takes the place of an early read that has not been sent. Dropped on a flush by silence |

At a fetch's send: the half's tag is set, `tv` 1, `here` 0, `ok` 1111. One fetch at a time.

**Ticks of a read (4x, or 1x held; port free)**
| Tick | Hit | Miss |
|---|---|---|
| 0 | `m_req`, accepted, looked up | the same: no hit, `fs` 1 |
| 1 | `m_rvalid` | sent: `ej_t` changes at its end |
| 2 | the next request can be accepted | port: `u_*` after 1 clock, go after 2 |
| 2 to 5 | | the job; `er_t` 13 clocks after the go |
| 6 | | arrival seen, looked up |
| 7 | | `m_rvalid` |

A hit gives the core its 3 ticks a copied word (V for zero wait, `engine2-core.md`). With the display's or another job before it, a miss takes 3 ticks more for each.
**Ticks of a write:** accepted in tick 0; in the line at the end of the tick the next write comes; a full line is sent in the tick after it closes.

## 4. What stays the same
| | Why |
|---|---|
| 1x is the stock machine | In mode 0 the engine sends no job. In modes 1 to 4 a job goes in the same slots (go at 10, over at 22) |
| Display never loses | Order refresh, tape, display, engine; the job is not longer. Model: 0 late lines |
| Refresh, overdue refresh, yield | untouched |
| DMA | no new term; `slot_want` as now |
| F-166's hold | as now: every clock is a slot |
| W1's CPU waits, W2's buffer | untouched (video memory is never in the CPU's buffer, V) |

## 5. Cost and timing
| | Estimate (E), for planning only |
|---|---|
| Cells | 250 to 400 more. About 250 flops of today's client and port go, about 300 come; 16 RAM16 (96 cells); tag compares, byte merge, the rules |
| Block RAM | 0 |
| Before | W3's release build: 12,411 cells, 39 blocks, worst slack 1.55 ns (V) |

R3's budget (300 + 60 cells) already holds a burst and a capture RAM; part of this is that money spent early.

| Path to watch (limit 0.3 ns, release build) | Kept short by |
|---|---|
| `rw_r` to `dq_oen`, `dq_o`, `dqm` (W2's worst was here, 0.504 ns) | `rw_r` a register; `wm_r` takes the choice away from `dqm` |
| column and A10 to the pins | `bl_l`, `jc`, the A10 register: one more input |
| write RAM (written on `clk_mach`) to `wd_r` | one RAM and a 2:1 in one SDRAM clock; in fact stable for many |
| read RAM (written on `clk_sd`) through J's merge to `m_rdata` | timed as one SDRAM clock. If it fails: a register after the RAM and look up again, 1 tick more on a miss |
| `burst` | a register and three pending flags, as `kind0` |
| `m_addr` to tag compare to `m_rvalid`; `m_ack` to the core's stall | 28 MHz, 35 ns: no concern (C) |

A miss is normal work: find the path, fix it, build again.

## 6. Where it goes in the order
**Its own step, EB: after W3 is merged and has had its board session; before storage S0.**
| Choice | |
|---|---|
| **Before storage (chosen)** | The port and controller are fresh from W3, and storage changes neither (C, `STORAGE_BRIEF.md` 264-266, 317). The owner and LeapNext see text in mode 4 at its right pace at the next session |
| Inside W3 | No: W3 is built and waits for its review. A new memory job would start that again |
| Right after storage | Works too, gains nothing |
| Inside R3 | No: that is after storage, sound, keys, DMA and sprites |

**R3 is not built twice.** EB makes the burst kind. R3a then only puts the display, and later sprites, on it: `u_bl` also for them, and a capture RAM of their own (they need several answers outstanding). F-176 changes: 12 clocks for 4 words, allowed in any slot. The early-close rule of 15 clocks and `PLANT_BURST18` are not needed.

**Commits**
| | What | Passed when |
|---|---|---|
| 1 | `burst` in the controller | `fpga-sdram`, `fpga-board-memmix` with bursts mixed in, 0 violations in `sd_model` |
| 2 | `scld2_ebuf` without rule 10, the port's user | 7.1 all equal; 7.2 printed (rows under 16 words late: expected) |
| 3 | rule 10 | 7.1 again; 7.2 at its limits |
| 4 | release build, figures in `figures/scroll-mode4.md`, docs, a new `LEAPNEXT_CHANGES.md` row in the same commit, and the message to the LeapNext session | worst slack 0.3 ns or more, 0 violations |

## 7. Tests
### 7.1 Equal bytes
| Unit | Shows |
|---|---|
| **new `fpga-ebuf`** | `scld2_ebuf` + port + controller + `sd_model`: **random reads and writes** on 8 to 48 words close together (all byte masks, read-then-write, gaps), and random overlapping copies, against an array; the display running at 0, 32, 64, 128 words a line; at 1x, 1x held, 2x, 4x, 8x. Every read's value and the memory at the end. Video memory changed between two commands |
| `fpga-engine` unit, plant | core unchanged (should be skipped as unchanged) |
| `fpga-scld2c`, all of `fpga-scld2m`, `fpga-scld2r1` | the joined engine, demos, DMA beside it, 0 late lines |
| `fpga-sdram`, `fpga-board-memmix`, `fpga-wait`, `fpga-buf` | the port's other users |
| `fpga-stock-*`, `fpga-f9-fit`, `fpga-f10-fit`, `fpga-dma-*` | 1x tick-exact, DMA positions. `programs` and `rom-compare` as always |

`node tests/run.mjs --all` picks them.

**Copies alone do not find the ordering faults.** In the model 4,500 clean runs were equal; of the four ordering faults below, planted, the random traffic found each in 147 or more of 150 runs, and the byte copies found none in 150 (E). So the random unit is not optional.

| Planted fault | Found by |
|---|---|
| EB_NOHZ: a fetch does not wait for J or the open line | random |
| EB_PASS: a fetch goes before closed lines | random |
| EB_NOKILL: rule 3 leaves `ok` set | random |
| EB_NOFWD: J's bytes not laid over a hit | random, 16-colour copies |
| EB_STALE: `start` does not clear `tv` | video memory changed between two commands |
| EB_IDLE: `m_idle` without `wb` | the test of row 8 (as `PLANT_EJIDLE`) |
| EB_NOFLUSH: `qc` never fires | a command does not end |
| EB_MASK: word 0's mask for all four | random |
| EB_HALF: `sd_ra` from `eh`, not `rb_h` | random, reads back to back |
| BURST_AP: auto-precharge on word 0 | `sd_model` |
| BURST_COL: the column stands still | random |

### 7.2 Pace
`node fpga/figures/src/scroll-mode4.mjs`, with the other shapes added. Compared with the lab's charge for the same command (`core/scld2.js`, `ceil(252 n / 125)`).
| Case | Limit |
|---|---|
| **Scroll, mode 4, at 2x, 4x, 8x and 1x held** | **1.05 x 194,053 = 203,755 ticks**, 0 late lines |
| Modes 1 to 4: scroll, clear, box 64 x 64, copies 64 x 64 up, down, 8 and 3 dots left and right | 1.05 x the lab |
| Copies of 8 words a row, all shifts | 1.05 x the lab (the tightest: 1.01 in the model) |
| 16-colour copies by 1 dot, near and far | 1.05 x the lab |
| The held full box (`fpga-scld2m` join) | 1.05, as now |
| Engine's work alone (`run`), scroll at 4x | printed; expected about 91,000; over 130,000 means rule 10 does not work |
| Scroll at 1x polled; letters; rows under 8 words | printed, no limit |

On the board: the owner's 1,000 PRINTs in MODE 4 at 4x again; expected about 199 to 205 frames.

## 8. 1x with a CPU that polls `$52`
**Why it is slow (V, C).** At 1x the engine gets one job a T-state at most, only in the slot, and the display takes about half of them in mode 4. The polling loop's own reads keep the CPU's positions busy. The jobs fall from 48,312 to about 12,000, so the scroll falls from 43 ms to about 11 ms. The lab's is 6.9 ms.

**What LeapNext can do (optional, cheap).** Let the chip hold the CPU instead of polling. While it is held every clock is the engine's (F-166), and the scroll is at the lab's pace.
| Access that waits while busy, in the lab and on the FPGA (V) | Side effect | |
|---|---|---|
| **write `$50`** | sets the parameter index, which LeapNext sets anyway before parameters | **best**: before a `$50` write the `IDLE` poll can simply go, as in `B4_SCROLL` |
| read `$55` | steps the window record index (V, `scld2_front.v`) | works; set `$54` before the next use |

Do not do this where `FILL` (command 12) may be running: in the lab a waiting access ends the `FILL` (V, `core/scld2.js` 197). There the poll stays. LeapNext must also check that no code counts on the index it left in `$50` (U).

| What a hold does | Now, up to 11.8 ms | After EB, up to 6.9 ms (C) |
|---|---|---|
| Frame interrupt | late by the rest of the hold; **not lost**: the request's count stands still while the CPU is held (V, `ts_irq.v`, F-153) | the same, shorter |
| `FRAMES`, keys | right count; one key scan late by the same time | the same |
| Music from the interrupt | one step late by up to the hold | the same |

At 2x and above there is nothing to gain: the engine already gets every free clock.

**What the hardware can still do, without touching 1x stock timing.** Both are planned already; nothing new is needed.
| | Scroll, 1x polled (E) |
|---|---|
| EB | 303,000 |
| EB + the display on bursts (R3a) | **174,000 of work: at the lab's pace** |
| The second slot at clock 18 (F-173, R2) | helps more; not modelled |

Ruled out: holding the CPU on a `$52` read while busy. The lab answers at once, so programs would see a different machine.

## 9. For the records
**Decisions to enter (next free numbers; F-203 on, as of 8ba9566)**
| | |
|---|---|
| F-203 | The engine's memory client moves aligned lines of 4 words through `scld2_ebuf`; the core, its ports and its program do not change |
| F-204 | A 4-word burst is a 12-clock job by repeated READ or WRITE, auto-precharge on the last; allowed in every slot (amends F-176) |
| F-205 | Order: W3, its board session, **EB**, storage, then as F-185. R3a keeps only the display's and sprites' use of the burst |

**`LEAPNEXT_CHANGES.md`, next free row, draft:** "The drawing engine keeps the lab's time in every picture mode at 2x, 4x and 8x, and at 1x while the CPU is held (a mode 4 scroll about 195,000 ticks, was 317,000). At 1x with a `$52` poll about 300,000 to 330,000, was 1.21 million. Results are the same. Nothing has to change. Optional at 1x: where a `$50` write follows, drop the `$52` poll before it, the write waits by itself; keep the poll where `FILL` may be running."

**SC4** then reads: "slower than the pace only for letters, rows under 8 words, and at 1x while the CPU polls". **SC3** adds: "an engine read may be up to one line (16 bytes) old".

**Three forms.** Simulator: no change. Pi 400: runs the simulator, no change; not tried on a Pi 400. FPGA: this step, inside the FPGA, no outside part beyond the board's SDRAM.

## 10. Not known
| | |
|---|---|
| U | How near the RTL comes to the model. Margins at 4x: the scroll 2.1 times, 64-byte copies 1.4 times, 8-word copies by 3 dots none (1.01) |
| U | 8x with a busy CPU: the engine gives way to it. Polling makes almost no jobs (V at 4x); copying programs may. To be measured |
| U | Bursts on the real chip: burst reads of 8 ran on the board, but as the mode register's own burst (V, `sd_engine.v`, `sdram-tester.md`). READ or WRITE repeated on 4 clocks in a row has never run there. The board session shows it |
| U | The 11 to 25 frames in the owner's test that the scroll does not explain |
| **Owner** | **Nothing to decide.** |
