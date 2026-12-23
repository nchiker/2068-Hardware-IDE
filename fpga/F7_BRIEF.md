# F7 brief: ROM sets from the SD card and over serial (for the Sonnet builder)

Written 2026-12-20 by the Opus designer A1 from `docs/RUNBOOK_FPGA_ADVANCED.md` (F-54 to F-58, step F7). **This brief is the spec.** The runbook's F-55 and F-56
are the goal; this brief makes every choice they leave open at bit level (section 2, recorded as F-59 to F-65 in `DECISIONS.md`). Where this brief and older
text differ, this brief wins and says so. A choice that is not here is a design question (`fpga/stuck/F7-<n>.md`), never decided by the builder. No HDL was
written with this brief; nothing in it is measured unless marked V. **Reviewed 2026-12-20 by a fresh Opus (`fpga/F7_BRIEF_REVIEW.md`, 5 blockers, 12
important, 18 minor); every finding is applied in this text.** **Amended 2026-12-20 by F-73 (stuck page `fpga/stuck/F7-1.md`): the first boot program
measured 5,275 bytes (V) against the 4,096 written here, so the boot ROM is 6,144 bytes in 3 block RAMs; every limit, test, budget and figure below says so.**

Marks: **V** measured (bench, tool report or board; one run, one seed unless said), **D** documented (a specification, datasheet or manual), **C** consensus or
arithmetic (other projects, emulators, sums done here), **I** our choice or an inference, **U** unknown. Sources: **SDS** = SD Physical Layer Simplified
Specification (SPI mode chapter; the facts in section 3 are from the designer's knowledge of it, **not re-read for this brief**: part 1 cites the section of each
from a copy, or changes its mark to C if no copy is reachable); **FAT** = Microsoft's FAT specification (fatgen103), same caveat; **TM** = the Technical Manual;
**NN** = NextNano (`~/fpga-src/NextNano`, read only, untrusted, nothing copied, nothing run).

## 0. Rules for this step
- **Do not touch:** `core/` (a stop); `fpga/vendor/`; `docs/FPGA_ARCHITECTURE.md`; `~/Projects/LeapNext` and `~/2068-Leap` (read only: `fpga-load.mjs` and
  `fpga-card.mjs` may read `~/Projects/LeapNext/out/build/` when told to, never write there). F4's stock RTL changes in one place only (part 3: the outside-port
  interface, 2.2); its units `fpga-stock-*` then run once and must pass unchanged. F5/F6 board RTL changes only where section 5 says.
- Commit with `git commit -m ... -- <your paths>` and push to `main` after each part whose tests pass; never `git commit -a`, no force-push, no new branch; a
  rejected push is reported, not pulled. On `index.lock` wait 30 s and retry. End commit messages with the attribution line the orchestrator gives you.
- Every Gowin build and every step-end unit: `flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock <cmd>`. Every board session:
  `flock -w 1800 /home/charlie.day/Projects/2068-Hardware-IDE/out/.board.lock <cmd>`.
- **Two strikes** (`PLAN.md` section 2). Only the impacted tests, once: `node tests/run.mjs --all --jobs 4`. Nobody reruns what passed. A difference between the
  HDL machine and the JS machine that is not a fault in your HDL or bench is a result: stuck page, stop that line, Opus classifies it.
- **Board work is yours in part 5**, under the runbook's section 6 rules only: `openFPGALoader -b tangnano20k <file>.fs` into RAM, the `tools/fpga-*.mjs`
  tools; **never** a flash option, the BL616 console (Ctrl+X), any `clk` command, USB reset tricks, or writing to an SD card. The runbook's board stop rule
  holds (section 5: `CLOCK BAD`, a load that fails twice, or no serial answer: no more board work tonight).
- **Docs:** one STATUS line per part in your report (the orchestrator edits `docs/STATUS.md`). Whenever you measure something (part 3's Gowin trial, part 5's
  build and board checks, part 6) you update `docs/FPGA_OVERVIEW.md` and `docs/HANDOFF_FPGA.md` in the same part (runbook rule); check `git status` on them
  first and commit only your own hunks' files when no one else has them open. **Sizing rule (F-66, `PLAN.md` 7b, owner):** measured Gowin cells, registers,
  block RAM and slack go **only** into the F7 row of the Steps table in `fpga/figures/budget-by-module.md`, in the same commit as the part that measured them;
  `f7-rom-sets.md`, `FPGA_OVERVIEW.md` and `HANDOFF_FPGA.md` link to that row and do not copy its numbers; any estimate quoted keeps its mark (I).
- **Independence:** the reference is never the side under test. The FAT images are made by system tools (`mkfs.fat`, `sfdisk`, `mmd`, `mcopy`, `mdel`,
  `mshowfat`; look in `/usr/sbin` too); if one is missing the unit exits 77 and you stop that part and report it; **never write a FAT writer of our own**. The
  bytes in bank 2 are checked against the files themselves. The JS boot bench (part 2) and the C++ SD model (part 1) share no code with each other or with the
  RTL; neither imports anything under `fpga/rtl`. The JS machine (`core/`, used from outside) is the reference for every trace.

