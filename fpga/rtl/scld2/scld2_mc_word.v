// Ours (Engine 2 M4, fpga/ENGINE2_M4_BRIEF.md 3.3 and 3.4, decision F-122), MIT. The word unit of scld2_mc: what LeapNext's letter, cell question, point question and grab need beyond the data unit.
// PAT (the pattern row, loaded by LDPAT from the parameter byte bus p_q, XOR 0xFF when the letter is INVERSE), LINK and LPAP (the letter's ink and paper, loaded by LDPAT's partner LDLC from RF[d] and RF[rb]),
// the expander (a letter's word: 256 colours lane i = PAT[7 - (4h + i)], 16 colours half-byte j = PAT[7 - j], the high half the left pixel), the word compare of the newest word read (SW1) against the cached cell's
// paper (EQ), the OVER choice (on ? (EQ ? ink : paper) : old), ROWB (the cell question's row byte: one bit a pixel, set = not paper, gathered on each word read; 256 colours two words, the first in the high half), the
// byte packer GW for command 11 and the key compare for command 6 (the pixel of RF[d]'s lane against PAT, which LDPAT loads with the key), and THE FINAL CHOICE of m_wdata and m_be: the data unit's, WRL's
// or GWB's (the brief review's placement). Acts: 26 LDPAT (K[4:0] the parameter index, as for every parameter read), 27 LDLC (RF[d][7:0] -> LINK, RF[rb][7:0] -> LPAP, and the flags byte RF[d][15:8] latches
// LINV bit 8, LOVER bit 9 only; KEEPB/KEEPF are the data unit's, F-130), 28 WRL (a write of the expander's or the OVER choice's word, all four bytes), 29 ANSB (answer byte K[3:0] := source K[6:4]: 0 RF[d] low byte, 1 RF[d]
// high byte, 2 ROWB, 3 REC ink, 4 REC paper, 5 REC flags {0,0,0,0,FLASH,BRIGHT,0,0}, 6 the pixel (oldp), 7 that pixel is not the cell's paper: M4-4), 30 GWB (shift one byte into GW: K[1] 0 the pixel of RF[d]'s lane in SW1, 1 RF[rb][7:0]; with K[0] the
// word {byte, GW[31:8]} is also written at the address in RF[d]). The data unit's SW1 is the newest word read (the brief's "SW0" is the older one: a deviation, recorded in the handoff). A letter's two words
// of a 256-colour row take their half h from CNT (LDPAT clears it, each completed WRL counts it).
// M4-4 (F-129): ANSB sources 6 (the pixel, oldp) and 7 (that pixel is not the cell's paper) replace the two zeros; KEEPB/KEEPF (conditions 27, 28) are the data unit's merged bits, not this module's (F-130); LDLC latches LINK, LPAP, LINV, LOVER only.
// FPGA: 66 flops of the brief's list, 4 flag flops and a toggle; the expander and the OVER choice are 2:1 and 3:1 choices on 32 bits, the compare is 4 8-bit or 8 4-bit equalities of SW1, the final write
// choice is a 3:1 choice on 32 bits; no RAM, no adder.
module scld2_mc_word (
  input clk,
  input [4:0] act, input [9:0] k, input mcmpl, input c256, input m_rvalid,
  input [7:0] p_q, input [19:0] ra, input [15:0] rbv16,
  input [31:0] sw1, input [17:0] rec, input [7:0] oldp,
  input [3:0] d_be, input [31:0] d_wdata, input fl7,
  input hold,                              // G3: the microinstruction waits (fill): nothing is shifted
  input [1:0] wsel, input [31:0] fword, input cmpsel, input finv,      // G3: FILL (scld2_mc_fill)
  output [3:0] m_be, output [31:0] m_wdata,
  output ans_bwe, output [3:0] ans_bidx, output [7:0] ans_bd,
  output keyhit
);
  reg [7:0] pat, link, lpap, rowb; reg [31:0] gw; reg [1:0] cnt; reg linv, lover, rv_d;
  wire is_ldpat = (act == 5'd26), is_ldlc = (act == 5'd27), is_wrl = (act == 5'd28), is_ansb = (act == 5'd29), is_gwb = (act == 5'd30);
  // ---- the word compare: EQ of each pixel of SW1 against the cell's paper (CS S4, F-128 (6): eight nibble compares serve both modes; a 256-colour pixel's EQ is the AND of its two nibbles, whose high nibble is
  // compared with the paper's high half, every other nibble with its low half)
  wire [7:0] papr = cmpsel ? pat : rec[15:8];                  // G3: FILL's rule B compares with the seed's colour, loaded into PAT
  wire [3:0] eq8; wire [7:0] eq4;
  genvar i;
  generate
    for (i = 0; i < 8; i = i + 1) begin : g4
      assign eq4[i] = (sw1[8*(i/2) + (i % 2 == 0 ? 4 : 0) +: 4] == ((c256 & (i % 2 == 0)) ? papr[7:4] : papr[3:0]));
    end
    for (i = 0; i < 4; i = i + 1) begin : g8
      assign eq8[i] = eq4[2*i] & eq4[2*i+1];
    end
  endgenerate
  // ---- the letter's word: one lane choice for the expander and OVER (CS S4): the old pixel (OVER, pattern bit clear), the ink (pattern set and, with OVER, the pixel equals the cell's paper), else the paper
  wire hh = cnt[0];
  reg [31:0] lw;
  reg pb, pe, usesw, takeink;
  integer j;
  always @* begin
    lw = 32'd0;
    if (c256) begin
      for (j = 0; j < 4; j = j + 1) begin
        pb = pat[hh ? 3 - j : 7 - j]; pe = eq8[j];
        usesw = lover & ~pb;
`ifdef PLANT_OVER
        takeink = pb & (~lover | ~pe);      // bench-only fault: the choice swaps ink and paper on a match
`else
        takeink = pb & (~lover | pe);
`endif
        lw[8*j +: 8] = usesw ? sw1[8*j +: 8] : takeink ? link : lpap;
      end
    end else begin
      for (j = 0; j < 8; j = j + 1) begin
        pb = pat[7 - j]; pe = eq4[j];
        usesw = lover & ~pb;
`ifdef PLANT_OVER
        takeink = pb & (~lover | ~pe);
`else
        takeink = pb & (~lover | pe);
`endif
        lw[8*(j/2) + (j % 2 == 0 ? 4 : 0) +: 4] = usesw ? sw1[8*(j/2) + (j % 2 == 0 ? 4 : 0) +: 4] : takeink ? link[3:0] : lpap[3:0];
      end
    end
  end
  // LDPAT's source (G1-G3): 0 the parameter byte (the letter's), K[6] RF[d] (LDPATR), K[7] the pixel of RF[d]'s lane (LDPATO), K[7:6] = 3 the cached record's paper (LDPATP), K[8] the byte of
  // RF[d]'s lane in SW1 as it is (LDPATB: FILL's mask)
  wire [31:0] sbyte = sw1 >> {ra[2:1], 3'd0};
  wire [7:0] psrc = k[8] ? sbyte[7:0] : (k[7:6] == 2'd3) ? rec[15:8] : k[7] ? oldp : k[6] ? ra[7:0] : p_q;
  // ---- the write choice
  wire gwr = is_gwb & k[0];
`ifdef PLANT_GRAB16
  wire [31:0] sw1s = sw1 >> {ra[2:1], 3'd0};
  wire [7:0] oldq = c256 ? oldp : {4'd0, ra[0] ? sw1s[7:4] : sw1s[3:0]};      // bench-only fault: the unpack takes the low half for the left pixel
  wire [7:0] gsrc = k[2] ? (rowb ^ {8{finv}}) : k[1] ? rbv16[7:0] : oldq;
`else
  wire [7:0] gsrc = k[2] ? (rowb ^ {8{finv}}) : k[1] ? rbv16[7:0] : oldp;      // K[2] (G3): FILL's look, a cell's row of bits
`endif
  assign m_wdata = is_wrl ? ((wsel == 2'd0) ? lw : fword) : gwr ? {gsrc, gw[31:8]} : d_wdata;
  assign m_be = (is_wrl | gwr) ? 4'hF : d_be;
  // ---- the answer byte
  reg [7:0] src;
  always @* begin
    case (k[7:4])
      4'd0: src = ra[7:0];
      4'd1: src = ra[15:8];
      4'd2: src = rowb;
      4'd3: src = rec[7:0];
      4'd4: src = rec[15:8];
      4'd5: src = {4'd0, rec[17], rec[16], 2'd0};
      4'd6: src = oldp;                          // M4-4 (F-129): the pixel of RF[d]'s lane in SW1 (the point question's colour)
      4'd7: src = {7'd0, c256 ? ~eq8[ra[2:1]] : ~eq4[ra[2:0]]};      // 7: that pixel is not the cell's paper
      4'd8: src = {7'd0, fl7};                   // CS P-2: the stopped flag (the line's answer byte 0)
      default: src = 8'd0;

    endcase
  end
  assign ans_bwe = is_ansb & ~k[8];                      // K[8]: FILL's operations
  assign ans_bidx = k[3:0]; assign ans_bd = src;
  // ---- the conditions
`ifdef PLANT_KEY
  assign keyhit = (oldp[3:0] == pat[3:0]);                      // bench-only fault: the key compare uses 4 bits in 256 colours
`else
  assign keyhit = (oldp == (c256 ? pat : {4'd0, pat[3:0]}));
`endif
  wire [7:0] nrow16 = {~eq4[0], ~eq4[1], ~eq4[2], ~eq4[3], ~eq4[4], ~eq4[5], ~eq4[6], ~eq4[7]};
  wire [3:0] nrow256 = {~eq8[0], ~eq8[1], ~eq8[2], ~eq8[3]};
  always @(posedge clk) begin
    rv_d <= m_rvalid;
`ifdef PLANT_LINV
    if (is_ldpat) begin pat <= psrc; cnt <= 2'd0; end            // bench-only fault: the inverse flag is ignored
`else
    if (is_ldpat) begin pat <= psrc ^ {8{linv & (k[8:6] == 3'd0)}}; cnt <= 2'd0; end
`endif
    else if (is_wrl & mcmpl) cnt <= cnt + 2'd1;
    if (is_ldlc) begin link <= k[0] ? rec[7:0] : ra[7:0]; lpap <= k[1] ? rec[15:8] : rbv16[7:0];      // K[1:0] (LDLCR): ink, paper from the cached record
       linv <= ra[8]; lover <= ra[9]; end
`ifdef PLANT_ROWB
    if (rv_d) begin rowb <= c256 ? {nrow256, rowb[7:4]} : nrow16; end      // bench-only fault: a 256-colour row byte takes the second word's half first
`else
    if (rv_d) begin rowb <= c256 ? {rowb[3:0], nrow256} : nrow16; end
`endif
    if (is_gwb & (k[0] ? mcmpl : ~hold)) gw <= {gsrc, gw[31:8]};
  end
endmodule
