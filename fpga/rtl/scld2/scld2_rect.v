// Ours (engine core measurement, fpga/ENGINE_BRIEF.md 4.3, 4.4, 4.5), MIT. The rectangle mover: fills (commands 1, 4 and a scroll's bottom) and copies (command 5 and a scroll's top), with the window clip, the
// covered map, 16-colour half-byte read-modify-write, overlap direction and whole-cell records. op_copy = 0: fill; 1: copy. The memory port is 32-bit words, one request at a time (F-68); a lookup of the
// covered map or a record takes the clock after its address (F-69). Slots (the simulator's 16-bit RAM slots, by the JS counting rules, never by the port's accesses) are reported in slot_v in the clock a
// word is taken. A whole-path copy moves a run of bytes through a two-word funnel (source and destination lanes differ by r = (S - D) mod 4); a clipped box with a covered cell is cut into maximal runs of
// columns whose source and destination cells are both free (JS cuts at every cell edge and merges adjacent kept pieces: the same runs, so the same tally); a 16-colour copy that cannot move whole bytes goes
// pixel by pixel.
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
  output [12:0] r_addr, output r_re, output r_we, output [17:0] r_d, input [17:0] r_q,
  output [11:0] c_addr, input c_q, input any_cov,
  output [9:0] slot_v
);
  localparam [5:0] S_IDLE = 0, S_SETUP = 1, S_ROWI = 2, S_CHK = 3, S_CHK2 = 4, S_RD = 5, S_RDW = 6, S_WR = 7, S_RSET = 8, S_RCHK = 9, S_RCHK2 = 10, S_RWR = 11, S_FIN = 12,
    C_SETUP = 16, C_ROW = 17, C_P1 = 18, C_P2 = 19, C_P3 = 20, C_DEC = 21, C_MINIT = 22, C_MSET = 23, C_MDEC = 24, C_MRD = 25, C_MRDW = 26, C_MWR = 27, C_ROWEND = 28,
    X_L1 = 29, X_L2 = 30, X_L3 = 31, X_RS = 32, X_RSW = 33, X_RD = 34, X_RDW = 35, X_WR = 36, X_NEXT = 37,
    Q_SET = 40, Q_L1 = 41, Q_L2 = 42, Q_L3 = 43, Q_RD = 44, Q_WR = 45, Q_NEXT = 46;
  reg [5:0] st;
  reg is_copy;
  wire wsh3 = ~c256;                                   // 16 colours: a word is 8 pixels
  wire lookup = clipped & any_cov;
  wire [3:0] cs = cols64 ? 4'd6 : 4'd5;
  wire signed [17:0] x18 = {{2{x[15]}}, x}, y18 = {{2{y[15]}}, y}, w18 = {{2{w[15]}}, w}, h18 = {{2{h[15]}}, h}, tx18 = {{2{tx[15]}}, tx}, ty18 = {{2{ty[15]}}, ty};
  wire signed [17:0] bw18 = {8'd0, bw}, bh18 = {8'd0, bh};
  // ---- fill setup ----
  wire signed [17:0] xs = x18 + w18, ys = y18 + h18;
  wire signed [17:0] fx0 = x18[17] ? 18'sd0 : x18, fy0 = y18[17] ? 18'sd0 : y18;
  wire signed [17:0] fx1 = (xs > bw18) ? bw18 : xs, fy1 = (ys > bh18) ? bh18 : ys;
  wire live = (fx1 > fx0) && (fy1 > fy0);
  reg [9:0] a_px, b_px;                                // fill: picture pixel range [a, b) of every row
  reg [9:0] row, row_last;                             // fill: picture rows
  reg [7:0] wi, we_;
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
  wire [3:0] fbe = c256 ? pm4 : (hi_c | lo_c);
  wire rmw = ~c256 & (|half);
  wire [3:0] nib = fcol[3:0];
  reg [31:0] fdat;
  integer l;
  always @* begin
    fdat = {4{fcol}};
    if (!c256) for (l = 0; l < 4; l = l + 1) begin
      if (full[l]) fdat[8*l +: 8] = {nib, nib};
