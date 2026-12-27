// Ours (F5 part 8), MIT. The stock TS2068 on the Tang Nano 20K (F5_BRIEF.md): the board top. Clocks (F-43): rPLL A from the MS5351's 28.224 MHz on pin 10 x 4 = 112.896 MHz (clk_sd), CLKOUTD / 4 = 28.224 MHz (clk_mach), CLKOUTP through
// an ODDR to the SDRAM chip with the dynamic phase inputs tied to SD_PHASE (the form tester X ran; with the define STATIC_PHASE the same phase as the static PSDA_SEL / DUTYDA_SEL strings, DYN_DA_EN "false"); rPLL B x 5 = 141.12 MHz
// (clk_ser), CLKDIV 5 = 28.224 MHz (clk_pix); the crystal (clk27) runs the clock check, the report and the button. The machine is ts_machine with tick = 1, its memory ts_board_mem (the ROM in block RAM, the RAM through the SDRAM port, or with
// the define RAM_BRAM in block RAM) with the second user taken by ts_tape; the picture ts_doubler and dvi_out; the keys ts_keys (the BL616's and the Pico's serial pins, the membrane's 13 wires), the sound ts_audio, the report chain
// ts_readback and the crystal's side ts_board_rst. Reset: run (crystal domain, set by the first good clock check) goes through two registers into clk_mach, which is also the SDRAM controller's reset (related clocks); the machine is held
// (mrst) until run and the SDRAM's ready_m, and for every machine reset (S1: 1 ms from ts_board_rst, or the developer frame, 1 ms from ts_keys). LEDs (active low): 2 run, 3 clock bad, 4 frame beat (bit 5 of the frame count), 5 SDRAM ready.
// The membrane rows are driven low or let go (never high): kb_row[i] = oe ? 0 : Z, with the board's pull-ups on the columns (F-41).
`include "ts_phase.vh"
`ifndef TS_GIT
`define TS_GIT 32'h00000000
`endif
// LEAN (node fpga/build/build.mjs ts --lean; budget-by-module.md): no tape player, no second key decoder (the Pico's pin), the report keeps FRAMES, CRC, PC, KEYS and the dump header only. Default: all of it.
`ifdef LEAN
`define TS_LEAN 1
`define TS_SECOND 0
`else
`define TS_LEAN 0
`define TS_SECOND 1
`endif
// LEAN_REPORT (F-152; node fpga/build/build.mjs ts --lean-report; LEAN implies it): the report's running counters read 0 (RD, WR, REF, GAP, LATE, AUD, PEAK, HID, KERR, TERR, the second pin's counts and the four HD
// lines; SCLD 2's late_lines is added to LATE in the debug build). Kept: FRAMES, CRC, PC, KEYS, the dump header, the clock check and every identity line. Programs see nothing.
`ifdef LEAN_REPORT
`define TS_LR 1
`else
`define TS_LR `TS_LEAN
`endif
// RELEASE (node fpga/build/build.mjs ts --release): what the fit is judged on. Left out: the report chain (ts_readback: stats, CRC, screen dump and every counter only it reads), pin 70 and its receiver, every developer frame on
// both pins, both 256-byte frame buffers, the image route over the serial pin. Kept: the machine, stock video, DMA, doors, the SD loader, S1, the clock check, AY, HDMI sound, the speaker, the matrix, USB keys on pin 71, the tape
// player (its inputs held in preserved registers, or it would be pruned), the SCLD 2. Same ports; uart_tx carries only ts_send (boot mode).
`ifdef RELEASE
`define TS_REL 1
`else
`define TS_REL 0
`endif
// F7: the boot loader. The default build starts in boot mode (BOOT0 1); the --ram bram build (NO_LOADER) is the bring-up fallback: no loader, Classic from the start.
`ifdef NO_LOADER
`define TS_BOOT0 0
`define TS_LOADER 0
`else
`define TS_BOOT0 1
`define TS_LOADER 1
`endif
// RS: the stock ROM comes from the SD card into the SDRAM (the default); --rom bram (define ROM_BRAM) keeps it in 12 block RAMs and starts without a card. The --ram bram build (NO_LOADER) has no SDRAM: ROM_BRAM.
`ifdef ROM_BRAM
`define TS_ROM_BRAM 1
`elsif NO_LOADER
`define TS_ROM_BRAM 1
`else
`define TS_ROM_BRAM 0
`endif
`ifdef STATIC_PHASE
`define PLLA_DA_EN "false"
`define PLLA_PSDA `TS_SD_PSDA_STR
`define PLLA_DUTY `TS_SD_DUTYDA_STR
`else
`define PLLA_DA_EN "true"
`define PLLA_PSDA "1000"
`define PLLA_DUTY "1000"
`endif
module ts_top(input clk27, input clk_ms,
  output O_sdram_clk, output O_sdram_cke, output O_sdram_cs_n, output O_sdram_cas_n, output O_sdram_ras_n, output O_sdram_wen_n,
  output [10:0] O_sdram_addr, output [1:0] O_sdram_ba, output [3:0] O_sdram_dqm, inout [31:0] IO_sdram_dq,
  output O_tmds_clk_p, output O_tmds_clk_n, output [2:0] O_tmds_data_p, output [2:0] O_tmds_data_n,
  output uart_tx, input key_rx_dev, input key_rx_pico, inout [7:0] kb_row, input [4:0] kb_col,
  input net_rx, output net_tx,                                              // the helper board's serial line (ts_net): pins 53 in, 52 out
  output pa_en, output i2s_din, output i2s_lrck, output i2s_bclk, input btn_s1, output [5:2] O_led,
  output sd_cs_n, output sd_mosi, output sd_sck, input sd_miso);          // F7: the microSD slot in SPI mode (CS 81, MOSI 82, SCK 83, MISO 84)
  localparam [3:0] SD_PHASE = `TS_SD_PHASE;
  wire clk_sd, clk_sd_p, clk_mach, lock_a, clk_ser, clk_pix, lock_b;
  rPLL #(.FCLKIN("28.224"), .DEVICE("GW2AR-18C"), .IDIV_SEL(0), .FBDIV_SEL(3), .ODIV_SEL(8), .DYN_SDIV_SEL(4), .CLKFB_SEL("internal"), .PSDA_SEL(`PLLA_PSDA), .DUTYDA_SEL(`PLLA_DUTY),
         .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN(`PLLA_DA_EN))
    u_pll_a(.CLKOUT(clk_sd), .LOCK(lock_a), .CLKOUTP(clk_sd_p), .CLKOUTD(clk_mach), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_ms), .CLKFB(1'b0),
            .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0),
`ifdef STATIC_PHASE
            .PSDA(4'b0), .DUTYDA(4'b0),
`else
            .PSDA(SD_PHASE), .DUTYDA(SD_PHASE + 4'd8),
`endif
            .FDLY(4'b1111));
  rPLL #(.FCLKIN("28.224"), .DEVICE("GW2AR-18C"), .IDIV_SEL(0), .FBDIV_SEL(4), .ODIV_SEL(4), .CLKFB_SEL("internal"), .PSDA_SEL("0000"), .DUTYDA_SEL("1000"),
         .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
    u_pll_b(.CLKOUT(clk_ser), .LOCK(lock_b), .CLKOUTP(), .CLKOUTD(), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_ms), .CLKFB(1'b0),
            .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  CLKDIV #(.DIV_MODE("5")) u_div(.CLKOUT(clk_pix), .HCLKIN(clk_ser), .RESETN(lock_b), .CALIB(1'b0));

  // ---- the crystal's side: clock check, run, S1, counters of the report
  wire run27, chk_valid, chk_ok, led_bad, s1_rst, s1_menu, gate, rd27, start27, now_a, now_b, chk_pulse, mrst_s; wire [29:0] hz_m, hz_i, hz_p; wire [13:0] lost_a, lost_b; wire [15:0] resets; wire [19:0] secs;
  reg mrst = 1'b1;
  ts_board_rst u_rst(.clk27(clk27), .lock_a(lock_a), .lock_b(lock_b), .clk_ms(clk_ms), .clk_mach(clk_mach), .clk_pix(clk_pix), .s1(btn_s1), .mrst_m(mrst),
    .run(run27), .chk_valid(chk_valid), .chk_ok(chk_ok), .led_bad(led_bad), .s1_rst(s1_rst), .s1_menu(s1_menu), .hz_m(hz_m), .hz_i(hz_i), .hz_p(hz_p), .gate(gate), .rd(rd27), .start(start27),
    .lost_a(lost_a), .lost_b(lost_b), .now_a(now_a), .now_b(now_b), .resets(resets), .secs(secs), .chk_pulse(chk_pulse), .mrst_s(mrst_s));
  // ---- into clk_mach: run and the S1 reset through two registers; the machine's hold
  reg [1:0] run_m = 2'b00, s1_m = 2'b00, menu_m = 2'b00; wire ready_m, dev_rst, rst_pulse; wire [1:0] rc_st;
  always @(posedge clk_mach) begin run_m <= {run_m[0], run27}; s1_m <= {s1_m[0], s1_rst}; menu_m <= {menu_m[0], s1_menu}; mrst <= !(run_m[1] && ready_m) || s1_m[1] || dev_rst || rst_pulse || rc_st == 2'd2; end
  wire rst_sd_n = run_m[1];

  // ---- the keys
  wire dev_spd; wire [1:0] dev_spdv;            // developer frame 8C (ts_keys), read by ts_machine and ts_romctl below
  wire [39:0] keys_n; wire [7:0] kb_row_oe; wire dev_clr, dev_play, dev_stop, dev_dump, tape_valid, tape_ready, dev_menu, dev_sel, img_valid, img_first, img_ready, img_bad; wire [2:0] sel_t; wire [1:0] img_dst; wire [7:0] img_byte; wire [15:0] hid1_cnt; wire [7:0] err1_cnt; wire [7:0] tape_byte; wire [15:0] hid_cnt; wire [7:0] err_cnt, tape_err_cnt;
  wire [27:0] newkeys; wire keys_quiet; wire [9:0] ay2_mix;      // the new keys and the second AY (the gateway)
  wire snd_sel, snd_tx, snd_on, rep_tx; wire [7:0] snd_q;            // files from the PC (ts_send, fpga/SEND.md): boot mode only
  ts_keys #(.SECOND(`TS_SECOND), .RELEASE(`TS_REL)) u_keys(.quiet(keys_quiet), .newkeys(newkeys), .clk(clk_mach), .rx_dev(key_rx_dev | snd_on), .rx_pico(key_rx_pico), .kb_col(kb_col), .kb_row_oe(kb_row_oe), .keys_n(keys_n), .dev_rst(dev_rst), .dev_clr(dev_clr), .dev_play(dev_play), .dev_stop(dev_stop), .dev_dump(dev_dump),
    .tape_valid(tape_valid), .tape_byte(tape_byte), .tape_ready(tape_ready), .dev_menu(dev_menu), .dev_sel(dev_sel), .sel_t(sel_t), .dev_spd(dev_spd), .dev_spdv(dev_spdv), .img_valid(img_valid), .img_byte(img_byte), .img_dst(img_dst), .img_first(img_first), .img_ready(img_ready), .img_bad(img_bad),
    .hid_cnt(hid_cnt), .err_cnt(err_cnt), .tape_err_cnt(tape_err_cnt), .hid1_cnt(hid1_cnt), .err1_cnt(err1_cnt));
  genvar ri; generate for (ri = 0; ri < 8; ri = ri + 1) begin : rowz assign kb_row[ri] = kb_row_oe[ri] ? 1'b0 : 1'bz; end endgenerate

  // ---- the machine
  wire [22:0] ext_addr; wire ext_rd, ext_wr; wire [7:0] ext_wdata, ext_rdata; wire [2:0] ph; wire [15:0] m1_addr; wire dump_req, dump_ack; wire [13:0] dump_addr; wire [7:0] dump_q, ff_o; wire [2:0] border_o;
  wire frame_tick; wire [15:0] peak; wire [15:0] smp_o;      // from ts_audio (the sound section)
  wire pix_valid; wire [8:0] pix_line; wire [9:0] pix_col; wire [3:0] pix_c; wire frame_start, speaker, mic, ear; wire [9:0] ay_mix;
  wire io_wr, xio_sel; wire [7:0] io_addr, io_wdata, xio_q;
  // F9: the parts this build has, in one place: the boot ROM's fit byte ($C5) and the gateway's $04 both come from these two
  wire dma_go, dma_ghv; wire [12:0] dma_gn; wire [1:0] ceil, spd_base, spd_eff; wire tape_playing; wire spd_slow, spd_ent, rslot_ev, hold_run, sc_hold; wire [5:0] stop_left; wire mw_rd, mw_wr;   // W1: the CPU waits for the SDRAM
  `ifndef TS_DMA_ON
  `define TS_DMA_ON 1'b1                                  // F9 part 5: the DMA is in the board build (a build for a stock or lean fit defines it 1'b0)
`endif
  wire d_busy; wire [1:0] d_mode; wire d_rd, d_wr, d_ok, slot_want, dp_use, dp_we; wire [1:0] d_bank; wire [20:0] d_addr; wire [31:0] d_wword, d_q; wire [3:0] d_wmask; wire [13:0] dp_addr; wire [7:0] dp_din, dp_q;       // F9 part 4b: the DMA movers' SDRAM jobs and port A of the display RAM
  localparam MEM_ON = 1'b1, DMA_ON = `TS_DMA_ON;
  localparam SCLD2 = 1;      // connected stage C4: the SCLD 2 is joined (see below)
  // bit 7: STORAGE (NEEDS.TXT), with or without ROMS/STORAGE.BIN on the card; bit 6: COMMANDS; bit 4: DMA; bit 3: KEYS2; bit 2: AY2; bit 1: SCLD2 (picture modes 1-6, sprites, DMA to video memory); bit 0: MEMORY
  localparam [7:0] FIT0_V = 8'hCC | {3'b0, DMA_ON, 2'b0, SCLD2[0], MEM_ON};
  wire rc_xsel, st_stor, st_sel_c; wire [7:0] rc_xq, st_q_c;                                                                      // ts_romctl's outside ports (BOOT) and the gateway's pair (RUN) share the machine's one outside-port interface (F8 2.2)
  wire [15:0] dma_n_r; wire [23:0] dma_left_r; wire [7:0] dma_err_r;                               // F9 (2.4): the report's DMA line
  wire gw_sel, gw_ov_on, gw_ov_open, gw_pat_on, gw_on, ext_ov, fetch_go, read_go, read_take, intack, io_t1, io_rd_start, io_rd_take; wire [7:0] gw_sel_o; wire [7:0] gw_q, ov_page, di_take, f4_o, g_bank, mem_q; wire mem_hit, st0, st1, mem_forget; wire [15:0] pat_at, pat_tgt, a_o, g_ent; wire [3:0] g_door;
  wire [15:0] cart_on, cart_wr; wire cart_sel; wire [3:0] cart_ix;      // the cartridge (F-223): bank 2 page 236 + {exrom, chunk}
  wire nt_sel, nt_trap, nt_bsel, nt_bwe; wire [7:0] nt_q, nt_bwd; wire [10:0] nt_bra, nt_bwa;      // network E3 (ts_net, below)
  assign xio_sel = rc_xsel | gw_sel | st_sel_c | snd_sel | nt_sel; assign xio_q = snd_sel ? snd_q : st_sel_c ? st_q_c : nt_sel ? nt_q : gw_sel ? gw_q : rc_xq;
  wire [23:0] ext_fq; wire ext_fsel;
  localparam SC_TOP = 3;   // W1 (MEMORY_WAIT_DESIGN.md 3.4): the top speed code in SCLD 2 modes 1-6; 3: no cap. For finding faults, not a fallback to ship
  localparam TOP = 3;      // W3 (F-181): the board's top speed, 8x (4X-2: at 4x and 8x each reader of the late byte has its own copy of rd_q and its own multiplexer, fpga/stuck/F10-4x.md; TOP = 1 is F-160's 2x board, built and tested as fpga-spd-top1)
  // Connected stage C4 (fpga/SCLD2_CONNECT_BRIEF.md): the SCLD 2 (scld2_conn) behind the gateway's registers $40-$7F, video memory in bank 1 of the SDRAM, its display in the pixel stream and its palette in the doubler.
  wire vw_hold, vw_wait, vw_want;                  // SC3: CPU video writes held while the SCLD 2 draws
  wire spi_wait; wire sc_req, sc_we, sc_ack, sc_wait, io_wr_start, mv_busy, mv_left, mv_vid, sc_busy, o_valid, o_stock, o_two, o_sub, sc_d_req, sc_d_ack, sc_d_rvalid; wire sc_d_act; wire [5:0] sc_reg, sc_wbase; wire [7:0] sc_wd, sc_rdata, o_idx, sc_late, pa_a; wire sc_latch, sc_flash; wire [8:0] vline, o_line; wire [9:0] o_col;
  wire [2:0] sc_mode; wire [23:0] pa_q; wire [16:0] sc_d_addr; wire [31:0] sc_d_rdata;
  wire scr_we, sw_req, sw_take; wire [13:0] scr_a; wire [12:0] sw_addr; wire [7:0] sw_q;      // F-231: ts_mem's hook and port B to scld2_watch
  wire ej_t, ej_we, ej_h, ej_tk, er_t, sd_rwe; wire [14:0] ej_line; wire [2:0] sd_wa, sd_ra; wire [31:0] sd_wq, sd_rd; wire [3:0] sd_wm;      // the engine's jobs (scld2_ebuf and ts_sdram_port)
  wire sp_t, sp_b, sp_rt, sp_rwe; wire [14:0] sp_line; wire [2:0] sp_wa; wire [7:0] sp_unfin;      // R2: the sprites' row jobs (scld2_spr and ts_sdram_port) and the count of sprite lines not finished
  // review 4 (W1): the DMA hold waits for the movers while the SCLD 2 is in a mode other than 0, and after a switch to mode 0 until the display's last fetch has ended and the movers are idle
  // W1: at every speed above 1x the hold also waits for what the movers have not yet issued to the port (a CPU read could be posted before a late mover's last write; an issued word goes first in the port); 1x is as before
  reg mvh = 1'b0; always @(posedge clk_mach) if (sc_mode != 3'd0 || sc_d_act) mvh <= 1'b1; else if (!mv_busy) mvh <= 1'b0;
  reg mvf = 1'b0; always @(posedge clk_mach) if (spd_eff != 2'd0) mvf <= 1'b1; else if (!mv_busy) mvf <= 1'b0;
  // ---- storage S2 (fpga/STORAGE_BRIEF.md): the registers $C0-$CF and the hidden entry of the storage program
  wire [7:0] st_wpage;                                                                              // m:: the page of the storage program's window
  wire v_start, v_take, vis, vsub, vwin, vint, st_bsel, st_bwe, st_bbusy, v_go; wire [7:0] vbyte, st_bq, st_bwd; wire [10:0] st_bra, st_bwa;
  ts_storage u_store(.clk(clk_mach), .rst(mrst), .forget(mem_forget), .on(gw_on), .loaded(st_stor), .force_v(nt_trap), .reg_sel(gw_sel_o),
    .v_start(v_start), .v_take(v_take), .a(a_o), .line(vline), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take),
    .vis(vis), .wpage(st_wpage), .vsub(vsub), .vbyte(vbyte), .vwin(vwin), .vint(vint), .sel(st_sel_c), .q(st_q_c), .bsel(st_bsel), .b_ra(st_bra), .b_q(st_bq), .b_we(st_bwe), .b_wa(st_bwa), .b_wd(st_bwd), .b_busy(st_bbusy), .go(v_go));
  wire boot_open;      // the boot latch (ts_romctl, below): high while the boot program runs
  // ---- network E3 (fpga/NET_WIRE.md): the registers $D0-$DF and the serial line to the helper board; it shares the storage program, its visits and the store's block RAM
  ts_net u_net(.clk(clk_mach), .rst(mrst), .forget(mem_forget), .on(gw_on), .loaded(st_stor), .vis(vis), .boot(boot_open), .reg_sel(gw_sel_o),
    .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .sel(nt_sel), .q(nt_q),
    .fetch_go(fetch_go), .a(a_o), .home0(!f4_o[0] && st0), .read_take(read_take), .di_take(di_take),
    .bsel(nt_bsel), .b_ra(nt_bra), .b_q(st_bq), .b_we(nt_bwe), .b_wa(nt_bwa), .b_wd(nt_bwd), .b_busy(st_bbusy || st_bwe), .trap(nt_trap), .rx(net_rx), .tx(net_tx));
  ts_machine #(.TOP(TOP), .SCLD2(SCLD2), .SC_TOP(SC_TOP)) u_m(.vis(vis), .wpage(st_wpage), .vsub(vsub), .vbyte(vbyte), .vwin(vwin), .vint(vint), .v_start(v_start), .v_take(v_take),
    .mw_rd(mw_rd), .mw_wr(mw_wr), .clk(clk_mach), .tick(1'b1), .rst(mrst), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata), .ext_fq(ext_fq), .ext_fsel(ext_fsel),
    .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .frame_start(frame_start), .keys_n(keys_n), .ear(ear), .joy0_n(8'hFF), .joy1_n(8'hFF),
    .speaker(speaker), .mic(mic), .ay_mix(ay_mix), .dump_req(dump_req), .dump_addr(dump_addr), .dump_q(dump_q), .dump_ack(dump_ack), .m1_addr(m1_addr), .ph_o(ph), .ff_o(ff_o), .border_o(border_o),
    .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(xio_sel), .xio_q(xio_q),
    .cart_on(cart_on), .cart_wr(cart_wr), .cart_sel(cart_sel), .cart_ix(cart_ix),
    .gw_on(gw_on), .ov_on(gw_ov_on), .ov_open(gw_ov_open), .pat_on(gw_pat_on), .pat_at(pat_at), .pat_tgt(pat_tgt), .fetch_go(fetch_go), .read_go(read_go), .read_take(read_take), .intack(intack), .ext_ov(ext_ov), .di_take(di_take), .io_t1(io_t1),
    .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .a_o(a_o), .f4_o(f4_o),
    .mem_on(MEM_ON), .mem_sel(gw_sel_o), .mem_clr(mem_forget), .mem_q(mem_q), .mem_hit(mem_hit), .st0(st0), .st1(st1), .dma_on(DMA_ON), .dma_go(dma_go), .dma_ghv(dma_ghv), .dma_gn(dma_gn), .dp_use(dp_use), .dp_we(dp_we), .dp_addr(dp_addr), .dp_din(dp_din), .dp_q(dp_q),
    .ceil(ceil), .spd_setw(dev_spd), .spd_setv(dev_spdv), .tape(tape_playing), .spd_base(spd_base), .spd_eff(spd_eff), .spd_slow(spd_slow), .spd_ent(spd_ent), .rslot_ev(rslot_ev), .hold_run(hold_run), .sc_hold(sc_hold), .stop_left(stop_left),
    .sc_wait(sc_wait || spi_wait || vw_wait), .sc_on(sc_mode != 3'd0), .mv_hold((mv_busy && (mvh || mv_vid)) || (mv_left && mvf)), .io_wr_start_o(io_wr_start), .line_o(vline), .vwb(sc_wbase), .latch_o(sc_latch), .flash_o(sc_flash),
    .scr_we(scr_we), .scr_a(scr_a), .w_req(sw_req), .w_addr(sw_addr), .w_take(sw_take), .w_q(sw_q));
  wire tape_in, tape_ld, w2_tape; wire [21:0] tape_ld_len;     // RS: the tape from the card  // ---- F7: the ROM controller (the boot ports, the map, the latch, the bank-2 writer, the SD card's SPI master); its registers are not reset by mrst
  wire [1:0] rc_src; wire home_sd, ex_sd, ex_std, menu_asked; wire [7:0] rc_banks, img_err; wire [63:0] rc_name; wire w2_wr; wire [20:0] w2_addr; wire [7:0] w2_data; wire [1:0] img_t; wire [20:0] img_len; wire [15:0] img_sum;
  ts_romctl #(.TOP(TOP), .BOOT0(`TS_BOOT0), .LOADER(`TS_LOADER), .LOADER_SERIAL(`TS_REL ? 0 : 1), .FIT0(FIT0_V), .FIT1(`TS_ROM_BRAM ? 8'h82 : 8'h02)) u_rc(.clk(clk_mach), .mrst(mrst), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(rc_xsel), .xio_q(rc_xq), .gw_on(gw_on), .spd_ev(dev_spd), .spd_v(dev_spdv), .ceil(ceil), .menu_ev(menu_m[1] | dev_menu), .sel_ev(dev_sel), .sel_t(sel_t), .img_valid(img_valid), .img_byte(img_byte), .img_dst(img_dst), .img_first(img_first), .img_ready(img_ready), .ibad(img_bad), .vis(vis), .io_rd_take(io_rd_take), .io_rd_start(io_rd_start), .io_wr_start(io_wr_start), .spi_wait(spi_wait), .stor(st_stor),
    .st(rc_st), .boot_open(boot_open), .home_sd(home_sd), .ex_sd(ex_sd), .ex_std(ex_std), .banks(rc_banks), .name(rc_name), .src(rc_src), .menu_asked(menu_asked), .rst_pulse(rst_pulse),
    .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(w2_tape), .tape_ld(tape_ld), .tape_ld_len(tape_ld_len), .tape_in(tape_in), .cart_on(cart_on), .cart_wr(cart_wr), .img_t(img_t), .img_len(img_len), .img_sum(img_sum), .img_err(img_err),
    .spi_cs_n(sd_cs_n), .spi_sck(sd_sck), .spi_mosi(sd_mosi), .spi_miso(sd_miso));
  ts_send u_send(.clk(clk_mach), .on(boot_open), .rx(key_rx_dev), .tx(snd_tx), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .sel(snd_sel), .q(snd_q), .active(snd_on));

  // ---- F8: the gateway (the pair, the registers, the store, the bank switch, the doors)
  // the SCLD 2 side is reset by the machine's reset or the start-up door ($0D31, NEW: JS reset() resets every part)
  scld2_conn u_sc(.clk(clk_mach), .rst(mrst || mem_forget), .c_req(sc_req), .c_we(sc_we), .c_reg(sc_reg), .c_wdata(sc_wd), .bank_in(1'b0), .c_ack(sc_ack), .c_wait(), .c_rdata(sc_rdata),
    .frame_tick(frame_start), .line_in(vline), .latch_tick(sc_latch), .flash(sc_flash), .s_valid(pix_valid), .s_line(pix_line), .s_col(pix_col), .s_c(pix_c), .o_valid(o_valid), .o_line(o_line), .o_col(o_col), .o_idx(o_idx), .o_stock(o_stock), .o_two(o_two), .o_sub(o_sub),
    .clk_p(clk_pix), .pa_a(pa_a), .pa_q(pa_q),
    .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .clk_sd(clk_sd), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd),
    .d_req(sc_d_req), .d_addr(sc_d_addr), .d_ack(sc_d_ack), .d_rvalid(sc_d_rvalid), .d_rdata(sc_d_rdata), .d_act(sc_d_act), .slot_want(),
    .sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .sp_rwe(sp_rwe), .sp_wa(sp_wa), .sp_unfin(sp_unfin),
    .late_lines(sc_late), .wbase(sc_wbase), .mode(sc_mode), .busy(sc_busy), .run(), .start(), .slot_v(),
    .hk_we(scr_we), .hk_a(scr_a), .v_req(sw_req), .v_addr(sw_addr), .v_take(sw_take), .v_q(sw_q), .mv_vid(mv_vid), .vw_want(vw_want), .vw_hold(vw_hold));      // F-231: the screen watch
  ts_gateway #(.SCLD2(SCLD2)) u_gw(.newkeys(newkeys), .keys_quiet(keys_quiet), .ay2_mix(ay2_mix), .stor(st_stor), .st_rsel(st_bsel || nt_bsel), .st_ra(nt_bsel ? nt_bra : st_bra), .st_we_x(st_bwe || nt_bwe), .st_wa(st_bwe ? st_bwa : nt_bwa), .st_wd(st_bwe ? st_bwd : nt_bwd), .st_q(st_bq), .st_busy(st_bbusy), .mv_left(mv_left), .mv_vid(mv_vid), .sc_busy(sc_busy), .io_wr_start(io_wr_start), .sc_req(sc_req), .sc_we(sc_we), .sc_reg(sc_reg), .sc_wd(sc_wd), .sc_ack(sc_ack), .sc_rdata(sc_rdata), .sc_wait(sc_wait), .mv_busy(mv_busy), .sc_on(sc_mode != 3'd0), .clk(clk_mach), .rst(mrst), .gw_on(gw_on), .banks(rc_banks), .ex_sd(ex_sd && !ex_std), .a(a_o), .f4(f4_o), .ff7(ff_o[7]), .fetch_go(fetch_go), .read_go(read_go), .read_take(read_take), .intack(intack), .di_take(di_take),
    .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take),
    .mem_on(MEM_ON), .dma_on(DMA_ON), .mem_q(mem_q), .mem_hit(mem_hit), .st0(st0), .st1(st1), .dma_go(dma_go), .ph(ph), .tick(1'b1), .spd_base(spd_base), .ceil(ceil), .sel_o(gw_sel_o), .forget(mem_forget),
    .gw_sel(gw_sel), .gw_q(gw_q), .ov_on(gw_ov_on), .ov_open(gw_ov_open), .ov_page(ov_page), .pat_on(gw_pat_on), .pat_at(pat_at), .pat_tgt(pat_tgt), .r_bank(g_bank), .r_door(g_door), .r_ent(g_ent), .r_dma_n(dma_n_r), .r_dma_left(dma_left_r), .r_dma_err(dma_err_r), .dma_busy(), .dma_ghv(dma_ghv), .dma_gn(dma_gn),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(d_q), .d_ok(d_ok), .slot_want(slot_want), .eff(spd_eff), .d_busy(d_busy), .d_mode(d_mode), .dp_use(dp_use), .dp_we(dp_we), .dp_addr(dp_addr), .dp_din(dp_din), .dp_q(dp_q), .mv_late(), .mv_bad());

  // ---- the memory and the tape on its second user
  wire cs_n, ras_n, cas_n, we_n; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm; wire [31:0] dq_o, dq_oen;
  wire [31:0] cnt_rd, cnt_wr, cnt_ref; wire [15:0] gap_max, late_cnt; wire gap_clr, peak_clr; wire t_done; wire [7:0] t_q; wire dbg_rd_load, dbg_slot, dbg_slot_lost;
  wire t_req, t_we; wire [20:0] t_addr; wire [7:0] t_wdata; wire [21:0] tape_len; wire [15:0] tape_sum;
