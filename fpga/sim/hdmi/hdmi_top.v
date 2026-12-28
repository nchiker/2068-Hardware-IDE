// Ours (F6 part 1), MIT. Bench top for ts_hdmi: the module and, for the check "in video periods the words equal plain ts_tmds", three plain ts_tmds fed the same inputs.
module hdmi_top #(parameter HA = 640, HT = 896, VA = 480, VT = 524, VIC = 0, N = 6272, CTS = 31360, STEREO = 1)(
  input clk, input rst, input [11:0] hc, input [11:0] vc, input de, input hs, input vs, input [23:0] rgb,
  input smp_stb, input [15:0] smp_l, input [15:0] smp_r,
  output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output [9:0] p_r, output [9:0] p_g, output [9:0] p_b,
  output [31:0] n_smp, output [31:0] n_acr, output [7:0] n_ur, output [7:0] n_ov);
  ts_hdmi #(.HA(HA), .HT(HT), .VA(VA), .VT(VT), .VIC(VIC), .N(N), .CTS(CTS), .STEREO(STEREO)) dut(.clk(clk), .rst(rst), .hc(hc), .vc(vc), .de(de), .hs(hs), .vs(vs), .rgb(rgb),
    .smp_stb(smp_stb), .smp_l(smp_l), .smp_r(smp_r), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .n_smp(n_smp), .n_acr(n_acr), .n_ur(n_ur), .n_ov(n_ov));
  ts_tmds pb(.clk(clk), .d(rgb[7:0]),   .c0(hs), .c1(vs), .de(de), .q(p_b));
  ts_tmds pg(.clk(clk), .d(rgb[15:8]),  .c0(1'b0), .c1(1'b0), .de(de), .q(p_g));
  ts_tmds pr(.clk(clk), .d(rgb[23:16]), .c0(1'b0), .c1(1'b0), .de(de), .q(p_r));
endmodule
