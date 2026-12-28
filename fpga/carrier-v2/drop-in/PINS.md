# Pins

Marks as in [README.md](README.md). Tang numbers are FPGA pin numbers; all are 3.3 V. What sits on each pin was read in Sipeed's schematic (rev 1.22), not checked on our board.

## 1. Pin budget
**If every signal had its own pin**
| Group | Pins |
|---|---|
| Address A0-A15, A7RB | 17 |
| Data D0-D7 | 8 |
| MREQ, IORQ, RD, WR, M1, RFSH, HALT, BUSAK | 8 |
| EXROM, ROSCS, clock | 3 |
| WAIT, NMI, BE, BUSRQ in; INT, RESET both ways (2 each) | 8 |
| Data buffer control | 2 |
| Keyboard 13, joystick strobes 2 | 15 |
| EAR, tape out | 2 |
| Sound to the amplifier | 4 |
| Pico | 2 |
| **Needed** | **69** |

**What the Tang's headers offer**
| Pins | Count | Use |
|---|---|---|
| 15, 16, 27-31, 41, 42, 48, 71-74, 77 | 15 | good (15 and 16 also light an LED: harmless) |
| 80, 85 | 2 | inputs only (card slot DAT2, DAT1; 10k pull-ups) |
| 49 | 1 | slow signals only (backlight switch, 27k pull-up) |
| 51, 54, 55, 56 | 4 | the speaker amplifier |
| 17-20 | 4 | the Tang's lights |
| **Usable** | **26** | |
| 25, 26, 52, 53, 79 | 5 | avoided: HDMI CEC, HDMI hot-plug, HDMI EDID (2), colour LED |
| 75, 76, 86 | 3 | kept clear: the Tang's USB chip |
| **On the headers** | **34** | |

**With the shared bus: 22 used, 4 left for lights.** The good pins are all used. More slow signals can go on latch X (5 free bits) or on further latches (6 strobe codes free) without a Tang pin.

## 2. Pin map
| Use | Pins |
|---|---|
| Shared bus B0-B7 | 27, 28, 29, 30, 31, 16, 15, 77 |
| Strobe code S0-S3 | 41, 42, 48, 71 |
| Strobe, active low | 72 |
| Clock to the edge (inverted CPU clock, 9B) | 74 |
| Bus drivers on, active low | 49 |
| EAR | 80 |
| Pico: to it, from it (through 1k) | 73, 85 |
| Sound | 51, 54, 55, 56 |
| Lights | 17-20 |
| On the module: HDMI, card, S1 | 33-40, 81-84, 88 |

If 85 fails its test, the Pico goes back to 52 and 53, which today's build uses.

## 3. Latches and buffers
Two 74LVC138A decode S0-S3; the strobe's rising edge writes a 74AHCT574, or its low time opens a 74LVC541A.

| Code | Chip | Bits |
|---|---|---|
| 0 | AL | A0-A7 |
| 1 | AH | A8-A12, A13B-A15B |
| 2 | C1 | MREQ, IORQ, RD, WR, M1, RFSH, EXROM, ROSCS |
| 3 | C2 | A7RB, HALT, BUSAK, tape out, data-out enable, INT pull, RESET pull, spare |
| 4 | DO | D0-D7 out |
| 5 | K | keyboard rows A8-A15, each through a Schottky diode |
| 6 | X | joystick strobe 1, strobe 2, light, 5 spare |
| 7 | DI | D0-D7 in |
| 8 | IN1 | KB0-KB4, reset button, 2 spare |
| 9 | IN2 | WAIT, INT, NMI, BE, BUSRQ, RESET, 2 spare |

INT and RESET are pulled low through a 74LVC2G07 (open drain). Pull-ups as on the original (S): NMI 10k, WAIT 1.5k, BUSRQ 1k. The original's RESET (220k, 1 uF) is replaced by the FPGA's pulse and a 10k pull-up. 10k on each data line, so an empty slot reads `$FF`.

## 4. Timing at 1x (C, not simulated)
One Z80 clock = 8 ticks of 35.4 ns. Each operation takes effect at the end of its tick.

| Clock | Opcode fetch | Memory write |
|---|---|---|
| T1 | 0 AL, 1 AH, 2 C1 (M1), 3 C1 (MREQ, RD) | 0 AL, 1 AH, 3 C1 (MREQ), 4 DO, 5 C2 (data on) |
| T2 | 3 IN2 (WAIT, BE), 7 DI | 2 IN2, 3 C1 (WR) |
| T3 | 0 C1 (end, RFSH), 1 AL, 2 AH, 3 C2 (A7RB), 4 C1 (MREQ) | 3 C1 (end), 5 C2 (data off) |
| T4 | 3 C1 (MREQ off) | |

IN1, K and X use free ticks. An added WAIT repeats T2. When DI, IN1 or IN2 is read, the Tang lets go of B0-B7 one step earlier.

## 5. Connectors
**Keyboard, 14-way** (D, 2.4.8), pins 0-13: GND, KB0, KB1, KB2, KB3, KB4, A11, A10, A9, A12, A13, A8, A14, A15. **A9 and A11 may be swapped** ([DESIGN.md](DESIGN.md) section 4).

**Joysticks, 9-pin, male** (D, 2.4.4): 1 up, 2 down, 3 left, 4 right, 6 fire, 7 +5 V, 8 strobe; 5 and 9 open. Directions and fire go through a diode each (anode to KB0-KB4). The FPGA puts fire on bit 7 of the sound chip's port, as in the original.

**Cartridge J4, 2 x 18** (D, 2.4.2). Odd pins on the underside, even on the component side.
| Pins | Signals |
|---|---|
| 1-18 | A14B, +5V, A12, A13B, D0, D7, D1, A0, D2, A1, D6, A2, D5, A3, D3, A15B, D4, MREQ |
| 19-36 | IORQ, A7RB, RD, M1, WR, A8, A7, A9, A6, A10, A5, A11, A4, RFSH, BE, EXROM, ROSCS, GND |

**Expansion P1, 2 x 32, slot at 6** (D, 2.4.1). A = component side.
| Row | Pins 1-32 |
|---|---|
| A | GND, EAR, A7RB, D7, nc, slot, D0, D1, D2, D6, D5, D3, D4, INT, NMI, HALT, MREQ, IORQ, RD, WR, BUSAK, WAIT, BUSRQ, RESET, M1, RFSH, EXROM, ROSCS, BE, **IOA5 (open)**, SOUND (option), GND |
| B | GND, tape out, +15 V, +5 V, nc, slot, GND, GND, clock, A0, A1, A2, A3, A15B, A14B, A13B, A12, A11, A10, A9, A8, A7, A6, A5, A4, nc, **R, G, B (open)**, nc, **VIDEO (open)**, GND |
