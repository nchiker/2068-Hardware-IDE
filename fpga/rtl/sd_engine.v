// Ours (F1b), MIT.
// SDR SDRAM command engine for the 32-bit, 4-bank, 11-row, 8-column in-package SDRAM of the Tang Nano 20K (8 MB; 11/8 address
// bits are what NextNano's wrapper has: U until the datasheet is read). One operation at a time, open-page policy, refresh when idle.
// Timings are in clocks of clk. The nominal ones are deliberately generous; t_rcd, t_rp, cap_off and cl are inputs so the tester can sweep them.
// op: 0 read one word, 1 write one word, 2 read a burst of 8 (the mode register must say BL 8), 3 load the mode register (cl, bl), 4 precharge all.
// Handshake: ack = req while in IDLE (the same expression on both sides); done pulses once when an operation has finished.
module sd_engine #(parameter INIT_WAIT=22500, REFI=640)(
  input clk, input rst,
  input req, input [2:0] op, input [1:0] bank, input [10:0] row, input [7:0] col, input [31:0] wdata,
  input [1:0] cl, input [2:0] bl, input [3:0] t_rcd, input [3:0] t_rp, input [1:0] cap_off,
  output ack, output reg done, output reg [31:0] rdata, output reg bvalid, output reg [1:0] kind, output reg [11:0] lat,
  output reg ready, output reg [15:0] refs,
  output reg cs_n, output reg ras_n, output reg cas_n, output reg we_n, output reg [10:0] a, output reg [1:0] ba, output [3:0] dqm,
  output reg [31:0] dq_o, output reg dq_oe, input [31:0] dq_i);
  localparam [3:0] T_RAS = 4'd6, T_WR = 4'd3, NOM_RP = 4'd3, NOM_RFC = 4'd9, NOM_MRD = 4'd3;
  localparam [4:0] S_PW=0, S_I1=1, S_I2=2, S_I3=3, S_IDLE=4, S_PA=5, S_REF=6, S_MRS=7, S_PREB=8, S_ACTB=9, S_ISSUE=10, S_RD=11, S_RDB=12, S_FIN=13, S_WAIT=14, S_PRE0=15;
  assign dqm = 4'b0000;
  initial begin cs_n = 1'b1; ras_n = 1'b1; cas_n = 1'b1; we_n = 1'b1; end          // no command before the first clock (a zero here would read as a mode-register load)
  reg [4:0] st = S_PW, nxt, after_pa;
  reg [15:0] pw = INIT_WAIT; reg [3:0] wc; reg [3:0] cnt; reg [3:0] bi;
  reg [10:0] rcnt = 0;
  reg [3:0] open_b = 0; reg [10:0] orow [0:3]; reg [7:0] act_age [0:3]; reg [7:0] wr_age [0:3];
  reg [2:0] op_l; reg [1:0] b_l; reg [10:0] row_l; reg [7:0] col_l; reg [31:0] wd_l; reg [1:0] cl_l, cl_cur = 2'd3; reg [2:0] bl_l; reg [11:0] lat_cnt;
  reg [1:0] kind_l;
  integer i;
  assign ack = req && (st == S_IDLE);
  wire ref_due = rcnt >= REFI;
  wire ages_ok_c = (!open_b[0] || (act_age[0] >= T_RAS-1 && wr_age[0] >= T_WR-1)) && (!open_b[1] || (act_age[1] >= T_RAS-1 && wr_age[1] >= T_WR-1)) &&
                 (!open_b[2] || (act_age[2] >= T_RAS-1 && wr_age[2] >= T_WR-1)) && (!open_b[3] || (act_age[3] >= T_RAS-1 && wr_age[3] >= T_WR-1));
  wire bank_ok_c = act_age[b_l] >= T_RAS-1 && wr_age[b_l] >= T_WR-1;
  // the age checks are registered (one clock late, which can only make them later, never early: ages only grow, and the clocks that reset them are
  // at least two before a precharge is decided). bank_ok follows b_l, which changes when S_IDLE accepts an operation, so a miss goes through S_PRE0 first.
  reg ages_ok, bank_ok;
  always @(posedge clk) begin ages_ok <= ages_ok_c; bank_ok <= bank_ok_c; end
  // the next state runs n clocks after this one's command (n = 1: the very next clock)
  task go(input [4:0] ns, input [3:0] n);
    begin if (n <= 4'd1) st <= ns; else begin wc <= n - 4'd2; nxt <= ns; st <= S_WAIT; end end
  endtask
  always @(posedge clk) begin
    cs_n <= 1'b0; ras_n <= 1'b1; cas_n <= 1'b1; we_n <= 1'b1; dq_oe <= 1'b0; done <= 1'b0; bvalid <= 1'b0;
    if (rcnt != 11'h7FF) rcnt <= rcnt + 11'd1;
    lat_cnt <= lat_cnt + 12'd1;
    for (i = 0; i < 4; i = i + 1) begin
      if (act_age[i] != 8'hFF) act_age[i] <= act_age[i] + 8'd1;
      if (wr_age[i] != 8'hFF) wr_age[i] <= wr_age[i] + 8'd1;
    end
    if (rst) begin
      st <= S_PW; pw <= INIT_WAIT; open_b <= 4'b0; ready <= 1'b0; refs <= 16'd0; rcnt <= 11'd0; cl_cur <= 2'd3;
      for (i = 0; i < 4; i = i + 1) begin act_age[i] <= 8'hFF; wr_age[i] <= 8'hFF; end
    end else case (st)
      S_PW: if (pw == 0) begin ras_n <= 1'b0; we_n <= 1'b0; a <= 11'h400; go(S_I1, NOM_RP); end else pw <= pw - 16'd1;
      S_I1: begin ras_n <= 1'b0; cas_n <= 1'b0; go(S_I2, NOM_RFC); end
      S_I2: begin ras_n <= 1'b0; cas_n <= 1'b0; go(S_I3, NOM_RFC); end
      S_I3: begin ras_n <= 1'b0; cas_n <= 1'b0; we_n <= 1'b0; ba <= 2'b00; a <= {4'b0, 2'b01, cl[0], 1'b0, bl}; cl_cur <= cl; go(S_IDLE, NOM_MRD); ready <= 1'b1; rcnt <= 11'd0; end
      S_IDLE: begin
        if (req) begin
          op_l <= op; b_l <= bank; row_l <= row; col_l <= col; wd_l <= wdata; cl_l <= cl; bl_l <= bl; lat_cnt <= 12'd0; kind_l <= 2'd3;
          if (op == 3'd3 || op == 3'd4) begin after_pa <= (op == 3'd3) ? S_MRS : S_FIN; st <= S_PA; end
          else if (open_b[bank] && orow[bank] == row) begin kind_l <= 2'd0; st <= S_ISSUE; end
          else if (open_b[bank]) begin kind_l <= 2'd2; st <= S_PRE0; end
          else begin kind_l <= 2'd1; st <= S_ACTB; end
        end else if (ref_due) begin after_pa <= S_REF; st <= S_PA; end
      end
      S_PA: if (ages_ok) begin ras_n <= 1'b0; we_n <= 1'b0; a <= 11'h400; open_b <= 4'b0; go(after_pa, NOM_RP); end
      S_REF: begin ras_n <= 1'b0; cas_n <= 1'b0; rcnt <= 11'd0; refs <= refs + 16'd1; go(S_IDLE, NOM_RFC); end
      S_MRS: begin ras_n <= 1'b0; cas_n <= 1'b0; we_n <= 1'b0; ba <= 2'b00; a <= {4'b0, 2'b01, cl_l[0], 1'b0, bl_l}; cl_cur <= cl_l; go(S_FIN, NOM_MRD); end
      S_PRE0: st <= S_PREB;          // one clock for bank_ok to be worked out from the new bank (b_l changed on the edge that left S_IDLE)
      S_PREB: if (bank_ok) begin ras_n <= 1'b0; we_n <= 1'b0; a <= 11'h000; ba <= b_l; open_b[b_l] <= 1'b0; go(S_ACTB, t_rp); end
      S_ACTB: begin ras_n <= 1'b0; a <= row_l; ba <= b_l; open_b[b_l] <= 1'b1; orow[b_l] <= row_l; act_age[b_l] <= 8'd0; go(S_ISSUE, t_rcd); end
      S_ISSUE: begin
        cas_n <= 1'b0; a <= {3'b000, col_l}; ba <= b_l;
        case (op_l)
          3'd0: begin cnt <= {2'b00, cl_cur} + {2'b00, cap_off}; st <= S_RD; end
          3'd1: begin we_n <= 1'b0; dq_o <= wd_l; dq_oe <= 1'b1; wr_age[b_l] <= 8'd0; st <= S_FIN; end
          default: begin cnt <= {2'b00, cl_cur} + {2'b00, cap_off}; bi <= 4'd0; st <= S_RDB; end
        endcase
      end
      S_RD: if (cnt == 0) begin rdata <= dq_i; st <= S_FIN; end else cnt <= cnt - 4'd1;
      S_RDB: if (cnt == 0) begin rdata <= dq_i; bvalid <= 1'b1; bi <= bi + 4'd1; if (bi == 4'd7) st <= S_FIN; end else cnt <= cnt - 4'd1;
      S_FIN: begin done <= 1'b1; lat <= lat_cnt; kind <= kind_l; st <= S_IDLE; end
      S_WAIT: if (wc == 0) st <= nxt; else wc <= wc - 4'd1;
      default: st <= S_PW;
    endcase
  end
endmodule
