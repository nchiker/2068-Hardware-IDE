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
copied unchanged from its `out/build/`. LeapNext build id `96e2d4985e6c` (`out/build/build.json`, date 2026-12-11, LeapNext
HEAD `912452a`, after part P3.7). SHA-256:

| File | SHA-256 |
|---|---|
| `leapnext-0.rom` | `96e2d4985e6c1e4f2b1696596c2b69a2944a086024ef1825c641d7c09377c13b` |
| `leapnext-1.rom` | `7de72fe97a954e73ebe2316a4175914dc4e44f649e95a1edb066a507583d4319` |
| `leapnext-banks.bin` | `8186007c827dd2857fc97f64bf34a01f418d3eee7e352ad51be371804c813b3c` |

LeapNext is a work in progress. Refresh the three files from a newer LeapNext build at its phase ends (and say the new
build id here); `tests/leapnext.mjs` fails if the hashes here and the files disagree.

Choosing it fits the SCLD 2 and at least 512K of added memory (owner ruling 2026-12-11); no video ROM comes with it.

### Known limits for LeapNext in the lab (LeapNext part P3.7, 2026-12-11; not tried on a Pi 400)
- **One `OUT` to port 47 (any `OUT 47,n`) crashes the machine** until LeapNext part P4.5 adds its guard.
- F1 to F4 type nothing (the lab's Leap key profile has them, LeapNext's editor does not).
- A key tap seen by only one frame interrupt is lost (LeapNext's debounce is 2 frames).
- `MODE n` costs 26K to 51K T-states (about 8 to 14 ms at SPEED 1).
- Hi-colour `MODE 1` is gone, and `PEEK` of the attribute file reads 0.
- `FILL` of the full screen is slow: about 16 s in mode 2 at SPEED 1, and it cannot be interrupted while it writes back.
- No tape of any kind: the lab says so when a tape is loaded.
- Figures are from LeapNext's own measurements on a computer, "not tried on a Pi 400".
