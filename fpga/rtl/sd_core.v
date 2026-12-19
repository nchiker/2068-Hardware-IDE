// Ours (F1b), MIT.
`include "sd_res.vh"
// The SDRAM tester's sequencer. It drives sd_engine through a fixed list of jobs (the phase number on the screen counts them) and keeps the results.
//  C  sweep C (decision F-14): the chip's clock phase, 16 steps of 22.5 degrees (the rPLL's run-time phase) at each of the three capture points 0, 1, 2 (48 cells, three rows
//     of 16), at CL3. Each cell: change the phase the careful way (decision F-17, below), then write 64 words and read 64 words as bursts of 8 of which only word 0 is
//     compared, so a capture a clock late sees the next word and fails. A run of passing steps may wrap (step 15 and step 0 are neighbours). The capture point used from
//     here on is the one whose longest run is longest (a tie goes to the lower point); the phase is the middle of that run, (first + (length - 1) / 2) mod 16; all 16
//     passing keeps step 7 (the middle of 0 to 15). Among runs of equal length in one row, the one with the lowest first step wins; a run that wraps counts as starting at its first step before 15, so it loses ties. A row with more than one
//     run is marked HOLES (shown, not part of the verdict). No run at any point: the default phase (180 degrees) and capture point 0, verdict FAIL.
//     The careful phase change (F-17): the engine is idle with only NOP on the bus for 64 clocks, the phase changes, 64 more clocks of NOP, then a wait of SETTLE clocks
//     with the normal idle refresh running (1.1 ms on the board: the rPLL's lock time, DS226 Table 3-20), the lock is checked (a step on which LOCK was seen low counts one
//     in lock_lost), and the chip is started again (op 5: precharge all, two refreshes, mode register) before the cell.
//  B  sweep B: CAS latency 2 and 3 x capture point 0, 1, 2 clocks (six cells, the same kind of cell) at the phase just chosen. Its CL3 cell at the capture point
//     chosen by sweep C must pass; if not the verdict is FAIL and the screen says the two sweeps disagree (F-14).
//  1  data: write a pattern over the whole region (RB = log2 of the rows tested per bank: 11 is the whole chip), read it back, then write the inverted
//     pattern and read it back; count errors, keep the first bad address and the bits that differed.
//  A  sweep A: tRCD 1..3 x tRP 1..3 clocks (at the chosen CL, capture and phase): 64 writes and 64 reads in rows 2 and 3 (nothing later reads those rows),
//     pass or fail each.
//  H  sweep H (decision F-35): the hold test, the cell that can bite. Last of all (nothing reads the chip after it, so stopping the refresh spoils no check). Nine cells, tRCD 1..3 x tRP 1..3 as in sweep A.
//     Each cell: quiet on and a chip restart (two refreshes), so the quiet time starts right after a refresh; write one word in each of rows 512 to 512 + 2^HR - 1 of all four banks
//     at the nominal timing (a pair of rows, even and odd, uses one column; the even row gets P, the odd row exactly NOT P); precharge all (an open row must not sit open through the hold);
//     HOLD clocks of NOP only (60 ms on the board: the rows are then 60 to 61 ms old, inside the 64 ms the chip promises); read, in each bank the odd row (the control, nominal timing)
//     and then the even row at the cell's tRCD and tRP: a precharge that closes a row holding the opposite data, an ACTIVE of an old row, one access to it. An even-row mismatch fails the cell;
//     an odd-row mismatch counts in hold_err (CONTROL ERR: data lost at nominal timing, which is retention or a tester fault, not a timing result). After the last cell quiet goes off.
//  L  latency: clocks the tester's own engine takes to read one word (row open, bank closed, another row open), the minimum seen; the same for a burst of 8.
//     These are the tester's own clocks at its own fixed settings, not figures of the chip, and are not part of the verdict.
// A pass needs: some phase passing, no data errors, the nominal cell of sweep A passing, no burst errors, the two sweeps agreeing (disagree low), the nominal cell of sweep H passing and hold_err 0. What the chip needs
// (its smallest passing tRCD, tRP, CAS latency) is read from sweep H (tRCD, tRP) and sweep B (CL) by sd_lines. A refresh between two latency operations closes the rows: that sample is
// not the kind meant, is not used and is counted in kind_err, which is not part of the verdict.
`define SAT_INC(v) begin if (v != 16'hFFFF) v <= v + 16'd1; end
module sd_core #(parameter RB=1, INIT_WAIT=22500, REFI=640, SETTLE=1024, HR=9, HOLD=6750000)(
  input clk, input rst, input lock,
  output cs_n, output ras_n, output cas_n, output we_n, output [10:0] a, output [1:0] ba, output [3:0] dqm, output [31:0] dq_o, output [31:0] dq_oen, input [31:0] dq_i,
  output reg done, output reg pass, output reg [5:0] ph, output reg [15:0] err_data, output reg have_bad, output reg [20:0] bad_addr, output reg [31:0] bad_xor,
  output reg [8:0] swa, output reg [5:0] swb, output reg [47:0] swc, output reg [2:0] holes, output reg disagree, output reg [15:0] lock_lost, output reg [1:0] cap_c, output reg [1:0] cap_sel, output reg [3:0] psda, output reg [4:0] win_len,
  output reg [11:0] lat_hit, output reg [11:0] lat_empty, output reg [11:0] lat_miss, output reg [11:0] bl_hit, output reg [11:0] bl_empty, output reg [11:0] bl_miss,
  output reg [15:0] err_burst, output reg [15:0] kind_err, output reg [15:0] refs, output reg [11:0] lat_max, output reg [8:0] swh, output reg [15:0] hold_err, output [`SD_RES_W-1:0] res);
  localparam [21:0] NW = 22'd1024 << RB;                 // words in the region: 4 banks x 2^RB rows x 256
  localparam [10:0] ROWMASK = (32'd1 << RB) - 32'd1;
  localparam NOM_RCD = 4'd3, NOM_RP = 4'd3, NOM_CAP = 2'd0, PSDA_DEF = 4'd8;   // 8 steps of 22.5 degrees: the 180 degrees of the static setting
  localparam [3:0] J_SEQW=0, J_SEQR=1, J_RNDW=2, J_RNDR=3, J_LAT=4, J_BURST=5, J_PRE=6, J_MRS=7, J_RI=8, J_HW=9, J_HR=10;
  localparam [10:0] HRMASK = (11'd1 << HR) - 11'd1;           // rows per bank written by sweep H: 2^HR
  localparam [21:0] HN = 22'd4 << HR;                         // words written (and read) in a sweep H cell
  localparam [22:0] HOLDM1 = HOLD - 1;
  localparam [4:0] T_START=0, T_ISSUE=1, T_ACK=2, T_WAIT=3, T_NEXT=4, T_HALT=5, T_P2=6, T_P3=7, T_BCMP=8, T_ADV=9, T_DLY=10, T_DONE1=11, T_REQ=12, T_SCAN=13, T_SCEND=14,
                   T_PQ0=15, T_PQ1=16, T_PQ2=17, T_PQ3=18, T_PQ4=19, T_PQ5=20, T_HOLD=21;
  // engine
  reg req = 0; reg [2:0] op; reg [1:0] bank; reg [10:0] row; reg [7:0] col; reg [31:0] wdata; reg [1:0] cl = 2'd3; reg [2:0] bl = 3'd0;
  reg [3:0] t_rcd = NOM_RCD, t_rp = NOM_RP; reg [1:0] cap_off = NOM_CAP; reg quiet = 1'b0;
  wire [15:0] e_refs;
  wire ack, e_done, bvalid, ready, e_idle; wire [31:0] rdata; wire [1:0] kind; wire [11:0] lat;
  sd_engine #(INIT_WAIT, REFI) eng(.clk(clk), .rst(rst), .quiet(quiet), .req(req), .op(op), .bank(bank), .row(row), .col(col), .wdata(wdata), .cl(cl), .bl(bl),
    .t_rcd(t_rcd), .t_rp(t_rp), .cap_off(cap_off), .ack(ack), .done(e_done), .rdata(rdata), .bvalid(bvalid), .kind(kind), .lat(lat), .ready(ready), .refs(e_refs),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_i), .idle(e_idle));

  reg [4:0] ts = T_START; reg [3:0] jt; reg [21:0] jn, k; reg jinv; reg [7:0] salt; reg [1:0] lsel; reg [3:0] sidx;
  reg [31:0] exp_r; reg [20:0] w_r; reg [3:0] bi_t; reg [15:0] err_sw;
  // The address of the k-th operation of the current job (no data yet: the pattern is worked out in steps, so that the path from k to the
  // engine is short enough for 112.5 MHz).
  reg [1:0] n_bank; reg [10:0] n_row; reg [7:0] n_col; reg [2:0] n_op; reg [31:0] n_xm; reg n_wr; reg [1:0] n_kind; reg n_raw; reg [20:0] n_w; reg n_ctl;
  wire [10:0] h_ri = k[12:2] & HRMASK;                       // sweep H: the pair of rows' number in this bank (k = bank + 4 x ri)
  wire [10:0] h_re = (jt == J_HR) ? (h_ri ^ 11'd1) : h_ri;   // the row number (from 512): the reads take the odd row of a pair first, then the even one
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
      J_HW, J_HR: begin
        n_bank = k[1:0]; n_row = 11'd512 + h_re; n_col = h_re[8:1]; n_op = (jt == J_HW) ? 3'd1 : 3'd0; n_xm = {32{h_re[0]}} ^ {4{salt}};
      end
      J_PRE: n_op = 3'd4;
      J_MRS: n_op = 3'd3;
      J_RI: n_op = 3'd5;
      default: ;
    endcase
    n_w = {n_bank, n_row, n_col}; n_ctl = 1'b0;
    if (jt == J_HW || jt == J_HR) begin n_w = {k[1:0], 11'd512 + {h_re[10:1], 1'b0}, h_re[8:1]}; n_ctl = h_re[0]; end     // the pair's pattern word number: the even row's
  end
  // pipeline of one operation: P1 address, P2 word number plus constant, P3 xorshift, then the request
  reg [1:0] p_bank; reg [10:0] p_row; reg [7:0] p_col; reg [2:0] p_op; reg [31:0] p_xm; reg [1:0] p_kind; reg [20:0] p_w; reg [31:0] p_x1, p_pat; reg p_ctl;
  reg [1:0] n_kindr;
  function [31:0] xs(input [31:0] x0);     // xorshift32: every bit toggles from word to word
    reg [31:0] x; begin x = x0 ^ (x0 << 13); x = x ^ (x >> 7); x = x ^ (x << 17); xs = x; end
  endfunction
  // T_DLY counts dly + 1 clocks, then goes to after. dly is 17 bits: a SETTLE above 131,072 would be cut silently (Q16); SETTLE must also be at least 2 (dly_z, the registered "dly is 0",
  // is worked out from dly == 1 a clock earlier, which keeps the 17-bit compare out of the state's clock enable: the one path with 0.105 ns of slack in the build before this fix).
  reg [16:0] dly; reg dly_z; reg [4:0] after = T_NEXT;
  always @(posedge clk) dly_z <= (dly == 17'd1);
  // sweep H's hold: a 23-bit counter with the same registered end flag (HOLD must be at least 3)
  reg [22:0] hcnt; reg hcnt_z; reg h_wait; reg [3:0] h_rcd, h_rp;
  always @(posedge clk) hcnt_z <= (hcnt == 23'd1);
  // job numbers (the phase on the screen); a job's number is set when it starts and T_NEXT then picks what follows
  localparam [5:0] PH_B_MRS=1, PH_B_W=2, PH_B_M2=3, PH_B_R=4, PH_C_PRE=5, PH_C_MRS=7, PH_C_W=8, PH_C_M2=9, PH_C_R=10, PH_C_DEC=11, PH_C_SC=12, PH_F_MRS=14,
                   PH_D1=15, PH_D2=16, PH_D3=17, PH_D4=18, PH_A_PRE=19, PH_A_W=20, PH_A_R=21, PH_L1=22, PH_L2=23, PH_L3=24, PH_BM=25, PH_BU=26, PH_H_RI=28, PH_H_W=29, PH_H_HOLD=30, PH_H_R=31, PH_END=32;
  // sweep C's rows are read one at a time by a short scan (T_SCAN) over the row doubled (steps 0 to 15, then 0 to 15 again), so that a run that wraps is found whole
  reg [1:0] ccap; reg [3:0] best_start; reg [1:0] sc_tr; reg [4:0] sc_i, sc_rl, sc_bl; reg [3:0] sc_rs, sc_bs;
  wire [15:0] row_bits = (ccap == 2'd0) ? swc[15:0] : (ccap == 2'd1) ? swc[31:16] : swc[47:32];
  wire sc_b = row_bits[sc_i[3:0]], sc_prev = row_bits[sc_i[3:0] - 4'd1];
  reg [3:0] pc_psda; reg [5:0] pc_ph; reg lost_seen, lock_m, lock_s;
  always @(posedge clk) begin lock_m <= lock; lock_s <= lock_m; end
  reg mism_r;                                             // rdata != exp_r, registered: rdata is stable by the clock after the engine's done, which T_DONE1 waits for
  always @(posedge clk) mism_r <= (rdata != exp_r);
  reg bb_m; reg [3:0] bc_d4;
  reg p_now;                                              // err_sw == 0, registered: err_sw changes only while a job runs, several clocks before T_NEXT
  always @(posedge clk) p_now <= (err_sw == 16'd0);
  // burst check: the eight words are kept, then compared one a clock against the pattern (worked out the same way, two stages ahead; the compare itself is registered)
  reg [31:0] bbuf [0:7]; reg [3:0] bc_i; reg [20:0] bc_w; reg [31:0] bc_x1, bc_exp; reg [3:0] bc_d1, bc_d2, bc_d3;
  task start_job(input [3:0] t, input [21:0] n, input inv, input [7:0] s, input [1:0] ls);
    begin jt <= t; jn <= n; k <= 22'd0; jinv <= inv; salt <= s; lsel <= ls; ts <= T_ISSUE; end
  endtask
  reg job_last; reg [21:0] jn1;
  always @(posedge clk) begin jn1 <= jn - 22'd1; job_last <= (k == jn1); end     // k only changes in T_ADV, several clocks before it is used
  always @(posedge clk) if (!done) refs <= e_refs;       // the refresh count stops when the test is done, so the screen's copy holds still
  always @(posedge clk) begin
    if (rst) begin
      ts <= T_START; ph <= 6'd0; done <= 1'b0; pass <= 1'b0; req <= 1'b0; err_data <= 16'd0; have_bad <= 1'b0; bad_addr <= 21'd0; bad_xor <= 32'd0; swa <= 9'd0; swb <= 6'd0; swc <= 48'd0; holes <= 3'd0; disagree <= 1'b0; lock_lost <= 16'd0; quiet <= 1'b0; lost_seen <= 1'b0; ccap <= 2'd0; after <= T_NEXT;
      sc_i <= 5'd0; sc_rl <= 5'd0; sc_rs <= 4'd0; sc_bl <= 5'd0; sc_bs <= 4'd0; sc_tr <= 2'd0; pc_psda <= 4'd0; pc_ph <= 6'd0; swh <= 9'd0; hold_err <= 16'd0; h_wait <= 1'b0; h_rcd <= 4'd1; h_rp <= 4'd1; hcnt <= 23'd0;
      lat_hit <= 12'hFFF; lat_empty <= 12'hFFF; lat_miss <= 12'hFFF; bl_hit <= 12'hFFF; bl_empty <= 12'hFFF; bl_miss <= 12'hFFF; err_burst <= 16'd0; kind_err <= 16'd0;
      lat_max <= 12'd0; err_sw <= 16'd0; sidx <= 4'd0; cl <= 2'd3; bl <= 3'd0; t_rcd <= NOM_RCD; t_rp <= NOM_RP; cap_off <= NOM_CAP;
      cap_sel <= NOM_CAP; cap_c <= NOM_CAP; psda <= PSDA_DEF; win_len <= 5'd0; best_start <= 4'd0; dly <= 17'd0;
    end else begin
      if (!lock_s) lost_seen <= 1'b1;                    // cleared (after this line, so it wins) when a phase change starts
      case (ts)
        T_START: if (ready) begin            // sweep C starts at CL3, capture 0, phase 0, the safe tRCD and tRP
          cl <= 2'd3; cap_off <= 2'd0; cap_c <= 2'd0; ccap <= 2'd0; bl <= 3'd0; sidx <= 4'd0; err_sw <= 16'd0; start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_PRE;
        end
        T_ISSUE: begin                                   // P1
          p_bank <= n_bank; p_row <= n_row; p_col <= n_col; p_op <= n_op; p_xm <= n_xm; p_kind <= n_kind; p_w <= n_w; p_ctl <= n_ctl; ts <= T_P2;
        end
        T_P2: begin p_x1 <= {11'b0, p_w} + 32'h1F2E3D4C; ts <= T_P3; end
        T_P3: begin p_pat <= xs(p_x1); ts <= T_REQ; end
        T_REQ: begin
          op <= p_op; bank <= p_bank; row <= p_row; col <= p_col; wdata <= p_pat ^ p_xm; exp_r <= p_pat ^ p_xm; w_r <= p_w; n_kindr <= p_kind; bi_t <= 4'd0; req <= 1'b1; ts <= T_ACK;
          if (jt == J_HW) begin t_rcd <= NOM_RCD; t_rp <= NOM_RP; end                                   // sweep H: writes and control reads at the nominal timing,
          else if (jt == J_HR) begin t_rcd <= p_ctl ? NOM_RCD : h_rcd; t_rp <= p_ctl ? NOM_RP : h_rp; end   // the test reads at the cell's
        end
        T_ACK: if (ack) begin req <= 1'b0; ts <= T_WAIT; end
        T_WAIT: begin
          if (bvalid) begin bbuf[bi_t[2:0]] <= rdata; bi_t <= bi_t + 4'd1; end
          if (e_done) ts <= T_DONE1;                           // the read data and mism_r settle one clock after done
        end
        T_DONE1: begin
          begin
            if (lat > lat_max && ph > 6'd1 && jt != J_MRS && jt != J_RI) lat_max <= lat;
            if (op == 3'd0 && mism_r) begin
              case (jt)
                J_SEQR: begin `SAT_INC(err_data) if (!have_bad) begin have_bad <= 1'b1; bad_addr <= w_r; bad_xor <= rdata ^ exp_r; end end
                J_RNDR: `SAT_INC(err_sw)
                J_HR: if (p_ctl) `SAT_INC(hold_err) else `SAT_INC(err_sw)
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
        T_DLY: if (dly_z) ts <= after; else dly <= dly - 17'd1;
        T_HOLD: if (hcnt_z) ts <= T_NEXT; else hcnt <= hcnt - 23'd1;
        // scan of sweep C's row ccap (see the header comment); a row that passes at all 16 steps is one run of 16 from step 0
        T_SCAN: begin
          if (sc_i == 5'd0 && row_bits == 16'hFFFF) begin sc_bl <= 5'd16; sc_bs <= 4'd0; ts <= T_SCEND; end
          else begin
            if (sc_b) begin
              if (sc_rl != 5'd0) begin sc_rl <= sc_rl + 5'd1; if (sc_rl + 5'd1 > sc_bl) begin sc_bl <= sc_rl + 5'd1; sc_bs <= sc_rs; end end
              else if (!sc_i[4]) begin sc_rl <= 5'd1; sc_rs <= sc_i[3:0]; if (sc_bl == 5'd0) begin sc_bl <= 5'd1; sc_bs <= sc_i[3:0]; end end
            end else sc_rl <= 5'd0;
            if (!sc_i[4] && sc_b && !sc_prev && sc_tr != 2'd3) sc_tr <= sc_tr + 2'd1;      // the places a run begins, going round the row
            if (sc_i == 5'd31) ts <= T_SCEND; else sc_i <= sc_i + 5'd1;
          end
        end
        T_SCEND: begin
          holes[ccap] <= (sc_tr > 2'd1);
          if (sc_bl > win_len) begin win_len <= sc_bl; best_start <= sc_bs; cap_c <= ccap; end     // strictly longer: a tie keeps the lower capture point
          ts <= T_NEXT;
        end
        // the careful phase change (decision F-17): idle with only NOP for 64 clocks, the new phase, 64 clocks of NOP, SETTLE clocks with the normal refresh, the lock check,
        // then the chip is started again (op 5) as the job that ends in phase pc_ph. The caller sets pc_psda and pc_ph and goes to T_PQ0.
        T_PQ0: begin quiet <= 1'b1; ts <= T_PQ1; end
        T_PQ1: ts <= T_PQ2;                                   // quiet has reached the engine: no refresh starts from now on
        T_PQ2: if (e_idle) begin dly <= 17'd63; after <= T_PQ3; ts <= T_DLY; end
        T_PQ3: begin psda <= pc_psda; lost_seen <= 1'b0; dly <= 17'd63; after <= T_PQ4; ts <= T_DLY; end
        T_PQ4: begin quiet <= 1'b0; dly <= SETTLE - 1; after <= T_PQ5; ts <= T_DLY; end
        T_PQ5: begin
          if ((lost_seen || !lock_s) && lock_lost != 16'hFFFF) lock_lost <= lock_lost + 16'd1;
          after <= T_NEXT; start_job(J_RI, 22'd1, 1'b0, 8'd0, 2'd0); ph <= pc_ph;
        end
        T_NEXT: begin
        // a job has finished: the next one, by phase
        case (ph)
          // ---- sweep C: the clock phase, 16 steps (sidx 0..15) at each capture point ccap (cells 0..47): precharge, the careful phase change (which ends with the chip started
          // again, the mode register set for CL3 and BL 1), write 64, MRS (BL 8), read 64. After each row of 16 a scan finds its longest run.
          PH_C_PRE: begin pc_psda <= sidx; pc_ph <= PH_C_MRS; ts <= T_PQ0; end
          PH_C_MRS: begin start_job(J_RNDW, 22'd64, 1'b0, {2'd0, ccap, sidx} + 8'd16, 2'd0); ph <= PH_C_W; end
          PH_C_W: begin bl <= 3'd3; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_M2; end
          PH_C_M2: begin start_job(J_RNDR, 22'd64, 1'b0, {2'd0, ccap, sidx} + 8'd16, 2'd0); ph <= PH_C_R; end
          PH_C_R: begin
`ifdef SD_DEBUG
            $display("swc c=%0d s=%0d err_sw=%0d psda=%0d", ccap, sidx, err_sw, psda);
`endif
            swc[{ccap, sidx}] <= p_now; err_sw <= 16'd0; bl <= 3'd0;
            start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0);
            if (sidx == 4'd15) ph <= PH_C_SC; else begin sidx <= sidx + 4'd1; ph <= PH_C_PRE; end
          end
          PH_C_SC: begin sc_i <= 5'd0; sc_rl <= 5'd0; sc_rs <= 4'd0; sc_bl <= 5'd0; sc_bs <= 4'd0; sc_tr <= 2'd0; ph <= PH_C_DEC; ts <= T_SCAN; end
          PH_C_DEC: begin                                     // the row's run is in win_len, best_start and cap_c by now
            if (ccap != 2'd2) begin                           // the next capture point, the same 16 steps
              ccap <= ccap + 2'd1; cap_off <= ccap + 2'd1; sidx <= 4'd0; start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_C_PRE;
            end else begin                                    // the phase in the middle of the longest run (the default if none), then sweep B there at CL2
              pc_psda <= (win_len != 5'd0) ? best_start + ((win_len[3:0] - 4'd1) >> 1) : PSDA_DEF;     // win_len 16 reads as 0 in four bits: 0 - 1 = 15, so 7: as it should
              pc_ph <= PH_B_MRS; cl <= 2'd2; cap_off <= 2'd0; sidx <= 4'd0; ts <= T_PQ0;
            end
          end
          // ---- sweep B at the phase chosen: CL 2 and 3 x capture 0, 1, 2 (sidx 0..5), each cell: MRS (BL 1), write 64, MRS (BL 8), read 64
          PH_B_MRS: begin start_job(J_RNDW, 22'd64, 1'b0, {4'd0, sidx} + 8'd1, 2'd0); ph <= PH_B_W; end
          PH_B_W: begin bl <= 3'd3; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_B_M2; end
          PH_B_M2: begin start_job(J_RNDR, 22'd64, 1'b0, {4'd0, sidx} + 8'd1, 2'd0); ph <= PH_B_R; end
          PH_B_R: begin
`ifdef SD_DEBUG
            $display("swb s=%0d err_sw=%0d cl=%0d cap=%0d", sidx, err_sw, cl, cap_off);
`endif
            swb[sidx] <= p_now; err_sw <= 16'd0; bl <= 3'd0;
            if (sidx == 4'd5) begin
              cl <= 2'd3; sidx <= 4'd0; start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_F_MRS;
            end else begin
              sidx <= sidx + 4'd1; cl <= ((sidx + 4'd1) >= 4'd3) ? 2'd3 : 2'd2; cap_off <= (sidx + 4'd1) % 4'd3;
              start_job(J_MRS, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_B_MRS;
            end
          end
          // ---- data: write, read, write inverted, read inverted (at CL3, the chosen capture and phase)
          PH_F_MRS: begin
            cap_sel <= cap_c; cap_off <= cap_c;                                // the capture point sweep C chose; sweep B's CL3 cell there must pass too (decision F-14)
            disagree <= (win_len != 5'd0) && !swb[{1'b0, cap_c} + 3'd3];     // no window at all is a fail of its own, not a disagreement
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
          // ---- sweep H (decision F-35), nine cells (sidx 0..8): restart (quiet), write, precharge all, hold, read
          PH_BU: begin
            bl <= 3'd0; quiet <= 1'b1; sidx <= 4'd0; h_rcd <= 4'd1; h_rp <= 4'd1; err_sw <= 16'd0;
            start_job(J_RI, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_H_RI;
          end
          PH_H_RI: begin start_job(J_HW, HN, 1'b0, 8'd128 + {4'd0, sidx}, 2'd0); ph <= PH_H_W; end
          PH_H_W: begin h_wait <= 1'b0; start_job(J_PRE, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_H_HOLD; end
          PH_H_HOLD: begin
            if (!h_wait) begin h_wait <= 1'b1; hcnt <= HOLDM1; ts <= T_HOLD; end                       // the precharge is done: now the hold
            else begin h_wait <= 1'b0; start_job(J_HR, HN, 1'b0, 8'd128 + {4'd0, sidx}, 2'd0); ph <= PH_H_R; end
          end
          PH_H_R: begin
`ifdef SD_DEBUG
            $display("swh s=%0d err_sw=%0d hold_err=%0d rcd=%0d rp=%0d", sidx, err_sw, hold_err, h_rcd, h_rp);
`endif
            swh[sidx] <= p_now; err_sw <= 16'd0;
            if (sidx == 4'd8) begin
              quiet <= 1'b0;
              pass <= (err_data == 16'd0) && swa[8] && (win_len != 5'd0) && (err_burst == 16'd0) && !disagree && p_now && (hold_err == 16'd0);     // p_now: sweep H's nominal cell (sidx 8)
              done <= 1'b1; ph <= PH_END; ts <= T_HALT;
            end else begin
              sidx <= sidx + 4'd1; h_rcd <= 4'd1 + ((sidx + 4'd1) % 4'd3); h_rp <= 4'd1 + ((sidx + 4'd1) / 4'd3);
              start_job(J_RI, 22'd1, 1'b0, 8'd0, 2'd0); ph <= PH_H_RI;
            end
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
