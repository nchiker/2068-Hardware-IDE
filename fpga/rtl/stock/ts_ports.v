// ts_ports: the port decode and the port registers. Ports are decoded by the low address byte: $F4 (memory paging) and $FF (screen mode, EXROM
// select) read and write; reads of other odd ports give $FF. Any other even port that $F4 and $F6 (the AY, part 6) do not claim writes the border colour
// (bits 2-0), MIC (bit 3) and the speaker (bit 4) (TM 1046-1056; "any even port" is TSRun's choice, not measured: ACC). A write lands at the edge that ends phase 6 of
// the second non-stop row with IORQ and WR (T80's R3; F-27). The keyboard read is part 5.
// Every port is one low byte: the high byte is not looked at (JS: bus.js decodes by low byte, scld.js, memory.js).
// FPGA: five small registers, a write strobe and a read multiplexer; about 50 cells (guess).
module ts_ports (
  input  clk, input tick, input rst,
  input  [2:0] ph, input row_new, input prev_io,
  input  [15:0] a, input [7:0] dout, input iorq_n, input rd_n, input wr_n, input m1_n,
  output reg [7:0] f4, output reg [7:0] ff, output reg [2:0] border, output reg mic, output reg spk,
  output [7:0] rd_data
`ifdef TRACE_BENCH
  , input pl_en, input [7:0] pl_f4, input [7:0] pl_ff, input [2:0] pl_border, input pl_mic, input pl_spk
`endif
);
  localparam [7:0] PORT_F4 = 8'hF4, PORT_FF = 8'hFF, PORT_F6 = 8'hF6;
  wire wr_strobe = tick && ph == 3'd6 && row_new && !iorq_n && !wr_n && m1_n && prev_io;
  wire [7:0] low = a[7:0];
  always @(posedge clk) begin
    if (rst) begin f4 <= 8'h00; ff <= 8'h00; border <= 3'd0; mic <= 1'b0; spk <= 1'b0; end
`ifdef TRACE_BENCH
    else if (pl_en) begin f4 <= pl_f4; ff <= pl_ff; border <= pl_border; mic <= pl_mic; spk <= pl_spk; end
`endif
    else if (wr_strobe) begin
      if (low == PORT_F4) f4 <= dout;
      else if (low == PORT_FF) ff <= dout;
      else if (low[0] == 1'b0 && low != PORT_F6) begin border <= dout[2:0]; mic <= dout[3]; spk <= dout[4]; end
    end
  end
  assign rd_data = (low == PORT_F4) ? f4 : (low == PORT_FF) ? ff : 8'hFF;
endmodule
