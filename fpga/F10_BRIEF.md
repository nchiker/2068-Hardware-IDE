# F10 brief: CPU speed (2x, 4x; 8x settled), registers `$08`/`$09` and the slow door (for the Sonnet builder)

Written 2026-12-20 by a fresh Opus designer from `docs/RUNBOOK_FPGA_ADVANCED.md` (F-54, step F10; sections 5-7; the Log), `fpga/PLAN.md` 7b and 8,
`fpga/DECISIONS.md` (F-36, F-46, F-66, F-79, F-81 to F-93), `fpga/F9_END_REVIEW.md`, `docs/OWNER_QUESTIONS.md` (the ceiling answer) and `core/` (`bus.js`,
`clock.js`, `hwregs.js`, `contention.js`, `slow-door.js`, `memory.js`, `machine.js`, `dma.js`, read 2026-12-20). **This brief is the spec.** Every choice the
runbook leaves open is made here at bit level (section 2, recorded as **F-94 to F-102** in `DECISIONS.md`). A choice that is not here is a design question
(`fpga/stuck/F10-<n>.md`), never decided by the builder. No HDL was written with this brief; nothing in it is measured unless marked V. **Brief review
2026-12-20 (fresh Opus): `fpga/F10_BRIEF_REVIEW.md`.** Its wording fixes are in this text (marked "(review)"); its open items are part 0.

Marks as `F8_BRIEF.md`: **V** measured or read from the source named, **D** documented, **C** consensus or arithmetic, **I** our choice or an inference,
**U** unknown. **JS** = the JS machine in `core/` (the reference; every JS fact below was read from the file named, V).

## The gate (read first)
- **Baseline (V, the F9 row of `fpga/figures/budget-by-module.md`):** 11,270 cells (median of three full builds), 30 of 46 BSRAM, worst setup slack
  1.498 ns (median), slices 73.3% (median; highest stamp 74.6%).
- **Owner's ceiling (2026-12-20, `docs/OWNER_QUESTIONS.md`):** 12,500 cells, 30 of 46 block RAMs (unchanged), slices at most 80%. Fit claims need V
  figures, medians of three stamps (F-66).
- **Room:** 12,500 − 11,270 = 1,230 cells, above F10's step budget of 600 plus Gowin's noise of about 100: **F10 runs whole.** It uses **no block RAM** (a
  build that infers one is a stop). The step budget (600, runbook) binds the whole-machine delta; the ceiling binds the total (F-102).
- **For the owner, not a stop:** after F10 the room under 12,500 is 1,230 minus F10's measured delta. If F10 uses most of its 600, the room left (about
  630 or more) is below F11's budget (800): F11 would need the ceiling raised again or savings (lean build −1,742, V; F-52's HDMI savings about −400, I).

## 0. Rules for this step
- **Do not touch:** `core/` (a stop); `fpga/vendor/` except a new patch file in `fpga/vendor/t80/patches/` (F-97; the vendored files and `SHA256SUMS` stay
  as they are); `docs/FPGA_ARCHITECTURE.md`; `fpga/rtl/scld2/` and the Engine 2 work; `~/Projects/LeapNext`, `~/2068-Leap` (read only); `~/fpga-src`
  (never run scripts from it); `site/` (nothing published). F4's stock RTL changes only where section 5 says; **with the ceiling at 1x the machine is F9's
  exactly** and every existing unit passes unchanged.
- Commit with `git commit -m ... -- <your paths>` and push to `main` after each part whose tests pass; never `git commit -a`, no force-push, no new branch;
  a rejected push is reported, not pulled. On `index.lock` wait 30 s and retry. End commit messages with the attribution line the orchestrator gives you.
- **Locks.** Every Gowin build and every step-end unit: `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock <cmd>`. Every board
  session: `flock -w 1800 /home/charlie.day/Projects/2068-Hardware-IDE/out/.board.lock <cmd>`.
- **Tests: only the impacted ones, once:** `node tests/run.mjs --all --jobs 4` picks them and skips what is unchanged; nobody reruns what passed (builder,
  reviewer or orchestrator). Step-end units run once by name at part 7. No `--everything`. **Two strikes** (`PLAN.md` section 2): a test failing twice, or a
  fix that moves the failure, stops this builder (stuck page). A difference between the HDL and the JS machine that is not a fault in your HDL or bench is a
  result: stuck page, Opus classifies it.
- **Independence:** the reference is never the side under test. The JS machine (`core/`, composed from outside by the F10 fit of 2.8) is the reference for
  every trace; the bench never imports a decode table from the RTL; the slow-door ranges in the bench are read from `core/slow-door.js`'s exports and the
  RTL's are typed in Verilog (a unit checks they are the same set, as F8's door list).
- **Board work in part 8 only**, under the runbook's section 6: `openFPGALoader -b tangnano20k <file>.fs` into RAM, the `tools/fpga-*.mjs` tools. **Never** a
  flash option, the BL616 console (Ctrl+X), any `clk` command, USB reset tricks, or writing to an SD card. The owner's SD card is in the slot (its menu lists
  Classic, Classic+\*, Leap V2; `DEFAULT.TXT` Classic: F9 end review); nobody watches the monitor: screen checks are `fpga-screen.mjs` dumps, sound checks
  are report lines. Board stop rule: `CLOCK BAD`, a load that fails twice, or no serial answer: no more board work. **Keep a log** of every board session
  (`tee` into `out/f10-board/`; the F8 and F9 end reviews' M4/M2).
- **Docs:** one STATUS line per part in your report (the orchestrator edits `docs/STATUS.md`); when you measure something, update `docs/FPGA_OVERVIEW.md`
  and `docs/HANDOFF_FPGA.md` in the same part (check `git status` on them first). **Sizing (F-66, F-79):** measured cells, registers, block RAM and slack go
  only into the F10 row of the Steps table in `fpga/figures/budget-by-module.md` (with a per-module sub-table), in the same commit as the part that measured
  them; other files link to it. Estimates keep their mark (I).
- **Three ROMs (F-58):** each step end proves Classic unchanged (CRC DF0E1EB8 at frame 199 from hand-over, at 1x), `programs` and `rom-compare` still match
  stock (untouched: `core/` is not changed), Classic+\* passes its board checks, LeapNext's images still load, and the FPGA note says which LeapNext needs F10
  meets (speed; it still needs SCLD 2). A part that works with only one ROM is not done.

## 1. What F10 builds, and what it does not
**Built:** the CPU at **1x, 2x and 4x** of stock with **exactly the JS machine's timing** (no extra wait anywhere: the trace compare stays exact; a design
target, C: at 4x it rests on two one-SDRAM-clock paths that no Gowin run has timed yet and on margins of 1 to 3 SDRAM clocks or about 1 tick, section 12;
U until part 4's benches and trial pass, review); the
**ceiling** (the FPGA's form of the lab's speed panel: per set from the card, or a developer frame) and registers **`$08`** (speed set by software, at most
the ceiling; reads the speed in effect, 0 while a tape plays) and **`$09`** (the ceiling, read only) with the gateway; the **slow door** (stock routines timed
by T-states run at 1x: BEEP and the key click, DELETE's repeat delay, the key-wait pause, the tape routines, EXROM's "press any key" pause); **1x while
the tape player plays**; contention, the frame interrupt and the DMA (F9) at every speed exactly as JS times them; one report line.

**Not F10:** **8x** (F-94: not built on the Tang Nano 20K; `$09` reads at most 2 here); SCLD 2 and the video ROM's tags (the video ROM and screen banks are
not in the HDL); a cartridge; changes to `core/` (the simulator-side proposals of section 2.7 are recorded for a later step); the second AY and the new keys
(F11); publishing.

## 2. Decisions (F-94 to F-102)
### 2.1 The speeds this board builds; 8x (F-94)
- **Built: 1x, 2x, 4x, all with zero extra waits** (the JS machine has no memory waits at any speed, V `bus.js`). `$09` reads 0, 1 or 2; the ceiling
  register holds 0-2; any request for 8x (a `SPEED.TXT` of 8, `$C5`=`$B3`, frame `8C 03`) gives 4x. `$08` writes keep JS's rule (`SPEEDS[min(v,3)]`, then
  at most the ceiling), so a program writing 3 gets the ceiling, as in the lab with the panel at 4x.
