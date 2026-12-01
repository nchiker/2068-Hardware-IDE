# Review and build plan for SCLD 2 step B (2026-11-30, an Opus agent, at the owner's request)

Read-only. Nothing was run in the simulator. **The main session has not rechecked these findings;** check one before
relying on it. "V" = the reviewer says verified, "I" = inferred. The owner's decisions: `SCLD2_PLAN.md`, section 10.

**How ROM was checked:** `out/rom-disasm/movable/home.rom` equals `roms/ts2068-0.rom`. The listing
`out/rom-disasm/movable/stock/stock-home.lst` comes from a binary that differs in 2 bytes, `$14D1` and `$14D5` (ROM
`18 06` / `18 02`, listing `18 09` / `18 05`). **Build the second HOME from the movable source, never the listing.**
`stock-ex.bin` equals `ts2068-1.rom`.

## Findings, most severe first
- **F1 (V) Two gate addresses must not change.** `*` commands leave through whatever HOME is in slot 1: the RET at
  `$3045` (`rom-ext/commands/gate.inc`, `leave`) to the first `POP AF : RET`, which the build finds at `$0A00`
  (`F1 C9`, `commands-build.mjs:38-40`), the tail of screen code at `$09E7-$0A01`. Fix: freeze `$0A00-$0A01` and
  `$3045`; run the RELIED_ON check against both HOME images; pin that address on purpose.
- **F2 (V lab, I programs) Mode alone must not select the ROM.** `testPicture` (`core/scld2.js`) and any program
  writing `$41` would get it. Fix: its own bit.
- **F3 (I) Moving window 0 or the stock view alone splits old programs** (`PRINT` one place, `POKE` another).
- **F4 (V) The print position cannot have two owners.** Stock's S_POSN, DFCC/DFCCL, ECHO_E, DF_SZ, SCR_CT are used
  by the editor (`$0C8E-$0CEE`), INPUT (`$224A-$2265`, `$2317`) and LIST (`$14F3`). `scroll?` (`$07C3-$080A`) comes
  before the scroll; lower-screen growth (`$0857-$0868`) scrolls all 24 lines; SCRL1 (`$0939`) repairs the bottom
  row's attributes (`$0823`). Command 3's own wrap, scroll and "window full" would lose letters. Fix: the ROM keeps
  every stock variable; a letter command without the chip cursor; stock scrolling uses a whole-screen region.
- **F5 (V) The cursor would not flash** by way 1: FLASHA (`$160D-$162C`) sets bit 7 of ATTRT and calls SENDTV.
- **F6 (I) Writes ignored while busy lose data silently,** and a simulator with free drawing never shows it.
- **F7 (V port, I rest) ROM and programs share chip registers,** the select port `$27` too
  (`core/hwregs.js:47`). The ROM must put back what it changes.
- **F8 (V) Published entry points the second HOME must keep.** EXROM's function table lists SENDTV `$0500`, SET_AT
  `$05B2`, ATTBYT `$0710`, CLLHS `$08A9`, CLS `$08EA`, SCRL `$0939`, SCRMBL `$2603`. EXROM calls PUTMES `$073F`,
  WRCH `$0010`, CLLHS `$08A9` directly. LPRINT shares `$06B4-$070F` (`BIT PR` at `$06BC`, `$06E0`). Routines that
  return addresses (SCRMBL, `$09D6`, `$09C3`) keep stock results. SENDTV is written back into the channel record at
  `$059E`, `$08D7`, `$0907`. Fix: a checked list in the build: address, contract, why.
- **F9 (V) Step B's old finish line needed step C** (colour words).
- **F10 (V) The `$0D31` reset lives in the command hardware** (`core/command-hw.js:62`, fitted only with the command
  ROM), and `bus.watchFetches` takes one watcher (`core/bus.js:44`). Fix: the chip's own reset clears the ROM bit;
  share the watcher or allow several.
