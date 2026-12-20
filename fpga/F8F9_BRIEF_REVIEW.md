# F8 and F9 brief review (before the F8 builder starts)

Fresh Opus reviewer, 2026-12-20. Read `fpga/F8_BRIEF.md`, `fpga/F9_BRIEF.md` and F-74 to F-78, F-81 to F-85 (commit 67d1398) against `core/`
(`command-hw.js` v3, `doors.js`, `mapper.js`, `hwregs.js`, `dma.js`, `bus.js`, `contention.js`, `machine.js`, `config.js` `fitNewParts`), the F7 RTL
(`ts_machine`, `ts_mem`, `ts_contend`, `ts_ports`, `ts_board_mem`, `ts_sdram_port`, `ts_romctl`, `ts_report`), T80 (`T80s.vhd`, `T80.vhd`), the trace tools
(`js-trace.mjs`, `compare.mjs`, `known.mjs`), `tests/commands-fit.mjs`, `rom-compare.mjs`, the runbook sections 1-7, F7's brief and end review,
DECISIONS F-54 onward, `budget-by-module.md` and the command banks' sources. Marks: V read in the file named, C argued from it, I opinion.

**Verdict: F8 is ready for the builder once the fixes below are in (they are, in this commit). Two blockers were design errors, fixed here; no owner
question blocks F8. F9 has one blocker of its own (the trace writer cannot trace a DMA go), also fixed here; F9 still waits on its gate.** F8 can start now,
independent of the Engine 2 work (section 4).

## 1. What holds (checked bit by bit)
- **The door table against `core/command-hw.js`** (V, every row): the 24 door addresses, the order of TRAP's three tests, `enter`'s note clearing (`word` kept for
  doors 8 and 2), the 9 patch places and 9 targets, the patch-target row after the address's own act, ERROR_READ's leave only with `inside`, `$31` keeping
  `door` and the patch, `$32` accepting any value, the tape/arming/save conditions (`R3`, `armed`/`s0`, `exromHas` = EXROM in chunk 0 with `$F4 = 1`, the
  EXROM signal, no bank, the bytes), NAME_DONE unconditional, the `letter` cases. No door address is a patch target, so the order inside a fetch is moot.
- **`homeIn`** (V, `doors.js`): `f4` bit, cartridge (none in the HDL), memory slot (none before F9), and `command !== null` for chunk 1 regardless of
  `hidden` or of the bank being past the last one: the brief's `home1 = !f4[1] && !cmd_on` is that. Read before the fetch's own `enter`.
- **The same-fetch rule** is needed exactly for the five chunk-1 doors (`$3D00`, `$3D03`, `$3D06` bank 0; `$25C8`, `$25D4` bank 3 + patch); the chunk-0 doors
  and the leaves (`$0055`, `$0D31`) cannot change what their own fetch reads. The patch is correct for its own fetch too: the mux sits at the CPU's take
  (phase 6-7), after the registers took the new values at phase 0. Path a -> compare -> mux -> `ts_mem` -> the port's request register, in 35.4 ns: C.
- **IM 2** (V `doors.js`, `T80.vhd`): JS hides the bank for the next two `cpuBus.read` after an acknowledge in IM 2 with a bank shown; T80 in IM 2 makes the
  two pushes (writes) then the two vector reads, and in IM 0 (RST 38 from `$FF`) and IM 1 no reads, so "every read between the acknowledge and the next
  fetch" is the same set without the mode. Correct.
- **Register map** (V `hwregs.js`): `$04` = `$40` with only the command part, `$05-$07` 0, `$08`/`$09` 0 at 1x, `$10-$17` `$FF` with no memory part, `$30-$37`
  as `command-hw.js` (`$37` 0), writes only to `$02`, `$08` (clamped) and owned registers. `$27`/`$2F` undelayed (`bus.js` `portCycle`: no wait at all).
