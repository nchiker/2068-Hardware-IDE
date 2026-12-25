// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 4.4 to 4.7), MIT. The data unit of scld2_mc: the two read words SW0/SW1 and the copy funnel (byte shift R), the edge masks FM and LM and the mask of the
// word in flight, the half-byte merge for writes, the slot rule F(mask), the point's pixel unit (PXU) with the record registers REC (the cached cell's) and FREC (a fill's), the colour
// registers FCOL and PFL, the covered-cell cache flags CV and DIRTY. Half-byte addresses: lane = ra[2:1], half = ra[0] (0 = the high half, the even pixel); the masks are in half-byte units:
// bit 2l of a mask is the high half of lane l, bit 2l + 1 the low half.
// Acts used here: 3 RDS and 1/2/4 reads shift m_rdata into SW0/SW1 (ascending: SW0 <= SW1, SW1 <= data; descending, FL0 with RDS: SW1 <= SW0, SW0 <= data); 4 RDS1 also takes SNIB;
// 5 WRF (FCOL), 6 WRC (the funnel), 7 WRP (the PXU), 8 WRX (SNIB) give the write data and byte enables; 9 RRD 10 RWRF 11 RWRR 13..20 loads (res), WRP completion sets REC and DIRTY.
// F(mask) = 2 * (lanes with one half) + (16-bit halves holding a full lane) is the slot count of every write (brief 4.5).
// FPGA: about 140 flops, the funnel (a 4-way byte choice over 32 bits), the merge, the PXU's compare and shade; no RAM.
/* verilator lint_off UNUSEDSIGNAL */   // snsh and funw keep the shifted word whole; only the low bits are used
module scld2_mc_data (
  input clk, input go,
  input [4:0] act, input k0, input mcmpl, input [2:0] lp, input [15:0] res, input c256,
  input firstf, input last, input fl0,
  input m_rvalid, input [31:0] m_rdata, input rk_desc, input rk_snib, input [2:0] slc,
  input [17:0] r_q,
  output [3:0] m_be, output [31:0] m_wdata, output [3:0] wslots, output rf_needed,
  output over, output bright, output cv_q, output dirty_q,
  output [31:0] sw0_o,                       // G3: the older of the two read words (FILL)
  output rec_eq,                             // the cached record equals FREC (LDFL EQ: the colour rule)
  output [31:0] sw1_o, output [17:0] rec_o, output [7:0] oldp_o, output keepb_o, output keepf_o,   // keepb_o/keepf_o: the merged BRIGHT and FLASH (conditions 27, 28; F-130)
          // for scld2_mc_word (M4-3): the newest word read, the cached cell's record, the pixel of RF[d]'s lane in it
  output r_re, output r_we, output [17:0] r_d
);
  reg [31:0] sw0, sw1; reg [1:0] rsh; reg [7:0] fm, lm, fcol; reg [7:0] snib; reg [5:0] pfl; reg [17:0] frec, rec; reg cv, dirty, rpend;
  // ---- the funnel and the masks
  wire [63:0] sw = {sw1, sw0};
  wire [63:0] funw = sw >> {rsh, 3'd0};
  wire [31:0] fun = funw[31:0];
  wire lowend = fl0 ? last : firstf, highend = fl0 ? firstf : last;
`ifdef PLANT_EDGE
  wire [7:0] pm = (lowend ? fm : 8'hFF) & (highend ? lm : 8'hFF) & ((c256 & highend & (lm == 8'h3F)) ? 8'hCF : 8'hFF);   // bench-only fault: the last lane 2 byte of a 256-colour run is dropped
`else
  wire [7:0] pm = (lowend ? fm : 8'hFF) & (highend ? lm : 8'hFF);
`endif
  wire is_px = (act == 5'd7) | (act == 5'd8);
  wire [7:0] pmx = c256 ? (8'b0000_0011 << {lp[2:1], 1'b0}) : (8'b0000_0001 << lp);
  wire [7:0] pe = is_px ? pmx : pm;
  wire [3:0] hi = {pe[6], pe[4], pe[2], pe[0]}, lo = {pe[7], pe[5], pe[3], pe[1]};
  assign m_be = hi | lo;
  // ---- the pixel unit
  wire [31:0] oldw = sw1 >> {lp[2:1], 3'd0};
  wire [7:0] oldb = oldw[7:0];
  wire [7:0] oldp = c256 ? oldb : (lp[0] ? {4'd0, oldb[3:0]} : {4'd0, oldb[7:4]});
  assign sw1_o = sw1; assign rec_o = rec; assign oldp_o = oldp;
  assign bright = pfl[2];
  assign over = pfl[1];
  wire pbr = pfl[4] ? rec[16] : pfl[2], pfl_ = pfl[5] ? rec[17] : pfl[3];
  assign keepb_o = pbr; assign keepf_o = pfl_;
  wire [7:0] colour = ((pbr && fcol[7:3] == 5'd0) ? (fcol | 8'd8) : fcol) & (c256 ? 8'hFF : 8'h0F);
  wire [7:0] papm = c256 ? rec[15:8] : {4'd0, rec[11:8]};
  wire on = pfl[1] ? ((oldp != papm) == pfl[0]) : ~pfl[0];
  wire [7:0] pv = on ? colour : papm;
  wire [17:0] newrec = {pfl_, pbr, rec[15:8], on ? colour : rec[7:0]};
  // ---- the write data: V for the lanes the mask covers, the old word elsewhere
  wire [7:0] v = (act == 5'd5) ? fcol : (act == 5'd7) ? pv : snib;      // WRX: the source pixel RDS1 took (M4-6, F-134: a whole byte in 256 colours, the half-byte in the low nibble in 16)
  wire [3:0] vh = c256 ? v[7:4] : v[3:0];
  reg [31:0] mg; integer l;
`ifdef PLANT_NIBBLE
  wire [3:0] hiw = lo, low = hi;        // bench-only fault: the two halves of a lane are swapped in the merge
`else
  wire [3:0] hiw = hi, low = lo;
`endif
  always @* for (l = 0; l < 4; l = l + 1) begin
    mg[8*l+4 +: 4] = hiw[l] ? vh : sw1[8*l+4 +: 4];
    mg[8*l +: 4] = low[l] ? v[3:0] : sw1[8*l +: 4];
  end
  assign m_wdata = (act == 5'd6) ? fun : mg;
  // ---- F(mask) and the reading before a write
  wire [3:0] half = hi ^ lo, full = hi & lo;
  wire [2:0] hc = {2'd0, half[0]} + {2'd0, half[1]} + {2'd0, half[2]} + {2'd0, half[3]};
  wire [3:0] fm_slots = {hc, 1'b0} + {3'd0, full[0] | full[1]} + {3'd0, full[2] | full[3]};
`ifdef PLANT_TALLY
  wire [3:0] fm_slots_p = {1'b0, hc} + {3'd0, full[0] | full[1]} + {3'd0, full[2] | full[3]};   // bench-only fault: a half lane counts 1, not 2
`else
  wire [3:0] fm_slots_p = fm_slots;
`endif
  assign wslots = (act == 5'd7) ? (c256 ? 4'd1 : 4'd2) : (act == 5'd8) ? (c256 ? 4'd1 : 4'd2) : fm_slots_p;
  assign rf_needed = (act == 5'd5) ? (|half) : (act == 5'd7) ? (~c256 | pfl[1]) : ((act == 5'd8) & ~c256);   // CS S5 (end review I4): in 256 colours a keyed pixel's byte enable covers the byte, no read before the write
  // ---- the records
  assign r_re = (act == 5'd9);
  assign r_we = (act == 5'd10) | (act == 5'd11);
  assign r_d = (act == 5'd10) ? frec : rec;
  assign cv_q = cv; assign dirty_q = dirty; assign sw0_o = sw0;
`ifdef PLANT_RECEQ
  assign rec_eq = 1'b1;                       // planted fault (bench only): the colour rule never recolours
`else
  assign rec_eq = (rec == frec);
`endif
  wire [31:0] snsh = m_rdata >> {slc[2:1], slc[0] ? 3'd0 : 3'd4};
  wire [3:0] sn = snsh[3:0];  // lint: the upper bits of the shifted word are the other lanes
  wire [31:0] sbw = m_rdata >> {slc[2:1], 3'd0};   // 256 colours: the byte of the lane (the address's low bit is 0)

  always @(posedge clk) begin
    if (m_rvalid) begin
      if (rk_desc) begin sw1 <= sw0; sw0 <= m_rdata; end else begin sw0 <= sw1; sw1 <= m_rdata; end
      if (rk_snib) snib <= c256 ? sbw[7:0] : {4'd0, sn};
    end
    rpend <= (act == 5'd9);
    if (rpend) rec <= r_q;
    if (go) begin cv <= 1'b0; dirty <= 1'b0; end
    else begin
      if (act == 5'd9) begin cv <= 1'b1; dirty <= 1'b0; end
      if (act == 5'd11) dirty <= 1'b0;
      if (act == 5'd7 && mcmpl) begin rec <= newrec; dirty <= 1'b1; end
    end
    case (act)
      5'd14: fm <= 8'hFF << res[2:0];
      5'd15: lm <= 8'hFF >> (3'd7 - res[2:0]);
      5'd16: rsh <= res[2:1];
      5'd17: fcol <= res[7:0];
      5'd18: frec <= {pfl[3], pfl[2], k0 ? rec[15:8] : res[15:8], res[7:0]};      // K[0] (LDRECP): the cached record's paper stays
      5'd19: pfl <= res[5:0];
      default: ;
    endcase
  end
endmodule
/* verilator lint_on UNUSEDSIGNAL */
