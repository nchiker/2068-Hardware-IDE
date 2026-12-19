# JT49 (YM2149 / AY-3-8910 sound chip), vendored for F4 part 6

| | |
|---|---|
| Upstream | https://github.com/jotego/jt49 (Jose Tejada Gomez) |
| Commit (pinned) | `947e2e1a5f2d7b21c3f29847f08b49f30dc5153a` (2026-11-09) |
| Files | `jt49.v`, `jt49_cen.v`, `jt49_div.v`, `jt49_eg.v`, `jt49_exp.v`, `jt49_noise.v` (top `jt49`, the non-multiplexed one: ten-bit sum plus A, B, C). Not vendored: `jt49_bus.v` (the multiplexed bus wrapper), `filter/`, the lab, lut and cc folders |
| Licence | GPL-3.0, "either version 3 of the License, or (at your option) any later version" (each file's header; `LICENSE` here is upstream's). The combined FPGA design is GPL-3.0 (F-0, D15); a bitstream with it goes out with its full source (`CREDITS.md`). Confirmed by the owner, F-19, 2026-12-19 |
| Copied | the six files verbatim from `git show 947e2e1:hdl/<file>` in the clone made for F1 (`~/fpga-src/jt49`); checked byte for byte; SHA-256 in `SHA256SUMS`. No script from the clone was run. The six files in this folder are never edited; the one change is a patch (next row) |
| Our changes | one patch, `patches/0001-eg-16-levels.patch` (F-40): in `jt49_eg.v` the envelope output keeps the top 4 bits of the 5-bit counter, `{gain[4:1], gain[4]}` (and its complement), so the envelope has the AY-3-8912's 16 levels instead of the YM2149's 32 (`fpga/stuck/F4-1.md`). The patch also adds a dated notice of modification to the file's header (GPL-3.0 section 5(a)). `fpga/sim/jt49.mjs` applies it to a copy in `out/fpga/jt49/` (dry run first; a failure is an error), and every build (benches, Gowin, Yosys) reads that copy, as T80's patches are applied. Our own `fpga/rtl/stock/ts_ay.v` (MIT) drives it: the register select latch, the AY-3-8912 masks and the joystick port are ours |
| Used by | `fpga/rtl/stock/ts_ay.v` (parameters CLKDIV 3, MUTE_NULL_PERIOD 0, COMP 0; the clock enable is every 16 machine ticks, `sel` high: see `fpga/figures/stock.md`), the machine bench and the `ay_bench` |
