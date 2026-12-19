# F6 brief: sound over the HDMI cable (for the Sonnet builder)

Written 2026-12-19 by an Opus decider after the owner reversed F-19 question 2 ("no sound over HDMI now"): sound through the HDMI cable is now wanted, because
an end user has a monitor or TV with speakers and nothing rare to buy (F-42's rule), while the board's own speaker socket (J4) is a 1.25 mm 2-pin connector
(PRT_1.25MM_2PIN_VER_DIP in Sipeed's BOM v3921). **This brief is the spec; the decision is F-52 in `DECISIONS.md`.** Where it and older text differ, this brief
wins. Every design choice is made here. A choice that is not here is a design question (`fpga/stuck/F6-<n>.md`), never decided by the builder. No HDL was written
with this brief; nothing in it is measured unless marked V.

Marks: **V** measured (bench, tool report or board; one run, one seed unless said), **D** documented (the HDMI 1.4 specification, June 5 2009, cited as
**HDMI** with section and page; a datasheet), **C** consensus or arithmetic (other working encoders, Linux constants, sums done here), **I** our choice or an
inference, **U** unknown. Sources: **HDMI** = High-Definition Multimedia Interface Specification Version 1.4 (a copy was read for this brief; it is not in the
repo); **HU** = hdl-util/hdmi commit `517e214` (MIT OR Apache-2.0, `~/fpga-src/hdmi-candidates/hdlutil`, read only, untrusted, nothing copied, none of its scripts
run); **NN** = NextNano's `hdmidataencoder.v` (Spirkov, excluded by F-6: read for its ECC form only, nothing copied).

## 0. Rules for this step
- **Do not touch:** `core/`; `fpga/vendor/`; `ts_tmds.v` and `dvi_out.v` (the HDMI words are added around them, the DVI path stays as it ran on the board);
  `docs/FPGA_ARCHITECTURE.md` (the owner's). F5's board RTL changes only where section 5 says (`ts_audio` gains one output port, `ts_doubler` a parameter and
  ports, `ts_report`/`ts_readback` one line, `ts_top` a define). With the define off, every DVI bitstream must stay as it is: the units that cover the changed
  files run once and must pass unchanged.
- Commit with `git commit -m ... -- <your paths>` and push after each part whose tests pass; never `git commit -a`, no force-push, no new branch; if a push is
  rejected, do not pull: report it. Gowin builds run under `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock`.
- **Two strikes** for your own code (`PLAN.md` section 2). Only the impacted tests, once: `node tests/run.mjs --all --jobs 4`. One STATUS line per part.
- **Nothing is loaded into the board by the builder.** The board checks (section 9) are the orchestrator's and the owner's.
- **Independence:** the JS reference (part 0) is written from this brief and the spec facts in section 3, never from the RTL, and the RTL never from the JS.
  They share no code, no table file and no generated include. The JS may not import anything under `fpga/rtl` or `fpga/sim`.

## 1. What F6 builds, and what it does not
HDMI signalling with 2-channel L-PCM sound, added to our own TMDS output: data islands in the horizontal blanking of every line carrying audio sample
packets, audio clock regeneration (ACR) packets, an AVI InfoFrame and an Audio InfoFrame. In the machine it carries the same 44,100 Hz samples that F-48's I2S
sends to the board's MAX98357A (that path is kept unchanged). The output raster stays the machine's 896 x 524 at 28.224 MHz (60.11 Hz) through the line
doubler. Three test-pattern bitstreams with a known tone (modes 2, 3 and 5 with `--hdmi`) let a screen's refusal of the unusual raster be told apart from a
fault of ours. One new report line counts what was sent.

Not F6: a frame buffer or any CEA output raster for the machine (section 2 (3) says why and when it comes back), more than 2 channels, rates other than
44.1 kHz, compressed audio, EDID reading (the DDC lines are not used), CEC, the Source Product Descriptor, Vendor Specific and General Control packets,
AV mute, HDCP, deep colour, a run-time HDMI/DVI switch, the Pi 400 (its own HDMI output carries its sound; not tried, `docs/PI_HARDWARE.md` unchanged).

## 2. The decision in short (F-52)
1. **Our own data-island encoder, Verilog, MIT**, written from the spec facts below; hdl-util is not vendored. hdl-util with sound measured
   **809 logic cells, 574 registers, 0 block RAM** more than the same module as DVI (V, Gowin, `figures/cores.md`); ours is estimated at **600 to 900 cells, 0 block
   RAM** (I). Why ours: our doubler owns the raster and its frame-mark alignment, while `hdmi.sv` owns its own counters and a hard-coded table of CEA timings
   (an 896 x 524 case would be a patch to vendored code); its audio path measures CTS and keeps two 384-bit sample buffers we do not need, because our audio and
   pixel clocks are one source and CTS is a constant; it is SystemVerilog against F-1; its Gowin support is "work in progress" by its README (it builds for our
   chip, V, but has not been seen working on a screen by us, U). The licence would have allowed it (MIT OR Apache-2.0).
2. **Audio format:** 2-channel L-PCM, 16-bit, **44,100 Hz exactly** (the machine clock / 640, F-48), the machine's mono sample in both channels.
   **N = 6272, CTS = 31,360, constant** (C: 128 x 44,100 x 31,360 / 6,272 = 28,224,000; the pixel clock is exactly 640 x fs, so CTS = 5 N for any N). N is the
   table value for 44.1 kHz and the "Other" row (D: HDMI 7.2.3, Table 7-2, p. 123) and inside the rule 128 fs / 1500 <= N <= 128 fs / 300, that is 3,763.2 to
   18,816 (D: HDMI 7.2.1, p. 121; C). **Correction:** "N = 6272, CTS = 28,224 at 28.224 MHz" is wrong: those give 49,000 Hz. 28,224 is the CTS for N = 6,144 at
   48 kHz; with N = 6,272 the table's 28,000 belongs to 25.2 MHz (C, D). ACR packets go out 128 fs / N = 900 times a second (D: HDMI 7.8.2, p. 132), which is
   one every 35 lines exactly (C: 31,500 lines / s / 900).
3. **Output raster for the HDMI build: the machine's own 896 x 524, 28.224 MHz, VIC 0** in the AVI InfoFrame (D: a format that is not a CEA format shall
   have VIC 0, HDMI 8.2.1, p. 136; "HDMI allows any video format timing to be transmitted and displayed", HDMI 6.1, p. 105). **No CEA raster is used for the
   machine,** because (a) no CEA raster can run at the machine's 60.11 Hz from pin 10 through an rPLL: the machine frame is 469,504 = 2^9 x 7 x 131 clocks, the
   CEA totals 800 x 525 = 420,000 and 858 x 525 = 450,450 have no factor 131, and the rPLL's input divider stops at 64 with a phase detector of at least 3 MHz
   (C; DS226 limits as in F-16); (b) a CEA raster at its own 60.00 or 59.94 Hz needs a frame buffer to convert the rate (a frame dropped every 9.1 s or 5.9 s,
   C), which does not fit the block RAM (640 x 240 x 4 bits = 614,400 bits, about 34 blocks; 20 are free, C) and would share the SDRAM's slots with the CPU,
   delay the picture by a frame, and is a design of its own; (c) the line doubler keeps stock timing exact, which R-X was chosen for (F-37). **What the sink
   does with sound on a non-CEA timing is U:** the spec requires sinks to support 640 x 480p and 720 x 480p (D: HDMI 6.2.1, p. 105) and any audio-capable sink
   to accept 2-channel L-PCM at 32, 44.1 and 48 kHz (D: HDMI 7.3, p. 125), but says nothing that obliges a sink to play sound with a VIC-0 timing; that is
   what the three test-pattern controls of section 9 find out on each screen. Blanking is not the problem: our 256-pixel horizontal blanking holds the
   3-packet island of section 4 with 130 pixels to spare (C).
4. **The crossing (F-44's one-way rule):** each new sample is held in `ts_audio`'s register for 640 machine clocks; a toggle made from `frame_tick` crosses
   into `clk_pix` through two registers and an edge detect, and the sample is taken there on that edge. Nothing comes back. Both clocks come from pin 10 at
   the same frequency (V), so the sample rate seen in `clk_pix` is exactly 44,100 Hz and the FIFO never drifts (C).
5. **Where it sits:** step **F6**, after F5, with its own two Opus reviews; F5's follow-ups (monitor look, membrane, speaker) are unaffected. The DVI build
   stays the default until the owner hears the machine on a screen (section 9); then `ts` builds HDMI by default and `ts --dvi` gives the DVI one (part 6).

## 3. Spec facts used (each read in the HDMI 1.4 copy; D unless marked)
| Fact | Where |
|---|---|
| Every Video Data Period and Data Island is preceded by a Preamble of 8 identical control characters; video: CTL0..3 = 1,0,0,0; data island: 1,0,1,0 | 5.2.1.1, Table 5-2, p. 79 |
| "All TMDS Control Periods shall be at least tS,min (12) characters (pixels) long" | 5.2.3.2, p. 81; Table 5-3, p. 80 |
| An Extended Control Period of at least 32 pixels at least every 50 ms | 5.2.1.2, Table 5-4, p. 80 |
| Video Data Period starts with a 2-character Video Leading Guard Band: ch0 0b1011001100, ch1 0b0100110011, ch2 0b1011001100; no trailing guard band | 5.2.2, Table 5-5, p. 80 |
| Data Island: leading guard band (2), packets of 32 pixels, trailing guard band (2); guard bands ch1 and ch2 0b0100110011, ch0 TERC4 0xC-0xF from HSYNC, VSYNC; at least 1 and at most 18 packets; at least one island every two video fields | 5.2.3, Table 5-6, pp. 81-82 |
| In a Data Island, ch0 bits 0 and 1 carry HSYNC and VSYNC, bit 2 the packet header (BCH block 4); ch1 and ch2 all four bits carry BCH blocks 0-3, two bits per pixel each | 5.2.3.1, 5.2.3.4, Figures 5-3, 5-4, pp. 81-83 |
| ECC: BCH(64,56) and BCH(32,24), G(x) = 1 + x^6 + x^7 + x^8 | 5.2.3.5, p. 84 |
| TERC4 table (section 4.6) | 5.4.3, p. 101 |
| Figure 5-3 timing: control >= 4, preamble 8, guard 2, packets 32 each, guard 2, control >= 4, preamble 8, video guard 2 | p. 81 |
| The "58" figure: Table 7-5 assumes 58 TMDS clocks of horizontal blanking are kept for content-protection re-synchronisation; it is an assumption of that informative table, not a rule on islands | 7.3.3, p. 127 |
| ACR packet: HB0 = 0x01, sinks ignore HB1, HB2; four identical subpackets SB0 = 0, SB1-3 = CTS, SB4-6 = N | 5.3.3, Tables 5-10, 5-11, p. 86 |
| Audio sample packet header and subpacket (Tables 5-12, 5-13); even parity per sub-frame | 5.3.4, p. 87 |
| 128 fs = fTMDS N / CTS; N rule; tables 7-1 to 7-3; recommended: integer CTS | 7.2, pp. 120-123 |
| Basic audio 2-ch L-PCM 32 / 44.1 / 48 kHz, 16 bits or more; sinks with audio must accept it; fs within +-1000 ppm of the channel-status rate | 7.3, p. 125 |
| Layout 0: an Audio Sample Packet whenever at least one sample is buffered; jitter at most one line plus one sample period | 7.8.1, p. 131 |
| AVI InfoFrame version 2, length 13, at least once per two fields; VIC 0 for formats not described | 8.2.1, pp. 134-136 |
| Audio InfoFrame version 1, length 10, at least once per two fields; CT, SS, SF = 0 for L-PCM; data byte 3 = 0 | 8.2.2, pp. 138-140 |
| Sinks that take 60 Hz formats support 640 x 480p and 720 x 480p | 6.2.1, p. 105 |

## 4. Exact formats (the RTL and the JS each implement these; neither copies the other)
### 4.1 The line schedule (every line of the frame, active or blank)
Positions are the raster's horizontal counter **at the encoder-input stage** (the clock where `rgb`, `de` and the wire-level syncs enter the encoders);
HA = active width, HT = total. "nact" = the next line is active: `vc < VA - 1 || vc == VT - 1`.
| hc | Period | ch0 | ch1 | ch2 |
|---|---|---|---|---|
| 0 .. HA-1 on active lines | video data | `ts_tmds` (blue, d, syncs) | `ts_tmds` (green) | `ts_tmds` (red) |
| 0 .. HA-1 on blank lines (not active) | control | {vs,hs} | 00 | 00 |
| HA .. HA+3 | control | {c1,c0} = {vs,hs} | 00 | 00 |
| HA+4 .. HA+11 | data-island preamble | {vs,hs} | c0 = 1, c1 = 0 | c0 = 1, c1 = 0 |
| HA+12, HA+13 | island leading guard | TERC4 {1,1,vs,hs} | 0b0100110011 | 0b0100110011 |
| HA+14 .. HA+109 | 3 packets (slot s = (hc-HA-14) >> 5, character k = (hc-HA-14) & 31) | TERC4 {D3, hdr[k], vs, hs} | TERC4 {b3[2k], b2[2k], b1[2k], b0[2k]} | TERC4 {b3[2k+1], b2[2k+1], b1[2k+1], b0[2k+1]} |
| HA+110, HA+111 | island trailing guard | TERC4 {1,1,vs,hs} | 0b0100110011 | 0b0100110011 |
| HA+112 .. HT-11 | control | {vs,hs} | 00 | 00 |
| HT-10 .. HT-3, only if nact | video preamble | {vs,hs} | c0 = 1, c1 = 0 | 00 |
| HT-2, HT-1, only if nact | video leading guard | 0b1011001100 | 0b0100110011 | 0b1011001100 |
Rules: D3 = 0 only on the island's first packet character (s = 0, k = 0), 1 on all others (Figure 5-3; the RTL, ts_hdmi.v, does exactly this: D3 is high and drops only on the island's first packet character, the first packet's first character, as the figure draws it). hdl-util (hdmi.sv, cx != 0) keeps D3 high on every character, so our D3 differs from the one working encoder we read in one character per island; ours is kept as the spec figure draws it. If a screen rejects the --hdmi picture, the bench-only define `D3_ALWAYS1` in ts_hdmi.v (D3 high always, hdl-util's form) is the first thing to try; the JS reference and the units expect the figure's form, so they fail with it, and no build uses it. TERC4 {a,b,c,d} means D3 = a, D2 = b, D1 = c, D0 = d.
"vs, hs" are the wire levels (after polarity) of that clock. A raster needs HT - HA >= 126 (checked at elaboration by a generate-if that instantiates an undefined module when it fails, so the build stops; no `$fatal`).
Islands overlap the horizontal sync pulse in the machine's raster (island 652-751 with its guard bands, sync 696-791): allowed, HSYNC travels in ch0 D0 (D). Each line then has a
control period of 12 before the island, at least 134 after it in the machine's raster (so in the machine's raster and in mode 2 every line also holds an Extended Control Period; 'every line' holds only there: in mode 3 the 138-character blanking leaves 26 after the island, and its 43 blank lines give one every frame, which is what HDMI 5.2.1.2 / Table 5-4 asks for, one every 50 ms, so this is not a deviation from the spec), and 12 before
active (C). The machine: HA 640, HT 896, VA 480, VT 524; test pattern mode 2: 640 / 800 / 480 / 525; mode 3: 720 / 858 / 480 / 525; mode 5: as the machine.

### 4.2 What each slot carries (the packet is chosen and latched at hc = HA+13+32s, one clock before it starts)
- **Which samples count (the rule for the FIFO):** a strobe at clock t counts for packets chosen at any later clock (t+1 or after), never for one chosen at t or before; the bench writes each strobe's (frame, vc, hc) to a list and the JS uses that list to say which samples each packet may hold (k = min(count, 4), oldest first).
- **Slot 0: an Audio Sample Packet** with k = min(FIFO count, 4) samples, oldest first in subpackets 0..k-1. If k = 0: a null packet, and the underrun count
  goes up by 1. (In the machine 1 or 2 samples arrive per line, 7 in every 5 lines, so k is never 0: C.)
- **Slot 1: an ACR packet** on lines where the line counter `acr_ln` is 0, else null. `acr_ln` counts 0..34 and wraps, advanced at hc = HT-1 of every line,
  cleared by reset. (900 a second in the machine, C.)
- **Slot 2:** the AVI InfoFrame on the line vc = VA, the Audio InfoFrame on vc = VA+1, else null.

### 4.3 Packet bytes (HB = header bytes, SB / PB = body bytes; bit 0 of each byte is sent first)
| Packet | HB0 HB1 HB2 | Body |
|---|---|---|
| Null | 00 00 00 | all 0 |
| ACR | 01 00 00 | each of the 4 subpackets: SB0 00, SB1 {0000, CTS[19:16]}, SB2 CTS[15:8], SB3 CTS[7:0], SB4 {0000, N[19:16]}, SB5 N[15:8], SB6 N[7:0]; machine: 00 00 7A 80 00 18 80 |
| Audio sample | 02, {000, layout 0, present[3:0]}, {B[3:0], flat 0000} | subpacket i < k: SB0 00, SB1 s[7:0], SB2 s[15:8] (left: L.12-L.27 = the 16 bits, L.4-L.11 = 0), SB3 00, SB4, SB5 the right sample the same way, SB6 = {PR, CR, UR 0, VR 0, PL, CL, UL 0, VL 0}; subpackets i >= k all 0 and present[i] = 0 |
| AVI InfoFrame | 82 02 0D | PB0 checksum, PB1 02 (RGB, no active-format info, no bars, S = underscanned), PB2 18 (no colorimetry, 4:3, R = same as picture), PB3 80 (IT content, Q = default), PB4 VIC, PB5-PB27 00 |
| Audio InfoFrame | 84 01 0A | PB0 checksum, PB1 01 (CT 0 = refer to stream, CC 1 = 2 channels), PB2-PB27 00 (SF, SS 0; CA 00 = front left, front right) |
PB0-PB6 are subpacket 0's SB0-SB6, PB7-PB13 subpacket 1's, PB14-PB20 subpacket 2's, PB21-PB27 subpacket 3's (HDMI 5.2.3.4). Checksum: the byte that makes
(HB0 + HB1 + HB2 + PB0 + ... + PB27) mod 256 = 0. Values: AVI VIC 0 **D5**, VIC 1 **D4**, VIC 2 **D3**; Audio InfoFrame **70** (C, computed for this brief).
VIC: machine and test-pattern mode 5: **0**; mode 2 (640 x 480, 25.2 MHz, 60.00 Hz): **1**; mode 3 (720 x 480, 27.000 MHz, 59.94 Hz): **2** (its timing is CEA's:
16 / 62 / 60 and 9 / 6 / 30, `modes.mjs`).

### 4.4 Channel status, B bit, parity
A frame counter f (0..191) counts samples sent; subpacket i of a packet carries frame (f + i) mod 192; after the packet f advances by k mod 192. B.i = 1 when
that frame is 0. The channel status bit of a frame is bit f of a 192-bit block, **all 0 except: bit 2 = 1 (no copyright asserted), bit 20 = 1 for left /
bit 21 = 1 for right (channel number 1 and 2), bit 33 = 1 (word length 16 of a 20-bit maximum)**; so bit 0 consumer, bit 1 L-PCM, bits 24-27 = 0000 (44.1 kHz),
bits 28-29 = 00 (clock level II) (C: IEC 60958-3 as the Linux constants `IEC958_AES0_CON_NOT_COPYRIGHT`, `IEC958_AES2_CON_CHANNEL`, `IEC958_AES3_CON_FS_44100`,
`IEC958_AES4_CON_WORDLEN_20_16` give it; HU's `audio_sample_packet.sv` builds the same block). V = 0 (valid), U = 0. P = even parity over the 24 sample bits,
V, U and C of that sub-frame, so with V = U = 0 and 8 zero bits, PL = XOR of the left sample's 16 bits and CL.

### 4.5 ECC (BCH), bit order
Block 4 = the 24 header bits (HB0 bit 0 first ... HB2 bit 7) then 8 parity bits; blocks 0-3 = subpacket i's 56 bits (SB0 bit 0 first ... SB6 bit 7) then 8
parity bits. Parity: start at 0; for each data bit b in sending order: f = e[0] XOR b; e = e >> 1; if f, e = e XOR 0x83. The parity is sent e[0] first.
Equivalently (the JS route): the remainder of D(x) x^8 divided by G(x) = x^8 + x^7 + x^6 + 1, where the first data bit sent is the highest power, sent
highest power first. Character k of a packet carries header bit k (k = 0..23) or parity bit k-24 on ch0 D2, and block i's bits 2k on ch1 Di and 2k+1 on ch2 Di.
(C: this form, HU's right-shift form with 0x83 and NN's left-shift form with 0xC1 give the same sent bits on 2,000 random blocks, checked for this brief, and
both encoders work with screens by their authors' reports.) The RTL may compute the parity bit by bit as the packet goes out or all at once at the latch;
the test checks only the bits sent.
**Hand vectors (C, computed three ways for this brief):** header ECC: ACR 01 00 00 -> **4A**; AVI 82 02 0D -> **E4**; Audio InfoFrame 84 01 0A -> **4A**;
audio sample with one sample, no B (02 01 00) -> **65**; null -> 00. Subpacket ECC: the machine's ACR subpacket 00 00 7A 80 00 18 80 -> **83**; AVI VIC 0
subpacket 0 (D5 02 18 80 00 00 00) -> **52**; Audio InfoFrame subpacket 0 (70 01 00 00 00 00 00) -> **7D**.

### 4.6 TERC4 (HDMI 5.4.3, q[9:0], q[0] sent first, as `ts_tmds`'s words)
0: 1010011100, 1: 1001100011, 2: 1011100100, 3: 1011100010, 4: 0101110001, 5: 0100011110, 6: 0110001110, 7: 0100111100, 8: 1011001100, 9: 0100111001,
A: 0110011100, B: 1011000110, C: 1010001110, D: 1001110001, E: 0101100011, F: 1011000011.

### 4.7 Encoder pipeline
`ts_hdmi` takes the encoder-input-stage signals and gives its three 10-bit words **one clock later, like `ts_tmds`**: the three `ts_tmds` instances inside it
get `rgb`, `de` and the control bits of section 4.1 (ch0 {vs,hs}; ch1, ch2 the preamble bits), and a registered selector chooses, per channel, the
`ts_tmds` word (video data and control) or the registered guard-band or TERC4 word. So the doubler's and the test pattern's latency do not change, and in video
periods the words are exactly `ts_tmds`'s.

### 4.8 The report line (machine, after the AUD line; 32 characters)
`HD AS 44100 ACR 0900 UR 00 OV 00` in the HDMI build, `HD OFF` (padded) in the DVI build. AS = samples put into packets in the last second, ACR = ACR packets
in the last second (both counted like RD and WR, between falls of the crystal's gate of 27,001,000 clocks, so AS reads about 44,102 like AUD: C, F5 part 6
deviation 2), UR = slot-0 islands with an empty FIFO since reset, OV = samples dropped on a full FIFO since reset (2 hex digits each, stopping at FF). The
counters live in `clk_pix` and reach the report the way SLIP does.

## 5. Files (ours, MIT, Verilog, one module a file)
| File | Module | What | Part |
|---|---|---|---|
| `fpga/hdmi-ref.mjs` | (JS) | the reference: packets, ECC by division, TERC4, the expected word stream of whole lines, a decoder | 0 |
| `fpga/rtl/ts_hdmi.v` | `ts_hdmi` | the schedule of 4.1, the packets of 4.2-4.5, a 4-entry FIFO of stereo samples (4 x 32 bits, registers or RAM16), counters, three `ts_tmds`, the selector | 1 |
| `fpga/rtl/ts_hdmi_xs.v` | `ts_hdmi_xs` | the sample crossing of 2 (4) | 2 |
| `fpga/rtl/ts_tone.v` | `ts_tone` | the test pattern's tone (part 3) | 3 |
| `fpga/rtl/board/ts_doubler.v` | (changed) | parameter `HDMI` (0 default): with 1, counters delayed 2 clocks to the encoder stage and `ts_hdmi` in place of the three `ts_tmds`; ports `smp_stb`, `smp` (clk_pix side), the counters | 2 |
| `fpga/rtl/board/ts_audio.v` | (changed) | one output port `smp_o` = its `smp` register | 2 |
| `fpga/rtl/ts_screen.v`, `tp_core.v` | (changed) | parameter `HDMI`: counters delayed 4 clocks, `ts_hdmi` and `ts_tone` | 3 |
| `ts_report`, `ts_readback`, `gen-board.mjs` template | (changed) | the HD line (section 4.8) | 4 |
| `ts_top.v`, `tp_top.v`, `tpc_top.v`, `build.mjs` | (changed) | define `HDMI_AUDIO` from `--hdmi`; names `ts_hdmi`, `tp_m2_hdmi`, `tp_m3_hdmi`, `tp_m5_hdmi` | 3, 4 |

## 6. Parts, in order (commit and push each when its tests pass)
### Part 0. The JS reference (no RTL)
`fpga/hdmi-ref.mjs` exports: `packetBytes(kind, args)` (null, ACR, audio, AVI, AIF as 3 + 28 bytes), `bch(bits)` by polynomial long division,
`terc4(nibble)` from its own copy of the table typed from section 4.6, `expectedLine(params, vc, packets)` (the 3 x HT words of one line from section 4.1),
`decode(words)` (a state machine driven by the 8-character preamble, never a word-by-word sort: TERC4 0x8 equals the video guard band word on channels 0 and 2, and the island guard word equals the video guard word on channel 1, so a character is read by the period the preamble announced; it classifies the 4 control tokens, the two guard bands, TERC4, video; returns periods, packets with their bytes and a syndrome
check, video pixels by the DVI algorithm). **Unit `fpga-hdmi-ref`** (Node, a few seconds): the eight hand vectors of 4.5 and the four checksums of 4.3; every TERC4
code distinct, none equal to a control token, each with at most 5 transitions (HDMI 5.2.1.2, p. 79); `decode(expectedLine(...))` gives back the packets it was
given for 1,000 random packets; **planted:** one flipped bit in a packet makes the syndrome check fail at that packet and block; a wrong TERC4 entry (4 and 5 swapped in the encoder's copy of the table only, the decoder keeping the true one) makes the round trip fail; an AVI InfoFrame with its checksum off by one makes the checksum check fail.

### Part 1. `ts_hdmi` alone
Ports: `clk, rst, hc[11:0], vc[11:0], de, hs, vs, rgb[23:0], smp_stb, smp_l[15:0], smp_r[15:0]`; outputs `tmds_r, tmds_g, tmds_b` and running totals `n_smp`,
`n_acr` (32 bits), `n_ur`, `n_ov` (8 bits, saturating); parameters `HA, HT, VA, VT, VIC, N, CTS`. `rst` clears the FIFO, `acr_ln`, the frame counter f and the totals.
**Unit `fpga-hdmi`** (Verilator bench `fpga/sim/hdmi/hdmi_bench.cpp` with the machine raster: its own counters as `ts_doubler`'s, wire-level negative syncs, a
colour pattern, a strobe every 640 clocks with samples left = n, right = 0x8000 ^ n for sample n; 3 whole frames; the bench writes every 10-bit word of the three
channels to a file; the Node side decodes with part 0 only):
1. Every word equals `expectedLine` for its line (the reference is fed the bench's list of strobes (frame, vc, hc) and applies 4.2 itself, including the rule that a strobe at clock t counts for packets chosen at t+1 or later); the first difference is printed
   (line, hc, channel, expected, got) and fails the unit.
2. From the decode alone: every control period >= 12 characters; an Extended Control Period (>= 32) on every line; every island 3 packets with both guard
   bands; every packet's 5 syndromes 0; AVI once a frame on line 480 with checksum 0 and VIC 0; Audio InfoFrame once a frame on line 481; ACR every 35 lines with
   N 6272 and CTS 31360; the audio samples come out in order, none lost or repeated, left and right as sent; B set exactly once every 192 frames; channel status
   bits as 4.4; parity even; UR 0, OV 0; in video periods the words equal those of three plain `ts_tmds` fed the same inputs in the bench (the picture path is
   unchanged).
3. The same with modes 2 and 3's rasters and VIC (one frame each): items 1 and 2 hold (HT - HA 160 and 138), with CTS 28,000 for mode 2 and 30,000 for mode 3 (the fixed CTS 31,360 is for the machine mode only); the Extended Control Period check is once per frame in mode 3 (HDMI 5.2.1.2 asks one every 50 ms; mode 3's 138-character blanking has 26 control characters after the island, the blank lines have long ones), per line in the others (not a spec deviation: Table 5-4 asks one every 50 ms; the check requires at least one per frame and fails if two are more than 50 ms apart).
4. **Planted:** a bench switch flips one bit of the ACR subpacket in frame 2: the unit must report the syndrome failure at that packet (and pass only because
   it expects it); a second switch drops one strobe: the sample-order check must find the gap; a third, bench-only `` `ifdef PLANT_ACR `` in `ts_hdmi` (compiled only for this run, absent from every build) flips one bit in the ACR packet; and an AVI checksum off by one (in the JS reference and in the bench's expectation) must be reported by the checksum check. The unit passes only because it expects each failure.
**FPGA note.** In the FPGA: counters and compares, a 4 x 32 FIFO, a few hundred bits of packet registers, 5 ECC generators, three TERC4 tables of 16 x 10, a
selector; all in `clk_pix`. Outside: the HDMI socket (already wired). Timing: 28.224 MHz (HU's whole HDMI reached 88.0 MHz alone, V). Unknown: screens.
Guess: 600 to 900 cells, 0 block RAM (I; HU 809, V).

### Part 2. The crossing and the doubler with HDMI
`ts_hdmi_xs`: in `clk_mach` a toggle `tg <= tg ^ frame_tick`; in `clk_pix` three registers on `tg`, `stb = s2 ^ s3`, and on `stb` the 16-bit `smp_o` is
copied into a `clk_pix` register, presented with a one-clock `smp_stb` (left = right = that sample). `ts_doubler` with `HDMI = 1`: `hc`, `vc` delayed 2 clocks
to the encoder stage, `ts_hdmi` (HA 640, HT 896, VA 480, VT 524, VIC 0, N 6272, CTS 31360) with `rst` = a registered `!runp || !synced` in place of the three encoders (`synced` is a new output of the doubler: 1 once the first frame mark has set its counters after a load or a machine reset, 0 while they sit at (0,0), and `ts_hdmi` stays in reset until then, so `frame_tick` strobes before the first mark and after `mrp` fill nothing; the first packet is then chosen 649 clocks after the release and the first sample arrives within 643 clocks, so UR stays 0 and OV stays 0 after every boot and every reset; the bench checks both after a load and after a reset in the middle of a run). Add `smp_o` to
`ts_audio`. Update the crossing list of `F5_BRIEF.md` section 3 with this one line (`clk_mach` -> `clk_pix`: the sample, held 640 clocks, with a toggle through
two registers).
**Unit `fpga-board-hdmi`** (the F5 video bench with the doubler at `HDMI = 1`, boot 3 frames and 2 of `modes`, `clk_pix` at phases 0, 3/8 and 7/8; the samples
come from a bench counter in `clk_mach` every 640 clocks instead of `ts_audio`, through `ts_hdmi_xs`): the decoded frames equal the JS window frames with
every row twice (as `fpga-board-video` test 1); SLIP 0; every sample arrives once, in order, at every phase; UR 0, OV 0; part 1's checks 2 on the stream.
**Planted:** a bench switch makes the counter source change its sample 8 clocks after the toggle instead of with it, once (a change 2 clocks after the toggle is still captured correctly at every phase, so it proves nothing): the sample taken is then n-1 repeated and sample n is missing, and the integrity check must flag both (the unit passes only because it expects the failure). **`fpga-board-audio`
and `fpga-board-video` run once** (changed files) and pass unchanged.
**Mid-step Opus review after part 2** (section 10).

### Part 3. The test pattern with sound (the screen controls)
`ts_tone` in `clk_pix`: a strobe from a fraction NUM / DEN of the pixel clock (an accumulator adds NUM each clock; at DEN or more it subtracts DEN and strobes),
and a 3-segment sequence counted in samples (SEG = 44,100, a parameter the bench shortens): samples 0 to SEG-1 left = +8192 / -8192 square, period 100
samples (441 Hz), right 0; SEG to 1.5 SEG-1 silence; 1.5 SEG to 2.5 SEG-1 right = square of period 50 (882 Hz), left 0; 2.5 SEG to 3 SEG-1 silence; repeat.
Per mode (one new field `hdmi` in `modes.mjs`; `gen.mjs` writes the macros): **mode 2:** NUM 7, DEN 4,000 (25.2 MHz), VIC 1, CTS 28,000; **mode 3:** NUM 49,
DEN 30,000 (27.000 MHz), VIC 2, CTS 30,000; **mode 5:** NUM 1, DEN 640 (28.224 MHz), VIC 0, CTS 31,360; N 6272 in all (D: Table 7-2's 25.2 and 27 MHz
rows; C for 28.224; each NUM / DEN gives exactly 44,100 a second: C). Mode 3 note: VIC 2 is a CEA format, for which HDMI 6.6 says limited-range RGB, while the AVI of 4.3 sends full-range RGB with Q = 0 (default); a screen will clip blacks and whites in mode 3, so colours differ from the DVI build in mode 3: this is expected, and 9.2 tells the owner so (mode 3 stays in the controls, the first of the two choices). In modes 2 and 3 the text box gets one line `HDMI SOUND: LOW BEEP LEFT, HIGH RIGHT` in
place of the first blank line (only with `--hdmi`); mode 5's clock rows stay as they are.
**Unit `fpga-tp-hdmi`** (the `fpga-tp` bench with `HDMI = 1`, SEG = 440, modes 2, 3, 5, two frames each; SEG 441 would give fractional 661.5 and 1102.5 boundaries; at SEG 440 one whole tone sequence is 1,320 samples, about 1.8 frames; the square wave's first half-period is +8192): the decoded pictures hash to the `tp-golden.json` values of the same modes; part 1's checks 2 with each mode's VIC and CTS; the decoded
samples equal the tone sequence computed in Node from the same rule; the strobe count over a whole number of DEN periods is exact. Planted: NUM 8 in mode 2
must fail the sample-rate check.
**Builds (one Gowin run each):** `node fpga/build/build.mjs tp 2 --hdmi`, `tp 3 --hdmi`, `tp 5 --hdmi`: 0 setup and 0 hold violations; logic cells and
`clk_pix` Fmax into `figures/test-pattern.md` next to the DVI builds' figures (the difference is the measured cost of `ts_hdmi` plus `ts_tone`).

### Part 4. The machine with HDMI sound
`ts_top`: under `HDMI_AUDIO`, `ts_doubler #(.HDMI(1))`, `ts_hdmi_xs` from `ts_audio`'s `frame_tick` and `smp_o`, the counters into the report (the HD line).
**Unit:** `fpga-board-report` gains the HD line (both builds' text) and runs once. **Build:** `node fpga/build/build.mjs ts --hdmi` (`out/fpga/build/ts_hdmi`),
one Gowin run: 0 setup and 0 hold violations with nothing relaxed; `iobcheck` as F5 (116 of 117, the 117th constant); block RAM 26 of 46; logic cells, registers
and every clock's Fmax into `figures/tangnano20k.md` beside the F5 figures. A failing path gets one fix (pipelining); a second failure is a strike: stop and
report; never a relaxed constraint. The DVI `ts` build is rebuilt once and must give the same figures as before (the define off changes nothing).

### Part 5. Step end
Docs from the builder's report (orchestrator): `figures/tangnano20k.md`, `FPGA_OVERVIEW.md`, `HANDOFF_FPGA.md`, STATUS. `CREDITS.md` is unchanged (nothing
is reused). **End Opus review** (section 10). Then the board checks of section 9.

### Part 6. After the owner hears the machine (small, only if 9.2 passes)
`build.mjs`: `ts` builds HDMI, `ts --dvi` the DVI one; `tp` modes unchanged; the report line and the docs say which is the default. One commit.

## 7. Units for `tests/run.mjs`
`HDMI_HDL = ['fpga/rtl/ts_hdmi.v', 'fpga/rtl/ts_hdmi_xs.v', 'fpga/rtl/ts_tone.v', 'fpga/rtl/ts_tmds.v', 'fpga/hdmi-ref.mjs', 'fpga/sim/hdmi']`
```
'fpga-hdmi-ref':   test(['fpga/hdmi-ref.mjs'], ['ref'], 'fpga-hdmi'),
'fpga-hdmi':       test(HDMI_HDL, ['unit'], 'fpga-hdmi'),
'fpga-board-hdmi': test([...BOARD_HDL, ...HDMI_HDL], ['hdmi'], 'fpga-board'),
'fpga-tp-hdmi':    test([...TP_HDL, ...HDMI_HDL], ['hdmi'], 'fpga-tp'),
```
(`TP_HDL` = whatever list `fpga-tp` uses today.) Each exits 77 (NOT RUN) when Verilator is missing. Under 30 s warm each; split before shortening runs.
Before editing `tests/run.mjs` run `git status tests/run.mjs`.

## 8. Budget: resources and timing
| | Logic cells | Registers | Block RAM | Mark |
|---|---|---|---|---|
| F5's machine (`ts`) | 7,257 to 7,344 | 4,009 | 26 of 46 | V |
| `ts_hdmi` + crossing + report line | 600 to 900 | 400 to 600 | 0 | I (hdl-util's HDMI-with-sound difference: 809 cells, 574 registers, 0 block RAM, V) |
| **`ts_hdmi` build** | **about 7,900 to 8,250 of 20,736** | about 4,500 | **26** | I |
The spare for new hardware falls from about 7,000 to about 6,200 cells of the 14,400 usable (C), against the study's invented blocks at 6,000 to 8,800 (so
the HDMI sound costs roughly one small device's room). **Timing:** all new logic is in `clk_pix` at 28.224 MHz, which reaches 87.5 MHz in F5's build (V); the
serial clock 141.12 MHz drives only the four OSER10 and is unchanged; `clk_sd`'s 1.174 ns worst slack is the place a bigger design can hurt through placement
(I), which part 4's report shows. The test-pattern builds are about 800 cells plus the same addition.

## 9. Board checks and the owner's one task
### 9.1 Orchestrator alone (serial, no screen needed)
Load `out/fpga/build/ts_hdmi/impl/pnr/ts_hdmi.fs`, `node tools/fpga-read.mjs --machine`. Pass: everything of F5 B4 check 1 as before (CLOCK OK, SLIP 0000,
LATE 0000 ...), **the HD line: AS within 2 of AUD (about 44,102), ACR 0900 (+-1), UR 00, OV 00**, the CRC equal to the DVI build's copyright CRC (the picture path
is unchanged), and after 10 minutes UR and OV still 00.
### 9.2 The owner (one sitting, plain words; the orchestrator loads, the owner looks and listens)
Use a monitor with built-in speakers or a TV that plays sound from a laptop or console over HDMI; volume up, not muted, its audio input set to HDMI if it has
such a menu. The orchestrator loads four bitstreams in this order and the owner says for each: **picture yes/no, sound yes/no, which side, what the screen's
info button says (resolution and Hz)**.
1. `tp_m2_hdmi` (640 x 480, a standard mode): expect the test pattern and a low beep on the left, then a high beep on the right, every 3 seconds.
2. `tp_m3_hdmi` (720 x 480, a standard mode): the same. Tell the owner first: the picture's colours may differ from the DVI build here (a CEA format is read as limited-range RGB, ours is full range, so blacks and whites may clip); this is expected, not a fault.
3. `tp_m5_hdmi` (the machine's own timing): the same.
4. `ts_hdmi` (the machine): the copyright screen; the orchestrator sends a tape with `node tools/fpga-tape.mjs out/programs/hangman/hangman.tap --play` and the
   owner should hear the loading tones from the screen's speakers (the board's own speaker, if one is fitted, plays too).
**Reading it (orchestrator):** 4 plays: **F6 passes on that screen**; part 6 is done. 1 and 2 play but 3 and 4 are silent with a picture: **this screen will not
play sound with the machine's timing**; tell the owner in one line and ask the values question: keep sound on the board's amplifier for this screen, try
another screen or TV, or have Opus design a standard-timing output through a frame buffer (the picture one frame late and one frame dropped every 6 to 9
seconds; not designed, its cost unknown). Nothing plays anywhere, pictures shown: first the screen's own settings (speakers present, input audio = HDMI,
volume); if another HDMI source plays sound on the same input and ours does not, a stuck page for Opus with the bench evidence. A `--hdmi` bitstream shows no
picture where the DVI build of the same mode did (B2, V): the screen refuses our HDMI signalling: stuck page for Opus; the DVI builds stay the default.
Left and right swapped, or a beep on both sides: a fault of ours (channel order), stuck page.

## 10. Reviews (a fresh Opus each; nobody reruns passed tests)
**Mid-step, after part 2:** (1) the JS reference against section 3's spec facts and this brief, line by line, and that it shares nothing with the RTL; (2) the
schedule of 4.1 in the RTL and the decode's control-period and guard checks; (3) the ECC bit order and the hand vectors; (4) channel status, B, parity; (5) the
crossing against F-44's rule and the crossing list; (6) the planted runs really fail without their expectation. **End, after part 5:** parts 3-4 the same way;
the Gowin reports (violations, nothing relaxed, the `ts` DVI figures unchanged); the owner task still one sitting.

## 11. Open risks, and who decides
- **Screens and sound at VIC 0 (U):** the main risk; section 9.2 measures it per screen. The fallback (a frame buffer and a CEA raster) is an owner values
  question first, then an Opus design; not part of F6.
- **TVs and the 896 x 524 picture itself (U):** risk 2 of the study is still open for TVs with or without sound (two monitors accepted it as DVI, V). If TVs
  refuse it, the same frame-buffer route answers both.
- **DVI-only monitors** given the HDMI build may lose the line sync during islands, since islands overlap the sync pulse and carry it as TERC4 (I): the DVI
  build stays available (part 6 keeps `--dvi`).
- **Placement:** `clk_sd` slack after adding about 800 cells (part 4, one fix then a strike).
- **The owner's screen may not have speakers** (U): ask first (the question in the report to the owner).

## 12. Out of scope (in one place)
`core/`; a frame buffer or CEA raster for the machine; EDID, CEC, HDCP; more channels or other rates; AV mute; a run-time switch; the Pi 400; vendored HDMI code.
