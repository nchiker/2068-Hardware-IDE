# F8 mid-step review (after part 3, the doors)

Fresh Opus reviewer, 2026-12-20. Read against `fpga/F8_BRIEF.md`, `fpga/F8F9_BRIEF_REVIEW.md`, F-66, F-74 to F-79, the runbook's F8 entry and the F7
reviews' traps: commits 23a6e7f (part 0), a256bec (part 1), ff96eee (part 2), fa408c7 (part 3). Read line by line: `ts_gw.v`, `ts_doors.v`,
`ts_gateway.v`, the hooks in `ts_machine`/`ts_mem`/`ts_contend`/`ts_ports`/`ts_board_mem`/`ts_sdram_port`/`ts_romctl`/`ts_top`, `tests/fpga-f8-fit.mjs`,
`tests/fpga-gw.mjs`, the F8 scenarios in `fpga/sim/trace/scenarios.mjs`, `js-trace.mjs`'s change, `tests/rom-compare/allow.mjs`, the F8 row of
`fpga/figures/budget-by-module.md` and the part-1 trial's report; against `core/command-hw.js`, `core/doors.js`, `core/hwregs.js`, `core/mapper.js`,
`core/bus.js` and T80 (`T80.vhd`). The door scenarios were also run in the JS F8 fit alone (no HDL) with fetch watchers, to see which doors each one
really opens (scratch script, not committed). Marks: V read or run, C argued from what was read, I opinion.

**Verdict: no blocker. Ready for part 4 once the builder takes I1 to I5 into it** (they touch `ts_machine`, `fpga/build/roms.mjs` and the door
scenarios, so part 4's reruns cover them once). One finding was fixed here (I6, a preprocessor hazard in `ts_doors.v` that could have removed a line in
the Gowin build), plus two doc fixes.

## 1. What holds (checked)
- **The door table against `core/command-hw.js`, row by row** (V): all 24 door addresses, the start-up door, the two character reads and the 9 patch
  targets are in the RTL; the three tests of TRAP in JS's `if / else if` order; `enter` clears `noted`, `fnNote` and `word` (kept for doors 8 and 2) and
  drops a pending patch for doors 2 and 3 as JS does; OPEN_DOOR clears `openNote` always; NOT_A_WORD sets `noted` only with `H16`; NAME_DONE and
  WAS_A_WORD unconditional; ERROR_READ: stale, and the leave only with `inside`, also dropping the patch; the patch-target row after the address's own
  act; the save-message letter set (c, m, w, n; not t); `count < 2` as `!count[1]`; the arming letters in either case. `homeIn` reads `cmd_on` before the
  fetch's own `enter`. The 11 patch pairs match JS's places and targets. Start-up clears what JS's `ports.reset()` + `commands.reset()` +
  `mapper.reset()` clear (`sel`, `scratch`, `saved`, `index`, the store, `door`, `inside`, the bank, the notes, `armed`, `count`, the patch), not `ENT`.
- **Register map against `core/hwregs.js`** (V): `$00` `$4C`, `$01` 1, `$02`/`$03`, `$04` `$40`, `$05-$0F` 0, `$10-$17` `$FF`, `$30-$37` as
  `command-hw.js` v3 (`$32` reads `cmd` while on, also past the last bank; `$31` keeps `door`; `$34` writes byte 0 into `s0`), others 0; writes only to
  `$02` and `$30-$37` (a `$08` write is a no-op at 1x in JS too). `fpga-f8-fit`'s 256-register sweep confirms the JS side.
- **The `$34` read (the B1 fix)** (V): `q34` is captured at `io_rd_start` (R2 phase 0, the first IORQ+RD row) from `index == 0 ? s0 : bram_q`, the index
  steps at `io_rd_take` (R3 phase 6); the read mux gives `q34`. The block RAM's registered output follows `index` every clock, so a read right after a
  `$33` write or a store write is current. gw-regs reads indices 0, 1, 254, 255 among 300 steps; the planted live-mux fault is found at the index-0 read.
