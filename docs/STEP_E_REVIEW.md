# Opus review of the step E (storage) draft plan, before building (2026-12-04, read-only)

**Review header:** this review was applied to `STEP_E_PLAN.md` on 2026-12-04.

V = checked in source or docs (file:line). I = inferred. Nothing was run and no file was changed. I read HEAD with `git show` where the working copy is mid-tidy-up. Disassembly paths are `out/rom-disasm/movable/{home,ex}.inc`.

**Verdict:** the plan can be built after fixes:
- Most of its V marks check out.
- Two design pieces are wrong or missing: the `$146E` door mechanism, and the Pi folder's safety and permissions.
- One big problem is deferred against the owner's rule: the EXROM tape door.
- It quietly reverses an owner decision (DMA).

---

## 1. HIGH: the EXROM door is a deferred big problem, and it decides E3's size (V/I)
- **What the plan says:** stock `LOAD` calls `R_TAPE` directly inside the EXROM, and `SAVE` calls `W_TAPE` directly. Both are V: `ex.inc:1056, 1229, 1482` for `R_TAPE`/`R_TAPE1`, `ex.inc:1807` for `W_TAPE`, with labels at `ex.inc:139, 284`. The bank names them at `bank-f1.asm:173-174` (`$00FC`, `$0068`). The plan then leaves the door out (decision 8) and writes new Z80 code for program, `LINE`, `CODE`, `SCREEN$` and `DATA` instead. That is about 1,700 bytes (I) and carries open questions 5 and 6: loading while a program runs, and multi-block `.TAP` files.
- **Why it matters:** a door at `W_TAPE`/`R_TAPE` (EXROM in chunk 0) that sends `f:` names to the storage part would give stock `SAVE`/`LOAD`/`VERIFY`/`MERGE` in every form at once.
  - Stock names hold 10 characters, so `"f:"` plus 8 fits 8.3.
  - F1's `*save ... screen` already goes through `W_TAPE`/`R_TAPE`, so the `tapecall` switch would not be needed either.
  - It also enables "a file as the tape" (`*tape "f:game"`), so a game's own `LOAD "" CODE` works. Precedent from memory (I): esxDOS `.TAP` support.
- **Cost:**
  - In an FPGA it is one more fetch comparator, gated on the `$F4`/`$FF` state the FPGA already holds (I).
  - In the simulator it needs a door condition `homeIn` does not have today (`doors.js:8-9, 32-39`, V).
  - The overlay has to patch the EXROM image, not HOME (`command-hw.js:104-114` patches `map.read[0]` as HOME, V).
  - The bank must page HOME back into chunk 0 before it uses the gate.
- **Fix:** make this a **required E0 study** with a go/no-go at G0. Measure it in bytes and risk, and settle questions 5 and 6 one way or the other. Do not leave it as "say if you want E0 to study it".

## 2. HIGH: the `$146E` door is described wrongly and is incomplete (V)
- **Wrong length rule:** `OPCHAN` does `DEC BC / LD A,B / OR C / JR Z` (`home.inc:3699-3703`). So **lengths 0 and 2 or more** fall through to `$146E`, not "3 or more". `"f:"` (length 2) and `""` (BC = `$FFFF`) reach the door.
- **Two ways in, same address:** a single unknown letter reaches the same `$146E` through `$1486` (`home.inc:3727`) with an extra word on the stack. The plan says single letters are "not taken" but gives no way to tell the paths apart. Reading `"f"` plus whatever byte follows it could misfire.
  - Fix, either way: the hardware notes a fetch at `$146C` and acts at `$146E` only if `$146E` is the next fetch, as `$1A73`/`$1A76` already work (`command-hw.js:69-70`).
  - Or bank 0 checks the top stack word: a length of 1 versus a STRMS pointer (≥ `$5C10`).
- **It needs an overlay:** `$146E` is in chunk 0, so the door needs a 3-byte `JP $20xx` shown over `$146E-$1470`, as the close door does (`command-hw.js:17-20, 62, 104-114`). The door belongs in `command-hw.js`, not "the `doors.js` table" (there is no table; parts call `doors.add`).
  - `RELIED_ON` gets `$146E: CF 12 CF 0E`.
  - Bank F0 gets a new fixed entry after `COPY16` (`bank-f0.asm` header) and a far call to F3.
  - The command hardware's FPGA note gains one more patch address.
  - Section 5 counts none of the F0 bytes.
- **Exit is not stated:** stock continues at `$1461` with HL = the stream pointer and DE = the offset (`home.inc:3687-3690`). So the door must pop the stream pointer and return with DE. It must not take `CHANOPEN`'s statement path.
- **Fix:** rewrite this paragraph with these facts. E5 tests: `"f:"`, `""`, `"f"`, `"x"` and `"xy"` all give stock's J or F; `"f:x"` opens.

