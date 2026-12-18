# NextNano, measured here (F1, 2026-12-18)

**Source:** https://github.com/RetroSilicon/NextNano, commit `85306d54bd7255ca8fcb4d5dc897bcd69258d070` (2026-10-04), cloned to
`~/fpga-src/NextNano` (outside the repo, treated as untrusted; nothing from it was run except `gw_sh nextNano.tcl`).
GPL-3.0 (its `LICENSE`); some files inside carry other terms (`cores.md`, licences).
**Tool:** Gowin EDA **1.9.11.03 Education**, `gw_sh` on `source/nextNano.tcl` unchanged, device `GW2AR-LV18QN88C8/I7` version C.
NextNano was written for 1.9.12.03: **1.9.11.03 raised no version error** and ran synthesis, place and route and bitstream to the end
(115 warnings, no errors; about 7 minutes). The bitstream was not loaded (no board). Everything below is from the Gowin reports
(`impl/pnr/nextNano.rpt.txt`, `nextNano.tr`, `impl/gwsynthesis/nextNano_syn_resource.html`). Built once; nothing rebuilt.

## Whole design (V)

| Resource | Used | Of | |
|---|---|---|---|
| Logic cells (LUT + ALU + 6 x RAM16) | 14,363 (= 11,643 + 1,454 + 6 x 211: Gowin counts each RAM16 as 6) | 20,736 | 70% |
| LUT4 | 11,643 | | |
| ALU (carry cells) | 1,454 | | |
| Shadow SRAM (RAM16) | 211 | | |
| Registers | 5,778 (5,724 logic FF, 54 in the I/O cells) | 15,915 | 37% |
| CLS (slices) | 8,794 | 10,368 | **85%** |
| Block RAM (BSRAM) | 36 (17 SDPB, 14 DPB, 5 pROM) | 46 | 79% |
| DSP (multiplier macros) | 0.25 (one MULT9X9) | 24 | 2% |
| rPLL | 2 | 2 | all used |
| I/O ports | 37 | 66 | 57% |
| OSER10 (hard serialisers) | 3 | | HDMI data |

The slices are the tightest figure: 85% of CLS with 70% of logic cells. The Next core on this board leaves **15% of the slices free** (slices are the binding limit). About **14,400 logic cells at 85% of slices** is the figure shown to place and route (one seed); beyond that is not shown.

## Clocks and timing (V, Gowin STA, setup model Slow 0.95 V 85 C C8/I7, hold model Fast 1.05 V 0 C)

**The "roughly 140 MHz" clock is 112.5 MHz in the design.** The SDC multiplies 27 MHz by 50/12 (112.5 MHz, named `clk_140`) and divides by 4 for
`clk_28` (28.125 MHz). The 140.6 MHz clock is only the HDMI serial clock (`clk_hdmi_5x`, 5 x 28.125 MHz) inside the hard serialiser; Gowin found no timed paths on it.
The SDC itself says "Verify Clock Summary: CLKOUT = 112.5 MHz".

| Clock | Constraint | Fmax reported | Worst setup slack | Met |
|---|---|---|---|---|
| `clk_28` (28.125 MHz, the CPU and machine) | 28.125 | 29.32 MHz (a half-cycle path doubled, see below) | **0.727 ns** (`BusAck_s0` to `dma_d_n_s_2`, captured on the falling edge: half a period) | yes |
| `clk_140` (112.5 MHz, SDRAM) | 112.5 | 137.22 MHz | 1.602 ns (SDRAM tag to response enable) | yes |
| `clk_hdmi_pixel` (28.125 MHz) | 28.125 | 112.99 MHz | not read | yes |
| `spi_sck` (27 MHz) | 27 | 230.13 MHz | not read | yes |
| `clk_hdmi_5x` (140.6 MHz) | 140.6 | no paths | | n/a |

Setup violated endpoints: 0. Hold violated endpoints: 0. 33,077 paths and 17,146 endpoints analysed. So both clocks meet timing,
the 28 MHz one by under 1 ns. **That 0.7 ns is a misreading if taken as a CPU limit.** The worst `clk_28` path (`BusAck_s0` to `dma_d_n_s_2`) is captured on the falling edge, so it gets half a period: allowed 17.778 ns, logic 17.019 ns, slack 0.727 ns. Gowin's 29.32 MHz Fmax is that half-cycle path doubled. It is a NextNano design choice, not a T80N limit; as a full-cycle path it would have about 18 ns of slack.
**Design rule for our 28 MHz clock: no half-cycle paths** (no capture on the opposite edge in the CPU and DMA logic). The `clk_28`/`clk_140`
crossings are timed as related clocks (the SDC says so; no multicycle or false-path hiding except the first stage of two synchronisers).

