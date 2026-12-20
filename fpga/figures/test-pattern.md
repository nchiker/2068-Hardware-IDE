# Test pattern (F1b part 1, 2026-12-18; review fixes and decisions F-7, F-8 the same day)

A video test pattern for the Tang Nano 20K that reports on screen what it is. For B2 (monitors, risk 2 of `docs/FPGA_ARCHITECTURE.md`). **Nothing here has been loaded into a board or shown on a monitor.**
Figures below are from commit `82e2e7f` (the last code commit of the review fixes; Gowin EDA 1.9.11.03, one run each, one seed). Earlier figures of this file (the first build, before the review) are replaced, not kept.
Marks: **V** measured here (simulation, or Gowin's and nextpnr's reports, one run, one seed); **C** from published values or arithmetic, not checked on a screen; **I** our choice or inference; **U** unknown.

## What it is
- `fpga/rtl/`: `ts_timing` (raster counters), `ts_text` + `ts_font` + `ts_writer` (a 32 x N text box, 5 x 7 glyphs drawn at 2x, characters in a block RAM), `ts_tmds` (a DVI TMDS 8b/10b encoder written for this project from the DVI 1.0 algorithm; **no NextNano or other encoder code**), `ts_screen` (raster, pattern, text, three encoders), `tp_core` (the report text and a live frame counter).
- `fpga/boards/tangnano20k/`: `tp_top` (one rPLL, or two in a row for mode 4; one CLKDIV by 5; the pixel logic), `dvi_out` (four OSER10 and four TLVDS_OBUF, or ELVDS_OBUF with `DVI_ELVDS`: three data channels and a clock channel serialised as 0000011111 with D0 first, so five high then five low), `tp.cst`.
- `fpga/modes.mjs` is the one table of modes; `fpga/gen.mjs` writes `rtl/ts_modes.vh` and `rtl/ts_font.v` from it (the test fails if they are out of date).
- Picture: 100% colour bars (white, yellow, cyan, green, magenta, red, blue, black), a 16-step grey ramp, one-pixel vertical lines, an 8 x 8 checker, red, green and blue ramps, a one-pixel white frame at the edge of the active area (shows cropping), and a black text box with the report. The report names the mode, the active size, the raster, the pixel and serial clocks, line and frame rates, the four horizontal and four vertical numbers, the sync polarity, and a frame counter in hex that counts frames on screen (a sign that the picture is live).
- No sound (DVI only). Not HDMI: no data islands, no info frames. A monitor that wants HDMI signalling may show a different picture or none (**U**).

## The five modes (one bitstream each: each needs its own PLL setting; B2 loads them in the order 2, 3, 0, 1, 4: F-7)
| Mode | Active | Raster | Pixel clock | Serial clock | Line | Frame | PLL (27 MHz x FBDIV / IDIV) |
|---|---|---|---|---|---|---|---|
| 0 | 640 x 480 | 896 x 524 | 28.200 MHz | 141.000 | 31.473 kHz | 60.06 Hz | 47 / 9 |
| 1 | 720 x 480 | 896 x 524 | 28.200 MHz | 141.000 | 31.473 kHz | 60.06 Hz | 47 / 9 |
| 2 | 640 x 480 | 800 x 525 (standard) | 25.200 MHz | 126.000 | 31.500 kHz | 60.00 Hz | 14 / 3 |
| 3 | 720 x 480 | 858 x 525 (standard) | 27.000 MHz | 135.000 | 31.469 kHz | 59.94 Hz | 5 / 1 |
| 4 | 640 x 480 | 896 x 524 | 28.224 MHz | 141.120 | 31.500 kHz | 60.11 Hz | two in a row: 14 / 5 (75.6 MHz), then 28 / 15 |

