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
