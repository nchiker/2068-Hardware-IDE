// Ours (F10 part 3), MIT. The CPU's T-state generator (fpga/F10_BRIEF.md 2.2; F-95): the speed in effect, the length of the T-state, and the three strobes that replace the video phase for every CPU-side event.
// clk_mach with the clock enable `tick` (a master tick of 28.224 MHz). A T-state of speed e lasts L = 8 >> e ticks (1x 8, 2x 4, 4x 2), as core/clock.js. The speed is decided in the FIRST tick of every T-state, combinationally,
// from what holds then: the setting ($08, written from R2 of the OUT: wr08), the ceiling, the tape, and the slow door's flag. JS (core/bus.js applyClock, retag, effective): base = tape ? 0 : min(setting, ceiling);
// gate = base != 0; eff = (gate && slow) ? 0 : base. The slow door retags in the first tick of an opcode fetch's T1 (t1 with cyc1 = 11): slow <= gate ? tag : 0. The tape is sampled in the same tick (D-F10-3).
// A change TO 1x rounds the tick up to a multiple of 8 (JS setDiv): a T-state that starts at 1x after a T-state that was not 1x lasts 8 + ((8 - ph) mod 8) ticks (al = 1), ending on a phase-7 tick; a change up waits for nothing.
// Outputs: c_first (the T-state's first tick), c_take (the tick that replaces phase 6: ctr = 1), c_last (the tick that replaces phase 7: ctr = 0; the CPU's clock enable unless a stop holds it). A stop (ts_contend) keeps
// ctr at 0: the next T-state begins in the tick after the clock enable `ce` is given. With the ceiling at 1x every T-state starts at phase 0: c_first, c_take, c_last are exactly phases 0, 6, 7 (the 1x equivalence).
// The 8x code (e = 3, L = 1) is decoded under TOP = 3 only (F-108): c_take = c_first = c_last (W3: the board's top is 3; every user of the three strobes holds in one tick: fpga/MEMORY_WAIT_DESIGN.md 3.6).
// FPGA: 12 flops (setting 2, eff 2, slow 1, ctr 4, al 1, tape 1, first 1), a 2-bit minimum, a 4-bit decrement, five address-range compares. Not measured: fpga/figures/budget-by-module.md.
module ts_speed #(parameter TOP = 2, SC_TOP = 3)(     // SC_TOP (W1, 3.4): the top speed code while an SCLD 2 mode 1-6 is on (3: no cap). For finding faults, not a fallback to ship
  input  clk, input tick, input rst,
  input  startup,                       // the start-up door: setting <= ceiling (JS hwregs.reset), seen in the same T1
  input  [1:0] ceil,
  input  wr08, input [7:0] wv,          // a $08 write: one tick, R2's first tick; wv = the byte
  input  setw, input [1:0] setv,        // developer frame 8C: ceiling and setting both become s (the ceiling is in ts_romctl; this is the setting)
  input  tape,                          // the tape player plays
  input  sc_on,                         // an SCLD 2 mode other than 0: the speed in effect is at most SC_TOP ($08 still reads the wanted speed). Tie 0: stock
  input  visit,                         // storage S2: the hidden map is in: the board's top speed whatever $08, $09, the tape and the slow door say. Tie 0: stock
  input  t1, input [1:0] cyc1,          // T1 (TState = 1) and the cycle kind in it (T80 patch 0003): 11 fetch, 01 read, 10 write, 00 other
  input  tag,                           // the fetch address is in a slow-door range (ts_mem's HOME / EXROM flags and constant compares)
  input  [2:0] ph,                      // the video phase of this tick
  input  ce,                            // the CPU's clock enable is given this tick (ts_contend)
  output c_first, output c_take, output c_last,
  output [1:0] eff,                     // the speed of the T-state running (this tick included)
  output [1:0] base,                    // $08's code: 0 while the tape plays, else min(setting, ceiling) (JS speedCode(bus.base))
  output [1:0] setting,
  output al,                            // this T-state is a 1x entry
  output slow_entry,                    // one tick: the slow door took the speed from base to 1x (a tagged fetch with gate on)
  output reg slow_q                     // the slow door's flag
`ifdef TRACE_BENCH
  , input pl_en, input [2:0] pl_ph      // bench only: a snapshot starts in the middle of a 1x T-state, pl_ph = the next tick's phase (ctr = the ticks left in it)
`endif
);
  reg [1:0] set_r, eff_r; reg [3:0] ctr; reg al_r, first, tape_s;
  localparam [1:0] TOPL = TOP;
  wire [1:0] cl = (ceil > TOPL) ? TOPL : ceil;
  wire fetch1 = first && t1 && cyc1 == 2'b11;
