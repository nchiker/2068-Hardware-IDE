// ts_contend: the CPU's clock enable and the contention rule (F4_BRIEF.md part 3, F-25, F-26), in ticks since F10 part 3 (F10_BRIEF.md 2.3; F-96). The SCLD stops the CPU's clock after the T-state that causes the stop:
// at the end of a non-stop T-state (a row) that is a point (below) the clock enable is held back for w ticks; those ticks are stop ticks (row_new 0, T80 keeps the outputs of the point row) and the clock enable is given in the last of them.
// While a stop runs the rule is not looked at again. A non-stop row is a point when
//   1. its address is in $4000-$7FFF (whatever is paged there: the delay is by address alone) and it has none of MREQ, IORQ, RFSH, and the previous non-stop row had neither
//      IORQ nor MREQ-without-RFSH, and it is not one of the 7 rows of the interrupt acknowledge (IntAck_n_o low; the pushes and the IM 2 vector reads that follow are charged
//      like any access); this is T1 of a fetch, read or write, and every row of an idle call; or
//   2. it is the first non-stop row of a port cycle with IORQ (the previous non-stop row had no IORQ) and no M1: the ULA wait (T80 shows IORQ already in R2: K2).
// The stop is w = 8 d - p ticks (JS waitTicks: d * 8 - (since & 7)): d = [6,5,4,3,2,1,0,0][(lt + 1) & 7] for lines 40-231 and T in the line 31-158, p = the video phase of the row's EFFECTIVE first tick e (its first tick; for a 1x-entry
// T-state, the first phase-0 tick inside it, where JS's rounded tick lands); both are latched at e (nstop_e, p_e). At 1x p_e = 0 and w = 8 d: the stop of F4 (whole T-states). Source: TM 1580-1583; the start T, 8,991 ticks of the frame, is a fit.
// F9 (F-83) and F10 (F-96): the DMA's hold. At the go (t0 = R2's first tick, dma_go) with a piece to move (ghv, gn bytes: the ts_dma values the go latches) the CPU runs R2 and R3 and is then held until the clock enable at tick
// S + 2L - 1, S = ceil8(t0 + 4 gn) the first phase-0 tick at or after t0 + 4 gn (JS dma.js: the stall ends there; the OUT then runs its last 3 T-states). Built as a window of hh = S - t0 ticks from t0 (pause: the request's skipped ticks,
// JS [stallFrom, stallTo)), then 2L - 1 ticks (L = ticks of a T-state at the speed running) to the clock enable. At 1x this is F9's H = ceil(gn / 2) T-states after R3.
// FPGA: a decode of address bits 15-14, three pin flags and IntAck_n, a 3-bit table, the e latches, a 6-bit tick counter, a 15-bit window counter and a 4-bit tail counter; the 8 d - p subtract (6 bits).
module ts_contend (
  input  clk, input tick, input rst,
  input  [2:0] ph, input [7:0] lt, input [8:0] line,
  input  c_first, input c_last, input al,                    // F10: the CPU's T-state strobes (ts_speed) and whether this T-state is a 1x entry
  input  [1:0] eff,                                          // the speed of the T-state running (the DMA hold's tail is 2L - 1 ticks)
  input  mw_rd, input mw_wr,  // W1 (MEMORY_WAIT_DESIGN.md 3.1, 3.2): the SDRAM port's rd_wait (a CPU read's byte is not there yet; used above 1x, at the RD row's c_last) and wr_wait (a write is deferred). Whole ticks. Tie 0: stock
  input  rd_n,
  input  [15:14] a_hi, input mreq_n, input iorq_n, input rfsh_n, input m1_n, input intack_n,
  input  nodelay, input nodelay1,   // F8 (F-74): the gateway's pair $27/$2F is undelayed: nodelay masks point 2 (the IORQ row), nodelay1 point 1 on the I/O cycle's T1 (the snoop in ts_machine). Tie 0: stock
  input  fast_c,               // F9 (F-82): the row's chunk shows added memory and the row is not an I/O cycle's T1: memory and idle rows there are never delayed (JS map.fast). Tie 0: stock
  input  dma_go, input ghv, input [12:0] gn,   // F9 (F-83), F10: the DMA's go (one tick at R2's first tick), whether it moves anything and how many bytes (1..4096). Tie 0: stock
  input  sw_wait,              // connected stage (F-153): an SCLD 2 register access is presented and not yet performed; at R2's c_last the clock enable is withheld and given back on the T-state grid. Tie 0: stock
  input  mv_hold,              // connected stage (F-154, SC8): the DMA's movers are still busy (modes 1-4, the caller gates it): the hold waits a T-state more, the frame request's count pauses. Tie 0: stock
  output elig,                 // F8: point 1's conditions without the address (a T1-like row: this is the row the I/O-T1 snoop counts)
  output row_new,              // this tick belongs to a non-stop row (not a stop tick)
  output row_end,              // W1: this tick's edge ends the T-state: its c_last, or the last tick of a memory wait. What the CPU takes from memory is taken here (at 1x: c_last of a non-stop row)
  output reg prev_io,          // the previous non-stop row had IORQ
  output cen,                  // the CPU's clock enable for the edge that ends this tick
  output pause,                // the DMA's window [t0, S) and an SCLD 2 wait: the JS stall (the frame request's count skips these ticks)
  output hold_run,             // a DMA hold or an SCLD 2 wait is running (the port's slots take every tick, F-97, F-155)
  output [5:0] wl_o,           // ticks left in a contention stop (the port's refresh slot rule)
  output sc_hold               // F-166: an SCLD 2 wait is running: the CPU makes no memory access, so the port's non-CPU jobs may take any clock, at 1x too (never set by the DMA's hold)
`ifdef TRACE_BENCH
  , input stop_ov_en, input stop_ov, input pl_en, input [7:0] pl_lt, input [8:0] pl_line       // bench only: a snapshot starts inside a T-state: its pattern index is latched from the preloaded counters
`endif
);
  reg stopping, dstop; reg [5:0] wl;            // a stop is running; dstop: it is the DMA's hold (ends at the tail's last tick); wl: ticks left, the clock enable is given when it is 1
  reg [2:0] nstop_e, p_e; reg gotp;
  reg mstop;                                     // W1: the stop is a memory wait (rd_wait or wr_wait): it counts as a contention stop does (time passes, the frame request is not paused)
  reg wstop, dext; reg [2:0] gc;                // wstop: the stop is the SCLD 2 wait; dext: the DMA hold was extended for the movers; gc: ticks into the T-state grid of the wait (0 in the first stop tick)
  reg [1:0] ds; reg dmv; reg [1:0] hs; reg [14:0] dh; reg [3:0] cc; reg [2:0] p0;   // F9: ds 1 = R2 running, 2 = R3 running; dmv the go moves something; hs 1 window, 2 tail
  reg prev_mem;                // the previous non-stop row had MREQ without RFSH
  assign row_new = !stopping;
