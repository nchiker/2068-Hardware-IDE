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

## Boot program size and the load-time arithmetic (part 2)
- **Image:** `fpga/boot/boot.asm`, 5,571 bytes of the 6,144 of F-73 (3 block RAMs), font included. FAT16 is in: its code and strings cost 296 bytes (V, listing difference of the FAT16 edit; the rule was under 300). The first FAT32-only image was 5,275 bytes (stuck page `fpga/stuck/F7-1.md`).
- **Arithmetic (I, written from the listing's instruction T-states after the first image's measured 5,165,401 T for LNXTEST had been seen, so it is not a blind prediction):** the sector loop is `OUT (C),D` 12 + `IN A,(C)` 12 + `OUT (n),A` 11 + `DJNZ` 13 = 48 T a byte, 24,566 T for 512 bytes. Around it a sector costs about 3,900 T: the command (CS, 7 transfers at about 71 T, 6 command bytes at 97 T, R1 polls (NCR + 1) x 107 T, the token polls, the two CRC bytes, release), the address build, and, because the card images use 1 sector a cluster, one FAT step and cluster-to-sector (about 1,350 T) every sector, plus a FAT sector read every 128 clusters (about 200 T amortised). So about **28,700 T a sector**. A load adds the final clear of display RAM (16,384 x 21 T = 344,064 T) and about 120,000 T of folder scans. LNXTEST (160 sectors) predicts 5,056,000 T (1.43 s); LEAPV2 (48 sectors) predicts 1,842,000 T (0.52 s). The JS bench measures 5,182,129 and 1,817,909 (V, one run each), +2.5% and -1.3%.
- With a card whose clusters hold more sectors the FAT step is paid less often; the figures above are for the test images (spc 1), the slowest layout.
