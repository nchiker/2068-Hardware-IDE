# Opus review of channels (4a) and QL-style windows (B2), 2026-11-30 (read-only, owner's standing rule)

Kept as written by the reviewer; not re-checked by the main session except where STATUS.md says. Decisions for the owner: top of STATUS.md.

# Review: channels (4a) and QL-style windows (B2), before building (Opus, read-only, 2026-11-30)

V = I checked it in the source (home.inc `;@home:` addresses, ex.inc, repo files). I = my inference, not checked.
Nothing was run.

**Verdict:** both plans hold up in outline and can be built in an FPGA. As written, though, four things would fail on
the first test: the door addresses, the font, the register rule, and how a driver tells which window a character is
for. B2 in modes 1 and 2 also has a basic overlap problem the owner needs to decide on.

## Findings, most severe first

1. **B2: in modes 1 and 2, windows lie on top of the whole stock view, and stock output wipes or moves them.** (V/I)
   Modes 1 and 2 are 256x192 (`MODES`, scld2.js). `windowBox()` makes window 0 the whole picture. Several stock paths
   draw into window areas:
   - `RUN` and `CLEAR` call `K_CLS` (`$1F4D`).
   - Every report and the editor clear the lower lines.
   - `INPUT` clears the lower lines (`CLLHS`, `$223D`) even for `INPUT #n`.
   - The main screen's scroll is a chip copy of the whole stock view (tell.asm), so it carries window pixels up with it.
   - Watch redraws marked cells from stock memory.

   (I) Windows will be overwritten or dragged unless a program never prints to the main screen, and even the final
   "OK" report clears the bottom two rows. The plan's "the stock view's place" leaves this open. Options:
   - (a) Accept it and say so.
   - (b) **Recommended:** clip all stock-view drawing (watch, command 10, the scroll copy) away from the rectangles of
     open windows 2-7. In an FPGA that is 6 rectangle comparisons per cell, which is cheap.
   - (c) Move B2 after D, where the picture is bigger than the stock view.

2. **The `$3D01`/`$3D02` doors land inside bank 0's door-2 instruction.** (V) bank-f0.asm has `jp tobank` (3 bytes)
   at `$3D00-$3D02`. The two entry points are also only 1 byte apart, with no room for a jump each.
   - Fix: use addresses at least 3 apart that stock never fetches, for example `$3D03` (out) and `$3D06` (in), which
     are still zero bytes of the space shape. Each gets a `JP`.
   - Add them to `RELIED_ON` (commands-build.mjs) so the video ROM is checked too.

3. **The driver cannot read the stock font while bank 0 is in.** (V) `CHARS`+256 = `$3D00-$3FFF` is in slot 1. In
   bank 0 that area holds `jp tobank` and then `$FF` filler (`ds $4000-$,$FF`), so every stock letter would draw as a
   solid block.
   - Fix: put a copy of the font at the same addresses in the driver's bank, as the screen bank already does. Treat
     space (code 32) specially, because the door bytes sit in its shape.
   - User fonts and UDGs in RAM are fine.