`ifdef PLANT_NIBBLE
      else if (hi_c[l]) fdat[8*l +: 8] = {rdat[8*l+4 +: 4], nib};
      else fdat[8*l +: 8] = {nib, rdat[8*l +: 4]};
`else
      else if (hi_c[l]) fdat[8*l +: 8] = {nib, rdat[8*l +: 4]};
      else fdat[8*l +: 8] = {rdat[8*l+4 +: 4], nib};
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
  wire [3:0] fslots = c256 ? {2'd0, slots2(pm4)} : hs + {2'd0, slots2(full)};
  wire [16:0] pbase = pic ? 17'hC000 : 17'h0;
  wire [16:0] lrow = {7'd0, row} << lw;
  wire [16:0] faddr = pbase + lrow + {9'd0, wi};
  wire [11:0] cellrow = {5'd0, row[9:3]} << cs;
  wire [11:0] fcell = cellrow + (c256 ? {5'd0, wi[6:0] >> 1} : {5'd0, wi[6:0]});
  // ---- fill records ----
  reg [6:0] rr, rr1, rc, rc0, rc1;
  wire rec_en = ~|((x | y | w | h) & 16'h7);
  wire signed [17:0] cy0 = y18 >>> 3, cx0 = x18 >>> 3, cy1 = ys >>> 3, cx1 = xs >>> 3;
  wire signed [17:0] bwc = {11'd0, bw[9:3]}, bhc = {11'd0, bh[9:3]};
  wire signed [17:0] ry0 = cy0[17] ? 18'sd0 : cy0, rx0 = cx0[17] ? 18'sd0 : cx0;
  wire signed [17:0] ry1 = (cy1 > bhc) ? bhc : cy1, rx1 = (cx1 > bwc) ? bwc : cx1;
  wire rlive = rec_en && (ry1 > ry0) && (rx1 > rx0);
  wire [11:0] rcell = ({5'd0, top[9:3]} + {5'd0, rr}) << cs;
  wire [11:0] rcellx = rcell + {5'd0, left[9:3]} + {5'd0, rc};

  // ---- copy setup ----
  wire signed [17:0] cpx0a = -x18, cpx0b = -tx18;
  wire signed [17:0] cx0n = (cpx0a > cpx0b ? (cpx0a > 18'sd0 ? cpx0a : 18'sd0) : (cpx0b > 18'sd0 ? cpx0b : 18'sd0));
  wire signed [17:0] cxa = bw18 - x18, cxb = bw18 - tx18;
  wire signed [17:0] cx1m = (cxa < cxb) ? cxa : cxb;
  wire signed [17:0] cx1n = (w18 < cx1m) ? w18 : cx1m;
  wire signed [17:0] cpy0a = -y18, cpy0b = -ty18;
  wire signed [17:0] cy0n = (cpy0a > cpy0b ? (cpy0a > 18'sd0 ? cpy0a : 18'sd0) : (cpy0b > 18'sd0 ? cpy0b : 18'sd0));
  wire signed [17:0] cya = bh18 - y18, cyb = bh18 - ty18;
  wire signed [17:0] cy1m = (cya < cyb) ? cya : cyb;
  wire signed [17:0] cy1n = (h18 < cy1m) ? h18 : cy1m;
  wire clive = (cx1n > cx0n) && (cy1n > cy0n);
  wire whole_n = c256 | ~((x[0] ^ cx0n[0]) | (tx[0] ^ cx0n[0]) | (cx1n[0] ^ cx0n[0]));          // (x + x0), (tx + x0) and (x1 - x0) all even: parity of the sums
  reg [9:0] kx0, kx1, ky0, ky1, dy;
  reg down, back, whole, rowdone;
  reg [6:0] qr0r;
  wire [9:0] srow = top + y[9:0] + dy, drow = top + ty[9:0] + dy;
  // scanning pieces (clipped box with a covered cell)
  reg [9:0] cur, rs, re; reg have, covS;
  wire [9:0] cu1 = cur - 10'd1;
  wire [9:0] xc = x[9:0] + (back ? cu1 : cur), txc = tx[9:0] + (back ? cu1 : cur);               // window column of the probe, + x and + tx
  wire [3:0] e_up_s = 4'd8 - {1'b0, x[2:0] + cur[2:0]}, e_up_t = 4'd8 - {1'b0, tx[2:0] + cur[2:0]};
  wire [3:0] e_dn_s = {1'b0, x[2:0] + cu1[2:0]} + 4'd1, e_dn_t = {1'b0, tx[2:0] + cu1[2:0]} + 4'd1;
  wire [9:0] room = back ? (cur - kx0) : (kx1 - cur);
  wire [3:0] es = back ? e_dn_s : e_up_s, et = back ? e_dn_t : e_up_t;
  wire [3:0] emin = (es < et) ? es : et;
  wire [9:0] plen = ({6'd0, emin} < room) ? {6'd0, emin} : room;
  wire [9:0] lxc = left + xc, ltc = left + txc;
  wire [11:0] srow12 = {5'd0, srow[9:3]} << cs, drow12 = {5'd0, drow[9:3]} << cs;
  wire [11:0] scell_p = srow12 + {5'd0, lxc[9:3]};
  wire [11:0] dcell_p = drow12 + {5'd0, ltc[9:3]};
  wire pfree = ~covS & ~c_q;
  // the move: bytes of the picture, absolute (19 bits)
  wire [3:0] lsh = {1'b0, lw} + 4'd2;
  wire [19:0] sbase = (spic ? 20'h30000 : 20'h0), dbase = (pic ? 20'h30000 : 20'h0);
  reg [9:0] mrs, mre;
  wire [9:0] sat_col = left + x[9:0] + mrs, eat_col = left + x[9:0] + mre, dat_col = left + tx[9:0] + mrs;
  wire [9:0] at = c256 ? sat_col : {1'b0, sat_col[9:1]}, ea = c256 ? eat_col : {1'b0, eat_col[9:1]}, ta = c256 ? dat_col : {1'b0, dat_col[9:1]};
  reg [19:0] sa, da; reg [9:0] mlen;
  wire [19:0] db = da + {10'd0, mlen};
  reg [16:0] m, m0, m1; reg signed [19:0] q; reg [1:0] r; reg mdesc, fa_done, fb_done, hv;
  reg [31:0] sw0, sw1; reg tgt;
  wire [19:0] dbm1 = db - 20'd1;
  wire [3:0] mfirst = 4'hF << da[1:0], mlast = 4'hF >> (2'd3 - dbm1[1:0]);
  wire [3:0] mmask = ((m == m0) ? mfirst : 4'hF) & ((m == m1) ? mlast : 4'hF);
  wire [3:0] lo_lanes = 4'hF >> r;
  wire need0 = |(mmask & lo_lanes), need1 = (r != 2'd0) & |(mmask & ~lo_lanes);
  wire need_a = mdesc ? (need1 & ~hv & ~fa_done) : (need0 & ~hv & ~fa_done);
  wire need_b = mdesc ? (need0 & ~fb_done) : (need1 & ~fb_done);
  wire signed [19:0] mq = $signed({3'b0, m}) + q;
  wire [16:0] sidx0 = mq[16:0], sidx1 = mq[16:0] + 17'd1;
  wire [16:0] sidx_t = tgt ? sidx1 : sidx0;                       // the source word index being fetched
  wire [19:0] sb = sa + {10'd0, mlen};
  wire [19:0] sbm1 = sb - 20'd1;
  wire [3:0] sfirst = 4'hF << sa[1:0], slast = 4'hF >> (2'd3 - sbm1[1:0]);
  wire [3:0] smask = ((sidx_t == sa[18:2]) ? sfirst : 4'hF) & ((sidx_t == sbm1[18:2]) ? slast : 4'hF);
  wire [63:0] cat = {sw1, sw0};
  wire [63:0] catsh = cat >> {r, 3'b000};
  wire [31:0] mdat = catsh[31:0];
  // the pixel path
  reg [9:0] px; reg [31:0] sdat, ddat;
  wire [9:0] spx = left + x[9:0] + px, dpx = left + tx[9:0] + px;
  wire [16:0] spaddr = (spic ? 17'hC000 : 17'h0) + ({7'd0, srow} << lw) + {9'd0, spx[9:3]};
  wire [16:0] dpaddr = pbase + ({7'd0, drow} << lw) + {9'd0, dpx[9:3]};
  wire [1:0] slane = spx[2:1], dlane = dpx[2:1];
  wire [31:0] ssh = sdat >> {slane, 3'd0}, dsh = ddat >> {dlane, 3'd0};
  wire [3:0] snib = spx[0] ? ssh[3:0] : ssh[7:4];
  wire [7:0] dbyte = dsh[7:0];
  wire [7:0] nbyte = dpx[0] ? {dbyte[7:4], snib} : {snib, dbyte[3:0]};
  wire [11:0] pscell = srow12 + {5'd0, spx[9:3]};
  wire [11:0] pdcell = drow12 + {5'd0, dpx[9:3]};
  // copy records
  reg [6:0] qr, qr1, qc, qc0, qc1; reg qdown, qback;
  wire signed [17:0] xc3 = x18 >>> 3, tc3 = tx18 >>> 3, yc3 = y18 >>> 3, tr3 = ty18 >>> 3, w3 = w18 >>> 3, h3 = h18 >>> 3, bwq = {11'd0, bw[9:3]}, bhq = {11'd0, bh[9:3]};
  wire signed [17:0] qc_lo_a = -xc3, qc_lo_b = -tc3, qr_lo_a = -yc3, qr_lo_b = -tr3;
  wire signed [17:0] qc_lo = (qc_lo_a > qc_lo_b ? (qc_lo_a > 18'sd0 ? qc_lo_a : 18'sd0) : (qc_lo_b > 18'sd0 ? qc_lo_b : 18'sd0));
  wire signed [17:0] qr_lo = (qr_lo_a > qr_lo_b ? (qr_lo_a > 18'sd0 ? qr_lo_a : 18'sd0) : (qr_lo_b > 18'sd0 ? qr_lo_b : 18'sd0));
  wire signed [17:0] qc_h1 = bwq - xc3, qc_h2 = bwq - tc3, qr_h1 = bhq - yc3, qr_h2 = bhq - tr3;
  wire signed [17:0] qc_hm = (qc_h1 < qc_h2) ? qc_h1 : qc_h2, qr_hm = (qr_h1 < qr_h2) ? qr_h1 : qr_h2;
  wire signed [17:0] qc_hi = (w3 < qc_hm) ? w3 : qc_hm, qr_hi = (h3 < qr_hm) ? h3 : qr_hm;
  wire qrec_en = ~|((x | y | w | h | tx | ty) & 16'h7);
  wire qlive = qrec_en && (qc_hi > qc_lo) && (qr_hi > qr_lo);
  wire signed [17:0] qsc = xc3 + $signed({11'd0, qc}), qsr = yc3 + $signed({11'd0, qr}), qdc = tc3 + $signed({11'd0, qc}), qdr = tr3 + $signed({11'd0, qr});
  wire [11:0] qsr12 = ({5'd0, top[9:3]} + {5'd0, qsr[6:0]}) << cs, qdr12 = ({5'd0, top[9:3]} + {5'd0, qdr[6:0]}) << cs;
  wire [11:0] qscell = qsr12 + {5'd0, left[9:3]} + {5'd0, qsc[6:0]};
  wire [11:0] qdcell = qdr12 + {5'd0, left[9:3]} + {5'd0, qdc[6:0]};
  reg qcovS;
  // ---- ports ----
  wire [11:0] ccell = (st == S_RCHK || st == S_RCHK2 || st == S_RWR) ? rcellx
    : (st == C_P1) ? scell_p : (st == C_P2 || st == C_P3) ? dcell_p
    : (st == X_L1) ? pscell : (st == X_L2 || st == X_L3) ? pdcell
    : (st == Q_L1) ? qscell : (st == Q_L2 || st == Q_L3) ? qdcell : fcell;
  assign c_addr = ccell;
  wire covered = c_q
`ifdef PLANT_COVER
    & 1'b0
`endif
    ;
  wire f_rd = (st == S_RD), f_wr = (st == S_WR), m_rd = (st == C_MRD), m_wr = (st == C_MWR), x_rs = (st == X_RS), x_rd = (st == X_RD), x_wr = (st == X_WR);
  assign m_req = f_rd | f_wr | m_rd | m_wr | x_rs | x_rd | x_wr;
  assign m_we = f_wr | m_wr | x_wr;
  assign m_addr = (f_rd | f_wr) ? faddr : m_rd ? sidx_t : m_wr ? m : x_rs ? spaddr : dpaddr;
  assign m_be = f_wr ? fbe : m_wr ? mmask : x_wr ? (4'b0001 << dlane) : 4'hF;
  assign m_wdata = f_wr ? fdat : m_wr ? mdat : ({4{nbyte}});
  assign r_addr = (st == Q_RD) ? {spic, qscell} : (st == Q_WR) ? {pic, qdcell} : {pic, ccell};
  assign r_re = (st == Q_RD);                                       // the only record read here: a copy's source cell
  assign r_we = (st == S_RWR) | (st == Q_WR);
  assign r_d = (st == Q_WR) ? r_q : frec;
  assign slot_v = ((f_wr & m_ack) ? {6'd0, fslots} : 10'd0) + ((m_wr & m_ack) ? {8'd0, slots2(mmask)} : 10'd0) + ((m_rd & m_ack) ? {8'd0, slots2(smask)} : 10'd0)
    + ((x_rs & m_ack) ? 10'd1 : 10'd0) + ((x_wr & m_ack) ? 10'd2 : 10'd0);
  wire [7:0] nwi = wi + 8'd1;
  wire n_rmw = ~c256 & b_px[0] & (nwi == we_);
  // row stepping for copies
  wire last_row = down ? (dy == ky0) : (dy == ky1 - 10'd1);
  wire [9:0] next_dy = down ? dy - 10'd1 : dy + 10'd1;
  wire pix_last = back ? (px == kx0) : (px == kx1 - 10'd1);
  wire [9:0] next_px = back ? px - 10'd1 : px + 10'd1;
  wire q_last_c = qback ? (qc == qc0) : (qc + 7'd1 == qc1);
  wire q_last_r = qdown ? (qr == qr0r) : (qr + 7'd1 == qr1);
  wire [6:0] q_next_c = qback ? qc - 7'd1 : qc + 7'd1;
  wire [6:0] q_next_r = qdown ? qr - 7'd1 : qr + 7'd1;
  wire [9:0] plo = back ? cur - plen : cur, phi = back ? cur : cur + plen;
  wire [9:0] newcur = back ? cur - plen : cur + plen;
  wire at_end = back ? (newcur == kx0) : (newcur == kx1);
  wire [9:0] new_rs = (have && !back) ? rs : plo, new_re = (have && back) ? re : phi;
  always @(posedge clk) begin
    done <= 1'b0;
    if (rst) st <= S_IDLE;
    else case (st)
      S_IDLE: if (go) begin is_copy <= op_copy; st <= op_copy ? C_SETUP : S_SETUP; end
      // ---------------------------------------------------- fills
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
      S_CHK: if (lookup) st <= S_CHK2; else st <= rmw ? S_RD : S_WR;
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
      // ---------------------------------------------------- copies
      C_SETUP: begin
        kx0 <= cx0n[9:0]; kx1 <= cx1n[9:0]; ky0 <= cy0n[9:0]; ky1 <= cy1n[9:0];
        down <= ty18 > y18; back <= tx18 > x18; whole <= whole_n;
        dy <= (ty18 > y18) ? cy1n[9:0] - 10'd1 : cy0n[9:0];
        st <= clive ? C_ROW : Q_SET;
      end
      C_ROW: begin
        if (whole) begin
          if (lookup) begin cur <= back ? kx1 : kx0; have <= 1'b0; rowdone <= 1'b0; st <= C_P1; end
          else begin mrs <= kx0; mre <= kx1; rowdone <= 1'b1; st <= C_MINIT; end
        end else begin px <= back ? kx1 - 10'd1 : kx0; st <= lookup ? X_L1 : X_RS; end
      end
      // scan pieces of the row: the probe column's source cell, then its destination cell
      C_P1: st <= C_P2;
      C_P2: begin covS <= c_q; st <= C_P3; end
      C_P3: st <= C_DEC;
      C_DEC: begin
        cur <= newcur;
        if (pfree) begin
`ifdef PLANT_MERGE
          mrs <= plo; mre <= phi; rowdone <= at_end; st <= C_MINIT;
`else
          if (at_end) begin mrs <= new_rs; mre <= new_re; have <= 1'b0; rowdone <= 1'b1; st <= C_MINIT; end
          else begin rs <= new_rs; re <= new_re; have <= 1'b1; st <= C_P1; end
`endif
        end else begin
          if (have) begin mrs <= rs; mre <= re; have <= 1'b0; rowdone <= at_end; st <= C_MINIT; end
          else st <= at_end ? C_ROWEND : C_P1;
        end
      end
      // the funnel move of the run [mrs, mre)
      C_MINIT: begin
        sa <= sbase + ({10'd0, srow} << lsh) + {10'd0, at}; da <= dbase + ({10'd0, drow} << lsh) + {10'd0, ta}; mlen <= ea - at;
        st <= C_MSET;
      end
      C_MSET: begin
        m0 <= da[18:2]; m1 <= dbm1[18:2];
`ifdef PLANT_DIR
        mdesc <= 1'b0; m <= da[18:2];
`else
        mdesc <= (da > sa); m <= (da > sa) ? dbm1[18:2] : da[18:2];
`endif
        q <= $signed(sa - da) >>> 2; r <= sa[1:0] - da[1:0];
        hv <= 1'b0; fa_done <= 1'b0; fb_done <= 1'b0;
        st <= C_MDEC;
      end
      C_MDEC: begin
        if (need_a) begin tgt <= mdesc; st <= C_MRD; end
        else if (need_b) begin tgt <= ~mdesc; st <= C_MRD; end
        else st <= C_MWR;
      end
      C_MRD: if (m_ack) st <= C_MRDW;
      C_MRDW: if (m_rvalid) begin
        if (tgt) sw1 <= m_rdata; else sw0 <= m_rdata;
        if (need_a) fa_done <= 1'b1; else fb_done <= 1'b1;
        st <= C_MDEC;
      end
      C_MWR: if (m_ack) begin
        fa_done <= 1'b0; fb_done <= 1'b0;
        if (mdesc) begin sw1 <= sw0; hv <= need0; end else begin sw0 <= sw1; hv <= need1; end
        if (mdesc ? (m == m0) : (m == m1)) st <= rowdone ? C_ROWEND : C_P1;
        else begin m <= mdesc ? m - 17'd1 : m + 17'd1; st <= C_MDEC; end
      end
      C_ROWEND: begin
        if (last_row) st <= Q_SET; else begin dy <= next_dy; st <= C_ROW; end
      end
      // the pixel path: lookups, the source word, the destination word, the merged write
      X_L1: st <= X_L2;
      X_L2: begin covS <= c_q; st <= X_L3; end
      X_L3: if (pfree) st <= X_RS; else st <= X_NEXT;
      X_RS: if (m_ack) st <= X_RSW;
      X_RSW: if (m_rvalid) begin sdat <= m_rdata; st <= X_RD; end
      X_RD: if (m_ack) st <= X_RDW;
      X_RDW: if (m_rvalid) begin ddat <= m_rdata; st <= X_WR; end
      X_WR: if (m_ack) begin
        if (pix_last) st <= C_ROWEND;
        else begin px <= next_px; st <= lookup ? X_L1 : X_RS; end
      end
      X_NEXT: begin
        if (pix_last) st <= C_ROWEND;
        else begin px <= next_px; st <= lookup ? X_L1 : X_RS; end
      end
      // the copy's records: the source cell's record, then the destination's
      Q_SET: begin
        qc0 <= qc_lo[6:0]; qc1 <= qc_hi[6:0]; qr1 <= qr_hi[6:0]; qr0r <= qr_lo[6:0]; qdown <= ty18 > y18; qback <= tx18 > x18;
`ifdef PLANT_RECCOPY
        qc <= qc_lo[6:0]; qback <= 1'b0;
`else
        qc <= (tx18 > x18) ? qc_hi[6:0] - 7'd1 : qc_lo[6:0];
`endif
        qr <= (ty18 > y18) ? qr_hi[6:0] - 7'd1 : qr_lo[6:0];
        st <= qlive ? (lookup ? Q_L1 : Q_RD) : S_FIN;
      end
      Q_L1: st <= Q_L2;
      Q_L2: begin qcovS <= c_q; st <= Q_L3; end
      Q_L3: st <= (!qcovS && !c_q) ? Q_RD : Q_NEXT;
      Q_RD: st <= Q_WR;
      Q_WR: st <= Q_NEXT;
      Q_NEXT: begin
        if (q_last_c) begin
          qc <= qback ? qc1 - 7'd1 : qc0;
          if (q_last_r) st <= S_FIN; else begin qr <= q_next_r; st <= lookup ? Q_L1 : Q_RD; end
        end else begin qc <= q_next_c; st <= lookup ? Q_L1 : Q_RD; end
      end
      default: st <= S_IDLE;
    endcase
  end
endmodule
