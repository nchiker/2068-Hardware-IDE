# LeapNext's windows, and the order of the rest of the SCLD 2

Opus, 2026-12-24. Paper only: no code changed, nothing built, no test suite run, no board.
Marks: **M** measured (by whom is said), **R** read in a source, **C** worked out from M or R, **E** estimate, **U** unknown.
LeapNext's note: `LeapNext/docs/parts/P12.7.md`. RTL read: `main` at e757c02, and step EB's branch `eb-wt`.

# Part 1. LeapNext's four questions

## 1. Are windows 2-7 missing on the board?
**Only half of it. The windows work; what is missing is keeping the main screen out of them.**

| On the board today | State |
|---|---|
| Records, `$53-$55`, all 8 windows of 16 bytes | in the FPGA (R, `scld2_front.v:31`) |
| Commands 1, 2, 3, 4, 5, 10 inside a window: place, clipping, colours, scroll | in the FPGA; equal to the lab in the engine's bench (M, earlier: `fpga/figures/engine2-core.md`). No machine test or board run uses a window 2-7 (R: none found) |
| The program that skips covered cells | in the FPGA (R, `scld2_mc.uc:830`), benched with a map supplied by the bench |
| The covered map itself | **missing:** its two inputs are tied to 0 (R, `scld2_conn.v:36`) |
| Modes 5 and 6 | drawn, but the monitor shows the stock picture (R, `scld2_disp.v:30`). Needs R3 |

**What LeapNext would see now (C):** `WINDOW`, and `PRINT`, `CLS`, `SCROLL`, `PAN` in a window, look right. Main-screen text, `CLS` and graphics draw straight over open windows, and a main-screen scroll carries the window's contents up with it. No error is given.

**Can R5 move up? Yes, to the front.** It depends on nothing but EB being merged (both edit `scld2_conn.v`). The old plan put it after R4 only to share R4's block RAM. The stock view's part of the rule comes with R4 and needs no extra work then.

**Better form than the plan's map:** hold left, top, width and height of the six windows in registers and compare the engine's cell with all six in one clock.
| | Plan's map | Six comparers |
|---|---|---|
| Cells | 120-200 (E) | about 210-250, and 192 registers (E) |
| Block RAM | 1 if built before R4 | **0** |
| Wait after a window moves | up to 0.16 ms (SC15) | **none; SC15 goes** |
| Risk | a builder machine to test | small: the lab's rule written directly |

Block RAM is what gets tight next (part 2), so the comparers are the better choice. Not designed further, not synthesised.

**Recommendation:** R5 straight after EB, in the first board build. The order is the owner's (F-185, F-205).

## 2. LeapNext's use of the registers
The design fits the chip. Nothing in it is wrong for the board. To change or watch:

| # | Point | Do |
|---|---|---|
| a | **Commands 1 and 2 write bytes 4 and 5** (cursor to 0,0; row less the rows scrolled, if it is that large) (M here; R `core/scld2.js:1222`). Bytes 9-15 are left alone by 1, 2, 4, 5 and 10 (M here) | write the print position after a scroll or clear, never before, and do not subtract twice |
| b | **`$53`, `$55`, `$50` and `$51` writes hold the CPU while the engine works** (R, `scld2_front.v:43`), so "reselect 0 before returning" after a window scroll stops it for the whole scroll | poll `$52` bit 7 first, as `IDLE` does. Select once for a whole string, not for each letter |
| c | In a window, clears take the **record's** colours; parameters 29-31 count only for window 0 in modes 3-6 | `B4_WINCOLW` writes both: fine once `$53` is set before it (R) |
| d | Box after a copy: parameter 15 must be 1 (paper), 14 must be 0 for the copy | write both each time |
| e | **`CAMERA` moves only the top 176 lines** (368 in modes 5, 6) (R, `scld2.js:727`) | a window over the last rows is cut in two by a camera. One manual line |
| f | Modes 1-2: LeapNext's own colour copy is scrolled whole, windows included, so round an open window it no longer matches the chip | graphics recolour from it. Correct it for the cells of question 3, or test a `PLOT` beside a window after a scroll |
| g | Speed: a scroll with a window open moves fewer dots (mode 4: 87,296 slots against 96,256, M in the lab). On the board the cell-by-cell path is slower than the lab's pace (M earlier, engine alone); by how much after EB is **U** | nothing |

