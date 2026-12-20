# NextNano and our design side by side (2026-12-19)

Both run on the same board (Tang Nano 20K, GW2AR-18) and both do the same basic job: a Spectrum-family machine with a picture and sound out of the HDMI socket. Marks: **V** measured (Gowin 1.9.11.03, one build, one seed); **E** estimated; **U** unknown. NextNano's figures are from `fpga/figures/nextnano.md` (F1). Ours are from `fpga/figures/tangnano20k.md`, `stock.md` and the F6 Gowin trial in `test-pattern.md`/`tangnano20k.md`. Not strictly comparable: NextNano is a Spectrum Next (more machine than a stock 2068) and its sprites and RAMs use many distributed RAM16 blocks (Gowin counts each as 6 logic cells).

## Whole design
| | NextNano (V) | Ours: stock 2068 on the board, F5 (V) |
|---|---|---|
| Logic cells | 14,363 (11,643 LUT4 + 1,454 ALU + 6 x 211 RAM16) | 7,257 to 7,344 |
| Registers | 5,778 | 4,009 |
| Block RAM | 36 of 46 | 26 of 46 (12 for the ROM) |
| Chip use | 85% of slices | DVI build 48% (5,012 of 10,368 slices); with HDMI sound 58% (5,965) |
| Worst setup slack | 0.727 ns (a half-cycle path at 28.125 MHz) | 1.174 ns (clk_sd / clk_mach) |
| Machine clock | 28.125 MHz | 28.224 MHz exactly (MS5351 on pin 10) |

## HDMI with sound
| | NextNano (V) | Ours, F6 (V for the trial) |
|---|---|---|
| Whole HDMI block | 822 LUT + 86 ALU, 518 regs, 0 BRAM | ts_hdmi plus the crossing about 1,485 cells with its three TMDS encoders (trial) |
| Part that is HDMI sound and packets | data encoder 541 + 26, 450 regs | **in the machine (V, F6 part 4): +1,337 cells and +725 regs over the DVI build, 0 BRAM** (8,661 against 7,324 cells; includes the HD report line); where it goes: ts_hdmi alone 1,072 cells (the FIFO read 4 at a time is 4 copies, 192; 5 ECC blocks), report fields +144 cells +273 regs, doubler +22, TMDS +26, noise about +50; slack 1.338 ns, spare about 5,700; the test-pattern builds' +660 to +700 is not a cost figure (the tone's constant bits shrink the module to 567 cells) |
| Audio | 48 kHz (CTS 28,125, N 6,144) | 44.1 kHz exact (N 6,272, CTS 31,360) |
| Licence | non-commercial (Spirkov): not usable by us | ours, MIT |
| Fmax of the pixel clock | 112.99 MHz in the design | 63.4 MHz in the machine with HDMI (needs 28.225); 70 to 83 MHz in the test builds |
| On a screen with sound | not tried by us (we built it only for figures) | modes 2 and 5 tone patterns heard on one monitor (V, owner); the machine itself heard (V, owner, 2026-12-19: tape loading tones and Hangman over HDMI, picture and sound correct; low tone left, high tone right in the tone patterns) |

## Our planned extras against NextNano's blocks (V on the NextNano side)
| Our idea | NextNano block | Cost there (LUT + ALU, regs) | Ours |
|---|---|---|---|
| Faster Z80 | Z80N | 3,294 + 141, 418 regs, 1 multiplier | T80 as used: 2,472 cells (F2), already in the 7,257 |
| Sprites | Sprites | about 2,213 cells with RAM16, 13 BRAM | not built (E 1,800 to 3,200 in the study) |
| Second AY / more sound | Turbosound, 3 AYs | 1,414 + 204, 905 regs (one AY 415 + 37) | JT49 x1 in the stock machine (F4) |
| DMA | DMA | 580 + 23, 228 regs | not built |
| Second video layers | Tilemap, Layer 2 | 124 + 78 and 116 + 30 | not built |
| Copper-like tricks | Copper | 39 + 8, 2 BRAM | not built |
| Memory | SDRAM controller | 454 + 117, 571 regs | our controller, in the 7,257 |
| USB keyboard | USB HID path | 343 + 128, 426 regs | Pico bridge (not written): E 150 to 400 cells (F-42) |

Reading it: our stock machine plus HDMI sound is **8,661 cells (V, F6 part 4)**; the space left for new hardware is about 5,700 (C, from 14,400 usable minus that). NextNano's sprites, DMA and three AYs together cost about 4,200 on their side. The same function in our design may cost more or less; fill the "Ours" column only when the block is built.
