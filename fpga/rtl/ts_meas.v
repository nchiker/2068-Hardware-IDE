// Ours (F-37 clock tests), MIT.
// Frequency measurement against the 27 MHz crystal, written for the clock tests (tpc_top.v, tp_clk.v). Registers start at 0 (FPGA initial values).
// The clock under test never feeds the crystal's domain except through one register (res) that has been still for hundreds of crystal clocks (see ts_fcount).

// ts_gate: one cycle of GATE + LOW crystal clocks. gate is high for exactly GATE of them (27,000,000 = one second), then low for LOW clocks.
// rd is one pulse in the middle of the low time (the counters' results are still then); start is one pulse at the first clock of the next gate.
module ts_gate #(parameter GATE=27000000, LOW=1000)(input clk, output reg gate, output reg rd, output reg start);
  reg [31:0] c = 32'd0;
  always @(posedge clk) begin
    c <= (c == GATE + LOW - 1) ? 32'd0 : c + 32'd1;
    gate <= c < GATE; rd <= c == GATE + LOW / 2; start <= c == 32'd0;
  end
endmodule

// ts_fcount: counts the rising edges of clk_m while the gate is high (the gate is carried into clk_m's domain by two registers). When the gate falls, the count goes into res (clk_m's domain)
// and, at the rd pulse (LOW/2 crystal clocks later, 18 us with the real constants), into val (the crystal's domain). res changes only a few clk_m clocks after the gate falls, so at rd it is
// still; this one-way copy of a still register is the only crossing, and it is wrong only if clk_m is slower than about 100 kHz (then val keeps the old figure). With a gate of one
// second, val is the frequency of clk_m in Hz (the gate edges' phase against clk_m gives plus or minus 2 counts).
module ts_fcount #(parameter W=30)(input clk_ref, input gate, input rd, input clk_m, output reg [W-1:0] val);
  reg g1 = 1'b0, g2 = 1'b0, g3 = 1'b0; reg [W-1:0] cnt = 0, res = 0;
  initial val = 0;
  always @(posedge clk_m) begin
    g1 <= gate; g2 <= g1; g3 <= g2;
    if (g2) cnt <= g3 ? cnt + 1'b1 : {{(W-1){1'b0}}, 1'b1};
    if (g3 && !g2) res <= cnt;
  end
  always @(posedge clk_ref) if (rd) val <= res;
endmodule

// ts_lost: counts how often a PLL's LOCK fell after it had been seen high (saturates at 9999); now is the lock level.
module ts_lost(input clk, input lock, output reg [13:0] lost, output now);
  reg l1 = 1'b0, l2 = 1'b0, prev = 1'b0, seen = 1'b0;
  initial lost = 14'd0;
  assign now = l2;
  always @(posedge clk) begin
    l1 <= lock; l2 <= l1; prev <= l2;
    if (l2) seen <= 1'b1;
    if (seen && prev && !l2 && lost != 14'd9999) lost <= lost + 14'd1;
  end
endmodule

// ts_bcd: binary to decimal digits (4 bits each, D of them), by double dabble, one bit a clock; it converts val again and again, and bcd changes (all digits at once) only at the end of a conversion.
module ts_bcd #(parameter W=30, D=9)(input clk, input [W-1:0] val, output reg [4*D-1:0] bcd);
  localparam N = W + 4 * D;
  reg [N-1:0] sh = 0; reg [6:0] n = 7'd0;
  initial bcd = 0;
  wire [N-1:0] adj;
  assign adj[W-1:0] = sh[W-1:0];
  genvar g; generate for (g = 0; g < D; g = g + 1) begin : dd
    assign adj[W + 4*g +: 4] = (sh[W + 4*g +: 4] > 4'd4) ? sh[W + 4*g +: 4] + 4'd3 : sh[W + 4*g +: 4];
  end endgenerate
  always @(posedge clk) begin
    if (n == 7'd0) begin sh <= {{(4*D){1'b0}}, val}; n <= W; end
    else begin
      sh <= {adj[N-2:0], 1'b0}; n <= n - 7'd1;
      if (n == 7'd1) bcd <= adj[N-2:W-1];
    end
  end
endmodule

// ts_xsamp: takes a value from another clock's domain. Three registers in a row; the output takes the value only when the last two agree, so a value that is changing (one that is
// still for a second at a time, like these) is never taken half changed except by a chance too small to matter here (I: not proved). W is the width.
module ts_xsamp #(parameter W=8)(input clk, input [W-1:0] d, output reg [W-1:0] q);
  reg [W-1:0] a = 0, b = 0, c = 0;
  initial q = 0;
  always @(posedge clk) begin a <= d; b <= a; c <= b; if (b == c) q <= c; end
endmodule