## 3. Old text above a window after a scroll
**True, and worse than "the cells just above".** The hidden row's old text stays, and each further scroll copies it one row higher. After 5 scrolls, 6 rows above the window show the same line (M here, on `core/scld2.js`, mode 4; the rule is line 1105).

**Do not change the chip. LeapNext can repair it exactly:** after moving the main screen by (dx, dy), draw **one paper box for each open window: that window's rectangle moved by (dx, dy)**, with command 4 in window 0, parameter 15 = 1. The chip keeps the box out of all open windows by itself.
- M here: 240 random cases (modes 1-6, 1-4 windows, some overlapping, scrolls and pans): 220 wrong without the boxes, **0 wrong with them.**
- For a one-row scroll a strip is enough: left, top - 1, width, one row. 640 slots for 20 cells, against 87,296 for the scroll.
- Only when windows are open. Wait for the scroll first (2b), and take the rectangles from RAM. About 50-70 bytes (E); bank 4 has 647.
- On the board it needs R5, like everything about covered cells.

**Why not in the chip:** a copy (command 5) has no colour to fill with, so only command 2 could change. That is about 10 lines in the lab and 20-50 of the 131 free program words (E), a new difference to test, and no gain over the box. Classic BASIC scrolls with command 5 (R, `docs/SCLD2_REGISTERS.md`), so it has the same fault and would not be helped. The same boxes would cure it in its ROM: for another day.

So LeapNext's decision 8 ("accept and document") can become "repaired".

## 4. What I would do better
1. **Look at command 3 before writing parts 1 and 2.** It draws at the window's own cursor, wraps at the width, and scrolls when the next letter arrives (record byte 8, bit 4): exactly LeapNext's rules. It takes 8 bytes a letter, not 13, and INVERSE, OVER, BRIGHT, FLASH and colours come from the record. `AT` writes bytes 4 and 5; comma and `TAB` read them. Wrap, delayed scroll and the saved position would then need no ROM code. It is in the FPGA already. To check: INVERSE leaves the record's ink and paper unswapped, unlike LeapNext's. LeapNext judges the size.
2. Command 13 (string) has the same cursor option, so that code can go to one byte a letter later.
3. Build `WINDOW` now; with R5 in the next board build it need not wait.

# Part 2. The rest of the SCLD 2, fastest sensible order

**LeapNext's ranking:** 1 sprites, 2 modes 5 and 6 shown, 3 faster video memory, 4 DMA to video (windows above it once built), 5 windows. Not needed now: R4 and the newer commands.