`ifdef PLANT_SPD_TAPE1X
  wire tape_n = 1'b0;                                                             // planted fault (bench only): the tape does not force 1x
`else
  wire tape_n = fetch1 ? tape : tape_s;
`endif
`ifdef PLANT_SPD_08R3
  reg wr_p = 1'b0; reg [7:0] wv_p = 8'd0;                                          // planted fault (bench only): the $08 write acts from R3 (the first tick of the next T-state), not from R2
  always @(posedge clk) begin if (wr08) begin wr_p <= 1'b1; wv_p <= wv; end else if (wr_p && tick && first) wr_p <= 1'b0; end
  wire wr08_i = wr_p && first; wire [7:0] wv_i = wv_p;
`else
  wire wr08_i = wr08; wire [7:0] wv_i = wv;
`endif
  wire [1:0] wc = (wv_i[7:2] != 6'd0 || wv_i[1:0] == 2'd3) ? 2'd3 : wv_i[1:0];       // SPEEDS[min(v, 3)]
`ifdef PLANT_SPD_STARTLATE
  reg startup_q = 1'b0; always @(posedge clk) startup_q <= startup;                // planted fault (bench only): the start-up door's setting registered, acting one tick late
  wire startup_i = startup_q;
`else
  wire startup_i = startup;
`endif
  wire [1:0] set_n = startup_i ? cl : wr08_i ? wc : set_r;
`ifdef PLANT_SPD_NOCLAMP
  wire [1:0] sm = set_n;                                                          // planted fault (bench only): the ceiling clamp left out of the setting
`else
  wire [1:0] sm = (set_n < cl) ? set_n : cl;
`endif
  assign base = tape_n ? 2'd0 : sm;
  wire gate = base != 2'd0;
  wire slow_n = fetch1 ? (gate && tag) : (gate ? slow_q : 1'b0);
  localparam [1:0] SCL = SC_TOP;
  wire [1:0] capped = (sc_on && base > SCL) ? SCL : base;
  wire [1:0] top_v = (sc_on && TOPL > SCL) ? SCL : TOPL;
  wire [1:0] e = visit ? top_v : (gate && slow_n) ? 2'd0 : capped;
  wire entry = (e == 2'd0) && (eff_r != 2'd0);
`ifdef PLANT_SPD_NOAL
  wire [3:0] ent_l = 4'd7;                                                        // planted fault (bench only): no 1x-entry alignment, the T-state is 8 ticks whatever the phase
`else
  wire [3:0] ent_l = 4'd7 + {1'b0, (3'd0 - ph)};
`endif
  wire [3:0] lm1 = (e == 2'd0) ? (entry ? ent_l : 4'd7) : (e == 2'd1) ? 4'd3 : (e == 2'd2) ? 4'd1 : 4'd0;
`ifdef PLANT_SPD_CTR
  wire [3:0] ctr_e = first ? lm1 + 4'd1 : ctr;                                    // planted fault (bench only): ctr loaded with L instead of L - 1 (every T-state one tick long)
`else
  wire [3:0] ctr_e = first ? lm1 : ctr;
`endif
  assign c_first = tick && first;
  assign c_last = tick && ctr_e == 4'd0;
  assign c_take = tick && (ctr_e == 4'd1 || (TOPL == 2'd3 && first && e == 2'd3));
  assign eff = first ? e : eff_r;
  assign al = first ? entry : al_r;
  assign setting = set_r;
  assign slow_entry = c_first && fetch1 && gate && slow_n && eff_r != 2'd0;
  always @(posedge clk) begin
`ifdef TRACE_BENCH
    if (pl_en) begin ctr <= (cl == 2'd0) ? 4'd7 - {1'b0, pl_ph} : 4'd0; first <= 1'b0; eff_r <= 2'd0; al_r <= 1'b0; set_r <= cl; slow_q <= 1'b0; tape_s <= 1'b0; end
    else
`endif
    if (rst) begin set_r <= cl; eff_r <= 2'd0; ctr <= 4'd0; al_r <= 1'b0; first <= 1'b0; tape_s <= 1'b0; slow_q <= 1'b0; end
    else begin
      if (setw) set_r <= setv; else if (startup || (tick && first)) set_r <= set_n;
      if (tick) begin
        ctr <= (ctr_e == 4'd0) ? 4'd0 : ctr_e - 4'd1;
        first <= ce;
        if (first) begin eff_r <= e; al_r <= entry; slow_q <= slow_n; tape_s <= tape_n; end
      end
    end
  end
endmodule