- **The bank switch**: past-last reads `$FF` with no job (`romViews[command] ?? bus.open`), writes dropped (`bus.sink`), command bank wins over `$F4`, DOCK,
  EXROM (`mapMemory` order), `fast` (chunk 1 is never contended anyway). F7 refuses `banks > 248` from serial (`ts_romctl` `b <= 248`); the `cmd >= 248` guard covers
  a boot-port write above 248. The gate code (`gate.inc`) writes `$32` from slot 1 and fetches its next byte from the new bank: F7's `io_wr` at R3 phase 6
  is well before the next fetch's phase 0.
- **The store in block RAM = block 30**: F7 measured 29 of 46 (V, F7 row), tonight's ceiling is 30, so F8's +1 reaches it and F9 must add none. Consistent
  in F-73 (5), F-75, the runbook and both briefs. F9's no-block-RAM claim holds: the slot table (8 x 16 + 8 x 8) is 6 RAM16SDP4, the display FIFO 6 more; one
  write port each; the DMA's registers are flops.
- **D-F8-2, D-F9-2, D-F9-3 are real differences from the simulator** and marked: JS checks the EXROM bytes at run time (Leap V2's and LeapNext's EXROMs fail
  all 7 places in JS too, V, this review re-read the bytes); JS clears added memory at power-on (`new Uint8Array`); JS writes display bytes at `t0 + 4k`
  (`dma.js` `scld.beforeWrite`). D-F8-1 is real but far wider than the brief says (B2), and is removed by B2's fix; D-F9-1 goes with it.
- **The F8 gate arithmetic and the F9 parts list sums** (C): F8 module limits 200 + 350 + 100 + 10 + 100 = 760; F9 150 + 100 + 260 + 380 + 80 + 40 + 50 =
  1,060; F9 flops 32 + 383 = 415. The F8 flop list did not add up (I5).
- **Reference never the side under test**: the F8 fit is `core/` from outside, the door list in the bench comes from `core/command-hw.js`'s exports and a unit
  checks the RTL's typed list against it; `rom-compare`/`programs` keep their own expected outputs. Planted faults per kind exist in every part.
- **Board checks** `IN 47` = 76 (BASIC's `OUT`/`IN` use `(C)` with B = 0: no contention either way), `*FILL 40` (bank 0's `fill` is an LDIR over the
  attributes: needs no other part, V), the bank read-back through `$32` (closes F7 end review I1), the GW line, the 5-minute watch, Classic CRC before and after.

## 2. F8 findings
### Blockers (fixed in the brief and decisions here)
- **B1. A `$34` read steps the index one clock before T80 takes the byte, so index 0 and index 255 read wrong.** T80s latches `DI_Reg <= DI` on every clock
  enable with `TState = 2` (`T80s.vhd` line 187), and `T80.vhd` holds TState 2 one extra clock in an I/O cycle (`Auto_Wait_t1`): the byte is taken at the
  clock edge that ends R3 (phase 7). The brief steps the index at `io_rd_take` = R3 phase 6. During phase 7 the block RAM's output is still the old address's
  byte (registered read), but the brief's read mux `index == 0 ? s0 : bram_q` switches with the new index: a read at index 0 returns block-RAM byte 0 (not
  `s0`), a read at 255 returns `s0`. The gw-regs unit's 300-step wrap would fail and cost a strike. **Fix:** the `$34` read value is captured in a register
  `q34` at `io_rd_start` (phase 0 of R2, the first IORQ+RD row) and `xio_q` for `sel = $34` is `q34`; the index still steps at `io_rd_take`. Unit cases at
  index 0, 1, 254, 255. The same rule for F9's `$F3` (F9-I4).
