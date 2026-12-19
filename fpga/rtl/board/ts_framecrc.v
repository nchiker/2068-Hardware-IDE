// Ours (F5 part 6), MIT. The frame CRC of the report (F-49): CRC-32 (IEEE, reflected, polynomial EDB88320, start FFFFFFFF, final XOR FFFFFFFF) over the 640 x 240 window pixels of each frame, one byte each (the
// colour number 0-15 as the machine gives it, 8 (bright black) folded to 0 as the simulator's frames hold it), rows in order, columns in order: the same bytes as F4's .frames files. The window is the doubler's (ts_doubler:
// pix_line 16-255, pix_col 64-703). crc is the last WHOLE frame's value (changes once a frame, at its last pixel); frames_done counts whole frames.
// FPGA: a 32-bit register and a few XOR levels (one byte a clock, a pixel comes every 2 clocks), about 80 cells, no block RAM (guess).
module ts_framecrc(input clk, input pix_valid, input [8:0] pix_line, input [9:0] pix_col, input [3:0] pix_c, output reg [31:0] crc, output reg [15:0] frames_done);
  function [31:0] upd(input [31:0] c, input [7:0] b);
    integer i; reg [31:0] x;
    begin x = c ^ {24'd0, b}; for (i = 0; i < 8; i = i + 1) x = x[0] ? (x >> 1) ^ 32'hEDB88320 : x >> 1; upd = x; end
  endfunction
  reg [31:0] cur = 32'hFFFFFFFF;
  wire in_win = pix_valid && pix_line >= 9'd16 && pix_line <= 9'd255 && pix_col >= 10'd64 && pix_col <= 10'd703;
  wire first = pix_line == 9'd16 && pix_col == 10'd64, last = pix_line == 9'd255 && pix_col == 10'd703;
  wire [7:0] b = {4'd0, pix_c == 4'd8 ? 4'd0 : pix_c};
  wire [31:0] nxt = upd(first ? 32'hFFFFFFFF : cur, b);
  initial begin crc = 32'd0; frames_done = 16'd0; end
  always @(posedge clk) if (in_win) begin
    cur <= nxt;
    if (last) begin crc <= ~nxt; frames_done <= frames_done + 16'd1; end
  end
endmodule
