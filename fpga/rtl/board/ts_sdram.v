// Ours (F5 part 1), MIT.
// The machine's SDRAM controller (F5_BRIEF.md F-46), grown from sd_engine.v (F1b): its pin side is the engine's, unchanged (F-15): read data caught every clock by dq_r, a register with no
// enable; one active-low output-enable register per data bit with no reset and no initial value; address, bank, command and data from registers loaded every clock; the chip's clock is the
// board top's ODDR; plus DQM from four registers of the same kind (they must also land in I/O cells: part 8 checks).
// Every access is closed-page and one job at a time: ACTIVE, then READ or WRITE with auto-precharge (A10 = 1), or one AUTO REFRESH; a fixed job length of 12 clocks from the clock that takes the
// job (go) to the next clock that may take one. Timing counts are the tester's nominal ones, which ran on the board (CL 3, tRCD 3, tRP 3, tRAS 6, tWR 3, tRFC 9, tMRD 3, capture point 0, burst length 1):
//   go at clock 0 (jc = 0 -> 1); ACTIVE or REFRESH at the pins after clock 1; READ or WRITE+AP after clock 4; read data in dq_r at clock 8 and in rdata (with rvalid) at clock 9; idle (go again) at clock 12.
//   tRCD 3 (ACTIVE to READ), tRAS: the chip's auto-precharge waits for it (ACTIVE to the end of the job 11 >= 6 + tRP 3), tRC 12 >= 9, tWR: a write's data is accepted at clock 4 and the job runs 7 clocks more.
// Power-up as the engine: 22,500 clocks of NOP after rst, precharge all, two auto-refreshes, load mode register (CL 3, BL 1, sequential, programmed burst), then ready.
// kind: 0 read, 1 write (wbyte in the byte lane `lane`, DQM masks the other three), 2 auto refresh, 3 word write (F9: wword, the lanes of wmask written, DQM = ~wmask; the same 12-clock job). bank/row/col as the chip's (4 banks, 11 row bits, 8 column bits).
// Refresh: ref_due is high 640 clocks after the last refresh command (REFI); ref_cnt counts refresh jobs; gap_max is the longest gap in clocks between two refresh commands since gap_clr was last high.
// Burst (step EB, fpga/ENGINE_MEMORY_BRIEF.md 3.2): burst, taken with kind and bank at the go, makes a kind 0 or 3 job move the aligned group of 4 words of col in the same 12 clocks: READ or WRITE at the pins after
// clocks 4, 5, 6 and 7 (column {col[7:2], 0..3}), auto-precharge on the last only. A write takes word bword (and its byte enables) from sd_wq, sd_wm in the clock bword names it (after clocks 2, 3, 4, 5); a read
// gives no rvalid: rb_v is high with each of the 4 words in rdata, rb_k its number (after clocks 9 to 12, the last one the clock of the next job's go).
// FPGA: about 140 lines, a job counter, a power-up sequencer, the pin registers. Guess 150 to 250 cells.
module ts_sdram #(parameter INIT_WAIT=22500, REFI=640)(
  input clk, input rst,
  input go, input [1:0] kind, input [1:0] bank, input [10:0] row, input [7:0] col, input [1:0] lane, input [7:0] wbyte, input [31:0] wword, input [3:0] wmask,
  input burst, input [31:0] sd_wq, input [3:0] sd_wm, output [7:0] bword, output reg rb_v, output reg [1:0] rb_k,
  output idle, output reg ready, output reg rvalid, output reg [31:0] rdata,
  output ref_due, output ref_due_nx, output reg ref_over, output reg at6, output reg [31:0] ref_cnt, output reg [15:0] gap_max, input gap_clr,
  output reg cs_n, output reg ras_n, output reg cas_n, output reg we_n, output reg [10:0] a, output reg [1:0] ba, output reg [3:0] dqm,
  (* keep *) output reg [31:0] dq_o /* synthesis syn_preserve=1 */, (* keep *) output reg [31:0] dq_oen /* synthesis syn_preserve=1 */, input [31:0] dq_i);
  localparam [3:0] NOM_RP = 4'd3, NOM_RFC = 4'd9, NOM_MRD = 4'd3, JOB = 4'd12;
  localparam [10:0] MODE = 11'h030;                    // CL 3 (A6:A4 = 011), sequential (A3 = 0), burst length 1 (A2:A0 = 000), programmed write burst (A9 = 0)
  initial begin cs_n = 1'b1; ras_n = 1'b1; cas_n = 1'b1; we_n = 1'b1; end          // no command before the first clock (a zero here would read as a mode-register load)
  reg [31:0] dq_r;                                   // the pin's input register: no enable, no reset
  always @(posedge clk) dq_r <= dq_i;
  // the job
  reg [3:0] jc = 4'd0; reg [1:0] k_l, b_l, lane_l; reg [10:0] row_l; reg [7:0] col_l, wb_l; reg [31:0] ww_l; reg [3:0] wm_l; reg bl_l = 1'b0;
  // R1 (F-180): what the job counter and the start-up state decode to, held in registers loaded with them, so no decode stands in front of the pins or the go. On every clock:
  // idle_r = ready && jc == 0, at1 = ready && jc == 1, at_m = !ready && ps == P_MRS; rw_r (a READ or WRITE is put out) = ready && jc == 4, and in a burst jc 4 to 7; a10_lo = a burst and jc 4 to 6.
  reg idle_r /* synthesis syn_preserve=1 */ = 1'b0; reg at1 /* synthesis syn_preserve=1 */ = 1'b0; reg rw_r /* synthesis syn_preserve=1 */ = 1'b0; reg a10_lo /* synthesis syn_preserve=1 */ = 1'b0; reg at_m /* synthesis syn_preserve=1 */ = 1'b0;
  assign idle = idle_r;
  reg [1:0] bw0 /* synthesis syn_preserve=1 */; reg [1:0] bw1 /* synthesis syn_preserve=1 */; reg [1:0] bw2 /* synthesis syn_preserve=1 */; reg [1:0] bw3 /* synthesis syn_preserve=1 */;
  // power-up
  localparam [2:0] P_WAIT = 3'd0, P_REF1 = 3'd1, P_REF2 = 3'd2, P_MRS = 3'd3, P_DONE = 3'd4;
  reg [2:0] ps = P_WAIT; reg [15:0] pw = INIT_WAIT; reg [3:0] wc = 4'd0;
  // refresh bookkeeping
  reg [11:0] rcnt = 12'd0; reg due = 1'b0; assign ref_due = due;
  // W1 (MEMORY_WAIT_DESIGN.md 3.3): ref_due_nx is what ref_due holds after this edge (short of a refresh running), ref_over says the refresh is overdue by OVER clocks; at6 = ready && jc == 6
  localparam [11:0] OVER = 12'd512;
  assign ref_due_nx = ready && (due || (rcnt >= REFI - 1));       // ready: not the start-up's count, which is cleared on the edge that sets ready
  initial begin ref_over = 1'b0; at6 = 1'b0; bw0 = 2'd0; bw1 = 2'd0; bw2 = 2'd0; bw3 = 2'd0; rb_v = 1'b0; rb_k = 2'd0; end
  wire wr_now = !rst && rw_r && k_l[0];               // kinds 1 and 3
  // W2: the write data is chosen into wd_r first (from clock 1 of the job on: the job's registers stand), so dq_o, in the I/O cell, loads straight from a register. k_l -> a LUT -> dq_o was the release build's
  // worst path (0.241 ns). The pins see the same data at the clock of a write.
  // The byte enables of a write go the same way (wm_r), so dqm loads from a register too. In a burst both follow bword from sd_wq, sd_wm.
  reg [31:0] wd_r; reg [3:0] wm_r;
  always @(posedge clk) wd_r <= bl_l ? sd_wq : (k_l == 2'd3) ? ww_l : {4{wb_l}};
  always @(posedge clk) wm_r <= bl_l ? sd_wm : (k_l == 2'd3) ? wm_l : (4'b0001 << lane_l);
`ifdef BURST_COL
  wire [1:0] col2 = col_l[1:0];                                  // planted fault (bench only): the column stands still in a burst
`else
  wire [1:0] col2 = bl_l ? jc[1:0] : col_l[1:0];                 // jc 4 to 7: words 0 to 3
`endif
  // Address, bank and write data go to the pins from registers loaded on every clock, with no clock enable (F-15, engine). Their value matters only on the clock of a command or of a write.
  reg [10:0] a_c; reg [1:0] ba_c;
  always @* begin
    ba_c = at_m ? 2'b00 : b_l;
    a_c[10] = !at_m && !a10_lo && (!at1 || row_l[10]); // A10 = 1: precharge all / auto-precharge by default; 0 for words 0 to 2 of a burst
    a_c[9:8] = row_l[9:8] & {2{at1}};
    a_c[7:0] = (row_l[7:0] & {8{at1}}) | ({col_l[7:2], col2} & {8{rw_r}}) | (MODE[7:0] & {8{at_m}});      // at most one of the three is high
  end
  always @(posedge clk) begin a <= a_c; ba <= ba_c; dq_o <= wd_r; dq_oen <= {32{~wr_now}}; dqm <= wr_now ? ~wm_r : 4'b0000; end
  // timing (F-231): the same count, a copy for each byte lane of the write buffer (bword[1:0] lane 0, [3:2] lane 1, ...): one copy read by all four was the release build's worst path (0.016 ns, to wd_r)
  wire [1:0] bw_nx = (jc == 4'd2) ? 2'd0 : bw0 + 2'd1;                    // 0 after clock 2, so wd_r holds word 0 after clock 3
  always @(posedge clk) begin bw0 <= bw_nx; bw1 <= (jc == 4'd2) ? 2'd0 : bw1 + 2'd1; bw2 <= (jc == 4'd2) ? 2'd0 : bw2 + 2'd1; bw3 <= (jc == 4'd2) ? 2'd0 : bw3 + 2'd1; end
  assign bword = {bw3, bw2, bw1, bw0};
  always @(posedge clk) begin
    cs_n <= 1'b0; ras_n <= 1'b1; cas_n <= 1'b1; we_n <= 1'b1; rvalid <= 1'b0; at1 <= 1'b0; rw_r <= 1'b0; a10_lo <= 1'b0; at6 <= 1'b0;
    if (rcnt != 12'hFFF) rcnt <= rcnt + 12'd1;
    if (rcnt >= REFI - 1) due <= 1'b1;
    if (ready && rcnt >= REFI - 1 + OVER) ref_over <= 1'b1;
    if (rst) begin
      ps <= P_WAIT; pw <= INIT_WAIT; wc <= 4'd0; ready <= 1'b0; jc <= 4'd0; idle_r <= 1'b0; at_m <= 1'b0; rcnt <= 12'd0; due <= 1'b0; ref_over <= 1'b0; ref_cnt <= 32'd0; gap_max <= 16'd0; rb_v <= 1'b0;
    end else begin
      if (!ready) begin
        case (ps)
          P_WAIT: if (pw == 16'd0) begin ras_n <= 1'b0; we_n <= 1'b0; wc <= NOM_RP - 4'd1; ps <= P_REF1; end else pw <= pw - 16'd1;        // precharge all (A10 = 1)
          P_REF1: if (wc != 4'd0) wc <= wc - 4'd1; else begin ras_n <= 1'b0; cas_n <= 1'b0; wc <= NOM_RFC - 4'd1; ps <= P_REF2; end
          P_REF2: if (wc != 4'd0) wc <= wc - 4'd1; else begin ras_n <= 1'b0; cas_n <= 1'b0; wc <= NOM_RFC - 4'd1; ps <= P_MRS; at_m <= 1'b1; end
          P_MRS:  if (wc != 4'd0) wc <= wc - 4'd1; else begin ras_n <= 1'b0; cas_n <= 1'b0; we_n <= 1'b0; wc <= NOM_MRD - 4'd1; ps <= P_DONE; at_m <= 1'b0; end
          default: if (wc != 4'd0) wc <= wc - 4'd1; else begin ready <= 1'b1; idle_r <= 1'b1; rcnt <= 12'd0; due <= 1'b0; ref_over <= 1'b0; end
        endcase
      end else begin
        if (jc == 4'd0) begin row_l <= row; col_l <= col; lane_l <= lane; wb_l <= wbyte; ww_l <= wword; wm_l <= wmask; end      // F-92: the job data follows the inputs on every idle clock (its own load: the CE fanout of the go was 72), the go at jc = 0 uses what the last idle clock took
        if (go && idle_r) begin k_l <= kind; b_l <= bank; bl_l <= burst; jc <= 4'd1; end
        else if (jc != 4'd0) jc <= (jc == JOB - 4'd1) ? 4'd0 : jc + 4'd1;
        idle_r <= (idle_r && !go) || jc == JOB - 4'd1; at1 <= idle_r && go; at6 <= jc == 4'd5;
        rw_r <= jc == 4'd3 || (bl_l && (jc == 4'd4 || jc == 4'd5 || jc == 4'd6));
`ifdef BURST_AP
        a10_lo <= bl_l && (jc == 4'd4 || jc == 4'd5);                   // planted fault (bench only): auto-precharge on word 0
`else
        a10_lo <= bl_l && (jc == 4'd3 || jc == 4'd4 || jc == 4'd5);
`endif
        if (at1) begin
          ras_n <= 1'b0; cas_n <= (k_l == 2'd2) ? 1'b0 : 1'b1;                         // ACTIVE, or AUTO REFRESH
          if (k_l == 2'd2) begin
            rcnt <= 12'd0; due <= 1'b0; ref_over <= 1'b0; ref_cnt <= ref_cnt + 32'd1;
            if (!gap_clr && rcnt > gap_max[11:0]) gap_max <= {4'b0, rcnt};
          end
        end
        if (rw_r && k_l != 2'd2) begin cas_n <= 1'b0; we_n <= (k_l == 2'd1 || k_l == 2'd3) ? 1'b0 : 1'b1; end   // READ or WRITE (with auto-precharge, but not words 0 to 2 of a burst)
        // words 1 to 3 of a burst follow by rb_k, not by jc: the last one comes when jc is already 0, or a new job's go
        if (jc == 4'd9 && k_l == 2'd0) begin rdata <= dq_r; rvalid <= !bl_l; rb_v <= bl_l; rb_k <= 2'd0; end
        else if (rb_v && rb_k != 2'd3) begin rdata <= dq_r; rb_k <= rb_k + 2'd1; end
        else rb_v <= 1'b0;
      end
      if (gap_clr) gap_max <= 16'd0;
    end
  end
endmodule
