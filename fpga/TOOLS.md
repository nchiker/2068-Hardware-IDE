# FPGA tools on the owner's PC

See `README.md` in this folder for what `fpga/` holds and its licences.

## Gowin EDA 1.9.11.03 Education (installed 2026-12-17)
- Free, no licence file, non-commercial (`FPGA_BOARD_CHECK.md` tools row). Downloaded by the owner from Gowin's site.
- Unpacked to `~/Applications/Gowin_V1.9.11.03/` (`IDE/` and `Programmer/`). Not in the repo.
- Run it through the wrappers `~/.local/bin/gw_sh` (Tcl, for scripted builds) and `~/.local/bin/gw_ide` (the GUI).
  They put the bundled libraries first (`LD_LIBRARY_PATH=IDE/lib`) and use Qt's `minimal` platform when there is no display.
- Two fixes were needed on this Linux (Pop!_OS, newer Qt and freetype than Gowin ships):
  - the bundled `IDE/lib/libfreetype.so.6` is moved to `IDE/lib/disabled/` (the system fontconfig needs a newer one);
  - without `LD_LIBRARY_PATH`, Qt's plugins load the system's Qt and abort ("Cannot mix incompatible Qt library").
- Checked: a 24-bit counter on six LEDs for `GW2AR-LV18QN88C8/I7` (device version C, the Tang Nano 20K's chip),
  pins 4 (27 MHz clock) and 15-20 (LEDs), `LVCMOS33`, went through synthesis, place and route and bitstream with
  `gw_sh` and no display: 31 logic cells (7 LUT, 24 ALU), 30 registers. The bitstream was not loaded into a board (none yet).
  The GUI was not opened.
- NextNano was tested on 1.9.12.03; **it builds on 1.9.11.03 too** (F1, 2026-12-18): synthesis, place and route and bitstream ran to the end with no version error (about 7 minutes, `fpga/figures/nextnano.md`).

## OSS CAD Suite 2026-12-17 (installed 2026-12-17, step F0)
- Downloaded from the YosysHQ/oss-cad-suite-build release 2026-12-17 (`oss-cad-suite-linux-x64-20261217.tgz`, 705,633,240 bytes,
  sha256 `a48b60a2...9d0c`) and unpacked to `~/Applications/oss-cad-suite/`. No root. Its `environment` file is not sourced in
  `.bashrc`; put `~/Applications/oss-cad-suite/bin` first on PATH in a script. Versions are in `tools.lock`.
- Place and route is `nextpnr-himbaechel --device GW2AR-LV18QN88C8/I7 --vopt family=GW2A-18C` (there is no `nextpnr-gowin`), then `gowin_pack -d GW2A-18C`.
- Checked with the same 24-bit counter: Yosys `synth_gowin` 24 DFF, 24 ALU, 7 LUT1 (Gowin's tool: 24 + 7 logic cells, 30 registers);
  nextpnr 33 LUT4, 26 ALU, 24 DFF, met 27 MHz; `gowin_pack` wrote a 4.6 MB bitstream (not loaded: no board). A Verilator bench of the same counter
  built (15 s) and gave the expected value. `gw_sh` was not rerun after the install (it printed only a Qt wayland notice).
- Present: Verilator, iverilog, Yosys with the GHDL and slang plugins, GHDL, `gowin_pack`, `openFPGALoader` (lists `tangnano20k`).
- Gowin's programmer was unpacked but not tried; loading a board needs USB permissions not yet set up.