- **The I/O-T1 snoop against T80 and JS** (V for the classes, C for the counts, V by `fpga-gw-io`): the classes are exactly the I/O opcodes (`ED` with
  `b & $C6 == $40` is the 16 `IN r,(C)`/`OUT (C),r` incl. `$70`/`$71`, nothing else such as RETN or NEG; `$A2/$AA/$B2/$BA` and `$A3/$AB/$B3/$BB`; `D3`/`DB`
  not after `ED`/`CB`); stop rows are not counted (only `row_new` rows are `elig`); a repeating block instruction is refetched, so each step re-arms;
  `intack` and a take in HALT clear it. **The snoop is specified for every I/O form**, `(C)` forms included, and `gw-io` runs all of them (`OUT (n),A`,
  `IN A,(n)`, `OUT (C),r`, `IN r,(C)`, `IN (C)`, `OUT (C),0`, INI, IND, INIR, INDR, OUTI, OUTD, OTIR, OTDR, `DD D3`, `FD DB`, `CB D3`, `CB DB`, `ED D3`, `ED DB`,
  the operand at `$4027`) on `$2F`, `$27` and `$FE` with high bytes in and out of `$40-$7F`. One prefix case is wrong: **I1**.
- **The overlay** (V): `is_ov` wins over `$F4`, DOCK and EXROM in chunk 1; `ov_open` reads `$FF` with no outside job; writes never leave `ts_mem`
  (`ext_wr` is still `is_ram` only: the write guard holds; the planted guard fault is found); `rd_b2` includes `ext_ov`; the port's `addr_m` takes
  `ov_addr = {cmd_eff + 8, a[12:0]}` at the `ext_rd` edge with `bank_m` 2, so the request is F7's bank-2 read; `cmd_eff`/`ov_on` take `enter_ev` in the
  fetch's own row (the same-fetch rule), and the patch mux acts at the take (phase 6), after the registers changed at phase 0.
- **IM 2** (V): `hide` at the first acknowledge row while `cmd_on`, cleared at the next fetch; JS hides only the two vector reads, and in IM 2 T80's only
  reads before the next fetch are those two (the pushes are writes). During the pushes `ov_on` is low too, so a push into chunk 1 would go to what lies
  under the bank instead of JS's sink; chunk 1 holds no writable memory in the F8 HDL (HOME, EXROM, empty DOCK), so nothing differs (C, minor, for F9's
  slots: M1).
- **Store clear and start-up** (V): 255 clocks writing 1-255 after `s0`, `index` and the registers clear at once; `fpga-gw-store` shows all 256 bytes 0 on
  both sides and asserts no pair access during the clear; planted stop-at-254 found.
- **The F8 fit** (V): built from `core/` factories only, used from outside; no HDL-derived expectation in it; `fitNewParts` checked for names and order, the
  register parts, the mapper's `systemBanks`; the trace writer accepts exactly the four F8 devices and its cache hashes `core/`, the fit and `commands.bin`.
