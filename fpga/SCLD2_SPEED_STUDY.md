# SCLD 2 above 1x: how LeapNext runs at 4x on the board (fresh Opus, 2026-12-22)

Paper study. Nothing was built, simulated or run for it. It replaces section 3.8, owner decision 4 and the order in `fpga/DESIGN_REVIEW_BEFORE_R2.md`, and the line "stay at 1x" in `fpga/SCLD2_REST_PLAN.md` sections 2 and 15.

Marks: **V** measured, or read in the source or a report. **C** worked out from V. **I** estimate. **U** unknown. By F-66 no C or I figure is a claim that something fits. Not tried on a Pi 400 as a board feature (the lab runs all speeds there).

## Summary for the owner

- **4x in the SCLD 2 modes looks possible, and cheap: about 40-80 cells and no block RAM (I).** The memory has the room. What forces 1x today is one line of logic, put there because the picture had no turn at the memory above 1x.
- **The method:** the picture first uses the free moments in the processor's own instruction fetches. If a line is still falling behind, the processor is held for a moment. The picture never breaks up; the processor gives way.
- **What you would see (C/I):** LeapNext's normal screen (mode 2) at 4x in ordinary code, and the 64-column editor (mode 4) at about 3.7x. Both of those are without sprites. Mode 6, and mode 5 with sprites, need R3's faster memory jobs to stay above 3x.
- **It is not exactly the lab's 4x.** Programs do the same things, but some code runs a few percent slower than in the lab. At 1x nothing changes.
- **2x is only a fallback.** It is no easier for the memory, so it needs the same method. If the chip's timing fails at 4x, the whole board drops to 2x, the stock picture too.
- **Do it next, as soon as R1 passes, before sprites.** It touches the CPU's clock hold and the slot rule, but not the critical part of the memory controller.
- **LeapNext cannot save or load anything on the board** until the `c:` storage door exists, and it has no tape. After speed, I put storage ahead of sprites.
- **The stock-screen link (R4) and the extra windows (R5) are not used by LeapNext at all (V).** They move to the end. LeapNext's set is then about 14,040 cells (I), less than the 14,978 we have already placed (V).

### Actions, in order

| # | Do | Size |
|---|---|---|
| 1 | F-180's two builds pass; R1 is committed | running |
| 2 | **SP0:** `$08` reads the wanted speed while an SCLD 2 mode forces 1x (section 7). Put `SPEED.TXT` = `4` in LeapNext's card folder: without it the board's ceiling is 1x (V, F-101) | about 5 cells (I) |
| 3 | **SP1:** 4x in modes 1-4 with single jobs (section 4), one release and one debug build before the long test run | 40-80 cells (I) |
| 4 | A board session with **LeapNext's current build** at 4x | none |
| 5 | Storage `c:`, then the rest in section 8's order | section 8 |

### Decisions for the owner

1. **May the processor be held for the picture above 1x?** This is the one real choice. Yes: 4x now, a little slower than the lab in some code. No: stay at 1x. An exact 4x cannot be promised (section 3). **Recommended: yes**, recorded as a new difference, SC19.
2. **The order in section 8:** storage before sprites, R4 and R5 last. **Recommended: yes.**
3. **The helper chip for storage and network** (a Pico-class or ESP32-class board). Its link and firmware are not designed (V, `docs/STORAGE.md`). Choosing it early lets that work run beside the FPGA work. One chip could also carry the USB keyboard.
4. **If SP1's build misses timing and one correction does not cure it:** the whole board at 2x in every mode (`TOP` = 1), or keep 4x for the stock picture and leave the SCLD 2 modes at 1x? **Recommended: 2x everywhere**, because LeapNext is always in an SCLD 2 mode.

## 1. What forces 1x today

