// Ours (F1b), MIT.
`include "sd_res.vh"
// The SDRAM tester's sequencer. It drives sd_engine through a fixed list of phases and keeps the results for the screen.
//  1 data: write a pattern over the whole region (RB = log2 of the rows tested per bank: 11 is the whole chip), read it back, then
//    write the inverted pattern and read it back; count errors, keep the first bad address and the bits that differed.
//  2 sweep A: tRCD 1..3 x tRP 1..3 clocks (nominal CL and capture point): 64 writes and 64 reads in changing rows, pass or fail each.
//  3 sweep B: CAS latency 2 and 3 x capture point 0, 1, 2 clocks after the nominal: pass or fail each.
//  4 latency: clocks to read one word, when the row is open (hit), the bank closed (empty), another row open (miss): the minimum seen.
//  5 burst: the same three for a burst of 8 words (checks the data too).
// A pass needs: no data errors, the nominal cells of both sweeps passing, no burst errors, and every latency measured (a refresh between two
// operations closes the rows: that sample is not the kind meant, is not used and is counted in kind_err, which is not part of the verdict).
`define SAT_INC(v) begin if (v != 16'hFFFF) v <= v + 16'd1; end
module sd_core #(parameter RB=1, INIT_WAIT=22500, REFI=640)(
  input clk, input rst,
  output cs_n, output ras_n, output cas_n, output we_n, output [10:0] a, output [1:0] ba, output [3:0] dqm, output [31:0] dq_o, output dq_oe, input [31:0] dq_i,
  output reg done, output reg pass, output reg [4:0] ph, output reg [15:0] err_data, output reg have_bad, output reg [20:0] bad_addr, output reg [31:0] bad_xor,
  output reg [8:0] swa, output reg [5:0] swb,
  output reg [11:0] lat_hit, output reg [11:0] lat_empty, output reg [11:0] lat_miss, output reg [11:0] bl_hit, output reg [11:0] bl_empty, output reg [11:0] bl_miss,
  output reg [15:0] err_burst, output reg [15:0] kind_err, output reg [15:0] refs, output reg [11:0] lat_max, output [`SD_RES_W-1:0] res);
  localparam [21:0] NW = 22'd1024 << RB;                 // words in the region: 4 banks x 2^RB rows x 256
  localparam [10:0] ROWMASK = (32'd1 << RB) - 32'd1;
  localparam NOM_RCD = 4'd3, NOM_RP = 4'd3, NOM_CAP = 2'd1;
  localparam [2:0] J_SEQW=0, J_SEQR=1, J_RNDW=2, J_RNDR=3, J_LAT=4, J_BURST=5, J_PRE=6, J_MRS=7;
  localparam [3:0] T_START=0, T_ISSUE=1, T_ACK=2, T_WAIT=3, T_NEXT=4, T_HALT=5;
  // engine
  reg req = 0; reg [2:0] op; reg [1:0] bank; reg [10:0] row; reg [7:0] col; reg [31:0] wdata; reg [1:0] cl = 2'd3; reg [2:0] bl = 3'd0;
  reg [3:0] t_rcd = NOM_RCD, t_rp = NOM_RP; reg [1:0] cap_off = NOM_CAP;
  wire [15:0] e_refs;
  wire ack, e_done, bvalid, ready; wire [31:0] rdata; wire [1:0] kind; wire [11:0] lat;
  sd_engine #(INIT_WAIT, REFI) eng(.clk(clk), .rst(rst), .req(req), .op(op), .bank(bank), .row(row), .col(col), .wdata(wdata), .cl(cl), .bl(bl),
    .t_rcd(t_rcd), .t_rp(t_rp), .cap_off(cap_off), .ack(ack), .done(e_done), .rdata(rdata), .bvalid(bvalid), .kind(kind), .lat(lat), .ready(ready), .refs(e_refs),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oe(dq_oe), .dq_i(dq_i));

  reg [3:0] ts = T_START; reg [2:0] jt; reg [21:0] jn, k; reg jinv; reg [7:0] salt; reg [1:0] lsel; reg [3:0] sidx;
  reg [31:0] exp_r; reg [20:0] w_r; reg [3:0] bi_t; reg [15:0] err_sw;
  // The address of the k-th operation of the current job (no data yet: the pattern is worked out in steps, so that the path from k to the
  // engine is short enough for 112.5 MHz).
  reg [1:0] n_bank; reg [10:0] n_row; reg [7:0] n_col; reg [2:0] n_op; reg [31:0] n_xm; reg n_wr; reg [1:0] n_kind; reg n_raw;
  always @* begin
    n_bank = 2'd0; n_row = 11'd0; n_col = 8'd0; n_op = 3'd4; n_xm = 32'd0; n_wr = 1'b0; n_kind = 2'd3; n_raw = 1'b0;
    case (jt)
      J_SEQW, J_SEQR: begin
        n_col = k[7:0]; n_row = (k >> 8) & ROWMASK; n_bank = k >> (8 + RB);
        n_op = (jt == J_SEQW) ? 3'd1 : 3'd0; n_xm = {32{jinv}};
      end
      J_RNDW, J_RNDR: begin
        n_bank = k[1:0]; n_row = {10'd0, k[2]}; n_col = 8'd128 | {2'b00, k[8:3]};
        n_op = (jt == J_RNDW) ? 3'd1 : 3'd0; n_xm = {4{salt}};
      end
      J_LAT: begin
        n_col = k[7:0]; n_xm = 32'hFFFFFFFF;
        case (lsel)
          2'd0: begin n_op = k[0] ? 3'd0 : 3'd4; n_kind = 2'd1; end                   // precharge all, then a read: the bank is closed
          2'd1: begin n_op = 3'd0; n_kind = 2'd0; end                                 // the same row again
          default: begin n_op = 3'd0; n_row = {10'd0, ~k[0]}; n_kind = 2'd2; end      // the other row each time
        endcase
      end
      J_BURST: begin
        n_op = (k[1:0] == 0) ? 3'd4 : 3'd2; n_xm = 32'hFFFFFFFF;          // rounds of: precharge all, burst (empty), burst (hit), burst (miss)
        n_col = (k[1:0] == 2) ? 8'd8 : 8'd0; n_row = (k[1:0] == 3) ? 11'd1 : 11'd0; n_kind = (k[1:0] == 1) ? 2'd1 : (k[1:0] == 2) ? 2'd0 : 2'd2;
      end
      J_PRE: n_op = 3'd4;
      J_MRS: n_op = 3'd3;
      default: ;
    endcase
  end
  // pipeline of one operation: P1 address, P2 word number plus constant, P3 xorshift, then the request
  reg [1:0] p_bank; reg [10:0] p_row; reg [7:0] p_col; reg [2:0] p_op; reg [31:0] p_xm; reg [1:0] p_kind; reg [20:0] p_w; reg [31:0] p_x1, p_pat;
  reg [1:0] n_kindr;
  function [31:0] xs(input [31:0] x0);     // xorshift32: every bit toggles from word to word
    reg [31:0] x; begin x = x0 ^ (x0 << 13); x = x ^ (x >> 7); x = x ^ (x << 17); xs = x; end
  endfunction
  localparam [3:0] T_P2=6, T_P3=7, T_BCMP=8, T_ADV=9;
  // burst check: the eight words are kept, then compared one a clock against the pattern (worked out the same way, two stages ahead)
  reg [31:0] bbuf [0:7]; reg [3:0] bc_i; reg [20:0] bc_w; reg [31:0] bc_x1, bc_exp; reg [3:0] bc_d1, bc_d2, bc_d3;
  task start_job(input [2:0] t, input [21:0] n, input inv, input [7:0] s, input [1:0] ls);
    begin jt <= t; jn <= n; k <= 22'd0; jinv <= inv; salt <= s; lsel <= ls; ts <= T_ISSUE; end
  endtask
  reg job_last;
  always @(posedge clk) job_last <= (k + 22'd1 == jn);     // k only changes in T_ADV, several clocks before it is used
  always @(posedge clk) if (!done) refs <= e_refs;       // the refresh count stops when the test is done, so the screen's copy holds still
  always @(posedge clk) begin
    if (rst) begin
      ts <= T_START; ph <= 5'd0; done <= 1'b0; pass <= 1'b0; req <= 1'b0; err_data <= 16'd0; have_bad <= 1'b0; bad_addr <= 21'd0; bad_xor <= 32'd0; swa <= 9'd0; swb <= 6'd0;
      lat_hit <= 12'hFFF; lat_empty <= 12'hFFF; lat_miss <= 12'hFFF; bl_hit <= 12'hFFF; bl_empty <= 12'hFFF; bl_miss <= 12'hFFF; err_burst <= 16'd0; kind_err <= 16'd0;
      lat_max <= 12'd0; err_sw <= 16'd0; sidx <= 4'd0; cl <= 2'd3; bl <= 3'd0; t_rcd <= NOM_RCD; t_rp <= NOM_RP; cap_off <= NOM_CAP;
    end else begin
      case (ts)
        T_START: if (ready) begin start_job(J_SEQW, NW, 1'b0, 8'd0, 2'd0); ph <= 5'd1; end
        T_ISSUE: begin                                   // P1
          p_bank <= n_bank; p_row <= n_row; p_col <= n_col; p_op <= n_op; p_xm <= n_xm; p_kind <= n_kind; p_w <= {n_bank, n_row, n_col}; ts <= T_P2;
        end
        T_P2: begin p_x1 <= {11'b0, p_w} + 32'h1F2E3D4C; ts <= T_P3; end
        T_P3: begin p_pat <= xs(p_x1); ts <= T_ACK + 4'd10; end     // T_ACK + 10 = 12: the request state
        4'd12: begin
          op <= p_op; bank <= p_bank; row <= p_row; col <= p_col; wdata <= p_pat ^ p_xm; exp_r <= p_pat ^ p_xm; w_r <= p_w; n_kindr <= p_kind; bi_t <= 4'd0; req <= 1'b1; ts <= T_ACK;
        end
        T_ACK: if (ack) begin req <= 1'b0; ts <= T_WAIT; end
        T_WAIT: begin
          if (bvalid) begin bbuf[bi_t[2:0]] <= rdata; bi_t <= bi_t + 4'd1; end
          if (e_done) begin
            if (lat > lat_max && ph > 5'd1 && jt != J_MRS) lat_max <= lat;
            if (op == 3'd0 && rdata != exp_r) begin
              case (jt)
                J_SEQR: begin `SAT_INC(err_data) if (!have_bad) begin have_bad <= 1'b1; bad_addr <= w_r; bad_xor <= rdata ^ exp_r; end end
                J_RNDR: `SAT_INC(err_sw)
                default: `SAT_INC(err_burst)      // latency reads
              endcase
            end
            if (jt == J_LAT && op == 3'd0) begin
              if (kind != n_kindr) `SAT_INC(kind_err)
              else case (lsel)
                2'd0: if (lat < lat_empty) lat_empty <= lat;
                2'd1: if (lat < lat_hit) lat_hit <= lat;
                default: if (lat < lat_miss) lat_miss <= lat;
              endcase
            end
            if (jt == J_BURST && op == 3'd2) begin
              if (kind != n_kindr) `SAT_INC(kind_err)
              else case (kind)
                2'd0: if (lat < bl_hit) bl_hit <= lat;
                2'd1: if (lat < bl_empty) bl_empty <= lat;
                default: if (lat < bl_miss) bl_miss <= lat;
              endcase
            end
            if (op == 3'd2) begin bc_i <= 4'd0; bc_d1 <= 4'd15; bc_d2 <= 4'd15; bc_d3 <= 4'd15; ts <= T_BCMP; end else ts <= T_ADV;
          end
        end
        T_BCMP: begin                                    // a word a clock through three stages: word number, xorshift, compare
          bc_i <= bc_i + 4'd1;
          bc_w <= w_r + {17'd0, bc_i}; bc_d1 <= bc_i;
          bc_x1 <= bc_w + 32'h1F2E3D4C; bc_d2 <= bc_d1;
          bc_exp <= ~xs(bc_x1); bc_d3 <= bc_d2;
          if (bc_d3 < 4'd8 && bbuf[bc_d3[2:0]] != bc_exp) `SAT_INC(err_burst)
          if (bc_d3 == 4'd7) ts <= T_ADV;
        end
        T_ADV: if (job_last) ts <= T_NEXT; else begin k <= k + 22'd1; ts <= T_ISSUE; end
        T_NEXT: begin
        // a job has finished: the next one, by phase
        case (ph)
          5'd1: begin start_job(J_SEQR, NW, 1'b0, 8'd0, 2'd0); ph <= 5'd2; end
          5'd2: begin start_job(J_SEQW, NW, 1'b1, 8'd0, 2'd0); ph <= 5'd3; end
          5'd3: begin start_job(J_SEQR, NW, 1'b1, 8'd0, 2'd0); ph <= 5'd4; end
          5'd4: begin sidx <= 4'd0; t_rcd <= 4'd1; t_rp <= 4'd1; err_sw <= 16'd0; start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= 5'd5; end
          5'd5: begin start_job(J_RNDW, 22'd64, 1'b0, {4'd0, sidx} + 8'd1, 2'd0); ph <= 5'd6; end
          5'd6: begin start_job(J_RNDR, 22'd64, 1'b0, {4'd0, sidx} + 8'd1, 2'd0); ph <= 5'd7; end
          5'd7: begin
