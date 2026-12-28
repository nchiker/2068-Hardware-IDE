# Parts

Web search, 2026-12-28. **Checked** = the main figures were read in the maker's data or drawing. **Seen** = figures came from search summaries only. **Choose** = no part picked. No prices compared. Read each datasheet before ordering.

## Modules and leads
| Part | Number | State |
|---|---|---|
| Tang Nano 20K | Sipeed | owned, working |
| Pico 2 W (optional) | 51 x 21 mm, antenna keep-out 14 x 9 mm | seen; not owned |
| HDMI flat lead, about 20 cm, sold in parts: full-size male end, 20-way 0.5 mm ribbon, full-size female end | sold as "FPV" HDMI leads; the end codes (A1, A2 and so on) differ by seller | seen; choose, buy two |
| microSD extension, flat, 10-15 cm | several makers | seen; no trustworthy speed figure |

## Logic
| Job | Part | Number | State |
|---|---|---|---|
| Bus, row and strobe latches | 74AHCT574 | 7 | seen: inputs to 5.5 V at any supply |
| Bus and key inputs | 74LVC541A | 3 | seen: 5 V inputs, safe when unpowered |
| Strobe decoders | 74LVC138A | 2 | seen |
| INT and RESET pull-down | 74LVC2G07 | 1 | seen: 5.5 V outputs |
| EAR comparator | LMV331 | 1 | seen; its open output uses the Tang's 10k on pin 80 |
| Diodes for rows and joysticks | Schottky, BAT54 class | 18 | choose. Not 1N4148: its drop leaves too little margin at 3.3 V (C) |
| 33 ohm resistor packs | | about 12 | choose |

## Power
| Job | Part | State |
|---|---|---|
| Jack, 5.5 / 2.5 mm | CUI PJ-002B class | seen: rated 24 V, an old adapter may go to 26 V; choose one rated higher, height to fit |
| Fuse, series diode, surge diode | 1.5 A class; SS56 (60 V, 5 A); SMBJ28A (clamps at 45 V) | seen; fuse to choose |
| 5 V converter | TI LMR36520 (4.2-65 V, 2 A, output set by resistors) | seen |
| 3.3 V regulator | AP2112K-3.3 (600 mA) | seen |
| Tang feed | TI LM66100 (1.5 A) | seen; add up the Tang's current first |
| Dock and edge 5 V limits | TI TPS2553, 2 | seen |
| Edge +15 V and joystick 5 V fuses | resettable, 30 V 0.5 A; 6 V 0.1-0.2 A | choose |
| Power switch | right-angle toggle or rocker like the original (marked 1.5 A 9 V DC in the photograph) | choose after measuring |

## Connectors
| Job | Part | State |
|---|---|---|
| Keyboard, 14-way, 2.54 mm | TE 6-520315-4 (the manual names 1-520315-4) | seen: listed as active; check contact side and height |
| Cartridge socket, 2 x 18, 2.54 mm, right angle | EDAC 345 series, 36 contacts. 345-036-520-202 is the straight one, out of stock | seen; right-angle type to choose, or taken from a dead board |
| Expansion edge | gold fingers on the board itself, 1.6 mm, bevelled, slot at position 6 | to draw |
| Joystick plugs, male, right angle | DE-9 | choose after measuring |
| EAR, MIC jacks | 3.5 mm mono, height of the original | choose after measuring |
| Tang sockets | two 20-way, 2.54 mm, low | choose |
| Speaker | the original, or a 1.5 inch 8 ohm one | original impedance S |

## If a bare FPGA is used later
GW2AR-LV18EQ144C8/I7: 120 I/O and the same 64 Mbit SDRAM (**checked** in DS226). Mouser lists it without stock; other sellers not trusted without a sample.
