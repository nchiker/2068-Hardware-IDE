# F8: the gateway in the FPGA (how it could be built, and how it was)

Ours, MIT. Marks: **V** measured here, **C** emulator consensus or the Z80's cycle table, **I** inferred, **U** unknown. Cell, register and
block-RAM figures are only in the F8 row of `budget-by-module.md` (F-66); this note does not repeat them.

## What the gateway is
Two ports, `$27` (select a register) and `$2F` (read or write the selected register), 256 registers. Registers `$00-$0F` answer for the gateway
itself (signature `$4C`, version 1, a scratch byte and its inverse, the parts byte at `$04` = `$40`: only the command part is fitted). Registers
`$30-$37` are the command hardware: `$31` leave, `$32` the bank shown, `$33` and `$34` an index into the 256-byte store and its data, `$35` the number of banks
loaded, `$36` the version (3). The store is 256 bytes (byte 0 in a register, bytes 1-255 in one block RAM); a start-up door clears it.

The command ROM is "Classic + `*` commands" (`roms/commands.bin`, 5 banks of 8 KB): bank *n* is shown over slot 1 (`$2000-$3FFF`) from the SDRAM's bank 2
(page 8 + n), read through F-46's slot rule, loaded by F7 over the serial route. No new SDRAM job kind. Nothing of F8 answers unless
the ROM set was loaded with banks (`gw_on` = F7's RUN and banks != 0); with Classic alone the machine is F7's, and its CRC at frame 199 is still `DF0E1EB8`.

## What is in the FPGA
- `ts_gw` (the register pair, the command registers, the bank switch, the leave/return logic) and `ts_gw_store` (the 256-byte block RAM).
- `ts_doors`: the door table. A door is an address comparator on an M1 fetch: when the Z80 fetches the ROM's own address of a word (a statement, the
  `$3D00` return, a channel, a close, the tape names, a `CAT` or `ERASE` word, an `OPEN` note, an `FN` note, and a few more; `core/command-hw.js` is the list), the door
  patches the three bytes the Z80 reads there (a `JP` into the command bank) and switches the bank in. Data watches (`$1946-$1949`, the `@` byte at `$001B`/`$007B`),
  the name-copy arming for `c t m w n`, the IM 2 vector hide and the start-up door `$0D31` are the same kind of comparator.
