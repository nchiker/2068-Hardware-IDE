# Cores measured alone (F1, 2026-12-18)

Each core is wrapped (ours, MIT, `src/w_*.v`) and built **once** for `GW2AR-LV18QN88C8/I7` (the Tang Nano 20K's chip) in two tools.
The wrapper puts all inputs on one shift register and registers and XOR-reduces the outputs to one pin, so the core keeps all its logic
and fits the 66 pins. **It adds registers and a few LUTs to every number below** (estimated from its construction, not measured separately:
T80 15 + 37 registers, JT49 x1 21 + 61, JT49 x2 42 + 122, SDRAM 57 + 47, HDMI 61 + 30, and about one LUT per three outputs). Scripts: `src/scripts/`.

- **Gowin:** `gw_sh`, Gowin EDA 1.9.11.03 Education, GowinSynthesis then Gowin place and route; Fmax is Gowin's setup STA (Slow 0.95 V 85 C C8/I7).
  "LUT" is Gowin's LUT count; ALU are carry cells (Gowin counts them apart). Logic cells = LUT + ALU.
- **Open:** Yosys 0.72+25 (`synth_gowin`; GHDL plugin for VHDL; yosys-slang for the SDRAM file) then nextpnr-himbaechel for `GW2AR-LV18QN88C8/I7`,
  family `GW2A-18C`, seed 1 (OSS CAD Suite 2026-12-17, `../tools.lock`). LUT4 is nextpnr's count; its MUX2_LUT5/6/7/8 (wide-LUT muxes) are shown apart. ALU as above.
- All marks here are **V** (measured here, once). The two tools disagree by up to 1.7x on LUTs; keep the range, do not pick one yet.
- DSP and BSRAM: none of these cores use any block RAM or multiplier, except where stated.

## T80 (Z80)
Source: https://github.com/mist-devel/T80 commit `1a7364c05f41f87d90633461d3734a8e99f7b43d` (2026-12-11, author gyurco). Files `T80_Pack, T80_Reg, T80_MCode, T80_ALU, T80, T80s`, top `T80s` (Mode 0 = Z80, T2Write 1, IOWait 1).
**Note:** these headers add a "T80(d) fixes by Sergey Potapov, 2026" block (SCF/CCF flags, MEMPTR, OTIR port address). Not audited by us; this is not the same file set as the 2018 Sorgelig "version 350" that the Next's T80N descends from.
Plain T80 here, as asked. The Next's own CPU is T80N (Z80N additions), measured inside NextNano (`nextnano.md`): 3,294 LUT + 141 ALU + 418 registers + 1 MULT9X9.

| Tool | LUT | ALU | Registers | BSRAM | DSP | Fmax | Constraint | Result |
|---|---|---|---|---|---|---|---|---|
| Gowin | 2,301 (+12 RAM16, +1 pROM block RAM) | 99 | 632 | 1 (pROM) | 0 | **48.5 MHz** | 100 MHz on `clk` | not met (407 setup endpoints) |
| Open | 3,598 (+MUX2: 829 LUT5, 200 LUT6, 84 LUT7, 29 LUT8) | 330 | 411 | 0 | 0 | **47.6 MHz** | 100 MHz | not met |

Both tools agree on Fmax (about 48 MHz). That clears 28.224 MHz (the 2068 at 8x) by 1.7x and shows why NextNano's whole-design 28 MHz slack is only 0.7 ns.
They disagree on LUTs (3,598 against 2,301) and registers (411 against 632): the open flow maps the microcode ROM and register file into LUTs and wide muxes, Gowin into a pROM block and RAM16.

## JT49 (YM2149/AY-3-8910)
Source: https://github.com/jotego/jt49 commit `947e2e1a5f2d7b21c3f29847f08b49f30dc5153a` (2026-11-09). Files `jt49.v, jt49_cen.v, jt49_div.v, jt49_eg.v, jt49_exp.v, jt49_noise.v`, top `jt49` (the non-multiplexed one, 10-bit sum plus A, B, C).
Defaults: `COMP 0, CLKDIV 3, MUTE_NULL_PERIOD 1`. Two copies are given different inputs so they are not merged.

| Case | Tool | LUT | ALU | Registers | BSRAM | DSP | Fmax | Result |
|---|---|---|---|---|---|---|---|---|
| 1 chip | Gowin | 346 | 73 | 402 | 0 | 0 | **173.6 MHz** | met at 100 MHz |
| 1 chip | Open | 562 (+MUX2: 74, 18, 7) | 158 | 404 | 0 | 0 | **124.4 MHz** | met at 100 MHz |
| 2 chips | Gowin | 689 | 146 | 803 | 0 | 0 | **151.3 MHz** | met at 100 MHz |
| 2 chips | Open | 1,093 (+MUX2: 129, 26, 9) | 316 | 807 | 0 | 0 | **114.4 MHz** | met at 100 MHz |

Minus the wrapper (82 registers for one chip, 164 for two), one chip is about 320 registers. For comparison, NextNano's YM2149 (MikeJ) is 415 LUT + 37 ALU + 270 registers per chip inside the Next (`nextnano.md`).

## NextNano SDRAM controller (`ram`, `source/sdram/ram_wrapper.sv`, V113)
Source: NextNano commit `85306d54bd7255ca8fcb4d5dc897bcd69258d070`. Two ports (CPU side on `clk_ram`, video side), a 4-way cache, one 32-bit SDRAM, toggle synchronisers between the clocks. Clocks used: `clk` 112.5 MHz, `clk_sdram` 112.5, `clk_ram` 28.125 MHz.

| Tool | LUT | ALU | Registers | BSRAM | DSP | Fmax | Constraint | Result |
|---|---|---|---|---|---|---|---|---|
| Gowin, **synthesis only** | 404 (+40 RAM16 as SSRAM) | 127 | 461 + 101 wrapper = 562 total | 0 | 0 | 157.8 MHz (`clk`), 261.2 MHz (`clk_ram`) | 100 MHz each (synthesis default; **not placed or routed**, an estimate) | not placed, see `../stuck/F1-1.md` |
| Open | 1,143 (+MUX2: 273, 61, 19) | 106 | 690 | 0 | 0 | **128.8 MHz** (`clk`), 305.2 MHz (`clk_ram`) | 112.5 MHz on all clocks | met |
| Inside NextNano (placed, `nextnano.md`) | 454 | 117 | 571 | 0 | 0 | design met 112.5 MHz at 137.2 MHz | 112.5 MHz | met |

The Gowin standalone run has 40 RAM16 where NextNano's placed design shows none inside `u_sdram`; the open flow's LUT count is 2.5 times Gowin's. Caution: standalone figures differ from in-design ones (tied-off inputs and I/O registers differ).
Not measured: Gowin place and route of the standalone controller (stuck), anything on a real SDRAM, the 4-way cache's hit rate.

## NextNano HDMI/DVI encoder (`video/hdmi/hdmi.vhd` with `encoder.vhd`, `hdmidelay.vhd`, `hdmidataencoder.v`)
Source: NextNano commit `85306d54...`, by Alexey Spirkov (2016), audio and info-frame packets from Charlie Cole's Neo Geo MVS design. Generics as NextNano uses (FREQ 28,125,000, CTS 28,125, FS 48,000, N 6,144). TMDS only; the hard serialisers (`hdmi_out_gowin.v`, 3 OSER10 plus ELVDS_OBUF) were not measured alone (NextNano shows them at 0 LUTs).

| Tool | LUT | ALU | Registers | BSRAM | DSP | Fmax | Constraint | Result |
|---|---|---|---|---|---|---|---|---|
| Gowin | 972 (+7 RAM16) | 104 | 603 | 0 | 0 | **93.1 MHz** | 100 MHz on the pixel clock | not met at 100 (18 endpoints), far above the 28.125 MHz it needs |
| Open | 1,524 (+MUX2: 138, 30, 9) | 262 | 962 | 0 | 0 | **89.4 MHz** | 100 MHz | not met at 100 |
| Inside NextNano (placed) | 822 | 86 | 518 | 0 | 0 (8 RAM16) | design met 28.125 MHz at 113 MHz | 28.125 MHz | met |

Of the 822 LUT in NextNano, 541 are the audio and info-frame packet encoder and 170 the three TMDS encoders. A video-only DVI encoder (no sound) is the 170 LUT + 60 ALU part, plus a few control LUTs.

## Licences (V: read from the source files themselves, not from READMEs)

| Part | Licence as written in the files | Files | Fit for `fpga/` (GPL-3.0 build) |
|---|---|---|---|
| T80 (mist-devel/T80 `1a7364c`) | BSD-style (Daniel Wallner, 2001-2002, "Redistribution and use in source and synthesized forms, with or without modification ... retain the above copyright notice ... redistributions in synthesized form must reproduce the notice in the documentation ... neither the name of the author"). Later additions (MikeJ 2005, Sorgelig 2018, the 2026 fixes) sit under the same header; **no separate LICENSE file** in the repo. | all six files carry the notice | yes; keep the header, reproduce the notice with a bitstream (CREDITS) |
| T80N (NextNano `cpu/t80n*.vhd`, `t80na_ce.vhd`) | the same BSD-style notice, plus "Copyright 2020 Fabio Belavenuto, Victor Trucco, Charlie Ingley, Garry Lancaster, ACX" for the Z80N changes | headers | yes, same terms; the Z80N additions' own terms are not stated beyond that header |
| JT49 (jotego/jt49 `947e2e1`) | GPL-3.0 "either version 3 of the License, or (at your option) any later version" (Jose Tejada Gomez); `LICENSE` is GPL-3 | 6 of 6 core files checked | yes (GPL-3.0 or later) |
| YM2149 (NextNano `audio/ym2149.vhd`) | BSD-style (MikeJ, 2005) | header | yes |
| SDRAM controller (NextNano `sdram/ram_wrapper.sv`) | **no licence header in the file** (only a version comment). The repo's `LICENSE` is GPL-3.0, so it is GPL-3.0 only by the repo, not by the file; author not named in the file | none | **ask the owner or the author before vendoring**; GPL-3.0 by the repo licence is the best reading |
| HDMI (NextNano `video/hdmi/hdmi.vhd, encoder.vhd, hdmidelay.vhd, hdmidataencoder.v`) | "(c) 2016 Alexey Spirkov. I am happy for anyone to use this for **non-commercial use**. If my ... files are used commercially or otherwise sold, please contact me for explicit permission" | headers | **not GPL-compatible as written** (a field-of-use restriction). Do not vendor into a GPL-3.0 build without Spirkov's permission or a different encoder. `hdmidataencoder.v` also credits Charlie Cole's 2015 Neo Geo MVS design (terms not stated) |
| NextNano as a whole | GPL-3.0 (`LICENSE`); `zxnext.vhd` header: GPL v3 or later; `ZXNext_tang.sv` header: GPL v2 or later | | a mix; the NextNano design itself is not to be copied wholesale without sorting its files |
| `mister/sdram.sv` (not used by NextNano's build) | GPL v2 or later (Alexey Melnikov, 2021) | header | v2-or-later is acceptable (the rule bars only GPL-2.0-only) |

### Proposed CREDITS.md rows (add only when a file is vendored; nothing is vendored in F1)
- T80 (`fpga/vendor/t80/`): "Daniel Wallner (T80, 2001-2002), MikeJ, Sorgelig and others; BSD-style notice kept in each file; mist-devel/T80 commit `1a7364c`; the combined bitstream reproduces the notice in its documentation."
- JT49 (`fpga/vendor/jt49/`): "Jose Tejada Gomez, JT49, GPL-3.0 or later; jotego/jt49 commit `947e2e1`."
- SDRAM controller, only if vendored: "RetroSilicon, NextNano `ram_wrapper.sv` V113, GPL-3.0 (repo licence; the file has no header); commit `85306d5`."
- HDMI: no row. Needs a licence answer or a different encoder first.

## Not measured
- The Next's T80N and a plain T80 were not compared on one flow beyond the figures above. T80 variants (T80a/T80pa) not built.
- Gowin place and route of the standalone SDRAM controller (stuck, `../stuck/F1-1.md`).
- The hard HDMI serialiser, any core's power, any core's behaviour: this was resource and timing only, no simulation.
- Wrapper overhead was not subtracted in the tables (only estimated above). One seed, one run per core and tool.
