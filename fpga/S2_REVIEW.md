# Review of storage part S2: why the transparency test fails (Opus, 2026-12-24)

**Verdict: the visit mechanism is sound. S2 has two real faults in the RTL (1 and 2 below); the other failures are faults of the test. Do not start S5 before section 5 is built.**

Everything was run in a scratch copy with the bench of `tests/fpga-store-door.mjs`; the worktree's code is unchanged. Nothing was run on the board, and there was no release build of the fixes. **Proven** = shown by a run; **C** = worked out from the source; **suspected** = neither.

## 1. The failures

| Failure | Cause | Where | Proof |
|---|---|---|---|
| Visits at door addresses never end | `--visit-at` picks "every start at this address". The return fetches the **same address** again, which is again a start, so the bench forces the next visit there, for ever. A real trap does not do this: its cause bit is cleared when the program reads `$D1` | **test** | with the start that ends a visit left out: `gw-ret` equal (1 visit, 1,048 ticks), `gw-home` equal (300 visits), 6 frames each, with fix 1 |
| `store-mix` at 2x, 4x, 8x: only the EI bit | The visit falls right after `EI`. T80's "EI was the last instruction" bit is spent by the visit's own instructions. No harm: `imask` holds the interrupt until one instruction of the program has run | **test**, and the brief's list of what is not restored (3.4, ST6) lacks it | with the rule in section 3: equal at 2x (2 bits), 4x (4), 8x (1), 12 frames; every interrupt in the right row |
| `int-mix` at 4x: length | A visit runs over the end of the trace and is cut off. The next round's trace is a little longer, the visit is cut again, and so on (136 ticks a round in `gw-home`). Also, `if (js === ref) return` ends the "4 rounds" after 2 | **test** | the failing run's last visit ends on its last row. With no visit started in the last 8,192 ticks: equal, 195 visits, 10 frames |
| `gw-home`: keyboard `IN` | `--hdl-ports F4,FF,odd`: even ports take their byte from the JS row of the same tick. Visits move the rows, so the CPU gets an opcode (`$28`) as keys | **test** | with `even` added (keys and EAR come from the .inputs file): equal, 810 visits, 6 frames |
| `gw-ret`: interrupt flag | **Real fault, 2.1** | **RTL** | JS request 760 ticks, RTL 749, one visit. Fixed: equal, 855 visits, 6 frames |
| `boot` at 4x: no visit | None of the five addresses is ever reached in 8 frames (nor by `boot` at 1x) | **test** | the JS trace: 0 hits each. The slow door is reached by `f10-beep` |

## 2. Faults in the RTL

### 2.1 The frame request runs on before the visit is over (proven)
`vwin` ends when the return's last byte is taken. That read's T3 is still the visit's: 8 ticks at 1x, up to 7 more to line up with the video phase. If the return goes into the slow door, the line-up falls in the next T1. Each visit so takes up to 15 ticks from the request's 256. The brief (3.3) says "to the last tick of the visit". `f10-beep` at 4x fails for the same reason; fixed, it is equal (372 visits).

**Fix in `ts_machine.v`** (after `fetch1_t`; `vwin` itself stays as it is, the doors need it so):
```verilog
reg vtail = 1'b0, vt1 = 1'b0;      // the visit's last T-state, and the line-up of a 1x entry in the next T1
wire vt_end = vtail && !vwin && (fetch1_t || vt1) && (eff != 2'd0 || ph == 3'd0);
always @(posedge clk)
  if (rst) begin vtail <= 1'b0; vt1 <= 1'b0; end
  else if (vwin) begin vtail <= 1'b1; vt1 <= 1'b0; end
  else if (vt_end) begin vtail <= 1'b0; vt1 <= 1'b0; end
  else if (vtail && fetch1_t) vt1 <= 1'b1;
wire vpause_u = vwin || (vtail && !vt_end);
```
With this fix these are equal: `gw-ret`, `gw-home` (random and doors), `gw-tape` doors, `store-mix` at 4x and 8x, `f10-beep` at 4x, `f9-dma-int`. New planted fault: the pause ends with `vwin` (`gw-ret` finds it). `eff` and `ph` now reach the request counter: look at that path in the release build.

### 2.2 No 2068 program can reach the storage registers (proven). The most serious one
`docs/STORAGE.md`: a register is chosen with `OUT ($27),reg` and used at `$2F`. `ts_store.v` decodes the **port address** `$C0-$CF`, and the top passes only `a[7:0]`. A program run in the bench:

