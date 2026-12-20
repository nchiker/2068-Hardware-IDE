# Engine core: mid-step review after part 2 (fresh Opus, 2026-12-20)

Reviewed: commits d8ec93d, b75b68e and 377b1c1 (`fpga/sim/scld2/engine-seq.mjs`, `engine-ref.mjs`, `engine_top.v`, `engine_bench.cpp`, `fpga/rtl/scld2/scld2_front.v`, `scld2_pace.v`,
`scld2_engine.v`, `scld2_rect.v`, `tests/fpga-engine.mjs`), read against `fpga/ENGINE_BRIEF.md`, `ENGINE_BRIEF_REVIEW.md`, `DECISIONS.md` F-66 to F-72, `docs/RUNBOOK_FPGA_ADVANCED.md`
and `core/scld2.js` (window box 642-659, points/fill/copy/scroll 708-885, command 908-942, reset/setMode 1017-1080, registers 1082-1198, tally 115-155 and 266-279).
`core/` is untouched by the three commits (`git diff d8ec93d~1 377b1c1 -- core/` is empty). The reference is never the side under test: every expected value comes from
`core/scld2.js` through `engine-ref.mjs`; the bench's own models (records cleared on a mode write, the covered map from the front's own window array) are the ones the brief asks for.

Marks as in the brief: V measured here (bench, seed 1, one run), C arithmetic, I estimate.

**What holds (checked line by line, no change):** the window box (window 0 stock view / whole screen, windows 1-7 cut to the picture, `w[0]` ≥ cols gives width 0); colours
(basic = window 0, modes 3-6, the ROM set at the write; clears ink p29/paper p30/flags p31 & `0x0C` or w6/w7/w8; command 4's p15 bit 0; shade with `c < 8` and the mode's mask; records
`{flags & 0x0C, shade(paper), shade(ink)}`); fill ranges, odd 16-colour ends (half-byte read-modify-write, high nibble = even pixel) and their tally (2 per lone half, Wd on whole bytes,
cell edges word-aligned so covered runs add up); one covered lookup per word; fill records with arithmetic shifts; copy clip (x0, x1, y0, y1), the whole-path condition by parity,
row order (`ty > y`), piece cutting at source and destination cell edges in both scan directions, merging of adjacent kept pieces (`new_rs`/`new_re`), piece emission order equal to
JS's reversed order when `tx > x`; the funnel (q = floor((S − D)/4), r = (S − D) mod 4, `hv` carrying the held word, each source word fetched once so Σ slots2(smask) = Wd(S, E) and
Σ slots2(mmask) = Wd(D, D + E − S)); descending moves when D > S; pixel path (source word, destination word, byte-enable write, 3 slots, `spic` for copy-from); record copy clipped to
the cells inside at both places, same order, source picture read then drawn picture written; scroll (by = min(p13, H >> 3)·8, copy then fill, scroll by 0 done, cursor rule);
command 1's cursor bytes; P exact when R ≤ P; `slot_v` registered one clock after the `m_ack` (harmless: all slots are reported before `run` falls and the debt is linear, so
busy = max(P, R) is unchanged); the front's registers against JS 1082-1198 (waits, index wraps, `$57` = 0 without answers, set and window latched at `go`, mode write keeps the
parameters, set, window select, indexes, status and answers); every planted fault fails at its command and item, and the clean RTL passes each planted sequence (now checked by
the unit, below).

## Blocker (fixed here)

**B1. A stop (command 0) written while `run` is high did not end busy.** `scld2_pace` cleared the debt at `clr` and then kept adding 252·v − 125 while `run` was high, so the
remaining work built the debt up again: after a stop 12 clocks into a 64 x 64 fill (P 4,129, R about 1,200) the RTL stayed busy to about clock 4,117 while JS (`busyUntil = 0`)
is free at once (V: the old RTL reads `$52` = 128 at clock 3,012 where JS reads 0). Brief F-70: "Command 0 and a mode write clear the debt; real work, if any, finishes". It went
unseen because the generator wrote command 0 only in mode 0, and the bench excused every access after a stop until the next command. **Fixed:** a `cut` flag in `scld2_pace`
(set by `clr`, cleared by `start`) stops the debt until the next command write, so busy = `run` after a stop. New planted `PLANT_STOP` (the old behaviour) is found
(`read` at command 0 of a hand sequence; it is also found by the random seed-1 run, command 354); the generator now writes stops (below).

## Important

