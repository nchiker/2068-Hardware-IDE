# ROM files

`ts2068-0.rom` (16K HOME) and `ts2068-1.rom` (8K EXROM) are the stock Timex/Sinclair 2068 ROMs, the same files
TSRun and Leap IDE use. TSRun's notes say of them:

> TS2060 ROMS are partially released by Amstrad free for non-commercial purposes and partially abandon-ware as
> far as I could verify.

`leap-0.rom` (HOME) and `leap-1.rom` (EXROM) are the owner's
[2068-Leap V2](https://github.com/nchiker/2068-Leap) ROMs, release `v2.1.2-emu.1`, MIT licence, copied unchanged
(the same files Leap IDE's TSRun carries). SHA-256 `5d2aa71d...` and `c52f9669...`. That release is
emulator-qualified, not yet tried on a real 2068.

The stock Timex ROMs (`ts2068-*`) are **not** covered by this project's MIT licence. This project is not commercial. **Load** in the app takes
your own ROM files instead (16K replaces HOME, 8K replaces the EXROM).