4. **The plan's register rule is wrong.** (V) Plan 2.9 says drivers "must keep" the alternate registers. What the code
   at `$11ED-$1204` and `$11E1` actually does:
   - **On entry:** A = the character; visible HL = the entry address; DE = `CURCHL`+1 for output, `CURCHL`+3 for
     input; BC is junk.
   - **Already lost:** A'F' (the `EX AF,AF'` at `$11F2` loads CRCBN into A').
   - **Saved by the ROM:** H'L'.
   - **Stock clobbers too:** `SENDTV` overwrites the visible BC and DE itself.

   The real rule:
   - **Free to use:** AF, BC, DE, HL, AF'.
   - **Must keep:** the *hidden* set (the caller's main BC/DE/HL; for example, the PRINT string loop at `$21DB` keeps
     its count in BC and its pointer in DE there), IX, IY, and the stack.
   - **No unbalanced `EXX`.**
   - **Never `RST $10` with bank 0 in.** The door needs slot 1 to be HOME, so it would not open, and the bank's own
     bytes would run.

   Input contract (`RDCH` `$11CF`): carry set means A holds a character; NC with Z means no character yet (the ROM
   loops); NC with NZ means "End of file". Leave through `leave`, which keeps the flags.

5. **The driver cannot tell which window a character is for.** (V) The plan (FOUNDATIONS) keys a table by stream
   number. `STRMN` is written only by `#n` syntax (`$221E`) and by `OPEN`/`CLOSE` (`$1412`). Machine code that
   selects a stream through `SELECT` (`$1230`) and then uses `RST $10`, and the ROM's own internal `SELECT` calls, leave
   it stale, so text would go to the wrong window.
   - Use `CURCHL` instead: a 6-byte record (output, input, letter, window number), or search STRMS for
     `CURCHL-CHANS+1`. Nothing in the ROM walks CHANS, so 6 bytes is safe.
   - Insert records **before the `$80`** at the end of CHANS: `DATADD` = `PROG`-1 is that byte (`$1F67`).
   - Use stock's insert routine. `*window` must re-read `CHADD` afterwards.
   - Never store a record's address: CHANS moves when AROS inserts DATA lines below it (`INSERT` at `$1DF3`). Offsets
     are safe.

6. **Does stock PRINT #n pass colour codes through unchanged? Yes. The ROM checks no ranges.** (V)
   - `INK`/`PAPER`/`FLASH`/`BRIGHT`/`INVERSE`/`OVER` send `$10-$15` plus one byte 0-255 (`COLITM` `$23A6`; only
     negative or over 255 gives report B).
   - `AT` sends `$16`, row, column. The sign is dropped silently (`GET_XY` `$2660`), so `AT -1,0` acts as `AT 1,0`.
   - `TAB` sends `$17`, low byte, high byte (`FIX_U`, 0-65535).
   - `,` sends 6. `'` and the end of a PRINT send 13.
   - All range checks are in the S channel's second stage (`TV_COL` `$23BB`, `SET_AT` `$05B2`). Stock S keeps the
     pending code by rewriting its record's output address (`$0597`).

   The only things the ROM does itself:
   - `PRINT #n` first selects stream 2 and runs `DO_ATTS`, which affect the main screen's temporary colours only.
   - `INPUT #n` first selects K and clears the lower lines.

   Also raw at the channel:
   - Tokens `$A5-$FF`. Stock expands them inside `SENDTV` through `PR_TV2` and `RST $10`, which re-enters the
     channel. `LIST #n` sends tokens raw as well.
   - `$7C` and `$7E`: always printed as tokens.
   - `$7B-$7F` and `$0C`: printed as tokens only under some flags (`$063B`).
   - Block graphics `$80-$8F` and UDGs `$90-$A4`.

7. **What the window driver must do for each code** (mirror `CONTRO` `$0528`):

   | Code | Action |
   |---|---|
   | 6 | Print spaces to the next multiple of 16 columns (stock prints spaces, it does not just move) |
   | 8 | Left; at column 0, go up a row |
   | 9 | Right without erasing (stock prints a space with `OVER 1`) |
   | 13 | New line, scrolling silently |
   | 16, 17 | Next byte 0-9, otherwise report K `$13`. 8 and 9 (transparent, contrast) need per-cell records the window does not use: **refuse them, or decide** |
   | 18, 19 | Next byte 0, 1 or 8, otherwise K. `BRIGHT` means colours 8-15 in 16-colour mode, and the record flag |
   | 20, 21 | Next byte 0 or 1, otherwise K. Sets window record flag bit 0 or 1 |
   | 22 | Next two bytes are row and column; check them against the window (B or 5, as stock) |
   | 23 | Next two bytes; column = low byte mod width; print spaces (stock `$05D9` ignores the high byte) |
   | 0-5, 7, 10-12, 14, 15, 24-31 | Print "?" |
   | `$80-$8F` | Build the block-graphic shape |
   | `$90-$A4` | Shape from `UDG` |
   | `$A5-$FF`, `$7C`, `$7E` | Expand the token from `TOKENS`, using stock's leading-space rule (FLAGS bit 0), inside the driver rather than by re-entering through `RST $10` |

   - Keep the pending code **per window**. It must persist between statements (stock does this), and must be cleared
     on CLOSE, NEW, and before reporting an error.

8. **The CLOSE door has no "unknown-letter path" to watch.** (V) `CLCHAN` (`$13BE`) runs the unterminated search
   (bug 33) for every letter. `$13CD` is reached only from `CLOSE` (`$13A5`), and only for non-SYSCON streams.
   - Make the door **unconditional at `$13CD`**. Bank 0 checks C: for K, S or P, go to stock `CLOSTR` (`$140D`);
     otherwise run the driver's close, then `CLOSTR`.
   - Stock `RSTSTR` then zeroes streams 4-15, or restores the default for streams 0-3.
   - Do not make the hardware door depend on register C. An FPGA watching an outside Z80 cannot see registers.
   - The driver's close must reclaim the record and lower every STRMS entry above it, as Interface 1 does.
   - This also fixes bug 33 for any machine-code channel.

9. **The OPEN door has two ways in, with different stacks.** (V)
   - A name longer than one character falls through `$146C` to `$146E`. Stack: stream pointer, then return.
   - An unknown single letter goes `$1486` → `$146E` with its length still pushed. Stack: length, stream pointer,
     then return.
   - An empty string reaches `$146E` with BC = `$FFFF`.
   - So watch `$1486` as well, or make the bank work out which way it came.
   - `OPEN` on a stream already holding a non-K/S/P channel reports "Invalid stream" earlier (`$145C`→`$1419`) and
     never reaches the door.

   **Windows do not need OPEN at all:** `*window` opens them. Build this door with storage (4b).

10. **Chip work for B2 that is not built or specified.** (V)
    - Built commands are 0, 5 and 10 only. `windowBox()` always gives the stock view. Records `$54`/`$55` are not
      built.
    - B2 needs commands 1-4 and per-window boxes.
    - Command 4's colour is not specified. `*cls` parts and `*pan` need a fill in **paper** that also sets cell
      records.
    - Scrolling down and panning need a copy plus a box.
    - (I) Command 3 scrolls as soon as the cursor passes the bottom right corner, so a full window always shows an
      empty last row. A pending new line, as the QL has, is needed in the chip and in the driver's code 13.
    - **Register set:** the driver must use the ROM's set (`$4A`=1) and put back both `$4A` and `$53`. tell.asm never
      writes `$53` (V), so a `$53` left on a window sends main-screen letters into that window.

11. **What closes windows and what does not.** (V)
    - `NEW` rebuilds CHANS and STRMS (`$0D9F-$0DCF`) and the start-up door resets the chip. Correct.
    - `CLEAR` and `RUN` do not touch streams, but they clear the screen: windows stay open over wiped pixels in modes
      1 and 2.
    - Reports reset only stream 0 (`$0EF3`).
    - `RESET #n` returns without doing anything for our records (`$24B9`).
    - (I) `LOAD` and `MERGE` keep windows open.
    - `*mode`: writing `$41` resets the chip's window records, so `*mode` must also close the streams (reclaim the
      records). Otherwise `PRINT #4` draws into a whole-screen default window.

