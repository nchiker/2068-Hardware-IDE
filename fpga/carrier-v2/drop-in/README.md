# Drop-in board for an original TS2068 case

A paper design, 2026-12-28 (Opus). **Nothing here is built, drawn as a schematic, or tried, and no 2068 was measured.** The board takes the place of the original main board and uses the original case and keyboard. No USB keyboard.

Marks: **D** documented (Technical Manual), **S** seen in a source on the web (original schematic, Sams service data, photographs; listed in [DESIGN.md](DESIGN.md) section 11), **C** worked out here, **I** intended or estimated, **U** unknown. No fact here rests on emulators.

## The design in short
- **The Tang Nano 20K stays**, in sockets, with 13 small logic chips that turn an 8-wire bus into the full 5 V bus of the 2068. Without them the Tang is far short of pins: 69 needed, 26 usable. With them: 22.
- **Picture and sound come out over HDMI only.** The socket sits in a printed cover that replaces the removable cover of the rear expansion opening. The case is not cut.
- **Real cartridges and real expansion units** (2040 printer) plug in as before. At 1x the bus runs live, as on the original.
- **The original adapter works**, or a new 12 V one, through the original jack position and switch.
- **Storage is unchanged:** the Tang's own card slot, run by the Z80 (F-182), with a short lead to the outside. **One helper board** at most: an optional Pico 2 W for Wi-Fi (F-183).

## Every feature of the original
| Original | Here | How, or why not |
|---|---|---|
| Keyboard, 42 keys, 14-way tail (D) | **kept** | same connector, one diode per row as on the original |
| Joysticks, left and right (D) | **kept** | same place and wiring; +5 V on pin 7 as before |
| Power switch, left side (D) | **kept** | same kind of switch, in the raw supply as before |
| Power jack, 14-26 V, centre negative (D, S) | **kept** | new 5 V converter on the board |
| Reset | **none on the original** (S: only at power on) | small button in the printed cover; else the power switch |
| Speaker (S: 45 ohm, 1.5 inch) | **kept** | two wires from the Tang's own amplifier: costs almost nothing |
| Sound chip and beeper (D) | **replaced**: in the FPGA | already works, heard over HDMI and speaker |
| EAR (D) | **kept** | comparator; phones and players should work too (I) |
| MIC (D) | **kept** | same filter as the original |
| TV output, channel switch (D) | **replaced by HDMI** | no RF parts; both openings stay empty |
| Monitor output, composite (D) | **replaced by HDMI** | no composite parts |
| Cartridge dock, real cartridges, 5 V (D) | **kept** | same socket, same place, under the door |
| Rear expansion edge, 2 x 32 (D) | **kept**, with exceptions | see below |
| 2040 printer | **kept** (I) | plugs on the edge; has its own 24 V AC supply (S) |
| Case screws, door, vents, badge | **kept** | three board screws (S) |

**Exceptions on the expansion edge:** no RGB and no composite signal (27B-29B, 31B); analogue SOUND (31A) only as an option; a unit that takes over the bus (BUSRQ, 23A) is not served; IOA5 (30A) not connected. RGB adapters therefore do not work; HDMI replaces them.

**New:** HDMI, microSD slot, optional Wi-Fi.

## Files
| File | What |
|---|---|
| [DESIGN.md](DESIGN.md) | Why, the bus, case exits, power, FPGA changes, risks, order of work, sources |
| [PINS.md](PINS.md) | Pin budget, pin map, latches, timing |
| [PARTS.md](PARTS.md) | Parts with numbers |
| [MEASURE.md](MEASURE.md) | What the owner must measure before any layout |
| [block](diagrams/block.svg), [power](diagrams/power.svg), [placement](diagrams/placement.svg), [rear](diagrams/rear.svg) | Drawings |
