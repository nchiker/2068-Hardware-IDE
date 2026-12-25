// Ours (cartridges, F-223), MIT. The top of the unit fpga-rom-cartctl: ts_romctl with only what cartctl_bench.cpp drives and reads (its port "name" cannot be a top port in Verilator).
module cartctl_top(
  input clk, input io_wr, input [7:0] io_addr, input [7:0] io_wdata, output xio_sel, output [7:0] xio_q,
  input menu_ev, input sel_ev, input [2:0] sel_t, input spi_miso, output [15:0] cart_on, output [15:0] cart_wr);
  ts_romctl u_rc(.clk(clk), .mrst(1'b0), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .xio_sel(xio_sel), .xio_q(xio_q), .spd_ev(1'b0), .spd_v(2'd0), .ceil(), .menu_ev(menu_ev), .sel_ev(sel_ev), .sel_t(sel_t),
    .img_valid(1'b0), .img_byte(8'd0), .img_dst(2'd0), .img_first(1'b0), .img_ready(), .ibad(1'b0), .st(), .boot_open(), .home_sd(), .ex_sd(), .ex_std(), .banks(), .name(), .src(), .menu_asked(), .rst_pulse(), .gw_on(),
    .w2_wr(), .w2_addr(), .w2_data(), .w2_tape(), .tape_ld(), .tape_ld_len(), .tape_in(1'b0), .cart_on(cart_on), .cart_wr(cart_wr), .img_t(), .img_len(), .img_sum(), .img_err(),
    .spi_cs_n(), .spi_sck(), .spi_mosi(), .spi_miso(spi_miso), .vis(1'b0), .io_rd_take(1'b0), .stor(), .io_rd_start(1'b0), .io_wr_start(1'b0), .spi_wait());
endmodule
