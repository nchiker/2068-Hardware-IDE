// Ours (F-37 clock tests), MIT.
`include "ts_modes.vh"
// The clock tests' report: tp_clk_lines makes the ten text rows from the measured values, tp_meas does the measuring and the serial report.
// vals (166 bits, top first): IN, MACH, PIX counts as 9 decimal digits each (Hz; 36 bits each), lost A and lost B as 4 digits each (16 bits each), elapsed seconds as 6 digits (24),
// lock A, lock B (1 bit each).
`define TPC_VALS 166
module tp_clk_lines #(parameter MODE=5)(input [`TPC_VALS-1:0] vals, input [23:0] frames, output [8191:0] lines);
  wire [35:0] bi = vals[165:130], bm = vals[129:94], bp = vals[93:58];
  wire [15:0] la = vals[57:42], lb = vals[41:26]; wire [23:0] sc = vals[25:2]; wire lka = vals[1], lkb = vals[0];
  function [7:0] dg(input [3:0] n); dg = 8'h30 + {4'd0, n}; endfunction
  function [7:0] hx(input [3:0] n); hx = (n < 4'd10) ? 8'h30 + {4'd0, n} : 8'h37 + {4'd0, n}; endfunction
  // nine digits of Hz as MHz with six decimals, ten characters (blanks for leading zeros): " 28.224000"
  function [79:0] mhz10(input [35:0] b);
    mhz10 = {(b[35:32] == 4'd0) ? 8'h20 : dg(b[35:32]), (b[35:32] == 4'd0 && b[31:28] == 4'd0) ? 8'h20 : dg(b[31:28]), dg(b[27:24]), 8'h2E,
             dg(b[23:20]), dg(b[19:16]), dg(b[15:12]), dg(b[11:8]), dg(b[7:4]), dg(b[3:0])};
  endfunction
  function [31:0] d4(input [15:0] v); d4 = {dg(v[15:12]), dg(v[11:8]), dg(v[7:4]), dg(v[3:0])}; endfunction
  localparam [255:0] BLANK = {32{8'h20}};
  wire [255:0] r4 = (MODE == 6) ? {"XTAL  27.000000 MHZ", {13{8'h20}}} : {"IN    ", mhz10(bi), " MHZ", {12{8'h20}}};
  wire [255:0] r5 = {"MACH  ", mhz10(bm), " MHZ", {12{8'h20}}};
  wire [255:0] r6 = {"PIX   ", mhz10(bp), " MHZ", {12{8'h20}}};
  wire [255:0] r7 = {"LOST A ", d4(la), " B ", d4(lb), " LOCK A", dg({3'b000, lka}), " B", dg({3'b000, lkb}), {3{8'h20}}};
  wire [255:0] r8 = {"ELAPSED ", dg(sc[23:20]), dg(sc[19:16]), dg(sc[15:12]), dg(sc[11:8]), dg(sc[7:4]), dg(sc[3:0]), " S", {16{8'h20}}};
  wire [255:0] r9 = {"FRAME COUNT ", hx(frames[23:20]), hx(frames[19:16]), hx(frames[15:12]), hx(frames[11:8]), hx(frames[7:4]), hx(frames[3:0]), {14{8'h20}}};
  assign lines = {`TS_L0, `TS_L1, `TS_L2, `TS_L3, r4, r5, r6, r7, r8, r9, {22{BLANK}}};
endmodule

// tp_meas: the measuring and the serial report, all in the crystal's clock (clk27), so that both go on when a PLL does not lock.
//   clk_in (the clock into the PLLs, mode 5 only: HAS_IN), clk_mach (the extra rPLL's divided output, the machine clock), clk_pix (the pixel clock) are counted against the gate;
//   lock_a, lock_b are the two rPLLs' LOCK; frames is the picture's frame counter (pixel clock's domain). vals goes to the picture (tp_core takes it into the pixel clock's domain);
//   tx is the serial line: every GATE + LOW clocks, at the start of the gate, the report (the same ten rows) from a snapshot of vals and frames taken at that moment.
module tp_meas #(parameter MODE=5, GATE=27000000, LOW=1000, SEC=27000000, DIV=234, HAS_IN=1)(
  input clk27, input clk_in, input clk_mach, input clk_pix, input lock_a, input lock_b, input [23:0] frames, output [`TPC_VALS-1:0] vals, output tx);
  wire gate, rd, start;
  ts_gate #(GATE, LOW) u_gate(.clk(clk27), .gate(gate), .rd(rd), .start(start));
  wire [29:0] c_in, c_mach, c_pix;
  generate if (HAS_IN) begin : hin
    ts_fcount #(30) fi(.clk_ref(clk27), .gate(gate), .rd(rd), .clk_m(clk_in), .val(c_in));
  end else begin : nin
    assign c_in = 30'd0;
  end endgenerate
  ts_fcount #(30) fm(.clk_ref(clk27), .gate(gate), .rd(rd), .clk_m(clk_mach), .val(c_mach));
  ts_fcount #(30) fp(.clk_ref(clk27), .gate(gate), .rd(rd), .clk_m(clk_pix), .val(c_pix));
  wire [13:0] lost_a, lost_b; wire now_a, now_b;
  ts_lost ula(.clk(clk27), .lock(lock_a), .lost(lost_a), .now(now_a));
  ts_lost ulb(.clk(clk27), .lock(lock_b), .lost(lost_b), .now(now_b));
  reg [31:0] st = 32'd0; reg [19:0] secs = 20'd0;
  always @(posedge clk27) begin
    if (st == SEC - 1) begin st <= 32'd0; if (secs != 20'd999999) secs <= secs + 20'd1; end else st <= st + 32'd1;
  end
  wire [35:0] b_in, b_m, b_p; wire [15:0] b_la, b_lb; wire [23:0] b_s;
  ts_bcd #(30, 9) k_in(.clk(clk27), .val(c_in), .bcd(b_in));
  ts_bcd #(30, 9) k_m(.clk(clk27), .val(c_mach), .bcd(b_m));
  ts_bcd #(30, 9) k_p(.clk(clk27), .val(c_pix), .bcd(b_p));
  ts_bcd #(14, 4) k_la(.clk(clk27), .val(lost_a), .bcd(b_la));
  ts_bcd #(14, 4) k_lb(.clk(clk27), .val(lost_b), .bcd(b_lb));
  ts_bcd #(20, 6) k_s(.clk(clk27), .val(secs), .bcd(b_s));
  assign vals = {b_in, b_m, b_p, b_la, b_lb, b_s, now_a, now_b};
  wire [23:0] fr_u; ts_xsamp #(24) xf(.clk(clk27), .d(frames), .q(fr_u));
  reg [`TPC_VALS-1:0] snap = 0; reg [23:0] fsnap = 0;
  wire active;
  always @(posedge clk27) if (start && !active) begin snap <= vals; fsnap <= fr_u; end        // only when a report begins: it reads the snapshot until it ends
  wire [8191:0] lines;
  tp_clk_lines #(MODE) tl(.vals(snap), .frames(fsnap), .lines(lines));
  ts_uart_text #(DIV, 10) u_txt(.clk(clk27), .start(start), .lines(lines), .tx(tx), .active(active));
endmodule
