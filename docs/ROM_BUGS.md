# ROM bugs: checked list (2026-11-30)

Nothing was fixed and no ROM was changed. The main session rechecked only three: 1 and 2 (seen), 4 (seen with a
program in memory). Checked on our stock `roms/ts2068-0.rom` and `-1.rom`, in the simulator
only, **not on a real 2068**. The ROM says it is Timex's first revision (`$0013` = `$FF`).

## Summary
**Should they be fixed? Some.** Start in Version 2 with those where stock can only hang, crash or give a broken
result, and the fix looks small. Leave alone anything programs or cartridges have had to work around in their layout.

| Status | Count |
|---|---|
| Reproduced here (nos. 1-20) | 20 |
| Confirmed by reading the code or bytes, not triggered (21-34) | 14 |
| Claimed by a source only (35-37) | 3 |
| Could not tell (38-40) | 3 |
| Known Spectrum bugs **not seen** on this ROM (list at the end) | 8 |

**Most important**
1. `ON ERR GO TO` a line that does not exist: the next error hangs the machine; BREAK does not help (no. 1).
2. Pressing ENTER again and again on some wrong tape commands resets or kills the machine (3). `LOAD 5` reset it
   after 21 presses; `SAVE "a" CODE` left it dead after 18.
3. `RESTORE 40000` hangs the machine (4).
4. Second display file: `VIDMOD` goes wrong (6), `NEW` wipes user graphics (5), no overflow check (21). These
   touch the planned video work.
5. Timex's bank routines are still unfixed (22-28). These touch new memory and Timex banks.

**Suggested for Version 2:** 1, 3, 4, 6, 21, 25, 26, 28. Also 5, once it has its own tests, and 33 when channels
are added.

**You need to decide:** `ROM_PLAN.md` says Version 2 commands without `*` "behave as before", and Version 3 keeps
BASIC results and reports. **Any fix breaks the letter of one or both.** A possible exception: "except where stock
hangs, resets or corrupts". Changed arithmetic (11, 12) would need a separate yes.

## Table
Sizes are **guesses**, not designs; no fix was written or tried. "In place" means the same bytes are changed and
nothing moves. "More room" means spare space or a bank is needed. H = HOME ROM, X = EXROM.
Suggest: **2** = Version 2 (so also 3), **3** = Version 3 only, **-** = leave alone, **?** = find out first.
Status: **R** reproduced, **C** confirmed in code, **S** source only, **?** could not tell.

