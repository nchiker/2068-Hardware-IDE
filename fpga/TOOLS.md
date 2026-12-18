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
- NextNano was tested on 1.9.12.03; whether it builds on 1.9.11.03 is not known yet.

## Not installed
- The open tools (OSS CAD Suite: Yosys, nextpnr with Apicula, iverilog, Verilator).
- Gowin's programmer was unpacked but not tried; loading a board needs USB permissions not yet set up.