| | as built | with the fix |
|---|---|---|
| `$04` / `$C0` through the pair | `D1` (part present) / `00` (not loaded) | `D1` / `01` |
| `$C2` = 8 through the pair | nothing happens, no visit | a visit; `$C8` = 08 |
| raw ports `$C0`, `$C1`, `$C2`, `$C8` | answer, and make visits | `FF`, as before S2 |

So LeapNext would find no storage, and with the command hardware on, ports that belong to the stock machine are taken. No test saw it: every visit in the unit is forced, and the JS bench calls registers by number.

**Fix:** give `ts_storage`/`ts_store` the pair's chosen register (`gw_sel_o` in `ts_top`, `g_sel` in the bench top) as `reg_sel`:
`cpage = io_addr == 8'h2F && reg_sel[7:4] == 4'hC`, `r = reg_sel[3:0]`; the visit's ports keep `io_addr`. In both tops `ts_store` must win over the gateway: `xio_q = st_sel_c ? st_q_c : gw_sel ? gw_q : rc_xq`. Tried in the scratch copy: the right-hand column.

### 2.3 Read and found right
No change at 1x without a visit (C): with `trap` 0, all of `vis`, `vwin`, `vint`, `vsub` are 0 and `ts_mem`, `ts_irq`, `ts_speed` reduce to the old equations. `pfx` cleared in HALT changes only `fetch_clr`, which only a DMA's pause uses. The T80 patch is an output only. The present units have **not** been run on the changed RTL; `run.mjs` must do that. `spi_next`, the sweep, cause bits, `$C7` counts, bank 252-255 mapping: no fault found.

## 3. What to change in the test (none of it weakens it)
1. **Fixed addresses:** do not pick the start that ends a visit (`vsFrom >= 0` at that moment). Random picks may still hit it: that tests two visits in a row.
2. **EI bit:** take JS's bit only in the **first record after a visit**, only where JS has 1 and the RTL 0. Anywhere else it stays an error. Count and print them. Add it to ST6 in the brief: "EI's one-instruction delay is kept by the hardware, not by the Z80's own bit".
3. **Ports:** `F4,FF,odd,even`.
4. **End of the trace:** no visit starts in the last 8,192 ticks. Remove the early return so that all 4 rounds can run.
5. **`boot-at`:** replace by `f10-beep` at 4x with random visits. For the doors add `gw-tape` (reaches `$0068`, `$2009`). `gw-ret` reaches only `$0D31`, `gw-home` only `$0038`. Print which of the listed addresses were hit. **`$0008`, `$0055`, `$086B`, `$0898`, `$13CD`, `$146E`, `$1A45`, `$1A73`, `$25C8`, `$25D4`, `$2000` are reached by none of the scenes looked at**; the brief asks for them (typed commands: the `gw-door:` scenes, not tried).
6. **Visits while a request is up:** a new option, a visit at the first start with `vreq_o` = 1. Tried with fix 2.1: equal on `gw-ret` and `store-mix` at 4x. Without it the rule R4 is not tested at all.
7. **The visit itself must be checked.** Its time is an input to the comparison, so a visit that goes wrong inside but comes back is "equal". Fail if a visit is longer than the stub can be (about 5,000 ticks) and if the stub's visit counter differs from the bench's count.
8. **A scene without forced visits:** a program that uses `$C0-$C9` through the pair (as 2.2), at 1x and 8x, and reads the raw ports.

**Planted faults on the repaired test**
| Found by `store-mix` as set | Not found by it, found by | Cannot be found as they are |
|---|---|---|
| PFX, HALT, VISLATE, MASKVIS, R | INTEARLY and NOINTMASK: `int-mix`, one start in 40. PFXHALT: `store-mix` with a visit at `$9201` (the right RTL gives none there). STRADDLE: item 6 on `gw-ret`. IRQRUN: `f10-beep` at 4x (tried without fix 2.1 only: try again) | **DOORPAT**: with `gw-tape` the visit goes astray (37,952 ticks in place of 1,056) and the test says equal: needs item 7. **CONT**: changes only the visit's time; the stub must use `$4000-$7FFF`, and the bench must count contention stops in a visit (0 wanted). **WRLOW**: the board's memory drops the write anyway; plant it in `ts_board_mem` too, as PLANT_GW_GUARD. **VISEARLY**: harmless by design (the bytes come from `vbyte`): drop it |

Also still missing from the brief's list: a command bank shown, a reset in a visit, 300 frames with interrupts counted.

