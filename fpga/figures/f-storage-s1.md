# Storage S1: the card write check

**Nothing has been written to any real card. The check has run only on the two card models. Not tried on the board. Not tried on a Pi 400.**

The program is `fpga/store/card-check.asm`, a boot image in place of the boot program. **Since the S2 review it needs a bitstream with the CRC in `ts_spi`: rebuild it (step 3) before any new run.** It answers: how long does this card stay busy after a write, and are the bytes right?

## Morning steps

The card in the Tang may be used: the owner said on 2026-12-23 that everything on it may be lost. It must be FAT32 (or FAT16) with at least 17 MB free.

1. **On the PC**, in this worktree (or in the main checkout after the merge):
   `node tools/fpga-write-test.mjs ~/Downloads` makes `WRITE.TST` (16 MB).
2. Take the card out of the Tang, put it in the PC, copy `WRITE.TST` to the card's **root**, eject, put it back in the Tang.
3. Monitor on the board's HDMI, the USB keyboard on. Load the build into RAM (not into flash):
   `openFPGALoader -b tangnano20k out/fpga/build/ts_cardcheck/impl/pnr/ts_cardcheck.fs`
   (made by `node fpga/build/build.mjs ts --card-check`).
4. The screen shows the card, the start-up time and `WRITE.TST OK: 16MB UNBROKEN`, then `PRESS Y TO WRITE TO IT`. Press **Y**. `CRC OK` appears after it: the card has refused a block sent with a wrong CRC.
5. Three write tests of 1,000 sectors each, then the read back. This takes a few minutes on a slow card. **Photograph the screen** when it stops at `PRESS RESET; OR SPACE TO GO ON`.
6. Reset test: while that line shows, the program writes one sector over and over. **Press the S1 button briefly** (under 2 s; a long press is the menu). The program starts again (it must not stop with `NO CARD`) and prints `RESET TEST: SECTOR WHOLE 55` (or `AA`), or `MIXED`. **Do this 10 times or more** (press Y and wait for the reset line each time): a press can fall anywhere in a sector. Press **Y** again; the three tests run again. At the reset line press and hold **SPACE** until the next line appears (the program looks at the keys between two writes).
7. `PULL CARD OUT, THEN PRESS P`: pull it, press **P**. Then `PUT CARD BACK, THEN PRESS I`: put it back, press **I**. Nothing is written after the card was pulled. **Photograph the screen again.**
8. Optional: card in the PC, `node tools/fpga-write-test.mjs --check /path/to/card/WRITE.TST`. It must say `PASS`. Then delete `WRITE.TST`.
9. Reload the usual build (or switch the board off and on).

## What a pass looks like

- No line that starts with `STOP:` (red, at the bottom). The last line is `DONE. PASS IF NO RED LINE`.
- `READBACK BAD: 0`.
- `CMD13 ... AFTER 0000`.
- `RESET TEST: SECTOR WHOLE`. `MIXED` is a finding for the Opus reviewer before S5 (brief 13.1), and so is any count under `250` MS above 0 on an SDHC card.
- `STATUS WHEN OUT` and `WHEN BACK`: whatever the card says is the result (the models answer `FFFF`), then `SAME CARD ID`.

The lines of a write test: `SEQ MIN a TYP<b MAX c` in milliseconds, and `OVER 2 10 50 250MS: n n n n` (how many writes were longer). `SEQ` is one after another, `SCAT` scattered, `ALT` back and forth between two far places. `READ` is the delay from a read command to its data. `TYP` is the upper end of the power-of-two bucket holding the middle value, so it can print above `MAX`. Times are loop passes (89 T a write pass, 92 T a read pass at 3.528 MHz) shown as passes/40, about 1% out; 255 ms or more prints as 255.

## Stops

| Line | Meaning |
|---|---|
| `STOP: NO WRITE.TST` / `NOT 16MB` | step 1 or 2 again |
| `STOP: WRITE.TST IN PIECES` | the card's free space is broken up: format it FAT32 on the PC, copy `WRITE.TST` first, then the `ROMS` folder again (`tools/fpga-card.mjs`) |
| `STOP: CARD HAS NO CRC` / `CARD TAKES A WRONG CRC` | this card cannot be written safely: the driver would treat it as read-only |
| `STOP: SECTOR HAS NO MARK` | the sector the program meant to write is not the file's. Nothing was written. Tell the builder |
| `STOP: WRITE REFUSED`, `BUSY OVER 1 S`, `BAD STATUS`, `CARD READ ERROR` | the card's answer; photograph it (the four hex digits after the line are the command's answer and the data response) |

## The locks against writing in the wrong place

1. The owner gives a card that may be lost.
2. Without `WRITE.TST`, exactly 16 MB in one unbroken run of clusters, nothing is written.
3. Before the first write to a sector it is read and must carry the mark and its own number; what is written keeps both.
4. After **any** answer that is not as expected the program stops and writes nothing more. This is stricter than the brief's "check all locks again". The card's ID is compared before every phase.

## What is different from the brief

- The results go to the monitor only, not into the debug report (a boot image has no way to write there).
- "Usual" is shown as the upper end of a power-of-two bucket, not the exact middle value.
- The chain check of `WRITE.TST` takes some seconds on a card with small clusters.

## Tested on the models (`tests/fpga-store-card.mjs`)

JS card: the full run of 3,000 writes; FAT16, a partition table, a card without block addressing, 8 bytes before the answer, 250 ms busy; no card, a card that does not start, no file, a short file, a file in pieces, the data start wrong by one cluster (planted), busy for ever, write refused (CRC and write error), command refused, bad status, power cut after a write, read error, torn sector, card pulled during the tests, another card after the pull-out, the reset button in the middle of a sector's data. No sector outside `WRITE.TST` was written in any of them. The bit-level C++ card: the exchanges of ten of these runs replayed, every byte the same. The C++ card was not driven by the RTL.

## Since that run (S2 review section 5; on the card models only, not on the board)

CRC is switched on after start-up and every block carries its CRC16; the first write is a proof with a wrong CRC; a start-up that gets no answer to CMD0 ends a cut block and tries again; a sector without its mark now reads MIXED. On the model, which now keeps an unfinished block over CS as the card did, a reset at bytes 0, 10, 300, 345, 500, 513 of a block and before the token each leaves the old sector whole. **Still to do on the board: the reset test, 10 presses or more.**

## Board run, 2026-12-24 (owner at the monitor; fresh 29,818 MB card, maker C4, FAT32)

- WRITE.TST OK: 16MB UNBROKEN. The bitstream needed a build fix first (--card-check had put the normal boot program in; commit e8f3eb1).
- Writes, ms (min / usual at most / max; counts over 2, 10, 50, 250 ms): sequential 0.7 / 1.5 / 16.1; 51 1 0 0. Scattered 0.7 / 1.5 / 3.4; 50 0 0 0. Back and forth 0.5 / 0.7 / 12.7; 26 1 0 0. Read delay 0.2 / 0.3 / 0.4. Read back: 0 bad. CMD13 after: 000 as typed by the owner.
- Fault found: after S1 in the middle of a write the program said STOP: NO CARD 0000: the card still waits for the rest of the block, so CMD0 in SDINIT gets no answer. A reset during a write leaves the card unreachable until it loses power. Fix before S5 (the boot program too: shared SDINIT).
- After a power cycle: RESET TEST: SECTOR WHOLE 55.
- Not done: the pull-out test (the card cannot be pulled with the USB cable in), the reset test with SPACE, the check on the PC.