- **The three new allow entries are legitimate** (V): `io-cat-syntax-bare` is a bare `CAT` typed in the editor; stock refuses it as a syntax error, so no
  stock program can contain it, and the case already had `report`, `screen`, `attrs` and most system variables allowed (owner's decision 17). In the F8
  fit the CAT door opens bank 3, which finds no storage part and gives `J Invalid I/O device` (V: in the JS F8 fit `ERR_NR` ends at 18, door 6 entered),
  and a report also sets `ERR_NR`, `OLDPPC` and `OSPPC`. That is `core/`'s behaviour with exactly F8's parts, which the HDL must match; nothing of stock's
  own behaviour changes. Minor: M2 (the entries are not scoped to the F8 fit).
- **Plant defines are bench-only** (V): every `PLANT_GW_*` is passed only by `buildBoardMachine({ plant })`; `build.mjs`, `gen-board.mjs` and the part-1
  trial define none (`HDMI_AUDIO`, `LEAN` only). The planted kinds are as the brief lists (din, stop, din at the bank byte, din for the guard, din for
  the six door faults), each at its scenario's row.
- **No door tag bit** (V): `ts_rom24k.v` is unchanged since F7; `rom9_trial.v` lives in `fpga/sim/board/` and is in no bench or build list.
- **Classic and Leap V2 as F7** (V by the units): `gw_on = RUN && banks != 0`; with `bs_banks = 0` gw-regs equals the stock machine's trace;
  `fpga-stock-*` passed unchanged in part 1; M1 (`chok` removed, a `$61` name stored as sent) and M4 (S1 at `LONG` and `LONG - 1`) are tested.
- **Budget (F-66, F-79)** (V from the trial's report): skeleton +486 against 600; `ts_gw` 157 cells against 200 with exactly one BSRAM; `ts_doors` 200
  against 350; hooks about 130 against 150; `ts_romctl` +4 against +10. Figures are in the F8 row only (one copy in `HANDOFF_FPGA.md` removed here). The
  parts list is honest about its one deviation (the doors built whole in part 1, so that synthesis keeps them). Three things the row did not say are
  added to it here: `ENT` was pruned (nothing read it before the GW line), the board-side hooks (`ts_board_mem`, `ts_sdram_port`, the `ov_page` adder)
  are not in the 130 (their measured change is within noise), and the 9-bit figure is Gowin's inference, not an explicit 2K x 9 primitive (M3).

## 2. Blockers
None.

## 3. Important (the builder, at the start of part 4: all of these rerun the same units once)
- **I1. The snoop misreads the instruction after `DD CB d op` / `FD CB d op`.** T80 fetches the `CB` of an indexed bit instruction with M1, then reads
  the displacement (M6) and the operation byte (M7, `IR <= DInst`) with M1 high (`T80.vhd` lines 402-404, 769-770, 1399, V), as a real Z80 does. So
  at the `CB` take `cb` becomes 1 and stays 1 into the **next** instruction's first fetch: a following `D3`/`DB` gets `need = 0`, and a following `ED`
  does not set `ed`, so `ED 79` etc. are missed. The pair's I/O T1 then gets the point-1 wait (A or B in `$40-$7F`, inside the contended window) where
  JS has none: a stall of up to 6 T-states and an out-of-step trace. The brief's rule (2.2: "`$DD`/`$FD` clear both") has the hole; the builder followed
  it. No adjacent case is in the command banks' sources (V, grep), and `SET n,(IY+d)` is everywhere in stock, so it is reachable by any program. **Fix (1
  flop):** a flag `xy` = the previous opcode take was `$DD`/`$FD` (not after `ED`/`CB`); `cb <= (b == $CB) && !ed && !cb && !xy`. **Test:** add to
  `gw-io` `DD CB 05 C6` then `OUT ($2F),A` with A = `$5A`, `FD CB 01 46` then `IN A,($2F)` with A = `$41`, `DD CB 05 C6` then `ED 79` with B = `$7F`, and
  `DD CB 05 C6` then `CB D3` (still not I/O); with 0-3 padding as the others. The snoop-off plant stays the plant.
- **I2. Two door scenarios do not exercise what they are said to exercise** (V, the JS F8 fit with fetch watchers; the F7 mid review's "a test that
  cannot fail" trap):
  - `cat` and `erase` (`CAT "a"`, `ERASE "a"`) open door 6 at `$0008` (TRAP, pair 2); **`$25C8`/`$25D4` are never fetched**, so CAT_WORD and ERASE_WORD
    (pairs 3 and 4: a chunk-1 door that shows bank 3 for the same fetch and puts the patch over the bank just shown) are untested. `CAT "a",1` and
    `ERASE "a",1` reach them (V: `$25C8`/`$25D4` fetched, door 6 twice, `J`). Add both.
  - `fill-err` (`*FILL 999`) ends with report B but `seen.errors` is 0: the bank leaves through `$31` before the error, so ERROR_READ never finds
    `inside` and **`leave_err` is untested**. No typed case found reaches it (`*FILL 1/0`, `*FILL q`, `PRINT @frames/0`, `*FILL @frames/0`, `*PUT 1`, `OPEN
    #4,"c:a"`: all 0 errors, V): it is the review's insurance path. Directed scenario (`gw-leave`): `sel = $55`; push a return address in RAM and a word
    with L = `$FF`; `JP $3D00`. Door 2 enters (`inside`, `saved = $55`, bank 0), bank 0's `jp tobank` runs `gate.inc`'s `tobank` (`ex (sp),hl`; `$32 <=
    L` = `$FF`: bank off, `inside` still 1; `pop af`, `pop hl`, `ret`) and comes back to RAM. There: `sel = $77`, ERR_SP pointed at a word holding the
    next RAM address, `RST 8` + a report byte: TRAP opens nothing, ERROR_READ leaves (`sel <= $55`, `door <= 0`), stock returns through ERR_SP (C, from the Spectrum's handler: check it in the JS F8 fit first); then read
    `$27` and `$30` into results. A second variant with L = 1 (bank 1 still shown) and `OUT ($27),$31`/`OUT ($2F),0` tests `$31` with `inside` directly.
    Add a planted `leave_err` that does not restore `sel` (kind din at the `$27` read).
- **I3. Conditions the brief's part 3 asked for, not run** (the unit's "not in F8" line names only cartridge, slots, D-F8-2 and the warm start). Add, as
  2-frame direct programs or typed lines:
  - `exrom_ok` false by a bank shown, by `$F4 = $03`, by `$FF` bit 7 clear, and true once (`gw-tape`: store byte 0 = 1 through `$33`/`$34`, `OUT ($FF),$80`,
    `OUT ($F4),1`, `JP $0068`: door 5 opens; then the three variants: no door). The bank-shown term is reachable on the board: the command banks call
    W_TAPE/R_TAPE with a bank in (`bank-f1.asm` `tapecall`), and `armed` survives a `SAVE "c:x"` that ends in `J` (it is cleared only at a tape entry,
    SLVM or start-up), so a later bank tape call meets `armed != 0` with a bank shown.
  - `H0`/`H16`'s `f4[0]` term: `gw-ret` with `$F4 = $01` (no door 2: H16 false), and `JP $0D31` with `$F4 = $01` (no start-up: H0 false). No present
    scenario can tell `H16 = !f4[1] && !cmd_on` from the right one.
  - arming by `w:` and `n:` (V in JS: both open door 5 at `$086B`; `n:` also passes `$25C8`), `OPEN #4,""` (0 letters: door 7, V), `*PUT 1` (`J`, V:
    the brief's typed check, absent), and `$3D06` (the channel-in door: the same comparator path as `$3D03`, one direct program).
  - **Decided here, not needed in F8:** the interrupt between two name-copy steps. `taking` is cleared by the first data read after the fetch of
    `$0236`, which is that LDIR step's own `(HL)` read; an interrupt is only taken at the next instruction boundary, so no interrupt code read can be
    taken (C, by construction, the same as JS's one-read hook); it needs an interrupt timed to a 21 T window inside the EXROM's SAVE, and the F8 board
    has no storage part, so a `c:` SAVE ends in `J` anyway. It becomes a test in the step that fits a storage part. **Not needed:** cartridge and
    memory-slot terms (no cartridge in the HDL; slots are F9, whose brief adds `st0`/`st1` to `homeIn` and `exromInChunk0`); D-F8-2 (a Classic+\* set
    carries no `EXROM.ROM`: `tools/fpga-card.mjs` writes none and the serial check loads none; Leap V2 has banks 0, so `gw_on` is 0).
- **I4. The build's EXROM byte check (brief 2.4, part 3) is not built** (V: nothing in `fpga/build/` reads `EXROM_TAPE`/`EXROM_ARM`). `exrom_ok` assumes
  the block-RAM EXROM equals stock at the 28 bytes (7 places) because "the build checks them and fails if not". Add it to `fpga/build/roms.mjs`
  (`makeRoms`): compare the EXROM image at `core/command-hw.js`'s `EXROM_TAPE` and `EXROM_ARM` places and throw if any differs (a build-time check of a
  ROM image, not a decode table shared with the RTL, so the independence rule holds); a unit line in `fpga-gw-doors` (or `fpga-f8-fit`) that a damaged
  copy is refused.
- **I5. Part 4's items from the brief that are not there yet:** the set-equality unit (the RTL's typed door addresses against `core/command-hw.js`'s
  exports, brief section 0) with its planted mistyped address (kind `unit`); and **`fpga-gw-doors` is 25 scenarios and 6 plants in one unit of about 19
  minutes against the brief's "under 30 s warm each; split before shortening"**: split it (for example the typed doors, the direct programs, the
  plants) so `--jobs` runs them side by side. Fold the typed check "boot, then `*FILL 40` typed" into part 4 (b)'s boot trace (300 frames from the
  hand-over with banks 5, then the keys and about 100 frames), since the warm-start scenarios never pass the start-up door with banks from cold.