**I1. The bench's excuse was broader than brief 6.1 (fixed here).** Once a command was late, every later access until the next command write was excused, holds of registers
that never wait included; an RTL hold *shorter* than JS's was accepted; a stop set `cur.on = false`, so that command's CHECK was skipped; a mode write or stop while only paced
(debt > 0, `run` low) would have failed P although the RTL was right. **Fixed in `engine_bench.cpp`:** an access is excused only for *late* (held past c0 + P by real work, or
presented while `run` is high after c0 + P), *stop during run*, *mode during run* (I2) or *drift* (an earlier excused hold moved the RTL's clocks since the last command write
and JS may still be busy; drift is reset at a command write, a mode write, or a stop with `run` low). With no drift an excused hold may be longer than JS's, never shorter, and a
`$52` read may show busy where JS does not, never the reverse. A hold on a register that never waits always fails. A stop keeps the command's CHECK; P is not compared for a
command cut by a stop or a mode write; a mode write performed while `run` is high fails. The counts are printed by reason. Brief 6.1 gains one bullet saying so.

**I2. The generator's `$53` write before every mode write hid a gap in the brief (fixed here).** F-71 said `$41` waits while `run` "only when the hardware is late". Not so: the
load alone takes about 25 clocks, so a mode write 12 clocks after a command meets `run` high with R ≤ P, and JS never waits there. The builder avoided it with a waiting `$53`
write first, which also meant a mode write never met a busy engine, so "a mode write clears the debt" was never exercised. **Decided and fixed (Opus):** a `$41` presented while
`run` is high is excused as "mode during run" (it is the hardware-only wait the brief chose); the generator keeps the `$53` for half of the mode writes only (own PRNG stream, so
the rest of the sequence is unchanged). Brief 2 (F-71) and 4.1 corrected.

**I3. Reset did not give JS `reset()` values (fixed here).** JS `reset()` fills the parameters with 0 and then `defaultColours()` sets the ROM set's p27 = p30 = 7; the front's
reset sweep wrote 0 everywhere, so a BASIC clear (modes 3-6, set 1, window 0) before any p26-p31 write would paint paper 0, and `$51` reads of p27/p30 would differ. The random
sequences always write p26-p31 long before mode 3, so nothing saw it. **Fixed:** the sweep writes 7 at set 1 bytes 27 and 30; new hand case "reset colours" (mode 3, set 1,
command 1 with no parameter written, then `$51` reads of p27 and p30).

