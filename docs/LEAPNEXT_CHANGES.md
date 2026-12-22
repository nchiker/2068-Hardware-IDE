# What changes for LeapNext

Owner, 2026-12-22: every change or improvement to the SCLD 2 or to the machine is reported to LeapNext, and so is anything LeapNext must do differently.

**How:** whoever makes the change adds an entry here **in the same commit**, then sends the LeapNext session a message (if none is open, the entry waits and the next session sends it). LeapNext is not edited from here; it reads this file. Mark each entry
**planned**, **built** (commit) or **on the board**, and update it when that changes. LeapNext's answers go in the last column.

| # | Date | Change | State | What LeapNext must do | Told / answer |
|---|---|---|---|---|---|
| 1 | 2026-12-22 | **SCLD 2 modes run at 2x and 4x, later 8x** (SC2 ends). 1x is unchanged | planned (F-181, steps W1-W3) | nothing to make it work. See 2 | see the log below |
| 2 | 2026-12-22 | **Above 1x the CPU may wait for memory** (SC19): same results, but time is no longer exactly the lab's. Expected 3.9-4.0x at 4x and 6.6-7.2x at 8x on LeapNext's own benchmarks (simulated, not built) | planned | **do not time anything by counting instructions above 1x.** Use the frame interrupt, or `$08` = 0 for the moment as `CBEEP` does. Report any place that does | |
| 3 | 2026-12-22 | **`$08` reads the wanted speed in SCLD 2 modes too** (0 only while a tape plays), as in the lab. SC18 ends | planned (W1) | the SC18 fix may stay. `SPEED()` then agrees with `SPEED n` | |
| 4 | 2026-12-22 | **`$09` can read 3 (8x)** once W3 is built and the card's `SPEED.TXT` says 8 | planned (W3) | check that `MAXSPEED()` and the start-up handle 3. LeapNext's folder on the card needs a `SPEED.TXT` | |
| 5 | 2026-12-22 | **Video memory reads by the CPU are never buffered,** so they gain less at 8x than ordinary memory | planned (W2) | prefer the engine or DMA for moving pictures | |
| 6 | 2026-12-22 | **Storage `c:` is served by our own Z80 program from the board's SD slot,** no storage chip. Registers `$C0-$CF` keep their meaning | planned, not designed (F-182) | **answer needed:** does LeapNext do other work while a storage command runs, or does it always wait for it? With this design the machine may stop until the command ends | |
| 7 | 2026-12-22 | SC17 stands: video memory is not cleared at power-on | on the board | done by LeapNext (shapes cleared at cold start) | |

## Messages sent
- 2026-12-22: entries 1 to 7 and the storage question sent to the LeapNext session. No answer yet.