## Per module (V; Gowin pre-place synthesis report, so counts differ slightly from the place-and-route totals)

Own cells plus everything below it (the full tree with each module's own cells is `nextnano-modules.tsv`). Block RAMs of some
modules (copper, bank 5 and 7, palettes) are listed as separate lines in the tsv, so the cumulative BSRAM column of those parents is short.

| Module | LUT | ALU | Registers | BSRAM | SSRAM (RAM16) | DSP |
|---|---|---|---|---|---|---|
| **Whole design** | 11,662 | 1,257 | 5,778 | 36 | 211 | 1 (MULT9X9) |
| `zxnext` (the Next core, all below) | 9,816 | 832 | 4,004 | 34 | 203 | 1 |
| Z80N CPU (`z80n` with microcode and ALU) | 3,294 | 141 | 418 | 0 | 0 | 1 (MULT9X9, the Z80N multiply) |
| Sprites (with attribute RAMs, line buffers, patterns) | 942 | 119 | 237 | 13 | 192 | 0 |
| (Sprites in logic cells: 942 + 119 + 6 x 192 = **2,213**) | | | | | | |
| Turbosound (3 AY, YM2149 by MikeJ) | 1,414 | 204 | 905 | 0 | 0 | 0 |
| one AY (`psg0`) | 415 | 37 | 270 | 0 | 0 | 0 |
| DMA | 580 | 23 | 228 | 0 | 0 | 0 |
| ULA | 365 | 37 | 173 | 0 | 0 | 0 |
| CTC (4 channels) | 193 | 28 | 140 | 0 | 0 | 0 |
| Interrupt controller (IM2) | 163 | 0 | 78 | 0 | 0 | 0 |
| Tilemap | 124 | 78 | 109 | 0 | 3 | 0 |
| Layer 2 | 116 | 30 | 105 | 0 | 0 | 0 |
| Timing | 131 | 32 | 87 | 0 | 0 | 0 |
| Copper (logic only; its 2 block RAMs are separate) | 39 | 8 | 28 | 0 | 0 | 0 |
| Soundrive, mixer | 59 | 48 | 76 | 0 | 0 | 0 |
| SPI master, DivMMC, Multiface | 57 | 0 | 37 | 0 | 0 | 0 |
| Glue in `zxnext` itself | 2,291 | 47 | 1,363 | 1 | 8 | 0 |
| **SDRAM controller** (`u_sdram`, 4-way cache, two ports) | 454 | 117 | 571 | 0 | 0 | 0 |
| USB HID keyboard path (`usb_kbd`, companion, HID, sysctrl, SPI to the helper MCU) | 343 | 128 | 426 | 0 | 0 | 0 |
| **HDMI** (`hdmi_inst`: 3 TMDS encoders, audio and info packets, delay line) | 822 | 86 | 518 | 0 | 8 | 0 |
| of which the 3 TMDS encoders | 170 | 60 | 42 | 0 | 0 | 0 |
| of which the data (audio, info-frame) encoder | 541 | 26 | 450 | 0 | 1 | 0 |
| HDMI framer (scales to 720x576p/480p, 2 BSRAM) | 98 | 10 | 60 | 2 | 0 | 0 |
| HDMI serialiser (`hdmi_out_inst`) | 0 | 0 | 0 | 0 | 0 | 0 (3 OSER10 hard cells) |
| I2S out | 25 | 21 | 40 | 0 | 0 | 0 |

Block RAM in the Next core: bank 5 RAM 8, bank 7 RAM 4, sprite patterns 8 plus 5 attribute RAMs, boot ROM 4, copper 2, palettes 2,
HDMI framer 2, others 1.

## Not measured

- No per-module timing (Fmax is per clock only). No power figures read (Gowin wrote them; not read).
- The SDC's own warnings and the 115 synthesis warnings were not read through.
- Nothing was run on a board. The design was not simulated; "works" is NextNano's claim, not ours.
- The place-and-route is one run of one seed; another seed may move the 0.727 ns slack.
- 24 DSP macros: the chip has 24 (48 18 x 18 multipliers); NextNano uses 0.25 of one.