## 4. The driver (S3): 7 MHz SPI is too slow for a visit at 8x (proven on the JS bench)
Visits run at the board's top speed, now 8x. `OTIR`/`INIR` then take 21 ticks a byte; SPI at 7.056 MHz needs 32. `ts_spi` ignores a byte written while busy, and a read gives the byte before. The bench hides it: its `spiT` 8 is the 4x figure, and it waits on a read. With 32 T a byte it stops with "SPI data written while busy". **The default build (no `CARD_X2`) would write damaged sectors.** With X2 (16 ticks) that error did not come.

**Fix:** either `CARD_X2` is the default, or a data access while SPI is busy holds the CPU (as `sc_wait` does). The second is safe at every speed; I recommend it. Bench: `spiT` 32, and an error on a read while busy. The step limit of 14,000 T is 1 ms at 4x and 0.5 ms at 8x; slow SPI at start-up goes over it (up to 24,284 T): set the limit as time.

## 5. The card after a reset in the middle of a write (board run, 2026-12-24)

**Cause (C, fits the board):** the reset lifts CS, but this card goes on waiting for the rest of its 514 bytes. `SDINIT` makes 10 tries of 17 bytes with CS low, and **the card takes those 170 bytes as sector data**. So today's `SDINIT` does not only fail: when 170 bytes or fewer were missing (a third of all cases), or after some more presses of the button, it **completes the block and the card stores a mixed sector**. "SECTOR WHOLE 55" was right only because the block was still unfinished when the power went.

On the JS card, changed to keep the block over CS as the real one does (ours drop it at CS high, so both models hid this; correct both):

| Cut at data byte | Today's SDINIT | Finish the block with `$FF`, CRC off | The same, CRC on |
|---|---|---|---|
| 10, 300 | NO CARD (10: mixed after three more presses) | **mixed** | whole (0, 10, 300, 500, 513) |
| 344, 345 | stopped, **mixed block stored** | - | |
| 400, 500 | **MIXED** | **mixed** (500) | |
| CMD24 taken, token not sent | NO CARD | - | whole (needs step 3) |

You were right to doubt `$FF`: with CRC off no recovery is safe, because the card cannot be told to drop a single block (`$FD` is only for multi-block writes).

**What to build**
1. **CRC on (CMD59) before the first write, always.** `7B 00 00 00 01 83`. A card that refuses it is read-only. Then an unfinished block ends in a wrong CRC, the card answers `$0B` and keeps the old sector (by the SD rules; on the model; **not tried on a card**).
2. **CRC16 in `ts_spi`** over the bytes sent (16 flops, a few gates; control bits "clear" and "send the CRC"). In software it is a visit or two more for each sector. CRC7 for commands in software; fixed ones: CMD9 `AF`, CMD10 `1B`, CMD13 `0D`, the rest are in `sdcmd.inc`. `card-steps.inc` and `card.inc` send `$01` today, which a card with CRC on refuses.
3. **`SDINIT`, after the 10 bytes with CS high:** CS low, 531 x `$FF`; go on until 8 x `$FF` in a row have come (a card still writing holds the line low; give up after about 1 s); CS high; then CMD0 as now. If CMD0 gets no answer: once more with `$FE` as the first byte (the card may wait for the token), then CMD0 again. About 11 ms more at a start. `CARD_INIT` in `card-steps.inc` needs the same, spread over visits.
4. **The boot program:** after ACMD41 send CMD59 **off** (`7B 00 00 00 00 91`): its `RDSEC` sends no valid CRC, and it is not known whether CMD0 switches CRC off. Its image is no longer byte for byte the old one: update that check. Image now 5216 of 6144 bytes used.
5. **Prove CRC on each card before the first write after a mount:** send the first sector's right data with a wrong CRC and expect `$0B`. If the card takes it, nothing is lost (the data was right) and the card becomes read-only.
6. **`card-check`:** CRC on, then S1's reset test again on the board, 10 presses or more. `RESETSEEN` says **nothing** when the sector's first bytes are damaged (seen at cut 10): it must say MIXED whenever the mark is missing. Until then do not press reset during a write on a card that matters.

**Let the reset wait for the block instead?** Not as the cure: it does not cover a crash, or the FPGA being loaded again while the card keeps its power. With CRC on it is not needed.

Suspected: a reset while the card is still writing can also give a wrong "did not start", since today's `SDINIT` does not wait for the line. The model takes commands while busy, so it cannot show it. Correct brief 6.4, line 237 ("a sector not fully sent should be dropped by the card"): measured, it is not.

## 6. Order for the builder
1. 2.2 (the pair) and scene 3.8. 2. 2.1 and its planted fault. 3. The test, section 3, then the unit and its planted faults once. 4. The units `run.mjs` picks for the RTL. 5. Section 4. 6. Section 5, steps 1 to 6, before S5. 7. A release build.
