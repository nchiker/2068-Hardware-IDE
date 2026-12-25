// Ours (F5 part 7), MIT. The simulation top of the tape bench (tests/fpga-board.mjs tape): the key stream's receiver and parser (ts_keys, both serial pins) feeding ts_tape, whose second user goes either to the bench
// RS: ts_romctl (in BOOT) takes the bench's port writes (io_*), so the tape-space writes and $C2 run through it; ts_tape's fetch and port-read inputs are the bench's.
// (SDRAM = 0: ports t_*, the bench plays the memory as a plain array) or to the SDRAM port and the chip model (SDRAM = 1, on the two clocks of harness.h; bt_* lets the bench use the second user to read the bytes back).
module tape_top #(parameter SDRAM=0, DIV=245, PAUSE=3524472, INIT_WAIT=22500)(
  input io_wr, input [7:0] io_addr, input [7:0] io_wdata, input stock, input fetch_go, input ex0, input io_rd, input [15:0] io_a, output tape_in, output [7:0] c7, output [2:0] ph_o, output w2_wr, output w2_tape, output [20:0] w2_addr, output [7:0] w2_data,
  input clk_sd, input clk_mach, input clk_pix, input mrst, input rx_dev, input rx_pico,
  output t_req, output t_we, output [20:0] t_addr, output [7:0] t_wdata, input t_done_in, input [7:0] t_q_in,
  input bt_en, input bt_req, input bt_we, input [20:0] bt_addr, input [7:0] bt_wdata,
  output ear, output [21:0] len, output [15:0] sum, output playing, output [15:0] hid_cnt, output [7:0] err_cnt, output [7:0] tape_err_cnt, output ready_m, output [7:0] bt_q, output [31:0] viol);
  wire dev_menu, dev_sel, img_valid, img_first, img_bad; wire [2:0] sel_t; wire [1:0] img_dst; wire [7:0] img_byte; wire [15:0] hid1_cnt; wire [7:0] err1_cnt;
  wire dev_rst, dev_clr, dev_play, dev_stop, dev_dump, tape_valid, tape_ready; wire [7:0] tape_byte; wire [39:0] keys_n; wire [7:0] kb_row_oe;
  ts_keys #(.DIV(DIV)) keys(.quiet(1'b0), .newkeys(), .clk(clk_mach), .rx_dev(rx_dev), .rx_pico(rx_pico), .kb_col(5'h1F), .kb_row_oe(kb_row_oe), .keys_n(keys_n), .dev_rst(dev_rst), .dev_clr(dev_clr), .dev_play(dev_play), .dev_stop(dev_stop), .dev_dump(dev_dump),
    .tape_valid(tape_valid), .tape_byte(tape_byte), .tape_ready(tape_ready), .dev_menu(dev_menu), .dev_sel(dev_sel), .sel_t(sel_t), .img_valid(img_valid), .img_byte(img_byte), .img_dst(img_dst), .img_first(img_first), .img_ready(1'b1), .img_bad(img_bad), .hid1_cnt(hid1_cnt), .err1_cnt(err1_cnt), .hid_cnt(hid_cnt), .err_cnt(err_cnt), .tape_err_cnt(tape_err_cnt));
  wire tt_req, tt_we; wire [20:0] tt_addr; wire [7:0] tt_wdata; wire tt_done; wire [7:0] tt_q;
  wire tape_ld; wire [21:0] tape_ld_len; wire xs; wire [7:0] xq; assign c7 = xq;
  ts_romctl #(.BOOT0(1)) rc(.clk(clk_mach), .mrst(mrst), .spd_ev(1'b0), .spd_v(2'd0), .ceil(), .vis(1'b0), .io_rd_take(1'b0), .io_rd_start(1'b0), .io_wr_start(1'b0), .spi_wait(), .stor(), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(xs), .xio_q(xq),
    .menu_ev(1'b0), .sel_ev(1'b0), .sel_t(3'd0), .img_valid(1'b0), .img_byte(8'd0), .img_dst(2'd0), .img_first(1'b0), .img_ready(), .ibad(1'b0), .st(), .boot_open(), .home_sd(), .ex_sd(), .ex_std(), .banks(), .name(), .src(), .menu_asked(), .rst_pulse(), .gw_on(),
    .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(w2_tape), .tape_ld(tape_ld), .tape_ld_len(tape_ld_len), .tape_in(tape_in), .img_t(), .img_len(), .img_sum(), .img_err(), .spi_cs_n(), .spi_sck(), .spi_mosi(), .spi_miso(1'b1));
  ts_tape #(PAUSE) tape(.clk(clk_mach), .mrst(mrst), .ld(tape_ld), .ld_len(tape_ld_len), .stock(stock), .fetch_go(fetch_go), .ex0(ex0), .io_rd(io_rd), .io_a(io_a), .tape_in(tape_in), .ev_clr(dev_clr), .ev_play(dev_play), .ev_stop(dev_stop), .tape_valid(tape_valid), .tape_byte(tape_byte), .tape_ready(tape_ready),
    .t_req(tt_req), .t_we(tt_we), .t_addr(tt_addr), .t_wdata(tt_wdata), .t_done(tt_done), .t_q(tt_q), .ear(ear), .len(len), .sum(sum), .playing(playing));
  generate if (SDRAM) begin : sd
    reg [3:0] pu = 4'd0; always @(posedge clk_sd) if (pu != 4'hF) pu <= pu + 4'd1;
    reg [2:0] ph = 3'd7; always @(posedge clk_mach) ph <= mrst ? 3'd7 : ph + 3'd1; assign ph_o = ph;
    wire rq = bt_en ? bt_req : tt_req, rw = bt_en ? bt_we : tt_we; wire [20:0] ra = bt_en ? bt_addr : tt_addr; wire [7:0] rwd = bt_en ? bt_wdata : tt_wdata;
    wire [31:0] cnt_rd, cnt_wr, cnt_ref, nref, max_gap; wire [15:0] gap_max, late_cnt, viol_mask; wire inited; wire [7:0] ram_q;
    wire cs_n, ras_n, cas_n, we_n; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm; wire dbg_rd_load, dbg_slot, dbg_slot_lost; wire td; wire [7:0] tq;
    sdram_top #(INIT_WAIT, 640) sdt(.clk_sd(clk_sd), .clk_mach(clk_mach), .clk_pix(clk_pix), .rst_sd_n(pu == 4'hF), .mrst(mrst), .ph(ph), .ext_addr(23'd0), .ext_rd(1'b0), .ext_wr(1'b0), .ext_wdata(8'd0), .ram_q(ram_q), .rd_sd(1'b0), .rd_b2(1'b0), .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(w2_tape),
      .t_req(rq), .t_we(rw), .t_addr(ra), .t_wdata(rwd), .t_done(td), .t_q(tq), .ready_m(ready_m), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(1'b0),
      .dbg_rd_load(dbg_rd_load), .dbg_slot(dbg_slot), .dbg_slot_lost(dbg_slot_lost), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm),
      .fault_en(1'b0), .fault_addr(32'd0), .fault_mask(32'd0), .viol(viol), .viol_mask(viol_mask), .nref(nref), .max_gap(max_gap), .inited(inited));
    assign tt_done = td; assign tt_q = tq; assign bt_q = tq; assign t_req = 1'b0; assign t_we = 1'b0; assign t_addr = 21'd0; assign t_wdata = 8'd0;
  end else begin : pl
    assign ph_o = 3'd6; assign tt_done = t_done_in; assign tt_q = t_q_in; assign t_req = tt_req; assign t_we = tt_we; assign t_addr = tt_addr; assign t_wdata = tt_wdata; assign ready_m = 1'b1; assign bt_q = 8'd0; assign viol = 32'd0;
  end endgenerate
endmodule
