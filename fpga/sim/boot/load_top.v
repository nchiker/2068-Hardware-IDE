// Ours (F7 part 4), MIT. The simulation top of the unit fpga-board-load: the key stream (ts_keys, both pins) feeding ts_romctl's serial route, as in ts_top. DIV and GAP are the bench's (scaled), the rest is the board's. The bank-2 writes
// (w2_wr, w2_addr, w2_data) go out to the C++ model of bank 2 (the SDRAM path of those writes has its own unit, fpga-board-sdram). PLANT_NOHOLD is the romctl's define. LOADER 0 is the --ram bram build.
module load_top #(parameter DIV = 16, GAP = 3686, PULSE = 28224, LOADER = 1)(
  input clk, input rx_dev, input rx_pico, input menu_ev_in,
  output [1:0] st, output boot_open, output home_sd, output ex_sd, output [7:0] banks, output [63:0] nm_o, output [1:0] src, output menu_asked, output rst_pulse,
  output w2_wr, output [20:0] w2_addr, output [7:0] w2_data, output [1:0] img_t, output [20:0] img_len, output [15:0] img_sum, output [7:0] img_err,
  output dev_rst, output dev_menu, output tape_valid, output [15:0] hid_cnt, output [7:0] err_cnt, output [7:0] tape_err_cnt, output [15:0] hid1_cnt, output [7:0] err1_cnt);
  wire dev_clr, dev_play, dev_stop, dev_dump, dev_sel, img_valid, img_first, img_ready, img_bad; wire [2:0] sel_t; wire [1:0] img_dst; wire [7:0] img_byte, tape_byte; wire [39:0] keys_n; wire [7:0] kb_row_oe;
  ts_keys #(.DIV(DIV), .GAP(GAP), .RST_CLKS(PULSE)) keys(.quiet(1'b0), .newkeys(), .clk(clk), .rx_dev(rx_dev), .rx_pico(rx_pico), .kb_col(5'h1F), .kb_row_oe(kb_row_oe), .keys_n(keys_n), .dev_rst(dev_rst), .dev_clr(dev_clr), .dev_play(dev_play), .dev_stop(dev_stop), .dev_dump(dev_dump),
    .tape_valid(tape_valid), .tape_byte(tape_byte), .tape_ready(1'b1), .dev_menu(dev_menu), .dev_sel(dev_sel), .sel_t(sel_t), .img_valid(img_valid), .img_byte(img_byte), .img_dst(img_dst), .img_first(img_first), .img_ready(img_ready), .img_bad(img_bad),
    .hid_cnt(hid_cnt), .err_cnt(err_cnt), .tape_err_cnt(tape_err_cnt), .hid1_cnt(hid1_cnt), .err1_cnt(err1_cnt));
  wire xio_sel; wire [7:0] xio_q; wire spi_cs_n, spi_sck, spi_mosi;
  ts_romctl #(.BOOT0(1), .PULSE(PULSE), .LOADER(LOADER)) rc(.clk(clk), .mrst(1'b0), .spd_ev(1'b0), .spd_v(2'd0), .ceil(), .vis(1'b0), .io_rd_take(1'b0), .io_rd_start(1'b0), .io_wr_start(1'b0), .spi_wait(), .stor(), .io_wr(1'b0), .io_addr(8'd0), .io_wdata(8'd0), .xio_sel(xio_sel), .xio_q(xio_q), .menu_ev(menu_ev_in | dev_menu), .sel_ev(dev_sel), .sel_t(sel_t),
    .img_valid(img_valid), .img_byte(img_byte), .img_dst(img_dst), .img_first(img_first), .img_ready(img_ready), .ibad(img_bad), .st(st), .boot_open(boot_open), .home_sd(home_sd), .ex_sd(ex_sd), .ex_std(), .banks(banks), .name(nm_o), .src(src),
    .menu_asked(menu_asked), .rst_pulse(rst_pulse), .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(), .tape_ld(), .tape_ld_len(), .tape_in(1'b0), .img_t(img_t), .img_len(img_len), .img_sum(img_sum), .img_err(img_err),
    .spi_cs_n(spi_cs_n), .spi_sck(spi_sck), .spi_mosi(spi_mosi), .spi_miso(1'b1));
endmodule
