# Ideas from the ZX Spectrum Next (suggested by the owner, 2026-11-28; not yet part of the plan)

Gathered by cheap research agents. **R** = read in the official FPGA repository's register list,
[`cores/zxnext/nextreg.txt`](https://gitlab.com/SpectrumNext/ZX_Spectrum_Next_FPGA/-/raw/master/cores/zxnext/nextreg.txt)
(the fetch was cut short; the registers cited were in the part received). **W** = a specnext.com or wiki page, as
reported by an agent and not re-read. Nothing here is checked on a Next.

## Keyboard
- Extra keys (`;` `"` `,` `.`, four cursor keys, DELETE, EDIT, BREAK, INV VIDEO, TRUE VIDEO, GRAPH, CAPS LOCK,
  EXTEND) can be read directly: registers `$B0` and `$B1`, one bit per key (R).
- By default they also appear in the old 8x5 key matrix, so old software still works; register `$68` bit 4 turns
  that off (R). Which matrix keys each one presses is not in what was read. The PS/2 keyboard page shows extra
  PC keys becoming CAPS SHIFT / SYMBOL SHIFT combinations (W).
- The physical layout and key count were **not** verified.

**Owner's requirements (2026-11-28), for a keyboard that could really be built:** separate keys (not a
membrane sheet), ideally **off-the-shelf parts**, and a **3D-printed case**. Agreed approach: after Release 0.2,
start with a drawing the owner adjusts (the 2068's own layout and keyword labels, plus separate arrows, Delete,
Break, Edit and common punctuation; check first what the 2068 already has), then simulate its keys. Parts,
electronics and case are not researched yet.

**Owner's design direction to keep in mind (2026-11-28):** "an upgraded 2068 may do away with one key keyword
entry - this happened on the 128K spectrum - so a standard keyboard could become the model."

What that would change (our reading; nothing decided):
- It depends on the **ROM**, not the hardware: the stock ROM enters keywords with single keys. An upgraded
  machine needs a ROM or editor that takes words typed in full. A classic mode could keep old habits (the 128K
  kept a 48K BASIC mode: general knowledge, not checked here).
- Key caps could drop most of their five legends, so **ordinary key caps** become plausible: likely the largest
  simplification for building it.
- The old 8x5 matrix should stay underneath, so old games still work.
- Draft 5 is already close to a standard PC layout; keys that exist only for the stock editor (EXTEND MODE,
  GRAPH, TRUE / INVERSE VIDEO) could be reconsidered.

**A ready candidate: the owner's Leap V2 ROM** (MIT; its README says emulator-qualified, not yet tried on a real
2068). Tried in this lab 2026-11-28 with `app/pc-keyboard.js`: it boots into its full-screen editor, and
`print "typed in full"` typed letter by letter was accepted, with `PRINT` shown in bold after ENTER. Only that
was tried.
- **Conflict found:** the app's Tab sends CAPS SHIFT + 1. That is EDIT on the stock ROM, but in Leap's editor it
  **deletes the whole line** (Leap manual, "The editor"). F1-F4 type stock keywords with single keys, which also
  will not work in Leap. What keys mean has to follow the ROM before Leap is offered in the app.

**For this lab:** a swappable keyboard device. Each new key presses the matching stock combination (the stock ROM
and old games work), and new software can read all new keys from one small read-only register, with a switch to
stop the old-style presses. `app/pc-keyboard.js` already turns PC keys into stock combinations. A drawn or
buildable keyboard layout is a separate design job.

## Worth borrowing
| Next feature | Fit here |
|---|---|
| All new hardware behind one register-select / data port pair (`$243B`, `$253B`) (R) | One discoverable place for every new device, and an ID register software can test. Pick our own odd ports |
| Memory in 8K slots, one bank register per slot, old paging kept (W) | The 2068 already pages in 8K chunks: a natural design for phase 7 |
| CPU 3.5, 7, 14 and **28** MHz (R) | We offer up to 14.112. **8x (28.224 MHz) cannot be expressed** with our 14.112 MHz time unit: it needs a unit twice as fine. Decide before phase 5 saves machine files. Simulator speed at 8x is not measured; 4x already has little margin in its worst case |
| Layer 2: 256x192 in 256 colours, plus higher resolutions; sprites; tilemap; a "copper" that changes registers in step with the picture (W) | Our agreed first video chip is a smaller step in the same direction. Sprites, tilemap and copper are later candidates |
| Three AY chips and 8-bit DACs (W) | Extends phase 9 (second AY) |
| Extra Z80 instructions (`ED` prefix: multiply, block copies, `NEXTREG`) (W) | A new kind of "what if": a CPU option. Our core could take it |

The Next also keeps the Timex screen modes (W).

## Licence
The FPGA repository is shown as GPL-3.0 (W; the licence text was not read in full). **Take ideas, copy no code.**
Licences of its firmware, documents and keyboard and case design, and any trademark limits, were not established.
