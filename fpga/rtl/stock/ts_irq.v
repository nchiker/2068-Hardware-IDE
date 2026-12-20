// ts_irq: the frame interrupt (F4_BRIEF.md part 4, F-29). The request rises at video T 0 of each frame if $FF bit 6 is 0 at that moment, and falls at video T 32 or on the first row
// of the interrupt acknowledge, whichever comes first. The request is up when T80 samples INT_n at the edge that produces the row of video T 0 (the edge in phase 7 of the
// T-state before), so it is set at the edge ending phase 6 of the last T-state of the frame; it is cleared at the edge ending phase 6 of T 31 (the edge producing the row of T 32 sees
// it down), or at the first tick after IntAck_n goes low (the acknowledge's first row already had it up, the next row has it down). The frame that starts at reset has no request:
// the reset value of the video counters is the last tick of a frame, after the set point of its last T-state. The enable is read at the set point, one tick before the frame
// start; no write lands at the edge ending phase 7, so this equals reading it at the frame start. Source: TM 741-745 (INT during the vertical blanking, enabled by $FF bit 6);
// the 32 T and the drop at the acknowledge are the JS machine's (DEFAULT_IRQ_HOLD, Fuse's figure), not measured on a real machine.
// FPGA: one flip-flop and two compares on the video counters; about 10 cells (guess).
module ts_irq (
  input  clk, input tick, input rst,
  input  [2:0] ph, input [7:0] lt, input [8:0] line,
  input  ff6, input intack_n,
  input  pause, input straddle_clr,                // F9 (F-83): pause: a DMA go's stall window (the JS stall's T-states do not count toward the request's 32); straddle_clr: the first opcode fetch of an instruction. Tie 0: stock (the count clears at T 32)
  output int_n
`ifdef TRACE_BENCH
  , input pl_en, input pl_req                   // bench only: a snapshot starts with the request as the JS machine holds it
`endif
);
  reg req, straddle; reg [4:0] cnt;                 // F9: the T-states counted since the request rose (the 32nd clears it); straddle: set when it rises, cleared by the next instruction's first fetch
  wire set_point   = (ph == 3'd6) && (lt == 8'd223) && (line == 9'd261);
  wire ev = (ph == 3'd6);                                   // one count event a T-state
  wire skip = pause && straddle;                           // a T-state of the JS stall of the instruction in which the request rose
  always @(posedge clk) begin
    if (rst) begin req <= 1'b0; cnt <= 5'd0; straddle <= 1'b0; end
`ifdef TRACE_BENCH
    else if (pl_en) begin req <= pl_req; cnt <= 5'd0; straddle <= pl_req; end
`endif
    else if (tick) begin
      if (straddle_clr) straddle <= 1'b0;
      if (set_point) begin req <= !ff6; cnt <= 5'd0; straddle <= !ff6; end
      else if (!intack_n) req <= 1'b0;
      else if (req && ev && !skip) begin cnt <= cnt + 5'd1; if (cnt == 5'd31) req <= 1'b0; end
    end
  end
  assign int_n = !req;
endmodule
