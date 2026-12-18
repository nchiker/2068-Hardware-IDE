// Measurement wrapper (ours, MIT): hdmi (TMDS encoder + audio packets). Inputs come from one shift register and outputs are
// registered and XOR-reduced to one pin, so the core keeps all its logic and fits the pins. The wrapper itself
// costs 61 + 30 registers and about 10 LUTs; cores.md says whether it was subtracted (it was not).
module w_hdmi (input clk, input si, output so);
  localparam NI = 61, NO = 30;
  reg [NI-1:0] sr; always @(posedge clk) sr <= {sr[NI-2:0], si};
  wire [9:0] r, g, b;
  hdmi #(.FREQ(28125000), .FS(48000), .CTS(28125), .N(6144)) u ( // generics set at elaboration: FREQ 28125000, FS 48000, CTS 28125, N 6144 (as NextNano uses)
    .I_CLK_PIXEL(clk), .I_R(sr[7:0]), .I_G(sr[15:8]), .I_B(sr[23:16]), .I_BLANK(sr[24]), .I_HSYNC(sr[25]), .I_VSYNC(sr[26]),
    .I_576P_N(sr[27]), .I_AUDIO_ENABLE(sr[28]), .I_AUDIO_PCM_L(sr[44:29]), .I_AUDIO_PCM_R(sr[60:45]),
    .O_RED(r), .O_GREEN(g), .O_BLUE(b));
  wire [NO-1:0] o = {r, g, b};
  reg [NO-1:0] oc; always @(posedge clk) oc <= o;
  reg rr; always @(posedge clk) rr <= ^oc; assign so = rr;
endmodule
