# Matrix keyboard and joysticks on a carrier board: proposal (Opus, 2026-12-22)

**A proposal. Nothing here is built or tried.** All pins as they are today: `PINS.md`. Marks: V read in a source, C worked out, I estimate, U unknown.

## 1. The idea: joysticks as two more keyboard rows
- **The real 2068 does it this way (V, Technical Manual 2.1.7 and 2.4.4).** The joystick's common wire (plug pin 8) is not ground: the machine pulls it low only when it reads that joystick, and small diodes keep the lines apart.
- So the two joysticks can share the keyboard's five read lines. Each needs **one more pin**.
- **Matrix keyboard and two joysticks: 15 pins** instead of 23.

| | Read line D0 | D1 | D2 | D3 | D4 |
|---|---|---|---|---|---|
| Keyboard, rows A8-A15 | as the 2068 and the ZX Spectrum | | | | |
| Joystick 1, joystick 2 | up | down | left | right | fire |

Joystick plug (9-pin D, V 2.4.4): 1 up, 2 down, 3 left, 4 right, 6 fire, **8 common**. Leave 5, 7 and 9 unconnected. **No 5 V on the plug:** the FPGA takes 3.3 V only. On the 2068 the plug's ground was not connected either, so joysticks with chips in them never worked there.

**Parts:** 10 small Schottky diodes (5 for each joystick, for example BAT54), each with its band (cathode) towards the joystick and its other end on the read line. Without them, two directions held together would join two read lines and give false keys. About 220 ohm in each wire that leaves the board. The keyboard needs no parts.

## 2. A future carrier: everything fits
The speaker, the Tang's lights and the SD card all keep working.

| Use | Pins | Note |
|---|---|---|
| Matrix rows A8-A15 | 26, 27, 16, 15, 28, 25, 29, 30 | as today, and as NextNano |
| Matrix read lines D0-D4 | 73, 74, 80, 85, 77 | as today, and as NextNano |
| Joystick 1 and 2, common wire | 31, 49 | new |
| Helper board (USB keyboard, Wi-Fi) | 71 in, 72 out; 52, 53, 48 kept for a faster link | the five pins NextNano uses for its helper |
| Clock module | 41 SDA, 42 SCL | moved from 27 and 16 |
| Reset button | 79 | moved from 73; also the Tang's colour LED (I): it may flicker when pressed |
| Onboard speaker | 51, 54, 55, 56 | unchanged |
| The Tang's lights | 17-20 | unchanged |
| Keep clear | 75, 76, 86 | the Tang's BL616 |

- **Keyboard plugs:** NextNano's 5-way and 8-way for a Spectrum membrane. The 2068's own keyboard has one 14-way plug (V, 2.4); **its order of wires is not known here**.
- **80 and 85 are also SD card lines.** NextNano uses the same pins with its card in the slot, and a card in SPI mode ignores them (C). So keyboard and card should work together. **Not tried here.** Both need the FPGA's pull-up when no keyboard is fitted.
- NextNano's matrix version has its Reset and NMI buttons on 52 and 53 and one joystick on 17-20 and 31, wired to ground. That joystick wiring is not the same as this one.

## 3. The boards already ordered: a small add-on on header H4
The matrix keyboard's usual pins are taken there, but H4 has enough others. The onboard speaker must be given up, and two of the Tang's lights would flicker.

| Use | H4 pins |
|---|---|
| Rows A8, A12, A13, A14, A15 | 26, 28, 25, 29, 30 |
| Rows A9, A10, A11 | 31, 48, 49 |
| Read lines D0-D4 | 52, 53, 71, 72, 55 |
| Joystick 1 and 2, common wire | 17, 18 |

Joysticks alone need only the last two lines: 7 pins. This needs its own FPGA build.

## 4. In the FPGA
- The machine already has both joysticks, on the sound chip's port as in the 2068 (V, `ts_ay.v`). The board's top file holds them at "not pressed" (V, `ts_top.v` 123).
- The keyboard scanner reads 8 rows (V, `ts_membrane.v`). It becomes 10; a full scan then takes 0.36 ms instead of 0.29 (C). Small (I: under 40 cells); the release build judges it.
- Stock programs see no change: joysticks are stock 2068 hardware. The simulator already has them.
- **When:** after W1, together with the carrier build, because both change `ts_top.v`.
- Test: the bench presses each direction, pairs of directions, and keys together with a joystick, with and without the diodes.

## 5. USB joysticks
Most people have a USB game pad, not a 9-pin joystick. NextNano takes USB pads through its helper board (V, README). Our helper reads only a keyboard today, and it has one USB port, so a pad beside a keyboard needs a hub. **It needs no new FPGA pins**, only helper firmware and a new kind of message. Not designed.

## 6. What NextNano has on its pins and we do not
| NextNano | Pins | Do we want it? |
|---|---|---|
| Wired joystick (one) | 17-20, 31 | yes: two, as above |
| Two-way link to the helper, with an interrupt line | 52, 53, 71, 72, 48 | ours is one wire, one way. Wi-Fi will need both ways: pins kept |
| Reset button on the header | 52 | the carrier has one |
| NMI button | 53 | no: it is for Spectrum add-ons (Multiface, DivMMC); the 2068 has no such button |
| Second button S2 | 87 | free for a later use |
| USB through the Tang's own BL616 chip | 13, 75, 76, 86, 69 | no: it takes the USB port we load and test through (F-41) |
| Two more lights | 15, 16 | no: keyboard rows here |

Its LCD screen lines are switched off in its pin file. We have on our pins what it has not: the exact 28.224 MHz machine clock (10) and the serial line from the computer (70).
