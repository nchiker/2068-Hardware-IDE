// ts_contend: the CPU's clock enable and the contention rule (F4_BRIEF.md part 3, F-25, F-26). The SCLD stops the CPU's clock after the T-state that causes the stop:
// at the end of a non-stop row that is a point (below) the clock edge is held back for N T-states; each held edge makes the next row a stop row, in which T80 keeps the
// outputs of the point row. While a stop runs the rule is not looked at again.
// A non-stop row is a point when
//   1. its address is in $4000-$7FFF (whatever is paged there: the delay is by address alone) and it has none of MREQ, IORQ, RFSH, and the previous non-stop row had neither
//      IORQ nor MREQ-without-RFSH, and it is not one of the 7 rows of the interrupt acknowledge (IntAck_n_o low; the pushes and the IM 2 vector reads that follow are charged
//      like any access); this is T1 of a fetch, read or write, and every row of an idle call; or
//   2. it is the first non-stop row of a port cycle with IORQ (the previous non-stop row had no IORQ) and no M1: the ULA wait (T80 shows IORQ already in R2: K2).
// The stop length is [6,5,4,3,2,1,0,0][(lt + 1) & 7] for lines 40-231 and T in the line 31-158 (lt of the point row), else 0 (TM 1580-1583; the start T, 8,991 ticks of the frame,
// is a fit: ACC "measured" for the pattern, not for the start).
// FPGA: a decode of address bits 15-14, three pin flags and IntAck_n, a 3-bit table and a 3-bit down counter gating the CPU's clock enable; about 40-80 cells (guess).
module ts_contend (
  input  clk, input tick, input rst,
  input  [2:0] ph, input [7:0] lt, input [8:0] line,
  input  [15:14] a_hi, input mreq_n, input iorq_n, input rfsh_n, input m1_n, input intack_n,
  input  nodelay, input nodelay1,   // F8 (F-74): the gateway's pair $27/$2F is undelayed: nodelay masks point 2 (the IORQ row), nodelay1 point 1 on the I/O cycle's T1 (the snoop in ts_machine). Tie 0: stock
  input  fast_c,               // F9 (F-82): the row's chunk shows added memory and the row is not an I/O cycle's T1: memory and idle rows there are never delayed (JS map.fast). Tie 0: stock
  input  dma_go, input dma_hv, input [11:0] dma_h,   // F9 (F-83): the DMA's go (one tick at R2's phase 0), whether it moves anything and for how many T-states (H = ceil(n / 2)) the CPU is held after R3. Tie 0: stock
  output elig,                 // F8: point 1's conditions without the address (a T1-like row: this is the row the I/O-T1 snoop counts)
  output reg row_new,          // this row was produced by a clock edge (not a stop row)
  output reg prev_io,          // the previous non-stop row had IORQ
  output cen                   // the CPU's clock enable for the edge that ends this tick
`ifdef TRACE_BENCH
  , input stop_ov_en, input stop_ov
`endif
);
  reg [2:0] held_left;         // held edges still to come after the one being decided
  reg [1:0] ds; reg [11:0] dh;  // F9: ds 1 = R2 running, 2 = R3 running, 3 = held (dh edges still to hold after the first)
  reg prev_mem;                // the previous non-stop row had MREQ without RFSH
  wire edge_tick = tick && ph == 3'd7;
  wire in_area = (line >= 9'd40) && (line <= 9'd231) && (lt >= 8'd31) && (lt <= 8'd158);
  wire [2:0] pidx = lt[2:0] + 3'd1;                                       // (lt + 1) & 7
  wire [2:0] nstop = (in_area && pidx < 3'd6) ? 3'd6 - pidx : 3'd0;       // [6,5,4,3,2,1,0,0][(lt+1)&7]
  wire elig_c = mreq_n && iorq_n && rfsh_n && !prev_io && !prev_mem && intack_n;
  assign elig = row_new && elig_c;
  wire point1 = a_hi == 2'b01 && elig_c && !nodelay1 && !fast_c;
  wire point2 = !iorq_n && m1_n && !prev_io && !nodelay;
  wire point = row_new && (point1 || point2) && nstop != 3'd0;
  wire hold_stop = !row_new && held_left != 3'd0;      // inside a stop: hold until the count is used up
  wire dma_first = ds == 2'd2 && row_new && dma_hv;                   // the edge that ends R3: the hold begins
  wire dma_stop  = ds == 2'd3;                                         // inside the hold: every edge is held until dh runs out
  wire hold_now = point || hold_stop || dma_first || (dma_stop && dh != 12'd0);
`ifdef TRACE_BENCH
  wire give = stop_ov_en ? !stop_ov : !hold_now;
`else
  wire give = !hold_now;
`endif
  assign cen = edge_tick && give;
  always @(posedge clk) begin
    if (rst) begin ds <= 2'd0; dh <= 12'd0; end
    else if (tick && dma_go) ds <= 2'd1;
    else if (edge_tick) begin
      if (ds == 2'd1 && row_new) ds <= 2'd2;
      else if (ds == 2'd2 && row_new) begin if (dma_hv) begin ds <= 2'd3; `ifdef PLANT_HOLD_SHORT
 dh <= dma_h - 12'd2;           // planted fault (bench only): the hold one T-state short
`else
 dh <= dma_h - 12'd1;
`endif
 end else ds <= 2'd0; end
      else if (ds == 2'd3) begin if (dh != 12'd0) dh <= dh - 12'd1; else ds <= 2'd0; end
    end
    if (rst) begin held_left <= 3'd0; row_new <= 1'b1; prev_io <= 1'b0; prev_mem <= 1'b0; end
    else if (edge_tick) begin
      row_new <= give;
      if (point) held_left <= nstop - 3'd1;
      else if (held_left != 3'd0) held_left <= held_left - 3'd1;
      if (row_new) begin prev_io <= !iorq_n; prev_mem <= !mreq_n && rfsh_n; end
    end
  end
endmodule
