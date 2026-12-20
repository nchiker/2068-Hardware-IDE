// Ours (F9 part 4b), MIT. The DMA's movers (F9_BRIEF.md 2.3, F-83, F9_MOVERS_PLAN.md changed by the builder, see fpga/figures/f9-memory-dma.md): copies one piece (up to 4,096 bytes) byte by byte at the machine clock.
// clk_mach only. It replaces the plan's "source word cache, 4:1 byte-lane shifter and display FIFO" by a byte-serial datapath that is cheaper and keeps the same times:
//   - SOURCE: SDRAM (place 0 $8000-$FFFF = bank 0 offset addr - $8000, place 1 = bank 3): word reads in the CPU's phase-0 slot (d_rd), the word held in `cw`, one byte lane a clock; the next word is read ahead into `nw`.
//     Display RAM (place 0 $4000-$7FFF): a byte through port A (dp_use, one clock for the address, the byte in dp_q the next clock). A fill: the byte desc[1].
//   - TARGET: SDRAM: the bytes go into the lanes of `ow` (any order, up or down), the word moves to `wq` when complete (or at the piece's last byte) and is written in the CPU's phase-6 slot (d_wr, a mask of the lanes written).
//     Display RAM: the byte is written through port A at exactly t0 + D + 4k (t0 = the go's tick, k = the go index of the byte, D = 24, F-84): `due` counts the clocks to the next display byte (+4 for every byte moved, -1 a clock).
//   - ORDER: up, or down (same place, target > source, target < source + length: from the top byte, as core/dma.js): the address counters sa, ta count by byte, +1 or -1; a piece goes on where the last one stopped.
// An overlapping copy reads each byte before a write can reach it (the stream is at most a word ahead of the writes; see the brief's note in the FPGA note).
// FPGA: two 21-bit up/down counters, a 13-bit byte counter, a 15-bit clock counter, 4 words of flip-flops, a 4:1 byte multiplexer, a few comparators; no RAM.
module ts_dma_mv (
  input clk, input clr, input tick, input [2:0] ph,
  input go_t,                                             // one tick: phase 0 of R2 of a go (the time origin t0)
  input cap_t, input cap_s, input [24:0] sum,             // the front's adder: target + length valid while cap_t, source + length while cap_s
  input start, input newt, input [12:0] n, input abort,   // start: one tick, the piece of n bytes (1..4096); newt: a new transfer (the counters are loaded from the descriptor)
  input [7:0] sp, input [7:0] tp, input [20:0] source, input [20:0] target, input [7:0] fv,
  output busy, output reg late, output reg bad,           // late: a display byte could not land at its time (must stay 0); bad: a read's word was not there (must stay 0)
  output d_rd, output d_wr, output [1:0] d_bank, output [20:0] d_addr, output [31:0] d_wword, output [3:0] d_wmask,
  input [31:0] d_q, input d_ok, input slot_want,
  output dp_use, output dp_we, output [13:0] dp_addr, output [7:0] dp_din, input [7:0] dp_q
);
`ifdef PLANT_DMA_D32
  localparam [14:0] D_LOAD = 15'd31;                      // planted fault (bench only): the display bytes land one T-state (8 clocks) late (D = 32); one clock late (D = 25) is below the picture's 8-tick groups (F-91 measured, part 4b)
`else
  localparam [14:0] D_LOAD = 15'd23;                      // due after the go's tick: 23 at clock 1, 0 at clock 24 = D