| # | Constraint | Where | Real limit? |
|---|---|---|---|
| 1 | `sc_1x` = "the mode is not 0" is joined to the tape's input of `ts_speed`, so the base speed becomes 1x | `ts_top.v`, `ts_machine.v` (V); F-142 | no, it is the consequence of 2 |
| 2 | Above 1x a job for refresh, tape, display or engine starts only at `rslot_ev`: the first refresh row of an opcode fetch, or a contention stop with 4 or more ticks left. At 1x there is one a T-state | `ts_machine.v`, `ts_sdram_port.v` (V) | **yes: too few turns for the picture in the worst case** |
| 3 | At 4x the byte goes from the memory straight into the T80 one fast clock after it arrives. If any other job is running when a read is due, the read starts late and **the T80 takes a wrong byte**. It does not wait | `ts_sdram_port.v` (V) | **yes: the rule every new job must respect** |
| 4 | The display asks for its line one line ahead, one word at a time (V, `scld2_disp.v`) | | no: this gives a whole line of slack |
| 5 | A DMA holds the CPU, and above 1x every clock is then a slot. The DMA's reads already give way to the display (V, `slot_want`) | `ts_dma_mv.v` | probably not; to be tested |
| 6 | While the CPU waits for the engine, every clock is a slot at any speed (F-166, V) | | no: this already helps |

**Nothing has ever tested the engine or the display above 1x.** In mode 0 the engine refuses commands, and in modes 1-6 the speed is 1x (V, `tests/fpga-scld2m.mjs`, `speed`). F-155's figures for the engine at speed are estimates.

## 2. The memory budget

One line is 7,168 fast clocks at every CPU speed. A single job takes 12, a burst of four words 15.

**The CPU's share (C).** Reading as fast as a Z80 can (a read every 3 T-states): 25% of the line at 2x, 50% at 4x. Even mode 6 with 16 sprites, in bursts, adds 1,572 clocks (22%). So the memory has the room at 4x. The question is only *when* a job may start.

**Turns at 4x, in fast clocks from the start of a T-state T1 (C on V):**

| Cycle | CPU job | Next CPU job | Free | Use |
|---|---|---|---|---|
| Opcode fetch, 4 T | 5 to 17 | 37 | 20 | today's slot goes at 22 and ends at 34: 3 to spare |
| Read, 3 T | 5 to 17 | 29 | 12 | one job exactly, none to spare: **not used** |
| Port access | none | | 24 or more | one job, easy: **new** |

A burst (15) from clock 22 would end at 37, with nothing to spare. So bursts are for holds only.

