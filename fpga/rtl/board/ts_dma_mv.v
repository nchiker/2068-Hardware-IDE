// Ours (F9 part 4b), MIT. The DMA's movers (F9_BRIEF.md 2.3, F-83, F9_MOVERS_PLAN.md changed by the builder, see fpga/figures/f9-memory-dma.md): copies one piece (up to 4,096 bytes) byte by byte at the machine clock.
// clk_mach only. It replaces the plan's "source word cache, 4:1 byte-lane shifter and display FIFO" by a byte-serial datapath that is cheaper and keeps the same times:
//   - SOURCE: SDRAM (place 0 $8000-$FFFF = bank 0 offset addr - $8000, place 1 = bank 3): word reads in the CPU's phase-0 slot (d_rd), the word held in `cw`, one byte lane a clock; the next word is read ahead and waits in the port's d_q.
//     Video memory (place 2, R3b) is SDRAM too: bank 1, byte $100000 + address. A go that touches it first waits until the drawing engine is free (vw: the movers start, then stand still; the hold waits for them).
//     Display RAM (place 0 $4000-$7FFF): a byte through port A (dp_use, one clock for the address, the byte in dp_q the next clock). A fill: the byte desc[1].
//   - TARGET: SDRAM: the bytes go into the lanes of `ow` (any order, up or down), the word moves to `wq` when complete (or at the piece's last byte) and is written in the CPU's phase-6 slot (d_wr, a mask of the lanes written).
//     Display RAM: the byte is written through port A at exactly t0 + D + 4k (t0 = the go's tick, k = the go index of the byte, D = 24, F-84): `due` counts the clocks to the next display byte (+4 for every byte moved, -1 a clock).
//   - ORDER: up, or down (same place, target > source, target < source + length: from the top byte, as core/dma.js): the address counters sa, ta count by byte, +1 or -1; a piece goes on where the last one stopped.
// An overlapping copy reads each byte before a write can reach it (the stream is at most a word ahead of the writes; see the brief's note in the FPGA note).
// FPGA: two 21-bit up/down counters, a 13-bit byte counter, a 15-bit clock counter, 3 words of flip-flops, a 4:1 byte multiplexer, a few comparators; no RAM.
module ts_dma_mv (
  input clk, input clr, input tick, input [2:0] ph,
  input go_t,                                             // one tick: phase 0 of R2 of a go (the time origin t0)
  input cap_t, input cap_s, input [24:0] sum,             // the front's adder: target + length valid while cap_t, source + length while cap_s
  input start, input newt, input [12:0] n, input abort,   // start: one tick, the piece of n bytes (1..4096); newt: a new transfer (the counters are loaded from the descriptor)
  input eng_busy,                                         // R3b: the drawing engine is busy
  input sc_on,                                            // connected stage (SC8, as amended by F-212): an SCLD 2 mode is on. Only for the late flag: with the stock picture off (every mode that hides it takes the display's own path), a late byte for a display-RAM target in fast mode is not an error
  input fast, input fast8, input d_busy, output [1:0] d_mode,         // fast8 (W3): the go ran at 8x.  F10 (F-98): the CPU runs above 1x at the go (jobs on any tick, display bytes at t0 + 8 + 4k); d_busy: the port holds a DMA job; d_mode: to the port (fast, smp piece)
  input [7:0] sp, input [7:0] tp, input [20:0] source, input [20:0] target, input [7:0] fv,
  output busy, output left, output reg late, output reg bad,         // left (W1): busy with something a CPU read still has to wait for above 1x (see the assignment)           // late: a display byte could not land at its time (must stay 0); bad: a read's word was not there (must stay 0)
  output d_rd, output d_wr, output [1:0] d_bank, output [20:0] d_addr, output [31:0] d_wword, output [3:0] d_wmask,
  input [31:0] d_q, input d_ok, input slot_want,
  output dp_use, output dp_we, output [13:0] dp_addr, output [7:0] dp_din, input [7:0] dp_q
);
`ifdef PLANT_DMA_D32
  localparam [14:0] D_LOAD = 15'd31;                      // planted fault (bench only): the display bytes land one T-state (8 clocks) late (D = 32); one clock late (D = 25) is below the picture's 8-tick groups (F-91 measured, part 4b)
`else
  localparam [14:0] D_LOAD = 15'd23;                      // due after the go's tick: 23 at clock 1, 0 at clock 24 = D
`endif
`ifdef PLANT_SPD_D24
  localparam [14:0] D_FAST = 15'd23;                     // planted fault (bench only): D = 24 above 1x (the display bytes land 16 ticks late)
