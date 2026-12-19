# fpga/: the FPGA build

Everything for the FPGA form of the machine (first board: Tang Nano 20K, GW2AR-18) lives here: HDL, build scripts,
pin files and measured figures. The design is in `docs/FPGA_ARCHITECTURE.md`; the board in `docs/FPGA_BOARD_CHECK.md`.

## Licences (`docs/PROJECT_PLAN.md` D15, owner 2026-12-17)
- HDL we write is MIT, like the rest of the repo.
- GPL-3.0 parts are allowed here only. Each such file says so in its header, keeps its licence, and gets a row in
  `CREDITS.md`. The combined design is then GPL-3.0: a bitstream released goes out with its full source.
- No GPL-2.0-only code. Nothing outside `fpga/` may use code from here.
- GPL-3.0 files in the repo so far: JT49 (the sound chip, `vendor/jt49/`, from F4 part 6; `vendor/jt49/SOURCE.md`). Any bitstream that includes it is GPL-3.0 and goes out with its full source.

## Now
- The plan: `PLAN.md` (roles, the no-retest rules, the escalation ladder, steps F0-F5 and B1-B4). Decisions: `DECISIONS.md`.
- `TOOLS.md`: Gowin EDA 1.9.11.03 and the open tools (Yosys, nextpnr, Verilator) installed and checked. `QUESTIONS.md`: design questions raised by builders (Q1-Q7 decided, Q8-Q12 open).
- **F1b is built (2026-12-18); nothing has run on a board.** `rtl/` (ours, MIT): raster, TMDS encoder, text box (`ts_*`, `tp_core`), SDRAM engine, tester and report (`sd_*`); `boards/tangnano20k/`: tops, pin files, `dvi_out`; `modes.mjs` and `gen.mjs`: the one table of five video modes and the Verilog made from it; `sim/`: Verilator benches and our SDRAM model; `build/build.mjs`: one Gowin and one open-flow build of a design (`tp N`, `tp 2 --elvds`, `sd`); `figures/`: measured figures with the commit they come from. Tests: `tests/fpga-tp.mjs`, `tests/fpga-sdram.mjs` (exit 77 when Verilator is missing).