| No. | Bug | Status | Fix (guess) | Suggest |
|---|---|---|---|---|
| 1 | `ON ERR GO TO` a missing line: next error hangs | R | H, 5-20 bytes, more room | 2 |
| 2 | `ON ERR`: some errors end `0 OK` and the handler does not run | R | H, 10-30 bytes | 3 |
| 3 | Repeated ENTER on a bad tape line: reset or dead | R | H or X, 10-30 bytes | 2 |
| 4 | `RESTORE` with a very large number hangs | R | H, 5-15 bytes | 2 |
| 5 | `NEW` with second display file open wipes user graphics | R | H/X, 10-30 bytes | 2 after tests |
| 6 | `VIDMOD` becomes 0 on a change to mode 128 | R | X, under 5 bytes | 2 |
| 7 | Opening second display file does not lower `RAMTOP` | R | X, 10-30 bytes | - |
| 8 | At `scroll?`, CAPS LOCK, GRAPHICS or both shifts bring up the edit line | R | H, 10-20 bytes | 3 |
| 9 | At `scroll?`, TRUE or INV VIDEO makes the next pause be skipped | R | H, 5-15 bytes | 3 |
| 10 | Graphics mode, keys V-Z type `RND`, `INKEY$`, `PI`, `FN`, `POINT` | R | H, under 10 bytes | 3 |
| 11 | -65536 goes wrong: `INT -65536` is -1; `-65535-1` is -1E-38 | R | H, 10-40 bytes | 3 |
| 12 | `VAL "1e-64"` says `Number too big` instead of 0 | R | H, under 20 bytes | 3 |
| 13 | `GO TO 32768` or `RUN 40000` gives `N Statement lost`; `LET a=1: GO TO 24832` gives a garbled report | R | H, 20-40 bytes | 3 |
| 14 | `LIST 40000` acts as `LIST 7232` | R | H, under 10 bytes | - |
| 15 | `READ` and `NEXT` search finds `DATA` / `NEXT` inside `REM` | R | H, 10-30 bytes | - |
| 16 | `LPRINT "p";: PRINT`, or `PRINT : COPY`, then `5 Out of screen` | R | H, under 10 bytes | 3 |
| 17 | `PLOT -10,-10` plots at 10,10; `ATTR` off screen is accepted | R | H, 20-50 bytes | - |
| 18 | `SOUND` takes bad values and registers up to 16, including joystick register 14 | R | H, 10-20 bytes | - |
| 19 | `SAVE DATA a$()` of a plain string is accepted; after loading, `a$` is broken | R | X or H, under 20 bytes | 3 |
| 20 | An empty `CODE` block saves but will not load | R (simulated tape) | X, under 10 bytes | - |
| 21 | Opening second display file: free-memory sum can overflow, then crash | C | X, 2-4 bytes, more room | 2 |
| 22 | Bank routine `GET_STATUS` returns wrong status | C | X, about 30 bytes, in place | 3 |
| 23 | `PUT_WORD` loses the data before writing it | C | X, 7 bytes, in place (needs 22, 24) | 3 |
| 24 | `BANK_ENABLE` / `RESTORE_STATUS`: an interrupt mid-switch can crash | C | X, 5 bytes, in place | 3 |
| 25 | `CALL_BANK` reads the wrong parameter count and overwrites memory | C | X, 1 byte, in place | 2 |
| 26 | `XFER_BYTES` wrong when source and destination bank are the same | C | X, 1 byte, in place | 2 |
| 27 | `GET_NUMBER` reports Dock for memory in the EXROM | C | X, 10-20 bytes | 3 |
| 28 | Function dispatcher table: three addresses one too low; video entry wrong | C | X, 5 bytes or fewer, in place | 2 |
| 29 | NMI test is backwards: a non-zero vector is never used, zero resets | C | H and X, 1 byte each | - |
| 30 | BASIC cartridge: `USR` tests the wrong bits to pick the bank | C | H, a few bytes | 3 |
| 31 | BASIC cartridge cannot run with the second display file open | C | H, many places | 3 |
| 32 | Machine-code cartridge must ask for 21 bytes more than it uses | C | H, small | - |
| 33 | `CLOSE #` letter table has no end marker (harmless on stock) | C | H, 2-10 bytes | 2 with channels. **Fixed by the close door (2026-12-01, `channels.inc`): every non-K/S/P close goes to bank 0; one not ours is just closed** |
| 34 | Bank save/restore puts back all of port `$FF`, undoing video changes | C | X, 5-20 bytes | - |
| 35 | BASIC cartridge: a `FOR` loop that runs zero times loses its place | S | H, unknown | 3 |
| 36 | Cartridge start-up traps: key mode, calculator memory, chunk 3, no AROS entry under LROS | S | unknown | - |
| 37 | Other EXROM claims: printer-buffer registers, two block-move routines | S | unknown | ? |
| 38 | Held DELETE sometimes types the word `DELETE` | ? | unknown | ? |
| 39 | Closing the second display file is "not reliable" | ? | unknown | ? |
| 40 | `STICK` reads 0 after any report | ? | H, a few bytes if real | ? |

## Notes

