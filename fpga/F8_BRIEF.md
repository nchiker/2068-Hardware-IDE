# F8 brief: the gateway: the register pair, the command hardware and the doors (for the Sonnet builder)

Written 2026-12-20 by the Opus designer A2 from `docs/RUNBOOK_FPGA_ADVANCED.md` (F-54 to F-58, step F8). **This brief is the spec.** The runbook's F8 entry is the
goal; this brief makes every choice it leaves open at bit level (section 2, recorded as F-74 to F-78 in `DECISIONS.md`). Where this brief and older text differ,
this brief wins and says so. A choice that is not here is a design question (`fpga/stuck/F8-<n>.md`), never decided by the builder. No HDL was written with this
brief; nothing in it is measured unless marked V. **Not yet reviewed:** a fresh Opus reviews this brief before the builder starts (runbook section 4).

Marks: **V** measured or read from the source named (one run unless said), **D** documented (a datasheet, the Technical Manual), **C** consensus or arithmetic,
**I** our choice or an inference, **U** unknown. Sources: **JS** = the JS machine in `core/` (the reference; every JS fact below was read from the file named, V);
**TM** = the Technical Manual; **UG285** = Gowin's BSRAM and SSRAM user guide (not re-read for this brief: C until part 0 checks it).

## 0. Rules for this step
- **Do not touch:** `core/` (a stop); `fpga/vendor/` (T80s stays as it is); `docs/FPGA_ARCHITECTURE.md`; `fpga/rtl/scld2/` and the engine-core briefs (another
  agent's work, running at the same time); `~/Projects/LeapNext` and `~/2068-Leap` (read only: the LeapNext bank file is `roms/leapnext-banks.bin` if present).
  F4's stock RTL changes in the places section 5 names only; with the new inputs tied to 0 its units `fpga-stock-*` run once and must pass unchanged.
- Commit with `git commit -m ... -- <your paths>` and push to `main` after each part whose tests pass; never `git commit -a`, no force-push, no new branch; a
  rejected push is reported, not pulled. On `index.lock` wait 30 s and retry. End commit messages with the attribution line the orchestrator gives you.
- Every Gowin build and every step-end unit: `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock <cmd>`. Every board session:
  `flock -w 1800 /home/charlie.day/Projects/2068-Hardware-IDE/out/.board.lock <cmd>`.
- **Two strikes** (`PLAN.md` section 2). Only the impacted tests, once: `node tests/run.mjs --all --jobs 4`. Nobody reruns what passed. A difference between the
  HDL machine and the JS machine that is not a fault in your HDL or bench is a result: stuck page, stop that line, Opus classifies it.
- **Board work is yours in part 6**, under the runbook's section 6 rules only: `openFPGALoader -b tangnano20k <file>.fs` into RAM, the `tools/fpga-*.mjs`
  tools; **never** a flash option, the BL616 console (Ctrl+X), any `clk` command, USB reset tricks, or writing to an SD card. Board stop rule: `CLOCK BAD`, a
  load that fails twice, or no serial answer: no more board work tonight.
- **Docs:** one STATUS line per part in your report (the orchestrator edits `docs/STATUS.md`). When you measure something you update `docs/FPGA_OVERVIEW.md`
  and `docs/HANDOFF_FPGA.md` in the same part (check `git status` on them first). **Sizing rule (F-66, `PLAN.md` 7b):** measured cells, registers, block RAM
  and slack go **only** into the F8 row of the Steps table in `fpga/figures/budget-by-module.md` (with a per-module sub-table as F7's), in the same commit as
  the part that measured them; every other file links to that row. Estimates keep their mark (I).
- **Independence:** the reference is never the side under test. The JS machine (`core/`, used from outside, composed by the F8 fit of 2.1) is the reference
  for every trace; `rom-compare` and `programs` keep their own expected outputs; loaded bytes are checked against the files. The HDL never imports or reads
  anything from the JS side at run time, and the benches share no decode tables with the RTL (the door address list in the bench is read from
  `core/command-hw.js`'s exports, the RTL's is typed in the Verilog; a unit checks they are the same set, so a typo on either side fails).
- **Gateway off = stock.** With no command banks loaded (Classic, Leap V2), nothing of F8 answers, watches or delays anything: the machine is F7's exactly.

## 1. What F8 builds, and what it does not
The **register pair** (ports `$27`/`$2F`, `docs/HARDWARE_CONTROL.md`) with the register part `$00-$0F`; the **command hardware** `$30-$37` with its
256-byte store and the **bank switch** `$32`, which shows command bank n (bank 2 page 8+n, F-62) in slot 1 (`$2000-$3FFF`) with the write guard kept; the
**door part** for the parts that exist (start-up, the IM 2 vector rule, and the command doors of `core/command-hw.js`: statement, return, channel, close,
tape, the arming watch, the save doors, the words CAT and ERASE, OPEN, the `@` functions); the boot port `$C5` reading `$40` (the `*` commands fitted);
one report line; the F7 carry-overs (M1, M4). Then Classic+\* runs on the board: `*FILL 40`, the `@` functions that need no other part, and a word whose part
is absent gives `J Invalid I/O device` as the simulator does.

Not F8: the memory part (`$10-$1F`, `$38-$3F`), system RAM, added memory and the DMA (F9); the speed registers' effect (`$08`/`$09` read 0, writes ignored:
F10); the second AY and the new keys (F11); storage `c:` files on a card, the network, SCLD 2 and its screen doors, the video ROM; door tags in block RAM (2.3);
a cartridge (the HDL has none); LeapNext running; publishing; any change to `core/`.

## 2. Decisions made in this brief (F-74 to F-78)
### 2.1 Gateway enable and the JS reference (F-74)
- **`gw_on`** = `ts_romctl` in RUN and `banks != 0` (a register, set at the hand-over, constant until the next one). Everything in sections 2.2 to 2.5 is
  gated by it: off, the pair does not answer (the port reads the stock `$FF`/ULA byte as F7), no door watches, no contention change. JS agrees: the command
  hardware exists only with a command ROM (`core/config.js` `fitNewParts`, V).
- **The reference machine: the F8 fit** (`tests/fpga-f8-fit.mjs`, new, uses `core/` from outside, nothing in `core/` changes). The lab's `stock-commands`
  choice fits more than F8 builds (the mapper as a register part with 1 system bank, the DMA, storage, network, the second AY, keys: `fitNewParts`, V), so
  the runbook's "configured as the lab configures that ROM" is read as: the stock ROMs plus `roms/commands.bin`, composed from the same `core/` factories
  with only F8's parts:
  ```
  mapper   = createMapper({ banks: 0, systemBanks: 0, commandRom })     // holds the banks (showCommand); NOT a register part
  ports    = createHardwarePorts([commands])                             // $04 = $40, $10-$17 read $FF, other unowned registers 0
  doors    = createDoors({ mapper, startup: () => { ports.reset(); mapper.reset(); } })
  commands = createCommandHardware({ mapper, doors })
  devices  = [mapper, commands, ports, doors]                            // fitNewParts' order with the absent parts left out
  ```
  `mapper.reset()` in the start-up is what the lab's machine does (there the mapper is a register part and `ports.reset()` resets it): a bank shown at a
  start-up is hidden. The fit exports `default` for `rom-compare --fit` and `machine(choice)` for the trace writer. A unit (`fpga-f8-fit`) checks the
  composition: the device list equals `fitNewParts({ commandRom, sound: null, keyboard: null, storage: null, net: null })`'s with the mapper's register
  claim removed, and the register map reads as 2.2's table.
- **The trace writer** (`fpga/sim/trace/js-trace.mjs`) accepts the stock machine or the stock machine plus exactly the F8 fit's four devices (its 5-device
  check is widened to that list, nothing else); its undelayed-port table already reads the claims (V).

