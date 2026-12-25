# What is left: plans for the items that had none

Opus, 2026-12-24. On paper only: nothing here was built, run or measured. Not tried on a Pi 400.
Marks: **R** read in a source or a measured record, **C** computed from R, **E** estimated, **U** unknown. "Lab" = the simulator. By F-66 no E figure says that something fits; release builds decide.

Read from the branches as committed today: `store-wt` 5a8f2d9 (storage step B), `r2-wt` 20b25a3 (sprites). Neither is merged.

**Owner, 2026-12-24: "I'll go with your recommendations".** Agreed: the order below; a Pico 2 W (check sizes when buying); the carrier Tang keeps our build in flash; the Wi-Fi password may be plain text in a file on the card. Enter them in `DECISIONS.md` with the next merge (F-215 to F-217 are on the sprites and storage branches).

**Changed 2026-12-24 (owner: LeapNext is ready for the drawing commands):** item 12, drawing commands G1-G4, is moved up and started now, on top of sprites.

## 1. Order for everything left

| # | Item | Plan | Why here |
|---|---|---|---|
| 1 | **Sprites:** merge, then the board | built (R2, F-215); `$84` left out | done but for the merge and the owner's look |
| 2 | **Storage B on the board, then C (one file open for writing)** | `STORAGE_REDESIGN.md` 7 | running now |
| 3 | **Second AY and new keys** | part B below | LeapNext's `PLAY` is silent without it, and its editor already reads the new keys (R). Can run beside storage C, which is mostly Z80 code |
| 4 | **Several files open for writing** | part A | straight after C, same builder, while the code is fresh |
| 5 | **Storage D: works without the PC** | `STORAGE_REDESIGN.md` 7 | the release and carrier builds have no `c:` before this |
| 6 | **Faster scroll with a window open** | part C | engine only; may run beside 4 or 5 |
| 7 | **Carrier board** | part D | new build in the first week of January; bring-up on the day the board is here, whatever else is running |
| 8 | **ROMs, tapes, cartridges from the card (RS)** | `SCLD2_REST_PLAN.md` 9, **corrected in part F** | frees 12 block RAMs; the debug build of 9 needs them |
| 9 | Modes 5 and 6, DMA to video (R3b) | `SCLD2_REST_PLAN.md` 11 | |
| 10 | Stock-screen link and screen doors (R4) | same, 12.1 | |
| 11 | The finished machine (RE): final builds, all tests once | same, 12.3 | |
| 12 | Drawing commands G1-G4 (`FILL`, `CIRCLE`, strings), with `$84`; then the scaled column and `m:` | `SCLD2_DRAWING_BRIEF.md`; the last two have no design yet | F-202: after RE. `$84` needs the same extra engine program room |
| 13 | **Network on the helper board** | part E | the owner: last. Its steps E1 to E3 need no new board and can fill a gap earlier |

**Size today (R, release builds):** main 13,535 cells, 39 block RAM of 46. Sprites add 707 cells and 3 blocks, storage about 526 cells and none. Together about 14,770 cells and 42 blocks (C) of 20,736 and 46.
**The debug build is the tight one:** storage alone 17,294 cells, 42 blocks (R); with sprites about 18,000 and 45 (C). If it does not place, use `--lean-report`; that is no reason to cut a feature.

**Test rules for all parts:** a new test runs on one scene first. Only impacted units, once. A test that fails twice is read, not run a third time. One release build a part. Every part ends on the board.

## 2. Part A: several files open for writing

**Wanted (owner, F-216):** one now; then several, with no limit that comes only from weak code.

**The limit that stays: four open files in all,** reading and writing together. That is the storage part's own size in the lab and on the Pi (four handles, R), not a weakness of the FPGA's code. More would change all three forms; not planned.

