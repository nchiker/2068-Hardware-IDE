# 8x with a small read cache (NextNano style) on the Tang Nano 20K: the costed alternative to the fixed-wait 8x

Written 2026-12-20 by a fresh Opus designer at the owner's request ("have the designer cost cached 8x"). It is an **alternative to, and an upgrade
of,** the fixed-wait plan `fpga/F10_8X_PLAN.md` (F-103 to F-108). It is not a rewrite of `fpga/F10_BRIEF.md`, which F10's builder is working from (parts
0-8, 1x/2x/4x); what that builder must know is section 6. Decisions **F-109 to F-116** in `fpga/DECISIONS.md`. No HDL was written, nothing was built or
run, the board was not touched, nothing in `core/` was changed.

Read for this: `fpga/F10_8X_PLAN.md`, `fpga/F10_BRIEF.md` (2.1-2.6, 8, 12, 14), `fpga/F10_BRIEF_REVIEW.md`, F-36, F-37, F-46, F-66, F-79, F-92, F-94 to
F-108, `fpga/NEXTNANO_METHODS.md`, `fpga/figures/nextnano.md`, `docs/OWNER_QUESTIONS.md` (to the answer "order of work, to learn the fit early"),
`fpga/rtl/board/ts_sdram_port.v`, `ts_sdram.v`, `ts_board_mem.v` and `ts_doors.v` (headers), `fpga/rtl/stock/ts_contend.v`, `ts_mem.v`, `ts_mapper.v`
(headers), `core/bus.js` (`cpuBus`, `remap`, `stall`, `open`, `sink`), `core/memory.js`, `core/mapper.js` (77-85), `core/command-hw.js` (229-239),
`core/dma.js` (1-30, 77-102), `core/machine.js` (`extra`), `tests/fpga-f10-fit.mjs`; and NextNano's source, **read only, nothing run**:
`source/sdram/ram_wrapper.sv` (all), `source/mister/sdram.sv` (1-80), `source/zxnext.vhd` 2037 and 3455-3490, `source/tang/ZXNext_tang.sv` 305-347, 507.

Marks as the F10 brief: **V** measured or read in the file named; **C** arithmetic on V figures; **I** our choice or an estimate; **U** unknown. By F-66
nothing marked I here is a fit claim.

## 0. Verdict (short)
- **Buildable, and better than NextNano's own scheme on this board: a hit costs 0 waits, a miss 2** (C, section 2.3). NextNano's CPU waits at least
  1 clock on every 28 MHz read, hit or not, and 3 or more on a miss (I, from its source).
- **The miss costs exactly what every read costs in the fixed plan (2 ticks).** The cache only removes the wait on hits. So the cached design is the fixed
  design plus a cache: every piece of F-103 to F-108 stays (the write early in T1, the DMA tail, `TOP` = 3, the 2-tick read path). **It is an upgrade, not
  a different machine.**
- **Speed (I):** about **6.6x to 7.2x stock** per instruction at the hit rates I expect (55-75% for the default 128-byte cache), against **5.5x** fixed:
  **about 20-30% more** on code outside `$4000-$7FFF`, less on BASIC, whose program and variables sit in the contended `$5C00-$7FFF` where contention
  (kept at every speed, as JS) costs more than the memory waits. Nothing here is measured; part C0 measures it on the JS machine before any HDL.
- **Cost (I):** about **300-425 cells more than the fixed plan** (default: 32 lines of 4 bytes, direct-mapped, all in LUT RAM, **0 block RAM**), so about
  **340-535 for the whole of 8x**, against 35-110 fixed. That is most of the room left under 12,500 after F10, and the connected SCLD 2 stage (now before
  F11, owner 2026-12-20) needs room too.
- **Exact against a stated rule:** whether a read hits depends only on the sequence of CPU accesses since the last reset, so a cache model in the
  reference (outside `core/`) predicts every wait, and the trace compare stays exact. The simulator stays as it is (owner); the difference is noted.
- **Recommendation: fixed first (as planned), cached later** as an optional upgrade, **only if** C0's JS measurement shows at least 15% more 8x speed on
  the three ROMs' timed lines **and** the room is there after the connected SCLD 2 build is measured. Build the fixed plan with the wait drawn **after
  T2** (F-110) and with section 6's hooks, so the cache drops in later without moving anything.

## 1. How NextNano's cache works (V, its source) and what we take
- **Geometry (V, `ram_wrapper.sv` 222-296):** port A (the CPU) has a **fully associative cache of 4 lines, each one 32-bit word** (16 bytes in all):
  4 tags of address bits 20-2, 4 valid bits, a 3-bit pseudo-LRU (`plru_touch`), the victim the first invalid way, else the pseudo-LRU's. Port B (layer 2)
  keeps one word. The SDRAM reads 32 bits at once, so a line costs nothing extra to fill.
- **Writes (V, 242, 701-704, 750-755):** write-through. Every write goes to the SDRAM (`a_src_fetch_req = write | ~hit`); a write that hits **invalidates**
  its way (no update, no allocate). The CPU waits for the write's response too.
- **Coherence (V):** the only writer of the CPU's memory is port A itself (its DMA works through the Z80 bus), so writes through port A are the only
  thing the cache must learn. Port B only reads.
- **Clocks and waits (V):** the cache and the engine run on `clk_140` (112.5 MHz). The CPU's request crosses as a toggle through **two synchronising
  flops** (145-164), is looked up, and the answer comes back by a response toggle read in the 28 MHz domain (460-536). `RAM_A_WAIT` holds the Z80
  (`ZXNext_tang.sv` 507 into `i_CPU_WAIT`, `zxnext.vhd` 2037) until then. Separately, every memory read at 28 MHz pulls WAIT for one clock
  (`zxnext.vhd` 3480-3486), bank 5 (block RAM) included.
