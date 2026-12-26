# Files from the PC to the card (design note, 2026-12-25)

Owner: "can we build a way to get files from the PC to the SD card in the tang so we don't have to move it back and forth". Built on branch `send-wt`. Bench only until the board has been tried (tests `fpga-send`, `fpga-send-rtl`, `fpga-send-machine`).

## Use
The board on the boot menu (S1 held 2 s), the USB cable as it is. On the PC:

    node tools/fpga-send.mjs game.tap rom.dck              # .tap to TAPES, .dck to CARTS, others to FILES
    node tools/fpga-send.mjs HOME.ROM --to ROMS/MYSET      # any folder (created if missing); 8.3 names
    node tools/fpga-send.mjs long-name.tap --as LONG.TAP
    node tools/fpga-send.mjs --list [FOLDER]
    node tools/fpga-send.mjs big.tap --baud 460800         # faster, if the link carries it

No key is pressed on the machine: the menu hears the tool. The menu then rescans the card. Any key on the send screen goes back to the menu. Needs node and sjasmplus. The tool ends with 0, or 1 and a message.

## How
* **The release build reads pin 70 and drives pin 69 again, but only in boot mode.** New block `ts_send` (UART, 2K receive FIFO, CRC-32): ports `$D1 $D3 $D5 $D7`, decoded only while the boot latch is open. A program on the 2068 cannot see it; stray bytes while a program runs are dropped (the FIFO is held empty). This is no developer frame and loads nothing into the running machine.
* **The boot program holds only a small loader.** It polls the port in the menu; the tool sends its program (`fpga/send/send.asm`, 7 KB) with a CRC-32, the loader checks it (12 KB at most) and calls it at `$8000`. The boot image (with main's cartridge menu) is 8,106 of 8,192 bytes, so the program does not fit there, and the card needs no new file. The tool and the program are always the same version.
* **Protocol:** stop and wait, 1 KB blocks, every frame both ways has a CRC-32 (computed by hardware); a bad or missing frame is sent again (8 tries).
* **Baud:** 115200. With `--baud 460800` both ends switch; if the link does not carry it, in either direction, both come back to 115200 by themselves (the board after 4 s of nothing but noise). Whether the board's USB serial chip carries 460800 is **not tried**.

## Speed (bench: the real programs on the JS Z80 with a timed model of the line; not measured on a board)
| 100 KB file | time | rate |
|---|---|---|
| 460800 baud (`--baud 460800`) | about 5.5 s (data 3.5 s, verify and close 1.8 s) | about 18 KB/s |
| 115200 baud (default) | about 11.5 s | about 9 KB/s |

Connecting (the menu hears the tool, the program is sent) takes about 1.2 s once per run. 16 KB at 460800: 1.6 s. The card model answers at once, so a slow card adds to these.

## The card stays good
The file's data goes into free clusters that nothing refers to. After the last block the program reads every sector back and compares the CRC-32 of the whole file with the PC's. Only then: the FAT (both copies, each sector read back), the directory entry (one sector write: the switch from old to new), the old chain freed, FSInfo. A cut at any time leaves the old file whole or the new one whole; at worst some lost clusters or FAT copies that differ, which a disk check mends. A full card, a write-protected card, a folder or read-only file in the way, a name that is not 8.3: refused, nothing changed. FAT sectors are read against their second copy before they are changed; a card without two FATs is not written to. Reading has no CRC check (as in the boot program), hence the double reads and the read-back: a folder's chain is followed only through FAT sectors that match their second copy, a folder grows only from a cluster that ends its chain, and a name already there is never added again. If the card errs after the new file is in place (freeing the old one, FSInfo), the send is reported saved, with a warning to run a disk check.

## Limits
8.3 names only (long names already on the card are kept and matched by their short name). At most 4,096 clusters a file (2 MB at 512-byte clusters, 16 MB at 4 KB). Folder depth 4.

## In the FPGA
`ts_send`: an 8N1 receiver and transmitter with a divisor register, one block RAM (2,048 x 8), a byte-parallel CRC-32. It takes one block RAM. Release build with it, 2026-12-26 (Gowin): 38 of 46 block RAMs, worst setup slack 1.195 ns (machine clock, T80's multiplier to the memory port's byte register; clk_sd reaches 135.98 MHz of 112.89 needed), worst hold slack 0.079 ns, no violations (the rule is at least 0.3 ns setup). The first build with this block had 0.241 ns in the SCLD 2 engine's write-enable path (`scld2_ebuf`); the enables of the line being written are now copied onto the SDRAM clock first. No outside part: the board's USB serial chip (BL616) is already wired to pins 69 and 70.

A port whose byte changes when it is read (the received bytes at $D1, the CRC at $D5) steps at the next I/O cycle, never at `io_rd_take`: T80 samples the byte after it. The first build stepped the CRC at the take, so the menu read every byte of its check one place on, refused the program and sent nothing back. The unit bench had sampled before the take; `fpga-send-machine` runs T80 and the real boot ROM.