- **B2. D-F8-1 is not limited to `(C)`-form instructions; its premise fails, so it is designed out.** T80 drives MREQ only in the row after a read's T1 edge
  (`T80s.vhd` lines 168-172: RD and MREQ for TState 1, defaults high otherwise), so a read's T3 row has no MREQ and `ts_contend`'s `prev_mem` does not block
  the next row: point 1 fires on the T1 of the I/O cycle after `OUT (n),A` and `IN A,(n)` too (A is the high byte), and after `OUTI`'s read. That is why the
  stock `IN A,($FE)` with A = `$7F` matches JS's "high byte" wait in F4. JS gives the pair no wait at all. The command banks write data with `out ($2F),a`
  (A = the value: store bytes, names, letters `$41-$7A`) and read with `in a,($2F)` (A = the previous byte), and LeapNext selects SCLD 2 registers `$40-$7F` with
  `OUT ($27),A`: inside the contended window the HDL would stall where JS does not, and F8's own traces (typed checks, demo, part 4) could differ for a
  reason the brief called impossible. **Fix (exact, about 25 to 45 cells, I):** an I/O-T1 snoop in the hooks: at each opcode fetch's take the byte is classed
  (`D3`/`DB` not after `ED`/`CB`: the I/O T1 is the 2nd "point-1-eligible" row after the fetch; `ED 01xxx00x`: the 1st; `ED 101xx010` (INI family): the 2nd;
  `ED 101xx011` (OUTI family): the 3rd), eligible rows are point 1's conditions without the address, a 2-bit count names the row; `point1` is masked on that row
  when `gw_on` and the low byte is `$27`/`$2F`. Section 2.2 has it bit by bit. D-F8-1 becomes a scenario that must match (every I/O form, high bytes
  `$40-$7F`, in the window, plus memory T1 rows at `$4027`/`$402F` after a read, which must keep their wait); the planted fault is the snoop off (kind `stop`).
  F9's D-F9-1 is the same row and goes too (F9-I6). Owner default 14.4 is changed with this reason; the owner may still choose to accept a difference.
  `known.mjs` has no row-scoped contention entries anyway, and after extra stop rows the two traces are out of step, so the brief's planned entry could not
  have worked.

### Important (fixed here)
- **I1. The overlay read cannot reach bank 2 as written.** `ts_sdram_port` forms every bank-2 read address from `ext_addr[14:0]` (`addr_m`), and
  `ts_board_mem`'s `rd_b2` needs `home_sd`, which is 0 for Classic+\* (Classic's ROM from block RAM): the overlay code `{0100, a[12:0]}` would read Classic's
  block-RAM ROM. A page "registered at `ext_rd`" in `ts_board_mem` would also be one clock late for `addr_m`. **Fix (4.3):** `rd_b2` and `rd_sd` include
  `ext_ov`; the port gains an input `ov_addr[20:0] = {cmd_eff + 8, ext_addr[12:0]}` (combinational) and `addr_m` takes it for an overlay read;
  `ts_sdram_port.v` is added to the files table.
- **I2. "Equal frames exactly" needs a fixed start phase, and the JS figure must be the same program.** The board starts the demo at an arbitrary video
  phase (a tape started by a developer frame); a fixed run of T-states then spans N or N+1 frame interrupts. 500 x one statement's T-states is not the
  loop's figure either (loop overhead, interrupts, contention phase). **Fix (4.5, check 9):** the timed page starts with `PAUSE 1` (resumes right after an
  interrupt, so everything after is the same T-state for T-state on both machines) and the JS figure is the JS F8 fit running that page; then the frames are
  equal exactly. F9's speed check gets the same rule.
- **I3. M1 (F7 carry-over): the report does not print a bad character as `?`.** Kind `s` prints the byte as it is (`ts_report.v` line 42). **Fix:** the test's
  89 carries `$61` (`a`, printable, outside `$20-$5F`), stored and shown as sent; no report change; the note says a byte below `$20` is stored and printed raw
  (only a sender other than `fpga-load.mjs`, which refuses such names, can send one).
