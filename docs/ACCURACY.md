# Accuracy: who says what (spike D, 2026-11-28)

**Labels:** *documented* = the Technical Manual says it. *Emulator consensus* = emulators agree, manual silent or
vague. *Unknown* = not established. **Nothing here has been measured on a real TS2068.**

Sources read in code: TSRun (`machine.js`, `z80.js`), Fuse 1.9.1 and libspectrum (`~/fuse-build`,
`~/libspectrum-build`), ZEsarUX 13.0 (`~/zesarux-source`). Gathered by a research agent; the Fuse frame table,
Fuse delay table, ZEsarUX's "same as 48K" comment and the manual's clock text were spot-checked. No emulator
was run for this table.

| Fact | Manual | TSRun | Fuse | ZEsarUX | Our default | Label |
|---|---|---|---|---|---|---|
| CPU clock | 14.112 / 4 = 3.528 MHz | same | same | - | 3.528 MHz | documented |
| Frame | 896 master ticks a line (224 T), 262 lines, 60.1145 Hz | 58,688 T | 58,688 T | **69,888 T** (312 lines) | 58,688 T | documented (T per frame is derived) |
| First screen pixel | not found | T 8,992 (fitted) | T 9,169 | not compared | 8,992, as TSRun so traces match | **unknown** |
| Interrupt, when | "during vertical blanking" | frame start | frame start | its own frame end | frame start | emulator consensus |
| Interrupt during `DI` | not found | lost | taken if enabled within 32 T | lost | held 32 T (as Fuse) once contention work starts; as TSRun for the trace comparison | **unknown** |
| `$FF` bit 6 stops the interrupt | yes | yes | yes | yes | yes | documented |
| Contention, where | CPU use of the 16K display RAM while video needs it | none | `$4000-$7FFF` (also paged-in DOCK/EXROM there), all cycles | `$4000-$7FFF`; ordinary data reads appear **not** delayed | `$4000-$7FFF` | documented (area); detail unknown |
| Contention, pattern | CPU clock held until video finishes; no pattern given | none | 6,5,4,3,2,1,0,0 | 48K pattern, marked "TODO" in its source | selectable (below) | **unknown** |
| Reading `$FF` | only implied by sample code | last write | last write ("TODO: check") | last write, normally | last write | emulator consensus |
| Floating bus | not found | none (`$FF`) | none | none | none | emulator consensus |
| AY clock | 14.112 / 8 = 1.764 MHz | 1.764 | 1.764 | 1.7734 | 1.764 | documented |
| AY ports, joystick | `$F5`, `$F6`; joysticks on register 14, A8/A9 pick the stick | same | same | joystick not found (from notes) | per manual | documented |

## Contention models offered
1. **None** (as TSRun).
2. **Fuse.** In each of the 192 screen lines, for the first 128 T of the line's window, delay by position
   mod 8: `6,5,4,3,2,1,0,0`; zero elsewhere. First delayed T is 9,168 (agent's arithmetic from Fuse's code,
   default "late timings" off). I/O delays follow the 48K-style table keyed on the port's high byte and whether
   the low byte is `$F4`, `$FE` or `$FF`.
3. **Manual candidate (our guess, not a manual fact).** The video fetches one data and attribute pair every 4 T
   across the 128 T picture. *Assume* each fetch holds the CPU for the first 2 of those 4 T: delay by position
   mod 4 is `2,1,0,0`. The manual does not say how long the video holds the RAM. This model exists to be
   tested on the real machine.

Fuse and the candidate differ a lot in cost, so a real-hardware measurement would settle something that matters.

## What each oracle is trusted for
| Oracle | Use | Do not use for |
|---|---|---|
| TSRun | CPU results, paging, screen contents, AY writes | contention, timing inside an instruction, MEMPTR flags |
| Fuse | frame length, a contention reference, interrupt window | proof of real hardware |
| ZEsarUX (`~/ts2068-debug`) | paging, screens, stepping | frame timing, contention, AY pitch |
| Technical Manual | documented facts | anything it does not state |

## Z80 test vectors (spike B)
[SingleStepTests/z80](https://github.com/SingleStepTests/z80), MIT. 1,604 files of 1,000 tests, about 1.37 GB,
one row per T-state. Made from another emulator core with fixes, so not hardware truth. **Known gap:** random
registers almost never end a block instruction (none of the 1,000 `LDIR` tests has BC = 1). Block instructions
need our own last-step tests, and ZEXALL.

## To measure on the real machine (PROJECT_PLAN section 5)
Frame length; contention cost and pattern; first-pixel position; interrupt during `DI`; `$FF` read-back.
