# Cores measured alone (F1, 2026-12-18)

Each core is wrapped (ours, MIT, `src/w_*.v`) and built **once** for `GW2AR-LV18QN88C8/I7` (the Tang Nano 20K's chip) in two tools.
The wrapper puts all inputs on one shift register and registers and XOR-reduces the outputs to one pin, so the core keeps all its logic
and fits the 66 pins. **It adds registers and a few LUTs to every number below, and the figures do NOT subtract it** (estimated from its construction, not measured separately:
T80 15 + 37 registers, JT49 x1 21 + 61, JT49 x2 42 + 122, SDRAM 57 + 47, HDMI 61 + 30, and about one LUT per three outputs). T80's wrapper cost counts 5 constant output bits (`o[36:32]`)
that synthesis removes, so its real wrapper cost is a little lower. Scripts, constraints (`.cst`), timing files (`.sdc`) and wrappers are all in `src/` and `src/scripts/`; the Gowin scripts load only those.
HDMI was built with the generics FREQ 28125000, FS 48000, CTS 28125, N 6144 (the committed `w_hdmi.v` now carries the `#(...)` override the run used; the open flow passes them as `-g` flags); the earlier committed copy lacked it, no figure changed.

- **Gowin:** `gw_sh`, Gowin EDA 1.9.11.03 Education, GowinSynthesis then Gowin place and route; Fmax is Gowin's setup STA (Slow 0.95 V 85 C C8/I7).
  "LUT" is Gowin's LUT count; ALU are carry cells (Gowin counts them apart). **Logic cells = LUT + ALU + 6 x RAM16**: Gowin counts each RAM16 (shadow RAM, 16 x 4 bits) as 6 logic cells
(NextNano: 14,363 = 11,643 + 1,454 + 6 x 211; the SDRAM run below: 795 = 411 + 144 + 6 x 40). Slices (CLS) are the binding limit, not logic cells.
- **Open:** Yosys 0.72+25 (`synth_gowin`; GHDL plugin for VHDL; yosys-slang for the SDRAM file) then nextpnr-himbaechel for `GW2AR-LV18QN88C8/I7`,
  family `GW2A-18C`, seed 1 (OSS CAD Suite 2026-12-17, `../tools.lock`). LUT4 is nextpnr's count; its MUX2_LUT5/6/7/8 (wide-LUT muxes) are shown apart. ALU as above.
- All marks here are **V** (measured here, once). The two tools disagree by up to 1.7x on LUTs, mostly counting: the open tools count LUT1s (529 in T80) and filler LUTs, and Gowin moves T80's microcode into a block RAM ROM (pROM) and its register file into 12 RAM16 (T80 = 2,472 logic cells plus 1 block RAM), where the open flow uses LUTs and wide muxes. Gowin's 632 registers for T80 against the open flow's 411 are **traced (F2, 2026-12-18; cause I, not isolated)** to Gowin's inference of the microcode as a block RAM ROM, whose synchronous read makes GowinSynthesis retime about 350 other signals into extra pipeline copies (see "Register gap" under T80). **Budget with Gowin's figures** (Gowin builds the board) and count the block RAM.
- DSP and BSRAM: none of these cores use any block RAM or multiplier, except where stated.

## T80 (Z80)
Source: https://github.com/mist-devel/T80 commit `1a7364c05f41f87d90633461d3734a8e99f7b43d` (2026-12-11, author gyurco). Files `T80_Pack, T80_Reg, T80_MCode, T80_ALU, T80, T80s`, top `T80s` (Mode 0 = Z80, T2Write 1, IOWait 1).
**Note:** these headers add a "T80(d) fixes by Sergey Potapov, 2026" block (SCF/CCF flags, MEMPTR, OTIR port address). It was audited: see "T80 audit" under Licences below.
Plain T80 here, as asked. The Next's own CPU is T80N (Z80N additions, different files `t80n*.vhd`, no Potapov block), measured inside NextNano (`nextnano.md`): 3,294 LUT + 141 ALU + 418 registers + 1 MULT9X9.

| Tool | LUT | ALU | Registers | BSRAM | DSP | Fmax | Constraint | Result |
|---|---|---|---|---|---|---|---|---|
| Gowin | 2,301 (+12 RAM16, +1 pROM block RAM) | 99 | 632 | 1 (pROM) | 0 | **48.5 MHz** | 100 MHz on `clk` | not met (407 setup endpoints) |

Gowin logic cells = 2,301 + 99 + 6 x 12 = **2,472, plus 1 block RAM**.
| Open | 3,598 (+MUX2: 829 LUT5, 200 LUT6, 84 LUT7, 29 LUT8) | 330 | 411 | 0 | 0 | **47.6 MHz** | 100 MHz | not met |

Both tools agree on Fmax (about 48 MHz). That clears 28.224 MHz (the 2068 at 8x) by 1.7x. It does **not** explain NextNano's 0.7 ns slack at 28 MHz: that is a half-cycle path in NextNano's own design (see `nextnano.md`), not a CPU limit.
They disagree on LUTs (3,598 against 2,301) and registers (411 against 632): see the counting note at the top; the register difference is traced under "Register gap" below (cause I).

### Register gap (F2, V: four Gowin runs of the same T80s, 2026-12-18)
| Input to GowinSynthesis | Logic cells (LUT + ALU + 6 x RAM16) | Registers (placed and routed, incl. 2 in I/O cells) | Block RAM | Fmax at a 100 MHz constraint |
|---|---|---|---|---|
| the six VHDL files (as measured above) | 2,472 | 634 | 1 | 48.5 MHz |
| the same, `R800_mode` tied to 0 | unchanged | 634 | 1 | not different |
| the same with no sdc constraint, or a 40 ns one | | 634 | 1 | |
| the same with `-rw_check_on_ram 0` | | 634 | 1 | |
| T80s flattened to plain Verilog by Yosys (`ghdl` plugin, `proc; opt; memory_collect`), then GowinSynthesis | **2,353** (2,254 LUT + 99 ALU, no RAM16) | **409** | **0** | 52.2 MHz (synthesis report) |
Cause (I: inferred from the flop names and the Yosys run; not isolated, no run turned off only the ROM inference): reading the VHDL, GowinSynthesis turns the 256-entry instruction decode in `T80_MCode` (address `IR[7:0]`) into one block-RAM ROM (pROM) and the register file into 12 RAM16 (128 registers fewer). A block RAM reads synchronously, so the tool retimes the logic around it: the netlist holds about 350 extra flops named `o_22_sN` (293) and `MULU_Fakt1_7_sN` (84), delayed copies of IR, SP, ACC, F, R, I, DI_Reg and the register buses. That is 586 core flops against 361 when the same logic arrives as Yosys Verilog (the wrapper adds 48). The open flow's 411 is the same logic with the register file as 128 flops. **Not the cause (each tried):** the R800 multiplier, the clock constraint, the read-during-write check. So the 632 registers are most likely an artefact of the block-RAM inference, not T80's state (about 360 bits); the Yosys route changes several things at once (I).
Consequence for the budget: the figure Gowin gives for the VHDL as it stands (2,472 cells, 1 block RAM, 632 registers) is what a board build from these files costs; fed through Yosys first it is 2,353 cells, no block RAM and 409 registers. The flow for the real build is not chosen; the logic-cell figure differs by 5%, the block RAM by 1 of 46. Registers are not the binding limit (slices are). Not measured: whether the retimed copies change Fmax in a full design.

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
| Gowin, **placed and routed** (re-run 2026-12-18 with the ports named as NextNano names them) | 411 (+40 RAM16) | 144 | 543 (491 FF + 52 in I/O cells) | 0 | 0 | **118.6 MHz** (`clk`, 6 logic levels), **209.1 MHz** (`clk_ram`) | 112.5 MHz on `clk` and `clk_sdram`, 28.125 MHz on `clk_ram` | **met, small margin (about 5%); the SDRAM clock domain is the tight spot** |
| Open | 1,143 (+MUX2: 273, 61, 19) | 106 | 690 | 0 | 0 | **128.8 MHz** (`clk`), 305.2 MHz (`clk_ram`) | 112.5 MHz on all clocks | met |
| Inside NextNano (placed, `nextnano.md`) | 454 | 117 | 571 | 0 | 0 | design met 112.5 MHz at 137.2 MHz | 112.5 MHz | met |

Gowin logic cells (standalone): 411 + 144 + 6 x 40 = **795** (5 of 66 user pins; the SDRAM ports are tied to the in-package SDRAM by their names). Warning PR1014: clocks `clk` and `clk_ram` sit on pins that are not clock pins, so Gowin routes them on general routing and the timing is slightly pessimistic. Slack at 112.5 MHz is 8.889 - 8.430 = about 0.46 ns. Run once, one seed.
The first Gowin run was only synthesis (404 LUT, 127 ALU, 461 registers, 157.8 MHz): superseded by the row above. The standalone run has 40 RAM16 where NextNano's placed design shows none inside `u_sdram`; the open flow's LUT count is 2.5 times Gowin's. Caution: standalone figures differ from in-design ones (tied-off inputs and I/O registers differ).
**Unverified:** the Open row was built from the old wrapper (a 32-bit `dq` inout and all 47 outputs XOR-reduced); the wrapper now has the ten named ports and ties `o[46:24]` to zero, so the open flow's figures were not rerun and may differ slightly.
Not measured: anything on a real SDRAM, the 4-way cache's hit rate.
**Licence (owner, F-6, 2026-12-18):** the controller is covered by the repo's GPL-3 `LICENSE` (the file has no header of its own).

## NextNano HDMI/DVI encoder (`video/hdmi/hdmi.vhd` with `encoder.vhd`, `hdmidelay.vhd`, `hdmidataencoder.v`)
Source: NextNano commit `85306d54...`, by Alexey Spirkov (2016), audio and info-frame packets from Charlie Cole's Neo Geo MVS design. Generics as NextNano uses (FREQ 28,125,000, CTS 28,125, FS 48,000, N 6,144). TMDS only; the hard serialisers (`hdmi_out_gowin.v`, 3 OSER10 plus ELVDS_OBUF) were not measured alone (NextNano shows them at 0 LUTs).

| Tool | LUT | ALU | Registers | BSRAM | DSP | Fmax | Constraint | Result |
|---|---|---|---|---|---|---|---|---|
| Gowin (logic cells 972 + 104 + 6 x 7 = 1,118) | 972 (+7 RAM16) | 104 | 603 | 0 | 0 | **93.1 MHz** | 100 MHz on the pixel clock | not met at 100 (18 endpoints), far above the 28.125 MHz it needs |
| Open | 1,524 (+MUX2: 138, 30, 9) | 262 | 962 | 0 | 0 | **89.4 MHz** | 100 MHz | not met at 100 |
| Inside NextNano (placed) | 822 | 86 | 518 | 0 | 0 (8 RAM16) | design met 28.125 MHz at 113 MHz | 28.125 MHz | met |

Of the 822 LUT in NextNano, 541 are the audio and info-frame packet encoder and 170 the three TMDS encoders. A video-only DVI encoder (no sound) is the 170 LUT + 60 ALU part, plus a few control LUTs.

## Licences (V: read from the source files themselves, not from READMEs)

| Part | Licence as written in the files | Files | Fit for `fpga/` (GPL-3.0 build) |
|---|---|---|---|
| T80 (mist-devel/T80 `1a7364c`) | BSD-style (Daniel Wallner, 2001-2002, "Redistribution and use in source and synthesized forms, with or without modification ... retain the above copyright notice ... redistributions in synthesized form must reproduce the notice in the documentation ... neither the name of the author"). Later additions (MikeJ 2005, Sorgelig 2018) sit under the same header; the 2026 fixes have no separate grant (see "T80 audit" below); **no separate LICENSE file** in the repo. | all six files carry the notice | yes; keep the header, reproduce the notice with a bitstream (CREDITS) |
| T80N (NextNano `cpu/t80n*.vhd`, `t80na_ce.vhd`) | the same BSD-style notice, plus "Copyright 2020 Fabio Belavenuto, Victor Trucco, Charlie Ingley, Garry Lancaster, ACX" for the Z80N changes | headers | yes, same terms; the Z80N additions' own terms are not stated beyond that header |
| JT49 (jotego/jt49 `947e2e1`) | GPL-3.0 "either version 3 of the License, or (at your option) any later version" (Jose Tejada Gomez); `LICENSE` is GPL-3 | 6 of 6 core files checked | yes (GPL-3.0 or later) |
| YM2149 (NextNano `audio/ym2149.vhd`) | BSD-style (MikeJ, 2005) | header | yes |
| SDRAM controller (NextNano `sdram/ram_wrapper.sv`) | **no licence header in the file** (only a version comment). The repo's `LICENSE` is GPL-3.0; author not named in the file | none | **yes, by owner decision F-6 (2026-12-18): covered by the repo's GPL-3 `LICENSE`** |
| HDMI (NextNano `video/hdmi/hdmi.vhd, encoder.vhd, hdmidelay.vhd, hdmidataencoder.v`) | "(c) 2016 Alexey Spirkov. I am happy for anyone to use this for **non-commercial use**. If my ... files are used commercially or otherwise sold, please contact me for explicit permission" | headers | **not GPL-compatible as written** (a field-of-use restriction). **Excluded by owner decision F-6.** `hdmidataencoder.v` also credits Charlie Cole's 2015 Neo Geo MVS design (terms not stated) |
| NextNano as a whole | GPL-3.0 (`LICENSE`); `zxnext.vhd` header: GPL v3 or later; `ZXNext_tang.sv` header: GPL v2 or later | | a mix; the NextNano design itself is not to be copied wholesale without sorting its files |
| `mister/sdram.sv` (not used by NextNano's build) | GPL v2 or later (Alexey Melnikov, 2021) | header | v2-or-later is acceptable (the rule bars only GPL-2.0-only) |

### Proposed CREDITS.md rows (add only when a file is vendored; nothing is vendored in F1)
- T80 (`fpga/vendor/t80/`): "Daniel Wallner (T80, 2001-2002), MikeJ, Sorgelig and others; BSD-style notice kept in each file; mist-devel/T80 commit `1a7364c`; the combined bitstream reproduces the notice in its documentation."
- JT49 (`fpga/vendor/jt49/`): "Jose Tejada Gomez, JT49, GPL-3.0 or later; jotego/jt49 commit `947e2e1`."
- SDRAM controller, only if vendored: "Author not named; NextNano repo, `ram_wrapper.sv` V113, GPL-3.0 (repo licence; the file has no header); commit `85306d5`."
- HDMI: no row. NextNano's encoder is excluded (F-6); see the HDMI candidates below.

## T80 audit (owner decision F-6, 2026-12-18; V for what the files say, a reading and not legal advice)
Standalone clone `~/fpga-src/T80` (mist-devel/T80, commit `1a7364c`). NextNano itself uses a different CPU (`source/cpu/t80n*.vhd`), with no Potapov block.
- Every T80 file carries the Wallner 2001-2002 BSD-style notice (`T80.vhd` lines 36-55). `T80_ALU.vhd` and `T80_MCode.vhd` also credit Sorgelig 2018. Nothing is added by later editors. No LICENSE file.
- Terms: keep the notice; reproduce it for synthesized output; no endorsement. Compatible with a GPL-3 build as a permissive part.
- The 2026 fixes (commit `6ccda1d`, 2026-12-07, merged into `1a7364c` on 2026-12-11) have **no separate grant**, and the commit trailer says AI-assisted. They change: SCF/CCF X/Y flags (`Q_now`/`Q_touched`, `T80.vhd` 175-176, 540-541, 716-727); block-repeat X/Y from PC bits 13 and 11 and INxR/OTxR H and P/V (733-765); MEMPTR for LD A,(BC)/(DE)/(nn) (`T80_MCode.vhd` 340, 351, 377) and INxR/OTxR repeat WZ=PC-1 (784); OTIR/OTDR keep BC on the address bus during repeat.
  Not touched: interrupt timing, I/O wait, the R register, DAA.
- An older change, `649d178` (2023), `Really_Wait` at `T80.vhd` line 396, changes wait handling. Checked in F2 (V for the simulation, a reading for the VHDL): the change is `Really_Wait <= not Wait_n and (Write_i or not NoRead_i)`, so a cycle with no bus access (internal cycles, and the opcode-decode cycles that do not read) ignores WAIT_n; the bus cycles still wait. The real 2068's SCLD holds the CPU by gating its clock, not by WAIT_n, so a clock enable is the relevant input: the F2 vector run was repeated with `CEN` dropped at random before every T-state (probability 1/4, repeated) and **all 1,604 files give the same result as without stalls** (`tests/fpga-t80-vectors.mjs`). Not tested: WAIT_n itself, and a stretch that follows the exact SCLD contention pattern (not designed yet).
- **The "z80full clean" claim:** see `t80-differences.md` for what F2 measured (vectors and ZEXALL/ZEXDOC on T80s: Mode 0, T2Write=1, IOWait=1).
- **Files to vendor for a plain Z80:** `T80s.vhd` 5,397; `T80.vhd` 44,727; `T80_MCode.vhd` 59,611; `T80_ALU.vhd` 12,979; `T80_Pack.vhd` 9,936; `T80_Reg.vhd` 5,074; total 137,724 bytes (add `T80se.vhd`, 5,763, if a clock enable is wanted). Do not use the Z80N `t80n*` files or `T80a`/`T80as`/`T80pa`/`GBse`/`T8080se`.

## HDMI encoder candidates (owner F-6: NextNano's encoder is excluded; Opus decides at F2's decision point, not now; nothing synthesised)
Clones are in `~/fpga-src/hdmi-candidates/`.
- **hdl-util/hdmi**, commit `517e214` (2026-11-10), MIT or Apache-2.0 (`LICENSE-MIT`, `LICENSE-APACHE`, Copyright 2019 Sameer Puri). 10 SystemVerilog files, 1,510 lines. Has audio (data islands, ACR, infoframes, an `AUDIO_RATE` parameter). Its README says Gowin is work in progress, tested on the Tang Nano 9K. It uses 3 OSER10 (FCLK = 5 x the pixel clock); `tmds_clock` is a plain signal, so we add ELVDS_OBUF, an rPLL and a CLKDIV. Its Xilinx OSERDESE2 sits under `ifdef SYNTHESIS`: define `GW_IDE` and `SYNTHESIS` as nestang does.
  Timing is a hard-coded case on `VIDEO_ID_CODE` in `hdmi.sv`: 640x480 = code 1 (25.2 MHz, 126 MHz serial), 720x480 = codes 2 and 3 (27 MHz, 135 MHz). Our 896x524 at 28.224 MHz (141.12 MHz serial) needs one new case (porches not worked out). **Unknown:** whether monitors lock to a 141 MHz serial clock; the ACR values at 28.224 MHz were not checked.
- **nand2mario/nestang** `src/hdmi2` (commit `5b24a71`) is a working Nano 20K wrapper around it (the repo is GPL-3 and its copies drop the MIT/Apache text: use hdl-util's licence files). Per its source it runs 48 kHz audio at a 74.25 MHz pixel clock (371 MHz serial).
- The sipeed example's DVI TX is a closed Gowin netlist: unusable.
- **Fallback:** our own DVI-only encoder, about 150 to 250 lines, no audio.

### hdl-util/hdmi measured (F-52, 2026-12-19; V: Gowin 1.9.11.03, one run each, one seed)
Built **once each** from the clone (commit `517e214`, MIT OR Apache-2.0; read only, not vendored, none of its scripts run): the ten `src/*.sv` files copied to `~/fpga-src/work/hdmihu/src` with one line, `` `define GW_IDE ``, put in front of `serializer.sv` (its Gowin branch: three OSER10; the Gowin scripts have no define option), our wrapper `src/w_hdmi_hu.sv` (inputs from a shift register, `cx`, `cy` XOR-reduced to one pin), constraints `src/hdmihu.cst`, `scripts/hdmihu_gowin.sdc` (pixel clock 28.224 MHz, x5 clock, an audio clock), scripts `scripts/hdmihu_a_gowin.tcl` and `hdmihu_d_gowin.tcl`. Parameters: `VIDEO_ID_CODE` 1 (640 x 480 in 800 x 525), `AUDIO_RATE` 44100, `AUDIO_BIT_WIDTH` 16, `VIDEO_REFRESH_RATE` 60.0. Placed and routed; 0 block RAM in both.

| Build | Logic cells (LUT + ALU) | Registers | Block RAM | Fmax of the pixel clock (asked 28.224) |
|---|---|---|---|---|
| `w_hdmi_hu_a`: true HDMI (data islands, ACR, audio sample packets, AVI, audio and SPD InfoFrames) | 1,116 (1,035 + 81) | 690 | 0 | 88.0 MHz (15 levels) |
| `w_hdmi_hu_d`: the same module with `DVI_OUTPUT` 1 (video only) | 307 (252 + 55) | 116 | 0 | 77.3 MHz |
| **Difference: the cost of HDMI signalling with 2-channel sound** | **809** | **574** | **0** | |

The wrapper is the same in both and cancels in the difference. About 384 of the 574 registers are its two four-sample buffers of two 24-bit words (`audio_sample_word_buffer [1:0][3:0][1:0]`, read in `packet_picker.sv`), which a design that takes 16-bit samples from a 4-entry FIFO does not need (I: from the source, not isolated by a run). Gowin warns 15 times (undriven entries of its 256-entry packet tables, `EX1998`; initialised output ports, `EX2478`; the constant InfoFrame modules flattened, `NL0002`); it builds and meets timing. Its README still lists Gowin as work in progress; this run shows it builds for our chip, not that it works on a screen (U). For comparison, Spirkov's packet encoder (excluded, F-6) is 541 LUT inside NextNano (above).

## Not measured
- The Next's T80N and a plain T80 were not compared on one flow beyond the figures above. T80 variants (T80a/T80pa) not built.
- The open-flow SDRAM figures were not rerun after the wrapper's ports were renamed (see above).
- The hard HDMI serialiser, any core's power, any core's behaviour: this was resource and timing only, no simulation.
- Wrapper overhead was not subtracted in the tables (only estimated above). One seed, one run per core and tool. Not reproduced here: the "z80full clean" claim for the 2026 T80 fixes.
