# Review of MEMORY_WAIT_DESIGN.md (Opus, 2026-12-22)

Design only, against the committed RTL (fe2485f); not a review of W1's code. **Read and worked out on paper: nothing was simulated or built.** Not tried on a Pi 400.

Marks: **V** read in the source; **C** worked out from V; **I** estimate. "cN" is an SDRAM clock counted from the machine edge that starts T1. A machine tick is 4 SDRAM clocks. "port" is `ts_sdram_port.v`.

## 1. The 2x gap: the builder's rule is accepted

At 4x (and 8x) `rd_wait` clears on `soon_tog`. At 2x it clears at the edge that loads `ram_r`. The choice is a register latched with the read. The same register drives `fast4`.

Why (C). Go at clock g: `soon_tog` g+6, `rd_q` g+10 (V, `ts_sdram.v` job counter, port `rvalid`). The first machine edge that sees the toggle is m = 4 x (floor((g+6)/4) + 1), from g+7 to g+10. The CPU's edge is m+4, from g+11 to g+14.
- **4x:** always after `rd_q`, and never a tick later than needed. Right for every g.
- **2x:** `ram_r` loads at 4 x (floor((g+10)/4) + 1) = m+4, **the same edge as the take**, so a CPU that is really waiting takes the old byte. Clearing at that load gives the take 4 clocks later: right, and the earliest possible.

| Case | Go | soon | `rd_q` | `ram_r` | `rd_wait` clears | Take | Waits |
|---|---|---|---|---|---|---|---|
| 4x, free | 5 | 11 | 15 | - | 12 | 16 | 0 |
| 4x, late (go 12 later) | 17 | 23 | 27 | - | 24 | 28 | 3 |
| 2x, free | 6 | 12 | 16 | 20 | 20 | 32 | 0 |
| 2x, late (go 12 later), **design as written** | 18 | 24 | 28 | 32 | 24 | 32 | 0, **old byte** |
| 2x, late, **accepted rule** | 18 | 24 | 28 | 32 | 32 | 36 | 1 |
| 8x, free | 5 | 11 | 15 | - | 12 | 16 (due at 8) | 2 |

The conditions hold: one register chooses both, for the whole read; `rd_wait` stays a register; 0 waits at 2x with free memory. The planted fault is "2x clears on `soon_tog`"; it needs a read at least 12 clocks late, which mode 0 rarely has, so run it with the random delay (section 5).

## 2. Blocker for W1

None that stops the work. Items 1 to 4 below give wrong results or a stop if left out, so W1 does not pass without them.

## 3. Fix within W1

**1. Everything that takes the CPU's byte must move with the clock enable.** `fetch_take` and `read_take` are `c_last && row_new` (V, `ts_machine.v` 181-202). In a wait that is the first waiting tick: the opcode snoop, prefix state and the doors take the old byte while the T80 takes the right one (C). Change: strobe in the tick that gives the clock enable for that row. *The builder's working copy has this (`row_end`).*

**2. A short DMA piece can stop the machine.** A piece under 16 bytes keeps the refresh and the other slot users out (`dmode_s`, V, port 116-120). If the refresh is overdue, or the display has its yield, the CPU and DMA are blocked as well: nobody may go, the piece never ends (C). Change: a short piece never holds back an overdue refresh or a yielded display job. *The builder has this.*

**3. A CPU read can overtake the DMA's last write.** The order table puts the CPU before the DMA, and `busy` of the movers falls when the last job is handed to the port, not when it has gone (V, `ts_dma_mv.v`). The first fetch after the hold is requested about 20 clocks after that. A display job in flight (12) and an overdue refresh (12) are 24, so the write is still pending: the read goes first and returns the old byte if it is in the last word written (C). Change, above 1x: **a pending DMA job goes before a CPU read**, on the fast go too (`fge` also needs no DMA job pending or arriving). An older posted CPU write still goes before the DMA. *Not in the builder's copy.*

**4. The DMA hold's extension is off after a switch to mode 0.** `mv_hold` is `mv_busy && sc_mode != 0` (V, `ts_top.v` 127), but a display fetch keeps the mode it started in and runs on, up to 128 words, after the switch (V, `scld2_disp.v` 53, 60, 73-92). While the fetch asks for words, a piece of 16 bytes or more stops reading the SDRAM after its second word (V, `pace_skip`, `ts_dma_mv.v` 72), so at 2x or 4x a piece of 16 to about 100 bytes outlasts its formula and the CPU resumes while bytes are still being copied (C; counted in `stuck/W1-1.md`). Change: replace `sc_mode != 0` with a flop, set while the mode is not 0 or **a display fetch is wanted or running** (`fbusy | want`), cleared when neither holds and the movers are idle. (Corrected 2026-12-22: this said `sc_d_req`, which falls one SDRAM job too early.) Mode 0 is otherwise unchanged. *Not in the builder's copy.*

**5. `yield` is not the whole guarantee: it does not count DMA jobs.** A DMA that only writes the SDRAM (a fill, or display RAM to added memory) makes a 12-clock job every 16 clocks. The display then gets about one word in 48 clocks, about 170 in the 2,048 ticks it has (C). Enough for mode 4's 128 words, not for 192 with sprites. Change: "the last job was the CPU's **or the DMA's**". It is one term in an existing register. (Added 2026-12-22: this is about DMAs that do not read the SDRAM. One that does, of 16 bytes or more, stops for the display after two words; see item 4.) *Not in the builder's copy.*