`ifdef SD_DEBUG
            $display("swa s=%0d err_sw=%0d rcd=%0d rp=%0d", sidx, err_sw, t_rcd, t_rp);
`endif
            swa[sidx] <= (err_sw == 16'd0); err_sw <= 16'd0;
            if (sidx == 4'd8) begin sidx <= 4'd0; t_rcd <= NOM_RCD; t_rp <= NOM_RP; cl <= 2'd2; cap_off <= 2'd0; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= 5'd8; end
            else begin
              sidx <= sidx + 4'd1; t_rcd <= 4'd1 + ((sidx + 4'd1) % 4'd3); t_rp <= 4'd1 + ((sidx + 4'd1) / 4'd3);
              start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= 5'd5;
            end
          end
          5'd8: begin start_job(J_RNDW, 22'd64, 1'b0, {4'd0, sidx} + 8'd10, 2'd0); ph <= 5'd9; end
          5'd9: begin start_job(J_RNDR, 22'd64, 1'b0, {4'd0, sidx} + 8'd10, 2'd0); ph <= 5'd10; end
          5'd10: begin
`ifdef SD_DEBUG
            $display("swb s=%0d err_sw=%0d cl=%0d cap=%0d", sidx, err_sw, cl, cap_off);
`endif
            swb[sidx] <= (err_sw == 16'd0); err_sw <= 16'd0;
            if (sidx == 4'd5) begin cl <= 2'd3; cap_off <= NOM_CAP; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= 5'd11; end
            else begin
              sidx <= sidx + 4'd1; cl <= ((sidx + 4'd1) >= 4'd3) ? 2'd3 : 2'd2; cap_off <= (sidx + 4'd1) % 4'd3;
              start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= 5'd8;
            end
          end
          5'd11: begin start_job(J_LAT, 22'd16, 1'b0, 8'd0, 2'd0); ph <= 5'd12; end
          5'd12: begin start_job(J_LAT, 22'd16, 1'b0, 8'd0, 2'd1); ph <= 5'd13; end
          5'd13: begin start_job(J_LAT, 22'd16, 1'b0, 8'd0, 2'd2); ph <= 5'd14; end
          5'd14: begin bl <= 3'd3; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= 5'd15; end
          5'd15: begin start_job(J_BURST, 22'd12, 1'b0, 8'd0, 2'd0); ph <= 5'd16; end
          5'd16: begin
            pass <= (err_data == 16'd0) && swa[8] && swb[4] && (err_burst == 16'd0) &&
                    (lat_hit != 12'hFFF) && (lat_empty != 12'hFFF) && (lat_miss != 12'hFFF) && (bl_hit != 12'hFFF) && (bl_empty != 12'hFFF) && (bl_miss != 12'hFFF);
            done <= 1'b1; ph <= 5'd17; ts <= T_HALT;
          end
          default: ts <= T_HALT;
        endcase
        end
        default: ;
      endcase
    end
  end
  assign res = {`SD_RES_LIST};
endmodule
