// Ours (F1b), MIT. Instances our own TMDS encoder (ts_tmds, written from the DVI 1.0 algorithm); no part of NextNano or any other encoder.
// One screen: raster, test pattern (or a flat colour), text box, three TMDS encoders. clk is the pixel clock.
// lines: 32 text lines of 32 characters (see ts_writer). bg_rgb: the flat colour when PATTERN = 0.
// tmds_*: the three 10-bit words for the serialisers (blue carries the syncs). frame_tick: one pulse a frame.
// Latency: from the counters to the encoder inputs is 4 clocks, plus 1 for the encoders.
// HDMI = 1 (F6 part 3, fpga/F6_BRIEF.md): ts_hdmi takes the place of the three encoders (the counters delayed the same 4 clocks, wire-level syncs, rst the screen's own), carrying the samples smp_stb / smp_l / smp_r
// in a data island on every line, with the AVI VIC, N and CTS given; n_smp, n_acr, n_ur, n_ov are its totals (0 with HDMI = 0).
module ts_screen #(parameter HA=640, HF=16, HS=96, HB=48, VA=480, VF=10, VS=2, VB=33, HNEG=1, VNEG=1,
                   PATTERN=1, TX0=64, TY0=40, TROWS=10, HDMI=0, VIC=0, N=6272, CTS=31360)(
  input clk, input rst, input [8191:0] lines, input [23:0] bg_rgb,
  output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output frame_tick,
  input smp_stb, input [15:0] smp_l, input [15:0] smp_r, output [31:0] n_smp, output [31:0] n_acr, output [7:0] n_ur, output [7:0] n_ov);
  wire [11:0] hc, vc; wire de0, hsp0, vsp0;
  ts_timing #(HA,HF,HS,HB,VA,VF,VS,VB) timing(.clk(clk), .rst(rst), .hc(hc), .vc(vc), .de(de0), .hsp(hsp0), .vsp(vsp0), .frame(frame_tick));

  // character RAM, filled again and again by the writer
  reg [7:0] cram [0:1023]; reg [7:0] rd_data; wire [9:0] rd_addr, wa; wire [7:0] wd;
  ts_writer writer(.clk(clk), .lines(lines), .wa(wa), .wd(wd));
  always @(posedge clk) begin cram[wa] <= wd; rd_data <= cram[rd_addr]; end
  wire box, ink;
  ts_text #(TX0, TY0, TROWS) text(.clk(clk), .x(hc), .y(vc), .rd_addr(rd_addr), .rd_data(rd_data), .box(box), .ink(ink));

  // the pattern behind the text: colour bars, grey ramp, one-pixel lines, checker, red-green-blue ramps, white frame
  reg [23:0] pat;
  wire [3:0] lvl = ({hc, 4'b0} / HA);
  wire [7:0] gv = {lvl, lvl};
  reg [23:0] bar;
  always @* case (hc / (HA/8))
    0: bar = 24'hFFFFFF; 1: bar = 24'hFFFF00; 2: bar = 24'h00FFFF; 3: bar = 24'h00FF00;
    4: bar = 24'hFF00FF; 5: bar = 24'hFF0000; 6: bar = 24'h0000FF; default: bar = 24'h000000;
  endcase
  always @(posedge clk) begin
    if (PATTERN == 0) pat <= bg_rgb;
    else if (hc == 0 || hc == HA-1 || vc == 0 || vc == VA-1) pat <= 24'hFFFFFF;
    else if (vc < 256) pat <= bar;
    else if (vc < 320) pat <= {gv, gv, gv};
    else if (vc < 384) pat <= hc[0] ? 24'hFFFFFF : 24'h000000;
    else if (vc < 448) pat <= (hc[3] ^ vc[3]) ? 24'hFFFFFF : 24'h000000;
    else if (vc < 459) pat <= {gv, 16'h0000};
    else if (vc < 470) pat <= {8'h00, gv, 8'h00};
    else pat <= {16'h0000, gv};
  end
  reg [23:0] pat2, pat3, pat4;
  reg [3:0] de_d, hs_d, vs_d;
  always @(posedge clk) begin
    pat2 <= pat; pat3 <= pat2; pat4 <= pat3;
    de_d <= {de_d[2:0], de0}; hs_d <= {hs_d[2:0], hsp0}; vs_d <= {vs_d[2:0], vsp0};
  end
  wire [23:0] rgb = ink ? 24'hFFFFFF : box ? 24'h000000 : pat4;
  wire hs_o = HNEG ? ~hs_d[3] : hs_d[3];
  wire vs_o = VNEG ? ~vs_d[3] : vs_d[3];
  generate if (HDMI) begin : g_hdmi
    reg [11:0] hc1 = 12'd0, hc2 = 12'd0, hc3 = 12'd0, hc4 = 12'd0, vc1 = 12'd0, vc2 = 12'd0, vc3 = 12'd0, vc4 = 12'd0;
    always @(posedge clk) begin hc1 <= hc; hc2 <= hc1; hc3 <= hc2; hc4 <= hc3; vc1 <= vc; vc2 <= vc1; vc3 <= vc2; vc4 <= vc3; end
    ts_hdmi #(.HA(HA), .HT(HA+HF+HS+HB), .VA(VA), .VT(VA+VF+VS+VB), .VIC(VIC), .N(N), .CTS(CTS)) hd(.clk(clk), .rst(rst), .hc(hc4), .vc(vc4), .de(de_d[3]), .hs(hs_o), .vs(vs_o), .rgb(rgb),
      .smp_stb(smp_stb), .smp_l(smp_l), .smp_r(smp_r), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .n_smp(n_smp), .n_acr(n_acr), .n_ur(n_ur), .n_ov(n_ov));
  end else begin : g_dvi
    ts_tmds enc_b(.clk(clk), .d(rgb[7:0]),   .c0(hs_o), .c1(vs_o), .de(de_d[3]), .q(tmds_b));
    ts_tmds enc_g(.clk(clk), .d(rgb[15:8]),  .c0(1'b0), .c1(1'b0), .de(de_d[3]), .q(tmds_g));
    ts_tmds enc_r(.clk(clk), .d(rgb[23:16]), .c0(1'b0), .c1(1'b0), .de(de_d[3]), .q(tmds_r));
    assign n_smp = 32'd0; assign n_acr = 32'd0; assign n_ur = 8'd0; assign n_ov = 8'd0;
  end endgenerate
endmodule
