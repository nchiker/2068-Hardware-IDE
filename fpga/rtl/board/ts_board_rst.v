// Ours (F5 part 6), MIT. The crystal's side of the board's start and reset (F-43, brief 4.2): the clock check, the run register, S1 and the readings of the report.
// - One gate of GATE crystal clocks (ts_gate, one second on the board), three ts_fcount (clk_mach, clk_ms, clk_pix against the crystal); one clock after rd (mid-way in the low time after the gate, when the counts are still)
//   the check: chk_ok = both rPLLs locked (continuously since the last start) and the machine's count inside [CLO, CHI] (28,195,776 to 28,252,224 for a one-second gate: 28.224 MHz +-0.1%).
//   run is set by the first passing check and never cleared (later bad counts and lock losses are reported, not acted on); led_bad is lit while the latest check is bad, from the first check on.
// - S1 (s1, either polarity): its level at the moment run is first set is the idle level; a level different from idle for DEB crystal clocks (20 ms) is a press, and the release makes one reset: s1_rst, high for
//   HOLD crystal clocks (1 ms), crosses into clk_mach through two registers in ts_top. Presses before run are ignored. F7 (2.6): the press is counted up to LONG clocks (2 s); a release after LONG or more makes s1_menu
//   (a HOLD-clock level, the menu entry) and no reset, one from DEB to under LONG the reset and no menu.
// - resets: how many times the machine's own reset (mrst_m, from clk_mach, two registers in here) has risen after run was set (S1 and the developer's reset frame both come through it); secs: reads of the check (seconds).
// - lostA, lostB: lock losses after a lock (ts_lost), lock_now_a/b: the levels.
// Outputs hz_*: the counts of the last gate (Hz with the one-second gate), start/rd: the gate's pulses (the report begins at rd), gate: the gate level (ts_stats in clk_mach takes its fall as the second's end).
// FPGA: three 30-bit counters, a gate counter, a few comparators, the debounce counter: about 250 cells, no block RAM (guess; the clock tests ran the same three counters, V).
module ts_board_rst #(parameter GATE=27000000, LOW=1000, CLO=28195776, CHI=28252224, DEB=540000, HOLD=27000, LONG=54000000)(
  input clk27, input lock_a, input lock_b, input clk_ms, input clk_mach, input clk_pix, input s1, input mrst_m,
  output reg run, output reg chk_valid, output reg chk_ok, output led_bad, output reg s1_rst, output reg s1_menu,
  output [29:0] hz_m, output [29:0] hz_i, output [29:0] hz_p, output gate, output rd, output start,
  output [13:0] lost_a, output [13:0] lost_b, output now_a, output now_b, output reg [15:0] resets, output reg [19:0] secs, output chk_pulse, output mrst_s);
  ts_gate #(GATE, LOW) u_gate(.clk(clk27), .gate(gate), .rd(rd), .start(start));
  ts_fcount u_fm(.clk_ref(clk27), .gate(gate), .rd(rd), .clk_m(clk_mach), .val(hz_m));
  ts_fcount u_fi(.clk_ref(clk27), .gate(gate), .rd(rd), .clk_m(clk_ms), .val(hz_i));
  ts_fcount u_fp(.clk_ref(clk27), .gate(gate), .rd(rd), .clk_m(clk_pix), .val(hz_p));
  ts_lost u_la(.clk(clk27), .lock(lock_a), .lost(lost_a), .now(now_a));
  ts_lost u_lb(.clk(clk27), .lock(lock_b), .lost(lost_b), .now(now_b));
  // the locks held for the whole gate: cleared when either is low, set again at each start
  reg held = 1'b0;
  reg s1a = 1'b0, s1b = 1'b0, idle = 1'b0; reg [25:0] db = 26'd0; reg [15:0] hold = 16'd0, mhold = 16'd0;
  reg m1 = 1'b0, m2 = 1'b0, mprev = 1'b0; reg rd_d = 1'b0;         // the counts are copied into hz_* at rd: they are new one clock later
  initial begin s1_menu = 1'b0; run = 1'b0; chk_valid = 1'b0; chk_ok = 1'b0; s1_rst = 1'b0; resets = 16'd0; secs = 20'd0; end
  assign chk_pulse = rd_d; assign mrst_s = m2;       // chk_pulse: one clock, the check has just been evaluated (the report starts); mrst_s: the machine's reset seen in this domain
  assign led_bad = chk_valid && !chk_ok;
  wire in_range = hz_m >= CLO && hz_m <= CHI;
  always @(posedge clk27) begin
    if (start) held <= now_a && now_b; else if (!now_a || !now_b) held <= 1'b0;
    rd_d <= rd;
    if (rd_d) begin
      chk_valid <= 1'b1; chk_ok <= held && now_a && now_b && in_range;
      if (secs != 20'd999999) secs <= secs + 20'd1;
      if (!run && held && now_a && now_b && in_range) begin run <= 1'b1; idle <= s1b; end
    end
    // S1
    s1a <= s1; s1b <= s1a;
    if (!run) db <= 26'd0;
    else if (s1b != idle) begin if (db != LONG) db <= db + 26'd1; end
    else begin
      db <= 26'd0;
      if (db >= LONG) mhold <= HOLD;                               // released after a long press: the menu, no reset
      else if (db >= DEB) hold <= HOLD;                            // released after a press: one reset
    end
    if (hold != 16'd0) begin hold <= hold - 16'd1; s1_rst <= 1'b1; end else s1_rst <= 1'b0;
    if (mhold != 16'd0) begin mhold <= mhold - 16'd1; s1_menu <= 1'b1; end else s1_menu <= 1'b0;
    // the machine's resets after run
    m1 <= mrst_m; m2 <= m1; mprev <= m2;
    if (run && m2 && !mprev && resets != 16'd9999) resets <= resets + 16'd1;
  end
endmodule
