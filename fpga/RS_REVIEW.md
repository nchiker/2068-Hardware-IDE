# RS review: tapes from the card (Opus, 2026-12-25)

Reviewed: `cbac01a` (part 1, committed) and the tape work in the tree (not committed). Nothing in the tree was changed but this file. The fixes were tried in a scratch copy.
Marks: **[run]** seen in a run, **[read]** read in the source, **[calc]** worked out from it.

## Result

| | Cause | Where | Fix |
|---|---|---|---|
| **A** `fpga-board-tapeauto`, SDRAM reads 16 zeros | **The bench call.** The hardware is right | `tests/fpga-board.mjs`, `run()` | pass `--sdram` |
| **B** `taperule`, 0 starts | **The test,** three mistakes. The start rule works for the typed `LOAD ""` | `tests/fpga-rom.mjs` | below |
| **C** `fpga-rom-stock` | Nothing left: **passed, run once** (436 s) **[run]** | | none |
| **D** tape never starts for `*load "" screen`, `LOAD "t:x"`, or a `LOAD` after a broken `c:` | **Real fault, hardware** | `ts_top.v`, `ts_gateway.v` | watch `$00FF`, not `$00FC` |
| **E** a `LOAD` in the last 1 ms or so of a pause waits for ever | **Real fault, hardware** | `ts_tape.v` | one line |
| **F** the menu shows `LOADING ORE` | Real, cosmetic | `boot.asm` | clear the row |

**No owner decision is needed, and nothing goes to Fable.** With the patch at the end, `tapeauto`, `taperule` and `fpga-board-top` pass in the scratch copy **[run]**.

## A. The SDRAM read-back

`run()` calls every bench with `--div 20` and never with `--sdram`. Without it `tape_bench` never moves `clk_sd`, so the memory stays in reset (`ready=0` in its own Q line) and the read gives 0. The older `tape` part passes `--sdram`.

Same program, same script (`out/fpga/board/run/tape-2.script`) **[run]**:

- `--div 20`: `ready=0`, `R 00 00 00 ...`
- `--sdram`: `ready=1`, `R 05 00 ff 01 02 03 ff 07 00 ff 04 05 06 07 08 f7`: all 16 bytes right, none to bank 2.

So `ts_sdram_port.v` (`bank_m` = 1 with `w2_tape`), `ts_board_mem.v` and `ts_romctl.v` are right as written.

## B. The rule over the real ROMs

**`LOAD ""` does start a tape.** On a freshly started stock machine: started once, first program loaded and ran, stopped at the next block; the next `LOAD ""` loaded the second; `LOAD "second"` read past the first **[run]**.

1. **Test 1 leaves a refused line in the editor.** Q and ENTER give `PLOT ?`; `LOAD ""` is then typed into it (`PLOT j?""` on the screen) and ENTER is refused again. Test 2 needs a new machine.
2. **`prog()` reads the wrong memory.** `memory.ram` is indexed by the full address; the test subtracts `$4000`. It always gave an empty text, so tests 2 to 4 could not pass (this is why 4 failed although its tape had started).
3. **Leap:** the test typed `load""` without the space, which Leap takes as a program line. With the space it listens on row `$7F` and the tape starts after 8 windows. It then says `BAD TAPE VERSION` to stock's tape, so the test needs one that Leap saved. With that, both blocks load: `LOADED` **[run]**. The plan's open point (does Leap read that row?) is answered: **yes.**

**LeapNext:** its `LOAD` did not listen to the tape at all; it stopped with `RUNTIME ERROR 23` (22 for a name) in a lab machine with no storage fitted **[run]**. So card tapes are for Classic and Leap V2. Put that in its LEAPNEXT_CHANGES row.

## C. `fpga-rom-stock`

Read, then run once in the worktree: 7 scenarios equal at 1x, `bitk1` stops at K1, `gw-tape` equal, the planted byte found, and the start from a card equal for 5 frames. Late 0, refresh gap at most 707 of 1,757. The checks do test what they say. It was run directly, so `tests/run.mjs` has no record of it.

## D. Who may start the tape

`tape_block` stops the start whenever a command bank is in **or** a door opens on the fetch at `$00FC`. That is too wide. Counted in the lab with the real command banks **[run]**:

| Typed | Wants the tape | Starts as wired | Passes `$00FF` |
|---|---|---|---|
| `LOAD ""` | yes | yes | yes |
| `*load "" screen` | yes | **no**: `tapecall` keeps its bank in | yes |
| `LOAD "t:x"` | yes | **no**: the door opens, then goes on at `$00FF` | yes |
| `LOAD ""` after a broken `c:` (mode 4) | yes | **no**: the same | yes |
| `LOAD "c:hi"` | no | no | **no** |

**Fix: watch `$00FF`** (`RGOON` in the command banks). It is stock's R_TAPE 4 bytes in, inside the bytes the EXROM check covers. Every tape load passes it; a load from a file never does. `tape_block` then goes, and `ts_gateway.v` is again as in `HEAD`.

**The untested case is settled:** the tape door of `LOAD "c:..."` does not start the card's tape. New test 7 in `taperule` checks all five lines.

The compare sat in `ts_top.v`, which no bench simulates. The patch moves it into `ts_tape.v`, so `tapeauto` covers it.

## E. The late `LOAD`

"Listening" is the count of the last full window (1.16 ms). A `LOAD` fetched just before a pause ends has not been counted yet, so the tape stops, and stock fetches the address only once. Bench **[run]**: fetched 0.11 and 0.35 ms before the end, the tape stops while the loader listens; from 1.06 ms on it is right. It can hit a program that loads its next part about a second after the last one. Leap is not affected: its rule fires again after 8 windows.

**Fix:** stock's fetch itself counts as listening (`listening <= 1`, `nrd <= 16`). New test 3b.

Checked and fine: a loader that skips a data block is deaf for 1 s after its last edge, about 24,700 T-states less than the pause, so 6 windows remain **[calc]**; `LOAD "second"` shows it **[run]**.

## F. Smaller points

1. **`LOADING ORE`:** with more than 9 tapes, `LOADING ` is written over `SPACE: MORE` **[run]**. In the patch.
2. **`PLANT_TAPEBANK` check** used `&&`, so it also passed with no bytes written anywhere. In the patch.
3. **`PLANT_EXSTD`** is in `ts_top.v`, which no bench runs, and no test names it **[read]**. Remove it; it proves nothing.
4. **`ts_top.v`, RELEASE:** the comment "no route to the tape yet" is out of date; the card is the route now.
5. **`SCLD2_REST_PLAN.md` 9.5 and F-172** say `$00FC` and "no tape door opened on that fetch": change to `$00FF` as in D.
6. **The lab, not this step:** its own tape player does start during `LOAD "c:hi"` with a tape in **[run]**. The board will not. Worth a line in the list of differences.

Read and found right: the length and 1 MB limits, the wrap below video memory, padding, the image counter left alone, rewind on reset, the place kept after a stop, a card error during a load (length 0, so no half tape), EAR at 1 when nothing plays, so 1x stays the stock machine.

## What to do

