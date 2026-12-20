# F9 mid-step review (after part 1, the memory part)

Fresh Opus reviewer, 2026-12-20. Read against `fpga/F9_BRIEF.md`, `fpga/F8F9_BRIEF_REVIEW.md` (section 3), F-66, F-79, F-81 to F-85, F-89, the runbook's F9
entry and Log, the F8 row of `fpga/figures/budget-by-module.md`, and the pattern of `fpga/F8_MID_REVIEW.md`: commits 1847519 (part 1), 218a318 (the boot ROM fix)
and 0cd4986 (its carry note). Read line by line: `ts_mapper.v`, the F9 hooks in `ts_mem`/`ts_contend`/`ts_machine`/`ts_doors`/`ts_gw`/`ts_gateway`/
`ts_board_mem`/`ts_sdram_port`/`ts_top`, the bench changes, `tests/fpga-mem.mjs`, `tests/fpga-f9-fit.mjs`, `fpga/sim/trace/scenarios-f9.mjs`, the run.mjs
entries, `boot.asm` FINDW and its caller, `tests/fpga-rom.mjs` 4b; against `core/mapper.js`, `core/doors.js` (`homeIn`, `exromInChunk0`, `watchVectors`) and
`core/bus.js` (`delayed`, `portCycle`). Gowin runs (heavy lock, all in worktrees or trial folders, nothing in `out/fpga/build/ts/` of the main tree, no board work).
Marks: V measured or run here, C argued from what was read, I opinion.

**Verdict: no blocker. Ready for part 2 once the builder takes I3 to I5 into it** (two scenarios and a note: they rerun only the F9 units that part 2
reruns anyway). The decode, the overlay order, the contention and doors hooks and `$04 = $41` match `core/` in every class checked. Two things were fixed here:
the `fast_c` plant planted the wrong thing (I1), and `build.mjs` could build a machine without its key table (I2). The +180 is the report stamp, not a seed
and not an RTL change (section 3); F9's limit stays the 1,300 cap.

## 1. What holds (checked)
- **The slot decode against `core/mapper.js`, every bank-number class** (C, line by line; V by the slot scenarios): with 224 banks and 1 system bank,
  `ramIndex`/`viewOf` give: high 0 and low `$00-$DF` new RAM bank `low` (RTL `hi0 && low < $E0`, bank-3 byte `{low, a[12:0]}`); `$E0-$E5` (video window, no
  SCLD 2) and `$E6-$FE` no memory; low `$FF` stock whatever the high byte (JS stores `STOCK` on a `$FF` low write; RTL `wslot = $00FF`); high `$01-$FE` with any
  other low byte: `ramIndex >= 224`, `ramViews[...]` undefined, no memory (RTL: not `hi0`, not `$FF00`); `$FF00` system bank 0 at `$1C0000` (RTL `r_b8 = $E0`);
  `$FF01-$FF0F` (system, past the one bank) and `$FF10-$FFFE` no memory. Registers: `$10+n` low, `$38+n` the shown high byte, `$18` 224, `$19` protect,
  `$1A` 1, `$1B` `$E1`, `$1C` 0, `$1D` `$E0`, `$1E` 0, `$1F` 0; writes `$38+n` (waiting byte), `$10+n` (used once: cleared), `$19`, others ignored. Reset
  (machine reset and the start-up door's `forget`, which is JS's `ports.reset()` -> `mapper.reset()`): slots `$00FF`, waiting bytes 0, protect 0, RAM kept;
  the 8-clock LUT RAM clear shows stock while it runs (a register access can not arrive inside one T-state of a reset or a fetch). `st0`/`st1` follow every
  slot 0/1 low write and the clear. `fpga-f9-fit`'s 256-register sweep confirms the JS side ($04 = $41 with the DMA left out, as part 1 allows).
- **The overlay order** (C, V by `f9-cmd` and the slot scenarios): `is_map = map_on && !is_ov`, so the command bank over slot 1 wins (JS `mapMemory` puts it
  last), and a mapped chunk beats `$F4`, DOCK, EXROM, HOME and the display RAM (`is_disp`, `is_home`, `is_ram`, `is_ex`, `is_dock` all gated). A mapped read is an
  outside read (`map_rw`), a no-memory slot reads `$FF` with no outside access, a write goes out only if `map_rw && !map_prot` (JS `bus.sink` otherwise), the
  display RAM's port A write is gated by `is_disp` (so a write to a mapped chunk 2/3 never reaches the picture, as JS: the picture always from stock display
  RAM). `ext_addr = {2'b11, map_b8, a[12:0]}`; `ts_board_mem` decodes `m3` and keeps every old path (`is_home`, `rd_b2`, the ROM and boot ROM enables, the
  `RAM_BRAM` array) off for it; `ts_sdram_port` sends it to bank 3 at `ext_addr[20:0]` through the same CPU slots as bank-0 RAM (F-46 unchanged). The
  register read of the slot table on an IORQ row (`rda = sel[2:0]`) never meets a memory access: IORQ rows (I/O and the acknowledge) have no MREQ.
