// Ours (F5 part 6), MIT. The machine's side of the report's toggle handshake (F-49, brief 4.4): the crystal's sequencer (ts_report) puts a source number (sel) and an argument (arg) still, then toggles req; here, in clk_mach, req goes
// through two registers; when it differs from ack, the value of the source is copied into xfer, which then stays still, and ack is toggled to match (the crystal side sees ack through two registers of its own and reads xfer).
// sel 13 to 58 take (35-58 since F7, F9, F10) a slot of mvals (40 bits each, slot sel - 13; 6-bit sel since F6 part 4); sel 63 is the screen dump: arg is the address in the display RAM (the dump's port, ts_mem), the byte comes back in xfer[7:0] (the request is held until dump_ack:
// phase 4 of a T-state asks, phase 5 answers, so at most 8 clocks). Nothing else crosses: every value is held still from the toggle of req to the toggle of ack, so xfer is never copied while it changes.
// FPGA: two registers for each toggle, a 40-bit register and an 18:1 multiplexer: about 100 cells (guess).
module ts_xfer_m #(parameter NM=38)(
  input clk, input req, input [5:0] sel, input [13:0] arg, input [NM*40-1:0] mvals,
  output reg ack, output reg [39:0] xfer,
  output reg dump_req, output [13:0] dump_addr, input [7:0] dump_q, input dump_ack);
  reg r1 = 1'b0, r2 = 1'b0, waiting = 1'b0;
  wire [5:0] idx = sel - 6'd13;
  assign dump_addr = arg;
  initial begin ack = 1'b0; xfer = 40'd0; dump_req = 1'b0; end
  always @(posedge clk) begin
    r1 <= req; r2 <= r1;
    if (waiting) begin
      if (dump_ack) begin xfer <= {32'd0, dump_q}; dump_req <= 1'b0; waiting <= 1'b0; ack <= r2; end
    end else if (r2 != ack) begin
      if (sel == 6'd63) begin dump_req <= 1'b1; waiting <= 1'b1; end
      else begin xfer <= (sel >= 6'd13 && idx < NM) ? mvals[40*idx +: 40] : 40'd0; ack <= r2; end
    end
  end
endmodule
