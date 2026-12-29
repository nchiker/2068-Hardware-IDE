// Ours (F5 part 2), MIT. The simulation top of the machine bench with the board's memory (F5_BRIEF.md part 2, -DBOARD_MEM of the machine bench): ts_machine and ts_board_mem (the ROM in block RAM, the RAM in the
// SDRAM through ts_sdram_port and fpga/sim/sd_model.v, or, with RAM_BRAM, in block RAM), on two clocks (clk = clk_mach, clk_sd = 4 x clk, edges together). Ports as fpga/sim/machine/machine_top.v plus clk_sd.
// The RAM backdoor (mbd_*) reads and writes the model's array in the lane order of F-45 (RAM offset o: word o[14:2], byte lane o[1:0]; backdoor by hierarchical reference), or the block RAM.
// mrst: the bench holds the machine still for long stretches (dbg_hold while it preloads, with dbg_cen_in low), where the real machine has none: those stretches are slots for the refresh, as a machine reset is.
module board_machine_top #(parameter TOP = 3, BOOT_F0="out/fpga/boot/boot0.hex", BOOT_F1="out/fpga/boot/boot1.hex", BOOT_F2="out/fpga/boot/boot2.hex", LOADER_SERIAL = 1, SC_TOP = 3, BOOT_F3="out/fpga/boot/boot3.hex", BOOT_F4="out/fpga/boot/boot4.hex", BOOT_F5="out/fpga/boot/boot5.hex", ROM_BRAM = 1)(      // RS: ROM_BRAM 0 is the card build (no block ROM: HOME and EXROM from bank 2)
  input  clk, input clk_sd, input tick, input rst,
  input  [39:0] keys_n, input ear, input tape, input [7:0] joy0_n, input [7:0] joy1_n, output [9:0] ay_mix,
  output pix_valid, output [8:0] pix_line, output [9:0] pix_col, output [3:0] pix_c, output frame_start, output speaker, output mic,
  input  [2:0] lat, input plant_en, input [22:0] plant_addr, input bs_mem, input bs_dma,
  input  mbd_we, input [14:0] mbd_addr, input [7:0] mbd_din, output [7:0] mbd_q,
  output [15:0] dbg_a, output [7:0] dbg_do, output [6:0] dbg_pins, output dbg_intack_n, output [7:0] dbg_di, output dbg_int_n, output dbg_cen, output [2:0] dbg_phase,
  output dbg_row_new, output [7:0] dbg_f4, output [7:0] dbg_ff, output dbg_t1, output [1:0] dbg_cyc1, output dbg_due,
  input  dbg_wait_n, input dbg_hold, input dbg_cen_in,
  output [211:0] dbg_reg, output [15:0] dbg_bwz, output dbg_bq, output dbg_bsetei,
  input  dbg_dirset, input [211:0] dbg_dir, input [15:0] dbg_dirwz, input dbg_dirq,
  input  ov_stop_en, input ov_stop, input ov_int_en, input ov_int, input ov_di_en, input [7:0] ov_di,
  input  pl_en, input [7:0] pl_f4, input [7:0] pl_ff, input [2:0] pl_ph, input [7:0] pl_lt, input [8:0] pl_line,
  input  [2:0] pl_border, input pl_mic, input pl_spk, input [7:0] pl_frames, input pl_req,
  input  pl_ayw_en, input pl_ayw_sel, input [7:0] pl_ayw_val,
  input  bd_we, input [13:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q,
  input  net_rx, output net_tx,                                               // the network's serial line (ts_net): the bench drives it high, or its pretend helper answers (--net)
  input  [17:0] bs_ms_n                                                       // the mouse's held bytes (ts_keys in the board), inverted so that an undriven bench has no mouse: {y, x, buttons}, --mouse
`ifdef BOARD_VIDEO
  // the picture (F5 part 3): the doubler on clk_pix
  , input clk_pix, input run_pix, output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output [7:0] slip,
  output lb_we, output [11:0] lb_wa, output lb_re, output [11:0] lb_ra, output mk_pulse, output [11:0] pos_hc, output [31:0] fcrc, output [15:0] fdone,
  input [15:0] hd_late, output [31:0] hd_smp, output [31:0] hd_acr, output [7:0] hd_ur, output [7:0] hd_ov, output [15:0] hd_n
`endif
  // board figures for the bench
  , output [31:0] viol, output [15:0] viol_mask, output [31:0] nref, output [31:0] max_gap, output [15:0] late_cnt, output [15:0] gap_max, output reg [31:0] pat_fq, output reg [31:0] pat_hits, output reg [31:0] pat_tag, output reg [31:0] dcap
  // F7 (BOOT_SKIP form, F7_BRIEF.md part 3): the ROM map as bench inputs (no ts_romctl: the latch is closed, Classic or a map from bank 2) and a bank-2 backdoor into the model's array (byte address b2_addr[20:0], lane order of F-45)
  , input bs_home_sd, input bs_ex_sd, input [7:0] bs_banks, input [1:0] bs_ceil, input bs_stor, input bs_vforce, input [15:0] bs_cart_on, input [15:0] bs_cart_wr,      // bs_cart_*: the cartridge's pages (F-223; bank 2 page 236 + {exrom, chunk}); not used in BOOT_RUN
  // storage S2 (tests/fpga-store-door.mjs): a visit's ticks (vx_o), its starts' places (vst_o: a fetch starts an instruction), the frame request as ts_irq holds it (vreq_o), this T-state is a 1x entry (va_o); vf_o: visits begun
  output vx_o, output vh_o, output vst_o, output vreq_o, output va_o, output [31:0] vf_o, input b2_we, input [20:0] b2_addr, input [7:0] b2_din, output [7:0] b2_q, input [20:0] b0_addr, output [7:0] b0_q, output [2:0] border_q
  , output [31:0] wk_reads, output [31:0] wk_held, output [31:0] wk_writes, output [31:0] wk_bad, output [31:0] wk_yield, output [31:0] wk_early, output [31:0] wk_hit, output [31:0] wk_stale, output [31:0] wk_free                  // W1: the waits checked against their jobs' go clocks, and the take strobes
  , output mw_o                                                                                      // W1: the CPU is held for the memory in this tick (a stop of the memory wait)
  , output dx_o                                                                                      // W3: a tick of the DMA hold's extension (the CPU held longer than the lab's hold)
  , output mvf_late, output mvf_bad                                                                   // F9 part 4b: the movers' flags (late: a display byte missed its time; bad: a read's word was not there): both must stay 0
`ifdef SCLD2_SIM
  // connected stage C4: the SCLD 2 joined as in ts_top. Bench access to video memory (the model's bank 1) and the palette, the engine's run, the mode, the late lines and the display's pixel stream
  , input [18:0] sc_va, output [7:0] sc_vq, input [7:0] sc_pa, output [23:0] sc_pq, output sc_run_o, output [2:0] sc_mode_o, output [7:0] sc_late_o, output [7:0] sc_unfin_o, output [31:0] sc_held_o, output [2:0] sc_hold_o, output [1:0] sc_eff_o
  , output [31:0] vw_n_o, output [31:0] vw_max_o, output [31:0] vw_1x_o, output [31:0] vw_4x_o, output [31:0] vw_8x_o      // SC3: CPU video writes held (all, at 1x, 4x, 8x) and the longest wait in machine clocks
  , input sc_fill_we, input [7:0] sc_fill_d                                                         // video memory written through the backdoor before the run (--sc-fill: what a power-on leaves is unknown, SC17)
  , output so_valid, output [8:0] so_line, output [9:0] so_col, output [7:0] so_idx, output so_stock, output so_two, output so_sub
`endif
  , input [7:0] st_addr, output [7:0] st_q, output [7:0] st_sel, output [7:0] st_index, output [7:0] st_scratch, output st_hit      // F8 bench only: the command store and the pair's registers, read at the end of a run (machine_build.mjs --store-dump)
`ifdef CARD_SCENE
  , output sd_cs_n, output sd_sck, output sd_mosi, input sd_miso                                     // tests/fpga-store-load.mjs: the SD pins, for the C++ card model
`endif
`ifdef BOOT_RUN
  // BOOT_RUN (F7 part 3): ts_romctl with the boot image in the boot ROM (parameters BOOT_F0-F5), BOOT0 = 1; the SD pins go out for the bench, the ROM line's registers are brought out
  , output sd_cs_n, output sd_sck, output sd_mosi, input sd_miso, output [1:0] rc_st, output [1:0] rc_src, output rc_home_sd, output rc_ex_sd, output [7:0] rc_banks, output [63:0] rc_name, output rc_menu_asked,
  output [1:0] img_t, output [20:0] img_len, output [15:0] img_sum, output [7:0] img_err, input menu_ev, output rc_pulse
`ifdef SEND_BENCH
  // the unit fpga-send-machine: ts_send wired to the machine as ts_top wires it
  , input send_rx, output send_tx
`endif
`endif
);
  // the machine's reset: the bench's, and in BOOT_RUN the 1 ms pulse of ts_romctl (F5's mrst)
  wire rst_pulse;
