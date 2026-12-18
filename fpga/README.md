# fpga/: the FPGA build

Everything for the FPGA form of the machine (first board: Tang Nano 20K, GW2AR-18) lives here: HDL, build scripts,
pin files and measured figures. The design is in `docs/FPGA_ARCHITECTURE.md`; the board in `docs/FPGA_BOARD_CHECK.md`.

## Licences (`docs/PROJECT_PLAN.md` D15, owner 2026-12-17)
- HDL we write is MIT, like the rest of the repo.
- GPL-3.0 parts are allowed here only. Each such file says so in its header, keeps its licence, and gets a row in
  `CREDITS.md`. The combined design is then GPL-3.0: a bitstream released goes out with its full source.
- No GPL-2.0-only code. Nothing outside `fpga/` may use code from here.

## Now
- The plan: `PLAN.md` (roles, the no-retest rules, the escalation ladder, steps F0-F5 and B1-B4). Decisions: `DECISIONS.md`.
- No HDL yet. `TOOLS.md`: Gowin EDA 1.9.11.03 installed and checked with a small design.
