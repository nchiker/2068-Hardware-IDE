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

## Release build
Not yet run for this text.
