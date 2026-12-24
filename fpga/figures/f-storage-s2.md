# Storage S2 to S4: how it is built, and what is measured

Ours (storage), 2026-12-24. Design: `fpga/STORAGE_BRIEF.md`. No card is written by anything here, and nothing has run on the board.

## In the FPGA
| Part | File | What it is |
|---|---|---|
| The hidden entry | `fpga/rtl/board/ts_visit.v` | a small state machine: at an instruction's first fetch the CPU is given `JP $0010` in place of the opcode, the hidden map comes in after the third byte, and `JP 0` at the end gets the replaced address |
| The registers | `fpga/rtl/board/ts_store.v` | `$C0-$CF`, the program's ports, 6 cause bits, handle state in distributed RAM, buffers in the command store's block RAM (grown to 2K x 8) |
| Hooks in the machine | `ts_machine.v`, `ts_mem.v`, `ts_irq.v`, `ts_speed.v` | doors, contention and the interrupt off during a visit; top speed; pages 252-255 and bank 3 mapped |
| SPI | `ts_spi.v` | 14 MHz and auto-read as two more control bits |
| T80 | `fpga/vendor/t80/patches/0004-t80s-inte-out.patch` | the interrupt enable is brought out |

**Outside the FPGA:** nothing new. The card is in the board's own SD slot. Memory: 0 new block RAMs; 32K of bank 2 for the program, 32K of bank 3 for its work area.

## Not designed or not built yet
- The port `$DF` window write (the window is fixed at page `$FF` until S9).
- Until S6 lowers the command banks' limit to 244, `$32` with banks 244-247 would show the program's pages.
- Loading from the card (S6): today only the serial load (`tools/fpga-load.mjs --storage`), which the release build does not take.
- Writing files (S5), DIR and INFO (rest of S4), ABORT of a running job.

## The driver (S3, S4)
A coroutine (`fpga/store/co.inc`): the code is written straight through and calls `YIELD` between steps; one visit does one step. Card layer: `card-steps.inc`. Volume and folder: `fat.inc`, over the boot
program's shared mount, chain and directory code. Files: `files.inc`.

**Measured on the JS bench** (instruction T-states, no memory waits): longest visit 13,644 T against the limit of 14,000; program size 3,146 bytes. Not measured: the same with the board's memory waits, and real cards.

## Release build (2026-12-24)
`node fpga/build/build.mjs ts --release`: **0 setup and 0 hold violations**; `clk_mach` 29.541 MHz against 28.223 needed (about 1.6 ns of slack); logic 12,870 (10,881 LUT, 1,191 ALU, 133 RAM16), registers 5,567, block RAM 39.
Section 9's cell limits per module: **not checked** (no per-module figure was made).

## S2 is not passed: the transparency unit fails
`tests/fpga-store-door.mjs` failed twice and was not run again (stop rule). The first run's failures were faults of the harness; the second run, after those were fixed, had 9 failed checks (log `out/fpga/store/door-fail2.log`):

| Scene | What differs first | Cause |
|---|---|---|
| `store-mix` at 2x, 4x, 8x | only the recorded EI bit, on the instruction after `EI` | not established; perhaps a visit right after `EI`, which the harness does not allow for |
| `int-mix` at 4x | the length of the trace | not established |
| `gw-ret` | an interrupt flag in one row | not established |
| `gw-home` | a keyboard `IN` gives another value | not established |
| visits at the door addresses (`gw-ret`, `gw-home`) | **a visit never ends** | not established; could be a fault in the hardware |
| `boot` at 4x with visits at fixed addresses | no visit at all (0, 3 wanted) | not established |

Equal in every row: `store-mix`, `int-mix` and `boot` at 1x (315, 214 and 18 visits).
Not run: the planted faults of this unit, and every other unit `run.mjs` counts as affected by the RTL changes.

## Step A of the redesign (2026-12-24, commit a8623ad): reading a file

| Build (Gowin) | logic cells | block RAM | clk_mach (needs 28.223) | setup / hold violations |
|---|---|---|---|---|
| debug (the one to load) | 17,294 | 42 | 30.687 MHz | 0 / 0 |
| release | 14,061 | 39 | 30.312 MHz | 0 / 0 |

Tests, run once: `fpga-store-bench`, `fpga-store-steps`, `fpga-store-files`, `fpga-store-door regs` (2 visits at 1x and 8x) and `fpga-store-load` (new: RTL, storage program and card model; 1,300 bytes equal at 1x and 8x, 31 visits, longest 22,968 ticks, no card write). **Not run:** the seven scenes of `STORAGE_REDESIGN.md` 3.1 (their three units), and no other unit that the changed files would pick. **Not on the board. Not tried on a Pi 400.**

**Board steps** (from the worktree; RAM load):
```
openFPGALoader -b tangnano20k out/board-session/storeA-debug.fs
node tools/fpga-load.mjs --banks roms/commands.bin --storage out/fpga/store/STORAGE.BIN                  # Classic + * commands, 1x; add --speed 8 for 8x
node tools/fpga-load.mjs --leapnext-build --storage out/fpga/store/STORAGE.BIN --speed 1                 # LeapNext; --speed 8 for 8x
```
Card: `node tools/fpga-card-files.mjs DIR` writes `FILES/HELLO.TAP` and `FILES/HELLO.BAS`. Classic: ENTER, then J, `"c:HELLO"`, ENTER: a green border, `HELLO FROM THE SD CARD`, `LOADED BY c:`, `0 OK, 30:1`. LeapNext: `load "c:HELLO"` ENTER (`LOADED`), ENTER (the listing), `run` ENTER (the two lines).
