// Ours (F6 part 3), MIT. The test pattern's tone for the HDMI controls (fpga/F6_BRIEF.md part 3): a sample strobe at exactly NUM / DEN of the clock (an accumulator adds NUM each clock; at DEN or more it subtracts
// DEN and strobes) and a sequence counted in samples, SEG samples per segment (44,100 = one second; the bench shortens it): SEG samples of a square wave on the left (period 100 samples = 441 Hz, +8192
// for the first 50, then -8192; the right is 0), SEG/2 of silence, SEG samples of a square wave on the right (period 50 = 882 Hz, +8192 for the first 25; the left is 0), SEG/2 of silence, and again.
// The phase of each square wave starts with its segment. smp_stb, l and r change together (registered) so a sink that takes l and r on smp_stb sees the sample whole; n counts the strobes.
// SEG must be even. FPGA: one 17-bit accumulator, a 17-bit position counter, a 7-bit phase counter, two state bits, 32 flip-flops for the output and the count.
module ts_tone #(parameter NUM = 1, DEN = 640, SEG = 44100)(
  input clk, input rst, output reg smp_stb = 1'b0, output reg [15:0] smp_l = 16'd0, output reg [15:0] smp_r = 16'd0, output reg [31:0] n = 32'd0);
  localparam [16:0] HALF = SEG / 2;
  reg [16:0] acc = 17'd0, cnt = 17'd0; reg [1:0] st = 2'd0; reg [6:0] ph = 7'd0;
  wire [16:0] sum = acc + NUM;
  wire hit = (sum >= DEN);
  wire [16:0] len = (st == 2'd0 || st == 2'd2) ? SEG[16:0] : HALF;
  wire lo = (st == 2'd0) ? (ph >= 7'd50) : (ph >= 7'd25);
  always @(posedge clk) begin
    smp_stb <= 1'b0;
    if (rst) begin acc <= 17'd0; cnt <= 17'd0; st <= 2'd0; ph <= 7'd0; n <= 32'd0; end
    else begin
      acc <= hit ? sum - DEN : sum;
      if (hit) begin
        smp_stb <= 1'b1; n <= n + 32'd1;
        smp_l <= (st == 2'd0) ? (lo ? 16'hE000 : 16'h2000) : 16'd0;
        smp_r <= (st == 2'd2) ? (lo ? 16'hE000 : 16'h2000) : 16'd0;
        if (cnt == len - 17'd1) begin cnt <= 17'd0; st <= st + 2'd1; ph <= 7'd0; end
        else begin
          cnt <= cnt + 17'd1;
          if (st == 2'd0) ph <= (ph == 7'd99) ? 7'd0 : ph + 7'd1;
          else if (st == 2'd2) ph <= (ph == 7'd49) ? 7'd0 : ph + 7'd1;
        end
      end
    end
  end
endmodule
