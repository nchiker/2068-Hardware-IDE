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
ones. Only the parts to connect them are listed, further down (the end-user USB route is F-42).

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
| Helper microcontroller: [Raspberry Pi Pico 2 W](https://www.raspberrypi.com/news/raspberry-pi-pico-2-w-on-sale-now/) or [M0S Dock](https://youyeetoo.com/products/sipeed-m0s) | the helper's other jobs (`m:`, clock, Wi-Fi) | 7 or about 4 to 10 | not needed for a first prototype. A Pico is now the end-user keyboard bridge (F-42, next section); whether the helper's other jobs share that board is not designed |

The keyboard parts are in the next section.

Rough total: about 40 to 55 for the first step (board and two cables).

### Keyboard: extra parts for each route

**End-user route, decided 2026-12-19 (Opus, `fpga/DECISIONS.md` F-42): any USB keyboard through a Raspberry Pi Pico
used as a keyboard bridge.** The owner's requirement: people who set this machine up after development must be able to
use a keyboard they already own. PS/2 keyboards are hard to find, the Spectrum membrane is a step backwards, 2068
keyboards are rare. So the membrane and PS/2 below stay as **developer and bring-up routes only** (their parts are
ordered; nothing is cancelled). Nothing here has been built or tried by this project; the Pico firmware is not written.

| | |
|---|---|
| Keyboards | wired or wireless (with its USB dongle), low-speed or full-speed, keyboards with a built-in hub; hubs supported by TinyUSB with a "Hub TT lockup" caveat on the RP2040 (D, TinyUSB README); wireless receivers reported working on the same Pico port by No0ne/ps2pico (C) |
| What the user buys | a Pico with soldered headers, a micro-USB OTG adapter, jumper wires (table below); about 12 to 15 US dollars (U) |
| Setup | hold BOOTSEL, plug the Pico into any computer with a micro-USB data cable, copy our .uf2 file to the drive that appears, unplug; then wire it. No software to install (D: Raspberry Pi's own loading method). **Always flash with the Pico unwired from the Tang** |
| Wiring (breadboard, no soldering) | Tang 5 V to Pico VBUS (pin 40; it also powers the keyboard), GND to GND (pin 38), Pico GP0 (pin 1, UART0 TX, 3.3 V) to one FPGA input pin named in F5's pin check (its own pin, not PS/2's 41 or 42). Keyboard into the OTG adapter, adapter into the Pico |
| What goes down the wire | the CH9350L's state-2 frame, `57 AB 01` + the 8-byte USB boot report, 115200 baud 8N1, one way |
| FPGA side | UART receiver, frame parser, one HID-usage-to-matrix table into `keys_n[39:0]` and the new keys; 150 to 400 LUT (I) |
| Developer's link | untouched: the USB-C cable, loading, UART readback and the BL616 `pll_clk` console (F-37) work as now |

**No-flash alternative (same FPGA receiver, not the default):** a generic CH9350 module (WCH CH9350L) set by its DIP
switches to lower-computer mode, state 2, 115200 baud, sends the same frames with no firmware. Modules vary; on one used
on a Tang Nano 20K TX swings to 5 V and needs a 2.2k / 3.3k divider (1k / 2k also works) before the FPGA pin (C:
smauerhofer/flo32, `keyboard/README.md`). Measure TX at rest first: about 3.3 V may go straight in, about 5 V needs the
divider; an FPGA pin takes 3.6 V at most (D, DS226). The datasheet claims full and low speed, wireless keyboards and
keyboards with a built-in hub, and "a few keyboards and mice have compatibility problems" in state 2 (D, maker).

**Not for end users** (reasons in F-42): NextNano's reflashed BL616 (Bouffalo Dev Cube, two files, board revision,
the S2 button, and the USB-C port lost to the PC); a USB host inside the FPGA (nand2mario's core is low-speed only with
no hubs; the full-speed redesign needs a 60 MHz clock F-37 does not leave); an M0S Dock helper (the same flashing
tools); active USB-to-PS/2 dongles (compatibility varies, U). What share of keyboards are low-speed only is U.

#### Developer and bring-up routes (F-41, kept)

**Reviewed 2026-12-19 (Opus, `fpga/DECISIONS.md` F-41; replaces this section's earlier text; the USB parts of it are
superseded by F-42 above).** Nothing here has been
built or tried by this project. Amazon pages refuse automated fetches, so every ASIN and title below comes from web
search results, not from an opened shop page: **price, stock and exact contents are not verified.** Check each page
before buying. Marks: D documented, C consensus (one or more secondary sources agree), U unknown.