1. Save the patch below as a file and `git apply` it in the worktree (checked: it applies to the tree as it is now).
2. Do F3 to F5.
3. Run once: `fpga-rom-taperule`, `fpga-board-tapeauto` (7 minutes), `fpga-board-tape` (same bench), `fpga-board-top`, `fpga-rom-tapes` and `fpga-boot` (for `boot.asm`). `fpga-board-tapeplay` at the step's end.
4. Board check, besides `LOAD ""`: `demos/scld2-picture.tap` with `*load "" screen`.

**Not done here:** no Gowin build, no board, serial port or card. `fpga-board-tape`, `fpga-rom-tapes` and `fpga-boot` were not run. Cells and timing of the fix were not measured; it takes logic out of the gateway and adds one compare that was already there. Not tried on a Pi 400.

## The patch

```diff
--- a/fpga/boards/tangnano20k/ts_top.v
+++ b/fpga/boards/tangnano20k/ts_top.v
@@ -147,7 +147,7 @@
     .mem_on(MEM_ON), .mem_sel(gw_sel_o), .mem_clr(mem_forget), .mem_q(mem_q), .mem_hit(mem_hit), .st0(st0), .st1(st1), .dma_on(DMA_ON), .dma_go(dma_go), .dma_ghv(dma_ghv), .dma_gn(dma_gn), .dp_use(dp_use), .dp_we(dp_we), .dp_addr(dp_addr), .dp_din(dp_din), .dp_q(dp_q),
     .ceil(ceil), .spd_setw(dev_spd), .spd_setv(dev_spdv), .tape(tape_playing), .spd_base(spd_base), .spd_eff(spd_eff), .spd_slow(spd_slow), .spd_ent(spd_ent), .rslot_ev(rslot_ev), .hold_run(hold_run), .sc_hold(sc_hold), .stop_left(stop_left),
     .sc_wait(sc_wait || spi_wait), .sc_on(sc_mode != 3'd0), .mv_hold((mv_busy && mvh) || (mv_left && mvf)), .io_wr_start_o(io_wr_start), .line_o(vline), .vwb(sc_wbase), .latch_o(sc_latch), .flash_o(sc_flash));
-  wire tape_in, tape_ld, w2_tape, gw_tblock; wire [21:0] tape_ld_len;     // RS: the tape from the card
+  wire tape_in, tape_ld, w2_tape; wire [21:0] tape_ld_len;     // RS: the tape from the card
   // ---- F7: the ROM controller (the boot ports, the map, the latch, the bank-2 writer, the SD card's SPI master); its registers are not reset by mrst
   wire [1:0] rc_src; wire boot_open, home_sd, ex_sd, ex_std, menu_asked; wire [7:0] rc_banks, img_err; wire [63:0] rc_name; wire w2_wr; wire [20:0] w2_addr; wire [7:0] w2_data; wire [1:0] img_t; wire [20:0] img_len; wire [15:0] img_sum;
   ts_romctl #(.TOP(TOP), .BOOT0(`TS_BOOT0), .LOADER(`TS_LOADER), .LOADER_SERIAL(`TS_REL ? 0 : 1), .FIT0(FIT0_V), .FIT1(`TS_ROM_BRAM ? 8'h82 : 8'h02)) u_rc(.clk(clk_mach), .mrst(mrst), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(rc_xsel), .xio_q(rc_xq), .gw_on(gw_on), .spd_ev(dev_spd), .spd_v(dev_spdv), .ceil(ceil), .menu_ev(menu_m[1] | dev_menu), .sel_ev(dev_sel), .sel_t(sel_t), .img_valid(img_valid), .img_byte(img_byte), .img_dst(img_dst), .img_first(img_first), .img_ready(img_ready), .ibad(img_bad), .vis(vis), .io_rd_take(io_rd_take), .io_rd_start(io_rd_start), .io_wr_start(io_wr_start), .spi_wait(spi_wait), .stor(st_stor),
@@ -164,7 +164,7 @@
     .d_req(sc_d_req), .d_addr(sc_d_addr), .d_ack(sc_d_ack), .d_rvalid(sc_d_rvalid), .d_rdata(sc_d_rdata), .d_act(sc_d_act), .slot_want(),
     .sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .sp_rwe(sp_rwe), .sp_wa(sp_wa), .sp_unfin(sp_unfin),
     .late_lines(sc_late), .wbase(sc_wbase), .mode(sc_mode), .busy(), .run(), .start(), .slot_v());
-  ts_gateway #(.SCLD2(SCLD2)) u_gw(.tape_block(gw_tblock), .newkeys(newkeys), .keys_quiet(keys_quiet), .ay2_mix(ay2_mix), .stor(st_stor), .st_rsel(st_bsel), .st_ra(st_bra), .st_we_x(st_bwe), .st_wa(st_bwa), .st_wd(st_bwd), .st_q(st_bq), .st_busy(st_bbusy), .mv_left(mv_left), .io_wr_start(io_wr_start), .sc_req(sc_req), .sc_we(sc_we), .sc_reg(sc_reg), .sc_wd(sc_wd), .sc_ack(sc_ack), .sc_rdata(sc_rdata), .sc_wait(sc_wait), .mv_busy(mv_busy), .sc_on(sc_mode != 3'd0), .clk(clk_mach), .rst(mrst), .gw_on(gw_on), .banks(rc_banks), .ex_sd(ex_sd && !ex_std), .a(a_o), .f4(f4_o), .ff7(ff_o[7]), .fetch_go(fetch_go), .read_go(read_go), .read_take(read_take), .intack(intack), .di_take(di_take),
+  ts_gateway #(.SCLD2(SCLD2)) u_gw(.newkeys(newkeys), .keys_quiet(keys_quiet), .ay2_mix(ay2_mix), .stor(st_stor), .st_rsel(st_bsel), .st_ra(st_bra), .st_we_x(st_bwe), .st_wa(st_bwa), .st_wd(st_bwd), .st_q(st_bq), .st_busy(st_bbusy), .mv_left(mv_left), .io_wr_start(io_wr_start), .sc_req(sc_req), .sc_we(sc_we), .sc_reg(sc_reg), .sc_wd(sc_wd), .sc_ack(sc_ack), .sc_rdata(sc_rdata), .sc_wait(sc_wait), .mv_busy(mv_busy), .sc_on(sc_mode != 3'd0), .clk(clk_mach), .rst(mrst), .gw_on(gw_on), .banks(rc_banks), .ex_sd(ex_sd && !ex_std), .a(a_o), .f4(f4_o), .ff7(ff_o[7]), .fetch_go(fetch_go), .read_go(read_go), .read_take(read_take), .intack(intack), .di_take(di_take),
     .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take),
     .mem_on(MEM_ON), .dma_on(DMA_ON), .mem_q(mem_q), .mem_hit(mem_hit), .st0(st0), .st1(st1), .dma_go(dma_go), .ph(ph), .tick(1'b1), .spd_base(spd_base), .ceil(ceil), .sel_o(gw_sel_o), .forget(mem_forget),
     .gw_sel(gw_sel), .gw_q(gw_q), .ov_on(gw_ov_on), .ov_open(gw_ov_open), .ov_page(ov_page), .pat_on(gw_pat_on), .pat_at(pat_at), .pat_tgt(pat_tgt), .r_bank(g_bank), .r_door(g_door), .r_ent(g_ent), .r_dma_n(dma_n_r), .r_dma_left(dma_left_r), .r_dma_err(dma_err_r), .dma_busy(), .dma_ghv(dma_ghv), .dma_gn(dma_gn),
@@ -191,9 +191,7 @@
 `else
   wire tape_std = ex_sd ? ex_std : (`TS_ROM_BRAM != 0);
 `endif
-  reg tape_sf = 1'b0;                                                       // the fetch at $00FC (R_TAPE) with the EXROM in chunk 0 and no tape door
-  always @(posedge clk_mach) tape_sf <= fetch_go && a_o == 16'h00FC && f4_o[0] && ff_o[7] && !gw_tblock;
-  ts_tape #(.SERIAL(`TS_REL ? 0 : 1)) u_tape(.ld(tape_ld), .ld_len(tape_ld_len), .stock(tape_std), .std_fetch(tape_sf), .io_rd(io_rd_take), .io_a(a_o), .tape_in(tape_in), .clk(clk_mach), .mrst(mrst), .ev_clr(th_clr), .ev_play(th_play), .ev_stop(th_stop), .tape_valid(th_valid), .tape_byte(th_byte), .tape_ready(tape_ready),
+  ts_tape #(.SERIAL(`TS_REL ? 0 : 1)) u_tape(.ld(tape_ld), .ld_len(tape_ld_len), .stock(tape_std), .fetch_go(fetch_go), .ex0(f4_o[0] && ff_o[7]), .io_rd(io_rd_take), .io_a(a_o), .tape_in(tape_in), .clk(clk_mach), .mrst(mrst), .ev_clr(th_clr), .ev_play(th_play), .ev_stop(th_stop), .tape_valid(th_valid), .tape_byte(th_byte), .tape_ready(tape_ready),
     .t_req(t_req), .t_we(t_we), .t_addr(t_addr), .t_wdata(t_wdata), .t_done(t_done), .t_q(t_q), .ear(ear), .len(tape_len), .sum(tape_sum), .playing(tape_playing));
 `endif
   ts_board_mem #(.TOP(TOP), .ROM_BRAM(`TS_ROM_BRAM)) mem(.clk_mach(clk_mach), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ph(ph), .eff(spd_eff), .rslot_ev(rslot_ev), .hold_run(hold_run), .sc_hold(sc_hold), .dma_go(dma_go), .mv_busy(mv_busy), .rd_wait(mw_rd), .wr_wait(mw_wr), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata), .ext_fq(ext_fq), .ext_fsel(ext_fsel),