- **8x is not built on this board. Why (C, arithmetic on the F9 port, `ts_sdram_port.v` header, V):** at 8x a CPU read has 2 ticks from T1 to the edge
  that takes the byte; the port's best path (section 2.4) gives the byte 4 ticks after T1 (F-36's ideal path 3); the M1's refresh rows are 2 ticks, under one
  12-clock refresh job; and a short DMA go (F9) cannot finish its SDRAM jobs before the CPU's next fetch at 8x without the CPU waiting. Each is a CPU wait the
  JS machine does not have. **Settled by `PLAN.md` section 8 without a simulator change:** section 8 lets the simulator follow a *better* design; one wait a
  read (F-36) is this board's limit, not a better design, so the simulator does not follow it. Instead the board's top speed is 4x: programs already handle a
  ceiling below 8x (the ceiling is the user's choice in the lab, which labels 8x "experimental", `core/config.js` `speedLabel`), so **no program can tell this
  machine from the lab set to 4x**. No D-item. **But (review):** `CLAUDE.md` makes the top speeds optional *on the Pi 400*, because they may need an FPGA;
  it does not make them optional per form. With 8x not built here, no physical form runs the owner's first what-if priority at its top speed, and F-36's
  SRAM board (the reason 8x stays FPGA-feasible, C, not designed) is not bought. So this is an owner question the owner must hear now, not only at the
  step's end: owner question 1 (section 14). It does not hold up the builder: 1x, 2x and 4x are needed by every answer. 8x on this board would need either
  the simulator's 8x slowed (one wait a read and a longer DMA stall) or a later SDRAM fast-path design; F-36 already names the SRAM board as the way to 8x
  with no waits.
- **Fallback, decided now:** if one of 4x's two new timing paths (2.4: `rd_q` into T80, and the fast go) still fails the slack rule after the one change
  Opus allows (one change for both paths, once in the step: F-118), the top speed becomes 2x (`TOP=1` build parameter removes the 4x read path **and the fast go**: at 2x the F9 go at clock 6 gives the byte in
  `rd_q` at 16 and `ram_q` at the machine edge at 20, before T80 takes at 32, so 2x needs neither (review, C); `$09` at most 1) and 4x joins owner question
  1. Not a strike against the builder.

### 2.2 The CPU T-state generator `ts_speed` and the CPU events (F-95)
**Today** every CPU event is a video phase: the CPU's T-state is 8 ticks, its clock enable is phase 7, reads start at phase 0 of the RD row, writes and takes
are at phase 6 (F-27, F-30). **F10** adds a CPU T-state counter; video phases stay for the video, the interrupt's rise, contention's table and the DMA's 1x
slots.
- **`ts_speed` (clk_mach)** holds: `setting[1:0]` (`$08`'s value; set to the ceiling by `mrst` and by the start-up door, as `hwregs.reset()` →
  `bus.setSetting(bus.speed)`), `slow` (the slow door's flag), `eff_r[1:0]` (the speed of the T-state running), `ctr[3:0]` (ticks left in it), `al` (this
  T-state is a 1x entry, below). It outputs one-tick strobes **`c_first`** (the T-state's first tick), **`c_take`** (the tick that replaces phase 6) and
  **`c_last`** (the tick that replaces phase 7: the CPU's clock enable unless a stop holds it), and `run` (a T-state is running, not a stop).
- **Speed in effect, as JS (`bus.js` `applyClock`, `retag`, `effective`):** `base = tape ? 0 : min(setting, ceiling)`; `gate = base != 0`; `eff =
  (gate && slow) ? 0 : base`. A T-state of speed e lasts **L = 8 >> e** ticks (8, 4, 2). `c_take` is the tick with `ctr == 1` when L ≥ 2 (at 1x phase 6,
  at 2x the 3rd tick, at 4x the 1st). `c_last` is `ctr == 0`.
- **When the speed is decided:** in the **first tick of every T-state**, from what holds then (combinational), because JS changes the clock before the
  T-state that uses it:
  - **Start-up door (review):** JS's start-up door runs inside `fetch` before the retag (`tell` → `startup()` → `hwregs.reset()` → `setSetting(speed)`),
    so the fetch at `$0D31` itself already runs at the ceiling. The door's `setting <= ceil` must reach `eff` combinationally in the first tick of that
    fetch's T1, as the tag does; a registered update would run that T1 at the old setting (a mismatch after a program's `$08` write and `NEW`/`USR 0`).
  - **Slow door (JS `fetch` → `retag`, before contention and before the 4 T):** in the first tick of an opcode fetch's T1 (T80 patch output `Cyc1 = fetch`,
    2.4; not an interrupt acknowledge, which JS's `ack()` does not tag), `slow <= gate ? tag(a) : 0`, and this T1 already uses the new eff. Prefix bytes are
    fetches too (JS calls `fetch` for each M1; T80 makes an M1 for each), and a HALT's repeated fetches at PC retag as JS's halted `bus.fetch(s.pc)` does
    (`z80.js` line 980, V). When `gate` goes 0 (a `$08` write, the ceiling, the tape), `slow <= 0` (JS: `if (!gate) slowNow = false`).
  - **`$08` write (JS: the pair is undelayed, `portCycle` does `pass(1)`, then `portWrite` → `setSetting` → `applyClock`, then `pass(3)` at the new speed):**
    decoded in the first tick of R2 of the `OUT` to `$2F` with `sel = $08` (the same pins F9's `go_seen` uses, `io_wr_start`, which F9 showed valid at R2
    phase 0, V), so R2, R3 and R4 run at the new speed. (`docs/HARDWARE_CONTROL.md` says "a write acts from the next instruction"; JS acts from R2: the HDL
    follows JS, and part 8 corrects that sentence in the doc.)
  - **Tape:** `tape` (the tape player playing, `ts_tape`) is sampled into `ts_speed` only in the first tick of an opcode fetch's T1 (**D-F10-3**: JS changes
    the clock at the tick the deck starts or stops; the FPGA's player is started by a developer frame, never on the JS deck's tick, so the instant was never
    the same; benches drive both sides at the same instruction boundary).
- **The 1x entry (JS `setDiv`: a change *to* 1x rounds the tick up to a multiple of 8; a change up waits for nothing):** when a T-state starts at 1x and the
  previous T-state was not 1x, it lasts **8 + ((8 − ph) mod 8)** ticks (ph = the video phase of its first tick), so its `c_last` is the first phase-7 tick at
  least 7 ticks after its start; `al` marks it. Its pins are the T-state's own for all those ticks (JS draws nothing during the rounding; the writer draws it
  as part of this T-state, 2.6). At 1x from reset every T-state starts at phase 0, so **with the ceiling at 1x, `c_first`/`c_take`/`c_last` are exactly phases
  0/6/7 of every non-stop row** (the 1x equivalence of part 3).
