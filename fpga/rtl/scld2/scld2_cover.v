// Ours (SCLD 2 rest R5, fpga/LEAPNEXT_WINDOWS_ANSWER.md, decision F-210), MIT. The covered cells: a cell inside an open window 2-7 takes no drawing from window 0 (JS cover(), core/scld2.js).
// In place of the planned covered map: bytes 0-3 (left, top, width, height, in cells) of windows 2-7 are kept here as registers, copied from the front's window-record write port (CPU writes,
// the engine's writes, and the sweep of a mode write), and the engine's cell is compared with all six at once. The answer is one clock after the address, as a block RAM map would give it:
// c_q for the cell c_addr of the last clock (cell = row x columns + column, columns 32 in modes 1-2 and 64 in modes 3-6), any_cov when some cell of the picture is covered. A window is cut at the
// picture's edge by the cell numbers themselves (column < columns, row < rows), so no cut is needed here. Records change only while the engine is stopped, so there is no wait after a window moves.
// F-211: q_row (COVQ reg, ROW) makes c_q say whether any cell of c_addr's row is covered. q_run (COVQ reg, RUN | RUND) answers c_q as a plain query and then counts, in run_cnt, the further
// cells of the row in that direction with the same answer, up to the picture's edge (at most 63 clocks; run_busy meanwhile).
// FPGA: 168 flip-flops, twelve 7-bit subtract-and-compare pairs, a two-way choice for the row query, two output flip-flops; for the run six more
// subtract-and-compare pairs and about 20 flip-flops. No block RAM.
module scld2_cover (
  input clk,
  input [2:0] mode,
  input we, input [6:0] wa, input [7:0] wd,        // the front's window-record write: wa = {window, byte}
  input [11:0] c_addr,
  input q_row,                                     // F-211: the answer is for the row of c_addr, any column of the picture
  input q_run, input q_desc,                       // F-211 (COVQ reg, RUN | RUND): count the cells from c_addr, rightwards or leftwards, that answer as it does
  output reg c_q, output reg any_cov,
  output reg run_busy, output [5:0] run_cnt        // the count less one, final when run_busy is low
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

  wire [5:0] hit, rowhit, open, iny, shit;
  // the run: stepped from its own registers, one cell a clock, so the engine's address path does not get longer
  reg sdesc = 1'b0, sref = 1'b0; reg [5:0] scol = 6'd0, scnt = 6'd0, siny = 6'd0;
  wire [5:0] snext = sdesc ? scol - 6'd1 : scol + 6'd1;
  wire at_edge = sdesc ? scol == 6'd0 : wide ? &scol : &scol[4:0];
  initial run_busy = 1'b0;
  genvar n;
  generate for (n = 0; n < 6; n = n + 1) begin : g_win
    // a column or a row is at most 63, so a left, top, width or height of 64 or more gives the same answers as 64: the values are kept stopped at 64, in 7 bits
    reg [6:0] l = 7'd0, t = 7'd0, w = 7'd0, h = 7'd0;
    wire [6:0] wv = |wd[7:6] ? 7'd64 : wd[6:0];
    wire sel = we && wa[6:4] == n + 2 && wa[3:2] == 2'd0;
`ifdef PLANT_COVOLD
    // bench-only fault: a window that is already open keeps its old place and size
    always @(posedge clk) if (sel) case (wa[1:0])
      2'd0: if (l == 7'd0 || wd == 8'd0) l <= wv;
      2'd1: if (t == 7'd0 || wd == 8'd0) t <= wv;
      2'd2: if (w == 7'd0 || wd == 8'd0) w <= wv;
      default: if (h == 7'd0 || wd == 8'd0) h <= wv;
    endcase
`else
    always @(posedge clk) if (sel) case (wa[1:0])
      2'd0: l <= wv;
      2'd1: t <= wv;
      2'd2: w <= wv;
      default: h <= wv;
    endcase
`endif
    // cell - left, one bit wider: the top bit says the cell is left of the window (or above it)
    wire [7:0] dx = {2'd0, col} - {1'b0, l}, dy = {2'd0, row} - {1'b0, t};
`ifdef PLANT_COVEDGE
    wire in_x = ~dx[7] && dx[6:0] <= w && w != 7'd0;          // bench-only fault: one column too wide
`else
    wire in_x = ~dx[7] && dx[6:0] < w;
`endif
    wire in_y = ~dy[7] && dy[6:0] < h;
    assign hit[n] = in_x && in_y;
    assign iny[n] = in_y;
    wire [7:0] sx = {2'd0, snext} - {1'b0, l};
    assign shit[n] = siny[n] && ~sx[7] && sx[6:0] < w;
    // the row holds a covered cell: the window reaches the picture (it has a width and starts left of its edge) and the row is inside it
`ifdef PLANT_COVROW
    wire [7:0] dyr = dy + 8'd1;                                  // bench-only fault: the row answer is one row off
    assign rowhit[n] = ~dyr[7] && dyr[6:0] < h && w != 7'd0 && {1'b0, l} < cols;
`else
    assign rowhit[n] = in_y && w != 7'd0 && {1'b0, l} < cols;
`endif
    assign open[n] = w != 7'd0 && h != 7'd0 && {1'b0, l} < cols && {1'b0, t} < rows;
  end endgenerate

  always @(posedge clk) begin c_q <= q_row ? |rowhit : |hit; any_cov <= |open; end

  always @(posedge clk)
    if (q_run) begin run_busy <= 1'b1; scol <= col; sdesc <= q_desc; siny <= iny; sref <= |hit; scnt <= 6'd0; end
    else if (run_busy) begin
      if (at_edge || (|shit) != sref) run_busy <= 1'b0;
      else begin scol <= snext; scnt <= scnt + 6'd1; end
    end
`ifdef PLANT_COVRUN
  assign run_cnt = scnt + 6'd1;                    // bench-only fault: the run is one cell too long
`else
  assign run_cnt = scnt;
`endif
endmodule
