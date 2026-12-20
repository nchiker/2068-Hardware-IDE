# F9 brief: added memory and the DMA (for the Sonnet builder)

Written 2026-12-20 by the Opus designer A2 from `docs/RUNBOOK_FPGA_ADVANCED.md` (F-54 to F-58, step F9) after `fpga/F8_BRIEF.md`. **This brief is the spec.**
Every choice the runbook leaves open is made here at bit level (section 2, recorded as F-81 to F-85 in `DECISIONS.md`). A choice that is not here is a
design question (`fpga/stuck/F9-<n>.md`), never decided by the builder. No HDL was written with this brief; nothing in it is measured unless marked V.
**Reviewed** (`fpga/F8F9_BRIEF_REVIEW.md` section 3, fresh Opus, 2026-12-20): its findings are fixed in this text (F9-B1 the trace writer and the hold's
rows, F9-I1 to I6). Marks and sources as `F8_BRIEF.md` (V, D, C, I, U; JS = `core/`).

## The gate: F9 may not be startable tonight (read first)
Tonight's ceiling is **11,700 cells and 30 block RAMs** (runbook). F7 measured **9,534 cells and 29 block RAMs** (V, the F7 row of
`fpga/figures/budget-by-module.md`). F8 may add up to 1,100 cells and 1 block RAM. So after a full F8 there are **about 1,066 cells and 0 block RAMs** left,
against F9's runbook budget of 1,300 cells and 1 block RAM. Therefore (F-85):
- **F9 uses no block RAM, by design** (every store below is registers or LUT RAM); a design that needs one is a stop.
- **F9's cell limit tonight is `11,700 − (F8's measured total)`, capped at 1,300.** The builder reads F8's measured row before part 0 and writes the figure
  in the Log. Then:
  - The room is a place-and-route total; the module limits are Gowin synthesis own cells, which do not add up to the total, and the same RTL built twice
    differs by about 100 cells (V, `budget-by-module.md`). So each threshold is a module-limit sum plus that 100 (the review's F9-I5):
  - room ≥ **1,160** (section 8's module limits, 1,060, + 100): F9 runs whole (after a full 1,100-cell F8 the room is 1,066: the memory part only; after an
    F8 at its own module limits, 810, the room is 1,356, which the cap makes 1,300: whole);
  - room ≥ **350** (the memory part's 250 + 100) but < 1,160: **part 1 (the memory part) only**; the DMA waits for a saving or the owner's ceiling (owner
    question 1);
  - room < 350: **F9 is not startable tonight**; write it in the Log and stop. Savings that would open it, each I and none taken without a fresh Opus:
    the P71 line (about 40), the F8 GW line (about 90), a single HDMI audio sample path (about 100), narrower report counters (about 50), the serial
    ECC/sum logic shared between frame parsers (about 250).
- The estimates in section 8 are I and decide nothing; measured figures decide (F-66). Whatever the gate said, the F9 build's total over 11,700 cells is the
  runbook's ceiling stop.

## 0. Rules for this step
As `F8_BRIEF.md` section 0, with F9's names: stuck pages `fpga/stuck/F9-<n>.md`; the F9 row of the Steps table (F-66); `fpga/rtl/scld2/` and the
engine-core work untouched; `core/` untouched (a stop); F4's stock RTL changes only where section 5 says, and with the new inputs tied off `fpga-stock-*`
pass unchanged; F8's units run once if their inputs changed. Board work in part 6 only, under the runbook's section 6 rules.

## 1. What F9 builds, and what it does not
The **memory part** (registers `$10-$1F`, `$38-$3F`, `docs/HARDWARE_CONTROL.md` "Memory", `core/mapper.js`): 224 banks of 8K of new RAM (1,792K, the lab's
`plus-1792k`) and 1 bank of system RAM in **SDRAM bank 3**, shown in any of the 8 slots above stock paging; the picture always from the stock display RAM. The
**DMA** (registers `$F0-$FF`, `docs/DMA.md`, `core/dma.js`): copies and fills by place, places 0 (the 2068's RAM `$4000-$FFFF`), 1 (added memory), 4 (fill);
place 2 (video memory) and every other place report error 1 "not fitted" until SCLD 2. The CPU is held as long as on the JS machine; the frame interrupt is
kept as the JS machine keeps it. Classic+\* then runs `*put`, `*get`, `*store`, `*fetch`, `demos/memory.tap` and `demos/dma.tap`.

Not F9: SCLD 2 and its video window (`$E0-$E5` read `$FF`), video-memory DMA, the engine's wait, speed above 1x (F10: the DMA at 2x-8x), the second AY and
keys (F11), more than 224 banks (high bytes `$01-$FE` read `$FF`), more than 1 system bank, publishing, `core/`.

## 2. Decisions (F-81 to F-85)
### 2.1 The reference: the F9 fit (F-81)
`tests/fpga-f9-fit.mjs` (new, `core/` from outside): the F8 fit with the mapper as a register part and the DMA, as `fitNewParts` composes them:
```
mapper = createMapper({ banks: 224, systemBanks: 1, commandRom })
dma    = createDmaPart({ scld, mapper, video: null })
ports  = createHardwarePorts([mapper, commands, dma])        // fitNewParts' order: memory, (video), (pi), commands, ..., dma
doors  = createDoors({ mapper, startup: () => ports.reset() })   // the mapper is a part now: ports.reset() resets it
devices = [mapper, commands, ports, doors]
```
`$04` then reads `$51` (bits 0 memory, 4 DMA, 6 commands); `ts_romctl`'s `FIT0` becomes `8'h51`. The fit unit checks the composition against
`fitNewParts({ banks: 224, commandRom, sound: null, keyboard: null, storage: null, net: null })` with the absent parts removed.