### Sources
**TM** = Timex Technical Manual, section 6, pages 90-98 (page numbers printed in the manual).
**SK** = [SkoolKit Spectrum ROM bugs](https://skoolkid.github.io/rom/reference/bugs.html).
**GW** = [Gosh Wonderful ROM notes](https://mdfs.net/Docs/Comp/Spectrum/ROMs/gw03info).
**EX** = [community 2068 EXROM revision](https://timexsinclair.com/computer_media/2068-eprom-revision/index.html)
(read through a web summary only). I found no other 2068 bug list; the search was short.

| Nos. | Source |
|---|---|
| 1, 2 | TM 6.6.2 |
| 3 | TM 6.6.1 |
| 4, 12, 13, 15, 19, 20 | SK (RESTORE, large zero, GO TO, REMarks, simple string, tape block) |
| 5, 6, 7, 21 | TM 6.4.3, 6.4.4, 6.4.2, 6.4.1 |
| 8, 9 | TM 6.6.4 (8); SK (8, 9) |
| 10, 14, 16, 17 | GW |
| 11, 18, 40 | TM 6.6.3, p.98 (11 also SK; 40 also our `STATUS.md`) |
| 22-27, 34 | TM 6.5.2-6.5.8 |
| 28 | TM 6.5.1 (in general terms), EX |
| 29 | SK/GW (Spectrum NMI), EX |
| 30-32, 35, 36 | TM 6.1-6.3 |
| 33 | SK; `ROM_PLAN.md` |
| 37, 39 | EX |
| 38 | TM 6.6.5 |

### What was seen, where it adds something
- **1:** hangs even when a later line exists (`GO TO 15` between lines 10 and 20). A valid target works.
- **2:** `PRINT VAL "1+"` ended `0 OK, 100:2` without running line 100. `VAL "zz"` was trapped normally.
- **3:** the internal bank stack is not unwound. `SAVE ""x`, `MERGE "" 5` and one `VERIFY` line survived 80 presses.
- **4:** with a program in memory, 32767 and 32768 returned; 40000, 60000 and 65535 hung. With no program, a typed
  `RESTORE 40000` ended `0 OK` (main session).
- **5:** with default `RAMTOP`, the user-graphics pointer stayed in the moved place and the byte there became 0.
- **6:** a first change from normal to 128 stored 128 correctly. Changing from mode 1 to 128 stored 0. In one run a
  further change to mode 2 then crashed.
- **16:** the control without the semicolon was fine.
- **22-26:** the bytes Timex's POKEs would change still hold the old values in the RAM copy. The faults themselves
  were not triggered. **The manual's `POKE 26474,951` is a misprint: it should be 95.**
- **28:** table at EXROM `$1FD8-$1FDD` and `$1FEE`; the routines are one byte higher, and video change is `$0E8E`.
- **29:** HOME `$006D`, EXROM `$110E`.
- **31:** HOME has about 30 calls to fixed addresses in the RAM bank code. That code moves when the file opens.
- **33:** `CLOSE #` 4, 5, 9, 12 and 15 did not hang. It matters only if a stream uses a new channel letter.
- **38:** 8 tries with a perfectly steady held key did not show it. Real key bounce is not modelled.
- **39:** one open and close worked.
- **40:** in the simulator, the ROM sets sound register 7 to `$FF` at each report (near HOME `$0ED0`); `STICK` then
  read 0 with the stick held, and `SOUND 7,63` restored it. **This depends on our copied sound-chip model.** Test
  on a real 2068.

### Who might depend on a bug or a workaround
- **General rule for 22-26:** Timex's workarounds are POKEs into the RAM copy. If a ROM fix produces **exactly the
  same bytes**, a program that still POKEs does no harm. A different fix could be damaged by those POKEs.
- **24:** Timex's patch always turns interrupts on at exit and no longer preserves AF. Code may depend on either,
  so it is not marked for Version 2. 22 and 23 wait with it. 22's published figure is only partly printed.
- **25, 26, 28:** known workarounds are `POKE 26128,9`, `POKE 26474,95`, and not using those dispatcher services.
- **6:** the workaround writes 128 into `VIDMOD` afterwards; that stays correct.
- **5, 7:** workarounds are to change to mode 0 before `NEW`, and `CLEAR 63255` before opening. Both stay valid if
  only 5 is fixed. Timex's own screen packages assume a layout around these, so 7 is left alone.
- **30, 32, 35:** cartridges were told to move code (30), ask for 21 extra bytes and use addresses from `$6855`
  (32), or avoid the `FOR` case (35). **Fixing 32 could move a cartridge's variables.** Test 30 with cartridges.
- **29:** programs may use the NMI variable as spare storage; fixing it would then jump to rubbish on an NMI.
- **11, 12, 13, 16:** results or reports change. 18, 17, 15, 14, 10: a program may use the loose behaviour.
- **18:** Timex's joystick advice is `SOUND 7,63`.
- **20:** tape routines are timing-sensitive and used by loaders.

### Fixing without changing stock bytes (hardware switching a bank in at `$0008`)
This is only an idea, and none of it was tried.
- **3: plausible.** The bank would tidy the bank stack when such an error arrives. It must not disturb a
  legitimate nested call.
- **1, 2: perhaps.** The bank could switch `ON ERR` off if its line is missing. First check how the hang and the
  swallowed errors pass through `$0008`.
- **13:** it could only change the wrong report. **12:** probably not, as the calculation cannot simply be resumed.
- **Others: no.** They do not end in an error at the right moment, or at all (4 never reaches a report).

### Collisions with planned work
- **New video modes:** 5, 6, 7, 21, 31, 34. The stock code treats a non-zero `VIDMOD` as "stack and bank code have
  moved to the top of memory". A new mode must not set it by accident.
- **New memory and Timex banks:** 22-28, 30, 34, and 37. Do not build on the stock bank routines before testing
  them; most expansion-bank paths have never run here.
- **New `*` commands:** from 3, an extension must not leave through an error while a stock `CALL_BANK` is still
  open, or the same stack fills. Test `ON ERR` with `*` commands too (1, 2).
- **Channels:** fix or intercept 33 before adding a channel letter. Channels that call across banks meet 25 and 31.
- **Room:** only changes marked "in place" are known to need none. `ROM_PLAN.md` says HOME space is scarce.

## Seen while writing the step 5 tests (main session, 2026-11-30; simulator and ROM bytes only)
Not added to the table or the counts. Some may share a cause with entries above. Nothing was fixed.
- **Relocation list is short (new).** A byte scan of the stock EXROM finds four calls inside the OS RAM code that
  the 61-entry list does not correct on a mode change: `$64A8`, `$650E`, `$6516` (to `$635C`, in `BANK_ENABLE`)
  and `$6743` (to `$651E`, in `XFER_BYTES`). With the second display file open, **`XFER_BYTES` reset the
  machine** (seen). The other three would run only with expansion banks, by the disassembly; not triggered.
- **28, seen:** the dispatcher's entries for `GOTO_BANK`, `CALL_BANK` and `XFER_BYTES` are one byte low. A RAM
  service through the dispatcher after a mode change reset the machine.
- **26:** by the disassembly, `XFER_BYTES` also gives the source bank the destination's chunk. Not triggered; its
  relation to 26 is not established.
- **27, seen:** `GET_NUMBER` answered bank 0 (Dock) for memory switched to the EXROM.
- **23:** one call to `PUT_WORD` left the machine unable to return to BASIC.
- **`XFER_BYTES` (new, cause not established):** a buffered copy of 1,200 bytes reset the machine; a downward one
  hung it.
- **21:** a mode change with too little room below `RAMTOP` returned with no report and changed nothing (the manual
  says Error 4). The overflow in 21 was not triggered.
- **Cartridge header with language type 3 (new, cause not established):** no "ready" state, garbled screen; the
  manual says report S.
- **From the disassembly only, untested:** a cartridge that asks to reserve 0 bytes would make a block copy run
  for 64K.

## Spectrum bugs not seen on this ROM
Tried by typing the example; "not seen" covers only that example.
1. `CHR$ 8` fails to go up a line, or goes off the top.
2. `CHR$ 9` does not move right.
3. `"2"+STR$ .5` loses the `2`.
4. `SCREEN$` leaves an extra string behind.
5. `PRINT FN a()` is rejected.
6. `CLOSE #` on an unused stream hangs.
7. Division loses its last bit (`PRINT 1/2-.5` gave 0; the code was not compared bit by bit).
8. The program cursor appears in the line brought down by EDIT (two ways tried).

## Not checked
- Nothing on real hardware. Tape, sound, joystick, video and bank switching are the simulator's models.
- For the table, no cartridge or expansion bank was run (30-32, 35, 36), and 21-34 were not triggered. Later notes:
  "Seen while writing the step 5 tests". Expansion banks have still not run.
- Typed lines were fed to the ROM's own editor as key codes; key bugs used the simulated key matrix.
- Spectrum bugs not tried: the `scroll?` bug ending in `K Invalid colour`, colour items sent to the printer, the
  printer position variable, `INKEY$ #0`, the comma control in the editor, cursor movement over colour codes,
  `SAVE ... LINE` with a large number, `SCREEN$` with negative positions.
- The public lists are not complete for the 2068, and its own new commands (`ON ERR`, `STICK`, `SOUND`, `FREE`,
  `RESET`, `DELETE`) were not searched for further bugs.
