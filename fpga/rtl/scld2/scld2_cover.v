// Ours (SCLD 2 rest R5, fpga/LEAPNEXT_WINDOWS_ANSWER.md, decision F-210), MIT. The covered cells: a cell inside an open window 2-7 takes no drawing from window 0 (JS cover(), core/scld2.js).
// In place of the planned covered map: bytes 0-3 (left, top, width, height, in cells) of windows 2-7 are kept here as registers, copied from the front's window-record write port (CPU writes,
// the engine's writes, and the sweep of a mode write), and the engine's cell is compared with all six at once. The answer is one clock after the address, as a block RAM map would give it:
// c_q for the cell c_addr of the last clock (cell = row x columns + column, columns 32 in modes 1-2 and 64 in modes 3-6), any_cov when some cell of the picture is covered. A window is cut at the
// q_row (COVQ reg, ROW; F-211): c_q instead says whether any cell of c_addr's row is covered.
// picture's edge by the cell numbers themselves (column < columns, row < rows), so no cut is needed here. Records change only while the engine is stopped, so there is no wait after a window moves.
// FPGA: 192 flip-flops, twelve 8-bit subtract-and-compare pairs, a two-way choice for the row query, two output flip-flops; no block RAM.
module scld2_cover (
  input clk,
  input [2:0] mode,
  input we, input [6:0] wa, input [7:0] wd,        // the front's window-record write: wa = {window, byte}
  input [11:0] c_addr,
  input q_row,                                     // F-211: the answer is for the row of c_addr, any column of the picture
  output reg c_q, output reg any_cov
);
  wire wide = mode >= 3'd3, tall = mode >= 3'd5;
`ifdef PLANT_COVMODE
  wire cw = 1'b1;                                  // bench-only fault: modes 1-2 read the cell number as modes 3-6 do
`else
  wire cw = wide;
`endif
  wire [5:0] col = cw ? c_addr[5:0] : {1'b0, c_addr[4:0]};
  wire [5:0] row = cw ? c_addr[11:6] : c_addr[10:5];
  wire [7:0] cols = wide ? 8'd64 : 8'd32, rows = tall ? 8'd48 : 8'd24;

  wire [5:0] hit, rowhit, open;
  genvar n;
  generate for (n = 0; n < 6; n = n + 1) begin : g_win
    reg [7:0] l = 8'd0, t = 8'd0, w = 8'd0, h = 8'd0;
    wire sel = we && wa[6:4] == n + 2 && wa[3:2] == 2'd0;
`ifdef PLANT_COVOLD
    // bench-only fault: a window that is already open keeps its old place and size
    always @(posedge clk) if (sel) case (wa[1:0])
      2'd0: if (l == 8'd0 || wd == 8'd0) l <= wd;
      2'd1: if (t == 8'd0 || wd == 8'd0) t <= wd;
      2'd2: if (w == 8'd0 || wd == 8'd0) w <= wd;
      default: if (h == 8'd0 || wd == 8'd0) h <= wd;
    endcase
`else
    always @(posedge clk) if (sel) case (wa[1:0])
      2'd0: l <= wd;
      2'd1: t <= wd;
      2'd2: w <= wd;
      default: h <= wd;
    endcase
`endif
    // cell - left, one bit wider: the top bit says the cell is left of the window (or above it)
    wire [8:0] dx = {3'd0, col} - {1'b0, l}, dy = {3'd0, row} - {1'b0, t};
`ifdef PLANT_COVEDGE
    wire in_x = ~dx[8] && dx[7:0] <= w && w != 8'd0;          // bench-only fault: one column too wide
`else
    wire in_x = ~dx[8] && dx[7:0] < w;
`endif
    wire in_y = ~dy[8] && dy[7:0] < h;
    assign hit[n] = in_x && in_y;
    // the row holds a covered cell: the window reaches the picture (it has a width and starts left of its edge) and the row is inside it
`ifdef PLANT_COVROW
    wire [8:0] dyr = dy + 9'd1;                                  // bench-only fault: the row answer is one row off
    assign rowhit[n] = ~dyr[8] && dyr[7:0] < h && w != 8'd0 && l < cols;
`else
    assign rowhit[n] = in_y && w != 8'd0 && l < cols;
`endif
    assign open[n] = w != 8'd0 && h != 8'd0 && l < cols && t < rows;
  end endgenerate

  always @(posedge clk) begin c_q <= q_row ? |rowhit : |hit; any_cov <= |open; end
endmodule