`endif
  localparam [1:0] S_IDLE = 2'd0, S_PRE = 2'd1, S_INIT = 2'd2, S_RUN = 2'd3;
  reg [1:0] st; reg down, dpre;
  reg [20:0] sa, ta, ssum, tsum; reg [12:0] nb; reg [14:0] due; reg [18:0] ra, wad, wqad;
  reg [31:0] cw, nw, wq; reg [7:0] l0, l1, l2, l3; reg [3:0] om, wm; reg cwv, nwf, rinfl, dv, owf, wqf; reg [1:0] nrd;
  wire fill = sp == 8'd4, s0 = sp == 8'd0, s1 = sp == 8'd1, t1 = tp == 8'd1;
  wire [31:0] ow = {l3, l2, l1, l0};
  assign busy = st != S_IDLE;
  wire run = st == S_RUN;
  // ---- the direction and the start (at S_L of the front, clock 5 of a new transfer)
  wire same = sp == tp && !fill && sp[7:1] == 7'd0;
  wire down_c = same && target > source && target < ssum;
  // ---- this byte: where from, where to
  wire s_is_d = s0 && !sa[15];                            // the next source byte is display RAM
  wire tdisp = tp == 8'd0 && !ta[15];                     // the next target byte is display RAM
  wire [1:0] sl = sa[1:0], tl = ta[1:0];
  wire [7:0] cb = sl == 2'd0 ? cw[7:0] : sl == 2'd1 ? cw[15:8] : sl == 2'd2 ? cw[23:16] : cw[31:24];
  wire s_ok = fill || dv || (!s_is_d && cwv);
  wire t_ok = tdisp ? (due == 15'd0) : !owf;
  wire cs = run && nb != 13'd0 && s_ok && t_ok;           // one byte moves this clock
  wire [7:0] sb = fill ? fv : dv ? dp_q : cb;
  wire sd_src = !fill && !dv;                             // this byte comes from `cw` (SDRAM)
  wire swrap = down ? sl == 2'd0 : sl == 2'd3;
  // a display source: the read of the next byte, one clock before it moves (a_q is valid for this one clock only)
  wire issue_d = run && !fill && s_is_d && !dv && (nb != 13'd0) && (tdisp ? due == 15'd1 : !owf);
  // ---- SDRAM source words: read ahead while bytes remain beyond the word in hand
  wire [2:0] lanes_left = down ? {1'b0, sl} + 3'd1 : 3'd4 - {1'b0, sl};
  wire more_w = !cwv ? (nb != 13'd0) : (nb[12:3] != 10'd0 || nb[2:0] > lanes_left);
  wire pace_skip = slot_want && nrd[1] && !tdisp;         // a read is left out for the refresh or the tape, except the first two and while display bytes are paced
  wire rd_now = tick && ph == 3'd0 && run && !fill && sp[7:1] == 7'd0 && !rinfl && !nwf && more_w && !pace_skip;
  assign d_rd = rd_now;
  wire wr_now = tick && ph == 3'd6 && wqf;
  assign d_wr = wr_now;
  assign d_bank = wr_now ? (t1 ? 2'd3 : 2'd0) : (s1 ? 2'd3 : 2'd0);
  assign d_addr = wr_now ? (t1 ? {wqad, 2'b00} : {6'd0, wqad[12:0], 2'b00}) : (s1 ? {ra, 2'b00} : {6'd0, ra[12:0], 2'b00});
  assign d_wword = wq; assign d_wmask = wm;
  // ---- port A of the display RAM
  wire dwrite = cs && tdisp;
  assign dp_use = dwrite || issue_d;
  assign dp_we = dwrite;
  assign dp_addr = issue_d ? sa[13:0] : ta[13:0];
  assign dp_din = sb;
  wire [20:0] dlt = {{20{down}}, 1'b1};
  wire last_b = nb == 13'd1;
  always @(posedge clk) if (clr) begin
    st <= S_IDLE; down <= 1'b0; dpre <= 1'b0; cwv <= 1'b0; nwf <= 1'b0; rinfl <= 1'b0; dv <= 1'b0; owf <= 1'b0; wqf <= 1'b0; om <= 4'd0; wm <= 4'd0; nb <= 13'd0; due <= 15'd0; late <= 1'b0; bad <= 1'b0; nrd <= 2'd0;
    sa <= 21'd0; ta <= 21'd0; ssum <= 21'd0; tsum <= 21'd0; ra <= 19'd0; wad <= 19'd0; wqad <= 19'd0; cw <= 32'd0; nw <= 32'd0; wq <= 32'd0; l0 <= 8'd0; l1 <= 8'd0; l2 <= 8'd0; l3 <= 8'd0;
  end else if (tick) begin
    // the time origin and the clock count to the next display byte
    if (go_t) due <= D_LOAD;
    else if (cs) due <= due + 15'd3;
    else if (due != 15'd0) due <= due - 15'd1;
    if (cap_t) tsum <= sum[20:0];
    if (cap_s) ssum <= sum[20:0];
    if (abort) begin st <= S_IDLE; cwv <= 1'b0; nwf <= 1'b0; rinfl <= 1'b0; dv <= 1'b0; owf <= 1'b0; wqf <= 1'b0; om <= 4'd0; nb <= 13'd0; end
    else case (st)
      S_IDLE: if (start) begin
        nb <= n; cwv <= 1'b0; nwf <= 1'b0; rinfl <= 1'b0; dv <= 1'b0; owf <= 1'b0; wqf <= 1'b0; om <= 4'd0; nrd <= 2'd0; st <= S_PRE;
        dpre <= newt && down_c;
`ifdef PLANT_DMA_NODOWN
        if (newt) begin down <= 1'b0; sa <= source; ta <= target; end            // planted fault (bench only): an overlapping copy upwards always runs from the bottom