`ifdef LEAN
  // LEAN: no tape player (an SD card plays tapes): its bytes are taken and dropped, EAR stays 0, the memory port's second user is idle
  assign t_req = 1'b0; assign t_we = 1'b0; assign t_addr = 21'd0; assign t_wdata = 8'd0; assign ear = 1'b0; assign tape_len = 22'd0; assign tape_sum = 16'd0; assign tape_playing = 1'b0; assign tape_in = 1'b0; assign tape_ready = 1'b1;
`else
`ifdef RELEASE
  // the release build fills the tape from the SD card (ld); the developer frames' inputs are held in preserved registers
  (* syn_preserve = 1 *) reg th_clr = 1'b0, th_play = 1'b0, th_stop = 1'b0, th_valid = 1'b0; (* syn_preserve = 1 *) reg [7:0] th_byte = 8'd0;
  always @(posedge clk_mach) begin th_clr <= dev_clr; th_play <= dev_play; th_stop <= dev_stop; th_valid <= tape_valid; th_byte <= tape_byte; end
`else
  wire th_clr = dev_clr, th_play = dev_play, th_stop = dev_stop, th_valid = tape_valid; wire [7:0] th_byte = tape_byte;
`endif
  // RS (F-172): the card's tape starts by itself. Stock's EXROM is the built-in one, or the one in bank 2 that the boot program found to be stock's (ex_std)
  wire tape_std = ex_sd ? ex_std : (`TS_ROM_BRAM != 0);
  ts_tape #(.SERIAL(`TS_REL ? 0 : 1)) u_tape(.ld(tape_ld), .ld_len(tape_ld_len), .stock(tape_std), .fetch_go(fetch_go), .ex0(f4_o[0] && ff_o[7]), .io_rd(io_rd_take), .io_a(a_o), .tape_in(tape_in), .clk(clk_mach), .mrst(mrst), .ev_clr(th_clr), .ev_play(th_play), .ev_stop(th_stop), .tape_valid(th_valid), .tape_byte(th_byte), .tape_ready(tape_ready),
    .t_req(t_req), .t_we(t_we), .t_addr(t_addr), .t_wdata(t_wdata), .t_done(t_done), .t_q(t_q), .ear(ear), .len(tape_len), .sum(tape_sum), .playing(tape_playing));
