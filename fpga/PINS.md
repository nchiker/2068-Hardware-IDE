# Pins of the FPGA (Tang Nano 20K)

**To send to the carrier's designer: `CARRIER_PINS.md`** (the same facts, by the carrier's connectors, without NextNano).

The pins our build uses, and what the friend's carrier board needs. **The build's own list is `fpga/boards/tangnano20k/pins.mjs`; if this page differs, that file is right.** Numbers are FPGA pin numbers, as on Sipeed's pin diagram. All signals are 3.3 V: **never put 5 V on a pin.**

Checked 2026-12-22 against `pins.mjs`, NextNano's pin file and the carrier's schematic. "Carrier build" is `node fpga/build/build.mjs ts --carrier` (`PICO_BRIDGE.md`, carrier section; not tried: no carrier board seen): our other builds must not run on the carrier.

## 1. On the board itself (not on the pin headers' free pins)
| Pin | Direction | Use |
|---|---|---|
| 4 | in | 27 MHz crystal |
| 10 | in | 28.224 MHz machine clock (from the MS5351 clock chip) |
| 33-40 | out | HDMI connector: clock 33, 34; data 35-40. Picture **and sound** |
| 69 | out | serial to the computer, through the Tang's USB (debug builds; the release build holds it at 1) |
| 70 | in | serial from the computer, through the Tang's USB (debug builds only) |
| 81, 82, 83, 84 | out, out, out, in | microSD slot: CS, MOSI, SCK, MISO |
| 88 | in | button S1: reset; held long: the menu |
| in the chip | | SDRAM: no pins of its own to wire |

## 2. The two pin headers, from the HDMI end to the USB end
**Pins 52 and 53 are also the HDMI connector's DDC (EDID) lines** (EDID_DAT and EDID_CLK), with 2.2k pull-ups and a level shifter to the connector (Opus review,
2026-12-26, from the board's schematic; not measured here). So whatever is on the HDMI cable can see the network line's traffic on them and can pull them low. Our
build does not read EDID. Not tried with the two wires on.

### Side with the 5V pin
| # | Pin | Our build today | NextNano | Carrier board | Carrier build |
|---|---|---|---|---|---|
| 1 | 52 | **out: network line to the Pico (GP9)** | helper board (matrix version: Reset) | header H4 | not used |
| 2 | 53 | **in: network line from the Pico (GP8)** | helper board (matrix version: NMI) | header H4 | not used |
| 3 | 71 | **in: USB keyboard from the Pico** | helper board | header H4 | free (the keyboard moves to 42) |
| 4 | 72 | free | helper board | header H4 | free |
| 5 | 3V3 | | | not connected | |
| 6 | GND | | | GND | |
| 7 | 79 | free | not used | header H4 | free (also the Tang's colour LED, I) |
| 8 | 86 | free, kept clear | the Tang's BL616 | header H4 | keep clear |
| 9 | 49 | free | not used | header H4 | free |
| 10 | 55 | **out: speaker amplifier, LRCK** | the same | header H4 | not driven |
| 11 | 48 | free | helper board | header H4 | free |
| 12 | 51 | **out: speaker amplifier on/off** | the same | header H4 | out, held low (amplifier off) |
| 13 | 54 | **out: speaker amplifier, data** | the same | Wi-Fi RXD | out: Wi-Fi, when it is designed; until then not driven |
| 14 | 56 | **out: speaker amplifier, BCLK** | the same | Wi-Fi TXD | in: Wi-Fi |
| 15 | 41 | free, kept for PS/2 | not used | Zero GP13 | free |
| 16 | 42 | free, kept for PS/2 | not used | Zero GP12 | **in: USB keyboard** |
| 17 | 80 | **in: matrix column D2**; also the SD slot's DAT2 | the same | Zero GP11 | input only, with pull-up |
| 18 | 76 | free, kept clear | the Tang's BL616 | Zero GP10 | input only |
| 19 | GND | | | GND | |
| 20 | 5V | | | 5 V | |

### The other side
| # | Pin | Our build today | NextNano | Carrier board | Carrier build |
|---|---|---|---|---|---|
| 1 | GND | | | GND | |
| 2 | 3V3 | | | not connected | |
| 3 | 18 | **out: LED 3** | LED (matrix version: joystick right) | header H4 | the same as today |
| 4 | 19 | **out: LED 4** | LED (matrix version: joystick up) | header H4 | the same |
| 5 | 20 | **out: LED 5** | LED (matrix version: joystick left) | header H4 | the same |
| 6 | 17 | **out: LED 2** | LED (matrix version: fire) | header H4 | the same |
| 7 | 31 | free | matrix version: joystick down | header H4 | free |
| 8 | 30 | **out: matrix row A15** | matrix version: the same | header H4 | free |
| 9 | 29 | **out: matrix row A14** | the same | header H4 | free |
| 10 | 26 | **out: matrix row A8** | the same | header H4 | free |
| 11 | 25 | **out: matrix row A13** | the same | header H4 | free |
| 12 | 28 | **out: matrix row A12** | the same | header H4 | free |
| 13 | 27 | **out: matrix row A9** | the same | clock module SDA | clock module, when it is designed; until then not driven |
| 14 | 16 | **out: matrix row A10** | the same | clock module SCL | the same |
| 15 | 15 | **out: matrix row A11** | the same | not connected | free |
| 16 | 77 | **in: matrix column D4** | the same | not connected | free |
| 17 | 85 | **in: matrix column D3**; also the SD slot's DAT1 | the same | not connected | input only, with pull-up |
| 18 | 75 | free, kept clear | the Tang's BL616 | not connected | keep clear |
| 19 | 74 | **in: matrix column D1** | the same | not connected | free |
| 20 | 73 | **in: matrix column D0** | the same | reset button | in: reset, with the FPGA's pull-up |

Matrix rows are only ever pulled low or let go, never driven high. "The same" for the matrix means NextNano's matrix version.

## 3. Rules
- **13, 75, 76 and 86 also go to the Tang's onboard BL616 chip.** NextNano talks to it there. We leave them alone.
- **80 and 85 are also SD card lines (DAT2, DAT1).** They stay inputs with the FPGA's pull-up, never driven: NextNano holds them high the same way. A card in SPI mode ignores them, so a matrix keyboard and a card should work together, as in NextNano; not tried here.
- **Header H4 on the carrier: 17-20 are our LED outputs.** Do not connect anything that drives them.
- **Free for additions on the carrier build:** 15, 25, 26, 28, 29, 30, 31, 41, 48, 49, 52, 53, 71, 72, 74, 77, 79.
- **If the carrier's Wi-Fi is moved off 54 and 56: 74 and 77.**

## 4. Not given a pin yet
**Proposal for a matrix keyboard and two joysticks on a carrier: `CARRIER_V2_PINS.md`.**

Joysticks, PS/2 (41 and 42 were kept for it; the carrier uses both), a matrix keyboard on the carrier, a tape input, button S2 (pin 87).
