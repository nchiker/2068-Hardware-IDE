# Design

Marks as in [README.md](README.md).

## 1. The original board and case
| Fact | Mark |
|---|---|
| One main board, held by 3 screws; the case top by 7 screws from below; the keyboard tail pulls out of its connector | S |
| Rear edge, seen from the front, left to right: TV, power, MIC, EAR, monitor, then the expansion edge | S |
| The expansion opening has a removable cover | S |
| Front right of the board is cut away for the cartridge bay; the cartridge socket opens to the front | S |
| Joystick plugs at the left and right edges; switch front left; speaker front left; keyboard connector behind MIC and EAR | S |
| Board about 355 x 142 mm, cut-out about 92 x 43 mm | I: from a photograph, scaled by the 0.1 inch pitch of the edge fingers |
| Heights, hole sizes, screw positions, room under the keyboard | U: [MEASURE.md](MEASURE.md) |

## 2. Tang module or another FPGA
The count is in [PINS.md](PINS.md) section 1.

| Choice | For | Against |
|---|---|---|
| **Tang Nano 20K with a shared 8-wire bus (chosen)** | owned, working, our build as it is; HDMI, card, flash, clocks and loader are on it; replaceable | 13 logic chips; the bus unit is new work; HDMI and card need short leads |
| Bare GW2AR-18 in the EQ144 package | same chip and same 64 Mbit SDRAM inside, **120 I/O** (datasheet DS226): the whole bus wired directly, HDMI and card sockets where we want them | we would have to design and solder flash, clocks, regulators, HDMI and a loader; no stock at the distributors found |
| Tang Primer 20K module | 117 I/O | DDR3 memory instead of SDRAM: our memory system would have to be written again |

The EQ144 chip is the second version, if the first works and more pins are wanted. Nothing here reopens fit or speed (F-181 to F-184).

## 3. The bus
**Idea:** the Tang sends address, control and data one after the other over 8 wires. Latches hold them and give the 2068's bus at 5 V. Buffers bring 5 V signals back at 3.3 V.
- **Out, 5 V:** seven 74AHCT574. They read 3.3 V as high, drive a full 5 V, and may see signals while unpowered.
- **In, 3.3 V:** three 74LVC541A, whose inputs take 5 V.
- **Speed:** a Z80 clock at 1x is 8 machine ticks of 35 ns. One latch is written, or one buffer read, per tick. The busiest clock period needs 5 of its 8 (C; table in [PINS.md](PINS.md)).
- **Room for a cartridge ROM:** about 400 ns from its select, 470 ns from the address (C). The original's own ROMs are 250 ns parts (S).

