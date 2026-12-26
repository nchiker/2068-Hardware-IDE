// Ours, MIT. The board top for the friend's carrier board (fpga/PICO_BRIDGE.md, carrier section): ts_top, unchanged, with other pins around it. Built in the release form only (node fpga/build/build.mjs ts --carrier). The pins are in
// pins.mjs (CARRIER_PINS) and carrier.cst; the carrier's parts drive some pins our other builds drive, so never load those on the carrier. Not tried: no carrier board seen yet.
// - The key stream is on pin 42 (the RP2040-Zero's GP12): the same frames and receiver as pin 71's in ts_top.
// - The reset button on pin 73 (low when pressed) does what S1 does: it goes in with S1, so it is debounced the same way (20 ms), one machine reset on release, and held for 2 s or more the ROM menu (and no reset). A button that is already held
//   when the board starts is ignored until it has been let go once. S1 and this button pressed together cancel each other (one signal, XOR, because ts_board_rst learns S1's idle level itself).
// - No keyboard matrix: the columns are tied released and the rows go nowhere. The I2S outputs go nowhere and pa_en (51) is held low: the Tang's speaker amplifier is off; sound is on HDMI.
// - Every other carrier pin listed here is an input that nothing reads. It is there so the pin report shows that we do not drive it.
module carrier_top(input clk27, input clk_ms,
  output O_sdram_clk, output O_sdram_cke, output O_sdram_cs_n, output O_sdram_cas_n, output O_sdram_ras_n, output O_sdram_wen_n,
  output [10:0] O_sdram_addr, output [1:0] O_sdram_ba, output [3:0] O_sdram_dqm, inout [31:0] IO_sdram_dq,
  output O_tmds_clk_p, output O_tmds_clk_n, output [2:0] O_tmds_data_p, output [2:0] O_tmds_data_n,
  output uart_tx, input key_rx_dev, input key_rx_zero, input reset_n, output pa_en,
  input wifi_rxd, input wifi_txd, input spk_lrck, input zero_gp10, input zero_gp11, input clk_scl, input clk_sda, input sd_dat1,
  input btn_s1, output [5:2] O_led,
  output sd_cs_n, output sd_mosi, output sd_sck, input sd_miso);
  // pin 73 in the crystal's domain; armed once it has been seen released
  reg [1:0] rn = 2'b00; reg armed = 1'b0;
  always @(posedge clk27) begin rn <= {rn[0], reset_n}; if (rn[1]) armed <= 1'b1; end
  wire s1 = btn_s1 ^ (armed && !rn[1]);
  assign pa_en = 1'b0;
  wire [7:0] nc_row; wire nc_pa, nc_din, nc_lrck, nc_bclk;
  ts_top u_ts(.clk27(clk27), .clk_ms(clk_ms),
    .O_sdram_clk(O_sdram_clk), .O_sdram_cke(O_sdram_cke), .O_sdram_cs_n(O_sdram_cs_n), .O_sdram_cas_n(O_sdram_cas_n), .O_sdram_ras_n(O_sdram_ras_n), .O_sdram_wen_n(O_sdram_wen_n),
    .O_sdram_addr(O_sdram_addr), .O_sdram_ba(O_sdram_ba), .O_sdram_dqm(O_sdram_dqm), .IO_sdram_dq(IO_sdram_dq),
    .O_tmds_clk_p(O_tmds_clk_p), .O_tmds_clk_n(O_tmds_clk_n), .O_tmds_data_p(O_tmds_data_p), .O_tmds_data_n(O_tmds_data_n),
    .uart_tx(uart_tx), .key_rx_dev(key_rx_dev), .key_rx_pico(key_rx_zero), .kb_row(nc_row), .kb_col(5'h1F),
    .net_rx(1'b1), .net_tx(),                                   // the helper board's line: not wired on the carrier build (pins 52, 53 are free there)
    .pa_en(nc_pa), .i2s_din(nc_din), .i2s_lrck(nc_lrck), .i2s_bclk(nc_bclk), .btn_s1(s1), .O_led(O_led),
    .sd_cs_n(sd_cs_n), .sd_mosi(sd_mosi), .sd_sck(sd_sck), .sd_miso(sd_miso));
endmodule
