# Step M plan: DMA, the block copier (roadmap 4b0)

Drafted 2026-12-07 for a Sonnet builder, on branch `dma`; reviewed the same day before anything was built (section 11
says what the review changed and why). A plan only: nothing here is built, synthesised or measured.
**Not tried on a Pi 400.** The owner asked for it now (it was deferred in step E, `STEP_E_PLAN.md` decision 1).
The owner's decision of 2026-11-30: one block-copy part shared by storage, sound, network and picture loading, copying
between memory, banks, video memory and devices without the processor (`MACHINE_PLAN.md` section 7).

Marks: **V** read in this project's code or documents; **I** inferred or estimated; **N** invented here. The whole part is
invented: a TS2068 has no DMA, so nothing in it comes from the Technical Manual.

**Owner's answers (2026-12-07):** the processor stops while the DMA copies: yes. `*dma` with banks 255, 0-223, 256-319
and 254 for fill: yes. Memory only for now: yes (this narrows the 2026-11-30 decision; devices are added when
something first uses them). Opus reviews the code mid-step and at the end (the owner's rule; no need to ask again).

## 0. The design in one page
- A new part, registers `$F0-$FF` (kept and unused, `MACHINE_PLAN.md` 3, V), part bit 4 (unused, `core/hwregs.js`
  `REGISTER_MAP` and every part's `bit`, V). No new ports. Fitted with the `*` commands, as storage and the second AY are.
- It copies by **place and address**, not by what the processor sees: the 2068's own RAM, added memory or video memory,
  or fills one of them with a value. Paging never changes what it copies.
- **The processor stops while it copies.** One "go" moves at most **4,096 bytes**; if there is more, a status bit says
  so and the program writes "go" again. Interrupts and BREAK are served between goes. Nothing runs in the background.
- Overlapping copies come out right. A range that does not fit is refused whole: nothing moves, nothing wraps.
- Time (N): **4 ticks a byte** (7.056 MB/s), copies and fills alike, at every CPU speed. A tick is 1/28,224,000 s.
- BASIC: one word, `*dma`. `*put` and `*get` use the part.
- **Devices (files, network, sampled sound) are not in this step.** The register layout keeps room for them (place 3,
  section 6.4); they come with the first thing that uses them (owner question 3).

## 1. Registers (N)
| Reg | Read | Write |
|---|---|---|
| `$F0` | version, 1 (0 = not fitted) | - |
| `$F1` | status: b0 **MORE**, b1 **ERROR** (b2, b3 kept for devices, read 0) | command: 1 = **GO**, 0 = **STOP**; others ignored |
| `$F2` | index, 0-15 | set the index |
| `$F3` | the byte at the index, which then steps (15 goes to 0) | the same; bytes 12-15 ignore writes but still step |
| `$F4-$FF` | 0 (kept) | ignored |

The 16 bytes behind `$F3` (numbers low byte first):

| Index | Meaning |
|---|---|
| 0 | source place |
| 1-3 | source address (24 bits) |
| 4 | target place |
| 5-7 | target address |
| 8-10 | length in bytes (24 bits). 0 = nothing to do (not 65,536 as `LDIR`) |
| 11 | kept; must be 0 |
| 12 | error code (read only) |
| 13-15 | bytes still to move (read only) |

**Places.**

| Place | What | Address | Source | Target |
|---|---|---|---|---|
| 0 | the 2068's own RAM (not what is paged over it) | `$4000-$FFFF`, as `PEEK` numbers | yes | yes |
| 1 | added memory | 0 to size-1; bank n starts at n x 8192 (true for every machine choice: at most 224 banks, V `core/config.js` `ADDED_KB`, `core/mapper.js` `ramIndex`) | yes | yes |
| 2 | video memory (needs the SCLD 2) | 0 to 524,287; picture 1 starts at 196,608 (V `SCLD2_REGISTERS.md`, `core/scld2.js`) | yes | yes |
| 3 | kept for devices (section 6.4); error 1 now | | | |
| 4 | fill: one value | low byte = the value | yes | no |

Not reachable, on purpose: ROMs, cartridges, the EXROM, system RAM (drivers' own, `MACHINE_PLAN.md` 2.11), the video
window banks `$E0-$E5` (use place 2).

**Error codes:** 1 the place or the pair is not possible (unknown or kept place, nothing fitted there, a start beyond
what is fitted, byte 11 not 0, fill as target); 2 the range runs past the end of its place (for place 0, also a start
below `$4000`). Codes 3 and 4 are kept for devices.

**Rules.**
- GO with MORE clear starts a transfer from bytes 0-11: all checks first, then up to 4,096 bytes. With an error, status
  is ERROR and nothing has moved.
- GO with MORE set continues. Bytes 0-11 are not changed by a transfer, so GO after the end repeats it.
- Writing any of bytes 0-11 abandons a transfer in progress (MORE cleared, left = 0). So does STOP.
- A go may move **fewer** than 4,096 bytes. Programs loop on MORE and never count goes or time.
- Interrupt code may not use the DMA (it would overwrite the descriptor), and puts `$27` back as always.
- `*put`, `*get` and `*dma` write the descriptor too; machine code sets all of bytes 0-11 for each transfer.

**Machine code, the whole use** (put this in `demos/dma.inc`, used by the tests and speed test):

```
        ld a,$F2 : out ($27),a : xor a : out ($2F),a      ; index 0
        ld a,$F3 : out ($27),a
        ld hl,block : ld bc,$0C2F : otir                  ; 12 bytes
        ld a,$F1 : out ($27),a
.go:    ld a,1 : out ($2F),a
        in a,($2F) : rrca : jr c,.go                      ; MORE
        ; bit 1 of IN is now bit 0 of A: ERROR
```

## 2. What a copy does, case by case
| Case | Rule |
|---|---|
| Overlap (same place, target above source, ranges meet) | copied from the top down, piece by piece, so the result is as if the source were read first (N). Every other case goes bottom up. To repeat a pattern, use fill; the `LDIR` smear is not offered |
| Paging (`$F4`, memory slots, command bank, cartridge) | no effect. Place 0 is the RAM chip under them; to reach a bank, name it with place 1 |
| Write protect (`$19`) | no effect: it protects slots, and the DMA does not go through slots (N) |
| Writes to `$4000-$7FFF` | seen exactly as processor writes: `scld.beforeWrite(addr, t, value)` before each byte is stored, so the beam catches up and the SCLD 2's watch marks the cells (V `core/scld.js`, `core/scld2.js` follower). The watch's redraw is charged to the engine as today (V `FPGA_ARCHITECTURE.md` 8.2). `$45` bit 3 (hold) works as for the processor |
| Contention | the DMA is never delayed by the video chip (N, the "Successor" rule for new parts). The setup instructions are processor code and are delayed as usual |
| Video memory on either side | the go first draws what the watch has marked and **waits for the drawing engine to be free** (N): a copy after `*box` sees the box, on an FPGA as in the simulator |
| Cell records | writing picture memory does **not** change them (nor does the processor today, V). FLASH, `OVER` and the chip's point question use the old records |
| Sprite shapes (banks 48-55) | live at once, as processor writes are |
| `POINT`, `SCREEN$` in modes 1-2 | read stock memory, so they do not see a copy into video memory (V `MACHINE_PLAN.md` 2.4) |
| Wrapping | none. Past the end of a place is error 2 |
| Bad values | listed in section 1. Never a partial copy for a bad descriptor |
| Copying over BASIC, the stack or the running code | the program's responsibility, as with `POKE`. A target that overwrites the stack crashes |

## 3. Timing
**The processor stops (decided here; owner question 1).** The alternative, copying in the background with a busy bit,
was weighed and not taken: it needs the processor and the copier to share memory (new RAM demand), lets a program read
half a copy, and makes paging, BREAK and reset into races.

- A go of n bytes holds the processor n x 4 ticks, rounded up so that it resumes on a video T-state edge (a multiple of
  8 ticks). A full piece is 16,384 ticks = **0.58 ms** = 9 screen lines.
- **One hold per go, so `core/bus.js` does not change.** When video memory is involved the go first asks the SCLD 2
  when its engine is free (`video.freeAt(tick)`, which does not stall), then makes **one** `bus.stall` from the GO
  write's tick to the end of the copy. (V: two stalls in one `OUT`, an engine wait and then the DMA's hold, would move
  `bus.stallFrom` to the second; if the frame ended inside the engine wait, `machine.js` `endFrame` would lengthen the
  request by too little and lose the interrupt. One stall cannot do that.) Tested (section 7.1 item 7).
- **Interrupts:** not accepted during a go; accepted between goes. A frame end inside the hold lengthens the request by
  the hold, so a go loses none (V `core/machine.js` `endFrame`). A wait for the engine longer than a frame (a mode 6
  copy plus a full watch redraw) loses one frame interrupt, as a processor write to an engine register does today; the
  DMA adds at most 0.58 ms to it (mid review, finding 2). The latest an interrupt can be is 0.58 ms, plus, when
  video memory is involved, the engine's own wait: up to a mode 6 full-screen copy (14 ms) and any watch work still
  to draw (up to 7 ms after a whole-screen rewrite in mode 6) (V `FPGA_ARCHITECTURE.md` 8.1, 8.2). That engine wait
  is the same one a processor write to an engine register meets today; the DMA adds at most 0.58 ms to it. A request
  already up when a go starts (only possible straight after `EI`) can run out during the hold, as with engine waits
  today: `*dma`, `*put`, `*get` and `demos/dma.inc` never put `EI` just before GO.
- **BREAK:** a machine-code loop reads the keys between goes if its copy is long. 64K is 16 goes, 9.3 ms.
- **Sound:** both AY chips and a playing tape run on by themselves (V `core/machine.js` `endFrame` runs them to the
  frame end). A program's own beeper loop pauses while it copies.
- **Drawing engine:** its time model does not change (14 million slots a second, V). A copy that does not touch video
  memory runs while the engine draws. An FPGA might slow the engine a little during a go; the simulator does not model
  that.
- **CPU speed:** the copy takes the same time at 1x, 2x, 4x, 8x (N). Only the setup and the loop scale. The slow door
  and a playing tape (both set the processor's speed, V `core/bus.js`) change nothing for the copy.

## 4. Reset, NEW, BREAK
- Reset and `NEW` (the start-up door resets every register part, V `core/config.js` `fitNewParts`): all 16 bytes 0,
  index 0, status 0, nothing in progress. Memory already copied stays.
- There is nothing to stop on BREAK: between goes the part is idle. An abandoned transfer (MORE set) is dropped by the
  next descriptor write, STOP, reset or `NEW`.
- `*mode` does not touch the part.

## 5. What BASIC sees
### 5.1 `*dma`
`*dma sbank,saddress,tbank,taddress,length`

| Bank number | Means | Address |
|---|---|---|
| 255 | the 2068's own memory | 16384-65535 |
| 0-223 | added memory bank, as `*put` counts | 0-65535, counting on into the following banks |
| 256-319 | video memory bank 0-63 (picture 0 starts at 256, picture 1 at 280) | 0-65535, the same way |
| 254 | fill; **source only** | the byte, 0-255 |

`length` 0-65535. 255 for "the machine's own" follows the slot registers (V `core/mapper.js` `STOCK`). The other codes
are `*dma`'s own: 256-319 are not slot register numbers (there, 256 would be added RAM past 1,792K, which no machine
choice fits).

- Reports: **B** a number or bank code out of these ranges, or a range past the end (error 2); **J** no such memory
  fitted (error 1: added bank not fitted, no SCLD 2), or any other error.
- Where: bank F2 (`rom-ext/commands/bank-f2.asm`), name table after `sound`; code above the gate if the room below is
  short (911 bytes free below the gate, 3,139 above; V, built in memory 2026-12-07, `roms/commands.bin` unchanged).
  Numbers with `STOCKSUBS_FAST`; all five read and `ends` called before anything is written. The command computes the
  24-bit addresses (bank x 8192 + address; for video, (bank - 256) x 8192 + address), writes the descriptor, loops on MORE, then reads index
  12. It puts `$27` back as every command does.
- No BREAK test: the longest statement is 9.3 ms of copying plus at most one engine wait.
- Rebuild with `node rom-ext/commands-build.mjs`. A longer name table makes an unknown `*` word, and `*tape` and
  `*speed` in F3, about 250 T slower to find (V, F0's note); update any measured number a test holds.

### 5.2 Where it beats what exists, honestly (I, estimates; the speed test replaces them with simulator numbers)
Copy time only. `LDIR` is 21 T a byte, before video delays and bank switching.

| Job | `LDIR` 1x | `LDIR` 8x | DMA, any speed |
|---|---|---|---|
| Stock screen, 6,912 bytes | 41 ms | 5 ms | 1.0 ms |
| 48K (a mode 2 picture) | 293 ms | 37 ms | 7.0 ms |
| 192K (a mode 6 picture) | 1.17 s | 146 ms | 28 ms |

- **Against BASIC** the gain is enormous: a `PEEK`/`POKE` loop is roughly 10 ms a byte, so a screen is over a minute;
  `*dma` is a few ms of statement reading plus 1 ms.
- **Against `LDIR`:** about 40 times at 1x, 5 times at 8x. Setting up costs about 450 T-states, so under about 30 bytes
  `LDIR` wins.
- **Against `*copy` and `*box`, the DMA loses** (V engine times, `FPGA_ARCHITECTURE.md` 8.1). Whole picture to picture
  in mode 2: `*copy` 3.5 ms of engine time with the processor free, DMA 7.0 ms with it stopped; mode 6: 14 ms against
  28 ms; a full fill: `*box` 1.8 ms (mode 2), DMA fill 7.0 ms. `*copy` also moves rectangles, cell colours, and keys on
  a colour. **Use the DMA for what `*copy` cannot reach:** added memory to or from the picture, the 2068's memory to or
  from either.

### 5.3 Who uses it now
| Existing thing | Now? | Why |
|---|---|---|
| `*put`, `*get` | **yes** (decided in review, section 11) | the screen copy drops from about 42 ms to 1 ms; `*get` tears far less. In `bank-f0.asm` replace the screen `LDIR` with a DMA call; keep the window and the marker `LDIR`/compare (the marker is in the command ROM, which the DMA cannot read). Checked against today's tests (V `tests/commands-more.mjs`): write protection, a program's own slot and a waiting high byte are unaffected, since the DMA does not use slots and the window still carries the marker. The Flip book's `*GET` rate rises (I: about 13 to about 30 pages a second); its test bounds (`tests/demos.mjs`, now 10-20) change to what is measured |
| `*load`/`*save "c:name" screen` | no | needs device streams (question 3); the code is shared with tape, and bank F3 has 160 bytes below the gate (V) |
| `LOAD`/`SAVE`/`VERIFY`/`MERGE`, `MOVE`, streams | no | `VERIFY` compares, targets may be paged, F3 is full, gain is a fraction of a second |
| Tape pictures, tape | no | tape speed is the limit |
| SCLD 2 engine, video ROM, windows | no | the engine is better at its own memory |
| Storage, network, sound | later | question 3, section 6.4 |

## 6. The part in the code, and in each form
### 6.1 Simulator (`core/dma.js`, new)
- `createDmaPart({ scld, mapper, video })` returns a register part (`name`, `bit: 4`, `registers: [0xF0, 0xFF]`,
  `read(r, tick)`, `write(r, value, tick)`, `reset()`). It is **not** a bus device: stock RAM and the bus come from the
  stock video chip (`scld.ram`, `scld.bus`, as `core/scld2.js` already uses them, V); added memory is `mapper.ram`,
  video memory `video.ram`.
- `core/hwregs.js`: `REGISTER_MAP[4] = { name: 'dma', ranges: [[0xF0, 0xFF]] }`.
- `core/config.js` `fitNewParts`: made when `commandRom` is given, pushed onto the register parts; returned as
  `added.dma` (null otherwise). No option to leave it out: a machine without `*` commands has none.
- `core/scld2.js`: new `freeAt(tick)`: `scld.runTo(tick); flush(); settleWatch();` count a wait in `seen` as `waitFree`
  does, and return `max(tick, busyUntil)`. It does not stall.
- On GO: validate; `start = video involved ? video.freeAt(tick) : tick`; move up to 4,096 bytes with byte i at
  `t = start + 4i`; then **one** `bus.stall(end)`, end rounded up to a multiple of 8 ticks.
- Writes to `$4000-$7FFF`: one at a time, `scld.beforeWrite(addr, t, value)` then store.
- Other memory: runs of at most 64 bytes with `set`/`copyWithin`, in the copy's direction; before a run into video
  memory `video.beforeWrite(t)`. No allocation inside the loop.
- Direction: descending when places are equal, `target > source` and `target < source + length`.
- Header comment: what it is, invented, the FPGA note's summary, not tried on a Pi 400.

### 6.2 Pi 400
The same JavaScript in the Pi's browser. No Pi pins, bridge or Pi-only behaviour. The worst go is 4,096 bytes, small
work even there (I). **Not tried on a Pi 400.** The speed test prints the host time for 192K so a Pi run can be compared.

### 6.3 How it could be built in an FPGA (not designed, synthesised or measured; N and I)
- **In the FPGA:** the register block (16 bytes, index, status); two 24-bit address counters up or down; a 24-bit
  "left" counter and a 12-bit piece counter; a compare for the overlap direction and the range checks; a place decoder
  (block RAM for `$4000-$7FFF`, the outside RAM for the rest: a place 0 copy that crosses `$8000` changes memory
  mid-way); a buffer of 32 bytes with byte lanes so source and target need not be aligned; a hold on the processor; a
  "draw what is marked" request to the engine, then a wait for its busy line.
- **The hold and the interrupt** (mid review, finding 1): the DMA holds the processor by the same signal as the engine
  wait, so the interrupt request's length counter stops during the hold as it does for WAIT (`FPGA_ARCHITECTURE.md`
  3.6). A plain clock-enable hold would let the 32 T request run out during a go of up to 16,384 ticks.
- **Outside:** nothing new. The RAM chip already planned.
- **Memory and timing:** 4 ticks a byte is 448 bytes a screen line, read and written. The DMA takes the processor's
  place in the arbitration (display and sprites still first, engine last): 448 16-bit slots a line against the
  processor's 75 to 598 (V `FPGA_ARCHITECTURE.md` 2.5). (End review, finding 1, replaces what stood here: that is more
  than the processor at 1x-4x and less than at 8x, so the worst line is unchanged; at 1x the engine's share during a go
  falls to about 65%; on 8-bit RAM with one slot a tick a go does not fit.) On SDRAM it must move bursts or words, not
  single bytes (section 8).
- **Size:** 300 to 500 LUTs was the study's guess (V `FPGA_ARCHITECTURE.md` 4.1, marked I there); with the buffer and
  alignment, 400 to 800 (I).
- **Unknown:** the memory controller; everything about timing on a real board.

### 6.4 Later: devices (owner question 3; not built in this step)
Kept so the registers need no change when they come. Place 3 is a device register, the same one for every byte; status
b2 **WAIT** (the device had no byte or no room; with MORE) and b3 **END** (a storage source reached the end of its file;
"left" says how many bytes were not delivered); error 3 "that register cannot be streamed", error 4 "the device
reported an error or is not open". Candidates: storage's `$C7` (`STEP_E_PLAN.md` kept it a fixed port for this, V), a
network stream (roadmap 4c), and for picture files the cell records `$5C`. Palette `$43` and sprite records `$61` are
at most 768 bytes: `OTIR` is enough. A paced mode for sampled sound (one byte every N lines, in the background) is a
different design. What the draft found, for that later step: storage is limited by its invented 1,500 T refill
(V `core/storage-part.js` `BUSY_VT`), so 192K from a file is about 0.35 s against 1.25 s by `INIR` at 1x (V
`STORAGE.md`) and almost no gain at 4x and 8x; the FPGA needs a ready handshake with the storage helper.

## 7. Tests, demo, speed test
Add to `tests/run.mjs`: `dma` (`test(TYPED)`), `dma-speed` (`alone`).

### 7.1 `tests/dma.mjs`
1. Absent: `$F0` reads 0 on a machine without `*` commands. Present: `$F0` 1, `$04` bit 4.
2. Every source and target pair copies the right bytes; fill; length 0; 1; 4,096; 4,097 (MORE once).
3. Overlap both ways, by 1 byte and by more than a piece, in places 0, 1 and 2, against `copyWithin`.
4. Each error code, one case each, with all memories compared before and after: nothing moved. Ends exact: last byte of
   each place allowed, one more refused. Place 3 is error 1.
5. Slot 5 paged to a bank and write-protected: place 0 at 40960 still reaches stock RAM, and the bank is unchanged.
6. Times by hand: ticks for a copy, a fill, the rounding; the same at 1x and 8x.
7. A machine-code loop filling 512K while `FRAMES` runs: the count matches the elapsed time (no interrupt lost). Also a
   video copy issued right after a full mode 6 `*copy`, timed so that the frame ends inside the engine wait: the
   interrupt still comes (the case one stall per go exists for).
8. SCLD 2 mode 2: a copy into `$4000` appears in the picture (watch); with hold, it does not. A copy from video memory
   right after a box command contains the box.
9. Reset and `NEW` clear the registers and abandon a transfer.
10. The same through a Z80 program using `demos/dma.inc`.
11. Stock unchanged: `rom-compare` and `programs` still match with the part fitted (`--fit`, as earlier parts). Stop if
    they do not.

### 7.2 Typed test (M2, real keys, screen looked at; add to `tests/dma.mjs` or `tests/dma-words.mjs`)
These are the owner's keys; run them first. A direct command starts from a cleared screen (V `tests/commands-more.mjs`),
so the first line prints what is kept.
```
PRINT "KEPT": *dma 255,16384,0,0,6912      (KEPT is saved in bank 0)
*dma 0,0,255,16384,6912                    (the screen starts clear; KEPT comes back)
*dma 254,255,255,16384,2048                (the top third turns solid)
*dma 254,0,0,0,100000                      B
*dma 255,0,0,0,1                           B
```
Also: in a program line, capitals on entry, `*dma` without added memory = J, with expressions as numbers, and in mode 2
a program `10 *mode 2: *box ...: *dma 256,0,0,0,49152: CLS: *dma 0,0,256,0,49152: PAUSE 0` brings the picture back.
`*put`/`*get` tests still pass.

### 7.3 Demo "Block copy" (`demos/dma.bas`, on `c:`, needs `*` commands, SCLD 2, added memory)
Follows `DEMOS_PLAN.md` section 2 (captions, any key moves on, readable listing, runs off its last line).

| Stage | On the screen | Caption (at most 32 letters) |
|---|---|---|
| 1 | stock screen with a title and a bold pattern; BASIC's `PEEK`/`POKE` loop copies one pixel row at a time, visibly crawling, for about 3 seconds (8 rows), then stops | `BASIC copies a byte at a time` |
| 2 | `*dma` keeps the screen, `CLS`, `*dma` brings it back in one blink; the statement is printed large enough to read | `*dma: the whole screen at once` |
| 3 | mode 2: a night sky with stars and a moon is drawn with `*box`, kept in banks; then a town by the sea, kept after it. Together a picture two screens tall | `Drawn once, kept in memory` |
| 4 | **the showpiece:** the view rises smoothly from the sea to the stars and back, twice, by `*dma 0,y*256,256+24*d,0,45056: *flip` | `Two screens tall: *dma, *flip` |
| 5 | the demo times 50 copies with `@frames` and prints the measured copies a second | `45K, copied n times a second` |
| End | | `Type LIST to see how` |

- 45,056 bytes is 176 mode 2 lines, so the two-line lower screen holds the captions; print them on both pictures. The
  two pictures are 88K: the 128K machine holds them.
- `*camera` cannot do stage 4: it wraps within one picture.
- Add the entry to `DEMOS` in `app/lab.js` (about line: `BASIC: copy memory; a tall picture rolls by.`), the tape in
  `demos/basic-tape.mjs`, checks and PNGs in `tests/demos.mjs`. **Look at the PNGs**, and watch the roll in a browser.
- The Demos panel already has eleven rows. Run `ui-layout` and `demos-page` at 1024x600; shorten the about lines if it
  no longer fits; if it still does not, stop and ask.

### 7.4 `tests/dma-speed.mjs`
Frames by the program's own counter, at 1x and 8x: `*dma` against a machine-code `LDIR` for 6,912 and 49,152 bytes;
`*get`; 192K `*copy` against DMA in mode 6; and the host milliseconds for a 192K transfer. It fails only if a copy is
wrong. Put the numbers in `docs/DMA.md`, marked simulator only.

## 8. Will it work on a Tang Nano 20K?
**Expected yes (estimate; nothing synthesised, placed or tried), if the DMA moves words or bursts, not single bytes.**

### 8.1 Logic and block RAM
| | Board has (V `FPGA_BOARD_CHECK.md`) | Whole machine without DMA (I, `FPGA_ARCHITECTURE.md` 4.1, 2.2) | DMA adds (I) |
|---|---|---|---|
| LUTs | 20,736 | 9,000 to 14,000 (the study's sum had 300 to 500 for DMA) | 400 to 800, under 4% of the chip |
| Block RAM | 828 kbit, 46 blocks | about 388 kbit, 28 blocks | none, with the 32-byte buffer in LUT RAM; at most one block |

The study's memory controller estimate (400 to 600 LUTs) was not made for an SDRAM controller shared by four clients
in bursts; expect more (I: 800 to 1,500). It still fits on these figures.

### 8.2 Where each place lives there
| Memory | Where (I, `FPGA_ARCHITECTURE.md` 2.1) | For the DMA |
|---|---|---|
| `$4000-$7FFF` | block RAM, two ports | uses the processor's port; the display has the other. A byte a tick is easy |
| `$8000-$FFFF`, added, video | the one SDRAM (8 MB, 32 bits wide, V; about 2.5 MB needed) | reads and writes share it |

So most copies have source and target **both in SDRAM**: read a burst into the buffer, write a burst out. Overlap stays
right, because each buffer is read whole before it is written and the buffers go in the copy's direction.

### 8.3 SDRAM clock and time (I: SDRAM figures from memory, no datasheet opened)
**The clock.** The exact 28.224 MHz needs both PLLs (V `FPGA_BOARD_CHECK.md`); the second makes the 141.12 MHz
serialiser clock. A Gowin PLL gives one frequency and fixed divisions of it (I, from memory of the clock guide [G2]:
an even divider of 2 to 128, a divide by 3, and the divide by 5 that makes the tick), so the draft's "three times the
tick, about 85 MHz" is **not** available there. The SDRAM clock tied to the tick is **70.56 MHz** (141.12 / 2; 2.5
SDRAM clocks a tick, a fixed 5:2 pattern) or 141.12 MHz itself (fast for this chip; I). The figures below use 70.56,
CAS latency 2, 32 bits wide.

| Access | Cost |
|---|---|
| One random access (a byte or a word) | the RAM busy about 7 clocks, 2.8 ticks |
| A burst of 8 words, 32 bytes | about 14 clocks, 5.6 ticks |
| Refresh | about 4 a screen line (4,096 rows in 64 ms), about 11 ticks in 1,792 |

A screen line is 1,792 ticks. Worst case, mode 6 with 16 sprites, the engine at its full rate **and** the DMA:

| User | Bytes a line | Ticks, in bursts |
|---|---|---|
| Display | 1,024 | 180 |
| Sprites | 512 | 130 |
| Engine, 14 million 16-bit slots a second | 1,778 | 310 |
| DMA at 4 ticks a byte (448 copied: read and written) | 896 | 160 |
| Refresh | | 11 |
| **Sum** | | **about 790 of 1,792** |

- With bursts the DMA has about eight times the speed the plan asks of it.
- **With one byte per access it does not fit:** 448 x 2 x 2.8 = 2,510 ticks, more than the whole line. With one aligned
  32-bit word per access (about 630 ticks) the line sums to about 1,260: it fits, with less room.
- A copy that touches video memory waits for the engine, so those two never compete there; a copy of added memory may
  run while the engine draws, which the sum above includes.

### 8.4 At each CPU speed
The processor is stopped during a go, so the copy itself is the same at every speed. What differs is the processor's own
code on this board (V `FPGA_ARCHITECTURE.md` 2.7, marked I there; worse at 70.56 MHz than the study assumed, I):

| CPU | Processor's own accesses to SDRAM | DMA |
|---|---|---|
| 1x | no waits expected | as the plan |
| 2x | a rare wait when a burst is in the way (a burst plus an access is about 300 ns against 283 ns) | as the plan |
| 4x | waits when a burst or a refresh is in the way | as the plan |
| 8x | waits on almost every access, or 8x is left off | as the plan |

At 2x to 8x the setup loop and any `LDIR` run slower there than in the simulator, so the DMA's advantage is larger
than section 5.2 shows. None of this is new with the DMA.

### 8.5 Sharing with the display and the engine
Order: display and sprites (they read a line ahead), then the DMA (standing in for the processor), then the engine.
No burst longer than 8 words, so the display never waits more than about 6 ticks. The DMA needs a "draw what is
marked" request to the engine and the engine's "busy" signal, and the watch's mark bits on its writes to
`$4000-$7FFF`.

### 8.6 What the plan does so as not to promise what the board cannot give
1. A go moves **at most** 4,096 bytes and may move fewer: hardware may end one early.
2. The times in section 3 are the **simulator's** invented model. `docs/DMA.md` says that no program may count on them,
   and that no board has been measured. The DMA holds the processor, so a slower board only holds it longer; nothing
   breaks.
3. The FPGA note requires word or burst transfers on SDRAM.
4. No claim of "no waits at 2x to 8x" on this board.

**Open (not checked):** the PLL output rules above (from memory: check the clock guide [G2] in the maker's tool before
designing the controller); whether the in-package SDRAM and the controller close timing at 70.56 or 141.12 MHz; the
controller; open-tool support for the in-package SDRAM; the chip's real timing. With the one-PLL 28.200 MHz set-up the
second PLL is free for the SDRAM clock, but not locked to the tick (not worked out).

## 9. Parts and commit points
One Sonnet builder, straight through, committing each part when its tests pass, never pushing. It stops only for an
owner decision, a test failing twice, or `programs`/`rom-compare` no longer matching stock. One `STATUS.md` line per
part. Two Opus reviews (after M1, and at the end): ask the owner before starting one.

| Part | Builds | Done when | Commit |
|---|---|---|---|
| **M1** the part | `core/dma.js`, `hwregs.js` map, `config.js` fitting, `video.freeAt`, `demos/dma.inc` | `tests/dma.mjs` items 1-11; `engine-time`, `scld2-watch`, `speed-regs`, `sound2`; `rom-compare`, `programs` | `M1: DMA part, registers $F0-$FF` |
| **M2** BASIC | `*dma` in bank F2, `*put`/`*get` through the part (old `LDIR` removed), `commands.bin`, `COMMANDS.md`, manual | the typed test; `commands`, `commands-more`, `commands-bin`, `fast-numbers`, `demos flipbook` | `M2: *dma; *put and *get use it` |
| **M3** ship | demo, speed test, documents | demo test and PNGs looked at; `lab`, `page`, `ui-layout`, `demos-page` | `M3: DMA demo, speed test, notes` |

M3 documents: `docs/DMA.md` (registers, rules, the FPGA note of 6.3, section 8 in short, speed numbers);
`HARDWARE_CONTROL.md` register table and "still open"; `MACHINE_PLAN.md` line 28, section 3 registers (`$F0-$FF` DMA)
and section 7; `FPGA_ARCHITECTURE.md` rows "DMA" in the part list and 4.1, 2.6 item 5 (new demand, 6.3), and a line in
2.8 that the slot counter does not count DMA goes (448 slots a line during a go, computed); `PI_HARDWARE.md`;
`ACCURACY.md` (all invented); `STATUS.md` roadmap row 4b0 (devices still to come); `manual/index.html`. Before a push:
the full suite by a low-cost agent (`node tests/run.mjs --all --jobs N`), and ask.

## 10. Questions for the owner
1. **The processor stops while the DMA copies** (0.6 ms at most at a time), rather than running beside it.
   **Recommend yes:** simpler, safe, buildable.
2. **The word:** `*dma from-bank,address,to-bank,address,length`, with 255 = the 2068's own memory, 0-223 = added
   memory, 256-319 = video memory, 254 = fill. **Recommend yes.**
3. **Memory only for now.** Files, network and sampled sound go through the DMA later, with the first thing that uses
   them (for example pictures from files). **Recommend yes:** nothing uses them yet, and from files the gain is small
   above 1x.

## 11. Review 2026-12-07 (before building): what changed and why
Checked against the code and documents named in each line; the build of the command banks was run in memory only.

| Changed | Why |
|---|---|
| Devices (place 3: `$C7`, palette, cell and sprite records), WAIT, END, errors 3-4 moved to "later" (6.4, question 3) | no user in this step (BASIC's file words stay as they are); palette and sprite records are too small to gain; from files the gain vanishes above 1x (V `BUSY_VT` is in video T-states); it removed two status bits, two errors, two tests and the FPGA's unknown storage handshake. The registers keep room, so nothing changes when they come |
| Fill at 4 ticks a byte, not 2 | one rule for every byte; the fill was never the fast path (`*box` is) |
| The `core/bus.js` fix dropped; one `bus.stall` per go, with a new `video.freeAt` that returns a time instead of stalling | the lost interrupt was real (V: `stall` moves `stallFrom`, `endFrame` subtracts from it), but one stall cannot cause it and needs no change to shared code. The straddle test stays |
| The interrupt delay corrected | the engine's wait can be a 14 ms copy plus up to 7 ms of watch work, not 14 ms at most; the DMA adds 0.58 ms to what processor code meets today. The `EI` edge is named |
| The part is a register part only; no `dma: null` option | it reaches stock RAM and the bus through `scld.ram`/`scld.bus` (V), as the SCLD 2 does; "absent" is tested on a machine without `*` commands |
| Slot counter work removed from M3 | a DMA go's demand is fixed (448 slots a line) and is written in `FPGA_ARCHITECTURE.md` instead; 2.6's "no new demand" was wrong and is corrected |
| Typed test rewritten | a direct command starts from a cleared screen (V `tests/commands-more.mjs`), so the draft's first line saved a blank screen and its "it is back" showed nothing; the mode 2 check is now a program line |
| `*put`/`*get` switch decided here, its question removed | only speed changes; checked against the tests for write protection, a program's slot and a waiting high byte. The Flip book's bound is the only number that moves |
| Tang Nano 20K: SDRAM clock 70.56 MHz, figures redone | 85 MHz cannot come from the exact clock set (I, PLL dividers); at 70.56 the worst line is about 790 of 1,792 ticks, still fits; 2x may see a rare wait |
| Place 0 crossing `$8000` named in the FPGA note | it changes from block RAM to SDRAM mid-copy |
| Demo stage 1 bounded to about 3 seconds | the full crawl would take over a minute |
| Verified and kept | `$F0-$FF` and bit 4 free; `*dma` fits in F2 (911 below, 3,139 above the gate); 255/0-223 numbering matches `*put` and the slot registers; DMA and `LDIR`/`*copy`/`*box` times recomputed; sound, tape and the slow door unaffected; watch and beam catch-up through `beforeWrite`; overlap by direction |