## 3. HIGH: the Pi folder on `/boot/firmware` can stop the Pi booting, and the bridge may not be able to write it (V/I)
- **Power cut:** the boot FAT holds the lab, `cmdline.txt` and the kernel (`STATUS.md:142-149`, V). A power cut mid-write can damage that FAT. Writing a temporary file, `fsync`, then `rename` protects file contents, not FAT tables. That breaks the promise "pulling the plug is safe" (`PI_QUICKSTART_PLAN.md:26`, V). The plan files this as open question 3; it is a design problem.
- **Permissions:** the bridge runs as the kiosk user (`pi/labwc/autostart:4`, V). Installing into `/boot/firmware` needs `sudo` (`STATUS.md:148`, V). Pi OS mounts the vfat boot partition root-owned with umask 022 (I). So the bridge probably cannot write `2068-files` at all.
- **Fix:** the card script makes a **separate small FAT partition** for files, mounted with the kiosk user's uid and `flush`, so a damaged file FAT cannot stop the machine booting. Or use a USB drive. This is the owner's choice: put it in decision 10 now. Keep "not tried on a Pi 400".

## 4. MEDIUM: "DMA dropped" reverses an owner decision and is labelled "settled" (V)
- The owner decided on 2026-11-30 that DMA is "designed before storage" and shared by storage, sound, network and picture loading (`MACHINE_PLAN.md:448`, `STATUS.md:395`).
- Section 1.4 calls dropping it "settled", and E7 marks 4b0 "dropped".
- The support cited is weak: `FEASIBILITY_REVIEW.md` finding 3 is about memory bandwidth at 4x/8x, not DMA.
- **Fix:** keep DMA only as decision 1. Recommend "**deferred, not dropped**: storage does not need it, and the `$C7` stream register is a fixed port a later DMA can use as source or target". E7 should not touch 4b0 without the owner's yes.

## 5. MEDIUM: the name rule is not FAT 8.3 (V/I)
- "1-12 characters, `A-Z 0-9 _ - .`" allows `ABCDEFGHIJKL` and several dots; 8.3 is 8 + dot + 3.
- `*save` adds `.TAP` to a 10-character stock-style name, giving 14 characters.
- Files a PC copies into the Pi folder or SD root (long names, lower case, Mac `._x` files) have no stated handling.
- **Fix:**
  - The rule is exactly 8.3, the same in all three forms.
  - DIR skips host files that do not fit.
  - The Files panel import converts names (and says so) or refuses them.
  - The header name inside an `f:` file is the name **without** the prefix, so stock `LOAD "x"` from the `.TAP` works (the E3 proof test).

## 6. MEDIUM: the channel driver protocol has no error path (V)
- Drivers must not report while their bank is in (`channels.inc:9-13`), and OPOUT returns nothing: `chanout` restores A, clears carry and leaves.
- So "`PRINT #` to an input file = J", "disk full during the automatic flush" and "write failed" cannot be reported as planned.
- OPOUT into a full buffer must also wait on BUSY, checking BREAK.
- **Fix:** extend `chanout`/`chanuse` in F0 so a driver can return "error, code n". Bank 0 then leaves and does `RST 8`. Count those F0 bytes, and test the error during `PRINT #` and `INPUT #`.

## 7. MEDIUM: the persistence and bridge write pattern scale badly (V/I)
- **Browser:** one IndexedDB key `disk` means the whole disk, up to the 64 MB cap, is rewritten at every CLOSE. The existing store accepts any key (`app/store.js:4, 14-25`, V), so use one key per file (`file:NAME`).
- **Pi:** the bridge "writes at CLOSE or FLUSH", but a full 256-byte buffer flushes by itself. A mode-6 picture would PUT the growing whole file about 768 times, each `fsync`ed on the card.
- **Fix:**
  - A host flush goes into the host's memory copy; it is written to disk at CLOSE and at an explicit FLUSH command.
  - Say what "kept as far as it was flushed" means per form.
  - `pagehide` writes to IndexedDB may not finish: say so.

## 8. MEDIUM: RAM disk design gaps (V/I)
- **Two windows at once:** saving a picture to `d:` needs the video window and a disk page open together. `OPENBANK` always picks `$A0`/`$80`/`$C0` by the stack (`window.inc:19-27`), so a second one picks the same slot. It needs a chooser for "a slot other than D".
- **No reservation:** `*ramdisk n` reserves nothing. `$18` still reports every bank, so `*put n` or a program silently overwrites the disk. Either add a "reserved banks" register (hardware, FPGA-trivial) or state the limit. This is the owner's choice.
- **Wording:** "system RAM `$FF00`" means bank `$FF00`, not address `$FF00` (`bank-f1.asm:179`, `mapper.js:13`). Offsets about 3,200 and up are free; C3 uses up to 32 + 3,073 = 3,105 (V).

## 9. MEDIUM: the bank-number facts are half right; settle the space above the gate in E0 (V)
- **Only `commands-more` needs fixing, in three places:**
  - the probe order at `commands-more.mjs:184`;
  - `FARCALL 3` in `commands-probe-f2.asm:37`;
  - "fourteen banks" / `romBanks === 14` at `commands-more.mjs:200-203`, which becomes 15.
