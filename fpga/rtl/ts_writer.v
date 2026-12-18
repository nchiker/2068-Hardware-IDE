// Ours (F1b), MIT.
// Walks the 512 character cells (16 rows of 32) and writes each one from the line vector, forever. Row 0 is the
// leftmost 256 bits of lines, and the leftmost character of a line is its top byte.
module ts_writer(input clk, input [4095:0] lines, output reg [8:0] wa, output reg [7:0] wd);
  reg [8:0] idx = 0;
  always @(posedge clk) begin
    idx <= idx + 9'd1;
    wa <= idx;
    wd <= lines[4095 - 8*idx -: 8];
  end
endmodule