**What to build** (Z80 code only, no FPGA change, so no new Gowin build)
1. **Check step C's code first:** everything about an unfinished file is in its handle's record, and one routine gives out clusters (F-216).
2. **A cluster belongs to a file from the moment its FAT entry is marked,** before any data goes into it. All writers share the one FAT sector in memory, so no other writer can be given it.
3. **The place in the folder is found when the file is first FLUSHed or CLOSEd,** from a sector read at that moment. Two new files then never take the same place, and two entries in one sector do not undo each other.
4. One free count for the card. DISCARD frees only its own file's new clusters.
5. A failure stays with its handle. Card out or restarted: all handles fail, as now.
6. The same name twice: error 10; ERASE of an open file: refused, as in the lab.
7. The number of writers is one constant, 1 to 4. Error 7 for a second writer goes.

**Files:** `fpga/store/fat.inc`, `files.inc`, `store.asm`; `tests/fpga-store-files.mjs`; LeapNext row.

**Small tests** (JS bench with `fsck.fat`, about 5 minutes, E): two files written in turn, 256 bytes at a time; then four with random sizes; one discarded while the other goes on; both new in the same folder sector; card full with two open; power cut after every write of one short two-file scene. Contents equal, disk check clean (lost clusters allowed only after a cut).

**Cost to expect:** two writers in turn can make the shared FAT sector go to the card more often. Slower, not wrong (E; print the count).

**Board check:** a short BASIC program, rehearsed in the lab first, writes lines in turn to `c:ONE` and `c:TWO`, closes both and prints them back. Then the card in a PC: disk check clean, both files right.

**Stop point:** two writers clean on the PC. If it fails twice, one writer stays in the product and the fault goes to an Opus.

## 3. Part B: the second AY and the new keys

Only with the `*` command hardware, as in the lab. A stock ROM set sees nothing new. Two commits that stand alone: sound first, then keys.

### B1. Second AY, registers `$80-$8F`
NextNano has three such chips on this FPGA (R). We have JT49 in the machine already; a second one costs about 416 cells and no block RAM (C from the measured pair, R).
- **New `fpga/rtl/board/ts_ay2.v`:** a second JT49 with the first one's clock. Register r is `$80 + r`, no select. Reads as the lab: the AY-3-8912's masks; register 14 reads `$FF` as an input, 15 always `$FF`. `$90-$9F` read 0. `$04` bit 2 set.
- **Quiet at a report:** a fetch of `$0EC8` in HOME writes `$FF` to chip 2's register 7. This door is not in `ts_doors.v` yet (R).
- **Quiet at `NEW` and start (`$0D31`):** chip 2 mixer off, volumes 0. Chip 1 only if it is sounding: its register 7 gets `$3F` ORed in, and a channel on the envelope gets volume 0. So `ts_ay.v` keeps a copy of registers 7 to 10 (21 bits) and gets a second way in. A program's chosen register does not change.
- **Sound out:** `ts_audio.v` adds the two chips (11 bits), chip 1 at today's level, chip 2 the same. Both loud together can clip, as in the lab; the limiter is there (R).

