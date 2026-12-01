# Opus review of MACHINE_PLAN.md draft 1 (2026-11-30, read-only, at the owner's request)

Kept as written by the reviewer. What draft 2 took from it: `MACHINE_PLAN.md` section 11.

# Review of docs/MACHINE_PLAN.md (draft, 2026-11-30)

Read-only. Nothing was run. V means I read it in `home.inc`, `ex.inc` or `core/`, or it is plain arithmetic. I means
inferred. The survey files (`screencheck.md`, `romfacts.md`, `resources.md`) were used as leads, and I re-read the
lines that matter.

**Verdict:** the overall shape is reasonable: a video ROM that keeps stock addresses, S0 moved whole into a slot-1
bank, and the graphics code kept in chunk 1. But the hardware doors in 2.2/2.3, a single **nesting count** with
"count down" call-outs, fail in common cases: `LIST` and token printing. Several facts the bank relies on are
missing: `TV_COL`, the `SEPRMT` messages, and the colour writers outside S0. The plan also contradicts itself on
cartridges/EXROM and on `SAVE SCREEN$`. Fix 1 below is simpler than what the plan has, and it also removes the
channel-door conflict.

## Findings, most severe first

1. **V. A single count breaks when a call-out or `LISTSP` exit happens at depth 2, which is normal.** A token's
   letters are printed recursively: SENDTV `$0500` -> A_063B -> `CALL PRTTOK` `$0694` -> PR_TV2 -> `RST $10` `$0778`
   -> SENDCH -> channel vector `$0500` (stub, count 2). If one of those letters fills the screen, TVFUL runs, and
   then either (a) the `scroll?` key wait call-out counts 2->1, so the bank stays in, and RDCH->IN_K then fetches
   `BREAK $2009` / `$30D9` from the bank: crash; or (b) during an auto-LIST, `LD SP,(LISTSP)` `$07B8` leaves "through
   the out door": the count goes 2->1 and the bank stays in under TSLIST: crash, or a count that drifts forever.
   `LIST` of any long program with keywords hits this. **Fix (simpler than the plan):** drop the count. Use
   absolute doors: a stub entry **shows**, the out door **hides**, the error door hides, and `LISTSP` hides.
   **Every** transfer from bank code to outside code goes through a call-out that hides, then shows again on
   return. That includes chunk-0 targets (`RST $10`/SENDCH, RDCH `$11CF`, SELECT `$1230`) and tail jumps (a
   "hide-and-JP" door). Then every outside-code path runs with the bank hidden. A stub is always entered from
   hidden. Errors unwind to handlers in outside code, and their returns into the bank pass through a call-out's
   "show". The echo handler that IN_K sets (`ERRSP` := A_0CCD at `$0C96-$0C9A`, reachable from the `scroll?` wait)
   also works. The only thing the count was for, "an interrupt that prints", is a user IM 2 handler. State it as a
   limit.
2. **V. A channel door would open while the bank is in, and the plan's priority makes it fail.** PR_TV2's
   `RST $10` goes to the *current* stream. A driver that expands tokens or messages through the ROM (PRTTOK/PUTMES)
   reaches `$3D01` while the screen bank is over slot 1. Section 2.3 puts the screen bank above command banks, so
   the driver's code comes from the screen bank. Sections 2.3 and 2.9 conflict. Fix 1 (`RST $10` as a call-out)
   removes the conflict. Without it, it is unresolved.
3. **V. Missing call-out or copy: `JP C,TV_COL` at `$05AB`** (inside S0) is a tail jump into chunk 1 (G1 `$23BB`).
   Every `INK`/`PAPER`/`FLASH`/`BRIGHT`/`INVERSE`/`OVER` control code takes this path. Section 2.2 lists only
   BREAK and the key wait. It needs a hide-and-JP door, or TV_COL/COLOUR/HIFLSH (`$23BB-$2437`, error byte `$23EF`
   included) copied into the bank **at the same addresses**.