`ifdef BOOT_RUN
  wire rst_eff = rst || rst_pulse;
`else
  wire rst_eff = rst;
`endif
  wire io_wr, xio_sel; wire [7:0] io_addr, io_wdata, xio_q; wire [1:0] rc_ceil_w, rc_ceil;
  wire [15:0] cart_on, cart_wr; wire cart_sel; wire [3:0] cart_ix;
  wire boot_open, home_sd, ex_sd, ex_std, w2_wr, w2_tape; wire [20:0] w2_addr; wire [7:0] w2_data;
  wire rc_xsel, rc_gw_on, rc_stor; wire [7:0] rc_xq, gw_banks; wire gw_on, gw_sel; wire [7:0] gw_q;
  wire st_sel_c; wire [7:0] st_q_c; wire vis, io_rd_take;
  wire io_rd_start, io_wr_start, spi_wait;
  wire nt_sel, nt_trap, nt_bsel, nt_bwe; wire [7:0] nt_q, nt_bwd; wire [10:0] nt_bra, nt_bwa;          // network E3 (ts_net, below), as ts_top
  wire snd_sel; wire [7:0] snd_q;
`ifdef SEND_BENCH
  ts_send u_send(.clk(clk), .on(boot_open), .rx(send_rx), .tx(send_tx), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .sel(snd_sel), .q(snd_q), .active());
`else
  assign snd_sel = 1'b0; assign snd_q = 8'd0;
`endif
  wire ms_sel; wire [7:0] ms_q; wire [17:0] ms_b = ~bs_ms_n;
  assign xio_sel = rc_xsel | gw_sel | st_sel_c | nt_sel | snd_sel | ms_sel; assign xio_q = snd_sel ? snd_q : st_sel_c ? st_q_c : nt_sel ? nt_q : gw_sel ? gw_q : ms_sel ? ms_q : rc_xq;                           // F8 (2.2): the romctl's outside ports (BOOT) and the gateway's pair (RUN) share the interface
`ifdef BOOT_RUN
  // F9 (M2): the board's fit byte (ts_top.v FIT0_V: $CC | memory part $01 | SCLD 2 $02 | DMA $10); the bench has it too (M2)
  ts_romctl #(.TOP(TOP), .BOOT0(1), .LOADER_SERIAL(LOADER_SERIAL), .FIT0(
`ifdef SCLD2_SIM
    8'hDF