--- a/fpga/boot/boot.asm
+++ b/fpga/boot/boot.asm
@@ -1308,6 +1308,8 @@
         ld bc,0
         adc hl,bc
         ld (tmp+6),hl
+        ld a,16                 ; over SPACE: MORE
+        call CLRROW
         ld a,16
         ld hl,S_LOADING
         call PUTS
--- a/fpga/rtl/board/ts_gateway.v
+++ b/fpga/rtl/board/ts_gateway.v
@@ -19,8 +19,7 @@
   output [15:0] r_dma_n, output [23:0] r_dma_left, output [7:0] r_dma_err, output dma_busy, output dma_ghv, output [12:0] dma_gn,
   // F9 part 4b: the movers' SDRAM word jobs (to ts_board_mem), port A of the display RAM (to ts_machine), the flags the bench reads
   output d_rd, output d_wr, output [1:0] d_bank, output [20:0] d_addr, output [31:0] d_wword, output [3:0] d_wmask, input [31:0] d_q, input d_ok, input slot_want, input [1:0] eff, input d_busy, output [1:0] d_mode,      // F10 (F-98): eff the CPU's speed at the go, d_busy and d_mode the movers' part of the SDRAM port's handshake above 1x
-  output dp_use, output dp_we, output [13:0] dp_addr, output [7:0] dp_din, input [7:0] dp_q, output mv_late, output mv_bad,
-  output tape_block                                  // RS: a command bank runs, or a door opens on this fetch: the card's tape does not start by itself
+  output dp_use, output dp_we, output [13:0] dp_addr, output [7:0] dp_din, input [7:0] dp_q, output mv_late, output mv_bad
 );
   wire report; wire [7:0] ay2_q;
   wire enter_ev, enter_b3, leave_err, stale_ev, hide_eff, cmd_on, in_door, s0_nz, s0_is1; wire [3:0] enter_which; wire [7:0] cmd_eff, cmd_o;
@@ -38,6 +37,5 @@
     .enter_ev(enter_ev), .enter_which(enter_which), .enter_b3(enter_b3), .leave_err(leave_err), .forget(forget), .stale_ev(stale_ev), .hide_eff(hide_eff), .report(report),
     .pat_on(pat_on), .pat_at(pat_at), .pat_tgt(pat_tgt), .ent(r_ent));
   assign ov_page = cmd_eff + 8'd8;                         // the bank-2 page of command bank n (F-62); cmd_eff < 248 when the bank exists, else ov_open and the page is not used
-  assign tape_block = gw_on && (cmd_on || enter_ev);
   assign r_bank = cmd_on ? cmd_o : 8'hFF;
 endmodule
--- a/fpga/rtl/board/ts_tape.v
+++ b/fpga/rtl/board/ts_tape.v
@@ -8,8 +8,8 @@
 // How it runs: a generator produces the next interval one interval ahead (during the one being timed: the shortest is 667 T-states, 5,336 clocks, against about 100 clocks of SDRAM access) and the timer takes it at the edge, so the
 // intervals add up without drift. The second user is shared: a read of the player first, else the write of a received byte; tape_ready is low while a received byte waits for its write.
 // A TAP whose block runs past LEN, or an empty block (n = 0), ends the tape at that block (the simulator refuses such a file when it is inserted). 1 MB at most; bytes beyond are dropped.
-// RS (F-172), a tape loaded from the SD card by the boot program: ld sets LEN (padding in the last sector is ignored) and rewinds. It starts by itself: with stock's EXROM (stock) on std_fetch, the CPU's fetch at $00FC
-// (R_TAPE) with the EXROM in chunk 0 and no tape door; with any other EXROM after 8 windows of 32,768 clocks in a row with 32 or more reads of the key row $7F (port high byte). A tape that started by itself stops at
+// RS (F-172), a tape loaded from the SD card by the boot program: ld sets LEN (padding in the last sector is ignored) and rewinds. It starts by itself: with stock's EXROM (stock) on the CPU's fetch at $00FF
+// (R_TAPE, $00FC, 4 bytes in) with the EXROM in chunk 0 (ex0): every tape load passes it, also through the tape door ("t:") or with a command bank in (*load); a load from a file never does; with any other EXROM after 8 windows of 32,768 clocks in a row with 32 or more reads of the key row $7F (port high byte). A tape that started by itself stops at
 // the end of a block's pause when nobody is listening (fewer than 16 even port reads in the last window) and keeps its place at the next block. A developer frame's play runs to the end as before.
 // A machine reset rewinds. SERIAL = 0 (the release build): no bytes from the developer frames. Planted faults (bench defines only): PLANT_NOLISTEN, PLANT_ANYEX.
 // PAUSE is a parameter only for the bench (the real value is the default).