### B2. New keys, registers `$20-$25`
- 28 keys (arrows, F1-F5, EDIT, DELETE and so on), one bit each while held, **from the USB keyboard only.** A matrix keyboard has none of them.
- `ts_hidkeys.v` also turns a USB code into its new-key number. The list comes out of `fpga/gen-keys.mjs` from the lab's own table (`app/pc-keyboard.js`), not typed by hand. Alt, right Ctrl and the Windows keys come from the modifier byte; the Windows key also presses GRAPH, as in the lab.
- `$24` bit 0: these keys press no stock key. Cleared by a report, `NEW` and reset. When it changes, the last key frames are looked up again. That takes about 2 microseconds (C), a difference from the lab to record.
- `$04` bit 3 set; `$25` reads 1; `$26-$2F` read 0.
- `[ ] \` and F1-F4 can be read as new keys. The lab's page also *types* for them (two steps, or a command); the board will not. LeapNext reads the registers, so it should not need that (C); **ask it.**

**Cells:** about 420 for the chip, 60-90 for silence and mixing, 80-120 for the keys: about 560-630 (E). No block RAM.
**Files:** those named, and `ts_ay.v`, `ts_gw.v`, `ts_doors.v`, `ts_keys.v`, `ts_top.v`.

**Small tests** (about 15 minutes, E)
- `fpga-ay2`, new: every register written and read against `core/sound.js`; a tone on chip 2 alone; both loud; report and `NEW`, sounding and not; chip 1's writes unchanged.
- `fpga-newkeys`, new: each key alone, with Shift, with a letter, with `$24` 0 and 1, against `app/pc-keyboard.js`.
- Once: `fpga-stock-ay`, `fpga-stock-keys`, `fpga-board-audio`, `fpga-board-keys`, `fpga-gw-regs`. One planted fault for each half.

**Board check:** the demos "Two chips" and "Keys" (`demos/chips.tap`, `keys.tap`); then LeapNext: a `PLAY` is heard, `BEEP` during it too, arrows and F keys work in its editor.
**Stop point:** after B1 on the board, then after B2. If B2 gives trouble, B1 ships alone. **Tell LeapNext** (new row).

## 4. Part C: faster scroll while a window is open (F-211)

**Where the time goes (R, `scld2_mc.uc` routine `r_look`):** as soon as any window 2-7 is open, the engine asks "is this cell covered?" for source and destination, at every cell, on **every** picture line. That is about 1,290 ticks a line in a mode 4 scroll (C). NextNano has no windows and no drawing engine, so there is nothing to compare.

| Mode 4, one 20 x 8 window | Now (R) | Lab (R) | After C1 (E) | After C2 (E) |
|---|---|---|---|---|
| Scroll one row | 336,528 | 170,828 | about 195,000 | about 125,000 |
| Copy 256 x 64 across the window | 59,160 | 14,193 | the same | about 25,000 |
| Scroll with a 1 x 1 window | 342,236 | 193,859 | about 125,000 | about 110,000 |

- **C1: ask once for the whole row.** `scld2_cover` already compares the row with every window. A bit in the `COVQ` instruction (its number field is unused there, R) makes it answer "does any open window cross this row?". If neither the source row nor the destination row is crossed, the line moves in one piece with the routine that exists (`emit`). About 12 program words, 15-25 cells (E).
- **C2: ask how far the answer holds.** On a crossed row, the cover block steps along by itself, a cell a clock, and says how many cells have the same answer. The engine then handles 3 to 5 pieces a line instead of 64 cells. The free function code 7 (R) brings the number in. About 15 words, 40-70 cells (E).
- C1 alone leaves the scroll near 1.15 times the lab's and does nothing for a copy across a window, so **build both; measure after each.**
- Program store: 1,405 of 1,536 words used (R). Both fit (C).
- **Not in this part:** lines are 15-20 times slower than the lab's charge (R). That is another routine; look at it in G2, which changes it anyway. Until then it stays in SC4.

**Files:** `fpga/rtl/scld2/scld2_cover.v`, `scld2_mc.v`, `scld2_mc_alu.v`, `scld2_mc.uc`, `fpga/ucasm.mjs`.
**Small tests** (about 15 minutes, E): `fpga-scld2r5-map` with the two new answers against the lab's rule; `-engine` (copies up, down, left, right, window at each edge, six windows, half-cell offsets, modes 1, 4, 6); `-machine` once; then `fpga/figures/src/scroll-mode4.mjs` with a window, which it lacks today. One planted fault each (row answer one row off, length one too long).
**Board check:** LeapNext, `MODE 4`, a window open, 1,000 `PRINT`s behind it, counted in frames before and after. The window stays clean.
**Stop point:** a scroll with one window within 1.05 of the lab, a copy across a window within 2. If C2 misses timing or fails twice, ship C1. **Tell LeapNext** (row 18 changes).

## 5. Part D: the friend's carrier board

**Ready (R):** its own build (`--carrier`: keys on pin 42, reset button on 73, speaker off), its test (`fpga-board-carrier`), firmware for the RP2040-Zero (keys on GP12). Never tried: no board seen.
**Out of date:** the only carrier build is from before the 128-byte buffer, 8x, the faster engine, windows and sprites.

**The converter fault.** The 3.3 V part (U1) comes from several makers. Two of them need **at least 6 V in**; the board gives 5 V. Such a part gives a low or unsteady 3.3 V. The Tang's own 3V3 pins are not connected to it (R, `CARRIER_PINS.md`), so it feeds the Wi-Fi and clock modules, not the Tang (C; confirm with the meter). **With a bad converter, picture, sound, card and keyboard can still be tried, with the Wi-Fi and clock modules left out.** Cure: a part with the same three pins, 3.3 V, 1 A, lowest input 4.5 V or less; the friend knows a source.

**Before it arrives (first week of January)**
1. New `--carrier` build from that day's main; `fpga-board-carrier` once; pin report compared with `carrier.cst`.
2. If storage D is done, a card with `ROMS/STORAGE.BIN`. Without it there is no `c:` on the carrier: this build takes nothing over USB.
3. Zero firmware copied on **with the Zero out of the carrier.**
4. Ask the friend: which U1 was fitted, his measured 3.3 V, and whether SW3 gets warm.

**Two rules, always:** carrier switch off (or jack out) whenever the Tang's USB is connected. Never load our other builds on the carrier.

| Step | Do | Pass | If not |
|---|---|---|---|
| D1 | Bare carrier, no Tang, Zero, Wi-Fi or clock. 5 V in, switch on | 5 V right; 3.3 V between 3.2 and 3.4 V, steady | leave the Wi-Fi and clock modules out, skip D2, go on with D3 |
| D2 | Still no Tang. Wi-Fi module in, switch on; 3.3 V measured while it sends (a new module sends by itself at power-on, from memory). Module out again | still 3.2 V or more | U1 is too weak: go on without the module |
| D3 | No Tang, switch on: look for 5 V on any signal pin of the Tang's sockets | none | **stop: no Tang goes in** |
| D4 | Switch off, jack out. Tang in. Carrier build loaded over USB (RAM) | picture, ROM menu | our usual build on the bare Tang, to see which side is at fault |
| D5 | Card in, start a ROM; reset button short, then 2 seconds | reset; menu | S1 on the Tang does the same: compare |
| D6 | USB out, Zero in with a keyboard, USB in, **load the build again** (RAM is empty after power off) | keys arrive | the bench wiring (GP0 to pin 71) proves the Zero |
| D7 | LeapNext at 4x and 8x, `BEEP` over HDMI | as on the bench | our usual setup with the same card and ROM: compare |
| D8 | From the jack alone, USB out | starts without a PC | needs the build in the Tang's flash: owner decision 3 |

**Not in this build:** Wi-Fi (54, 56) and the clock module (16, 27) stay inputs. The ESP-01S cannot stand in for the helper of part E as it is: its memory is far too small for the mailbox (E, from memory). A helper board can be wired to header H4 later (part E). The clock module has no design; the lab has a time register (`$B8-$BB`, R), so it could become a small step if wanted.
**Stop point:** D7. After that the carrier is a normal way to run the machine.

**`CARRIER_V2_PINS.md` (a later board) still needs:** the owner's choice of keyboard (Spectrum membrane or the 2068's own); the wire order of the 2068's 14-way plug; a converter that is right for 5 V; the scanner grown from 8 to 10 rows with a bench test of keys and joysticks together; the friend's yes to a next board. Its helper pins fit part E. Nothing to build now.

## 6. Part E: the network through the helper board

**Can it be written without the Pico W? Yes, most of it, and tested too.** The registers, the Z80 side, the wire, and the helper's own logic need no Wi-Fi. The owner's present Pico can even stand in on the real board, with pretend answers. What cannot be known without the board is everything on the air.

| Without the board (E1-E3) | Waits for it (E4-E5) |
|---|---|
| Registers `$D0-$D9` and their rules | Joining a Wi-Fi network |
| The wire between FPGA and helper, on real pins | USB keyboard **and** Wi-Fi at the same time on one chip |
| Mailbox, numbers, repeats, address rules | Secure web (TLS): memory, certificates, speed |
| Firmware that compiles for the W board | Finding other machines on a home network |
| `n:` and `w:` words in both ROMs with pretend answers | Power drawn while sending |

**What NextNano does:** no network ("not currently implemented", its README 181, R). It does have the shape we want: an outside helper board on five pins (52, 53, 71, 72, 48), and a serial port in the core that the Z80 drives (R).

**Design**
1. **The storage program does the registers, by visits,** as for `c:`. The hardware was built for it: handles 4-7 and buffers `$500-$6FF` are kept for the network (R, `ts_store.v`). A visit comes only when the program looks, and that is the lab's rule for receiving too (R). Without `STORAGE.BIN` there is no network.
2. **Each handle has 128 bytes here, the lab has 256.** Programs read how much is there, LeapNext too (R: it asks AVAIL), so only speed differs.
3. **Everything that must go on by itself lives in the helper:** mailbox, numbers, repeats, time limits, Wi-Fi, TLS.
4. **Own wires, the keyboard's line untouched:** pin 52 out to the helper, 53 in, about 1 million baud, 3.3 V. The Pico uses GP9 and GP8 (its debug text moves). Question and answer only, each with length and checksum; no answer for a second means "no helper" and the network is off. A 48K program takes about 0.6 s (C).
5. **In the FPGA:** a serial port each way (we have both), a 256-byte receive buffer, the second register page. 200-350 cells, 1 block RAM (E).
6. **Link blocks exactly as `NETWORK.md`,** UDP port 20680, so the board, a Pi 400 and this computer's bridge can talk.

**The helper should be a Pico 2 W, not a Pico W.** The mailbox alone is about 272 KB (R, `NETWORK_PLAN.md`); a Pico W has 264 KB in all, a Pico 2 W 520 KB (from memory; check when buying). Same shape and pins. A Pico W would need a smaller mailbox than the lab's.

**Difference to record:** the lab opens `w:` when the whole file is there. The helper cannot hold 1 MB, so it opens when the answer is good and passes the file through. A broken transfer shows while reading; `MOVE` then leaves the old file as it was, as now.

**Wi-Fi name and password:** a small file on the card, `NET/WIFI.TXT`, made on a PC, outside `FILES`, so no 2068 program can read it. Read at start and sent to the helper. Its first line says ON or OFF; no file means off. Programs cannot switch it on.

| Step | Build | Small tests (minutes) | Board check |
|---|---|---|---|
| **E1** | the wire's message list; the Z80 part (`fpga/store/net.inc`); a pretend helper in JS | the lab's own cases (`tests/net-part.mjs`) against the Z80 program | none |
| **E2** | the helper's logic in plain C++ (`fpga/pico/net_helper/`, no board calls), compiled on the PC | the same messages to it and to `app/link-host.js`: equal answers; lost, repeated and late blocks; refused addresses | none |
| **E3** | `fpga/rtl/board/ts_net.v`, second register page; firmware for the **present** Pico: keyboard, plus a pretend machine 2 and a pretend web page | serial bench; one whole scene; one release build | two more wires. `OPEN #4,"n:2"`, a line sent and answered, keys still typing |
| **Wait: a Pico 2 W is here** | | | |
| **E4** | Wi-Fi, `n:` | helper alone first, on a PC | the board and the lab on this computer send each other a line and a program |
| **E5** | `w:` with TLS | the address rules again on the real helper | the "Network" demo; 10 minutes of typing with Wi-Fi busy: no lost key |

