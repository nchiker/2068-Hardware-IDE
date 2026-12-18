# FPGA board check

Checked 2026-12-06 against makers' pages and datasheets, for `FPGA_ARCHITECTURE.md`. Nothing was bought,
synthesised or tried on a board. Prices are in US dollars and came from search result text, not from shop pages
opened here. Check them again before buying.

Link keys such as [G1] are listed at the end.

## The three boards

| | Tang Nano 20K | ULX3S, 25F | Basys 3 (Artix-7 35T) |
|---|---|---|---|
| FPGA | GW2AR-18 [S1] | LFE5U-25 [U1] | XC7A35T-1 [B1] |
| LUTs | 20,736 (4-input) [G1] | 24K (4-input) [L1] | 20,800 (6-input; 5,200 slices x 4) [B1] |
| Block RAM | 828 kbit, 46 blocks [G1] | 1,008 kbit, 56 blocks [L1] | 1,800 kbit [B1] |
| PLLs | 2 [S1] | 2 [L1] | 5 clock tiles [B1] |
| Outside RAM | 8 MB SDRAM, **32 bits wide**, inside the chip package [S1] [G1] | SDRAM, 16 bits wide, 8 to 64 MB by build [U1]; size on a 25F: not checked | **none listed** [B1] |
| Video | HDMI socket [S1] | GPDI socket (HDMI-shaped, "mostly TMDS tolerant") [U1] | VGA only, 4 bits a colour [B1] |
| SD socket | microSD [S1] | microSD [U1] | **none listed** [B1] |
| Board clock | 27 MHz crystal, plus MS5351 clock generator [S1] | 25 MHz [U1] | 100 MHz [B1] |
| Maker's tools | Gowin EDA Education: free, no licence, non-commercial, not open [T1] [T2] | Lattice's own tools: not checked | Vivado: free Basic tier, yearly licence from 2026.1; 2025.2 needs none [T5] (not AMD's own page) |
| Open tools | Yosys, nextpnr, Apicula; board listed [T3] | Yosys, nextpnr, Trellis; ULX3S tested, PLLs work [T4] | not checked |
| Price | about 27 to 32 bare [P1] [P2] | **no 25F found on sale** [P3] [P4]. 12F 158, 85F 275 [P3] [P4] | 165 [P5] |
| Availability | listed in stock [P2] | poor: Mouser 12F on order, 10 weeks; 85F none in stock [P3] [P4] | in stock at distributors [P5] |

All three are big enough for the study's estimate (9,000 to 14,000 LUTs, 388 kbit of block RAM). That estimate is
itself not synthesised.

## Clocks: 28.224 MHz and 141.12 MHz

Wanted frame rate: 28.224 MHz / (896 x 524) = 60.1145 Hz. Figures below are computed here from the PLL limits in the
datasheets. No PLL was configured in any tool. Jitter, and routing one PLL into another, were not checked.

| Board | How | Pixel clock, MHz | Error | Frame rate, Hz |
|---|---|---|---|---|
| Tang Nano 20K | one PLL: 27 x 47 / 9 = 141.0, then divide by 5 | 28.2000 | -0.085% | 60.063 |
| | PLL 1 divided output: 27 x 23 / 22; PLL 2: x 5 | 28.2273 | +0.012% | 60.121 |
| | two PLLs: 3.36 MHz from the first, x 42 | 28.2240 | 0 | 60.1145 |
| | MS5351 as the source | not checked: the wiki shows only whole-MHz settings [S2] | | |
| ULX3S | one PLL, best found | 28.125 | -0.35% | 59.904 |
| | two PLLs in a row | 28.2237 | -0.001% | 60.114 |
| Basys 3 | one clock block, pixel clock only (enough for VGA) | 28.22398 | -0.0001% | 60.1145 |
| | one clock block, 28.2 and 141.1 locked together | 28.22222 | -0.006% | 60.111 |

Limits used:
- Gowin: input and phase detector at least 3 MHz, VCO 500 to 1,250 MHz [G1]; dividers 1 to 64, divided output even
  2 to 128 [G2]; a fixed divide-by-5 exists [G2].
- ECP5: phase detector at least 10 MHz, VCO 400 to 800 MHz [L1].
- Artix-7 -1: phase detector at least 10 MHz, VCO 600 to 1,200 MHz [X1].

DVI needs 282 Mbit/s on each pair. The maker's limits are well above that: Gowin serialiser 1,200 Mbit/s [G1], ECP5
double-data-rate output 500 Mbit/s [L1], Artix-7 950 Mbit/s [X1].

## Section 4.2 table

| Figure in the study | Result |
|---|---|
| GW2AR-18: 20,736 LUTs, 828 kbit | right [G1] |
| Tang Nano 20K: 8 MB SDRAM in the package, HDMI and SD | right [S1] |
| LFE5U-25: 24,000 LUTs, 1,008 kbit | right [L1] |
| ULX3S carries SDRAM | right [U1] |
| Colorlight boards | not checked |
| Artix-7 35T: 20,800 LUTs, 1,800 kbit | right [B1] |
| Artix-7 boards "often DDR3" | not checked in general; the Basys 3 has no outside RAM [B1] |
| The other rows (iCE40, Tang Nano 9K, 12F, 15T, Primer 25K, Cyclone, 60K) | not checked |

## Where the study was wrong or incomplete

1. **3.1, "within about 0.01%" from a 25 or 27 MHz oscillator.** True for 27 MHz on the Gowin part (28.227 MHz is
   reachable), but only through the divided output, and the 141 MHz clock then needs the second PLL. With one PLL the
   error is 0.085%. On the 25 MHz ULX3S one PLL gives 0.35% at best; 0.001% needs both PLLs. Either way no PLL is
   left spare on those two chips.
2. **2.3 lists only 16-bit SDRAM.** The Tang Nano 20K's SDRAM is 32 bits wide [G1]. This does not shorten a random
   access, so the study's "waits at 4x and 8x" is probably unchanged (judgement, not worked through).
3. **ULX3S as a board to buy.** The 25F version was not found on sale. The 12F is what is cheapest at Mouser, and the
   study calls 12K logic borderline.
4. **A common Artix-7 board is not a whole machine.** The Basys 3 has no outside RAM, no SD socket and no HDMI, and its
   VGA gives 12-bit colour, not the palette's 24. Artix-7 35T boards with HDMI and RAM exist, but none was checked.

Not checked at all: the RAM chip figures in 2.3, the helper chips in 4.4, whether a 28.224 MHz crystal can be bought,
and whether any monitor accepts the picture. Section 4.2's "no common hobby board carries the 16-bit 10 ns SRAM" was
not surveyed.

## First prototype

**Tang Nano 20K.** It is far the cheapest, is on sale, has HDMI, SD and enough RAM on one small board, and has both a
free maker's tool and an open one. It suits the study's first experiments: the monitor test (study
section 5, risk 2), then the Z80 core and stock timing at 1x and 2x.

Limits to accept:
- It has the least block RAM of the three (828 kbit against 388 needed) and the fewest LUTs, by a little.
- SDRAM: no promise of "no waits" at 4x and 8x. That still needs an SRAM board (study 4.3).
- Open-tool support for the PLL divided output, two chained PLLs and the HDMI serialiser was not checked. Try the
  clock set-up first, in the maker's tool if the open one cannot.
- Pins are few. The study's count of about 85 was not compared with the board's headers.

For the monitor test, try both 28.200 MHz (one PLL, 60.06 Hz) and 28.224 MHz if it locks.

## Shopping list for a Tang Nano 20K prototype

US dollars, before tax and shipping, from search result text unless said otherwise. **No price below was confirmed on
a live shop page.** Not on the list: monitor (with HDMI) and microSD card. Keyboards are not on it either: you already have USB and PS/2
ones. Only the parts to connect them are listed, further down.

### Where to buy the board

| Where | Price | Delivery to the US | Notes |
|---|---|---|---|
| Amazon, pins already soldered: [UEEGO "Already Welded"](https://www.amazon.com/Tang-Nano-20K-Development-Computer/dp/B0GCVFLFPP) | **not checked** (Amazon refused the fetch) | not checked | the one to look at first. The same listing on [Amazon.ca](https://www.amazon.ca/Tang-Nano-20K-Development-Computer/dp/B0GCVFLFPP) showed C$85.83 with import fees, which is dear |
| Amazon, no pins: [APBVIHL](https://www.amazon.com/Development-No-Soldered-Pin-Header/dp/B0D8TRYXYL) | not checked | not checked | needs soldering for anything on the pins |
| [Sipeed's own AliExpress store](https://sipeed.aliexpress.com/store/911876460) (linked from [Sipeed's wiki](https://wiki.sipeed.com/hardware/en/tang/tang-nano-20k/nano-20k.html)) | about 26 to 27 at launch ([Hackster](https://www.hackster.io/news/sipeed-launches-its-tang-nano-20k-fpga-dev-board-with-a-linux-demo-and-nes-emulator-bundle-ae3c972b2c39)); today's price not checked | not checked | cheapest from the maker |
| [Spotpear](https://spotpear.com/shop/Sipeed-Lichee-Tang-Nano-20K-FPGA-GW2AR-18-QN88-GOAI-Gowin-HDMI-RISCV-Linux-Retro-Game-Open-Source.html) (page opened) | 31.90, "in stock"; the page does not say clearly which version | not listed | reseller |

**Seen on a saved Amazon.com page, 2026-12-06:** [WayPonDEV kit](https://www.amazon.com/dp/B0C5XLBQ6C), 49.99 plus
12.98 delivery, arriving 2027-01-08. Picture's shipping list: board with pins soldered, 2 USB-C data cables, 32 GB
microSD card, breadboard, 2 PS2 game pads with adapter boards. No HDMI cable, jumper wires, speaker or keyboard parts.
The machine's design does not use the game pads.

No US distributor listing for the 20K was found. Suggestion (judgement): take Amazon if the soldered board is about 45
or less, otherwise order from Sipeed.

Check before ordering:
- **"20K"**, not Tang Nano 9K (too small), not Tang Primer 20K or 25K (different boards).
- A **board**, not a bare GW2AR chip.
- **Pins soldered** ("welded") or not. Choose soldered.
- Kits with a screen, game controllers or an LCD cost more and are not needed.

### Needed for the first experiment (monitor test, Z80 core)

| Item | Price | Note |
|---|---|---|
| The board | see above | |
| USB-A to USB-C **data** cable | [4.95](https://www.adafruit.com/product/4474) (one cached page said out of stock) | any known data cable will do; charge-only cables will not. It powers the board too ([5 V over USB-C](https://www.cnx-software.com/2023/05/22/25-sipeed-tang-nano-20k-fpga-board-can-simulate-a-risc-v-core-run-linux-retro-games/)) and loads the FPGA ([BL616](https://wiki.sipeed.com/hardware/en/tang/tang-nano-20k/nano-20k.html)) |
| HDMI cable | [about 4.95](https://www.adafruit.com/category/1004) | socket size on the board not checked; look at the photo before buying |
| PC with the tools | 0 | see the tools row in the table at the top |

No headers, wiring, microcontroller, power supply or level shifting is needed for this step.

### Needed later

| Item | When | Price | Note |
|---|---|---|---|
| [Breadboard](https://adafruit.com/product/64) and female-male jumper wires | keyboard (PS/2 route), joystick | about 5 and 4 ([Adafruit](https://www.adafruit.com/category/124)) | |
| [Speaker, 4 ohm 3 W](https://www.adafruit.com/product/3351) | sound | 3.95 | the board has a [MAX98357A amplifier](https://wiki.sipeed.com/hardware/en/tang/tang-nano-20k/nano-20k.html) and a [2-pin speaker header](https://www.cnx-software.com/2023/05/22/25-sipeed-tang-nano-20k-fpga-board-can-simulate-a-risc-v-core-run-linux-retro-games/). Plug fit not checked. HDMI sound needs more logic (study 3.7) |
| Soldering iron and pin headers | only for an unsoldered board, or the speaker header if bare | not checked | |
| [DB9 male breakout](https://vetco.net/products/vupn1022_db9_db-9_break_out_to_terminals_board_-_male) and an Atari-style joystick | optional | 9.95; joystick not checked | plain switches to ground, using the FPGA's pull-ups, need no level shifting. Never put 5 V on those lines. Not designed or tried |
| Helper microcontroller: [Raspberry Pi Pico 2 W](https://www.raspberrypi.com/news/raspberry-pi-pico-2-w-on-sale-now/) or [M0S Dock](https://youyeetoo.com/products/sipeed-m0s) | the helper's other jobs (`m:`, clock, Wi-Fi) | 7 or about 4 to 10 | not needed for a first prototype, and not needed for either keyboard route. Wiring and firmware not designed |

The keyboard parts are in the next section.

Rough total: about 40 to 55 for the first step (board and two cables).

### Keyboard: extra parts for each route

**Owner decision 2026-12-18 (`fpga/DECISIONS.md` F-5): a wired Spectrum matrix keyboard is primary, PS/2 the fallback, USB later; the text below was written before it and still describes PS/2 and USB correctly.** Original judgement: **first prototype PS/2. Later: USB through the onboard BL616.** (Judgement. Neither route has been designed or tried
by this project.)

| Route | Extra parts | Price |
|---|---|---|
| **PS/2 (first)** | [PS/2 socket breakout](https://pmdway.com/products/ps-2-socket-breakout-board) | 9.22 |
| | level shifting: a [4-channel BSS138 level shifter](https://www.adafruit.com/product/757) | about 4 (from memory, page not opened) |
| | [breadboard](https://adafruit.com/product/64) and female-male jumper wires | about 9 ([Adafruit](https://www.adafruit.com/category/124)) |
| | pins soldered on the board | included if you buy the soldered version |
| | helper board | none |
| **USB (later)** | USB-C hub with power pass-through, with a USB-A port for the keyboard | about [38 to 50](https://www.anker.com/products/a8383); cheaper ones may work, not checked |
| | USB-C charger for the hub | not checked |
| | level shifting | none |
| | helper board | none: the onboard BL616, with added firmware |

**Warning: do not plug a USB keyboard into a PS/2 socket with a passive plug adapter and expect it to work.** Many USB
keyboards do not speak PS/2; only those built for both do (general knowledge, not checked here). Use one of your real
PS/2 keyboards for the PS/2 route.

**PS/2 wiring.** PS/2 is 5 V and the FPGA inputs take
[3.6 V at most (3.75 V absolute)](https://cdn.gowinsemi.com.cn/DS226E.pdf), so **never connect it directly**. Put CLOCK
and DATA through the level shifter: 5 V side to the keyboard, 3.3 V side to the FPGA (the
[Z1013 project](https://github.com/OE4DEA/Z1013-Tang-Nano-20K/blob/main/docs/HARDWARE.md) uses pin 42 for clock and
pin 41 for data), keyboard power from the board's 5 V, shared ground.

That project uses a resistor divider instead (3.3 kOhm in series, 6.8 kOhm to ground). Not advised here: PS/2 lines
are pulled up by a resistor, not driven high, so a divider can drag the high level below what the FPGA reads as high
with some keyboards (about 1.7 V with a 10 kOhm pull-up, computed). The shifter also lets the FPGA send commands to
the keyboard. Neither circuit has been built by this project.

**Why PS/2 first:** no firmware to write into the BL616, no board revision question, and the USB-C cable to the PC
stays plugged in while you work.

**USB later.** The board's own chips **can** take a USB keyboard, but with other people's firmware. Sipeed documents
the onboard BL616 only as
[programmer and serial link](https://wiki.sipeed.com/hardware/en/tang/tang-nano-20k/nano-20k.html). The community
[FPGA-Companion](https://github.com/MiSTle-Dev/FPGA-Companion) firmware (Apache-2.0) makes it a USB host that sends
keys to the FPGA over SPI. The study did not know this: **no added microcontroller is needed just for a USB
keyboard.** Conditions:
- A second program is written into the BL616 at `0x40000`; Sipeed's stays below it. Sipeed's
  [secure boot](https://github.com/pepijndevos/bl616_dirtyjtag) means the factory part cannot simply be replaced.
- Board revision matters. [MiSTeryNano](https://github.com/MiSTle-Dev/MiSTeryNano/releases) says boards marked 3921;
  the [Z1013 project](https://github.com/OE4DEA/Z1013-Tang-Nano-20K) is tested on 3923 only. A shop listing may not
  say which you get.
- The USB-C port is then the keyboard port. Power comes from a powered hub or the 5 V pins, and to load a new design
  you [unplug the hub, connect the PC and hold S2](https://github.com/MiSTle-Dev/MiSTeryNano/releases).
- No Wi-Fi from this chip: the board has no antenna (same release notes).
- Use a wired USB keyboard first. [One was tried by others](https://github.com/jattree/NextTang/pull/18) through a
  USB-C splitter. Which models work is not checked.

## Links

- [S1] https://wiki.sipeed.com/hardware/en/tang/tang-nano-20k/nano-20k.html
- [S2] https://wiki.sipeed.com/hardware/en/tang/tang-nano-20k/example/unbox.html
- [G1] Gowin DS226-2.7E, GW2AR datasheet: https://cdn.gowinsemi.com.cn/DS226E.pdf
- [G2] Gowin UG286-2.1E, clock guide: https://cdn.gowinsemi.com.cn/UG286E.pdf
- [U1] https://github.com/emard/ulx3s
- [L1] Lattice FPGA-DS-02012 3.4, ECP5 datasheet: https://www.latticesemi.com/view_document?document_id=50461
- [B1] Digilent Basys 3 reference manual (university copy; Digilent's page refused the fetch): https://www.physics.umd.edu/hep/drew/495/basys3_rm.pdf
- [X1] AMD DS181 v1.27, Artix-7 datasheet (SparkFun copy): https://cdn.sparkfun.com/assets/0/f/b/6/2/Artix_7_Data_Sheet.pdf
- [T1] https://wiki.sipeed.com/hardware/en/tang/common-doc/install-the-ide
- [T2] https://www.mikrocontroller.net/attachment/654955/RN100-1.9.10.03EducationE_Gowin_Software_Education_Version_Release_Note-1.pdf
- [T3] https://github.com/YosysHQ/apicula
- [T4] https://github.com/YosysHQ/prjtrellis
- [T5] https://bard0.com/insights/vivado-2026-1-licensing.html
- [P1] https://www.aliexpress.com/item/1005005581148230.html
- [P2] https://spotpear.com/shop/Sipeed-Lichee-Tang-Nano-20K-FPGA-GW2AR-18-QN88-GOAI-Gowin-HDMI-RISCV-Linux-Retro-Game-Open-Source.html
- [P3] https://www.mouser.com/ProductDetail/Radiona/CS-ULX3S-01
- [P4] https://www.mouser.com/en/ProductDetail/Radiona/CS-ULX3S-03
- [P5] https://www.newark.com/digilent/410-183/dev-board-fpga-artix-7/dp/40AH1577