- Modes 0 and 1 are the study's 896 x 524 raster (C: the video-out options table in `docs/FPGA_ARCHITECTURE.md`, lines 490-491: 640 or 720 active in it). Modes 2 and 3 are standard timings, for comparison on the same screen: if 2 and 3 work and 0 and 1 do not, the raster is what the monitor refuses (that is what B2 is for). The standard porch and sync values are the usual published ones (**C**, not checked against the standards here).
- **I (ours, not from the Technical Manual or the study):** where the sync pulses sit in the 896-clock line (mode 0: 56 front porch, 96 sync, 104 back porch; mode 1: 16, 62, 98) and in the 524-line frame (10, 2, 32). Syncs are negative, as in 640 x 480 and 480p. The real SCLD's sync positions are not used. **Review fix:** vsync now changes at the start of a line's hsync (as CEA-861 draws it) and no longer at the start of the line; the line counts are unchanged (the test's per-line check passes and the pictures are byte-identical to before).
- **Modes 0 and 1 are not exactly 28.224 MHz.** One rPLL from 27 MHz cannot make 141.12 MHz (the nearest is 141.000: 28.200 MHz, 60.06 Hz instead of 60.11 Hz; the screen says so). **Mode 4 is mode 0 at exactly 28.224 MHz** with both rPLLs in a row (27 x 14 / 5 = 75.6 MHz with a 5.4 MHz phase detector, then x 28 / 15 = 141.12 MHz with 5.04 MHz; the first one's VCO is 604.8 MHz, ODIV 8, the second's 564.48 MHz, ODIV 4). One rPLL's output may feed the other: NextNano does it on this board (`nextnano.md`; decision F-9, **C**). Gowin accepts the cascade and its timing report shows 75.597 and 141.123 MHz (**V**: the report, not a measurement). Whether mode 4 locks on the board is for B2 (**U**). The machine's own clock scheme (F5) is not decided here (F-9: provisional, Fable first).
- **Phase-detector input.** Modes 0 and 1 use IDIV 9, so the phase detector sees 27 / 9 = 3.0 MHz. Gowin's tools accepted it; the datasheet's minimum for the rPLL was not looked up (**U**; modes 2, 3 and the cascade's stages use 9.0, 27 and 5.4 / 5.04 MHz). If the board shows modes 0 and 1 not locking, this is the first suspect.
- **Warning on every build, until the F1b follow-up part (2026-12-19):** Gowin reported "Invalid parameterized value 'GW2A-18'(DEVICE)" for every rPLL (PA1003) and used its default. **Decision F-16: DEVICE is now "GW2AR-18C" in every rPLL (here and in the SDRAM tester). All six builds (modes 0 to 4 and the ELVDS build) were redone once with Gowin: the warning is gone, the PLL frequencies in the timing reports are the same as before (141.004, 141.004, 125.992, 135.007 and 141.123 MHz for the serial clock, with 75.597 MHz in the middle of mode 4), the logic figures and Fmax in the tables below are the same, and the bitstreams are bit for bit the same as before except the created-time line of the file (V: how it was compared: the six `.fs` files of the builds made on 2026-12-19 at 18:05 (with the warning) were kept and compared with the ones made at 00:11 (without it) after removing the one line that starts with `//Created Time:` from both; all six pairs were identical. The old files were kept in the session's scratch folder, not in the repository, so the comparison cannot be repeated from the repository; the sha256 of each current `.fs` with that line removed (`grep -v 'Created Time' out/fpga/build/tp_mN/impl/pnr/tp_mN.fs | sha256sum`) is, mode 0: `d0c54e177a7a60dfc2ab0117f36502b1b797a73b7203b532f7bfa3bf24467f24`, mode 1: `087dce9309bfeb215da39aa201e67667bafa559e0a17f78b85eb1c3bc539d59a`, mode 2: `3e27e3440d654abaa5ffd75048893e6a251bca72a2e7094ff44b12eb78188980`, mode 3: `7eff31fe54a60cd83e603b35f636d7f48fb972fdaaf026dec20a0c76d4127e59`, mode 4: `b6e4fedbf59e8b7bfbd4e4a8076732cbb6508256f2e4543872ea31784633d17d`, mode 2 ELVDS: `78228563e9704ee27b803fdd0493fd0d2a39329dbf13d65c1d24198cfb804f87`). So the string changes nothing the tool builds from, and the bitstreams that B2 loaded are the ones these builds make (the first B2 results below were seen on the builds before F-16).** `tp-golden.json` did not change.
- **60.06 Hz** (this build) and **60.11 Hz** (the study) differ by 0.05 Hz: a monitor that accepts one will accept the other unless it measures very tightly (**U**).

## ELVDS build (decision F-8)
`node fpga/build/build.mjs tp 2 --elvds` builds mode 2 with ELVDS_OBUF and LVCMOS33D (Gowin only: the open packer refuses ELVDS on pins 33-40). The first run failed on the pin file (a second constraint for each n port: Gowin assigns the n pin itself, CT1000); the second built, with p on 33, 35, 37, 39 and n on 34, 36, 38, 40 as in the TLVDS case (**V**: Gowin's pin report). Default stays TLVDS. B2 loads mode 2 with TLVDS first and the ELVDS one only if a screen that shows other HDMI sources stays dark.

## Simulation (V)
`tests/fpga-tp.mjs` (unit `fpga-tp`, about 4 s once built, Verilator 5.055). It reads only the TMDS words, as a monitor would.
- The TMDS encoder alone: 400,000 random data and control words decode back to what went in; all 256 data values seen; the running disparity stays within 10.
- Each mode, four whole frames: every line has the right length, sync width, back and front porch and active width; every frame has the right number of active lines, front porch, sync lines and back porch; the three channels agree on data or control; green and red carry control code 0 during blanking; running disparity at most 8 on each channel; colour bars, grey ramp, one-pixel lines, checker and white frame at the right places; the text box holds only black and white; frames differ only inside the text box (the counter), by 28 pixels; the frame hash equals the hash of the picture that was looked at.
- The pictures were looked at once (`out/fpga/tp/mode0.png` to `mode4.png` made from the bench's frames): text readable, bars, ramp, lines and checker in place. Those five hashes are in `fpga/sim/tp-golden.json`.
- The test also checks that tp_top's second rPLL carries the FCLKIN string `modes.mjs` works out (a string cannot come from the generated macros).
- **Not simulated:** the PLL, CLKDIV, OSER10 and TLVDS_OBUF (Gowin primitives): the bench stops at the 10-bit words. The bit order out of OSER10 (D0 first, as TMDS needs) is **I** from Gowin's and NextNano's usage.

## Synthesis (V, one run each, `node fpga/build/build.mjs tp N`, commit 82e2e7f)
Gowin EDA 1.9.11.03, GowinSynthesis, place and route, bitstream written (not loaded). Open flow: Yosys 0.72+25 `synth_gowin`, nextpnr-himbaechel (seed 1, asked for 27 MHz), gowin_pack (a bitstream was written; not loaded). The text RAM is now 32 rows (for the SDRAM tester's longer report), which cost 3 registers and a few cells.

| Mode | Gowin logic cells | LUT | ALU | Registers | Slices (CLS) | Block RAM | Gowin Fmax of the pixel clock (needed) | Setup / hold violations |
|---|---|---|---|---|---|---|---|---|
| 0 | 802 | 606 | 196 | 221 | 478 of 10,368 | 2 of 46 (font ROM, text RAM) | 78.67 MHz (28.2) | 0 / 0 |
| 1 | 819 | 617 | 202 | 221 | 495 | 2 | 79.33 MHz (28.2) | 0 / 0 |
| 2 | 789 | 593 | 196 | 221 | 473 | 2 | 80.24 MHz (25.2) | 0 / 0 |
| 3 | 835 | 633 | 202 | 221 | 490 | 2 | 79.05 MHz (27.0) | 0 / 0 |
| 4 | 787 | 591 | 196 | 221 | 474 | 2 | 71.61 MHz (28.224) | 0 / 0 |

| Mode | Open flow: LUT1-4 | MUX2 | ALU | Registers | nextpnr Fmax of the pixel clock |
|---|---|---|---|---|---|
| 0 | 661 | 91 | 480 | 250 | 45.03 MHz |
| 1 | 719 | 126 | 492 | 250 | 45.68 MHz |
| 2 | 707 | 143 | 478 | 250 | 48.09 MHz |
| 3 | 674 | 92 | 511 | 250 | 42.96 MHz |
| 4 | 666 | 95 | 480 | 250 | 45.71 MHz |

Mode 2 with ELVDS: Gowin only (the open packer refuses ELVDS here); 789 logic cells, 221 registers, Fmax 80.24 MHz, 0 / 0 violations.

- About 4% of the chip. The two tools count ALUs differently (466 against 189), as in `cores.md`; budget with Gowin's.
- The serial clock (141 MHz) has no timing paths in either report: it only clocks the OSER10 cells inside the I/O logic. So **whether 141 MHz is met is not shown by these reports**; Gowin gives the OSER10 a rated maximum that was not looked up (**U**). NextNano's 135 MHz HDMI clock is the only evidence of a working serial clock on this chip (`nextnano.md`).
- Gowin warns once: PR1014, `clk27` is not on a dedicated clock pin: it reaches the PLL through general routing (pin 4 is the board's crystal pin; the PLL input pin is as the board has it). Seen in the earlier F1 runs too; its effect on PLL jitter is **U**.
- 6 LEDs: lock and a frame heartbeat. Their polarity (active low assumed, from Sipeed's examples) is **U**.

## Open points (written in `fpga/QUESTIONS.md`)
Q1 to Q5 are decided (`DECISIONS.md` F-7 to F-11); the open ones are B2's: which modes each screen shows, whether mode 4 locks, TLVDS or ELVDS, whether the one-pixel frame is whole, whether the picture is steady in every mode.

## B2 on a board: first results (2026-12-19, owner looking at one monitor; one run each, **V** by eye)
The Tang Nano 20K arrived and was loaded from this computer with openFPGALoader (SRAM only, not flash). One monitor, one cable, **one screen only**: other screens are not tried.
| Mode | Result |
|---|---|
| 2 (640 x 480, standard, TLVDS) | Picture as described; the text box read line 31.500 kHz, frame 60.00, H 480+16+96+48=800, V 480+10+2+33=525. TLVDS pins, rPLL and OSER10 work on the board. The ELVDS fallback (F-8) was not needed. |
| 3 (720 x 480, standard) | Picture; line 31.469 kHz, frame 59.94, 720 x 480. |
| 0 (640 x 480 in 896 x 524, 28.200 MHz) | Picture, looks the same as mode 2. **The machine's own raster is accepted by this monitor** (risk 2 of the study: yes for this screen only). The 3.0 MHz phase-detector input of modes 0 and 1 locked. |
| 1 (720 x 480 in 896 x 524) | Picture, as mode 0. |
| 4 (28.224 MHz, both rPLLs in a row) | **Does not lock cleanly:** the picture shows, but the lower part of it waves. So the cascade works only roughly: one rPLL feeding the other at these settings gives an unstable clock on this board. Not diagnosed (jitter of the first stage's output feeding the second is a guess, **U**). Input for the Fable decision on the machine clock (F-9): the one-rPLL 28.200 MHz is the default that works. |
Not checked: the monitor's own report of the mode it sees, the exact picture detail, a second screen, 60.06 versus 60.11 Hz on a screen that measures tightly, the colour accuracy, any longer run (drift over minutes).

## F6 part 3: the three tone test patterns (2026-12-19, builder; Gowin, one run each from a clean tree, commit b7797c5)
`node fpga/build/build.mjs tp 2 --hdmi`, `tp 3 --hdmi`, `tp 5 --hdmi` (macro HDMI_AUDIO; `ts_hdmi` in place of the three encoders, `ts_tone` making 44,100 samples a second from the pixel clock). **0 setup, 0 hold violations in all three (V).** The DVI builds of the same modes were rebuilt from the same tree and are **bit for bit the same bitstreams as before** (everything after the created-time header equal, V), so the DVI path is unchanged.
| Build | Logic cells | Registers | Block RAM | clk_pix Fmax | DVI build, same mode (cells, regs, Fmax) |
|---|---|---|---|---|---|
| tp_m2_hdmi (640 x 480, 25.2 MHz) | 1,488 (1,230 LUT, 210 ALU, 8 RAM16) | 685 | 2 | 82.5 MHz (13 levels) | 789, 221, 80.2 MHz |
| tp_m3_hdmi (720 x 480, 27.0 MHz) | 1,528 | 690 | 2 | 79.8 MHz (12) | 835, 221, 79.1 MHz |
| tp_m5_hdmi (machine timing, 28.224 MHz, with the clock-test report) | 2,977 | 2,697 | 2 | 69.6 MHz (7) | 2,314, 2,233, 74.3 MHz |
The measured cost of `ts_hdmi` plus `ts_tone` (HDMI build minus DVI build): **+699, +693 and +663 logic cells, +464 registers in each** (the encoder trial of the Gowin section of `tangnano20k.md` gave about +1,135 cells without the tone and the folded outputs: the three encoders it contains are in the DVI figure already, and the throwaway top there counted differently; this difference is the better figure). So the addition is **about 660 to 700 cells, 460 registers, 0 block RAM here, but this is not the cost of HDMI sound** (there the module builds to 567 cells because the tone's samples are mostly constant bits; the machine build measures +1,337 cells and +725 registers, above the brief's guess 600 to 900: `tangnano20k.md`). **Mode 3 note for the screen:** the picture's blacks and whites may clip (VIC 2 is a CEA format, read as limited-range RGB; ours is full range).
**Pictures looked at (decoded from the words, `out/fpga/tphdmi/mode*.png`, not on a screen):** modes 2 and 3 show the usual pattern with the sync row reading "HDMI, SOUND" and one more row "HDMI SOUND LOW=LEFT HIGH=RIGHT" under the frame counter (the brief's longer wording does not fit 32 characters); mode 5 shows the clock rows as before. Unit `fpga-tp-hdmi` (3 s warm after 13 s of builds): every mode 3 whole frames, every check of the decode with the mode's VIC and CTS, the samples equal the tone computed in Node (SEG 440), strobes exactly floor(clocks x NUM / DEN) (2,940, 2,942, 2,934 in the runs), UR 0, OV 0; golden hashes h2, h3, h5 in `fpga/sim/tp-golden.json`; planted NUM 8 fails the strobe count and the sample rate.
**What the owner should see and hear (the orchestrator loads; `openFPGALoader -b tangnano20k FILE`):** each file shows the usual test pattern for its mode (colour bars at the top, grey ramp, one-pixel lines, checker, RGB ramps, text box with the frame counter and, in modes 2 and 3, the extra HDMI row) and plays, over the HDMI cable, **a low beep (441 Hz) from the LEFT speaker only for one second, a half second of silence, a high beep (882 Hz) from the RIGHT speaker only for one second, a half second of silence, then again, a 3-second cycle** (the tone is a quiet square wave: +/-8192 of 32768). `out/fpga/build/tp_m2_hdmi/impl/pnr/tp_m2_hdmi.fs` (screen should say 640 x 480, 60 Hz), `tp_m3_hdmi/impl/pnr/tp_m3_hdmi.fs` (720 x 480, 59.94 Hz), `tp_m5_hdmi/impl/pnr/tp_m5_hdmi.fs` (the machine's timing, 896 x 524 total, 640 x 480 visible, 60.11 Hz; the clock rows read 28.224 MHz only when the MS5351 is set, as for every mode 5 build). SHA-256 of the three: b504be10db8c3514cbb65b23f72037e2cfcf3ea03d1a78574e4ce218918c66f7, c3fb4256201fb9fdb5917da50f8f4966b0b2bff689bb72a197901939434a8417, ab9dd3e74a00e10ad752627ba941904c4f58a5d7e20c8ea368a39ea30e413031. **The tp builds have no `HD AS ...` report line** (that line is the machine's, part 4); only mode 5 has a serial report (the clock rows, unchanged); the machine's HD line should read `HD AS 44100 ACR 0900 UR 00 OV 00` (AS about 44,102 with the report's gate, F5 part 6 deviation 2). Not loaded: the board was not connected to this computer during part 3.


## Owner listening session, 2026-12-19 (HDMI sound test bitstreams, monitor with speakers)
Mode 2 (640x480): picture and beeps fine. Mode 5 (the machine's own 896x524 timing, VIC 0): picture and beeps fine, single beeps, so the monitor plays sound at the machine's timing. Mode 3 (720x480): picture fine, but the owner heard each note doubled (beep, beep) on both sides, on two loads; not doubled in modes 2 and 5. The sample stream for mode 3 is in order in simulation (fpga-tp-hdmi), so cause unknown: possibly this monitor's handling of CTS 30,000 or of the 480p mode (not tested). Mode 3 is only a control and the machine does not use it, so it is left. The first beep of a cycle sounded longer than the later ones on mode 2 (monitor audio fade-in is a guess). Sides checked (owner, 2026-12-19): the low tone (441 Hz) comes from the left, the high tone (882 Hz) from the right, in the modes tried.

### Machine with HDMI sound (ts_hdmi.fs), owner session 2026-12-19, monitor with speakers
Stock start screen: both copyright lines shown. Hangman loaded from tape (typed `J SS+P SS+P ENTER`, `fpga-tape.mjs --play`): the loading tones came out of the monitor speakers, then Hangman ran with correct picture and sound (owner: 'graphics and sound are correct'). A letter typed through the serial tool (E, ENTER) got the owner's yes (heard or seen as asked). Not tried: the real membrane keyboard (not wired yet), the AY chip (no program tried), long listening for crackle. The serial report did not come back from tools/fpga-read.mjs in this session (no report in 120 s) although fpga-keys.mjs worked and the frame counter advanced; cause not found.
