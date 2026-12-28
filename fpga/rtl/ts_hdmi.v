// Ours (F6 part 1), MIT. HDMI data islands for the machine's raster (fpga/F6_BRIEF.md, F-52). Written from the brief's spec facts and formats; hdl-util and NextNano were not copied.
// It takes the signals at the encoder-input stage (hc, vc, de, the wire-level syncs hs and vs, rgb), the sample strobe with its left and right words, and gives the three 10-bit words one clock later,
// as ts_tmds does: the three ts_tmds inside get rgb, de and the control bits of 4.1, and a registered selector replaces their word in the island and the guard bands. In video and control periods
// the words are exactly ts_tmds's. Every line carries one island of 3 packets starting at x = hc - HA = 14: slot 0 audio samples (k of 4 from the FIFO) or a null packet, slot 1 the ACR packet every
// 35th line, slot 2 the AVI InfoFrame on line VA and the Audio InfoFrame on line VA + 1. Each packet is chosen and latched at x = 13 + 32 s, one clock before it starts; the FIFO count read there is the
// register's value before that clock's edge, so a strobe at that same clock counts for the next packet (brief 4.2), and finds the FIFO full when the count before that edge is 4. The packet leaves through
// shift registers, two bits a clock; its ECC (BCH, G = 1 + x^6 + x^7 + x^8, the right-shift form with 0x83) is made of those bits as they go and sent after them.
// rst clears the FIFO, acr_ln, the frame counter fr and the totals. n_smp counts samples put into packets, n_acr ACR packets, n_ur slot-0 islands with an empty FIFO, n_ov strobes dropped on a full FIFO.
// FPGA: counters and compares, four sample registers, 248 bits of packet registers, 5 ECC registers, TERC4 tables, a selector; all in clk. 0 block RAM. The guess was 600 to 900 cells; measured in the machine (Gowin) about 1,072 cells for this module without its encoders, 1,337 more for the whole sound path (F-52).
module ts_hdmi #(parameter HA = 640, HT = 896, VA = 480, VT = 524, VIC = 0, N = 6272, CTS = 31360, STEREO = 1)(      // STEREO = 0: smp_l is sent as both (the board's sound is one channel)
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
  // ---- the samples waiting (four registers), the counters. A read takes all of them, so the writing starts again at the first register at each read and no ring is needed
  localparam SW = STEREO ? 32 : 16;
  reg [SW-1:0] q0 = 0, q1 = 0, q2 = 0, q3 = 0;
  reg [2:0] cnt = 3'd0;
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
  wire [31:0] e0, e1, e2, e3; wire [SW-1:0] din;
  generate if (STEREO) begin : g_stereo
    assign din = {smp_l, smp_r}; assign e0 = q0, e1 = q1, e2 = q2, e3 = q3;
  end else begin : g_mono
    assign din = smp_l; assign e0 = {q0, q0}, e1 = {q1, q1}, e2 = {q2, q2}, e3 = {q3, q3};
  end endgenerate
  wire [55:0] as0 = asub(kk > 3'd0, e0, fi0), as1 = asub(kk > 3'd1, e1, fi1), as2 = asub(kk > 3'd2, e2, fi2), as3 = asub(kk > 3'd3, e3, fi3);
  wire [3:0] present = {kk > 3'd3, kk > 3'd2, kk > 3'd1, kk > 3'd0};
  wire [3:0] bb = {fi3 == 8'd0 && kk > 3'd3, fi2 == 8'd0 && kk > 3'd2, fi1 == 8'd0 && kk > 3'd1, fi0 == 8'd0 && kk > 3'd0};
  wire [23:0] hdr_a = (kk == 3'd0) ? 24'd0 : {bb, 4'd0, 3'b000, 1'b0, present, 8'h02};     // HB2 {B, 0000}, HB1 {000, layout 0, present}, HB0 02: HB0 in the low byte, sent first
  wire [55:0] acr_sub = {N24[7:0], N24[15:8], 4'd0, N24[19:16], C24[7:0], C24[15:8], 4'd0, C24[19:16], 8'h00};
  wire acr_now = (acr_ln == 6'd0), avi_now = (vc == VA), aif_now = (vc == VA + 1);
  wire [55:0] avi_sub = {8'h00, 8'h00, VIC[7:0], 8'h80, 8'h18, 8'h02, AVI_SUM}, aif_sub = {40'd0, 8'h01, AIF_SUM};
  wire c0 = after && x == 13, c1 = after && x == 45, c2 = after && x == 77;
  // ---- the ECC (right-shift form, 0x83), one data bit a step; the parity is sent bit 0 first. It is made as the packet leaves: one step a clock for the header, two for each subpacket
  function [7:0] ecc1(input [7:0] e, input d);
    ecc1 = {1'b0, e[7:1]} ^ ((e[0] ^ d) ? 8'h83 : 8'h00);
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
  reg [23:0] hsr = 24'd0; reg [55:0] bsr0 = 56'd0, bsr1 = 56'd0, bsr2 = 56'd0, bsr3 = 56'd0;
  reg [7:0] he = 8'd0, be0 = 8'd0, be1 = 8'd0, be2 = 8'd0, be3 = 8'd0;
  reg [4:0] pc = 5'd0;                                        // the character of the packet, 0 to 31
  wire hpar = pc[4] && pc[3];                                 // characters 24 to 31: the header's parity
  wire spar = pc[4] && pc[3] && pc[2];                        // characters 28 to 31: the subpackets'
  wire hb = hpar ? he[0] : hsr[0];
  wire [1:0] o0 = spar ? be0[1:0] : bsr0[1:0], o1 = spar ? be1[1:0] : bsr1[1:0], o2 = spar ? be2[1:0] : bsr2[1:0], o3 = spar ? be3[1:0] : bsr3[1:0];
  wire latch = !rst && (c0 || c1 || c2);
  wire [8:0] frn = {1'b0, fr} + {6'd0, kk};
`ifdef PLANT_ACR
  // bench only (never in a build): one bit of the first ACR packet of frame 2 (bit 5 of block 0) is flipped on its way out, not in the ECC
  reg [3:0] pframe = 4'd0; reg plant_done = 1'b0, pbad = 1'b0;
  wire plant = c1 && acr_now && pframe == 4'd2 && !plant_done;
  always @(posedge clk) begin
    if (rst) begin pframe <= 4'd0; plant_done <= 1'b0; end
    else begin if (hc == HT - 1 && vc == VT - 1) pframe <= pframe + 4'd1; if (latch && plant) plant_done <= 1'b1; end
    if (latch) pbad <= plant;
  end
  wire flip0 = pbad && pc == 5'd2;
`else
  wire flip0 = 1'b0;
`endif
  always @(posedge clk) begin
    if (rst) begin
      cnt <= 3'd0; fr <= 8'd0; acr_ln <= 6'd0; n_smp <= 32'd0; n_acr <= 32'd0; n_ur <= 8'd0; n_ov <= 8'd0;
    end else begin
      if (hc == HT - 1) acr_ln <= (acr_ln == 6'd34) ? 6'd0 : acr_ln + 6'd1;
      if (smp_stb) begin
        if (full) begin if (n_ov != 8'hFF) n_ov <= n_ov + 8'd1; end
        else case (c0 ? 2'd0 : cnt[1:0])      // a sample on the clock of a read goes first of the next ones
          2'd0: q0 <= din; 2'd1: q1 <= din; 2'd2: q2 <= din; default: q3 <= din;
        endcase
      end
      if (c0) begin
        n_smp <= n_smp + {29'd0, kk};
        if (kk == 3'd0) begin if (n_ur != 8'hFF) n_ur <= n_ur + 8'd1; end
        else fr <= (frn >= 9'd192) ? (frn - 9'd192) : frn[7:0];
      end
      if (c1 && acr_now) n_acr <= n_acr + 32'd1;
      cnt <= (c0 ? 3'd0 : cnt) + ((smp_stb && !full) ? 3'd1 : 3'd0);
    end
    if (latch) begin
      hsr <= hdr_s; bsr0 <= s0; bsr1 <= s1; bsr2 <= s2; bsr3 <= s3;
      he <= 8'd0; be0 <= 8'd0; be1 <= 8'd0; be2 <= 8'd0; be3 <= 8'd0; pc <= 5'd0;
    end else if (isl) begin
      pc <= pc + 5'd1;
      hsr <= {1'b0, hsr[23:1]}; bsr0 <= {2'b00, bsr0[55:2]}; bsr1 <= {2'b00, bsr1[55:2]}; bsr2 <= {2'b00, bsr2[55:2]}; bsr3 <= {2'b00, bsr3[55:2]};
      he <= hpar ? {1'b0, he[7:1]} : ecc1(he, hsr[0]);
      be0 <= spar ? {2'b00, be0[7:2]} : ecc1(ecc1(be0, bsr0[0]), bsr0[1]); be1 <= spar ? {2'b00, be1[7:2]} : ecc1(ecc1(be1, bsr1[0]), bsr1[1]);
      be2 <= spar ? {2'b00, be2[7:2]} : ecc1(ecc1(be2, bsr2[0]), bsr2[1]); be3 <= spar ? {2'b00, be3[7:2]} : ecc1(ecc1(be3, bsr3[0]), bsr3[1]);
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
    else if (isl) begin w0 <= terc4({~first, hb, vs, hs}); w1 <= terc4({o3[0], o2[0], o1[0], o0[0]}); w2 <= terc4({o3[1], o2[1], o1[1], o0[1] ^ flip0}); end
    else begin w0 <= 10'b1011001100; w1 <= 10'b0100110011; w2 <= 10'b1011001100; end         // the video leading guard band
  end
  assign tmds_b = ov ? w0 : qb; assign tmds_g = ov ? w1 : qg; assign tmds_r = ov ? w2 : qr;
endmodule
