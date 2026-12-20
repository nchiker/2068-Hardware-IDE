// Ours (engine core measurement, fpga/ENGINE_BRIEF.md 4.3, 4.4, 4.5), MIT. The rectangle mover: fills (commands 1, 4 and a scroll's bottom) with the window clip, the covered map, 16-colour half-byte
// read-modify-write and whole-cell records. op_copy = 0: fill. (Copies come with part 2.) The memory port is 32-bit words, one request at a time (F-68); a lookup of the covered map or a record
// takes the clock after its address (F-69). Slots (the simulator's 16-bit RAM slots, by the JS counting rules, never by the port's accesses) are reported in slot_v in the clock a word is taken.
module scld2_rect (
  input clk, input rst,
  input go, input op_copy,
  input signed [15:0] x, input signed [15:0] y, input signed [15:0] w, input signed [15:0] h,
  input signed [15:0] tx, input signed [15:0] ty,
  input [9:0] left, input [9:0] top, input [9:0] bw, input [9:0] bh, input clipped,
  input c256, input cols64, input [2:0] lw,          // lw: picture line length in words, log2 (5, 6 or 7)
  input pic, input spic,
  input [7:0] fcol, input [17:0] frec,                // fill colour (shaded); record of a whole cell
  output reg done,
  output m_req, output m_we, output [16:0] m_addr, output [3:0] m_be, output [31:0] m_wdata,
  input m_ack, input m_rvalid, input [31:0] m_rdata,
  output [12:0] r_addr, output r_we, output [17:0] r_d, input [17:0] r_q,
  output [11:0] c_addr, input c_q, input any_cov,
  output [9:0] slot_v
);
  localparam [4:0] S_IDLE = 0, S_SETUP = 1, S_ROWI = 2, S_CHK = 3, S_CHK2 = 4, S_RD = 5, S_RDW = 6, S_WR = 7, S_RSET = 8, S_RCHK = 9, S_RCHK2 = 10, S_RWR = 11, S_FIN = 12;
  reg [4:0] st;
  wire wsh3 = ~c256;                                   // 16 colours: a word is 8 pixels
  wire lookup = clipped & any_cov;
  wire signed [17:0] x18 = {{2{x[15]}}, x}, y18 = {{2{y[15]}}, y}, w18 = {{2{w[15]}}, w}, h18 = {{2{h[15]}}, h};
  wire signed [17:0] bw18 = {8'd0, bw}, bh18 = {8'd0, bh};
  wire signed [17:0] xs = x18 + w18, ys = y18 + h18;
  wire signed [17:0] fx0 = x18[17] ? 18'sd0 : x18, fy0 = y18[17] ? 18'sd0 : y18;
  wire signed [17:0] fx1 = (xs > bw18) ? bw18 : xs, fy1 = (ys > bh18) ? bh18 : ys;
  wire live = (fx1 > fx0) && (fy1 > fy0);
  // the run of the current row and the word loop
  reg [9:0] a_px, b_px;                                // picture pixel range [a, b) of every row
  reg [9:0] row, row_last;                             // picture rows
  reg [7:0] wi, we_; reg first;
  reg [31:0] rdat;
  wire [2:0] offa = wsh3 ? a_px[2:0] : {1'b0, a_px[1:0]};
  wire [9:0] bm1 = b_px - 10'd1;
  wire [2:0] offb = wsh3 ? bm1[2:0] : {1'b0, bm1[1:0]};
  wire isfirst = (wi == a_px[9:2] >> wsh3);
  wire islast = (wi == we_);
  reg [7:0] pm0;
  always @* begin
    pm0 = 8'hFF;
    if (isfirst) pm0 = pm0 & (8'hFF << offa);
    if (islast) pm0 = pm0 & (8'hFF >> (3'd7 - offb));
`ifdef PLANT_EDGE
    if (c256 && islast && offb == 3'd2) pm0[2] = 1'b0;
`endif
  end
  wire [3:0] pm4 = pm0[3:0];
  wire [3:0] hi_c = {pm0[6], pm0[4], pm0[2], pm0[0]}, lo_c = {pm0[7], pm0[5], pm0[3], pm0[1]};      // lane l: pixel 2l is the high nibble, 2l + 1 the low one
  wire [3:0] full = hi_c & lo_c, half = hi_c ^ lo_c;
  wire [3:0] be = c256 ? pm4 : (hi_c | lo_c);
  wire rmw = ~c256 & (|half);
  wire [3:0] nib = fcol[3:0];
  reg [31:0] wdat;
  integer l;
  always @* begin
    wdat = {4{fcol}};
    if (!c256) for (l = 0; l < 4; l = l + 1) begin
      if (full[l]) wdat[8*l +: 8] = {nib, nib};
`ifdef PLANT_NIBBLE
      else if (hi_c[l]) wdat[8*l +: 8] = {rdat[8*l+4 +: 4], nib};
      else wdat[8*l +: 8] = {nib, rdat[8*l +: 4]};
`else
      else if (hi_c[l]) wdat[8*l +: 8] = {nib, rdat[8*l +: 4]};
      else wdat[8*l +: 8] = {rdat[8*l+4 +: 4], nib};
`endif
    end
  end
  function [1:0] slots2(input [3:0] m); slots2 = {1'b0, |m[1:0]} + {1'b0, |m[3:2]}; endfunction
  wire [3:0] nhalf = {3'd0, half[0]} + {3'd0, half[1]} + {3'd0, half[2]} + {3'd0, half[3]};
`ifdef PLANT_TALLY
  wire [3:0] hs = nhalf;
`else
  wire [3:0] hs = {nhalf[2:0], 1'b0};
`endif
  wire [3:0] wslots = c256 ? {2'd0, slots2(pm4)} : hs + {2'd0, slots2(full)};
  // addresses
  wire [16:0] pbase = pic ? 17'hC000 : 17'h0;
  wire [16:0] lrow = {7'd0, row} << lw;
  wire [16:0] waddr = pbase + lrow + {9'd0, wi};
  wire [11:0] cellrow = {5'd0, row[9:3]} << (cols64 ? 3'd6 : 3'd5);
  wire [11:0] fcell = cellrow + (c256 ? {5'd0, wi[6:0] >> 1} : {5'd0, wi[6:0]});
  // records
  reg [6:0] rr, rr1, rc, rc0, rc1;
  wire rec_en = ~|((x | y | w | h) & 16'h7);
  wire signed [17:0] cy0 = y18 >>> 3, cx0 = x18 >>> 3, cy1 = ys >>> 3, cx1 = xs >>> 3;
  wire signed [17:0] bwc = {11'd0, bw[9:3]}, bhc = {11'd0, bh[9:3]};
  wire signed [17:0] ry0 = cy0[17] ? 18'sd0 : cy0, rx0 = cx0[17] ? 18'sd0 : cx0;
  wire signed [17:0] ry1 = (cy1 > bhc) ? bhc : cy1, rx1 = (cx1 > bwc) ? bwc : cx1;
  wire rlive = rec_en && (ry1 > ry0) && (rx1 > rx0);
  wire [11:0] rcell = ({5'd0, top[9:3]} + {5'd0, rr}) << (cols64 ? 3'd6 : 3'd5);
  wire [11:0] rcellx = rcell + {5'd0, left[9:3]} + {5'd0, rc};
  wire [11:0] ccell = (st == S_RCHK || st == S_RCHK2 || st == S_RWR) ? rcellx : fcell;
  assign c_addr = ccell;
  wire covered = c_q
`ifdef PLANT_COVER
    & 1'b0
`endif
    ;
  // memory port
  wire in_rd = (st == S_RD), in_wr = (st == S_WR);
  assign m_req = in_rd | in_wr;
  assign m_we = in_wr;
  assign m_addr = waddr;
  assign m_be = in_wr ? be : 4'hF;
  assign m_wdata = wdat;
  assign r_addr = {pic, ccell};
  assign r_we = (st == S_RWR);
  assign r_d = frec;
  assign slot_v = (in_wr & m_ack) ? {6'd0, wslots} : 10'd0;
  wire nlast = ~islast;
  wire [7:0] nwi = wi + 8'd1;
  wire n_rmw = ~c256 & b_px[0] & (nwi == we_);
  always @(posedge clk) begin
    done <= 1'b0;
    if (rst) st <= S_IDLE;
    else case (st)
      S_IDLE: if (go) st <= S_SETUP;
      S_SETUP: begin
        a_px <= left + fx0[9:0];
`ifdef PLANT_CLIP
        b_px <= left + fx1[9:0] + 10'd1;
`else
        b_px <= left + fx1[9:0];
`endif
        row <= top + fy0[9:0]; row_last <= top + fy1[9:0] - 10'd1;
        st <= live ? S_ROWI : S_RSET;
      end
      S_ROWI: begin
        wi <= wsh3 ? {1'd0, a_px[9:3]} : a_px[9:2];
        we_ <= wsh3 ? {1'd0, bm1[9:3]} : bm1[9:2];
        st <= S_CHK;
      end
      S_CHK: begin
        // the decision for this word: a lookup first when the box is clipped and some cell is covered
        if (lookup) st <= S_CHK2; else st <= rmw ? S_RD : S_WR;
      end
      S_CHK2: begin
        if (covered) begin
          if (islast) begin if (row == row_last) st <= S_RSET; else begin row <= row + 10'd1; st <= S_ROWI; end end
          else begin wi <= nwi; st <= S_CHK; end
        end else st <= rmw ? S_RD : S_WR;
      end
      S_RD: if (m_ack) st <= S_RDW;
      S_RDW: if (m_rvalid) begin rdat <= m_rdata; st <= S_WR; end
      S_WR: if (m_ack) begin
        if (islast) begin
          if (row == row_last) st <= S_RSET; else begin row <= row + 10'd1; st <= S_ROWI; end
        end else begin
          wi <= nwi;
          st <= lookup ? S_CHK : n_rmw ? S_RD : S_WR;
        end
      end
      S_RSET: begin
        rr <= ry0[6:0]; rr1 <= ry1[6:0]; rc <= rx0[6:0]; rc0 <= rx0[6:0]; rc1 <= rx1[6:0];
        st <= rlive ? (lookup ? S_RCHK : S_RWR) : S_FIN;
      end
      S_RCHK: st <= S_RCHK2;
      S_RCHK2: if (covered) begin
          if (rc + 7'd1 == rc1) begin rc <= rc0; if (rr + 7'd1 == rr1) st <= S_FIN; else begin rr <= rr + 7'd1; st <= S_RCHK; end end
          else begin rc <= rc + 7'd1; st <= S_RCHK; end
        end else st <= S_RWR;
      S_RWR: begin
        if (rc + 7'd1 == rc1) begin rc <= rc0; if (rr + 7'd1 == rr1) st <= S_FIN; else begin rr <= rr + 7'd1; st <= lookup ? S_RCHK : S_RWR; end end
        else begin rc <= rc + 7'd1; st <= lookup ? S_RCHK : S_RWR; end
      end
      S_FIN: begin done <= 1'b1; st <= S_IDLE; end
      default: st <= S_IDLE;
    endcase
  end
endmodule