- **I4. The F8 fit as written would not run, and its unit could not pass.** `ports` was built before `commands`; `fitNewParts` always adds the DMA with a command
  ROM and gives the mapper 1 system bank, so "the device list equals fitNewParts' with the mapper's claim removed" is false as a statement about parts.
  `rom-compare --fit` wants the `tests/commands-fit.mjs` form (`default () => ({ extra, attach })`). **Fix (2.1):** order, form, and the unit compares device
  names and order with `fitNewParts`, the pair's parts with `[commands]` (memory and DMA left out), and the register map.
- **I5. The parts list did not add up, and missed a module.** `ts_gw`'s listed flops sum to 63, not 71 (skeleton and total 118, not 126). The GW line's
  sources sit in `ts_xfer_m`'s 40-bit multiplexer (about 14 LUT a source in F7, V), not in `ts_report` alone. **Fix:** 63, 118 (+ the snoop's 5: 123); the
  report row covers `ts_report` and `ts_xfer_m`; hooks limit 150 with the snoop; module limits' sum 810; skeleton 600.
- **I6. Where the part 1 trial writes.** `out/fpga/build/ts/` holds the board's file and is the source Engine 2's M0 script copies (it records `TS_GIT`).
  **Fix:** part 1's synthesis trial uses its own folder (`out/fpga/build/f8trial/`); only part 5 rebuilds `ts`, and the builder's report says so (M0 then copies
  the F8 machine and records it).
- **I7. The store's block RAM must be asked for.** Gowin may map a 256 x 8 array to LUT RAM. **Fix:** `(* syn_ramstyle = "block_ram" *)` as in
  `ts_keyframe.v` (V), synchronous read; part 1's trial must show exactly 1 BSRAM in `ts_gw`.
- **I8. Board check 5 (bank read-back) can crash on both sides.** With a bank shown by a direct `$32` write the frame interrupt's IM 1 routine runs with the
  bank over `$2000-$3FFF`. **Fix:** the tape's code runs with `DI` while a bank is shown, and reads one bank past the last (sum of 8,192 x `$FF` = `$E000`) to
  show `ov_open` on the board.
- **I9. `*PUT 1` fails because there is no added memory, not because the DMA is absent** (`bank-f0.asm` `BANKNUMBER`: register `$18` is 0 in the F8 fit).
  Check 7 and demo page 3 now say "NEEDS ADDED MEMORY".
- **I10. D-F8-2 wording:** any set with its own `EXROM.ROM`, even a byte-identical copy of stock's, never opens the tape doors (it is `ex_sd`); only sets
  without one use the build-checked block-RAM EXROM. Written so.
- **I11. "Leap V2 behaves exactly as in F7" was untested.** **Fix:** board check 2b repeats F7's Leap V2 serial check once (`GW 0 ...`, dump equal to the JS
  `leap-v2` machine); the bench's `bs_banks = 0` case already covers the logic.

### Minor (fixed here)
- **M1.** The `xio` merge in `ts_top` (`ts_romctl` and `ts_gw` both drive it; disjoint by state) is now written out.
- **M2.** The start-up clear also zeroes `saved` (JS `reset`); `ENT` is a report counter cleared only by machine reset.
- **M3.** The gw-regs scenario must make its `$2F` accesses inside the contended window (lines 40-231), or the `nodelay` planted fault cannot be found.
- **M4.** Part 4 (a) (JS only: `rom-compare-f8`, `programs-f8`) moves to part 1: it validates the reference before any HDL depends on it.
- **M5.** F-75's reason said the block-RAM store "keeps F9 at 0 block RAM"; it is the cheapest store in cells and it takes block 30, so F9 must use none.
- **M6.** "36 comparators" is about right (24 door addresses, the current patch target, 2 character reads, the word-offset range, the patch window); the count
  is not a limit, the module's cell limit is.