**Bring-up order: 1. the Spectrum membrane, 2. PS/2 (3. USB with a host built in the FPGA, dropped for users by F-42; kept as research).** Why, in one line each:
- **Membrane:** no active part, no level shifting, no protocol. F4 part 5 already reads 40 key bits (`keys_n` in
  `fpga/rtl/stock/ts_ports.v`, rows on A8-A15 ANDed, D0-D4); the board only adds a small row scanner that fills
  those bits. It is the stock keyboard. It cannot type the new keys (`$20-$25`), and a 40-year-old membrane may have
  cracked tracks (U for the owner's one), so a second route is kept.
- **PS/2:** the owner has the keyboard and has ordered the socket; one level shifter and four wires. The FPGA needs a
  PS/2 receiver and a scancode-to-matrix table (about 100 to 200 LUT, I). The table also gives the new keys.
- **USB in the FPGA** ([usb_hid_host](https://github.com/nand2mario/usb_hid_host), nand2mario, Apache-2.0, "<300 LUTs,
  <250 registers and 1 BRAM block", a Tang Nano 20K example): a USB-A socket, two resistors, no firmware, and the
  USB-C cable to the PC stays free for loading and the UART readback. Limits (D, its `doc/usb_hid_host.md`): USB
  **low-speed only** (whether a given keyboard is low-speed is U; keyboards with a built-in hub will not work) and a
  **12 MHz clock**, which F5 must find (both rPLLs are taken under F-37; an MS5351 output or a clock enable is U).
  It uses the same two pins as PS/2 and the same key table.

**Not recommended: USB through the onboard BL616 (NextNano's way).** NextNano's USB build writes MiSTle
[FPGA-Companion](https://github.com/MiSTle-Dev/FPGA-Companion) into the BL616 (`bl616_fpga_partner_nano20k.bin` at
`0x00000` and `fpga_companion_TN20k_internal.bin` at `0x40000`, with Bouffalo Dev Cube; NextNano README) and
uses "an active (powered) hub". **Correction to this file's earlier text:** the board's USB-C port is not only a
device port: with that firmware the BL616 is a USB host and passes keys to the FPGA over SPI (C: NextNano, MiSTeryNano,
[NextTang PR 18](https://github.com/jattree/NextTang/pull/18), one keyboard and mouse through a USB-C splitter). What
it costs this project:
- The one USB-C port becomes the keyboard port, so while it is in use there is **no PC link**: no loading, no UART
  readback (`ts_uart_tx`, pin 69, over the BL616's serial port) and no BL616 console for F-37's `pll_clk` setting.
- The design turns the BL616's JTAG pins into SPI, which blocks further loading; to load again you connect the PC
  straight (no hub) and power up holding S2 ([MiSTeryNano releases](https://github.com/MiSTle-Dev/MiSTeryNano/releases), C).
- Board revision matters (3921 or 3923; a shop may not say which). Whether F-37's `pll_clk` setting survives the
  firmware change is U.
- Parts: a hub with power pass-through and a USB-C charger (about 25 to 50, U). The BERLAT hub
  (B0DBTFLPJP) the owner looked at: search results disagree on its power delivery and none says pass-through, so
  it is **not advised** (U). No hub is needed for any recommended route.

**Superseded by F-42 (the Pico bridge takes full-speed keyboards):** the earlier fallback for a full-speed keyboard was a separate BL616 helper, the Sipeed M0S
Dock with FPGA-Companion's `fpga_companion_bl616_m0s_dock.bin` (NextNano README), wired to free header pins by SPI.
It keeps the onboard BL616 and the cable as they are. Wiring and pins not designed (U). Do not buy it yet.

**A USB keyboard into the PS/2 socket through a passive adapter** works only with keyboards built to speak both (C);
use a real PS/2 keyboard for the PS/2 route.

#### Shopping list (Amazon US; two candidates a row, the first is the pick)

| Route | Qty | Pick: ASIN, title (from search results) | Second candidate | For | Not verified |
|---|---|---|---|---|---|
| **end user (F-42)** | 1 | B0BDSRN7S5, "Vis Viva Raspberry Pi Pico H (pre soldered headers) Basic Kit (PICO-H)" (with a micro-USB to USB-A cable for flashing) | B0HF3XPXS6, "EC Buying Pi Pico H RP2040 Board Pre-Soldered Headers for Raspberry Pi"; or B0FGVQPZP6, "Raspberry Pi Pico 2 WH - Pre Soldered GPIO Pin Headers" (RP2350: its build is U) | the keyboard bridge | price, stock, that the board is a genuine Raspberry Pi one, kit contents |
| **end user (F-42)** | 1 | B00LN3LQKQ, "UGREEN Micro USB 2.0 OTG Cable On The Go Adapter Male Micro USB to Female USB ... 4 Inch -1 Pack" | B00NF8MF3E (the same, white) | keyboard or dongle into the Pico | price; a keyboard or dongle with a USB-C plug needs a USB-C to USB-A adapter as well (U) |
| end user (F-42) | | jumper wires: the ELEGOO kit in the "all" row below (3 used, male-to-male into the breadboard) | | Pico to the Tang | |
| no-flash alternative (not the default) | 1 | B0HFC3J9QS, "1Pc CH9350 HID to Serial Module Keyboard Mouse Barcode Scanner Converter" (5 V, USB-A socket, 2.54 mm header, per search text) | B0DQKWMH1K, "Mustpoint Ch9350 Module Hid Keyboard Mouse to Serial Port ..." | the same frames without firmware | DIP switches present, TX level (measure), header pinout |
| no-flash alternative | 1 kit | B072BL2VX1, "ELEGOO 525 Pcs 1/4W Metal Film Fixed Resistor Kit, 17 Values, ±1%" (2.2k and 3.3k, or 1k and 2k) | B072HR25LW (ELEGOO, other listing) | the TX divider if TX is 5 V | that the kit has those values |
| all | 1 | B01EV70C78, "ELEGOO 120pcs Multicolored Dupont Wire 40pin Male to Female, 40pin Male to Male, 40pin Female to Female Breadboard Jumper Wires Ribbon Cables Kit" | B077X7MKHN, "HiLetgo 120pcs/3x40pcs Breadboard Jumper Wires ... Male Female Connectors, 2.54mm to 2.54mm Length 20cm" | every wire below (13 for the membrane, 8 for PS/2, 4 for USB) | price, US stock |
| membrane | 1 pack (uses one 5-way and one 8-way) | B0H6KRRDR8, "AS Axis Spindleon 5 Sets Membrane Connector Sockets 2.54 mm 5 Pin 8 Pin Compatible with Sinclair ZX Spectrum ZX81" (5 x 5-pin and 5 x 8-pin, black, straight) | not on Amazon US: TE Connectivity 5-520315-5 (5-way) and 5-520315-8 (8-way) from Newark, DigiKey or Mouser; or eBay item 253827356916 "Sinclair ZX Spectrum, ZX81 & ZX Spectrum Harlequin Keyboard Membrane Connectors" (UK seller); or Retroleum "Keyboard Parts" 5-way and 8-way | the two tails, no soldering: sockets pushed into the breadboard | price; whether the socket pins are long enough to hold in a breadboard (U; if not, F-F jumpers onto the socket pins) |
| PS/2 | 1 (owner ordered) | B0814LNVK6, "6P 6-Pin PS/2 PC Connector Signals Breakout Board Screw Terminals - Green" (MDFLY; matches the link the owner sent) | B0814K7D7L (same board, gold) | keyboard socket; jumper pins clamp in the 3.96 mm screw terminals | terminal labels |
| PS/2 | 1 pack | B0CL2S9XZN, "SHILLEHTEK IIC I2C Logic Level Converter PRE-SOLDERED Bi-Directional 3.3V-5V 4 Channels" (pack of 1) | B0CRKC2BTY, "AITIAO 10pcs 4 Channels IIC I2C Logic Level Converter PRE-SOLDERED Bi-Directional Module 3.3V to 5V" | CLOCK and DATA between 5 V and 3.3 V, both ways; headers already soldered | that the transistor is a BSS138 with 10 kOhm pull-ups on both sides (the usual design, C; Adafruit 757's page, D for that board, which ships headers loose) |
| USB in the FPGA (dropped by F-42; do not buy) | 1 | B01EWX7Y22, "HQ USB 2.0 Type A Female Connector Breakout Board 2.54mm Header" (MDFLY) | B09N8X9N4Y, "SJZBIN USB 2.0 Breakout Board Adapter 10PCS USB Type A Female Socket Breakout Board 2.54mm Pitch" (VBUS, D+, D-, GND) | keyboard socket | whether the header pins come soldered |
| USB in the FPGA (dropped by F-42; do not buy) | 1 pack (2 used) | B00CVZ4ERW, "E-Projects 10EP51415K0 15k Ohm Resistors, 1/4 W, 5% (Pack of 10)" | B01F06T4RS, E-Projects 15k, pack of 25 | D+ to GND and D- to GND (usb_hid_host's wiring) | price |
| M0S Dock fallback (superseded by F-42; do not buy) | 1 | B0BVZS8H7S, "youyeetoo Sipeed M0S Dock tinyML RISC-V BL616 ... (Bundle B)" | B0BVZXSYSL, "4 Pieces Sipeed M0S Dock ..." | full-speed USB keyboards | contents of the bundle; a USB-C to USB-A OTG adapter is probably also needed (U) |

Already owned, nothing to buy: PS/2 keyboard, breadboard, the board with pins soldered, the 48K case with keyboard
and membrane, the USB-C cable. Power for PS/2 and USB keyboards comes from the board's 5 V pin (the USB-C supply);
the shifter's low side from the board's 3V3 pin. A keyboard's current against the PC port's limit is U (a plain
keyboard is usually well under 100 mA, C).

#### Membrane facts (not re-measured: the mating socket sets pitch and width)

| Fact | Value | Mark, source |
|---|---|---|
| Matrix | 8 rows on A8-A15, 5 columns D0-D4, 40 keys; A8 Caps Shift Z X C V, A9 A-G, A10 Q-T, A11 1-5, A12 0-6, A13 P-Y, A14 Enter L K J H, A15 Space Sym Shift M N B | D: TM (rows on A8-A15) and [Sinclair Wiki, Keyboard](https://sinclair.wiki.zxnet.co.uk/wiki/Keyboard) |
| Pitch | 2.54 mm, both tails | C: TE 5-520315-5/-8 listings ("2.54mm", via [Spectrum for Everyone, Spares](https://spectrumforeveryone.com/technical/spectrum-spares/)), Amazon B0H6KRRDR8, Retroleum |
| Original sockets | Molex 22-02-3053 (5-way), 22-02-3083 (8-way), no longer made | C: Spectrum for Everyone |
| 8-way tail, pins 1-8 | A11, A10, A9, A12, A13, A8, A14, A15 | C: [Smiggy's ZX Spectrum hub](https://smiggy.com/zx-spectrum) pin map, and NextNano's wiring, whose eight row pins (15, 16, 27, 28, 25, 26, 29, 30) run in this order along one header row |
| 5-way tail, pins 1-5 | D0, D1, D2, D3, D4 | C: Smiggy (one source) |
| Which end is pin 1; the names KB1 and KB2 | U: sources name them the other way round from each other, so this file says "5-way" and "8-way" | Smiggy against the service manual's wording |
| Tail width | U, not needed | none found |
| Diodes | on the 48K main board (8, one a row), not in the membrane | C: Sinclair Wiki |

A wire order that is wrong or reversed harms nothing: the membrane is passive, the lines are 3.3 V and the rows are
driven open-drain. It only swaps keys, and the fix is the pin list in the constraints file, not the wiring. F5's
key test shows the matrix on screen, so one typed row finds it.

#### Wiring (pins subject to F5's pin check)

- **Membrane:** the two sockets in the breadboard, one tail in each (contacts towards the socket's contacts), 13
  jumpers to NextNano's pins: 8-way to 15, 16, 27, 28, 25, 26, 29, 30 (A11, A10, A9, A12, A13, A8, A14, A15) and
  5-way to 73, 74, 80, 85, 77 (D0-D4). No power wire. Rows are driven low one at a time and left floating otherwise
  (the membrane has no diodes, so a row driven high could short to a low one through two keys); columns use the
  FPGA's own pull-ups (F-41).
- **PS/2:** breakout +5V to the shifter's HV and the board's 5 V pin, GND to GND, CLK and DATA to HV1 and HV2; the
  shifter's LV to the board's 3V3, LV1 to pin 42 (clock), LV2 to pin 41 (data) (the
  [Z1013 project's](https://github.com/OE4DEA/Z1013-Tang-Nano-20K/blob/main/docs/HARDWARE.md) pins). Never a PS/2 line
  straight to an FPGA pin: they take [3.6 V at most (3.75 V absolute)](https://cdn.gowinsemi.com.cn/DS226E.pdf). Not
  a resistor divider (the Z1013 project's way): PS/2 lines are pulled up, not driven high, so a divider can leave the
  high level too low (about 1.7 V with a 10 kOhm pull-up, computed), and it stops the FPGA sending to the keyboard.
- **USB in the FPGA (dropped for users by F-42; research only):** socket VBUS to 5 V, GND to GND, D+ to pin 41, D- to pin 42, 15 kOhm from each of D+ and D- to GND
  (usb_hid_host's Tang Nano 20K wiring, D). USB signals are 3.3 V, so no shifter. PS/2 and USB share pins 41 and 42,
  so only one of them is wired at a time.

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