### 2.2 The register pair and the register part (F-74)
In `ts_gw` (clk_mach). Ports by the full low byte, the high byte ignored (JS `mask: 0xFF`, V). Writes on F7's `io_wr` (one tick at phase 6 of R3);
reads through `xio_sel`/`xio_q` (F7's outside-port interface), `xio_sel` = `gw_on && (io_addr == $27 || io_addr == $2F)`.
- **`sel[7:0]`**: write `$27` sets it; read `$27` gives it. Reset 0 (machine reset and the start-up door).
- **Write `$2F`** goes to `sel`: `$02` sets `scratch`; `$08` ignored (F10); `$30-$37` to the command hardware (2.3); every other register ignored.
- **Read `$2F`** by `sel`:

| `sel` | Reads | Mark |
|---|---|---|
| `$00` | `$4C` (signature) | V (hwregs.js) |
| `$01` | `$01` (interface version) | V |
| `$02` | `scratch` | V |
| `$03` | `scratch ^ $FF` | V |
| `$04` | `$40` (bit 6 `*` commands; F9 adds bits 0 and 4) | V (part bits) |
| `$05`-`$07` | `$00` | V |
| `$08`, `$09` | `$00` (1x; the JS machine at speed 1 clamps every setting to 1, `bus.setSetting`, V) | V |
| `$0A`-`$0F` | `$00` | V |
| `$10`-`$17` | `$FF` (memory slots "stock" with no memory part, `readRegister`, V) | V |
| `$30`-`$37` | the command hardware (2.3) | V |
| others | `$00` | V |

- **No contention on `$27`/`$2F` while `gw_on`** (JS claims them `undelayed`, so the bus adds no wait at all on them, V): `ts_machine` computes
  `nodelay = gw_on && !iorq_n && (a[7:0] == $27 || a[7:0] == $2F)`, and `ts_contend` gets a new input that masks `point2` when `nodelay`.
  **Known difference (D-F8-1, I):** `point1` (the T1 of an I/O cycle whose high byte is `$40-$7F`, after a non-memory row) cannot be told from a memory T1
  with T80s's pins, so it stays. It arises only for `IN r,(C)`, `OUT (C),r`, `INI`/`IND`/`INIR`/`INDR`/`OUTI`/`OUTD`/`OTIR`/`OTDR` to `$27`/`$2F` with B in
  `$40-$7F` (an `OUT (n),A` follows a memory row, so point 1 never fires for it). The command banks use no `(C)` port instruction (grep of
  `rom-ext/commands/*`, 0 matches, V). A unit plants this case and shows the difference is exactly the stop rows of that T1 (a known-difference entry in
  `fpga/sim/trace/known.mjs`, kind `contend`, scoped to that row); written in the FPGA note.

### 2.3 The command hardware, the store and the bank switch (F-75)
In `ts_gw`. Registers as `core/command-hw.js` version 3 (V):

| Reg | Read | Write |
|---|---|---|
| `$30` | `door` (0, or 1 statement, 2 return, 3 channel, 4 close, 5 tape, 6 words, 7 open, 8 function) | ignored |
| `$31` | `$00` | **leave**: `cmd_on <= 0`; if `inside`: `sel <= saved`; `inside <= 0` (`door` is kept) |
| `$32` | `cmd_on ? cmd : $FF` | `v == $FF`: `cmd_on <= 0`; else `cmd <= v`, `cmd_on <= 1` (any v, also one ≥ `banks`) |
| `$33` | `index` | `index <= v` |
| `$34` | `store[index]`, then `index <= index + 1` (8 bits, wraps) | `store[index] <= v`, then `index <= index + 1` |
| `$35` | `banks` | ignored |
| `$36` | `$03` (version) | ignored |
| `$37` | `$00` | ignored |

- **The store** (256 bytes): byte 0 is a register `s0[7:0]` (the doors read and change it at once: COMMANDS.md "a register of its own"); bytes 1-255 are
  one block RAM (`ts_gw_store`, 256 x 8 in a 2K x 8 block: the step's one block RAM, so the block-RAM count reaches 30, tonight's ceiling). Read data:
  `index == 0 ? s0 : bram_q`, the block RAM addressed by `index` continuously (its output is ready long before R3's phase 6). A `$34` read's index step
  happens at **`io_rd_take`** = `tick && ph == 6 && row_new && !iorq_n && !rd_n && m1_n && prev_io` (new in `ts_ports`, the read twin of `wr_strobe`), so the
  byte the CPU takes is the one before the step. **Clear** at machine reset and at the start-up door: `s0 <= 0`, `index <= 0`, `sel <= 0`, `scratch <= 0`,
  then a counter writes 0 to addresses 1-255 (255 machine clocks, 32 T-states). The bench asserts no `$2F` access with `sel` in `$33`/`$34` during a clear
  (stock's code after `$0D31` makes none; the assertion is the proof).
- **The bank switch:** `cmd[7:0]`, `cmd_on`; `ov_on = cmd_on && !im2_hide` (2.4) goes to `ts_mem`. `ov_open = cmd >= banks` (a bank not there reads `$FF`,
  JS `romViews[command] ?? bus.open`, V). In `ts_mem`, a memory access with `a[15:13] == 1` and `ov_on`: if `ov_open`, it reads `$FF` with no outside job
  (as the empty DOCK); else it is an outside read with the new output `ext_ov = 1` and `ext_addr = {4'b0100, a[12:0]}` (a code F7 never makes, V);
  **writes never leave `ts_mem`** (JS `map.write[1] = bus.sink`, V) and the write guard's three locks stay as F7 built them. The overlay wins over `$F4`, the
  DOCK and the EXROM in chunk 1 (JS `mapMemory` puts the command bank last, V). `ts_board_mem` registers `ext_ov` at `ext_rd` as it does `sel_ram`, and turns
  the read into a bank-2 read at byte `{cmd + 8, a[12:0]}` (21 bits) through F-46's CPU read path (the same request, slot and clock-16 byte as F7's bank-2
  ROM reads). `cmd + 8` cannot overflow when `cmd < banks ≤ 248` (F7 stores `banks` as written; `ov_open` covers `banks` up to 255: a `cmd` ≥ 248 with
  `banks` > 248 is `ov_open` too: write that guard `cmd >= banks || cmd >= 248`).
- Chunk 1 is uncontended in the stock map; JS marks the command bank `fast` (V): no contention change for the overlay.
- **What `ts_gw` tells the doors and gets from them:** `inside`, `door`, `saved`, `s0`, `cmd_on`; the doors' `enter(which, bank)` (sets `door`,
  `saved <= sel`, `inside <= 1`, `cmd <= bank`, `cmd_on <= 1`), `leave_err` (ERROR_READ with `inside`: `cmd_on <= 0`, `sel <= saved`, `inside <= 0`,
  `door <= 0`), `forget` (start-up), `stale` (`s0 == 1 || s0 == 3` -> `s0 <= 4`).

### 2.4 The doors (F-76)
In `ts_doors` (clk_mach), from `core/command-hw.js` and `core/doors.js` line by line (V). **Address comparators on instruction fetches, no tags** (I): the
return and channel doors (`$3D00`, `$3D03`, `$3D06`, all in chunk 1) switch slot 1 to bank 0 **for the same fetch**, so the decision must be known when the
fetch's outside read is requested at phase 0 (a tag arrives with the byte at phase 6, too late); SDRAM sets have no 9th bit; one tag bit cannot say which
door; and a comparator table serves block-RAM and SDRAM HOMEs alike (the JS rule: "which HOME image does not matter", V). The 9th bit stays a question for
F10's slow-door ranges (part 0 measures it, 2.6).
- **Events** (new signals from `ts_machine`, all at phase 0 or 6 of a non-stop row, the rows `ts_mem` already uses):
  `fetch_go` = `tick && ph == 0 && row_new && !mreq_n && !rd_n && !m1_n` (one per fetch, whatever is paged: the same row as `ext_rd`'s, without `outside`);
  `read_go` = the same with `m1_n` high (a data read); `read_take` = `tick && ph == 6 && row_new && !mreq_n && !rd_n && m1_n`, with `di_hdl` the byte the
  CPU takes; `intack` = the first row with `intack_n` low.
- **Same-fetch rule:** a door's effect on the map (`cmd`, `cmd_on`, the patch) must reach `ts_mem` for the fetch that triggers it. So the doors compute
  `enter_now` combinationally from `a`, the comparators and their registered state during the `fetch_go` row, `ts_mem` sees `ov_on_eff = enter_now ? 1 :
  ov_on` and `cmd_eff = enter_now ? bank : cmd` for that row, and the registers take the new values at that tick. (Timing: a 16-bit compare and a few gates
  ahead of `ext_rd` in clk_mach, 35.4 ns a clock: C. If Gowin's report says otherwise, stop: a design question, not a lower clock.)
- **HOME is there** (`homeIn`): `home0 = !f4[0]`; `home1 = !f4[1] && !cmd_on` (no cartridge in the HDL, no memory slot before F9). `homeIn(0b01)` = `home0`;
  `homeIn(0b11)` = `home0 && home1`. **EXROM is there** (`exromInChunk0`): `f4 == $01 && exrom` (`$FF` bit 7) **and** `!cmd_on`; **`exrom_ok`** = that and
  `!ex_sd` (**I**: the EXROM is Classic's from block RAM, whose bytes at the 7 checked places equal `EXROM_TAPE`/`EXROM_ARM`: the build checks them,
  `fpga/build/roms.mjs`, and fails if not). **Known difference (D-F8-2):** a set with its own EXROM never opens the tape, arming and save doors; JS checks the
  bytes at run time; LeapNext's and Leap V2's EXROMs fail that check in JS too (V, read this session), so only a custom EXROM equal to stock at those 28 bytes
  would differ. Written in the note.
- **The table** (every address as `core/command-hw.js` exports it; "act" = what happens at the `fetch_go` of that address; `H16` = `homeIn(0b11)`,
  `H0` = `homeIn(0b01)`; `R3` = `banks > 3`):

| Address | Name | Act |
|---|---|---|
| `$0D31` | start-up | `H0`: reset every F8 register (2.3's clear, `forget`, `cmd_on <= 0`) |
| `$1A73` | NOT_A_WORD | `H16`: `noted <= 1` |
| `$1A76` | WAS_A_WORD | `noted <= 0` |
| `$0008` | TRAP | `noted && H16`: enter 1, patch `JP $2000`, bank 0; else `fnNote && H16`: enter 8, patch at `$0008` `JP $2018`, bank 0; else `word && H16 && R3`: enter 6, patch at `$0008` `JP $2015`, bank 3 |
| `$2AAD` | FN_NOTE | `fnNote <= H16 && atSign` |
| `$2AB0` | FN_SKIP | `fnNote <= 0` |
| `$146C` | OPEN_NOTE | `openNote <= H16` |
| `$1472` | OPEN_SKIP | `openNote <= 0` |
| `$146E` | OPEN_DOOR | `openNote && H16 && R3`: enter 7, patch at `$146E` `JP $202D`, bank 3; `openNote <= 0` always |
| `$1A45` | STATEMENT_START | `word <= 0`; stale |
| `$25C8`, `$25D4` | CAT_WORD, ERASE_WORD | `word && H16 && R3`: enter 6, patch at that address `JP $2018` / `JP $201B`, bank 3 |
| `$3D00` | RETURN_DOOR | `H16`: enter 2, no patch, bank 0 |
| `$3D03`, `$3D06` | CHANNEL_OUT, CHANNEL_IN | `H16`: enter 3, no patch, bank 0 |
| `$13CD` | CLOSE_DOOR | `H16`: enter 4, patch `JP $2009`, bank 0 |
| `$0068`, `$00FC` | W_TAPE, R_TAPE | `R3 && (armed != 0 || s0 != 0) && exrom_ok`: `armed <= 0`, enter 5, patch at that address `JP $2009` / `JP $200C`, bank 3 |
| `$01AB` | SLVM | `exrom_ok`: `armed <= 0`, `count <= 0`, `taking <= 0` |
| `$0236` | NAME_COPY | `count < 2 && exrom_ok`: `taking <= 1` |
| `$0238` | NAME_DONE | `taking <= 0` |
| `$086B` | SAVE_MESSAGE | `armed` is c, m, w or n `&& R3 && exrom_ok`: enter 5, patch `JP $200F`, bank 3 |
| `$0898` | SAVE_PAUSE | `s0 == 1 && R3 && exrom_ok`: enter 5, patch `JP $2012`, bank 3 |
| `$0055` | ERROR_READ | stale; if `inside`: `leave_err`, `patch_on <= 0` |
| any | patch target | after the row above: if `patch_on && a == patch_target`: `patch_on <= 0` |

  **enter(which, at, target, bank)**: `door <= which`, `noted <= 0`, `fnNote <= 0`, `word <= 0` unless `which` is 8 or 2, `saved <= sel`, `inside <= 1`,
  `cmd <= bank`, `cmd_on <= 1`, and for doors 1, 4, 5, 6, 7, 8 `patch_on <= 1`, `patch_at <= at`, `patch_target <= target` (doors 2 and 3: `patch_on <= 0`).
  The three tests of TRAP are in that order (JS `if / else if`). The "patch target" row runs after the address's own act in the same fetch (JS line 212, V);
  no target address enters a door, so the order only matters for the table's clarity. **Note:** the HOME tests read `cmd_on` **before** the fetch's own
  `enter` (JS evaluates `homeIn` first, V).
- **The patch:** while `patch_on`, a memory read (fetch or data) with `a` in `patch_at .. patch_at + 2` gets `$C3`, `target[7:0]`, `target[15:8]` in place of
  `mem_byte` (a final mux in `ts_machine` before `di_hdl`; the outside read still runs, its byte is dropped). It covers whatever is paged there, also the bank
  just shown in chunk 1 (CAT/ERASE: JS puts the patch over the mapper's view, V). Writes are unaffected.
- **Data watches:** `word <= 1` at a `read_go` of `$1946`-`$1949` with `H0` (JS `watchReads(WORD_OFFSETS)` with `homeIn(0b01)`, V). **atSign:** at the
  `read_take` of the first data read after a fetch of `$001B` or `$007B` with `H0` (the `LD A,(HL)` there; JS peeks `(HL)` at that fetch, the same byte, V),
  `atSign <= (di_hdl == $40)`; a 1-bit "next read is the character" flag set at that fetch and cleared at the next `fetch_go`. **Name copy:** while `taking`,
  at the next `read_take`: `count == 0`: `first <= di_hdl`, `count <= 1`; `count == 1`: `count <= 2`, `armed <= (di_hdl == $3A) ? letter(first) : 0`; then
  `taking <= 0` (one read per fetch of `$0236`, JS `startTaking`, V). `letter`: `c C t T m M w W n N` -> 3-bit code for c, t, m, w, n; anything else 0.
- **IM 2 vector rule** (doors.js, V): `im2_hide <= 1` at `intack` when `cmd_on`; `im2_hide <= 0` at the next `fetch_go`. In IM 2 the only memory reads between
  the acknowledge and the next fetch are the two vector reads; in IM 0/1 there are none (the pushes are writes) (C, Z80 manual), so this equals JS's "the next
  two reads, in IM 2" without the HDL knowing the interrupt mode, which T80s does not output (V). While `im2_hide`, slot 1 reads see what is there without the
  bank (`ov_on` is low).
- **Reset:** machine reset clears everything in `ts_gw` and `ts_doors` (JS: the machine's reset resets every device, V).

### 2.5 The boot port and `ts_romctl` (F-77)
- `ts_romctl`'s parameter `FIT0` = `8'h40` in the F8 build (`ts_top`): the bitstream fits the `*` commands, so the boot menu's NEEDS `COMMANDS` is met
  (F7 2.2: "the bits of `$04` this bitstream fits"). `FIT1` stays `$00`. It is a per-build constant, not `gw_on`: the menu asks what the machine can do,
  before any set is chosen.
- New outputs `gw_on`, `banks[7:0]`, `ex_sd` to the gateway (registers already there).
- **M1 (F7 end review):** the 89 frame's name byte check `chok` is removed (the frame's sum already guards it): a bad character in an 89 is now stored as
  sent, and fpga-board-load test 3 gains an 89 with a byte outside `$20-$5F` that loads and is shown (the report's ROM line prints it as `?`). The F7 review
  noted that a refused 89 left the name partly shifted and a bad 8th byte uncounted; with no check there is no refusal, so both go away.
- **M4 (F7 end review):** the S1 long-press unit gains two cases: S1 held exactly `LONG` clocks asks for the menu; `LONG - 1` does not.

### 2.6 Door tags: the 9th bit is measured, not used (F-76)
Part 0 measures one thing for F10: whether Gowin keeps `ts_rom24k` (24K of ROM as 12 blocks of 2K x 8) at **12 blocks when each byte is 9 bits wide**
(UG285 says the block RAM has a 2K x 9 mode, C). How: a copy of `ts_rom24k` with a `[8:0]` data path and a 9-bit init file (bit 8 set at the door
addresses of the table above), synthesised alone (`gw_sh`, synthesis only, under the heavy lock, the engine core's method); pass = the resource report shows
12 BSRAM and no extra LUT RAM. The figure goes into the F8 row of `budget-by-module.md` as a note for F10; nothing in the F8 build uses it.

### 2.7 The report line and the parts list (F-78)
- **Report line** (kind `s`, after the ROM line): `GW n BANK hh DOOR d ENT hhhh` (`n` = `gw_on`; `hh` = `$32`'s read value; `d` = `door`; `ENT` = door entries,
  16 bits, wraps, counting every `enter`). With `gw_on` 0 the line reads `GW 0 BANK FF DOOR 0 ENT 0000`.
- **Parts list with a cell limit per module (skeleton first), by F-79:** section 8. The builder writes the skeleton first (part 1), runs a synthesis-only
  Gowin trial, and records each module's cells; the stop rules of section 8 apply at that trial and at every later Gowin run.

## 3. Spec facts used
| Fact | Mark |
|---|---|
| Register pair, register part, part bits, unowned registers 0, `$10-$17` `$FF` | V (`core/hwregs.js`, `docs/HARDWARE_CONTROL.md`) |
| `$27`/`$2F` undelayed in the JS bus; every other port low byte behaves as a ULA port | V (`hwregs.js` claim, `core/contention.js` "measured") |
| Command hardware registers, door numbers, enter/leave/forget, the store reset at start-up | V (`core/command-hw.js`) |
| The door table, the patch rule, the data watches, the EXROM byte tables | V (`core/command-hw.js` exports) |
| Start-up door at `$0D31` with HOME in chunk 0; IM 2 vector rule; `homeIn` | V (`core/doors.js`) |
| The command bank over slot 1 wins over everything; reads `$FF` past the last bank; writes dropped; `fast` | V (`core/mapper.js`) |
| Speed setting clamped to the machine's 1x | V (`core/bus.js` `setSetting`) |
| Bank 2 map: command bank n at page 8+n; F-46 read path; F7's write guard | V (F-62, F7 RTL) |
| IM 2 performs exactly two memory reads between the acknowledge and the next fetch; IM 0/1 none | C (Z80 manual) |
| T80s gives no interrupt-mode or cycle-type output | V (`fpga/vendor/t80/T80s.vhd`) |
| Gowin block RAM has a 2K x 9 mode | C (UG285, not re-read; part 0 measures) |
| A JS write at tick 8k equals an HDL write landing after T(k+1) phase 1 and before T(k+2) phase 0 | V (F-27) |

## 4. Exact formats
### 4.1 Signals added to `ts_machine` (all clk_mach; tied to 0 in the stock build and the F4 benches)
Inputs: `gw_on`, `ov_on`, `ov_open`, `pat_on`, `pat_at[15:0]`, `pat_tgt[15:0]`. Outputs: `fetch_go`, `read_go`, `read_take`, `intack`, `nodelay` (to
`ts_contend`), `ext_ov` (from `ts_mem`), `di_take[7:0]` (= `di_hdl`). The combinational same-fetch paths of 2.4 enter as `ov_on`/`cmd` from `ts_doors`
(already the effective values).

### 4.2 `ts_mem` overlay
`is_ov = (c == 3'd1) && ov_on`; when `is_ov`: `is_home`, `is_disp`, `is_ex`, `is_dock`, `is_ram` are all 0; `outside = is_ov && !ov_open`; `mem_byte = ov_open ?
$FF : ext_rdata`; `ext_wr` never; `ext_addr = {4'b0100, a[12:0]}`; output `ext_ov = is_ov && !ov_open` (combinational; the board registers it at `ext_rd`).

### 4.3 `ts_board_mem`
`sel_cmd` registered at `ext_rd` from `ext_ov`; the bank-2 byte address `{cmd_eff + 8'd8, a[12:0]}` registered at the same tick; `ext_rdata = sel_cmd ? b2 byte
: (old mux)`. The request is F7's bank-2 read request (same kind, same slot).

### 4.4 Report line
`GW 1 BANK 00 DOOR 1 ENT 002A` (fixed width, 28 characters, one more line in `u_x`'s template).

### 4.5 Speed arithmetic (written before measuring)
`*FILL n` in bank 0: the builder counts T-states for one `*FILL 40` statement on the JS F8 fit (`tests/fpga-f8-speed.mjs`, a JS unit) and writes the
500-statement figure in frames before the board check. The board must equal it exactly (same clock, same contention: a difference of even one frame is a
fault to find, not noise).

## 5. Files (ours, MIT, one module a file)
| File | What | Part |
|---|---|---|
| `fpga/rtl/board/ts_gw.v` | pair, register part, command registers, store (`ts_gw_store` inside), bank latch, `nodelay` | 1-2 |
| `fpga/rtl/board/ts_doors.v` | the door table, notes, patch registers, data watches, IM 2 rule, start-up | 1, 3 |
| `fpga/rtl/stock/ts_machine.v`, `ts_mem.v`, `ts_contend.v`, `ts_ports.v` | 4.1/4.2 only; tied off = F7 | 1 |
| `fpga/rtl/board/ts_board_mem.v`, `ts_romctl.v`, `ts_top` | 4.3, 2.5 (FIT0, outputs, M1) | 1, 2 |
| `fpga/rtl/board/ts_report.v` | the GW line | 5 |
| `fpga/sim/board/board_machine_top.v` | `bs_banks[7:0]` bench input in BOOT_SKIP form; the bank-2 backdoor loads `commands.bin` at page 8 | 1 |
| `fpga/sim/board/rom9_trial.v` | part 0's 9-bit trial copy (synthesis only, never in a build) | 0 |
| `fpga/build/roms.mjs` | the EXROM byte check for `exrom_ok` | 3 |
| `tests/fpga-f8-fit.mjs` | the F8 fit (2.1) | 1 |
| `tests/fpga-gw.mjs <part>` | the units of section 7 | 1-6 |
| `fpga/sim/trace/js-trace.mjs`, `scenarios.mjs`, `known.mjs` | the F8 fit accepted; scenarios of section 6; D-F8-1 | 1-4 |
| `tools/fpga-screen.mjs` | `--compare-js classic-f8 --keys "<keys>"`: the JS machine types the same keys and both are compared once idle | 6 |
| `demos/gateway.bas`, `demos/gateway.tap`, `demos/basic-tape.mjs` | the demo (section 10) | 6 |
| `fpga/figures/f8-gateway.md` | the FPGA note | 6 |

## 6. Parts, in order (commit and push each when its tests pass)
### Part 0. Brief-review fixes, decisions, the 9-bit trial
F-74 to F-78 are in `DECISIONS.md` (this brief's commit). Apply the brief review's findings. Run 2.6's trial; record it. **Test:** none beyond the trial's report.

### Part 1. Skeleton: every module's ports and registers, the hooks, the F8 fit, a Gowin trial
`ts_gw` with the pair and the register part complete (small), the command registers and the store complete; `ts_doors` with its registers, the comparator
table and `enter` wiring but no data watches yet; the stock hooks (4.1, 4.2) and the board hooks (4.3, 2.5); `tests/fpga-f8-fit.mjs`; the trace writer change.
**Gowin trial** (synthesis only, heavy lock): per-module cells and the register count into the F8 row (F-66). **Stop rule here (F-79):** the skeleton over
its total (550) or a module over its limit (section 8): stop with a stuck page; a fresh Opus decides.
**Tests:** `fpga-stock-*` once, unchanged (hooks tied off); `fpga-f8-fit` (composition, register map); `fpga-gw-regs`: a scenario `gw-regs` (new) on the
board bench in BOOT_SKIP form with `bs_banks = 5` and `commands.bin` in bank 2, trace-compared with the JS F8 fit: every register `$00-$3F` read after
`OUT ($27)`, the scratch and its inverse for 4 values, `$32` written 0-4, 5, `$FE`, `$FF` and slot 1 read at `$2000`, `$2FFF`, `$3FFF` each time, writes to
`$2000` in a bank (dropped, read back), `$33`/`$34` 300 steps (wrap), a `$2F` read with `sel = $34` while `$F4 = $02`. The same scenario with `bs_banks = 0`:
nothing answers, trace equal to the stock machine. With LeapNext's bank file if present (`roms/leapnext-banks.bin`; absent: that case NOT RUN): `$35`, `$32`
and slot-1 reads equal the JS F8 fit given those banks. **Planted, one per kind, each found at its row:** `$03` returns `scratch` (kind `din`, port read);
`$34` read steps before the byte (kind `din`); a bank-1 byte flipped in the bank-2 model (kind `din`, slot-1 read); `nodelay` disconnected (kind `stop`,
the first `$2F` access in the contended window); a slot-1 write that reaches bank 2 (the F7 write guard's planted run, kind `ram`/guard).

### Part 2. The store's clear, the `(C)`-form known difference, M1 and M4
The clear sequencer; `io_rd_take`; D-F8-1's planted case and its `known.mjs` entry; 2.5's M1 and M4. **Tests:** `fpga-gw-store`: write 256 bytes, NEW (a
fetch at `$0D31` through a `RST 0` path is not needed: the scenario jumps to `$0D31` with HOME in chunk 0), read all 256 back as 0 on both sides; the bench's
no-access-during-clear assertion; planted: the clear stops at 254 (kind `din` at the read of byte 255). `fpga-board-load` (test 3 with the bad 89 byte);
`fpga-rom-map` (S1 at `LONG` and `LONG - 1`).

### Part 3. The doors
`ts_doors` complete: the table, `enter`, the patch mux, the data watches, the name-copy arming, `exrom_ok` with the build's byte check, IM 2, start-up.
**Tests:** `fpga-gw-doors`: a scenario per door family, each trace-compared with the JS F8 fit, **with and without each condition** the HDL has: HOME in
chunk 0/1 against `$F4` bits 0 and 1 set (EXROM and DOCK); a command bank already shown (`H16` false); `exrom_ok` false by `$F4 = $03`, by `$FF` bit 7
clear, and by a bank shown; `R3` false (`bs_banks = 3`); armed by each of `c: t: m: w: n:` and both cases, not armed by `x:` and by a one-letter name; an
interrupt between two LDIR steps of the name copy; the `@` note with and without `@` at `(HL)`; CAT and ERASE words with and without a second argument;
OPEN with 0, 1 and 2 letters; IM 2 with `I = $3B` while a bank is shown (the vector from HOME) and while none is; an error inside a bank (ERROR_READ puts
back `sel`); `$31` leave with and without `inside`. Cartridge and memory-slot conditions are not in the HDL (no cartridge; slots are F9): written in the log as
"not in F8". Plus the typed checks on the board bench: boot to the copyright, then `*FILL 40` typed (the trace from boot, 300 frames after it is typed),
`PRINT @FRAMES` (or whichever `@` functions the F8 fit runs without a report: the builder lists them from `fpga-f8-speed`'s JS run), a word whose part is
absent (`*PUT 1`: `J Invalid I/O device` on both sides), `CAT` with no argument. **Planted, one per kind:** the `$3D00` door decided one row late (kind
`din` at that fetch); `homeIn` ignoring `cmd_on` (kind `din`); the patch's third byte wrong (kind `din`); `im2_hide` never set (kind `din` at the vector read);
the arming letter compare off by one case (kind `din` at the first difference); `atSign` taken from the fetch's own byte (kind `din`).
**Mid-step Opus review here** (section 11).

### Part 4. The HDL forms of `rom-compare` and `programs` for Classic+\*
(a) `rom-compare` and `programs` with `--fit tests/fpga-f8-fit.mjs` (JS only, the existing harness and expected outputs: proves F8's composition is the stock
machine to a BASIC user; it does not depend on the HDL). (b) **HDL:** the board bench with the banks fitted against the JS F8 fit: `androids` 150 frames from
its snapshot (as `fpga-board-programs`), `int-mix` 20 frames, and the boot of 300 frames from hand-over with `bs_banks = 5` (the start-up door clears the
store; nothing answers until a command runs), each equal row for row and picture for picture. **Planted:** one, a door address mistyped in the RTL table (the
set-equality unit of section 0 finds it; kind `unit`).

### Part 5. The report line, the Gowin build, the step-end units
The GW line (4.4); `node fpga/build/build.mjs ts` (heavy lock); the F8 row of `budget-by-module.md` (cells per module, registers, block RAM, slack per clock).
The step budget and per-module limits of section 8 are checked here. **Step-end units, once by name:** `fpga-board-boot`, `fpga-board-programs`,
`fpga-f8-classicx` (part 4 (b) as one unit). `rom-compare` and `programs` (stock) are untouched by F8 and are not rerun.

### Part 6. Board checks, demo, docs, the FPGA note
Section 9's checks; the demo; `fpga-screen.mjs`'s `--keys`; the note; `COMMANDS.md`'s "How it could be built in an FPGA" gets one F8 paragraph (a link to
the note; no figures, F-66); `HARDWARE_CONTROL.md` unchanged (the HDL follows it); `FPGA_OVERVIEW.md`, `HANDOFF_FPGA.md`. **End Opus review** (section 11).

## 7. Units for `tests/run.mjs` (run `git status tests/run.mjs` before editing it)
```
const GW_HDL = [...ROM_HDL, 'tests/fpga-f8-fit.mjs', 'core', 'roms/commands.bin'];
'fpga-f8-fit':      test(['tests/fpga-f8-fit.mjs', 'core', 'roms/commands.bin'], ['fit'], 'fpga-gw'),
'fpga-f8-speed':    test(['tests/fpga-f8-fit.mjs', 'core', 'roms/commands.bin'], ['speed'], 'fpga-gw'),
'fpga-gw-regs':     test(GW_HDL, ['regs'], 'fpga-gw'),
'fpga-gw-store':    test(GW_HDL, ['store'], 'fpga-gw'),
'fpga-gw-doors':    test(GW_HDL, ['doors'], 'fpga-gw'),
'rom-compare-f8':   workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/fpga-f8-fit.mjs'], ['--home', 'roms/ts2068-0.rom', '--ex', 'roms/ts2068-1.rom', '--fit', 'tests/fpga-f8-fit.mjs', '--log', 'out/rom-compare-f8.log'], 'rom-compare'), cache: true }),
'programs-f8':      workers({ ...test([...TYPED, MAKE_TAPE, 'tests/rom-compare', 'tests/programs', 'tests/fpga-f8-fit.mjs'], [...same ROMs and fit...], 'programs'), cache: true }),
'fpga-f8-classicx': stepEnd(test(GW_HDL, ['classicx'], 'fpga-gw')),
```
One file `tests/fpga-gw.mjs <part>`. Each exits 77 (NOT RUN) when Verilator or sjasmplus is missing. Under 30 s warm each (step-end units excepted); split
before shortening. Copy the exact `workers`/`test` forms from the existing `rom-compare`/`programs` entries (line 314-315 at this writing).

## 8. Budget: parts list, limits, resources and timing (F-79)
Cells are Gowin synthesis own cells from the per-module report (LUT + ALU + 6 x RAM16, as `ENGINE2_BRIEF.md` 3). Estimates are made per item (F-79), I.
Patch place and target are kept as 4-bit codes into a constant table (9 places, 9 targets), not as two 16-bit registers.

| Module | Adders (width) | Registers (flops) | RAMs | States | Estimate (I) | **Limit** |
|---|---|---|---|---|---|---|
| `ts_gw` (pair, register part, `$30-$37`, store glue, bank latch, `$2F` read mux of about 20 sources) | index + 1 (8), clear counter + 1 (8) | sel 8, scratch 8, cmd 8, cmd_on 1, index 8, s0 8, saved 8, inside 1, door 4, clr 8, clearing 1: **71** | **1 block RAM** (store, 256 x 8 used) | clear: 2 | 110 to 170 | **200, exactly 1 block RAM** |
| `ts_doors` (36 address compares on `a` with a shared high-byte predecode, the table's acts, patch window, data watches, IM 2) | ENT + 1 (16); patch window `a - place` (16) | noted, fnNote, openNote, word, atSign, char_next, taking, patch_on, im2_hide: 9; armed 3, count 2, first 8, pat_at 4, pat_tgt 4, ENT 16: **46** | none | none (flags) | 200 to 320 | **350** |
| hooks (`ts_mem` overlay, `ts_contend` mask, `ts_machine` events and the patch mux, `ts_ports` `io_rd_take`, `ts_board_mem` page) | cmd + 8 (8) | sel_cmd 1, page 8: **9** | none | none | 50 to 90 | **100** |
| `ts_romctl` (FIT0, three outputs, `chok` removed) | none new | none new | none | unchanged | -10 to +10 | **F7's own cells + 10** |
| `ts_report` (the GW line: 5 sources) | none new | none new | the template RAM stays one block | unchanged | 60 to 100 | **F7's own cells + 100** |
| **Skeleton total** (`ts_gw` whole, `ts_doors` with every register and compare driven and the acts stubbed, the hooks) | | about **126** flops | 1 block RAM | | 330 to 520 | **550** |
| **F8 total** (every module complete) | | about 126 | +1 block RAM (30 of 46) | | 420 to 690 | **760 (the module limits' sum); step line 1,100 (runbook)** |

**The rule (F-79):** the skeleton (part 1) is built alone first, nothing pruned (Gowin's register count within about 15% of the list's 126 flops plus F7's);
the skeleton over 550, or any module over its limit at any Gowin run, stops the step at that part boundary with a stuck page (`fpga/stuck/F8-<n>.md`); a
fresh Opus decides once (a cut, a saving, or a new limit with the reason). Noise is not an argument for passing a limit.

**Baseline:** the F7 row of the Steps table in `fpga/figures/budget-by-module.md` (the one budget table, F-66; 9,534 cells and 29 block RAMs when this was
written, V there). **Step budget: stop above +1,100 cells or +1 block RAM** over that row; the module limits above bind first. **Tonight's ceiling:** 11,700 cells,
30 block RAMs, 75% of slices: F8's +1 block RAM reaches 30; **nothing else in F8 may add a block** (a report template growing past one block is a stop).
If the store's block cannot be had, the fallback is LUT RAM (256 x 8 as 32 RAM16SDP4, about 130-170 cells, I): a fresh Opus chooses, not the builder.
Savings known if cells run short (each I): the P71 line (about 40), the GW line itself (about 90; the board checks then read registers by typed `IN`).
**Timing:** all new logic in clk_mach (28.224 MHz). The same-fetch path (2.4) is the one new long path; `clk_sd` must keep its F7 worst slack within 0.3 ns
(runbook stop: slack under 0.3 ns). Never a relaxed constraint or a lower clock.

## 9. Board checks (part 6; runbook section 6 rules; every session under the board lock; nothing written to flash or to a card)
| # | Do | Pass |
|---|---|---|
| 1 | Load `out/fpga/build/ts/impl/pnr/ts.fs`; `node tools/fpga-read.mjs --machine` | `CLOCK OK`; `ROM CLASSIC  BRAM   BANKS 00 S1`; `GW 0 BANK FF DOOR 0 ENT 0000`; after FRAMES passes 199, CRC DF0E1EB8 (Classic unchanged, F-58) |
| 2 | Classic: `node tools/fpga-keys.mjs O U T 3 9 , 0 : P R I N T I N 4 7 ENTER` (keyword keys as F5's check 4 types them) | `255` or the stock idle byte as the JS stock machine shows (nothing answers), `fpga-screen.mjs --compare-js stock --keys` equal |
| 3 | `node tools/fpga-load.mjs --banks roms/commands.bin --name CLASSICX` | `ROM CLASSICX SERIAL BANKS 05 S1`; `GW 1 BANK FF DOOR 0 ENT 0000`; CRC at frame 199 equals the JS F8 fit's frame 199 (`fpga-screen.mjs --js-crc` with the `classic-f8` choice) |
| 4 | `OUT 39,0: PRINT IN 47` typed | `76`; screen equal to the JS F8 fit after the same keys (`--compare-js classic-f8 --keys`) |
| 5 | **First read-back of bank 2:** `node tools/fpga-tape.mjs out/fpga/gw-readback.tap` (part 6 makes it with `basic-tape.mjs`: machine code that, for n = 0 to `$35`'s value - 1, writes n to `$32`, sums the 8,192 bytes of slot 1 into a 16-bit sum, prints n and the sum, and ends with `$32 = $FF`); then `fpga-screen.mjs` | the sums equal `commands.bin`'s page sums (the unit prints them; the same tape on the JS F8 fit prints the same screen); closes the F7 review's I1 (the board never read bank 2 back) |
| 6 | `*FILL 40` typed | the colours on the dump equal the JS F8 fit's after the same keys; `DOOR 1` and `ENT` grown in the GW line |
| 7 | `*PUT 1` typed | `J Invalid I/O device` as on the JS F8 fit (the DMA is absent) |
| 8 | The demo: `fpga-tape.mjs demos/gateway.tap` | it runs to its end screen; the screen equals the JS F8 fit's end screen (`--compare-js classic-f8`, the tape's own run) |
| 9 | Speed test: the demo's last page (500 `*FILL` statements, frames from FRAMES) | the frames printed equal 4.5's JS figure exactly |
| 10 | `node tools/fpga-keys.mjs --menu`, then `0` | Classic again: `GW 0 ...`, CRC DF0E1EB8 |
| 11 | Read once a minute for 5 minutes with CLASSICX loaded | LOST A0000 B0000, SLIP 0000, LATE 0000, the ROM and GW lines unchanged |
**Leave loaded** the F8 build with Classic running (check 10's state). LeapNext is not loaded on the board in F8 (its banks equal the JS map on the bench,
part 1; it cannot boot).

## 10. FPGA note, demo, speed test, three forms
- **FPGA note `fpga/figures/f8-gateway.md`:** what is in the FPGA (`ts_gw`, `ts_doors`, the store's block, the slot-1 overlay in the memory decoder, the
  same-fetch door path, the report line), outside parts (none: the banks are in the SDRAM's bank 2, loaded by F7), block RAM (+1) and SDRAM use (bank 2 reads
  through F-46's slot rule; no new job kind), cells and slack (a link to the F8 row of `budget-by-module.md`, F-66), the two known differences (D-F8-1 the
  `(C)`-form contention, D-F8-2 a custom EXROM), part 0's 9-bit figure as F10's input, what was not designed or measured (a cartridge; memory slots and system
  RAM, F9; the screen doors, SCLD 2), and **which LeapNext needs F8 meets: the register pair and `$32` (its bank map equals the JS machine's on the bench);
  it still cannot boot (SCLD 2, added memory).**
- **Demo `demos/gateway.tap`** (new, made by `demos/basic-tape.mjs`, runs itself, explains every page in words on the screen): page 1 "THE GATEWAY: TWO
  PORTS, 256 REGISTERS" and the signature read live (`OUT 39,0: IN 47` = 76 "L"), the version, the parts byte decoded into words ("* COMMANDS: FITTED",
  "MEMORY: NOT FITTED", ...); page 2 `*FILL` stepping through the 8 colours with a caption saying one statement does it; page 3 a word whose part is absent,
  caught with `ON ERR`, saying what is missing and why (`*PUT 1`: "NEEDS THE DMA: NOT FITTED HERE"); page 4 the speed test (500 `*FILL` in N frames beside a
  BASIC `POKE` loop doing one fill, both measured live). `demos/ask.tap` is not used: its words need SCLD 2 and sprites (`*MODE`, `*SPRITE`, V grep).
- **Speed test:** page 4 of the demo; its frames equal 4.5's figure on the board (check 9).
- **Three forms:** browser: built (the lab's "Classic + \* commands", `core/command-hw.js`, `doors.js`, `hwregs.js`; tested by `rom-compare`, `programs`
  and the word tests); Pi 400: runs the lab (card release 1, 2026-12-10); the gateway on the Pi 400's own machine is **not tried on a Pi 400** beyond the lab
  itself; FPGA: this step (F8).

## 11. Reviews (a fresh Opus each; nobody reruns passed tests)
**Brief review, before part 0:** this text against `core/command-hw.js`, `doors.js`, `hwregs.js`, `mapper.js` line by line; the F8 fit against `fitNewParts`.
**Mid-step, after part 3:** (1) the door table against `core/command-hw.js` row by row, the order of TRAP's tests, the patch-target row; (2) the same-fetch path
(the `$3D00` fetch reads bank 0) and its planted run; (3) `homeIn`, `exrom_ok` and the build's EXROM check; (4) the data watches' timing (`read_take`, one read
per fetch of `$0236`, the `@` byte); (5) the IM 2 rule's argument (no IM output) and its scenario; (6) the overlay through `ts_mem`/`ts_board_mem` against
F-46 and the write guard; (7) `nodelay` and D-F8-1; (8) part 1's Gowin trial against section 8; (9) the tied-off stock logs.
**End, after part 6:** parts 4-6 the same way; the step-end logs; the Gowin report (violations, slack, nothing relaxed, budget per module); the board results
against section 9 (check 5's sums are the first bank-2 read-back); the demo explains itself; the docs and marks.

## 12. Open risks, and who decides
- **The same-fetch path's timing** (2.4): the one new long combinational path. One fix (pre-decode `a[15:8]` a row early; the address is stable from T1),
  then a strike.
- **The F8 fit is not the lab's `stock-commands` machine** (2.1): programs on the F8 board see fewer parts than in the browser (no memory part, no DMA, no
  storage, no second AY, no keys) until F9 and F11. That is the runbook's order; each absent word gives `J` on both.
- **Block RAM at the ceiling** (30 of 30 tonight): F9 must add none (its brief says how).
- **D-F8-1** affects only user machine code using `(C)`-form I/O on the pair with B in `$40-$7F` inside the contended window: a stall of up to 6 T-states the
  simulator does not have. An exact fix needs a cycle-type signal T80s does not give (vendored, not changed): a later night's PLAN section 8 question.
- **Classic's CRC with banks loaded** may differ from DF0E1EB8 only if a door fires during boot; none does (the boot passes no door with `noted`), so check 3's CRC
  is expected to equal Classic's: if not, the trace of part 4 (b) shows where.

## 13. Out of scope (in one place)
`core/`; the memory part, system RAM, added memory, the DMA (F9); speed (F10); the second AY and keys (F11); SCLD 2, the screen doors, the video ROM; storage
and network parts; a cartridge; door tags in a build; LeapNext booting; publishing; `docs/FPGA_ARCHITECTURE.md`; `fpga/rtl/scld2/`.

## 14. Defaults chosen here that the owner may change (none blocks F8)
1. **The reference is the F8 fit, not the lab's full `stock-commands` machine** (2.1). Alternative: wait for F9 and F11 before any Classic+\* board check.
   Default: the F8 fit; the full machine is the reference from F11 on.
2. **`FIT0 = $40` is per build**, not per loaded set (2.5). Default as written.
3. **A custom EXROM never opens the tape doors** (D-F8-2). Alternative: `ts_romctl` checks the 28 bytes as an EXROM image loads (about 40-60 cells, I).
   Default: not built.
4. **The `(C)`-form contention difference** (D-F8-1) is accepted and documented. Alternative: a later night's opcode snoop on fetches (decode `ED 4x/5x/6x/7x`
   and `ED Ax/Bx` before the I/O cycle, about 30-50 cells, I) to mask point 1 too. Default: accepted.
