// Ours (F1b), MIT. Instances our own TMDS encoder (ts_tmds, written from the DVI 1.0 algorithm); no part of NextNano or any other encoder.
// One screen: raster, test pattern (or a flat colour), text box, three TMDS encoders. clk is the pixel clock.
// lines: 32 text lines of 32 characters (see ts_writer). bg_rgb: the flat colour when PATTERN = 0.
// tmds_*: the three 10-bit words for the serialisers (blue carries the syncs). frame_tick: one pulse a frame.
// Latency: from the counters to the encoder inputs is 4 clocks, plus 1 for the encoders.
module ts_screen #(parameter HA=640, HF=16, HS=96, HB=48, VA=480, VF=10, VS=2, VB=33, HNEG=1, VNEG=1,
                   PATTERN=1, TX0=64, TY0=40, TROWS=10)(
  input clk, input rst, input [8191:0] lines, input [23:0] bg_rgb,
  output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output frame_tick);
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
  ts_tmds enc_b(.clk(clk), .d(rgb[7:0]),   .c0(hs_o), .c1(vs_o), .de(de_d[3]), .q(tmds_b));
  ts_tmds enc_g(.clk(clk), .d(rgb[15:8]),  .c0(1'b0), .c1(1'b0), .de(de_d[3]), .q(tmds_g));
  ts_tmds enc_r(.clk(clk), .d(rgb[23:16]), .c0(1'b0), .c1(1'b0), .de(de_d[3]), .q(tmds_r));
endmodule
