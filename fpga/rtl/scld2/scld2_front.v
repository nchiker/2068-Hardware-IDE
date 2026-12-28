// Ours (engine core measurement, fpga/ENGINE_BRIEF.md F-71 and 4.1), MIT. The minimum SCLD 2 register front: $41 mode, $47 drawn, $4A register set, $50/$51 parameter index and data, $52 status and
// command, $53 window select, $54/$55 window record index and data, $56/$57 answer index and byte, $58/$59 the stock view's left and top, $5A its scale (bit 0 twice as wide, bit 1 twice as tall; a mode write sets 0, 1 or 3).
// A $58-$5A write waits while the engine runs, the records clear or a watch sweep runs or is due (the lab draws each view in full); a changed value gives view_wr (the watch redraws, the records clear). JS semantics (core/scld2.js 1082-1198), the waits of waitFree, a CPU
// port with a hold: an access is performed in the clock cpu_req is high and cpu_ack is high; cpu_wait is high while it is held. At the command write (clock c0) the front gives `start`; next clock `go`
// with the set (romset, the set the command uses, latched at the command write) and window (eng_win) the command uses latched. Parameters (2 sets x 32 bytes) and window records (8 x 16 bytes) are arrays with a synchronous write and asynchronous reads.
// M4-3 (fpga/ENGINE2_M4_BRIEF.md 3.2, F-122): the answer grows to 16 bytes (byte writes ans_bwe/ans_bidx/ans_bd beside the five-byte ans_we), its length alen (an accepted $80/$81/$82 sets it to 3/11/9 and aindex to 0),
// the status bit full ($52 read: {busy, full, 5'b0, refused}; st_full/st_refused from the engine, cleared by any $52 write) and the command codes 10, 11 and the questions $80-$82 (cmd 12-14). VALID is the set of
// command numbers whose program exists (bit n = command n): a command outside it stays refused, so the bench widens it kind by kind; the engine top's default is the complete set.
module scld2_front #(parameter [31:0] VALID = 32'h000001B6) (
  input clk, input rst,
  input cpu_req, input cpu_we, input [5:0] cpu_reg, input [7:0] cpu_wdata,
  output cpu_ack, output cpu_wait, output reg [7:0] cpu_rdata,
  input bank_in,
  // engine side
  output start, output reg go, output reg [4:0] cmd, output [2:0] mode_o, output drawn_o, output set_o, output reg romset, output reg [2:0] eng_win,
  output [7:0] view_left, output [7:0] view_top, output [1:0] view_scale,
  output view_wr,          // a $58-$5A write that changes the value is performed (one clock)
  output reg stopq,        // G3: command 0, or a mode write that waits, has come while a program runs (FILL ends at the next cell)
  input [4:0] p_idx, output [7:0] p_q, input [3:0] w_idx, input [3:0] w_widx, output [7:0] w_q, input w_we, input [7:0] w_wd,   // w_widx: the write index
  input ans_clr, input ans_we,
  input ans_bwe, input [3:0] ans_bidx, input [7:0] ans_bd,    // one answer byte a clock
  input st_full, input st_refused, input st_act,                             // the status bits an engine act sets (command 3)
  input busy, input run,
  input flip_pending,      // G1: $52 bit 5
  output clr_pace,
  input r_hold,            // the record RAM's clear is running (the machine): commands and $55 wait as in the window sweep; 0 in the bench
  output mode_wr,          // a mode write is performed (one clock)
  output cpu_hit,          // cpu_reg is a register this front answers
  output wm_we, output [6:0] wm_a, output [7:0] wm_d,     // R5: the window-record write port, for scld2_cover
  // R2: questions $83 (touches) and $84 (overlap) are answered outside (scld2_spr): the $52 write is held (q_req) until q_done, while the answer bytes (16, or 2) are written through q_we, q_idx, q_d
  output q_req, input q_done, input q_we, input [3:0] q_idx, input [7:0] q_d,
  output [5:0] q_n, output [5:0] q_m,       // $84's two sprites: parameters 0 and 1 of the register set in use
  // F-231, the screen watch (scld2_watch): its start of command 10 (window 0, parameters from wp_q), sweep_o; sw_act makes the CPU's waits and $52 bit 7 cover a sweep, flush_wait holds a command,
  // $47, $83 and $84 until the marked cells are drawn
  input int_start, input sw_act, input flush_wait, input [7:0] wp_q, output sweep_o
);
  reg [2:0] mode; reg drawn, regset;
  reg [4:0] pidx0, pidx1; reg [2:0] win0, win1;
  reg [3:0] rindex; reg [7:0] aindex; reg [4:0] alen; reg refused, full, stpend, run_d; reg [7:0] vl, vt; reg [1:0] vs;
  reg sweeping, rsweep; reg [6:0] sweep;
  reg intern = 1'b0;                                       // F-231: the running command is the watch's
  wire ebusy = busy | sw_act;
  assign sweep_o = sweeping;
  reg [7:0] pm [0:63] /*verilator public_flat_rd*/;
  reg [7:0] wm [0:127] /*verilator public_flat_rd*/;
  reg [7:0] ansb [0:15] /*verilator public_flat_rd*/;   // the answer store (one byte write a clock)
  wire cur = regset | bank_in;
  assign set_o = cur;                                       // R1: the register set in use ($5D, scld2_motion)
  wire [4:0] pidx = cur ? pidx1 : pidx0;
  wire [2:0] win = cur ? win1 : win0;
  always @(posedge clk) if (rst | go) stopq <= 1'b0; else if (run & cpu_req & cpu_we & ((cpu_reg == 6'h01) | ((cpu_reg == 6'h12) & (cpu_wdata == 8'd0)))) stopq <= 1'b1;
  assign mode_o = mode; assign drawn_o = drawn; assign view_left = vl; assign view_top = vt; assign view_scale = vs;

  // ---- the access in flight ----
  wire we = cpu_we, rd = ~cpu_we;
  wire is41 = cpu_reg == 6'h01, is47 = cpu_reg == 6'h07, is4a = cpu_reg == 6'h0A, is50 = cpu_reg == 6'h10, is51 = cpu_reg == 6'h11, is52 = cpu_reg == 6'h12, is53 = cpu_reg == 6'h13,
       is54 = cpu_reg == 6'h14, is55 = cpu_reg == 6'h15, is56 = cpu_reg == 6'h16, is57 = cpu_reg == 6'h17, is58 = cpu_reg == 6'h18, is59 = cpu_reg == 6'h19, is5a = cpu_reg == 6'h1A;
  wire wait_busy = (we & (is50 | is51 | is53 | is55 | is47 | (is52 & (cpu_wdata != 8'd0)))) | (rd & (is55 | is57));
  wire wait_flush = flush_wait & we & (is47 | (is52 & (cpu_wdata != 8'd0) & (mode != 3'd0)));
  wire wait_sweep = (sweeping | r_hold) & (is55 | (we & is52 & (cpu_wdata != 8'd0)));
  wire wait_st = rd & is52 & stpend;                      // F-131: a $52 read waits while command 3's status act is still to come
  wire wait_run = we & is41;                              // hardware only: a mode write waits for real work
  wire q83 = we & is52 & (cpu_wdata == 8'h83) & (mode != 3'd0);      // R2
  wire q84 = we & is52 & (cpu_wdata == 8'h84) & (mode != 3'd0);
`ifdef PLANT_HITBUSY
  wire q_wait = q84 ? 1'b0 : ebusy | flush_wait;            // planted fault (bench only): $84 does not wait for the engine
`else
  wire q_wait = ebusy | flush_wait;
`endif
  assign q_req = cpu_req & (q83 | q84) & ~q_wait & ~wait_sweep;
  wire wait_q = (q83 | q84) & ~q_done;
`ifdef PLANT_VIEWNOWAIT
  wire wait_view = 1'b0;                                    // planted fault (bench only): a view write does not wait for the redraw of the view before
`else
  wire wait_view = we & (is58 | is59 | is5a) & (run | r_hold | sw_act);
`endif
`ifdef PLANT_NOWAIT
  wire hold = cpu_req & (((wait_busy & ~(we & is51)) & ebusy) | wait_flush | wait_sweep | (wait_run & run) | wait_st | wait_q | wait_view);
`else
`ifdef PLANT_HITBUSY
  wire hold = cpu_req & ((wait_busy & ebusy & ~q84) | wait_flush | wait_sweep | (wait_run & run) | wait_st | wait_q | wait_view);
`else
  wire hold = cpu_req & ((wait_busy & ebusy) | wait_flush | wait_sweep | (wait_run & run) | wait_st | wait_q | wait_view);
`endif
`endif
  assign cpu_wait = hold;
  assign cpu_ack = cpu_req & ~hold;
  wire ack = cpu_ack;

  // ---- reads ----
  wire [7:0] ansrd = ansb[aindex[3:0]];
`ifdef PLANT_ASTALE
  wire [7:0] ansbyte = ansrd;                  // bench-only fault: a byte past the answer's length reads what is stored
`else
  wire [7:0] ansbyte = (aindex[7:5] == 3'd0 && aindex[4:0] < alen) ? ansrd : 8'd0;   // 0 at or past the answer's length (JS answers[aindex] ?? 0)
`endif
  wire [7:0] pdata = pm[{cur, pidx}];
  wire [7:0] wrd;
  wire [7:0] rdata = wrd;
  always @* begin
    case (cpu_reg)
      6'h01: cpu_rdata = {5'd0, mode};
      6'h07: cpu_rdata = {7'd0, drawn};
      6'h0A: cpu_rdata = {7'd0, regset};
      6'h10: cpu_rdata = {3'd0, pidx};
      6'h11: cpu_rdata = pdata;
      6'h12: cpu_rdata = {ebusy, full, flip_pending, 4'd0, refused};
      6'h13: cpu_rdata = {5'd0, win};
      6'h14: cpu_rdata = {4'd0, rindex};
      6'h15: cpu_rdata = rdata;
      6'h16: cpu_rdata = aindex;
      6'h17: cpu_rdata = ansbyte;
      6'h18: cpu_rdata = vl;
      6'h19: cpu_rdata = vt;
      6'h1A: cpu_rdata = {6'd0, vs};
      default: cpu_rdata = 8'd0;
    endcase
  end

  // ---- the command write ----
  // the command numbers: 1-15 as written (9, 13 and 15 have no program; 12 FILL, 14 CIRCLE), $80-$82 are the questions, cmd 16-18
  wire isq = (cpu_wdata[7:2] == 6'b100000) & (cpu_wdata[1:0] != 2'd3);
  wire plain = (cpu_wdata[7:4] == 4'd0);
  wire [4:0] cmd_n = isq ? {3'b100, cpu_wdata[1:0]} : {1'b0, cpu_wdata[3:0]};
  wire cmd_valid = (plain | isq) & VALID[cmd_n];
  wire cmd_write = ack & we & is52;
  assign start = (cmd_write & (mode != 3'd0) & cmd_valid) | int_start;
  wire mode_write = ack & we & is41;
  assign clr_pace = (cmd_write & (cpu_wdata == 8'd0)) | mode_write;
  assign mode_wr = mode_write;
  assign view_wr = ack & we & ((is58 & (cpu_wdata != vl)) | (is59 & (cpu_wdata != vt)) | (is5a & (cpu_wdata[1:0] != vs)));
  assign cpu_hit = is41 | is47 | is4a | (cpu_reg >= 6'h10 && cpu_reg <= 6'h1A);

  // ---- the window sweep after a mode write (the new mode's shape: windows 0 and 1 full, the others closed, ink 0, paper 7) ----
  wire [2:0] newmode = (cpu_wdata >= 8'd1 && cpu_wdata <= 8'd6) ? cpu_wdata[2:0] : 3'd0;
  reg [6:0] sw_cols, sw_rows;                              // the shape the sweep writes: cols, rows
  wire [2:0] sn = sweep[6:4];
  wire [3:0] sk = sweep[3:0];
  wire [7:0] sweep_val = (sk == 4'd2) ? ((sn < 3'd2) ? {1'b0, sw_cols} : 8'd0) : (sk == 4'd3) ? ((sn < 3'd2) ? {1'b0, sw_rows} : 8'd0) : (sk == 4'd7) ? 8'd7 : 8'd0;

  // ---- the window array: one write a clock (sweep, then the engine's cursor writes, then the CPU) ----
  wire cpu_wwr = ack & we & is55;
  wire [6:0] wa = sweeping ? sweep : w_we ? {eng_win, w_widx} : {win, rindex};
  wire [7:0] wd = sweeping ? sweep_val : w_we ? w_wd : cpu_wdata;
  wire wen = sweeping | w_we | cpu_wwr;
  always @(posedge clk) if (wen) wm[wa] <= wd;
  assign wm_we = wen, wm_a = wa, wm_d = wd;
  // (F-150 P-1) one asynchronous read of wm, the engine's address while run is high, the CPU's otherwise (a $55 access is never performed with run high: busy = run | debt, V); the byte goes to w_q and the $55 read
  assign wrd = wm[run ? {eng_win, w_idx} : {win, rindex}];
  assign w_q = wrd;

  // ---- the parameter array ----
  wire pwr = ack & we & is51;
  // $84's two sprites: a copy of parameters 0 and 1 of each register set (no new read path into the parameter array)
  reg [5:0] pn0 = 6'd0, pn1 = 6'd0, pm0 = 6'd0, pm1 = 6'd0;
  always @(posedge clk) begin
    if (rst) begin pn0 <= 6'd0; pn1 <= 6'd0; pm0 <= 6'd0; pm1 <= 6'd0; end
    else if (pwr && pidx == 5'd0) begin if (cur) pn1 <= cpu_wdata[5:0]; else pn0 <= cpu_wdata[5:0]; end
    else if (pwr && pidx == 5'd1) begin if (cur) pm1 <= cpu_wdata[5:0]; else pm0 <= cpu_wdata[5:0]; end
  end
  assign q_n = cur ? pn1 : pn0, q_m = cur ? pm1 : pm0;
  // at reset: every parameter 0 except the ROM set's papers, p27 and p30 = 7 (JS reset(): params.fill(0), then defaultColours())
  wire [7:0] pm_reset = (sweep[5:0] == 6'd59 || sweep[5:0] == 6'd62) ? 8'd7 : 8'd0;
  always @(posedge clk) if (rsweep & sweeping) pm[sweep[5:0]] <= pm_reset; else if (pwr) pm[{cur, pidx}] <= cpu_wdata;
`ifdef PLANT_SET
  assign p_q = intern ? wp_q : pm[{cur, p_idx}];
`else
  assign p_q = intern ? wp_q : pm[{romset, p_idx}];
`endif

  // the answer store: one byte a clock into its own array (two RAM16), written by one plain always block (F-150 P-2)
  always @(posedge clk) if (ans_bwe | q_we) ansb[q_we ? q_idx : ans_bidx] <= q_we ? q_d : ans_bd;      // R2: $83 writes while the engine is stopped

  always @(posedge clk) begin
    go <= 1'b0;
    if (rst) begin
      mode <= 3'd0; drawn <= 1'b0; regset <= 1'b0; pidx0 <= 5'd0; pidx1 <= 5'd0; win0 <= 3'd0; win1 <= 3'd0; rindex <= 4'd0; aindex <= 8'd0; alen <= 5'd0; refused <= 1'b0; full <= 1'b0; stpend <= 1'b0; run_d <= 1'b0;
      vl <= 8'd0; vt <= 8'd0; vs <= 2'd0; sweeping <= 1'b1; rsweep <= 1'b1; sweep <= 7'd0; sw_cols <= 7'd32; sw_rows <= 7'd24; eng_win <= 3'd0; romset <= 1'b0; cmd <= 5'd0; intern <= 1'b0;
    end else begin
      if (sweeping) begin sweep <= sweep + 7'd1; if (sweep == 7'd127) begin sweeping <= 1'b0; rsweep <= 1'b0; end end
      if (ans_clr) aindex <= 8'd0;
      if (ans_we) alen <= 5'd5;                                // ans_we is only the length strobe (the five bytes come as ans_bwe words, F-150 P-2)
      // F-131: the status act sets its bits only while command 3's status is pending (a status act after a stop does nothing); stpend ends at the act with K = 0, at the run's end, at a $52 write
      run_d <= run;
      if (st_full & stpend) full <= 1'b1;
      if (st_refused & stpend) refused <= 1'b1;
`ifdef PLANT_STATREL
      if (st_act | (run_d & ~run)) stpend <= 1'b0;
`else
      if ((st_act & ~st_full & ~st_refused) | (run_d & ~run)) stpend <= 1'b0;
`endif
      if (ack) begin
        if (we) begin
          if (is41) begin
            mode <= newmode; drawn <= 1'b0; vl <= 8'd0; vt <= 8'd0; vs <= (newmode >= 3'd5) ? 2'd3 : (newmode >= 3'd3) ? 2'd1 : 2'd0; sweeping <= 1'b1; sweep <= 7'd0;
            sw_cols <= (newmode >= 3'd3) ? 7'd64 : 7'd32; sw_rows <= (newmode >= 3'd5) ? 7'd48 : 7'd24;
          end
          if (is47) drawn <= cpu_wdata[0];
          if (is4a) regset <= cpu_wdata[0];
          if (is50) begin if (cur) pidx1 <= cpu_wdata[4:0]; else pidx0 <= cpu_wdata[4:0]; end
          if (is51) begin if (cur) pidx1 <= pidx1 + 5'd1; else pidx0 <= pidx0 + 5'd1; end
          if (is53) begin if (cur) win1 <= cpu_wdata[2:0]; else win0 <= cpu_wdata[2:0]; end
          if (is54) rindex <= cpu_wdata[3:0];
          if (is55) rindex <= rindex + 4'd1;
          if (is56) aindex <= cpu_wdata;
          if (is58) vl <= cpu_wdata;
          if (is59) vt <= cpu_wdata;
          if (is5a) vs <= cpu_wdata[1:0];
          if (is52) begin
`ifndef PLANT_FULL
            full <= 1'b0;
`endif
            refused <= 1'b0;
`ifndef PLANT_STOPST
            stpend <= 1'b0;
`endif
            if (cpu_wdata != 8'd0) begin
`ifdef PLANT_REFUSE
              if (mode == 3'd0) ;
              else if (!cmd_valid) refused <= 1'b1;
`else
              if (q83) begin aindex <= 8'd0; alen <= 5'd16; end      // R2: the touches are in the answer bytes now
              else if (q84) begin aindex <= 8'd0; alen <= 5'd2; end      // the overlap's two bytes, too
`ifdef PLANT_REFGO
              else if (mode == 3'd0 || !cmd_valid) begin refused <= 1'b1; go <= mode != 3'd0; end      // planted fault (bench only): a refused code also starts the engine
`else
              else if (mode == 3'd0 || !cmd_valid) refused <= 1'b1;
`endif
`endif
              else begin
                cmd <= cmd_n; romset <= cur; eng_win <= win; go <= 1'b1; intern <= 1'b0;
                if (cmd_n == 5'd3 || cmd_n == 5'd4) stpend <= 1'b1;   // command 4: its program says at once whether operation 3 refuses it, a $52 read waits for that                    // the set wins over this write's own clear
                if (cmd_n == 5'd12) begin aindex <= 8'd0; alen <= 5'd1; end      // FILL's one answer byte: 1 finished, 2 stopped
                if (isq) begin aindex <= 8'd0; alen <= (cpu_wdata[1:0] == 2'd0) ? 5'd3 : (cpu_wdata[1:0] == 2'd1) ? 5'd11 : 5'd9; end
              end
            end
          end
        end else begin
          if (is51) begin if (cur) pidx1 <= pidx1 + 5'd1; else pidx0 <= pidx0 + 5'd1; end
          if (is55) rindex <= rindex + 4'd1;
`ifdef PLANT_ANS16
          if (is57) aindex <= {aindex[7:3], aindex[2:0] + 3'd1};     // bench-only fault: the answer index wraps at 8, not 16 bytes
`else
          if (is57) aindex <= aindex + 8'd1;
`endif
        end
      end
      // F-231: the watch's own command 10. Never in the clock of a CPU command write (the CPU's is held while anything is marked)
      if (int_start) begin cmd <= 5'd10; romset <= 1'b0; eng_win <= 3'd0; go <= 1'b1; intern <= 1'b1; end
    end
  end
endmodule
