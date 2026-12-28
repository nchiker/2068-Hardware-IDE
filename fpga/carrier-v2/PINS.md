# Proposed pin map (Tang Nano 20K)

**Not tried.** Numbers are FPGA pin numbers. Every signal is 3.3 V: never 5 V on a pin. Today's build is `../PINS.md`.

| Use | Pins |
|---|---|
| Keyboard rows A8-A15 | 41, 27, 16, 15, 28, 25, 29, 30 |
| Keyboard read lines D0-D4 | 73, 74, 80, 85, 77 |
| Joystick 1, joystick 2 common | 31, 42 |
| Keys from the Pico | 71 |
| Network to the Pico, from the Pico | 72, 48 |
| Reset button | 49 |
| Speaker (on the Tang) | 51, 54, 55, 56 |
| Tang lights | 17-20 |
| Keep clear (Tang's USB chip) | 75, 76, 86 |
| Left unused | 26, 52, 53, 79 |
| On the module: HDMI / SD card / buttons | 33-40 / 81-84 / 88, 87 |

80 and 85 are shared with the SD slot: never driven. The clock module moves to the Pico.

## Why these differ from `../CARRIER_V2_PINS.md`
From the review's reading of Sipeed's schematic (distributor copy, rev 1.30); not checked on our board.

| Pin | Was | On the Tang | Risk |
|---|---|---|---|
| 26 | row A8 | HDMI hot-plug, 5.1k to ground | keys may read pressed with the monitor off |
| 79 | reset | colour LED, 5.1k to ground | stuck in reset |
| 25 | row A13 (kept) | HDMI CEC | low |
| 49 | joystick 2 | LCD backlight enable, 27k pull-up | scanning switches the converter; as reset the pull-up suits |
| 52, 53 | network | HDMI EDID lines | tried with one monitor only |

## Joysticks (9-pin D, male on the machine)
1 up, 2 down, 3 left, 4 right, 6 fire to D0-D4; 8 is the common (pin 31 or 42); 5, 7, 9 not connected. A diode per direction and fire (anode to the read line, cathode to the plug), about 220 ohm in each outside wire.

## Keyboard
A diode at every key on our keyboard board (anode to the read line, cathode to the row).
2068 14-way plug (Technical Manual 2.4.8), pins 0-13: GND, KB0, KB1, KB2, KB3, KB4, A11, A10, A9, A12, A13, A8, A14, A15.
**Not settled:** the drop-in design found that the manual and the original schematic disagree on which plug pins carry A9 and A11. Check with a meter (keys A and 1) before using this order.
Also footprints for a Spectrum membrane's 8-way and 5-way. Fit one keyboard at a time.