- **What that costs (I, read, not traced):** a hit is about 3 fast clocks round trip, so it is hidden behind the fixed one-clock WAIT: **a hit costs 1
  wait.** A miss adds the 8-state job (tRCD 2, CL 2, `STATE_READY` = 7) and the crossings: **about 3 to 4 waits.** A due refresh can beat port A
  (`refresh_hard_due`, 684-691), so a miss can wait longer. Its waits vary with the SDRAM's state and nobody compares it to a model clock by clock.
- **We take:** 32-bit lines (the SDRAM word), write-through, a cache in front of the SDRAM for the CPU only, a wait only on a miss.
- **We do differently, and why:**
  - **The lookup is in the machine clock, from LUT RAM read without a clock**, in T1. No crossing on the hit path, so a hit costs **0**.
  - **Direct-mapped and larger** (32 lines, 128 bytes) instead of 4 fully associative lines: in LUT RAM a line costs about 5 cells of storage; in
    registers with 4 comparators NextNano's 4 lines cost more cells for 16 bytes (I).
  - **Write-allocate by byte lane** instead of invalidate: Z80 code writes the stack and then reads it back (`CALL`/`RET`, `PUSH`/`POP`), and the
    calculator writes its stack and reads it back. An invalidating cache misses on every `RET`.
  - **Deterministic schedule:** refresh never meets a CPU job (section 2.4), so a miss always costs exactly 2 ticks.

## 2. The design
### 2.1 The rule a program sees (F-109)
While the speed in effect is 8x, a memory read cycle (opcode fetch including prefixes and a halted CPU's fetch, operand and data reads, the IM 2 vector
reads) gets **0 extra ticks if its line is in the cache, else W = 2 extra ticks**, drawn as a stop **after T2** (F-110). Writes, port cycles, internal
T-states and the interrupt acknowledge get none. At 1x, 2x and 4x nothing waits (F10 exactly).

**The cache, as the rule's state (the same at every speed; only the waits are 8x-only):**
- **Lines:** 4 bytes, aligned (one SDRAM word). **32 lines, direct-mapped** (128 bytes; C0 may choose 64 or 2-way, section 4.4).
- **Index:** CPU address bits `a[6:2]`. Every mapping in this machine shows memory in 8K chunks at 8K-aligned places (`ts_mem.v`: `{.., a[12:0]}`,
  `a[13:0]`, `a[14:0]`; the mapper `{map_b8, a[12:0]}`; command banks `{page, a[12:0]}`; V), so the CPU's low 13 bits are the physical low 13 bits, and
  the index is the same whichever map is in force.
- **Tag:** the **physical 8K page** of the access (`page_id`, 10 bits) and `a[12:7]` (6 bits): 16 bits. `page_id` is `{bank[1:0], byte address[20:13]}`
  for the SDRAM (bank 0 RAM, bank 2 ROM sets and command banks, bank 3 added memory). **On-chip memories and "no memory" get pages of their own in bank
  1's page space,** which the CPU never reads (bank 1 is the tape's, F-55): display RAM 2 pages, Classic's HOME 2, Classic's EXROM 1, and one page
  `NOTHING` shared by every read with no memory behind it (an empty DOCK, a slot with no memory, a missing command bank). The bench asserts the CPU never
  maps real bank-1 memory.
- **Valid:** 4 bits per line, one per byte lane. A read hits iff the tag matches and its lane is valid.
- **Read miss:** the whole line is written (tag, all 4 lanes valid). **No replacement choice:** direct-mapped, the index decides.
- **CPU write that lands in memory** (the same signal that writes the SDRAM job or the display RAM; a write to ROM, to a protected or empty slot, or to
  bank 2 after hand-over lands nowhere and leaves the cache alone): **write-allocate by lane**: if the tag matches, the byte is written and its lane
  becomes valid; if not, the line takes the new tag with only that lane valid. Memory is written too (write-through, F-104's job).
- **Reset:** every `mrst` (hand-over, S1, a serial start, the menu) clears all valid bits. Outside RUN (boot mode, serial hold) the cache neither fills
  nor updates.
- **What is not part of the rule:** the DMA's writes (they update the data of a present SDRAM line, never a tag or a valid bit, section 2.6); the patch
  bytes the doors put over a fetch (they are laid over the cache's output, section 2.6); the speed (the cache runs the same at every speed).

**Lines in on-chip memory are timing-only.** For a display RAM, HOME, EXROM or `NOTHING` line the cache keeps only the tag and valid bits; the byte
always comes from the block RAM (or is `$FF`). Block RAM is never stale, so these lines need no data coherence, and the rule stays uniform: Classic (ROM
in block RAM) and Leap V2 (ROM in SDRAM bank 2) wait by the same rule at 8x (as owner question B of the fixed plan; section 8, D).

### 2.2 Why these choices (I)
- **4-byte lines:** a CPU read job returns the whole word (`ts_sdram.v`: `rdata` is 32 bits, DQM all 0 on reads, V), so a line costs one job. 8-byte
  lines need bursts of 2 (the mode register is global; the engine runs at burst length 1, F-46, V on the board): a later option (U), not this plan.
- **Direct-mapped:** no replacement state to model, one comparator. Its weakness is index conflicts (the stack at `$FFxx` against code with the same
  `a[6:2]`); 2-way costs about 40-70 cells more (I). C0 measures both before anything is built.
- **Write-allocate by lane:** with write-through, a lane written by the CPU equals memory, so a later fill may overwrite it; nothing is ever dirty, so
  nothing is ever written back.
- **Physical tags:** no flush on any bank switch, the mapper, the command bank over slot 1, the EXROM select or the doors' remap (2.6).

### 2.3 Where a hit and a miss land, in ticks (C, on the F-46 port as F10 builds it; clocks c counted from the machine edge that starts T1)
At 8x a T-state is one machine tick, 4 SDRAM clocks (related 4:1, F-37, V on the board).
- **T1 (c0-c4):** T80's address is valid from c0. Combinational in T1: the physical page (the same signal that F10 registers into `addr_m`/`bank_m` for
  the fast go), the LUT RAM's tag/valid and data at index `a[6:2]` (read without a clock), the 16-bit compare and the lane select. At c4 three registers
  load: `hit_r`, the cached byte `cq`, and **`rq_rd` = read and not hit** (at 8x; at 1x, 2x and 4x every SDRAM read requests, as F10).
- **Hit:** T2 (c4-c8) takes `cq` through the memory mux; T80 takes it at c8. **0 waits.** `cq` is a machine register, the same kind of path as `ram_q`
  at 1x and 2x.
- **Miss in SDRAM:** the fast go at c5, the byte in `rdata` at c14 and in `rd_q` at c15 (V, `ts_sdram.v` header: `rdata` at go + 9; F-97). T2's clock
  enable at c8 is withheld (`hit_r` = 0), two stop ticks c8-c16, and T80 takes `rd_q` at c16: **W = 2.** This is exactly the fixed plan's read path
  (F-104) and F10's 4x path (`rd_q` into T80 at c16).
- **Miss in block RAM or `NOTHING`:** no SDRAM job; the byte is ready at c8 but the rule waits the same 2 ticks (uniform). The block RAM's output holds
  while the address holds (F10 2.4, V).
- **Why W = 2 and not 1 (C):** W = 1 would need the request taken from T80's address in the first SDRAM clock of T1 and the byte by c12 (F-36's ideal
  path, F10_8X_PLAN 8): two new one-SDRAM-clock paths through the doors' remap and the mapper. Not designed (U).