4. **V. Missing bank data: PUTMES reads messages at `SEPRMT $3C89-$3CDB` (chunk 1).** EXROM prints "Start tape,
   then press any key." and "Program: " with `LD DE,@h.SEPRMT` (`ex:086C`, CALL_B PUTMES). With the bank over
   slot 1, PUTMES reads the bank's bytes. The bank needs that table at `$3C89` as well as the font. **General rule
   missing from the plan:** any address in `$2000-$3FFF` that S0 reads (DE passed to PUTMES/PRTTOK, CHARS, UDG
   pointing there) must be mirrored at the same address in the bank, or read through a call-out.
5. **V. "Current colours live in the chip, no new RAM variables" misses the writers outside the bank.** `INK n`
   as a statement makes the colour permanent by copying RAM: `LD HL,(ATTRT) / LD (ATTRP),HL` at `$1C18`. TEM9
   writes MASKT/PFLAG at `$1C35-$1C3C`. FLASHA saves, sets and restores ATTRT for the cursor (`$160E-$1628`). NEW
   sets them at `$0DB1`. None of these is in S0 or G1, and none is in the patch list (2.6: INPUT, LIST, COPY,
   SCREEN$, ATTR). As planned, `INK 200: PRINT "x"` would print in the old colour after the next temporary-colour
   reset, and the cursor colour would be lost. Choose: patch these sites, or have the chip copy perm->temp on a
   command. Also define what ATTRP/ATTRT hold for a colour above 7 (2.5 says "stock meaning for 0-7" only).
6. **V. The plan contradicts itself about slot 1 and chunk 0.** Section 3, "Chunk 0", says the video ROM "shows only
   when both HOME chunks would". Section 2.3 says the screen bank goes over everything (cartridges, `$F4`, the
   memory slot) because modes 3-6 have no stock path. With the "both chunks" rule, a program that pages slot 1
   ($F4 bit 1, or mapper `$11`) gets **stock chunk 0**, and so stock S0 drawing into stock memory in mode 3-6. A
   page change while S0 frames are on the stack swaps the stubs and the out door for stock bytes: crash. Pick one
   rule and test it.
7. **V. "Switching ROMs at a statement start is safe because everything else is byte-identical" is true only
   for return addresses.** RAM state also crosses the switch and is not reconciled:
   - S_POSN/DF_SZ/SCR_CT values from 64x48 modes fed to stock S0 after `*mode 0`. For example, line 40 stored as
     `24-line` goes negative, giving scroll/"out of screen" garbage.
   - the chip colours against ATTRP/ATTRT (item 5).
   - COORDS low byte only.
   - the channel vector at A_0584/A_059E mid-sequence. This is fine only if the bank stores the **stub** address
     (`$0584`/`$059E`), never its own `$2xxx` address: make it a build check.

   Also, the doors' own conditions are tied to stock: `stockInFirst16K()` (`command-hw.js:37`) and
   `startup-reset.js:22` require stock HOME. In the video ROM, door 1 dies, so `*mode 0` could not be typed in mode
   3. Item 4.1 must say the doors accept the video ROM.
8. **V. The plan contradicts itself about EXROM:** 2.1 says "EXROM stays stock", but 2.6 lists "EXROM's
   `SAVE SCREEN$`" (`ex:031E/0322`, 6912 bytes from `$4000`) among "those few are patched". SAVE/LOAD SCREEN$ in
   modes 3-6 is undecided.
9. **V (arithmetic). The FPGA RAM is wrong.** 1,792K programs + 512K video = 2,304K, which is more than "a 2 MB
   chip" (section 5). System RAM "up to 255 banks" (2.11) adds 2,040K more, about 4.3 MB in total. The chip the
   feasibility review cites (IS61WV204816) is 2M x 16 = 4 MB. Cap system RAM, and say 4 MB (or 8 MB).
10. **I. IM 2 gets worse and the plan drops it.** The screen bank is in on every `PRINT` in modes 1-6, not only
    during `*` commands. A program with I in `$20-$3F` reads its vector from the bank. The feasibility review's
    cheap fix ("after an interrupt acknowledge, two memory reads see stock") belongs in the door part (2.3). An IM 2
    handler that calls chunk-1 ROM or prints while the bank is in also fails: state it as a limit.