## What is missing, and what it truly needs
| Item | Truly needs | Not needed, though the plan says so | Gives LeapNext |
|---|---|---|---|
| **R5** covered cells | EB merged | R4 | `WINDOW` right on the board |
| **R3a** display reads in 4-word jobs | EB (its 12-clock job, F-204) | R2 | little to see by itself (below); opens the next two |
| **R2** sprites, `$60-$64`, `$83`, `$84` | enough memory slots: R3a, **or** the second slot (F-173) | RS, for a release build | `SPRITE` `MOVE` `SHOW` `HIDE` `TOUCH` `HIT` |
| **R3b** modes 5 and 6 on the monitor | R3a; two lines in `ts_doubler` | R2 (sprites in 5 and 6 need both) | `MODE 5`, `MODE 6` |
| **DMA to video** | the engine's "free" signal; the port settled | R4 (its flush comes with R4) | `MEMCOPY` banks 256-319 |
| **G1-G4** flip bit, colour rule, `FILL`, string, `CIRCLE`, `$40` = 3 | a fourth program block, a wider command number; `FILL` needs R5 | R4, RE | `FILL` first; frees about 3,900 bytes of ROM and 768 of RAM (LeapNext's figures). It changes over only when all are in |
| **R4** stock-screen link, `$4B-$4F`, `$5A`, video ROM and doors | **RS** (its ROM images come from the card), R2's scratch | | **nothing:** LeapNext writes `$45` = 0 (R). It is for classic BASIC in the new modes |

**R3a replaces F-173.** Worst line in mode 4 with 16 sprites: 203 single jobs, but only 149 slots at 1x. With 4-word jobs it is 59, and 107 in mode 6 (C, from the plan's own figures). So R3a goes before sprites, and the second slot need not be built.

**LeapNext's item 3 is mostly EB, not R3.** EB is under test now and aims at the lab's pace for scroll, clear, box and copy. R3a adds little to that (E). Letters gain from neither; the string command is what would speed them up.

## Block RAM is the real limit, not cells
| 46 in the chip | Release | Debug |
|---|---|---|
| Today (W3) | 39 (M) | 42 (M, W1's build) |
| + R5 by comparers, R3a | 39 (E) | 42 (E) |
| + R2 (4 blocks: leave the odd-line buffer for R3b) | 43 (E) | **46: full** (E) |
| + R3b (odd-line buffer, doubler) | 45 (E) | **48: does not fit** (E) |

- **So the stock ROM must move to the card (that part of RS, -12, +1) before R3b's debug build.** The owner has approved the move. A release build can carry sprites without it.
- Touches in small RAM instead of a block saves 1 more (about 60 cells, E).
- That part of RS edits `boot.asm`, `ts_romctl.v` and `ts_mem.v`, which are storage's files. **Give it to the storage builder,** after storage S2, ahead of S3. Tapes and cartridges can wait.

## Who can work at the same time
| Track | Steps in order | Its own files |
|---|---|---|
| **A: picture** | R3a, then R3b, then DMA to video | `scld2_disp`, `ts_doubler`, `ts_sdram_port`, `ts_board_mem`, `ts_dma*` |
| **B: engine and sprites** | R5, then R2, then G1-G4 | new `scld2_cover`, new `scld2_spr`, `scld2_front`, `scld2_mc*`, `scld2_regs` |
| **C: storage** | S1, S2, stock ROM to the card, S3 on; R4 last of all | `ts_visit`, `ts_store`, `ts_mem`, `ts_machine`, `boot.asm`, `ts_romctl` |

- **Shared by all:** `scld2_conn.v` (A, B), `ts_top.v`, `tests/run.mjs`, the docs. Keep those edits small and in commits of their own.
- **Where A and B meet:** sprites need one port user and the mixer in `scld2_disp`. B builds records, scanner and composer alone against a stand-in, then joins **after R3a is merged.** R3b starts after that join, so one of them changes `scld2_disp` at a time.
- Heavy runs are one at a time, so three builders share one queue. A and B together are worth it for writing; the tests will not go three times faster. If only one SCLD 2 builder may run: R5, R3a, R2, R3b, DMA, G.

## Board builds
| Build | Holds | LeapNext gets |
|---|---|---|
| **1** | EB + R5 + the `$83/$84` answer below | mode 4 scroll at the lab's pace, windows |
| **2** | R3a + R2 | sprites, `TOUCH`, `HIT` |
| **3** | stock ROM on the card + R3b + DMA to video | modes 5 and 6, with sprites; `MEMCOPY` to video |
| **4** | G1-G4 | `FILL` and the rest, `$40` = 3 |
| **5** | R4 | nothing; classic BASIC's `*mode` and the video ROM |

**Where the ranking changed my order:** sprites before modes 5 and 6 (by dependencies either could come first, and modes 5 and 6 are the smaller job); G before R4.
**Where I differ from it:** windows go first, not fifth. R5 is the smallest step, needs no memory slots or block RAM, and can be built while R3a is. If the owner wants sprites with nothing in front, start R2's own module at once and let R5 follow; build 1 is then EB alone.

## `$83` and `$84` on the board today
**LeapNext is right.** Both are refused (R, `scld2_front.v:87`): `$52` bit 0 is set, and the answer length is not touched. `$57` then gives what is left of the last question (3 bytes after `$80`, 11 after `$81`), then 0. `TOUCH` ORs those bytes into its kept bits, so a wrong touch also stays until asked for.
- **LeapNext, now:** after the wait, test `$52` bit 0; if set, answer 0 and read nothing. A few bytes, and right on any chip.
- **Board, in build 1:** a refused `$83` or `$84` sets the answer length and pointer to 0, so `$57` reads 0 ("nothing touches", true while no sprite is shown). Keep the refused bit. A few cells (E); R2 removes it. The lab is not changed: it answers both.
- Not worth a build of its own.

# For the owner
1. **Order:** move R5 up to right after EB, and the rest as in "Board builds"? This replaces F-185's order after storage, and puts G before RE (F-192, F-202 say after). Recommended: yes.
2. **Two SCLD 2 builders beside storage,** or one? Tonight's runbook says one per step. Recommended: two, with heavy runs still one at a time.
3. **R4 last:** classic BASIC would not get the new picture modes on the board until then. Right for LeapNext; is it right for you?

Not known: every cell figure marked E; timing with 43 or more block RAMs used; the speed of covered copies after EB. No sprite, window or mode 5/6 step has been tried on a board or on a Pi 400.