`else
  localparam [14:0] D_FAST = 15'd7; 
`endif
 //                      // F10 (F-98): above 1x a display byte lands at t0 + 8 + 4k (JS's time, F-92 (6)); 1x keeps D = 24 (D-F9-3)
  localparam [1:0] S_IDLE = 2'd0, S_PRE = 2'd1, S_INIT = 2'd2, S_RUN = 2'd3;
  reg [1:0] st; reg down, dpre;
  reg [20:0] sa, ta, ssum, tsum; reg [12:0] nb; reg [14:0] due; reg [18:0] ra, wad, wqad;
  reg sf8; reg sf, smp, rseen0, pre_rd, aok, aok_v; reg [1:0] jw, oc;                     // F10: sf the go ran above 1x; smp: the piece is under 16 bytes (the refresh waits); rseen0: the read in flight has been seen not ready; jw: ticks since the last job was issued
  reg vw = 1'b0;                                          // waiting for the engine
`ifdef VERILATOR
  reg [31:0] nw_chk = 32'd0;     // bench only: the word as it arrived; it must still be in d_q when `cw` takes it
`endif
  // a short piece that waits for the engine does not hold back the port's slot jobs (the refresh, the engine): the engine could never finish
`ifdef PLANT_DMAVW
  assign d_mode = {sf && smp && st != S_IDLE, sf && st != S_IDLE};            // planted fault (bench only): a waiting short piece holds the engine back
`else
  assign d_mode = {sf && smp && st != S_IDLE && !vw, sf && st != S_IDLE};
`endif
  wire jfree = sf && jw == 2'd0 && !d_busy;
  reg [31:0] cw, wq; reg [7:0] l0, l1, l2, l3; reg [3:0] om, wm; reg cwv, nwf, rinfl, dv, owf, wqf; reg [1:0] nrd;
  wire fill = sp == 8'd4, s0 = sp == 8'd0, s1 = sp == 8'd1, t1 = tp == 8'd1, s2 = sp == 8'd2, t2 = tp == 8'd2;
  wire s_sd = s0 || s1 || s2;                             // the source is SDRAM (display RAM aside)
`ifdef PLANT_DMAFREE
  wire vid_wait = 1'b0;                                   // planted fault (bench only): a video go does not wait for the engine
