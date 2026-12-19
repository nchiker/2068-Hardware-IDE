// Ours (F6 part 2), MIT. The sample crossing clk_mach -> clk_pix (fpga/F6_BRIEF.md part 2, F-44's one-way rule). Each new sample is held in the machine's sample register (ts_audio's smp) for 640 machine
// clocks; frame_tick (one clk_mach clock, as the sample changes) toggles tg; in clk_pix three registers on tg and an edge detect (stb = s2 ^ s3) say when to take the 16-bit sample, which is copied into a
// clk_pix register and presented with a one-clock smp_stb (the left and the right sample are both smp_q). Both clocks come from pin 10 at the same frequency, so the sample rate seen in clk_pix is exactly
// that of clk_mach, and the sample is taken 3 or 4 clk_pix clocks after the toggle, long before the 640 clocks are over. Nothing comes back.
// FPGA: 5 flip-flops for the toggle and the edge detect, 17 for the sample.
module ts_hdmi_xs(input clk_mach, input tick, input [15:0] smp_m, input clk_pix, output reg smp_stb = 1'b0, output reg [15:0] smp_q = 16'd0);
  reg tg = 1'b0;
  always @(posedge clk_mach) tg <= tg ^ tick;
  reg s1 = 1'b0, s2 = 1'b0, s3 = 1'b0;
  wire stb = s2 ^ s3;
  always @(posedge clk_pix) begin
    s1 <= tg; s2 <= s1; s3 <= s2;
    smp_stb <= stb;
    if (stb) smp_q <= smp_m;
  end
endmodule
