# Opus review, 2026-12-28

A summary. The review read the repository and searched; it ran and built nothing. Schematic claims come from a distributor's copy of Sipeed's schematic.

**Verdict:** the concept is sound (Tang module, one Pico 2 W, matrix to the FPGA, one board for two cases); not ready for a schematic.

| # | Finding | Taken into the design |
|---|---|---|
| 1 | An ideal diode does not stop carrier power reaching a PC through the Tang | yes |
| 2 | Pins 26, 79, 25, 49 have parts on them | yes, new pin map |
| 3 | Move the network off the HDMI EDID pins 52, 53 | yes |
| 4 | Pico USB: cable to the hub, power through VSYS | yes |
| 5 | Hub faults are mostly software (TinyUSB issue 4414, fix PR 4458; 2517 and 2556 open) | yes |
| 6 | 5.1k on the USB-C CC pins; 3 A is all used by four full ports | yes |
| 7 | Do not move storage to the Pico; add an extra volume | yes |
| 8 | Tang's HDMI straight out the back, no extension | yes |
| 9 | One board needs rear sockets grouped; fix the outline first | yes |
| 10 | A diode at every key, or joystick directions read falsely | yes |
| 11 | The 2068 keyboard plug order is in the Technical Manual 2.4.8 | yes (checked in the manual) |
| 12 | Prototype keys with tactile switches; custom silicone too dear | yes |
| 13 | Add speaker, protection parts, power light, test points | yes; updating the Pico without opening the case is not designed |
| 14 | Antenna placement; a 258 mm case part is too big for a 256 mm printer | yes |