- **Contention** (C, V by `f9-contend` and two plants): JS delays memory and idle cycles by `delayed[chunk]`, which is 0 for any non-stock slot (`map.fast`, also
  a no-memory slot), and port cycles by address alone. The RTL masks point 1 with `fast_c = map_r && !io_t1`; `map_r` is the chunk of the row's own address,
  includes no-memory slots, and the point-1 rows are never IORQ rows, so the table is read at `a[15:13]` there. Point 2 (the IORQ row) is untouched.
- **Doors** (C): `H0 = !f4[0] && st0`, `H16 = ... && !cmd_on && st0 && st1`, `exrom_ok ... && st0` are `homeIn(0b01)`, `homeIn(0b11)` and `exromInChunk0` with the
  mapper's slots.
- **$04 = $41 and FIT0 = `8'h41`** (V read): `ts_gw` `$04 = {0,1,0,dma_on,000,mem_on}`; the board ties `mem_on` 1 and `dma_on` 0, `ts_romctl` gets `FIT0 = 8'h41`.
  The boot ROM reads `$C5` as `fit1`; with bit 0 set the words `MEMORY` and `512K` are met, `COMMANDS` by bit 6; LeapNext still stops on `SCLD2 DMA ...`.
- **The FINDW fix and test 4b** (V, run here): on a match the old code returned `HL` = mask and `DE` = pointer, and the caller reads the mask from `DE`; the fix
  returns `DE` = mask. The only caller (`BNEEDS`) pushes and pops `HL` and `BC` around the call, and the `.unk` path (`DE = $8000`) is unchanged, so nothing else
  depends on `HL` after the call; FINDW has no other caller. Test 4b was run here against both boot images with the JS boot bench: the new ROM starts CLASSICX
  with `fit1 = $40` and with `$41` (banks 5, map 0) and refuses it with 0; **the old ROM refuses it in all three**, so 4b fails on the old ROM as claimed.
- **The memory test program reaches its end** (V, JS F9 fit): `tests/memory-banks.tap` returns to `$FE00` in frame 5, inside the unit's 7 frames, so
  `f9-banks` compares the whole program, every bank marked and read back.
- **The planted faults** (V, after the fix in section 4): protect ignored (din), `fast_c` ignored (stop), `fast_c` masking the I/O T1 (stop), the high byte kept
  (din), a bank-3 byte flipped in the model (din), each found under its kind.
- **Budget, the per-module figures** (V, read from the reports): `ts_mapper` 56 LUT + 6 RAM16 (LUT RAM inferred, as 2.2 wants; no block RAM) and 14 registers
  (the list's 10 plus the clear sequencer's 4). No block RAM anywhere new (30 of 46).

## 2. Blockers
None. One was checked for and is not there: **the memory part's skeleton total (250, F-85).** The builder's "+190" was mapper plus hooks from per-module rows,
because the baseline worktree lacked the key table (section 3). A clean baseline (a worktree of 7d5b919 with the key table, the same synthesis recipe) gave
**+382** on the first run, over 250. Because one run moves by up to about 180 (section 3), both sides were measured at three stamps (V, synthesis only, six
runs, heavy lock): F8 9,806 / 9,761 / 9,926, F9 part 1 10,188 / 9,959 / 9,944 cells. **The median delta is +153** (paired deltas +382, +198, +18). Module
medians: `ts_mapper` 92 (89 to 94: steady), hooks about +54 (`ts_machine` own +32, `ts_mem` +20, `ts_sdram_port` +15, `ts_doors` +2, `ts_ports` -3, `ts_gw`
-12). So the skeleton is inside 250 and the hooks inside 100. The builder's single-run hooks figure, +98, was inside the spread, not a measure of it. Figures in
the F9 row (F-66).