**6. The first 4x read after a 1x T-state: open point.** `f4_s` is one clock too late for the fast go (V, port 206 and 112). By my count: go c6, soon c12, `rd_wait` clears c16, take c20, **1 wait** (C). The committed machine would take at c16, the edge at which `rd_q` changes, yet `F10_MID_REVIEW.md` ran this case (`f10-slowexit`) and it matched. I did not find the reason. The wait rule gives the right byte either way. If an existing mode 0 unit now differs by one tick just after a 1x to 4x change, this is why: report it; do not loosen the comparison.

**7. Longest wait at 4x** (C): job in flight 12 + overdue refresh 12 + earlier write 12 + display 12 clocks = about 12 ticks; about 15 with a DMA job. The limit of 16 stands for W1.

## 4. Later steps

**Before W2**
- **"No DMA job pending" is too weak.** Between two jobs of one DMA nothing is pending; a line filled then holds bytes the DMA is about to replace (C). The buffer stays off while the **movers are busy or a DMA job is pending**.
- **A read asked for while the buffer was off, or before a flush began, must not fill a line.** Decide at the read's T1; any flush cancels it. The fill lands at most one tick after the take, so before the next lookup.
- **LUT RAM starts at 0, and tag 0 is valid** (bank 0, address 0). The sweep must run at power-on: all through `mrst`, and end after it.
- Likely worst new path (I): T80 address, mapper, tag RAM, compare, request register. Remedy: section 6, item 2 of the design. Not a blocker.

**Before W3** (a T-state of one tick; all C)
- `ts_contend.v` 54, 61, 65, 138: `nstop_e` and `p_e` are latched in the tick that uses them, so contention would use the previous T-state's values. Use the live values in that tick.
- `ts_contend.v` 113-115: `dma_go` falls in the same tick as R2's end, so the hold starts one T-state late.
- `ts_gw.v` 69-82: a register answered at once loads `sc_q` at the edge where the T80 takes it: the previous byte is read. Take `sc_rdata` directly while `sc_got` is high.
- **A deferred write:** a registered `wr_wait` is seen after the clock enable has gone, and the write's address and data are lost. On a write row the hold must use "the previous write has not gone" itself.
- **Section 3.6 said F-105's tail is not needed. The reason given is wrong:** a late CPU job waits for itself, not for the DMA's last write. It is not needed only with item 3 above **and** `mv_hold` in every mode at 8x.
- Longest wait at 8x: about 14 to 17 ticks (C), more with 4-word bursts. Work the limit out again.

**Notes.** The developer frame `8C` can change the speed between T1 and T2; it is old and in debug builds only. `memwait.mjs` has no 2x rule, DMA, engine or tape and refreshes on a fixed schedule; none of that changes section 2's conclusions (C, I).

## 5. The checks

- **Waits as an input can hide needless waits.** A wait of 1 to 16 ticks is fed to the JS machine whatever its cause. Also compare each wait with the value worked out from its job's go clock (section 1).
- **Mode 0 almost never waits.** Make the builder's random delay of CPU jobs (`BENCH_JAM`) a required run at 2x and 4x with every row compared.
- Compare the CPU's byte in the tick of the take, not at `c_last`.
- **Planted faults to add, W1:** 2x cleared on `soon_tog`; take strobes left at `c_last`; a short piece blocking an overdue refresh; a read overtaking a DMA write; `mv_hold` off after a switch to mode 0. **W2:** a fill after a flush; the buffer on while the movers are busy; no sweep at power-on. **W3:** each one-tick item above.
- **Scenarios to add, W1:** a 4,096-byte fill and a display RAM to added memory DMA in mode 4 at 4x; a DMA whose last word is the next instruction; a switch from mode 4 to 0 followed at once by a DMA; a DMA under 16 bytes with the refresh overdue.

## 6. Checked, nothing found (by reading; C)

- Interrupt acknowledge does no memory read, so it cannot wait; IM 2 vectors are ordinary reads. Block RAM reads never set `rd_wait`.
- Contention stop and memory wait never fall on the same row, nor do the SCLD 2 wait and the memory wait.
- Write before read and write after write, with separate pending bits. A DMA read of a byte just posted: the write goes first.
- Tape, display and engine answers return by toggles, so a late answer is not lost.
- Picture with `yield`: alternate CPU and display jobs give 298 words a line; 192 are needed.
- Refresh gap: about 1,152 clocks and one or two jobs, under 1,757.
- 4x to 1x: the last jobs end by about c31; the first 1x read goes at about c38. 1x is untouched if every new condition follows `fast_m`.
- Reset leaves the port to finish its jobs; `rd_wait` and the deferred write must clear with `mrst`.
- Buffer: bank switching (tags are physical), engine and tape (bank 1 is never held), `w2_wr`, the empty tag, the tag's width.
- One-tick T-states: `ts_ports`, `ts_irq`, the refresh slot strobe, the display RAM reads, the doors' patch.

**Not checked:** anything by simulation or build; timing slack; W1's code as such; R2 and R3 beyond the figures above.
