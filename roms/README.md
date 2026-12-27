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
copied unchanged from its `out/build/`. LeapNext build id `925600560c4b` (`out/build/build.json`; LeapNext commit
`eb63508`: version 3.0.0 with drawing by the video chip's commands and `FONT`, and no network access at `NEW` or start).
It needs a machine with the SCLD 2 drawing commands. Only `leapnext-banks.bin` differs from the files before (LeapNext
`fbdf95d`); the build id, which is HOME's, is unchanged. Sizes 16,384, 8,192 and 57,344 bytes. SHA-256:

| File | SHA-256 |
|---|---|
| `leapnext-0.rom` | `925600560c4b4b763e36178bdf84a6c8ff66b1bf5a476cbf374bd5df7f7331b2` |
| `leapnext-1.rom` | `212cee30de49d6e4971bec68baf5a4cf7d55882e36261a0ee4369301973cc251` |
| `leapnext-banks.bin` | `0bef19cbe013e90390bc6f0ce9dbdeb86c04f34f5d3cb87b4f6d5e87c9f56662` |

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