## 3. The +180 of the F8-fix build (the orchestrator's question)
**Verdict: neither measure is wrong and it is not a seed: Gowin is deterministic, and the only difference between the two builds is the 32-bit commit stamp
`TS_GIT` that `build.mjs` writes into `ts_top.v`.** Reproduced here (V, `node fpga/build/build.mjs ts` in worktrees, heavy lock, about 85 s each):

| RTL | stamp | logic cells (LUT + ALU + 6 x RAM16) | registers | BSRAM | synthesis own LUT + ALU |
|---|---|---|---|---|---|
| 958e495 = the F8 build in the F8 row | `A37FED4F` | 9,858 (8,168 + 1,360 + 330) | 5,166 | 30 | 9,416 |
| 218a318 (the committed fix) | `218A3180` | 9,873 (8,183 + 1,360 + 330) | 5,166 | 30 | 9,431 |
| 7d5b919 + the fix uncommitted (the builder's recipe) | `7D5B919F` | **10,038** (8,350 + 1,358 + 330), the builder's figure to the cell | 5,166 | 30 | 9,596 |

The RTL of 958e495 and 7d5b919 is identical (`git diff`, V); the boot fix changes only block-RAM contents. The 180 cells sit in modules the stamp does not
touch (`ts_xfer_m` 492 to 532, `g_hdmi.hd` 835 to 868, `ts_tape` 639 to 662, T80 `mcode` 263 to 278, `ts_gw` 157 to 181, `ts_machine` own 295 to 320): Gowin's
global optimisation answers a non-functional input change with a spread of about 180 cells in the total and about ±25 in a module's own row. So "build-to-build
noise about 100" is a range of about 180, and it applies to any RTL change as well as to the stamp.

Also found (V): a worktree has no `out/fpga/keys.hex` (written by `fpga/gen-keys.mjs`, which `build.mjs` did not run), and Gowin then builds without the HID key
table: 9,543 cells and 29 BSRAM, with only a warning. That was the "generated tables" difference of the builder's F9 trial baseline (`u_hid`, `u0`). Fixed here:
`build.mjs` and `f9_trial.mjs` now run `gen-keys.mjs`.

**What to do before F9's limit is applied:** nothing changes the gate. Room under 11,700 is 1,842 with the F8 row's 9,858 and 1,662 with 10,038; both are over
1,300, so F9's limit is the cap, **1,300**, either way, and both are over F-85's 1,160 (F9 runs whole). Use 10,038 as the F8 baseline from now on (it is the
bitstream on the board, and the larger), and read the ceiling (11,700) on F9's own absolute total, never on a delta. Before any F9 figure is compared with a
limit, measure both sides with the same recipe in the same kind of tree (keys table present) and, because one run moves by about 180, take the **median of
three stamps** for each side (`f9_trial.mjs --stamp HEX`, added here; three synthesis runs are about 4 minutes). Both figures go in the F8 row (added here, F-66).

## 4. Fixed here
- **I1. The `fast_c` plant did not plant `fast_c`.** `PLANT_MEM_FASTC` forced `ts_mapper`'s `r_map` to 0, which hides the whole mapping (a mapped read returns
  stock memory), so it was found as kind `din` at row 2,387 and said nothing about the contention hook. Moved to `ts_machine` (`fast_c = 1'b0`), `ts_mapper`
  has no plant left; found now at row 24,020, kind `stop` (V). `tests/fpga-mem.mjs` now asserts each plant's kind (`din`/`ram` for protect, `stop` for both
  `fast_c` plants, `din` for the high byte and the bank-3 byte), so a plant found for another reason no longer counts. **Proof that nothing else changed:**
  `verilator -E -P` of the old and new `ts_machine.v` and `ts_mapper.v`, comments removed, give the same token stream with no define and with each other
  plant define (V). Run once: `node tests/fpga-mem.mjs slots plants` PASS (5 of 5, V). No other unit was rerun (their RTL is token for token the same).
- **I2. `build.mjs ts` could build a keyless machine from a clean checkout** (section 3): `gen-keys.mjs` added to the generator list of `build.mjs` and
  `f9_trial.mjs`. `f9_trial.mjs` also takes `--stamp HEX`.
- `fpga/figures/budget-by-module.md`: the F8 row gets the stamp table's figures and the keys note; the F9 row gets the clean memory-part delta (section 2).
  `fpga/F8_END_REVIEW.md`'s carry note copied the 10,038 figures (F-66): now a link to the row with the verdict.