- **The same-fetch rule:** the decision is combinational from the address in the fetch (the row's `fetch_go`), so the bank and the patched bytes are in place for
  the very read the Z80 is doing. This is the one new long path; its slack is in the budget row.
- **The I/O-T1 snoop** in `ts_machine`: the gateway ports need the Z80's I/O cycle to be seen one T-state early (`nodelay`). A small decoder watches the opcode bytes
  fetched (flags `ed`, `cb`, and `xy` for a `DD`/`FD` prefix, with a 2-bit count) and knows which fetches are I/O instructions (`D3`/`DB`, the `ED 4x` forms, the INI/OUTI family).
  The prefix rule (review item I1): the byte after `DD CB d` is the *operation* byte (T80 reads it without an M1), so a `CB` after a `DD`/`FD` is not a prefix; the flop `xy` says so.
  Counts are from T80's source and the Z80 cycle table (C); `fpga-gw-io` (scenario `gw-io`) checks every class against the JS machine, with two planted faults found.
- The slot-1 overlay in the memory decoder (`ts_mem`, `ts_board_mem`, `ts_sdram_port`): when a command bank is shown, reads of `$2000-$3FFF` come from SDRAM bank 2 instead of the ROM; writes there are guarded.
- `ts_gateway` ties these together; `ts_top` merges the pair into the outside-port interface it shares with `ts_romctl`. The report gets one line:
  `GW 1 BANK 00 DOOR 1 ENT 002A` (gateway on, the command bank shown or `FF`, the last door opened, the doors opened, modulo 65,536), so the board shows that a door fired.
- The build checks that the EXROM in block RAM is stock's at the places the doors rely on (`fpga/build/roms.mjs`, `exromProblems`: the 28 bytes the JS machine checks at run time);
  a different EXROM is refused. `exrom_ok` is then a simple condition: `$F4 == 1`, EXROM selected, no command bank shown, no EXROM from the card.

## Outside parts, memory, timing
- Outside parts: none. The banks are in the SDRAM (F7 put them there); the board's SD card is not used by F8.
- Block RAM and cells: see the F8 row of `budget-by-module.md`. SDRAM: command-bank reads go through the existing slot rule; no extra job.
- Timing: the Gowin report's worst slack per clock is in the same row; the same-fetch path's slack is named there.

## The known differences (all decided, none hidden)
- **D-F8-2:** a set that has its own EXROM never opens the tape doors (the doors need Classic's EXROM bytes). Classic + commands is the only set that uses them in F8.
- The first draft's D-F8-1 is gone: the I/O-T1 snoop replaces it (the snoop looks at what the Z80 fetched; nothing is guessed from the address).
- A name byte below `$20` in a typed name is printed raw by the ROM; the door does not change it.
- The HDL runs with the stock T80 core: its MEMPTR (WZ) after a `RET` differs from the JS Z80's (F3's K1, documented in `t80-differences.md`); no program sees it. A trace compare ends there
  at a `BIT n,(HL)` with a known stop, which is why the cold-boot-and-type check (`fpga-f8-classicx`) is equal only up to the first such key press (rows only: that run's pictures are not compared once it stops; the boot's picture is checked on the board by the CRC) and the typed doors are compared by the warm starts instead.

## On the board (part 6, 2026-12-20; the brief's checks 1-11; results in `docs/STATUS.md`)
The F8 build (stamp `A37FED4F`, RAM only) on the Tang Nano 20K: Classic unchanged (CRC DF0E1EB8, `GW 0`); Classic + `*` loaded over serial (`ROM CLASSICX SERIAL BANKS 05`, `GW 1`);
`OUT 39,0: PRINT IN 47` gives 76, `*FILL 40`, `*PUT 1` and the demo's screens equal the JS F8 fit's after the same keys or tape (`fpga-screen.mjs --compare-js classic-f8`);
the demo's 500 `*FILL 40` take 561 frames, the JS F8 fit's figure; Leap V2 as in F7. **What the board proves about bank 2 (V):** check 5 reads every command bank back
through `$32` and prints a 16-bit additive sum per bank; the sums equal the file's (42606, 62287, 42413, 20311, 58554, and 57344 = 8,192 x `$FF` past the last bank) and the
JS F8 fit's screen. A sum does not catch two swapped bytes; byte for byte is proven in the benches (`fpga-gw-regs`, the doors units). The end review loaded LeapNext's three files
on this build too (LEN and SUM equal at the writer, not started; it cannot boot) and checks 4 and 6 again (76 equal to the JS F8 fit; `DOOR 1 ENT 0003`).
No GW line field is compared with the JS machine (it has no door counter); `ENT` is shown to prove a door fired.

## Part 0's 9-bit figure (input to F10, nothing in F8 uses it)
A trial of 24 KB of ROM with a 9th bit per byte (for door tags) costs 14 BSRAM + 9 LUT against 12 BSRAM + 8 LUT at 8 bits (V, synthesis only, one run).

## What LeapNext needs from F8 (and what it still lacks)
The register pair and `$32` are enough for LeapNext's bank map (equal to the JS map on the bench, part 1). It still cannot boot: it needs SCLD 2 and added memory.

## Not designed and not measured
A cartridge; memory slots and system RAM (F9); the screen doors and SCLD 2; the DMA, the second AY, the keys part (F9, F11); door tags in a build; a Pi 400 run of the gateway
(the lab runs on a Pi 400 since card release 1, 2026-12-10, but the gateway on a Pi's own machine is not tried on a Pi 400).

## Forms
Browser: built (`core/command-hw.js`, `doors.js`, `hwregs.js`; tested by `rom-compare` and `programs` with Classic + `*`). Pi 400: the lab runs there, the gateway is not tried on a Pi 400.
FPGA: this step. Tests: `fpga-gw-regs`, `-store`, `-io`, `-doors-*` (every door row, planted faults found), `fpga-f8-classicx` and the board checks of `docs/HANDOFF_FPGA.md`.

## The demo and the speed test
`demos/gateway.tap` runs itself and explains each page on the screen: the signature, the parts byte in words, `*FILL` through the 8 colours, a word whose part is absent caught with `ON ERR`, and a
speed page (`PAUSE 1`, then 500 `*FILL 40`, frames counted). The JS F8 fit prints the figure the board must print exactly (`fpga-f8-speed`).