11. **V. Chunk-1 stubs are not "JP" stubs.** The bus calls the watcher *before* the opcode byte is read
    (`bus.js:74`), and door 2 is specified to act in the same cycle. A door at SCRMBL `$2603`, PLOTBC `$263E`,
    DRAW_L `$2810` or DRAWLN `$2813` therefore makes the bank supply the opcode itself. The bank's code must sit at
    those exact addresses (DRAW_L and DRAWLN are 3 bytes apart, and DRAW_L falls into DRAWLN). DRAW_L also calls
    GET_XY (FP2A, chunk 1), which needs a call-out. The plan does not cover this.
12. **I. The deferred problem is still deferred: 16-bit coordinates in G1 "checked before D".** At least 8 sites
    need changing:
    - GET_XY uses FP2A, with error B at `$2852`.
    - SCRMBL rejects y>175 (`$2603`).
    - CIRCLE's `INS_U1` calls (`$26CA`/`$26CF`) and the `XCOORD` store at `$26D4`.
    - six `LD A,(XCOORD)/CALL STK_A` reads in DRAW's arc code (`$2761-$27CA`).
    - DRAWLN does byte steps.

    Chunk 1 has no free bytes besides the 36 at `$3CDC`. This can be settled now: G1 sites become `CALL` helpers
    in the freed chunk-0 space. Chunk-0 code may call chunk 1 while the bank is hidden. For example, "stack the full
    X" replaces 6 bytes with 3, and the full position is read from the chip there. Decide that now rather than at
    D.
13. **V. "Screen bank 8K, more if needed"** has no mechanism: a second bank in slot 1 needs bank-to-bank calls. The
    bank also loses `$3D00-$3FFF` (font), `$3C89-$3CDB` (messages), and the aligned copies (items 3, 11). Give a byte
    budget per step (B: S0 about 1.4K; C: colour/answers; D: 64x48 and 16-bit lines) before calling 8K enough.
14. **V. Free chunk-0 space is fragmented.** About 1.33K is freed, but in about 20 pieces between the stubs (largest
    `$05B5-$070F` 347 B and `$0742-$0887` 326 B), and `$0A00-$0A01` (gate POP AF/RET) must stay. That is fine, but
    "1.3K free" should say so.
15. **I. The slow door is under-specified.** Tape timing loops are in **EXROM**, whose addresses overlap HOME's, so
    each range needs a "which ROM is in chunk 0" qualifier. Timing loops in programs' own machine code (turbo
    loaders, music, games) are not covered at 2x-8x: say so.
16. **V. Smaller points:**
    - "Command banks 7K free each": the code area before the gate is 3,840 B. Code above `$3045` needs a build
      change (`resources.md` section 6).
    - The mapper's `$F0-$FE` slot view of command ROM banks still exists. 2.11 says command banks are not bank
      numbers, so remove the view or reserve it.
    - The error door should also put back `$27` and the register set (2.3 says only the doors do).
    - The `CLOSE` door has no address chosen.
    - The OPEN door `$146E` is marked "(later)" in 2.3, but storage's `OPEN #n,"f:name"` (4.7) needs it: a name
      longer than 1 letter errors at `$146E` (V). Section 4.6 should list it.
    - S0 rewrites the **current** channel's out vector to SENDTV (`$0597-$059D`, `$08D7`, `$0907`). A channel
      driver that forwards text to the ROM (windows, "tee") loses its record. The video ROM can fix this. Stock
      cannot.
    - SENDCH calls drivers inside `EXX` (`$11ED-$1203`): the door and gate must keep the alternate registers.
    - Save states must include the door part's state (shown flag, saved `$27`, door-1 note).

## Answers to the questions
1. **Core design:** sound in shape, not as written. Interrupts (IM 1) are fine: chunk 0 only (V via survey). Errors:
   the `$0055` door is right. The **count** (items 1, 2), **TV_COL** (3), **SEPRMT** (4), the chunk-1 stub
   mechanics (11) and IM 2 (10) are wrong or missing. EXROM's table calls go through the RAM dispatcher with HOME in
   chunk 0, which is fine. Its messages are not (4). Gate/door 1/door 2 work only if the door conditions accept the
   video ROM (7). The "byte-identical" claim covers return addresses only (7).
