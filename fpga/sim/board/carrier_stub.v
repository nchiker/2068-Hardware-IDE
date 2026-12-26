// Ours, MIT. A stand-in named ts_top with ts_top's ports, for the simulation of carrier_top.v (tests/fpga-board.mjs carrier): only what carrier_top's own wiring reaches, with ts_top's connections: the key stream into ts_keys (release form,
// pin 71's receiver) and S1 into ts_board_rst, with a short gate, debounce and long press so that it runs in a second. It prints what happens. The real ts_top is only linted under carrier_top.
module ts_top(input clk27, input clk_ms,
  output O_sdram_clk, output O_sdram_cke, output O_sdram_cs_n, output O_sdram_cas_n, output O_sdram_ras_n, output O_sdram_wen_n,
  output [10:0] O_sdram_addr, output [1:0] O_sdram_ba, output [3:0] O_sdram_dqm, inout [31:0] IO_sdram_dq,
  output O_tmds_clk_p, output O_tmds_clk_n, output [2:0] O_tmds_data_p, output [2:0] O_tmds_data_n,
  output uart_tx, input key_rx_dev, input key_rx_pico, inout [7:0] kb_row, input [4:0] kb_col,
  input net_rx, output net_tx,
  output pa_en, output i2s_din, output i2s_lrck, output i2s_bclk, input btn_s1, output [5:2] O_led,
  output sd_cs_n, output sd_mosi, output sd_sck, input sd_miso);
  wire [39:0] keys_n; wire [7:0] oe; wire run, rst, menu;
  ts_keys #(.RELEASE(1)) u_keys(.quiet(1'b0), .newkeys(), .clk(clk_ms), .rx_dev(key_rx_dev), .rx_pico(key_rx_pico), .kb_col(kb_col), .kb_row_oe(oe), .keys_n(keys_n), .tape_ready(1'b1), .img_ready(1'b1),
    .dev_rst(), .dev_clr(), .dev_play(), .dev_stop(), .dev_dump(), .tape_valid(), .tape_byte(), .dev_menu(), .dev_sel(), .sel_t(), .dev_spd(), .dev_spdv(), .img_valid(), .img_byte(), .img_dst(), .img_first(), .img_bad(),
    .hid_cnt(), .err_cnt(), .tape_err_cnt(), .hid1_cnt(), .err1_cnt());
  ts_board_rst #(.GATE(2000), .LOW(100), .CLO(0), .CHI(1000000), .DEB(200), .HOLD(50), .LONG(2000)) u_rst(.clk27(clk27), .lock_a(1'b1), .lock_b(1'b1), .clk_ms(clk_ms), .clk_mach(clk_ms), .clk_pix(clk_ms), .s1(btn_s1), .mrst_m(1'b0),
    .run(run), .chk_valid(), .chk_ok(), .led_bad(), .s1_rst(rst), .s1_menu(menu), .hz_m(), .hz_i(), .hz_p(), .gate(), .rd(), .start(), .lost_a(), .lost_b(), .now_a(), .now_b(), .resets(), .secs(), .chk_pulse(), .mrst_s());
  reg rst_d = 1'b0, menu_d = 1'b0, run_d = 1'b0; reg [39:0] keys_d = ~40'd0;
  always @(posedge clk27) begin
    rst_d <= rst; menu_d <= menu; run_d <= run;
    if (run && !run_d) $display("run");
    if (rst && !rst_d) $display("reset");
    if (menu && !menu_d) $display("menu");
  end
  always @(posedge clk_ms) begin keys_d <= keys_n; if (keys_n != keys_d) $display("keys %010x", ~keys_n); end
  assign kb_row = 8'bz; assign O_led = 4'b0; assign pa_en = 1'b1; assign i2s_din = 1'b1; assign i2s_lrck = 1'b1; assign i2s_bclk = 1'b1;     // ts_top drives these: carrier_top must not pass them on
  assign {O_sdram_clk, O_sdram_cke, O_sdram_cs_n, O_sdram_cas_n, O_sdram_ras_n, O_sdram_wen_n} = 6'd0; assign O_sdram_addr = 11'd0; assign O_sdram_ba = 2'd0; assign O_sdram_dqm = 4'd0;
  assign {O_tmds_clk_p, O_tmds_clk_n} = 2'd0; assign O_tmds_data_p = 3'd0; assign O_tmds_data_n = 3'd0; assign uart_tx = 1'b1; assign net_tx = 1'b1; assign {sd_cs_n, sd_mosi, sd_sck} = 3'b100;
endmodule