`else
    8'hDD
`endif
  ), .FIT1(ROM_BRAM != 0 ? 8'h80 : 8'h00)) u_rc(.clk(clk), .mrst(rst_eff || (dbg_hold && !dbg_cen_in)), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(rc_xsel), .xio_q(rc_xq), .gw_on(rc_gw_on), .spd_ev(1'b0), .spd_v(2'd0), .ceil(rc_ceil_w), .menu_ev(menu_ev), .sel_ev(1'b0), .sel_t(2'd0), .img_valid(1'b0), .img_byte(8'd0), .img_dst(2'd0), .img_first(1'b0), .img_ready(), .ibad(1'b0), .vis(vis), .io_rd_take(io_rd_take), .io_rd_start(io_rd_start), .io_wr_start(io_wr_start), .spi_wait(spi_wait), .stor(rc_stor),
    .st(rc_st), .boot_open(boot_open), .home_sd(rc_home_sd), .ex_sd(rc_ex_sd), .ex_std(ex_std), .banks(rc_banks), .name(rc_name), .src(rc_src), .menu_asked(rc_menu_asked), .rst_pulse(rst_pulse),
    .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(w2_tape), .tape_ld(), .tape_ld_len(), .tape_in(1'b0), .cart_on(cart_on), .cart_wr(cart_wr), .img_t(img_t), .img_len(img_len), .img_sum(img_sum), .img_err(img_err),
    .spi_cs_n(sd_cs_n), .spi_sck(sd_sck), .spi_mosi(sd_mosi), .spi_miso(sd_miso));
  assign rc_ceil = rc_ceil_w; assign home_sd = rc_home_sd; assign ex_sd = rc_ex_sd; assign rc_pulse = rst_pulse; assign gw_on = rc_gw_on; assign gw_banks = rc_banks;
`else
  assign rc_stor = bs_stor; assign cart_on = bs_cart_on; assign cart_wr = bs_cart_wr;
  assign rc_ceil = bs_ceil; assign rst_pulse = 1'b0;
`ifdef CARD_SCENE
  // ts_romctl only for its SPI master, which answers $C1/$C3 in a visit of the storage program (BOOT0 = 0: it starts in RUN, so no boot port is open); everything else stays the bench's inputs
  ts_romctl #(.TOP(TOP), .BOOT0(0)) u_rc(.clk(clk), .mrst(rst_eff), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(rc_xsel), .xio_q(rc_xq), .gw_on(), .spd_ev(1'b0), .spd_v(2'd0), .ceil(), .menu_ev(1'b0), .sel_ev(1'b0), .sel_t(3'd0), .img_valid(1'b0), .img_byte(8'd0), .img_dst(2'd0), .img_first(1'b0), .img_ready(), .ibad(1'b0), .vis(vis), .io_rd_take(io_rd_take), .io_rd_start(io_rd_start), .io_wr_start(io_wr_start), .spi_wait(spi_wait), .stor(),
    .st(), .boot_open(), .home_sd(), .ex_sd(), .ex_std(), .banks(), .name(), .src(), .menu_asked(), .rst_pulse(), .w2_wr(), .w2_addr(), .w2_data(), .w2_tape(), .tape_ld(), .tape_ld_len(), .tape_in(1'b0), .cart_on(), .cart_wr(), .img_t(), .img_len(), .img_sum(), .img_err(),
    .spi_cs_n(sd_cs_n), .spi_sck(sd_sck), .spi_mosi(sd_mosi), .spi_miso(sd_miso));
`else
  assign spi_wait = 1'b0; assign rc_xq = 8'd0; assign rc_xsel = 1'b0;
`endif assign boot_open = 1'b0; assign home_sd = bs_home_sd; assign ex_sd = bs_ex_sd; assign w2_wr = 1'b0; assign w2_tape = 1'b0; assign w2_addr = 21'd0; assign w2_data = 8'd0;
  assign ex_std = ROM_BRAM == 0;                                                                       // the card build's preloaded map: stock's EXROM in bank 2
  assign gw_on = bs_banks != 8'd0; assign gw_banks = bs_banks;                                         // BOOT_SKIP form (F8 part 1): the banks as a bench input
`endif
`ifdef BOARD_VIDEO
  ts_framecrc u_fcrc(.clk(clk), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .crc(fcrc), .frames_done(fdone));      // F5 part 6: the report's frame CRC
`ifdef BOARD_HDMI
  // F6 part 2: the samples come from a counter in clk (a new sample every 640 clocks, its register changing as the tick is made, as ts_audio's does) through ts_hdmi_xs; hd_late = n (not 0) makes
  // sample n change 9 clocks after the tick is made (8 after the toggle) instead of with it, once: the planted fault
  reg [9:0] hcnt = 10'd0; reg [15:0] hn = 16'd0, hsmp = 16'd0; reg htick = 1'b0; reg [3:0] hlate = 4'd0;
  always @(posedge clk) begin
    htick <= 1'b0; hcnt <= (hcnt == 10'd639) ? 10'd0 : hcnt + 10'd1;
    if (hlate != 4'd0) begin hlate <= hlate - 4'd1; if (hlate == 4'd1) hsmp <= hn; end
    if (hcnt == 10'd639) begin
      hn <= hn + 16'd1; htick <= 1'b1;
      if (hd_late != 16'd0 && hn + 16'd1 == hd_late) hlate <= 4'd9; else hsmp <= hn + 16'd1;
    end
  end
  assign hd_n = hn;
  wire x_stb; wire [15:0] x_smp;
  ts_hdmi_xs xs(.clk_mach(clk), .tick(htick), .smp_m(hsmp), .clk_pix(clk_pix), .smp_stb(x_stb), .smp_q(x_smp));
  ts_doubler #(.HDMI(1)) dbl(.clk_mach(clk), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .clk_pix(clk_pix), .run(run_pix), .mrst(rst), .smp_stb(x_stb), .smp(x_smp),
    .hd_smp(hd_smp), .hd_acr(hd_acr), .hd_ur(hd_ur), .hd_ov(hd_ov),
`else
  assign hd_n = 16'd0;
  ts_doubler dbl(.clk_mach(clk), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .clk_pix(clk_pix), .run(run_pix), .mrst(rst), .smp_stb(1'b0), .smp(16'd0),
    .hd_smp(hd_smp), .hd_acr(hd_acr), .hd_ur(hd_ur), .hd_ov(hd_ov),
`endif
    .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .slip(slip), .lb_we(lb_we), .lb_wa(lb_wa), .lb_re(lb_re), .lb_ra(lb_ra), .mk_pulse(mk_pulse), .pos_hc(pos_hc));
`endif
  wire [22:0] ext_addr; wire ext_rd, ext_wr; wire [7:0] ext_wdata, ext_rdata;
  wire [2:0] ph = dbg_phase;
  wire d_busy; wire [1:0] d_mode; wire d_rd, d_wr, d_ok, slot_want, dp_use, dp_we, mv_late, mv_bad; wire [1:0] d_bank; wire [20:0] d_addr; wire [31:0] d_wword, d_q; wire [3:0] d_wmask; wire [13:0] dp_addr; wire [7:0] dp_din, dp_q;
  wire dma_go, dma_ghv; wire [12:0] dma_gn; wire [1:0] spd_base, spd_eff; wire rslot_ev, hold_run, sc_hold; wire mw_rd, mw_wr; wire [7:0] g_sel, mem_q; wire g_forget, mem_hit, st0, st1;
  wire gw_ov_on, gw_ov_open, gw_pat_on, ext_ov, fetch_go, read_go, read_take, intack, io_t1; wire [7:0] ov_page, di_take, f4_o, ff_o; wire [15:0] pat_at, pat_tgt, a_o, g_ent; wire [3:0] g_door; wire [7:0] g_bank;
  wire ready_m;   // the machine waits for the SDRAM's power-up (the board holds it in reset until ready_m; here its tick is gated)
  wire [23:0] ext_fq; wire ext_fsel;
  // F10-2 (F-160 step 8): coverage counters for PLANT_SPD_FQPAT: ticks of a memory read in the doors' patch place (pat_hits) and, of those, ticks where the 4x late byte is the one taken (pat_fq)
  wire [7:0] pat_d = dbg_a[7:0] - pat_at[7:0];
  wire pat_rd = gw_pat_on && !dbg_pins[2] && !dbg_pins[0] && dbg_a[15:8] == pat_at[15:8] && pat_d[7:2] == 6'd0 && pat_d[1:0] != 2'd3;
  // F-161 item 5: ticks where the slow door's tag and a patched read coincide (PLANT_SPD_TAGPAT's coverage): the tagged address is read through the door's patch
  initial begin pat_fq = 32'd0; pat_hits = 32'd0; pat_tag = 32'd0; dcap = 32'd0; end
  // F-162: door captures served by the late 4x byte (read_take with the doors' char_next or taking while fq_on): printed as DCAP; 0 fails fpga-spd-dcap
  wire fqc; generate if (TOP >= 2) begin : g_fqc assign fqc = u_m.g_fq.fq_on; end else begin : g_nofqc assign fqc = 1'b0; end endgenerate
  always @(posedge clk) if (read_take && fqc && (u_gw.u_doors.char_next || u_gw.u_doors.taking)) dcap <= dcap + 32'd1;
  always @(posedge clk) begin if (pat_rd) pat_hits <= pat_hits + 32'd1; if (pat_rd && ext_fsel) pat_fq <= pat_fq + 32'd1; if (u_m.tag && u_m.pat_hit) pat_tag <= pat_tag + 32'd1; end
`ifdef SCLD2_SIM
  localparam SC = 1;
`else
  localparam SC = 0;
`endif
  wire sc_req, sc_we, sc_ack, sc_wait, mv_busy, mv_left, mv_vid, sc_busy, sc_d_req, sc_d_ack, sc_d_rvalid; wire sc_d_act; wire [5:0] sc_reg, sc_wbase; wire [7:0] sc_wd, sc_rdata; wire sc_latch, sc_flash; wire [8:0] vline;
  wire vw_hold, vw_wait, vw_want;                                                                   // SC3 (F-234), joined as in ts_top
`ifndef SCLD2_SIM
  assign vw_hold = 1'b0;
`endif
  wire scr_we, sw_req, sw_take; wire [13:0] scr_a; wire [12:0] sw_addr; wire [7:0] sw_q;      // F-231: the screen watch
  wire [2:0] sc_mode; wire [16:0] sc_d_addr; wire [31:0] sc_d_rdata;
  wire ej_t, ej_we, ej_h, ej_tk, er_t, sd_rwe; wire [14:0] ej_line; wire [2:0] sd_wa, sd_ra; wire [31:0] sd_wq, sd_rd; wire [3:0] sd_wm;      // the engine's jobs (scld2_ebuf and ts_sdram_port)
  // review 4 (W1): the DMA hold waits for the movers while the SCLD 2 is in a mode other than 0, and after a switch to mode 0 until the display's last fetch has ended and the movers are idle.
  // Code review 2: and at every speed above 1x, where a CPU read could be posted before a late mover's last write. That guard looks only at what is not yet issued to the port (mv_left): an issued word goes
  // before any CPU read there (dfirst, rq_fg), so the movers' last busy tick does not lengthen the hold.
`ifdef PLANT_WAIT_MVGUARD
  wire mv_fast = 1'b0;                                                    // planted fault (bench only): no guard above 1x
`else
  wire mv_fast = spd_eff != 2'd0;
`endif
  reg mvh = 1'b0; always @(posedge clk) if (sc_mode != 3'd0 || sc_d_act) mvh <= 1'b1; else if (!mv_busy) mvh <= 1'b0;
  reg mvf = 1'b0; always @(posedge clk) if (mv_fast) mvf <= 1'b1; else if (!mv_busy) mvf <= 1'b0;
  // ---- storage S2 (fpga/STORAGE_BRIEF.md): the registers $C0-$CF and the hidden entry of the storage program
  wire [7:0] st_wpage;                                                                              // m:: the page of the storage program's window
  wire v_start, v_take, vsub, vwin, vint, st_bsel, st_bwe, st_bbusy, v_go; wire [7:0] vbyte, st_bq, st_bwd; wire [10:0] st_bra, st_bwa;
  ts_mouseport u_mouse(.on(gw_on && !vis), .a(a_o), .btn(ms_b[1:0]), .x(ms_b[9:2]), .y(ms_b[17:10]), .sel(ms_sel), .q(ms_q));
  ts_storage u_store(.clk(clk), .rst(rst_eff), .forget(g_forget), .on(gw_on || bs_stor), .loaded(rc_stor), .force_v(bs_vforce || nt_trap), .reg_sel(g_sel),
    .v_start(v_start), .v_take(v_take), .a(a_o), .line(vline), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take),
    .vis(vis), .wpage(st_wpage), .vsub(vsub), .vbyte(vbyte), .vwin(vwin), .vint(vint), .sel(st_sel_c), .q(st_q_c), .bsel(st_bsel), .b_ra(st_bra), .b_q(st_bq), .b_we(st_bwe), .b_wa(st_bwa), .b_wd(st_bwd), .b_busy(st_bbusy), .go(v_go));
  ts_net u_net(.clk(clk), .rst(rst_eff), .forget(g_forget), .on(gw_on || bs_stor), .loaded(rc_stor), .vis(vis), .boot(boot_open), .reg_sel(g_sel),
    .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .sel(nt_sel), .q(nt_q),
    .fetch_go(fetch_go), .a(a_o), .home0(!f4_o[0] && st0), .read_take(read_take), .di_take(di_take),
    .bsel(nt_bsel), .b_ra(nt_bra), .b_q(st_bq), .b_we(nt_bwe), .b_wa(nt_bwa), .b_wd(nt_bwd), .b_busy(st_bbusy || st_bwe), .trap(nt_trap), .rx(net_rx), .tx(net_tx));
  ts_machine #(.TOP(TOP), .SCLD2(SC), .SC_TOP(SC_TOP)) u_m (.vis(vis), .wpage(st_wpage), .vsub(vsub), .vbyte(vbyte), .vwin(vwin), .vint(vint), .v_start(v_start), .v_take(v_take),
    .mw_rd(mw_rd), .mw_wr(mw_wr), .clk(clk), .tick(tick && ready_m), .rst(rst_eff), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata), .ext_fq(ext_fq), .ext_fsel(ext_fsel),
    .keys_n(keys_n), .ear(ear), .joy0_n(joy0_n), .joy1_n(joy1_n), .ay_mix(ay_mix), .dump_req(1'b0), .dump_addr(14'd0), .dump_q(), .dump_ack(), .m1_addr(), .ph_o(), .ff_o(), .border_o(border_q), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(xio_sel), .xio_q(xio_q),
    .cart_on(cart_on), .cart_wr(cart_wr), .cart_sel(cart_sel), .cart_ix(cart_ix),
    .gw_on(gw_on), .ov_on(gw_ov_on), .ov_open(gw_ov_open), .pat_on(gw_pat_on), .pat_at(pat_at), .pat_tgt(pat_tgt), .fetch_go(fetch_go), .read_go(read_go), .read_take(read_take), .intack(intack), .ext_ov(ext_ov), .di_take(di_take), .io_t1(io_t1),
    .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .a_o(a_o), .f4_o(f4_o),
    .mem_on(bs_mem), .mem_sel(g_sel), .mem_clr(g_forget), .mem_q(mem_q), .mem_hit(mem_hit), .st0(st0), .st1(st1), .dma_on(bs_dma), .dma_go(dma_go), .dma_ghv(dma_ghv), .dma_gn(dma_gn), .dp_use(dp_use), .dp_we(dp_we), .dp_addr(dp_addr), .dp_din(dp_din), .dp_q(dp_q),
    .ceil(rc_ceil), .spd_setw(1'b0), .spd_setv(2'd0), .tape(tape), .spd_base(spd_base), .spd_eff(spd_eff), .spd_slow(), .spd_ent(), .rslot_ev(rslot_ev), .hold_run(hold_run), .sc_hold(sc_hold), .stop_left(),
    .sc_wait(sc_wait || spi_wait || vw_wait), .sc_on(sc_mode != 3'd0),
`ifdef PLANT_MVHOLD4
    .mv_hold(mv_busy && sc_mode == 3'd4),                                  // planted fault (bench only): the DMA hold waits for the movers in mode 4 alone (C4's gate)
`else
`ifdef PLANT_WAIT_MVHOLD0
    .mv_hold(mv_busy && sc_mode != 3'd0),                                  // planted fault (bench only): off after a switch to mode 0
`else
    .mv_hold((mv_busy && (mvh || mv_vid)) || (mv_left && mvf)),
`endif
`endif
    .io_wr_start_o(io_wr_start), .line_o(vline), .vwb(sc_wbase), .latch_o(sc_latch), .flash_o(sc_flash),
    .scr_we(scr_we), .scr_a(scr_a), .w_req(sw_req), .w_addr(sw_addr), .w_take(sw_take), .w_q(sw_q),
    .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .frame_start(frame_start), .speaker(speaker), .mic(mic),
    .dbg_a(dbg_a), .dbg_do(dbg_do), .dbg_pins(dbg_pins), .dbg_intack_n(dbg_intack_n), .dbg_di(dbg_di), .dbg_int_n(dbg_int_n), .dbg_cen(dbg_cen), .dbg_phase(dbg_phase), .dbg_row_new(dbg_row_new), .dbg_t1(dbg_t1), .dbg_due(dbg_due), .dbg_cyc1(dbg_cyc1), .dbg_f4(dbg_f4), .dbg_ff(dbg_ff),
    .dbg_wait_n(dbg_wait_n), .dbg_hold(dbg_hold), .dbg_cen_in(dbg_cen_in), .dbg_reg(dbg_reg), .dbg_bwz(dbg_bwz), .dbg_bq(dbg_bq), .dbg_bsetei(dbg_bsetei),
    .dbg_dirset(dbg_dirset), .dbg_dir(dbg_dir), .dbg_dirwz(dbg_dirwz), .dbg_dirq(dbg_dirq),
    .ov_stop_en(ov_stop_en), .ov_stop(ov_stop), .ov_int_en(ov_int_en), .ov_int(ov_int), .ov_di_en(ov_di_en), .ov_di(ov_di),
    .pl_en(pl_en), .pl_f4(pl_f4), .pl_ff(pl_ff), .pl_ph(pl_ph), .pl_lt(pl_lt), .pl_line(pl_line), .pl_border(pl_border), .pl_mic(pl_mic), .pl_spk(pl_spk), .pl_frames(pl_frames), .pl_req(pl_req), .pl_ayw_en(pl_ayw_en), .pl_ayw_sel(pl_ayw_sel), .pl_ayw_val(pl_ayw_val),
    .bd_we(bd_we), .bd_addr(bd_addr), .bd_din(bd_din), .bd_q(bd_q));