## 5. Important (the builder, before or with part 2)
- **I3. Two door terms of F9 have no test** (the brief's part 1: "the doors with slot 0/1 mapped (`homeIn` false)"). `f9-regs` covers `H0`'s `st0` (no start-up
  door at `$0D31` with slot 0 mapped) and `H16`'s `st1` (no return door at `$3D00` with slot 1 mapped). Not covered: **`H16`'s `st0`** (slot 0 mapped, slot 1
  stock, a fetch at a chunk-1 door such as `$3D00`: JS `homeIn(0b11)` is false, so no door). A planted `H16` without `st0` would pass every unit today. Also not
  covered: **`exrom_ok`'s `st0`** (`exromInChunk0`: slot 0 mapped, `$F4 = 1`, `$FF` bit 7 set, armed, `JP $0068`: no tape door; the F8 `gw-tape` variants are the
  pattern). For `H16`'s `st0` the fetch at `$3D00` then runs HOME's bytes there (the font), so end the scenario there and let the row compare judge 2 frames.
  Check the bytes for T80's DD/FD pairs (F-19) first, or use `$25C8`/`$25D4` with bank code at the chunk-0 addresses the ROM calls. Add one plant (`H16` without
  `st0`, kind din or stop) and run `fpga-mem-slots-misc` and `-plants` once, with part 2's runs.
- **I4. Measure every F9 figure the way section 3 says** (part 2's DMA skeleton trial, part 5's build). Use a baseline from the same recipe with the key table
  (now automatic). Take three stamps a side (`f9_trial.mjs --stamp`) and read the medians against the limits. For part 5, also give the board build's own
  figure, and read the ceiling of 11,700 on F9's absolute total, with the F8 baseline at 10,038. Keep the Gowin reports of every figure quoted (`ts_syn_rsc.xml`,
  `ts.rpt.txt`, `gw.log`). The F8-fix build kept only `ts.fs`, so its figure could be checked only by rebuilding it.
- **I5. Part 2 starts by making `FIT0` and `$04` agree in one place** (M2) and writing the Log line: F9 part 1's memory part measured as section 2 says, the gate
  unchanged (cap 1,300 binds with either F8 figure).

## 6. Minor
- **M1.** The IM 2 hide (F8 mid review M1) also uncovers chunk 1 for the two pushes; with slot 1 mapped to RAM under a shown command bank, a push there lands in
  the slot's RAM where JS sinks it. Reaching it needs the stack in `$2000-$3FFF` while a command bank is shown, which already breaks in JS (every bank-code push
  is sunk), so no working program meets it (C). Note it in the FPGA note; a fix is one term (`ext_wr` dropped for chunk 1 while `cmd_on`).
- **M2.** The BOOT_RUN bench (`board_machine_top.v`) has `FIT0 = 8'h40`, the board `8'h41` (part 4 makes it `$51`): take both from one define so the bench
  shows the board's menu.
- **M3.** `$C5` says "memory fitted" for every set, but the memory part answers only with `gw_on` (a set with banks): a card set with `NEEDS.TXT 512K` and no
  `BANKS.BIN` would start and find no memory part. No set on the card is like that (LeapNext has banks); say it in the FPGA note.
- **M4.** `f9-regs`' last comment ("slot 1 mapped with the command bank not shown and `$F4 = 2` ... the door at `$25C8` cannot fire") describes a case the items
  do not contain (they write and read the scratch only). Write the case or drop the comment (with part 2's scenario edits, which rerun the F9 units anyway).
- **M5.** `fpga/F8_END_REVIEW.md`'s carry note said the board check of CLASSICX from the card was done with "menu by developer frame 8B, key 1": the owner's own
  card boot with the new boot ROM and S1 held 2 s is still not tried (the note says so); keep it on the owner's list.

## 7. What part 2 must do first
I3 (two scenarios, one plant), I4 (the measuring method, starting with the DMA skeleton trial: three stamps a side, medians against 650 and the module limits),
I5 and M2, M4. Then the brief's part 2 as written: the DMA skeleton and its trial (F-79 stop rule), the registers and checks, `go_seen` with its trace check of
`WR` and data at R2 phase 0 (a stuck page if they are not valid there), the writer's M6 stall rows with their unit, and the error-order plant. At part 2's end,
run the impacted units once with `node tests/run.mjs --all --jobs N`. `ts_machine` changes again then, so every `fpga-stock-*`, `fpga-gw-*`, `fpga-f8-*` and
`fpga-mem-*` unit reruns once. That one run also covers this review's two RTL edits, which are token for token the same outside the plant define.
