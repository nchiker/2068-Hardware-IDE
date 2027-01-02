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
copied unchanged from its `out/build/`. LeapNext build id `14803f4ff345` (`out/build/build.json`; LeapNext commit
`f695c51`: the kept program now has LeapNext's own mark, and start leaves another ROM set's kept program alone; not tried on the board. The build id covers HOME only and is unchanged). It needs a machine with the SCLD 2 drawing
commands. Sizes 16,384, 8,192 and 57,344 bytes. SHA-256:

| File | SHA-256 |
|---|---|
| `leapnext-0.rom` | `14803f4ff34518d837bcbd649e8b2c52b2f7b1305da4cd97761205b410d64ed0` |
| `leapnext-1.rom` | `1652300d18ebbcd7bc2c353a4fbb59b3cfa30552642aabd4cc9806d6b4e27e77` |
| `leapnext-banks.bin` | `8a8a15ce9420daf0c95a7010bf3cceb2ead2472ec4f2cb51e092f6c2e27d0a0e` |

LeapNext is a work in progress. Refresh the three files from a newer LeapNext build at its phase ends (and say the new
build id here); `tests/leapnext.mjs` fails if the hashes here and the files disagree.

Choosing it fits the SCLD 2 and at least 512K of added memory (owner ruling 2026-12-11); no video ROM comes with it.

Licence: MIT, like the Leap V2 files (owner, 2026-12-11).

### Known limits for LeapNext (checked against LeapNext `eb63508`'s manual, 2026-12-27; not tried on a Pi 400)
The full reference and its limits are in LeapNext's `docs/MANUAL.md`.

In any form of the machine:
- `OUT` to a port with low byte `$27` or `$2F` is refused with error 15. `OUT` to port `$F4` or `$FF` is not guarded; the effect is not verified. Machine code run by `USR` is not guarded.
- A stock 48K machine halts at start with no message (the lab fits at least 512K, so this does not arise there).
- `PEEK`, `POKE`, `USR` and `SAVE`/`LOAD ... CODE` below 40960 use stock RAM, not the video chip's picture. `LOAD`/`SAVE ... CODE` refuse 40960-57343.
- Array subscripts past 32,767 cannot be reached (error 11), though `DIM` accepts sizes up to 65,535.
- In the 256-wide modes `CIRCLE`, `FILL`, `BLOCK` and `FRAME` wrap x and the radius at 256.
- `FILL` overwrites video memory banks 312-317 (fewer in modes 1-4).
- A key tap seen by only one frame interrupt is lost (LeapNext's debounce is 2 frames).
- No tape of any kind.

On the FPGA board (as this project's `docs/DEVELOPER_GUIDE.md` and `docs/STATUS.md` have it, 2026-12-27):
- This ROM needs the SCLD 2 drawing commands. `FILL` is slower than in the lab.
- Picture modes 5 and 6 are built (tried with circles only). `MEMCOPY` to and from video memory and sprites in modes 5 and 6 are built, not tried on the board.
- The network part is in the published download, but has passed on the board only with a pretend helper: no real connection is possible yet.
- Not in the published download: the RAM disk `m:`. `HIT(n, m)` answers 0.
- The second sound chip and the new keys (USB keyboard only) are built, not tried from LeapNext on the board.

## LeapNext-C (dev ROM choice, 2026-12-30, refreshed 2027-01-02)
`leapnextc-0.rom` (16K HOME), `leapnextc-1.rom` (8K EXROM) and `leapnextc-banks.bin` (64K, eight 8K command-ROM banks) are
built by the owner's LeapNext-C project (`~/Projects/LeapNext-C`, `node tools/build.mjs`), commit `4e927a3`, build id
`e019d7ba5a6a`, copied unchanged from its `out/build/`. It is a C editor on LeapNext's platform: it types, lists, saves and
loads C text, and `RUN` compiles and runs it. SHA-256:

| File | SHA-256 |
|---|---|
| `leapnextc-0.rom` | `e019d7ba5a6a7a6878445107efca0f713bd0f3876930b8c79a57e971b9e15377` |
| `leapnextc-1.rom` | `ebf1487b2a2cc3d73919692e20d5d319c5f00b84b9637f429a6eb2687ca5bc1d` |
| `leapnextc-banks.bin` | `e5446d0a35001860f8e244890c16c4418d68b62540511e4a4daaf9b3e0bdc56f` |

Choosing it fits the SCLD 2 and at least 512K of added memory (it refuses to start with less); no video ROM comes with it.

What a program can do (LeapNext-C's `docs/MANUAL.md` and `docs/DIFFERENCES.md`, at that commit):
- The C library is built into the ROM, 95 names (`docs/leap.h`): among other things a program can print, read keys, use
  strings and the heap, use files, plot and draw, and make sound. `#include <leap.h>` is accepted and
  `#include "file.h"` reads a file from `c:` or `m:`; no other `<...>` header can be included.
- `long`, `unsigned long` and `float` work; `switch` on a `long` is not taken (error 1).
- `mode(n)` takes LeapNext's picture modes 0-6; every `RUN` starts in mode 4. A program that ends in another mode keeps
  its screen until a key; then the editor returns and the report (such as `EXIT n`) is shown.
- There is no BASIC and no tape. It has its own manual, `docs/MANUAL.md` in the LeapNext-C project; it is not published
  and is not a page of this lab.

In the lab `c:` works, and so does the RAM disk `m:` once `RAMDISK 64` (or another size) has made it; without one,
`SAVE` and `LOAD` on `m:` say `RUNTIME ERROR 21` (tried 2027-01-02). **Not tried on a Pi 400.** The owner has run earlier
builds on the FPGA board; **these images have not been tried on the board.** The sound was not listened to. No real
network has been tried.

LeapNext-C's repository is private, so its source, manual and other documents named here are not public. The owner decided
on 2027-01-02 to publish these built images in this repository.

Licence: MIT, `LICENSE-LEAPNEXTC.txt` (LeapNext-C's own `LICENSE`). What LeapNext-C's `NOTICE.md` says the images hold
that is not all its own work:
- Code from LeapNext (which grew from 2068 Leap V2), and the compiler, runtime, keyword tables and highlighting rules from
  Leap-C, all MIT, same owner.
- **A 14-byte run of font data in `leapnextc-0.rom` (at `$04D4`) that also occurs in the stock TS2068 HOME ROM** (at `$3EE0`
  there; 10 bytes once the repeated bytes at its ends are trimmed). One 11-byte run, block graphics stated to be clean-room
  code, matches too (at `$034C`; stock `$067B`).

Compared again for these three images (2027-01-02) with `ts2068-0.rom` and `ts2068-1.rom`, and with the Spectrum 48K,
TC2048 and TC2068 ROMs: every run of 12 or more equal bytes, set aside if fewer than 12 remain once the repeated bytes at
both ends are trimmed. No run is left. The 14-byte font run is among those set aside; the 11-byte run is below the limit.
That was a byte comparison, not a legal opinion.

Refresh the three files from a newer LeapNext-C build (and say the new commit and build id here); `tests/leapnextc.mjs`
fails if the hashes here and the files disagree.