- **Every CPU-side use of `ph` moves to these strobes** (`ts_contend`'s `edge_tick`; `ts_machine`'s `fetch_go`, `read_go`, `read_take`, `fetch_take`, `intack`,
  the snoop's count, `straddle`'s clear; `ts_ports`' `io_rd_start`, `io_rd_take`, `io_wr_start` and the write strobe; `ts_mem`'s CPU read start and write
  strobe; `ts_sdram_port`'s `ram_q` load). **Video-side uses stay on `ph`:** `ts_video`, the picture reads, the dump (phases 4-5), `ts_irq`'s rise,
  contention's table, the port's 1x slot (`ph == 1`), the DMA's 1x slots and `pause` window source. Part 3's first job is a table of every `ph` in
  `fpga/rtl/stock` and `fpga/rtl/board`, each marked CPU or video, in the FPGA note.

### 2.3 Contention, the frame interrupt and the DMA hold in ticks (F-96)
- **Contention (JS `waitTicks`: `d·8 − (since & 7)` ticks, d = the table at the video T-state holding the access's start tick):** a point is decided as now
  (F-26: pins, `elig`, `nodelay`, `fast_c`) at the point row's `c_last`; the stop is **w = 8·d − p ticks**, where d and p come from the point row's
  **effective first tick** e (its first tick; for a 1x-entry T-state, the first phase-0 tick inside it, which is where JS's rounded tick lands): `ts_contend`
  latches at e the pattern index's result `nstop_e` (0-6, from `lt` and `line` at e as today's `in_area`/`pidx`) and `p_e = ph` (3 bits). After a point row's
  withheld clock enable, a 6-bit tick counter `wl` holds the CPU for w ticks (no `c_*` strobe, `run` 0, the trace's STOP ticks); then the next T-state starts.
  At 1x p_e = 0 and w = 8·nstop: the same rows as today. Port waits (point 2, the ULA wait in R2) use R2's e the same way (JS waits at R2's start).
- **The frame interrupt (JS `machine.js`: `requestUntil = end + 32·8 + waited`; taken iff an instruction starts at a tick < `requestUntil`):** the rise stays
  (set at the edge ending phase 6 of the frame's last T-state, F-29). The clear becomes a **tick count**: `cnt` (9 bits) counts the ticks after the rise:
  **tick `end − 1` always**, then from tick `end` on every tick that is not `pause && straddle` (F9's rule, now per tick), and the request clears at the edge
  ending tick `end + 254 + waited` (cnt reaching 256), or at the acknowledge. (Review: JS's `waited = stallTo − max(end, stallFrom)` counts only stall ticks
  at or after `end`. Skipping a paused tick `end − 1` would clear one tick late whenever a DMA hold covers the frame's last tick, and that shows even at 1x:
  `requestUntil` = S + 256 is a multiple of 8, so an instruction starting exactly there would take the interrupt in the HDL and not in JS. F9's phase-6
  count never looked at tick `end − 1`, which is why F9 was exact.) T80 samples INT at the clock enable ending an instruction's last T-state (tick b − 1 for an instruction starting at b), so it sees
  the request iff b < `requestUntil` (C). At 1x this clears at the same edge as F9's 32 phase-6 events (T 31 phase 6 = end + 254, C).
- **The DMA hold (JS `dma.js` line 102: the stall ends at `ceil8(start + 4n)`; the `OUT` then runs its last 3 T-states):** with t0 = R2's first tick (the
  go, as F9), the CPU runs R2 and R3, then is held **h = ceil8(t0 + 4n) − t0 ticks**, then R4: the `OUT` ends at `ceil8(t0 + 4n) + 3L`, as JS's
  `stallTo + 3·clockDiv`. Built in `ts_contend` as a 3-state hold: count 4n ticks from t0 (15-bit, replaces F9's 12-bit `dh`), then to the first phase-0
  tick at or after t0 + 4n (S = ceil8(t0 + 4n)), then hold to S + 2L − 1 (R3's own 2L ticks overlap the start: the CE withheld at R3's `c_last` is given at tick S + 2L − 1; at 1x this is F9's H
  T-states exactly, C). `pause` (to `ts_irq`) is 1 on the ticks of `[t0, S)` (JS's `[stallFrom, stallTo)`), replacing F9's phase-6 `pw/pc` count.

### 2.4 SDRAM reads at speed: T1 start, the fast go, the byte into T80 (F-97)
**1x stays F9's port exactly** (read at phase 0 of the RD row, `ram_q` at phase 6, F-46 slots, the tape and the DMA's 1x slots). At eff > 1x:
- **T1 knowledge: T80 patch `0003-t80s-cycle-kind.patch`** adds one output to `T80s`, `Cyc1_o[1:0]`, valid while `TState = 1`: `11` opcode fetch (`MCycle =
  1` and `IntCycle_n = '1'`), `01` memory read (`MCycle /= 1`, `NoRead = '0'`, `Write = '0'`, `IORQ = '0'`), `10` memory write (`Write = '1'`, `IORQ = '0'`),
  `00` anything else; plus `T1_o` (`TState = 1`). These are the signals `T80s` itself uses at the clock enable ending T1 to drive the T2 row's RD/WR/MREQ
  (`T80s.vhd` lines 158-185, V), so they are valid in the T1 row (C; T80's microcode outputs follow IR and MCycle, both registered at the enable that starts
  T1). A build patch like 0002 (Gowin and every bench), applied by the existing patch step; the bench checks it (part 3).
- **The read starts in T1:** at eff > 1x, `ext_rd` (and `fetch_go`, `read_go`) fire in the **first tick of T1** of a cycle with `Cyc1` = fetch or read (any
  region: block-RAM reads also start there; their output registers hold the byte while the address holds). The doors' fetch compare, the same-fetch remap
  (`$3D00`, F-76) and the slow-door tag are evaluated in that tick (address and `Cyc1` are valid there; JS calls the watchers before the fetch, V).
  **The tag follows the chunk's ROM, not the door's patch (review, V `command-hw.js` `mapMemory`, `memory.js`):** the command part replaces `map.read[0]`
  with its patched copy but leaves `map.slow[0]` (the EXROM's tags), so the tape door's `JP $2009`/`JP $200C` at `$0068`/`$00FC` (inside the tagged
  `$0068-$01AA`) runs at 1x in JS (a 1x entry), and `$2009` in the command bank runs fast. The HDL's tag uses the address and the EXROM-shown flag only,
  never the patch mux. Also: in boot mode the boot ROM is shown in place of HOME; the HOME-shown flag for the tags is 0 there (moot while the boot program
  runs at 1x, 2.8).
  `read_take` stays at the take tick of T2 (`c_take`). Almost no SDRAM read meets a stop between T1 and T2 (`$8000-$FFFF`, mapped chunks and chunks 0-1 are
  not delayed). The exception (review, V `bus.js` `delayed`, `memory.js`): the EXROM paged by `$F4` into chunk 2 or 3 is delayed by address. Then `rd_q`
  holds the byte through the stop (no other CPU read can come between), so the take is still right; part 4 (g) adds one such read.
- **The fast go:** the SDRAM side takes a CPU read in the clock after the machine registers it (`go` at SDRAM clock 5 of the request tick, combinational from
  `rq_rd && !rd_d && idle` and the job fields straight from `addr_m`/`bank_m`, both machine-domain registers launched at clock 4): a one-period path between
  registers, as F-46 requires. The byte is in `rd_q` at clock 15 (C, `ts_sdram.v`: `rdata` at go + 9, `rd_q` the clock after). At 1x the go stays at clock
  6 (F9 exactly). **The fast go is 4x only** (review): at 2x the clock-6 go is early enough (2.1's fallback). **It is a second timing risk** (review): it
  puts a cross-domain term (`rq_rd`, launched at clock 4) into `go`, and `go` drives `jc`, `k_l`, `b_l` and the command pins. That is the `due` → `go` path
  F-92 found thin (fanout 72 before its fix). The part 3 trial reports it by name.
- **The byte into T80:** at **2x** `ram_q` loads from `rd_q` on the first machine edge after `rd_ok` (clock 16; T80 takes at clock 32 of T1's start: 16
  clocks spare, C). At **4x** T80's data input takes the read byte **from `rd_q` directly** (T80 takes at clock 16; `rd_q` set at 15 and held until the next
  CPU read completes): a one-SDRAM-period path from an SDRAM-domain register through the memory mux, the patch mux and the snoop into T80's input
  registers. (`rd_q` is already the chosen byte: the lane select is in the SDRAM domain, `ts_sdram_port.v` `rd_q <= rdata[8 * c_addr[1:0] +: 8]`, V,
  review.) **This and the fast go are F10's two risky paths** (named in section 12; the fallback is F-94's 2x). F-36's "16 clocks free at 4x" assumed a
  request registered at SDRAM clock 1 from T80's address. F-46's port registers it at clock 4, which leaves 1 clock (review, C).
- **Writes at speed:** posted as now, at the write row's `c_take` (T2). At 4x the job (12 clocks) ends before the next T1's read reaches the engine (C:
  write registered at clock 12 of T1's start, done at 26; the next T1 at 24, its fast go at 29).
- **Refresh at speed (no job may delay a CPU read):** at eff > 1x the port's slot (`s_pend`) is raised only (a) in the first tick of an M1's first refresh
  row (T3: T80 shows RFSH there), (b) on a stop tick with at least 4 ticks of the stop left, (c) on every tick while the DMA holds the CPU or the machine is in
  reset (F9's rules). The 1x slot (`ph == 1`) is used only at 1x. Arithmetic (C): at 4x a refresh from T3's first tick is done at clock 33 of the M1, the
  next T1's read goes at 37; at 2x with room. An M1 comes at least every 23 T-states; at 2x a gap of about 640 + 272 clocks, plus contention stops
  (each ≤ 48 ticks, where (b) also gives slots), stays under F-46's 1,757 (part 4 asserts it on a worst-case loop).
- **The tape and the second user:** the tape forces 1x (2.2), so the second user's jobs run under 1x rules; while the speed is still fast (D-F10-3's window
  up to the next fetch) they take the refresh slots above (refresh first, then the second user, as today).

### 2.5 The DMA at speed (F-98)
JS's DMA does not change with the CPU's speed (4 ticks a byte from t0, stall to `ceil8(t0 + 4n)`, V). At 4x the CPU resumes 3L = 6 ticks after S, so F9's
movers (first job only at a phase-0 or phase-6 slot, checks taking about 5 ticks after t0) would still be writing when the CPU's next fetch needs the SDRAM,
and with D = 24 the CPU could read a display byte before it lands (C: last byte at t0 + 20 + 4n against the `OUT`'s end t0 + 6 + h, h ≥ 4n). So:
- **Pre-check (all speeds, one front):** `ts_dma`'s sequencer runs the checks of `refused()` (F-83's order) and the sums the movers need (source + length,
  target + length) **after every write to `desc` bytes 0-11** and after stop and reset, and latches the result (`pre_err[1:0]`, sums); a go uses the latched
  result at t0, so the movers can start at t0 + 1. The next `OUT` to `$2F` is at least 11 T-states later (≥ 22 ticks at 4x): enough for the sequence (about
  8-12 clocks, F9 brief, I). At 1x nothing a program sees changes (the movers still wait for their 1x slots).
- **At eff > 1x at the go:** the movers issue SDRAM jobs on any tick the port is idle (not on phase-0/6 slots), the port returns DMA words on arrival
  (`drd_ok`, not phase 5), and a due refresh is deferred until the piece ends when the piece is under 16 bytes (it takes under 40 ticks, far inside F-46's
  margin, C), else interleaved as F9 does (`slot_want`). Arithmetic (C, I): a 1-byte SDRAM-to-SDRAM go at 4x has its write done at about t0 + 9.25 ticks, the
  CPU's next read goes at about t0 + 11.25 at the earliest; 2-byte gos crossing two words finish with about 1 tick to spare. The bench asserts it (part 6).
- **Display bytes at eff > 1x land at t0 + D_s + 4k with D_s = 8** (the first SDRAM word arrives by t0 + 5, C), so every display byte lands before the
  `OUT` ends at every speed; F-92 (6) puts JS's write at t0 + 8 + 4k in these terms, so at speed the HDL lands **with JS** (the D-F9-3 mask is kept for
  speed scenarios anyway; a byte early or late outside it fails). **At 1x D stays 24** (D-F9-3 unchanged): moving it is the owner's call (owner question 2;
  recommendation: the same 8 at 1x, removing D-F9-3). (Review: D_s = 8 at speed is not the change the owner kept for themselves. It lands exactly with the
  simulator, inside the accepted 24, and 24 at speed would be a fault, a stale read-back, not a choice. The owner is still told, with question 2.)

### 2.6 The trace at speed and the reference (F-99)
- **Trace version 2, "tick rows":** one row per machine tick, the v1 row layout, a new flag **CE = bit 11** (the CPU's clock enable fires at the end of this
  tick), STOP on every tick of a stop or hold, header `version: 2`, `tpr: 1`, `speed: <ceiling>`. Records (`P.ins`) carry the instruction's end tick.
  **v1 stays for every 1x scenario** (all existing units unchanged). The compare reads both; on v2 it compares every tick's pins, STOP, CE and INT, and
  `din` on the CE tick of the RD T-state.
- **JS writer at speed (`js-trace.mjs`, today refusing `clockDiv != 8`):** each T-state of a call is `clockDiv` tick rows with the call's pins, CE on its last;
  contention waits are STOP ticks after the T-state that causes them (F-25); a 1x-entry rounding is drawn as extra ticks of the T-state that follows it (the
  fetch's T1, or the `OUT`'s R2), not STOP; a DMA stall is STOP ticks after R3 (M6 as F9, in ticks). The per-call tick check holds.
- **HDL writer (`trace_bench.cpp`):** in v2 mode a row every tick. Snapshot starts at speed preload the video counters from the snapshot's tick (any phase)
  and `slow`, `setting`, the ceiling, **the speed of the T-state before the start** (JS's `clockDiv` at the snapshot: it decides whether the first
  T-state is a 1x entry) and, if the start falls inside a request window, the interrupt's tick count (or snapshots start outside it) (bench-only preload
  inputs; review); `--replay` and the staged swap stay 1x-only.
- **Cross-check unit (`fpga-trace-ticks`):** at 1x, the v2 rows of both writers grouped by 8 equal the v1 rows (so the tick writer is checked against the
  proven one).
- **Long runs** (step-end at 4x) compare records and frames only (`--no-rows`); short scenarios compare rows too.
- **The reference: the F10 fit** (`tests/fpga-f10-fit.mjs`, new, `core/` used from outside): the F9 fit (F-81) built by `createMachine` with `speed:
  <ceiling>` (the slow door and the tape's 1x are `core/`'s own); **Classic at speed** = `createMachine({ homeRom, exRom, speed })` (no register part: JS's
  "a machine without the register ports runs at the ceiling", `tests/speed-regs.mjs`). An option starts a timed line at a chosen tick offset (for the board's
  start-phase check, section 9).

### 2.7 Pictures and sound at speed (F-100)
- **D-F10-1 (pictures):** at 2x and 4x a CPU write (memory to the display RAM, or port `$FE`/`$FF`) lands at the edge ending tick **X = W + 2L − 2** (W the
  JS write tick: memory T1's start after any wait; a port's R2 start after the ULA wait; at 1x X = W + 14, F-27). The HDL reads each 4-pixel group two
  T-states ahead (F-27), so at speed a write may show **up to one group earlier** than JS, which also paints part of a group (JS paints per 2-tick pixel,
  `raster.js`; the HDL cannot). The picture compare at speed masks exactly: **the group holding W and the group before it**, for each such write; any
  other difference fails. At 1x nothing changes (W ≡ 0 mod 8).
- **D-F10-2 (sound):** at speed an AY register write or a speaker-bit change may take effect one AY clock (16 ticks) apart from JS's; sample compares stay
  1x-only; at speed the trace checks what is written and when.
- **Proposal P-F10-1 for a later step (not F10, `core/` untouched):** the simulator follows the group rule at speed (each write seen from the group the HDL
  shows it in), removing D-F10-1; by `PLAN.md` 8, Opus decides (no software breaks: a ≤ 8-pixel tearing difference). Recorded in the FPGA note.

### 2.8 The ceiling on the FPGA, the registers, the report line (F-101)
- **The ceiling `ceil[1:0]`** lives in `ts_romctl` (never reset by `mrst`, as its other registers): **0 (1x) at power-on and at every menu entry** (so the
  published no-card behaviour and Classic's CRC are unchanged), set by the boot program before the hand-over with **`OUT ($C5),$B0+s`** (s = 0-3, 3 gives
  2), or at any time by the **developer frame `57 AB 8C s`** (live, as the lab's panel: ceiling and setting both become s, JS `bus.setSpeed`). Code `8C` is
  free (`ts_keyframe.v` uses 81-89 and 8B, V). The boot port `$C9` read bit 1 ("speed above 1x", F-60) becomes 1 in this build. **`$C5` sets `ceil`
  only (review):** `setting` stays as it is (1x from the menu entry) until the hand-over's `mrst` sets it to the ceiling. So the boot program runs at 1x
  to the end: its SPI timing and its `$CF` bank-2 writes (CPU-class SDRAM write jobs, `w2_wr`) were never designed for speed. The boot bench checks it:
  with `SPEED.TXT` 4 the T-states up to the hand-over equal those with no `SPEED.TXT`.
- **`SPEED.TXT`** (optional, in a set's folder): its first character `1`, `2`, `4` or `8` sets that set's ceiling (8 gives 4x here); missing or anything else:
  1x. The boot program reads it with the set's other files (the boot ROM image stays within F-73's 6,144 bytes: about 525 left, V `f7-rom-sets.md`;
  if it does not fit, the frame alone and a stuck page). `NEEDS.TXT`'s `SPEED` word is met by this build.
- **`$08`/`$09`** answer in `ts_gw` with the gateway (`gw_on`), as JS's register part: `$08` reads base's code (0 while the tape plays; not the slow door's
  state, JS `speedCode(bus.base)`), `$09` the ceiling; a `$08` write is the R2 decode of 2.2; a write to `$09` is ignored (JS: no owner for `$09`). The `core/hwregs.js`
  header comment ("a write takes effect at the next instruction") is wrong in the same way as the doc: recorded for a later `core/` step, not edited here. Without the gateway
  (Classic, Leap V2) the machine runs at the ceiling with the slow door and nothing answers (JS: no register part).
- **Report line `SPD C c S s E e T t N nnnn`** after the DMA line: ceiling, setting, speed in effect at the sample, tape forcing, and a 16-bit count of
  1x-entries by the slow door (so the board shows the door acting without anyone listening). Cut first if cells run short (the board then reads `$08`/`$09`
  by typed `IN`).

### 2.9 The parts list (F-102, by F-79)
Section 8. Skeleton built alone first (part 3).

## 3. Spec facts used
| Fact | Mark |
|---|---|
| Ticks per T-state 8/speed; 28.224 MHz master; the video's unit the stock T-state | V (`core/clock.js`) |
| Speed in effect: 1x if a tape plays, else 1x for a tagged opcode, else min(`$08`, ceiling); to 1x rounds the tick up to a multiple of 8, up waits for nothing | V (`core/bus.js` `applyClock`, `setDiv`, `retag`) |
| The slow door retags at each fetch, before contention and the 4 T; `ack()` does not fetch; a halted CPU fetches at PC | V (`core/bus.js` `fetch`, `core/z80.js` 980) |
| Tag ranges HOME `$03F3-$0435`, `$0354-$0358`, `$09ED-$09F1`; EXROM `$0068-$01AA`, `$08B0-$08B4`; by address in whatever HOME/EXROM image is shown; none for RAM, the DOCK, mapped chunks, a command bank | V (`core/slow-door.js`, `memory.js`, `mapper.js`) |
| `$08` reads base (0 while a tape plays), `$09` the ceiling; write `SPEEDS[min(v,3)]` then at most the ceiling; reset and the start-up door: setting = ceiling; the write acts from R2 of the `OUT` | V (`core/hwregs.js`, `bus.js` `out`/`portCycle`) |
| Contention wait `d·8 − (since & 7)` ticks; table index `(vt − 8,991) & 7` on lines 40-231, T 31-158 | V (`core/contention.js`) |
| Interrupt request until `end + 256 + waited` ticks; taken at instruction start | V (`core/machine.js`) |
| DMA: 4 ticks a byte at every speed; stall to `ceil8(start + 4n)` | V (`core/dma.js`) |
| F-46 port timing: request registered at clock 4, go at 6, `rd_q` at 16; 12-clock jobs; write go at 30 | V (`ts_sdram_port.v`, `ts_sdram.v` headers) |
| T80s drives T2's RD/WR/MREQ from `MCycle`, `TState`, `NoRead`, `Write`, `IORQ`, `IntCycle_n` at the enable ending T1 | V (`fpga/vendor/t80/T80s.vhd` 144-190) |
| A 9th ROM bit costs +2 BSRAM (inferred) | V (F8 part 0, `budget-by-module.md`); not used here (2.2: tags by address) |

## 4. Exact formats
- `Cyc1_o[1:0]`: `11` fetch, `01` read, `10` write, `00` other; with `T1_o`.
- `ts_speed` ports: in `clk, tick, rst, mrst, startup, ceil[1:0], wr08 (one tick, R2's first tick), wv[7:0], tape, t1, cyc1[1:0], tag, ph[2:0], hold` (a stop or
  hold is running); out `c_first, c_take, c_last, run, eff[1:0], base[1:0], setting[1:0], slow_entry` (one tick per slow-door 1x entry).
- Speed codes everywhere: 0 1x, 1 2x, 2 4x (3 means 8x only in `$08` writes and requests, mapped as 2.1).
- Developer frame `57 AB 8C s` (s 0-3). Boot command `$C5` ← `$B0-$B3`. `SPEED.TXT`: first byte ASCII `1`/`2`/`4`/`8`.
- Report line `SPD C2 S2 E0 T0 N 01A3` (fixed width; codes as above, N hex).
- Trace v2: header fields `version 2`, `tpr 1`, `speed`; row flag CE = `0x800`.
- Speed arithmetic (written before measuring): `tests/fpga-f10-speed.mjs` prints the JS F10 fit's frames for each board speed line (section 9) and the
  T-states per pass; written in the Log before the board checks.

## 5. Files
| File | What | Part |
|---|---|---|
| `tests/fpga-mem.mjs`, `fpga/sim/trace/scenarios-f9.mjs`, `tests/run.mjs` | the F9 bench units the end review asked for | 1 |
| `tests/fpga-f10-fit.mjs`, `tests/fpga-f10-speed.mjs` | the reference; the speed figures | 2 |
| `fpga/sim/trace/js-trace.mjs`, `format.mjs`, `compare.mjs`, `trace_bench.cpp`, `frames.mjs` (D-F10-1 mask), `scenarios-f10.mjs` | v2 tick rows, masks, scenarios | 2, 4-6 |
| `fpga/vendor/t80/patches/0003-t80s-cycle-kind.patch` | `Cyc1_o`, `T1_o` | 3 |
| `fpga/rtl/stock/ts_speed.v` (new) | 2.2 | 3, 5 |
| `fpga/rtl/stock/ts_contend.v`, `ts_irq.v`, `ts_machine.v`, `ts_ports.v`, `ts_mem.v` | 2.2-2.4; ceiling 1x = F9 | 3-5 |
| `fpga/rtl/board/ts_sdram_port.v`, `ts_board_mem.v`, `ts_doors.v`, `ts_gw.v`, `ts_romctl.v`, `ts_keyframe.v`, `ts_top` | 2.4, 2.8 | 3, 4, 7 |
| `fpga/rtl/board/ts_dma.v`, `ts_dma_mv.v` | 2.5 | 6 |
| `fpga/rtl/board/ts_report.v`, `ts_xfer_m.v`, `fpga/gen-board.mjs` source list | `SPD` line | 7 |
| `fpga/boot/boot.asm`, the boot bench's card images | `SPEED.TXT` | 7 |
| `tools/fpga-keys.mjs` (`--speed s`), `tools/fpga-screen.mjs` (`--speed s` for the JS side) | 2.8 | 7 |
| `tests/fpga-spd.mjs <part>` | the units of section 7 | 3-7 |
| `fpga/figures/f10-speed.md` | the FPGA note | 8 |

## 6. Parts, in order (commit and push each when its tests pass)
### Part 0. Brief-review fixes, decisions, gate
F-94 to F-102 are in `DECISIONS.md` (this brief's commit). Apply the brief review's findings (`fpga/F10_BRIEF_REVIEW.md`: its fixes are in this text; its
open items O1 and O2 are settled: F-117, skeleton limit 440; F-118, one Opus change for both 4x paths). Write the gate's figures in the Log (12,500 − 11,270 = 1,230).
Read `T80.vhd`/`T80_MCode.vhd` for `NoRead`/`Write`/`IORQ` in T1 and write what you find (C) in the Log.

### Part 1. The F9 bench units the F9 end review asked for (no RTL change)
`fpga-f9-memory-tap` (`demos/memory.tap` 200 frames), `fpga-f9-dma-tap` (`demos/dma.tap` 100 frames; its video-memory lines give error 1 on both sides),
`fpga-f9-words` (`*put`, `*get`, `*store`, `*fetch` typed, each to idle), on the board bench at 1x, trace-compared with the JS F9 fit (rows, records, RAM at
the end, pictures with the D-F9-3 mask). Split until each is under 30 s warm, or tag it step-end. **Each can fail:** run once with a planted fault each (a
bank-3 byte flipped for the memory tape, F9's `LANE` for the DMA tape, F9's `NODOWN` for a word that copies down) and record the row found. Also the F9 end
review's M1 (FIT0 from one define) and M3 (D-F9-3 named in `known.mjs` or F-92 (6)'s places corrected) if those files are touched.

### Part 2. The reference and the trace at speed (no RTL change)
The F10 fit; `fpga-f10-speed` (prints section 9's JS figures); trace v2 in both writers, the compare, D-F10-1 in `frames.mjs`; `fpga-trace-ticks` (2.6's
cross-check on boot 3 frames and `int-mix` 2 frames). **Tests:** `fpga-f10-fit` (composition; `$08`/`$09` at each ceiling 1, 2, 4 as `tests/speed-regs.mjs`
expects, on the fit), `fpga-trace-ticks`. `fpga-f10-speed` must be able to fail (review): it asserts that each timed loop's frames fall as the speed
rises, and that the `BEEP` line's frames are the same at every speed (the slow door). **Planted:** the JS tick writer drawing a contention wait before its
T-state (the cross-check fails, kind `stop`); the D-F10-1 mask widened by one group (a write shown two groups early must fail the frames compare; run on a
JS-only pair with one frame's write moved, review).

### Part 3. The skeleton (fixed hardware, ceiling 1x), the Gowin trial
`ts_speed` complete with the comparators; the strobes replacing every CPU-side `ph` (the table of 2.2); `ts_contend`'s tick stops, `e` latch and tick hold;
`ts_irq`'s tick count; patch 0003 applied and `Cyc1` registered into a flag the port reads (so synthesis keeps it); the ceiling register, `$C5` commands,
frame `8C`, `$C9` bit 1, `$08`/`$09` in `ts_gw`; the port's fast-path registers and the DMA pre-check latches driven. **Gowin synthesis trial** in its own
folder (`out/fpga/build/f10trial/`, never `out/fpga/build/ts/`), three stamps, per-module rows into the F10 row (F-66). **Stop rule (F-79):** skeleton over
440 (F-117) or a module over its limit (section 8): stuck page, fresh Opus. The trial's timing report names the worst path into T80's `DI_Reg` from `rd_q` and
the worst path into `go` from `rq_rd` (review: both are 4x's risks, 2.4).
**Tests:** every impacted unit once with the ceiling at 1x (they are impacted by the RTL change: `fpga-stock-*`, board, F8, F9 units): **they must pass
unchanged** (the 1x equivalence). New `fpga-spd-cyc1`: on the boot trace (1x), every T1 row's `Cyc1` equals the kind the next row's pins show. `fpga-spd-regs1`:
with the gateway at ceiling 1, `$08`/`$09` read 0, writes 0-3 and 200 change nothing (JS F10 fit at 1). **Planted:** `ctr` loaded with L instead of L − 1
(kind `stop`, first row of `fpga-stock-boot`'s trace); `Cyc1` read and write codes swapped (`fpga-spd-cyc1` fails); the ceiling clamp left out of
`$08` writes (at ceiling 1 a write of 2 runs at 4x: `fpga-spd-regs1` fails, review). `fpga-spd-cyc1` also runs on `int-mix` (IM 2's vector reads, the
acknowledge's `00`), not only on boot (review).

### Part 4. 2x and 4x running (T1 start, fast go, the byte into T80, refresh at speed)
**Tests** (`fpga-spd-core-2x`, `-4x`, v2 rows against the F10 fit or stock at that speed): (a) a RAM loop at `$8000` reading and writing (2 frames);
(b) a loop in the picture area reading and writing the display RAM and the system variables, started at each of the 8 video phases; (c) interrupts: `EI`/
`HALT`, IM 2, the request ending inside an instruction at several boundaries; (d) stock boot from a snapshot, 20 frames; (e) Leap V2 from bank 2, 20 frames
(the SD ROM path); (f) Classic+\* `*FILL 40` typed (doors at T1, the command bank at speed); (g) code in a mapped bank (bank 3), and a read of the EXROM
paged into chunk 2 inside the contended window (an SDRAM read with a stop between T1 and T2, review); (h) the refresh worst
case: a contended `INC (IX+d)` loop in the picture area, `gap_max` asserted under 1,757 and `late_cnt` 0 in every scenario. **Planted, one per kind:** w =
8·d (p not subtracted; kind `stop`); the 4x read started at T2 (kind `din`: the stale byte); refresh on the 1x slot at speed (kind `din` or a LATE count);
`ts_irq` counting phase-6 events at speed (kind `int`).
**Mid-step Opus review here** (section 11).

### Part 5. The slow door, `$08`, the tape's 1x
**Tests** (`fpga-spd-slow`, 2x and 4x): `BEEP .01,0` (PARP, every tagged byte executed), DELETE held (the `$0354` loop), the key-wait pause (`$09ED`), EXROM's
`$08B0` pause, `SAVE` with the bench capturing MIC (its edges at 1x times, equal to JS's), `LOAD` from the bench's tape model with the tape flag driven on both
sides at one instruction boundary, an interrupt inside a tagged loop (its acknowledge at 1x, as JS), `$08` writes 0-3 and 200 at each ceiling inside and
outside the contended window (the 1x entry at R2), `$08` read while the tape plays (0); with the gateway at ceiling 4x, `$08` = 0, then `NEW` (the fetch at
`$0D31` runs at 4x, 2.2's start-up door, review); Classic+\*'s tape door at 4x (`SAVE` through `W_TAPE` with the storage bank: the patched `JP $2009`
runs at 1x as a 1x entry, `$2009` runs fast, review). The unit that compares the RTL's tag ranges with `core/slow-door.js`.
**Planted:** `$0435` untagged (kind `stop`); no 1x-entry alignment (kind `stop`); `$08` acting at R3 (kind `stop`); `$08` reading eff instead of base (kind
`din`); the tape not forcing 1x (kind `stop`); the start-up door's setting registered, acting one T-state late (kind `stop`, review); the tag cleared
where the door's patch shows (kind `stop`, review).

### Part 6. The DMA at speed
**Tests** (`fpga-spd-dma`, 2x and 4x, t0 at each of the 8 video phases): n = 1, 2, 3, 5 with unaligned source and target (SDRAM to SDRAM, display to and from
SDRAM, place 1), 64, 4,096, 6,000 (two goes), an overlapping down copy, a fill, a go whose hold crosses the frame end, the request's pause, and **the next
instruction reading the last display byte back** (it must see the new byte); `MVFLAGS late 0 bad 0`, `late_cnt` 0, `gap_max` < 1,757, the last DMA job ends
before the CPU's next SDRAM job. The 1x DMA units (F9) are impacted and run once unchanged. **Planted:** h by the 1x formula at speed (kind `stop`); `pause`
from phase-6 events (kind `int`); D = 24 at speed (kind `din`: the read-back); refresh not deferred for a short piece (a late count); a paused tick
`end − 1` not counted by `ts_irq` (kind `int`, in the hold-across-the-frame-end scenario with the go's t0 placed so that the instruction after the
`OUT` starts exactly at `requestUntil`, 2.3; also run once at 1x, review).

### Part 7. The ceiling from the card, the report line, the Gowin build, the step-end units
`SPEED.TXT` in the boot program (boot bench with images made by `mkfs.fat`/`mcopy`: `SPEED.TXT` of 1, 2, 4, 8, `x`, missing; the boot program's
T-states to the hand-over the same in each, 2.8); the `SPD` line; `fpga-keys --speed`; `fpga-screen --speed` (both take the multiple 1, 2, 4 or 8; the tool
sends code s, review). **Planted (review):** `8` stored unclamped as code 3 (`$09` reads 3: the boot bench fails). `node fpga/build/build.mjs ts` with three stamps (F-92's method), the F10 row (cells per module, registers, block RAM,
slack per clock, slices). **Step-end units, once by name:** `fpga-board-boot`, `fpga-board-programs`, `fpga-f8-classicx`, the part 1 units tagged step-end,
and new `fpga-f10-classic4x` (Classic boot 300 frames from hand-over at 4x against JS stock at 4x, records and frames) and `fpga-f10-programs4x` (`androids`
150 frames at 4x).

### Part 8. Board checks, demo, docs, the FPGA note
Section 9; `docs/HARDWARE_CONTROL.md`'s CPU speed section: one FPGA paragraph (a link to the note, no figures) and the "next instruction" sentence corrected
to JS's rule; `docs/PI_HARDWARE.md` three-forms row; `FPGA_OVERVIEW.md`, `HANDOFF_FPGA.md`. **End Opus review.**

## 7. Units for `tests/run.mjs` (run `git status tests/run.mjs` before editing it)
```
const SPD_HDL = [...MEM_HDL, 'tests/fpga-f10-fit.mjs', 'fpga/vendor/t80/patches'];
'fpga-f9-memory-tap', 'fpga-f9-dma-tap', 'fpga-f9-words':  test(MEM_HDL, ['memory', '<group>'], 'fpga-mem')   // part 1; stepEnd() where over 30 s warm
'fpga-f10-fit':      test(['tests/fpga-f10-fit.mjs', 'tests/fpga-f9-fit.mjs', 'core', 'roms/commands.bin'], ['fit'], 'fpga-spd'),
'fpga-f10-speed':    test(['tests/fpga-f10-fit.mjs', 'tests/fpga-f10-speed.mjs', 'core', 'roms/commands.bin'], ['speed'], 'fpga-spd'),
'fpga-trace-ticks':  test([...SPD_HDL, 'fpga/sim/trace'], ['ticks'], 'fpga-spd'),
'fpga-spd-cyc1', 'fpga-spd-regs1', 'fpga-spd-core-2x', 'fpga-spd-core-4x', 'fpga-spd-slow', 'fpga-spd-dma':  test(SPD_HDL, ['<part>'], 'fpga-spd')
'fpga-f10-classic4x', 'fpga-f10-programs4x':  stepEnd(test([...SPD_HDL, 'tests/programs'], ['<part>'], 'fpga-spd'))
```
One file `tests/fpga-spd.mjs <part>`. Each exits 77 (NOT RUN) when Verilator or sjasmplus is missing; under 30 s warm (step-end excepted); split before
shortening. No `rom-compare-f10`/`programs-f10`: F10 adds no ROM behaviour and `core/` is unchanged, so the stock and F9 forms stand.

## 8. Budget: parts list and limits (F-79, F-102)
Cells are Gowin synthesis own cells (LUT + ALU + 6 x RAM16). Estimates per item, **I** (they choose nothing; measured figures decide, F-66). Module rows
move by about ±25 between stamps, a whole build by about ±90 (V, F9 mid review): read medians of three stamps.

| Module | Adders (width) | Registers (flops) | RAMs | States | Estimate (I) | **Limit** |
|---|---|---|---|---|---|---|
| `ts_speed` (new: setting, eff, the T-state counter and strobes, the 1x-entry length, 5 tag ranges as constant compares on `a[13:0]`/`a[12:0]` with the HOME/EXROM-shown flags from `ts_mem`) | ctr − 1 (4); 2-bit min | setting 2, eff_r 2, slow 1, ctr 4, al 1, tape sync 2: **12** | none | none | 70 to 120 | **140** |
| T80 patch 0003 (`Cyc1_o`, `T1_o`) | none | none | none | none | 2 to 8 | **15** (read as the `ts_cpu` + T80 delta) |
| `ts_contend` (tick stops, the `e` latch, the 3-state tick hold, `pause`) | 8d − p (6); wl − 1 (6); hold count − 1 (15, replaces `dh`'s 12) | wl 6 (replaces 3), nstop_e 3, p_e 3, hold 15 (replaces 12), hs 2: **+17 net** | none | hold: 3 | +40 to +80 | **F9's own + 100** |
| `ts_irq` (tick count) | cnt + 1 (9, replaces 5) | +4 | none | none | +8 to +15 | **F9's own + 25** |
| CPU-event plumbing (`ts_machine` own, `ts_ports`, `ts_mem`, `ts_doors` events, `ts_cpu`): strobes for `ph`, T1 read start, doors at T1 | none | T1-read flag 1, door-at-T1 flag 1: **2** | none | none | +25 to +60 | **+80** |
| SDRAM fast path (`ts_sdram_port`, `ts_board_mem`): T1 request, go at clock 5, `rd_q` into T80 at 4x, `ram_q` on arrival at 2x, slots at speed, DMA jobs at any tick and words on arrival | none | fast 1, rslot 1, rq flag 1: **3** | none | none | +40 to +90 | **+120** |
| DMA at speed (`ts_dma` pre-check after descriptor writes, `ts_dma_mv` any-tick jobs, start at t0 + 1, D_s, refresh deferral) | the shared adder reused | pre_err 2, pre_ok 1, flags 2: **+5** (sums move from go time to write time, same registers) | none | +2 | +40 to +90 | **`ts_dma` own row + 110** |
| `ts_romctl` + `ts_gw` + `ts_keyframe` (ceiling, `$C5` B0-B3, frame 8C, `$C9` bit 1, `$08`/`$09` mux) | none | ceil 2: **2** | none | unchanged | +15 to +40 | **F9's own + 50** |
| `ts_report` + `ts_xfer_m` (`SPD` line: 5 fields, N count) | N + 1 (16) | N 16: **16** | template stays one block | unchanged | +40 to +70 | **F9's own + 80** |
| **Skeleton total** (part 3: everything above but the DMA's any-tick movers and the `SPD` line; every register driven, nothing pruned: Gowin's register count within about 15% of the list's flops plus F9's 5,974) | | about **45** | **0 block RAM** | | 200 to about 430 (review: the skeleton rows sum to 200-413, plus the pre-check latches; the brief said 200 to 350) | **440** (F-117: 600 minus the later items' estimate tops, 160; was 400, below its own estimate, review O1) |
| **F10 total** | | about **61** | **0 block RAM** (30 of 46) | | 280 to 570 | module limits' sum 720; **step budget 600** (whole-machine delta, median of three full builds, against 11,270); **ceiling 12,500** |

**The rule (F-79):** the skeleton is built alone first (part 3); the skeleton over 440 (F-117), or any module over its limit at any Gowin run, stops the step at that
boundary with a stuck page (`fpga/stuck/F10-<n>.md`); a fresh Opus decides once (a cut, a saving, or a new limit with the reason). The module limits carry
attribution margin; the step budget and the ceiling bind. **Block RAM: none** (a module that infers one is a stop). **Slices:** over 80% is the ceiling stop.
**Timing:** worst setup slack median under 0.3 ns on any clock, or any hold violation: the build stops; one change chosen by a fresh Opus; if it still fails,
F-94's fallback (2x top) when the failing path is one of 4x's two paths, else the step stops. **The two 4x paths (`rd_q` into T80, the fast go) share that one
change, once in the step (F-118):** it must bring both to 0.3 ns in the rebuilt medians; either failing afterwards, at that build or a later one, gives `TOP=1`. Never a relaxed constraint, a lower clock, a multicycle path nobody
wrote down, or seed hunting.

## 9. Board checks (part 8; runbook section 6; board lock; RAM loads only; nothing written to flash or a card; the session `tee`d into `out/f10-board/`)
| # | Do | Pass |
|---|---|---|
| 1 | Load the F10 build; wait for the card's 3 s countdown; `fpga-read.mjs --machine` | `CLOCK OK`; `ROM CLASSIC ...`; `SPD C0 S0 E0 T0 N 0000`; CRC DF0E1EB8 at frame 199 from hand-over (F-58) |
| 2 | `fpga-keys.mjs --speed 2`, then `P R I N T 2 + 2 ENTER` typed | `SPD C1 S1`; `4`; `fpga-screen.mjs --compare-js stock --speed 2 --keys` equal |
| 3 | `--speed 4` (4x), the same | `SPD C2 S2`; equal to JS stock at 4x |
| 4 | Classic at 4x: `BEEP 1,0` typed after `PAUSE 1`, its frames printed by a timing line (Classic has no `@frames`: the line reads FRAMES by `PEEK`) | `N` grows; the frames equal the JS F10 fit's figure at 4x (printed in the Log first) and are within 1 frame of the same line at 1x (the slow door: BEEP takes its 1x time; the interpreter around it runs at 4x, so exact equality with 1x is not the rule, review) |
| 5 | `fpga-load.mjs --banks roms/commands.bin --name CLASSICX`, then `--speed 4` (4x) | `GW 1`; `OUT 39,9: PRINT IN 47` = 2; `OUT 39,8: PRINT IN 47` = 2; after `OUT 39,8: OUT 47,0`, `PRINT IN 47` = 0; `*speed 4` then `PRINT IN 47` (sel 8) = 2 |
| 6 | Speed test: `demos/speed.tap`'s timed page, or the lines of `fpga-f10-speed` (`PAUSE 1`, then a fixed loop timed by `@frames`) at `*speed 1`, `2`, `4` | each figure equals the JS F10 fit's (printed in the Log before this check). If one differs by one frame, the fit's start-offset option is run for offsets 1 to L − 1: a match there is recorded as the start phase (C), not a fault; no match is a fault; two figures of one speed in the session that need different offsets are a fault too (review) |
| 7 | DMA at 4x: the F9 end review's line (`*dma 255,16384,0,0,6912: PAUSE 1: LET f=@frames: FOR i=1 TO 40: *dma 0,0,255,16384,6912: NEXT i: PRINT @frames-f`) after first putting known bytes in bank 0 | the figure equals the JS F10 fit's at 4x; screens equal; `LATE 0000` |
| 8 | A short tape at ceiling 4x: `fpga-tape.mjs` with a demo whose needs are met (`demos/memory.tap`), `LOAD ""` | it loads and runs; `SPD ... T1` while playing; the idle screen equals the JS F10 fit's |
| 9 | Menu (`--menu`), key 2 (Leap V2 from the card), then `--speed 4` | Leap V2's start screen equal to JS `leap-v2` at 4x once idle |
| 10 | LeapNext's three images over serial (sums), not started; then menu, key 0 | `IMG` LEN/SUM equal; Classic, `SPD C0`, CRC DF0E1EB8 |
| 11 | 5 minutes at 4x with CLASSICX, read once a minute | LOST, SLIP, LATE 0; lines unchanged |
**Leave loaded** the F10 build with Classic at 1x (check 10's state). Nobody listens or watches: a picture or sound judgement at speed is an owner task.

## 10. FPGA note, demo, speed test, three forms
- **Note `fpga/figures/f10-speed.md`:** what is in the FPGA (`ts_speed` and its strobes, the tag comparators, tick contention and the tick interrupt count,
  the T80 patch, the SDRAM fast path, the DMA's speed mode, the ceiling register and `SPEED.TXT`), outside parts (none new; the MS5351 at 28.224 MHz as
  F-37), block RAM 0, SDRAM slots at speed, cells and slack (a link to the F10 row, F-66), the `ph` table of 2.2, the known differences D-F10-1 to D-F10-3,
  proposal P-F10-1, **8x on this board (F-94 and F-36: why not, what it would need)**, what was not designed or measured (8x; the video ROM's tags with SCLD
  2; sound at speed judged by ear; `SPEED.TXT` on a real card: bench images only, since the owner's card is never written, review), and **which LeapNext needs F10 meets: speed (1x-4x, `$08`/`$09`); it still needs SCLD 2 to boot.**
- **Demo:** `demos/speed.tap` (exists, the lab's "Speed" demo; it reads `@MAX` and explains the ceiling and the slow door on screen) at ceiling 4x; its end
  screen equals the JS F10 fit's.
- **Speed test:** board check 6 (and 7 for the DMA).
- **Three forms:** browser: built (`core/bus.js`, `hwregs.js`, `slow-door.js`; `tests/speed-regs.mjs`, `slow-door.mjs`, `speed-cmd.mjs`); Pi 400: runs
  the lab (card release 1) with its speeds (the top speeds are optional there, `CLAUDE.md`); the speed feature on the Pi 400's own machine beyond the lab is
  **not tried on a Pi 400**; FPGA: this step (F10), 1x-4x.

## 11. Reviews (a fresh Opus each; nobody reruns passed tests)
**Brief review, before part 0:** this text against `core/bus.js`, `hwregs.js`, `contention.js`, `machine.js`, `dma.js`, `slow-door.js` line by line; the port
arithmetic of 2.4 and 2.5 against `ts_sdram_port.v`/`ts_sdram.v`; the T80 signals of 2.4 against `T80s.vhd`/`T80.vhd`; the parts list.
**Mid-step, after part 4:** the `ph` table; the 1x equivalence logs; `ts_speed` against `applyClock`/`retag`/`setDiv`; the tick stop and the `e` latch against
`waitTicks`; the tick interrupt count against `endFrame`; `Cyc1` and its unit; the T1 start and the doors at T1; the fast go and the `rd_q` path in the
trial's timing report; refresh at speed and its worst case; the v2 writers and `fpga-trace-ticks`; the skeleton trial against section 8.
**End, after part 8:** parts 5-8 the same way; the DMA at speed (pre-check equals F-83's order; h, `pause`, D_s, the read-back); the step-end logs; the
Gowin report and budget (medians); the board results (check 6's figures, the logs); the docs and marks.

## 12. Open risks, and who decides
- **The 4x byte path (`rd_q` straight into T80, one SDRAM period) and the fast go (`rq_rd` into `go`, one SDRAM period, on F-92's thin path):** the two
  new cross-domain timing risks (review: the brief named one). If slack fails: one Opus change for both, once in the step (F-118), then F-94's fallback (2x top, which drops both). (The
  brief's example, moving the lane select into the SDRAM domain, is already so: `rd_q` is the chosen byte. One candidate the review names (I, not
  designed): F-36's own path, the request taken from T80's address register at SDRAM clock 1 of T1, which brings the byte in about c9 to c12, into `ram_q`
  at the machine edge c12, so T80 takes from a machine-domain register as at 1x and 2x. It moves the risk to the address side: the doors' remap and
  the address mux in one SDRAM period.)
- **`Cyc1` validity in T1** rests on reading T80 (C); `fpga-spd-cyc1` checks every cycle of the boot trace. A mismatch is a stuck page (no guessing a fix).
- **The DMA at 4x has about 1 tick of margin** for 2-byte gos across two words (2.5, C/I); part 6 asserts it for every phase of t0. If a case fails, a
  stuck page (the alternatives change JS's stall or let the CPU wait: Opus, possibly an owner question).
- **Refresh at speed** (2.4): the worst-case gap is arithmetic (C); part 4 measures it. Over 1,757: stuck page.
- **The board's speed figures and the start phase** (check 6): at speed the CPU's T-state grid can sit at L phases against the frame; the fit's offset
  option separates a start-phase effect from a fault.
- **`SPEED.TXT` and the boot ROM's room** (about 525 bytes, V): if it does not fit, the frame alone and a stuck page.

## 13. Out of scope
`core/`; 8x; SCLD 2 and the video ROM's tags; a cartridge; the second AY and keys (F11); publishing; `docs/FPGA_ARCHITECTURE.md`; `fpga/rtl/scld2/`; any
simulator-side change (P-F10-1 is for a later step).

## 14. Owner questions and defaults (none blocks the builder's start; question 1 is to be put to the owner now, review)
1. **8x on the Tang Nano 20K** (F-94). Speed is your first what-if priority, and `CLAUDE.md` expects the top speeds to need an FPGA. With this default no
   machine you own runs 8x except the browser on a fast computer (review). Default: **not built; the board's top speed is 4x** (no program can tell it
   from the lab set to 4x). Alternatives:
   (a) 8x with one wait per read and a longer DMA stall, with the simulator's 8x slowed to match (8x would run at about 6-7x on every form); (b) a later
   SDRAM fast-path design for 8x on this board (F-36's ideal path still needs 1 wait); (c) 8x on a later board (F-36: the SRAM board). **Recommendation:
   keep the default; decide 8x with the board question after Engine 2's measured figure.**
2. **The DMA screen-byte delay at 1x** (D-F9-3, your call). F10 must land display bytes at D = 8 at 2x and 4x (2.5: with 24 the CPU could read a stale
   byte). Default: **1x stays at D = 24**. Alternative: D = 8 at 1x too, which by F-92 (6) puts the bytes at the simulator's time and removes D-F9-3 (about 0
   cells: the same mechanism; the 1x DMA units' picture mask would then be checked tighter). **Recommendation: yes, D = 8 at 1x too.**
3. **For your information:** after F10 the room under 12,500 will likely be below F11's 800-cell budget (the gate above): F11 will need the ceiling raised
   again or savings. Nothing to answer now.
