# F7 ROM sets: FPGA note (ours, MIT)

Marks: V measured, D documented, C consensus or arithmetic, I our choice, U unknown. Measured Gowin figures live only in the F7 row of
`budget-by-module.md` (F-66); this note links to it.

## SD pins (part 0, 2026-12-19)
| Source | Reading | Mark |
|---|---|---|
| NextNano `source/nextNano.cst` (read only, lines 36-46, plus a commented older copy at 26-33) | `SD_SCK` 83, `SD_MOSI` 82, `SD_CS` 81, `SD_MISO` 84; `SD_D1` 85 and `SD_D2` 80 also listed | C |
| Sipeed Tang Nano 20K schematic / wiki | not reached: the wiki page (`wiki.sipeed.com/hardware/en/tang/tang-nano-20k/nano-20k.html`) gives no SD pin table (the pin diagram is an image; the schematic is a linked file not served by the fetch tool) | U |
Result: the NextNano reading (C) stands: CS 81, MOSI 82, SCK 83, MISO 84 (CLK, CMD, DAT0, DAT3 of the slot in SPI mode). 80 and 85 stay membrane
columns. The gap (no schematic read) goes in the end review's list; tonight's board checks do not use a card.

## ts_spi (part 1)
In the FPGA: an 8-bit shift register and receive register, a 6-bit half-period counter, a 4-bit half-period index, CS, FAST, BUSY flags, one MISO input register, 4 pins (CS 81, MOSI 82, SCK 83, MISO 84); all in clk_mach.
Cells and slack: measured in part 3's Gowin trial, in the F7 row of `budget-by-module.md` (F-66); before it only the brief's guess (I). For comparison NextNano's SPI master is 32 LUT + 30 registers (V, theirs).
Bench (`fpga-spi`): 256 random bytes at each speed: SCK period 4 and 72 clocks, BUSY exactly 32 and 576 clocks, 8 rising edges, MOSI changes only at falling edges; start-up of 4.1 against the C++ card model (`sd_card_model.h`) with response delay 0 and 8 bytes; SDSC v1, no card, never ready, error token. The bench's `--plant edge` makes the card's MISO arrive one bit late once FAST is set (the brief's PLANT_EDGE, read as a bit-late stream because a one-clock delay after the falling edge does not change what a rising-edge sample sees).