- **`channels.mjs:11` assumes no number:** `channels-probe.asm:30` uses `BANK`, which the build passes in (`commands-build.mjs:87`).
- **Font copies:** banks that print through stock carry a font copy at `$3D00-$3FFF`. In HEAD's `commands.bin`, banks 0 and 2 have one and bank 1 is `$FF` there. So F3, which prints for `*cat`, loses that space if code goes above the gate.
- **Fix:** E0 runs a probe for the above-gate question: code at `$3046` and up, a stock call from there, an IM 2 vector, and PRINT. Decide F3/F4 from that, not from estimates.

## 10. MEDIUM: the FPGA note offers one option where two exist (I)
- It cites MiST as precedent, but MiST's helper is an ARM **outside** the FPGA. The plan places a soft core inside.
- MACHINE_PLAN 4.9 already plans "an outside Wi-Fi module" for the FPGA form. One outside ESP32-class part could serve SD/FAT **and** network, with ready FAT firmware: FatFs-class, permissive licence, from memory, not checked.
- **One buffer per handle gives no overlap:** the Z80 drains 256 bytes in about 1.5 ms, then waits about 1 ms for the refill. Two buffers per handle (512 bytes, one sector) let the refill overlap, and the AVAIL design already allows it.
- **Fix:** decision 6 presents both helpers behind the same registers: a soft core in the FPGA, or an outside microcontroller shared with 4.9. Make the buffers 2 × 256 per handle. Nothing in the plan is software-only, so feasibility holds either way (I).

## 11. LOW: the speed arithmetic is right, with notes (V/I)
- **Checks:**
  - 21 T × 256 = 5,376 (the last byte is 16 T).
  - 196,608 × 21 = 4.13 M T = 1.17 s at 3.528 MHz, about 168 KB/s.
  - The ports are never delayed (`hwregs.js:57`).
  - Ports are decoded on the low byte, so `INIR`'s changing B does not matter (`hwregs.js:65`).
  - `$27` does not step by itself, so `INIR` on `$2F` keeps reading `$C7`.
  - Windows at `$80-$DF` are not contended.
- **To state:**
  - With the invented 1,500 T per piece, the simulator shows about 1.5 s, not 1.2 s.
  - DI across 768 pieces drops most frame interrupts (FRAMES falls behind, as with stock tape). Alternatively keep interrupts on and rely on the rule that interrupt code puts `$27` back.

## 12. LOW: questions code already settles (V)
- **"Out of memory" is `RST 8` byte `$03`:** the message table index is the code plus one (`home.inc:2854-2858`).
- **The other report bytes check out:**
  - `$12` J (`home.inc:2875, 3705`);
  - `$0E` F (`home.inc:2871`);
  - `$1A` R (`home.inc:2883`);
  - `$07` End of file (`home.inc:3016`).
- **`SAVE SCREEN$` is always 6,912 bytes from `$4000`**, in every screen mode (`ex.inc:740-742`).
- **Fix:** remove open question 4 and the two "confirm in E0" items. Open question 8 is a stock limit, not a question.

## 13. LOW: facts that are wrong or unbacked (V)
- "Save states include it": there are no save states in `core/` or `app/` (grep).
- "`doors.js` table": there is no table (see finding 2).
- The start-up reset is at `doors.js:4-5, 18, 76`; line 19 is close enough.

## 14. LOW: completeness and order
- E5 has no demo.
- E1 has no typed test. Say that it is the machine-code exception, or type `RANDOMIZE USR` of the demo.
- How "no card" (the MEDIA bit) is made in the simulator is not said; it needs a lab control or a test hook.
- Expected results missing:
  - "`*mode 0` with files open": files must stay open, since `CHANSHUT` closes one letter (`channels.inc:204-205`).
  - "`OPEN` on an open stream": "O Invalid stream" (`CHANNELS_REVIEW.md` 9).
- Multi-block `.TAP` games load only their first program unless finding 1 is taken up: state the limit.
- The rest is in order: tests, speed tests, FPGA note, docs, gates and "not tried on a Pi 400".

---

## Corrections to the owner's decision list
- **1:** reword as "defer DMA (your 2026-11-30 decision said before storage)", not "drop".
- **4:** names are FAT **8.3** exactly, not "12 characters".
- **6:** two helper options, soft core in the FPGA or an outside microcontroller shared with Wi-Fi (4.9); add 2 buffers per handle.
- **7:** not the owner's. It is engineering, decided after the E0 probe of the space above the gate.
- **8:** not "say if you want a study". E0 studies the `R_TAPE`/`W_TAPE` door, including "a file as the tape", and the owner decides at G0 with numbers.
- **10:** add the recommended option of a separate FAT partition (or USB drive) with user-writable mount options, because of boot safety and permissions.
- **11:** add "reserve the RAM disk's banks (new register) or accept the overwrite limit".
- **Missing decisions:**
  - what to do with PC files that do not fit 8.3 (skip, or convert on import);
  - "file not found" shown as F (the plan's choice) or R.
- **Not the owner's:** per-file IndexedDB keys, the flush pattern, and the driver error path. Fix these in the plan.
