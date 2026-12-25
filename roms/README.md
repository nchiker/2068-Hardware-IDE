# ROM files

`ts2068-0.rom` (16K HOME) and `ts2068-1.rom` (8K EXROM) are the stock Timex/Sinclair 2068 ROMs, the same files
TSRun and Leap IDE use. TSRun's notes say of them:

> TS2060 ROMS are partially released by Amstrad free for non-commercial purposes and partially abandon-ware as
> far as I could verify.

`leap-0.rom` (HOME) and `leap-1.rom` (EXROM) are the owner's
[2068-Leap V2](https://github.com/nchiker/2068-Leap) ROMs, release `v2.1.2-emu.1`, MIT licence, copied unchanged
(the same files Leap IDE's TSRun carries). SHA-256 `5d2aa71d...` and `c52f9669...`. That release is
emulator-qualified, not yet tried on a real 2068.

The stock Timex ROMs (`ts2068-*`) are **not** covered by this project's MIT licence. This project is not commercial.
**Load** in the app takes your own ROM files instead (16K replaces HOME, 8K replaces the EXROM).

## What is known about the terms of the Timex ROMs (2026-11-30)
**Owner's position:** the Timex ROM is abandonware; and the Technical Manual tells how to put a corrected ROM in
EPROMs. Found in the local text copy: section 2.1.4 says 27128 and 2764 EPROMs cannot simply replace the ROM chips,
as pins 1 and 27 must be held high. A suggestion to burn a *corrected* ROM was **not** found by searching that copy
(section 6 offers workarounds where the ROM "cannot be corrected"). Advice about chips is not a licence.

**Checked on the web** by a research agent. Its quotes are short excerpts from a page-reading tool; neither it nor
the project's main session read the full original texts.
- **Amstrad (Cliff Lawson, comp.sys.sinclair, 31 Aug 1999,**
  [copy](https://raw.githubusercontent.com/maziac/DeZog/main/documentation/amstrad-rom-permissions.txt),
  [archive](https://groups.google.com/g/comp.sys.amstrad.8bit/c/HtpBU2Bzv_U/m/HhNDSU3MksAJ)): emulator writers may
  include the ROM images "as long as the (c)opyright messages are not altered"; modified ROMs: "If you like (with
  that (c) proviso)"; nobody should charge for the ROM code. It covers only "code that was written by Sinclair or
  Amstrad for the Spectrum machines". Asked about Timex clones: "Ask Timex." It speaks of **emulators**; nothing
  seen covers hardware.
- **Fuse** ([README.copyright](https://sourceforge.net/p/fuse-emulator/fuse/ci/master/tree/roms/README.copyright?format=raw)),
  under `tc2068-0.rom` and `tc2068-1.rom`: "These are derived from Amstrad code, so the above statement applies."
  "The modifications made by Timex are in the public domain." No source or rights holder is given. It does not say
  that this covers the US TS2068 ROM files here.
- **Fuse developers' list, 2011**
  ([thread](https://sourceforge.net/p/fuse-emulator/mailman/fuse-emulator-devel/thread/A6285AA6-F848-46AD-8E8B-CAFE424787E1@west.co.tt/)):
  Philip Kendall wrote that "Andrew Owen obtained permission from Timex to distribute these last year". A report;
  the statement itself was **not found**.

Amstrad asks, as appreciated, for this note: **"Amstrad have kindly given their permission for the redistribution of
their copyrighted material but retain that copyright."** It applies to the Sinclair and Amstrad parts only.

No written permission from a holder of rights in Timex's parts has been seen. Whether to publish is the owner's call.

`commands.bin` (the "*" command banks) is **this project's own** (MIT), assembled from `rom-ext/commands/` and
holding no Timex code. The stock ROM files are never changed.

## LeapNext (dev ROM choice, part H1, 2026-12-11)
`leapnext-0.rom` (16K HOME), `leapnext-1.rom` (8K EXROM) and `leapnext-banks.bin` (56K, seven 8K command-ROM banks, fitted
the way `commands.bin` is) are built by the owner's LeapNext project (`~/Projects/LeapNext`, `node tools/build.mjs`),
copied unchanged from its `out/build/`. LeapNext build id `e041676ca8f1` (`out/build/build.json`, date 2026-12-25; LeapNext commit
`13c0f51`: version 3.0.0, the storage wait fix and `CAT`). Only `leapnext-banks.bin` differs from the files before; the
build id (a hash of HOME) did not change. The previous one to compare with on the board: the banks file of SHA-256
`03db0525...`. Sizes 16,384, 8,192 and 57,344 bytes. SHA-256:

| File | SHA-256 |
|---|---|
| `leapnext-0.rom` | `e041676ca8f12b473db370f899b52d00581e06be916fca203398bdd75f6b0713` |
| `leapnext-1.rom` | `8f2b511e1126b76274d4132b28ad5e5dc0501786bce797bdb8a1f8a8b13226c4` |
| `leapnext-banks.bin` | `8ff0882d937252dc439b425a7a75313d0c0d55fc665548f68ea9ca6d9481c0a7` |

LeapNext is a work in progress. Refresh the three files from a newer LeapNext build at its phase ends (and say the new
build id here); `tests/leapnext.mjs` fails if the hashes here and the files disagree.

Choosing it fits the SCLD 2 and at least 512K of added memory (owner ruling 2026-12-11); no video ROM comes with it.

Licence: MIT, like the Leap V2 files (owner, 2026-12-11).

### Known limits for LeapNext in the lab (written for LeapNext `4454f81`, 2026-12-15; not rechecked against the current build; not tried on a Pi 400)
- `OUT` to a port with low byte `$27` or `$2F` (`OUT 39,n`, `OUT 47,n`) is refused with error 15 (the earlier `OUT 47` crash is guarded). `OUT` to port `$F4` or `$FF` is not guarded; the effect is not verified. Machine code run by `USR` is not guarded.
- A stock 48K machine halts at start with no message (the lab fits at least 512K, so this does not arise there).
- `PEEK`, `POKE`, `USR` and `SAVE`/`LOAD ... CODE` at `$4000-$9FFF` use stock RAM, not the video chip's picture. `$4000-$5AFF` is now cleared at start. `LOAD`/`SAVE ... CODE` refuse `$A000-$DFFF`.
- A memory manager for the added RAM is present (part P5.1). It changes no BASIC behaviour; `FILL` now claims its scratch banks from it.
- The editor, status row and `LIST` are 64 columns wide (mode 4). `RUN` and immediate statements switch to 32-column mode 2 for the program.
- Every error or status message waits for a new key press.
- The editor colours keywords, strings and `REM` text, and shows the cursor's column (`COL n`) on the status row.
- Shift+`EDIT` puts back the last deleted line (until a command is run). Shift+`F1` goes to the `PROC` or label named under the cursor.
- A compile error from `RUN` shows the failing line at once, with `LINE n` on the status row.
- After a run-time error the cursor is on the failing line: press Shift+Down before typing an immediate statement, or the text goes into that line.
- On an empty line, F1 to F5 are `RUN`, `LIST`, `SAVE`, `LOAD` and clear line; `EDIT` recalls earlier commands; `[ ] \` can be typed (also SYMBOL SHIFT+Y/U/D). The new key combinations have not been tried with the lab's keyboard, and the lab's F1-F4 help line may not describe them.
- A key tap seen by only one frame interrupt is lost (LeapNext's debounce is 2 frames).
- `MODE n` costs 26K to 51K T-states (about 7 to 14 ms at 3.528 MHz).
- Hi-colour `MODE 1` is gone, and `PEEK(22528+n)` returns what is in stock RAM there (what was last POKEd), not the screen attribute.
- `FILL` of the full screen is slow: about 16 s in mode 2 and 242.6 M T-states in mode 5 (about 69 s) at SPEED 1, and it cannot be interrupted while it writes back.
- Per statement against Leap: `PLOT` +56% (+113% when recolouring), `POINT` +58%, `ATTR` +53% slower. `PUTCHAR` of a block graphic or UDG costs +28 T.
- No tape of any kind: the lab says so when a tape is loaded.
- Start takes 81.24 frames, 20% longer than Leap (4 frames of it clear `$4000-$5AFF`).
- The `FILL` and per-statement timing figures above are LeapNext's own measurements on a computer from earlier parts (not remeasured for this build), "not tried on a Pi 400".
