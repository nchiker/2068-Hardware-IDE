// Ours (connected stage, mid review finding 6), MIT. The last step to the monitor for the SCLD 2: ts_doubler with the palette RAM scld2_pal, the machine side on clk_mach, the pixel side on clk_pix (tests/fpga-board.mjs palette).
// The probes read the doubler's RGB word, its data enable and its raster counters.
module dbl_top #(parameter PAL_FILE = "out/fpga/palette.hex")(
  input clk_mach, input clk_pix, input run, input mrst,
  input pix_valid, input [8:0] pix_line, input [9:0] pix_col, input [3:0] pix_c, input pix_sc, input [7:0] pix_idx, input pix_two, input pix_sub,
  input pal_we, input [7:0] pal_wa, input [23:0] pal_wd,
  output [23:0] rgb_p, output de_p, output [11:0] hc_p, output [11:0] vc_p, output [7:0] slip_p);
  wire [7:0] pa_a; wire [23:0] pa_q;
  scld2_pal u_pal(.clk_m(clk_mach), .we(pal_we), .wa(pal_wa), .wd(pal_wd), .rb_a(8'd0), .rb_q(), .clk_p(clk_pix), .ra_a(pa_a), .ra_q(pa_q));
  ts_doubler #(.PAL_FILE(PAL_FILE)) dbl(.clk_mach(clk_mach), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .pix_sc(pix_sc), .pix_idx(pix_idx), .pix_two(pix_two), .pix_sub(pix_sub), .pa_a(pa_a), .pa_q(pa_q), .clk_pix(clk_pix), .run(run), .mrst(mrst),
    .smp_stb(1'b0), .smp(16'd0), .hd_smp(), .hd_acr(), .hd_ur(), .hd_ov(), .tmds_r(), .tmds_g(), .tmds_b(), .slip(slip_p), .lb_we(), .lb_wa(), .lb_re(), .lb_ra(), .mk_pulse(), .pos_hc());
  assign rgb_p = dbl.rgb;
  assign de_p = dbl.de_d[1];
  assign hc_p = dbl.hc; assign vc_p = dbl.vc;
endmodule