`ifdef TRACE_BENCH
  wire [7:0] lt_s = pl_en ? pl_lt : lt; wire [8:0] line_s = pl_en ? pl_line : line;
`else
  wire [7:0] lt_s = lt; wire [8:0] line_s = line;
`endif
  wire in_area = (line_s >= 9'd40) && (line_s <= 9'd231) && (lt_s >= 8'd31) && (lt_s <= 8'd158);
  wire [2:0] pidx = lt_s[2:0] + 3'd1;                                       // (lt + 1) & 7
  wire [2:0] nstop_now = (in_area && pidx < 3'd6) ? 3'd6 - pidx : 3'd0;       // [6,5,4,3,2,1,0,0][(lt+1)&7]
`ifdef PLANT_SPD_ATE
  wire at_e = tick && !stopping && (c_first ? !al : (al && ph == 3'd0 && !gotp));      // planted fault (bench only): the line before the mid review's I1 fix (an entry T-state that starts on phase 0 latches at the wrong tick)
`else
  wire at_e = tick && !stopping && (c_first ? (!al || ph == 3'd0) : (al && ph == 3'd0 && !gotp));   // mid review I1: an entry T-state that starts on phase 0 latches at its first tick (gotp is cleared in that same tick)
`endif
  wire elig_c = mreq_n && iorq_n && rfsh_n && !prev_io && !prev_mem && intack_n;
  assign elig = row_new && elig_c;
  wire point1 = a_hi == 2'b01 && elig_c && !nodelay1 && !fast_c;
  wire point2 = !iorq_n && m1_n && !prev_io && !nodelay;
  wire cl = c_last && !stopping;
  // W3 (8x): a T-state is one tick, so the pattern index is latched (at_e) in the tick that uses it: there the live values are taken, not the T-state before's. al is 0 at 8x (an entry is a 1x T-state).
  wire one = eff == 2'd3;
`ifdef PLANT_8X_NSTOP
  wire [2:0] nstop_u = nstop_e, p_u = p_e;                             // planted fault (bench only): 8x uses the T-state before's pattern index and phase
`else
  wire [2:0] nstop_u = one ? nstop_now : nstop_e, p_u = one ? ph : p_e;
`endif
  wire point = cl && (point1 || point2) && nstop_u != 3'd0;
`ifdef PLANT_SPD_WNOP
  wire [5:0] w = {nstop_u, 3'b000};                                       // planted fault (bench only): w = 8d, the start phase p not subtracted
`else
  wire [5:0] w = {nstop_u, 3'b000} - {3'b000, p_u};
`endif
  wire dma_first = cl && ds == 2'd2 && dmv;                            // the clock enable that ends R3: the hold begins
`ifdef PLANT_WAITEDGE
  reg [1:0] wn = 2'd0; always @(posedge clk) if (cl) wn <= !sw_wait ? 2'd0 : (wn == 2'd3) ? wn : wn + 2'd1;
  wire sw_first = cl && sw_wait && wn == 2'd2;                           // planted fault (bench only): the SCLD 2 wait acts after R3 (the edge after it, F9's place): the CPU has already taken its byte
`else
  wire sw_first = cl && sw_wait;
`endif
  wire hold_now = point || dma_first || sw_first;
  // W1: rd_wait and wr_wait are registers; they join beside the contention rule, one level before the end of the clock enable (see clg, fin_e below: the enable goes to every T80 flop)
`ifdef PLANT_WAIT_NOHOLD
  wire mw = 1'b0;                                                       // planted fault (bench only): the memory wait is ignored
`else
  wire mw = (mw_rd && !mreq_n && !rd_n) || mw_wr;                    // rd_wait is only ever set by a read posted above 1x (ts_sdram_port)
`endif
  wire [2:0] lm = 3'd7 >> eff;                                          // L - 1 ticks of a T-state at the speed running
  wire grid_end = (eff == 2'd0) ? (ph == 3'd7) : (gc == lm);            // a tick that would be the T-state's last (1x: phase 7)
  wire fin_w = stopping && wstop && !sw_wait && grid_end;              // the last tick of an SCLD 2 wait
  wire fin_c = stopping && !dstop && !wstop && !mstop && wl == 6'd1;             // the last tick of a contention stop
  wire fin_d = stopping && dstop && hs == 2'd2 && cc == 4'd0 && !mv_hold;          // the last tick of the DMA hold
  wire fin_m = stopping && mstop;                                      // the last tick of a memory wait, if mw is over
  reg held = 1'b0;                                                     // the T-state's c_last found mw: what the CPU takes is taken at the end of the wait
`ifdef TRACE_BENCH
  wire give = stop_ov_en ? !stop_ov : !hold_now;
`else
  wire give = !hold_now;
`endif
`ifdef TRACE_BENCH
  wire end_stop = stop_ov_en ? (stopping && !stop_ov && ph == 3'd7) : (fin_c || fin_d || fin_w || fin_m);       // bench only: with the override on, the stop ends at the first phase-7 tick that the override gives (replay of the JS stops; a planted dropped stop row)
`else
  wire end_stop = fin_c || fin_d || fin_w || fin_m;
`endif
  // W1: the wait joins beside the contention rule, not after it: clg and fin_e come from registers and the CPU's pins, so the last level of the enable is as it was without the wait (the enable goes to every T80 flop)
  wire clg /* synthesis syn_keep=1 */ = cl && !mw;
  wire fin_e /* synthesis syn_keep=1 */ = tick && end_stop && !mw;
  assign cen = (clg && give) || fin_e;
  assign row_end = clg || (held && fin_e);
  assign sc_hold = stopping && wstop; assign hold_run = stopping && (dstop || wstop); assign wl_o = (stopping && !dstop && !wstop && !mstop) ? wl : 6'd0;
  // the DMA's window length hh = 8 * ceil((p0 + 4 gn) / 8) - p0 ticks; p0 = the phase of t0
`ifdef PLANT_SPD_HH1X
  wire [15:0] g4 = {1'b0, gn, 2'b00};                                      // planted fault (bench only): the 1x formula of the window at speed (t0's phase left out of the 8-tick grid)
`else
  wire [15:0] g4 = {1'b0, gn, 2'b00} + {13'd0, ph};
`endif
  wire [15:0] g8 = {g4[15:3] + {12'd0, |g4[2:0]}, 3'b000};
  wire [14:0] hh = g8[14:0] - {12'd0, ph};
`ifdef PLANT_HOLD_NOPAUSE
  assign pause = 1'b0;                                                   // planted fault (bench only): the request is not paused (it ends one T-state per held T-state too early)
`else
`ifdef PLANT_SPD_PAUSEPH
  assign pause = ((dma_go && ghv) || hs == 2'd1) && ph == 3'd6;           // planted fault (bench only): the request paused from phase-6 events only
`else
  assign pause = (dma_go && ghv) || hs == 2'd1 || (stopping && wstop) || (hs == 2'd2 && dext);
`endif
`endif
  wire [3:0] tl = (4'd15 >> eff);                                     // 2L - 1 ticks of tail: 15, 7, 3
  always @(posedge clk) begin
    if (rst) begin ds <= 2'd0; dmv <= 1'b0; hs <= 2'd0; dh <= 15'd0; cc <= 4'd0; dext <= 1'b0; end
    else if (tick) begin
`ifdef PLANT_8X_DMAGO
      if (dma_go) begin ds <= 2'd1; dmv <= ghv; if (ghv) begin hs <= 2'd1; dh <= hh - 15'd2; end end     // planted fault (bench only): at 8x the hold starts a T-state late
`else
      // W3 (8x): the go's tick is also R2's end (cl), so R2 is over at once
      if (dma_go) begin ds <= cl ? 2'd2 : 2'd1; dmv <= ghv; if (ghv) begin hs <= 2'd1; dh <= hh - 15'd2; end end
`endif
      else begin
        if (cl) begin if (ds == 2'd1) ds <= 2'd2; else if (ds == 2'd2) ds <= 2'd0; end
        if (hs == 2'd1) begin
          if (dh == 15'd0) begin
            hs <= 2'd2;
`ifdef PLANT_HOLD_SHORT
            cc <= tl - 4'd8;                                                     // planted fault (bench only): the hold one T-state short (1x)
`else
            cc <= tl;
`endif
          end else dh <= dh - 15'd1;
        end
        else if (hs == 2'd2) begin
          if (cc == 4'd0) begin if (mv_hold) begin cc <= {1'b0, lm}; dext <= 1'b1; end else begin hs <= 2'd0; dext <= 1'b0; end end
          else cc <= cc - 4'd1;
        end
      end
    end
    if (rst) held <= 1'b0; else if (tick) begin if (cl && mw) held <= 1'b1; else if (cen) held <= 1'b0; end
    if (rst) begin stopping <= 1'b0; dstop <= 1'b0; wstop <= 1'b0; mstop <= 1'b0; gc <= 3'd0; wl <= 6'd0; prev_io <= 1'b0; prev_mem <= 1'b0; nstop_e <= 3'd0; p_e <= 3'd0; gotp <= 1'b0; end
`ifdef TRACE_BENCH
    else if (pl_en) begin nstop_e <= nstop_now; p_e <= 3'd0; gotp <= 1'b1; end
`endif
    else if (tick) begin
      if (c_first) gotp <= 1'b0;
      if (at_e) begin nstop_e <= nstop_now; p_e <= ph; gotp <= 1'b1; end
      if (cl) begin
        if (!give || mw) begin stopping <= 1'b1; dstop <= dma_first; wstop <= sw_first && !point && !dma_first; mstop <= mw && give; gc <= 3'd0; wl <= w; end
        prev_io <= !iorq_n; prev_mem <= !mreq_n && rfsh_n;
      end else if (stopping) begin
        gc <= grid_end ? 3'd0 : gc + 3'd1;
        if (end_stop && !mw) begin stopping <= 1'b0; dstop <= 1'b0; wstop <= 1'b0; mstop <= 1'b0; end
        else if (end_stop) begin dstop <= 1'b0; wstop <= 1'b0; mstop <= 1'b1; end        // the other stop is over and the memory is not: what is left is a memory wait
        else if (!dstop && !wstop && !mstop) wl <= wl - 6'd1;
      end
    end
  end
endmodule
