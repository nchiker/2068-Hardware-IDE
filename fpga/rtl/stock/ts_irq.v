// ts_irq: the frame interrupt (F4_BRIEF.md part 4, F-29; counted in ticks since F10 part 3, F-96). The request rises at video T 0 of each frame if $FF bit 6 is 0 at that moment, and falls after 256 counted ticks or on the first row
// of the interrupt acknowledge, whichever comes first. The request is up when T80 samples INT_n at the edge that produces the row of video T 0, so it is set at the edge ending phase 6 of the last T-state of the frame (tick end - 2, end = the
// frame's first tick); the frame that starts at reset has no request: the reset value of the video counters is the last tick of a frame, after the set point. The enable is read at the set point, one tick before the frame
// start. JS (machine.js): requestUntil = end + 32 * 8 + waited; an instruction starting at a tick before it takes the interrupt; waited = the DMA stall's ticks at or after end (stallTo - max(end, stallFrom)).
// Counted: tick end - 1 always, then from tick end on every tick that is not (pause && straddle): the request clears at the edge ending the 256th counted tick = tick end + 254 + waited (at 1x this is F9's 32nd phase-6 event, T 31 phase 6),
// or at the first tick after IntAck_n goes low (the acknowledge's first row already had it up, the next row has it down). A paused tick end - 1 would clear one tick late when a hold covers the frame's last tick (brief review B1).
// Source: TM 741-745 (INT during the vertical blanking, enabled by $FF bit 6); the 32 T and the drop at the acknowledge are the JS machine's (DEFAULT_IRQ_HOLD, Fuse's figure), not measured on a real machine.
// FPGA: one flip-flop, an 8-bit counter and two compares on the video counters; about 25 cells (guess).
module ts_irq (
  input  clk, input tick, input rst,
  input  [2:0] ph, input [7:0] lt, input [8:0] line,
  input  ff6, input intack_n, input ack_take,       // ack_take: the tick before the clock enable that ends a T-state (c_take): the acknowledge drops the request there, so the row of the CE tick has it down (JS: the request ends at the acknowledge's first T-state, 1x: tick t0 + 7)
  input  pause, input straddle_clr,                // F9 (F-83): pause: a DMA go's stall window (JS: those ticks do not count toward the request's 256); straddle_clr: the first opcode fetch of an instruction. Tie 0: stock
  input  vpause,                                   // storage S2 (STORAGE_BRIEF 3.3, R4): a visit of the storage program runs: the request's count stands still whatever straddle is. Tie 0: stock
  output int_n
`ifdef TRACE_BENCH
  , input pl_en, input pl_req                   // bench only: a snapshot starts with the request as the JS machine holds it
`endif
);
  reg req, straddle; reg [7:0] cnt;                 // the ticks counted since the request rose (the 256th clears it); straddle: set when it rises, cleared by the next instruction's first fetch
`ifdef PLANT_8X_ACKLATE
  reg ackq = 1'b0; always @(posedge clk) if (tick) ackq <= !intack_n && ack_take;      // planted fault (bench only): the acknowledge drops the request one tick late
  wire ack_drop = ackq;
`else
  wire ack_drop = !intack_n && ack_take;
`endif
  wire set_point   = (ph == 3'd6) && (lt == 8'd223) && (line == 9'd261);
`ifdef PLANT_SPD_IRQEND
  wire skip = (pause && straddle) || (vpause && cnt != 8'd0);                       // planted fault (bench only): a paused tick end - 1 (cnt 0) is not counted either
`else
`ifdef PLANT_ST_STRADDLE
  wire skip = (pause || vpause) && straddle && cnt != 8'd0;   // planted fault (bench only): straddle used in a visit
`else
  wire skip = ((pause && straddle) || vpause) && cnt != 8'd0;     // a tick of the JS stall of the instruction in which the request rose (never tick end - 1: cnt is 0 only there), or a tick of a visit
`endif
`endif
  always @(posedge clk) begin
    if (rst) begin req <= 1'b0; cnt <= 8'd0; straddle <= 1'b0; end
`ifdef TRACE_BENCH
    else if (pl_en) begin req <= pl_req; cnt <= 8'd0; straddle <= pl_req; end
`endif
    else if (tick) begin
      if (straddle_clr) straddle <= 1'b0;
      if (set_point) begin req <= !ff6; cnt <= 8'd0; straddle <= !ff6; end
      else if (ack_drop) req <= 1'b0;
      `ifdef PLANT_SPD_IRQPH
      else if (req && !skip && ph == 3'd6) begin                       // planted fault (bench only): counting phase-6 events, not ticks
`else
      else if (req && !skip) begin
`endif
         cnt <= cnt + 8'd1; if (cnt == 8'd255) req <= 1'b0; end
    end
  end
  assign int_n = !req;
endmodule
