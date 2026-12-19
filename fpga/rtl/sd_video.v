// Ours (F1b), MIT.
`include "sd_res.vh"
// The tester's screen: standard 640 x 480 at 60 Hz (25.2 MHz pixel clock), a text box of 27 lines on a flat colour that says the verdict at a glance
// (yellow while running, green for a pass, red for a fail). The results cross from the SDRAM clock by two flip-flops: they only change
// between operations and do not change at all once done, so a torn read can show a wrong digit for a frame while running, never at the end.
module sd_video #(parameter RB=1, HOLD_MS=60, X=0)(input clk_pix, input [`SD_RES_W-1:0] res, output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output [8191:0] lines_o, output done_o, output [`SD_RES_W-1:0] res_o);
  reg [`SD_RES_W-1:0] s1, s2;
  always @(posedge clk_pix) begin s1 <= res; s2 <= s1; end
  wire [8191:0] lines; wire [23:0] bg;
  assign lines_o = lines; assign res_o = s2; assign done_o = s2[`SD_RES_W-1];     // for the serial report (ts_uart_report), in the pixel clock domain; done is the first item of the list
  sd_lines #(RB, HOLD_MS, X) text(.res(s2), .lines(lines), .bg_rgb(bg));
  ts_screen #(640, 16, 96, 48, 480, 10, 2, 33, 1, 1, 0, 64, 16, 27) screen(.clk(clk_pix), .rst(1'b0), .lines(lines), .bg_rgb(bg), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .frame_tick(), .smp_stb(1'b0), .smp_l(16'd0), .smp_r(16'd0), .n_smp(), .n_acr(), .n_ur(), .n_ov());
endmodule