**Unknown:** keyboard and Wi-Fi on one chip (try it first in E4; if it fails, two boards, the Pico for keys and the W for Wi-Fi, since the wires are separate); room for TLS; how certificates are kept up to date; the libraries' licences (read them before publishing firmware).
**Stop points:** after E3 (nothing more without the board); in E4 if keyboard and Wi-Fi disturb each other.

## 7. Part F: `SCLD2_REST_PLAN.md` section 9, what must change

The idea stands: stock ROM, screen ROMs and tapes from the card, chosen in the menu. These points are out of date.

| In section 9 | Now |
|---|---|
| Built before storage; its own card code | **After storage D.** Use the shared card routines (`fpga/boot/shared/`), with the cure for a card left in the middle of a write. The menu must also load `ROMS/STORAGE.BIN` |
| Bank 2 pages 0-7 and up | Pages 252-255 are the storage program (F-189). Command banks stop at 228, pages 236-251 are the cartridge's (F-223) |
| Boot program 5,706 of 6,144 bytes | 5,216 since the simpler menu (R), before storage D adds to it. The 8K boot ROM is still right |
| Menu with `T` and a list | The owner found the old menu too busy. **One extra line, only if the card has tapes or cartridges;** the lists are pages of their own |
| 9.2: proof tick for tick at 1x, 2x and 4x | Tick for tick at **1x only.** Above 1x the CPU may wait (F-181): compare results. Fewer scenes; F-213 stands |
| Memory slots "section 6", second slot (F-173) | Gone: 4-word jobs replaced it (F-204, F-215) |
| "The machine cannot start without a card" | Still true. New: once started, ROMs, tape and cartridge are in memory; taking the card out stops only `c:` |
| 9.3 and the menu's ports `$C1-$CF` | The storage program uses `$C1`, `$C3`, `$D1-$E1` in a visit (R). Others stay menu only: test that a visit cannot reach them |
| Tape space, 1 MB | Unchanged. A short reset now keeps the memory (R), so the tape stays in |
| Is the tape player still needed with `c:`? | **Yes:** plain Classic has no `c:`, and tapes with their own loaders need the signal |
| "Never write an SD card" | The owner has offered to put the card in the PC's reader for this step (R, `HANDOFF_R2.md`) |
| Block RAM table in 12.3 | Sprites took 3, not 5. After RS about 42 + 1 - 12 = 31 (C). Decide the ROM's home in RE from the real count |