## 4. Fixed here
- **I6. `ts_doors.v` had code after a directive:** `` `endif else if (gw_on && fetch_go) hide <= 1'b0; `` on one line (part 3's IM 2 plant). Verilator
  keeps the rest of the line, so the benches were right; Gowin's preprocessor is not proven to, and if it dropped it, `hide` would never clear and
  every command bank would vanish for good after the first interrupt taken with a bank shown. Rewritten with the `else` inside each branch; a stray
  trailing comment on the other `endif` removed. **Proof that the benches are unchanged:** `verilator -E -P` of the old and new file, comments
  removed, gives the same token stream with and without `PLANT_GW_IM2` (V); `verilator --lint-only` passes both. No unit was rerun for it: the logic
  the benches simulate is identical, and part 4's `ts_machine` change (I1) reruns every `fpga-gw-*` unit anyway.
- `docs/HANDOFF_FPGA.md`: part 1's line copied the skeleton's cells and block RAM (F-66); now it links to the F8 row.
- `fpga/figures/budget-by-module.md`, F8 row: the three notes of section 1's budget item (`ENT` pruned, board-side hooks, the 9-bit inference).
  (Both doc edits went into the repository with the Engine 2 builder's commit c1288c7, which committed those files while this review was writing.)

## 5. Minor
- **M1.** The IM 2 hide also covers the two pushes (see 1); harmless in F8. F9's slots can map RAM into chunk 1: there, check that a push during `hide`
  with a command bank shown is dropped as JS's sink does (`ov_on` low lets it through to the slot's RAM).
- **M2.** The three allow entries apply to every `rom-compare` run with that case, not only to the F8 fit (the commands-fit run prints them as "not used").
  When `tests/rom-compare/rig.mjs` next changes, give an entry an optional `fit` and match it; not worth a rerun of the stock comparisons now.
- **M3.** The 9-bit trial says "+2 BSRAM"; the netlist is encrypted, so the shapes Gowin chose are not visible. F10 tries an explicit 2K x 9 primitive
  before counting a tag bit at +2 (written in the row).
- **M4.** `fpga-gw-doors` prints "doors: not in F8" only in the `regs` part; move it to the `doors` part with I3's decisions.
- **M5.** The `@` functions: only `@frames` is traced; the brief asks the builder to list from `fpga-f8-speed`'s JS run which functions need no other
  part, and trace one more if any (part 6 builds that unit).
- **M6.** Not ours, left for the orchestrator: `tests/run.mjs` in HEAD has the F8 entries inside the video-ROM comment block (someone's uncommitted hunk
  moves the comment back); stray `node` and `dump.bin` at the repository root.

## 6. What parts 4, 5 and 6 must do
**Part 4** (first I1 to I5, then the brief's part 4): the `xy` flag and its `gw-io` cases; `cat2`, `era2`, `gw-leave` (two variants, one plant),
`gw-tape` (four variants), the two `f4[0]` programs, `tape-w`, `tape-n`, `open0`, `put`, `gw-ret6`; the EXROM check in `roms.mjs` with its refusal
case; the door-address set-equality unit and its planted mistype; `fpga-gw-doors` split; then (b) `androids` 150 frames, `int-mix` 20, the boot of 300
frames from the hand-over with banks 5 followed by `*FILL 40` typed, each equal row for row and picture for picture. Run the impacted units once.

**Part 5**: the GW line (and with it `ENT`, about +16 flops and an incrementer in `ts_doors`); `build.mjs ts` (heavy lock; it replaces the folder
Engine 2's M0 copies: say so); the F8 row with every module including `ts_board_mem`, `ts_sdram_port`, `ts_gateway` and `ts_top`'s merge in the hooks
(the hooks were about 130 of 150 before I1's flop and the board side: if Gowin's attribution puts them over 150, that is F-79's stop and a stuck page,
not noise); timing of the same-fetch path (`a` -> 16-bit compares -> `enter_ev` -> `ov_on`/`cmd_eff + 8` -> `ext_ov` -> `addr_m`) in clk_mach, and
`clk_sd` within 0.3 ns of F7's slack; nothing relaxed. **Also:** the board build has `FIT0 = $40` but the BOOT_RUN bench (`board_machine_top.v`)
instantiates `ts_romctl` with the default `FIT0 = 0`, and `tests/fpga-rom.mjs` still expects the CLASSICX menu line "CANNOT START: NEEDS COMMANDS":
the bench no longer simulates the board's boot menu. Give the bench `FIT0 = 8'h40` (or a parameter from the same place as `ts_top`'s), expect CLASSICX
accepted and loadable, and keep a refused set in the test (LEAPNEXT: NEEDS 512K SCLD2 DMA ...). Step-end units once by name: `fpga-board-boot`,
`fpga-board-programs`, `fpga-f8-classicx`.

**Part 6**: the board checks of brief section 9 as written, including the Classic CRC rule: check 1 and check 10 must read DF0E1EB8 with the F8
bitstream (Classic, `gw_on` 0: F-58), check 3's CRC equals the JS F8 fit's frame 199 (expected equal to DF0E1EB8 because no door fires during the boot;
if not, part 4 (b)'s trace shows where), check 5's bank sums (the first read-back of bank 2), check 9's frames equal to `fpga-f8-speed` exactly; the
demo explaining itself; the note with D-F8-2, the snoop (and I1's prefix rule), the name byte below `$20` printed raw, the 9-bit figure as F10's input
with M3's caveat; `fpga-f8-speed` and M5.
