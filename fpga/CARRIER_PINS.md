# TS2068 on the Tang Nano 20K: pins for the carrier board

2026-12-22. Numbers are FPGA pin numbers. Every signal is 3.3 V: never put 5 V on a pin. This is what my FPGA build for your board does (made, not yet tried on a board); please do not run my other builds on the carrier.

## 1. Your present board

### H7 (the side with 5V)

| H7 | FPGA pin | Your net | My FPGA build |
|---|---|---|---|
| 1 | 52 | F52 (H4) | free (note 4) |
| 2 | 53 | F53 (H4) | free (note 4) |
| 3 | 71 | F71 (H4) | free |
| 4 | 72 | F72 (H4) | free |
| 5 | 3V3 | not connected |  |
| 6 | GND | GND |  |
| 7 | 79 | F79 (H4) | free (may also drive the Tang's colour LED) |
| 8 | 86 | F86 (H4) | please leave unused (note 2) |
| 9 | 49 | F49 (H4) | free |
| 10 | 55 | F55 (H4) | not used; shared with the Tang's speaker chip |
| 11 | 48 | F48 (H4) | free |
| 12 | 51 | F51 (H4) | output, held low: turns the Tang's speaker chip off |
| 13 | 54 | TOWIFI | Wi-Fi, to the ESP |
| 14 | 56 | FROMWIFI | Wi-Fi, from the ESP |
| 15 | 41 | KBD_NCS | not used |
| 16 | 42 | KBD_MISO | input: USB keyboard, serial from the Zero's GP12 |
| 17 | 80 | KBD_MOSI | not used; shared with the SD slot (note 3) |
| 18 | 76 | KBD_SCLK | not used (note 2) |
| 19 | GND | GND |  |
| 20 | 5V | +5V |  |

### H11

| H11 | FPGA pin | Your net | My FPGA build |
|---|---|---|---|
| 1 | GND | GND |  |
| 2 | 3V3 | not connected |  |
| 3 | 18 | F18 (H4) | output: Tang light (note 1) |
| 4 | 19 | F19 (H4) | output: Tang light (note 1) |
| 5 | 20 | F20 (H4) | output: Tang light (note 1) |
| 6 | 17 | F17 (H4) | output: Tang light (note 1) |
| 7 | 31 | F31 (H4) | free |
| 8 | 30 | F30 (H4) | free |
| 9 | 29 | F29 (H4) | free |
| 10 | 26 | F26 (H4) | free |
| 11 | 25 | F25 (H4) | free |
| 12 | 28 | F28 (H4) | free |
| 13 | 27 | SPI_SDA | clock module, data |
| 14 | 16 | SPI_SCL | clock module, clock |
| 15 | 15 | not connected | free |
| 16 | 77 | not connected | free |
| 17 | 85 | not connected | leave unused: shared with the SD slot (note 3) |
| 18 | 75 | not connected | leave unused (note 2) |
| 19 | 74 | not connected | free |
| 20 | 73 | /RESET | input: reset, with the FPGA's own pull-up |

### Notes

- **Note 1: 17 to 20 are outputs**, for the Tang's own lights. Nothing plugged into H4 should drive them.
- **Note 2: 75, 76 and 86** also go to the USB chip on the Tang (BL616). My build only listens on 76, so the Zero's wire there does no harm.
- **Note 3: 80 and 85** are also data lines of the Tang's SD card slot. My build never drives them, and the Zero should not drive 80 either.
- **Wi-Fi can stay on 54 and 56.** If you move it, please use 74 and 77, not 75.
- **Free on H4 for add-ons:** 25, 26, 28, 29, 30, 31, 48, 49, 52, 53 (note 4), 71, 72 and 79.
- **Note 4: 52 and 53 are also the HDMI connector's DDC (EDID) lines** on the Tang itself, with 2.2k pull-ups and a level shifter: what is on the HDMI cable sees them and can pull them low. Fine for slow or spare use with care; choose another pin first.

## 2. For a future board: matrix keyboard and two joysticks

The real 2068 reads a joystick like an extra keyboard row: the plug's common wire (pin 8) is pulled low only while that joystick is read. Done the same way, a keyboard and two joysticks need 15 pins instead of 23, and everything fits. This is a proposal; it has not been built or tried.

| Use | FPGA pins | Note |
|---|---|---|
| Keyboard rows A8 to A15 | 26, 27, 16, 15, 28, 25, 29, 30 | in that order |
| Keyboard columns D0 to D4 | 73, 74, 80, 85, 77 | in that order |
| Joystick 1 common, joystick 2 common | 31, 49 | plug pin 8 of each joystick |
| Zero, or a Pico W: serial | 71 (to the FPGA), 72 (from the FPGA) | keyboard, and later Wi-Fi |
| Spare for a faster link to it | 52, 53, 48 |  |
| Clock module | 41 SDA, 42 SCL | moved from 27 and 16 |
| Reset button | 79 | moved from 73 |
| Tang speaker | 51, 54, 55, 56 | leave unconnected |
| Tang lights | 17, 18, 19, 20 | leave unconnected |
| Leave unused | 75, 76, 86 | note 2 |

### Joystick plugs (9-pin D)

| Plug pin | Use | Goes to |
|---|---|---|
| 1 | up | D0 |
| 2 | down | D1 |
| 3 | left | D2 |
| 4 | right | D3 |
| 6 | fire | D4 |
| 8 | common | 31 (joystick 1), 49 (joystick 2) |
| 5, 7, 9 | leave unconnected |  |

- **Diodes:** one small Schottky diode (BAT54 or similar) in each of the five direction and fire wires, 10 in all. Anode to the column (D0 to D4), cathode to the joystick. Without them, two directions pressed together cause false keys.
- **About 220 ohm in series** with each wire that leaves the board.
- **No 5 V on the plugs.**
- **Zero or Pico W:** please connect only the pins listed for it, so nothing else drives the FPGA.

## 3. Or an add-on for H4 on the present boards

The same keyboard and joysticks can plug into H4 with these pins. The Tang's own speaker is then off, and two of its lights flicker. Joysticks alone need only the last two lines (7 pins).

| Use | H4 pins |
|---|---|
| Rows A8, A12, A13, A14, A15 | 26, 28, 25, 29, 30 |
| Rows A9, A10, A11 | 31, 48, 49 |
| Columns D0 to D4 | 52, 53, 71, 72, 55 |
| Joystick 1 and 2 common | 17, 18 |

## 4. Questions

1. Which maker or JLC part number is the 3.3 V converter (U1)? The minimum input voltage depends on the maker.
2. Which keyboard should a future board take: a ZX Spectrum membrane (two plugs, 5 and 8 wires), or the 2068's own keyboard (one 14-way plug)? I do not have the wire order of the 2068's plug.