- **Why the wait goes after T2, not after T1 (F-110):** the hit is known only at the end of T1's single tick. A stop after T1 would gate T80's clock
  enable at c4 from the whole lookup (map, LUT RAM, compare), a long path into a net that fans out to every T80 register. After T2 the stop is gated by
  `hit_r`, a register. It is also where a real Z80 puts wait states (Tw after T2). For the JS reference only the call's total counts (F-25's argument),
  so the placement changes no figure.
- **Fill (C):** the word crosses into the machine domain as a plain register capture at c16 (`fw_m` from a 32-bit `rd_w` loaded with `rd_q`; one
  SDRAM-period path between registers, as `ram_q`'s), and is written into the LUT RAM at the edge c20. The next lookup is at the next T1, c20 at the
  earliest (a 3-tick read with W = 2: T1, T2, two stops, T3), so it sees the new line: a LUT RAM written at an edge is read without a clock after it.
  The bench checks that case directly (C3's scenario (n)).
- **Marks:** the engine's clocks and the 4:1 relation are V; T80's take edges are C (F-28); the lookup's timing is U until a Gowin run.

### 2.4 The SDRAM schedule with the cache (C; F-104's induction with hits added) (F-111)
- **CPU jobs:** a read miss and **every write** (write-through) go at T1 + 5 (the fast go; writes requested in T1 with their byte at job clock 4, F-104).
  A hit makes no job.
- **Refresh at 8x:** the slot is raised at the end of every M1's T1 and **kept until the engine is idle or the next T1 starts**:
  - fetch hit (or a block-RAM miss): the engine is idle at c5 (the previous M-cycle began at least 12 clocks earlier, so its job ended by c5); the
    refresh goes at c6 and ends at c18. The M1 is 4 ticks, the next T1 at c16, its go at c21: **3 clocks spare**;
  - fetch miss in SDRAM: the fetch's job runs c5-c17, the refresh c17-c29; the M1 is 6 ticks, the next go at c29: **0 spare** (the fixed plan's case).
  - F9's port drops a slot that finds the engine busy ("the slot is lost", `ts_sdram_port.v` header, V). At 8x the slot must wait instead: a new
    condition in the port (section 3, row "SDRAM port").
- **Induction (C):** every M-cycle at 8x lasts at least 3 ticks (12 clocks, one job). CPU jobs go at T1 + 5; refresh and the tape take only M1 holes,
  DMA holds and reset (F10's stop-tick slot rule (b) is off at 8x). So no CPU job ever waits, and a miss always costs 2 ticks. The bench counts it
  (`go_late` 0, `late_cnt` 0), as F-104.
- **Refresh rate (C):** an M1 at least every 23 T-states, under 31 ticks with waits (about 124 clocks) against REFI 640 and F-34's 1,757.
- **Writes:** unchanged from F-104 (no spare clock in write-after-write and read-after-write). The cache does not remove F-104's two new SDRAM paths.
  F-107's fallback applies: if they fail, **W = 3 on a miss** (still 0 on a hit).
- **The DMA tail (F-105) stays:** the CPU's next read after an `OUT` may miss and need the engine at T1 + 5.
- **Holes for SCLD 2 (for F12's designer):** the guaranteed holes are the same as the fixed plan's (the M1 hole); hits add holes only when they happen.
  A device that needs guaranteed SDRAM time gets nothing more from the cache (risk 4 of the fixed plan stands).

### 2.5 Reads, fills and writes at every speed
| Event | 1x, 2x, 4x | 8x |
|---|---|---|
| Lookup | in T1 of every memory read and write (RUN only), state updated as 2.1 | the same |
| Read byte | from memory, as F10 (the cache's byte is not used) | hit: `cq`; SDRAM miss: `rd_q`; block RAM: the block RAM; `NOTHING`: `$FF` |
| Read miss fill | the word on arrival (SDRAM), tag only (on-chip), written at the machine edge after the take | the same (c20) |
| Write | write-allocate at the write strobe (T2's `c_take`, F10), data lane from T80's `DO` | the same (c8) |
| Waits | none | 2 ticks after T2 on a miss |

Running the cache at every speed keeps the model free of speed conditions: it fills during the slow door's 1x routines (`BEEP`, the key click), so 8x
code resumes warm. At 1x-4x the SDRAM is read anyway, so **a stale line is visible there to a cheap check** (section 5).

### 2.6 Coherence: every writer of memory the CPU can read, and how the cache learns (F-112)
| Writer or change | What it touches | How the cache stays right | Mark |
|---|---|---|---|
| CPU writes (all speeds) | bank 0 RAM, display RAM, bank 3 (mapper) | write-allocate by lane on the write-lands signal (2.1), in the write's own cycle, before the next T1 | C |
| CPU writes that land nowhere | ROM, protected or empty slots, bank 2 after hand-over (F-55 guard) | no cache change (the same write-lands signal) | C |
| The DMA (F9 movers): SDRAM word writes | bank 0, bank 3 | snoop: tag compare at the word's index, then the masked lanes' data written if the tag matches; **tags and valid bits never change**; runs while the CPU is held, through the same read and write ports (the CPU makes no memory access from the `OUT`'s R2 to its end) | C |
| The DMA: display RAM writes (`dp_use` port) | display RAM | nothing: display lines are timing-only, the data comes from the block RAM | C |
| Boot program's `$CF` writes and the serial image frames (`w2_wr`) | bank 2 | only outside RUN (boot mode or serial hold), when the cache does nothing; every way back to RUN goes through `mrst`, which clears it | V (F-59, F-56 (5)) |
| The tape (second user) | bank 1 only | not CPU-readable; bench assertion: no tape write to a page the CPU can map | V (F-50) |
| Bank switching: `$F4`, `$FF` bit 7, the mapper slots, the command bank over slot 1, `home_sd`/`ex_sd` | mapping only | physical tags: the lookup uses the page in force at that T1, so no flush | C |
| The doors' same-fetch remap (`$3D00`, `$3D03`, `$3D06`, F-76) | mapping for one fetch | the lookup takes the same combinational physical page the SDRAM request takes, so the remapped page | C |
| The doors' patch (`$C3` and a target over `pat_at`..`+2`) | no memory | the patch mux stays **after** the cache: the cache holds the true ROM line, the patch is laid over what is delivered, and the patched fetch's wait follows the true line | C |
| Reads with no memory (empty DOCK, empty slot, missing command bank) | none | one shared page `NOTHING` (JS reads `bus.open` in all three cases, V `bus.js` 14, `mapper.js` 77, 84) | C |
| Machine reset, hand-over, menu, serial start (`mrst`) | everything | valid bits cleared (32 machine clocks of a sequencer inside the 1 ms reset) | C |
| Self-modifying code | RAM | an ordinary write: the line is updated before the next T1 (the Z80 fetches nothing ahead) | C |
| **Future writers** (SCLD 2's engine if CPU-readable memory, storage `c:`, network) | per device | **rule for F12 and later: any device that writes memory the CPU can read must drive the snoop port (data update on a tag match, never a tag), or the cache is not built.** A device the CPU reads only through ports (SCLD 2's window `$48`) needs nothing | I |

The hard parts are the DMA and the patch; both are handled without the reference having to model them (section 5).

### 2.7 LUT RAM or block RAM (F-113)
- **Default: all LUT RAM, 0 block RAM.** Tags and valid bits: 32 x 20 bits = 10 RAM16 (16 x 4, one write and one unclocked read port); data: 32 x 32 =
  16 RAM16. 26 RAM16, counted as about **156 cells** (Gowin counts a RAM16 as 6, V `figures/nextnano.md`). The hit path needs the unclocked read.
- **All in block RAM: rejected.** A block RAM read is clocked, so the tag is known only in T2: the request goes at the end of T2 and **a miss costs 3**
  (or the lookup runs on `clk_sd` through a multicycle path, which F-37 (5) forbids unless written down). It also takes 2 of the blocks SCLD 2 plans
  to use (36 to 44 of 46 planned; the owner's line is 30 of 46).
- **Hybrid, an option for the owner:** tags in LUT RAM (the hit decision stays in T1), **data in 1 block RAM** read at c4 (the index is CPU address
  bits only, so no map in that path) and delivered in T2. A miss stays at 2. Writes become read-modify-write from the T1 read (no byte enables needed).
  64 lines then cost about 120 cells of RAM16 instead of 312; 128 lines about 240. **It uses 1 block RAM (31 of 46):** the owner's call (section 8, C).

## 3. Cells per module, the skeleton, timing (F-79; F-114)
All estimates are I, per item. The baseline is the fixed part 9's measured row (it is built first, section 7).

| Module | Adders (width) | Registers (flops) | RAMs | States | Estimate (I) | **Limit** |
|---|---|---|---|---|---|---|
| `ts_cache` storage: tags+valid 32 x 20, data 32 x 32 | none | none | 26 RAM16 (156 cells) | none | 156 | (in the module row) |
| `ts_cache` logic: `page_id` encode from the map's region flags, 16-bit compare, lane select, read-address mux (CPU / DMA snoop), write-address mux (CPU / fill / snoop / clear), data-in mux (fill word / CPU byte / DMA lanes), valid merge, clear sequencer, control | clear counter + 1 (5) | `hit_r` 1, `cq` 8, write index 5, tag 16, valid 4, clear 6, `fw_m` 32, control about 6: **about 78** | none | clear: 2 | 110 to 170 | **`ts_cache` total 380** (estimate 265-330) |
| SDRAM port: 32-bit `rd_w`, `rq_rd` gated by the hit at 8x, the 8x refresh slot kept until idle | none | `rd_w` 32, slot 1 | none | none | 15 to 35 | **50** |
| `ts_contend` / `ts_speed`: the miss stop after T2 from `hit_r`, the take strobe moved to the stop's last tick | none | 1 | none | none | 10 to 25 | **40** |
| DMA snoop request (word writes to banks 0 and 3) | none | 2 | none | none | 10 to 20 | **30** |
| Memory mux: `cq` as a fourth source (the patch mux stays after it) | none | none | none | none | 5 to 15 | **20** |
| **Cache total over the fixed part 9** | | **about 115** | **0 block RAM** | | **305 to 425** | **480** (module limits sum to 520; the total binds) |
| Optional, cut first: `HIT`, `MISS`, `STALE` counters on the report (16 bits each) | 3 x 16 | 48 | none | none | 50 to 90 | **100** |
| **The whole of 8x** (the fixed part 9's 35-110, limit 150, plus the cache) | | | **0 block RAM** | | **340 to 535** | 150 + 480 |

- **Skeleton (F-79):** the cache is fixed hardware, so the skeleton is the whole cache with every port driven but **the hit not yet used** (W stays 2 on
  every read: the fixed plan's timing). Gowin's register count must be within about 15% of the list's flops. Over 480, or a module over its limit, is a
  stuck page before the hit path is switched on.
- **64 lines (C0's other choice):** all LUT RAM about **+180 to +200** over the 32-line rows; hybrid (1 block RAM) about the 32-line figure.
- **Room (C on V figures):** 12,500 − 11,270 (F9) = 1,230; F10's budget 600; so at least 630 after F10. The fixed plan at its limit leaves at least 480;
  the cached plan at its limit (630) leaves **0**. The connected SCLD 2 stage is now before F11 and measures the fit first (owner, 2026-12-20). So the
  cache cannot be sized against the room until that build is measured.
- **Timing (U until a Gowin run):**
  - **The lookup path (new, the main risk):** T80's address register → the doors' compare and the map (the same logic F10 already times into `addr_m`)
    → `page_id` → 16-bit compare with the unclocked LUT RAM's tag → `rq_rd`, `hit_r`, `cq`; one machine tick (35.43 ns). About 4-6 logic levels on top of
    what F10's fast go already has. Measured `clk_mach` Fmax: 33.27 MHz in F8's build (18 levels, about 5.4 ns slack, V); the path's own slack U.
  - **`hit_r` into the clock enable at T2's end:** a register through a few gates (short).
  - **`cq` into T80's data input:** a machine register through the memory mux, the patch mux and the snoop (the 1x/2x `ram_q` kind of path).
  - **`rd_w` → `fw_m`:** a register-to-register one-SDRAM-period capture, as `ram_q <= rd_q` (short).
  - **Inherited:** F10's two 4x paths (`rd_q` into T80, the fast go) and F-104's two write paths (`rq_wr` in the fast go, `wd_m` at job clock 4).
  - **Fallback:** if the lookup path misses the slack rule after one Opus change, **the cache is left out and the build is the fixed plan** (W = 2 on
    every read). No strike, nothing else changes.
- **No new clock, no half-cycle path, no multicycle path.**

## 4. Expected speed against the fixed plan
### 4.1 Per instruction (C; speed = 8T / (T + 2 R (1 − h)), T = T-states, R = memory reads including fetches, h = the hit rate; contention left out)
| Instruction | T | R | Fixed (W = 2) | h = 0.6 | h = 0.75 | h = 0.9 |
|---|---|---|---|---|---|---|
| `NOP` | 4 | 1 | 5.33x | 6.67x | 7.11x | 7.62x |
| `LD A,(HL)` | 7 | 2 | 5.09x | 6.51x | 7.00x | 7.57x |
| `LD (HL),A` | 7 | 1 | 6.22x | 7.18x | 7.47x | 7.78x |
| `JP nn` | 10 | 3 | 5.00x | 6.45x | 6.96x | 7.55x |
| `DJNZ` (taken) | 13 | 2 | 6.12x | 7.12x | 7.43x | 7.76x |
| `PUSH qq` | 11 | 1 | 6.77x | 7.46x | 7.65x | 7.86x |
| `CALL nn` | 17 | 3 | 5.91x | 7.01x | 7.35x | 7.73x |
| `LDIR` (repeating) | 21 | 3 | 6.22x | 7.18x | 7.47x | 7.78x |
| `ADD A,(IX+d)` | 19 | 4 | 5.63x | 6.85x | 7.24x | 7.68x |
| **Typical (T/R = 4.4, the fixed plan's 5.5x)** | | | **5.50x** | **6.77x** | **7.18x** | **7.65x** |

A repeating `LDIR` re-fetches `ED B0` from one line (hits) and reads its source sequentially (3 hits in 4), so h is about 0.92 there and it runs at about
7.8x (C on that pattern).

### 4.2 Hit rate, honestly (I: reasoning from how Z80 code and the three ROMs use memory; nothing measured)
| Access kind | What makes it hit | 32 lines (I) | 64 lines (I) |
|---|---|---|---|
| Opcode and operand fetches in straight-line code | the other 3 bytes of a 4-byte line: with runs of 8-12 bytes between taken jumps, about 1 miss in 3 to 4 bytes | 65-70% | 65-70% |
| Fetches in loops that fit (keyboard scan, `PRINT`'s 8-row character copy, the calculator's multiply and divide steps, `LDIR`/`CPIR` loops, games' inner loops) | the whole loop stays | about 100% after the first pass | the same, for twice the loop size |
| Interpreter code (Classic's statement loop, syntax tables, the calculator's dispatch; Leap's interpreter) | spatial only: the working set is kilobytes | the straight-line figure | slightly better |
| Stack (`RET`, `POP` after `CALL`, `PUSH`) | write-allocate, unless a line with the same index replaced it in between | 50-80% | 60-85% |
| System variables (Classic `$5C00-$5CB5`; Leap's own) | read again and again; conflicts with code of the same index | 50-80% | 60-85% |
| BASIC program bytes (`CH_ADD` scanning), calculator stack | sequential (3 in 4); the calculator writes then reads (allocate) | 70-80% | 70-80% |
| **Classic BASIC overall** | | **55-70%** | **60-75%** |
| **Machine-code programs** (`androids`, games: tight loops, screen copies) | | **70-90%** | **75-90%** |
| **Leap V2** (its ROM in SDRAM bank 2, same rule) and **LeapNext** (JS only: needs SCLD 2) | same reasoning; their interpreters' layout unknown here | **U, about as Classic** | **U** |

So about **6.6x to 7.0x** on Classic BASIC's instructions and **7.0x to 7.6x** on machine code (I), against about 5.5x fixed.

**Contention changes the picture for BASIC (I).** Contention stays on at every speed (JS, `contention.js`, V) and costs the same ticks: at 8x one
contended access during the picture area waits on average about 18 ticks (8 d − p over the pattern `[6,5,4,3,2,1,0,0]`
and the 8 phases, C). Classic keeps its program and variables at
`$5C00-$7FFF`, so BASIC's whole-program speed is held down by contention in both plans, and the cache's gain there is smaller than the per-instruction
figures. Code running from ROM and from `$8000` up gains the most.

### 4.3 How a builder measures the hit rate with the JS machine (part C0; no `core/` change; the figures are V on the JS machine once run)
- **The model:** `tests/fpga-cache-model.mjs` (new, ours): a direct-mapped (or n-way LRU) cache of lines of L bytes with the rule of 2.1, written from
  this text, never from RTL. Unit tests on hand-made access sequences with known hits, plus its own planted faults.
- **How it sees the machine:** the F10 fit (`tests/fpga-f10-fit.mjs`) wraps `bus.cpuBus.fetch`, `read` and `write` (looked up at call time, V
  `bus.js` 195) and gets the memory map from a do-nothing device passed in `extra` (`core/machine.js`, V) whose `mapMemory(map)` keeps the reference.
  The line's identity is the chunk's backing array and offset (`map.read[c].buffer`, `byteOffset + (a & 0x1FFF)`), which is independent of the RTL's
  `page_id` encoding: two accesses are the same line in JS iff they are the same storage, as in the HDL (F9's data compares already prove the maps agree).
  Three rules make it match the HDL:
  - **`bus.open`** (every read with no memory) is one page, as the HDL's `NOTHING`;
  - **the command part's patched copy** (`command-hw.js` 234-239: a new array carrying `.at` and `.target`) is identified as the HOME view it copies,
    recorded at reset; the model checks once per new copy that its bytes outside `[at, at + 2]` equal that view (a mismatch stops the run);
  - **a write lands** iff `map.write[c] !== bus.sink` (ROM, protected and empty slots are `sink`, V `mapper.js` 78).
  The DMA needs nothing: its writes never change the rule's state (2.6).
- **The sweep:** `tests/fpga-cache-sweep.mjs` prints, for 16, 32, 64 and 128 lines, direct-mapped and 2-way, lines of 4 (and 8) bytes: read hit rate
  (fetches and data apart), misses per frame, and the frames of each timed line at 8x under the fixed rule (W = 2 always) and under the cache rule (2
  on a miss). Scenarios: Classic boot to the copyright screen; Classic typed `FOR` loop and `PRINT` loop (`fpga-f10-speed`'s lines); `demos/speed.tap`'s
  timed page; `androids` (150 frames); Leap V2 boot to idle and a typed loop; Classic+\* `*` commands (CLASSICX); LeapNext boot to its editor (JS only).
- **The gate:** the cache is built only if the chosen configuration's 8x frames are at least **15% fewer** than the fixed rule's on both Classic timed
  lines and on `androids`, and C0's figures go to the owner with the cell estimate first.

### 4.4 What C0 may change
C0 picks the configuration with the best measured speed per estimated cell among: 32 lines direct-mapped (default), 64 direct-mapped, 32 or 64 2-way
(LRU by set: one bit per set, modelled exactly), and the hybrid's 64 or 128 (1 block RAM: owner). 8-byte lines are reported for information only (they
need bursts, U).

## 5. How the tests stay honest (F-115)
- **The reference:** the F10 fit with the model of 4.3 at every speed; at `clockDiv` 1 the wrapper adds 2 ticks to a missed `fetch`/`read` call and
  records `{miss}` per call. The tick writer (`js-trace.mjs` v2) draws those 2 ticks as STOP after T2 (after any contention stop on T1, which stays after
  T1). The DMA tail (F-105) stays as the fixed plan's wrapper. `core/` is untouched (owner).
- **A hit flag in the trace, at every speed:** v2 rows get a bench-only flag **HIT** (one bit, on the T1 tick of each memory read and write: line
  present and lane valid for a read, tag match for a write), written by both writers and compared at 1x, 2x, 4x and 8x (**kind `hit`**). Coherence
  mistakes and model mismatches show at 1x, where the timing hides them.
- **A stale check in the bench, at every speed:** whenever a read hits an SDRAM line, the bench compares `cq` with the true memory byte (at 1x-4x the
  port reads it anyway; at 8x the bench's memory model gives it). **`stale_cnt` must be 0** in every scenario. Optionally the same counter on the board
  at 4x (`STALE` on the report: a real-hardware coherence check over hours, cut first if cells run short).
- **Parameters compared, never imported:** the RTL's lines, line size, index bits and W are Verilog parameters; unit `fpga-cache-rule` checks they equal
  the model's constants (as `fpga-8x-rule`).
- **`programs` and `rom-compare`:** unchanged (`core/` is unchanged, they run at 1x). At 1x the machine with the cache must still be F9's exactly: every
  existing 1x unit passes unchanged, and the hit flag shows the cache is running.
- **Planted faults, one per coherence hole and timing rule:**

| Planted fault | Expected failure |
|---|---|
| a CPU write does not update a present line | `stale_cnt` (1x-4x), kind `din` (8x) |
| a write that lands nowhere (ROM, protected slot) updates the cache | `stale_cnt`, kind `din` |
| write-allocate keeps the old lanes' valid bits on a new tag | kind `hit`, then `din` |
| a fill puts the lanes in the wrong order | kind `din` on the second byte of a line |
| the DMA's SDRAM writes are not snooped (a read-back after `*dma`) | `stale_cnt`, kind `din` |
| the DMA snoop changes a tag or a valid bit | kind `hit` (the reference is DMA-blind) |
| the tag leaves out `page_id` (CPU address only): `OUT ($F4)`, a mapper slot change, the command bank over slot 1 | kind `din`, kind `hit` |
| the lookup ignores the doors' same-fetch remap (`$3D00`) | kind `din` |
| the patch mux before the cache (patched bytes cached) | kind `din` after the patch is lifted |
| `NOTHING` reads each get their own page, or fill data | kind `hit` |
| `mrst` does not clear the cache (S1 reset scenario) | kind `hit` at the first reads |
| the index from `a[7:3]` | kind `hit` |
| the miss wait after T1 | kind `stop` |
| a hit waits 1 tick | kind `stop` |
| the fill written at c24 (a read miss, then a read of the same line) | kind `hit`, kind `stop` |
| the 8x refresh slot dropped when the engine is busy (F9's rule) | `gap_max` over 1,757 on a long run of SDRAM-missing fetches |
| the refresh slot only on fetch misses | `gap_max` on a tight loop of hits |
| a DMA snoop allowed in a tick with a CPU lookup | bench assertion (never both) |

## 6. Hooks F10's builder must keep now (zero cost at `TOP` = 2; differences from F-108) (F-116)
F-108's hooks H1-H9 all stand. **For the builder of parts 0-8 now:**
- **C-H1. One take strobe.** Every machine-side user of "the byte the CPU takes" (the doors' `di_take`/`read_take`, the snoop, the trace bench's `din`
  capture, `ram_q`'s load where it applies) uses **one signal defined in one place**: the tick whose clock enable ends the RD T-state. Today that is T2's
  `c_take` (F10 2.2); with a stop after T2 it becomes the stop's last tick.
- **C-H2. `ts_contend`'s hold is generic.** It can hold after any T-state whose clock enable is withheld, not only after T1 (F-108 H4's `mw`/`mrow`
  must not hard-wire "T1"). Keep `mw` an input that can be applied at T2.
- **C-H3. One read-data mux** into T80 (block RAM byte, `ram_q`, `rd_q` at 4x) with room for a fourth source.
- **C-H4. The physical page as one combinational signal in T1** for every CPU access, including block-RAM regions and "no memory": the region flags of
  `ts_mem` (`is_home`, `is_ex`, `is_disp`, `is_ram`, `is_map`, `ext_ov`/`ov_open`, `map_nomem`, `home_sd`/`ex_sd`) and the SDRAM address that feeds
  `addr_m`/`bank_m`, kept as named wires, not folded into the request register's logic.
- **C-H5. One write-lands signal** for CPU writes (the SDRAM job's condition and the display RAM's write enable).
- **C-H6. The DMA's word writes as one event** with bank, address and mask (already `d_wr`, `d_bank`, `d_addr`, `d_wmask`).
- **C-H7. The trace:** the v2 compare's `din` rule is written as "on the CE tick that ends the RD T-state", not "on T2's own tick"; the v2 row keeps one
  spare flag bit (for HIT).
- **C-H8. The F10 fit's wrapper option** (F-108 H7) takes a per-call hook (kind, address, landed) that returns extra ticks, so both the fixed rule and the
  cache model plug in; and the fit can pass a test device in `extra`.

**Differences from the fixed plan's hooks:** the wait is after T2 (C-H1, C-H2, C-H7) instead of after T1 (F-103, F-108 H4); and C-H3 to C-H6 are new.
**F-110 moves the fixed plan's wait after T2 too** (section 8), so its part 9 needs C-H1 and C-H2 whether or not the cache is ever built.

## 7. Where it would sit, and its parts (only if the gate of 4.3 passes)
After the fixed part 9 is built and passes its board checks, after the connected SCLD 2 build is measured, and with the owner's go-ahead (section 8). A
fresh Opus reviews this plan as the brief first. One Sonnet builder; the usual rules (F10 brief 0: locks, no `core/`, RAM loads only, logs teed).
- **C0. Measure (no RTL):** 4.3's model, sweep and gate. Figures to the owner.
- **C1. The reference:** the cache wrapper in the F10 fit, the v2 writer's stop after T2 and the HIT flag, `fpga-cache-rule`. Planted: the model's own
  faults; the writer drawing the stop after T1.
- **C2. The skeleton:** `ts_cache` wired in, hits not used (W = 2 on every read). Gowin trial, three stamps, a "cache" row in
  `fpga/figures/budget-by-module.md` (F-66). Tests: HIT flag and `stale_cnt` in every F10 and part 9 scenario at 1x, 2x, 4x and 8x; the coherence faults.
- **C3. Hits on:** `hit_r` gates the wait. Tests `fpga-spd-cache-8x`: part 9's (a)-(m) plus (n) a read miss followed at once by a read of the same line;
  (o) `CALL`/`RET` and `PUSH`/`POP` over a conflicting index; (p) a bank switch between two reads of one CPU address; (q) a DMA into cached RAM, then
  read-back; (r) the doors' patch and its removal; (s) a tight loop of hits for 2 frames (refresh gap). The timing faults of the table.
- **C4. Full build, step-end units (Classic 8x 300 frames, `androids` 8x), board checks** as part 9d, plus: the speed-test lines at 8x equal the fit's
  figures and are fewer than the fixed build's; 5 minutes at 8x with LOST, SLIP, LATE 0; with the counters built, `HIT`/`MISS` on the report and
  `STALE 0000` after 30 minutes at 4x.
- **Stop rules:** as part 9 (two strikes; a module or the total over its limit; block RAM inferred without the owner's hybrid answer; slack under 0.3
  ns: one Opus change, then the fixed build; `go_late`, `late_cnt` or `stale_cnt` above 0 in any scenario: a stuck page; the builder never adds a wait).

## 8. Verdict, risks, owner questions
**Verdict: fixed first, cached later, conditional.** The cached design is the fixed design plus a cache; its miss path is the fixed path. So building the
fixed plan loses nothing, and the cache is a later, separable upgrade with a clean fallback (leave it out). By the owner's standard both pass: faster
than stock, and honest (a stated rule, an exact compare). The cache buys about 20-30% more speed on uncontended code (I) for about 300-425 more cells
(I), and its verification is the larger cost: a model in the reference, a new trace flag and a list of coherence faults.

**Risks:**
1. **Cells.** At its limit the cache uses all the room left after F10; SCLD 2's connected stage comes first and may need it. Not knowable until that
   build is measured.
2. **Coherence.** Every writer must be listed (2.6). A future device that writes CPU-readable memory and forgets the snoop port makes stale reads at 8x.
   The HIT flag, `stale_cnt` and the planted faults catch the known writers; the rule in 2.6 covers new ones.
3. **The lookup path** in one machine tick (U). The fallback is the fixed build.
4. **The inherited risks:** F10's 4x paths, F-104's no-spare-clock schedule and its two write paths; at W = 3 (F-107) the cache's gain grows, but so does
   the fixed plan's loss.
5. **SCLD 2:** the cache gives no guaranteed SDRAM time (2.4). Its designer gets the same input as the fixed plan's risk 4, plus 2.6's snoop rule.
6. **The lab and the board differ more.** The owner keeps `core/` as it is. The fixed plan's difference is "the board's 8x waits 2 ticks on every read";
   the cached one is "the board's 8x waits 2 ticks on each read that misses a 128-byte cache". Both are exact against the reference, neither is in the lab.
7. **Nothing is measured.** C0 measures the hit rates on the JS machine first.

**F-110 (decided now, for both plans):** the 8x memory wait is drawn after T2. For the fixed plan it is also the better place: the wait is gated by a
register ("a read at 8x", from `Cyc1` at the end of T1) instead of by `Cyc1` combinationally in T1 into the clock enable. It costs C-H1 and C-H2, which
are free now. Part 9's brief review applies it (F-103's "after T1" is amended).

**Owner questions (none holds up F10's builder):**
- **A. Fixed now, cached later?** Recommended: **yes**, the cache only after C0's JS figures show at least 15% more 8x speed on Classic's timed lines and
  `androids`, and after the connected SCLD 2 build is measured.
- **B. Cells (for information, then a choice when C0 is in):** the cache costs about 300-425 cells (I) over the fixed plan, about as much as the whole
  room left after F10 at its budget. Raising the ceiling, trimming (the lean build, HDMI trims) or skipping the cache stay your calls.
- **C. Block RAM:** default **none** (32 lines in LUT RAM). The hybrid puts the data in **1 block RAM** (31 of 46) for 64-128 lines at about the same
  cells. Recommended: decide with SCLD 2's block RAM figure.
- **D. Uniform rule:** on-chip memory follows the same cache rule through timing-only lines, so Classic and Leap V2 run alike at 8x. Recommended: yes
  (as question B of the fixed plan, still unanswered: default every read).
- **E. For information:** the board's 8x would differ from the lab's 8x by a data-dependent rule; you said the simulator stays as it is; the note would say
  so. Publishing an 8x bitstream stays your call.

## 9. What is measured and what is not
- **V:** NextNano's cache, waits and clocks (its source, read); our engine's clocks (`ts_sdram.v`, `ts_sdram_port.v` headers); the 4:1 clocks on the
  board (F-37); `clk_mach` Fmax 33.27 MHz (F8); the F9 baseline 11,270; `core/`'s map arrays (`bus.open`, `bus.sink`, the patched copy, `extra`); the
  8K-aligned mappings in `ts_mem.v` and `ts_mapper.v`.
- **C:** the hit and miss tick counts (2.3), the schedule (2.4), the per-instruction speeds (4.1), contention's average at 8x.
- **I:** the hit rates (4.2), the cells (3), NextNano's wait counts (1), the choice of 32 lines.
- **U:** the lookup path's slack; Gowin's RAM16 packing and its read-after-write behaviour on silicon (the bench models it); 8-byte lines; the
  hybrid's block RAM timing; Leap V2's and LeapNext's hit rates; SCLD 2's use of the SDRAM at 8x.
