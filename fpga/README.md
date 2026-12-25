# fpga/: the FPGA build

Everything for the FPGA form of the machine (first board: Tang Nano 20K, GW2AR-18) lives here: HDL, build scripts,
pin files and measured figures. The design is in `docs/FPGA_ARCHITECTURE.md`; the board in `docs/FPGA_BOARD_CHECK.md`.

## Licences (`docs/PROJECT_PLAN.md` D15, owner 2026-12-17)
- HDL we write is MIT, like the rest of the repo.
- GPL-3.0 parts are allowed here only. Each such file says so in its header, keeps its licence, and gets a row in
  `CREDITS.md`. The combined design is then GPL-3.0: a bitstream released goes out with its full source.
- No GPL-2.0-only code. Nothing outside `fpga/` may use code from here.
- **The stock ROMs (F5, F-45).** The board bitstream (`out/fpga/build/ts/impl/pnr/ts.fs`) holds the TS2068's ROMs (HOME 16 KiB, EXROM 8 KiB: `roms/ts2068-0.rom`, `ts2068-1.rom`, hex made by `fpga/build/roms.mjs`) in block RAM. The ROM images and every bitstream that holds them stay in `out/` (never committed, never published); published, a bitstream would need the ROM question answered first (owner). The ROM files' SHA-256 are in `fpga/figures/tangnano20k.md`.
- GPL-3.0 files in the repo so far: JT49 (the sound chip, `vendor/jt49/`, from F4 part 6; `vendor/jt49/SOURCE.md`). Any bitstream that includes it is GPL-3.0 and goes out with its full source.

## Now
- **Current state:** `docs/FPGA_OVERVIEW.md`, "Where it stands"; what is left: `REMAINING_PLAN.md`; storage design: `STORAGE_REDESIGN.md`. The default build takes the stock ROM from the SD card (`ROMS/CLASSIC`; `--rom bram` keeps it in block RAM). The entries below are older history.
- **F7, ROM sets (2026-12-20):** the machine has a boot ROM (6,144 bytes, 3 block RAMs) that reads `ROMS/<set>/HOME.ROM`, `EXROM.ROM`, `BANKS.BIN` from a FAT32 (or FAT16) card and loads them into bank 2 of the SDRAM, or the images arrive over the serial pin with `node tools/fpga-load.mjs --home F --exrom F --banks F --name S` (frames 87, 88, 89; the machine is held in reset and the monitor may say "no signal" for the seconds of the load; the picture returns at the start frame). A card is laid out with `node tools/fpga-card.mjs DIR` (the whole `ROMS` folder goes to the card's root). The menu comes at power-up when the card has sets (a 3 s countdown to the default) and with S1 held for 2 s or `node tools/fpga-keys.mjs --menu`. The report has the ROM, IMG and P71 lines. Note and figures: `figures/f7-rom-sets.md`, the F7 row of `figures/budget-by-module.md`. Built and simulated; on the board over serial only (no card inserted yet).
- The plan: `PLAN.md` (roles, the no-retest rules, the escalation ladder, steps F0-F5 and B1-B4). Decisions: `DECISIONS.md`.
- `PINS.md`: every pin of the board, what our build, NextNano and the friend's carrier board use it for, and which are free. `CARRIER_V2_PINS.md`: proposal for a matrix keyboard and two joysticks on a carrier.
- `TOOLS.md`: Gowin EDA 1.9.11.03 and the open tools (Yosys, nextpnr, Verilator) installed and checked. `QUESTIONS.md`: design questions raised by builders (Q1-Q7 decided, Q8-Q12 open).
- **F1b (2026-12-18):** `rtl/` (ours, MIT): raster, TMDS encoder, text box (`ts_*`, `tp_core`), SDRAM engine, tester and report (`sd_*`); `boards/tangnano20k/`: tops, pin files, `dvi_out`; `modes.mjs` and `gen.mjs`: the one table of five video modes and the Verilog made from it; `sim/`: Verilator benches and our SDRAM model; `build/build.mjs`: one Gowin and one open-flow build of a design (`tp N`, `tp 2 --elvds`, `sd`); `figures/`: measured figures with the commit they come from. Tests: `tests/fpga-tp.mjs`, `tests/fpga-sdram.mjs` (exit 77 when Verilator is missing).