**Jobs needed a line against turns available.** One turn an opcode fetch:
- Ordinary compiled Leap code takes 8.8 T an instruction (C, from `int-for` in LeapNext's `docs/SPEED.md`: 116,899,872 ticks for 1,656,681 instructions). That gives about **100 turns a line at 4x** and 51 at 2x.
- `LDIR` gives 85 at 4x (C). A worst case, a 19 T instruction with one fetch, gives 47 and 24 (C).

**Resulting speed (C on I).** Each missing job is charged 16 fast clocks of hold (I). Only 192 of 262 lines carry a picture. Engine work comes on top.

| Mode | Jobs a line, with refresh | 4x, ordinary code | 4x, worst code | 4x with R3's bursts, all in holds | 2x, ordinary | 2x, worst |
|---|---|---|---|---|---|---|
| 1 | 43 | 4.0x | 4.0x | 3.9x | 2.0x | 1.9x |
| 2, 3 | 75 | 4.0x | 3.8x | 3.9x | 1.9x | 1.8x |
| 2, 3 + sprites | 139 | 3.7x | 3.3x | 3.7x | 1.7x | 1.6x |
| 4 (editor) | 139 | 3.7x | 3.3x | 3.7x | 1.7x | 1.6x |
| 4 + sprites | 203 | 3.1x | 2.9x | 3.6x | 1.4x | 1.4x |
| 5 | 139 | 3.7x | 3.3x | 3.7x | 1.7x | 1.6x |
| 5 + sprites | 267 | 2.6x | 2.4x | 3.5x | 1.2x | 1.2x |
| 6 | 267 | 2.6x | 2.4x | 3.5x | 1.2x | 1.2x |
| 6 + sprites | 395 | 1.5x | 1.5x | 3.2x | 0.7x | 0.7x |

How to read it:
- **Modes 1-4 are good with single jobs.** LeapNext's two main modes need no bursts.
- **Modes 5 and 6 should wait for bursts.** The burst column does not depend on what the program does.
- **2x is no easier for the memory.** There are half as many fetches a line, so the picture must hold the CPU more. The 2x columns count one turn a fetch; at 2x there is also room after each read (C), which could win much of this back.

## 3. The options

| Option | What a program sees | Cost (I) | Verdict |
|---|---|---|---|
| **A. The CPU is held when a line falls behind** | slightly slower code above 1x, varying with the picture; the same results | 40-80 cells, no block RAM | **yes** |
| B. A job after every read too, no holds | nothing, if it always worked | 10-30 cells | no: no spare clock, and a 19 T instruction still gives too few turns, so the picture could break up |
| C. Bursts (R3a) | nothing | in R3's budget | yes, for modes 5 and 6, on top of A |
| D. A CPU cache | faster, but uneven | 300-425 cells (I, F-114's plan) | not for 4x. It belongs to 8x |
| E. Picture or ROM in block RAM | nothing | a mode 2 picture is 48K = 24 blocks (C); 7 are free (V) | impossible for pictures |
| F. NextNano's way: the CPU waits on every miss, plus a small cache | uneven speed | a new CPU path | its idea is what A uses, but only when needed |

**Option A against the lab's rules:**

| | |
|---|---|
| New, **SC19** | above 1x in an SCLD 2 mode the CPU may be held some T-states at an opcode fetch. Delay loops and frame counts can differ from the lab's by the table above |
| Ends | SC2, and SC18 with it |
| Stays | SC1, SC3 (partial work seen while the engine runs), SC4, SC5, SC9, SC10 |
| Must be measured again | SC4 (engine rate while the CPU runs) and SC8 (longer DMA holds), both at 4x |
| Must not change | anything at 1x; mode 0 at any speed, tick for tick |
| Frame interrupt | the hold must count as a pause, as the SCLD 2 wait does (F-153 (4)), or a request could be lost |
| Sound | `CBEEP` runs at 1x, so its pitch is safe. A program's own speaker loop above 1x gets some jitter |

## 4. The design for the builder (SP1)

1. **`ts_speed`:** `sc_1x` leaves the tape input. A build parameter gives the top speed in SCLD 2 modes (4x, 2x or 1x), so a fallback for a fault in behaviour is one constant. Modes 5 and 6 keep 1x until R3b.
2. **"Behind" flag, `scld2_disp`:** a register, set when the words fetched are fewer than the line's clock calls for: one word every 12 machine clocks in mode 4, 24 in modes 2-3, 48 in mode 1. That finishes a line in 1,536 of its 1,792 clocks. R2 adds the sprites' own flag to it.
3. **The hold, `ts_contend`:** when the flag is set and the speed is above 1x, withhold the clock enable that ends an opcode fetch's **T3**. No CPU memory job is open there. End it on the T-state grid. It joins `pause`, and it makes every clock a slot, as a DMA hold does.
4. **The trap: letting go.** After the release the next CPU job starts 13 fast clocks later at 4x (C). The last single job may start at most 1 clock after the release, and a burst at the latest 2 before it. The present "every clock is a slot" signal passes through two registers and would let one start up to 5 after. **So the slots must be closed one T-state before the CPU is released.** Get this wrong and the T80 reads a wrong byte.
5. **One more turn:** the first row of a port access. LeapNext drives the chip by `OUT`, so these are common, and they also feed the engine while a program polls `$52`.
6. **The engine must not starve.** In mode 4 the picture can take every turn on picture lines. Commands and parameter writes that wait are safe (all clocks are slots then). A program that polls gets only the 70 other lines and port turns. If a polled box takes more than 2 times its 1x time, let a waiting engine job raise the hold too, at most once an instruction.
7. **`slot_want` and the DMA:** test a 1,000-byte DMA at 4x in modes 2 and 4 with the engine filling. Display-RAM targets give way only in mode 4 today (V, `m4`); above 1x they may need to in every SCLD 2 mode.

**Nothing changes in `ts_sdram.v` or in the choice of the next job in `ts_sdram_port.v`.** F-165's and F-180's rule is kept: every new condition is a machine-clock register before `slot_m` or `free_m`.

**Tests** (one new file beside `fpga-scld2m`):
- Mode 0 at 1x, 2x, 4x and every SCLD 2 mode at 1x: tick for tick as before.
- Modes 1-4 at 2x and 4x: the R1 scripts. Pictures, records and video memory equal the lab at the end; time is not compared.
- LATE 0, 0 late lines, refresh gap under 1,757, with the worst instruction, `LDIR` and a polling loop.
- **A check that every CPU job at 4x starts on its exact clock** (the `go_late` idea of F-104).
- Interrupts counted over 300 frames. A DMA over picture lines.
- Planted faults: slots closed one T-state late; the hold left out of `pause`; the "behind" flag stuck low.

## 5. Cells, block RAM and timing

| Item | Cells (I) |
|---|---|
| Speed input and cap | 2-5 |
| "Behind" flag | 15-30 |
| Hold and its early close | 15-30 |
| Port turn, engine share | 8-15 |
| **Total** | **40-80**, no block RAM |

R1's release build is 11,870 cells and 39 block RAM (V). The 4x logic itself is already in it.

| Timing risk | Assessment |
|---|---|
| The memory clock (112.9 MHz), where C6 and R1 missed | **not touched by SP1**. But any added logic moves the placement, and the debug build had 0.020 ns before F-180 (V) |
| The machine clock (28.2 MHz) | C6 reached 30.1 MHz (V), about 2.2 ns to spare (C). The new hold reaches the CPU's clock enable, which goes to every T80 register: feed it from a register and join it at the last level |
| The 4x byte path | unchanged. It must pass as now |
| If it misses 0.3 ns | one Opus correction; then `TOP` = 1, which takes the 4x paths out of the chip and drops the whole board to 2x (owner decision 4) |

The cap for SCLD 2 modes alone (section 4, item 1) does not cure a timing miss, because the 4x paths stay in the chip. It is for a fault in behaviour: if 4x gives late bytes or late lines and 2x does not, the SCLD 2 modes run at 2x while the stock picture keeps 4x.

**No Fable review is needed to start.** The case for one: SP1 or R2 misses in the memory port after F-180. That is the same trigger as in section 5 of the design review.

## 6. What must change now in the R2 and R3 plans

| Plan | Change | Why |
|---|---|---|
| Section 6 | "All of this is at 1x only; above 1x nothing changes" is wrong from SP1 on. State both tables: 1x, and above 1x | |
| F-173, second slot | keep it, 1x only. It is not needed for speed | 1x must stay exact, so it cannot use holds |
| R2 sprites | the sprite fetch has its own "behind" flag into the hold, and counts in `slot_want` | sprites come before the display in the order, but have less time |
| R2 | the load test runs at 1x **and** 4x, in modes 2 and 4 | |
| R2 | **`$84` is no longer optional** (my S7) | LeapNext's `HIT()` uses it (V) |
| R3a bursts | allowed at clock 10 (1x) and **in holds above 1x**, never in a fetch turn. The slot carries its kind: one word or up to four | section 2 |
| R3a | the display and sprite fetch must accept one word and four words mixed in one line | above 1x both kinds occur |
| R3a | the early close counts 15 clocks, not 12, when a burst may start | the trap in section 4 |
| R3a | the burst capture must hold several bursts (my B1) | now needed in every hold, not only in the SCLD 2 wait |
| R3b | modes 5 and 6 get their 4x here, with the load test at 4x | the table |
| DMA to video | becomes its own step, before bursts. Its start waits for the engine's real end | LeapNext's `MEMCOPY` uses it (V) and needs no bursts |

## 7. `$08` and `CBEEP` (SC18)

**What happens now (V).** `$08` reads the speed in effect, which is 0 while an SCLD 2 mode forces 1x, but a write is stored. `CBEEP` in `banks/ln_hw.inc` reads `$08` (0), writes 0, plays, then writes back 0. LeapNext's wanted speed is lost until `SPEED` or `NEW` sets it. Today that is invisible, because the board is at 1x anyway. **With SP1 it would be a real fault if any forced 1x stayed.**

**Fix on the board (SP0):** the read of `$08` leaves out the SCLD 2 term: it gives the smaller of the setting and the ceiling, and 0 only while a tape plays, as the lab does. Until SP1 works, `SPEED()` then answers 4 while the board runs at 1x. That is the lesser fault, and it ends with SP1. It also covers modes 5 and 6 until R3b.

**LeapNext needs no change** if this is done. Its own proposed fix (write nothing when `$08` reads 0) does no harm.

**Two more points for LeapNext at 4x:**
- A cold start writes `$08` = `$09`, the ceiling (V). So with `SPEED.TXT` = 4 LeapNext asks for 4x by itself. `SPEED.TXT` on a real card has never been tried (V).
- The slow door's 1x ranges are fixed addresses in any HOME ROM, in the lab too. In LeapNext they fall on its font, a few instructions for block graphics and one boot step (V, `home.lst`), so the loss is small (C).

## 8. All remaining work, ordered around LeapNext

What LeapNext uses was read in its sources and in `fpga/SCLD2_FIT.md` 1.1 (V). `roms/leapnext-*` here is older than its `out/build/` (V, the files differ): refresh the copy, by the approved route, before the board session.

| Order | Step | LeapNext words that need it | Cells / block RAM (I) | Notes |
|---|---|---|---|---|
| 0 | R1 finished | `PICTURE`, `FLIP`, `CAMERA`, `FLASH` | in the 11,870 / 39 (V) | F-180 |
| 1 | **SP0, SP1** speed | everything; `SPEED` | 45-85 / 0 | sections 4, 7 |
| 2 | Board session: LeapNext at 4x | | | monitor, sound, keys and the release build are all still unchecked |
| 3 | **Storage `c:`** | `SAVE`, `LOAD`, `FILES`, `OPEN`, pictures | 300 / 1 | needs the helper chip and its firmware: owner decision 3. The FPGA half can be built and tested against a PC |
| 4 | **Second AY and the new keys** `$20-$25` | `SOUND 2`, `KEY()`, editor keys | 500 / 0-1 | no outside part; can go before 3 if the helper is late |
| 5 | DMA to video memory | `MEMCOPY` | in R3's 360 | `REG` needs nothing of its own |
| 6 | F-173, then RS, first half: stock ROM from the card | none | 100 / -11 | only to free block RAM for sprites |
| 7 | **R2** sprites, with `$83` and `$84` | `SPRITE`, `MOVE`, `TOUCH()`, `HIT()`, `GRAB` | 850 / 5 | the largest risk in timing |
| 8 | R3a bursts, then R3b | `MODE 5`, `MODE 6` at speed | 360 / 1 | mid review after R3a |
| 9 | **Network** | `w:`, `n:`, `NETID` | not designed (U) | same helper chip as storage; optional for LeapNext |
| | **LeapNext complete** | | **about 14,040, without the network** | |
| 10 | RS, second half: tapes and screen ROMs | none | in RS | Classic only |
| 11 | R4 stock-screen link | none (V) | 600 / 1 | Classic+* BASIC in modes 1-6 needs it |
| 12 | R5 windows 2-7 | none; an unbuilt option (P12.7) | 250 / 0 | |
| 13 | RE | | | |
| 14 | Extras: `FILL`, scaled column, copper; 8x | none today | 210-470 / 1 | LeapNext's own note asked for the first two, but they need new LeapNext code |

- **Total with R4 and R5: about 14,890 cells (I).** Steps 10-12 are then the part that can be left out if the chip fills up. That is an owner decision, because the Classic+* demos in modes 1-6 depend on R4.
- **Block RAM (I):** steps 1-5 reach 40-41 in release and 43-44 in the debug build, of 46. That fits before the stock ROM moves out. Sprites do not, so step 6 must come before 7.
- Why storage before sprites: without it nothing typed on the board can be kept. Every other missing feature costs some words; this one costs the use of the machine.

**What changes in my earlier review:**

| Review | Now |
|---|---|
| Action 2, "RS, then R2" | still true, but speed, storage, AY and DMA to video come first, and only RS's first half is needed |
| Action 3, F-173 next | moves to just before RS |
| Action 10 and decision 1, the extras | after everything LeapNext uses, and after R4 and R5 unless the owner prefers them |
| Decision 4 and 3.8, "study 2x after R3a" | replaced: build 4x now, 2x only as a fallback |
| 3.8, "at 4x only 12 are left, so the CPU must wait" | half right: it need not wait on every access, only when a line falls behind |
| S7, `$84` may be left out | withdrawn |
| 2.4, first review after R3a | keep it, and add a short review of SP1, because it changes the CPU's clock hold |
| B1-B8, S1-S6, S8, R1-1 | stand. R1-1 becomes due only with R4 |

## 9. What only a build, the lab or the board can settle

- **A cheap first check, in the lab, before any HDL:** run LeapNext's current build at 4x and count opcode fetches and port accesses for each line, in the editor, a `PRINT` scroll, a sprite program and `FILL`. That replaces the "100 turns" figure, which comes from one Leap V2 benchmark. If mode 2 often shows fewer than 75, section 2's second column is too kind.
- The real hold length for one missing job (16 is an estimate).
- The engine's rate at 4x while a program polls, and whether item 6 of section 4 is needed.
- Slack of both builds with SP1. No arithmetic can promise it.
- How a hold looks and sounds on the real monitor.
- LeapNext's true gain: work done by the drawing engine does not get faster with the CPU, so text and drawing will gain less than 4 times.
