# FPGA design decisions

Each entry: what was decided, why, who decided, the date. Design decisions are Opus's (Fable's when escalated);
values decisions are the owner's (`PLAN.md` section 1).

| # | Decision | Why | Who, date |
|---|---|---|---|
| F-0 | GPL-3.0 code may be used in the FPGA build only (D15 in `docs/PROJECT_PLAN.md`) | reuse proven parts; the repo is public anyway | owner, 2026-12-17 |
| F-1 | Our HDL is Verilog; reused VHDL stays VHDL and is converted with GHDL for simulation | Verilator and the open tools read Verilog; JT49 is Verilog; Gowin mixes both | owner on Claude's advice, 2026-12-17 |
| F-2 | Measure first, expect to reuse: plain T80, a proven SDRAM controller, an HDMI encoder with sound, JT49. Ours: the arbiter, SCLD, SCLD 2, sprites, DMA, engine. Confirmed or changed at the F2 decision point | those reused parts are the board's, not the machine's; ours are what the lab is for | owner on Claude's advice, 2026-12-17; provisional |
| F-4 | Opus and Fable agents may be used for the plan's design, review and escalation roles; anything else above Sonnet is asked first | the owner is not an FPGA expert and wants design decisions made by the strongest models | owner, 2026-12-17 |
| F-5 | Keyboard on the board: wired matrix primary, PS/2 fallback, USB later | the matrix is the stock 2068 keyboard with no protocol or firmware; NextNano shows the 13 pins work on this board | owner, 2026-12-18 |
| F-6 | NextNano's HDMI encoder (non-commercial header, Alexey Spirkov) is not used: find another encoder (open licence, DVI plus sound if possible). The SDRAM controller is used under the repo's GPL-3 `LICENSE` (no header of its own). T80 source is audited before reuse | a non-commercial licence conflicts with D15's GPL-3 build; the SDRAM file is covered by its repo licence | owner, 2026-12-18 |
| F-3 | When building finds a better design for invented hardware, the simulator changes to match; stock behaviour never changes (`PLAN.md` section 8) | the board must not be tied to a worse design | owner, 2026-12-17 |
