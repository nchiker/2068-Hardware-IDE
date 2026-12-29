// Ours (SCLD 2 rest plan R1, F-174), MIT. The second picture and the camera: $46 (shown picture, waits for the engine, takes effect at the start of line 39), $5B/$5C (the drawn picture's records in
// turn), $5D (high coordinate bits, one a register set), $64 (bit 3 sprites on the whole picture; bit 2 "with flip"; bit 1 "go" clears itself at the latch; the sprites are scld2_spr), $68-$6B (the view offset: the low byte waits for the high one).
// The lab's rules: core/scld2.js applyLatch, drawOn, recordAt. A mode write and the reset clear all of it.
// latch_tick is one clock at line 39, T 0, phase 0. The pixel stream reaches the fetch trigger about 19 clocks later, so the offsets and the shown picture are settled by then.
// y is reduced modulo 176 (368 in modes 5 and 6) when $6B is written: a negate, 8 shift-and-subtract steps and an add, all on one 16-bit subtractor, 10 clocks; a latch inside them waits.
// x is taken as written (the display cuts it to the picture's width).
// $5C is held while the engine runs, the record clear runs or a watch sweep runs or is due (difference SC10; F-236), then takes two clocks: a read of the record on the engine's port, then the answer (a write merges its part and puts it back).
// FPGA: about 110 flops, one 16-bit subtractor, a record counter; the record RAM's port A is shared with the engine (never both: the engine is stopped while $5C is served).
module scld2_motion (
  input clk, input rst, input mode_wr, input [2:0] mode,
  input cpu_req, input cpu_we, input [5:0] cpu_reg, input [7:0] cpu_wdata,
  input cur, input drawn, input busy, input run, input r_hold, input sw_act,
  output cpu_hit, output cpu_ack, output cpu_wait, output reg [7:0] cpu_rdata,
  input latch_tick,
  output m_own, output [12:0] m_addr, output m_re, output m_we, output reg [17:0] m_d, input [17:0] r_q,
  output reg shown, output reg [8:0] xlive, output reg [8:0] ylive,
  output flip_pending,                                      // G1: $52 bit 5 (a $46 write since the last latch)
  // R2: the latch, when "with flip" does not hold it: the sprites' $62, $63, $64 bit 0 and the copy of bit 1 (scld2_spr)
  output sp_latch, output sp_on, output sp_go, output sp_all
);
  wire is46 = cpu_reg == 6'h06, is5b = cpu_reg == 6'h1B, is5c = cpu_reg == 6'h1C, is5d = cpu_reg == 6'h1D, is64 = cpu_reg == 6'h24,
       is68 = cpu_reg == 6'h28, is69 = cpu_reg == 6'h29, is6a = cpu_reg == 6'h2A, is6b = cpu_reg == 6'h2B;
  assign cpu_hit = is46 | is5b | is5c | is5d | is64 | is68 | is69 | is6a | is6b;

  reg pend, dirty, offd, lpend; reg [7:0] xlo, ylo; reg [15:0] xask, yask; reg [3:0] ctl; reg [1:0] high0, high1;
  reg [11:0] recno; reg [1:0] part; reg got;
  reg [3:0] rs; reg [15:0] mag; reg neg; reg [8:0] yred;

  // ---- the access
`ifdef PLANT_RECWAIT
  wire ready = ~run & ~r_hold;                              // planted fault (bench only): $5C does not wait for a sweep or a due redraw
`else
  wire ready = ~run & ~r_hold & ~sw_act;
