// Ours (F6 part 1), MIT. HDMI data islands for the machine's raster (fpga/F6_BRIEF.md, F-52). Written from the brief's spec facts and formats; hdl-util and NextNano were not copied.
// It takes the signals at the encoder-input stage (hc, vc, de, the wire-level syncs hs and vs, rgb), the sample strobe with its left and right words, and gives the three 10-bit words one clock later,
// as ts_tmds does: the three ts_tmds inside get rgb, de and the control bits of 4.1, and a registered selector replaces their word in the island and the guard bands. In video and control periods
// the words are exactly ts_tmds's. Every line carries one island of 3 packets starting at x = hc - HA = 14: slot 0 audio samples (k of 4 from the FIFO) or a null packet, slot 1 the ACR packet every
// 35th line, slot 2 the AVI InfoFrame on line VA and the Audio InfoFrame on line VA + 1. Each packet is chosen and latched at x = 13 + 32 s, one clock before it starts; the FIFO count read there is the
// register's value before that clock's edge, so a strobe at that same clock counts for the next packet (brief 4.2), and finds the FIFO full when the count before that edge is 4. ECC (BCH,
// G = 1 + x^6 + x^7 + x^8) is the right-shift form with 0x83 over the latched data; the packet then leaves through shift registers, two bits a clock.
// rst clears the FIFO, acr_ln, the frame counter fr and the totals. n_smp counts samples put into packets, n_acr ACR packets, n_ur slot-0 islands with an empty FIFO, n_ov strobes dropped on a full FIFO.
// FPGA: counters and compares, a 4 x 32 FIFO in registers (read 4 entries at a time: built as 4 copies), 300 bits of packet registers, 5 ECC generators, TERC4 tables, a selector; all in clk. 0 block RAM. The guess was 600 to 900 cells; measured in the machine (Gowin) about 1,072 cells for this module without its encoders, 1,337 more for the whole sound path (F-52).
module ts_hdmi #(parameter HA = 640, HT = 896, VA = 480, VT = 524, VIC = 0, N = 6272, CTS = 31360)(
  input clk, input rst, input [11:0] hc, input [11:0] vc, input de, input hs, input vs, input [23:0] rgb,
  input smp_stb, input [15:0] smp_l, input [15:0] smp_r,
  output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b,
  output reg [31:0] n_smp = 32'd0, output reg [31:0] n_acr = 32'd0, output reg [7:0] n_ur = 8'd0, output reg [7:0] n_ov = 8'd0);
  // the island (4.1) needs HT - HA >= 126: the generate below instantiates a module that does not exist when it is not so, so the elaboration stops
  generate if (HT - HA < 126) begin : g_raster_too_narrow ts_hdmi_raster_needs_HT_minus_HA_of_126 u(); end endgenerate
  localparam [23:0] N24 = N, C24 = CTS;
  localparam [7:0] AVI_SUM = 8'd0 - (8'h2B + VIC[7:0]);            // 0x82 + 0x02 + 0x0D + 0x02 + 0x18 + 0x80 = 0x12B, then + VIC
  localparam [7:0] AIF_SUM = 8'h70;                                          // 0x84 + 0x01 + 0x0A + 0x01 = 0x90
  // ---- the schedule at the input stage
  wire after = hc >= HA;
  wire [11:0] x = hc - HA;
  wire nact = (vc < VA - 1) || (vc == VT - 1);
  wire pre_i = after && x >= 4 && x < 12;
  wire gl = after && (x == 12 || x == 13), gt = after && (x == 110 || x == 111);
  wire isl = after && x >= 14 && x < 110;
  wire pre_v = nact && hc >= HT - 10 && hc < HT - 2;
  wire gv = nact && hc >= HT - 2;
  // ---- the FIFO (registers), the counters
  reg [31:0] fifo [0:3];
  reg [1:0] wr = 2'd0, rd = 2'd0; reg [2:0] cnt = 3'd0;
  reg [7:0] fr = 8'd0; reg [5:0] acr_ln = 6'd0;
  wire full = (cnt >= 3'd4);
  wire [2:0] kk = full ? 3'd4 : cnt;
  function [55:0] asub(input v, input [31:0] e, input [7:0] fi);
    reg cl, cr, pl, pr;
    begin
      cl = (fi == 8'd2) || (fi == 8'd33) || (fi == 8'd20); cr = (fi == 8'd2) || (fi == 8'd33) || (fi == 8'd21);
      pl = (^e[31:16]) ^ cl; pr = (^e[15:0]) ^ cr;
      asub = v ? {pr, cr, 2'b00, pl, cl, 2'b00, e[15:8], e[7:0], 8'h00, e[31:24], e[23:16], 8'h00} : 56'd0;      // SB6 SB5 SB4 SB3 SB2 SB1 SB0
    end
  endfunction
  function [7:0] fidx(input [7:0] f, input [2:0] j);
    reg [8:0] t;
    begin t = {1'b0, f} + {6'd0, j}; fidx = (t >= 9'd192) ? (t - 9'd192) : t[7:0]; end
  endfunction
  wire [7:0] fi0 = fidx(fr, 3'd0), fi1 = fidx(fr, 3'd1), fi2 = fidx(fr, 3'd2), fi3 = fidx(fr, 3'd3);
  wire [55:0] as0 = asub(kk > 3'd0, fifo[rd], fi0), as1 = asub(kk > 3'd1, fifo[rd + 2'd1], fi1), as2 = asub(kk > 3'd2, fifo[rd + 2'd2], fi2), as3 = asub(kk > 3'd3, fifo[rd + 2'd3], fi3);
  wire [3:0] present = {kk > 3'd3, kk > 3'd2, kk > 3'd1, kk > 3'd0};
  wire [3:0] bb = {fi3 == 8'd0 && kk > 3'd3, fi2 == 8'd0 && kk > 3'd2, fi1 == 8'd0 && kk > 3'd1, fi0 == 8'd0 && kk > 3'd0};
  wire [23:0] hdr_a = (kk == 3'd0) ? 24'd0 : {bb, 4'd0, 3'b000, 1'b0, present, 8'h02};     // HB2 {B, 0000}, HB1 {000, layout 0, present}, HB0 02: HB0 in the low byte, sent first
  wire [55:0] acr_sub = {N24[7:0], N24[15:8], 4'd0, N24[19:16], C24[7:0], C24[15:8], 4'd0, C24[19:16], 8'h00};
  wire acr_now = (acr_ln == 6'd0), avi_now = (vc == VA), aif_now = (vc == VA + 1);
  wire [55:0] avi_sub = {8'h00, 8'h00, VIC[7:0], 8'h80, 8'h18, 8'h02, AVI_SUM}, aif_sub = {40'd0, 8'h01, AIF_SUM};
  wire c0 = after && x == 13, c1 = after && x == 45, c2 = after && x == 77;
  // ---- the ECC (right-shift form, 0x83); the parity is sent bit 0 first
  function [7:0] ecc24(input [23:0] d);
    integer i; reg [7:0] e; reg f;
    begin e = 8'd0; for (i = 0; i < 24; i = i + 1) begin f = e[0] ^ d[i]; e = e >> 1; if (f) e = e ^ 8'h83; end ecc24 = e; end
  endfunction
  function [7:0] ecc56(input [55:0] d);
    integer i; reg [7:0] e; reg f;
    begin e = 8'd0; for (i = 0; i < 56; i = i + 1) begin f = e[0] ^ d[i]; e = e >> 1; if (f) e = e ^ 8'h83; end ecc56 = e; end
  endfunction
  // the packet chosen for this clock's slot
  reg [23:0] hdr_s; reg [55:0] s0, s1, s2, s3;
  always @* begin
    hdr_s = 24'd0; s0 = 56'd0; s1 = 56'd0; s2 = 56'd0; s3 = 56'd0;
    if (c0) begin hdr_s = hdr_a; s0 = as0; s1 = as1; s2 = as2; s3 = as3; end
    else if (c1 && acr_now) begin hdr_s = 24'h000001; s0 = acr_sub; s1 = acr_sub; s2 = acr_sub; s3 = acr_sub; end
    else if (c2 && avi_now) begin hdr_s = 24'h0D0282; s0 = avi_sub; end
    else if (c2 && aif_now) begin hdr_s = 24'h0A0184; s0 = aif_sub; end
  end
  reg [31:0] hsr = 32'd0; reg [63:0] bsr0 = 64'd0, bsr1 = 64'd0, bsr2 = 64'd0, bsr3 = 64'd0;
  wire latch = !rst && (c0 || c1 || c2);
  wire [8:0] frn = {1'b0, fr} + {6'd0, kk};
`ifdef PLANT_ACR
  // bench only (never in a build): one bit of the first ACR packet of frame 2 is flipped after its ECC was made
  reg [3:0] pframe = 4'd0; reg plant_done = 1'b0;
  wire plant = c1 && acr_now && pframe == 4'd2 && !plant_done;
  always @(posedge clk) begin
    if (rst) begin pframe <= 4'd0; plant_done <= 1'b0; end
    else begin if (hc == HT - 1 && vc == VT - 1) pframe <= pframe + 4'd1; if (latch && plant) plant_done <= 1'b1; end
  end
  wire [63:0] flip0 = plant ? 64'h0000_0000_0000_0020 : 64'd0;
`else
  wire [63:0] flip0 = 64'd0;
`endif
  always @(posedge clk) begin
    if (rst) begin
      wr <= 2'd0; rd <= 2'd0; cnt <= 3'd0; fr <= 8'd0; acr_ln <= 6'd0; n_smp <= 32'd0; n_acr <= 32'd0; n_ur <= 8'd0; n_ov <= 8'd0;
    end else begin
      if (hc == HT - 1) acr_ln <= (acr_ln == 6'd34) ? 6'd0 : acr_ln + 6'd1;
      if (smp_stb) begin
        if (full) begin if (n_ov != 8'hFF) n_ov <= n_ov + 8'd1; end
        else begin fifo[wr] <= {smp_l, smp_r}; wr <= wr + 2'd1; end
      end
      if (c0) begin
        rd <= rd + kk[1:0]; n_smp <= n_smp + {29'd0, kk};
        if (kk == 3'd0) begin if (n_ur != 8'hFF) n_ur <= n_ur + 8'd1; end
        else fr <= (frn >= 9'd192) ? (frn - 9'd192) : frn[7:0];
      end
      if (c1 && acr_now) n_acr <= n_acr + 32'd1;
      cnt <= cnt - (c0 ? kk : 3'd0) + ((smp_stb && !full) ? 3'd1 : 3'd0);
    end
    if (latch) begin
      hsr <= {ecc24(hdr_s), hdr_s};
      bsr0 <= {ecc56(s0), s0} ^ flip0; bsr1 <= {ecc56(s1), s1}; bsr2 <= {ecc56(s2), s2}; bsr3 <= {ecc56(s3), s3};
    end else if (isl) begin
      hsr <= {1'b0, hsr[31:1]}; bsr0 <= {2'b00, bsr0[63:2]}; bsr1 <= {2'b00, bsr1[63:2]}; bsr2 <= {2'b00, bsr2[63:2]}; bsr3 <= {2'b00, bsr3[63:2]};
    end
  end
  // ---- TERC4 (HDMI 5.4.3, brief 4.6)
  function [9:0] terc4(input [3:0] n);
    case (n)
      4'h0: terc4 = 10'b1010011100; 4'h1: terc4 = 10'b1001100011; 4'h2: terc4 = 10'b1011100100; 4'h3: terc4 = 10'b1011100010;
      4'h4: terc4 = 10'b0101110001; 4'h5: terc4 = 10'b0100011110; 4'h6: terc4 = 10'b0110001110; 4'h7: terc4 = 10'b0100111100;
      4'h8: terc4 = 10'b1011001100; 4'h9: terc4 = 10'b0100111001; 4'hA: terc4 = 10'b0110011100; 4'hB: terc4 = 10'b1011000110;
      4'hC: terc4 = 10'b1010001110; 4'hD: terc4 = 10'b1001110001; 4'hE: terc4 = 10'b0101100011; default: terc4 = 10'b1011000011;
    endcase
  endfunction
  // ---- the encoders and the selector (registered, one clock like ts_tmds)
  wire [9:0] qb, qg, qr;
  ts_tmds enc_b(.clk(clk), .d(rgb[7:0]),   .c0(hs), .c1(vs), .de(de), .q(qb));
  ts_tmds enc_g(.clk(clk), .d(rgb[15:8]),  .c0(pre_i | pre_v), .c1(1'b0), .de(de), .q(qg));
  ts_tmds enc_r(.clk(clk), .d(rgb[23:16]), .c0(pre_i), .c1(1'b0), .de(de), .q(qr));
  reg ov = 1'b0; reg [9:0] w0 = 10'd0, w1 = 10'd0, w2 = 10'd0;
`ifdef D3_ALWAYS1
  wire first = 1'b0;                                                         // bench only (never in a build unless a screen needs it): D3 high always, as hdl-util does
`else
  wire first = after && x == 14;                                             // D3 of channel 0 is 0 on the island's first packet character only (HDMI Figure 5-3)
`endif
  always @(posedge clk) begin
    ov <= gl | gt | isl | gv;
    if (gl | gt) begin w0 <= terc4({2'b11, vs, hs}); w1 <= 10'b0100110011; w2 <= 10'b0100110011; end
    else if (isl) begin w0 <= terc4({~first, hsr[0], vs, hs}); w1 <= terc4({bsr3[0], bsr2[0], bsr1[0], bsr0[0]}); w2 <= terc4({bsr3[1], bsr2[1], bsr1[1], bsr0[1]}); end
    else begin w0 <= 10'b1011001100; w1 <= 10'b0100110011; w2 <= 10'b1011001100; end         // the video leading guard band
  end
  assign tmds_b = ov ? w0 : qb; assign tmds_g = ov ? w1 : qg; assign tmds_r = ov ? w2 : qr;
endmodule
