// Ours, MIT. carrier_top.v with carrier_stub.v as ts_top (tests/fpga-board.mjs carrier). A key frame on pin 42 and its release; the reset button on pin 73: held from power-up (ignored), a glitch, a press, a long press, and S1 as before.
// Each step prints "step NAME"; the stub prints what comes of it. FRAME_DOWN and FRAME_UP are the two 14-byte frames, given by the test.
`timescale 1ns/1ns
module carrier_tb;
  reg clk = 1'b0; always #18 clk = ~clk;
  reg zero = 1'b1, dev = 1'b1, reset_n = 1'b0, s1 = 1'b0;      // the button is held as the board starts
  wire pa_en;
  carrier_top dut(.clk27(clk), .clk_ms(clk), .key_rx_dev(dev), .key_rx_zero(zero), .reset_n(reset_n), .btn_s1(s1), .pa_en(pa_en), .sd_miso(1'b1),
    .wifi_rxd(1'b1), .wifi_txd(1'b1), .spk_lrck(1'b1), .zero_gp10(1'b1), .zero_gp11(1'b1), .clk_scl(1'b1), .clk_sda(1'b1), .sd_dat1(1'b1));
  task wait_clocks(input integer n); repeat (n) @(posedge clk); endtask
  task send(input [7:0] b); integer i; begin
    zero = 1'b0; wait_clocks(245);
    for (i = 0; i < 8; i = i + 1) begin zero = b[i]; wait_clocks(245); end
    zero = 1'b1; wait_clocks(245);
  end endtask
  task frame(input [111:0] f); integer i; begin for (i = 13; i >= 0; i = i - 1) send(f[8 * i +: 8]); wait_clocks(1000); end endtask
  initial begin
    wait_clocks(6000);
    $display("step held-at-start-released"); reset_n = 1'b1; wait_clocks(6000);
    $display("step keys"); frame(`FRAME_DOWN);
    $display("step release"); frame(`FRAME_UP);
    $display("step glitch"); reset_n = 1'b0; wait_clocks(100); reset_n = 1'b1; wait_clocks(1000);
    $display("step press"); reset_n = 1'b0; wait_clocks(800); reset_n = 1'b1; wait_clocks(1000);
    $display("step long"); reset_n = 1'b0; wait_clocks(4000); reset_n = 1'b1; wait_clocks(1000);
    $display("step s1"); s1 = 1'b1; wait_clocks(800); s1 = 1'b0; wait_clocks(1000);
    $display("pa_en %0d", pa_en);
    $finish;
  end
endmodule