`endif
  wire hold = cpu_req & ((is46 & cpu_we & busy) | (is5c & ~(ready & got)));
  assign cpu_wait = hold;
  assign cpu_ack = cpu_req & cpu_hit & ~hold;
  wire wr = cpu_ack & cpu_we;
  assign m_own = cpu_req & is5c & ready;
  assign m_re = m_own & ~got;
  assign m_we = m_own & got & cpu_we;
  assign m_addr = {drawn, recno};
  always @* case (part)
    2'd0: m_d = {r_q[17:8], cpu_wdata};
    2'd1: m_d = {r_q[17:16], cpu_wdata, r_q[7:0]};
    default: m_d = {cpu_wdata[3], cpu_wdata[2], r_q[15:0]};
  endcase
  always @* case (cpu_reg)
    6'h06: cpu_rdata = {7'd0, pend};
    6'h1C: cpu_rdata = (part == 2'd0) ? r_q[7:0] : (part == 2'd1) ? r_q[15:8] : {4'd0, r_q[17], r_q[16], 2'd0};
    6'h1D: cpu_rdata = {6'd0, cur ? high1 : high0};
    6'h24: cpu_rdata = {4'd0, ctl};
    6'h28: cpu_rdata = xask[7:0];
    6'h29: cpu_rdata = xask[15:8];
    6'h2A: cpu_rdata = yask[7:0];
    6'h2B: cpu_rdata = yask[15:8];
    default: cpu_rdata = 8'd0;                                   // $5B reads 0
  endcase
  // the records of the mode: 768, 1,536 or 3,072 cells (mode 0: 768)
  wire [11:0] last_cell = (mode >= 3'd5) ? 12'd3071 : (mode >= 3'd3) ? 12'd1535 : 12'd767;

  // ---- the one subtractor of the y reduction
  wire [15:0] area = (mode >= 3'd5) ? 16'd368 : 16'd176;
  wire [2:0] k = 3'd9 - rs[2:0];                                  // rs 2..9: k = 7..0 (rs[2:0] 010..111,000,001)
  wire [15:0] sa = (rs == 4'd1) ? 16'd0 : (rs == 4'd10) ? area : mag;
  wire [15:0] sb = (rs == 4'd1 || rs == 4'd10) ? mag : (area << k);
  wire [16:0] diff = {1'b0, sa} - {1'b0, sb};
  wire reducing = rs != 4'd0;
`ifdef PLANT_LATCH40
  reg [10:0] late = 11'd0;                                        // planted fault (bench only): the latch a machine line late
  always @(posedge clk) if (latch_tick) late <= 11'd1792; else if (late != 11'd0) late <= late - 11'd1;
  wire strobe = late == 11'd1;
`else
  wire strobe = latch_tick;
`endif
  wire latch = (strobe | lpend) & ~reducing;
`ifdef PLANT_FLIPGATE
  wire gated = 1'b0;                                              // planted fault (bench only): "with flip" does not hold the offsets back
`else
  wire gated = ctl[2] & ~dirty;
`endif

  `ifdef PLANT_FLIPBIT
  assign flip_pending = 1'b0;                               // planted fault (bench only): $52 bit 5 is not given
`else
  assign flip_pending = dirty;
`endif
  assign sp_latch = latch && !gated && !rst && !mode_wr, sp_on = ctl[0], sp_go = ctl[1], sp_all = ctl[3];
  always @(posedge clk) begin
    if (rst || mode_wr) begin
      pend <= 1'b0; dirty <= 1'b0; offd <= 1'b0; lpend <= 1'b0; xlo <= 8'd0; ylo <= 8'd0; xask <= 16'd0; yask <= 16'd0; ctl <= 4'd0; high0 <= 2'd0; high1 <= 2'd0;
      recno <= 12'd0; part <= 2'd0; got <= 1'b0; rs <= 4'd0; yred <= 9'd0; shown <= 1'b0; xlive <= 9'd0; ylive <= 9'd0;
    end else begin
      if (strobe & reducing) lpend <= 1'b1;
      if (latch) begin                                            // the frame's latch (JS applyLatch)
        lpend <= 1'b0;
        if (dirty) begin shown <= pend; dirty <= 1'b0; end
        if (!gated) begin
          if (offd) begin xlive <= xask[8:0]; ylive <= yred; offd <= 1'b0; end
`ifndef PLANT_GOSTICK
          ctl[1] <= 1'b0;                                         // planted fault (bench only, without this): the go bit does not clear
`endif
        end
      end
      if (reducing) begin
        if (rs == 4'd10) begin yred <= (neg && mag != 16'd0) ? diff[8:0] : mag[8:0]; rs <= 4'd0; end
        else begin
          rs <= rs + 4'd1;
          if (rs == 4'd1) begin if (neg) mag <= diff[15:0]; end
          else if (!diff[16]) mag <= diff[15:0];
        end
      end
      // ---- the writes (after the latch: a write in the latch's clock waits for the next frame, as JS latches before it stores)
      // R1-1: an access that stops being served (the engine starts) begins again
      if (!ready) got <= 1'b0; else if (m_own) got <= ~got;
      if (cpu_ack && is5c) begin
        if (part == 2'd2) begin part <= 2'd0; recno <= (recno >= last_cell) ? 12'd0 : recno + 12'd1; end else part <= part + 2'd1;
      end
      if (wr) begin
        if (is46) begin pend <= cpu_wdata[0]; dirty <= 1'b1; end
        if (is5b) begin recno <= 12'd0; part <= 2'd0; end
        if (is5d) begin if (cur) high1 <= cpu_wdata[1:0]; else high0 <= cpu_wdata[1:0]; end
        if (is64) ctl <= cpu_wdata[3:0];
        if (is68) xlo <= cpu_wdata;
        if (is6a) ylo <= cpu_wdata;
        if (is69) begin xask <= {cpu_wdata, xlo}; offd <= 1'b1; end
        if (is6b) begin yask <= {cpu_wdata, ylo}; offd <= 1'b1; mag <= {cpu_wdata, ylo}; neg <= cpu_wdata[7]; rs <= 4'd1; end
      end
    end
  end
endmodule