`else
        if (newt) begin down <= down_c; sa <= down_c ? ssum : source; ta <= down_c ? tsum : target; end
`endif
      end
      S_PRE: begin
        if (dpre) begin sa <= sa - 21'd1; ta <= ta - 21'd1; end
        st <= S_INIT;
      end
      S_INIT: begin
        ra <= (s0 && !sa[15] && !down) ? 19'h2000 : sa[20:2];                      // place 0 from the display file: the first SDRAM word is $8000
        st <= S_RUN;
      end
      default: begin
        // the word that was read arrives in phase 6 of its T-state
        if (rinfl && ph == 3'd6) begin nw <= d_q; nwf <= 1'b1; rinfl <= 1'b0; if (!d_ok) bad <= 1'b1; end
        if (rd_now) begin rinfl <= 1'b1; ra <= ra + dlt[18:0]; if (nrd != 2'd3) nrd <= nrd + 2'd1; end
        if (!cwv && nwf) begin cw <= nw; cwv <= 1'b1; nwf <= 1'b0; end
        if (issue_d) begin dv <= 1'b1; sa <= sa + dlt; end
        if (cs) begin
          nb <= nb - 13'd1; ta <= ta + dlt; dv <= 1'b0;
          if (sd_src) begin sa <= sa + dlt; if (swrap) cwv <= 1'b0; end
          if (!tdisp) begin
`ifdef PLANT_DMA_LANE
            case (tl + 2'd1) 2'd0: l0 <= sb; 2'd1: l1 <= sb; 2'd2: l2 <= sb; default: l3 <= sb; endcase
`else
            case (tl) 2'd0: l0 <= sb; 2'd1: l1 <= sb; 2'd2: l2 <= sb; default: l3 <= sb; endcase
`endif
            om <= (owf ? 4'd0 : om) | (4'd1 << tl); wad <= ta[20:2];
            if (down ? tl == 2'd0 : tl == 2'd3) owf <= 1'b1; else if (last_b) owf <= 1'b1;
          end
        end
        if (owf && !wqf) begin wq <= ow; wm <= om; wqad <= wad; wqf <= 1'b1; owf <= 1'b0; om <= 4'd0; end
        if (wr_now) wqf <= 1'b0;
        if (nb == 13'd0 && !owf && !wqf && !dv) st <= S_IDLE;
        if (run && tdisp && nb != 13'd0 && due == 15'd0 && !cs) late <= 1'b1;
      end
    endcase
  end
endmodule