**How it is used**
| Case | What happens |
|---|---|
| 1x, cartridge or unit fitted | Every machine cycle appears on the bus, as on the original, so units that watch the bus work |
| Above 1x, cartridge | Its accesses run as 1x-long cycles while the CPU waits (allowed: F-181) |
| Cartridge, option COPY | ROM pages are read once into SDRAM (F-223's pages) and run at full speed. Plain ROM cartridges only, not ones with RAM or their own paging |
| Above 1x, expansion unit | Only accesses meant for it are sent. A unit that watches every cycle, uses BE, or needs refresh must run at 1x: a menu setting, **EDGE LIVE = 1x** |

**Port clash to avoid:** the 2040 printer answers every port of the form 1xxx x0xx (D), so `$C1` and `$C3` too, which our storage program uses. Rule: a port our own hardware answers is not shown on the edge.

## 4. The other features
- **Keyboard and joysticks** share the 8-wire bus: row latch K (A8-A15), latch X (two joystick strobes), buffer IN1 (five read lines). The scanner reads 10 rows instead of 8, as in `../../CARRIER_V2_PINS.md`. One Schottky diode per keyboard row, one per joystick wire.
- **The keyboard's row order is in doubt.** The manual (2.4.8) gives plug pin 6 = A11 and pin 8 = A9; the schematic has those two diodes the other way round (CR6 = A9, CR8 = A11). This also touches `../PINS.md`. A meter settles it, and the order is a table in the FPGA, so the board does not depend on it.
- **Joystick plug:** the manual says the ground pin 9 was never connected; the schematic draws it. Leave it open.
- **EAR:** 4 to 10 V in the original (D). Here: 1k load, series resistor, clamp to 0 and 3.3 V, comparator.
- **MIC and tape out:** one latch bit through the original's 680 ohm, 0.1 uF, 0.047 uF (S). The manual asks for 0.15 to 0.67 V.
- **Speaker:** a short lead from the Tang's speaker plug. It is meant for 4 to 8 ohm; at 45 ohm it should only be quieter (about 0.3 W at most, C). Try it.
- **Pico 2 W (optional):** socket near the back left corner, antenna at the case side, two serial wires. Everything else works without it. No USB.

## 5. Getting HDMI and the card out
The Tang's HDMI and card signals are not on its header pins, so both need short leads inside. See [rear.svg](diagrams/rear.svg).

**HDMI**
1. **Printed cover (normal use):** the expansion opening has a removable cover. A printed one in its place carries the HDMI socket, the card slot and a reset button. Keep the original cover.
2. **With a printer or other unit on the edge:** cover off. The lead is a flat ribbon about 11 mm wide and well under 1 mm thick (I) that leaves beside or below the unit's plug.
3. **If there is no gap:** the ribbon goes through the empty TV hole. These leads come apart: ribbon through first, then the socket end is plugged on.
4. **A cut** (HDMI-sized, at the TV hole) only if all three fail.

Our picture runs at about 282 Mbit/s a wire pair (C), slow for HDMI, so a 10-20 cm lead should do. Not tried.

**microSD:** a flat extension lead. First choice the printed cover. Others to check: a vent slot in the cartridge bay, under the door; the channel switch opening underneath. A card is about 11 x 1 mm. The card runs at 7 or 14 MHz; a lead at that speed is not tried.

**The Tang's USB** stays inside. Our build is in its flash; a new build means opening the case (7 screws).

## 6. Power
Drawing: [power.svg](diagrams/power.svg).
- **In:** original adapter, 15 V 1 A nominal, 14.75 to 26 V at the machine (D), 18.8 to 20.4 V measured by others (S). Or a new 12 V 2 A adapter: one owner reports a 2068 running from 12 V (S). It must be **centre negative**; the usual ones are not. A series diode makes the wrong one harmless.
- **5 V:** a 65 V, 2 A converter, so an old adapter's peaks do not matter. The original allowed 1 A for everything (D). What the Tang, Pico and units take is not measured.
- **+15 V on the edge:** the raw supply after the switch, as before, with its own fuse. With a 12 V adapter it is about 11.5 V.
- **3.3 V** for the logic from its own regulator, never joined to a module's.
- **The Tang's USB:** its 5 V pin and USB 5 V are joined on the module. Rule: machine off before a PC is plugged in.

## 7. Protection
- Current limits on dock and edge 5 V; fuses on joystick 5 V and +15 V.
- 33 ohm in every bus wire to dock and edge; 220 ohm in joystick wires; static protection on joystick, EAR and MIC.
- All bus drivers stay off until the FPGA is running (pin 49, pulled high).
- Cartridges and units are changed with the power off, as on the original. A cartridge's +5 V and ground fingers are longer than the rest (D).

## 8. What the FPGA design must change
None of this is designed or sized.
1. **A bus unit:** writes the latches in step with the Z80, reads the buffers, latch strobes from the 112.9 MHz clock.
2. **CPU inputs from the edge:** WAIT, INT, NMI, RESET, BE. BE turns internal memory off for that cycle.
3. **Where a DOCK access goes:** the real slot, or a cartridge file in SDRAM (F-223). A menu choice, SLOT or FILE; then COPY.
4. **Above 1x:** the CPU waits for a 1x-long outside cycle.
5. **Scanner of 10 rows** through the latches; both joysticks connected (now held at "not pressed" in `ts_top.v`).
6. **EAR pin** beside the tape file as a tape source; tape output to a latch bit.
7. **A third pin table and build**, beside the plain board and the carrier.
8. **The boot menu must work from this keyboard**, since S1 is inside. The menu already shows at power on.

All are board matters: programs see stock hardware. The simulator may want SLOT and COPY to match the menu. Changes to the machine go into `docs/LEAPNEXT_CHANGES.md` when built.

## 9. Risks, and the cheap test for each
| Risk | Test first |
|---|---|
| **The board does not fit** (height under keys and rear band, holes) | [MEASURE.md](MEASURE.md), then a cardboard board in the case |
| **The shared bus misbehaves** (noise, timing) | A small test board: Tang, the 12 bus chips, one cartridge socket. Read a cartridge, compare with its known file |
| **HDMI over a flat lead** fails | Buy one lead; use it on today's Tang for an evening, sound too |
| **Card over a lead** fails at 14 MHz | Buy one lead; run today's card checks through it. Then try 7 MHz |
| **Old keyboard tail or contacts are bad** | Meter first. Then wire it to today's build (its 13 matrix pins, 8 diodes). Pin 26 is a doubtful row: `../PINS.md` |
| Pins 80, 85 shared with the card slot | Drive both from a signal while the card is read and written |
| Cartridges or units need more 5 V than allowed | Measure current with a bench supply |
| A unit needs something the edge no longer gives | List the owner's units first; test each at 1x |
| Destroying a good 2068 for parts | Use a dead one, or buy new connectors |

## 10. Order of work
1. Measure the case; beep out the keyboard.
2. HDMI lead, card lead and keyboard on today's Tang (three separate evenings, no new board).
3. FPGA: the bus unit in simulation; first a slow cartridge reader (COPY), then the live 1x bus.
4. Small bus test board with one cartridge socket, then the printer.
5. Schematic, review, layout. Paper print and cardboard fit before ordering.
6. First board in stages: power alone; Tang and HDMI; keyboard, joysticks, sound, tape; dock; edge; Pico last.
7. Printed cover.

Dock and edge use the same chips, so building both costs little more than one. If time is short, test the dock first.

## 11. Not done, and sources
**Not designed or measured:** all of section 8; board outline and heights; currents and heat; radio noise (the original had filters and shields for it); price; whether each real unit works; the printed cover.

**Sources** (web, 2026-12-28)
| Source | Used for |
|---|---|
| Technical Manual, sections 2.1 to 2.4 | connectors, signals, limits |
| Original schematic, drawing 335-B70500 (timexsinclair.com) | diodes, tape parts, pull-ups, speaker |
| Sams Computerfacts CC19 (archive.org, TimexSinclairEphemera) | screws, board photograph, connector places |
| Board photographs (blog.worldofjani.com) | positions, estimated sizes |
| Case photographs and adapter notes (k1.spdns.de) | rear holes, cover, bay, vents, polarity |
| Gowin DS226; Sipeed Tang Nano 20K schematic, rev 1.22 | package and pin counts; what is on each pin |
