# What changes for LeapNext

Owner, 2026-12-22: every change or improvement to the SCLD 2 or to the machine is reported to LeapNext, and so is anything LeapNext must do differently.

**How:** whoever makes the change adds an entry here **in the same commit**, then sends the LeapNext session a message (if none is open, the entry waits and the next session sends it). LeapNext is not edited from here; it reads this file. Mark each entry
**planned**, **built** (commit) or **on the board**, and update it when that changes. LeapNext's answers go in the last column.

| # | Date | Change | State | What LeapNext must do | Told / answer |
|---|---|---|---|---|---|
| 1 | 2026-12-22 | **SCLD 2 modes run at 2x and 4x, later 8x** (SC2 ends). 1x is unchanged | **built for 2x and 4x (W1, 2026-12-23), bench only:** not yet on the board; 8x is W3 | nothing to make it work. See 2 | see the log below |
| 2 | 2026-12-22 | **Above 1x the CPU may wait for memory** (SC19): same results, but time is no longer exactly the lab's. Expected 3.9-4.0x at 4x and 6.6-7.2x at 8x on LeapNext's own benchmarks (simulated, not built) | **built for 2x and 4x (W1), bench only.** The buffer (W2) and 8x (W3) are planned | **do not time anything by counting instructions above 1x.** Use the frame interrupt, or `$08` = 0 for the moment as `CBEEP` does. Report any place that does | **no change needed** (2026-12-22, source read only): waits count frames, `CBEEP` sets `$08` to 0. One wait counts looks, see the storage notes below |
| 3 | 2026-12-22 | **`$08` reads the wanted speed in SCLD 2 modes too** (0 only while a tape plays), as in the lab. SC18 ends | **built (W1), bench only** | the SC18 fix may stay. `SPEED()` then agrees with `SPEED n` | |
| 4 | 2026-12-22 | **`$09` can read 3 (8x)** once W3 is built and the card's `SPEED.TXT` says 8 | planned (W3) | check that `MAXSPEED()` and the start-up handle 3. LeapNext's folder on the card needs a `SPEED.TXT` | **3 is handled** (source read only). Cold start and `NEW` set `$08` to the ceiling, so LeapNext would start at 8x |
| 5 | 2026-12-22 | **Video memory reads by the CPU are never buffered,** so they gain less at 8x than ordinary memory | planned (W2) | prefer the engine or DMA for moving pictures | |
| 6 | 2026-12-22 | **Storage `c:` is served by our own Z80 program from the board's SD slot,** no storage chip. Registers `$C0-$CF` keep their meaning | planned; **designed on paper 2026-12-22** (`fpga/STORAGE_BRIEF.md`), nothing built. The machine does **not** stop until a command ends: it stops for steps of at most 1.5 ms, and BUSY stays set meanwhile | **nothing to change in its code** (answers 2026-12-22, `fpga/STORAGE_BRIEF.md` section 14). `c:` is absent without `STORAGE.BIN` on the card: `$C0` reads 0, `$C1` ERROR, `$C3` 1. `m:` comes later (S9) | **answered**, see the storage notes below |
| 7 | 2026-12-22 | SC17 stands: video memory is not cleared at power-on | on the board | done by LeapNext (shapes cleared at cold start) | |
| 8 | 2026-12-22 | **Board builds before this one can give an old byte** when video memory is read or written straight after `$52` says free: at every speed, 1x too (the engine's last write was still on its way). The lab does not do this. Fixed in the source: `$52` stays busy until the write has gone | **built (W1), bench only:** not yet on the board | nothing to change. A wrong dot or byte seen on an older board build after a short command may be this | |
| 9 | 2026-12-22 | **Three new helps for programs (owner: plan them): a "flip pending" bit, a `FILL` command, a scaled column** (textured walls, big sprites, zooms). First in the lab, after W1 is committed; in the FPGA last, after the finished SCLD 2 (F-192) | planned; no register or rule fixed yet | nothing now. Later its software `FILL` could go (four scratch banks, the 384-byte table, about 1.5K of bank 5). LeapNext says which rules it needs and which other software could be replaced | asked 2026-12-22 |
| 10 | 2026-12-23 | **The card menu's countdown is 6 s (360 frames), from 3 s** (F-191). Only the boot menu: nothing a program sees | **built, bench only:** not yet on the board | nothing | sent 2026-12-23 |
| 11 | 2026-12-23 | **Drawing commands, parts L1 (of `SCLD2_DRAWING_BRIEF.md`):** `$52` bit 5 "flip pending"; parameter 15 for commands 4, 7, 8 (colour rule; OVER, FLIP, outline); lines and points take their paper from window byte 7 or parameter 27 under the rule. Values 0 and 1 of parameter 15 as before | **built in the lab only** (version 3 of the lab's chip; `$40` still reads 2). Not in the FPGA, not tried on a Pi 400 | nothing yet: it changes over once, when `$40` reads 3 (brief 1). Write parameter 15 before every line and point | not sent |
| 12 | 2026-12-23 | **Drawing commands, part L2: `FILL`, command 12** (rules A and B, colour rule, stop by command 0, answer 1 finished / 2 stopped; **video banks 56-61 are overwritten**, 62-63 are for fonts). Built as brief section 5; the two work maps: a row is width / 8 bytes, leftmost dot the top bit | **built in the lab only** (version 3). Not in the FPGA, not tried on a Pi 400 | nothing yet. When it changes over: poll `$52` while it runs; keep no data in banks 56-61 (from a BASIC user's MEMCOPY too) | not sent |

## Storage: what the design must respect (LeapNext, 2026-12-22, from its source, nothing run)
- Explicit commands wait for completion. No interrupt handler touches storage.
- **Writes are queued:** `FS_WRITE` returns after its last `OTIR` and the program goes on; `FS_BARRIER` or INFO collects the result later. Stopping the CPU until the write ends gives the same results.
- **While the program is stopped, frames are not counted, BREAK is not seen and the 180-frame deadlines do not move.** The storage brief must say how long a stop can last and what happens to the frame count.
- **`FS_WAITQ` counts 65,536 looks at BUSY,** not frames (abort, reset, closing handles): about 1.7 s at 1x and 0.23 s at 8x (LeapNext's estimate). If a command can show BUSY for that long, tell LeapNext.
- `w:` and `n:` use the same `$27`/`$2F` pair with registers `$D0-$D8`.

## Working together (owner, 2026-12-22)
Separate sessions, three meeting points (after W1 at 4x, the storage design, after W3 at 8x) and the rules for them: `docs/HANDOFF_FPGA_RUN.md`, "Two sessions, one board".

## Messages sent
- 2026-12-23, night: W1 committed (rows 1, 2, 3, 8) and row 10 sent. **LeapNext's ROM for the board session: commit `83e6c24`, build `0be93adf9d31`** (step 9b); to compare with: `82021a2`, build `9023037d0653`.
- 2026-12-22, 21:50: entry 9 sent, with questions on `FILL`'s rules and on LeapNext's other software drawing and copying.
- 2026-12-22, evening: the storage brief was reviewed by Opus and corrected. New for LeapNext: after a card was taken out, **every** open handle fails with error 6, also one open for reading; a PC folder inside `FILES` is not listed and its name gives error 3. ABORT during CLOSE leaves the handle open with error 9, as in the lab.
- 2026-12-22, 17:14: storage brief (section 14, ten questions) and the W1 news (built, bench only) sent to the LeapNext session. **Answered 17:16**: two faults in the brief found (BUSY of a used-up DIR; INFO used as a barrier), both corrected in the brief. Its ROM for the next board session: commit `11c36e9` or `82021a2`, build `9023037d0653` (its step 9a); `10af6cc`, build `eb94b43ee5e3`, is also fine.
- 2026-12-22: entries 1 to 7 and the storage question sent to the LeapNext session. Answered the same day (above).