- **F11 (V free space, I budget) No room:** one run of 36 `$FF` bytes at `$3CDC`, about 12 more in fill bytes. Letter,
  clear and scroll added to stock code: perhaps 120-200 bytes. Write-back instead would free about 135 bytes
  (`$093B-$09C2`). Measure first. Fallback: a screen bank in slot 1, entered from chunk-0 screen code only, after the
  8 letter bytes are read, left before any `RST 8` (`scroll?` can raise "D BREAK" at `$083B`).
- **F12 (V interrupt, I rest) Switching ROMs is safe only if everything outside the changed screen routines is byte
  identical:** return addresses are on the stack when `*mode` and `NEW` switch (statement loop `$1AB9`; a `USR`
  caller). The interrupt at `$0038` does not print. Doors must stay identical: `$0008`, `$1A73/$1A76`, the font at
  `$3D00`, `$0D31`. `command-hw.js` already re-copies chunk 0 when the image changes. Fix: the build proves it with a
  byte-difference report; never switch from interrupt code.

## Build plan
**Spikes first (`spike/`, throwaway):**
- **S1 room:** assemble a second HOME from the movable source with the least hooks (letter, clear, scroll, hold).
  Bytes used against free; byte-difference map against stock.
- **S2 paging:** a second HOME that is stock with one marked message byte changed, mapped by a bit; switch it with
  `*mode`; run part of the comparison suite. Tests F1, F10, F12, the doors, the gate, EXROM calls.
- **S3 cost:** T-states and host time a character, mode 0 against hooked mode 2.

**Steps, each tested on its own:**
1. Core selector: `core/memory.js` takes a second HOME image; the chip's bit picks it where stock HOME shows;
   cleared at `$0D31` (`core/command-hw.js`, `core/bus.js`). `tests/scld2-rom.mjs`: mapping, `$F4` and cartridges
   win, mapper slots win, doors work, `NEW` returns to stock.
2. Chip registers (`core/scld2.js`): `$4A`, `$50-$57`, `$53-$55` as far as needed, commands 0-3 and 10, hold, waits,
   `FLASH` in the display. `tests/scld2-tell.mjs`: port writes, picture against the test's own drawing, OVER,
   INVERSE, clipping, waits.
3. Second HOME source and build: `rom-home2/`, writes `roms/ts2068-0-scld2.rom`; checks the F1/F8 list and the
   "unchanged outside" map. `rom-ext/commands-build.mjs` checks both HOME images.
4. `*mode` sets the bit (`rom-ext/commands/bank-f1.asm`); extend `tests/scld2-watch.mjs`.
5. `PRINT` only (`$06B4-$070F`). Typed keys: picture right, stock memory equal to a stock run.
6. Then one at a time: CLS and CLLHS, scroll and `scroll?`, cursor and editor, `LIST`, `INPUT`, reports, `NEW`.
7. Regression gate: `tests/scld2-fit.mjs` turns on mode 2 and the second HOME after boot; run `rom-compare` and
   `programs` with it (target 1,140 same; differences listed in `allow.mjs`). Add the new tests to
   `tests/run.mjs`; then `tests/bench.mjs`.
8. Lab log, demo tape, speed case, FPGA note (a 16K ROM, a select bit, the letter engine), docs.

**What the owner types:** `*mode 2`, then `PRINT AT 5,5; INK 2;"O"; AT 5,5; OVER 1; INK 4;"/"`. In mode 2 the O
stays red and the `/` is green; after `*mode 0` the same line shows both green. Then `LIST`, edit a line, and fill
the screen until `scroll?`: as stock. The lab log shows letter commands.

## Not checked by the reviewer
Nothing run. The editor (IN_K, ED_), INPUT, LIST, K_SCAN and second display file code only located. Graphics
addresses in `ROM_PLAN_FEATURES.md` section 3. Parts of `HARDWARE_CONTROL.md`, `PI_HARDWARE.md`, `ROM_MOVABLE.md`,
`tools/rom`. Byte and speed figures are estimates. Screen addresses it did check match the features study.

## Improvements it suggested
Waits on the ports; a second register set for the ROM; one complete letter command; `FLASH` by the display; window 0
with the stock view (all five agreed). The chip matching `SCREEN$` itself against its own font copy: step C.
