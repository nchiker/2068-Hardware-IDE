// Ours (F1b), MIT.
// Walks the 1024 character cells (32 rows of 32) and writes each one from the line vector, forever. Row 0 is the
// leftmost 256 bits of lines, and the leftmost character of a line is its top byte.
module ts_writer(input clk, input [8191:0] lines, output reg [9:0] wa, output reg [7:0] wd);
  reg [9:0] idx = 0;
  always @(posedge clk) begin
    idx <= idx + 10'd1;
    wa <= idx;
    wd <= lines[8191 - 8*idx -: 8];
  end
endmodule