`ifdef SCLD2_SIM
`ifdef PLANT_DOORRST
  wire sc_rst = rst_eff;                                             // planted fault (bench only): the start-up door does not reset the SCLD 2 side
`else
  wire sc_rst = rst_eff || g_forget;
`endif
  wire sp_t, sp_b, sp_rt, sp_rwe; wire [14:0] sp_line; wire [2:0] sp_wa; wire [7:0] sp_unfin;      // R2: the sprites' row jobs and the sprite lines not finished
  scld2_conn u_sc(.clk(clk), .rst(sc_rst), .c_req(sc_req), .c_we(sc_we), .c_reg(sc_reg), .c_wdata(sc_wd), .bank_in(1'b0), .c_ack(sc_ack), .c_wait(), .c_rdata(sc_rdata),
    .frame_tick(frame_start), .line_in(vline), .latch_tick(sc_latch), .flash(sc_flash), .s_valid(pix_valid), .s_line(pix_line), .s_col(pix_col), .s_c(pix_c), .o_valid(so_valid), .o_line(so_line), .o_col(so_col), .o_idx(so_idx), .o_stock(so_stock), .o_two(so_two), .o_sub(so_sub),
    .clk_p(clk), .pa_a(8'd0), .pa_q(),
    .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .clk_sd(clk_sd), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd),
    .sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .sp_rwe(sp_rwe), .sp_wa(sp_wa), .sp_unfin(sp_unfin),
    .d_req(sc_d_req), .d_addr(sc_d_addr), .d_ack(sc_d_ack), .d_rvalid(sc_d_rvalid), .d_rdata(sc_d_rdata), .d_act(sc_d_act), .slot_want(),
    .late_lines(sc_late_o), .wbase(sc_wbase), .mode(sc_mode), .busy(sc_busy), .run(sc_run_o), .start(), .slot_v(),
    .hk_we(scr_we), .hk_a(scr_a), .v_req(sw_req), .v_addr(sw_addr), .v_take(sw_take), .v_q(sw_q), .mv_vid(mv_vid), .vw_want(vw_want), .vw_hold(vw_hold));
  reg [31:0] vwn = 32'd0, vw1 = 32'd0, vw4 = 32'd0, vw8 = 32'd0, vww = 32'd0, vwm = 32'd0;
  always @(posedge clk) begin
`ifndef RAM_BRAM
    if (mem.vnew) begin
      vwn <= vwn + 32'd1;
      if (spd_eff == 2'd0) vw1 <= vw1 + 32'd1; else if (spd_eff == 2'd2) vw4 <= vw4 + 32'd1; else if (spd_eff == 2'd3) vw8 <= vw8 + 32'd1;
    end
`endif
    if (vw_wait) begin vww <= vww + 32'd1; if (vww + 32'd1 > vwm) vwm <= vww + 32'd1; end else vww <= 32'd0;
  end
  assign vw_n_o = vwn; assign vw_max_o = vwm; assign vw_1x_o = vw1; assign vw_4x_o = vw4; assign vw_8x_o = vw8;
  // the hold's ticks by kind: {the DMA's stop, the SCLD 2 wait's stop, the DMA hold's extension for the movers (SC8)}
  assign sc_unfin_o = sp_unfin;
  // the longest time a $84 write (register $52) was held, in machine clocks
  reg [31:0] hh = 32'd0, hmax = 32'd0;
  always @(posedge clk)
    if (sc_req && sc_we && sc_reg == 6'h12 && sc_wd == 8'h84 && !sc_ack) begin hh <= hh + 32'd1; if (hh + 32'd1 > hmax) hmax <= hh + 32'd1; end else hh <= 32'd0;
  assign sc_held_o = hmax;
  assign sc_mode_o = sc_mode; assign sc_eff_o = spd_eff;
  assign sc_hold_o = {u_m.u_contend.stopping && u_m.u_contend.dstop, u_m.u_contend.stopping && u_m.u_contend.wstop, u_m.u_contend.dext && u_m.u_contend.hs == 2'd2};
  wire [20:0] vw = {2'b01, 1'b1, 1'b0, sc_va[18:2]};
  assign sc_vq = model.mem[vw] >> (8 * sc_va[1:0]);
  always @(posedge clk) if (sc_fill_we) begin
    case (sc_va[1:0])
      2'd0: model.mem[vw][7:0] <= sc_fill_d; 2'd1: model.mem[vw][15:8] <= sc_fill_d; 2'd2: model.mem[vw][23:16] <= sc_fill_d; default: model.mem[vw][31:24] <= sc_fill_d;
    endcase
  end
  assign sc_pq = u_sc.u_pal.pa[sc_pa];
`ifndef RAM_BRAM
  // R3a review: the ends of a command ($52 falling) with a write of the engine's still on its way (scld2_ebuf: the job register, the open and closed lines, a write job not yet taken): must be none
  reg bz_d = 1'b0; reg [31:0] unl = 32'd0; assign wk_free = unl;
  always @(posedge clk) begin
    bz_d <= u_sc.busy;
    if (!u_sc.busy && bz_d && (u_sc.u_ebuf.jv || u_sc.u_ebuf.wo || u_sc.u_ebuf.wq != 2'd0 || (ej_t != ej_tk && ej_we))) unl <= unl + 32'd1;
  end
`else
  assign wk_free = 32'd0;
`endif
`else
  assign wk_free = 32'd0;
  assign sw_req = 1'b0; assign sw_addr = 13'd0; assign sc_busy = 1'b0; assign sc_ack = 1'b0; assign sc_rdata = 8'd0; assign sc_wbase = 6'd0; assign sc_mode = 3'd0; assign sc_d_req = 1'b0; assign sc_d_act = 1'b0; assign sc_d_addr = 17'd0; assign ej_t = 1'b0; assign ej_we = 1'b0; assign ej_h = 1'b0; assign ej_line = 15'd0; assign sd_wq = 32'd0; assign sd_wm = 4'd0; assign sp_t = 1'b0; assign sp_b = 1'b0; assign sp_line = 15'd0; assign sp_unfin = 8'd0;
`endif
  ts_gateway #(.SCLD2(SC)) u_gw(.newkeys(28'd0), .keys_quiet(), .ay2_mix(), .stor(rc_stor), .st_rsel(st_bsel || nt_bsel), .st_ra(nt_bsel ? nt_bra : st_bra), .st_we_x(st_bwe || nt_bwe), .st_wa(st_bwe ? st_bwa : nt_bwa), .st_wd(st_bwe ? st_bwd : nt_bwd), .st_q(st_bq), .st_busy(st_bbusy), .mv_left(mv_left), .mv_vid(mv_vid), .sc_busy(sc_busy), .io_wr_start(io_wr_start), .sc_req(sc_req), .sc_we(sc_we), .sc_reg(sc_reg), .sc_wd(sc_wd), .sc_ack(sc_ack), .sc_rdata(sc_rdata), .sc_wait(sc_wait), .mv_busy(mv_busy), .sc_on(sc_mode != 3'd0), .clk(clk), .rst(rst_eff), .gw_on(gw_on), .banks(gw_banks), .ex_sd(ex_sd && !ex_std), .a(a_o), .f4(f4_o), .ff7(dbg_ff[7]), .fetch_go(fetch_go), .read_go(read_go), .read_take(read_take), .intack(intack), .di_take(di_take),
    .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take),
    .mem_on(bs_mem), .dma_on(bs_dma), .mem_q(mem_q), .mem_hit(mem_hit), .st0(st0), .st1(st1), .dma_go(dma_go), .ph(ph), .tick(tick && ready_m && !dbg_hold), .spd_base(spd_base), .ceil(rc_ceil), .sel_o(g_sel), .forget(g_forget),
    .gw_sel(gw_sel), .gw_q(gw_q), .ov_on(gw_ov_on), .ov_open(gw_ov_open), .ov_page(ov_page), .pat_on(gw_pat_on), .pat_at(pat_at), .pat_tgt(pat_tgt), .r_bank(g_bank), .r_door(g_door), .r_ent(g_ent), .r_dma_n(), .r_dma_left(), .r_dma_err(), .dma_busy(), .dma_ghv(dma_ghv), .dma_gn(dma_gn),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(d_q), .d_ok(d_ok), .slot_want(slot_want), .eff(spd_eff), .d_busy(d_busy), .d_mode(d_mode), .dp_use(dp_use), .dp_we(dp_we), .dp_addr(dp_addr), .dp_din(dp_din), .dp_q(dp_q), .mv_late(mv_late), .mv_bad(mv_bad));
  // a power-on reset of the SDRAM side for the bench (the board's comes from the run register)
  reg [3:0] pu = 4'd0; always @(posedge clk_sd) if (pu != 4'hF) pu <= pu + 4'd1;
  wire rst_sd_n = (pu == 4'hF);
  wire mrst = rst_eff || (dbg_hold && !dbg_cen_in);
  wire cs_n, ras_n, cas_n, we_n; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm; wire [31:0] dq_o, dq_oen, mdq, dq_bus = (dq_o & ~dq_oen) | (mdq & dq_oen);
  wire dbg_rd_load, dbg_slot, dbg_slot_lost, t_done; wire [7:0] t_q; wire [31:0] cnt_rd, cnt_wr, cnt_ref;
`ifdef BENCH_LOAD
  // bench only (not a fault): a steady load on the tape's port, LN ticks' worth of every 1,792 (a line), the next job posted only when the one before was served (fpga/R3A_REVIEW.md)
`ifdef LOAD80
  localparam integer LN = 80;
`else
  localparam integer LN = 64;
`endif
  reg bt_req = 1'b0; reg [15:0] bt_c = 16'd0; reg bt_w = 1'b0, bt_d = 1'b0; integer bt_s = 0, bt_t = 0;
  always @(posedge clk) begin
    bt_d <= t_done; bt_req <= 1'b0; if (ready_m) bt_t <= bt_t + 1;
    if (ready_m && t_done != bt_d) begin bt_w <= 1'b0; bt_s <= bt_s + 1; if (bt_s % 1000 == 999) $display("LOAD %0d a line", (bt_s + 1) * 1792 / bt_t); end
    if (bt_c + LN >= 1792 && !bt_w && ready_m) begin bt_req <= 1'b1; bt_w <= 1'b1; bt_c <= bt_c + LN - 1792; end
    else if (bt_c < 1792) bt_c <= bt_c + LN;
  end
`elsif BENCH_TAPE
  // bench only (not a fault): a user on the tape's port, one read every 100 to 163 ticks
  reg bt_req = 1'b0; reg [7:0] bt_c = 8'd200; reg [15:0] bt_l = 16'hACE1; integer bt_s = 0; reg bt_d = 1'b0;      // bt_s: the jobs the port served (t_done toggles), printed every 500: the test demands a minimum
  always @(posedge clk) begin
    bt_d <= t_done;
    if (ready_m && t_done != bt_d) begin bt_s <= bt_s + 1; if (bt_s % 500 == 499) $display("TAPE served %0d", bt_s + 1); end
    bt_req <= 1'b0;
    if (bt_c == 8'd0) begin
      bt_req <= ready_m; bt_l <= {bt_l[14:0], bt_l[15] ^ bt_l[13] ^ bt_l[12] ^ bt_l[10]}; bt_c <= 8'd100 + {2'd0, bt_l[5:0]};
    end else bt_c <= bt_c - 8'd1;
  end
`else
  wire bt_req = 1'b0;
`endif
  ts_board_mem #(.TOP(TOP), .BOOT_F0(BOOT_F0), .BOOT_F1(BOOT_F1), .BOOT_F2(BOOT_F2), .BOOT_F3(BOOT_F3), .BOOT_F4(BOOT_F4), .BOOT_F5(BOOT_F5), .ROM_BRAM(ROM_BRAM)) mem(.vw_hold(vw_hold), .vw_wait(vw_wait), .vw_want(vw_want), .clk_mach(clk), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ph(ph), .eff(spd_eff), .rslot_ev(rslot_ev), .hold_run(hold_run), .sc_hold(sc_hold), .dma_go(dma_go), .mv_busy(mv_busy), .rd_wait(mw_rd), .wr_wait(mw_wr), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata), .ext_fq(ext_fq), .ext_fsel(ext_fsel),
    .boot_open(boot_open), .home_sd(home_sd), .ex_sd(ex_sd), .ext_ov(ext_ov), .ov_addr({vis ? {6'b111111, a_o[14:13]} : cart_sel ? 8'd236 + {4'd0, cart_ix} : ov_page, ext_addr[12:0]}), .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(d_q), .d_ok(d_ok), .slot_want(slot_want), .d_mode(d_mode), .d_busy(d_busy), .t_req(bt_req), .t_we(1'b0), .t_addr(21'd0), .t_wdata(8'd0), .t_done(t_done), .t_q(t_q), .ready_m(ready_m), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(1'b0),
    .dbg_rd_load(dbg_rd_load), .dbg_slot(dbg_slot), .dbg_slot_lost(dbg_slot_lost),
    .sc_d_req(sc_d_req), .sc_d_addr(sc_d_addr), .sc_d_ack(sc_d_ack), .sc_d_rvalid(sc_d_rvalid), .sc_d_rdata(sc_d_rdata), .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd), .sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .sp_rwe(sp_rwe), .sp_wa(sp_wa),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_bus), .plant_en(plant_en), .plant_addr(plant_addr));
  wire [2:0] mcl, mbl;
  sd_model model(.clk(clk_sd), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_i(dq_bus), .dq_o(mdq),
    .m_trcd(4'd3), .m_trp(4'd3), .m_atrcd(4'd3), .m_atrp(4'd3), .m_dly(2'd0), .m_wlo(4'd0), .m_whi(4'd15), .m_wrap(1'b0), .m_hole(5'd16), .m_badb(1'b0), .ph(6'd0), .psda(4'd0),
    .fault_en(1'b0), .fault_addr(32'd0), .fault_mask(32'd0), .viol(viol), .viol_mask(viol_mask), .nref(nref), .max_gap(max_gap), .mode_cl(mcl), .mode_bl(mbl), .inited());
  // the bank-2 backdoor: word {2'b10, b2_addr[20:2]} of the model (bank 2), byte lane b2_addr[1:0]
`ifndef RAM_BRAM
  wire [20:0] b2w = {2'b10, b2_addr[20:2]};
  wire [20:0] b0w = {2'b00, b0_addr[20:2]};                             // bank 0, read only (m:'s place, tests/fpga-store-load.mjs)
  assign b0_q = model.mem[b0w] >> (8 * b0_addr[1:0]);
  assign b2_q = model.mem[b2w] >> (8 * b2_addr[1:0]);
  always @(posedge clk) if (b2_we) begin
    case (b2_addr[1:0])
      2'd0: model.mem[b2w][7:0] <= b2_din; 2'd1: model.mem[b2w][15:8] <= b2_din; 2'd2: model.mem[b2w][23:16] <= b2_din; default: model.mem[b2w][31:24] <= b2_din;
    endcase
  end
`else
  assign b2_q = 8'd0; assign b0_q = 8'd0;
`endif
  // the RAM backdoor
`ifdef RAM_BRAM
  assign mbd_q = mem.bram[mbd_addr];
  always @(posedge clk) if (mbd_we) mem.bram[mbd_addr] <= mbd_din;
`else
  wire [20:0] bw = {8'd0, mbd_addr[14:2]};
  assign mbd_q = model.mem[bw] >> (8 * mbd_addr[1:0]);
  always @(posedge clk) if (mbd_we) begin
    case (mbd_addr[1:0])
      2'd0: model.mem[bw][7:0] <= mbd_din; 2'd1: model.mem[bw][15:8] <= mbd_din; 2'd2: model.mem[bw][23:16] <= mbd_din; default: model.mem[bw][31:24] <= mbd_din;
    endcase
  end
`endif
  assign mvf_late = mv_late; assign mvf_bad = mv_bad;
  assign vx_o = vwin; assign vh_o = vis; assign vst_o = v_start; assign vreq_o = !u_m.irq_int_n; assign va_o = u_m.u_speed.al;
  reg [31:0] vfr = 32'd0; assign vf_o = vfr; always @(posedge clk) if (v_go) vfr <= vfr + 32'd1;
  assign mw_o = u_m.u_contend.stopping && u_m.u_contend.mstop;
  assign dx_o = u_m.u_contend.stopping && u_m.u_contend.dext && u_m.u_contend.hs == 2'd2;
  // W1 (MEMORY_WAIT_DESIGN_REVIEW.md 5): each wait is compared with the value worked out from its job's go clock. A read posted above 1x, go at SDRAM clock g: rd_wait clears at the first machine edge after g+6 (4x: soon_tog) or
  // g+10 (2x: ram_r loads), and the take is at the machine edge after that at the earliest: take - g - 4 or 8 is at least 1 for every take, and at most 4 for a held one. A deferred write, the write before it gone at gp: it is posted
  // at the second machine edge after gp (post - gp in 5..8) and the CPU goes on at the edge after the post's. No take strobe may fall in a tick in which the CPU is held for the memory. (A hold that a contention or SCLD 2 stop shares
  // is left out of the upper bound.)
  reg [31:0] wkr = 32'd0, wkh = 32'd0, wkw = 32'd0, wkb = 32'd0;
`ifdef RAM_BRAM
  assign wk_yield = 32'd0; assign wk_early = 32'd0;
`endif
  assign wk_reads = wkr; assign wk_held = wkh; assign wk_writes = wkw; assign wk_bad = wkb;
`ifndef RAM_BRAM
  integer sdn = 0, g_rd = 0, g_wr = 0, gp = 0, rd_at = 0, post_at = 0;
  // W1 (fpga/stuck/W1-1.md): a DMA hold must not end with the movers busy when, at any tick from the go on, the mode was not 0, the display fetched or a display job waited in the port. From those signals, not from mvh.
  reg wk_fetch = 1'b0; reg [31:0] wke = 32'd0; assign wk_early = wke;
  wire wk_fc = sc_mode != 3'd0 || sc_d_act || mem.port.sdt != mem.port.dtk;
  always @(posedge clk) begin
    if (dma_go) wk_fetch <= wk_fc; else if (wk_fc) wk_fetch <= 1'b1;
    if (u_m.u_contend.tick && u_m.u_contend.stopping && u_m.u_contend.fin_d && mv_busy && (wk_fetch || wk_fc)) begin wke <= wke + 32'd1; if (wke < 32'd8) $display("WCHK: a DMA hold ends with the movers busy, sd clock %0d", sdn); end
  end
  reg wk_pend = 1'b0, wk_wait = 1'b0, wk_other = 1'b0, wk_f4 = 1'b0, wk_def = 1'b0;
  // the picture's guarantee (3.3, review 5): above 1x never two CPU or DMA jobs in a row while a display word waits. yld is a register, so the word has waited 3 clocks before the go.
  reg wk_lc = 1'b0; reg [2:0] wk_dw = 3'd0; reg [31:0] wky = 32'd0; assign wk_yield = wky;
  always @(posedge clk_sd) begin
    wk_dw <= {wk_dw[1:0], mem.port.d_wait};
    if (mem.port.go) begin
      wk_lc <= mem.port.cpu_go || mem.port.dma_go;
      if ((mem.port.cpu_go || mem.port.dma_go) && wk_lc && wk_dw == 3'b111 && mem.port.d_wait && mem.port.fast_s) begin wky <= wky + 32'd1; if (wky < 32'd8) $display("WCHK: a CPU or DMA job after one with a display word waiting, sd clock %0d", sdn); end
    end
    sdn <= sdn + 1;
    if (mem.port.cpu_go) begin if (mem.port.fgo || !mem.port.c_wr) g_rd <= sdn; else g_wr <= sdn; end
  end
  wire wk_tk = u_m.row_end && u_m.mem_rd && u_m.u_contend.tick;
  wire signed [31:0] wk_over = sdn - g_rd - (wk_f4 ? 32'sd10 : 32'sd14);      // clear edge - (g + 6 or 10) is 1..4, the take 4 after it: take - g - 10 or 14 in 1..4
  always @(posedge clk) begin
    if (rst_eff) begin wk_pend <= 1'b0; wk_wait <= 1'b0; wk_def <= 1'b0; end
    else begin
      if (u_m.u_contend.tick && u_m.u_contend.mw && (read_take || u_m.fetch_take)) begin wkb <= wkb + 32'd1; if (wkb < 32'd8) $display("WCHK: a take strobe while the CPU is held, sd clock %0d", sdn); end
      if (wk_pend && u_m.u_contend.tick && u_m.u_contend.cl && u_m.u_contend.mw && u_m.mem_rd) wk_wait <= 1'b1;       // held: the T-state's c_last found the read not there
      if (wk_pend && u_m.u_contend.stopping && !u_m.u_contend.mstop) wk_other <= 1'b1;
      if (wk_pend && wk_tk) begin
        wk_pend <= 1'b0; wkr <= wkr + 32'd1; if (wk_wait) wkh <= wkh + 32'd1;
        if (g_rd <= rd_at || wk_over < 1 || (wk_wait && !wk_other && wk_over > 4)) begin wkb <= wkb + 32'd1; if (wkb < 32'd8) $display("WCHK: read posted at %0d, go %0d, taken %0d, held %0d, 4x %0d", rd_at, g_rd, sdn, wk_wait, wk_f4); end
      end
      if (mem.port.ext_rd && mem.port.rd_sd && mem.port.eff != 2'd0 && !mem.port.hit) begin wk_pend <= 1'b1; wk_wait <= 1'b0; wk_other <= 1'b0; wk_f4 <= mem.port.eff >= 2'd2; rd_at <= sdn; end
      // writes
      if (mem.port.post && mem.port.wdef) begin post_at <= sdn; wk_def <= 1'b1; wkw <= wkw + 32'd1; if (sdn - g_wr < 5 || sdn - g_wr > 8) begin wkb <= wkb + 32'd1; if (wkb < 32'd8) $display("WCHK: deferred write posted at %0d, the write before it went at %0d", sdn, g_wr); end end
      if (wk_def && u_m.u_contend.tick && u_m.u_contend.cen) begin
        wk_def <= 1'b0;
        if (!u_m.u_contend.stopping || (u_m.u_contend.mstop && sdn - post_at != 4)) begin wkb <= wkb + 32'd1; if (wkb < 32'd8) $display("WCHK: deferred write posted at %0d, the CPU goes on at %0d", post_at, sdn); end
      end
    end
  end
`endif
  // W2 (MEMORY_WAIT_DESIGN.md 5): the stale check: every byte the read buffer gives is compared with the true memory byte. That is the chip model's byte, or the last write the port took if it is to this byte (it may
  // not have reached the chip yet); a DMA's go, a reset and a boot port's write end that note (the DMA writes the chip itself, after any CPU write posted before its go).
  reg [31:0] bfh = 32'd0, bfs = 32'd0; assign wk_hit = bfh; assign wk_stale = bfs;
`ifndef RAM_BRAM
  reg lw_v = 1'b0; reg [22:0] lw_a; reg [7:0] lw_d;
  wire [20:0] bfw = {mem.port.lb, mem.port.la[20:2]};
  wire [7:0] bft = (lw_v && lw_a == {mem.port.lb, mem.port.la}) ? lw_d : model.mem[bfw] >> (8 * mem.port.la[1:0]);
  always @(posedge clk) begin
    if (mrst || dma_go || mem.port.w2_wr) lw_v <= 1'b0; else if (mem.port.post) begin lw_v <= 1'b1; lw_a <= {mem.port.lb, mem.port.la}; lw_d <= ext_wdata; end
    if (mem.port.hit) begin
      bfh <= bfh + 32'd1;
      if (mem.port.hit_q !== bft) begin bfs <= bfs + 32'd1; if (bfs < 32'd8) $display("STALE: bank %0d address %05h gives %02h, memory has %02h, sd clock %0d", mem.port.lb, mem.port.la, mem.port.hit_q, bft, sdn); end
    end
  end
`endif
  assign st_q = st_addr == 8'd0 ? u_gw.u_gw.s0 : u_gw.u_gw.u_store.m[st_addr]; assign st_sel = u_gw.u_gw.sel; assign st_index = u_gw.u_gw.index; assign st_scratch = u_gw.u_gw.scratch;
  reg st_hit_r = 1'b0; assign st_hit = st_hit_r;                                                       // a pair access (the port selected) while the store is being cleared: the brief's no-access assertion
  always @(posedge clk) if (u_gw.u_gw.clearing && u_gw.gw_sel) st_hit_r <= 1'b1;
endmodule