## 1. What F7 builds, and what it does not
F-55 and F-56: the machine's own T80 starts in **boot mode** and runs our boot program from 3 block RAMs (F-73). With no card it hands over to Classic (block RAM) at
once, as the published bitstream does now. With a card holding `ROMS/`, it shows a menu on the stock screen, copies the chosen set into **SDRAM bank 2**, sets
the ROM map, closes boot mode with a one-way latch and resets the machine into the set. A set's HOME and EXROM are then read from bank 2 through F-46's CPU
read path. Without a card, developer frames on the serial pins write images into bank 2 while the machine is held in reset (`tools/fpga-load.mjs`). The report
gains three lines (the ROM set, the image counter, pin 71's own frames). Tools: `fpga-load.mjs`, `fpga-card.mjs` (lays out a `ROMS/` folder in a directory).

Not F7: the bank switch `$32` and command banks shown in slot 1 (F8; F7 only stores the banks and their count), the register part `$00-$0F`, `VIDEO.ROM` and
`SCREEN0-2.BIN` (pages reserved, files ignored), writing to the card, storage `c:`, exFAT, GPT, long file names, SD 4-bit mode, CMD18 in the boot program,
a FAT reader in logic, card detect, LeapNext running (it needs SCLD 2), the S1 long press on the board (owner's morning task), publishing anything, any change to
`core/`.

## 2. Decisions made in this brief (F-59 to F-65)
### 2.1 Boot mode, the one-way latch, the boot ROM (F-59)
- **States** in `ts_romctl` (clk_mach), `st[1:0]`: **0 BOOT** (latch open), **1 RUN** (latch closed), **2 HOLD** (serial load: machine held in reset).
- **Registers:** `boot_open` (= st is BOOT), `home_sd`, `ex_sd` (map), `banks[7:0]`, `name[63:0]` (8 ASCII bytes, first character in bits 63:56), `src[1:0]`
  (0 BRAM, 1 SD, 2 SERIAL), `menu_asked`, the bank-2 write address `wa[23:0]` (bank-2 byte address = `wa[20:0]`), the image counter (`img_t[1:0]`: 0 `-`, 1 H, 2 E,
  3 B; `img_len[20:0]` saturating; `img_sum[15:0]`; `img_err[7:0]` saturating).
- **Not reset by `mrst`:** every register above changes only by the events of this section (power-on, menu entry, hand-over, HOLD, serial start, the boot
  ports, the image frames). The machine's reset (`mrst`: S1 short press, frame 81, the 1 ms pulses) resets the machine and `ts_spi`, never `ts_romctl`'s
  registers; otherwise an S1 press would reopen the latch and the hand-over's reset would clear the image counter that is read after it.
- **Power-on** (FPGA configuration; initial values, parameter `BOOT0` = 1 on the board): st BOOT, `home_sd` 0, `ex_sd` 0, `banks` 0, `name` = 8 spaces, `src`
  BRAM, `menu_asked` 0, image counter cleared. The machine starts after F5's clock check as now (no extra reset).
- **Menu entry** (S1 held 2 s or more, released; or developer frame `57 AB 8B`, from any state): the same values as power-on except `menu_asked` = 1; then a
  1 ms machine reset (`rst_pulse`, 28,224 clocks).
- **Hand-over** (boot program writes `$A5` to port `$C5` while BOOT): st RUN, `menu_asked` 0, `src` = SD if `home_sd | ex_sd | banks != 0` else BRAM; 1 ms reset.
  The map registers were written by the boot program before (2.2); they are not checked by the logic (the boot program checked the file sizes; I).
- **HOLD:** frame `57 AB 87 t` from any state: st HOLD (the machine is held in reset for as long as st is HOLD). **Serial start** (frame 89, 2.6) in HOLD: st RUN,
  `src` SERIAL, map, banks and name from the frame, then a 1 ms reset. Frame 8B in HOLD: menu entry.
- **One-way:** only the hand-over and the serial start close the latch; only power-on, the S1 long press and frame 8B open it. Nothing a 2068 program can do
  opens it. S1 short press and frame 81 reset the machine in the same state and set (as now; in BOOT the boot program starts again).
- **The machine reset:** `mrst` in `ts_top` becomes `!(run && ready) || s1 || dev_rst || rst_pulse || hold` (F5's 1 ms reset, unchanged in form). It resets CPU,
  SCLD, AY, ports and `ts_spi` (CS released); the SDRAM keeps its contents and refresh (F-43). FRAMES restarts at every machine reset (2.7), so "frame 199" is
  counted from the hand-over. RESETS counts every rise of `mrst`, whatever the cause (hand-over, menu, serial start included).
- **Boot ROM (F-73):** 6,144 bytes (3 block RAMs of the GW2A's 2K x 8), `ts_bootrom`, filled at build time by `$readmemh` from `out/fpga/boot/boot.hex`. While
  BOOT, every HOME read (`ext_addr[16] = 0`, `ext_addr[14] = 0`: `$0000-$3FFF` with `$F4` clear) reads the boot ROM at offset `ext_addr[12:0]`, mirrored every 8K:
  block `ext_addr[12:11]` (0, 1, 2), and block 2 again when `ext_addr[12:11]` = 3 (offsets `$1800-$1FFF` read the bytes of `$1000-$17FF`), so every address
  gives a defined byte. Gowin must report 3 block RAMs for it (part 3); if it infers 4, the module is written once as three 2K x 8 arrays chosen by
  `ext_addr[12:11]`; still 4: stuck page. Read like
  `ts_rom24k` (address taken at the edge that ends the ext_rd tick, byte held). EXROM and DOCK reads, the display RAM and RAM `$8000-$FFFF` are as stock in
  every state. The interrupt (IM 1 at `$0038`) and every vector are in the boot ROM while BOOT.
- **The state at hand-over equals F5's power-on state, except what T80's reset does not touch.** The boot program writes only display RAM (`$4000-$7FFF`:
  screen, buffers, stack) and never `$8000-$FFFF`; just before the hand-over it disables interrupts, clears all 16K of display RAM to 0 (no stack use after
  that) and sets BC, DE, HL, IX, IY, BC', DE' and HL' to 0 (4.5 step 6). The reset clears the machine (CPU control registers, SCLD, AY, ports, video and
  interrupt counters). **T80's reset does not clear its register file** (`T80_Reg`: BC, DE, HL, IX, IY and the alternates have no reset; `T80.vhd` resets PC
  to 0, SP to `FFFF`, A, F, A', F' to `FF`, and I, R, IFF, IM and the EXX selector to 0), which is why the boot program zeroes them: then the HDL machine after the hand-over is F5's bitstream at
  power-on (register file 0, I: Gowin initialises it to 0). **The JS machine differs from both in AF'** (`core/z80.js`: all registers 0 at creation, AF' 0;
  T80's reset: AF' `FFFF`); F3-F5 benches never saw this because every trace start loads the JS registers into T80 (`load_regs`, F3 4.4). So every BOOT_RUN
  trace bench does the same at the hand-over: at the first row after the hand-over's reset it reads T80's registers, **checks** that BC, DE, HL, IX, IY, BC',
  DE', HL' are 0 (a failure names the register), loads the JS machine's first-record registers as every trace start does, and only then compares. With that,
  the HDL bench and the JS machine (all RAM 0 at power-on, `core/memory.js`) start from the same state, and the trace from hand-over equals the stock trace
  (C). On the board, `$8000-$FFFF` holds whatever the SDRAM held, as in F5.
- **`--ram bram` build:** no loader (`BOOT0` = 0: starts in RUN with Classic, `name` = `CLASSIC `, `src` BRAM); it is a bring-up fallback only.

### 2.2 Boot ports and the outside-port interface (F-60)
**Outside-port interface on `ts_machine` (the one change to F4's RTL):** outputs `io_wr` (one tick: `ts_ports`' write strobe, exposed as `wr_strobe_o`),
`io_addr[7:0]` (= `a[7:0]`), `io_wdata[7:0]` (= `cpu_do`); inputs `xio_sel`, `xio_q[7:0]`: while `xio_sel` is 1 during an IORQ+RD row, the CPU's data input
takes `xio_q` instead of `ts_ports`' byte (`port_byte_eff = xio_sel ? xio_q : port_byte`). `xio_sel` is combinational from `io_addr` and the claimant's state.
With `xio_sel` tied 0 the machine is exactly F4's (every bench ties it 0 unless it tests it). F8 reuses this interface for its ports.

**Boot ports** (decoded by `ts_romctl` on the low byte only while st is BOOT; all odd). **Why nothing stock changes:** in the HDL, odd ports other than `$FF`
(read and write) and `$F5` (write) have no effect and read `$FF` (`ts_ports.v`); in the JS machine the I/O claims are `$F4`, `$F5`, `$F6`, `$FF`, the even ports
and `$27`/`$2F` (`core/memory.js`, `scld.js`, `keyboard.js`, `sound.js`, `hwregs.js`), so `$C1-$CF` are free in the I/O space (V, read). (`docs/HARDWARE_CONTROL.md`'s
register table lists the registers behind `$27`/`$2F`, not ports: register numbers `$C0-$CF` are not affected.) No read has a side effect. The FPGA machine
has no expansion bus; if a later board exposes the 2068 bus, `$C1`, `$C3`, `$C9`, `$CB` match the Technical Manual's printer decode `1XXXX0XX`, in boot mode only
(information, not a change).
| Port | Write | Read (claimed: `xio_sel` 1) |
|---|---|---|
| `$C1` | SPI: send this byte (ignored while BUSY) | SPI: the last byte received |
| `$C3` | SPI control: bit 0 CS (1 = card selected, pin 81 low), bit 1 FAST (1 = 7.056 MHz, 0 = 392 kHz); other bits 0; written only while BUSY is 0 (the JS bench fails a run that does otherwise) | `{BUSY, 5'b0, FAST, CS}` |
| `$C5` | command: `$A5` = hand-over; `$C0` = clear the image counter (`img_t` `-`, len, sum, err 0); other values ignored | parts fitted, byte 1: the bits of the machine's register `$04` this bitstream fits (`HARDWARE_CONTROL.md`: bit 0 memory, 1 new video, 2 more sound, 3 new keyboard, 4 DMA, 5 Raspberry Pi, 6 `*` commands, 7 storage); parameter `FIT0`, **`$00` in F7** |
| `$C7` | ROM map: bit 0 `home_sd`, bit 1 `ex_sd`; other bits must be 0 (ignored) | boot info: bit 0 `menu_asked`; other bits 0 |
| `$C9` | `banks` (0-248; a larger value is stored as written; the boot program never writes one) | parts fitted, byte 2: bit 0 network (as register `$05` bit 0), bit 1 speed above 1x (ours, boot mode only: `$04-$07` have no speed bit, `$09` says it); parameter `FIT1`, **`$00` in F7** |
| `$CB` | name: `name <= {name[55:0], byte}` (the boot program writes 8 bytes, first character first) | not claimed (`$FF`) |
| `$CD` | bank-2 address: `wa <= {wa[15:0], byte}` (three writes: high byte (bits 20:16 in its bits 4:0), middle, low) | not claimed |
| `$CF` | bank-2 data: one write of this byte at `wa[20:0]`, then `wa` + 1; the image counter counts it | not claimed |

### 2.3 The SPI master `ts_spi` (F-61)
- SPI mode 0 (SCK idles low; MOSI changes on falling edges, set up before the first rising edge; MISO taken on rising edges), MSB first, 8 bits a transfer, all in
  clk_mach. Half period `HALF` = 2 clocks when FAST (SCK 7.056 MHz), 36 clocks otherwise (392 kHz). A transfer is 16 half periods: **32 clocks (4 T-states) fast,
  576 clocks (72 T-states) slow**; BUSY is high from the write's clock to the end.
- Sequence: on a `$C1` write with BUSY low: `sh <= byte`, MOSI = byte bit 7, BUSY 1; low half (HALF clocks, SCK 0); SCK 1; high half (HALF clocks): at its last
  clock `rx <= {rx[6:0], miso_r}`; SCK 0 and MOSI = the next bit; after the 8th high half SCK 0, MOSI 1, BUSY 0, `rdata <= rx`. Idle: SCK 0, MOSI 1.
- `miso_r` is MISO taken every clock by one input register with no enable and no reset. The card changes MISO after our SCK falls (its output delay, C: at most
  14 ns at default speed); we take it at least one clock (35 ns) after the rising edge and before the next falling edge, so one register is enough (C).
- CS: pin 81 = NOT CS bit. `mrst` clears CS, FAST and BUSY (an abandoned transfer stops; SCK 0).
- Pins (part 0 checks them): **CS 81, MOSI 82, SCK 83, MISO 84** (C: NN `source/nextNano.cst` lines 36-46 read by the designer 2026-12-20: `SD_SCK` 83, `SD_MOSI`
  82, `SD_CS` 81, `SD_MISO` 84; NN also drives `SD_D1` 85 and `SD_D2` 80 as outputs held high, which we cannot: they are our membrane columns D3 and D2 with
  pull-ups, so they idle high as NN's do; a pressed key pulls one low, which a card in SPI mode ignores, C). Outputs from registers, `IO_TYPE=LVCMOS33`,
  `DRIVE=8`; MISO `PULL_MODE=UP` (no card reads `$FF`). I/O-cell packing of these registers is not required (7 MHz); record what Gowin did.

### 2.4 Bank 2, the ROM reads, the write guard (F-62)
- **Bank-2 map** (2 MB = 256 pages of 8K; byte address b[20:0] = row b[20:10], column b[9:2], lane b[1:0], as bank 1's tape): pages **0-1 HOME** (b `0x000000`),
  **2 EXROM** (`0x004000`), **3-4 VIDEO.ROM** (reserved), **5-7 SCREEN0-2** (reserved), **8-255 command banks 0-247** (bank n at `(8 + n) x 0x2000`; BANKS.BIN
  starts at `0x010000`). F8 addresses command bank n as `{n + 8, offset[12:0]}`.
- **ROM reads from bank 2:** in RUN, a HOME read with `home_sd` 1, or an EXROM read (`ext_addr[16] = 0`, `ext_addr[14] = 1`) with `ex_sd` 1, goes to the port as
  a **CPU read of bank 2 at b = `{6'b0, ext_addr[14:0]}`** (HOME `$0000-$3FFF` -> b `0x0000-0x3FFF`, EXROM -> `0x4000-0x5FFF`); the byte comes back in `ram_q` exactly
  as a RAM read: requested at phase 0 of the RD row, in `rd_q` at SDRAM clock 16, taken at 24 (F-46, V for RAM in F5). `ts_board_mem` registers, at the ext_rd
  edge, which source the byte comes from (BRAM ROM, boot ROM, SDRAM) and muxes `ext_rdata` from it. Everything else in F-46 is unchanged; its sentence "ROM reads
  never reach the port" now reads "ROM reads reach the port only for a region from bank 2". RD and LATE count those reads too.
- **Why the slot rule still holds (C):** every SDRAM CPU read is requested in the T-state of a memory read, memory cycles are at least 3 T-states apart, so no two
  slots in a row are lost, as for RAM; the next memory read after a write (memory or port) is at least 2 T-states after the write's T-state, so the posted write's
  job (go at clock 30, idle at 42 = clock 10 of the next T-state) never delays a read. The refresh gap bound (704 clocks) stands; the bench measures it.
- **Port changes (`ts_sdram_port`):** the machine side computes the job's fields in **machine-domain registers** (`c_bank_m[1:0]`, `c_row_m[10:0]`, `c_col_m[7:0]`,
  `c_lane_m[1:0]`, write byte) at the request edge, so the SDRAM side only copies ready-made fields as it does now (keep new logic off the clk_sd paths: the
  worst slack before F7 is 1.338 ns, V). New inputs: `rd_sd` (this read goes to the SDRAM), `rd_b2` and `a2[20:0]` (bank-2 read address), `w2_wr`, `w2_addr[20:0]`,
  `w2_data[7:0]` (bank-2 write). `rq_rd <= ext_rd && rd_sd`; `rq_wr <= (ext_wr && ext_addr[16]) || w2_wr`; a write from `ext_wr` is **always bank 0**.
- **Bank-2 writes** use the CPU write path (posted, F-46). Sources: the boot program's `$CF` writes (their strobe is at phase 6 of the OUT's R3 row, the same
  position as a memory write; the next memory read is at least 2 T-states later) and the serial image bytes in HOLD (machine in reset; `ts_romctl` issues at most
  one `w2_wr` every 8 machine clocks, so a write never meets an untaken one: a job is 12 SDRAM clocks = 3 machine clocks). The two never overlap (BOOT vs HOLD).
- **Write guard (three locks, no comparator):** (1) the boot ports, `$CF` included, are decoded only in BOOT; (2) image and start frames are taken only in HOLD;
  (3) `ext_wr` goes to bank 0 only, and `ts_mem` never emits `ext_wr` for a ROM chunk (stock: ROM addresses ignore writes). So in RUN nothing writes bank 2.

### 2.5 The boot program, card rules and menu (F-63; exact formats in section 4)
`fpga/boot/boot.asm` (ours, MIT, sjasmplus, plain documented Z80: no undocumented instructions, no IX/IY-prefixed `INC`/`DEC` of BC or DE (T80's DD/FD bug,
F-19 (a)), IM 1 only). At most 6,144 bytes including its font (F-73): 64 characters (ASCII `$20-$5F`) x 8 bytes = 512 bytes, made by `fpga/build/boot.mjs` from the same
glyph table as `ts_font.v` (`fpga/gen.mjs`, ours: add `export` to the table if needed; the units that cover `gen.mjs` run once). Glyph row k (0-6) is pixel line
k + 1 of the cell, glyph bits 4..0 at pixel bits 6..2; line 0 blank. Lower-case letters are printed as upper case; other characters outside `$20-$5F` as `?`.
FAT16: included only if its code is under 300 bytes **and** the image stays at or under 6,144 bytes (measured from the sjasmplus listing); otherwise FAT32 only,
written in the part 2 report and the FPGA note (a measured threshold, not a design choice). **If the image is over 6,144 bytes even without FAT16:** stop
the part and write a stuck page with the listing's size per module; Opus decides (the builder cuts no string, feature or check). Flow, card rules and menu:
section 4.5-4.7.

### 2.6 Serial image frames, menu return, S1 long press (F-64)
- Frames (on pin 70 and pin 71, each pin its own parser as F-47; bytes at 115200 8N1; a gap over 2 ms drops a frame; formats exact in 4.2): `87` select an image
  and hold, `88` image bytes, `89` start, `8B` menu. `8A` and `8C`-`8F` stay unused (an unknown type drops the frame and counts ERR, as now).
- `ts_keyframe` reuses its buffered, summed frame (82's) for 88 and 89 and delivers the bytes on its byte port with a destination code `dst[1:0]`: 0 tape (82),
  1 image (88), 2 start (89). 87 delivers a one-clock event with `t`; 8B an event. `ts_keys` passes `dst` with the bytes and the events of either pin (pin 70 first).
- **While a frame is delivered the parser ignores input** (its SDEL state comes before `in_valid`, as for 82 today). At one bank-2 write per 8 machine clocks
  plus the handshake, 255 bytes take about 2,550 clocks, longer than one byte at 115,200 baud (2,450 clocks; C), so a frame sent right after another loses its
  first byte and with it the whole frame. **So `fpga-load.mjs` sends a frame, then waits its transmission time plus `--gap` ms (default 4) before the next**,
  exactly as `fpga-tape.mjs` does (its `--gap`). The logic is not changed for this.
- **Where a fault is counted:** frame-level faults (a gap over 2 ms, a framing error, an unknown type, n = 0, 87 with a bad `t`) count in ERR (`err_cnt`, the
  KEYS line) as now, and in E71 when on pin 71; a bad sum of an 88 or 89 frame and every refusal of a well-formed 88 or 89 (outside HOLD, past the image's end,
  89 with n other than 10, bad m or b) count in IERR (`img_err`) only, never in ERR or TAPE ERR; a bad sum of 82 stays TAPE ERR (`ts_keyframe` routes its
  bad-sum pulse by the frame's type).
- **The tool compares, the logic does not.** `fpga-load.mjs` sends one image, reads the report's IMG line, compares LEN and SUM with the file, resends that image
  once if they differ (as `fpga-tape.mjs`), then the next image, then the start frame, then reads the ROM line. The logic checks only: frames 88/89 only in HOLD;
  an image byte past its image's end is dropped (ends: HOME `0x004000`, EXROM `0x006000`, BANKS `0x200000`); in 89, `m[7:2]` must be 0 and `b <= 248`.
  Each refusal adds 1 to `img_err`. (I: one image counter instead of three, and no length checker in logic, saves about 100 cells; the boot program checks
  file sizes from the directory, the tool checks the serial route.)
- **S1 (`ts_board_rst`, clk27):** the press length is counted (saturating at parameter `LONG` clocks, 54,000,000 = 2.000 s on the board; benches set it small,
  and `fpga-board-report` checks that `ts_top` passes 54,000,000). On release: at least `LONG` -> `s1_menu` (a 1 ms level, crossed into clk_mach through two
  registers like `s1_rst`); 20 ms (`DEB`) to under `LONG` -> the reset as now (today's reset already comes on release). Never both.

### 2.7 Report lines (F-65)
Three lines appended after the `HD` line (existing line positions unchanged), 32 characters each, padded with spaces:
```
ROM CLASSIC  BRAM   BANKS 00 S1
IMG - 0000000 SUM 0000 ERR 00
P71 HID 0003 ERR 00
```
- **How they are built (the report's limits, V read in `ts_report.v`, `ts_xfer_m.v`, `gen-board.mjs`):** the template RAM grows from 512 to **1,024 bytes**
  (`tmpl[0:1023]`, `pos` 10 bits; 16 lines x 33 + 1 = 529 bytes; still one block RAM); a field's kind is 2 bits and code 3 is the only free one, so there is
  **one new kind `s`** (code 3, `gen-board.mjs` letter `s`): character k of a field of `chars` characters is byte (chars - 1 - k) of the value, sent as it is
  (ASCII), so one 40-bit source carries up to 5 characters. The machine side supplies ASCII bytes; no other kind is added or changed. Sources (6-bit ids)
  35-46 are new, after HDOV (34): `NAMEA` (name characters 1-4), `NAMEB` (5-8), `SRCA`, `SRCB` (`BRA`+`M  `, `SD `+`   `, `SER`+`IAL`, chosen from `src` on
  the machine side), `BANKS`, `ST`, `IMGT` (`-`, `H`, `E`, `B`, chosen on the machine side), `ILEN`, `ISUM`, `IERR`, `P71`, `E71`; `ts_xfer_m` NM 22 -> 34; fields
  37 -> 49 of 64. The template lines: `ROM @NAMEA(4)@NAMEB(4) @SRCA(3)@SRCB(3) BANKS @BANKS(2) S@ST(1)`, `IMG @IMGT(1) @ILEN(7) SUM @ISUM(4) ERR @IERR(2)`,
  `P71 HID @P71(4) ERR @E71(2)` (kinds: NAMEA, NAMEB, SRCA, SRCB, IMGT `s`; BANKS, ISUM `h`; the rest `d`). `ts_romctl` stores name bytes as written; the boot
  program and `fpga-load.mjs` send only `$20-$5F` (the tool upper-cases and refuses anything else).
- `ROM` line: NAME = the 8 name bytes as characters; SRC = `BRAM`, `SD` or `SERIAL` left-aligned in 6; BANKS two hex digits (`05` for Classic+\*, `07` LeapNext,
  at most `F8`); ST = 0 BOOT, 1 RUN, 2 HOLD.
- `IMG` line: IMGT `-`, `H`, `E`, `B`; ILEN decimal (bytes written to bank 2 since the counter was cleared, by either route: after an SD load it is the whole
  set's total); ISUM their 16-bit sum, hex; IERR decimal, refused frames and bytes (2.6).
- `P71` line: keyboard frames taken from pin 71 alone (`kp1`) and frames dropped on pin 71 alone (`e1`: the frame-level faults of 2.6) (decimal, as HID and ERR). The `KEYS ... HID ... ERR`
  line is unchanged (both pins). In the lean build (`--lean`, no second decoder) P71 reads 0; the ROM and IMG lines stay in the lean build.
- **FRAMES** is cleared while `mrst` is high (it counts frames since the last machine reset: the hand-over, a menu entry, S1, frame 81). CRC is unchanged.

## 3. Spec facts used (marks as said; SDS and FAT facts not re-read, see the header)
| Fact | Mark |
|---|---|
| SPI mode is entered by CMD0 with CS low; before it the host gives at least 74 clocks with CS high (and MOSI high), at least 1 ms after power | D (SDS) |
| Start-up clock 100-400 kHz until initialisation ends; default speed up to 25 MHz after | D (SDS) |
| Command frame 6 bytes: `01` + 6-bit index, 32-bit argument MSB first, CRC7 + stop bit 1. CRC is checked in SPI mode only for CMD0 and CMD8 (CRC off by default); we send correct CRCs on all fixed commands anyway | D (SDS); CRC bytes C (computed for this brief with x^7 + x^3 + 1; CMD0 `95` and CMD8 `87` agree with the values every SD library uses) |
| R1 is one byte, bit 7 = 0; bit 0 idle, bit 2 illegal command, bit 3 CRC error | D (SDS) |
| R1 comes after 0 to 8 bytes of `$FF` (the response time NCR), so it can be the 9th byte read after the command; the boot program polls up to **10** bytes (FatFs's count) | C (elm-chan's SD/MMC notes give 0-8 bytes for SD cards; FatFs `send_cmd` polls 10; the SDS table not re-read) |
| CMD8 (argument `000001AA`) answers R7 = R1 + 4 bytes echoing `01 AA` in the last two; a v1 card answers R1 with bit 2 set (illegal) | D (SDS) |
| ACMD41 = CMD55 then CMD41; argument `40000000` (HCS) for v2 cards, `00000000` for v1; repeat until R1 = `00`; may take up to 1 s | D (SDS) |
| CMD58 answers R3 = R1 + OCR (4 bytes); OCR bit 30 (CCS) 1 = SDHC/SDXC (block addresses), 0 = SDSC (byte addresses) | D (SDS) |
| CMD16 sets the block length (512 for SDSC); CMD17 reads one block: R1, then `$FF` until the data token `FE` (read time-out 100 ms for SDHC), 512 bytes, 2 CRC bytes; an error token `0000xxxx` instead of `FE` means a failed read; CMD18 reads blocks until CMD12 | D (SDS) |
| Card output delay after the SCK edge at default speed: at most 14 ns | C (from memory of the SDS timing table; not used for margins tighter than 20 ns) |
| FAT: sector 0 of a volume (VBR) has the BPB: bytes/sector at `0x0B` (word), sectors/cluster `0x0D`, reserved sectors `0x0E` (word), FAT count `0x10`, root entries `0x11` (word, 0 on FAT32), total sectors 16 `0x13`, FAT size 16 `0x16` (word, 0 on FAT32), total sectors 32 `0x20`, FAT size 32 `0x24` (dword), root cluster `0x2C` (dword); `55 AA` at 510 | D (FAT) |
| FAT type is set by the cluster count only: under 4,085 FAT12, under 65,525 FAT16, else FAT32; FAT32 entries are 28 bits (mask `0x0FFFFFFF`), end of chain at or above `0x0FFFFFF8` (FAT16: `0xFFF8`); data cluster c starts at data_start + (c - 2) x sectors/cluster | D (FAT) |
| Directory entry 32 bytes: 11-byte short name (8 + 3, space padded, upper case), attribute at 11 (`0x10` directory, `0x08` volume label, `0x0F` long-name piece), first cluster high word at `0x14`, low word at `0x1A`, size dword at `0x1C`; first byte `00` = end, `E5` = deleted | D (FAT) |
| MBR: partition 1's type at `0x1C2`, start LBA dword at `0x1C6`; types `0B`/`0C` FAT32, `04`/`06`/`0E` FAT16 | C (consensus; not in fatgen103) |
| Keyboard: port `$FE` with A8-A15 selecting half-rows: A11 (`$F7FE`) keys 1-5 in bits 0-4, A12 (`$EFFE`) 0, 9, 8, 7, 6 in bits 0-4, A8 (`$FEFE`) bit 0 CAPS SHIFT, A14 (`$BFFE`) bit 0 ENTER; 0 = pressed | D (TM 755-766, the Spectrum layout) |
| The PC's arrow keys reach the machine as CAPS SHIFT + 5/6/7/8 (left, down, up, right) | V (read: `app/pc-keyboard.js` lines 61-64, used by `gen-keys.mjs`) |
| Stock screen (mode 0): pixel byte of character row r (0-23), column c, pixel line l (0-7) at `$4000 + ((r & 0x18) << 8) + (l << 8) + ((r & 7) << 5) + c`; attribute at `$5800 + 32 r + c` = FLASH 7, BRIGHT 6, PAPER 5-3, INK 2-0 | D (TM, Spectrum-compatible mode 0) |
| The machine frame: 469,504 machine clocks = 58,688 T-states, 60.115 Hz; the frame interrupt (IM 1) once a frame while `$FF` bit 6 is 0 | C (F-52's figure; F-29) |
| `mkfs.fat` 4.2, `mcopy`/`mmd`/`mdel`/`mshowfat` (mtools 4.0.43) and `sfdisk` are installed on this computer; `mkfs.fat` has `--offset` | V (checked by the designer 2026-12-20) |

## 4. Exact formats
### 4.1 SD commands as the boot program sends them (each: CS low, one `$FF`, the 6 bytes, R1 polled up to 10 bytes, the rest of the answer, CS high, one `$FF`)
| Command | Bytes | Answer expected |
|---|---|---|
| (start) | CS high, FAST 0, 10 x `$FF` (80 clocks) | - |
| CMD0 | `40 00 00 00 00 95` | R1 `01`; up to 10 tries, then **no card** |
| CMD8 | `48 00 00 01 AA 87` | R1 `01` + `xx xx 01 AA` (v2), or R1 with bit 2 set (v1); anything else: **card did not start** |
| CMD55, ACMD41 | `77 00 00 00 00 65`, then `69 40 00 00 00 77` (v2) or `69 00 00 00 00 E5` (v1) | repeat the pair until R1 `00`; after 60 frames (1 s): **card did not start** |
| CMD58 (v2 only) | `7A 00 00 00 00 FD` | R1 `00` + OCR; bit 31 (bit 7 of its first byte, power-up done) must be 1, else **card did not start**; bit 30 (bit 6 of its first byte) = CCS |
| CMD16 (byte-addressed cards only) | `50 00 00 02 00 15` | R1 `00` |
| (then) | FAST 1 | - |
| CMD17 | `51` + address (sector for CCS 1, sector x 512 for CCS 0) + `01` (CRC not checked) | R1 `00`, then `$FF` until `FE` (up to 6 frames = 100 ms; an error token or time-out: **read error**), 512 bytes, 2 bytes ignored |
The whole start-up and the mount up to the menu stop after **120 frames (2 s)** in all: then as "card did not start".

### 4.2 Developer frames (new; F-47's 81-86 unchanged)
| Frame | Bytes | Effect |
|---|---|---|
| select image | `57 AB 87 t` | t = `01` HOME (wa = `0x000000`), `02` EXROM (`0x004000`), `03` BANKS (`0x010000`); other t: dropped, ERR + 1. Enters HOLD (from any state), clears the image counter, `img_t` = t |
| image bytes | `57 AB 88 n d1..dn s` | n 1-255, s = (d1 + ... + dn) mod 256 (exactly 82's form); a bad sum drops the frame (`img_err` + 1, not TAPE ERR); in HOLD each byte is written at wa, wa + 1, counted; a byte at or past the image's end is dropped (`img_err` + 1 once per frame); outside HOLD: dropped, `img_err` + 1. The sender waits the frame's time plus 4 ms before the next frame (2.6) |
| start | `57 AB 89 0A m b c1..c8 s` | n must be 10; m: bit 0 `home_sd`, bit 1 `ex_sd`, other bits 0; b banks 0-248; c1..c8 the name (`$20-$5F`, space padded); s the sum of the 10 bytes. In HOLD with a good sum and good m and b: RUN, `src` SERIAL, 1 ms reset. Otherwise refused, `img_err` + 1, state unchanged |
| menu | `57 AB 8B` | menu entry (2.1) from any state |

### 4.3 The report lines: section 2.7. The tools parse them by their first word.

### 4.4 Card layout and reading limits
- **Volume:** sector 0 is taken as a VBR if byte 0 is `EB` or `E9`, bytes/sector is 512, sectors/cluster is a power of two from 1 to 128, reserved sectors >= 1
  and the FAT count is 1 or 2; otherwise sector 0 must be an MBR (`55 AA` at 510) whose partition 1 has type `0B`/`0C` (or `04`/`06`/`0E` with FAT16) and the VBR
  is at its start LBA. Anything else: **not FAT32**. Only partition 1 is looked at; GPT, exFAT and FAT12 are "not FAT32". Bytes per sector must be 512.
- **FAT32** when FAT size 16 = 0, root entries = 0 and the cluster count >= 65,525 (FAT16 when the cluster count is 4,085 to 65,524 and FAT16 is fitted); the
  cluster count is (total sectors - reserved - FATs x FAT size - root directory sectors) >> log2(sectors/cluster). Sector numbers are 32-bit (cards up to 2 TB).
  Only the first FAT is read; one FAT sector is kept in a buffer and read again only when another is needed. A chain entry of 0, 1, `0x0FFFFFF7` or a cluster
  number past the last cluster: **read error**.
- **Names:** 8.3 short names only, compared as the 11 stored bytes: `ROMS       ` (a directory in the root), each set a directory in `ROMS` (not `.` or `..`),
  files `HOME    ROM`, `EXROM   ROM`, `BANKS   BIN`, `NAME    TXT`, `NEEDS   TXT`, and `DEFAULT TXT` in `ROMS`. Long-name pieces, volume labels and deleted entries
  are skipped. A folder written with a lower-case name has an upper-case short name (mtools, Windows): it is found by that. A folder in `ROMS` whose 3-byte
  extension is not blank is not a set (skipped). Names are printed without their trailing spaces everywhere (menu rows, `LOADING`, `STARTING`, `FOLDER`).
- **Files of size 0 are never read** (their first cluster is 0, which the chain rule would call a read error): an empty `NAME.TXT` gives the folder name, an
  empty `NEEDS.TXT` no words, an empty `DEFAULT.TXT` Classic; an empty HOME, EXROM or BANKS is refused by the size checks.
- **Sets:** the set folders in `ROMS`, **sorted by their 8-byte name** (unsigned bytes); the first 9 are shown (an insertion list of 9); the count of all set
  folders saturates at 255. Files may be contiguous
  or fragmented (the chain is always followed). Sizes from the directory entry: HOME.ROM exactly 16,384, EXROM.ROM exactly 8,192, BANKS.BIN a whole number of
  8,192-byte banks, 1 to 248 (2,031,616 bytes). `NAME.TXT`: its first line (up to CR, LF, the 32nd character or the end of the first sector), the menu label;
  missing: the folder name. `NEEDS.TXT`: words in its first 128 bytes, separated by spaces, commas, CR or LF, case ignored. `DEFAULT.TXT`: its first word, case
  ignored, a folder name or `CLASSIC`.
- **NEEDS words and their bits:** `MEMORY` and `512K` -> `$C5` bit 0; `SCLD2` bit 1; `AY2` bit 2; `KEYS2` bit 3; `DMA` bit 4; `PI` bit 5; `COMMANDS` bit 6;
  `STORAGE` bit 7; `NETWORK` -> `$C9` bit 0 (register `$05` bit 0); `SPEED` -> `$C9` bit 1 (2.2). An unknown word is never met and is shown as `?WORD`. In F7 both
  fitted bytes are 0, so every set with a NEEDS word is refused (correct: F7 has none of those parts). The sets `fpga-card.mjs` writes: Classic+\* `COMMANDS`;
  LeapNext `COMMANDS 512K SCLD2 DMA AY2 KEYS2 SPEED STORAGE`; Leap V2 none.
- **Refusal reasons** (checked in this order, the first that fails is shown): no HOME.ROM, EXROM.ROM or BANKS.BIN: `NO ROM FILES IN THIS FOLDER`; `HOME.ROM IS NOT
  16384 BYTES`; `EXROM.ROM IS NOT 8192 BYTES`; `BANKS.BIN IS NOT WHOLE 8K BANKS` (size 0 or not a multiple of 8,192); `MORE THAN 248 BANKS`; `NEEDS ` + the missing
  words as written in NEEDS.TXT (upper case, in the file's order), separated by spaces, cut after the last whole word that fits in 32 characters.

### 4.5 Boot sequence (the boot program)
1. `DI`, `IM 1`, `SP` = `$8000` (the stack is in display RAM), clear `$4000-$7FFF`, border 7 (`OUT ($FE),7`), `EI`. The IM 1 handler counts frames.
2. Card start-up (4.1). Then the mount: VBR, `ROMS`, the set folders and their files, `DEFAULT.TXT`.
3. **No card, card did not start, read error before the menu, not FAT32, no `ROMS`, or no set folder in `ROMS`:** if `menu_asked` is 0, **Classic at once**
   (step 6 with map 0, banks 0, name `CLASSIC `); if it is 1, the menu with the Classic row only and the status line (4.6), waiting for a key.
4. **The menu** (4.6). With `menu_asked` 0, the countdown runs: 360 frames (6 s; 180 until F-191), then the default set starts (the `DEFAULT.TXT` set if it is shown and not refused,
   else Classic). Any key stops the countdown. With `menu_asked` 1 there is no countdown.
5. **Starting a set:** row 21 `LOADING <folder>`; `OUT ($C5),$C0`; for each file present, in the order HOME, EXROM, BANKS: three `$CD` writes of its bank-2 start
   (`0x000000`, `0x004000`, `0x010000`), then its bytes through `$CF`, sector by sector along its chain, exactly `size` bytes. A read error: row 21 `CARD READ ERROR -
   PRESS A KEY`, wait for a key, redraw the menu (no hand-over; what was written to bank 2 is overwritten next time).
6. **Hand-over:** `$C7` = map (bit 0 HOME present, bit 1 EXROM present), `$C9` = banks (size / 8,192), 8 writes to `$CB` = the folder name (space padded) or
   `CLASSIC `; `DI`; clear `$4000-$7FFF` (no stack use from here); set BC, DE, HL, IX, IY to 0, `EXX`, set BC, DE, HL to 0 (2.1: T80's reset leaves the
   register file as it is); `LD A,$A5`; `OUT ($C5),A`. The machine resets on that write.
Bytes per sector go send `$FF` to `$C1` (from a register: there is no `OUT (n),n`) / `IN A,($C1)` / `OUT ($CF),A` with no BUSY poll in fast mode (a fast transfer is 4 T-states, shorter than the time between
two port instructions, C); in slow mode the program polls `$C3` bit 7 after every `$C1` write.

### 4.6 The menu (32 x 24 stock screen; every string exact; rows not listed are blank; attributes: whole screen `$38` (paper 7, ink 0); border 7)
**Replaced on 2026-12-23 (owner: the screen was very busy).** The table below is the first menu; the menu as built is `TS2068` (row 1), the sets `n  name` from row 3 (name cut at 26 with `..`; a blank line between them when six rows or fewer), `PRESS A NUMBER` under the last (one blank row, two when the sets are spaced), and the same gap under that one line: a card problem or why the highlighted set cannot start (red), the countdown `name STARTS IN n`, or `LOADING name` (left margin 2; the highlight is a bar over columns 1-30). The screens are typed in `tests/fpga-rom.mjs`; keys and countdown as below.
| Row | Text | Attribute |
|---|---|---|
| 0 | `TS2068 FPGA  CHOOSE A ROM SET` | `$4F` (paper 1, ink 7, bright) |
| 2 | `0 CLASSIC (BUILT IN)` | `$28` when highlighted (paper 5, ink 0), else `$38` |
| 3-11 | `n ` + label (cut at 30 characters), n = 1-9 in sorted order | `$28` highlighted; `$3A` (paper 7, ink 2) if refused; else `$38` |
| 13 | Classic: `STOCK TS2068 ROM IN THE FPGA`; a set: `FOLDER ` + folder + `, ` + banks + ` BANKS` (`NO BANKS` when 0; banks in decimal) | `$38` |
| 14 | `NEEDS NOTHING EXTRA`, or `NEEDS ` + its words (as written, cut after the last whole word that fits); refused: `CANNOT START:` | `$38`; refused `$3A` |
| 15 | `HOME ` + (`CARD` or `BUILT IN`) + `  EXROM ` + (`CARD` or `BUILT IN`); refused: the reason (4.4) | `$38`; refused `$3A` |
| 18 | `0-9: START THAT SET AT ONCE` | `$38` |
| 19 | `UP/DOWN, THEN ENTER: START IT` | `$38` |
| 20 | `STARTING ` + folder (or `CLASSIC`) + ` IN ` + 3, 2 or 1 (frames 0-59, 60-119, 120-179); blank after a key or with `menu_asked` | `$38` |
| 21 | messages: `LOADING ` + folder; `CARD READ ERROR - PRESS A KEY` | `$38` |
| 22 | `EACH SET IS A FOLDER IN ROMS` | `$38` |
| 23 | status: `CARD FAT32, ` + n + ` SETS` (`CARD FAT16, ...`; more than 9: `CARD FAT32, 9 OF ` + n + ` SETS`), `NO CARD`, `CARD DID NOT START`, `CARD READ ERROR`, `CARD IS NOT FAT32`, `NO ROMS FOLDER ON THE CARD`, `NO SETS IN ROMS` | `$38` |
Rows 13-15 describe the highlighted entry. The highlight starts on the default (or Classic). **Keys** (polled from port `$FE` every frame; CAPS SHIFT alone
never acts and is left out of the following rule; a key other than CAPS SHIFT acts when it is down and no key other than CAPS SHIFT was down at the previous
poll; the previous poll counts as "all up" when the menu is first drawn, so a key held through start-up acts at the first poll; nothing acts until all keys
have been up once after an action): `0` starts Classic at once; `1`-`9` start that
set at once if it is shown and not refused (a refused set is highlighted and its reason shown, no start); CAPS SHIFT + `7` (up) and CAPS SHIFT + `6` (down)
move the highlight over the shown rows (no wrap); ENTER starts the highlighted entry (refused: nothing). A digit with CAPS SHIFT is not a digit.

### 4.7 Speed arithmetic the builder writes before measuring (the speed test compares with it)
From the sjasmplus listing: T-states per data byte of the sector loop, per sector (command, R1 and token polling at the model's delays, 2 CRC bytes), per FAT
sector read and per cluster step; the predicted T-states from the key press to the hand-over for LEAPV2 (24,576 bytes) and LNXTEST (81,920 bytes). Written in the
FPGA note before the JS bench measures the final image. **Amended by F-73:** the first image (5,275 bytes, no FAT16) was measured before this arithmetic was
written (V, JS bench, one run): key to hand-over 5,165,401 T for LNXTEST (81,920 bytes, about 63 T a byte with sector and FAT overhead, 1.46 s) and about
1,814,000 T for LEAPV2 (24,576 bytes, 0.51 s); the first rough guess here (45-55 T a byte, 1.3 M and 4.3 M T, I) was about 25% low. So the arithmetic is no
longer blind: the builder derives it from the final listing's instruction T-states alone (not fitted to the measured figure), writes beside it that the
first measurement was seen before it, and test 9 compares the final image's measurement with it within 10%. Serial (board): per frame (n + 5) x 10 / 115,200 s plus the 4 ms gap (2.6), n = 255, plus at most two report periods
per image: about 26.6 ms a frame, so about 8.6 s for LeapNext (322 frames) and 2.6 s for Leap V2 (97 frames), plus the report waits (C).

## 5. Files (ours, MIT, one module a file)
| File | What | Part |
|---|---|---|
| `fpga/boards/tangnano20k/pins.mjs`, generated `ts.cst` | `sd_cs_n` 81, `sd_mosi` 82, `sd_sck` 83, `sd_miso` 84 (2.3) | 3 (the reading in 0) |
| `fpga/rtl/board/ts_spi.v` | `ts_spi` (2.3) | 1 |
| `fpga/sim/spi/` | `spi_bench.cpp`, `sd_card_model.h` (C++, bit level, reads a card image file), build script | 1 |
| `fpga/boot/boot.asm` (+ includes in `fpga/boot/`) | the boot program (2.5, 4) | 2 |
| `fpga/build/boot.mjs` | font from `gen.mjs` -> `out/fpga/boot/font.inc`; sjasmplus -> `out/fpga/boot/boot.bin`, size <= 6,144 checked (the build fails above it; no override), padded with `$FF` to 6,144, -> `boot.hex`; SHA-256 printed; the listing kept in `out/fpga/boot/boot.lst`; fails if the listing has DD or FD followed by 03, 0B, 13 or 1B (the T80 bug of F-19 (a)). `fpga/build/build.mjs ts` runs it before synthesis, as it runs `roms.mjs` | 2 (the `build.mjs` call: 3) |
| `fpga/sim/boot/` | `boot-bench.mjs` (the JS boot bench: `core/z80.js` from outside, the port model of 2.2 at byte level, a JS SD card model at byte level, keys, frame interrupt every 58,688 T), `cards.mjs` (card images by system tools into `out/fpga/cards/`, cached by a hash of their inputs), `menu-text.mjs` (reads a screen back as text through the boot font) | 2 |
| `fpga/rtl/board/ts_bootrom.v` | `ts_bootrom` (2.1) | 3 |
| `fpga/rtl/board/ts_romctl.v` | `ts_romctl`: states, latch, map, boot-port decode and `xio`, `ts_spi` inside, bank-2 writer, image counter, serial frames, 1 ms reset pulse, parameters `BOOT0`, `FIT0`, `FIT1` | 3 (serial part 4) |
| `fpga/rtl/board/ts_board_mem.v`, `ts_sdram_port.v` | (changed) 2.4 | 3 |
| `fpga/rtl/stock/ts_machine.v`, `ts_ports.v` | (changed) the outside-port interface (2.2) | 3 |
| `fpga/sim/boot/maptest.asm` | a bench-only boot image for `fpga-rom-map` (6.3) | 3 |
| `fpga/rtl/board/ts_keyframe.v`, `ts_keys.v` | (changed) frames 87, 88, 89, 8B, `dst`, pin-71 counters | 4 |
| `fpga/rtl/board/ts_board_rst.v` | (changed) S1 long press | 4 |
| `fpga/rtl/board/ts_readback.v`, `ts_report.v`, `ts_xfer_m.v`, `fpga/gen-board.mjs` | (changed) 2.7: three lines, template RAM 1,024 bytes, field kind `s` (code 3), sources 35-46, NM 34, FRAMES cleared by `mrst` | 4 |
| `tools/fpga-load.mjs` | `--home F --exrom F --banks F [--name S] [--no-start] [--leapnext-build] [--gap MS]` (2.6; gap default 4 ms after each frame's transmission time); exports its frame encoder | 4 |
| `tools/fpga-keys.mjs`, `fpga-read.mjs`, `fpga-screen.mjs` | `--menu` (frame 8B); the new lines; `--font boot` (text through the boot font), `--compare-js ROM` (reads FRAMES just before and just after the dump; passes if the display bytes, `$FF` and border equal the JS machine's, with that lab ROM choice, at any frame count in that range, and prints which), `--compare-file F` | 4, 5 |
| `fpga/boards/tangnano20k/ts_top.v` | (changed) the wiring of 2.1-2.7 | 3, 5 |
| `tools/fpga-card.mjs` | `DIR [--leapnext [PATH]]` (section 6, part 6) | 6 |
| `fpga/figures/f7-rom-sets.md` | the FPGA note (section 10) | 3, 5, 6 |

## 6. Parts, in order (commit and push each when its tests pass)
### Part 0. Review fixes, decisions, the SD pins
1. The brief review's findings are **already applied** in this brief and `DECISIONS.md` (`fpga/F7_BRIEF_REVIEW.md`, commit after fdba8c3); read the review
   once for the reasons; nothing to fix unless the orchestrator gives more.
2. `DECISIONS.md` already holds F-54 to F-58 (copied by A1) and F-59 to F-65 (this brief): check them; nothing to copy.
3. **The SD pin check:** read Sipeed's Tang Nano 20K schematic (the TF card's CLK, CMD, DAT0, DAT3 nets to FPGA pins; the wiki's pinout page or the schematic PDF;
   WebFetch allowed) and NN's `source/nextNano.cst`; write both readings with marks in `fpga/figures/f7-rom-sets.md`. If they agree with 81-84: V-by-document
   (D) and go on. If they disagree or the schematic cannot be reached: the NN reading (C) stands, the disagreement or the gap is written, and it goes in the end
   review's list (not a stop: tonight's board checks do not use the card).
4. **Moved to part 3** (review M9): `pins.mjs` gets the four pins and `fpga-board-gen`'s pin test learns them (in the table, none twice, none of 11, 13, 41,
   42, 75, 76, 86; 80 and 85 stay columns). `fpga/boards/tangnano20k` is an input of every board unit, so editing it here would rerun them all now and
   again in part 3.
**Tests:** none (docs only: the reading in `f7-rom-sets.md`). Note: part 1 puts `ts_spi.v` in `fpga/rtl/board`, an input of every board unit, so part 1's
impacted run includes them once (they must pass unchanged; accepted).

### Part 1. The SPI master and the SD card model
`ts_spi` (2.3). `sd_card_model.h`: a bit-level SPI-mode card written from section 3 and 4.1 (shares nothing with the boot program or the JS model): idle until
CMD0 after >= 74 clocks with CS high; checks the CRC of CMD0 and CMD8 (a wrong one: R1 with bit 3 set, no state change); R1 after a configurable NCR (0-8 bytes of `$FF`); CMD8
(v2: R7; v1 variant: illegal); ACMD41 busy for a configurable count; CMD58 (CCS per variant SDHC or SDSC); CMD16; CMD17 and CMD18 (+ CMD12) with a configurable
token delay, the real CRC16-CCITT after each block; variants: **no card** (MISO stays high), **never ready** (ACMD41 always `01`), **error token** on a chosen
sector (`0x08`); it records the highest SCK frequency seen before initialisation ends and fails if it is above 400 kHz, and it records every command.
**Unit `fpga-spi`** (Verilator, `ts_spi` + the model; the bench plays the CPU's port writes and reads at the boot program's spacing; under 30 s):
1. Edges at both speeds for 256 random bytes: SCK period 4 and 72 clocks, 8 rising edges a transfer, MOSI changes only at falling edges or before the first rise,
   the model receives the byte written, `rdata` is the byte the model sent, BUSY high exactly 32 and 576 clocks, CS follows bit 0, `mrst` aborts cleanly.
2. Start-up as 4.1 by the bench (its command bytes typed in the bench from 4.1, not computed; run once with NCR 0 and once with NCR 8, R1 found within 10 polls): SDHC v2 (R1 `01`, R7 `01 AA`, ACMD41 busy 3 then `00`, CCS 1),
   then CMD17 of sectors 0, 1 and 4,000 of a card image (any file; the bytes equal the file at sector x 512) and CMD18 of sectors 10-13 then CMD12; SDSC v1 (CMD8
   illegal, CMD16, CMD17 with byte addresses); no card (every byte `$FF`); never ready (`01` forever); error token on sector 7 (seen in place of `FE`).
3. **Planted** (the unit passes only because each fails where expected): (a) bench define `PLANT_EDGE` (MISO taken one clock after SCK falls): test 2's first data
   byte differs; (b) FAST set before ACMD41 ends: the model's 400 kHz check fails; (c) CMD0 sent with CRC `94`: R1 has bit 3 and the start-up does not reach idle.
**FPGA note** (in `f7-rom-sets.md`): a shift register, a bit counter, a 6-bit half-period counter, 4 pins; NN's SPI master is 32 LUT + 30 registers (V, theirs).
Guess 50 to 80 cells.

### Part 2. The boot program and its JS bench
`boot.asm`, `boot.mjs`, the JS boot bench. The bench's port model follows 2.2 at byte level (a `$C1` write exchanges a byte with the JS SD model at once; BUSY
for 72 T-states after a slow write, 4 after a fast one; the bench **fails the run** if the program writes `$C1` or `$C3` while BUSY, writes `$8000-$FFFF`,
writes ports `$F4` or `$FF`, or executes outside `$0000-$17FF`); it records every boot-port write and, at the `$C5` = `$A5` write, the CPU's registers; keys
from a scripted list of (frame, keys held), frames counted from the menu's first display; the frame interrupt every 58,688 T; the JS SD model's NCR is
settable 0-8 (C2's runs use 8, the others 1). Card images (`cards.mjs`, system tools only; each image's recipe written in the test). **Every FAT32 volume is
`mkfs.fat -F 32 -s 1` on 34,000 KB** (about 66,900 clusters, above 65,525; a default cluster size could leave fewer and the reader would rightly say "not FAT32"):
- **C1** FAT32 with no partition table (`mkfs.fat -F 32 -s 1 -C`, 34,000 KB), no `ROMS`. **C9** a blank image (all zeros).
- **C2** an image of 2048 sectors + 34,000 KB; MBR (`sfdisk`, partition 1 type `0c` from sector 2048 to the end) + `mkfs.fat -F 32 -s 1 --offset 2048`;
  `ROMS/` with `BADHOME` (HOME.ROM of 16,383 bytes), `CLASSICX` (BANKS.BIN = `roms/commands.bin`, NEEDS.TXT `COMMANDS`), `EMPTY` (NAME.TXT only, text
  `EMPTY SET`), `LEAPV2` (HOME.ROM = `roms/leap-0.rom`, EXROM.ROM = `roms/leap-1.rom`, NAME.TXT `Leap V2 (MIT)`), `LNXTEST` (`roms/leapnext-0.rom`, `-1.rom`,
  `leapnext-banks.bin` as HOME, EXROM, BANKS; no NEEDS.TXT), `ROMS/DEFAULT.TXT` = `leapv2` (lower case on purpose). **BANKS.BIN of LNXTEST fragmented,
  whatever order mtools allocates in**, copied last: copy a 10,240-byte filler `HOLE.BIN` (20 clusters) to the root; read the free bytes from `mdir`; copy a
  filler `FILL.BIN` to the root sized to leave exactly 100 free clusters (51,200 bytes); delete `HOLE.BIN`; copy BANKS.BIN (57,344 bytes = 112 clusters):
  first-fit takes the 20-cluster hole then 92 at the end, next-fit the 100 at the end then 12 of the hole, so 2 runs either way, far apart in the FAT (the
  chain crosses many FAT sectors: the one-sector FAT buffer is exercised). `mshowfat` must show its chain in 2 or more runs, else the unit fails "not
  fragmented". Sorted: 1 BADHOME, 2 CLASSICX, 3 EMPTY, 4 LEAPV2, 5 LNXTEST.
- **C3** FAT32 (34,000 KB, no partition table), 12 folders `S01`-`S12`, each BANKS.BIN of 8,192 bytes. **C4** FAT32 (34,000 KB, no partition table), LEAPV2
  only (served by the SDSC v1 model). **C5** FAT16 (`mkfs.fat -F 16`, 64 MB) with LEAPV2 only (only if FAT16 is fitted).
**Unit `fpga-boot`** (Node; split into `fpga-boot` and `fpga-boot-b` if over 30 s; every expected screen row typed in the test from 4.6):
1. No card, power-on: hand-over with map 0, banks 0, name `CLASSIC `, under 1,000,000 T; at the hand-over display RAM all 0, BC, DE, HL, IX, IY, BC', DE',
   HL' all 0 (2.1), and no write ever to `$8000-$FFFF`. C1, C9 and "never ready" (hand-over within 1.35 s of model time: two 97.5 ms clears around the 1 s
   ACMD41 limit, C): the same, Classic at once.
2. C2 power-on, no key: row 20 reads `STARTING LEAPV2 IN 3`, `2`, `1` at frames 10, 70, 130 (counted from the menu's first display); at frame 180 LEAPV2 loads: bank 2 `0x0000-0x3FFF` = `leap-0.rom`,
   `0x4000-0x5FFF` = `leap-1.rom`, map 3, banks 0, name `LEAPV2  `; the image counter 24,576 bytes and the files' 16-bit sum.
3. C2, key `5` at frame 10: LNXTEST: bank 2 = LeapNext's three files at `0x0000`, `0x4000`, `0x10000`; map 3; banks 7.
4. C2, key `2`: no hand-over in 120 frames; rows 14-15 `CANNOT START:` / `NEEDS COMMANDS` in `$3A`; then `0`: Classic. Key `1`: row 15 `HOME.ROM IS NOT 16384 BYTES`;
   key `3`: `NO ROM FILES IN THIS FOLDER`.
5. C2 (the highlight starts on the default, LEAPV2, entry 4): down (CAPS SHIFT + 6) three times (on LNXTEST after the first, then no move: no wrap), up
   (CAPS SHIFT + 7) six times (LNXTEST to CLASSIC is five moves; the sixth does nothing), down four times (LEAPV2), then
   ENTER: LEAPV2 starts; the highlighted row is checked after every move. Also once: CAPS SHIFT held a frame before `6` is pressed still moves down (4.6).
6. C2 with `menu_asked` 1: no row 20, no hand-over in 300 frames; all 24 rows and their attributes equal the expected screen. **C0 (no card) with `menu_asked` 1:**
   the same check; the bench writes the 6,912 display bytes and the border to `out/fpga/boot/menu-nocard.bin` (the board check's reference, part 5).
7. C3: row 23 `CARD FAT32, 9 OF 12 SETS`, rows 3-11 `1 S01` ... `9 S09`. C4 on the SDSC v1 model, key `1`: loads. C5 (if FAT16): loads.
8. Error token on LNXTEST's first BANKS sector, key `5`: row 21 `CARD READ ERROR - PRESS A KEY`, no hand-over; a key: the menu again.
9. **Speed:** T-states from the key (or the countdown's end) to the hand-over for tests 2 and 3, against 4.7's prediction: within 10%, both printed.
10. **Planted:** (a) the port model drops the 100th `$CF` write in test 3: the bank-2 compare must name that address; (b) the SD model serves sector n + 1 once in
    test 2: the compare must fail; (c) the menu check run on a screen with one attribute byte changed must fail. The unit passes only because each fails.
**FPGA note:** none new (software); boot image size and the FAT16 decision recorded. **Measured** (V, 882d2ab, before FAT16): 5,275 bytes (code 3,886, tables and strings 866, font 512) of the 6,144; the guess was 2.5 to 3.5 K (I), low by half.

### Part 3. The boot-mode map, the latch, the hand-over, the write guard
`ts_bootrom`, `ts_romctl` (BOOT/RUN parts and ports; serial in part 4), `ts_board_mem` and `ts_sdram_port` (2.4), the outside-port interface in `ts_machine`
and `ts_ports`, `ts_top` wiring (SD pins, romctl, `mrst`), and part 0's item 4 (`pins.mjs`, the pin test). Every `BOOT_RUN` bench that trace-compares follows
2.1's hand-over rule (check the eight registers are 0, then load the JS first-record registers, then compare). Bench defines: **`BOOT_SKIP`** (the default in every existing board bench: `BOOT0` = 0, Classic, so
F5/F6 units run as before), **`BOOT_RUN`** (`BOOT0` = 1 with a boot image and the C++ SD model on the SPI pins), map and bank-2 preloads for `BOOT_SKIP` runs (the
model's array by backdoor, in F-45's lane order).
**Unit `fpga-rom-map`** (Verilator board bench; under 30 s, split if not):
1. `BOOT_RUN` with `maptest.asm` as the boot image: it puts marker bytes at image offsets `$0FFF`, `$1000` and `$17FF` and reads `$0FFF`, `$1000`, `$17FF`, `$1800` (= `$1000`), `$2000` (= `$0000`) and
   `$3FFF` (= `$17FF`) (its own bytes: the three blocks, block 2 repeated, the 8K mirror), reads `$C1`, `$C3`, `$C5`, `$C7`, `$C9` (expected
   values of 2.2 with FIT 0), writes a known pattern through `$CD`/`$CF` into pages 0-2 (a small test program at page 0) and page 8, sets map 3, banks 1, name
   `MAPTEST `, and hands over. Checks: the reset came (PC 0, `$F4`/`$FF`/border 0), the first fetch is from bank 2 page 0, ROM line fields (st 1, src SD, banks 1,
   name `MAPTEST `), the image counter's length and sum equal the pattern's, and BC, DE, HL, IX, IY and the alternates are 0 at the first row after the reset (maptest zeroes them as 4.5 step 6 says).
   The page-0 program then tries every write it can: `OUT ($CF),A` after `OUT ($CD)` x 3, `OUT ($C7)`, `OUT ($C5),$A5`, `LD ($0000),A`, `LD ($2000),A`, EXROM paged
   in by `$F4`/`$FF` and `LD` into it; reads `$C1`-`$CF` (all `$FF`) and stores what it read in RAM; then HALT. **Bank 2 equals the pattern afterwards; the map,
   banks and name are unchanged; the SPI pins never moved after the hand-over.**
2. **Planted:** `PLANT_NOGUARD` (boot ports decoded in every state, lock 1): test 1's bank-2 check fails; `PLANT_ROMWR` (the memory side sends a write to a HOME
   address to bank 2 when `home_sd` is 1, lock 3): test 1's bank-2 check fails at page 0; `PLANT_LATCH` (`boot_open` not cleared at the hand-over): the first
   fetch reads the boot ROM and test 1 fails. The unit passes only because all three fail.
3. `BOOT_SKIP`, Leap V2 preloaded in bank 2, map 3: boot 5 frames trace-compared with the JS machine **configured as the lab's `leap-v2` ROM choice**
   (`core/config.js`), rows, RAM and frames equal, at SDRAM edges 0 and 2; `plant_en` extended to the SDRAM ROM path: a flipped ROM byte is found at its row.
4. `BOOT_SKIP` with map 2 only (EXROM from bank 2 = `ts2068-1.rom`, HOME from BRAM): boot 5 frames equal the stock JS trace (the mixed map).
**Reruns (once, changed files):** `fpga-board-sdram` (its test 1 traffic gains bank-2 reads from a preloaded reference and `w2_wr` writes: reads equal, the byte in
`rd_q` at clock 16 for bank-2 reads too, LATE 0, refresh gap printed and under 1,757, longest run of lost slots 1), `fpga-board-mem`, `fpga-board-memmix`,
`fpga-board-video`, `fpga-board-top` (lint of `ts_top`, default and `LEAN`), `fpga-board-gen` (the four SD pins; its planted duplicate pin still found),
`fpga-stock-*` (the outside-port interface: all unchanged); whatever else `tests/run.mjs --all` picks.
**Gowin trial (one run, no board load):** `node fpga/build/build.mjs ts` with part 3 wired: 0 setup and 0 hold violations, worst slack per clock, cells, registers,
block RAM (expect 29), iobcheck 117 of 117 (BA[1] becomes a register now that bank 2 is used); the boot ROM must take 3 block RAMs (2.1); the own cells of
`ts_romctl`, `ts_spi`, `ts_bootrom` and the changed modules from Gowin's per-module report (section 8). A failing path gets one fix (pipelining in the machine domain); a second
failure is a strike. Figures into the F7 row of `budget-by-module.md` (F-66); `f7-rom-sets.md`, `FPGA_OVERVIEW.md`, `HANDOFF_FPGA.md` link to it.
**Mid-step Opus review after part 3** (section 11). Guess: romctl (BOOT/RUN) 150-250, port and memory changes 40-80, the interface 10-20 cells; +3 block RAMs (F-73).

### Part 4. Serial image frames, menu return, the report lines, `fpga-load.mjs`
`ts_keyframe`, `ts_keys`, `ts_romctl`'s serial part, `ts_board_rst` (S1 long), the report (2.7), `fpga-load.mjs`, `fpga-keys.mjs --menu`, `fpga-read.mjs`.
**Unit `fpga-board-load`** (Verilator: `ts_keys` + `ts_romctl` + `ts_board_mem` + `sd_model`; the bytes are bit streams on the pins made from
`fpga-load.mjs`'s exported encoder, with a gap after each frame longer than its delivery; the reference is the files). **Speed:** at 115,200 baud the three
sets are about 360 M machine clocks of streams (plus four SDRAM clocks each), far over 30 s, so the bench sets `ts_keys`' `DIV` to 16 and scales `GAP` and the
inter-frame gap to match (parameters, nothing else changes); test 6 runs at the board's `DIV` 245:
1. Leap V2 (HOME, EXROM) on pin 70: bank 2 pages 0-2 equal the files; after each image the counter's letter, LEN and SUM equal the file's; the start frame (map 3,
   banks 0, name `LEAPV2  `): RUN, src SERIAL, one 1 ms reset.
2. LeapNext's three files: bank 2 equal at `0x0000`, `0x4000`, `0x10000`; start with banks 7. `roms/commands.bin` as BANKS alone (map 0, banks 5): pages 8-12 equal.
3. A frame with a bad sum: `img_err` + 1, LEN unchanged; the tool's resend makes LEN and SUM right. 16,385 bytes to HOME: the last dropped, `img_err` + 1, LEN
   16,384. Frames 88 and 89 outside HOLD, 89 with b = 249, with m = 4: each refused, `img_err` + 1, state unchanged.
4. `57 AB 8B` from RUN and from HOLD: BOOT, map cleared, `menu_asked` 1, one 1 ms reset. The same frames on pin 71 do the same; pin 71's keyboard frames and
   dropped frames count in P71 and E71 only.
5. **Planted:** the bench drops one 88 frame of BANKS (and the tool's resend is disabled for this run): the bank-2 compare names the first missing byte;
   `PLANT_NOHOLD` (88 taken outside HOLD): test 3's refusal check fails. The unit passes only because both fail.
6. At `DIV` 245 (the board's): one 87, two 88 frames of 255 bytes with the tool's gap, LEN and SUM right; a bad-sum 88 counts in IERR and not in TAPE ERR; an
   87 with t = 5 counts in ERR (and in E71 when sent on pin 71).
**Reruns (once):** `fpga-board-keys` (the new types on both pins; old checks unchanged), `fpga-board-report` (the three lines decoded, every field equal to the
bench's value, kinds `s`, `h`, `d`; FRAMES cleared by `mrst`; S1 with a small `LONG`: held `LONG` -> menu and no reset, `LONG` - 1 -> reset and no menu,
both idle levels; and `ts_top`'s `LONG` read as 54,000,000), `pico-bridge` if `fpga/PICO_BRIDGE.md` changed. Guess: frames 60-100, report lines 100-180, S1 20-40, serial part of romctl 60-100 cells.

### Part 5. The Gowin build, the step-end units, the board checks
1. **Build:** `node fpga/build/build.mjs ts` (HDMI, the default), one Gowin run, clean tree: 0 setup and 0 hold violations with nothing relaxed; worst slack per
   clock (a value under 0.3 ns on any clock is a stop: one Opus-chosen change, then the step stops, runbook section 5); cells, registers, block RAM (29 expected),
   iobcheck 117 of 117, how Gowin placed the four SD registers; the budget check of section 8. `ts --dvi` and `ts --lean` are not rebuilt (the lean form compiles in
   `fpga-board-top`). Figures into the F7 row of `budget-by-module.md` (F-66, replacing part 3's trial figures there); the other docs link to it.
2. **Step-end units, once, by name, under the heavy lock** (both `BOOT_RUN` units follow 2.1's hand-over rule: the eight registers checked 0, then the JS
   first-record registers loaded, then the compare): `fpga-board-boot` (now `BOOT_RUN` with the real `boot.bin` and the C++ model as **no card**: the trace
   compare starts at the first row after the hand-over's reset and runs 300 frames, rows, RAM and frames equal the stock JS machine's, "Timex Computer" on the
   JS side); **`fpga-rom-leap`** (new: `BOOT_RUN`, the C++ model on a card image with only LEAPV2 and `DEFAULT.TXT` `LEAPV2`, key `1` held by the bench from reset
   until the hand-over: bank 2 equals the files, then 300 frames from the hand-over equal the JS machine with the `leap-v2` choice; it also prints the T-states
   from reset to hand-over: the HDL figure of the speed test, with contention, beside part 2's); `fpga-board-programs` (unchanged, `BOOT_SKIP`).
3. **Board checks** (section 9), then the report of what was loaded at the end.

### Part 6. `fpga-card.mjs`, docs, the FPGA note
- `tools/fpga-card.mjs DIR`: DIR must not exist or be an empty directory (it never opens a device and refuses paths under `/dev`); writes `ROMS/DEFAULT.TXT`
  (`CLASSIC`), `ROMS/CLASSICX/` (BANKS.BIN = `roms/commands.bin`, NAME.TXT `CLASSIC + * COMMANDS`, NEEDS.TXT `COMMANDS`), `ROMS/LEAPV2/` (HOME.ROM, EXROM.ROM from
  `roms/leap-0.rom`, `leap-1.rom`, NAME.TXT `LEAP V2 (MIT)`); with `--leapnext [PATH]` (default `~/Projects/LeapNext/out/build`, read only; only when the owner
  names it) `ROMS/LEAPNEXT/` (`leapnext-0.rom`, `leapnext-1.rom`, `leapnext-banks.bin` as HOME, EXROM, BANKS; NAME.TXT `LEAPNEXT`; NEEDS.TXT `COMMANDS 512K SCLD2 DMA
  AY2 KEYS2 SPEED STORAGE`); checks every size it writes (4.4) and exits 1 on a wrong one; prints what to copy to the card (the whole `ROMS` folder, to the card's
  root, FAT32).
- **Unit `fpga-card`** (Node): the tool on `roms/` (and `--leapnext roms/` style paths pointing at the repo's H1 copies) gives exactly the files and sizes listed;
  a FAT32 image is made from DIR with `mcopy -s` (system tool), the JS boot bench boots it: the menu lists CLASSICX (refused, `NEEDS COMMANDS`), LEAPNEXT
  (refused, `NEEDS COMMANDS 512K SCLD2 DMA`: cut after the last whole word), LEAPV2; LEAPV2 loads and bank 2 equals the files. **Planted:** the tool given a
  16,383-byte HOME must exit 1.
- Docs: the FPGA note complete (section 10); `docs/COMMANDS.md` "How it could be built in an FPGA": one paragraph, where the command banks live (bank 2 page 8 + n,
  loaded from the card or serial by F7; shown by F8), pointing to the note; `docs/PI_HARDWARE.md`: a row or line for ROM sets in the three forms; `docs/HARDWARE_CONTROL.md`:
  **one sentence under "The two ports"** (not a row of the register table, which lists the registers behind `$27`/`$2F`): "The FPGA machine's boot loader uses
  I/O ports `$C1-$CF` (odd) in boot mode only; after the hand-over nothing answers them. Register numbers `$C0-$CF` are not affected."; `fpga/README.md` (the
  loader, the card, the tools); `fpga/PICO_BRIDGE.md`: the "after F7" sentences become present tense with the P71 line and `fpga-load.mjs`, and "never send
  `57 AB 8x` (81 to 86)" becomes 81 to 8F (tell the orchestrator if another agent holds that file); `FPGA_OVERVIEW.md`, `HANDOFF_FPGA.md`.
**End Opus review** (section 11), last.

## 7. Units for `tests/run.mjs` (run `git status tests/run.mjs` before editing it)
```
const ROM_HDL = [...BOARD_HDL, 'fpga/boot', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/sim/spi', 'fpga/sim/boot'];
'fpga-spi':        test(['fpga/rtl/board/ts_spi.v', 'fpga/sim/spi', 'fpga/tools.lock'], ['spi'], 'fpga-rom'),
'fpga-boot':       test(['fpga/boot', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'fpga/sim/boot', 'core/z80.js', 'roms'], ['boot'], 'fpga-rom'),
'fpga-rom-map':    test(ROM_HDL, ['map'], 'fpga-rom'),
'fpga-board-load': test([...ROM_HDL, 'tools/fpga-load.mjs'], ['load'], 'fpga-rom'),
'fpga-card':       test(['tools/fpga-card.mjs', 'fpga/sim/boot', 'fpga/boot', 'fpga/build/boot.mjs', 'fpga/gen.mjs', 'core/z80.js', 'roms'], ['card'], 'fpga-rom'),
'fpga-rom-leap':   stepEnd(test(ROM_HDL, ['leap'], 'fpga-rom')),
```
One file `tests/fpga-rom.mjs <part>`. Each exits 77 (NOT RUN) when Verilator, sjasmplus or a system FAT tool is missing. `fpga-board-boot` and every board unit
get `'fpga/boot'` and `'fpga/build/boot.mjs'` in their inputs only if their bench uses the boot image (`fpga-board-boot` does). Under 30 s warm each (step-end
units excepted); split before shortening.

## 8. Budget: resources and timing
| | Logic cells | Block RAM | Mark |
|---|---|---|---|
| **Baseline for the step budget** | the default-build row of the Steps table in `fpga/figures/budget-by-module.md` (the one budget table, F-66): its rebuilt figure, 8,653 when this was reviewed (task 0 at cd72817, the same RTL as fdba8c3); the table wins if it changes | 26 | V (there) |
| `ts_spi` | 50-80 | 0 | I (NN 32 LUT + 30 regs, V) |
| `ts_romctl` (map, ports, name, address, image counter, serial, reset pulse) | 210-350 | 0 | I |
| port, memory and interface changes | 50-100 | 0 | I |
| frames and pin-71 counters (two parsers) | 60-100 | 0 | I |
| report lines (12 more sources in `u_x`, NM 22 -> 34, about 15 cells a slot, V-based; kind `s`; the template RAM 1,024 bytes, still one block) | 120-220 | 0 | I/C |
| boot ROM (F-73) | 0-10 (the 2-bit block select) | 3 | C (6,144 bytes / 2K a block) |
| **F7 total** | **about 500 to 800** | **+3 (29 of 46)** | I |
**Step budget (runbook F-54): stop above +900 cells or +3 block RAMs** over the baseline row (**since F-73 F7 plans exactly +3 block RAMs, its whole block-RAM budget: the report's template RAM must stay one block and
nothing else in F7 may add one; a 30th block is over the budget and stops at the part boundary**) (the measured total minus the baseline's cells and block RAM; Gowin's run-to-run
noise is about 100 cells, so a total within 100 of the line is written as such, not argued from estimates; stop at the part boundary; a fresh Opus decides
once: a cut, a saving, or accept with the reason). The estimates above are I and are **not** used for any decision (the owner doubts the cell figures; the
`SCLD2_FIT.md` audit is in progress): the builder reports the measured total and each F7 module's own cells from Gowin's per-module report
(`out/fpga/build/ts/impl/gwsynthesis/ts_syn_resource.html`), as `budget-by-module.md` does. **Tonight's ceiling:** 11,700 cells, 30 block RAMs, 75% of slices. If cells run short, the cheapest cut is the P71 line
(two sources and its counters, about 40 cells, I). **Timing:** all new logic is in clk_mach (28.224 MHz; the machine alone reached 42 MHz, V) except the port's new
machine-domain registers feeding clk_sd paths: keep the SDRAM side's logic as it is (2.4); `clk_sd`'s 1.338 ns worst slack (V, 976c8e2) is where placement can
hurt. The SPI runs at 7 MHz from registers: no timing concern (C).

## 9. Board checks (part 5; runbook section 6 rules; every session under the board lock; nothing written to flash or to a card)
| # | Do | Pass |
|---|---|---|
| 1 | Load `out/fpga/build/ts/impl/pnr/ts.fs`; `node tools/fpga-read.mjs --machine` | `CLOCK OK`; `ROM CLASSIC  BRAM   BANKS 00 S1`; after FRAMES passes 199, CRC DF0E1EB8 (the no-card path, or a card without `ROMS`). If the ROM line shows S0 (a card with `ROMS` is in the slot): write it in the Log, press `0` with `fpga-keys.mjs 0`, then check the CRC; not a strike |
| 2 | `node tools/fpga-keys.mjs P 2 SS+K 2 ENTER`; `fpga-screen.mjs` | `4` and `0 OK, 0:1` as in F5's check 4; `P71 HID 0000 ERR 00` (nothing on pin 71) |
| 3 | `node tools/fpga-load.mjs --home roms/leap-0.rom --exrom roms/leap-1.rom --name LEAPV2`; wait 10 s; `fpga-screen.mjs --compare-js leap-v2` | each image's LEN/SUM equal the file's (the tool says so); `ROM LEAPV2   SERIAL BANKS 00 S1`; the display bytes, `$FF` and border equal the JS machine's with the `leap-v2` choice at a frame count between the FRAMES read before and after the dump (the tool prints which; Leap V2 may draw a software cursor, so a fixed idle time is not enough) |
| 4 | `node tools/fpga-keys.mjs --menu`; wait 2 s; `fpga-screen.mjs --font boot --compare-file out/fpga/boot/menu-nocard.bin` | `S0` in the ROM line; the dump equals the bench's no-card menu byte for byte; the text shows `TS2068 FPGA  CHOOSE A ROM SET` and `NO CARD`. If check 1 found a card with `ROMS`, the menu is not the no-card one: the byte compare is skipped and written in the Log (not a strike) |
| 5 | `node tools/fpga-keys.mjs 0`; read after 5 s | `ROM CLASSIC  BRAM   BANKS 00 S1`, FRAMES restarted, CRC DF0E1EB8 |
| 6 | `node tools/fpga-load.mjs --banks roms/commands.bin --name CLASSICX` | `ROM CLASSICX SERIAL BANKS 05 S1`, CRC DF0E1EB8 (Classic's ROM; the banks are not shown until F8) |
| 7 | `node tools/fpga-load.mjs --home roms/leapnext-0.rom --exrom roms/leapnext-1.rom --banks roms/leapnext-banks.bin --name LEAPNEXT --no-start`; then `fpga-keys.mjs --menu`, `fpga-keys.mjs 0` | each image's LEN and SUM equal the file's (LeapNext loads byte for byte; it is not started: it needs SCLD 2); Classic again with its CRC |
| 8 | Speed test: the tool's printed seconds for checks 3 and 7 | beside 4.7's arithmetic, both written in the note (a difference over 30% is written and explained, not a stop) |
| 9 | Read once a minute for 5 minutes | LOST A0000 B0000, SLIP 0000, LATE 0000, the ROM line unchanged |
**Leave loaded** the F7 build with Classic running (check 5's state). Owner's morning tasks (not tonight): copy the sets to a card (`node tools/fpga-card.mjs
DIR`, then the `ROMS` folder to the card's root) and insert it; power up: the menu with a 6 s countdown (3 s until F-191); hold S1 for 2 s: the menu again.

## 10. FPGA note, demo, speed test, three forms, for the friend
- **FPGA note `fpga/figures/f7-rom-sets.md`:** what is in the FPGA (boot ROM 3 block RAMs, `ts_spi`, `ts_romctl`, the map multiplexer, the port's bank-2 fields), outside
  parts (the board's microSD slot; any SD or SDHC card formatted FAT32; SDXC cards come exFAT and must be reformatted FAT32, U whether every card works in SPI mode
  at 7 MHz), block RAM (3) and SDRAM use (bank 2: 24K of ROM + up to 1,984K of banks; pages 3-7 reserved), cells, registers and worst slack per clock (a link to the F7 row of `budget-by-module.md`, F-66; the module split may be given there),
  the SD pin marks from part 0, the boot image size and the FAT16 decision, the speed figures, what was not designed or measured (real cards on the board, the
  S1 long press on the board, VIDEO and SCREEN pages, writing), and **which LeapNext needs F7 meets: none of its machine parts; its three images load byte for
  byte (bench: SD and serial; board: serial)** (F-58).
- **Demo:** the menu itself: it names each set, says what it needs and why a set cannot start, and shows the keys. Ready to run: `node tools/fpga-card.mjs DIR`,
  copy `ROMS` to a card, power up (tonight: `fpga-keys.mjs --menu` shows the no-card menu).
- **Speed test:** load time of each set from SD (JS bench T-states against 4.7's arithmetic, within 10%; the HDL figure from `fpga-rom-leap` beside it) and over
  serial (board seconds against arithmetic).
- **Three forms:** browser: built (the lab's ROM menu, `core/config.js` choices `stock`, `stock-commands`, `leap-v2`, `leapnext`, and its Load button; tested by
  `rom-compare`, `programs`, `tests/leapnext.mjs` and the word tests); Pi 400: runs the lab (card release 1, 2026-12-10); choosing ROM sets from its own card is
  **not tried on a Pi 400**; FPGA: this step (F7).
- **For the friend (runbook):** the `P71 HID nnnn ERR nn` line shows the Pico's frames and errors on their own, so a Pico is checked with no screen; his own ROM
  runs as a set on his card (`ROMS/HIS/HOME.ROM`, `EXROM.ROM`) or by `fpga-load.mjs`, with no build.

## 11. Reviews (a fresh Opus each; nobody reruns passed tests)
**Mid-step, after part 3:** (1) the latch: every transition of 2.1 against the RTL, and that no path from a 2068 program reaches BOOT; (2) the write guard's three
locks and the planted runs really failing; (3) the bank-2 read path against F-46 (the clock-16 figure for bank-2 reads in `fpga-board-sdram`'s log, the slot
argument of 2.4, LATE 0, refresh gap); (4) the outside-port interface: tied off it changes nothing (the `fpga-stock-*` logs); (5) the boot program against 4.1,
4.4-4.6 line by line, and that the JS bench and the C++ model share nothing with it or each other; (6) the card images are made only by system tools and the
fragmentation guard works; (7) the hand-over state (display RAM cleared, `$8000-$FFFF` never written, the eight register-file registers 0) and the trace compare's start row with its register load (2.1); (8) the Gowin trial
figures against section 8. Also reads `fpga/PICO_BRIDGE.md` and `tools/ch9350-check.mjs` (task P), as the runbook asks.
**End, after part 6:** parts 4-6 the same way; the frames of 4.2 against `ts_keyframe` and the tool; the report lines; the step-end logs (`fpga-board-boot` from
hand-over, `fpga-rom-leap`); the Gowin report (violations, slack, nothing relaxed, budget); the board results against section 9; the docs and marks.

## 12. Open risks, and who decides
- **SD pins** are C until part 0 reads Sipeed's schematic (NN's file agrees with the runbook's memory). Tonight's board checks do not use the card.
- **Real cards in SPI mode at 7 MHz** (U): some cards are slow to start or refuse SPI; the 1 s ACMD41 limit and 100 ms token limit are the spec's (D). A card that
  fails on the board in the morning is an owner report, then a stuck page with the model's command log for comparison. The slow clock can be kept longer or
  FAST made a third speed (14.112 MHz or 3.528 MHz) by Opus, not the builder.
- **Membrane and card together:** D2 and D3 (80, 85) are shared with DAT2 and DAT1; a pressed key pulls one low while the card is in SPI mode, which ignores them
  (C). NN drives them high instead; if a card misbehaves with the membrane wired, that is the first suspect.
- **The boot image may not fit 6 K with FAT16 (F-73 leaves 869 bytes, V, for FAT16's about 300, I):** then FAT16 is left out (2.5); cards of 2 GB or less formatted FAT16 must be reformatted FAT32 (most such cards
  are FAT16, C).
- **clk_sd timing** with the port's new fields: one fix (machine-domain pipelining), then a strike; never a relaxed constraint or a lower clock.
- **Block RAM:** 29 of 46 after F7 (F-73) against tonight's ceiling of 30; F8 may add 1 (30: at the ceiling, not past it), so F9 must add none tonight.
- **Countdown at power-on:** a card with `ROMS` delays the start by 3 s; with no card nothing changes (the published behaviour).
- **No picture during a serial load:** in HOLD the machine is held in reset, so the doubler holds its raster at (0, 0) and the monitor shows nothing (and may
  say "no signal") for the seconds of `fpga-load.mjs`; the picture returns at the start frame. Expected; written in the note and `fpga/README.md`.
- **The board may have a card in its slot tonight** (U, runbook): check 1 then shows the menu or a set; handled in the table.
- **F7 does not prove the SD path on the board tonight** (no card can be inserted): the bench is the evidence until the owner's morning test.

## 13. Out of scope (in one place)
`core/`; the bank switch `$32`, slot 1 and the register part (F8); `VIDEO.ROM`, `SCREEN0-2.BIN`; writing to any card; `c:`; exFAT, GPT, FAT12, long names, more
than one partition, card detect, SD 4-bit mode, CMD18 in the boot program; a hardware FAT reader or length checker; LeapNext running; publishing; the lean and
DVI Gowin builds; the S1 long press on the board; `docs/FPGA_ARCHITECTURE.md`.

## 14. Defaults chosen here that the owner may change (none blocks F7)
1. **The menu's font** is ours (the 5x7 upper-case glyphs of the test pattern, `ts_font`), not the 2068's: the 2068 font is inside the Timex ROM. Alternative: the boot
   program reads Classic's font from the block-RAM ROM (looks like a 2068; a bitstream built with another HOME may lack it). Default: ours.
2. **`DEFAULT.TXT` written by `fpga-card.mjs` is `CLASSIC`**: power-up with a card shows the menu 6 s (3 s until F-191), then Classic. The owner can put a set's folder name in it.
3. **The I/O ports `$C1-$CF`** get one sentence under "The two ports" in `HARDWARE_CONTROL.md` ("the FPGA's loader, boot mode only"; programs see nothing there;
   the register table is not touched, its `$C0-$CF` are register numbers). Default: add it.
4. Publishing a bitstream with the loader stays the runbook's owner question 1.
