// ts_video: the picture generator (F4_BRIEF.md part 2, F-27). It works in groups of one T-state: 4 columns of the 896-column raster, 2 ticks each. For the group of
// T-state g (T in the line lt = g) it presents the two display RAM addresses in phases 0 and 1 of T-state g + 2 and takes the registers then (a write lands at the edge ending phase 6, so the
// picture shows a write iff it was made before the group's own T-state: F-27), captures the data in phases 1 and 2, makes the 4 colours and sends them one every 2 ticks (visible in
// phases 4 and 6 of that T-state and 0 and 2 of the next),
// tagged with their line and column. Any fixed pipeline length does: the consumer (the bench, F5's line doubler) places them by the tags.
// Screen area: lines 40-231, T 32-159 (columns 128-639); border elsewhere. Source: core/scld.js paintSpan, TM 695-719 and 1025-1035, 1584-1609 (the modes).
//   mode (ff bits 2-0): 0 bitmap and attributes of file 0; 1 file 1; 2 bitmap file 0, attribute per pixel line from file 1; 3 bitmap file 1, attributes of file 0 per line;
//   4 left byte file 0, right byte = file 0's attribute row; 5 left file 1, right file 1's attribute row; 6 left file 0, right file 1 (64 columns, ink ff bits 5-3, paper = ink xor 7);
//   7 left = right = file 1. Modes 0-3 are 2 columns a source pixel with attribute colours (BRIGHT, FLASH while frame count bit 4 is 1); modes 4-7 are 1 column, never bright.
// FPGA: two counters' worth of address generation, one block RAM port read up to twice a T-state, colour selection; FLASH from the frame counter; no line buffer (F5's
// doubler adds one); about 250 cells (guess).
module ts_video (
  input  clk, input tick, input rst,
  input  [2:0] ph, input [7:0] lt, input [8:0] line,
  input  [7:0] ff, input [2:0] border,
  output [13:0] vid_addr, input [7:0] vid_q,
  output reg pix_valid, output reg [8:0] pix_line, output reg [9:0] pix_col, output reg [3:0] pix_c,
  output flash                                       // the FLASH phase (SCLD 2 pictures, R1)
`ifdef TRACE_BENCH
  , input pl_en, input [7:0] pl_frames
`endif
);
  localparam [13:0] FILE1 = 14'h2000, ATTR = 14'h1800;
  reg [7:0] frames;                                  // the frame count, +1 at the end of each frame (FLASH is bit 4); the first tick after reset is the last of a frame
  assign flash = frames[4];
  wire last_tick = (ph == 3'd7) && (lt == 8'd223) && (line == 9'd261);
  always @(posedge clk) begin
    if (rst) frames <= 8'hFF;
`ifdef TRACE_BENCH
    else if (pl_en) frames <= pl_frames;
`endif
    else if (tick && last_tick) frames <= frames + 8'd1;
  end

  // the group being read: T-state lt - 2 (the line before when lt is 0 or 1)
  wire [7:0] g_lt = (lt < 8'd2) ? lt + 8'd222 : lt - 8'd2;
  wire [8:0] g_line = (lt < 8'd2) ? ((line == 9'd0) ? 9'd261 : line - 9'd1) : line;
  wire in_lines = (g_line >= 9'd40) && (g_line <= 9'd231);
  wire in_cols = (g_lt >= 8'd32) && (g_lt <= 8'd159);
  wire in_screen = in_lines && in_cols;
  wire [8:0] sy = g_line - 9'd40;
  wire [7:0] cx8 = (g_lt - 8'd32) >> 2;               // the 16-column cell: 0-31
  wire [4:0] cx = cx8[4:0];
  wire [1:0] q = (g_lt - 8'd32) & 8'd3;               // which T-state of the cell
  wire [13:0] lineoff = {1'b0, sy[7:6], sy[2:0], sy[5:3], 5'b00000};   // ((sy & 0xC0) << 5) | ((sy & 7) << 8) | ((sy & 0x38) << 2)
  wire [13:0] attrrow = {4'b0000, sy[7:3], 5'b00000};                    // (sy >> 3) << 5
  wire [2:0] mode = ff[2:0];
  wire hires = mode[2];
  // modes 0-3
  wire [13:0] base = mode[0] ? FILE1 : 14'd0;
  wire [13:0] bm_addr = base + lineoff + {9'd0, cx};
  wire [13:0] at_addr = (mode[1] ? (mode[0] ? 14'd0 : FILE1) + lineoff : base + ATTR + attrrow) + {9'd0, cx};
  // modes 4-7: left byte (q 0 and 1) or right byte (q 2 and 3)
  wire [13:0] left0 = (mode == 3'd5 || mode == 3'd7) ? FILE1 + lineoff : lineoff;
  wire [13:0] right0 = (mode == 3'd4) ? ATTR + attrrow : (mode == 3'd5) ? FILE1 + ATTR + attrrow : (mode == 3'd7) ? FILE1 + lineoff : FILE1 + lineoff;
  wire [13:0] hi_addr = (q[1] ? right0 : left0) + {9'd0, cx};
  // address: phase 0 the first byte, phase 1 the second (modes 0-3 only)
  assign vid_addr = hires ? hi_addr : (ph == 3'd1) ? at_addr : bm_addr;

  // capture: the first byte's data is on vid_q in phase 1, the second's in phase 2
  reg [7:0] c_b0, c_b1; reg c_screen, c_hires; reg [5:3] c_ink; reg [2:0] c_border; reg c_flash; reg [1:0] c_q;
  reg [8:0] c_line; reg [7:0] c_lt;
  always @(posedge clk) if (rst) begin
    c_b0 <= 8'd0; c_b1 <= 8'd0; c_screen <= 1'b0; c_hires <= 1'b0; c_ink <= 3'd0; c_border <= 3'd0; c_flash <= 1'b0; c_q <= 2'd0;
    c_line <= 9'd511; c_lt <= 8'd0;                    // a line off the screen: nothing is shown before the first group is captured
  end else if (tick) begin
    if (ph == 3'd1) c_b0 <= vid_q;
    if (ph == 3'd2) begin
      c_b1 <= vid_q;
      c_screen <= in_screen; c_hires <= hires; c_ink <= ff[5:3]; c_border <= border; c_flash <= frames[4]; c_q <= q;
      c_line <= g_line; c_lt <= g_lt;
    end
  end
  // the colours of the captured group, one column j at a time
  function [3:0] colour(input [1:0] j);
    reg bit1; reg [7:0] a; reg [3:0] ink, paper, br; reg [2:0] inkh;
    begin
      a = c_b1; br = a[6] ? 4'd8 : 4'd0; ink = {1'b0, a[2:0]} | br; paper = {1'b0, a[5:3]} | br;
      if (c_flash && a[7]) begin ink = {1'b0, a[5:3]} | br; paper = {1'b0, a[2:0]} | br; end
      inkh = c_ink;
      if (!c_screen) colour = c_hires ? {1'b0, ~inkh} : {1'b0, c_border};
      else if (c_hires) begin
        bit1 = c_q[0] ? c_b0[3 - j] : c_b0[7 - j];
        colour = bit1 ? {1'b0, inkh} : {1'b0, ~inkh};
      end else begin
        bit1 = c_b0[7 - {c_q, j[1]}];
        colour = bit1 ? ink : paper;
      end
    end
  endfunction
  // emission: pixel j at the edge ending phase 3, 5, 7 and 1 (visible in phases 4, 6, 0, 2)
  wire emit = tick && ph[0];
  wire [1:0] ej = (ph == 3'd3) ? 2'd0 : (ph == 3'd5) ? 2'd1 : (ph == 3'd7) ? 2'd2 : 2'd3;
  always @(posedge clk) if (rst) begin
    pix_valid <= 1'b0; pix_c <= 4'd0; pix_line <= 9'd511; pix_col <= 10'd0;
  end else if (tick) begin
    pix_valid <= ph[0];
    pix_c <= colour(ej);
    pix_line <= c_line; pix_col <= {c_lt, 2'b00} + {8'd0, ej};
  end
endmodule