## 3. F9 findings
### Blocker (fixed in the brief here)
- **F9-B1. The JS trace writer cannot trace a DMA go, and the hold sits in a different row from JS's stall.** `js-trace.mjs` throws on any stalled bus
  (line 209) and its per-call tick check would fail on the stalled `out`; JS stalls after T1 (`bus.js` `portCycle` calls the device after `pass(1)`), the HDL
  holds after R3, and the compare drives `stop` from the HDL (kind `stop`), so every go would differ at its first row. **Fix:** the writer gains the stall
  (part 2): H stop rows drawn before the I/O cycle's last row, where the HDL holds. That is a drawing rule, not a change of time: JS has no pins inside a
  stall, and every record, the instruction's end tick, the interrupt and the DMA bytes' times stay JS's. It is listed as mask M6 in `known.mjs` with that
  reason, and the mid review checks it.

### Important (fixed here)
- **F9-I1. The `pause` rule did not follow `machine.js`.** `endFrame` sets `requestUntil = end + 32 T + waited` once, where `waited` is the part after the frame
  end of the last stall, which is the stall of the instruction that crossed the end. A go in a later instruction inside the 32 T (possible only with
  interrupts off, then `EI`) does not extend the request in JS; the brief's rule would. **Fix:** `pause` applies only to a go whose instruction began before
  the request rose (a flag set at the rise, cleared at the next instruction's first fetch, using the snoop's prefix tracking); a scenario with `DI`, a go after
  the frame end, `EI` inside the 32 T.
- **F9-I2. Refresh would starve during a long go.** A phase-0 read job runs SDRAM clocks 6-18; F-46's slot goes at clock 10 only if the engine is idle, so a
  DMA read every T-state loses the refresh slot every T-state: up to 2,048 T-states (about 65,500 SDRAM clocks) without refresh against F-46's 1,757.
  **Fix:** the DMA leaves out its phase-0 read in a T-state when the port has a refresh or a second-user job waiting (a machine-side flag from the port); with
  twice the needed rate the go still ends by T3; part 3 asserts `gap_max` during a 4,096-byte SDRAM-to-SDRAM go.
- **F9-I3. The display FIFO could overflow.** An SDRAM source delivers bytes about twice as fast as they land at `t0 + 24 + 4k`. **Fix:** source reads for a
  display target are paced so that at most 16 bytes are pending.
- **F9-I4. `$F3` reads step the index** with the same timing as `$34` (B1): captured at R2.
- **F9-I5. The gate compares unlike figures.** The room is a place-and-route total; the module limits are synthesis own cells; Gowin's run-to-run noise is
  about 100 (V, budget table). And the room is capped at 1,300 (the brief's "about 1,406" example ignored its own cap). **Fix:** whole F9 at a room of at least
  1,160, the memory part at least 350; the final arbiter stays the F9 build's total against 11,700.
- **F9-I6. D-F9-1 is designed out by F8's snoop:** `fast_c` masks point 1 except on the snoop's I/O T1 row, where point 1 goes by the port's address as in JS.

### Minor (fixed here)
- The DMA line's sources are in `ts_xfer_m` too. The slot table's read address follows the row type (`sel[2:0]` on IORQ rows, `a[15:13]` otherwise).

## 4. Can F8 start now, independent of the engine redesign? Yes.
F8 touches `fpga/rtl/stock`, `fpga/rtl/board`, the board benches and tests; Engine 2 touches `fpga/rtl/scld2`, `fpga/ucasm.mjs` and its own builds.
Shared: `budget-by-module.md` (different rows), `FPGA_OVERVIEW.md`/`HANDOFF_FPGA.md` (one writer at a time), `tests/run.mjs` (check `git status` first),
the heavy lock (serialises Gowin runs) and `out/fpga/build/ts/` (I6). Nothing in F8 waits on the engine, and F8 does not change the engine's ports.

## 5. Owner questions (none blocks F8)
The briefs' sections 14 stand, with 14.4 of F8 changed (B2: the snoop is built, the difference is gone; the owner may still prefer to accept it and save
about 25-45 cells). F9's D-F9-3 (display bytes 24 ticks late) stays an owner question.