`else
  wire vid_wait = (s2 || t2) && eng_busy;
`endif
  wire [31:0] ow = {l3, l2, l1, l0};
  assign busy = st != S_IDLE;
  wire run = st == S_RUN;
  // ---- the direction and the start (at S_L of the front, clock 5 of a new transfer)
  wire same = sp == tp && !fill && s_sd;
  wire down_c = same && target > source && target < ssum;
  // ---- this byte: where from, where to
  wire s_is_d = s0 && !sa[15];                            // the next source byte is display RAM
  wire tdisp = tp == 8'd0 && !ta[15];                     // the next target byte is display RAM
  wire [1:0] sl = sa[1:0], tl = ta[1:0];
  wire [7:0] cb = sl == 2'd0 ? cw[7:0] : sl == 2'd1 ? cw[15:8] : sl == 2'd2 ? cw[23:16] : cw[31:24];
  wire s_ok = fill || dv || (!s_is_d && cwv);
  wire t_ok = tdisp ? (due == 15'd0) : !owf;
  wire cs = run && nb != 13'd0 && s_ok && t_ok;           // one byte moves this clock
  // W1: the DMA hold's guard above 1x: a word not yet issued to the port, or bytes not yet moved. Not counted: busy's last tick with everything issued (the port sends it before any CPU read), and the
  // piece's last byte when it goes to the display RAM: it lands at its own fixed time (late says if not), one tick after the hold, before a CPU read can take it (fpga-wait: f10-wgo).
  // W3 (8x): the hold ends two ticks after JS's grid at the nearest, and the CPU reads the display RAM one tick after that, so the last display byte may not be left to land later: it counts until the tick that writes it (cs)
`ifdef PLANT_8X_LASTBYTE
  assign left = busy && (vw || owf || wqf || nb[12:1] != 12'd0 || (nb[0] && !tdisp));      // planted fault (bench only): at 8x the last display byte is not waited for either
`else
  assign left = busy && (vw || owf || wqf || nb[12:1] != 12'd0 || (nb[0] && (!tdisp || (sf8 && !cs))));
`endif
  wire [7:0] sb = fill ? fv : dv ? dp_q : cb;
  wire sd_src = !fill && !dv;                             // this byte comes from `cw` (SDRAM)
  wire swrap = down ? sl == 2'd0 : sl == 2'd3;
  // a display source: the read of the next byte, one clock before it moves (a_q is valid for this one clock only)
  wire issue_d = run && !fill && s_is_d && !dv && (nb != 13'd0) && (tdisp ? due == 15'd1 : !owf);
  // ---- SDRAM source words: read ahead while bytes remain beyond the word in hand
  wire [2:0] lanes_left = down ? {1'b0, sl} + 3'd1 : 3'd4 - {1'b0, sl};
  wire more_w = !cwv ? (nb != 13'd0) : (nb[12:3] != 10'd0 || nb[2:0] > lanes_left);
  wire gives_way = !tdisp;                                // a read for a display-RAM target keeps the lab's time (it does not give way), in every mode (F-212)
`ifdef PLANT_SPD_REFDEF
  wire pace_skip = slot_want && nrd[1] && gives_way;               // planted fault (bench only): a short piece gives way to the refresh as at 1x
`else
  wire pace_skip = slot_want && nrd[1] && gives_way && !(sf && smp); 
`endif
 //        // a read is left out for the refresh or the tape, except the first two and while display bytes are paced
  // F10 (F-98): above 1x the first word is read in the start tick itself (t0 + 1): its address from the descriptor (a new transfer) or from the counters (a piece that goes on)
  wire down_i = !newt && down;
  wire [20:0] sa_i = newt ? source : sa;
  wire [18:0] ra_i = (s0 && !sa_i[15] && !down_i) ? 19'h2000 : sa_i[20:2];
  wire first_rd = tick && start && st == S_IDLE && sf && !(newt && down_c) && !fill && s_sd && n != 13'd0 && !abort && !vid_wait;
  wire arr_s = sf && aok_v && (d_ok != aok);                    // above 1x a word arrives as a toggle of d_ok (the port, F-98); up to two reads are in flight
  wire [3:0] bA = (nrd == 2'd1) ? (down ? {2'b00, sa[1:0]} + 4'd1 : 4'd4 - {2'b00, sa[1:0]}) : 4'd4;   // above 1x: the bytes the word in flight carries (the first word is partial)
  wire more2 = nb > {9'd0, bA};                                                                   // a second word is needed past the one in flight
`ifdef PLANT_DMA_NWF
  wire nwf_rd = 1'b0;                                       // planted fault (bench only): a read is issued while the next word waits in the port's d_q (the bench check below must fire)
`else
  wire nwf_rd = nwf;
`endif
  wire rd_c = run && !vw && !fill && s_sd && (sf ? (oc == 2'd0 ? more_w : (oc == 2'd1 && !cwv && !nwf_rd && more2)) : (!rinfl && more_w)) && !nwf_rd && !pace_skip;
  wire wr_ready = (wqf || owf) && !rinfl;                   // above 1x: a word to write (a write goes first: one job at a time, never a read and a write in one tick)
  wire rd_now = tick && (sf ? (jfree && !wr_ready) : ph == 3'd0) && rd_c;
  assign d_rd = rd_now || first_rd;
  wire wr_now = tick && (sf ? (wr_ready && jfree) : (wqf && ph == 3'd6));
  wire wsrc_ow = sf && !wqf;                              // above 1x a word that is complete goes to the port straight from `ow`, not through `wq`
  assign d_wr = wr_now;
  wire [18:0] wa_sel = wsrc_ow ? wad : wqad, ra_sel = first_rd ? ra_i : ra;
  assign d_bank = wr_now ? (t1 ? 2'd3 : t2 ? 2'd1 : 2'd0) : (s1 ? 2'd3 : s2 ? 2'd1 : 2'd0);
  assign d_addr = wr_now ? (t1 ? {wa_sel, 2'b00} : t2 ? {2'b10, wa_sel[16:0], 2'b00} : {6'd0, wa_sel[12:0], 2'b00})
    : (s1 ? {ra_sel, 2'b00} : s2 ? {2'b10, ra_sel[16:0], 2'b00} : {6'd0, ra_sel[12:0], 2'b00});
  assign d_wword = wsrc_ow ? ow : wq; assign d_wmask = wsrc_ow ? om : wm;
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
    sf <= 1'b0; sf8 <= 1'b0; smp <= 1'b0; rseen0 <= 1'b0; jw <= 2'd0; pre_rd <= 1'b0; oc <= 2'd0; aok <= 1'b0; aok_v <= 1'b0; vw <= 1'b0;
    sa <= 21'd0; ta <= 21'd0; ssum <= 21'd0; tsum <= 21'd0; ra <= 19'd0; wad <= 19'd0; wqad <= 19'd0; cw <= 32'd0; wq <= 32'd0; l0 <= 8'd0; l1 <= 8'd0; l2 <= 8'd0; l3 <= 8'd0;
  end else if (tick) begin
    // the time origin and the clock count to the next display byte
    if (jw != 2'd0) jw <= jw - 2'd1;
    if (go_t) begin due <= fast ? D_FAST : D_LOAD; sf <= fast; sf8 <= fast8; end
`ifdef PLANT_WAIT_LASTLATE
    else if (cs) due <= due + (nb == 13'd2 && tdisp ? 15'd19 : 15'd3);       // planted fault (bench only): a piece's last display byte lands 16 ticks late, which the hold above 1x does not wait for
`else
    else if (cs) due <= due + 15'd3;
`endif
    else if (due != 15'd0) due <= due - 15'd1;
    if (cap_t) tsum <= sum[20:0];
    if (cap_s) ssum <= sum[20:0];
    if (abort) begin st <= S_IDLE; cwv <= 1'b0; nwf <= 1'b0; rinfl <= 1'b0; dv <= 1'b0; owf <= 1'b0; wqf <= 1'b0; om <= 4'd0; nb <= 13'd0; oc <= 2'd0; vw <= 1'b0; end
    // a video go waits for the engine; when it is free the display bytes are due from now, as from a go
    else if (vw) begin if (!vid_wait) begin vw <= 1'b0; due <= sf ? D_FAST : D_LOAD; end end
    else case (st)
      S_IDLE: if (start) begin
        nb <= n; cwv <= 1'b0; nwf <= 1'b0; rinfl <= 1'b0; dv <= 1'b0; owf <= 1'b0; wqf <= 1'b0; om <= 4'd0; nrd <= 2'd0; smp <= n < 13'd16; st <= (sf && !(newt && down_c)) ? S_INIT : S_PRE;
        dpre <= newt && down_c;
        vw <= vid_wait;
        aok_v <= 1'b0; oc <= first_rd ? 2'd1 : 2'd0;
        if (first_rd) begin rinfl <= 1'b1; rseen0 <= 1'b0; ra <= ra_i + (down_i ? 19'h7FFFF : 19'd1); jw <= 2'd1; nrd <= 2'd1; pre_rd <= 1'b1; end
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
        if (!pre_rd) ra <= (s0 && !sa[15] && !down) ? 19'h2000 : sa[20:2];        // place 0 from the display file: the first SDRAM word is $8000 (above 1x the first read was issued in the start tick: ra is already the next word)
        pre_rd <= 1'b0;
        st <= S_RUN;
      end
      default: begin
        // the word that was read arrives in phase 6 of its T-state
        if (sf && !aok_v) begin aok <= d_ok; aok_v <= 1'b1; end
        if (sf ? arr_s : (rinfl && ph == 3'd6)) begin
          if (sf && !cwv && !nwf) begin cw <= d_q; cwv <= 1'b1; end      // above 1x a word that finds `cw` empty goes straight into it
          else begin                                     // the next word waits in the port's d_q: no read is issued while nwf, so d_q stays
            nwf <= 1'b1;
`ifdef VERILATOR
            nw_chk <= d_q;
`endif
          end
          if (sf) begin aok <= d_ok; oc <= oc - 2'd1 + (rd_now ? 2'd1 : 2'd0); rinfl <= (oc > 2'd1) || rd_now; end else begin rinfl <= 1'b0; if (!d_ok) bad <= 1'b1; end
        end
        if (rinfl && !d_ok) rseen0 <= 1'b1;
        if (rd_now) begin rinfl <= 1'b1; rseen0 <= 1'b0; if (sf && !arr_s) oc <= oc + 2'd1; ra <= ra + dlt[18:0]; jw <= 2'd1; if (nrd != 2'd3) nrd <= nrd + 2'd1; end
        if (!cwv && nwf) begin
          cw <= d_q; cwv <= 1'b1; nwf <= 1'b0;
`ifdef VERILATOR
          if (nw_chk !== d_q) $fatal(1, "ts_dma_mv: d_q changed while the next word waited in it: %h then %h", nw_chk, d_q);`endif
        end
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
        if (owf && !wqf && !(wr_now && wsrc_ow)) begin wq <= ow; wm <= om; wqad <= wad; wqf <= 1'b1; owf <= 1'b0; om <= 4'd0; end
        if (wr_now) begin if (wsrc_ow) begin owf <= 1'b0; om <= 4'd0; end else wqf <= 1'b0; jw <= 2'd1; end
        if (nb == 13'd0 && !owf && !wqf && !dv) st <= S_IDLE;
        if (run && tdisp && !(sc_on && sf) && nb != 13'd0 && due == 15'd0 && !cs) late <= 1'b1;
      end
    endcase
  end
endmodule