`endif
  ts_board_mem #(.TOP(TOP), .ROM_BRAM(`TS_ROM_BRAM)) mem(.vw_hold(vw_hold), .vw_wait(vw_wait), .vw_want(vw_want), .clk_mach(clk_mach), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ph(ph), .eff(spd_eff), .rslot_ev(rslot_ev), .hold_run(hold_run), .sc_hold(sc_hold), .dma_go(dma_go), .mv_busy(mv_busy), .rd_wait(mw_rd), .wr_wait(mw_wr), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata), .ext_fq(ext_fq), .ext_fsel(ext_fsel),
    .boot_open(boot_open), .home_sd(home_sd), .ex_sd(ex_sd), .ext_ov(ext_ov), .ov_addr({vis ? {6'b111111, a_o[14:13]} : cart_sel ? 8'd236 + {4'd0, cart_ix} : ov_page, ext_addr[12:0]}), .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(w2_tape),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(d_q), .d_ok(d_ok), .slot_want(slot_want), .d_mode(d_mode), .d_busy(d_busy),
    .t_req(t_req), .t_we(t_we), .t_addr(t_addr), .t_wdata(t_wdata), .t_done(t_done), .t_q(t_q), .ready_m(ready_m), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(gap_clr),
    .dbg_rd_load(dbg_rd_load), .dbg_slot(dbg_slot), .dbg_slot_lost(dbg_slot_lost),
    .sc_d_req(sc_d_req), .sc_d_addr(sc_d_addr), .sc_d_ack(sc_d_ack), .sc_d_rvalid(sc_d_rvalid), .sc_d_rdata(sc_d_rdata), .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd), .sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .sp_rwe(sp_rwe), .sp_wa(sp_wa),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(IO_sdram_dq));
  // one tri-state per data bit, each with its own active-low output-enable register in the controller (F-15); the chip's clock leaves through an ODDR on the shifted rPLL output
  genvar gi; generate for (gi = 0; gi < 32; gi = gi + 1) begin : dqz assign IO_sdram_dq[gi] = dq_oen[gi] ? 1'bz : dq_o[gi]; end endgenerate
  ODDR #(.TXCLK_POL(1'b0)) u_clk_out(.D0(1'b1), .D1(1'b0), .TX(1'b0), .CLK(clk_sd_p), .Q0(O_sdram_clk), .Q1());
  assign O_sdram_cke = 1'b1; assign O_sdram_cs_n = cs_n; assign O_sdram_ras_n = ras_n; assign O_sdram_cas_n = cas_n; assign O_sdram_wen_n = we_n;
  assign O_sdram_addr = a; assign O_sdram_ba = ba; assign O_sdram_dqm = dqm;

  // ---- the picture
  wire [9:0] tmds_r, tmds_g, tmds_b; wire [7:0] slip; wire lb_we, lb_re, mk_pulse; wire [11:0] lb_wa, lb_ra; wire [11:0] pos_hc; wire [31:0] hd_smp, hd_acr; wire [7:0] hd_ur, hd_ov;     // the HDMI totals (F6 part 4 reports them; the DVI doubler gives 0)
`ifdef HDMI_AUDIO
  // F6 part 4: sound over the HDMI cable. ts_audio's sample (held 640 clk_mach clocks, frame_tick as it changes) crosses into clk_pix in ts_hdmi_xs; the doubler's ts_hdmi sends it in data islands (VIC 0, N 6272, CTS 31360).
  wire smp_stb; wire [15:0] smp_q;
  ts_hdmi_xs u_hxs(.clk_mach(clk_mach), .tick(frame_tick), .smp_m(smp_o), .clk_pix(clk_pix), .smp_stb(smp_stb), .smp_q(smp_q));
  ts_doubler #(.HDMI(1)) dbl(.clk_mach(clk_mach), .pix_valid(o_valid), .pix_line(o_line), .pix_col(o_col), .pix_c(o_idx[3:0]), .pix_sc(!o_stock), .pix_idx(o_idx), .pix_two(o_two), .pix_sub(o_sub), .pa_a(pa_a), .pa_q(pa_q), .clk_pix(clk_pix), .run(run27), .mrst(mrst),
    .smp_stb(smp_stb), .smp(smp_q), .hd_smp(hd_smp), .hd_acr(hd_acr), .hd_ur(hd_ur), .hd_ov(hd_ov),
    .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .slip(slip), .lb_we(lb_we), .lb_wa(lb_wa), .lb_re(lb_re), .lb_ra(lb_ra), .mk_pulse(mk_pulse), .pos_hc(pos_hc));
`else
  ts_doubler dbl(.clk_mach(clk_mach), .pix_valid(o_valid), .pix_line(o_line), .pix_col(o_col), .pix_c(o_idx[3:0]), .pix_sc(!o_stock), .pix_idx(o_idx), .pix_two(o_two), .pix_sub(o_sub), .pa_a(pa_a), .pa_q(pa_q), .clk_pix(clk_pix), .run(run27), .mrst(mrst),
    .smp_stb(1'b0), .smp(16'd0), .hd_smp(hd_smp), .hd_acr(hd_acr), .hd_ur(hd_ur), .hd_ov(hd_ov),
    .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .slip(slip), .lb_we(lb_we), .lb_wa(lb_wa), .lb_re(lb_re), .lb_ra(lb_ra), .mk_pulse(mk_pulse), .pos_hc(pos_hc));
`endif
  dvi_out out(.clk_pix(clk_pix), .clk_ser(clk_ser), .rst(~lock_b), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b),
              .O_tmds_clk_p(O_tmds_clk_p), .O_tmds_clk_n(O_tmds_clk_n), .O_tmds_data_p(O_tmds_data_p), .O_tmds_data_n(O_tmds_data_n));

  // ---- the sound: the tape's pulses are mixed while it plays (the simulator mixes the EAR level of a playing tape at 0.25)
  reg [10:0] ay_sum = 11'd0; always @(posedge clk_mach) ay_sum <= {1'b0, ay_mix} + {1'b0, ay2_mix};      // both chips at the same level; loud together is clipped by ts_audio
  ts_audio u_aud(.clk(clk_mach), .run(run_m[1]), .spk(speaker), .mic(mic), .tape_on(tape_playing && ear), .ay_mix(ay_sum), .pa_en(pa_en), .bclk(i2s_bclk), .lrck(i2s_lrck), .din(i2s_din), .frame_tick(frame_tick), .peak(peak), .peak_clr(peak_clr), .smp_o(smp_o));

  // ---- the report (not in the release build)
`ifdef RELEASE
  assign uart_tx = snd_tx; assign rep_tx = 1'b1; assign dump_req = 1'b0; assign dump_addr = 14'd0; assign gap_clr = 1'b0; assign peak_clr = 1'b0;
`else
  reg [15:0] spd_n = 16'd0; always @(posedge clk_mach) if (mrst) spd_n <= 16'd0; else if (spd_ent) spd_n <= spd_n + 16'd1;      // F10 (2.8): the slow door's 1x-entries, for the report's SPD line
  ts_readback #(.GIT(`TS_GIT), .LEAN(`TS_LEAN), .LEAN_REPORT(`TS_LR)) u_rb(.clk27(clk27), .clk_mach(clk_mach), .gate(gate), .go(chk_pulse), .chk_ok(chk_valid && chk_ok), .hzm(hz_m), .hzi(hz_i), .hzp(hz_p), .lka(now_a), .lkb(now_b), .lost_a(lost_a), .lost_b(lost_b),
    .run(run27), .resets(resets), .secs(secs), .mrst_s(mrst_s), .slip(slip), .frame_start(frame_start), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .m1_addr(m1_addr),
    .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(`TS_LR ? 16'd0 : late_cnt | {8'd0, sc_late | sp_unfin}), .gap_clr(gap_clr), .keys_n(keys_n), .hid_cnt(`TS_LR ? 16'd0 : hid_cnt), .err_cnt(`TS_LR ? 8'd0 : err_cnt), .frame_tick(frame_tick), .peak(peak), .peak_clr(peak_clr), .hd_smp(hd_smp), .hd_acr(hd_acr), .hd_ur(hd_ur), .hd_ov(hd_ov),
    .tape_len({2'b00, tape_len}), .tape_sum(tape_sum), .tape_err(`TS_LR ? 8'd0 : tape_err_cnt), .tape_play(tape_playing), .mrst_m(mrst), .rc_name(rc_name), .rc_src(rc_src), .rc_banks(rc_banks), .gw_on(gw_on), .gw_bank(g_bank), .gw_door(g_door), .gw_ent(g_ent), .dma_n(dma_n_r), .dma_left(dma_left_r), .dma_err(dma_err_r), .spd_c(ceil), .spd_s(spd_base), .spd_e(spd_eff), .spd_t(tape_playing), .spd_n(spd_n), .rc_st(rc_st), .img_t(img_t), .img_len(img_len), .img_sum(img_sum), .img_err(img_err), .p71_cnt(`TS_LR ? 16'd0 : hid1_cnt), .e71_cnt(`TS_LR ? 8'd0 : err1_cnt), .ff(ff_o), .border(border_o), .ev_dump(dev_dump), .dump_req(dump_req), .dump_addr(dump_addr), .dump_q(dump_q), .dump_ack(dump_ack),
    .tx(rep_tx), .idle());
  assign uart_tx = snd_on ? snd_tx : rep_tx;
`endif

  // ---- LEDs (active low): 2 run, 3 clock bad, 4 frame beat, 5 SDRAM ready. The unused figures of the SDRAM port are read by the report; the three debug signals of the port are kept so that nothing the report does not use is trimmed away by accident
  reg [5:0] fcnt = 6'd0; always @(posedge clk_mach) if (frame_start) fcnt <= fcnt + 6'd1;
  assign O_led = ~{ready_m, fcnt[5], led_bad, run27};
  wire unused = &{1'b0, dbg_rd_load, dbg_slot, dbg_slot_lost, rd27, start27, dev_dump, pos_hc[0], smp_o[0], lb_we, lb_re, mk_pulse, lb_wa[0], lb_ra[0], tape_len[21], menu_asked};
endmodule