**Cartridges, first design** (the plan had none)
- **Place:** 16 pages of 8K, for the DOCK and the EXROM bank, at bank 2 pages 236-251. Command banks then stop at 228; ask LeapNext (it uses none from 244 up, R; between 228 and 243 U).
- **State:** for each of the 16 pages "there" and "writable", set by the menu before the hand-over: 32 flops, about 60-100 cells (E). A page not there reads `$FF`, as today.
- **Menu:** `C` lists `CARTS/*.DCK`, 9 at a time; "none" takes it out. The file's 9-byte heads are read as `core/tsrun/dock.js` does.
- **First version:** DOCK and EXROM pages. A file with HOME pages says `NOT THIS KIND YET`. Whether one of the five test cartridges needs HOME pages: U, look first.
- **Timing:** cartridge bytes come from SDRAM like the ROMs; delays go by address, so stock timing does not change (C). 1x is compared with the lab.
- **Tests:** boot bench (list, a bad file, none); the five cartridges of `tests/programs/manifest.mjs` to their first screen. **Board:** one of them, started and removed.
- **Order inside RS:** ROM first, then tapes, then cartridges. A stop after each.

## 8. For the owner

| # | Question | Recommended |
|---|---|---|
| 1 | Is the order in section 1 right? | **Yes.** LeapNext's sound and keys come early, the network last |
| 2 | When you buy the Wi-Fi helper: a **Pico 2 W** in place of a Pico W? | **Yes.** Twice the memory; the smaller one cannot hold the lab's mailbox. No need to buy before step E4 |
| 3 | May the carrier's Tang keep our build in its flash, so that it starts without a PC? | **Yes,** after step D7. Until now we only load into RAM. It can be overwritten later |
| 4 | May the Wi-Fi password stand as plain text in a file on the SD card? | **Yes.** No typing on the 2068, and 2068 programs cannot read it. Anyone holding the card can |

To have ready: a multimeter and a true 5 V supply for the carrier; the card in a PC once after part A.

## 9. When accepted
- Record as new decisions after F-217: four open files as the limit (A), AY and keys (B), the row and length questions of the cover block (C), the network by visits on its own wires (E), section 9's corrections and the cartridge pages (F).
- Tell LeapNext: parts A, B and C when built; ask now about banks 228-243, about `[ ] \`, and about 128-byte network pieces.

## 10. Not checked
No test, bench, build or board was used. The storage and sprite figures are from their branches' own records. Step C of storage is not written yet, so part A's first point is a condition, not a fact. The Pico boards' memory and the ESP's size are from memory, not from a datasheet. The carrier's schematic was not opened again; its facts are from `PICO_BRIDGE.md` and `CARRIER_PINS.md`.