@@ -17,7 +17,7 @@
 module ts_tape #(parameter PAUSE = 3524472, SERIAL = 1)(
   input clk, input mrst, input ev_clr, input ev_play, input ev_stop,
   input tape_valid, input [7:0] tape_byte, output tape_ready,
-  input ld, input [21:0] ld_len, input stock, input std_fetch, input io_rd, input [15:0] io_a, output tape_in,      // RS: the card's tape (see above); io_rd: the CPU takes a port byte, io_a its address
+  input ld, input [21:0] ld_len, input stock, input fetch_go, input ex0, input io_rd, input [15:0] io_a, output tape_in,      // RS: the card's tape (see above); io_rd: the CPU takes a port byte, io_a its address
   output reg t_req, output reg t_we, output reg [20:0] t_addr, output reg [7:0] t_wdata, input t_done, input [7:0] t_q,
   output ear, output reg [21:0] len, output reg [15:0] sum, output reg playing);
   localparam [21:0] FULL = 22'h100000;          // 1 MB: the SCLD 2's video memory starts at 1 MB of the same SDRAM bank (F-141)
@@ -29,6 +29,7 @@
   // ---- RS: who is listening (the windows), and the two ways a tape starts by itself
   reg [14:0] wc = 15'd0; reg [4:0] nrd = 5'd0; reg [5:0] nrow = 6'd0; reg [2:0] nwin = 3'd0; reg listening = 1'b0, other_go = 1'b0, auto_p = 1'b0;
   wire rd_even = io_rd && !io_a[0];
+  reg std_fetch = 1'b0; always @(posedge clk) std_fetch <= fetch_go && ex0 && io_a == 16'h00FF;      // stock's R_TAPE, 4 bytes in: every tape load passes it, a file load (the tape door) never does
   // ---- the generator (one interval ahead) and the timer
   localparam [2:0] P_PILOT = 3'd0, P_S1 = 3'd1, P_S2 = 3'd2, P_DATA = 3'd3, P_TAIL = 3'd4, P_PAUSE = 3'd5, P_NEXT = 3'd6;
   localparam [3:0] GS_IDLE = 4'd0, GS_RUN = 4'd1, GS_PF = 4'd2, GS_PFW = 4'd3, GS_EMIT = 4'd4, GS_H0W = 4'd6, GS_H1W = 4'd8, GS_H2W = 4'd10, GS_HF = 4'd11;