**I4. `r_re` was tied high (fixed here).** The engine claimed the record port every clock, so "no record request while `run` is low" could not be checked, and the measured
build would have lost the read-enable logic the machine needs when the port is shared (C3's `$5C`, the display). **Fixed:** `scld2_rect` drives `r_re` in `Q_RD` only; the bench
returns a junk word when `r_re` is low (so a read without it is a difference) and fails `r_re` while `run` is low. The covered map has no request signal in F-69 (its read port is
the engine's own): **decided, no `c_re`**; brief section 5's check list now says "no memory or record request" (M3).

**I5. The planted runs checked the kind and command, not the item, and never ran the clean RTL on their sequences (fixed here).** `tests/fpga-engine.mjs plant` now checks the
item as well (picture row 0 for the picture faults, item 385 = records 0 row 0 for `RECORD` and `RECCOPY`, item 435 = window 0 for `CURSOR`) and runs each planted sequence on the
clean bench, which must pass. All 15 (14 + `STOP`) and `--lose-write` are found (V).

**I6. Throughput is well below the brief's table (builder: record it; no RTL change required).** As built, model A (V, seed 1; C from the state machines):

| Work | Brief 4.6 target | As built |
|---|---|---|
| Fill words, free run | 1 clock a word | 1 (meets) |
| Fill words, window 0 with any covered cell (every word looked up) | 1 | 3 (`S_CHK`, `S_CHK2`, `S_WR`) |
| Whole-path copy | 2 clocks a destination word | 5 (`C_MDEC`, `C_MRD`, `C_MRDW`, `C_MDEC`, `C_MWR`); + 3 a run, + 4 a piece scanned |
| Pixel-path copy | 4 clocks a pixel | 6; 9 with lookups |
| Record copies / record fills | 2 / 1 clocks a cell | 3 / 1; 6 / 3 with lookups |
| Last `m_ack` to `run` low | ≤ 4 | about 6-7 |
| Command write to first request | ≤ 40 | about 27 (meets) |

*Lateness (model A, seed 1 before this review's stops, V):* 654 of 900 commands are late. 578 draw nothing (P = 0, R about 28: D3); 66 have a covered cell in the box (D2 plus
this RTL's 3-clock lookups; R/P up to 1.78); 10 are narrow (under 8 words a row, row overheads; 2 of them pixel path). The pass rule applies to 100 commands and none is late.
So the rule is what 6.1 intends and hides no wrong drawing: pictures, records, window bytes, answers, status and the tally are compared for every command, late or not; only busy
time, holds and the busy bit are excused (now tightly, I1).
*Model C* (a job holds the port 4 clocks) makes every fill and copy late: one 4-clock write a word is 2.000 clocks a slot against the paced 2.016 (C), so a 2-clock row
turnaround or one lookup a word is enough. F-68's "already meets the paced rate" has 0.8% of margin; that is the controller's business (bursts, F12) and goes in the FPGA note.
*The measurement:* the slowness comes from serial sequencing, not from missing datapath: the funnel, the address adders, the clip comparators and the piece cutter are all there.
A table-speed engine adds a read issued in the `m_rvalid` clock, the write data taken from `m_rdata` or a read-ahead register, and the next word's covered lookup one word early
(I: about +50 to +150 cells). **Decision (Opus):** no speed work in part 3. Part 4's FPGA note records it as **D5** (this table, the late split above, the I estimate); if
E_core lands within 200 cells of a threshold (1,300-1,700 or 2,000-2,400 PnR-scaled), the reading says a table-speed engine could cross it. Cheap wins the builder may take
only if they cost under an hour and the unit passes: `C_MRDW` going straight to the next fetch or the write (5 to 4 a word), `C_P3` dropped (4 to 3 a piece), `Q_NEXT` folded
into `Q_WR` (3 to 2 a cell).

**I7. The RTL sees fewer drawing commands than the class counts suggest (builder, part 3).** In the RTL unit's sequence (seed 1, kinds 1, 2, 4, 5) 578 of 900 commands draw
nothing (negative or out-of-window w and h, width-0 windows); 322 draw. The ≥ 5 class counts are taken over seeds 1-3 of the all-kinds sequence, which the RTL never runs
(`copy-from` is 6 in the RTL's own sequence). **Fix:** count the classes on the sequence(s) the RTL unit actually runs; make about 80% of boxes non-empty (w, h from 1 up most
of the time) or add seed 2 to the unit; keep the unit under 30 s warm (brief 12: split by colours before shortening).

**I8. Late counts by kind (builder, part 3).** The brief asks for late counts by kind in the table. The bench prints them by reason now; the unit should also print, per kind,
how many commands had P compared exactly and the split of the late ones (empty, covered, narrow, pixel path), as above, so the FPGA note can quote them.

## Minor
- **M1.** `slot_v` is registered (one clock after the `m_ack`): say so in the FPGA note beside F-70 ("reported no later than the clock `run` falls" holds).
- **M2.** `view_left`/`view_top` are read live up to `E_BOX` and `$58`/`$59` do not wait: a write within about 22 clocks of a command write would change its box. The bench never
  does it (brief rule); in the machine latch them at `go`. Integration note.
- **M3.** No `c_re` (I4 decision); brief section 5 amended.
- **M4.** End overhead about 6-7 clocks against ≤ 4 (part of D5).
- **M5.** Tidy: `ai` in the front is unused; `romset` and `eng_set` are the same register; p12 is loaded and unused until part 3; `explain()` has an unused `o`.
- **M6.** Stops in the random sequence land while JS is busy about 36 times a seed (V); the deterministic checks are the hand case and `PLANT_STOP`.
- **M7.** Synthesis: nothing measured can be pruned now except constants that part 3 replaces (`ans_clr`, `ans_we`, `ans`; p12). Part 4's wrapper must drive every input from
  the shift register (including `bank_in`) and XOR every output (including the now-real `r_re`); the end review checks the per-module report lists `scld2_rect`, `scld2_pace`,
  `scld2_line`, `scld2_point`.

## Changed by this review
`fpga/rtl/scld2/scld2_pace.v` (B1, `PLANT_STOP`), `scld2_front.v` (I3), `scld2_rect.v` and `scld2_engine.v` (I4), `fpga/sim/scld2/engine_bench.cpp` (I1, I4),
`engine-seq.mjs` (I2, stops from a second PRNG stream, `handCases()`, `planted('STOP')`, planted items), `tests/fpga-engine.mjs` (hand cases in `unit`, items and clean runs in
`plant`, `STOP`), `fpga/ENGINE_BRIEF.md` (F-71 text, 4.1 `$41` row, section 5 check list, a 6.1 bullet). Units run once: `fpga-engine-ref`, `fpga-engine`, `fpga-engine-plant` pass
(V): 1,033 commands on models A, B, C with no difference, the seven full rows and four hand commands with no difference, pass rule 100 commands 0 late, 15 planted faults and
`--lose-write` found at their items.

**Ready for part 3:** yes. The builder folds I7 and I8 into part 3 and D5 (I6) into part 4's note.
