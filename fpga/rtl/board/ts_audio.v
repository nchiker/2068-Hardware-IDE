// Ours (F5 part 5), MIT. Sound through the board's amplifier (F5_BRIEF.md F-48): I2S to the MAX98357A, all outputs from registers on the machine clock (no clock net to a pin).
// Format (Philips, 16-bit signed samples in 32-bit slots, the same sample left and right): BCLK = clk / BC = 2.8224 MHz (5 clocks low, 5 high), LRCLK = clk / LR = 44,100 Hz exactly (low = left),
// both change on the falling edge of BCLK; the MSB follows one BCLK after the LRCLK edge, then 15 more bits, then zeros to the end of the slot. PA enable (pa_en) follows run.
// The level, each machine clock (the simulator's mix, core/sound.js and the worklet of app/tsrun/sound.worklet.js: on the main board the AY's tied outputs enter the amplifier through 47 kOhm and the
// SCLD's speaker / tape output through 100 kOhm; ulaPathGain = 0.95 / (1.5 x 100/47 + 1.25) = 0.21389, ayPathGain = ulaPathGain x 100/47 = 0.45509, in mono each AY channel at the pan 0.5):
//   ula = (speaker XOR MIC) + 0.25 x tape_on     (units of a quarter: U = 4 (spk ^ mic) + tape_on, 0 to 5)
//   the amplifier's low-pass (AMPLIFIER_TAU_T = 680 kOhm x 20 pF = 13.6 us = 384 machine clocks) on the ula level only, as the simulator does: a one-pole filter f += (U - f) >> 9 (the nearest power-of-two
//   shift of 384 is 512: tau 18.1 us, a deviation from the simulator); the AY (ay_mix, JT49's sum of the three channels, 0 to 765 for 3 x 1.0) is not filtered.
//   sample = 0.21389 x ula + 0.22754 x aysum, aysum = ay_mix / 255; summed over the LR clocks of a frame, scaled to 32767 = 1.0 by one hard multiplier used twice
//   (ula: (sum / 64) x 22428 >> 15; AY: (sum / 4) x 5988 >> 15), then a one-pole DC block (acc += x - dc, dc = acc / 256, y = x - dc: about 27 Hz) so a steady speaker level or the AY's offset does not
//   sit in a class-D speaker. The DC block is the one place the board's sound differs on purpose from the simulator's (the worklet has one at 20 Hz after the mix; this one is a little higher).
// peak: the largest |sample| since peak_clr (for the report); frame_tick: one clock per sample.
// Pipeline after the last clock of a frame: the sums are registered, two multiplies on one multiplier, the add, the DC block; the sample register changes at clock 7 of the next frame, before the first data bit (clock 10).
// FPGA: an accumulator and a filter, one hard 18 x 18 multiplier, counters, a shift of the sample. Guess 100 to 250 cells, 1 multiplier.
module ts_audio #(parameter LR = 640, BC = 10)(
  input clk, input run, input spk, input mic, input tape_on, input [10:0] ay_mix,      // the two AYs added (0 to 1530)
  output reg pa_en, output reg bclk, output reg lrck, output reg din, output reg frame_tick, output reg [15:0] peak, input peak_clr, output [15:0] smp_o);
  localparam [14:0] KU = 22428, KM = 5988;
  reg [9:0] c = 10'd0; reg [3:0] bc = 4'd0; reg [6:0] e = 7'd0;
  reg signed [21:0] f = 22'sd0; wire [2:0] uu = {spk ^ mic, 1'b0, 1'b0} + {2'b00, tape_on};
  wire signed [21:0] target = {3'b000, uu, 16'd0};
  wire [12:0] fl = f[20:8];
  reg [22:0] su = 23'd0; reg [19:0] sm = 20'd0; reg [22:0] tot_u = 23'd0; reg [19:0] tot_m = 20'd0;
  reg [3:0] ps = 4'd0; reg [17:0] ma = 18'd0; reg [14:0] mb = 15'd0; reg [31:0] prod = 32'd0; reg [31:0] pu = 32'd0, pm = 32'd0;
  reg [14:0] x = 15'd0; reg [23:0] acc = 24'd0; wire [15:0] dc = acc[23:8]; reg [15:0] smp = 16'd0;
  wire signed [16:0] ysig = $signed({2'b00, x}) - $signed({1'b0, dc});
  wire [15:0] mag = ysig[16] ? 16'd0 - ysig[15:0] : ysig[15:0];
  wire [31:0] sum = pu + pm;
  assign smp_o = smp;                                          // F6: the sample register, held 640 clocks, for the HDMI crossing (ts_hdmi_xs)
  initial begin pa_en = 1'b0; bclk = 1'b0; lrck = 1'b0; din = 1'b0; frame_tick = 1'b0; peak = 16'd0; end
  // the data bit of this BCLK edge: slot 0 bits at e = 1..16, slot 1 at e = 33..48, MSB first
  function dbit(input [6:0] ee, input [15:0] s);
    dbit = (ee >= 7'd1 && ee <= 7'd16) ? s[16 - ee] : (ee >= 7'd33 && ee <= 7'd48) ? s[48 - ee] : 1'b0;
  endfunction
  always @(posedge clk) begin
    pa_en <= run; frame_tick <= 1'b0;
    // counters
    c <= (c == LR - 1) ? 10'd0 : c + 10'd1;
    bc <= (bc == BC - 1) ? 4'd0 : bc + 4'd1;
    if (c == LR - 1) e <= 7'd0; else if (bc == BC - 1) e <= e + 7'd1;
    // the pins
    bclk <= (bc >= BC / 2); lrck <= (c >= LR / 2);
    if (bc == 4'd0) din <= dbit(e, smp);
    // the level
    f <= f + ((target - f) >>> 9);
    if (c == 10'd0) begin su <= {10'd0, fl}; sm <= {9'd0, ay_mix}; end else begin su <= su + {10'd0, fl}; sm <= sm + {9'd0, ay_mix}; end
    if (c == LR - 1) begin tot_u <= su + {10'd0, fl}; tot_m <= sm + {9'd0, ay_mix}; ps <= 4'd1; end
    else if (ps != 4'd0) ps <= (ps == 4'd8) ? 4'd0 : ps + 4'd1;
    case (ps)
      4'd1: begin ma <= {1'b0, tot_u[22:6]}; mb <= KU; end
      4'd2: begin prod <= ma * mb; ma <= tot_m[19:2]; mb <= KM; end
      4'd3: begin pu <= prod; prod <= ma * mb; end
      4'd4: pm <= prod;
      4'd5: x <= (sum[31:15] > 17'd32767) ? 15'h7FFF : sum[29:15];
      4'd6: acc <= acc + {9'd0, x} - {8'd0, dc};
      4'd7: begin smp <= ysig[15:0]; frame_tick <= 1'b1; if (mag > peak) peak <= mag; end
      default: ;
    endcase
    if (peak_clr) peak <= 16'd0;
  end
endmodule