### 2.2 The memory part (F-82)
In `ts_mapper` (clk_mach). From `core/mapper.js` (V):
- **Slot table:** `slot[0..7]` 16 bits each (reset `$00FF`) and `hi[0..7]` 8 bits (reset 0), both in **LUT RAM** (8 x 16 and 8 x 8, one write port, read
  address chosen by the row: `sel[2:0]` on IORQ rows (the pair's register reads and writes), `a[15:13]` on every other row (memory rows and the T1 rows
  `fast_c` is decided on); an IORQ row has no memory access, so the two never collide). Two flags in
  registers `st0`, `st1` (slot 0 / slot 1 is `$00FF`) for the doors' `homeIn`; `prot[7:0]` register (`$19`).
- **Writes:** `$38+n`: `hi[n] <= v`. `$10+n`: `slot[n] <= (v == $FF) ? $00FF : {hi[n], v}`, `hi[n] <= 0`. `$19`: `prot <= v`. Others ignored.
- **Reads:** `$10+n`: `slot[n][7:0]`; `$38+n`: `slot[n][15:8]`; `$18`: `224` (`$E0`); `$19`: `prot`; `$1A`: `$01`; `$1B`: `$E1` (a command ROM is fitted,
  always with `gw_on`); `$1C`: 0; `$1D`: `$E0` (224 & `$FF`); `$1E`: `$00`; `$1F`: 0.
- **What a slot shows** (`viewOf`): `slot < $E0` -> new RAM bank `slot`, bank 3 byte `{slot[7:0], a[12:0]}` (21 bits: 0 to `$1BFFFF`); `slot == $FF00` ->
  system RAM, bank 3 byte `$1C0000 + a[12:0]`; `slot == $00FF` -> stock; **everything else** (`$E0-$FE` with high 0, any high `$01-$FE`, `$FF01-$FFFE`)
  -> no memory: reads `$FF`, writes dropped.
- **In `ts_mem`** (generalising F8's overlay): `is_map = slot_c != $00FF` for the chunk `c` of the access; the command bank over slot 1 still wins (F8);
  `is_map` beats `$F4`, the DOCK, the EXROM, HOME and the display RAM. A mapped read is an outside read with `ext_map = 1`; a mapped write is an outside write
  unless `prot[c]` or "no memory" (JS `bus.sink`); `ext_addr` grows to 23 bits: `{2'b11, bank3_byte[20:0]}` for mapped accesses (bank 3), the old codes
  otherwise with zero high bits (section 4). `ts_board_mem` sends bank-3 reads and writes through F-46's CPU slots exactly as bank-0 RAM (the same request rows; bank
  field 3).
