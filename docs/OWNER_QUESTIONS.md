# Questions for the owner (FPGA)

Written 2026-12-19 by the Opus designer at the F2 decision point. **Questions 1, 1b and 2 were answered yes to the recommendations on 2026-12-19 (recorded in F-19).** No work tonight waits on
these answers (the trace compare, F3, does not depend on them; the board design, F5, does). The detail is `fpga/DECISIONS.md` F-19.

**Words used:** a *core* is a ready-made building block for the chip, written by someone else. A *licence* is the terms for using it.
*GPL-3* means share-alike: whatever is built with it must be published with its full source (you already allowed this for the FPGA build, D15).
*MIT* and *BSD* mean only "keep the author's notice". A *logic cell* is one small unit of the chip; it has about 14,400 usable, and the
machine is expected to leave 0 to 3,000 spare.

## Question 1: the parts list (please answer for the whole list)

| Part | What we would use | Licence it brings | What we write ourselves | Recommendation |
|---|---|---|---|---|
| Z80 processor | **T80**, a free Z80 core used in many retro machines. Last night it matched our own Z80 on 1.6 million tests in every way a program normally sees | BSD: keep the notice | One small bug fix, later, kept as a separate file: one rare instruction form changes the wrong register pair | **use it** |
| Memory controller (talks to the board's 8 MB memory chip) | **Our own**, grown from the memory tester we already built | MIT (ours) | The parts that share memory between the processor, picture and sprites (we write those in any case), about 300 to 500 lines | **ours**; NextNano's (GPL-3, which you allowed) stays as the fallback |
| Sound chip (the AY) | **JT49**, a free AY/YM sound core | GPL-3 | The glue to the 2068's sound ports | **use it** |
| Picture out (HDMI socket) | **Our own** picture encoder: the one already showing the test pattern on your monitor | MIT (ours) | Nothing new | **ours** |

- **If yes:** the machine is built from these. The finished chip file is GPL-3 (because of JT49) and is published with its source, as D15 says.
- **If no to a part:** say which. Z80 instead written by us: weeks of work to redo what T80 already passes. Memory controller from NextNano
  instead: less to write now, but its parts must be reworked to our clocks and our sharing scheme, and that part becomes GPL-3 too.
  Sound chip written by us: a few hundred lines, MIT, but not yet proven on any chip.
- **1b, a licence detail in T80.** Its newest fixes (2026) were made with AI help and came with no licence statement of their own. Our
  reading is that they fall under the file's BSD notice. If you would rather not rely on that, we use the version before those fixes.
  Cost: about 11,000 more test differences come back, mostly in flag bits (some programs see these), and we would fix them ourselves.
  **Recommendation: accept the reading and use the newest version.**

## Question 2: should sound come through the HDMI cable?

Today our picture output carries no sound, so the monitor's speakers stay silent.

- **Recommendation: not now.** Sound would come from the board itself (it has a small amplifier with speaker pins; a headphone or line
  socket could be added). This can be changed later without redoing anything else.
- **If yes:** we add the sound part of hdl-util/hdmi (MIT or Apache: keep the notice), about 550 to 1,500 logic cells (much of the spare),
  and one more monitor test. Risk: some monitors may refuse sound together with the machine's unusual picture timing; nobody has tried it.
- **If no:** no extra cost; the board's own sound output needs designing (small) before sound can be heard.

**How to answer:** for example "yes to the list, 1b yes, HDMI sound later", or name what you want changed.

## Question 3 (2026-12-20, from the SCLD 2 fit study, `fpga/SCLD2_FIT.md`): a larger board for the whole machine?

**What we found (estimates, not measured; the study marks every figure):**
- **The whole machine does not fit the Tang Nano 20K.** That is the three ROMs, with Classic+\* in modes 1-6 and its demos, LeapNext with its sprites, pictures and files, and the SD card storage. At the middle estimate it needs about 16,200 logic cells; the board holds about 13,000 to 14,400. This is after the lean build (6,911 cells, measured) and every saving we know.
- **LeapNext alone could just squeeze in** (about 13,900), with no margin. Classic+\* would then lose modes 1-6 on the FPGA: `*mode 1`-`6` would answer "J Invalid I/O device", and its demos ask, christmas, dma, keys, motion, showcase and video would not run there.
- Nothing about this blocks tonight's work. ROM sets, the gateway, added memory, speed and the second AY (F7 to F11) all fit the 20K.

| Choice | Cost | What you get | What you give up |
|---|---|---|---|
| **A. Buy a Sipeed Tang Console 60K with its SDRAM module** (recommended) | about US$69 for the board, US$89 or more in bundles with the SDRAM module (launch prices; check the current price on Sipeed's store) | almost 3 times the logic (59,904 against 20,736) and 118 memory blocks against 46; HDMI and microSD on the board; the same Gowin tools we use now; room for the whole machine, the network and later ideas | a few days of porting: new clock primitives, and the memory controller fitted to the SDRAM module, which may be 16 bits wide against the 20K's 32 |
| B. Stay on the Tang Nano 20K | nothing | LeapNext on the FPGA (just; if its last parts come in over the estimates, not even that) | Classic+\* modes 1-6 and their demos on the FPGA (the "one machine, three forms" rule breaks for them); probably LeapNext's file storage; no room for the network |
| C. Decide later | nothing now | the first SCLD 2 step (LeapNext's boot screen) is built on the 20K and measured first, so the decision rests on a real figure | a later port, with more to port |

**Recommendation: A, bought before the SCLD 2 step (F12), not urgently.** Keep the 20K for F7 to F11 and for SCLD 2's first stage, which measures the real size; then port. Before buying, one check (we can do it from Sipeed's pages): the SDRAM module's width and pin-out for the Console.

**How to answer:** "A", "B" or "C". If B: also say whether Classic+\* may lose modes 1-6 on the FPGA.
