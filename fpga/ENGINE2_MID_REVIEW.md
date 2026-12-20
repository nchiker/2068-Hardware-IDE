# Engine 2 mid review, after M2 (fresh Opus, 2026-12-20)

Reviewed: commits 4113a40 (M0), fe8c60d (M1), 1d3b676 (M2) against `fpga/ENGINE2_BRIEF.md` (with the F-86 amendments), `fpga/ENGINE2_BRIEF_REVIEW.md`, F-66, F-79, F-80, F-86, `fpga/stuck/ENGINE2-1.md` and the traps of `ENGINE_BRIEF_REVIEW.md`, `ENGINE_MID_REVIEW.md`, `ENGINE_END_REVIEW.md`. Read line by line: `fpga/ucasm.mjs` and the unit `fpga-ucasm`, the six `fpga/rtl/scld2/scld2_mc*.v`, the program `scld2_mc.uc`, the parts `unit2`/`plant2` of `tests/fpga-engine.mjs`, the `engine-seq.mjs` changes, the M2 rows of `fpga/figures/budget-by-module.md` and `fpga/figures/engine2-core.md`, all against `core/scld2.js` (shade 259, tally 142-155 and 266-279, window box 642-659, points and lines 708-763, fill 767-799, copy 805-879, scroll 881-885, command 908-945, questions 952-968, grab 586-593) and the front (`scld2_front.v`: answers and status).

Marks: **V** measured, **C** arithmetic on V or on documented facts, **I** estimate, **U** unknown.

**Decision made here: F-87 (the program ROM becomes 1,024 words in 2 block RAMs, with a format that reaches 2,048 without another change).** Section "The ROM size" below; the brief's M3 is amended (marked F-87).

**Verdict: ready for M3 once M3a (the format change, section "M3 as amended") has passed. Both blockers are dealt with: B1 fixed here, B2 decided here (F-87) and handed to the builder as M3a.**

## What holds (checked, no change)
- **The format against 4.1, field by field.** `scld2_mc.v` slices seq 35:33, cond 32:29, op 28:26, d 25:22, rb 21:18, bm 17:15, act 14:10, K 9:0. The 32 conditions sit where the table puts them, including the high bank: FL0 to FL7 at 16 to 23, DRAWN 24, TALL (mode 5 or 6) 25, COLS64 (modes 3 to 6) 26. MOVC takes the low bank only. B operands, CONST, BYTE (K[5] window, K[6] high and sign-extended) and the eight FUNCs agree with 4.3: ROWHA shifts by 8, 9 or 10 for 128, 256 or 512 line bytes; LB2 is 256 << lsh; SHADE is `v[7:3] = 0`; EDGE and EDGED are as written. Flags come from ops 1 to 6 at completion only. LDFL takes the registered N. Writes land only on `~stall`.
- **The golden encodings are hand-made.** I checked 4 of the 49 by hand from the table: `MOV A, B` = 004480000, `BT FL3, T5` = 460000205, `MOV A, BYTE[WH3]` = 004410063, `WRF R0` = 000001400. All four agree, and the refusals name their rules.
- **Stall and OUTST against F-68.** `m_req = memact & ~outst`, and `m_we`, `m_addr` and `m_wdata` come from the µI, registers and the RF. So no combinational path runs from `m_ack`/`m_rvalid` to `m_req`, and `m_ack` reaches only `stall` and the next PC. At most one read is outstanding, and the next request comes the clock after `m_rvalid` (stricter than F-68 allows, and correct). A write that reads first has three phases, and only the write's `m_ack` completes it. DONE stalls on OUTST. The seq, op and act fields are gated by `valid` after reset.
- **The funnel start addresses, both directions, as programmed.**
  - Ascending: OS = CS − (CD & 6), with R from that value, and OD = CD − 8, pre-added in the loop.
  - Descending: OD = E − 1 = D′, OS = CS + (D′ − CD) − (D′ & 6) + 8, and OD = D′ + 8, pre-subtracted.
  - Row bases (multiples of 256 half-byte units) and PIC1 (a multiple of 8) are added after R is taken. FM comes from CD and LM from E in both directions.
  - This is the brief's 4.5 exactly (C). The bench agrees (V: models A, B and C, two seeds).