@@ -42,7 +43,7 @@
   wire stop = ev_stop || mrst || ev_clr || ld;
   wire rew = mrst || ev_clr || ld;                     // back to the first block
 `ifdef PLANT_ANYEX
-  wire auto_ev = std_fetch || (!stock && other_go);      // planted fault (bench only): $00FC starts a tape with any EXROM
+  wire auto_ev = std_fetch || (!stock && other_go);      // planted fault (bench only): $00FF starts a tape with any EXROM
 `else
   wire auto_ev = stock ? std_fetch : other_go;
 `endif
@@ -57,6 +58,7 @@
       nwin <= nrow[5] ? nwin + 3'd1 : 3'd0;             // the eighth wraps to 0: the next eight count anew
       other_go <= nrow[5] && nwin == 3'd7;
     end
+    if (std_fetch && stock) begin listening <= 1'b1; nrd <= 5'd16; end      // a LOAD in the last ms of a pause: it listens from now on, before a window has counted it
     if (mrst) begin nwin <= 3'd0; nrow <= 6'd0; other_go <= 1'b0; end
     if (!jbusy) begin
       dprev <= t_done;
--- a/fpga/sim/board/tape_bench.cpp
+++ b/fpga/sim/board/tape_bench.cpp
@@ -2,7 +2,7 @@
 // port and the chip model when the top was built with SDRAM=1), and a recorder of every change of EAR.
 // usage: tape_bench SCRIPT [--div N] [--sdram] [--edges FILE]   (--div: the sender's bit time, the top's DIV; --sdram: the top has the SDRAM chain)
 // script: SEND hex...  (bytes onto the key stream)   TAP path [chunk [gap]]  (the file as developer frames 57 AB 82 n data sum, chunk bytes (up to 255) a frame, default 255, gap machine clocks of idle after each frame)   TAPBAD path  (the first frame with a wrong sum)
-//         OUT port value  (a port write to ts_romctl, hex)   STD v   FETCH  (one tick of std_fetch)   LISTEN period hi  (from now on a read of port hi:$FE every period clocks; 0 = none)   SCAN frames  (the keyboard scan of the stock ROM: 8 rows
+//         OUT port value  (a port write to ts_romctl, hex)   STD v   FETCH [addr]  (one opcode fetch at addr, $00FF if none, with the EXROM in chunk 0)   LISTEN period hi  (from now on a read of port hi:$FE every period clocks; 0 = none)   SCAN frames  (the keyboard scan of the stock ROM: 8 rows
 //         and one more read of row $7F, once per frame of 469,504 clocks)   MEM path  (the file into the array memory at 0)   C7 (the port's value)   the writes to bank 2 and to tape space are counted: Q's b2 and tw
 //         W n  (n machine clocks, the sender runs)   WSEND  (until the sender has nothing left, plus 3,000 clocks)   MRST v   READ addr n  (SDRAM top: n bytes through the second user, printed R hex)
 //         WPLAY limit  (until the tape has played and stopped, at most limit clocks)   WSEND0  (until the sender is idle)   LENWAIT n  (clocks until LEN is n, printed L clocks)   Q  (state: len sum playing hid err tape_err ready viol clocks)   EDGES  (write the recorder's file)
@@ -30,7 +30,7 @@
 static long l_per = 0, l_cnt = 0; static int l_hi = 0; static long b2n = 0, twn = 0;
 static void after_edge() {
   nclk++;
-  m->io_rd = 0; m->std_fetch = 0;
+  m->io_rd = 0; m->fetch_go = 0;
   if (l_per > 0 && ++l_cnt >= l_per) { l_cnt = 0; m->io_a = (l_hi << 8) | 0xFE; m->io_rd = 1; }
   if (m->ear != last_ear) { last_ear = m->ear; edges.push_back({nclk, last_ear}); }
   if (!sdram) {
@@ -66,7 +66,7 @@
   for (int i = 2; i < argc; i++) { if (!strcmp(argv[i], "--div")) div_ = atoi(argv[++i]); else if (!strcmp(argv[i], "--sdram")) sdram = true; else if (!strcmp(argv[i], "--edges")) edges_path = argv[++i]; }
   m = new Vtape_top; m->mrst = 1; m->rx_dev = 1; m->rx_pico = 1; m->t_done_in = 0; m->t_q_in = 0; m->bt_en = 0; m->bt_req = 0; m->bt_we = 0; m->bt_addr = 0; m->bt_wdata = 0; m->clk_sd = 0; m->clk_mach = 0; m->clk_pix = 0; m->eval();
   if (sdram) tc = new TwoClock<Vtape_top>(m, 0, 0);
-  m->io_wr = 0; m->io_addr = 0; m->io_wdata = 0; m->stock = 0; m->std_fetch = 0; m->io_rd = 0; m->io_a = 0;
+  m->io_wr = 0; m->io_addr = 0; m->io_wdata = 0; m->stock = 0; m->fetch_go = 0; m->ex0 = 0; m->io_rd = 0; m->io_a = 0;
   run(2000); m->mrst = 0;
   if (sdram) { long g = 0; while (!m->ready_m && g++ < 2000000) run(1); }
   std::ifstream f(argv[1]); std::string line;
@@ -79,7 +79,7 @@
     }
     else if (cmd == "OUT") { std::string p, v; is >> p >> v; m->io_addr = strtoul(p.c_str(), 0, 16); m->io_wdata = strtoul(v.c_str(), 0, 16); int g = 0; while (m->ph_o != 6 && g++ < 16) run(1); m->io_wr = 1; run(1); m->io_wr = 0; run(63); }      // the port takes a write strobe at phase 6, as the CPU's
     else if (cmd == "STD") { int v; is >> v; m->stock = v; }
-    else if (cmd == "FETCH") { m->std_fetch = 1; run(1); run(3); }
+    else if (cmd == "FETCH") { std::string h = "FF"; is >> h; m->io_a = strtoul(h.c_str(), 0, 16); m->ex0 = 1; m->fetch_go = 1; run(1); run(3); }
     else if (cmd == "LISTEN") { std::string h; is >> l_per >> h; l_hi = strtoul(h.c_str(), 0, 16); l_cnt = 0; }
     else if (cmd == "SCAN") { int fr; is >> fr; static const int rows[9] = {0xFE, 0xFD, 0xFB, 0xF7, 0xEF, 0xDF, 0xBF, 0x7F, 0x7F}; for (int k = 0; k < fr; k++) { for (int r = 0; r < 9; r++) { m->io_a = (rows[r] << 8) | 0xFE; m->io_rd = 1; run(1); run(800); } run(469504 - 9 * 801); } }
     else if (cmd == "MEM") { std::string p; is >> p; std::ifstream tf(p, std::ios::binary); std::vector<uint8_t> d((std::istreambuf_iterator<char>(tf)), std::istreambuf_iterator<char>()); for (size_t i = 0; i < d.size(); i++) mem[i] = d[i]; }
--- a/fpga/sim/board/tape_top.v
+++ b/fpga/sim/board/tape_top.v
@@ -2,7 +2,7 @@
 // RS: ts_romctl (in BOOT) takes the bench's port writes (io_*), so the tape-space writes and $C2 run through it; ts_tape's fetch and port-read inputs are the bench's.
 // (SDRAM = 0: ports t_*, the bench plays the memory as a plain array) or to the SDRAM port and the chip model (SDRAM = 1, on the two clocks of harness.h; bt_* lets the bench use the second user to read the bytes back).
 module tape_top #(parameter SDRAM=0, DIV=245, PAUSE=3524472, INIT_WAIT=22500)(
-  input io_wr, input [7:0] io_addr, input [7:0] io_wdata, input stock, input std_fetch, input io_rd, input [15:0] io_a, output tape_in, output [7:0] c7, output [2:0] ph_o, output w2_wr, output w2_tape, output [20:0] w2_addr, output [7:0] w2_data,
+  input io_wr, input [7:0] io_addr, input [7:0] io_wdata, input stock, input fetch_go, input ex0, input io_rd, input [15:0] io_a, output tape_in, output [7:0] c7, output [2:0] ph_o, output w2_wr, output w2_tape, output [20:0] w2_addr, output [7:0] w2_data,
   input clk_sd, input clk_mach, input clk_pix, input mrst, input rx_dev, input rx_pico,
   output t_req, output t_we, output [20:0] t_addr, output [7:0] t_wdata, input t_done_in, input [7:0] t_q_in,
   input bt_en, input bt_req, input bt_we, input [20:0] bt_addr, input [7:0] bt_wdata,
@@ -16,7 +16,7 @@
   ts_romctl #(.BOOT0(1)) rc(.clk(clk_mach), .mrst(mrst), .spd_ev(1'b0), .spd_v(2'd0), .ceil(), .vis(1'b0), .io_rd_take(1'b0), .io_rd_start(1'b0), .io_wr_start(1'b0), .spi_wait(), .stor(), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(xs), .xio_q(xq),
     .menu_ev(1'b0), .sel_ev(1'b0), .sel_t(3'd0), .img_valid(1'b0), .img_byte(8'd0), .img_dst(2'd0), .img_first(1'b0), .img_ready(), .ibad(1'b0), .st(), .boot_open(), .home_sd(), .ex_sd(), .ex_std(), .banks(), .name(), .src(), .menu_asked(), .rst_pulse(), .gw_on(),
     .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(w2_tape), .tape_ld(tape_ld), .tape_ld_len(tape_ld_len), .tape_in(tape_in), .img_t(), .img_len(), .img_sum(), .img_err(), .spi_cs_n(), .spi_sck(), .spi_mosi(), .spi_miso(1'b1));
-  ts_tape #(PAUSE) tape(.clk(clk_mach), .mrst(mrst), .ld(tape_ld), .ld_len(tape_ld_len), .stock(stock), .std_fetch(std_fetch), .io_rd(io_rd), .io_a(io_a), .tape_in(tape_in), .ev_clr(dev_clr), .ev_play(dev_play), .ev_stop(dev_stop), .tape_valid(tape_valid), .tape_byte(tape_byte), .tape_ready(tape_ready),
+  ts_tape #(PAUSE) tape(.clk(clk_mach), .mrst(mrst), .ld(tape_ld), .ld_len(tape_ld_len), .stock(stock), .fetch_go(fetch_go), .ex0(ex0), .io_rd(io_rd), .io_a(io_a), .tape_in(tape_in), .ev_clr(dev_clr), .ev_play(dev_play), .ev_stop(dev_stop), .tape_valid(tape_valid), .tape_byte(tape_byte), .tape_ready(tape_ready),
     .t_req(tt_req), .t_we(tt_we), .t_addr(tt_addr), .t_wdata(tt_wdata), .t_done(tt_done), .t_q(tt_q), .ear(ear), .len(len), .sum(sum), .playing(playing));
   generate if (SDRAM) begin : sd
     reg [3:0] pu = 4'd0; always @(posedge clk_sd) if (pu != 4'hF) pu <= pu + 4'd1;
--- a/tests/fpga-board.mjs
+++ b/tests/fpga-board.mjs
@@ -980,7 +980,7 @@
       else console.log('1 MB limit: ' + n + ' bytes sent, LEN 1048576, the bytes past it dropped, memory above 1 MB unchanged, the pin still takes a key frame and a clear'); }
     console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
   } else if (part === 'tapeauto') {
-    // RS (F-172): the card's tape. ts_romctl writes it ($CD bit 23, $CF, $C2), ts_tape starts and stops it by itself; the fetch at $00FC and the port reads are the bench's (the rule over the real ROMs: tests/fpga-rom.mjs taperule)
+    // RS (F-172): the card's tape. ts_romctl writes it ($CD bit 23, $CF, $C2), ts_tape starts and stops it by itself; the fetch at $00FF and the port reads are the bench's (the rule over the real ROMs: tests/fpga-rom.mjs taperule)
     const mkA = (name, extra = [], defines = []) => buildBoardBench({ name, top: 'tape_top', prefix: 'Vtape_top', files, cpp: 'fpga/sim/board/tape_bench.cpp', args: ['-I' + ROOT + 'fpga/rtl', '-Wno-WIDTH', '-GSDRAM=0', '-GDIV=20', ...extra], defines, extra: [ROOT + 'out/fpga/keys.hex'] });
     const full = await mkA('tapeauto'), short = await mkA('tapeauto-short', ['-GPAUSE=200000']), nol = await mkA('tapeauto-nolisten', ['-GPAUSE=200000'], ['PLANT_NOLISTEN']), anyex = await mkA('tapeauto-anyex', ['-GPAUSE=200000'], ['PLANT_ANYEX']);
     const bank = await mkA('tapeauto-tapebank', ['-GPAUSE=200000'], ['PLANT_TAPEBANK']), twom = await mkA('tapeauto-tape2m', ['-GPAUSE=200000'], ['PLANT_TAPE2M']);
@@ -993,7 +993,7 @@
     const out = (p, v) => 'OUT ' + p + ' ' + v.toString(16);
     // load the tape as the boot program does: the address $800000, the bytes to $CF (the padding to 16 too), the true length to $CD, $C2 to $C5
     const load = (bytes) => [out('CD', 0x80), out('CD', 0), out('CD', 0), ...[...bytes, 0, 0, 0].map((b) => out('CF', b)), out('CD', 0), out('CD', bytes.length >> 8), out('CD', bytes.length & 255), out('C5', 0xC2)];
-    const run = (exe, lines, tag) => { const ef = RUN + 'tapeauto-' + tag + '.edges', r = bench(exe, lines, ['--div', '20', '--edges', ef]); let e = []; try { e = readFileSync(ef, 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)).slice(1); } catch { } const c7 = [...r.out.matchAll(/^C7 (\d+)/gm)].map((x) => Number(x[1])); return { ...r, e, c7 }; };
+    const run = (exe, lines, tag) => { const ef = RUN + 'tapeauto-' + tag + '.edges', r = bench(exe, lines, [...(exe === bsd.exe ? ['--sdram'] : ['--div', '20']), '--edges', ef]); let e = []; try { e = readFileSync(ef, 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)).slice(1); } catch { } const c7 = [...r.out.matchAll(/^C7 (\d+)/gm)].map((x) => Number(x[1])); return { ...r, e, c7 }; };
     const simEdges = (bytes) => { const p = parseTape(bytes); if (p.err) throw new Error(p.err); const tape = createTape(p.entries, p.format, 0); startTape(tape, 0); const e = []; let last = 1, lastTe = 0, t = 0;
       while (tape.state === 'playing') { earLevel(tape, t, (te, l) => { lastTe = te; if (l !== last) { e.push([te, l]); last = l; } }); t += 500000; } if (last !== 1) e.push([lastTe, 1]); return e; };
     const same = (rtl, ref) => { if (rtl.length !== ref.length) return rtl.length + ' edges, wanted ' + ref.length; const c0 = rtl[0][0]; for (let i = 0; i < ref.length; i++) if (Math.abs((rtl[i][0] - c0) / 8 - (ref[i][0] - ref[0][0])) > 1 || rtl[i][1] !== ref[i][1]) return 'edge ' + i + ' differs'; return ''; };
@@ -1005,8 +1005,8 @@
     { const r = run(bsd.exe, ['SEND 57 AB 83', 'W 3000', ...load(both), 'Q', 'READ 0 ' + both.length], 'sdram');
       if (!r.rb || r.rb.length !== both.length || r.rb.some((x, i) => x !== both[i])) fail('1 SDRAM: the tape read back from bank 1 differs: ' + (r.rb ? Array.from(r.rb) : r.out.slice(-200))); else console.log('1: the same through the SDRAM port: read back from bank 1'); }
     // 2. stock's EXROM, a listening loader: starts on the fetch, both blocks, the edges of tape.js (real pause)
-    { const r = run(full.exe, [...load(both), 'STD 1', 'LISTEN 472 7F', 'W 100000', 'Q', 'FETCH', 'WPLAY 250000000', 'Q', 'EDGES'], 'std'), [a, b] = r.q, d = same(r.e, simEdges(both));
-      if (!a || a.playing !== 0 || !b || b.playing !== 0 || d) fail('2 stock start: ' + d + ' ' + JSON.stringify([a, b])); else console.log('2: nothing until the fetch at $00FC; then both blocks, ' + r.e.length + ' edges equal to tape.js'); }
+    { const r = run(full.exe, [...load(both), 'STD 1', 'LISTEN 472 7F', 'W 100000', 'FETCH FC', 'W 2000', 'Q', 'FETCH', 'WPLAY 250000000', 'Q', 'EDGES'], 'std'), [a, b] = r.q, d = same(r.e, simEdges(both));
+      if (!a || a.playing !== 0 || !b || b.playing !== 0 || d) fail('2 stock start: ' + d + ' ' + JSON.stringify([a, b])); else console.log('2: nothing until the fetch at $00FF; then both blocks, ' + r.e.length + ' edges equal to tape.js'); }
     // 3. nobody listening at the end of the pause: stops, keeps the place; the next fetch plays the second block; a reset rewinds
     const listenOff = ['W 200000', 'LISTEN 0 0'];                       // listens while the block starts, then stops
     const script = [...load(both), 'STD 1', 'LISTEN 472 7F', 'FETCH', 'W 2000', 'LISTEN 0 0', 'WPLAY 150000000', 'Q'];
@@ -1016,7 +1016,11 @@
       if (s.e.length !== n1 + n2) fail('3 resume: ' + s.e.length + ' edges, wanted ' + (n1 + n2)); else console.log('3: the next fetch plays the second block (' + n2 + ' edges)');
       const w = run(short.exe, [...script, 'MRST 1', 'W 100', 'MRST 0', 'LISTEN 472 7F', 'W 100000', 'FETCH', 'W 2000', 'LISTEN 0 0', 'WPLAY 150000000', 'Q', 'EDGES'], 'rewind');
       if (w.e.length !== 2 * n1) fail('3 rewind: ' + w.e.length + ' edges, wanted ' + 2 * n1); else console.log('3: after a reset the next fetch plays the first block again'); }
-    // 4. another EXROM: $00FC starts nothing; 8 windows of the row $7F start it; 7 do not; the keyboard scan and another row do not
+    // 3b. a LOAD whose fetch comes 0.1 ms before the pause ends, when no window has counted its reads yet: the tape goes on
+    { const c = run(short.exe, [...load(both), 'STD 1', 'LISTEN 472 7F', 'Q', 'FETCH', 'W 2000', 'LISTEN 0 0', 'WPLAY 150000000', 'Q'], 'when'), at = c.q[1].clocks - c.q[0].clocks - 1001;
+      const l = run(short.exe, [...load(both), 'STD 1', 'LISTEN 472 7F', 'FETCH', 'W 2000', 'LISTEN 0 0', 'W ' + (at - 5004), 'Q', 'FETCH', 'LISTEN 472 7F', 'W 3000000', 'Q'], 'late');
+      if (l.q[0]?.playing !== 1 || l.q[1]?.playing !== 1) fail('3b late LOAD: ' + JSON.stringify(l.q)); else console.log('3b: a LOAD in the last 0.1 ms of the pause: the tape goes on'); }
+    // 4. another EXROM: $00FF starts nothing; 8 windows of the row $7F start it; 7 do not; the keyboard scan and another row do not
     { const w = 32768;
       const no = run(short.exe, [...load(both), 'STD 0', 'FETCH', 'W 100000', 'Q'], 'other-fetch');
       const seven = run(short.exe, [...load(both), 'STD 0', 'LISTEN 472 7F', 'W ' + 7 * w, 'LISTEN 0 0', 'W ' + 3 * w, 'Q'], 'other-7');
@@ -1027,8 +1031,8 @@
       else console.log('4: another EXROM: the fetch starts nothing; 8 windows of row $7F reads start it, 7 do not, another row and the keyboard scan do not'); }
     // 5. planted faults
     { const a = run(nol.exe, [...script, 'EDGES'], 'p-nolisten'); if (a.e.length === n1) fail('planted PLANT_NOLISTEN not found'); else console.log('5: planted PLANT_NOLISTEN: found (' + a.e.length + ' edges, not ' + n1 + ')');
-      const b = run(anyex.exe, [...load(both), 'STD 0', 'FETCH', 'W 100000', 'Q'], 'p-anyex'); if (b.q[0]?.playing !== 1) fail('planted PLANT_ANYEX not found'); else console.log('5: planted PLANT_ANYEX: found ($00FC started a tape with another EXROM)');
-      const c = run(bank.exe, [...load(both), 'Q'], 'p-bank'); if (c.q[0]?.tw !== 0 && c.q[0]?.b2 === 0) fail('planted PLANT_TAPEBANK not found'); else console.log('5: planted PLANT_TAPEBANK: found (' + c.q[0]?.b2 + ' bytes to bank 2)');
+      const b = run(anyex.exe, [...load(both), 'STD 0', 'FETCH', 'W 100000', 'Q'], 'p-anyex'); if (b.q[0]?.playing !== 1) fail('planted PLANT_ANYEX not found'); else console.log('5: planted PLANT_ANYEX: found ($00FF started a tape with another EXROM)');
+      const c = run(bank.exe, [...load(both), 'Q'], 'p-bank'); if (c.q[0]?.tw !== 0 || !(c.q[0]?.b2 > 0)) fail('planted PLANT_TAPEBANK not found'); else console.log('5: planted PLANT_TAPEBANK: found (' + c.q[0]?.b2 + ' bytes to bank 2)');
       const at = [out('CD', 0x90), out('CD', 0), out('CD', 0), out('CF', 0x5A), 'PEEK 1048576 1', 'PEEK 0 1'];                    // 1 MB and on: wraps to 0, never above 1 MB
       const good = run(short.exe, at, 'wrap'), d = run(twom.exe, at, 'p-2m');
       if (!/R 00\nR 5a/.test(good.out)) fail('5 wrap: ' + good.out.trim()); else if (!/R 5a\nR 00/.test(d.out)) fail('planted PLANT_TAPE2M not found: ' + d.out.trim()); else console.log('5: a tape write at 1 MB wraps to 0; planted PLANT_TAPE2M: found (the byte landed in the video memory)'); }
--- a/tests/fpga-rom.mjs
+++ b/tests/fpga-rom.mjs
@@ -93,38 +93,39 @@
 }
 if (part === 'taperule') {
   // taperule (RS, F-172, Node, JS only): the start and stop rule of ts_tape (windows of 32,768 machine clocks = 4,096 T at 1x; 16 even reads = listening; 8 windows of 32 reads of row $7F for another EXROM; stock's
-  // fetch at $00FC) over the real ROMs on the JS machine, with LOAD "" typed. The rule here is written from the note, not from the RTL (the RTL: fpga-board-tapeauto).
+  // fetch at $00FF) over the real ROMs on the JS machine, with LOAD "" typed. The rule here is written from the note, not from the RTL (the RTL: fpga-board-tapeauto).
   const { createMachine } = await import('../core/machine.js'), { parseTape, createTape, startTape, earLevel, resetTape } = await import('../core/tsrun/tape.js'), { toTap, testProgram } = await import('../tools/make-tape.mjs');
-  const { TICKS_PER_VT } = await import('../core/clock.js');
+  const { TICKS_PER_VT } = await import('../core/clock.js'), { leapText, screenText } = await import('./lib.mjs');
   const rd = (f) => readFileSync(ROOT + 'roms/' + f);
   const two = toTap([...testProgram('FIRST ONE LOADED', 'first'), ...testProgram('SECOND ONE LOADED', 'second')]);
-  const boot = (homeRom, exRom, stock, frames) => {
+  const boot = (homeRom, exRom, stock, frames, tap = two) => {
     const m = createMachine({ homeRom, exRom }); const S = { m, stock, tape: null, auto: false, w: 0, nrd: 0, nrow: 0, nwin: 0, listening: false, go: false, starts: 0, stops: 0, rows: 0 };
-    const fresh = () => { const p = parseTape(two); S.tape = createTape(p.entries, p.format, 0); }; fresh();
+    const fresh = () => { const p = parseTape(tap); S.tape = createTape(p.entries, p.format, 0); }; fresh();
     const now = () => Math.floor(m.bus.ticks / TICKS_PER_VT);
     const close = () => { S.listening = S.nrd >= 16; S.nwin = S.nrow >= 32 ? S.nwin + 1 : 0; if (S.nwin === 8) { S.go = true; S.nwin = 0; } if (S.nwin > S.rows) S.rows = S.nwin; S.nrd = 0; S.nrow = 0; };
     const advance = () => { const w = Math.floor(now() / 4096); if (w !== S.w) { close(); if (w > S.w + 1) close(); S.w = w; } };
-    const start = () => { if (S.tape.state === 'ready') { startTape(S.tape, now()); S.auto = true; S.starts++; } };
+    const start = () => { if (stock) { S.listening = true; S.nrd = 16; } if (S.tape.state === 'ready') { startTape(S.tape, now()); S.auto = true; S.starts++; } };
     const drain = () => { const t = S.tape, pc = t.pc; if (t.state !== 'playing') return 1; const l = earLevel(t, now(), () => {});
       if (t.state === 'playing' && t.pc !== pc && S.auto && !S.listening) { resetTape(t); S.stops++; }                      // the end of a block's pause and nobody listens
       else if (t.state === 'done') { fresh(); S.stops++; }
       return l; };
     m.keyboard.ear = (port) => { advance(); S.nrd++; if ((port >> 8) === 0x7F) S.nrow++; return drain(); };
     S.run = (n) => { for (let f = 0; f < n; f++) { const end = m.bus.frameStart + 469504; while (m.bus.frameStart < end) { const c = m.cpu.state;
-      if (stock ? (c.pc === 0x00FC && (m.memory.f4 & 1) && (m.video.portFF & 0x80)) : S.go) start(); S.go = false; m.stepInstruction(); advance(); if (S.tape.state === 'playing') drain(); } } };
+      if (stock ? (c.pc === 0x00FF && (m.memory.f4 & 1) && (m.video.portFF & 0x80)) : S.go) start(); S.go = false; m.stepInstruction(); advance(); if (S.tape.state === 'playing') drain(); } } };
     S.press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); S.run(8); m.keyboard.matrix.fill(0x1F); S.run(8); };
     S.run(frames); return S;
   };
   const J = [6, 3], SYM = [7, 1], P = [5, 0], ENTER = [6, 0];
   const block = () => S.tape.state + ' at block ' + S.tape.pc;
   // the BASIC program in memory, as text: PROG ($5C53) to VARS ($5C4B)
-  const prog = () => { const ram = S.m.memory.ram, w = (a) => ram[a - 0x4000] | (ram[a - 0x3FFF] << 8); let t = ''; for (let a = w(0x5C53); a < w(0x5C4B); a++) t += String.fromCharCode(ram[a - 0x4000]); return t; };
+  const prog = () => { const ram = S.m.memory.ram, w = (a) => ram[a] | (ram[a + 1] << 8); let t = ''; for (let a = w(0x5C53); a < w(0x5C4B); a++) t += String.fromCharCode(ram[a]); return t; };
   let S = boot(rd('ts2068-0.rom'), rd('ts2068-1.rom'), true, 150);
   { S.press([2, 0]); S.press(ENTER); S.run(100); if (S.starts) fail('1 typing started the tape'); else console.log('1: stock, typing and the key scan: the tape does not start'); }
+  S = boot(rd('ts2068-0.rom'), rd('ts2068-1.rom'), true, 150);      // a new machine: the line of test 1 was refused and is still in the editor
   const loadStock = () => { S.press(J); S.press(SYM, P); S.press(SYM, P); S.press(ENTER); };
   { loadStock(); S.run(900);
     if (S.starts !== 1 || !prog().includes('FIRST ONE') || S.tape.state !== 'ready' || S.tape.pc !== 2 || S.stops !== 1) fail('2 LOAD "": starts ' + S.starts + ' stops ' + S.stops + ', ' + block() + ', program ' + JSON.stringify(prog()));
-    else console.log('2: stock LOAD "": the tape starts by itself at $00FC, the first program loads, and it stops at the next block'); }
+    else console.log('2: stock LOAD "": the tape starts by itself at $00FF, the first program loads, and it stops at the next block'); }
   { S.press(ENTER); S.run(30); loadStock(); S.run(900);
     if (!prog().includes('SECOND ONE')) fail('3 the second LOAD "": ' + block() + ', program ' + JSON.stringify(prog())); else console.log('3: the next LOAD "" loads the second program; at its end the tape is at its start again (' + block() + ')'); }
   S = boot(rd('ts2068-0.rom'), rd('ts2068-1.rom'), true, 150);
@@ -134,9 +135,19 @@
   // Leap V2: no code of stock's at $00FC, so the key row $7F starts the tape
   S = boot(rd('leap-0.rom'), rd('leap-1.rom'), false, 200);
   { for (let i = 0; i < 6; i++) { S.press([2, 0]); S.press([4, 0]); } if (S.starts) fail('5 typing in Leap started the tape'); else console.log('5: Leap, typing: the tape does not start (at most ' + S.rows + ' windows in a row)'); }
-  S = boot(rd('leap-0.rom'), rd('leap-1.rom'), false, 200);
-  { const L = [6, 1], O = [5, 1], A = [1, 0], D = [1, 2], SPACE = [7, 0]; for (const k of [L, O, A, D]) S.press(k); S.press(SYM, P); S.press(SYM, P); S.press(ENTER); S.run(900);
-    if (S.starts < 1) fail('6 Leap LOAD "": the tape did not start (' + S.rows + ' windows)'); else console.log('6: Leap LOAD "": starts after 8 windows of row $7F; ' + block() + ', starts ' + S.starts + ', stops ' + S.stops + ', program ' + JSON.stringify(prog().slice(0, 60))); }
+  // a tape Leap itself saved (PRINT "hi", save "abc"): it refuses stock's
+  const leapTap = Uint8Array.from(Buffer.from('13000000616263202020202020200d0001810d00c00f00ff0b007072696e7420226869220da9', 'hex'));
+  S = boot(rd('leap-0.rom'), rd('leap-1.rom'), false, 300, leapTap);
+  { const L = [6, 1], O = [5, 1], A = [1, 0], D = [1, 2], SPACE = [7, 0]; for (const k of [L, O, A, D, SPACE]) S.press(k); S.press(SYM, P); S.press(SYM, P); S.press(ENTER); S.run(900);
+    const shown = leapText(S.m, rd('leap-0.rom')).filter(Boolean).join(' | ');
+    if (S.starts !== 1 || !shown.includes('LOADED')) fail('6 Leap LOAD "": starts ' + S.starts + ', stops ' + S.stops + ', ' + shown); else console.log('6: Leap LOAD "": starts after 8 windows of row $7F, both blocks load: ' + shown); }
+  // 7. with the command hardware: who fetches $00FF with the EXROM in chunk 0. The tape: LOAD "", "t:", *load (its bank stays in). A file: never
+  { const { buildCommands } = await import('../rom-ext/commands-build.mjs'), { machine, type } = await import('./commands-lib.mjs'), rom = buildCommands(rd('ts2068-0.rom')).rom;
+    const passes = (line, prepare = () => {}) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); prepare(m); type(m, line); m.keyboard.matrix[6] &= ~1; let n = 0; const from = m.bus.frameStart;
+      while (m.bus.frameStart - from < 300 * 469504) { if (m.bus.frameStart - from > 6 * 469504) m.keyboard.matrix.fill(0x1F); if (m.cpu.state.pc === 0x00FF && (m.memory.f4 & 1) && (m.video.portFF & 0x80)) n++; m.stepInstruction(); }
+      return [n, screenText(m).join(' ')]; };
+    const tape = passes('{LOAD} ""')[0], t = passes('{LOAD} "t:x"')[0], star = passes('*load "" screen')[0], stale = passes('{LOAD} ""', (m) => { m.added.commands.scratch[0] = 4; })[0], [file, shown] = passes('{LOAD} "c:hi"', (m) => m.added.storage.host.put('HI.TAP', toTap(testProgram('FROM THE FILE', 'hi'))));
+    if ([tape, t, star, stale].some((n) => n < 1) || file !== 0 || !shown.includes('FROM THE FILE')) fail('7 the tape door: ' + [tape, t, star, stale, file] + ' ' + shown.trim()); else console.log('7: LOAD "", LOAD "t:x", *load "" screen and a LOAD after a broken c: all pass $00FF; LOAD "c:hi" loads its file and never does: a tape in the card player stays still'); }
   console.log('taperule ' + Math.round((Date.now() - t0) / 1000) + ' s');
 }
 if (part === 'classic') {
```