12. **Slot 1 not HOME.** (I) A `$F4` or dock chunk 1, a cartridge, or a memory slot over slot 1 means the door does
    not open, so `PRINT #n` runs whatever is at `$3D03` and crashes. Stock has the same exposure only for chunk 0.
    Document it as a limit, or decide otherwise.

13. **Errors in a driver.** (V) A driver must leave before reporting (`GOSTOCK`). A plain `RST 8` with bank 0 in
    leaves the bank in and `$27` not put back: the error door `$0055` hides only the screen bank (video-rom.js).
    - Cheap insurance: have the error door also turn the command bank off and put back `$27`.
    - Every error the ROM itself raises happens before a sequence is sent (`COLITM` and `GET_XY` read values first),
      so control sequences are never split.

14. **System RAM for window state.** (V) Reaching system RAM means borrowing a slot for every character, and
    window.inc's rules (no stock calls, no errors while it is open) clash with drivers that call stock. Keep window
    state in the chip's window records (cursor, colours, flags) plus 1-3 bytes of pending code in the command
    hardware's 256-byte scratch. Use system RAM only for storage buffers.

15. **Speed is unknown.** (I) Each letter costs `SENDCH`, the door, a lookup by letter, a far call if the driver is
    not in bank 0, about 12 OUTs, and `leave`. Not measured. Put the window driver in bank 0 if it fits (check the
    3,840 bytes) and include it in the speed test.

16. **Naming clash.** rom-ext's "window" (`OPENWINDOW`, window.inc) means a borrowed memory slot. Rename one of the
    two before B2.

## EXROM, interrupts, the K channel (no problem found)
- (V) `SEL_HL` sets `CRCBN` to 0, so `$11F2` never takes the banked path for our records. Our STRMS offsets stay below
  `$8000`, away from the SYSCON path.
- (V) The K channel's flag changes happen only on `SELECT` of K, S or P (`KLOOK`). An unknown letter changes nothing
  (`RET NC`, `$125F`), so earlier flags remain. Harmless if the driver never relies on `LHS`/`PR`.
- (V) The IM 1 code prints nothing. Interrupt code must not print or use the chip; that limit already stands.
- (V) The cartridge start-up assumes CHANS is 21 bytes at `$6840` (ex `$096C`), but it only runs right after NEW. Fine.

## FPGA and Pi 400
Nothing here works only in software, provided every door depends on the address alone (findings 8 and 9). Clipping
the stock view to window rectangles (finding 1) and a pending new line in the chip are small logic. Not designed, not
tried on a Pi 400.

## A simpler design
- **Channels, built small:**
  - Two doors (out and in) at `$3D03`/`$3D06` plus the CLOSE door at `$13CD`.
  - A table in bank 0 keyed by letter.
  - 6-byte records.
  - Leave the OPEN door for storage.
- **Windows:**
  - State lives in the chip's records and the scratch bytes.
  - The driver is in bank 0, with a font copy.
  - The stock view is clipped to leave open windows alone. Otherwise B2 adds little in modes 1 and 2.

## Decisions for the owner
1. The overlap in modes 1 and 2: (a) accept it, (b) clip the stock view (recommended), or (c) move B2 after D.
2. Leave the OPEN door until storage? (Recommended: yes.)
3. `INK`/`PAPER` 8 and 9, and `FLASH 8`, in windows: refuse with report K, or build them?
4. A new line at the bottom of a full window: scroll at once (stock) or wait for the next letter (QL)?
5. `*window #n` on a stream that is already a window: redefine it, or report an error? On a stream opened on K, S or
   P: allowed?
6. `INPUT #n` and `INKEY$ #n` from a window until it is built: report J (as stock S and P do; recommended)?
7. Should `RUN`, `CLEAR`, `LOAD` close windows? (Today only `NEW` and `*mode` would.)
8. A channel used while slot 1 is not HOME: accept the crash as a stated limit?
9. Should the error door also put back the command bank and `$27`?