- **Contention:** JS delays memory and idle cycles by chunk unless a bank is mapped there (`bus.js` `delayed[c]`, `map.fast`), and port cycles by address
  alone (`portCycle`, V). `ts_contend` gets `fast_c` (the row's chunk is mapped) and masks `point1` when `fast_c && !io_t1`: on the I/O cycle's T1, named by
  F8's snoop (`F8_BRIEF.md` 2.2), point 1 goes by the port's address as in JS whatever is mapped. **No known difference** (the first draft's D-F9-1 is
  withdrawn with F8's D-F8-1). Part 1's scenario: every I/O form with its high byte in `$40-$7F` while chunk 2 or 3 is mapped (waits kept, as JS), and
  memory T1 rows in a mapped chunk 2/3 (no wait).
- **Doors** (`core/doors.js` `homeIn`, V): `home0` gains `st0`, `home1` gains `st1`; `exromInChunk0` gains `st0`.
- **Reset:** machine reset and the start-up door: slots `$00FF`, `hi` 0, `prot` 0, the command bank hidden (JS `mapper.reset`, V). **RAM is kept** (JS:
  "kept through Reset and NEW"); at power-up bank 3 is whatever the SDRAM holds: JS clears it at power-on, so the bench preloads zeros and the FPGA note says
  a cold board's added memory is not cleared (D-F9-2, I: a program that reads a bank before writing it sees noise on the board, 0 in the browser; the same as
  real RAM; the owner may ask for a clear at the hand-over, about 1.8 MB at 4 bytes a job, about 0.12 s, I).
- **LUT RAM fallback:** if Gowin will not infer the slot table as LUT RAM with an asynchronous read, registers (192 flip-flops and an 8-way mux, about 120
  more cells, I) and a stuck page for the budget.

### 2.3 The DMA engine (F-83)
In `ts_dma` (clk_mach), from `core/dma.js` (V) line by line, with **one shared 25-bit adder and a small sequencer** (the NextNano way, `NEXTNANO_METHODS.md`).
- **Registers:** `$F0` reads `$01`; `$F1` reads `{6'b0, ERROR, MORE}`, write `$01` go, `$00` stop (`MORE <= 0`, `left <= 0`, status 0, `err <= 0`), other
  values ignored; `$F2` index (write `v & 15`, read index); `$F3` reads `desc[index]` then `index <= index + 1 & 15` (the byte captured at `io_rd_start`,
  R2 phase 0, the index stepped at `io_rd_take`, as F8's `$34`: T80 takes the byte at the edge that ends R3), writes `desc[index] <= v` **only when
  index < 12** and then `MORE <= 0`, `left <= 0`; index steps on every `$F3` write. `$F4-$FF` read 0. `desc` bytes 0-11 are registers (96 flip-flops);
  byte 12 is `err`, 13-15 `left[23:0]`. Reset (machine and start-up door): all 0.
- **Go, a new transfer** (`MORE` clear): the checks of `refused()` in this order: error 1 if byte 11 != 0, or the target place is not 0 or 1, or `target ≥
  size(target place)`, or (source place not 4 and (source place not 0 or 1, or `source ≥ size(source place)`)); else error 2 if (target place 0 and
  `target < $4000`), or `target + length > size`, or (source place 0 and `source < $4000`), or (source place not 4 and `source + length > size`). Sizes:
  place 0 `$10000`, place 1 `$1C0000` (224 x 8K; system RAM is not a DMA place). `err <= code`; status `ERROR` if code != 0; `left <= code ? 0 : length`.
- **Go, every time:** if `left == 0`: nothing more (no hold). Else `n = min(left, 4096)`; `moved = length - left`; the piece moves bytes `moved .. moved+n-1`
  in **JS order**: up (offset `moved + k`) unless `down` = same place and `target > source` and `target < source + length`, then down (offset
  `length - 1 - moved - k`), k = 0 .. n-1; fill writes `desc[1]` (the source address's low byte). After: `left <= left - n`; `MORE <= left > n`; `ERROR` 0.
- **Time origin `t0`** = phase 0 of the first IORQ row (R2) of the `OUT` that writes `$01` to `$F1`: the JS device tick (`bus.js` `portCycle`: the device sees the
  access after the first T; the pair is undelayed, so there is no wait before it, V). The HDL decodes the go there: `go_seen = gw_on && tick && ph == 0 &&
  row_new && !iorq_n && !wr_n && m1_n && !prev_io && a[7:0] == $2F && sel == $F1 && dout == $01` (part 2 verifies from a trace that `WR` and the data are
  valid at R2 phase 0; if not, a stuck page: a design question, not a later origin). F7's `io_wr` at R3 still writes the register (status) as for every port.
  The checks run in the sequencer during R2 and R3 (about 8-12 clocks, I) and are done before the first byte.
- **The hold** (equal to the JS stall: `ceil((t0 + 4n)/8)*8 − t0` ticks = **`H = ceil(n/2)` T-states** at 1x): `ts_contend` gets `hold` and blocks the CPU's
  clock edge that ends R3 for H T-states (stop rows as contention makes; no new point decided during them). The CPU therefore runs T1 T2 TW, H held T-states,
  T3, where the JS machine runs T1, the stall, T2 TW T3: the instruction ends at the same tick and the interrupt is sampled after the hold on both (C).
  No hold when the go moves nothing (error, or `left == 0`).
- **The trace of a go (the review's F9-B1):** `js-trace.mjs` refuses a stalled bus today (it throws when `bus.stallTo` is set, and its per-call tick check
  would fail on the stalled `out`). Part 2 extends it: an `out` call whose device stalled the bus is drawn as the port cycle's rows with the stall's H rows as
  stop rows **before the cycle's last row** (after TW), which is where the HDL holds. This is a drawing rule, not a change of time: JS has no pins inside a
  stall; every record, the instruction's end tick, the interrupt request and the DMA bytes' times stay JS's. It is mask **M6** in `known.mjs` ("a DMA
  stall's stop rows are drawn after TW: JS models no pins during a stall"), checked at the mid review. A go's stall that crosses the frame end keeps the
  writer's INT rows as `machine.js` extends the request.
- **The interrupt request** (JS `machine.js`: the request lasts 32 T plus the part of a stall after the frame end, V): `ts_irq`'s fixed clear at video T 32
  becomes a 6-bit count of T-states since the request rose that **does not count the T-states of the JS stall window `[t0, t0 + 8H)`** (a `pause` input from
  `ts_dma`, 1 at phase 6 of each T-state in that window, which starts at R2 exactly as the JS stall does, not where the CPU is actually held); the request
  clears when the count reaches 32, or at the acknowledge. With no pause the count clears at T 32 exactly as now (`fpga-stock-*` and a unit prove it).
  **Only the go of the instruction during which the request rose pauses it** (the review's F9-I1): `endFrame` fixes `requestUntil = end + 32 T + waited`
  once, where `waited` is the part after the frame end of the stall of the instruction that crossed it; a go in a later instruction inside the 32 T
  (interrupts off, then `EI`) does not extend the request in JS. So `pause` is gated by `straddle`: set when the request rises, cleared at the next
  instruction's first opcode fetch (a fetch take not after `$ED`/`$CB`/`$DD`/`$FD`, F8's snoop flags extended by `dd`), and `pause` counts only for a go seen
  while `straddle` is 1.
- **Moving bytes:**
  - **SDRAM places** (place 0 `$8000-$FFFF` = bank 0 offset `addr − $8000`; place 1 = bank 3 offset `addr`): **word jobs**. A new job kind in `ts_sdram`:
    **3 = word write** (32-bit `wdata`, 4-bit byte mask on DQM; kind 0 read already returns 32 bits). The DMA uses **only the CPU's two slots** (the phase-0
    read slot and the phase-6 write slot) and only while the CPU makes no memory access: from R2 to the end of the hold and T3 (I/O rows and stop rows); the
    phase-2 slot stays the refresh's and the tape's (F-46 unchanged; "CPU reads never wait at 1x" holds because the CPU makes none then). **Refresh
    (the review's F9-I2):** a phase-0 read job runs SDRAM clocks 6-18 and F-46's slot can go only at clock 10 with the engine idle, so a DMA read in every
    T-state would lose the refresh slot for up to 2,048 T-states (about 65,500 SDRAM clocks against F-46's 1,757). The port gives the machine side a
    registered flag `slot_want` (a refresh due or a second-user job pending) and the DMA leaves out its phase-0 read in a T-state where it is set; one read
    in about 20 T-states is lost (REFI 640), well inside the 2x headroom below. One read and one
    write a T-state = 4 bytes a T-state, twice the JS rate (2 bytes a T-state), so any piece ends before T3 for n ≥ 1 (C: for n = 1 the read at R2 phase 0
    has its word at phase 6, the write at R3 phase 6 ends at R4 phase 1). The bench asserts the last DMA job ends before the first CPU job after the `OUT`.
  - **Pacing for display targets (the review's F9-I3):** an SDRAM source delivers bytes about twice as fast as they land at `t0 + 24 + 4k`; source reads
    for a display-RAM target are issued only while the display FIFO has room for the word's bytes (at most 16 pending).
  - **A two-word funnel** (64 flip-flops) aligns source words to target words; the first and last target words use the byte mask. Down copies run from the
    top word down. A fill writes `{4{value}}` with masks.
  - **Display RAM** (place 0 `$4000-$7FFF`): reads and writes through `ts_dpram16k` port A, free from R2 to T3 (the CPU makes no memory access; the picture
    uses port B). A read is one clock.
  - **When display bytes land (F-84):** the byte of go-index k whose address is in `$4000-$7FFF` is written at **`t0 + D + 4k` ticks, D = 24** (exactly; a
    small FIFO of the pending display bytes, 16 x 22 bits in LUT RAM, I). The JS machine writes it at `t0 + 4k` (`scld.beforeWrite` at `start + 4i`, V). The
    picture therefore differs from the JS machine's only in 4-pixel groups painted during the 24 ticks after a DMA byte's JS time at that address (**known
    difference D-F9-3**, a tearing of at most 3 T-states, owner question 2). Bytes to SDRAM have no picture effect and may land early. D = 24 is the
    smallest value an SDRAM source meets in every alignment (first word at R2 phase 6, the second a T-state later; byte k needed at `t0 + 24 + 4k`, C); a
    smaller D for display-only sources is not used (one rule, one test).
- **Video place:** error 1 (`bufferOf(2)` is null without SCLD 2, V).

### 2.4 Report line (F-83)
`DMA n hhhhhh E e` after the GW line: `n` the go count (16-bit hex, wraps), `hhhhhh` `left`, `e` `err` (sources through `ts_xfer_m`, counted in the report row). (Cut first if cells run short: the board checks then read
`$F1`/`$F3` by typed `IN`.)

### 2.5 The parts list (F-85, by F-79)
Section 8: a parts list per module, each half's skeleton built alone first, the gate above.

## 3. Spec facts used
| Fact | Mark |
|---|---|
| Slot registers, high byte used once, `$18-$1E`, banks, system RAM, `$E0-$E5`, reset keeps RAM, command bank over slot 1, `fast` | V (`core/mapper.js`) |
| Memory and idle cycles delayed by chunk unless mapped; port cycles by address; undelayed ports pass 1 T before the device | V (`core/bus.js`) |
| DMA registers, places, errors, order of checks, piece 4,096, 4 ticks a byte, JS byte order and times, stall `ceil((start+4n)/8)*8` | V (`core/dma.js`) |
| The request lasts 32 T plus the part of a stall after the frame end | V (`core/machine.js`) |
| SDRAM bank 3 is 2 MB (the board's 64 Mbit chip: 4 banks x 2 MB) | V (F-45, the chip's 11 row and 8 column bits x 32 bits) |
| F-46 slots: CPU read at phase 0, posted write at phase 6, refresh and the tape at phase 2; 12-clock jobs | V (F5) |
| Gowin LUT RAM (RAM16SDP4) has an asynchronous read | C (UG285, not re-read; part 1's synthesis shows it) |
| Picture reads group g at phases 0-1 of T-state g+2; JS write at tick 8k = HDL write after T(k+1) ph1, before T(k+2) ph0 | V (F-27) |

## 4. Exact formats
- `ext_addr[22:0]`: bank-3 bytes need 21 bits (up to `$1C1FFF`), so for mapped accesses `[22:21] = 2'b11` and `[20:0]` is the bank-3 byte; otherwise
  `[22:17] = 0` and `[16:0]` as F8. `ts_board_mem` decodes `[22:21]`.
- SDRAM word-write job: `kind = 3`, `bank`, `row`, `col` as F-45, `wword[31:0]` (lane 0 = byte 0 = bits 7:0), `wmask[3:0]` (1 = write that lane; DQM =
  `~wmask`). Read returns `rdata[31:0]`, lanes the same.
- Report line: `DMA 0012 000000 E 0` (fixed width).
- Speed arithmetic (written before measuring): for the `*dma` and `*store` figures of `tests/dma-speed.mjs` and `store-speed.mjs`, the JS F9 fit's frames;
  the board must equal them exactly.

## 5. Files
| File | What | Part |
|---|---|---|
| `fpga/rtl/board/ts_mapper.v` | the memory part (2.2) | 1 |
| `fpga/rtl/board/ts_dma.v` | the DMA (2.3), its sequencer, funnel, display FIFO | 3-4 |
| `fpga/rtl/board/ts_sdram.v`, `ts_sdram_port.v` | kind 3 word write; the DMA's slot requests | 3 |
| `fpga/rtl/stock/ts_mem.v`, `ts_contend.v`, `ts_irq.v`, `ts_machine.v`, `ts_ports.v` | `is_map`, `fast_c` (not on `io_t1`), `hold`, `pause`, `straddle`, 23-bit `ext_addr`, `io_rd_start` for `$F3`; tied off = F8 | 1, 4 |
| `fpga/rtl/board/ts_board_mem.v`, `ts_doors.v`, `ts_gw.v`, `ts_romctl` (FIT0) | bank 3; `st0`/`st1`; `$04 = $51`; part routing | 1 |
| `fpga/rtl/board/ts_report.v` | the DMA line | 5 |
| `tests/fpga-f9-fit.mjs`, `tests/fpga-mem.mjs <part>` | the fit; the units | 1-5 |
| `fpga/sim/trace/*` | the F9 fit in the writer; the writer's stall rows (2.3, part 2); scenarios; mask M6 and D-F9-3 in `known.mjs` (D-F9-3 as a picture mask, below) | 1-4 |
| `fpga/figures/f9-memory-dma.md` | the FPGA note | 6 |

## 6. Parts, in order (commit and push each when its tests pass)
### Part 0. Gate, brief-review fixes, decisions
Read F8's measured row; apply the gate (top of this brief); write the room and the decision in the Log. F-81 to F-85 are in `DECISIONS.md`.

### Part 1. The memory part (skeleton, then whole)
`ts_mapper`, the `ts_mem` and `ts_board_mem` changes, `fast_c`, the doors' `st0`/`st1`, `$04 = $51` (`$51` only if the DMA is built tonight; memory part
alone: `$41` and the F9 fit without the DMA, written in the Log). **Gowin synthesis trial** after the skeleton (per-module cells, F-66). **Tests**
(`fpga-mem-slots`): the JS machine's memory test program (`tests/memory-banks.tap`: every bank marked through slot 5 and read back) on the board bench with
bank 3 in the model, trace-compared with the JS F9 fit to its end; registers `$10-$1F`/`$38-$3F` (high byte used once; `$FF` stock whatever the high byte;
`$E0-$E5`, `$01xx`, `$FF01` read `$FF` and drop writes; protect); a bank in each slot 0-7 over HOME, EXROM (`$F4`), DOCK and display RAM; slot 1 under a
command bank; the doors with slot 0/1 mapped (`homeIn` false); contention with chunk 2/3 mapped (no waits) and stock (waits); every I/O form with its high
byte in a mapped chunk 2/3 (waits kept, 2.2).
**Planted, one per kind:** a bank-3 byte flipped in the model (kind `din`); `prot` ignored (kind `ram`); `fast_c` ignored (kind `stop`); `fast_c` masking the
I/O T1 too (kind `stop`); the high byte not cleared after a low write (kind `din`, the read of `$38+n`).
**Mid-step Opus review here** (section 11).

### Part 2. The DMA's registers and checks (no moving yet)
**The DMA skeleton first** (section 8: the front complete, the movers' and kind 3's registers driven, the move order stubbed) and its Gowin synthesis trial (F-79 stop rule); then `ts_dma` registers, `go_seen`, the sequencer's checks, `left`/`MORE`/`ERROR`, stop, abandon; the trace check of `WR` and the data at R2 phase 0. **Tests**
(`fpga-dma-regs`): every error case of 2.3 in order (one scenario each, including byte 11, place 2 and place 4 as target, `target = size`, length 0,
`target + length = size` (passes) and `size + 1` (error 2)), each compared with the JS F9 fit's register reads; `$F3` reads at index 0, 11, 12, 15. The
trace writer's stall rows (2.3) with their unit (a stalled `out` drawn as M6 says; the per-call tick check passes). **Planted:** the check order swapped
(error 2 reported where 1 is due, kind `din`).

### Part 3. SDRAM word jobs
Kind 3 in `ts_sdram` and the port; the DMA's slot use; the chip model accepts DQM masks (it does: F5's byte writes use DQM, V). **Tests**
(`fpga-board-sdram`, extended): word writes with each of the 16 masks, read back by word and by byte; refresh gaps and LATE 0 with the DMA's jobs added, with `gap_max` asserted under F-46's 1,757 during a 4,096-byte SDRAM-to-SDRAM go and
during one with the tape playing; no CPU job delayed (the bench's existing "CPU reads never wait" counter stays 0). Planted: `slot_want` ignored (the gap
assertion fails).

### Part 4. Moving bytes, the hold, the interrupt
The movers (built byte-serial, F-91: no funnel, no FIFO), the display FIFO with D = 24, `hold`, `pause`. **Tests** (`fpga-dma-move`), each trace-compared with the JS F9 fit (rows, records, RAM
at the end, and pictures with the D-F9-3 mask: a pixel may differ only in a 4-pixel group painted within 24 ticks after the JS time of a DMA byte written to
that group's address; any other picture difference fails): copies 0->0, 0->1, 1->0, 1->1 at every source/target alignment (16 cases, n = 1, 2, 3, 5, 64,
4,096, 6,000 (two goes)); overlapping up and down in place 0 and 1; fills; a copy into the display file during the visible frame; a go whose hold crosses
the frame end (the request kept as JS keeps it); a go with interrupts enabled ending just before and just after the request's end; a go in a later instruction inside the 32 T with interrupts off, then
`EI` (the request not extended, as JS); a 4,096-byte copy from place 1 into the display file (the FIFO paced); `*put`/`*get`/`*store`/
`*fetch` typed and `demos/dma.tap` 100 frames (its video-memory lines give error 1 on both sides). **Planted, one per kind:** the hold one T-state short
(kind `stop`); `pause` not given (the request one T longer: kind `int`); D = 32 (kind `pic`; D = 23 and D = 25 are under the picture's 8-tick groups, F-91, 4b); a down copy run upwards (kind `ram`); the target byte lane
off by one (kind `ram`; the funnel of the first plan became byte-serial).

### Part 5. The report line, the Gowin build, the step-end units
`node fpga/build/build.mjs ts`; the F9 row (cells per module, registers, block RAM 30 unchanged, slack). **Step-end units, once by name:**
`fpga-board-boot`, `fpga-board-programs`, `fpga-f8-classicx` (with the F9 fit), `fpga-f9-memory` (the memory test program to its end and `demos/memory.tap`
200 frames on the board bench).

### Part 6. Board checks, docs, the FPGA note
Section 9; `docs/DMA.md`'s FPGA notes get one F9 paragraph (link to the note, no figures); `FPGA_OVERVIEW.md`, `HANDOFF_FPGA.md`. **End Opus review.**

## 7. Units for `tests/run.mjs`
```
const MEM_HDL = [...GW_HDL, 'tests/fpga-f9-fit.mjs', 'tests/memory-banks.tap', 'demos/memory.tap', 'demos/dma.tap'];
'fpga-f9-fit':      test(['tests/fpga-f9-fit.mjs', 'core', 'roms/commands.bin'], ['fit'], 'fpga-mem'),
'fpga-mem-slots':   test(MEM_HDL, ['slots'], 'fpga-mem'),
'fpga-dma-regs':    test(MEM_HDL, ['regs'], 'fpga-mem'),
'fpga-dma-move':    test(MEM_HDL, ['move'], 'fpga-mem'),
'fpga-f9-memory':   stepEnd(test(MEM_HDL, ['memory'], 'fpga-mem')),
'rom-compare-f9', 'programs-f9': as F8's with --fit tests/fpga-f9-fit.mjs
```
Each exits 77 when Verilator or sjasmplus is missing; under 30 s warm (step-end excepted); split before shortening.

## 8. Budget: parts list and limits (F-79)
Cells are Gowin synthesis own cells (LUT + ALU + 6 x RAM16, as `ENGINE2_BRIEF.md` 3); estimates per item, I. The DMA's address steps use the shared adder
(8 machine clocks a T-state, at most 3 steps a T-state: source word, target word, k), so the movers have no address adders of their own.

| Module | Adders (width) | Registers (flops) | RAMs | States | Estimate (I) | **Limit** |
|---|---|---|---|---|---|---|
| `ts_mapper` (slot decode, register read mux `$10-$1F`, `$38-$3F`) | none (compares: `< $E0` 8, `== $FF00` 16, `== $00FF` 16) | prot 8, st0 1, st1 1: **10** | slot 8 x 16 and hi 8 x 8 in LUT RAM: 6 RAM16 | none | 80 to 130 | **150, no block RAM** |
| memory hooks (`ts_mem` `is_map` and the 23-bit `ext_addr`, `ts_contend` `fast_c`, `ts_board_mem` bank 3, doors `st0`/`st1`) | none | sel_map 1, bank-3 byte 21: **22** | none | none | 50 to 90 | **100** |
| **Memory-part skeleton total** (both rows, complete: it is all fixed hardware) | | about **32** | 6 RAM16 | | 130 to 220 | **250** |
| `ts_dma` front (registers, sequencer, checks) | shared add/subtract (25), index + 1 (4), go count + 1 (16) | desc 96, err 2, left 24, MORE 1, ERROR 1, index 4, seq 4, check flags 4, go count 16: **152** | none | sequencer: 10 | 170 to 240 | **260** |
| `ts_dma` movers (word addresses, funnel, masks, display FIFO, timer, hold) | timer + 1 (15), hold down-count (12) | source word 22, target word 22, k 13, funnel 64, mask 4, out word 32, timer 15, hold 12, flags 4: **188** | display FIFO 16 x 22: 6 RAM16 | mover: 6 | 260 to 360 | **380** |
| SDRAM kind 3 (`ts_sdram`, `ts_sdram_port`) | none | wword 32, wmask 4 (machine-domain, F-62 style): **36** | none | none new | 40 to 70 | **80** |
| `hold`, `pause`, `ts_irq` count | count + 1 (6) | count 6, pause 1: **7** | none | none | 20 to 35 | **40** |
| `ts_report` (the DMA line) | none new | none new | template stays one block | unchanged | 40 to 50 | **F8's own cells + 50** |
| **DMA skeleton total** (front, movers and kind 3 with every register driven, the move order stubbed) | | about **383** | 6 RAM16 | | 400 to 560 | **650** |
| **F9 total** | | about **415** | 12 RAM16, **0 block RAM** | | 660 to 975 | **1,060** (the module limits' sum) |

**The rule (F-79, and the gate):** each half's skeleton is built alone first (part 1 for the memory part, part 2 for the DMA), nothing pruned (Gowin's
register count within about 15% of the list's flops plus F8's); a skeleton over its total, or any module over its limit at any Gowin run, stops the step at
that boundary with a stuck page (`fpga/stuck/F9-<n>.md`); a fresh Opus decides once. **Block RAM: none** (30 of 30 after F8); a module that infers one is a
stop. **Timing:** clk_mach for everything but kind 3 (clk_sd; keep F7's slack within 0.3 ns: runbook stop under 0.3 ns).

## 9. Board checks (part 6; section 6 rules; board lock; nothing written to flash or a card)
| # | Do | Pass |
|---|---|---|
| 1 | Load the F9 build; `fpga-read.mjs --machine` | `CLOCK OK`, Classic `ROM CLASSIC BRAM`, CRC DF0E1EB8 at frame 199 (F-58) |
| 2 | `fpga-load.mjs --banks roms/commands.bin --name CLASSICX` | `GW 1`; `OUT 39,0: PRINT IN 47` 76; `OUT 39,4: PRINT IN 47` 81 (`$51`); `OUT 39,24: PRINT IN 47` 224 |
| 3 | `fpga-tape.mjs demos/memory.tap`; `fpga-screen.mjs --compare-js classic-f9` once idle | equal |
| 4 | `fpga-tape.mjs demos/dma.tap` | runs; its screens equal the JS F9 fit's once idle (its video-memory parts say "not fitted" on both) |
| 5 | Speed: `*dma` and `*store` figures (4's arithmetic) typed as `tests/dma-speed.mjs`/`store-speed.mjs` type them, the timed lines started after `PAUSE 1` (as F8's 4.5: a fixed start phase) | frames equal the JS F9 fit's for the same lines exactly |
| 6 | Menu, `0` | Classic, CRC DF0E1EB8 |
| 7 | 5 minutes, once a minute | LOST, SLIP, LATE 0; lines unchanged |
**Leave loaded** the F9 build with Classic running.

## 10. FPGA note, demo, speed test, three forms
- **Note `fpga/figures/f9-memory-dma.md`:** in the FPGA (`ts_mapper`, `ts_dma`, the word-write job), outside parts (the board's SDRAM bank 3: 1,800K used of
  2 MB), block RAM 0, SDRAM slots (the DMA uses the CPU's slots only while the CPU is held; refresh and tape untouched), cells and slack (link to the F9 row,
  F-66), the known differences D-F9-2 (added memory not cleared at power-up) and D-F9-3 (display bytes 24 ticks later than the simulator's), the M6 drawing
  rule of a go's stall rows (why it is not a difference), what was not designed or measured (the video window and video-memory DMA, SCLD 2; speeds above 1x, F10), and **which LeapNext
  needs F9 meets: 512K of added memory (`$18` = 224 ≥ 64, as on the JS machine); it still needs SCLD 2 to boot.**
- **Demo:** `demos/memory.tap` and `demos/dma.tap` (they exist and explain themselves; `dma.tap`'s video-memory pages say "not fitted" on a machine without
  SCLD 2, as in the browser with that fit).
- **Speed test:** board check 5.
- **Three forms:** browser: built (`core/mapper.js`, `core/dma.js`; `tests/dma.mjs`, `dma-words.mjs`, `store-words.mjs`); Pi 400: runs the lab (card release
  1); added memory and the DMA on the Pi 400's machine **not tried on a Pi 400** beyond the lab; FPGA: this step (F9).

## 11. Reviews (a fresh Opus each)
**Brief review, before part 0.** **Mid-step, after part 1:** the slot decode against `mapper.js` (every bank-number class), the overlay order (command bank,
slots, `$F4`), `fast_c` against `bus.js` and the I/O-T1 exception, the M6 stall rows in the writer, bank 3 through F-46, the gate's figures, the skeleton trial. **End, after part 6:** the DMA against
`dma.js` line by line (checks, order, down copies, fill, MORE/abandon), the hold and `pause` argument and their planted runs, the slot use and LATE 0, D-F9-3's
mask (that it is no wider than 24 ticks), the Gowin report and budget, the board results, the docs.

## 12. Open risks
- **Room** (the gate): most likely the memory part alone fits tonight; the DMA needs F8 to come in under its estimate or a saving.
- **`go_seen` at R2 phase 0** depends on T80 driving `WR` and the data in R2 (I; part 2 checks). If not, the origin cannot be exact: stuck page.
- **D-F9-3** is a visible (if tiny) difference from the simulator: owner question 2. The exact alternative (byte k at `t0 + 4k` for display-only sources,
  and holding SDRAM-sourced copies into the display file one extra T-state with the simulator changed to match) would change `core/`: a PLAN section 8 question.
- **LUT RAM inference** (2.2): a fallback with a cost.
- **The M6 drawing rule** (2.3) is the one place the writer chooses where JS's rows go; the mid review checks that it moves only stop rows inside a go's I/O
  cycle and that records, totals and INT rows are JS's. If a reviewer rejects it, the alternative is a compare mask over the rows from R2 to the hold's end
  (same effect, in `compare.mjs`): a design question, not the builder's.

## 13. Out of scope
`core/`; SCLD 2, the video window and video-memory DMA; speed (F10); sound and keys (F11); more banks; publishing; `docs/FPGA_ARCHITECTURE.md`; `fpga/rtl/scld2/`.

## 14. Defaults the owner may change
1. **Tonight's ceiling (11,700 cells, 30 block RAMs) is kept**, so F9 may run as the memory part alone (the gate). Alternative: raise the ceiling for F9 (the
   board has 20,736 LUT4s and 46 block RAMs; NextNano's measured level is 14,363 cells, C, `budget-by-module.md`). Default: keep it.
2. **DMA display bytes land 24 ticks after the simulator's** (D-F9-3). Alternative: an exact design needing a simulator change (a later night). Default: accept.
3. **224 banks (1,792K)**, the lab's largest; LeapNext needs 512K. Alternative: 64 banks (512K) to save a few cells of compare (about 5, I). Default: 224.
4. **Added memory not cleared at power-up** (D-F9-2). Alternative: clear bank 3 at the hand-over (about 0.12 s, about 30 cells, I). Default: not cleared.
