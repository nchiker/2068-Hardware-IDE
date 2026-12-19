// Ours (F5 part 4), MIT. An 8N1 UART receiver on the machine clock (F5_BRIEF.md F-47): DIV clocks a bit (28,224,000 / 115,200 = 245 exactly). The input goes through two registers; a falling edge starts a count of half a bit,
// the middle of the start bit is checked (a glitch shorter than that is ignored), then each data bit and the stop bit are taken in the middle, a bit time apart. The byte is lost to a framing error (stop bit low): ferr,
// one clock, and the line is waited for again. A rate off by +-2% moves the last sample by under 0.2 of a bit, so it is still taken (F-47: the BL616's and the Pico's rates are not ours, U).
// valid is one clock with data. FPGA: a counter, a shift register, a few flip-flops. Guess 30 cells.
module ts_uart_rx #(parameter DIV = 245)(input clk, input rx, output reg valid, output reg [7:0] data, output reg ferr);
  reg r1 = 1'b1, r2 = 1'b1; reg [8:0] cnt = 9'd0; reg [3:0] n = 4'd0; reg [7:0] sh = 8'd0;
  initial begin valid = 1'b0; data = 8'd0; ferr = 1'b0; end
  always @(posedge clk) begin
    r1 <= rx; r2 <= r1; valid <= 1'b0; ferr <= 1'b0;
    if (n == 4'd0) begin if (!r2) begin n <= 4'd1; cnt <= DIV / 2 - 1; end end
    else if (cnt != 9'd0) cnt <= cnt - 9'd1;
    else begin
      cnt <= DIV - 1;
      if (n == 4'd1) n <= r2 ? 4'd0 : 4'd2;                                    // the middle of the start bit: still low, or it was a glitch
      else if (n <= 4'd9) begin sh <= {r2, sh[7:1]}; n <= n + 4'd1; end        // data bits 0 to 7, least significant first
      else begin n <= 4'd0; if (r2) begin valid <= 1'b1; data <= sh; end else ferr <= 1'b1; end   // the stop bit
    end
  end
endmodule