- **F(mask) against JS.** In 256 colours each word's slot count is the number of 16-bit halves holding a written byte, which summed over a run is `countWrite`. The source lump ((E − 2) >> 2) − (S >> 2) + 1 in half-byte units is `countRead` (C). The 16-colour cases were worked by the brief review and are not yet run (M3).
- **Fills and copies against JS.**
  - The box for window 0, for SMALL and for window n (the max(0, min(w2, cols − w0)) clamp).
  - Colours: the BASIC rule, with `p29..p31` read from the latched set, which is set 1 whenever BASIC holds. Shading by PFL[2]. FREC = {flash, bright, shaded paper, shaded ink}, with the ink's shade in its own word (the RECORD rule).
  - Clip: x0 = −min(0, x, tx), x1 − x0 = min(w, W − max(x, tx)) − x0.
  - Directions: DOWN = ty > y and BACK = tx > x, both from the N of one CMP.
  - Records: the copy's records walk the clipped cells in JS's reversed order, and aligned boxes make the cell clip the pixel clip >> 3. The copy-from picture reaches the records through bit 12 (SB >> 5 sets bits 13 and 12, and `r_addr` keeps 12:0).
  - Cursor bytes on command 1.
- **Using BACK alone for the in-row direction** (the builder's note) is right. For ty ≠ y the rows differ and the in-row order is free, and DOWN orders the rows.
- **`windows: false`.** The default output is byte-identical. I recomputed the sha-256 of the expected files of seeds 1 to 3 with the file before 1d3b676 and with the file now: 743be502, f287cc07, 2f0101a5 both times (V). What the option hides is only M3's: LOOK is never true (no covered cell), and commands that select windows 2 to 7 meet an empty box. Window 1 exercises the window-n box code, which is the same for 1 to 7.
- **The M2 subset and its plants.**
  - The filter takes commands 1, 4, 5 in modes 2, 4, 6. The class check lists the seven classes, each at least 3 times (V: 24 to 119).
  - All 10 plants are found at their item, and their sequences pass on the clean core. The RECORD and SET rules of B3 hold: p15 is read after the box, the colours and FREC.
  - The microcode plants change only their tagged words (assembler test).
- **The FL0 program fix** (every fill loads BACK = 0 from the N of `SUB PB, PB`, in a word it already had) is a program fix, not hardware. Points and the pixel path do not use FIRSTF/LAST masks, so only fills need it. M3's scroll fill gets it by calling the same routine.
- **No hardware was added in M2** (V: every module's cells equal M1's). The only RTL edit is the bench-only `ifdef PLANT_EDGE`.
- **How to read E2_core 1,169 (1,174 scaled) against 1,200.**
  - Gowin does not look into block RAM contents, so M2's netlist is M1's. The equal figures are one sample, not two: "met by 31" is the reading for this RTL, not a margin that survives Gowin's noise.
  - Since F-86 the 1,200 line is reported, not a stop. So the reading is right as written in the budget file, and nothing follows from 31 cells either way.
  - **The 1,882 place-and-route cells are the whole `w_engine` build:** E2_core 1,169, the front 673 and the wrapper 32 make 1,874 synthesis, and place and route adds 8 (ratio 1.0043, C). E2_core is its share scaled by that ratio. Nothing is double counted.

## Blockers

**B1. Fill records for an aligned box whose clipped extent is negative (fixed here).**
- **The bug.** `frecs` shifted the clipped width and height (`MOV CW, CW>>3`) before testing them. When x is at or past the box's right edge (or y past its bottom, or w or h is negative) and all four are multiples of 8, W − X or H − Y is negative after the clip. The logical shift made it a large positive count, and the loop wrote up to 65,534 records a row. JS writes none.
- **Run (V).** Mode 2, box (264, 0, 8, 8): `FAIL protocol ... a record write to cell >= 3072`. Boxes (0, −16, 8, 8) and (16, 16, −8, 8) are the same case.
- **Why the units missed it.** The random sequences never made one: they need four aligned values with the box outside the window.
- **The rule broken** is the brief's own 4.3: "logical shifts are taken only on values not under 0: clip before shifting".
- **Fixed.** The test now comes before the shift, in the same 7 words (`BT LE` carries the shift: the program is still 327 words). The three boxes are now hand cases in `engine-seq.mjs` `handCases()`, so `unit` (old core) and `unit2` both run them. Both cores pass them (V). Before the fix the M2 core failed the first one (V).
- **For M3:** every `>>3`, `SHR2` and `CROW` on a difference needs the same care.

**B2. The program does not fit 512 words: the ROM size decided (F-87).** Section "The ROM size". M3 starts with that format change (M3a). Nothing of M3's program is written before it.

## Important

**I1. The read before a fill's or a pixel copy's write counted 1 slot under OVER (fixed here; a decode fix, not a feature).**
- **The bug.** `scld2_mc_mem` gave the read phase of every write act `isw & over`. By 4.4 only WRP's read is 1 slot, and only with OVER. WRF's half-lane read and WRX's read are 0.
- **When it would show.** In M3, every 16-colour fill with an odd end whose PFL holds OVER (window flags, or p31 bit 1 under BASIC: PFL takes the whole byte), and every pixel copy after any command that left OVER in PFL. The copy does not load PFL. Each would tally +1 a row end or a pixel, and the bench would fail P and the tally.
- **Why M2 never reached it.** In 256 colours WRF never reads first, and WRX is unused.
- **Fixed** to `(act == 7) & over`. A few LUT less or the same (I). No register, act or field changed. The M3a build measures it with the format change.

**I2. The copy's set-up has no clocks left in 256 colours, and M3 adds tests to it.**
- **The figures (V, `engine2-core.md`).** Window 1, 4 rows of 8 words: R = 258 against P = 259. Window 1, 3 rows of 10: 242 against 242.
- **What M3 adds before the first request:** the 16-colour whole/pixel test (about 6 µIs) and the LOOK test (1). Either would make these shapes late under model A, and the pass rule would fail at M3 on such a command.
- **Fixed in the brief (M3 as amended).** The 256-colour, no-LOOK copy path may not gain clocks before its first request: new tests go behind a branch those copies do not take, or the set-up is shortened first. M3 adds the two shapes as hand cases with the pass rule applied, so the margin is tested, not just noted.
- **Words are no longer the binding resource (F-87),** so M3 prefers clocks: separate row loops for LOOK and no LOOK, and for 16 and 256 colours. Places to cut:
  - pack ALU ops into the branch µIs (`BT Z, sbd ; SUB SB, SB` style);
  - the picture-base block (12 µIs before the clip);
  - `boxn` (19 µIs).

**I3. M3's scope has every micro-op it needs. The later commands do not (the key risk, checked item by item).**

M3 (commands 1, 2, 4, 5, 7, 8: everything of the present engine):
- **16-colour half-byte merge:** WRF's read-first on `|half`, and the merge per half from SW1, with Vh = V[3:0] in 16 colours. Its slot rule is right after I1.
- **Covered cells:** COVQ with COV on the next µI, and LOOK. Per-run LDFM/LDLM/LDCNT in non-memory µIs, so FIRSTF restarts per run. EDGE and EDGED for the piece scans. FL0 per piece.
- **Pixel path:** RDS1 (1 slot, SNIB from the half at SLC), then WRX (read 0, write 2 at PMX).
- **Points and lines:**
  - The PXU is the JS `drawPoint` rule: KEEP from REC, shade, the OVER compare with the record's paper, NEWREC.
  - The cache works with RRD/RWRR and CV/DIRTY, and is cleared at `go`.
  - The area: lines = p12 | p13 << 8 is unsigned. BYTE's high form sign-extends, so the program treats a negative result as "not under H".
  - The answers: `ans` = {y, x, 7'b0, STOPPED}, 5 bytes, matching the front's `ansb[0..4]`. `ans_clr` is on ENTRY.
- **Scroll and cursor:** a copy plus a fill. BYTE reads `w5`, WWR writes it.

No new register, act, condition or field is needed (I, by construction from these lists). **The brief's "M3 adds no hardware" holds, apart from F-87's sequencer change.**

The later commands need hardware (and the front, F-71) that does not exist. These are design questions for the step that adds them, not M3:
- **Letters (10, and 3's drawing).**
  - JS counts a letter as whole words (`countGfx`, "quiet"). Every write act here reports its own slots (F(mask), or c256 ? 1 : 2 a pixel), and SLOT can only add, so a letter cannot be tallied exactly. It needs a write that reports 0 slots (a gate), or a whole-word write path.
  - The letter's OVER rule writes the *letter's* paper where the PXU writes the record's paper.
  - BYTE's parameter index is static, so the 8 pattern rows are unrolled.
- **Keyed copy (6).**
  - SNIB is 4 bits, and WRX writes 0 in a pixel's high half in 256 colours. A 256-colour pixel path needs an 8-bit source pixel.
  - The key needs a compare condition (source pixel = p12 & mask).
- **Questions point and cell, and grab (11).** No path takes memory data into the register file or the answers (reads end in SW0/SW1). The cell question has 11 answer bytes, screen 9, point 3 with byte 0 not FL7; the front holds 5 (`ansb[0..4]`). Grab writes bytes to the shape bank, 128 slots as one lump.
- **Command 3's status.** "refused" and "full" are set at run time by the window's state. The engine has no status output, and the front's `$52` has no full bit.
- **Naming.** JS has no command 9 (`COMMAND` stops at 8, then letter 10 and grab 11; 9 is refused). The brief's "3, 6, 9, 10, 11" should read "3, 6, 10, 11 and the questions `$80` to `$82`" (`$83`/`$84` are sprite logic, not the engine). Fixed in the brief (F-87 text).

**I4. The DIR plant's redefinition is acceptable, but the reason given was wrong, and the brief's fault was found by no test (fixed here).**
- **The reason given.** The note said an ascending funnel is overlap-safe for shifts "under 8 bytes". It is safe for up to 4. At 5 to 7 bytes the one-word lookahead reads a word written the step before (C). The plant's own sequence shifts 4 bytes, so "DESC forced 0" passes it.
- **The gap.** With the redefined plant, a real "DESC forced 0" bug was caught only if a random copy happened to shift 5 bytes or more over non-uniform data.
- **First try.** A copy of 40 × 2 shifted 6 bytes over the hand cases' uniform fill passed even with BACK forced 0 (V: uniform data hides any order).
- **Fixed.** That copy now runs over seven stripes of paper (`handCases`). A build with `LDFL BACK` in the copy replaced by `LDFL 7` (BACK stays 0) fails it at the copy (V: `FAIL picture cmd=13`). The clean core and the old core pass it (V). The note's text is corrected in `engine2-core.md`. The plant table stays as built (F-72: sequences unchanged).

## Minor
- **M1. The dispatch table stops at command 8 (word 24); words 25 to 31 are the box routine.** Unreachable, because the front refuses 9 to 15. But the brief's layout says unused entries are DONE, and the later commands 10 and 11 need entries. M3a fills 25 to 31 with DONE (7 words, cheap under F-87).
- **M2. Acts other than memory are not gated by completion.** They repeat in a DONE µI that stalls on OUTST. That is harmless for loads, WWR and ANSW (same value), but RWRF and DECN would count down again and RRD would read again. M3a's assembler refuses DONE with RRD, RWRF, RWRR, DECN or COVQ.
- **M3. "Write to the first memory request ≤ 64" (5.3) was not measured.** The note gives only the whole fixed cost. M3 prints it per command class (the bench knows the clock of the first `m_req`) or states it from the hand commands.
- **M4. `engine2-core.md`'s model C rows** (the 64 × 64 fill and copy late under model C) are as the older bench: model C is for the throughput table, and the pass rule is model A's. No change; the end review should keep that wording.

## The ROM size: words projected for M3 and for the whole engine (decided here: F-87)
**Measured (V, `ucasm`): 327 words**, by routine:

| Routine | Words |
|---|---|
| Entry and dispatch | 11 |
| Box | 30 |
| Colours | 7 |
| FREC | 4 |
| Fill | 36 |
| Fill records | 23 |
| Clear | 13 |
| Box command | 27 |
| Copy | 176 |

**Calibration (C on I):**
- The reviewer's appendix sketches for the same M2 work total about 206 words, so measured is about 1.6 times the sketches.
- The fill matched its sketch (59 against about 57). The box and colours came out 1.4 times theirs.
- The copy came out 2.0 times (176 against about 86): the two clips, the picture bases, the duplicated ascending and descending row loops, and the records' set-up.
- So I project each remaining routine at 1.0 to 2.0 times its sketch (I).

| Work still to write | Sketch (I) | Projected (I) |
|---|---|---|
| Fill under LOOK (runs a cell at a time) and its records | about 28 | 30 to 55 |
| Copy pieces under LOOK (two scans, one emission, row loop, merge) | 110 to 140 | 140 to 250 |
| Pixel path (16 colours), the whole/pixel test, two probes a pixel | about 35 | 40 to 70 |
| Copy records under LOOK | about 8 | 10 to 16 |
| Scroll, its cursor, and the copy made callable with register parameters | about 25 | 30 to 50 |
| Lines (one loop with per-axis steps; area; stock rule; answers) | about 60 | 60 to 120 |
| Points, the cache and its write-back; colours for 7 and 8 | about 50 | 50 to 100 |
| Dispatch entries 25 to 31, small glue | about 10 | 10 to 15 |
| **M3 adds** | | **370 to 676** |
| **The present engine (M2 + M3)** | | **about 700 to 1,000** (middle about 840) |
| Later: letters (10, and 3's drawing), 3's cursor, refusal and scroll, keyed copy (6), grab (11), questions `$80` to `$82` | | 170 to 320 |
| **The whole engine** | | **about 870 to 1,320** (middle about 1,080) |

**512 cannot hold M3.**
- 185 words remain, against at least about 300 even at the sketches' own figures (C).
- Rewriting M2 for words would win perhaps 15 to 20% (a shared clip subroutine, one row loop with a STEP register). That is not enough, and it costs clocks where the copy has none (I2).
- The hardware piece scanner the brief names would save about 100 words for about 80 to 150 cells (I, not designed). Also not enough, and it adds cells, the scarcer resource.

**Block RAM against cells (the binding limit).**
- **The whole lean machine's block RAM** (`SCLD2_FIT.md` 3 with F-73) is 38 to 45 of 46, worst 48 (I). The engine's ROM puts it at 39 to 46 with 1 block, and **40 to 47 with 2 (worst 50) of 46 (I)**: over by 1 at the top.
- **The known reserve** is the stock display RAM's 8 blocks moved to SDRAM (I, not designed). It covers the top of the range. Cells have no designed reserve: item (1) is 13,957 to 14,387 against 13,000 (I) and 14,400 (C).
- **So both limits sit at the edge, and cells are the harder one to recover.** One block RAM (2% of 46) is cheaper than any hardware that saves the same words.
- **Tonight's machine ceiling is not touched** (F7 29 + F8 1 = 30): the engine is built alone until SCLD 2 stage A.
- **This changes one reading.** `SCLD2_FIT.md` 3's "block RAM ... is not what decides the board" no longer holds at the top of the range. That file's row for SCLD 2 predates F-80 and should gain the engine's 2 blocks (coordinator; F-66: the numbers stay in the budget table).

**Moving rare commands to Z80 software through the front.**
- Not for M3: its commands are the core of Classic+\* and LeapNext.
- For the later step, the questions and grab are the candidates: about 60 to 120 words, plus the memory-to-register hardware they need. The Z80 could read video memory through the `$48` window.
- That changes what a program sees and so `core/`: an owner question, not decided here.

**Decision (F-87):**
1. The ROM becomes 1,024 words in 2 block RAMs.
2. The format is defined so that 1,536 or 2,048 words later (3 or 4 blocks, if the whole engine needs them) change no field:
   - **BT/BF:** the condition keeps K[9] as its bit 4, and the target is page-relative, {PC[top:9], K[8:0]}. A conditional branch stays inside its own 512-word page.
   - **JMP, CALL and the new JMPD:** the target is {cond[0], K[9:0]}, 11 bits. Their cond field is otherwise unused. cond[0] must be 0 while the ROM has 1,024 words.
   - **JMPD (seq 6, was reserved)** is the dispatch: {K[9:4], cmd[3:0]}. K[9] stops being JMP's dispatch flag.
   - **The rest:** the PC and the 2-deep return stack are 10 bits, and IDLE is word 1,023.
3. Word limit for M3: 1,024 (stop). M3 also reports its words against 768. Over 768 the whole engine projects past 1,024 and the later step must plan a third block or software help (reported, not a stop).
4. The engine's block RAM becomes exactly 2. The "no hardware added" reference becomes M3a's measured figure.

The sequencer grows by about 10 cells (I: one PC bit, two stack bits, a wider choice). The 1,200 line stays reported, not a stop (F-86), so a few cells over it are a reading, not an event.

## M3 as amended (the builder's scope; the brief's section 8 carries it, marked F-87)
**M3a: the format change, then measure (before any M3 program word):**
1. `scld2_mc_rom`: 1,024 × 36. First a synthesis-only Gowin run of the module alone, under the heavy lock. It must report exactly 2 block RAMs. If not, write it as two 512 × 36 arrays chosen by a registered address bit 9; still not 2 is a stuck page.
2. `scld2_mc_seq`: 10-bit PC and stack, the targets of F-87, JMPD on seq 6, IDLE 1,023.
3. `ucasm.mjs`, with new refusals:
   - 1,024 hex lines and SIZE at 1,024;
   - a PAGE refusal (BT/BF target outside the branch's page);
   - MOVC with JMP/CALL/JMPD refused (its cond field is now address);
   - cond[0] = 1 refused at 1,024;
   - DONE with RRD/RWRF/RWRR/DECN/COVQ refused (M2);
   - `--random` over 1,024 words with every field value.
4. `fpga-ucasm`: the changed golden vectors worked by hand again (JMP, CALL, JMPD, a BT in page 1). Also the new refusals, and a branch-page case.
5. Dispatch entries 25 to 31 become DONE.
6. `fpga-engine2` and `fpga-engine2-plant` pass with the M2 program unchanged in meaning.
7. One Gowin build. Record E2_core, block RAM 2, Fmax and the per-module change, row "Engine 2 M3a (format)". Stops: E2_core over 1,270 synthesis (F-86's M2 stop carried), block RAM not 2, Fmax under 40, any DSP.

**M3b: the program (the brief's M3 list, unchanged in scope):**
- **Commands:** scroll with its cursor; the 16-colour paths (fills with half lanes, the whole/pixel test, the pixel path); covered cells (fill runs, fill records, copy pieces with merge, the pixel path's two probes, copy records); lines with the area, stock's rule and answers; points with the cache and write-back.
- **The 8 plants of M3:** NIBBLE and TALLY as data-unit `ifdef`s; COVER, MERGE, CURSOR, LINE, STOCK and CACHE in microcode.
- **Rules:**
  - Clip before every shift (B1).
  - The 256-colour, no-LOOK copy path gains no clock before its first request (I2). Add the two tight copy shapes (window 1: 4 × 8 words and 3 × 10 words) as hand cases with the model A pass rule applied to them.
  - Prefer clocks to words: separate loops per case.
  - Print "write to first request" per class (M3).
- **Tests and limits:**
  - `fpga-engine2` runs the full `unit` content and all 18 plants pass.
  - Program at most 1,024 words (stop); words reported against 768.
  - E2_core PnR-scaled over 1,400 (stop), or more than 100 over M3a's figure (stop).
  - Block RAM exactly 2; Fmax 40.
  - Then delete the old modules and the `ENGINE2` ifdefs, rename the units, write the docs, and the end review (brief section 8).

## Changed by this review
- `fpga/rtl/scld2/scld2_mc.uc`: B1, and the DIR comment.
- `fpga/rtl/scld2/scld2_mc_mem.v`: I1.
- `fpga/sim/scld2/engine-seq.mjs` `handCases`: B1's three boxes and I4's striped copy. They run in `unit` and `unit2`, and the default generator is untouched: hashes as before.
- `fpga/figures/engine2-core.md`: the DIR note.
- `fpga/DECISIONS.md` F-87; `fpga/ENGINE2_BRIEF.md` (header, 3, 4.1, 4.2, 5.1, 6, 8 M3, 9, 13, marked F-87); this file.
- **Tests (V, once, under the heavy lock):** `fpga-engine-ref`, `fpga-engine`, `fpga-engine-plant`, `fpga-ucasm`, `fpga-engine2` and `fpga-engine2-plant` pass, plus the other units `--why` names for these files (`fpga-tp`, `fpga-clk`, `fpga-sdram`, `fpga-tp-hdmi`).
- **No Gowin build was run.** I1's few LUT are measured with M3a.