2. **Wrong facts:** RAM size (9); "call-outs only BREAK and the key wait" (3, 4, 11, 1); "EXROM stays stock"
   against the `SAVE SCREEN$` patch (8); "7K free per command bank" (16). Checked and right: S0 `$0500-$0A81` = 1,410
   B; 20 entry addresses (18+2); `$08A6`/`$08A9` 3 apart; 22 `RST $28`; 14 G1 entries; error RSTs at
   `$07C1/$083B/$0A60`; `LD SP,(LISTSP)` `$07B8`; `$3CDC` 36 B; 22 RST-area fill bytes; range checks at
   `$23D3/$23EA/$2428`; INPUT `$2254/$225B`; TSLIST `$150F`; `$0D31` = INIT (NEW and reset).
3. **Not planned enough:** door semantics (1); colour state (5); mode-to-mode switching state (7); 16-bit G1 (12);
   bank budget (13); printer/`COPY`/`LPRINT` in modes 3-6 (2040 is 256 dots; PRBUF is 32 columns and shares glyph
   code `$06B4-$070F`); `SAVE/LOAD SCREEN$` (8); cursor flash and the chip colours (FLASHA, item 5); `SCREEN$` with
   256 colours and RAM fonts (what counts as ink). Unresolved conflicts: items 2 and 6. **Missing from the parts
   list:** printer, tape/EXROM services in new modes, stock SCLD modes (`$FF` hi-res/dual screen) against SCLD 2
   modes, Timex banked channels (CRCBN>=2 `$1205`), NMI, reset/power-on ROM choice, joystick (on the AY port, next
   to the second AY).
4. **FPGA/Pi:** nothing is software-only except as noted. The doors must decide before the opcode read (a
   comparator in the M1 cycle, fine up to 28 MHz with 10 ns SRAM). Simpler in an FPGA: **tag bits in the ROM
   images** (BRAM is 9 bits wide) marking each door address, instead of about 35 comparators. RAM size (9).
   Second AY: give each AY register its own hardware register rather than "select chip, registers", so an IM 2
   music player and the main program cannot clobber a shared AY select (I).
5. **Better overall:** item 1's absolute doors with "every exit is a call-out". Where cheaper, put **aligned
   copies** of the small chunk-1 needs in the bank (BREAK `$2009-$201C`, DIGITQ `$30D9-$30DF`, TV_COL..HIFLSH,
   SEPRMT, font) instead of call-outs. Put G1's 16-bit work in chunk-0 helpers (12). Worth one measurement before
   committing (E): in modes 3-6 the chip already draws whole letters (command 10). If S0's four pixel writers
   (A_06B4, SCRLB, CLS_B, PLOTBC) and two address makers become chip commands, a byte count may show S0 fitting
   in chunk 0 with no bank at all. That would remove items 1-4, 10, 11 and 13.
6. **Owner decisions not listed:**
   - `*mode n` between modes: clear the screen? Reset the print position, colours and COORDS?
   - `COPY`/`LPRINT`/`SAVE SCREEN$` in modes 3-6.
   - Cartridges/EXROM/slot-1 paging in modes 1-6: allowed? Which ROM shows?
   - Which programs must keep working in modes 1-2: machine code calling S0 internals (e.g. `$09D6`, `$06B4`) is
     gone in the video ROM. IM 2 with I in `$20-$3F`: build the vector help?
   - May interrupt code print in modes 1-6?
   - The system RAM cap and the RAM chip size.
   - Accept that programs' own timing loops break above 1x.
   - What `PEEK` of ATTR_P shows for colours above 7.

## Not checked
No code was run. I did not trace FP2A/STK_A/INTPTQ internals, the editor (ED_*), INPUT/LIST beyond the cited lines,
the full IM 1 reach (taken from the survey), EXROM's RAM dispatcher at `$6200`, AROS cartridges, the stock `$FF`
modes, NMI, `ROM_BUGS.md` 33 (CLOSE), `CHANNELS_STUDY.md`, `PI_HARDWARE.md`, `COMMANDS.md`, `scld2.js`, `config.js`,
`memory.js`, `mapper.js` beyond `isVideo`. I did not check whether `$0055` has other callers. The token-recursion
path in item 1 is static reading only; run `LIST` of a long program in a video-ROM spike to confirm.
