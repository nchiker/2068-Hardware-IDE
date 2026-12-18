// Ours (F1b), MIT.
`include "sd_res.vh"
// The SDRAM tester's sequencer. It drives sd_engine through a fixed list of jobs (the phase number on the screen counts them) and keeps the results.
//  C  sweep C: the chip's clock phase, 16 steps of 22.5 degrees (the rPLL's run-time phase), at CL3 and capture point 0; one cell each (MRS, write 64 words, read 64
//     words as bursts of 8 of which only word 0 is compared, so a capture a clock late sees the next word and fails). The phase used from here on is the middle of
//     the longest run of passing steps (the default, 180 degrees, if none). Sixteen steps are one whole clock, so a chip that is a clock late at capture point 0 has
//     its window at capture point 1: if no step passes, sweep C is run again at capture point 1, then 2.
//  B  sweep B: CAS latency 2 and 3 x capture point 0, 1, 2 clocks (six cells, the same kind of cell) at the phase just chosen. The capture point used from here on is the
//     middle of the passing ones at CL3 (the point sweep C passed at if none).
//  1  data: write a pattern over the whole region (RB = log2 of the rows tested per bank: 11 is the whole chip), read it back, then write the inverted
//     pattern and read it back; count errors, keep the first bad address and the bits that differed.
//  A  sweep A: tRCD 1..3 x tRP 1..3 clocks (at the chosen CL, capture and phase): 64 writes and 64 reads in rows 2 and 3 (nothing later reads those rows),
//     pass or fail each.
//  L  latency: clocks the tester's own engine takes to read one word (row open, bank closed, another row open), the minimum seen; the same for a burst of 8.
//     These are the tester's own clocks at its own fixed settings, not figures of the chip, and are not part of the verdict.
// A pass needs: some phase passing, no data errors, the nominal cell of sweep A passing, no burst errors. What the chip needs
// (its smallest passing tRCD, tRP, CAS latency) is read from the sweeps by sd_lines. A refresh between two latency operations closes the rows: that sample is
// not the kind meant, is not used and is counted in kind_err, which is not part of the verdict.
`define SAT_INC(v) begin if (v != 16'hFFFF) v <= v + 16'd1; end
module sd_core #(parameter RB=1, INIT_WAIT=22500, REFI=640, SETTLE=1024)(
  input clk, input rst,
  output cs_n, output ras_n, output cas_n, output we_n, output [10:0] a, output [1:0] ba, output [3:0] dqm, output [31:0] dq_o, output dq_oe, input [31:0] dq_i,
  output reg done, output reg pass, output reg [4:0] ph, output reg [15:0] err_data, output reg have_bad, output reg [20:0] bad_addr, output reg [31:0] bad_xor,
  output reg [8:0] swa, output reg [5:0] swb, output reg [15:0] swc, output reg [1:0] cap_c, output reg [1:0] cap_sel, output reg [3:0] psda, output reg [4:0] win_len,
  output reg [11:0] lat_hit, output reg [11:0] lat_empty, output reg [11:0] lat_miss, output reg [11:0] bl_hit, output reg [11:0] bl_empty, output reg [11:0] bl_miss,
  output reg [15:0] err_burst, output reg [15:0] kind_err, output reg [15:0] refs, output reg [11:0] lat_max, output [`SD_RES_W-1:0] res);
  localparam [21:0] NW = 22'd1024 << RB;                 // words in the region: 4 banks x 2^RB rows x 256
  localparam [10:0] ROWMASK = (32'd1 << RB) - 32'd1;
  localparam NOM_RCD = 4'd3, NOM_RP = 4'd3, NOM_CAP = 2'd0, PSDA_DEF = 4'd8;   // 8 steps of 22.5 degrees: the 180 degrees of the static setting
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
        n_bank = k[1:0]; n_row = {9'd0, 1'b1, k[2]}; n_col = 8'd128 | {2'b00, k[8:3]};     // rows 2 and 3, columns 128 to 135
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
  localparam [3:0] T_P2=6, T_P3=7, T_BCMP=8, T_ADV=9, T_DLY=10;
  reg [11:0] dly;
  // job numbers (the phase on the screen); a job's number is set when it starts and T_NEXT then picks what follows
  localparam [4:0] PH_B_MRS=1, PH_B_W=2, PH_B_M2=3, PH_B_R=4, PH_C_PRE=5, PH_C_WAIT=6, PH_C_MRS=7, PH_C_W=8, PH_C_M2=9, PH_C_R=10, PH_C_DEC=11, PH_F_WAIT=13, PH_F_MRS=14,
                   PH_D1=15, PH_D2=16, PH_D3=17, PH_D4=18, PH_A_PRE=19, PH_A_W=20, PH_A_R=21, PH_L1=22, PH_L2=23, PH_L3=24, PH_BM=25, PH_BU=26, PH_END=27;
  // what the sweeps found, worked out cell by cell so that no long expression is needed
  reg caph; reg [1:0] capf, capl; reg [4:0] rl, rs, best_start;
  reg mism_r;                                             // rdata != exp_r, registered: rdata is stable at least two clocks before T_WAIT sees e_done
  always @(posedge clk) mism_r <= (rdata != exp_r);
  reg bb_m; reg [3:0] bc_d4;
  reg p_now;                                              // err_sw == 0, registered: err_sw changes only while a job runs, several clocks before T_NEXT
  always @(posedge clk) p_now <= (err_sw == 16'd0);
  wire cap_pass_now = p_now && sidx >= 4'd3;
  wire [1:0] cap_i = sidx[1:0] - 2'd3;                    // sidx 3, 4, 5 are CL3 with capture 0, 1, 2
  wire [1:0] capf_n = (!caph && cap_pass_now) ? cap_i : capf;
  wire [1:0] capl_n = cap_pass_now ? cap_i : capl;
  wire caph_n = caph || cap_pass_now;
  wire [4:0] rl_n = p_now ? rl + 5'd1 : 5'd0;
  wire [4:0] rs_n = (p_now && rl == 5'd0) ? {1'b0, sidx} : rs;
  wire better_n = p_now && (rl_n > win_len);
  wire [4:0] wl_n = better_n ? rl_n : win_len;
  wire [4:0] ws_n = better_n ? rs_n : best_start;
  task start_wait(input [11:0] n); begin dly <= n; ts <= T_DLY; end endtask
  // burst check: the eight words are kept, then compared one a clock against the pattern (worked out the same way, two stages ahead; the compare itself is registered)
  reg [31:0] bbuf [0:7]; reg [3:0] bc_i; reg [20:0] bc_w; reg [31:0] bc_x1, bc_exp; reg [3:0] bc_d1, bc_d2, bc_d3;
  task start_job(input [2:0] t, input [21:0] n, input inv, input [7:0] s, input [1:0] ls);
    begin jt <= t; jn <= n; k <= 22'd0; jinv <= inv; salt <= s; lsel <= ls; ts <= T_ISSUE; end
  endtask
  reg job_last; reg [21:0] jn1;
  always @(posedge clk) begin jn1 <= jn - 22'd1; job_last <= (k == jn1); end     // k only changes in T_ADV, several clocks before it is used
  always @(posedge clk) if (!done) refs <= e_refs;       // the refresh count stops when the test is done, so the screen's copy holds still
  always @(posedge clk) begin
    if (rst) begin
      ts <= T_START; ph <= 5'd0; done <= 1'b0; pass <= 1'b0; req <= 1'b0; err_data <= 16'd0; have_bad <= 1'b0; bad_addr <= 21'd0; bad_xor <= 32'd0; swa <= 9'd0; swb <= 6'd0; swc <= 16'd0;
      lat_hit <= 12'hFFF; lat_empty <= 12'hFFF; lat_miss <= 12'hFFF; bl_hit <= 12'hFFF; bl_empty <= 12'hFFF; bl_miss <= 12'hFFF; err_burst <= 16'd0; kind_err <= 16'd0;
      lat_max <= 12'd0; err_sw <= 16'd0; sidx <= 4'd0; cl <= 2'd3; bl <= 3'd0; t_rcd <= NOM_RCD; t_rp <= NOM_RP; cap_off <= NOM_CAP;
      cap_sel <= NOM_CAP; cap_c <= NOM_CAP; psda <= PSDA_DEF; win_len <= 5'd0; caph <= 1'b0; capf <= 2'd0; capl <= 2'd0; rl <= 5'd0; rs <= 5'd0; best_start <= 5'd0; dly <= 12'd0;
    end else begin
      case (ts)
        T_START: if (ready) begin            // sweep C starts at CL3, capture 0, phase 0, the safe tRCD and tRP
          cl <= 2'd3; cap_off <= 2'd0; cap_c <= 2'd0; bl <= 3'd0; sidx <= 4'd0; err_sw <= 16'd0; start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_PRE;
        end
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
            if (op == 3'd0 && mism_r) begin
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
            if (op == 3'd2) begin bc_i <= 4'd0; bc_d1 <= 4'd15; bc_d2 <= 4'd15; bc_d3 <= 4'd15; bc_d4 <= 4'd15; bb_m <= 1'b0; ts <= T_BCMP; end else ts <= T_ADV;
          end
        end
        T_BCMP: begin                                    // a word a clock through three stages: word number, xorshift, compare
          bc_i <= bc_i + 4'd1;
          bc_w <= w_r + {17'd0, bc_i}; bc_d1 <= bc_i;
          bc_x1 <= bc_w + 32'h1F2E3D4C; bc_d2 <= bc_d1;
          bc_exp <= ~xs(bc_x1); bc_d3 <= bc_d2;
          bc_d4 <= bc_d3; bb_m <= (bc_d3 < 4'd8) && (bbuf[bc_d3[2:0]] != bc_exp);     // compared one clock later (timing)
          if (bb_m) `SAT_INC(err_burst)
          if (bc_d4 == 4'd7) ts <= T_ADV;
        end
        T_ADV: if (job_last) ts <= T_NEXT; else begin k <= k + 22'd1; ts <= T_ISSUE; end
        T_DLY: if (dly == 12'd0) ts <= T_NEXT; else dly <= dly - 12'd1;
        T_NEXT: begin
        // a job has finished: the next one, by phase
        case (ph)
          // ---- sweep C: the clock phase, 16 steps (sidx 0..15): precharge, set the phase and wait for the PLL, MRS, write 64, MRS (BL 8), read 64
          PH_C_PRE: begin psda <= sidx; start_wait(SETTLE); ph <= PH_C_WAIT; end
          PH_C_WAIT: begin start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_MRS; end
          PH_C_MRS: begin start_job(J_RNDW, 22'd64, 1'b0, {4'd0, sidx} + 8'd16, 2'd0); ph <= PH_C_W; end
          PH_C_W: begin bl <= 3'd3; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_M2; end
          PH_C_M2: begin start_job(J_RNDR, 22'd64, 1'b0, {4'd0, sidx} + 8'd16, 2'd0); ph <= PH_C_R; end
          PH_C_R: begin
`ifdef SD_DEBUG
            $display("swc s=%0d err_sw=%0d psda=%0d", sidx, err_sw, psda);
`endif
            swc[sidx] <= p_now; err_sw <= 16'd0; rl <= rl_n; rs <= rs_n; win_len <= wl_n; best_start <= ws_n; bl <= 3'd0;
            if (sidx == 4'd15) begin start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_DEC; end
            else begin sidx <= sidx + 4'd1; start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_PRE; end
          end
          PH_C_DEC: begin                                     // the last cell's result is in win_len and best_start by now
            if (win_len != 5'd0 || cap_c == 2'd2) begin      // a window found (or none at any capture point): the phase in its middle (default if none), then sweep B there
              psda <= (win_len != 5'd0) ? best_start[3:0] + ((win_len[3:0] - 4'd1) >> 1) : PSDA_DEF;       // win_len 16 reads as 0 in four bits: 0 - 1 = 15, so 7: as it should
              cl <= 2'd2; cap_off <= 2'd0; sidx <= 4'd0; start_wait(SETTLE); ph <= PH_F_WAIT;
            end else begin                                    // no step passed at this capture point: the same sweep one capture point later
              cap_c <= cap_c + 2'd1; cap_off <= cap_c + 2'd1; sidx <= 4'd0; rl <= 5'd0; rs <= 5'd0; win_len <= 5'd0; best_start <= 5'd0;
              start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_PRE;
            end
          end
          // ---- at the phase chosen (set by PH_C_DEC, which also waits): sweep B: CL 2 and 3 x capture 0, 1, 2 (sidx 0..5), each cell: MRS (BL 1), write 64, MRS (BL 8), read 64
          PH_F_WAIT: begin start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_B_MRS; end
          PH_B_MRS: begin start_job(J_RNDW, 22'd64, 1'b0, {4'd0, sidx} + 8'd1, 2'd0); ph <= PH_B_W; end
          PH_B_W: begin bl <= 3'd3; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_B_M2; end
          PH_B_M2: begin start_job(J_RNDR, 22'd64, 1'b0, {4'd0, sidx} + 8'd1, 2'd0); ph <= PH_B_R; end
          PH_B_R: begin
`ifdef SD_DEBUG
            $display("swb s=%0d err_sw=%0d cl=%0d cap=%0d", sidx, err_sw, cl, cap_off);
`endif
            swb[sidx] <= p_now; err_sw <= 16'd0; capf <= capf_n; capl <= capl_n; caph <= caph_n; bl <= 3'd0;
            if (sidx == 4'd5) begin
              cl <= 2'd3; sidx <= 4'd0; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_F_MRS;
            end else begin
              sidx <= sidx + 4'd1; cl <= ((sidx + 4'd1) >= 4'd3) ? 2'd3 : 2'd2; cap_off <= (sidx + 4'd1) % 4'd3;
              start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_B_MRS;
            end
          end
          // ---- data: write, read, write inverted, read inverted (at CL3, the chosen capture and phase)
          PH_F_MRS: begin
            cap_sel <= caph ? ({1'b0, capf} + {1'b0, capl}) >> 1 : cap_c;      // the capture point: the middle of the passing ones at CL3 (sweep C's if none)
            cap_off <= caph ? ({1'b0, capf} + {1'b0, capl}) >> 1 : cap_c;
            start_job(J_SEQW, NW, 1'b0, 8'd0, 2'd0); ph <= PH_D1; end
          PH_D1: begin start_job(J_SEQR, NW, 1'b0, 8'd0, 2'd0); ph <= PH_D2; end
          PH_D2: begin start_job(J_SEQW, NW, 1'b1, 8'd0, 2'd0); ph <= PH_D3; end
          PH_D3: begin start_job(J_SEQR, NW, 1'b1, 8'd0, 2'd0); ph <= PH_D4; end
          PH_D4: begin sidx <= 4'd0; t_rcd <= 4'd1; t_rp <= 4'd1; err_sw <= 16'd0; start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_A_PRE; end
          // ---- sweep A: tRCD 1..3 x tRP 1..3 (sidx 0..8)
          PH_A_PRE: begin start_job(J_RNDW, 22'd64, 1'b0, {4'd0, sidx} + 8'd64, 2'd0); ph <= PH_A_W; end
          PH_A_W: begin start_job(J_RNDR, 22'd64, 1'b0, {4'd0, sidx} + 8'd64, 2'd0); ph <= PH_A_R; end
          PH_A_R: begin
`ifdef SD_DEBUG
            $display("swa s=%0d err_sw=%0d rcd=%0d rp=%0d", sidx, err_sw, t_rcd, t_rp);
`endif
            swa[sidx] <= p_now; err_sw <= 16'd0;
            if (sidx == 4'd8) begin sidx <= 4'd0; t_rcd <= NOM_RCD; t_rp <= NOM_RP; start_job(J_LAT, 22'd16, 1'b0, 8'd0, 2'd0); ph <= PH_L1; end
            else begin
              sidx <= sidx + 4'd1; t_rcd <= 4'd1 + ((sidx + 4'd1) % 4'd3); t_rp <= 4'd1 + ((sidx + 4'd1) / 4'd3);
              start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_A_PRE;
            end
          end
          // ---- the tester's own latencies
          PH_L1: begin start_job(J_LAT, 22'd16, 1'b0, 8'd0, 2'd1); ph <= PH_L2; end
          PH_L2: begin start_job(J_LAT, 22'd16, 1'b0, 8'd0, 2'd2); ph <= PH_L3; end
          PH_L3: begin bl <= 3'd3; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_BM; end
          PH_BM: begin start_job(J_BURST, 22'd12, 1'b0, 8'd0, 2'd0); ph <= PH_BU; end
          PH_BU: begin
            pass <= (err_data == 16'd0) && swa[8] && (win_len != 5'd0) && (err_burst == 16'd0);
            done <= 1'b1; ph <= PH_END; ts <= T_HALT;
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
